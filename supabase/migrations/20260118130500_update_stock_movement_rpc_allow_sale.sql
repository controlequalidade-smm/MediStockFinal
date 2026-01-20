-- Allow sale movement type in RPC and enforce price for sales
CREATE OR REPLACE FUNCTION public.create_stock_movement(
  _movement_type TEXT,
  _batch_id UUID,
  _product_id UUID,
  _quantity INTEGER,
  _unit_price NUMERIC,
  _department_id UUID,
  _notes TEXT DEFAULT NULL
)
RETURNS public.stock_movements
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_batch_qty INTEGER;
  v_is_entry BOOLEAN;
  v_new_qty INTEGER;
  v_total_stock INTEGER;
  v_movement public.stock_movements;
  v_allowed_types TEXT[] := ARRAY[
    'purchase',
    'return',
    'adjustment_positive',
    'consumption',
    'breakage',
    'adjustment_negative',
    'transfer_out',
    'transfer_in',
    'transfer_reversal',
    'sale'
  ];
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '28000';
  END IF;

  IF _movement_type IS NULL OR NOT (_movement_type = ANY (v_allowed_types)) THEN
    RAISE EXCEPTION 'Invalid movement type';
  END IF;

  IF _quantity IS NULL OR _quantity <= 0 THEN
    RAISE EXCEPTION 'Quantity must be greater than zero';
  END IF;

  IF _unit_price IS NOT NULL AND _unit_price < 0 THEN
    RAISE EXCEPTION 'Unit price cannot be negative';
  END IF;

  IF _movement_type = 'sale' AND (_unit_price IS NULL OR _unit_price <= 0) THEN
    RAISE EXCEPTION 'Unit price is required for sales';
  END IF;

  IF _department_id IS NULL THEN
    RAISE EXCEPTION 'Department is required for stock movements';
  END IF;

  -- Authorization checks (mirror RLS intent)
  IF NOT (
    public.has_role(auth.uid(), 'admin'::app_role)
    OR public.has_role(auth.uid(), 'super_admin'::app_role)
    OR (
      (public.has_role(auth.uid(), 'pharmacy_manager'::app_role)
        OR public.has_role(auth.uid(), 'pharmacy_technician'::app_role))
      AND (
        _movement_type IN ('transfer_in', 'transfer_out', 'transfer_reversal')
        OR public.is_central_department(_department_id)
      )
    )
    OR (
      public.has_role(auth.uid(), 'department_technician'::app_role)
      AND public.is_user_in_department(auth.uid(), _department_id)
    )
  ) THEN
    RAISE EXCEPTION 'Not authorized to create stock movement' USING ERRCODE = '42501';
  END IF;

  -- Lock batch row and validate product
  SELECT quantity
  INTO v_batch_qty
  FROM public.batches
  WHERE id = _batch_id AND product_id = _product_id
  FOR UPDATE;

  IF v_batch_qty IS NULL THEN
    RAISE EXCEPTION 'Batch not found for product';
  END IF;

  v_is_entry := _movement_type IN ('purchase', 'return', 'adjustment_positive', 'transfer_in', 'transfer_reversal');

  IF NOT v_is_entry AND v_batch_qty < _quantity THEN
    RAISE EXCEPTION 'Insufficient batch quantity';
  END IF;

  INSERT INTO public.stock_movements (
    movement_type,
    batch_id,
    product_id,
    quantity,
    unit_price,
    department_id,
    created_by,
    notes
  ) VALUES (
    _movement_type,
    _batch_id,
    _product_id,
    _quantity,
    _unit_price,
    _department_id,
    auth.uid(),
    _notes
  )
  RETURNING * INTO v_movement;

  v_new_qty := v_batch_qty + (CASE WHEN v_is_entry THEN _quantity ELSE -_quantity END);
  UPDATE public.batches
  SET quantity = v_new_qty
  WHERE id = _batch_id;

  -- Maintain per-department stock
  INSERT INTO public.department_stock (department_id, product_id, quantity)
  VALUES (_department_id, _product_id, CASE WHEN v_is_entry THEN _quantity ELSE -_quantity END)
  ON CONFLICT (department_id, product_id)
  DO UPDATE SET quantity = public.department_stock.quantity
    + (CASE WHEN v_is_entry THEN _quantity ELSE -_quantity END);

  -- Recompute total stock from department_stock
  SELECT COALESCE(SUM(quantity), 0)
  INTO v_total_stock
  FROM public.department_stock
  WHERE product_id = _product_id;

  UPDATE public.products
  SET current_stock = v_total_stock
  WHERE id = _product_id;

  RETURN v_movement;
END;
$$;
