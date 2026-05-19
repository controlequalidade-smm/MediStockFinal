-- ============================================================================
-- Migration: implement requisition submit and approve transitions
-- Scope: rpc_requisition_submit and rpc_requisition_approve only
-- ============================================================================

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'uq_transfers_requisition_id'
  ) THEN
    ALTER TABLE public.transfers
      ADD CONSTRAINT uq_transfers_requisition_id UNIQUE (requisition_id);
  END IF;
END
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'uq_transfer_items_transfer_id_product_id'
  ) THEN
    ALTER TABLE public.transfer_items
      ADD CONSTRAINT uq_transfer_items_transfer_id_product_id UNIQUE (transfer_id, product_id);
  END IF;
END
$$;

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

    IF v_row.status <> 'draft' THEN
      RAISE EXCEPTION 'Requisition submit allowed only from draft status';
    END IF;

    UPDATE public.requisitions
    SET status = 'submitted',
        submitted_at = now(),
        submitted_by = v_uid
    WHERE id = _requisition_id
    RETURNING * INTO v_row;

    PERFORM public.rpc_requisition__write_audit_event_if_available(
      'requisition_submitted',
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
  v_transfer_id uuid;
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

    IF v_row.status <> 'submitted' THEN
      RAISE EXCEPTION 'Requisition approve allowed only from submitted status';
    END IF;

    UPDATE public.requisition_items
    SET quantity_approved = COALESCE(quantity_approved, quantity_requested)
    WHERE requisition_id = _requisition_id;

    IF v_row.department_id IS NULL THEN
      RAISE EXCEPTION 'Requisition department_id is required to create transfer header';
    END IF;

    INSERT INTO public.transfers (
      status,
      source_department_id,
      target_department_id,
      requisition_id,
      created_by
    )
    VALUES (
      'draft',
      v_row.department_id,
      v_row.department_id,
      v_row.id,
      v_uid
    )
    RETURNING id INTO v_transfer_id;

    INSERT INTO public.transfer_items (
      transfer_id,
      product_id,
      batch_id,
      quantity_approved
    )
    SELECT
      v_transfer_id,
      ri.product_id,
      NULL,
      ri.quantity_approved
    FROM public.requisition_items ri
    WHERE ri.requisition_id = _requisition_id
      AND ri.quantity_approved > 0
    ON CONFLICT (transfer_id, product_id) DO NOTHING;

    UPDATE public.requisitions
    SET status = 'approved',
        approved_at = now(),
        approved_by = v_uid
    WHERE id = _requisition_id
    RETURNING * INTO v_row;

    PERFORM public.rpc_requisition__write_audit_event_if_available(
      'requisition_approved',
      v_row.id,
      v_row.department_id,
      _reason,
      COALESCE(_payload, '{}'::jsonb) || jsonb_build_object(
        'transfer_id', v_transfer_id,
        'rpc', 'rpc_requisition_approve',
        'status_from', 'submitted',
        'status_to', 'approved'
      )
    );

    RETURN v_row;
  EXCEPTION
    WHEN OTHERS THEN
      RAISE;
  END;
END;
$$;
