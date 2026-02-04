CREATE TEMP TABLE temp_phase5_ids (
  user_id UUID,
  central_id UUID,
  clinic_id UUID,
  product_id UUID,
  batch1_id UUID,
  batch2_id UUID
);

DO $$
DECLARE
  v_user_id UUID := '11111111-1111-1111-1111-111111111111';
  v_instance_id UUID;
  v_central_id UUID;
  v_clinic_id UUID;
  v_product_id UUID;
  v_batch1_id UUID := '22222222-2222-2222-2222-222222222222';
  v_batch2_id UUID := '33333333-3333-3333-3333-333333333333';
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
    'costing@example.com',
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

  INSERT INTO public.departments (name, type)
  VALUES ('Clinic A', 'clinical')
  ON CONFLICT DO NOTHING
  RETURNING id INTO v_clinic_id;

  IF v_clinic_id IS NULL THEN
    SELECT id INTO v_clinic_id
    FROM public.departments
    WHERE name = 'Clinic A'
    ORDER BY created_at
    LIMIT 1;
  END IF;

  INSERT INTO public.department_features (department_id, feature_key, enabled)
  VALUES (v_clinic_id, 'finance', true)
  ON CONFLICT (department_id, feature_key) DO UPDATE SET enabled = EXCLUDED.enabled;

  INSERT INTO public.products (name, sku, unit_price)
  VALUES ('Product A', 'SKU-A', 350)
  ON CONFLICT (sku) DO UPDATE SET name = EXCLUDED.name
  RETURNING id INTO v_product_id;

  IF v_product_id IS NULL THEN
    SELECT id INTO v_product_id FROM public.products WHERE sku = 'SKU-A' LIMIT 1;
  END IF;

  INSERT INTO public.batches (id, product_id, batch_number, quantity, unit_cost)
  VALUES
    (v_batch1_id, v_product_id, 'BATCH-200', 100, 200),
    (v_batch2_id, v_product_id, 'BATCH-210', 100, 210)
  ON CONFLICT (id) DO UPDATE
  SET unit_cost = EXCLUDED.unit_cost, quantity = EXCLUDED.quantity;

  INSERT INTO public.department_stock (department_id, product_id, quantity)
  VALUES (v_central_id, v_product_id, 100)
  ON CONFLICT (department_id, product_id) DO UPDATE
  SET quantity = EXCLUDED.quantity;

  INSERT INTO public.department_batch_stock (department_id, batch_id, product_id, quantity)
  VALUES (v_central_id, v_batch1_id, v_product_id, 60)
  ON CONFLICT (department_id, batch_id) DO UPDATE
  SET quantity = EXCLUDED.quantity;

  INSERT INTO public.department_batch_stock (department_id, batch_id, product_id, quantity)
  VALUES (v_central_id, v_batch2_id, v_product_id, 40)
  ON CONFLICT (department_id, batch_id) DO UPDATE
  SET quantity = EXCLUDED.quantity;

  INSERT INTO public.department_stock (department_id, product_id, quantity)
  VALUES (v_clinic_id, v_product_id, 30)
  ON CONFLICT (department_id, product_id) DO UPDATE
  SET quantity = EXCLUDED.quantity;

  INSERT INTO public.department_batch_stock (department_id, batch_id, product_id, quantity)
  VALUES (v_clinic_id, v_batch2_id, v_product_id, 30)
  ON CONFLICT (department_id, batch_id) DO UPDATE
  SET quantity = EXCLUDED.quantity;

  INSERT INTO temp_phase5_ids (user_id, central_id, clinic_id, product_id, batch1_id, batch2_id)
  VALUES (v_user_id, v_central_id, v_clinic_id, v_product_id, v_batch1_id, v_batch2_id);
END $$;

SELECT set_config('request.jwt.claim.sub', user_id::text, false)
FROM temp_phase5_ids;

SELECT set_config('request.jwt.claims', json_build_object('sub', user_id)::text, false)
FROM temp_phase5_ids;

SELECT public.rpc_stock_transfer(
  (SELECT batch1_id FROM temp_phase5_ids),
  (SELECT product_id FROM temp_phase5_ids),
  10,
  NULL,
  (SELECT central_id FROM temp_phase5_ids),
  (SELECT clinic_id FROM temp_phase5_ids),
  'transfer test'
);

SELECT public.rpc_stock_exit(
  'consumption',
  (SELECT batch1_id FROM temp_phase5_ids),
  (SELECT product_id FROM temp_phase5_ids),
  5,
  NULL,
  (SELECT clinic_id FROM temp_phase5_ids),
  'consumption test'
);

SELECT public.rpc_sale_finalize(
  (SELECT clinic_id FROM temp_phase5_ids),
  jsonb_build_array(
    jsonb_build_object(
      'product_id', (SELECT product_id FROM temp_phase5_ids),
      'batch_id', (SELECT batch2_id FROM temp_phase5_ids),
      'quantity', 4,
      'unit_price', 500
    )
  ),
  0,
  0,
  'sale test'
);

SELECT movement_type, unit_cost, line_cost
FROM public.stock_movements
WHERE movement_type IN ('transfer_out', 'transfer_in', 'consumption', 'sale')
ORDER BY created_at;

SELECT *
FROM public.v_inventory_valuation_department
WHERE department_id = (SELECT clinic_id FROM temp_phase5_ids)
  AND product_id = (SELECT product_id FROM temp_phase5_ids);
