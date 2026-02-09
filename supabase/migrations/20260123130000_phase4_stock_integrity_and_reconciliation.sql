CREATE TABLE IF NOT EXISTS public.department_batch_stock (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  department_id UUID NOT NULL REFERENCES public.departments(id) ON DELETE CASCADE,
  batch_id UUID NOT NULL REFERENCES public.batches(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  quantity INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  UNIQUE (department_id, batch_id)
);

CREATE INDEX IF NOT EXISTS idx_department_batch_stock_department_product
  ON public.department_batch_stock(department_id, product_id);
CREATE INDEX IF NOT EXISTS idx_department_batch_stock_batch_id
  ON public.department_batch_stock(batch_id);
CREATE INDEX IF NOT EXISTS idx_department_batch_stock_product_batch
  ON public.department_batch_stock(product_id, batch_id);

ALTER TABLE public.department_batch_stock ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Read department batch stock"
ON public.department_batch_stock
FOR SELECT
TO authenticated
USING (
  public.has_role(auth.uid(), 'admin'::app_role)
  OR public.has_role(auth.uid(), 'super_admin'::app_role)
  OR public.has_role(auth.uid(), 'pharmacy_manager'::app_role)
  OR public.has_role(auth.uid(), 'pharmacy_technician'::app_role)
  OR public.has_role(auth.uid(), 'manager'::app_role)
  OR public.is_user_in_department(auth.uid(), department_id)
);

CREATE POLICY "Deny inserts on department_batch_stock"
ON public.department_batch_stock
FOR INSERT
TO authenticated
WITH CHECK (false);

CREATE POLICY "Deny updates on department_batch_stock"
ON public.department_batch_stock
FOR UPDATE
TO authenticated
USING (false)
WITH CHECK (false);

CREATE POLICY "Deny deletes on department_batch_stock"
ON public.department_batch_stock
FOR DELETE
TO authenticated
USING (false);

ALTER TABLE public.department_stock
  ADD CONSTRAINT department_stock_quantity_non_negative CHECK (quantity >= 0) NOT VALID;

ALTER TABLE public.batches
  ADD CONSTRAINT batches_quantity_non_negative CHECK (quantity >= 0) NOT VALID;

ALTER TABLE public.products
  ADD CONSTRAINT products_current_stock_non_negative CHECK (current_stock >= 0) NOT VALID;

ALTER TABLE public.department_batch_stock
  ADD CONSTRAINT department_batch_stock_quantity_non_negative CHECK (quantity >= 0) NOT VALID;

CREATE OR REPLACE FUNCTION public.rpc_stock_entry(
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
  v_total_stock INTEGER;
  v_department_batch_qty INTEGER;
  v_department_batch_product_id UUID;
  v_movement public.stock_movements;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '28000';
  END IF;

  IF _movement_type IS NULL OR NOT (_movement_type = ANY (ARRAY['purchase', 'return', 'adjustment_positive'])) THEN
    RAISE EXCEPTION 'Invalid movement type';
  END IF;

  IF _quantity IS NULL OR _quantity <= 0 THEN
    RAISE EXCEPTION 'Quantity must be greater than zero';
  END IF;

  IF _unit_price IS NOT NULL AND _unit_price < 0 THEN
    RAISE EXCEPTION 'Unit price cannot be negative';
  END IF;

  IF _department_id IS NULL THEN
    RAISE EXCEPTION 'Department is required for stock entry';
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
    RAISE EXCEPTION 'Not authorized for stock entry' USING ERRCODE = '42501';
  END IF;

  SELECT quantity
  INTO v_batch_qty
  FROM public.batches
  WHERE id = _batch_id AND product_id = _product_id
  FOR UPDATE;

  IF v_batch_qty IS NULL THEN
    RAISE EXCEPTION 'Batch not found for product';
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

  UPDATE public.batches
  SET quantity = v_batch_qty + _quantity
  WHERE id = _batch_id;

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

  UPDATE public.department_batch_stock
  SET quantity = v_department_batch_qty + _quantity
  WHERE department_id = _department_id AND batch_id = _batch_id;

  INSERT INTO public.department_stock (department_id, product_id, quantity)
  VALUES (_department_id, _product_id, _quantity)
  ON CONFLICT (department_id, product_id)
  DO UPDATE SET quantity = public.department_stock.quantity + _quantity;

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

  SELECT quantity
  INTO v_batch_qty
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

  SELECT quantity
  INTO v_batch_qty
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
    'transfer_out',
    _batch_id,
    _product_id,
    _quantity,
    _unit_price,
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
    department_id,
    created_by,
    notes
  ) VALUES (
    'transfer_in',
    _batch_id,
    _product_id,
    _quantity,
    _unit_price,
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
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '28000';
  END IF;

  IF NOT (
    public.has_role(auth.uid(), 'admin'::app_role)
    OR public.has_role(auth.uid(), 'super_admin'::app_role)
    OR public.has_role(auth.uid(), 'pharmacy_manager'::app_role)
  ) THEN
    RAISE EXCEPTION 'Not authorized to fulfill requisitions' USING ERRCODE = '42501';
  END IF;

  IF _source_department_id IS NULL THEN
    RAISE EXCEPTION 'Source department is required';
  END IF;

  IF NOT public.is_central_department(_source_department_id) THEN
    RAISE EXCEPTION 'Source department must be central warehouse';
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

    SELECT id, quantity
    INTO v_batch_id, v_batch_qty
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

    SELECT quantity
    INTO v_target_qty
    FROM public.department_stock
    WHERE department_id = v_requisition.department_id AND product_id = v_item.product_id
    FOR UPDATE;

    INSERT INTO public.department_batch_stock (department_id, batch_id, product_id, quantity)
    VALUES (_source_department_id, v_batch_id, v_item.product_id, 0)
    ON CONFLICT (department_id, batch_id) DO NOTHING;

    SELECT quantity, product_id
    INTO v_source_batch_qty, v_source_batch_product_id
    FROM public.department_batch_stock
    WHERE department_id = _source_department_id AND batch_id = v_batch_id
    FOR UPDATE;

    IF v_source_batch_product_id IS NOT NULL AND v_source_batch_product_id <> v_item.product_id THEN
      RAISE EXCEPTION 'Department batch stock product mismatch';
    END IF;

    IF v_source_batch_qty IS NULL OR v_source_batch_qty < v_item.quantity_approved THEN
      RAISE EXCEPTION 'Insufficient source department batch stock';
    END IF;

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
      'transfer_out',
      v_batch_id,
      v_item.product_id,
      v_item.quantity_approved,
      NULL,
      _source_department_id,
      auth.uid(),
      _notes
    );

    UPDATE public.department_batch_stock
    SET quantity = v_source_batch_qty - v_item.quantity_approved
    WHERE department_id = _source_department_id AND batch_id = v_batch_id;

    UPDATE public.department_stock
    SET quantity = v_source_qty - v_item.quantity_approved
    WHERE department_id = _source_department_id AND product_id = v_item.product_id;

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
      'transfer_in',
      v_batch_id,
      v_item.product_id,
      v_item.quantity_approved,
      NULL,
      v_requisition.department_id,
      auth.uid(),
      _notes
    );

    UPDATE public.department_batch_stock
    SET quantity = v_target_batch_qty + v_item.quantity_approved
    WHERE department_id = v_requisition.department_id AND batch_id = v_batch_id;

    IF v_target_qty IS NULL THEN
      INSERT INTO public.department_stock (department_id, product_id, quantity)
      VALUES (v_requisition.department_id, v_item.product_id, v_item.quantity_approved);
    ELSE
      UPDATE public.department_stock
      SET quantity = v_target_qty + v_item.quantity_approved
      WHERE department_id = v_requisition.department_id AND product_id = v_item.product_id;
    END IF;

    SELECT COALESCE(SUM(quantity), 0)
    INTO v_total_stock
    FROM public.department_stock
    WHERE product_id = v_item.product_id;

    UPDATE public.products
    SET current_stock = v_total_stock
    WHERE id = v_item.product_id;
  END LOOP;

  UPDATE public.requisitions
  SET status = 'completed'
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

    SELECT COALESCE(unit_price, 0)
    INTO v_unit_cost
    FROM public.products
    WHERE id = v_product_id;

    SELECT quantity
    INTO v_batch_qty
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
      'sale',
      v_batch_id,
      v_product_id,
      v_qty,
      v_unit_price,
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

CREATE OR REPLACE VIEW public.v_stock_reconciliation_department AS
SELECT
  COALESCE(ds.department_id, sm.department_id) AS department_id,
  COALESCE(ds.product_id, sm.product_id) AS product_id,
  COALESCE(ds.quantity, 0) AS department_stock_qty,
  COALESCE(sm.computed_qty_from_movements, 0) AS computed_qty_from_movements,
  COALESCE(ds.quantity, 0) - COALESCE(sm.computed_qty_from_movements, 0) AS delta,
  (COALESCE(ds.quantity, 0) - COALESCE(sm.computed_qty_from_movements, 0) = 0) AS is_match
FROM public.department_stock ds
FULL OUTER JOIN (
  SELECT
    department_id,
    product_id,
    SUM(
      CASE
        WHEN movement_type IN ('purchase', 'transfer_in', 'adjustment_positive', 'transfer_reversal') THEN quantity
        WHEN movement_type IN ('sale', 'consumption', 'breakage', 'transfer_out', 'adjustment_negative') THEN -quantity
        ELSE 0
      END
    ) AS computed_qty_from_movements
  FROM public.stock_movements
  GROUP BY department_id, product_id
) sm
  ON sm.department_id = ds.department_id
  AND sm.product_id = ds.product_id;

CREATE OR REPLACE VIEW public.v_stock_reconciliation_product AS
WITH department_totals AS (
  SELECT product_id, SUM(quantity) AS total_qty
  FROM public.department_stock
  GROUP BY product_id
)
SELECT
  p.id AS product_id,
  COALESCE(p.current_stock, 0) AS current_stock,
  COALESCE(dt.total_qty, 0) AS total_qty_from_department_stock,
  COALESCE(p.current_stock, 0) - COALESCE(dt.total_qty, 0) AS delta,
  (COALESCE(p.current_stock, 0) - COALESCE(dt.total_qty, 0) = 0) AS is_match
FROM public.products p
LEFT JOIN department_totals dt ON dt.product_id = p.id;

CREATE OR REPLACE VIEW public.v_stock_reconciliation_department_batch AS
SELECT
  COALESCE(dbs.department_id, sm.department_id) AS department_id,
  COALESCE(dbs.product_id, sm.product_id) AS product_id,
  COALESCE(dbs.batch_id, sm.batch_id) AS batch_id,
  b.batch_number,
  b.expiry_date,
  COALESCE(dbs.quantity, 0) AS department_batch_qty,
  COALESCE(sm.computed_qty_from_movements, 0) AS computed_qty_from_movements,
  COALESCE(dbs.quantity, 0) - COALESCE(sm.computed_qty_from_movements, 0) AS delta,
  (COALESCE(dbs.quantity, 0) - COALESCE(sm.computed_qty_from_movements, 0) = 0) AS is_match
FROM public.department_batch_stock dbs
FULL OUTER JOIN (
  SELECT
    department_id,
    product_id,
    batch_id,
    SUM(
      CASE
        WHEN movement_type IN ('purchase', 'transfer_in', 'adjustment_positive', 'transfer_reversal') THEN quantity
        WHEN movement_type IN ('sale', 'consumption', 'breakage', 'transfer_out', 'adjustment_negative') THEN -quantity
        ELSE 0
      END
    ) AS computed_qty_from_movements
  FROM public.stock_movements
  GROUP BY department_id, product_id, batch_id
) sm
  ON sm.department_id = dbs.department_id
  AND sm.product_id = dbs.product_id
  AND sm.batch_id = dbs.batch_id
LEFT JOIN public.batches b
  ON b.id = COALESCE(dbs.batch_id, sm.batch_id);

CREATE OR REPLACE FUNCTION public.rpc_stock_reconciliation_report()
RETURNS TABLE (
  department_id UUID,
  product_id UUID,
  department_stock_qty INTEGER,
  computed_qty_from_movements INTEGER,
  delta INTEGER,
  is_match BOOLEAN
)
LANGUAGE sql
AS $$
  SELECT
    department_id,
    product_id,
    department_stock_qty,
    computed_qty_from_movements,
    delta,
    is_match
  FROM public.v_stock_reconciliation_department;
$$;

CREATE OR REPLACE FUNCTION public.rpc_stock_reconciliation_report_batch()
RETURNS TABLE (
  department_id UUID,
  product_id UUID,
  batch_id UUID,
  batch_number TEXT,
  expiry_date DATE,
  department_batch_qty INTEGER,
  computed_qty_from_movements INTEGER,
  delta INTEGER,
  is_match BOOLEAN
)
LANGUAGE sql
AS $$
  SELECT
    department_id,
    product_id,
    batch_id,
    batch_number,
    expiry_date,
    department_batch_qty,
    computed_qty_from_movements,
    delta,
    is_match
  FROM public.v_stock_reconciliation_department_batch;
$$;
