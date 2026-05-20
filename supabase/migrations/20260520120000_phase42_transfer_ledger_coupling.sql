-- ============================================================================
-- Phase 4.2: Transfer logistics ↔ inventory ledger coupling
--
-- Couples rpc_transfer_dispatch / rpc_transfer_receive to public.stock_movements:
--   dispatch  → transfer_out  (source department, delta only)
--   receive   → transfer_in   (target department, delta only)
--
-- Invariants preserved:
--   - stock_movements append-only
--   - transfers remain logistics entities (not derived from movements)
--   - partial dispatch/receive: cumulative quantities, ledger posts deltas only
--   - no double posting on idempotent re-submission (GREATEST + delta = 0)
--   - receive <= dispatched per line (existing CHECK + LEAST in RPC)
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Internal: apply one ledger line + department stock mutation (no global batch qty)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.internal_apply_transfer_ledger_delta(
  _movement_type text,
  _transfer_id uuid,
  _transfer_group_id uuid,
  _department_id uuid,
  _product_id uuid,
  _batch_id uuid,
  _quantity integer,
  _created_by uuid,
  _notes text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_department_qty integer;
  v_department_batch_qty integer;
  v_department_batch_product_id uuid;
  v_total_stock integer;
  v_unit_cost numeric;
  v_line_cost numeric;
  v_note text;
BEGIN
  IF _movement_type NOT IN ('transfer_out', 'transfer_in') THEN
    RAISE EXCEPTION 'Invalid transfer ledger movement type: %', _movement_type;
  END IF;

  IF _quantity IS NULL OR _quantity <= 0 THEN
    RAISE EXCEPTION 'Ledger quantity must be positive';
  END IF;

  IF _batch_id IS NULL OR _product_id IS NULL OR _department_id IS NULL THEN
    RAISE EXCEPTION 'batch_id, product_id and department_id are required for transfer ledger';
  END IF;

  IF _transfer_group_id IS NULL THEN
    RAISE EXCEPTION 'transfer_group_id is required for transfer ledger';
  END IF;

  SELECT unit_cost
  INTO v_unit_cost
  FROM public.batches
  WHERE id = _batch_id AND product_id = _product_id;

  IF v_unit_cost IS NULL THEN
    RAISE EXCEPTION 'Batch not found for product';
  END IF;

  v_line_cost := _quantity * v_unit_cost;
  v_note := COALESCE(NULLIF(btrim(_notes), ''), format('transfer_id=%s', _transfer_id));

  IF _movement_type = 'transfer_out' THEN
    SELECT quantity
    INTO v_department_qty
    FROM public.department_stock
    WHERE department_id = _department_id AND product_id = _product_id
    FOR UPDATE;

    IF v_department_qty IS NULL OR v_department_qty < _quantity THEN
      RAISE EXCEPTION 'Insufficient source department stock for product %', _product_id;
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
      RAISE EXCEPTION 'Insufficient source department batch stock';
    END IF;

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
      NULL,
      v_unit_cost,
      v_line_cost,
      _transfer_group_id,
      _department_id,
      _created_by,
      v_note
    );

    UPDATE public.department_batch_stock
    SET quantity = v_department_batch_qty - _quantity
    WHERE department_id = _department_id AND batch_id = _batch_id;

    UPDATE public.department_stock
    SET quantity = v_department_qty - _quantity
    WHERE department_id = _department_id AND product_id = _product_id;

  ELSE
    -- transfer_in
    SELECT quantity
    INTO v_department_qty
    FROM public.department_stock
    WHERE department_id = _department_id AND product_id = _product_id
    FOR UPDATE;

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
      NULL,
      v_unit_cost,
      v_line_cost,
      _transfer_group_id,
      _department_id,
      _created_by,
      v_note
    );

    UPDATE public.department_batch_stock
    SET quantity = v_department_batch_qty + _quantity
    WHERE department_id = _department_id AND batch_id = _batch_id;

    IF v_department_qty IS NULL THEN
      INSERT INTO public.department_stock (department_id, product_id, quantity)
      VALUES (_department_id, _product_id, _quantity);
    ELSE
      UPDATE public.department_stock
      SET quantity = v_department_qty + _quantity
      WHERE department_id = _department_id AND product_id = _product_id;
    END IF;
  END IF;

  SELECT COALESCE(SUM(quantity), 0)
  INTO v_total_stock
  FROM public.department_stock
  WHERE product_id = _product_id;

  UPDATE public.products
  SET current_stock = v_total_stock
  WHERE id = _product_id;
END;
$$;

COMMENT ON FUNCTION public.internal_apply_transfer_ledger_delta IS
  'Phase 4.2: posts one transfer_out or transfer_in ledger line and updates department_stock / department_batch_stock. SECURITY DEFINER; invoke only from transfer RPCs.';

REVOKE ALL ON FUNCTION public.internal_apply_transfer_ledger_delta(text, uuid, uuid, uuid, uuid, uuid, integer, uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.internal_apply_transfer_ledger_delta(text, uuid, uuid, uuid, uuid, uuid, integer, uuid, text) FROM anon, authenticated;

-- ----------------------------------------------------------------------------
-- Internal: consume dispatch/receive delta across department batches (FEFO)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.internal_consume_transfer_delta_ledger(
  _movement_type text,
  _transfer_id uuid,
  _transfer_group_id uuid,
  _department_id uuid,
  _product_id uuid,
  _batch_id_hint uuid,
  _quantity integer,
  _created_by uuid,
  _notes text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_remaining integer;
  v_batch_id uuid;
  v_batch_avail integer;
  v_take integer;
  v_primary_batch uuid;
  v_rec record;
BEGIN
  IF _quantity IS NULL OR _quantity <= 0 THEN
    RETURN _batch_id_hint;
  END IF;

  v_remaining := _quantity;
  v_primary_batch := _batch_id_hint;

  IF _movement_type = 'transfer_out' AND _batch_id_hint IS NOT NULL THEN
    SELECT dbs.quantity
    INTO v_batch_avail
    FROM public.department_batch_stock dbs
    WHERE dbs.department_id = _department_id
      AND dbs.batch_id = _batch_id_hint
      AND dbs.product_id = _product_id
    FOR UPDATE;

    IF v_batch_avail IS NOT NULL AND v_batch_avail > 0 THEN
      v_take := LEAST(v_remaining, v_batch_avail);
      PERFORM public.internal_apply_transfer_ledger_delta(
        'transfer_out',
        _transfer_id,
        _transfer_group_id,
        _department_id,
        _product_id,
        _batch_id_hint,
        v_take,
        _created_by,
        _notes
      );
      v_remaining := v_remaining - v_take;
      v_primary_batch := COALESCE(v_primary_batch, _batch_id_hint);
    END IF;
  ELSIF _movement_type = 'transfer_in' AND _batch_id_hint IS NOT NULL THEN
    PERFORM public.internal_apply_transfer_ledger_delta(
      'transfer_in',
      _transfer_id,
      _transfer_group_id,
      _department_id,
      _product_id,
      _batch_id_hint,
      v_remaining,
      _created_by,
      _notes
    );
    RETURN _batch_id_hint;
  END IF;

  IF _movement_type = 'transfer_out' THEN
    FOR v_rec IN
      SELECT dbs.batch_id, dbs.quantity AS avail_qty
      FROM public.department_batch_stock dbs
      JOIN public.batches b ON b.id = dbs.batch_id
      WHERE dbs.department_id = _department_id
        AND dbs.product_id = _product_id
        AND dbs.quantity > 0
        AND (_batch_id_hint IS NULL OR dbs.batch_id IS DISTINCT FROM _batch_id_hint)
      ORDER BY b.expiry_date NULLS LAST, b.created_at, dbs.batch_id
      FOR UPDATE OF dbs
    LOOP
      EXIT WHEN v_remaining <= 0;
      v_take := LEAST(v_remaining, v_rec.avail_qty);
      IF v_take <= 0 THEN
        CONTINUE;
      END IF;
      PERFORM public.internal_apply_transfer_ledger_delta(
        'transfer_out',
        _transfer_id,
        _transfer_group_id,
        _department_id,
        _product_id,
        v_rec.batch_id,
        v_take,
        _created_by,
        _notes
      );
      v_primary_batch := COALESCE(v_primary_batch, v_rec.batch_id);
      v_remaining := v_remaining - v_take;
    END LOOP;

    IF v_remaining > 0 THEN
      RAISE EXCEPTION 'Insufficient department batch stock to dispatch % units of product %', _quantity, _product_id;
    END IF;
  ELSE
    -- transfer_in: single batch lineage from dispatch (hint required)
    IF _batch_id_hint IS NULL THEN
      RAISE EXCEPTION 'batch_id is required on transfer item before receive ledger posting';
    END IF;
    PERFORM public.internal_apply_transfer_ledger_delta(
      'transfer_in',
      _transfer_id,
      _transfer_group_id,
      _department_id,
      _product_id,
      _batch_id_hint,
      v_remaining,
      _created_by,
      _notes
    );
    v_primary_batch := _batch_id_hint;
  END IF;

  RETURN v_primary_batch;
END;
$$;

COMMENT ON FUNCTION public.internal_consume_transfer_delta_ledger IS
  'Phase 4.2: posts transfer_out (FEFO multi-batch) or transfer_in (single batch lineage) for a quantity delta.';

REVOKE ALL ON FUNCTION public.internal_consume_transfer_delta_ledger(text, uuid, uuid, uuid, uuid, uuid, integer, uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.internal_consume_transfer_delta_ledger(text, uuid, uuid, uuid, uuid, uuid, integer, uuid, text) FROM anon, authenticated;

-- ----------------------------------------------------------------------------
-- rpc_transfer_dispatch (ledger-aware)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.rpc_transfer_dispatch(
  _transfer_id uuid,
  _dispatch_items jsonb,
  _audit_reason text DEFAULT NULL,
  _payload jsonb DEFAULT '{}'::jsonb
)
RETURNS public.transfers
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_transfer public.transfers;
  v_any_dispatchable boolean;
  v_sum_approved integer;
  v_sum_dispatched integer;
  v_sum_received integer;
  v_req public.requisitions;
  v_transfer_group_id uuid;
  v_rec record;
  v_delta integer;
  v_resolved_batch uuid;
  v_notes text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '28000';
  END IF;

  IF _transfer_id IS NULL THEN
    RAISE EXCEPTION 'transfer_id is required';
  END IF;

  IF _dispatch_items IS NULL OR jsonb_typeof(_dispatch_items) <> 'array' OR jsonb_array_length(_dispatch_items) = 0 THEN
    RAISE EXCEPTION 'dispatch_items is required';
  END IF;

  PERFORM set_config('app.state_machine_rpc', 'on', true);

  SELECT *
  INTO v_transfer
  FROM public.transfers
  WHERE id = _transfer_id
  FOR UPDATE;

  IF v_transfer IS NULL THEN
    RAISE EXCEPTION 'Transfer not found';
  END IF;

  IF v_transfer.status NOT IN ('draft', 'dispatched') THEN
    RAISE EXCEPTION 'Transfer dispatch allowed only from draft or dispatched status';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.transfer_items ti
    WHERE ti.transfer_id = _transfer_id
      AND ti.quantity_approved > ti.quantity_dispatched
  )
  INTO v_any_dispatchable;

  IF NOT v_any_dispatchable THEN
    RAISE EXCEPTION 'No dispatchable transfer items found';
  END IF;

  CREATE TEMP TABLE _dispatch_snap ON COMMIT DROP AS
  SELECT
    ti.id AS transfer_item_id,
    ti.product_id,
    ti.batch_id,
    ti.quantity_dispatched AS old_dispatched
  FROM public.transfer_items ti
  WHERE ti.transfer_id = _transfer_id;

  WITH input_items AS (
    SELECT
      NULLIF(btrim(COALESCE(x.product_id, '')), '')::uuid AS product_id,
      (x.quantity_dispatched)::integer AS quantity_dispatched
    FROM jsonb_to_recordset(_dispatch_items) AS x(product_id text, quantity_dispatched text)
  )
  UPDATE public.transfer_items ti
  SET quantity_dispatched = GREATEST(
    ti.quantity_dispatched,
    LEAST(
      COALESCE((SELECT ii.quantity_dispatched FROM input_items ii WHERE ii.product_id = ti.product_id), ti.quantity_dispatched),
      ti.quantity_approved
    )
  )
  WHERE ti.transfer_id = _transfer_id
    AND EXISTS (SELECT 1 FROM input_items ii WHERE ii.product_id = ti.product_id)
    AND (SELECT ii.quantity_dispatched FROM input_items ii WHERE ii.product_id = ti.product_id) IS NOT NULL
    AND (SELECT ii.quantity_dispatched FROM input_items ii WHERE ii.product_id = ti.product_id) >= 0;

  v_transfer_group_id := v_transfer.transfer_group_id;
  IF v_transfer_group_id IS NULL THEN
    v_transfer_group_id := gen_random_uuid();
    UPDATE public.transfers
    SET transfer_group_id = v_transfer_group_id
    WHERE id = _transfer_id;
  END IF;

  v_notes := COALESCE(NULLIF(btrim(_audit_reason), ''), 'rpc_transfer_dispatch');

  FOR v_rec IN
    SELECT
      ti.id,
      ti.product_id,
      ti.batch_id,
      ti.quantity_dispatched - snap.old_dispatched AS delta
    FROM public.transfer_items ti
    INNER JOIN _dispatch_snap snap ON snap.transfer_item_id = ti.id
    WHERE ti.transfer_id = _transfer_id
      AND ti.quantity_dispatched > snap.old_dispatched
  LOOP
    v_delta := v_rec.delta;
    v_resolved_batch := public.internal_consume_transfer_delta_ledger(
      'transfer_out',
      _transfer_id,
      v_transfer_group_id,
      v_transfer.source_department_id,
      v_rec.product_id,
      v_rec.batch_id,
      v_delta,
      v_uid,
      v_notes
    );
    IF v_resolved_batch IS NOT NULL AND v_rec.batch_id IS DISTINCT FROM v_resolved_batch THEN
      UPDATE public.transfer_items
      SET batch_id = v_resolved_batch
      WHERE id = v_rec.id;
    END IF;
  END LOOP;

  SELECT
    COALESCE(SUM(ti.quantity_approved), 0),
    COALESCE(SUM(ti.quantity_dispatched), 0),
    COALESCE(SUM(ti.quantity_received), 0)
  INTO v_sum_approved, v_sum_dispatched, v_sum_received
  FROM public.transfer_items ti
  WHERE ti.transfer_id = _transfer_id;

  IF v_sum_dispatched <= 0 THEN
    RAISE EXCEPTION 'Dispatch requires positive dispatched quantity';
  END IF;

  UPDATE public.transfers
  SET status = CASE
                WHEN v_sum_dispatched >= v_sum_approved AND v_sum_approved > 0 THEN 'dispatched'
                ELSE 'draft'
              END,
      dispatched_at = CASE
                        WHEN dispatched_at IS NULL THEN now()
                        ELSE dispatched_at
                      END
  WHERE id = _transfer_id
  RETURNING * INTO v_transfer;

  IF v_transfer.requisition_id IS NOT NULL THEN
    SELECT *
    INTO v_req
    FROM public.requisitions
    WHERE id = v_transfer.requisition_id
    FOR UPDATE;

    IF v_req IS NOT NULL THEN
      UPDATE public.requisition_items ri
      SET quantity_dispatched = GREATEST(ri.quantity_dispatched, ti.quantity_dispatched)
      FROM public.transfer_items ti
      WHERE ri.requisition_id = v_transfer.requisition_id
        AND ti.transfer_id = _transfer_id
        AND ti.product_id = ri.product_id;

      UPDATE public.requisitions r
      SET status = CASE
                     WHEN (
                       SELECT COALESCE(SUM(COALESCE(ri.quantity_dispatched, 0)), 0)
                       FROM public.requisition_items ri
                       WHERE ri.requisition_id = r.id
                     ) >= (
                       SELECT COALESCE(SUM(COALESCE(ri.quantity_approved, 0)), 0)
                       FROM public.requisition_items ri
                       WHERE ri.requisition_id = r.id
                     )
                     AND (
                       SELECT COALESCE(SUM(COALESCE(ri.quantity_approved, 0)), 0)
                       FROM public.requisition_items ri
                       WHERE ri.requisition_id = r.id
                     ) > 0
                     THEN 'fulfilled'
                     ELSE 'partially_fulfilled'
                   END
      WHERE r.id = v_transfer.requisition_id;
    END IF;
  END IF;

  IF to_regprocedure('public.rpc_audit_log(text,text,uuid,uuid,text,jsonb,uuid,inet,text,text)') IS NOT NULL THEN
    PERFORM public.rpc_audit_log(
      'transfer_dispatched',
      'transfer',
      v_transfer.id,
      v_transfer.source_department_id,
      _audit_reason,
      COALESCE(_payload, '{}'::jsonb) || jsonb_build_object(
        'rpc', 'rpc_transfer_dispatch',
        'transfer_group_id', v_transfer_group_id,
        'status_to', v_transfer.status
      ),
      NULL, NULL, NULL, NULL
    );
  ELSIF to_regclass('public.audit_events') IS NOT NULL THEN
    INSERT INTO public.audit_events (
      actor_user_id, actor_role, action, entity, entity_id, department_id, reason, payload
    ) VALUES (
      v_uid, 'unknown', 'transfer_dispatched', 'transfer', v_transfer.id,
      v_transfer.source_department_id,
      NULLIF(btrim(COALESCE(_audit_reason, '')), ''),
      COALESCE(_payload, '{}'::jsonb) || jsonb_build_object(
        'rpc', 'rpc_transfer_dispatch',
        'transfer_group_id', v_transfer_group_id
      )
    );
  END IF;

  RETURN v_transfer;
END;
$$;

-- ----------------------------------------------------------------------------
-- rpc_transfer_receive (ledger-aware)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.rpc_transfer_receive(
  _transfer_id uuid,
  _receive_items jsonb,
  _audit_reason text DEFAULT NULL,
  _payload jsonb DEFAULT '{}'::jsonb
)
RETURNS public.transfers
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_transfer public.transfers;
  v_sum_dispatched integer;
  v_sum_received integer;
  v_req public.requisitions;
  v_status_from text;
  v_transfer_group_id uuid;
  v_rec record;
  v_delta integer;
  v_notes text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '28000';
  END IF;

  IF _transfer_id IS NULL THEN
    RAISE EXCEPTION 'transfer_id is required';
  END IF;

  IF _receive_items IS NULL OR jsonb_typeof(_receive_items) <> 'array' OR jsonb_array_length(_receive_items) = 0 THEN
    RAISE EXCEPTION 'receive_items is required';
  END IF;

  PERFORM set_config('app.state_machine_rpc', 'on', true);

  SELECT *
  INTO v_transfer
  FROM public.transfers
  WHERE id = _transfer_id
  FOR UPDATE;

  IF v_transfer IS NULL THEN
    RAISE EXCEPTION 'Transfer not found';
  END IF;

  IF v_transfer.status NOT IN ('draft', 'dispatched', 'partially_received') THEN
    RAISE EXCEPTION 'Transfer receive allowed only from draft, dispatched or partially_received status';
  END IF;

  v_status_from := v_transfer.status;

  SELECT
    COALESCE(SUM(ti.quantity_dispatched), 0),
    COALESCE(SUM(ti.quantity_received), 0)
  INTO v_sum_dispatched, v_sum_received
  FROM public.transfer_items ti
  WHERE ti.transfer_id = _transfer_id;

  IF v_sum_dispatched <= 0 THEN
    RAISE EXCEPTION 'Receive requires dispatched quantities';
  END IF;

  CREATE TEMP TABLE _receive_snap ON COMMIT DROP AS
  SELECT
    ti.id AS transfer_item_id,
    ti.product_id,
    ti.batch_id,
    ti.quantity_received AS old_received
  FROM public.transfer_items ti
  WHERE ti.transfer_id = _transfer_id;

  WITH input_items AS (
    SELECT
      NULLIF(btrim(COALESCE(x.product_id, '')), '')::uuid AS product_id,
      (x.quantity_received)::integer AS quantity_received
    FROM jsonb_to_recordset(_receive_items) AS x(product_id text, quantity_received text)
  )
  UPDATE public.transfer_items ti
  SET quantity_received = GREATEST(
    ti.quantity_received,
    LEAST(
      COALESCE((SELECT ii.quantity_received FROM input_items ii WHERE ii.product_id = ti.product_id), ti.quantity_received),
      ti.quantity_dispatched
    )
  )
  WHERE ti.transfer_id = _transfer_id
    AND EXISTS (SELECT 1 FROM input_items ii WHERE ii.product_id = ti.product_id)
    AND (SELECT ii.quantity_received FROM input_items ii WHERE ii.product_id = ti.product_id) IS NOT NULL
    AND (SELECT ii.quantity_received FROM input_items ii WHERE ii.product_id = ti.product_id) >= 0;

  v_transfer_group_id := v_transfer.transfer_group_id;
  IF v_transfer_group_id IS NULL THEN
    RAISE EXCEPTION 'Transfer has no transfer_group_id; dispatch ledger must run before receive';
  END IF;

  v_notes := COALESCE(NULLIF(btrim(_audit_reason), ''), 'rpc_transfer_receive');

  FOR v_rec IN
    SELECT
      ti.id,
      ti.product_id,
      ti.batch_id,
      ti.quantity_received - snap.old_received AS delta
    FROM public.transfer_items ti
    INNER JOIN _receive_snap snap ON snap.transfer_item_id = ti.id
    WHERE ti.transfer_id = _transfer_id
      AND ti.quantity_received > snap.old_received
  LOOP
    v_delta := v_rec.delta;
    IF v_rec.batch_id IS NULL THEN
      RAISE EXCEPTION 'Transfer item % missing batch_id; cannot post receive ledger without dispatch batch lineage', v_rec.id;
    END IF;
    PERFORM public.internal_consume_transfer_delta_ledger(
      'transfer_in',
      _transfer_id,
      v_transfer_group_id,
      v_transfer.target_department_id,
      v_rec.product_id,
      v_rec.batch_id,
      v_delta,
      v_uid,
      v_notes
    );
  END LOOP;

  SELECT
    COALESCE(SUM(ti.quantity_dispatched), 0),
    COALESCE(SUM(ti.quantity_received), 0)
  INTO v_sum_dispatched, v_sum_received
  FROM public.transfer_items ti
  WHERE ti.transfer_id = _transfer_id;

  UPDATE public.transfers
  SET status = CASE
                WHEN v_sum_received >= v_sum_dispatched AND v_sum_dispatched > 0 THEN 'received'
                ELSE 'partially_received'
              END,
      received_at = CASE
                      WHEN v_sum_received >= v_sum_dispatched AND v_sum_dispatched > 0 THEN COALESCE(received_at, now())
                      ELSE received_at
                    END
  WHERE id = _transfer_id
  RETURNING * INTO v_transfer;

  IF v_transfer.requisition_id IS NOT NULL THEN
    SELECT *
    INTO v_req
    FROM public.requisitions
    WHERE id = v_transfer.requisition_id
    FOR UPDATE;

    IF v_req IS NOT NULL THEN
      UPDATE public.requisition_items ri
      SET quantity_received = GREATEST(ri.quantity_received, ti.quantity_received)
      FROM public.transfer_items ti
      WHERE ri.requisition_id = v_transfer.requisition_id
        AND ti.transfer_id = _transfer_id
        AND ti.product_id = ri.product_id;

      UPDATE public.requisitions r
      SET status = CASE
                     WHEN (
                       SELECT COALESCE(SUM(COALESCE(ri.quantity_received, 0)), 0)
                       FROM public.requisition_items ri
                       WHERE ri.requisition_id = r.id
                     ) >= (
                       SELECT COALESCE(SUM(COALESCE(ri.quantity_approved, 0)), 0)
                       FROM public.requisition_items ri
                       WHERE ri.requisition_id = r.id
                     )
                     AND (
                       SELECT COALESCE(SUM(COALESCE(ri.quantity_approved, 0)), 0)
                       FROM public.requisition_items ri
                       WHERE ri.requisition_id = r.id
                     ) > 0
                     THEN 'received'
                     ELSE 'partially_received'
                   END,
          closed_at = CASE
                        WHEN (
                          SELECT COALESCE(SUM(COALESCE(ri.quantity_received, 0)), 0)
                          FROM public.requisition_items ri
                          WHERE ri.requisition_id = r.id
                        ) >= (
                          SELECT COALESCE(SUM(COALESCE(ri.quantity_approved, 0)), 0)
                          FROM public.requisition_items ri
                          WHERE ri.requisition_id = r.id
                        )
                        AND (
                          SELECT COALESCE(SUM(COALESCE(ri.quantity_approved, 0)), 0)
                          FROM public.requisition_items ri
                          WHERE ri.requisition_id = r.id
                        ) > 0
                        THEN COALESCE(r.closed_at, now())
                        ELSE r.closed_at
                      END,
          closed_by = CASE
                        WHEN (
                          SELECT COALESCE(SUM(COALESCE(ri.quantity_received, 0)), 0)
                          FROM public.requisition_items ri
                          WHERE ri.requisition_id = r.id
                        ) >= (
                          SELECT COALESCE(SUM(COALESCE(ri.quantity_approved, 0)), 0)
                          FROM public.requisition_items ri
                          WHERE ri.requisition_id = r.id
                        )
                        AND (
                          SELECT COALESCE(SUM(COALESCE(ri.quantity_approved, 0)), 0)
                          FROM public.requisition_items ri
                          WHERE ri.requisition_id = r.id
                        ) > 0
                        THEN COALESCE(r.closed_by, v_uid)
                        ELSE r.closed_by
                      END
      WHERE r.id = v_transfer.requisition_id;
    END IF;
  END IF;

  IF to_regprocedure('public.rpc_audit_log(text,text,uuid,uuid,text,jsonb,uuid,inet,text,text)') IS NOT NULL THEN
    PERFORM public.rpc_audit_log(
      'transfer_received',
      'transfer',
      v_transfer.id,
      v_transfer.target_department_id,
      _audit_reason,
      COALESCE(_payload, '{}'::jsonb) || jsonb_build_object(
        'rpc', 'rpc_transfer_receive',
        'transfer_group_id', v_transfer_group_id,
        'status_from', v_status_from,
        'status_to', v_transfer.status
      ),
      NULL, NULL, NULL, NULL
    );
  ELSIF to_regclass('public.audit_events') IS NOT NULL THEN
    INSERT INTO public.audit_events (
      actor_user_id, actor_role, action, entity, entity_id, department_id, reason, payload
    ) VALUES (
      v_uid, 'unknown', 'transfer_received', 'transfer', v_transfer.id,
      v_transfer.target_department_id,
      NULLIF(btrim(COALESCE(_audit_reason, '')), ''),
      COALESCE(_payload, '{}'::jsonb) || jsonb_build_object(
        'rpc', 'rpc_transfer_receive',
        'transfer_group_id', v_transfer_group_id,
        'status_from', v_status_from,
        'status_to', v_transfer.status
      )
    );
  END IF;

  RETURN v_transfer;
END;
$$;
