-- Allow admin and super_admin to update product metadata via RPC.
-- Product DELETE remains governed by existing RLS (super_admin only); this migration does not alter delete logic.
-- Function name kept for backward compatibility (frontend and callers unchanged).

CREATE OR REPLACE FUNCTION public.rpc_superadmin_update_product_metadata(
  _product_id UUID,
  _name TEXT,
  _description TEXT,
  _unit_of_measure TEXT,
  _category_id UUID,
  _sku TEXT DEFAULT NULL,
  _notes TEXT DEFAULT NULL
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
  IF NOT (
    public.has_role(auth.uid(), 'super_admin'::public.app_role)
    OR public.has_role(auth.uid(), 'admin'::public.app_role)
  ) THEN
    RAISE EXCEPTION 'Only super_admin or admin can update product metadata' USING ERRCODE = '42501';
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
    metadata_updated_by = auth.uid(),
    metadata_update_reason = COALESCE(_notes, metadata_update_reason)
  WHERE id = _product_id
  RETURNING * INTO v_product;
  IF v_product.id IS NULL THEN
    RAISE EXCEPTION 'Product not found';
  END IF;

  PERFORM public.rpc_audit_log(
    'product_metadata_update',
    'product',
    v_product.id,
    NULL,
    _notes,
    jsonb_build_object(
      'name', v_product.name,
      'sku', v_product.sku,
      'unit', v_product.unit,
      'category_id', v_product.category_id
    )
  );

  RETURN v_product;
END;
$$;
