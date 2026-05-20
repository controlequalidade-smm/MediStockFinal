-- ============================================================================
-- Phase 4.3A: Requisition approve → transfer logistics semantics
--
-- Fixes invalid transfer creation (source = target = requisition department).
-- Canonical semantics:
--   source_department_id = central warehouse (stock origin)
--   target_department_id = requisition.department_id (requesting dept)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.internal_resolve_central_department_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT d.id
  FROM public.departments d
  WHERE d.is_central_warehouse = true
  ORDER BY d.created_at
  LIMIT 1;
$$;

COMMENT ON FUNCTION public.internal_resolve_central_department_id IS
  'Returns the primary central warehouse department id (is_central_warehouse = true).';

REVOKE ALL ON FUNCTION public.internal_resolve_central_department_id() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.internal_resolve_central_department_id() FROM anon, authenticated;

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
  v_central_id uuid;
  v_target_exists boolean;
  v_central_exists boolean;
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

  IF v_row.department_id IS NULL THEN
    RAISE EXCEPTION 'Requisition department_id is required';
  END IF;

  SELECT EXISTS (SELECT 1 FROM public.departments d WHERE d.id = v_row.department_id)
  INTO v_target_exists;

  IF NOT v_target_exists THEN
    RAISE EXCEPTION 'Requisition department does not exist';
  END IF;

  IF public.is_central_department(v_row.department_id) THEN
    RAISE EXCEPTION 'Requisitions from central warehouse cannot create outbound transfers via approve';
  END IF;

  v_central_id := public.internal_resolve_central_department_id();

  IF v_central_id IS NULL THEN
    RAISE EXCEPTION 'Central warehouse department is not configured';
  END IF;

  SELECT EXISTS (SELECT 1 FROM public.departments d WHERE d.id = v_central_id)
  INTO v_central_exists;

  IF NOT v_central_exists THEN
    RAISE EXCEPTION 'Central warehouse department record is missing';
  END IF;

  IF v_central_id = v_row.department_id THEN
    RAISE EXCEPTION 'Invalid logistics: source and target department cannot be the same';
  END IF;

  UPDATE public.requisition_items
  SET quantity_approved = COALESCE(quantity_approved, quantity_requested)
  WHERE requisition_id = _requisition_id;

  SELECT t.id
  INTO v_transfer_id
  FROM public.transfers t
  WHERE t.requisition_id = _requisition_id;

  IF v_transfer_id IS NULL THEN
    INSERT INTO public.transfers (
      status,
      source_department_id,
      target_department_id,
      requisition_id,
      created_by
    )
    VALUES (
      'draft',
      v_central_id,
      v_row.department_id,
      v_row.id,
      v_uid
    )
    RETURNING id INTO v_transfer_id;
  ELSE
    UPDATE public.transfers t
    SET source_department_id = v_central_id,
        target_department_id = v_row.department_id
    WHERE t.id = v_transfer_id
      AND t.status = 'draft'
      AND NOT EXISTS (
        SELECT 1
        FROM public.transfer_items ti
        WHERE ti.transfer_id = t.id
          AND ti.quantity_dispatched > 0
      )
      AND (
        t.source_department_id IS DISTINCT FROM v_central_id
        OR t.target_department_id IS DISTINCT FROM v_row.department_id
      );
  END IF;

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
      'source_department_id', v_central_id,
      'target_department_id', v_row.department_id,
      'rpc', 'rpc_requisition_approve',
      'status_from', 'submitted',
      'status_to', 'approved'
    )
  );

  RETURN v_row;
END;
$$;

-- Backfill draft transfers created with source = target (pre-4.3) before any dispatch
UPDATE public.transfers t
SET
  source_department_id = public.internal_resolve_central_department_id(),
  target_department_id = r.department_id
FROM public.requisitions r
WHERE t.requisition_id = r.id
  AND t.status = 'draft'
  AND r.department_id IS NOT NULL
  AND public.internal_resolve_central_department_id() IS NOT NULL
  AND t.source_department_id = t.target_department_id
  AND t.source_department_id IS DISTINCT FROM public.internal_resolve_central_department_id()
  AND NOT public.is_central_department(r.department_id)
  AND NOT EXISTS (
    SELECT 1
    FROM public.transfer_items ti
    WHERE ti.transfer_id = t.id
      AND ti.quantity_dispatched > 0
  );

-- Advisory constraint for new transfers (NOT VALID until historical rows are clean)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_transfers_source_target_distinct'
  ) THEN
    ALTER TABLE public.transfers
      ADD CONSTRAINT chk_transfers_source_target_distinct
      CHECK (source_department_id <> target_department_id) NOT VALID;
  END IF;
END
$$;

COMMENT ON CONSTRAINT chk_transfers_source_target_distinct ON public.transfers IS
  'Phase 4.3: logistics transfers must have distinct source (central) and target departments.';
