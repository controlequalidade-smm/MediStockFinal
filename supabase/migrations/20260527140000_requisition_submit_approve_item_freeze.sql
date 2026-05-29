-- ============================================================================
-- Requisition submit/approve: freeze requisition_items at submit (draft-only edits)
--
-- State Authority alignment:
--   draft     = line items editable
--   submit    = freeze quantity_approved (while still draft), then submitted
--   approve   = no requisition_items writes; transfer + status only
-- ============================================================================

-- ----------------------------------------------------------------------------
-- rpc_requisition_create: quantity_approved starts NULL (not 0)
-- ----------------------------------------------------------------------------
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
      NULL,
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
    )
    VALUES (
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

-- ----------------------------------------------------------------------------
-- rpc_requisition_submit: freeze quantity_approved while draft, then submit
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

  -- Freeze line quantities while parent requisition is still draft (draft_only trigger).
  UPDATE public.requisition_items
  SET quantity_approved = quantity_requested
  WHERE requisition_id = _requisition_id
    AND (quantity_approved IS NULL OR quantity_approved <= 0);

  IF NOT EXISTS (
    SELECT 1
    FROM public.requisition_items ri
    WHERE ri.requisition_id = _requisition_id
      AND ri.quantity_approved > 0
  ) THEN
    RAISE EXCEPTION 'Requisition submit requires at least one line with quantity_approved > 0';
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
    COALESCE(_payload, '{}'::jsonb) || jsonb_build_object(
      'rpc', 'rpc_requisition_submit',
      'status_from', 'draft',
      'status_to', 'submitted'
    )
  );

  RETURN v_row;
END;
$$;

-- ----------------------------------------------------------------------------
-- rpc_requisition_approve: no requisition_items writes; use frozen quantities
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

  IF NOT EXISTS (
    SELECT 1
    FROM public.requisition_items ri
    WHERE ri.requisition_id = _requisition_id
      AND ri.quantity_approved > 0
  ) THEN
    RAISE EXCEPTION 'Requisition approve requires frozen quantity_approved on items (submit first)';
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

COMMENT ON FUNCTION public.rpc_requisition_submit(
  uuid,
  text,
  jsonb
) IS
  'Draft → submitted: freezes quantity_approved from quantity_requested (draft-only item edit), then updates header.';

COMMENT ON FUNCTION public.rpc_requisition_approve(
  uuid,
  text,
  jsonb
) IS
  'Submitted → approved: reads frozen quantity_approved; creates/syncs transfer; does not mutate requisition_items.';
