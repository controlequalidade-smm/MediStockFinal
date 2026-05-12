-- ============================================================================
-- Migration: implement requisition close-remaining transition
-- Scope: rpc_requisition_close_remaining only
-- ============================================================================

ALTER TABLE public.requisitions
  ADD COLUMN IF NOT EXISTS closure_reason text NULL,
  ADD COLUMN IF NOT EXISTS closure_comment text NULL;

CREATE OR REPLACE FUNCTION public.rpc_requisition_close_remaining(
  _requisition_id uuid,
  _closure_reason text,
  _closure_comment text DEFAULT NULL,
  _audit_reason text DEFAULT NULL,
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
  v_status_from text;
BEGIN
  BEGIN
    IF v_uid IS NULL THEN
      RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '28000';
    END IF;

    IF _requisition_id IS NULL THEN
      RAISE EXCEPTION 'requisition_id is required';
    END IF;

    IF NULLIF(btrim(COALESCE(_closure_reason, '')), '') IS NULL THEN
      RAISE EXCEPTION 'closure_reason is required';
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

    IF v_row.status NOT IN ('partially_fulfilled', 'fulfilled', 'partially_received') THEN
      RAISE EXCEPTION
        'Requisition close_remaining allowed only from partially_fulfilled, fulfilled, or partially_received status';
    END IF;

    v_status_from := v_row.status;

    UPDATE public.requisitions
    SET status = 'received',
        closed_at = now(),
        closed_by = v_uid,
        closure_reason = NULLIF(btrim(_closure_reason), ''),
        closure_comment = NULLIF(btrim(COALESCE(_closure_comment, '')), '')
    WHERE id = _requisition_id
    RETURNING * INTO v_row;

    PERFORM public.rpc_requisition__write_audit_event_if_available(
      'requisition_closed_remaining',
      v_row.id,
      v_row.department_id,
      _audit_reason,
      COALESCE(_payload, '{}'::jsonb) || jsonb_build_object(
        'rpc', 'rpc_requisition_close_remaining',
        'status_from', v_status_from,
        'status_to', 'received',
        'closure_reason', _closure_reason,
        'has_closure_comment',
          NULLIF(btrim(COALESCE(_closure_comment, '')), '') IS NOT NULL
      )
    );

    RETURN v_row;
  EXCEPTION
    WHEN OTHERS THEN
      RAISE;
  END;
END;
$$;

