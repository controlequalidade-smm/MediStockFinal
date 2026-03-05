CREATE TABLE IF NOT EXISTS public.import_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source_file_hash TEXT NOT NULL,
  filename TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  total_rows INTEGER NOT NULL DEFAULT 0,
  applied_rows INTEGER NOT NULL DEFAULT 0,
  failed_rows INTEGER NOT NULL DEFAULT 0,
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  UNIQUE (source_file_hash)
);

CREATE INDEX IF NOT EXISTS idx_import_jobs_status ON public.import_jobs(status);
CREATE INDEX IF NOT EXISTS idx_import_jobs_created_by ON public.import_jobs(created_by);

CREATE TABLE IF NOT EXISTS public.import_job_rows (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id UUID NOT NULL REFERENCES public.import_jobs(id) ON DELETE CASCADE,
  row_index INTEGER NOT NULL,
  row_hash TEXT NOT NULL,
  raw_row JSONB NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  error_code TEXT,
  error_message TEXT,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  UNIQUE (job_id, row_hash)
);

CREATE INDEX IF NOT EXISTS idx_import_job_rows_job_id ON public.import_job_rows(job_id);
CREATE INDEX IF NOT EXISTS idx_import_job_rows_job_status ON public.import_job_rows(job_id, status);

ALTER TABLE public.import_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.import_job_rows ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins manage import_jobs" ON public.import_jobs;
CREATE POLICY "Admins manage import_jobs"
ON public.import_jobs
FOR ALL
TO authenticated
USING (
  public.has_role(auth.uid(), 'admin'::app_role)
  OR public.has_role(auth.uid(), 'super_admin'::app_role)
)
WITH CHECK (
  public.has_role(auth.uid(), 'admin'::app_role)
  OR public.has_role(auth.uid(), 'super_admin'::app_role)
);

DROP POLICY IF EXISTS "Admins manage import_job_rows" ON public.import_job_rows;
CREATE POLICY "Admins manage import_job_rows"
ON public.import_job_rows
FOR ALL
TO authenticated
USING (
  public.has_role(auth.uid(), 'admin'::app_role)
  OR public.has_role(auth.uid(), 'super_admin'::app_role)
)
WITH CHECK (
  public.has_role(auth.uid(), 'admin'::app_role)
  OR public.has_role(auth.uid(), 'super_admin'::app_role)
);

DROP TRIGGER IF EXISTS update_import_jobs_updated_at ON public.import_jobs;
CREATE TRIGGER update_import_jobs_updated_at
BEFORE UPDATE ON public.import_jobs
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS update_import_job_rows_updated_at ON public.import_job_rows;
CREATE TRIGGER update_import_job_rows_updated_at
BEFORE UPDATE ON public.import_job_rows
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'batches_product_id_batch_number_key'
      AND conrelid = 'public.batches'::regclass
  ) THEN
    ALTER TABLE public.batches
    ADD CONSTRAINT batches_product_id_batch_number_key UNIQUE (product_id, batch_number);
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.rpc_import_stock_init_create_job(
  _source_file_hash TEXT,
  _filename TEXT,
  _rows JSONB
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_job_id UUID;
  v_total_rows INTEGER;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '28000';
  END IF;
  IF NOT (
    public.has_role(auth.uid(), 'admin'::app_role)
    OR public.has_role(auth.uid(), 'super_admin'::app_role)
  ) THEN
    RAISE EXCEPTION 'Not authorized' USING ERRCODE = '42501';
  END IF;
  IF _rows IS NULL OR jsonb_typeof(_rows) <> 'array' THEN
    RAISE EXCEPTION 'Rows must be a JSON array';
  END IF;
  v_total_rows := jsonb_array_length(_rows);
  INSERT INTO public.import_jobs (source_file_hash, filename, status, total_rows, created_by)
  VALUES (_source_file_hash, _filename, 'pending', v_total_rows, auth.uid())
  ON CONFLICT (source_file_hash)
  DO UPDATE SET filename = EXCLUDED.filename, updated_at = now()
  RETURNING id INTO v_job_id;

  DELETE FROM public.import_job_rows WHERE job_id = v_job_id;

  INSERT INTO public.import_job_rows (job_id, row_index, row_hash, raw_row, status)
  SELECT
    v_job_id,
    ordinality,
    md5(
      COALESCE(value->>'Tipo de Entrada','') || '|' ||
      COALESCE(value->>'Departamento Destino','') || '|' ||
      COALESCE(value->>'SKU','') || '|' ||
      COALESCE(value->>'unidade','') || '|' ||
      COALESCE(value->>'Produto','') || '|' ||
      COALESCE(value->>'Categoria','') || '|' ||
      COALESCE(value->>'Descricao do produto','') || '|' ||
      COALESCE(value->>'Lote','') || '|' ||
      COALESCE(value->>'Expiry Date','') || '|' ||
      COALESCE(value->>'Quantidade','') || '|' ||
      COALESCE(
        value->>'Preço Unitário (MZN)',
        value->>'Preco Unitario (MZN)',
        value->>'Pre??o Unit??rio (MZN)',
        ''
      )
    ),
    value,
    'pending'
  FROM jsonb_array_elements(_rows) WITH ORDINALITY;

  UPDATE public.import_jobs
  SET total_rows = (SELECT COUNT(*) FROM public.import_job_rows WHERE job_id = v_job_id),
      applied_rows = 0,
      failed_rows = 0,
      status = 'pending',
      updated_at = now()
  WHERE id = v_job_id;

  RETURN v_job_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_import_stock_init_process_job(
  _job_id UUID,
  _dry_run BOOLEAN DEFAULT false,
  _limit INT DEFAULT 200
)
RETURNS TABLE (applied_rows INTEGER, failed_rows INTEGER, pending_rows INTEGER)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  r RECORD;
  v_movement_type TEXT;
  v_department_name TEXT;
  v_department_id UUID;
  v_sku TEXT;
  v_unit TEXT;
  v_product_name TEXT;
  v_category_name TEXT;
  v_product_desc TEXT;
  v_category_id UUID;
  v_product_id UUID;
  v_batch_number TEXT;
  v_batch_id UUID;
  v_expiry_text TEXT;
  v_expiry DATE;
  v_qty INTEGER;
  v_unit_price_text TEXT;
  v_unit_price NUMERIC;
  v_batch_unit_cost NUMERIC;
  v_batch_expiry DATE;
  v_error_code TEXT;
  v_error_message TEXT;
  v_applied INTEGER;
  v_failed INTEGER;
  v_pending INTEGER;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '28000';
  END IF;
  IF NOT (
    public.has_role(auth.uid(), 'admin'::app_role)
    OR public.has_role(auth.uid(), 'super_admin'::app_role)
  ) THEN
    RAISE EXCEPTION 'Not authorized' USING ERRCODE = '42501';
  END IF;

  PERFORM set_config('app.rpc','true',true);

  FOR r IN
    SELECT *
    FROM public.import_job_rows
    WHERE job_id = _job_id AND status = 'pending'
    ORDER BY row_index
    LIMIT _limit
    FOR UPDATE SKIP LOCKED
  LOOP
    v_error_code := NULL;
    v_error_message := NULL;

    v_movement_type := lower(trim(COALESCE(r.raw_row->>'Tipo de Entrada','')));
    IF v_movement_type IN ('purchase','compra') THEN
      v_movement_type := 'purchase';
    ELSIF v_movement_type IN ('return','devolucao','devolução') THEN
      v_movement_type := 'return';
    ELSIF v_movement_type IN ('adjustment_positive','ajuste positivo') THEN
      v_movement_type := 'adjustment_positive';
    ELSE
      v_error_code := 'INVALID_ENTRY_TYPE';
      v_error_message := 'Tipo de Entrada inválido';
    END IF;

    v_department_name := trim(COALESCE(r.raw_row->>'Departamento Destino',''));
    IF v_error_code IS NULL AND v_department_name = '' THEN
      v_error_code := 'DEPARTMENT_REQUIRED';
      v_error_message := 'Departamento Destino obrigatório';
    END IF;

    IF v_error_code IS NULL THEN
      SELECT id INTO v_department_id
      FROM public.departments
      WHERE lower(name) = lower(v_department_name)
      ORDER BY created_at
      LIMIT 1;
      IF v_department_id IS NULL THEN
        v_error_code := 'DEPARTMENT_NOT_FOUND';
        v_error_message := 'Departamento não encontrado';
      END IF;
    END IF;

    v_sku := trim(COALESCE(r.raw_row->>'SKU',''));
    v_unit := trim(COALESCE(r.raw_row->>'unidade',''));
    v_product_name := trim(COALESCE(r.raw_row->>'Produto',''));
    v_category_name := trim(COALESCE(r.raw_row->>'Categoria',''));
    v_product_desc := trim(COALESCE(r.raw_row->>'Descricao do produto',''));
    IF v_error_code IS NULL AND v_sku = '' THEN
      v_error_code := 'SKU_REQUIRED';
      v_error_message := 'SKU obrigatório';
    END IF;
    IF v_error_code IS NULL AND v_product_name = '' THEN
      v_error_code := 'PRODUCT_NAME_REQUIRED';
      v_error_message := 'Produto obrigatório';
    END IF;
    IF v_error_code IS NULL AND v_category_name = '' THEN
      v_error_code := 'CATEGORY_REQUIRED';
      v_error_message := 'Categoria obrigatória';
    END IF;
    IF v_error_code IS NULL AND v_unit = '' THEN
      v_unit := 'un';
    END IF;

    v_unit_price_text := trim(COALESCE(
      r.raw_row->>'Preço Unitário (MZN)',
      r.raw_row->>'Preco Unitario (MZN)',
      r.raw_row->>'Pre??o Unit??rio (MZN)',
      ''
    ));
    IF v_error_code IS NULL AND v_unit_price_text = '' THEN
      v_error_code := 'UNIT_PRICE_REQUIRED';
      v_error_message := 'Preço Unitário obrigatório';
    END IF;
    IF v_error_code IS NULL THEN
      v_unit_price := replace(v_unit_price_text, ',', '.')::numeric;
      IF v_unit_price <= 0 THEN
        v_error_code := 'UNIT_PRICE_INVALID';
        v_error_message := 'Preço Unitário inválido';
      END IF;
    END IF;

    v_qty := NULL;
    IF v_error_code IS NULL THEN
      v_qty := NULLIF(trim(COALESCE(r.raw_row->>'Quantidade','')), '')::integer;
      IF v_qty IS NULL OR v_qty <= 0 THEN
        v_error_code := 'INVALID_QUANTITY';
        v_error_message := 'Quantidade inválida';
      END IF;
    END IF;

    v_expiry_text := trim(COALESCE(r.raw_row->>'Expiry Date',''));
    IF v_error_code IS NULL THEN
      IF v_expiry_text = '' THEN
        v_expiry := NULL;
      ELSIF v_expiry_text ~ '^\d{4}-\d{2}-\d{2}$' THEN
        v_expiry := to_date(v_expiry_text, 'YYYY-MM-DD');
      ELSIF v_expiry_text ~ '^\d{2}[/-]\d{2}[/-]\d{4}$' THEN
        v_expiry := to_date(replace(v_expiry_text, '-', '/'), 'DD/MM/YYYY');
      ELSE
        v_error_code := 'INVALID_EXPIRY_DATE';
        v_error_message := 'Expiry Date inválida';
      END IF;
    END IF;

    v_batch_number := trim(COALESCE(r.raw_row->>'Lote',''));
    IF v_error_code IS NULL AND v_batch_number = '' THEN
      v_error_code := 'BATCH_REQUIRED';
      v_error_message := 'Lote obrigatório';
    END IF;

    IF v_error_code IS NULL THEN
      SELECT id, unit_cost, expiry_date
      INTO v_batch_id, v_batch_unit_cost, v_batch_expiry
      FROM public.batches
      WHERE product_id = (SELECT id FROM public.products WHERE sku = v_sku)
        AND batch_number = v_batch_number
      LIMIT 1;

      SELECT id INTO v_product_id
      FROM public.products
      WHERE sku = v_sku
      LIMIT 1;

      IF v_product_id IS NULL THEN
        SELECT id INTO v_category_id
        FROM public.categories
        WHERE lower(name) = lower(v_category_name)
        ORDER BY created_at
        LIMIT 1;
        IF v_category_id IS NULL THEN
          IF NOT _dry_run THEN
            INSERT INTO public.categories (name, description)
            VALUES (v_category_name, NULL)
            RETURNING id INTO v_category_id;
          ELSE
            v_category_id := gen_random_uuid();
          END IF;
        END IF;
        IF NOT _dry_run THEN
          INSERT INTO public.products (name, sku, description, category_id, unit)
          VALUES (v_product_name, v_sku, v_product_desc, v_category_id, v_unit)
          RETURNING id INTO v_product_id;
        ELSE
          v_product_id := gen_random_uuid();
        END IF;
      END IF;

      IF v_batch_id IS NULL THEN
        IF NOT _dry_run THEN
          INSERT INTO public.batches (product_id, batch_number, quantity, expiry_date, unit_cost)
          VALUES (v_product_id, v_batch_number, 0, v_expiry, v_unit_price)
          RETURNING id INTO v_batch_id;
        ELSE
          v_batch_id := gen_random_uuid();
        END IF;
      ELSE
        IF v_batch_unit_cost IS NOT NULL AND v_batch_unit_cost <> v_unit_price THEN
          v_error_code := 'BATCH_COST_MISMATCH';
          v_error_message := 'Custo do lote diferente';
        END IF;
        IF v_error_code IS NULL AND v_expiry IS NOT NULL THEN
          IF v_batch_expiry IS NULL THEN
            IF NOT _dry_run THEN
              UPDATE public.batches
              SET expiry_date = v_expiry
              WHERE id = v_batch_id;
            END IF;
          ELSIF v_batch_expiry <> v_expiry THEN
            v_error_code := 'BATCH_EXPIRY_MISMATCH';
            v_error_message := 'Expiry Date diferente do lote';
          END IF;
        END IF;
      END IF;
    END IF;

    IF v_error_code IS NULL THEN
      IF NOT _dry_run THEN
        PERFORM public.rpc_stock_entry(
          v_movement_type,
          v_batch_id,
          v_product_id,
          v_qty,
          v_unit_price,
          v_department_id,
          'import stock inicial'
        );
      END IF;
      UPDATE public.import_job_rows
      SET status = 'applied',
          error_code = NULL,
          error_message = NULL
      WHERE id = r.id;
    ELSE
      UPDATE public.import_job_rows
      SET status = 'failed',
          error_code = v_error_code,
          error_message = v_error_message
      WHERE id = r.id;
    END IF;
  END LOOP;

  SELECT
    COUNT(*) FILTER (WHERE status = 'applied'),
    COUNT(*) FILTER (WHERE status = 'failed'),
    COUNT(*) FILTER (WHERE status = 'pending')
  INTO v_applied, v_failed, v_pending
  FROM public.import_job_rows
  WHERE job_id = _job_id;

  UPDATE public.import_jobs
  SET applied_rows = v_applied,
      failed_rows = v_failed,
      total_rows = v_applied + v_failed + v_pending,
      status = CASE WHEN v_pending = 0 THEN 'completed' ELSE 'processing' END,
      updated_at = now()
  WHERE id = _job_id;

  RETURN QUERY SELECT v_applied, v_failed, v_pending;
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_import_stock_init_status(
  _job_id UUID
)
RETURNS TABLE (
  job_id UUID,
  status TEXT,
  total_rows INTEGER,
  applied_rows INTEGER,
  failed_rows INTEGER,
  pending_rows INTEGER
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_total INTEGER;
  v_applied INTEGER;
  v_failed INTEGER;
  v_pending INTEGER;
  v_status TEXT;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '28000';
  END IF;
  IF NOT (
    public.has_role(auth.uid(), 'admin'::app_role)
    OR public.has_role(auth.uid(), 'super_admin'::app_role)
  ) THEN
    RAISE EXCEPTION 'Not authorized' USING ERRCODE = '42501';
  END IF;

  SELECT total_rows, applied_rows, failed_rows, status
  INTO v_total, v_applied, v_failed, v_status
  FROM public.import_jobs
  WHERE id = _job_id;

  SELECT COUNT(*) INTO v_pending
  FROM public.import_job_rows
  WHERE job_id = _job_id AND status = 'pending';

  RETURN QUERY SELECT _job_id, v_status, v_total, v_applied, v_failed, v_pending;
END;
$$;
