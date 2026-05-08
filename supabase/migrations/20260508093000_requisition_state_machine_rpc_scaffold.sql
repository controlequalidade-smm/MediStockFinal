-- ============================================================================
-- Migration: standardized requisition state-machine RPC scaffold
-- Scope: scaffolding + guards only (no full business transition logic)
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1) Shared helper: best-effort audit event write (if available)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.rpc_requisition__write_audit_event_if_available(
  _action text,
  _entity_id uuid,
  _department_id uuid DEFAULT NULL,
  _reason text DEFAULT NULL,
  _payload jsonb DEFAULT '{}'::jsonb
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_actor_role text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '28000';
  END IF;

  -- Prefer canonical audit RPC when present.
  IF to_regprocedure('public.rpc_audit_log(text,text,uuid,uuid,text,jsonb,uuid,inet,text,text)') IS NOT NULL THEN
    PERFORM public.rpc_audit_log(
      _action,
      'requisition',
      _entity_id,
      _department_id,
      _reason,
      COALESCE(_payload, '{}'::jsonb),
      NULL,
      NULL,
      NULL,
      NULL
    );
    RETURN;
  END IF;

  -- Fallback direct insert only when audit_events table exists.
  IF to_regclass('public.audit_events') IS NULL THEN
    RETURN;
  END IF;

  SELECT ur.role::text
  INTO v_actor_role
  FROM public.user_roles ur
  WHERE ur.user_id = v_uid
  LIMIT 1;

  IF v_actor_role IS NULL THEN
    v_actor_role := 'unknown';
  END IF;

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
    v_actor_role,
    _action,
    'requisition',
    _entity_id,
    _department_id,
    NULLIF(btrim(COALESCE(_reason, '')), ''),
    COALESCE(_payload, '{}'::jsonb)
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- 2) Authorization scaffold helper
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.rpc_require_department_role(
  _department_id uuid,
  _allowed_roles text[]
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '28000';
  END IF;

  IF _department_id IS NULL THEN
    RAISE EXCEPTION 'department_id is required';
  END IF;

  IF _allowed_roles IS NULL OR array_length(_allowed_roles, 1) IS NULL THEN
    RAISE EXCEPTION 'allowed_roles is required';
  END IF;

  -- Scaffold-only authorization gate.
  -- Final RBAC/department resolution logic will be implemented in a follow-up migration.
  RAISE EXCEPTION 'Authorization scaffold not implemented yet'
    USING ERRCODE = '0A000';
END;
$$;

-- ----------------------------------------------------------------------------
-- 3) Guard trigger: block protected requisition field direct writes
-- ----------------------------------------------------------------------------
ALTER TABLE public.requisitions
  ADD COLUMN IF NOT EXISTS submitted_at timestamptz NULL,
  ADD COLUMN IF NOT EXISTS submitted_by uuid NULL REFERENCES auth.users(id),
  ADD COLUMN IF NOT EXISTS approved_at timestamptz NULL,
  ADD COLUMN IF NOT EXISTS approved_by uuid NULL REFERENCES auth.users(id),
  ADD COLUMN IF NOT EXISTS rejected_at timestamptz NULL,
  ADD COLUMN IF NOT EXISTS rejected_by uuid NULL REFERENCES auth.users(id);

CREATE OR REPLACE FUNCTION public.guard_requisition_protected_updates_via_rpc()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF (
      NEW.status IS DISTINCT FROM OLD.status
      OR NEW.approved_at IS DISTINCT FROM OLD.approved_at
      OR NEW.approved_by IS DISTINCT FROM OLD.approved_by
      OR NEW.rejected_at IS DISTINCT FROM OLD.rejected_at
      OR NEW.rejected_by IS DISTINCT FROM OLD.rejected_by
      OR NEW.submitted_at IS DISTINCT FROM OLD.submitted_at
      OR NEW.submitted_by IS DISTINCT FROM OLD.submitted_by
      OR NEW.closed_at IS DISTINCT FROM OLD.closed_at
      OR NEW.closed_by IS DISTINCT FROM OLD.closed_by
    )
    AND COALESCE(current_setting('app.state_machine_rpc', true), '') <> 'on' THEN
    RAISE EXCEPTION 'Direct requisition protected-field updates are blocked; use RPC functions only'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS guard_requisition_status_updates_via_rpc ON public.requisitions;
DROP TRIGGER IF EXISTS guard_requisition_protected_updates_via_rpc ON public.requisitions;
CREATE TRIGGER guard_requisition_protected_updates_via_rpc
BEFORE UPDATE OF status, approved_at, approved_by, rejected_at, rejected_by, submitted_at, submitted_by, closed_at, closed_by ON public.requisitions
FOR EACH ROW
EXECUTE FUNCTION public.guard_requisition_protected_updates_via_rpc();

-- ----------------------------------------------------------------------------
-- 4) Guard trigger: block protected requisition item direct writes
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.guard_requisition_items_protected_updates_via_rpc()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF (
      NEW.quantity_approved IS DISTINCT FROM OLD.quantity_approved
      OR NEW.quantity_dispatched IS DISTINCT FROM OLD.quantity_dispatched
      OR NEW.quantity_received IS DISTINCT FROM OLD.quantity_received
      OR NEW.quantity_rejected IS DISTINCT FROM OLD.quantity_rejected
    )
    AND COALESCE(current_setting('app.state_machine_rpc', true), '') <> 'on' THEN
    RAISE EXCEPTION 'Direct requisition item protected-field updates are blocked; use RPC functions only'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS guard_requisition_items_protected_updates_via_rpc ON public.requisition_items;
CREATE TRIGGER guard_requisition_items_protected_updates_via_rpc
BEFORE UPDATE OF quantity_approved, quantity_dispatched, quantity_received, quantity_rejected ON public.requisition_items
FOR EACH ROW
EXECUTE FUNCTION public.guard_requisition_items_protected_updates_via_rpc();

-- ----------------------------------------------------------------------------
-- 5) RPC scaffold: submit
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.rpc_requisition_submit(
  _requisition_id uuid,
  _reason text DEFAULT NULL,
  _payload jsonb DEFAULT '{}'::jsonb
)
RETURNS public.requisitions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_row public.requisitions;
BEGIN
  -- Explicit transaction-logic wrapper (atomic block with controlled failures).
  BEGIN
    IF v_uid IS NULL THEN
      RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '28000';
    END IF;

    IF _requisition_id IS NULL THEN
      RAISE EXCEPTION 'requisition_id is required';
    END IF;

    PERFORM set_config('app.state_machine_rpc', 'on', true);

    SELECT *
    INTO v_row
    FROM public.requisitions
    WHERE id = _requisition_id
    FOR UPDATE;

    IF v_row IS NULL THEN
      RAISE EXCEPTION 'Requisition not found';
    END IF;

    PERFORM public.rpc_requisition__write_audit_event_if_available(
      'rpc_requisition_submit_scaffold_called',
      v_row.id,
      v_row.department_id,
      _reason,
      COALESCE(_payload, '{}'::jsonb)
    );

    -- Scaffold only: transition logic intentionally not implemented yet.
    RETURN v_row;
  EXCEPTION
    WHEN OTHERS THEN
      RAISE;
  END;
END;
$$;

-- ----------------------------------------------------------------------------
-- 6) RPC scaffold: approve
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.rpc_requisition_approve(
  _requisition_id uuid,
  _reason text DEFAULT NULL,
  _payload jsonb DEFAULT '{}'::jsonb
)
RETURNS public.requisitions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_row public.requisitions;
BEGIN
  BEGIN
    IF v_uid IS NULL THEN
      RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '28000';
    END IF;

    IF _requisition_id IS NULL THEN
      RAISE EXCEPTION 'requisition_id is required';
    END IF;

    PERFORM set_config('app.state_machine_rpc', 'on', true);

    SELECT *
    INTO v_row
    FROM public.requisitions
    WHERE id = _requisition_id
    FOR UPDATE;

    IF v_row IS NULL THEN
      RAISE EXCEPTION 'Requisition not found';
    END IF;

    PERFORM public.rpc_requisition__write_audit_event_if_available(
      'rpc_requisition_approve_scaffold_called',
      v_row.id,
      v_row.department_id,
      _reason,
      COALESCE(_payload, '{}'::jsonb)
    );

    RETURN v_row;
  EXCEPTION
    WHEN OTHERS THEN
      RAISE;
  END;
END;
$$;

-- ----------------------------------------------------------------------------
-- 7) RPC scaffold: reject
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.rpc_requisition_reject(
  _requisition_id uuid,
  _reason text DEFAULT NULL,
  _payload jsonb DEFAULT '{}'::jsonb
)
RETURNS public.requisitions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_row public.requisitions;
BEGIN
  BEGIN
    IF v_uid IS NULL THEN
      RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '28000';
    END IF;

    IF _requisition_id IS NULL THEN
      RAISE EXCEPTION 'requisition_id is required';
    END IF;

    PERFORM set_config('app.state_machine_rpc', 'on', true);

    SELECT *
    INTO v_row
    FROM public.requisitions
    WHERE id = _requisition_id
    FOR UPDATE;

    IF v_row IS NULL THEN
      RAISE EXCEPTION 'Requisition not found';
    END IF;

    PERFORM public.rpc_requisition__write_audit_event_if_available(
      'rpc_requisition_reject_scaffold_called',
      v_row.id,
      v_row.department_id,
      _reason,
      COALESCE(_payload, '{}'::jsonb)
    );

    RETURN v_row;
  EXCEPTION
    WHEN OTHERS THEN
      RAISE;
  END;
END;
$$;

-- ----------------------------------------------------------------------------
-- 8) RPC scaffold: close remaining
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.rpc_requisition_close_remaining(
  _requisition_id uuid,
  _reason text DEFAULT NULL,
  _payload jsonb DEFAULT '{}'::jsonb
)
RETURNS public.requisitions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_row public.requisitions;
BEGIN
  BEGIN
    IF v_uid IS NULL THEN
      RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '28000';
    END IF;

    IF _requisition_id IS NULL THEN
      RAISE EXCEPTION 'requisition_id is required';
    END IF;

    PERFORM set_config('app.state_machine_rpc', 'on', true);

    SELECT *
    INTO v_row
    FROM public.requisitions
    WHERE id = _requisition_id
    FOR UPDATE;

    IF v_row IS NULL THEN
      RAISE EXCEPTION 'Requisition not found';
    END IF;

    PERFORM public.rpc_requisition__write_audit_event_if_available(
      'rpc_requisition_close_remaining_scaffold_called',
      v_row.id,
      v_row.department_id,
      _reason,
      COALESCE(_payload, '{}'::jsonb)
    );

    RETURN v_row;
  EXCEPTION
    WHEN OTHERS THEN
      RAISE;
  END;
END;
$$;

-- ----------------------------------------------------------------------------
-- 9) Grants for authenticated API callers
-- ----------------------------------------------------------------------------
GRANT EXECUTE ON FUNCTION public.rpc_require_department_role(uuid, text[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_requisition_submit(uuid, text, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_requisition_approve(uuid, text, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_requisition_reject(uuid, text, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_requisition_close_remaining(uuid, text, jsonb) TO authenticated;
