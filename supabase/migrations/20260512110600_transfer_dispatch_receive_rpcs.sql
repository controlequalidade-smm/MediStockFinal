-- ============================================================================
-- Migration: transfer engine RPCs (dispatch + receive)
-- Scope: rpc_transfer_dispatch, rpc_transfer_receive only
-- ============================================================================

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
BEGIN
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

    -- Status mapping without introducing new states:
    -- - keep draft while not fully dispatched
    -- - dispatched when fully dispatched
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

    -- Audit (best effort, without modifying shared helpers)
    IF to_regprocedure('public.rpc_audit_log(text,text,uuid,uuid,text,jsonb,uuid,inet,text,text)') IS NOT NULL THEN
      PERFORM public.rpc_audit_log(
        'transfer_dispatched',
        'transfer',
        v_transfer.id,
        v_transfer.source_department_id,
        _audit_reason,
        COALESCE(_payload, '{}'::jsonb) || jsonb_build_object(
          'rpc', 'rpc_transfer_dispatch',
          'status_from', v_transfer.status,
          'status_to', v_transfer.status
        ),
        NULL,
        NULL,
        NULL,
        NULL
      );
    ELSIF to_regclass('public.audit_events') IS NOT NULL THEN
      INSERT INTO public.audit_events (
        actor_user_id,
        actor_role,
        action,
        entity,
        entity_id,
        department_id,
        reason,
        payload
      )
      VALUES (
        v_uid,
        'unknown',
        'transfer_dispatched',
        'transfer',
        v_transfer.id,
        v_transfer.source_department_id,
        NULLIF(btrim(COALESCE(_audit_reason, '')), ''),
        COALESCE(_payload, '{}'::jsonb) || jsonb_build_object(
          'rpc', 'rpc_transfer_dispatch'
        )
      );
    END IF;

    RETURN v_transfer;
  EXCEPTION
    WHEN OTHERS THEN
      RAISE;
  END;
END;
$$;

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
BEGIN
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
      RAISE EXCEPTION 'Transfer receive allowed only from dispatched or partially_received status';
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
          'status_from', v_status_from,
          'status_to', v_transfer.status
        ),
        NULL,
        NULL,
        NULL,
        NULL
      );
    ELSIF to_regclass('public.audit_events') IS NOT NULL THEN
      INSERT INTO public.audit_events (
        actor_user_id,
        actor_role,
        action,
        entity,
        entity_id,
        department_id,
        reason,
        payload
      )
      VALUES (
        v_uid,
        'unknown',
        'transfer_received',
        'transfer',
        v_transfer.id,
        v_transfer.target_department_id,
        NULLIF(btrim(COALESCE(_audit_reason, '')), ''),
        COALESCE(_payload, '{}'::jsonb) || jsonb_build_object(
          'rpc', 'rpc_transfer_receive',
          'status_from', v_status_from,
          'status_to', v_transfer.status
        )
      );
    END IF;

    RETURN v_transfer;
  EXCEPTION
    WHEN OTHERS THEN
      RAISE;
  END;
END;
$$;

