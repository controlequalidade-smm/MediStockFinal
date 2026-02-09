ALTER TABLE public.batches
ADD COLUMN IF NOT EXISTS unit_cost NUMERIC NOT NULL DEFAULT 0;

ALTER TABLE public.batches
DROP CONSTRAINT IF EXISTS batches_unit_cost_check;

ALTER TABLE public.batches
ADD CONSTRAINT batches_unit_cost_check CHECK (unit_cost >= 0) NOT VALID;

ALTER TABLE public.stock_movements
ADD COLUMN IF NOT EXISTS unit_cost NUMERIC NOT NULL DEFAULT 0;

ALTER TABLE public.stock_movements
ADD COLUMN IF NOT EXISTS line_cost NUMERIC NOT NULL DEFAULT 0;

ALTER TABLE public.stock_movements
DROP CONSTRAINT IF EXISTS stock_movements_unit_cost_check;

ALTER TABLE public.stock_movements
ADD CONSTRAINT stock_movements_unit_cost_check CHECK (unit_cost >= 0) NOT VALID;

ALTER TABLE public.stock_movements
DROP CONSTRAINT IF EXISTS stock_movements_line_cost_check;

ALTER TABLE public.stock_movements
ADD CONSTRAINT stock_movements_line_cost_check CHECK (line_cost >= 0) NOT VALID;

CREATE OR REPLACE FUNCTION public.rpc_stock_exit(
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
  v_department_qty INTEGER;
  v_total_stock INTEGER;
  v_department_batch_qty INTEGER;
  v_department_batch_product_id UUID;
  v_unit_cost NUMERIC;
  v_line_cost NUMERIC;
  v_movement public.stock_movements;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '28000';
  END IF;

  IF _movement_type IS NULL OR NOT (_movement_type = ANY (ARRAY['consumption', 'breakage', 'adjustment_negative'])) THEN
    RAISE EXCEPTION 'Invalid movement type';
  END IF;

  IF _quantity IS NULL OR _quantity <= 0 THEN
    RAISE EXCEPTION 'Quantity must be greater than zero';
  END IF;

  IF _unit_price IS NOT NULL AND _unit_price < 0 THEN
    RAISE EXCEPTION 'Unit price cannot be negative';
  END IF;

  IF _department_id IS NULL THEN
    RAISE EXCEPTION 'Department is required for stock exit';
  END IF;

  IF NOT (
    public.has_role(auth.uid(), 'admin'::app_role)
    OR public.has_role(auth.uid(), 'super_admin'::app_role)
    OR (
      (public.has_role(auth.uid(), 'pharmacy_manager'::app_role)
        OR public.has_role(auth.uid(), 'pharmacy_technician'::app_role))
      AND public.is_central_department(_department_id)
    )
    OR (
      public.has_role(auth.uid(), 'department_technician'::app_role)
      AND public.is_user_in_department(auth.uid(), _department_id)
    )
  ) THEN
    RAISE EXCEPTION 'Not authorized for stock exit' USING ERRCODE = '42501';
  END IF;

  SELECT quantity, unit_cost
  INTO v_batch_qty, v_unit_cost
  FROM public.batches
  WHERE id = _batch_id AND product_id = _product_id
  FOR UPDATE;

  IF v_batch_qty IS NULL THEN
    RAISE EXCEPTION 'Batch not found for product';
  END IF;

  IF v_batch_qty < _quantity THEN
    RAISE EXCEPTION 'Insufficient batch quantity';
  END IF;

  SELECT quantity
  INTO v_department_qty
  FROM public.department_stock
  WHERE department_id = _department_id AND product_id = _product_id
  FOR UPDATE;

  IF v_department_qty IS NULL OR v_department_qty < _quantity THEN
    RAISE EXCEPTION 'Insufficient department stock';
  END IF;

  INSERT INTO public.department_batch_stock (department_id, batch_id, product_id, quantity)
  VALUES (_department_id, _batch_id, _product_id, 0)
  ON CONFLICT (department_id, batch_id) DO NOTHING;

  SELECT quantity, product_id
  INTO v_department_batch_qty, v_department_batch_product_id
  FROM public.department_batch_stock
  WHERE department_id = _department_id AND batch_id = _batch_id
  FOR UPDATE;

  IF v_department_batch_product_id IS NOT NULL AND v_department_batch_product_id <> _product_id THEN
    RAISE EXCEPTION 'Department batch stock product mismatch';
  END IF;

  IF v_department_batch_qty IS NULL OR v_department_batch_qty < _quantity THEN
    RAISE EXCEPTION 'Insufficient department batch stock';
  END IF;

  v_line_cost := _quantity * v_unit_cost;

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
    _movement_type,
    _batch_id,
    _product_id,
    _quantity,
    _unit_price,
    v_unit_cost,
    v_line_cost,
    _department_id,
    auth.uid(),
    _notes
  )
  RETURNING * INTO v_movement;

  UPDATE public.batches
  SET quantity = v_batch_qty - _quantity
  WHERE id = _batch_id;

  UPDATE public.department_batch_stock
  SET quantity = v_department_batch_qty - _quantity
  WHERE department_id = _department_id AND batch_id = _batch_id;

  UPDATE public.department_stock
  SET quantity = v_department_qty - _quantity
  WHERE department_id = _department_id AND product_id = _product_id;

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

CREATE OR REPLACE FUNCTION public.rpc_stock_transfer(
  _batch_id UUID,
  _product_id UUID,
  _quantity INTEGER,
  _unit_price NUMERIC,
  _from_department_id UUID,
  _to_department_id UUID,
  _notes TEXT DEFAULT NULL
)
RETURNS TABLE (transfer_out_id UUID, transfer_in_id UUID)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_batch_qty INTEGER;
  v_from_qty INTEGER;
  v_to_qty INTEGER;
  v_total_stock INTEGER;
  v_from_batch_qty INTEGER;
  v_to_batch_qty INTEGER;
  v_from_batch_product_id UUID;
  v_to_batch_product_id UUID;
  v_unit_cost NUMERIC;
  v_line_cost NUMERIC;
  v_out public.stock_movements;
  v_in public.stock_movements;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '28000';
  END IF;

  IF _quantity IS NULL OR _quantity <= 0 THEN
    RAISE EXCEPTION 'Quantity must be greater than zero';
  END IF;

  IF _unit_price IS NOT NULL AND _unit_price < 0 THEN
    RAISE EXCEPTION 'Unit price cannot be negative';
  END IF;

  IF _from_department_id IS NULL OR _to_department_id IS NULL THEN
    RAISE EXCEPTION 'Both source and destination departments are required';
  END IF;

  IF _from_department_id = _to_department_id THEN
    RAISE EXCEPTION 'Source and destination departments must differ';
  END IF;

  IF NOT (
    public.has_role(auth.uid(), 'admin'::app_role)
    OR public.has_role(auth.uid(), 'super_admin'::app_role)
    OR public.has_role(auth.uid(), 'pharmacy_manager'::app_role)
    OR public.has_role(auth.uid(), 'pharmacy_technician'::app_role)
    OR (
      public.has_role(auth.uid(), 'department_technician'::app_role)
      AND (
        public.is_user_in_department(auth.uid(), _from_department_id)
        OR public.is_user_in_department(auth.uid(), _to_department_id)
      )
    )
  ) THEN
    RAISE EXCEPTION 'Not authorized for stock transfer' USING ERRCODE = '42501';
  END IF;

  SELECT quantity, unit_cost
  INTO v_batch_qty, v_unit_cost
  FROM public.batches
  WHERE id = _batch_id AND product_id = _product_id
  FOR UPDATE;

  IF v_batch_qty IS NULL THEN
    RAISE EXCEPTION 'Batch not found for product';
  END IF;

  IF v_batch_qty < _quantity THEN
    RAISE EXCEPTION 'Insufficient batch quantity';
  END IF;

  SELECT quantity
  INTO v_from_qty
  FROM public.department_stock
  WHERE department_id = _from_department_id AND product_id = _product_id
  FOR UPDATE;

  IF v_from_qty IS NULL OR v_from_qty < _quantity THEN
    RAISE EXCEPTION 'Insufficient source department stock';
  END IF;

  SELECT quantity
  INTO v_to_qty
  FROM public.department_stock
  WHERE department_id = _to_department_id AND product_id = _product_id
  FOR UPDATE;

  INSERT INTO public.department_batch_stock (department_id, batch_id, product_id, quantity)
  VALUES (_from_department_id, _batch_id, _product_id, 0)
  ON CONFLICT (department_id, batch_id) DO NOTHING;

  SELECT quantity, product_id
  INTO v_from_batch_qty, v_from_batch_product_id
  FROM public.department_batch_stock
  WHERE department_id = _from_department_id AND batch_id = _batch_id
  FOR UPDATE;

  IF v_from_batch_product_id IS NOT NULL AND v_from_batch_product_id <> _product_id THEN
    RAISE EXCEPTION 'Department batch stock product mismatch';
  END IF;

  IF v_from_batch_qty IS NULL OR v_from_batch_qty < _quantity THEN
    RAISE EXCEPTION 'Insufficient source department batch stock';
  END IF;

  INSERT INTO public.department_batch_stock (department_id, batch_id, product_id, quantity)
  VALUES (_to_department_id, _batch_id, _product_id, 0)
  ON CONFLICT (department_id, batch_id) DO NOTHING;

  SELECT quantity, product_id
  INTO v_to_batch_qty, v_to_batch_product_id
  FROM public.department_batch_stock
  WHERE department_id = _to_department_id AND batch_id = _batch_id
  FOR UPDATE;

  v_line_cost := _quantity * v_unit_cost;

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
    'transfer_out',
    _batch_id,
    _product_id,
    _quantity,
    _unit_price,
    v_unit_cost,
    v_line_cost,
    _from_department_id,
    auth.uid(),
    _notes
  )
  RETURNING * INTO v_out;

  UPDATE public.department_batch_stock
  SET quantity = v_from_batch_qty - _quantity
  WHERE department_id = _from_department_id AND batch_id = _batch_id;

  UPDATE public.department_stock
  SET quantity = v_from_qty - _quantity
  WHERE department_id = _from_department_id AND product_id = _product_id;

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
    'transfer_in',
    _batch_id,
    _product_id,
    _quantity,
    _unit_price,
    v_unit_cost,
    v_line_cost,
    _to_department_id,
    auth.uid(),
    _notes
  )
  RETURNING * INTO v_in;

  UPDATE public.department_batch_stock
  SET quantity = v_to_batch_qty + _quantity
  WHERE department_id = _to_department_id AND batch_id = _batch_id;

  IF v_to_qty IS NULL THEN
    INSERT INTO public.department_stock (department_id, product_id, quantity)
    VALUES (_to_department_id, _product_id, _quantity);
  ELSE
    UPDATE public.department_stock
    SET quantity = v_to_qty + _quantity
    WHERE department_id = _to_department_id AND product_id = _product_id;
  END IF;

  SELECT COALESCE(SUM(quantity), 0)
  INTO v_total_stock
  FROM public.department_stock
  WHERE product_id = _product_id;

  UPDATE public.products
  SET current_stock = v_total_stock
  WHERE id = _product_id;

  RETURN QUERY SELECT v_out.id, v_in.id;
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_requisition_fulfill(
  _requisition_id UUID,
  _source_department_id UUID,
  _notes TEXT DEFAULT NULL
)
RETURNS public.requisitions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_requisition public.requisitions;
  v_item public.requisition_items;
  v_batch_id UUID;
  v_batch_qty INTEGER;
  v_source_qty INTEGER;
  v_target_qty INTEGER;
  v_total_stock INTEGER;
  v_source_batch_qty INTEGER;
  v_target_batch_qty INTEGER;
  v_source_batch_product_id UUID;
  v_target_batch_product_id UUID;
  v_has_coverage BOOLEAN;
  v_unit_cost NUMERIC;
  v_line_cost NUMERIC;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '28000';
  END IF;

  IF _source_department_id IS NULL THEN
    RAISE EXCEPTION 'Source department is required';
  END IF;

  SELECT *
  INTO v_requisition
  FROM public.requisitions
  WHERE id = _requisition_id
  FOR UPDATE;

  IF v_requisition IS NULL THEN
    RAISE EXCEPTION 'Requisition not found';
  END IF;

  IF v_requisition.status <> 'approved' THEN
    RAISE EXCEPTION 'Requisition is not approved';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.pharmacy_coverage pc
    WHERE pc.user_id = auth.uid()
      AND pc.department_id = v_requisition.department_id
  )
  INTO v_has_coverage;

  IF NOT (
    public.has_role(auth.uid(), 'admin'::app_role)
    OR public.has_role(auth.uid(), 'super_admin'::app_role)
    OR (
      public.has_role(auth.uid(), 'pharmacy_manager'::app_role)
      AND v_has_coverage
    )
    OR (
      public.has_role(auth.uid(), 'pharmacy_technician'::app_role)
      AND v_has_coverage
      AND public.is_user_in_department(auth.uid(), _source_department_id)
    )
  ) THEN
    RAISE EXCEPTION 'Not authorized to fulfill requisitions' USING ERRCODE = '42501';
  END IF;

  FOR v_item IN
    SELECT *
    FROM public.requisition_items
    WHERE requisition_id = _requisition_id
    ORDER BY created_at
  LOOP
    IF v_item.quantity_approved IS NULL THEN
      RAISE EXCEPTION 'Approved quantity missing for requisition item';
    END IF;

    IF v_item.quantity_approved <= 0 THEN
      CONTINUE;
    END IF;

    SELECT id, quantity, unit_cost
    INTO v_batch_id, v_batch_qty, v_unit_cost
    FROM public.batches
    WHERE product_id = v_item.product_id AND quantity >= v_item.quantity_approved
    ORDER BY expiry_date NULLS LAST, created_at
    LIMIT 1
    FOR UPDATE;

    IF v_batch_id IS NULL THEN
      RAISE EXCEPTION 'No batch has sufficient quantity';
    END IF;

    SELECT quantity
    INTO v_source_qty
    FROM public.department_stock
    WHERE department_id = _source_department_id AND product_id = v_item.product_id
    FOR UPDATE;

    IF v_source_qty IS NULL OR v_source_qty < v_item.quantity_approved THEN
      RAISE EXCEPTION 'Insufficient source department stock';
    END IF;

    SELECT quantity, product_id
    INTO v_source_batch_qty, v_source_batch_product_id
    FROM public.department_batch_stock
    WHERE department_id = _source_department_id AND batch_id = v_batch_id
    FOR UPDATE;

    IF v_source_batch_qty IS NULL THEN
      RAISE EXCEPTION 'Insufficient source department batch stock';
    END IF;

    IF v_source_batch_product_id IS NOT NULL AND v_source_batch_product_id <> v_item.product_id THEN
      RAISE EXCEPTION 'Department batch stock product mismatch';
    END IF;

    IF v_source_batch_qty < v_item.quantity_approved THEN
      RAISE EXCEPTION 'Insufficient source department batch stock';
    END IF;

    SELECT quantity
    INTO v_target_qty
    FROM public.department_stock
    WHERE department_id = v_requisition.department_id AND product_id = v_item.product_id
    FOR UPDATE;

    INSERT INTO public.department_batch_stock (department_id, batch_id, product_id, quantity)
    VALUES (v_requisition.department_id, v_batch_id, v_item.product_id, 0)
    ON CONFLICT (department_id, batch_id) DO NOTHING;

    SELECT quantity, product_id
    INTO v_target_batch_qty, v_target_batch_product_id
    FROM public.department_batch_stock
    WHERE department_id = v_requisition.department_id AND batch_id = v_batch_id
    FOR UPDATE;

    IF v_target_batch_product_id IS NOT NULL AND v_target_batch_product_id <> v_item.product_id THEN
      RAISE EXCEPTION 'Department batch stock product mismatch';
    END IF;

    UPDATE public.department_stock
    SET quantity = v_source_qty - v_item.quantity_approved
    WHERE department_id = _source_department_id AND product_id = v_item.product_id;

    UPDATE public.department_batch_stock
    SET quantity = v_source_batch_qty - v_item.quantity_approved
    WHERE department_id = _source_department_id AND batch_id = v_batch_id;

    IF v_target_qty IS NULL THEN
      INSERT INTO public.department_stock (department_id, product_id, quantity)
      VALUES (v_requisition.department_id, v_item.product_id, v_item.quantity_approved);
    ELSE
      UPDATE public.department_stock
      SET quantity = v_target_qty + v_item.quantity_approved
      WHERE department_id = v_requisition.department_id AND product_id = v_item.product_id;
    END IF;

    UPDATE public.department_batch_stock
    SET quantity = v_target_batch_qty + v_item.quantity_approved
    WHERE department_id = v_requisition.department_id AND batch_id = v_batch_id;

    v_line_cost := v_item.quantity_approved * v_unit_cost;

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
      'transfer_out',
      v_batch_id,
      v_item.product_id,
      v_item.quantity_approved,
      NULL,
      v_unit_cost,
      v_line_cost,
      _source_department_id,
      auth.uid(),
      _notes
    );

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
      'transfer_in',
      v_batch_id,
      v_item.product_id,
      v_item.quantity_approved,
      NULL,
      v_unit_cost,
      v_line_cost,
      v_requisition.department_id,
      auth.uid(),
      _notes
    );

    SELECT COALESCE(SUM(quantity), 0)
    INTO v_total_stock
    FROM public.department_stock
    WHERE product_id = v_item.product_id;

    UPDATE public.products
    SET current_stock = v_total_stock
    WHERE id = v_item.product_id;
  END LOOP;

  UPDATE public.requisitions
  SET status = 'fulfilled'
  WHERE id = _requisition_id
  RETURNING * INTO v_requisition;

  RETURN v_requisition;
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_sale_finalize(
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
  v_line_cost NUMERIC;
  v_margin NUMERIC;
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

  IF NOT public.has_feature(_department_id, 'finance') THEN
    RAISE EXCEPTION 'Finance module disabled for department' USING ERRCODE = '42501';
  END IF;

  IF _items IS NULL OR jsonb_typeof(_items) <> 'array' OR jsonb_array_length(_items) = 0 THEN
    RAISE EXCEPTION 'Sale items are required';
  END IF;

  IF NOT (
    public.has_role(auth.uid(), 'admin'::app_role)
    OR public.has_role(auth.uid(), 'super_admin'::app_role)
    OR public.has_role(auth.uid(), 'pharmacy_manager'::app_role)
    OR public.has_role(auth.uid(), 'pharmacy_technician'::app_role)
    OR public.is_user_in_department(auth.uid(), _department_id)
  ) THEN
    RAISE EXCEPTION 'Not authorized for sale' USING ERRCODE = '42501';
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

    SELECT COALESCE(SUM(quantity), 0)
    INTO v_total_stock
    FROM public.department_stock
    WHERE product_id = v_product_id;

    UPDATE public.products
    SET current_stock = v_total_stock
    WHERE id = v_product_id;

    v_line_total := v_qty * v_unit_price;
    v_margin := v_line_total - v_line_cost;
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

CREATE OR REPLACE VIEW public.v_inventory_valuation_department AS
SELECT
  dbs.department_id,
  dbs.product_id,
  COALESCE(SUM(dbs.quantity * b.unit_cost), 0) AS valuation
FROM public.department_batch_stock dbs
JOIN public.batches b
  ON b.id = dbs.batch_id
GROUP BY dbs.department_id, dbs.product_id;

CREATE OR REPLACE VIEW public.v_monthly_consumption_value AS
SELECT
  department_id,
  date_trunc('month', created_at) AS month,
  COALESCE(SUM(line_cost), 0) AS total_line_cost
FROM public.stock_movements
WHERE movement_type IN ('consumption', 'breakage', 'adjustment_negative')
GROUP BY department_id, date_trunc('month', created_at);

CREATE OR REPLACE VIEW public.v_monthly_transfer_value AS
SELECT
  department_id,
  date_trunc('month', created_at) AS month,
  COALESCE(SUM(line_cost), 0) AS total_line_cost
FROM public.stock_movements
WHERE movement_type IN ('transfer_out', 'transfer_in')
GROUP BY department_id, date_trunc('month', created_at);
