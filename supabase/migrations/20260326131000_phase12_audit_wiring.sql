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
  PERFORM set_config('app.rpc','true',true);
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

  PERFORM public.rpc_audit_log(
    'stock_entry',
    'stock_movement',
    v_movement.id,
    _department_id,
    _notes,
    jsonb_build_object(
      'movement_type', _movement_type,
      'batch_id', _batch_id,
      'product_id', _product_id,
      'quantity', _quantity,
      'unit_price', _unit_price
    )
  );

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
  PERFORM set_config('app.rpc','true',true);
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

  PERFORM public.rpc_audit_log(
    'stock_exit',
    'stock_movement',
    v_movement.id,
    _department_id,
    _notes,
    jsonb_build_object(
      'movement_type', _movement_type,
      'batch_id', _batch_id,
      'product_id', _product_id,
      'quantity', _quantity,
      'unit_price', _unit_price
    )
  );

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
  v_transfer_group_id UUID := gen_random_uuid();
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
  PERFORM set_config('app.rpc','true',true);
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
    transfer_group_id,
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
    v_transfer_group_id,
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
    transfer_group_id,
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
    v_transfer_group_id,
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

  PERFORM public.rpc_audit_log(
    'stock_transfer',
    'stock_transfer',
    v_transfer_group_id,
    _from_department_id,
    _notes,
    jsonb_build_object(
      'batch_id', _batch_id,
      'product_id', _product_id,
      'quantity', _quantity,
      'unit_price', _unit_price,
      'from_department_id', _from_department_id,
      'to_department_id', _to_department_id,
      'transfer_out_id', v_out.id,
      'transfer_in_id', v_in.id
    )
  );

  RETURN QUERY SELECT v_out.id, v_in.id;
END;
$$;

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

  PERFORM public.rpc_audit_log(
    'sale_finalize',
    'sale',
    v_sale.id,
    _department_id,
    _notes,
    jsonb_build_object(
      'discount', v_discount,
      'vat_rate', v_vat_rate,
      'vat_amount', v_vat_amount,
      'subtotal', v_subtotal,
      'total', v_total,
      'item_count', jsonb_array_length(_items)
    )
  );

  RETURN v_sale;
END;
$$;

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

  PERFORM public.rpc_audit_log(
    'import_job_create',
    'import_job',
    v_job_id,
    NULL,
    NULL,
    jsonb_build_object(
      'filename', _filename,
      'source_file_hash', _source_file_hash,
      'total_rows', v_total_rows
    )
  );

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

  PERFORM public.rpc_audit_log(
    'import_job_process',
    'import_job',
    _job_id,
    NULL,
    NULL,
    jsonb_build_object(
      'dry_run', _dry_run,
      'limit', _limit,
      'applied_rows', v_applied,
      'failed_rows', v_failed,
      'pending_rows', v_pending
    )
  );

  RETURN QUERY SELECT v_applied, v_failed, v_pending;
END;
$$;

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

  PERFORM public.rpc_audit_log(
    'batch_metadata_update',
    'batch',
    v_batch.id,
    NULL,
    _notes,
    jsonb_build_object(
      'batch_number', v_batch.batch_number,
      'expiry_date', v_batch.expiry_date
    )
  );

  RETURN v_batch;
END;
$$;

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

CREATE OR REPLACE FUNCTION public.audit_department_features_changes()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_action TEXT;
  v_payload JSONB;
BEGIN
  IF auth.uid() IS NULL THEN
    IF TG_OP = 'DELETE' THEN
      RETURN OLD;
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    v_action := CASE WHEN NEW.enabled THEN 'department_feature_enabled' ELSE 'department_feature_disabled' END;
    v_payload := jsonb_build_object('feature_key', NEW.feature_key, 'enabled', NEW.enabled);
    PERFORM public.rpc_audit_log(v_action, 'department_feature', NEW.id, NEW.department_id, NULL, v_payload);
    RETURN NEW;
  ELSIF TG_OP = 'UPDATE' THEN
    IF OLD.enabled IS DISTINCT FROM NEW.enabled THEN
      v_action := CASE WHEN NEW.enabled THEN 'department_feature_enabled' ELSE 'department_feature_disabled' END;
    ELSE
      v_action := 'department_feature_updated';
    END IF;
    v_payload := jsonb_build_object(
      'feature_key', NEW.feature_key,
      'old_enabled', OLD.enabled,
      'new_enabled', NEW.enabled
    );
    PERFORM public.rpc_audit_log(v_action, 'department_feature', NEW.id, NEW.department_id, NULL, v_payload);
    RETURN NEW;
  END IF;

  v_action := 'department_feature_deleted';
  v_payload := jsonb_build_object('feature_key', OLD.feature_key, 'enabled', OLD.enabled);
  PERFORM public.rpc_audit_log(v_action, 'department_feature', OLD.id, OLD.department_id, NULL, v_payload);
  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_department_features_changes ON public.department_features;
CREATE TRIGGER trg_audit_department_features_changes
AFTER INSERT OR UPDATE OR DELETE ON public.department_features
FOR EACH ROW
EXECUTE FUNCTION public.audit_department_features_changes();

CREATE OR REPLACE FUNCTION public.audit_user_roles_changes()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_action TEXT;
  v_payload JSONB;
BEGIN
  IF auth.uid() IS NULL THEN
    IF TG_OP = 'DELETE' THEN
      RETURN OLD;
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    v_action := 'user_role_assigned';
    v_payload := jsonb_build_object('user_id', NEW.user_id, 'role', NEW.role::text);
    PERFORM public.rpc_audit_log(v_action, 'user_role', NEW.id, NULL, NULL, v_payload);
    RETURN NEW;
  ELSIF TG_OP = 'UPDATE' THEN
    v_action := 'user_role_updated';
    v_payload := jsonb_build_object('user_id', NEW.user_id, 'old_role', OLD.role::text, 'new_role', NEW.role::text);
    PERFORM public.rpc_audit_log(v_action, 'user_role', NEW.id, NULL, NULL, v_payload);
    RETURN NEW;
  END IF;

  v_action := 'user_role_removed';
  v_payload := jsonb_build_object('user_id', OLD.user_id, 'role', OLD.role::text);
  PERFORM public.rpc_audit_log(v_action, 'user_role', OLD.id, NULL, NULL, v_payload);
  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_user_roles_changes ON public.user_roles;
CREATE TRIGGER trg_audit_user_roles_changes
AFTER INSERT OR UPDATE OR DELETE ON public.user_roles
FOR EACH ROW
EXECUTE FUNCTION public.audit_user_roles_changes();

CREATE OR REPLACE FUNCTION public.audit_user_departments_changes()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_action TEXT;
  v_payload JSONB;
BEGIN
  IF auth.uid() IS NULL THEN
    IF TG_OP = 'DELETE' THEN
      RETURN OLD;
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    v_action := 'user_department_assigned';
    v_payload := jsonb_build_object('user_id', NEW.user_id, 'is_primary', NEW.is_primary);
    PERFORM public.rpc_audit_log(v_action, 'user_department', NEW.id, NEW.department_id, NULL, v_payload);
    RETURN NEW;
  ELSIF TG_OP = 'UPDATE' THEN
    v_action := 'user_department_updated';
    v_payload := jsonb_build_object(
      'user_id', NEW.user_id,
      'old_department_id', OLD.department_id,
      'new_department_id', NEW.department_id,
      'old_is_primary', OLD.is_primary,
      'new_is_primary', NEW.is_primary
    );
    PERFORM public.rpc_audit_log(v_action, 'user_department', NEW.id, NEW.department_id, NULL, v_payload);
    RETURN NEW;
  END IF;

  v_action := 'user_department_removed';
  v_payload := jsonb_build_object('user_id', OLD.user_id, 'is_primary', OLD.is_primary);
  PERFORM public.rpc_audit_log(v_action, 'user_department', OLD.id, OLD.department_id, NULL, v_payload);
  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_user_departments_changes ON public.user_departments;
CREATE TRIGGER trg_audit_user_departments_changes
AFTER INSERT OR UPDATE OR DELETE ON public.user_departments
FOR EACH ROW
EXECUTE FUNCTION public.audit_user_departments_changes();
