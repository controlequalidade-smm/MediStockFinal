-- =====================================================================
-- STATE AUTHORITY MODEL v1.0 HARDENING (FIXED)
-- Safe for production deployment
-- =====================================================================

-- =========================
-- 1. RPC: CREATE REQUISITION
-- =========================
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
    RAISE EXCEPTION 'Not authenticated';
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
    RAISE EXCEPTION 'Not authorized';
  END IF;

  IF public.has_role(v_uid, 'department_technician'::app_role)
     AND NOT public.is_user_in_department(v_uid, _department_id) THEN
    RAISE EXCEPTION 'Not allowed for this department';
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
      (x.product_id)::uuid AS product_id,
      (x.quantity)::integer AS quantity
    FROM jsonb_to_recordset(_items) AS x(product_id text, quantity text)
  LOOP
    IF v_item.product_id IS NULL THEN
      RAISE EXCEPTION 'Invalid product_id';
    END IF;

    IF v_item.quantity IS NULL OR v_item.quantity <= 0 THEN
      RAISE EXCEPTION 'Invalid quantity';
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

  RETURN v_req;
END;
$$;

GRANT EXECUTE ON FUNCTION public.rpc_requisition_create(uuid, jsonb, text, jsonb)
TO authenticated;


-- =========================
-- 2. TRANSFER GUARD (FIXED)
-- =========================
CREATE OR REPLACE FUNCTION public.guard_transfer_protected_updates_via_rpc()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF current_setting('app.state_machine_rpc', true) IS DISTINCT FROM 'on' THEN
    IF (
      NEW.status IS DISTINCT FROM OLD.status OR
      NEW.dispatched_at IS DISTINCT FROM OLD.dispatched_at OR
      NEW.received_at IS DISTINCT FROM OLD.received_at OR
      NEW.rejected_at IS DISTINCT FROM OLD.rejected_at OR
      NEW.cancelled_at IS DISTINCT FROM OLD.cancelled_at OR
      NEW.rejection_reason IS DISTINCT FROM OLD.rejection_reason
    ) THEN
      RAISE EXCEPTION 'Direct update blocked: use RPC only';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS guard_transfer_protected_updates_via_rpc ON public.transfers;

CREATE TRIGGER guard_transfer_protected_updates_via_rpc
BEFORE UPDATE ON public.transfers
FOR EACH ROW
EXECUTE FUNCTION public.guard_transfer_protected_updates_via_rpc();


-- =========================
-- 3. DEPRECATE FULFILL (SAFE)
-- =========================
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
  RAISE EXCEPTION
    'rpc_requisition_fulfill is deprecated and blocked in production; use transfer dispatch/receive workflow instead'
    USING ERRCODE = 'P0001';
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_requisition_fulfill(uuid, uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.rpc_requisition_fulfill(uuid, uuid, text) FROM anon;
REVOKE ALL ON FUNCTION public.rpc_requisition_fulfill(uuid, uuid, text) FROM authenticated;