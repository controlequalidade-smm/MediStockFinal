CREATE TEMP TABLE temp_phase8c_ids (
  admin_user_id UUID,
  super_admin_user_id UUID,
  central_id UUID,
  product_id UUID,
  batch_id UUID
);

SELECT set_config('app.rpc', 'true', false);

DO $$
DECLARE
  v_admin_user_id UUID := 'cccccccc-cccc-cccc-cccc-cccccccccccc';
  v_super_admin_user_id UUID := 'dddddddd-dddd-dddd-dddd-dddddddddddd';
  v_instance_id UUID;
  v_central_id UUID;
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
    v_admin_user_id,
    v_instance_id,
    'authenticated',
    'authenticated',
    'phase8c-admin@example.com',
    'test',
    now(),
    now(),
    '{}'::jsonb,
    '{}'::jsonb
  )
  ON CONFLICT (id) DO NOTHING;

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
    v_super_admin_user_id,
    v_instance_id,
    'authenticated',
    'authenticated',
    'phase8c-superadmin@example.com',
    'test',
    now(),
    now(),
    '{}'::jsonb,
    '{}'::jsonb
  )
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.user_roles (user_id, role)
  VALUES (v_admin_user_id, 'admin'::app_role)
  ON CONFLICT DO NOTHING;

  INSERT INTO public.user_roles (user_id, role)
  VALUES (v_super_admin_user_id, 'super_admin'::app_role)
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

  INSERT INTO temp_phase8c_ids (admin_user_id, super_admin_user_id, central_id)
  VALUES (v_admin_user_id, v_super_admin_user_id, v_central_id);
END $$;

SELECT set_config('app.rpc', 'false', false);

SET ROLE authenticated;

SELECT set_config('request.jwt.claim.sub', admin_user_id::text, false)
FROM temp_phase8c_ids;

SELECT set_config('request.jwt.claims', json_build_object('sub', admin_user_id)::text, false)
FROM temp_phase8c_ids;

DO $$
DECLARE
  v_product_id UUID;
BEGIN
  INSERT INTO public.products (name, sku, unit)
  VALUES ('Phase8C Product', 'PH8C-ADMIN-001', 'un')
  RETURNING id INTO v_product_id;

  UPDATE temp_phase8c_ids
  SET product_id = v_product_id;
END $$;

DO $$
BEGIN
  BEGIN
    UPDATE public.products
    SET name = 'Admin tentou editar'
    WHERE id = (SELECT product_id FROM temp_phase8c_ids);
    RAISE EXCEPTION 'Admin conseguiu UPDATE directo em products';
  EXCEPTION WHEN OTHERS THEN
    IF position('row-level security' in lower(sqlerrm)) = 0 THEN
      RAISE EXCEPTION 'Erro inesperado no UPDATE de products por admin: %', sqlerrm;
    END IF;
  END;
END $$;

SELECT set_config('request.jwt.claim.sub', super_admin_user_id::text, false)
FROM temp_phase8c_ids;

SELECT set_config('request.jwt.claims', json_build_object('sub', super_admin_user_id)::text, false)
FROM temp_phase8c_ids;

SELECT public.rpc_superadmin_update_product_metadata(
  (SELECT product_id FROM temp_phase8c_ids),
  'Phase8C Product Updated',
  'metadata updated by rpc',
  'cx',
  NULL,
  'PH8C-ADMIN-001'
);

DO $$
DECLARE
  v_name TEXT;
BEGIN
  SELECT name INTO v_name
  FROM public.products
  WHERE id = (SELECT product_id FROM temp_phase8c_ids);

  IF v_name <> 'Phase8C Product Updated' THEN
    RAISE EXCEPTION 'RPC de produto não aplicou metadados';
  END IF;
END $$;

DO $$
DECLARE
  v_batch_id UUID;
BEGIN
  INSERT INTO public.batches (product_id, batch_number, quantity, expiry_date, unit_cost)
  VALUES (
    (SELECT product_id FROM temp_phase8c_ids),
    'PH8C-BATCH-001',
    0,
    '2027-01-10'::date,
    0
  )
  RETURNING id INTO v_batch_id;

  UPDATE temp_phase8c_ids
  SET batch_id = v_batch_id;
END $$;

SELECT public.rpc_stock_entry(
  'purchase',
  (SELECT batch_id FROM temp_phase8c_ids),
  (SELECT product_id FROM temp_phase8c_ids),
  20,
  15,
  (SELECT central_id FROM temp_phase8c_ids),
  'phase8c stock entry'
);

SELECT public.rpc_superadmin_update_batch_metadata(
  (SELECT batch_id FROM temp_phase8c_ids),
  'PH8C-BATCH-001-A',
  '2027-02-20'::date,
  'ajuste metadata'
);

DO $$
DECLARE
  v_batch_number TEXT;
BEGIN
  SELECT batch_number INTO v_batch_number
  FROM public.batches
  WHERE id = (SELECT batch_id FROM temp_phase8c_ids);

  IF v_batch_number <> 'PH8C-BATCH-001-A' THEN
    RAISE EXCEPTION 'RPC de lote não aplicou metadados';
  END IF;
END $$;

SELECT set_config('request.jwt.claim.sub', admin_user_id::text, false)
FROM temp_phase8c_ids;

SELECT set_config('request.jwt.claims', json_build_object('sub', admin_user_id)::text, false)
FROM temp_phase8c_ids;

DO $$
BEGIN
  BEGIN
    PERFORM public.rpc_superadmin_update_batch_metadata(
      (SELECT batch_id FROM temp_phase8c_ids),
      'PH8C-BATCH-ADMIN',
      '2027-03-01'::date,
      'admin tentou'
    );
    RAISE EXCEPTION 'Admin conseguiu RPC de metadata de lote';
  EXCEPTION WHEN OTHERS THEN
    IF position('only super_admin' in lower(sqlerrm)) = 0 THEN
      RAISE EXCEPTION 'Erro inesperado na RPC de lote por admin: %', sqlerrm;
    END IF;
  END;
END $$;

SELECT set_config('request.jwt.claim.sub', super_admin_user_id::text, false)
FROM temp_phase8c_ids;

SELECT set_config('request.jwt.claims', json_build_object('sub', super_admin_user_id)::text, false)
FROM temp_phase8c_ids;

DO $$
BEGIN
  BEGIN
    UPDATE public.batches
    SET quantity = 999
    WHERE id = (SELECT batch_id FROM temp_phase8c_ids);
    RAISE EXCEPTION 'UPDATE directo em batches.quantity foi permitido';
  EXCEPTION WHEN OTHERS THEN
    IF position('rpc-only' in lower(sqlerrm)) = 0 THEN
      RAISE EXCEPTION 'Erro inesperado em batches.quantity: %', sqlerrm;
    END IF;
  END;
END $$;

DO $$
BEGIN
  BEGIN
    UPDATE public.products
    SET current_stock = 999
    WHERE id = (SELECT product_id FROM temp_phase8c_ids);
    RAISE EXCEPTION 'UPDATE directo em products.current_stock foi permitido';
  EXCEPTION WHEN OTHERS THEN
    IF position('rpc-only' in lower(sqlerrm)) = 0 THEN
      RAISE EXCEPTION 'Erro inesperado em products.current_stock: %', sqlerrm;
    END IF;
  END;
END $$;

DO $$
BEGIN
  BEGIN
    UPDATE public.department_stock
    SET quantity = quantity + 1
    WHERE department_id = (SELECT central_id FROM temp_phase8c_ids)
      AND product_id = (SELECT product_id FROM temp_phase8c_ids);
    RAISE EXCEPTION 'UPDATE directo em department_stock.quantity foi permitido';
  EXCEPTION WHEN OTHERS THEN
    IF position('row-level security' in lower(sqlerrm)) = 0 THEN
      RAISE EXCEPTION 'Erro inesperado em department_stock.quantity: %', sqlerrm;
    END IF;
  END;
END $$;

DO $$
BEGIN
  BEGIN
    UPDATE public.department_batch_stock
    SET quantity = quantity + 1
    WHERE department_id = (SELECT central_id FROM temp_phase8c_ids)
      AND batch_id = (SELECT batch_id FROM temp_phase8c_ids);
    RAISE EXCEPTION 'UPDATE directo em department_batch_stock.quantity foi permitido';
  EXCEPTION WHEN OTHERS THEN
    IF position('row-level security' in lower(sqlerrm)) = 0 THEN
      RAISE EXCEPTION 'Erro inesperado em department_batch_stock.quantity: %', sqlerrm;
    END IF;
  END;
END $$;

RESET ROLE;
