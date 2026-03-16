DROP POLICY IF EXISTS "Admins and pharmacy roles can manage products" ON public.products;
DROP POLICY IF EXISTS "Admins can insert products" ON public.products;
DROP POLICY IF EXISTS "Super admins can update products" ON public.products;
DROP POLICY IF EXISTS "Super admins can delete products" ON public.products;

CREATE POLICY "Admins can insert products"
ON public.products
FOR INSERT
TO authenticated
WITH CHECK (
  public.has_role(auth.uid(), 'admin'::app_role)
  OR public.has_role(auth.uid(), 'super_admin'::app_role)
);

CREATE POLICY "Super admins can update products"
ON public.products
FOR UPDATE
TO authenticated
USING (
  public.has_role(auth.uid(), 'super_admin'::app_role)
)
WITH CHECK (
  public.has_role(auth.uid(), 'super_admin'::app_role)
);

CREATE POLICY "Super admins can delete products"
ON public.products
FOR DELETE
TO authenticated
USING (
  public.has_role(auth.uid(), 'super_admin'::app_role)
);

DROP POLICY IF EXISTS "Admins and pharmacy roles can manage batches" ON public.batches;
DROP POLICY IF EXISTS "Admins can insert batches" ON public.batches;
DROP POLICY IF EXISTS "Super admins can update batches" ON public.batches;
DROP POLICY IF EXISTS "Super admins can delete batches" ON public.batches;

CREATE POLICY "Admins can insert batches"
ON public.batches
FOR INSERT
TO authenticated
WITH CHECK (
  public.has_role(auth.uid(), 'admin'::app_role)
  OR public.has_role(auth.uid(), 'super_admin'::app_role)
);

CREATE POLICY "Super admins can update batches"
ON public.batches
FOR UPDATE
TO authenticated
USING (
  public.has_role(auth.uid(), 'super_admin'::app_role)
)
WITH CHECK (
  public.has_role(auth.uid(), 'super_admin'::app_role)
);

CREATE POLICY "Super admins can delete batches"
ON public.batches
FOR DELETE
TO authenticated
USING (
  public.has_role(auth.uid(), 'super_admin'::app_role)
);

ALTER TABLE public.batches
  ADD COLUMN IF NOT EXISTS metadata_updated_at TIMESTAMP WITH TIME ZONE,
  ADD COLUMN IF NOT EXISTS metadata_updated_by UUID REFERENCES auth.users(id),
  ADD COLUMN IF NOT EXISTS metadata_update_reason TEXT;

ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS metadata_updated_at TIMESTAMP WITH TIME ZONE,
  ADD COLUMN IF NOT EXISTS metadata_updated_by UUID REFERENCES auth.users(id),
  ADD COLUMN IF NOT EXISTS metadata_update_reason TEXT;

CREATE OR REPLACE FUNCTION public.enforce_batches_metadata_rpc_only()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF current_setting('app.rpc', true) IS DISTINCT FROM 'true' THEN
    IF NEW.batch_number IS DISTINCT FROM OLD.batch_number
      OR NEW.expiry_date IS DISTINCT FROM OLD.expiry_date THEN
      RAISE EXCEPTION 'Batch metadata changes are RPC-only';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS enforce_batches_metadata_rpc_only ON public.batches;
CREATE TRIGGER enforce_batches_metadata_rpc_only
BEFORE UPDATE ON public.batches
FOR EACH ROW
EXECUTE FUNCTION public.enforce_batches_metadata_rpc_only();

CREATE OR REPLACE FUNCTION public.enforce_products_current_stock_rpc_only()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF current_setting('app.rpc', true) IS DISTINCT FROM 'true' THEN
    IF NEW.current_stock IS DISTINCT FROM OLD.current_stock THEN
      RAISE EXCEPTION 'Products current_stock changes are RPC-only';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS enforce_products_current_stock_rpc_only ON public.products;
CREATE TRIGGER enforce_products_current_stock_rpc_only
BEFORE UPDATE ON public.products
FOR EACH ROW
EXECUTE FUNCTION public.enforce_products_current_stock_rpc_only();

CREATE OR REPLACE FUNCTION public.enforce_products_metadata_rpc_only()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF current_setting('app.rpc', true) IS DISTINCT FROM 'true' THEN
    IF NEW.name IS DISTINCT FROM OLD.name
      OR NEW.description IS DISTINCT FROM OLD.description
      OR NEW.unit IS DISTINCT FROM OLD.unit
      OR NEW.category_id IS DISTINCT FROM OLD.category_id
      OR NEW.sku IS DISTINCT FROM OLD.sku THEN
      RAISE EXCEPTION 'Product metadata changes are RPC-only';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS enforce_products_metadata_rpc_only ON public.products;
CREATE TRIGGER enforce_products_metadata_rpc_only
BEFORE UPDATE ON public.products
FOR EACH ROW
EXECUTE FUNCTION public.enforce_products_metadata_rpc_only();

CREATE OR REPLACE FUNCTION public.rpc_superadmin_update_batch_metadata(
  _batch_id UUID,
  _batch_number TEXT,
  _expiry_date DATE,
  _notes TEXT DEFAULT NULL
)
RETURNS public.batches
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_batch public.batches;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '28000';
  END IF;

  IF NOT public.has_role(auth.uid(), 'super_admin'::app_role) THEN
    RAISE EXCEPTION 'Only super_admin can update batch metadata' USING ERRCODE = '42501';
  END IF;

  IF _batch_id IS NULL THEN
    RAISE EXCEPTION 'Batch is required';
  END IF;

  IF _batch_number IS NULL OR btrim(_batch_number) = '' THEN
    RAISE EXCEPTION 'Batch number is required';
  END IF;

  PERFORM set_config('app.rpc', 'true', true);

  UPDATE public.batches
  SET
    batch_number = btrim(_batch_number),
    expiry_date = _expiry_date,
    metadata_updated_at = now(),
    metadata_updated_by = auth.uid(),
    metadata_update_reason = _notes
  WHERE id = _batch_id
  RETURNING * INTO v_batch;

  IF v_batch.id IS NULL THEN
    RAISE EXCEPTION 'Batch not found';
  END IF;

  RETURN v_batch;
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_superadmin_update_product_metadata(
  _product_id UUID,
  _name TEXT,
  _description TEXT,
  _unit_of_measure TEXT,
  _category_id UUID,
  _sku TEXT DEFAULT NULL
)
RETURNS public.products
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_product public.products;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '28000';
  END IF;

  IF NOT public.has_role(auth.uid(), 'super_admin'::app_role) THEN
    RAISE EXCEPTION 'Only super_admin can update product metadata' USING ERRCODE = '42501';
  END IF;

  IF _product_id IS NULL THEN
    RAISE EXCEPTION 'Product is required';
  END IF;

  IF _name IS NULL OR btrim(_name) = '' THEN
    RAISE EXCEPTION 'Name is required';
  END IF;

  IF _unit_of_measure IS NULL OR btrim(_unit_of_measure) = '' THEN
    RAISE EXCEPTION 'Unit of measure is required';
  END IF;

  IF _sku IS NOT NULL AND EXISTS (
    SELECT 1
    FROM public.products p
    WHERE p.sku = _sku
      AND p.id <> _product_id
  ) THEN
    RAISE EXCEPTION 'SKU already exists';
  END IF;

  PERFORM set_config('app.rpc', 'true', true);

  UPDATE public.products
  SET
    name = btrim(_name),
    description = _description,
    unit = btrim(_unit_of_measure),
    category_id = _category_id,
    sku = CASE WHEN _sku IS NULL THEN sku ELSE NULLIF(btrim(_sku), '') END,
    metadata_updated_at = now(),
    metadata_updated_by = auth.uid()
  WHERE id = _product_id
  RETURNING * INTO v_product;

  IF v_product.id IS NULL THEN
    RAISE EXCEPTION 'Product not found';
  END IF;

  RETURN v_product;
END;
$$;
