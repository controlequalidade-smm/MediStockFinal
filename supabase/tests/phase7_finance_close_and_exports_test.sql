CREATE TEMP TABLE temp_phase7_ids (
  user_id UUID,
  central_id UUID,
  dept_a_id UUID,
  product_id UUID,
  batch_id UUID
);

DO $$
DECLARE
  v_user_id UUID := 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
  v_instance_id UUID;
  v_central_id UUID;
  v_dept_a_id UUID;
  v_product_id UUID;
  v_batch_id UUID := gen_random_uuid();
  v_sku TEXT := 'SKU-P7-' || substring(replace(gen_random_uuid()::text, '-', ''), 1, 8);
  v_batch_number TEXT := 'BATCH-P7-' || substring(replace(gen_random_uuid()::text, '-', ''), 1, 8);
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
    'phase7@example.com',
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
  VALUES ('Prod P7', v_sku, 500)
  RETURNING id INTO v_product_id;
  INSERT INTO public.batches (id, product_id, batch_number, quantity, unit_cost)
  VALUES (v_batch_id, v_product_id, v_batch_number, 0, 100)
  ON CONFLICT (id) DO UPDATE
  SET unit_cost = EXCLUDED.unit_cost, quantity = EXCLUDED.quantity;
  INSERT INTO temp_phase7_ids (user_id, central_id, dept_a_id, product_id, batch_id)
  VALUES (v_user_id, v_central_id, v_dept_a_id, v_product_id, v_batch_id);
END $$;

SELECT set_config('request.jwt.claim.sub', user_id::text, false)
FROM temp_phase7_ids;

SELECT set_config('request.jwt.claims', json_build_object('sub', user_id)::text, false)
FROM temp_phase7_ids;

SELECT public.rpc_stock_entry(
  'purchase',
  (SELECT batch_id FROM temp_phase7_ids),
  (SELECT product_id FROM temp_phase7_ids),
  100,
  NULL,
  (SELECT central_id FROM temp_phase7_ids),
  NULL
);

SELECT public.rpc_stock_transfer(
  (SELECT batch_id FROM temp_phase7_ids),
  (SELECT product_id FROM temp_phase7_ids),
  30,
  NULL,
  (SELECT central_id FROM temp_phase7_ids),
  (SELECT dept_a_id FROM temp_phase7_ids),
  NULL
);

SELECT public.rpc_stock_exit(
  'consumption',
  (SELECT batch_id FROM temp_phase7_ids),
  (SELECT product_id FROM temp_phase7_ids),
  5,
  NULL,
  (SELECT dept_a_id FROM temp_phase7_ids),
  NULL
);

SELECT public.rpc_sale_finalize(
  (SELECT dept_a_id FROM temp_phase7_ids),
  jsonb_build_array(
    jsonb_build_object(
      'product_id', (SELECT product_id FROM temp_phase7_ids),
      'batch_id', (SELECT batch_id FROM temp_phase7_ids),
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
WHERE created_by = (SELECT user_id FROM temp_phase7_ids)
  AND product_id = (SELECT product_id FROM temp_phase7_ids)
  AND created_at >= now() - interval '1 day';

SELECT public.rpc_finance_close_month(
  '2000-01-01',
  (SELECT dept_a_id FROM temp_phase7_ids)
);

DO $$
DECLARE
  v_snapshot public.finance_month_closings;
  v_snapshot_2 public.finance_month_closings;
  v_count INTEGER;
  v_export JSONB;
  v_org JSONB;
  v_adj_pos public.stock_movements;
  v_adj_neg public.stock_movements;
BEGIN
  SELECT *
  INTO v_snapshot
  FROM public.finance_month_closings
  WHERE month = '2000-01-01'
    AND department_id = (SELECT dept_a_id FROM temp_phase7_ids);
  IF v_snapshot IS NULL THEN
    RAISE EXCEPTION 'Snapshot missing';
  END IF;
  IF v_snapshot.opening_value_mzn <> 0 THEN
    RAISE EXCEPTION 'Opening value mismatch: %', v_snapshot.opening_value_mzn;
  END IF;
  IF v_snapshot.inbound_value_mzn <> 3000 THEN
    RAISE EXCEPTION 'Inbound value mismatch: %', v_snapshot.inbound_value_mzn;
  END IF;
  IF v_snapshot.outbound_value_mzn <> 0 THEN
    RAISE EXCEPTION 'Outbound value mismatch: %', v_snapshot.outbound_value_mzn;
  END IF;
  IF v_snapshot.consumption_value_mzn <> 500 THEN
    RAISE EXCEPTION 'Consumption value mismatch: %', v_snapshot.consumption_value_mzn;
  END IF;
  IF v_snapshot.sales_cogs_mzn <> 400 THEN
    RAISE EXCEPTION 'Sales COGS mismatch: %', v_snapshot.sales_cogs_mzn;
  END IF;
  IF v_snapshot.closing_value_mzn <> 2100 THEN
    RAISE EXCEPTION 'Closing value mismatch: %', v_snapshot.closing_value_mzn;
  END IF;
  IF v_snapshot.opening_qty <> 0 OR v_snapshot.inbound_qty <> 30 OR v_snapshot.consumption_qty <> 5 OR v_snapshot.sales_qty <> 4 OR v_snapshot.closing_qty <> 21 THEN
    RAISE EXCEPTION 'Qty mismatch: opening %, inbound %, consumption %, sales %, closing %',
      v_snapshot.opening_qty, v_snapshot.inbound_qty, v_snapshot.consumption_qty, v_snapshot.sales_qty, v_snapshot.closing_qty;
  END IF;
  SELECT *
  INTO v_snapshot_2
  FROM public.rpc_finance_close_month(
    '2000-01-01',
    (SELECT dept_a_id FROM temp_phase7_ids)
  );
  IF v_snapshot_2.id <> v_snapshot.id THEN
    RAISE EXCEPTION 'Idempotency mismatch';
  END IF;
  SELECT COUNT(*)
  INTO v_count
  FROM public.finance_month_closings
  WHERE month = '2000-01-01'
    AND department_id = (SELECT dept_a_id FROM temp_phase7_ids);
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'Duplicate snapshot count: %', v_count;
  END IF;
  BEGIN
    INSERT INTO public.stock_movements (
      product_id,
      batch_id,
      department_id,
      movement_type,
      quantity,
      unit_price,
      created_by,
      created_at,
      backdated_reason
    ) VALUES (
      (SELECT product_id FROM temp_phase7_ids),
      (SELECT batch_id FROM temp_phase7_ids),
      (SELECT dept_a_id FROM temp_phase7_ids),
      'consumption',
      1,
      NULL,
      (SELECT user_id FROM temp_phase7_ids),
      '2000-01-20'::timestamptz,
      'Teste consumo retroativo'
    );
    RAISE EXCEPTION 'Backdating consumption should have failed';
  EXCEPTION WHEN OTHERS THEN
    IF position('closed' in lower(sqlerrm)) = 0 THEN
      RAISE EXCEPTION 'Unexpected error for backdating consumption: %', sqlerrm;
    END IF;
  END;
  INSERT INTO public.stock_movements (
    product_id,
    batch_id,
    department_id,
    movement_type,
    quantity,
    unit_price,
    created_by,
    created_at,
    backdated_reason
  ) VALUES (
    (SELECT product_id FROM temp_phase7_ids),
    (SELECT batch_id FROM temp_phase7_ids),
    (SELECT dept_a_id FROM temp_phase7_ids),
    'adjustment_positive',
    2,
    NULL,
    (SELECT user_id FROM temp_phase7_ids),
    '2000-01-20'::timestamptz,
    'Ajuste retroativo positivo'
  )
  RETURNING * INTO v_adj_pos;
  INSERT INTO public.stock_movements (
    product_id,
    batch_id,
    department_id,
    movement_type,
    quantity,
    unit_price,
    created_by,
    created_at,
    backdated_reason
  ) VALUES (
    (SELECT product_id FROM temp_phase7_ids),
    (SELECT batch_id FROM temp_phase7_ids),
    (SELECT dept_a_id FROM temp_phase7_ids),
    'adjustment_negative',
    1,
    NULL,
    (SELECT user_id FROM temp_phase7_ids),
    '2000-01-20'::timestamptz,
    'Ajuste retroativo negativo'
  )
  RETURNING * INTO v_adj_neg;
  IF v_adj_pos.backdated_by IS NULL OR v_adj_neg.backdated_by IS NULL THEN
    RAISE EXCEPTION 'Backdated by not set';
  END IF;
  IF v_adj_pos.backdated_at IS NULL OR v_adj_neg.backdated_at IS NULL THEN
    RAISE EXCEPTION 'Backdated at not set';
  END IF;
  IF v_adj_pos.backdated_by <> (SELECT user_id FROM temp_phase7_ids)
    OR v_adj_neg.backdated_by <> (SELECT user_id FROM temp_phase7_ids)
  THEN
    RAISE EXCEPTION 'Backdated by mismatch';
  END IF;
  SELECT public.rpc_finance_export_department_month(
    (SELECT dept_a_id FROM temp_phase7_ids),
    '2000-01-01'
  )
  INTO v_export;
  IF v_export IS NULL OR jsonb_typeof(v_export) <> 'object' THEN
    RAISE EXCEPTION 'Export department missing';
  END IF;
  IF (v_export->'snapshot'->>'closing_value_mzn')::numeric <> 2100 THEN
    RAISE EXCEPTION 'Export closing mismatch: %', v_export->'snapshot'->>'closing_value_mzn';
  END IF;
  IF (v_export->'opening'->>'value_mzn')::numeric <> 0 THEN
    RAISE EXCEPTION 'Export opening mismatch: %', v_export->'opening'->>'value_mzn';
  END IF;
  IF (v_export->'flows'->>'inbound_value_mzn')::numeric <> 3000 THEN
    RAISE EXCEPTION 'Export inbound mismatch: %', v_export->'flows'->>'inbound_value_mzn';
  END IF;
  SELECT public.rpc_finance_export_org_month('2000-01-01') INTO v_org;
  IF v_org IS NULL OR jsonb_typeof(v_org->'departments') <> 'array' THEN
    RAISE EXCEPTION 'Export org missing departments';
  END IF;
  IF (v_org->'totals'->>'closing_value_mzn')::numeric < 2100 THEN
    RAISE EXCEPTION 'Export org totals mismatch: %', v_org->'totals'->>'closing_value_mzn';
  END IF;
END $$;
