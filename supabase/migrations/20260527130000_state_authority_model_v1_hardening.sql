-- ============================================================================
-- State Authority Model v1.0 hardening
-- - Adds rpc_requisition_create (draft creation via RPC authority)
-- - Blocks direct protected updates on transfers unless app.state_machine_rpc=on
-- - Deprecates legacy rpc_requisition_fulfill in production flow
-- ============================================================================

CREATE OR REPLACE FUNCTION public.rpc_requisition_create(
  _department_id uuid,
  _items jsonb,
  _notes text DEFAULT NULL,
  _payload jsonb DEFAULT '{}'::jsonb
)
RETURNS public.requisitions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_req public.requisitions;
  v_item record;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '28000';
  END IF;

  IF _department_id IS NULL THEN
    RAISE EXCEPTION 'department_id is required';
  END IF;

  IF _items IS NULL OR jsonb_typeof(_items) <> 'array' OR jsonb_array_length(_items) = 0 THEN
    RAISE EXCEPTION 'items is required';
  END IF;

  IF NOT (
    public.has_role(v_uid, 'admin'::app_role)
    OR public.has_role(v_uid, 'super_admin'::app_role)
    OR public.has_role(v_uid, 'manager'::app_role)
    OR public.has_role(v_uid, 'department_technician'::app_role)
  ) THEN
    RAISE EXCEPTION 'Not authorized to create requisitions' USING ERRCODE = '42501';
  END IF;

  IF public.has_role(v_uid, 'department_technician'::app_role)
     AND NOT public.is_user_in_department(v_uid, _department_id) THEN
    RAISE EXCEPTION 'Department technicians can only create requisitions for own department'
      USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.requisitions (
    requester_id,
    department_id,
    status,
    notes
  )
  VALUES (
    v_uid,
    _department_id,
    'draft',
    NULLIF(btrim(COALESCE(_notes, '')), '')
  )
  RETURNING * INTO v_req;

  FOR v_item IN
    SELECT
      NULLIF(btrim(COALESCE(x.product_id, '')), '')::uuid AS product_id,
      (x.quantity)::integer AS quantity
    FROM jsonb_to_recordset(_items) AS x(product_id text, quantity text)
  LOOP
    IF v_item.product_id IS NULL THEN
      RAISE EXCEPTION 'Each item requires product_id';
    END IF;
    IF v_item.quantity IS NULL OR v_item.quantity <= 0 THEN
      RAISE EXCEPTION 'Each item requires quantity > 0';
    END IF;

    INSERT INTO public.requisition_items (
      requisition_id,
      product_id,
      quantity_requested,
      quantity_approved,
      quantity_dispatched,
      quantity_received,
      quantity_rejected
    )
    VALUES (
      v_req.id,
      v_item.product_id,
      v_item.quantity,
      0,
      0,
      0,
      0
    );
  END LOOP;

  IF to_regprocedure('public.rpc_audit_log(text,text,uuid,uuid,text,jsonb,uuid,inet,text,text)') IS NOT NULL THEN
    PERFORM public.rpc_audit_log(
      'requisition_created',
      'requisition',
      v_req.id,
      v_req.department_id,
      NULL,
      COALESCE(_payload, '{}'::jsonb) || jsonb_build_object('rpc', 'rpc_requisition_create'),
      NULL, NULL, NULL, NULL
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
    ) VALUES (
      v_uid,
      'unknown',
      'requisition_created',
      'requisition',
      v_req.id,
      v_req.department_id,
      NULL,
      COALESCE(_payload, '{}'::jsonb) || jsonb_build_object('rpc', 'rpc_requisition_create')
    );
  END IF;

  RETURN v_req;
END;
$$;

GRANT EXECUTE ON FUNCTION public.rpc_requisition_create(uuid, jsonb, text, jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.guard_transfer_protected_updates_via_rpc()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF (
      NEW.status IS DISTINCT FROM OLD.status
      OR NEW.dispatched_at IS DISTINCT FROM OLD.dispatched_at
      OR NEW.received_at IS DISTINCT FROM OLD.received_at
      OR NEW.rejected_at IS DISTINCT FROM OLD.rejected_at
      OR NEW.cancelled_at IS DISTINCT FROM OLD.cancelled_at
      OR NEW.rejection_reason IS DISTINCT FROM OLD.rejection_reason
    )
    AND COALESCE(current_setting('app.state_machine_rpc', true), '') <> 'on' THEN
    RAISE EXCEPTION 'Direct transfer protected-field updates are blocked; use RPC functions only'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS guard_transfer_protected_updates_via_rpc ON public.transfers;
CREATE TRIGGER guard_transfer_protected_updates_via_rpc
BEFORE UPDATE OF status, dispatched_at, received_at, rejected_at, cancelled_at, rejection_reason ON public.transfers
FOR EACH ROW
EXECUTE FUNCTION public.guard_transfer_protected_updates_via_rpc();

CREATE OR REPLACE FUNCTION public.rpc_requisition_fulfill(
  _requisition_id uuid,
  _source_department_id uuid,
  _notes text DEFAULT NULL
)
RETURNS public.requisitions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RAISE EXCEPTION 'rpc_requisition_fulfill is deprecated and blocked in production; use transfer dispatch/receive RPC flow'
    USING ERRCODE = 'P0001';
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_requisition_fulfill(uuid, uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.rpc_requisition_fulfill(uuid, uuid, text) FROM anon, authenticated;
