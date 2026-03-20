ALTER TABLE public.sales
  ADD COLUMN IF NOT EXISTS subtotal NUMERIC,
  ADD COLUMN IF NOT EXISTS vat_rate NUMERIC,
  ADD COLUMN IF NOT EXISTS vat_amount NUMERIC;

CREATE OR REPLACE FUNCTION public.rpc_sale_finalize(
  _department_id UUID,
  _items JSONB,
  _discount NUMERIC DEFAULT 0,
  _tax NUMERIC DEFAULT 0,
  _notes TEXT DEFAULT NULL,
  _vat_rate NUMERIC DEFAULT 0
)
RETURNS public.sales
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_sale public.sales;
  v_item JSONB;
  v_product_id UUID;
  v_batch_id UUID;
  v_qty INTEGER;
  v_unit_price NUMERIC;
  v_unit_cost NUMERIC;
  v_line_total NUMERIC;
  v_line_cost NUMERIC;
  v_margin NUMERIC;
  v_subtotal NUMERIC := 0;
  v_discount NUMERIC := COALESCE(_discount, 0);
  v_vat_rate NUMERIC := GREATEST(COALESCE(_vat_rate, 0), 0);
  v_vat_amount NUMERIC := 0;
  v_total NUMERIC := 0;
  v_batch_qty INTEGER;
  v_department_qty INTEGER;
  v_total_stock INTEGER;
  v_department_batch_qty INTEGER;
  v_department_batch_product_id UUID;
  v_movement public.stock_movements;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '28000';
  END IF;

  IF _department_id IS NULL THEN
    RAISE EXCEPTION 'Department is required';
  END IF;

  IF NOT public.has_feature(_department_id, 'sales') THEN
    RAISE EXCEPTION 'Sales module disabled for department' USING ERRCODE = '42501';
  END IF;

  IF _items IS NULL OR jsonb_typeof(_items) <> 'array' OR jsonb_array_length(_items) = 0 THEN
    RAISE EXCEPTION 'Sale items are required';
  END IF;

  IF NOT (
    public.has_role(auth.uid(), 'super_admin'::app_role)
    OR public.has_role(auth.uid(), 'admin'::app_role)
    OR public.has_role(auth.uid(), 'director'::app_role)
  ) THEN
    IF NOT public.is_user_in_department(auth.uid(), _department_id) THEN
      RAISE EXCEPTION 'Not authorized for department sale' USING ERRCODE = '42501';
    END IF;
  END IF;

  IF NOT (
    public.has_role(auth.uid(), 'admin'::app_role)
    OR public.has_role(auth.uid(), 'super_admin'::app_role)
    OR public.has_role(auth.uid(), 'director'::app_role)
    OR public.has_role(auth.uid(), 'pharmacy_manager'::app_role)
    OR public.has_role(auth.uid(), 'pharmacy_technician'::app_role)
    OR public.is_user_in_department(auth.uid(), _department_id)
  ) THEN
    RAISE EXCEPTION 'Not authorized for sale' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.sales (department_id, subtotal, discount, vat_rate, vat_amount, tax, total, created_by)
  VALUES (_department_id, 0, v_discount, v_vat_rate, 0, 0, 0, auth.uid())
  RETURNING * INTO v_sale;

  FOR v_item IN SELECT * FROM jsonb_array_elements(_items)
  LOOP
    v_product_id := (v_item->>'product_id')::uuid;
    v_batch_id := (v_item->>'batch_id')::uuid;
    v_qty := (v_item->>'quantity')::integer;
    v_unit_price := (v_item->>'unit_price')::numeric;

    IF v_qty IS NULL OR v_qty <= 0 THEN
      RAISE EXCEPTION 'Invalid quantity in sale item';
    END IF;

    IF v_unit_price IS NULL OR v_unit_price <= 0 THEN
      RAISE EXCEPTION 'Invalid unit price in sale item';
    END IF;

    SELECT quantity, unit_cost
    INTO v_batch_qty, v_unit_cost
    FROM public.batches
    WHERE id = v_batch_id AND product_id = v_product_id
    FOR UPDATE;

    IF v_batch_qty IS NULL THEN
      RAISE EXCEPTION 'Batch not found for product';
    END IF;

    IF v_batch_qty < v_qty THEN
      RAISE EXCEPTION 'Insufficient batch quantity';
    END IF;

    SELECT quantity
    INTO v_department_qty
    FROM public.department_stock
    WHERE department_id = _department_id AND product_id = v_product_id
    FOR UPDATE;

    IF v_department_qty IS NULL OR v_department_qty < v_qty THEN
      RAISE EXCEPTION 'Insufficient department stock';
    END IF;

    INSERT INTO public.department_batch_stock (department_id, batch_id, product_id, quantity)
    VALUES (_department_id, v_batch_id, v_product_id, 0)
    ON CONFLICT (department_id, batch_id) DO NOTHING;

    SELECT quantity, product_id
    INTO v_department_batch_qty, v_department_batch_product_id
    FROM public.department_batch_stock
    WHERE department_id = _department_id AND batch_id = v_batch_id
    FOR UPDATE;

    IF v_department_batch_product_id IS NOT NULL AND v_department_batch_product_id <> v_product_id THEN
      RAISE EXCEPTION 'Department batch stock product mismatch';
    END IF;

    IF v_department_batch_qty IS NULL OR v_department_batch_qty < v_qty THEN
      RAISE EXCEPTION 'Insufficient department batch stock';
    END IF;

    v_line_cost := v_qty * v_unit_cost;

    INSERT INTO public.stock_movements (
      movement_type,
      batch_id,
      product_id,
      quantity,
      unit_price,
      unit_cost,
      line_cost,
      department_id,
      created_by,
      notes
    ) VALUES (
      'sale',
      v_batch_id,
      v_product_id,
      v_qty,
      v_unit_price,
      v_unit_cost,
      v_line_cost,
      _department_id,
      auth.uid(),
      _notes
    )
    RETURNING * INTO v_movement;

    UPDATE public.batches
    SET quantity = v_batch_qty - v_qty
    WHERE id = v_batch_id;

    UPDATE public.department_batch_stock
    SET quantity = v_department_batch_qty - v_qty
    WHERE department_id = _department_id AND batch_id = v_batch_id;

    UPDATE public.department_stock
    SET quantity = v_department_qty - v_qty
    WHERE department_id = _department_id AND product_id = v_product_id;

    PERFORM set_config('app.rpc', 'true', true);

    SELECT COALESCE(SUM(quantity), 0)
    INTO v_total_stock
    FROM public.department_stock
    WHERE product_id = v_product_id;

    UPDATE public.products
    SET current_stock = v_total_stock
    WHERE id = v_product_id;

    v_line_total := v_qty * v_unit_price;
    v_margin := v_line_total - v_line_cost;
    v_subtotal := v_subtotal + v_line_total;

    INSERT INTO public.sale_items (
      sale_id,
      product_id,
      batch_id,
      quantity,
      unit_price,
      unit_cost,
      line_total,
      margin,
      movement_id
    ) VALUES (
      v_sale.id,
      v_product_id,
      v_batch_id,
      v_qty,
      v_unit_price,
      v_unit_cost,
      v_line_total,
      v_margin,
      v_movement.id
    );
  END LOOP;

  v_vat_amount := GREATEST((v_subtotal - v_discount), 0) * (v_vat_rate / 100);
  v_total := GREATEST((v_subtotal - v_discount), 0) + v_vat_amount;

  UPDATE public.sales
  SET
    subtotal = v_subtotal,
    discount = v_discount,
    vat_rate = v_vat_rate,
    vat_amount = v_vat_amount,
    tax = v_vat_amount,
    total = v_total
  WHERE id = v_sale.id
  RETURNING * INTO v_sale;

  RETURN v_sale;
END;
$$;

CREATE OR REPLACE FUNCTION public.create_sale(
  _department_id UUID,
  _items JSONB,
  _discount NUMERIC DEFAULT 0,
  _tax NUMERIC DEFAULT 0,
  _notes TEXT DEFAULT NULL,
  _vat_rate NUMERIC DEFAULT 0
)
RETURNS public.sales
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN public.rpc_sale_finalize(
    _department_id,
    _items,
    _discount,
    _tax,
    _notes,
    _vat_rate
  );
END;
$$;
