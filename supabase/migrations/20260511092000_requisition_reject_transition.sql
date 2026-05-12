-- ============================================================================
-- Migration: implement requisition reject transition
-- Scope: rpc_requisition_reject only
-- ============================================================================

ALTER TABLE public.requisitions
  ADD COLUMN IF NOT EXISTS rejected_reason text NULL,
  ADD COLUMN IF NOT EXISTS rejected_comment text NULL;

CREATE OR REPLACE FUNCTION public.rpc_requisition_reject(
  _requisition_id uuid,
  _rejected_reason text,
  _rejected_comment text DEFAULT NULL,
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
BEGIN
  BEGIN
    IF v_uid IS NULL THEN
      RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '28000';
    END IF;

    IF _requisition_id IS NULL THEN
      RAISE EXCEPTION 'requisition_id is required';
    END IF;

    IF NULLIF(btrim(COALESCE(_rejected_reason, '')), '') IS NULL THEN
      RAISE EXCEPTION 'rejected_reason is required';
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

    IF v_row.status <> 'submitted' THEN
      RAISE EXCEPTION 'Requisition reject allowed only from submitted status';
    END IF;

    IF EXISTS (
      SELECT 1
      FROM public.transfers
      WHERE requisition_id = _requisition_id
    ) THEN
      RAISE EXCEPTION 'Cannot reject requisition with existing transfer';
    END IF;

    UPDATE public.requisitions
    SET status = 'rejected',
        rejected_at = now(),
        rejected_by = v_uid,
        rejected_reason = NULLIF(btrim(_rejected_reason), ''),
        rejected_comment = NULLIF(btrim(COALESCE(_rejected_comment, '')), '')
    WHERE id = _requisition_id
    RETURNING * INTO v_row;

    PERFORM public.rpc_requisition__write_audit_event_if_available(
      'requisition_rejected',
      v_row.id,
      v_row.department_id,
      _audit_reason,
      COALESCE(_payload, '{}'::jsonb) || jsonb_build_object(
        'rpc', 'rpc_requisition_reject',
        'status_from', 'submitted',
        'status_to', 'rejected',
        'rejected_reason', _rejected_reason,
        'has_rejected_comment',
          NULLIF(btrim(COALESCE(_rejected_comment, '')), '') IS NOT NULL
      )
    );

    RETURN v_row;
  EXCEPTION
    WHEN OTHERS THEN
      RAISE;
  END;
END;
$$;

