-- ============================================================================
-- Migration: Phase 3 stabilization — requisition state authority resolution
--
-- Goal (no new statuses, no lifecycle redesign):
--   - Retire lifecycle-graph ownership from BEFORE UPDATE trigger
--     public.enforce_requisition_status_transition()
--   - Keep trigger as a safety layer: immutability + explicit RPC context
--   - Preserve DB CHECK domains and existing RPC / transfer sync behavior
--
-- Conflict addressed:
--   Legacy trigger hardcoded allowed transitions (draft→submitted→…→received)
--   and rejected canonical RPC-driven states (partially_fulfilled,
--   partially_received, close_remaining → received, etc.).
--
-- Companion fix:
--   public.rpc_requisition_fulfill historically relied on the trigger to stamp
--   fulfilled_by / fulfilled_at and used app.rpc (not app.state_machine_rpc).
--   Guard trigger requires app.state_machine_rpc for protected status writes.
-- ============================================================================

COMMENT ON FUNCTION public.enforce_requisition_status_transition() IS
  'Safety-only: when requisition.status is unchanged, prevents tampering with workflow audit columns; when status changes, requires app.state_machine_rpc=''on'' (RPC-owned transitions). Does not encode lifecycle graphs.';

CREATE OR REPLACE FUNCTION public.enforce_requisition_status_transition()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
BEGIN
  IF NEW.status IS NULL THEN
    RAISE EXCEPTION 'Requisition status is required';
  END IF;

  IF OLD.status IS NOT DISTINCT FROM NEW.status THEN
    IF OLD.submitted_by IS DISTINCT FROM NEW.submitted_by
      OR OLD.submitted_at IS DISTINCT FROM NEW.submitted_at
      OR OLD.approved_by IS DISTINCT FROM NEW.approved_by
      OR OLD.approved_at IS DISTINCT FROM NEW.approved_at
      OR OLD.rejected_by IS DISTINCT FROM NEW.rejected_by
      OR OLD.rejected_at IS DISTINCT FROM NEW.rejected_at
      OR OLD.fulfilled_by IS DISTINCT FROM NEW.fulfilled_by
      OR OLD.fulfilled_at IS DISTINCT FROM NEW.fulfilled_at
      OR OLD.received_by IS DISTINCT FROM NEW.received_by
      OR OLD.received_at IS DISTINCT FROM NEW.received_at THEN
      RAISE EXCEPTION 'Audit fields are immutable';
    END IF;
    RETURN NEW;
  END IF;

  IF COALESCE(current_setting('app.state_machine_rpc', true), '') = 'on' THEN
    RETURN NEW;
  END IF;

  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '28000';
  END IF;

  RAISE EXCEPTION 'Requisition status transitions must use authorized RPCs'
    USING ERRCODE = '42501';
END;
$$;

-- Keep trigger attached; function body is the stabilization change.
DROP TRIGGER IF EXISTS enforce_requisition_status_transition ON public.requisitions;
CREATE TRIGGER enforce_requisition_status_transition
BEFORE UPDATE ON public.requisitions
FOR EACH ROW
EXECUTE FUNCTION public.enforce_requisition_status_transition();

-- Surgical: align legacy fulfill RPC with RPC guard + former trigger side-effects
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
DECLARE
  v_requisition public.requisitions;
  v_item public.requisition_items;
  v_batch_id uuid;
  v_batch_qty integer;
  v_source_qty integer;
  v_target_qty integer;
  v_total_stock integer;
  v_source_batch_qty integer;
  v_target_batch_qty integer;
  v_source_batch_product_id uuid;
  v_target_batch_product_id uuid;
  v_has_coverage boolean;
  v_unit_cost numeric;
  v_line_cost numeric;
  v_transfer_group_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '28000';
  END IF;
  IF _source_department_id IS NULL THEN
    RAISE EXCEPTION 'Source department is required';
  END IF;
  PERFORM set_config('app.rpc', 'true', true);
  PERFORM set_config('app.state_machine_rpc', 'on', true);
  SELECT *
  INTO v_requisition
  FROM public.requisitions
  WHERE id = _requisition_id
  FOR UPDATE;
  IF v_requisition IS NULL THEN
    RAISE EXCEPTION 'Requisition not found';
  END IF;
  IF v_requisition.status <> 'approved' THEN
    RAISE EXCEPTION 'Requisition is not approved';
  END IF;
  SELECT EXISTS (
    SELECT 1
    FROM public.pharmacy_coverage pc
    WHERE pc.user_id = auth.uid()
      AND pc.department_id = v_requisition.department_id
  )
  INTO v_has_coverage;
  IF NOT (
    public.has_role(auth.uid(), 'admin'::app_role)
    OR public.has_role(auth.uid(), 'super_admin'::app_role)
    OR (
      public.has_role(auth.uid(), 'pharmacy_manager'::app_role)
      AND v_has_coverage
    )
    OR (
      public.has_role(auth.uid(), 'pharmacy_technician'::app_role)
      AND v_has_coverage
      AND public.is_user_in_department(auth.uid(), _source_department_id)
    )
  ) THEN
    RAISE EXCEPTION 'Not authorized to fulfill requisitions' USING ERRCODE = '42501';
  END IF;
  FOR v_item IN
    SELECT *
    FROM public.requisition_items
    WHERE requisition_id = _requisition_id
    ORDER BY created_at
  LOOP
    IF v_item.quantity_approved IS NULL THEN
      RAISE EXCEPTION 'Approved quantity missing for requisition item';
    END IF;
    IF v_item.quantity_approved <= 0 THEN
      CONTINUE;
    END IF;
    SELECT id, quantity, unit_cost
    INTO v_batch_id, v_batch_qty, v_unit_cost
    FROM public.batches
    WHERE product_id = v_item.product_id AND quantity >= v_item.quantity_approved
    ORDER BY expiry_date NULLS LAST, created_at
    LIMIT 1
    FOR UPDATE;
    IF v_batch_id IS NULL THEN
      RAISE EXCEPTION 'No batch has sufficient quantity';
    END IF;
    SELECT quantity
    INTO v_source_qty
    FROM public.department_stock
    WHERE department_id = _source_department_id AND product_id = v_item.product_id
    FOR UPDATE;
    IF v_source_qty IS NULL OR v_source_qty < v_item.quantity_approved THEN
      RAISE EXCEPTION 'Insufficient source department stock';
    END IF;
    SELECT quantity, product_id
    INTO v_source_batch_qty, v_source_batch_product_id
    FROM public.department_batch_stock
    WHERE department_id = _source_department_id AND batch_id = v_batch_id
    FOR UPDATE;
    IF v_source_batch_qty IS NULL THEN
      RAISE EXCEPTION 'Insufficient source department batch stock';
    END IF;
    IF v_source_batch_product_id IS NOT NULL AND v_source_batch_product_id <> v_item.product_id THEN
      RAISE EXCEPTION 'Department batch stock product mismatch';
    END IF;
    IF v_source_batch_qty < v_item.quantity_approved THEN
      RAISE EXCEPTION 'Insufficient source department batch stock';
    END IF;
    SELECT quantity
    INTO v_target_qty
    FROM public.department_stock
    WHERE department_id = v_requisition.department_id AND product_id = v_item.product_id
    FOR UPDATE;
    INSERT INTO public.department_batch_stock (department_id, batch_id, product_id, quantity)
    VALUES (v_requisition.department_id, v_batch_id, v_item.product_id, 0)
    ON CONFLICT (department_id, batch_id) DO NOTHING;
    SELECT quantity, product_id
    INTO v_target_batch_qty, v_target_batch_product_id
    FROM public.department_batch_stock
    WHERE department_id = v_requisition.department_id AND batch_id = v_batch_id
    FOR UPDATE;
    IF v_target_batch_product_id IS NOT NULL AND v_target_batch_product_id <> v_item.product_id THEN
      RAISE EXCEPTION 'Department batch stock product mismatch';
    END IF;
    UPDATE public.department_stock
    SET quantity = v_source_qty - v_item.quantity_approved
    WHERE department_id = _source_department_id AND product_id = v_item.product_id;
    UPDATE public.department_batch_stock
    SET quantity = v_source_batch_qty - v_item.quantity_approved
    WHERE department_id = _source_department_id AND batch_id = v_batch_id;
    IF v_target_qty IS NULL THEN
      INSERT INTO public.department_stock (department_id, product_id, quantity)
      VALUES (v_requisition.department_id, v_item.product_id, v_item.quantity_approved);
    ELSE
      UPDATE public.department_stock
      SET quantity = v_target_qty + v_item.quantity_approved
      WHERE department_id = v_requisition.department_id AND product_id = v_item.product_id;
    END IF;
    UPDATE public.department_batch_stock
    SET quantity = v_target_batch_qty + v_item.quantity_approved
    WHERE department_id = v_requisition.department_id AND batch_id = v_batch_id;
    v_line_cost := v_item.quantity_approved * v_unit_cost;
    v_transfer_group_id := gen_random_uuid();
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
      v_batch_id,
      v_item.product_id,
      v_item.quantity_approved,
      NULL,
      v_unit_cost,
      v_line_cost,
      v_transfer_group_id,
      _source_department_id,
      auth.uid(),
      _notes
    );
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
      v_batch_id,
      v_item.product_id,
      v_item.quantity_approved,
      NULL,
      v_unit_cost,
      v_line_cost,
      v_transfer_group_id,
      v_requisition.department_id,
      auth.uid(),
      _notes
    );
    SELECT COALESCE(SUM(quantity), 0)
    INTO v_total_stock
    FROM public.department_stock
    WHERE product_id = v_item.product_id;
    UPDATE public.products
    SET current_stock = v_total_stock
    WHERE id = v_item.product_id;
  END LOOP;
  UPDATE public.requisitions
  SET status = 'fulfilled',
      fulfilled_by = auth.uid(),
      fulfilled_at = now()
  WHERE id = _requisition_id
  RETURNING * INTO v_requisition;
  RETURN v_requisition;
END;
$$;
