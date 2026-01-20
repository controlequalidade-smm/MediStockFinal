-- Allow admins/super_admins to use finance module regardless of department feature flag
CREATE OR REPLACE FUNCTION public.create_sale(
  _department_id UUID,
  _items JSONB,
  _discount NUMERIC DEFAULT 0,
  _tax NUMERIC DEFAULT 0,
  _notes TEXT DEFAULT NULL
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
  v_margin NUMERIC;
  v_total NUMERIC := 0;
  v_movement public.stock_movements;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '28000';
  END IF;

  IF _department_id IS NULL THEN
    RAISE EXCEPTION 'Department is required';
  END IF;

  IF NOT (
    public.has_role(auth.uid(), 'admin'::app_role)
    OR public.has_role(auth.uid(), 'super_admin'::app_role)
    OR public.has_feature(_department_id, 'finance')
  ) THEN
    RAISE EXCEPTION 'Finance module disabled for department' USING ERRCODE = '42501';
  END IF;

  IF _items IS NULL OR jsonb_typeof(_items) <> 'array' OR jsonb_array_length(_items) = 0 THEN
    RAISE EXCEPTION 'Sale items are required';
  END IF;

  INSERT INTO public.sales (department_id, total, discount, tax, created_by)
  VALUES (_department_id, 0, COALESCE(_discount, 0), COALESCE(_tax, 0), auth.uid())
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

    SELECT COALESCE(unit_price, 0)
    INTO v_unit_cost
    FROM public.products
    WHERE id = v_product_id;

    v_movement := public.create_stock_movement(
      p_movement_type := 'sale',
      p_product_id := v_product_id,
      p_batch_id := v_batch_id,
      p_quantity := v_qty,
      p_unit_price := v_unit_price,
      p_department_id := _department_id,
      p_created_by := auth.uid(),
      p_notes := _notes
    );

    v_line_total := v_qty * v_unit_price;
    v_margin := v_line_total - (v_qty * v_unit_cost);
    v_total := v_total + v_line_total;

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

  UPDATE public.sales
  SET total = (v_total - COALESCE(_discount, 0) + COALESCE(_tax, 0))
  WHERE id = v_sale.id
  RETURNING * INTO v_sale;

  RETURN v_sale;
END;
$$;
