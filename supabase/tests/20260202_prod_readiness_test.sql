CREATE TEMP TABLE temp_readiness_ids (
  user_id UUID,
  central_id UUID,
  clinic_id UUID,
  product_id UUID,
  batch_id UUID,
  sale_id UUID,
  requisition_id UUID
);

SELECT set_config('app.rpc', 'true', false);

DO $$
DECLARE
  v_user_id UUID := 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  v_instance_id UUID;
  v_central_id UUID;
  v_clinic_id UUID;
  v_product_id UUID;
  v_batch_id UUID := 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
BEGIN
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
    'readiness@example.com',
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
  WHERE is_central_warehouse = true
  ORDER BY created_at
  LIMIT 1;

  IF v_central_id IS NULL THEN
    INSERT INTO public.departments (name, type, is_central_warehouse)
    VALUES ('Central Warehouse', 'central_warehouse', true)
    RETURNING id INTO v_central_id;
  END IF;

  INSERT INTO public.departments (name, type)
  VALUES ('Clinic Readiness', 'clinical')
  ON CONFLICT DO NOTHING
  RETURNING id INTO v_clinic_id;

  IF v_clinic_id IS NULL THEN
    SELECT id INTO v_clinic_id
    FROM public.departments
    WHERE name = 'Clinic Readiness'
    ORDER BY created_at
    LIMIT 1;
  END IF;

  INSERT INTO public.department_features (department_id, feature_key, enabled)
  VALUES (v_central_id, 'finance', true)
  ON CONFLICT (department_id, feature_key) DO UPDATE SET enabled = EXCLUDED.enabled;

  INSERT INTO public.department_features (department_id, feature_key, enabled)
  VALUES (v_clinic_id, 'finance', true)
  ON CONFLICT (department_id, feature_key) DO UPDATE SET enabled = EXCLUDED.enabled;

  INSERT INTO public.products (name, sku, unit_price)
  VALUES ('Readiness Product', 'SKU-READY', 300)
  ON CONFLICT (sku) DO UPDATE SET name = EXCLUDED.name
  RETURNING id INTO v_product_id;

  IF v_product_id IS NULL THEN
    SELECT id INTO v_product_id FROM public.products WHERE sku = 'SKU-READY' LIMIT 1;
  END IF;

  INSERT INTO public.batches (id, product_id, batch_number, quantity, unit_cost)
  VALUES (v_batch_id, v_product_id, 'READY-BATCH', 0, 0)
  ON CONFLICT (id) DO UPDATE
  SET quantity = EXCLUDED.quantity, unit_cost = EXCLUDED.unit_cost;

  INSERT INTO temp_readiness_ids (user_id, central_id, clinic_id, product_id, batch_id)
  VALUES (v_user_id, v_central_id, v_clinic_id, v_product_id, v_batch_id);
END $$;

SELECT set_config('app.rpc', 'false', false);

SELECT set_config('request.jwt.claim.sub', user_id::text, false)
FROM temp_readiness_ids;

SELECT set_config('request.jwt.claims', json_build_object('sub', user_id)::text, false)
FROM temp_readiness_ids;

SELECT public.rpc_stock_entry(
  'purchase',
  (SELECT batch_id FROM temp_readiness_ids),
  (SELECT product_id FROM temp_readiness_ids),
  20,
  250,
  (SELECT central_id FROM temp_readiness_ids),
  'readiness seed'
);

SELECT public.rpc_sale_finalize(
  (SELECT central_id FROM temp_readiness_ids),
  jsonb_build_array(
    jsonb_build_object(
      'product_id', (SELECT product_id FROM temp_readiness_ids),
      'batch_id', (SELECT batch_id FROM temp_readiness_ids),
      'quantity', 2,
      'unit_price', 400
    )
  ),
  0,
  0,
  'readiness sale'
);

UPDATE temp_readiness_ids
SET sale_id = (
  SELECT id
  FROM public.sales
  ORDER BY created_at DESC
  LIMIT 1
);

DO $$
DECLARE v_req_id UUID;
BEGIN
  INSERT INTO public.requisitions (requester_id, department_id, status)
  VALUES (
    (SELECT user_id FROM temp_readiness_ids),
    (SELECT clinic_id FROM temp_readiness_ids),
    'submitted'
  )
  RETURNING id INTO v_req_id;

  UPDATE temp_readiness_ids SET requisition_id = v_req_id;
END $$;

SELECT set_config('app.readiness.user_id', user_id::text, false)
FROM temp_readiness_ids;

SELECT set_config('app.readiness.central_id', central_id::text, false)
FROM temp_readiness_ids;

SELECT set_config('app.readiness.clinic_id', clinic_id::text, false)
FROM temp_readiness_ids;

SELECT set_config('app.readiness.product_id', product_id::text, false)
FROM temp_readiness_ids;

SELECT set_config('app.readiness.batch_id', batch_id::text, false)
FROM temp_readiness_ids;

SELECT set_config('app.readiness.sale_id', sale_id::text, false)
FROM temp_readiness_ids;

SELECT set_config('app.readiness.requisition_id', requisition_id::text, false)
FROM temp_readiness_ids;

DO $$
DECLARE v_count INTEGER;
BEGIN
  SELECT COUNT(*) INTO v_count
  FROM pg_policies
  WHERE schemaname = 'public'
    AND tablename IN ('stock_movements', 'sales', 'sale_items')
    AND (
      (cmd = 'INSERT' AND COALESCE(with_check, 'true') <> 'false')
      OR (cmd = 'UPDATE' AND (COALESCE(qual, 'true') <> 'false' OR COALESCE(with_check, 'true') <> 'false'))
    );
  IF v_count > 0 THEN
    RAISE EXCEPTION 'Direct write policies found on critical tables';
  END IF;
END $$;

SELECT
  conrelid::regclass AS table_name,
  conname,
  pg_get_constraintdef(oid) AS definition
FROM pg_constraint
WHERE convalidated = false
  AND connamespace = 'public'::regnamespace
ORDER BY conrelid::regclass::text, conname;

DO $$
DECLARE v_bad INTEGER;
BEGIN
  SELECT COUNT(*) INTO v_bad
  FROM public.v_stock_reconciliation_department
  WHERE delta <> 0;
  IF v_bad > 0 THEN
    RAISE EXCEPTION 'Reconciliation mismatch in v_stock_reconciliation_department';
  END IF;

  SELECT COUNT(*) INTO v_bad
  FROM public.v_stock_reconciliation_department_batch
  WHERE delta <> 0;
  IF v_bad > 0 THEN
    RAISE EXCEPTION 'Reconciliation mismatch in v_stock_reconciliation_department_batch';
  END IF;
END $$;

SET ROLE authenticated;

DO $$
BEGIN
  BEGIN
    INSERT INTO public.stock_movements (
      movement_type,
      batch_id,
      product_id,
      quantity,
      unit_price,
      department_id,
      created_by
    ) VALUES (
      'purchase',
      current_setting('app.readiness.batch_id')::uuid,
      current_setting('app.readiness.product_id')::uuid,
      1,
      100,
      current_setting('app.readiness.central_id')::uuid,
      current_setting('app.readiness.user_id')::uuid
    );
    RAISE EXCEPTION 'Direct insert into stock_movements succeeded';
  EXCEPTION WHEN OTHERS THEN
    IF position('row-level security' in lower(sqlerrm)) = 0 THEN
      RAISE EXCEPTION 'Unexpected error for stock_movements insert: %', sqlerrm;
    END IF;
  END;
END $$;

DO $$
BEGIN
  BEGIN
    INSERT INTO public.sales (department_id, total, discount, tax, created_by)
    VALUES (
      current_setting('app.readiness.central_id')::uuid,
      10,
      0,
      0,
      current_setting('app.readiness.user_id')::uuid
    );
    RAISE EXCEPTION 'Direct insert into sales succeeded';
  EXCEPTION WHEN OTHERS THEN
    IF position('row-level security' in lower(sqlerrm)) = 0 THEN
      RAISE EXCEPTION 'Unexpected error for sales insert: %', sqlerrm;
    END IF;
  END;
END $$;

DO $$
BEGIN
  BEGIN
    INSERT INTO public.sale_items (
      sale_id,
      product_id,
      batch_id,
      quantity,
      unit_price,
      unit_cost,
      line_total,
      margin
    ) VALUES (
      current_setting('app.readiness.sale_id')::uuid,
      current_setting('app.readiness.product_id')::uuid,
      current_setting('app.readiness.batch_id')::uuid,
      1,
      100,
      80,
      100,
      20
    );
    RAISE EXCEPTION 'Direct insert into sale_items succeeded';
  EXCEPTION WHEN OTHERS THEN
    IF position('row-level security' in lower(sqlerrm)) = 0 THEN
      RAISE EXCEPTION 'Unexpected error for sale_items insert: %', sqlerrm;
    END IF;
  END;
END $$;

DO $$
BEGIN
  BEGIN
    UPDATE public.batches
    SET quantity = 999
    WHERE id = current_setting('app.readiness.batch_id')::uuid;
    RAISE EXCEPTION 'Direct update on batches succeeded';
  EXCEPTION WHEN OTHERS THEN
    IF position('rpc-only' in lower(sqlerrm)) = 0 THEN
      RAISE EXCEPTION 'Unexpected error for batches update: %', sqlerrm;
    END IF;
  END;
END $$;

DO $$
BEGIN
  BEGIN
    INSERT INTO public.batches (product_id, batch_number, quantity, unit_cost)
    VALUES (
      current_setting('app.readiness.product_id')::uuid,
      'READY-DIRECT',
      1,
      1
    );
    RAISE EXCEPTION 'Direct insert on batches succeeded';
  EXCEPTION WHEN OTHERS THEN
    IF position('rpc-only' in lower(sqlerrm)) = 0 THEN
      RAISE EXCEPTION 'Unexpected error for batches insert: %', sqlerrm;
    END IF;
  END;
END $$;

DO $$
BEGIN
  BEGIN
    INSERT INTO public.requisition_items (requisition_id, product_id, quantity_requested)
    VALUES (
      current_setting('app.readiness.requisition_id')::uuid,
      current_setting('app.readiness.product_id')::uuid,
      5
    );
    RAISE EXCEPTION 'Insert into requisition_items for non-draft requisition succeeded';
  EXCEPTION WHEN OTHERS THEN
    IF position('draft' in lower(sqlerrm)) = 0 THEN
      RAISE EXCEPTION 'Unexpected error for requisition_items insert: %', sqlerrm;
    END IF;
  END;
END $$;

RESET ROLE;
