CREATE TEMP TABLE temp_phase9_ids (
  manager_user_id UUID,
  dept_a UUID,
  dept_b UUID,
  product_id UUID,
  batch_id UUID
);

DO $$
DECLARE
  v_manager_user_id UUID := 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee';
  v_instance_id UUID;
  v_dept_a UUID;
  v_dept_b UUID;
  v_product_id UUID;
  v_batch_id UUID;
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
    v_manager_user_id,
    v_instance_id,
    'authenticated',
    'authenticated',
    'phase9-manager@example.com',
    'test',
    now(),
    now(),
    '{}'::jsonb,
    '{}'::jsonb
  )
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.user_roles (user_id, role)
  VALUES (v_manager_user_id, 'manager'::app_role)
  ON CONFLICT DO NOTHING;

  INSERT INTO public.departments (name, type, is_central_warehouse)
  VALUES ('Phase9 Dept A', 'clinical', false)
  RETURNING id INTO v_dept_a;

  INSERT INTO public.departments (name, type, is_central_warehouse)
  VALUES ('Phase9 Dept B', 'clinical', false)
  RETURNING id INTO v_dept_b;

  INSERT INTO public.user_departments (user_id, department_id, is_primary)
  VALUES (v_manager_user_id, v_dept_a, true)
  ON CONFLICT DO NOTHING;

  INSERT INTO public.department_features (department_id, feature_key, enabled)
  VALUES
    (v_dept_a, 'sales', true),
    (v_dept_b, 'sales', true)
  ON CONFLICT (department_id, feature_key)
  DO UPDATE SET enabled = EXCLUDED.enabled;

  INSERT INTO public.products (name, sku, unit, current_stock)
  VALUES ('Phase9 Sales Product', 'PH9-SALES-001', 'un', 30)
  RETURNING id INTO v_product_id;

  INSERT INTO public.batches (product_id, batch_number, quantity, unit_cost, expiry_date)
  VALUES (v_product_id, 'PH9-BATCH-001', 50, 10, '2027-01-01'::date)
  RETURNING id INTO v_batch_id;

  INSERT INTO public.department_stock (department_id, product_id, quantity)
  VALUES
    (v_dept_a, v_product_id, 10),
    (v_dept_b, v_product_id, 20)
  ON CONFLICT (department_id, product_id) DO UPDATE SET quantity = EXCLUDED.quantity;

  INSERT INTO public.department_batch_stock (department_id, batch_id, product_id, quantity)
  VALUES
    (v_dept_a, v_batch_id, v_product_id, 10),
    (v_dept_b, v_batch_id, v_product_id, 20)
  ON CONFLICT (department_id, batch_id) DO UPDATE SET quantity = EXCLUDED.quantity;

  INSERT INTO temp_phase9_ids (manager_user_id, dept_a, dept_b, product_id, batch_id)
  VALUES (v_manager_user_id, v_dept_a, v_dept_b, v_product_id, v_batch_id);
END $$;

SET ROLE authenticated;

SELECT set_config('request.jwt.claim.sub', manager_user_id::text, false)
FROM temp_phase9_ids;

SELECT set_config('request.jwt.claims', json_build_object('sub', manager_user_id)::text, false)
FROM temp_phase9_ids;

DO $$
BEGIN
  BEGIN
    PERFORM public.create_sale(
      (SELECT dept_b FROM temp_phase9_ids),
      jsonb_build_array(
        jsonb_build_object(
          'product_id', (SELECT product_id FROM temp_phase9_ids),
          'batch_id', (SELECT batch_id FROM temp_phase9_ids),
          'quantity', 1,
          'unit_price', 100
        )
      ),
      0,
      0,
      'scope test',
      17
    );
    RAISE EXCEPTION 'Venda em departamento não atribuído foi permitida';
  EXCEPTION WHEN OTHERS THEN
    IF position('department sale' in lower(sqlerrm)) = 0 THEN
      RAISE EXCEPTION 'Erro inesperado no bloqueio de escopo: %', sqlerrm;
    END IF;
  END;
END $$;

DO $$
BEGIN
  BEGIN
    PERFORM public.create_sale(
      (SELECT dept_a FROM temp_phase9_ids),
      jsonb_build_array(
        jsonb_build_object(
          'product_id', (SELECT product_id FROM temp_phase9_ids),
          'batch_id', (SELECT batch_id FROM temp_phase9_ids),
          'quantity', 99,
          'unit_price', 100
        )
      ),
      0,
      0,
      'stock test',
      17
    );
    RAISE EXCEPTION 'Venda acima do stock foi permitida';
  EXCEPTION WHEN OTHERS THEN
    IF position('insufficient department stock' in lower(sqlerrm)) = 0 THEN
      RAISE EXCEPTION 'Erro inesperado na validação de stock: %', sqlerrm;
    END IF;
  END;
END $$;

DO $$
DECLARE
  v_sale public.sales;
  v_movement_count INTEGER;
  v_dept_qty INTEGER;
  v_dept_batch_qty INTEGER;
BEGIN
  SELECT public.create_sale(
    (SELECT dept_a FROM temp_phase9_ids),
    jsonb_build_array(
      jsonb_build_object(
        'product_id', (SELECT product_id FROM temp_phase9_ids),
        'batch_id', (SELECT batch_id FROM temp_phase9_ids),
        'quantity', 4,
        'unit_price', 100
      )
    ),
    10,
    0,
    'valid sale',
    17
  )
  INTO v_sale;

  IF v_sale.id IS NULL THEN
    RAISE EXCEPTION 'Venda válida não foi criada';
  END IF;

  IF COALESCE(v_sale.subtotal, 0) <> 400 THEN
    RAISE EXCEPTION 'Subtotal inválido: %', v_sale.subtotal;
  END IF;

  IF COALESCE(v_sale.vat_rate, 0) <> 17 THEN
    RAISE EXCEPTION 'VAT rate inválido: %', v_sale.vat_rate;
  END IF;

  IF COALESCE(v_sale.vat_amount, 0) <> 66.3 THEN
    RAISE EXCEPTION 'VAT amount inválido: %', v_sale.vat_amount;
  END IF;

  IF COALESCE(v_sale.total, 0) <> 456.3 THEN
    RAISE EXCEPTION 'Total inválido: %', v_sale.total;
  END IF;

  SELECT COUNT(*)
  INTO v_movement_count
  FROM public.stock_movements
  WHERE movement_type = 'sale'
    AND department_id = (SELECT dept_a FROM temp_phase9_ids)
    AND product_id = (SELECT product_id FROM temp_phase9_ids)
    AND batch_id = (SELECT batch_id FROM temp_phase9_ids)
    AND quantity = 4;

  IF v_movement_count = 0 THEN
    RAISE EXCEPTION 'Movimento de venda não foi criado';
  END IF;

  SELECT quantity
  INTO v_dept_qty
  FROM public.department_stock
  WHERE department_id = (SELECT dept_a FROM temp_phase9_ids)
    AND product_id = (SELECT product_id FROM temp_phase9_ids);

  IF v_dept_qty <> 6 THEN
    RAISE EXCEPTION 'department_stock não foi reduzido corretamente: %', v_dept_qty;
  END IF;

  SELECT quantity
  INTO v_dept_batch_qty
  FROM public.department_batch_stock
  WHERE department_id = (SELECT dept_a FROM temp_phase9_ids)
    AND batch_id = (SELECT batch_id FROM temp_phase9_ids);

  IF v_dept_batch_qty <> 6 THEN
    RAISE EXCEPTION 'department_batch_stock não foi reduzido corretamente: %', v_dept_batch_qty;
  END IF;
END $$;

RESET ROLE;
