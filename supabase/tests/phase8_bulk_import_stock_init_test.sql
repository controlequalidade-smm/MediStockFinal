CREATE TEMP TABLE temp_phase8_ids (
  user_id UUID,
  dept_id UUID,
  category_id UUID,
  job_id UUID
);

DO $$
DECLARE
  v_user_id UUID := 'cccccccc-cccc-cccc-cccc-cccccccccccc';
  v_instance_id UUID;
  v_dept_id UUID;
  v_category_id UUID;
  v_product_cost_id UUID;
  v_product_exp_id UUID;
  v_batch_cost_id UUID := gen_random_uuid();
  v_batch_exp_id UUID := gen_random_uuid();
BEGIN
  PERFORM set_config('app.rpc', 'true', true);

  SELECT id INTO v_instance_id FROM auth.instances LIMIT 1;
  IF v_instance_id IS NULL THEN
    v_instance_id := gen_random_uuid();
    INSERT INTO auth.instances (id, uuid, raw_base_config, created_at, updated_at)
    VALUES (v_instance_id, v_instance_id, '{}'::text, now(), now());
  END IF;

  INSERT INTO auth.users (
    id,
    instance_id,
    aud,
    role,
    email,
    encrypted_password,
    created_at,
    updated_at,
    raw_app_meta_data,
    raw_user_meta_data
  ) VALUES (
    v_user_id,
    v_instance_id,
    'authenticated',
    'authenticated',
    'phase8@example.com',
    'test',
    now(),
    now(),
    '{}'::jsonb,
    '{}'::jsonb
  )
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.user_roles (user_id, role)
  VALUES (v_user_id, 'super_admin'::app_role)
  ON CONFLICT DO NOTHING;

  INSERT INTO public.departments (name, type)
  VALUES ('Dept P8', 'clinical')
  ON CONFLICT DO NOTHING
  RETURNING id INTO v_dept_id;

  IF v_dept_id IS NULL THEN
    SELECT id INTO v_dept_id
    FROM public.departments
    WHERE name = 'Dept P8'
    ORDER BY created_at
    LIMIT 1;
  END IF;

  INSERT INTO public.categories (name, description)
  VALUES ('Cat P8', NULL)
  ON CONFLICT DO NOTHING
  RETURNING id INTO v_category_id;

  IF v_category_id IS NULL THEN
    SELECT id INTO v_category_id
    FROM public.categories
    WHERE name = 'Cat P8'
    ORDER BY created_at
    LIMIT 1;
  END IF;

  INSERT INTO public.products (name, sku, description, category_id, unit)
  VALUES ('Produto Cost', 'SKU-COST', NULL, v_category_id, 'un')
  ON CONFLICT (sku) DO UPDATE SET name = EXCLUDED.name
  RETURNING id INTO v_product_cost_id;

  INSERT INTO public.batches (id, product_id, batch_number, quantity, unit_cost, expiry_date)
  VALUES (v_batch_cost_id, v_product_cost_id, 'COST-1', 0, 50, NULL)
  ON CONFLICT (id) DO UPDATE SET unit_cost = EXCLUDED.unit_cost;

  INSERT INTO public.products (name, sku, description, category_id, unit)
  VALUES ('Produto Exp', 'SKU-EXP', NULL, v_category_id, 'un')
  ON CONFLICT (sku) DO UPDATE SET name = EXCLUDED.name
  RETURNING id INTO v_product_exp_id;

  INSERT INTO public.batches (id, product_id, batch_number, quantity, unit_cost, expiry_date)
  VALUES (v_batch_exp_id, v_product_exp_id, 'EXP-1', 0, 100, '2026-12-31'::date)
  ON CONFLICT (id) DO UPDATE SET expiry_date = EXCLUDED.expiry_date;

  INSERT INTO temp_phase8_ids (user_id, dept_id, category_id)
  VALUES (v_user_id, v_dept_id, v_category_id);
END $$;

SELECT set_config('request.jwt.claim.sub', user_id::text, false)
FROM temp_phase8_ids;

SELECT set_config('request.jwt.claims', json_build_object('sub', user_id)::text, false)
FROM temp_phase8_ids;

WITH job AS (
  SELECT public.rpc_import_stock_init_create_job(
    'phase8-hash-1',
    'phase8.csv',
    jsonb_build_array(
      jsonb_build_object(
        'Tipo de Entrada', 'purchase',
        'Departamento Destino', 'Dept P8',
        'SKU', 'SKU-OK',
        'unidade', 'un',
        'Produto', 'Produto OK',
        'Categoria', 'Cat P8',
        'Descricao do produto', 'Desc OK',
        'Lote', 'LOT-OK',
        'Expiry Date', '31-12-2026',
        'Quantidade', '10',
        'Preço Unitário (MZN)', '100'
      ),
      jsonb_build_object(
        'Tipo de Entrada', 'purchase',
        'Departamento Destino', 'Dept Missing',
        'SKU', 'SKU-FAIL-DEP',
        'unidade', 'un',
        'Produto', 'Produto Fail Dept',
        'Categoria', 'Cat P8',
        'Descricao do produto', 'Desc',
        'Lote', 'LOT-DEP',
        'Expiry Date', '2026-12-31',
        'Quantidade', '5',
        'Preço Unitário (MZN)', '100'
      ),
      jsonb_build_object(
        'Tipo de Entrada', 'purchase',
        'Departamento Destino', 'Dept P8',
        'SKU', 'SKU-COST',
        'unidade', 'un',
        'Produto', 'Produto Cost',
        'Categoria', 'Cat P8',
        'Descricao do produto', 'Desc',
        'Lote', 'COST-1',
        'Expiry Date', '',
        'Quantidade', '5',
        'Preço Unitário (MZN)', '100'
      ),
      jsonb_build_object(
        'Tipo de Entrada', 'purchase',
        'Departamento Destino', 'Dept P8',
        'SKU', 'SKU-EXP',
        'unidade', 'un',
        'Produto', 'Produto Exp',
        'Categoria', 'Cat P8',
        'Descricao do produto', 'Desc',
        'Lote', 'EXP-1',
        'Expiry Date', '2027-12-31',
        'Quantidade', '5',
        'Preço Unitário (MZN)', '100'
      )
    )
  ) AS job_id
)
UPDATE temp_phase8_ids
SET job_id = (SELECT job_id FROM job);

SELECT public.rpc_import_stock_init_process_job(
  (SELECT job_id FROM temp_phase8_ids),
  false,
  200
);

DO $$
DECLARE
  v_applied INTEGER;
  v_failed INTEGER;
  v_dept_id UUID;
  v_qty INTEGER;
  v_expiry DATE;
  v_dep_err INTEGER;
  v_cost_err INTEGER;
  v_exp_err INTEGER;
BEGIN
  SELECT COUNT(*) FILTER (WHERE status = 'applied'),
         COUNT(*) FILTER (WHERE status = 'failed')
  INTO v_applied, v_failed
  FROM public.import_job_rows
  WHERE job_id = (SELECT job_id FROM temp_phase8_ids);

  IF v_applied <> 1 OR v_failed <> 3 THEN
    RAISE EXCEPTION 'Unexpected applied/failed counts';
  END IF;

  SELECT expiry_date INTO v_expiry
  FROM public.batches b
  JOIN public.products p ON p.id = b.product_id
  WHERE p.sku = 'SKU-OK' AND b.batch_number = 'LOT-OK'
  ORDER BY b.created_at DESC
  LIMIT 1;

  IF v_expiry IS NULL OR v_expiry <> '2026-12-31'::date THEN
    RAISE EXCEPTION 'Batch expiry not set correctly';
  END IF;

  SELECT dept_id INTO v_dept_id FROM temp_phase8_ids;
  SELECT quantity INTO v_qty
  FROM public.department_stock ds
  JOIN public.products p ON p.id = ds.product_id
  WHERE ds.department_id = v_dept_id AND p.sku = 'SKU-OK';

  IF v_qty <> 10 THEN
    RAISE EXCEPTION 'Stock not updated';
  END IF;

  SELECT COUNT(*) INTO v_dep_err
  FROM public.import_job_rows
  WHERE job_id = (SELECT job_id FROM temp_phase8_ids)
    AND error_code = 'DEPARTMENT_NOT_FOUND';

  SELECT COUNT(*) INTO v_cost_err
  FROM public.import_job_rows
  WHERE job_id = (SELECT job_id FROM temp_phase8_ids)
    AND error_code = 'BATCH_COST_MISMATCH';

  SELECT COUNT(*) INTO v_exp_err
  FROM public.import_job_rows
  WHERE job_id = (SELECT job_id FROM temp_phase8_ids)
    AND error_code = 'BATCH_EXPIRY_MISMATCH';

  IF v_dep_err <> 1 OR v_cost_err <> 1 OR v_exp_err <> 1 THEN
    RAISE EXCEPTION 'Expected error codes not found';
  END IF;
END $$;
