-- ============================================================================
-- Phase 4.3: Transfer / requisition operational integrity tests
-- Run after migrations through 20260520140000_phase43_operational_integrity_backfill_checks.sql
-- ============================================================================

CREATE TEMP TABLE temp_phase43_ids (
  user_id uuid,
  central_id uuid,
  clinic_id uuid,
  product_id uuid,
  batch_id uuid,
  requisition_id uuid,
  transfer_id uuid
);

SELECT set_config('app.rpc', 'true', false);

DO $$
DECLARE
  v_user_id uuid := 'cccccccc-cccc-cccc-cccc-cccccccccccc';
  v_instance_id uuid;
  v_central_id uuid;
  v_clinic_id uuid;
  v_product_id uuid;
  v_batch_id uuid := 'dddddddd-dddd-dddd-dddd-dddddddddddd';
BEGIN
  SELECT id INTO v_instance_id FROM auth.instances LIMIT 1;
  IF v_instance_id IS NULL THEN
    v_instance_id := gen_random_uuid();
    INSERT INTO auth.instances (id, uuid, raw_base_config, created_at, updated_at)
    VALUES (v_instance_id, v_instance_id, '{}'::text, now(), now());
  END IF;

  INSERT INTO auth.users (
    id, instance_id, aud, role, email, encrypted_password,
    created_at, updated_at, raw_app_meta_data, raw_user_meta_data
  ) VALUES (
    v_user_id, v_instance_id, 'authenticated', 'authenticated',
    'phase43@example.com', 'test', now(), now(), '{}'::jsonb, '{}'::jsonb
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
    INSERT INTO public.departments (name, is_central_warehouse)
    VALUES ('Phase43 Central', true)
    RETURNING id INTO v_central_id;
  END IF;

  INSERT INTO public.departments (name, is_central_warehouse)
  VALUES ('Phase43 Clinic', false)
  ON CONFLICT DO NOTHING;

  SELECT id INTO v_clinic_id
  FROM public.departments
  WHERE name = 'Phase43 Clinic'
  LIMIT 1;

  INSERT INTO public.products (name, sku, unit_price)
  VALUES ('Phase43 Product', 'SKU-P43', 100)
  ON CONFLICT (sku) DO UPDATE SET name = EXCLUDED.name
  RETURNING id INTO v_product_id;

  IF v_product_id IS NULL THEN
    SELECT id INTO v_product_id FROM public.products WHERE sku = 'SKU-P43' LIMIT 1;
  END IF;

  INSERT INTO public.batches (id, product_id, batch_number, quantity, unit_cost)
  VALUES (v_batch_id, v_product_id, 'P43-B1', 0, 10)
  ON CONFLICT (id) DO UPDATE SET unit_cost = 10, quantity = 0;

  INSERT INTO temp_phase43_ids (user_id, central_id, clinic_id, product_id, batch_id)
  VALUES (v_user_id, v_central_id, v_clinic_id, v_product_id, v_batch_id);
END $$;

SELECT set_config('request.jwt.claim.sub', user_id::text, false) FROM temp_phase43_ids;
SELECT set_config('request.jwt.claims', json_build_object('sub', user_id)::text, false) FROM temp_phase43_ids;

-- Seed central stock
SELECT public.rpc_stock_entry(
  'purchase',
  (SELECT batch_id FROM temp_phase43_ids),
  (SELECT product_id FROM temp_phase43_ids),
  100,
  10,
  (SELECT central_id FROM temp_phase43_ids),
  'phase43 seed'
);

-- ============================================================================
-- Test: approve creates transfer with central → clinic semantics
-- ============================================================================
DO $$
DECLARE
  v_req_id uuid;
  v_transfer record;
  v_central uuid;
  v_clinic uuid;
BEGIN
  SELECT central_id, clinic_id INTO v_central, v_clinic FROM temp_phase43_ids;

  INSERT INTO public.requisitions (requester_id, department_id, status, notes)
  VALUES (
    (SELECT user_id FROM temp_phase43_ids),
    v_clinic,
    'submitted',
    'phase43 approve test'
  )
  RETURNING id INTO v_req_id;

  INSERT INTO public.requisition_items (requisition_id, product_id, quantity_requested, quantity_approved)
  VALUES (v_req_id, (SELECT product_id FROM temp_phase43_ids), 10, NULL);

  PERFORM public.rpc_requisition_approve(v_req_id, 'phase43 test approve');

  SELECT t.id, t.source_department_id, t.target_department_id, t.status
  INTO v_transfer
  FROM public.transfers t
  WHERE t.requisition_id = v_req_id;

  IF v_transfer.id IS NULL THEN
    RAISE EXCEPTION 'TEST FAIL: transfer not created on approve';
  END IF;

  IF v_transfer.source_department_id <> v_central THEN
    RAISE EXCEPTION 'TEST FAIL: source must be central warehouse';
  END IF;

  IF v_transfer.target_department_id <> v_clinic THEN
    RAISE EXCEPTION 'TEST FAIL: target must be requisition department';
  END IF;

  IF v_transfer.source_department_id = v_transfer.target_department_id THEN
    RAISE EXCEPTION 'TEST FAIL: source and target must differ';
  END IF;

  UPDATE temp_phase43_ids SET requisition_id = v_req_id, transfer_id = v_transfer.id;
END $$;

-- ============================================================================
-- Test: partial dispatch + cumulative dispatch + idempotency
-- ============================================================================
DO $$
DECLARE
  v_transfer_id uuid;
  v_product_id uuid;
  v_out1 integer;
  v_out2 integer;
  v_src_qty integer;
BEGIN
  SELECT transfer_id, product_id INTO v_transfer_id, v_product_id FROM temp_phase43_ids;

  PERFORM public.rpc_transfer_dispatch(
    v_transfer_id,
    jsonb_build_array(jsonb_build_object('product_id', v_product_id, 'quantity_dispatched', '4')),
    'partial dispatch 4'
  );

  SELECT public.internal_transfer_ledger_qty(v_transfer_id, t.transfer_group_id, v_product_id, 'transfer_out')
  INTO v_out1
  FROM public.transfers t WHERE t.id = v_transfer_id;

  IF v_out1 <> 4 THEN
    RAISE EXCEPTION 'TEST FAIL: partial dispatch ledger expected 4 got %', v_out1;
  END IF;

  SELECT ds.quantity INTO v_src_qty
  FROM public.department_stock ds
  WHERE ds.department_id = (SELECT central_id FROM temp_phase43_ids)
    AND ds.product_id = v_product_id;

  IF v_src_qty <> 96 THEN
    RAISE EXCEPTION 'TEST FAIL: source stock after dispatch 4 expected 96 got %', v_src_qty;
  END IF;

  -- Idempotent re-dispatch same qty
  PERFORM public.rpc_transfer_dispatch(
    v_transfer_id,
    jsonb_build_array(jsonb_build_object('product_id', v_product_id, 'quantity_dispatched', '4')),
    'idempotent dispatch'
  );

  SELECT public.internal_transfer_ledger_qty(v_transfer_id, t.transfer_group_id, v_product_id, 'transfer_out')
  INTO v_out2
  FROM public.transfers t WHERE t.id = v_transfer_id;

  IF v_out2 <> 4 THEN
    RAISE EXCEPTION 'TEST FAIL: idempotent dispatch duplicated ledger got %', v_out2;
  END IF;

  -- Cumulative dispatch to 7
  PERFORM public.rpc_transfer_dispatch(
    v_transfer_id,
    jsonb_build_array(jsonb_build_object('product_id', v_product_id, 'quantity_dispatched', '7')),
    'cumulative dispatch 7'
  );

  SELECT public.internal_transfer_ledger_qty(v_transfer_id, t.transfer_group_id, v_product_id, 'transfer_out')
  INTO v_out2
  FROM public.transfers t WHERE t.id = v_transfer_id;

  IF v_out2 <> 7 THEN
    RAISE EXCEPTION 'TEST FAIL: cumulative dispatch ledger expected 7 got %', v_out2;
  END IF;
END $$;

-- ============================================================================
-- Test: dispatch > approved must fail at DB/RPC level
-- ============================================================================
DO $$
DECLARE
  v_transfer_id uuid;
  v_product_id uuid;
  v_failed boolean := false;
BEGIN
  SELECT transfer_id, product_id INTO v_transfer_id, v_product_id FROM temp_phase43_ids;

  BEGIN
    PERFORM public.rpc_transfer_dispatch(
      v_transfer_id,
      jsonb_build_array(jsonb_build_object('product_id', v_product_id, 'quantity_dispatched', '999')),
      'over dispatch'
    );
  EXCEPTION WHEN OTHERS THEN
    v_failed := true;
  END;

  IF NOT v_failed THEN
    RAISE EXCEPTION 'TEST FAIL: dispatch above approved should fail';
  END IF;
END $$;

-- ============================================================================
-- Test: partial receive + receive <= dispatched + stock at target
-- ============================================================================
DO $$
DECLARE
  v_transfer_id uuid;
  v_product_id uuid;
  v_clinic uuid;
  v_in1 integer;
  v_tgt_qty integer;
  v_req_status text;
BEGIN
  SELECT transfer_id, product_id, clinic_id
  INTO v_transfer_id, v_product_id, v_clinic
  FROM temp_phase43_ids;

  PERFORM public.rpc_transfer_receive(
    v_transfer_id,
    jsonb_build_array(jsonb_build_object('product_id', v_product_id, 'quantity_received', '3')),
    'partial receive 3'
  );

  SELECT public.internal_transfer_ledger_qty(v_transfer_id, t.transfer_group_id, v_product_id, 'transfer_in')
  INTO v_in1
  FROM public.transfers t WHERE t.id = v_transfer_id;

  IF v_in1 <> 3 THEN
    RAISE EXCEPTION 'TEST FAIL: partial receive ledger expected 3 got %', v_in1;
  END IF;

  SELECT ds.quantity INTO v_tgt_qty
  FROM public.department_stock ds
  WHERE ds.department_id = v_clinic AND ds.product_id = v_product_id;

  IF v_tgt_qty <> 3 THEN
    RAISE EXCEPTION 'TEST FAIL: target stock after receive 3 expected 3 got %', v_tgt_qty;
  END IF;

  SELECT r.status INTO v_req_status
  FROM public.requisitions r
  WHERE r.id = (SELECT requisition_id FROM temp_phase43_ids);

  IF v_req_status NOT IN ('partially_received', 'received', 'partially_fulfilled', 'fulfilled') THEN
    RAISE EXCEPTION 'TEST FAIL: requisition status after partial receive unexpected %', v_req_status;
  END IF;
END $$;

-- ============================================================================
-- Test: receive > dispatched blocked
-- ============================================================================
DO $$
DECLARE
  v_transfer_id uuid;
  v_product_id uuid;
  v_failed boolean := false;
BEGIN
  SELECT transfer_id, product_id INTO v_transfer_id, v_product_id FROM temp_phase43_ids;

  BEGIN
    PERFORM public.rpc_transfer_receive(
      v_transfer_id,
      jsonb_build_array(jsonb_build_object('product_id', v_product_id, 'quantity_received', '999')),
      'over receive'
    );
  EXCEPTION WHEN OTHERS THEN
    v_failed := true;
  END;

  IF NOT v_failed THEN
    RAISE EXCEPTION 'TEST FAIL: receive above dispatched should fail';
  END IF;
END $$;

-- ============================================================================
-- Test: receive without prior dispatch ledger on new transfer (no group)
-- ============================================================================
DO $$
DECLARE
  v_new_transfer uuid;
  v_central uuid;
  v_clinic uuid;
  v_product_id uuid;
  v_failed boolean := false;
BEGIN
  SELECT central_id, clinic_id, product_id INTO v_central, v_clinic, v_product_id FROM temp_phase43_ids;

  INSERT INTO public.transfers (status, source_department_id, target_department_id, created_by)
  VALUES ('draft', v_central, v_clinic, (SELECT user_id FROM temp_phase43_ids))
  RETURNING id INTO v_new_transfer;

  INSERT INTO public.transfer_items (transfer_id, product_id, quantity_approved, quantity_dispatched)
  VALUES (v_new_transfer, v_product_id, 5, 5);

  BEGIN
    PERFORM public.rpc_transfer_receive(
      v_new_transfer,
      jsonb_build_array(jsonb_build_object('product_id', v_product_id, 'quantity_received', '1')),
      'receive without group'
    );
  EXCEPTION WHEN OTHERS THEN
    v_failed := true;
  END;

  IF NOT v_failed THEN
    RAISE EXCEPTION 'TEST FAIL: receive without transfer_group_id should fail';
  END IF;
END $$;

-- ============================================================================
-- Test: insufficient stock dispatch
-- ============================================================================
DO $$
DECLARE
  v_transfer_id uuid;
  v_product2 uuid;
  v_req uuid;
  v_failed boolean := false;
BEGIN
  INSERT INTO public.products (name, sku) VALUES ('Phase43 Empty', 'SKU-P43-EMPTY')
  ON CONFLICT (sku) DO NOTHING
  RETURNING id INTO v_product2;

  IF v_product2 IS NULL THEN
    SELECT id INTO v_product2 FROM public.products WHERE sku = 'SKU-P43-EMPTY';
  END IF;

  INSERT INTO public.requisitions (requester_id, department_id, status)
  VALUES (
    (SELECT user_id FROM temp_phase43_ids),
    (SELECT clinic_id FROM temp_phase43_ids),
    'submitted'
  )
  RETURNING id INTO v_req;

  INSERT INTO public.requisition_items (requisition_id, product_id, quantity_requested)
  VALUES (v_req, v_product2, 5);

  PERFORM public.rpc_requisition_approve(v_req);

  SELECT id INTO v_transfer_id FROM public.transfers WHERE requisition_id = v_req;

  BEGIN
    PERFORM public.rpc_transfer_dispatch(
      v_transfer_id,
      jsonb_build_array(jsonb_build_object('product_id', v_product2, 'quantity_dispatched', '1')),
      'no stock'
    );
  EXCEPTION WHEN OTHERS THEN
    v_failed := true;
  END;

  IF NOT v_failed THEN
    RAISE EXCEPTION 'TEST FAIL: dispatch without stock should fail';
  END IF;
END $$;

-- ============================================================================
-- Test: integrity runner returns zero errors for happy path transfer
-- ============================================================================
DO $$
DECLARE
  v_dispatch_gaps bigint;
  v_negative bigint;
BEGIN
  SELECT issue_count INTO v_dispatch_gaps
  FROM public.rpc_run_operational_integrity_checks()
  WHERE check_code = 'transfer_dispatch_ledger_gap';

  IF COALESCE(v_dispatch_gaps, 0) > 0 THEN
    RAISE EXCEPTION 'TEST FAIL: dispatch ledger gaps on seeded happy path (count=%)', v_dispatch_gaps;
  END IF;

  SELECT issue_count INTO v_negative
  FROM public.rpc_run_operational_integrity_checks()
  WHERE check_code = 'negative_stock';

  IF COALESCE(v_negative, 0) > 0 THEN
    RAISE EXCEPTION 'TEST FAIL: negative stock detected after happy path';
  END IF;
END $$;

-- ============================================================================
-- Test: batch lineage set on dispatch
-- ============================================================================
DO $$
DECLARE
  v_batch uuid;
BEGIN
  SELECT ti.batch_id INTO v_batch
  FROM public.transfer_items ti
  WHERE ti.transfer_id = (SELECT transfer_id FROM temp_phase43_ids);

  IF v_batch IS NULL THEN
    RAISE EXCEPTION 'TEST FAIL: batch_id must be set after dispatch';
  END IF;
END $$;

SELECT 'phase43_transfer_operational_integrity_test: OK' AS result;
