CREATE TEMP TABLE temp_phase6_ids (
  user_id UUID,
  central_id UUID,
  dept_a_id UUID,
  product_id UUID,
  batch_id UUID,
  central_stock_before NUMERIC
);

DO $$
DECLARE
  v_user_id UUID := 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  v_instance_id UUID;
  v_central_id UUID;
  v_dept_a_id UUID;
  v_product_id UUID;
  v_batch_id UUID := gen_random_uuid();
  v_sku TEXT := 'SKU-X-' || substring(replace(gen_random_uuid()::text, '-', ''), 1, 8);
  v_batch_number TEXT := 'BATCH-' || substring(replace(gen_random_uuid()::text, '-', ''), 1, 8);
BEGIN
  PERFORM set_config('app.rpc', 'true', true);

  DELETE FROM public.sale_items
  WHERE sale_id IN (
    SELECT id FROM public.sales WHERE created_by = v_user_id
  );
  DELETE FROM public.sales WHERE created_by = v_user_id;
  DELETE FROM public.stock_movements WHERE created_by = v_user_id;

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
    'phase6@example.com',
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

  SELECT id INTO v_central_id
  FROM public.departments
  WHERE type = 'central_warehouse'
  ORDER BY created_at
  LIMIT 1;

  IF v_central_id IS NULL THEN
    INSERT INTO public.departments (name, type, is_central_warehouse)
    VALUES ('Central Warehouse', 'central_warehouse', true)
    RETURNING id INTO v_central_id;
  END IF;

  UPDATE public.departments
  SET is_central_warehouse = true
  WHERE id = v_central_id;

  INSERT INTO public.departments (name, type)
  VALUES ('Dept A', 'clinical')
  ON CONFLICT DO NOTHING
  RETURNING id INTO v_dept_a_id;

  IF v_dept_a_id IS NULL THEN
    SELECT id INTO v_dept_a_id
    FROM public.departments
    WHERE name = 'Dept A'
    ORDER BY created_at
    LIMIT 1;
  END IF;

  INSERT INTO public.department_features (department_id, feature_key, enabled)
  VALUES (v_dept_a_id, 'finance', true)
  ON CONFLICT (department_id, feature_key) DO UPDATE
  SET enabled = EXCLUDED.enabled;

  INSERT INTO public.products (name, sku, unit_price)
  VALUES ('Prod X', v_sku, 500)
  RETURNING id INTO v_product_id;

  BEGIN
    INSERT INTO public.batches (product_id, batch_number, quantity, unit_cost)
    VALUES (v_product_id, 'INVALID-UNIT-COST-0', 1, 0);
    RAISE EXCEPTION 'Expected unit_cost > 0';
  EXCEPTION WHEN others THEN
    IF SQLSTATE NOT IN ('23514','23502') THEN
      RAISE;
    END IF;
  END;

  BEGIN
    INSERT INTO public.batches (product_id, batch_number, quantity)
    VALUES (v_product_id, 'INVALID-UNIT-COST-NULL', 1);
    RAISE EXCEPTION 'Expected unit_cost required';
  EXCEPTION WHEN others THEN
    IF SQLSTATE NOT IN ('23514','23502') THEN
      RAISE;
    END IF;
  END;

  INSERT INTO public.batches (id, product_id, batch_number, quantity, unit_cost)
  VALUES (v_batch_id, v_product_id, v_batch_number, 100, 100)
  ON CONFLICT (id) DO UPDATE
  SET unit_cost = EXCLUDED.unit_cost, quantity = EXCLUDED.quantity;

  INSERT INTO public.department_stock (department_id, product_id, quantity)
  VALUES (v_central_id, v_product_id, 100)
  ON CONFLICT (department_id, product_id) DO UPDATE
  SET quantity = EXCLUDED.quantity;

  INSERT INTO public.department_batch_stock (department_id, batch_id, product_id, quantity)
  VALUES (v_central_id, v_batch_id, v_product_id, 100)
  ON CONFLICT (department_id, batch_id) DO UPDATE
  SET quantity = EXCLUDED.quantity;

  INSERT INTO temp_phase6_ids (user_id, central_id, dept_a_id, product_id, batch_id, central_stock_before)
  VALUES (
    v_user_id,
    v_central_id,
    v_dept_a_id,
    v_product_id,
    v_batch_id,
    (SELECT stock_value_mzn FROM public.v_finance_central_stock_valuation_now)
  );
END $$;

SELECT set_config('request.jwt.claim.sub', user_id::text, false)
FROM temp_phase6_ids;

SELECT set_config('request.jwt.claims', json_build_object('sub', user_id)::text, false)
FROM temp_phase6_ids;

SELECT public.rpc_stock_transfer(
  (SELECT batch_id FROM temp_phase6_ids),
  (SELECT product_id FROM temp_phase6_ids),
  30,
  NULL,
  (SELECT central_id FROM temp_phase6_ids),
  (SELECT dept_a_id FROM temp_phase6_ids),
  NULL
);

SELECT public.rpc_stock_exit(
  'consumption',
  (SELECT batch_id FROM temp_phase6_ids),
  (SELECT product_id FROM temp_phase6_ids),
  5,
  NULL,
  (SELECT dept_a_id FROM temp_phase6_ids),
  NULL
);

SELECT public.rpc_sale_finalize(
  (SELECT dept_a_id FROM temp_phase6_ids),
  jsonb_build_array(
    jsonb_build_object(
      'product_id', (SELECT product_id FROM temp_phase6_ids),
      'batch_id', (SELECT batch_id FROM temp_phase6_ids),
      'quantity', 4,
      'unit_price', 500
    )
  ),
  0,
  0,
  NULL
);

UPDATE public.stock_movements
SET created_at = '2000-01-15'::timestamptz
WHERE created_by = (SELECT user_id FROM temp_phase6_ids)
  AND product_id = (SELECT product_id FROM temp_phase6_ids)
  AND created_at >= now() - interval '1 day';

DO $$
DECLARE
  v_month DATE := '2000-01-01'::date;
  v_central UUID := (SELECT central_id FROM temp_phase6_ids);
  v_dept UUID := (SELECT dept_a_id FROM temp_phase6_ids);
  v_outbound NUMERIC;
  v_inbound NUMERIC;
  v_consumed_qty INTEGER;
  v_consumed_val NUMERIC;
  v_sold_qty INTEGER;
  v_cogs NUMERIC;
  v_val_qty INTEGER;
  v_val_mzn NUMERIC;
  v_pair_qty INTEGER;
  v_pair_val NUMERIC;
  v_central_stock_val NUMERIC;
  v_central_stock_before NUMERIC;
  v_central_expected NUMERIC;
BEGIN
  SELECT COALESCE(SUM(value_mzn), 0)
  INTO v_outbound
  FROM public.v_finance_department_transfers_monthly
  WHERE month = v_month
    AND direction = 'outbound'
    AND from_department_id = v_central;

  IF v_outbound <> 3000 THEN
    RAISE EXCEPTION 'Outbound mismatch: %', v_outbound;
  END IF;

  SELECT COALESCE(SUM(value_mzn), 0)
  INTO v_inbound
  FROM public.v_finance_department_transfers_monthly
  WHERE month = v_month
    AND direction = 'inbound'
    AND to_department_id = v_dept;

  IF v_inbound <> 3000 THEN
    RAISE EXCEPTION 'Inbound mismatch: %', v_inbound;
  END IF;

  SELECT qty_total, value_mzn
  INTO v_pair_qty, v_pair_val
  FROM public.v_finance_transfers_pairwise_monthly
  WHERE month = v_month
    AND from_department_id = v_central
    AND to_department_id = v_dept;

  IF v_pair_qty <> 30 OR v_pair_val <> 3000 THEN
    RAISE EXCEPTION 'Pairwise transfer mismatch: qty %, val %', v_pair_qty, v_pair_val;
  END IF;

  SELECT consumed_qty_total, consumed_value_mzn
  INTO v_consumed_qty, v_consumed_val
  FROM public.v_finance_department_consumption_monthly
  WHERE month = v_month AND department_id = v_dept;

  IF v_consumed_qty <> 5 OR v_consumed_val <> 500 THEN
    RAISE EXCEPTION 'Consumption mismatch: qty %, val %', v_consumed_qty, v_consumed_val;
  END IF;

  SELECT sold_qty_total, cogs_mzn
  INTO v_sold_qty, v_cogs
  FROM public.v_finance_department_sales_monthly
  WHERE month = v_month AND department_id = v_dept;

  IF v_sold_qty <> 4 OR v_cogs <> 400 THEN
    RAISE EXCEPTION 'Sales COGS mismatch: qty %, cogs %', v_sold_qty, v_cogs;
  END IF;

  SELECT stock_qty_total, stock_value_mzn
  INTO v_val_qty, v_val_mzn
  FROM public.v_finance_department_stock_valuation_product
  WHERE department_id = v_dept
    AND product_id = (SELECT product_id FROM temp_phase6_ids);

  IF v_val_qty <> 21 OR v_val_mzn <> 2100 THEN
    RAISE EXCEPTION 'Valuation mismatch: qty %, val %', v_val_qty, v_val_mzn;
  END IF;

  SELECT stock_value_mzn
  INTO v_central_stock_val
  FROM public.v_finance_central_stock_valuation_now;

  SELECT central_stock_before
  INTO v_central_stock_before
  FROM temp_phase6_ids;

  SELECT COALESCE(SUM(dbs.quantity * b.unit_cost), 0)
  INTO v_central_expected
  FROM public.department_batch_stock dbs
  JOIN public.batches b ON b.id = dbs.batch_id
  WHERE dbs.department_id = v_central;

  IF v_central_stock_val <= 0 THEN
    RAISE EXCEPTION 'Central valuation must be > 0';
  END IF;

  IF v_central_stock_val <> v_central_expected THEN
    RAISE EXCEPTION 'Central valuation mismatch: %', v_central_stock_val;
  END IF;

  IF v_central_stock_val <> v_central_stock_before - 3000 THEN
    RAISE EXCEPTION 'Central valuation mismatch: %', v_central_stock_val;
  END IF;
END $$;
