CREATE TABLE IF NOT EXISTS public.pharmacy_coverage (
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  department_id UUID NOT NULL REFERENCES public.departments(id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, department_id)
);

ALTER TABLE public.pharmacy_coverage ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Read pharmacy coverage"
ON public.pharmacy_coverage
FOR SELECT
TO authenticated
USING (
  public.has_role(auth.uid(), 'admin'::app_role)
  OR public.has_role(auth.uid(), 'super_admin'::app_role)
  OR public.has_role(auth.uid(), 'pharmacy_manager'::app_role)
  OR (
    public.has_role(auth.uid(), 'pharmacy_technician'::app_role)
    AND user_id = auth.uid()
  )
);

CREATE POLICY "Manage pharmacy coverage"
ON public.pharmacy_coverage
FOR ALL
TO authenticated
USING (
  public.has_role(auth.uid(), 'admin'::app_role)
  OR public.has_role(auth.uid(), 'super_admin'::app_role)
  OR public.has_role(auth.uid(), 'pharmacy_manager'::app_role)
)
WITH CHECK (
  public.has_role(auth.uid(), 'admin'::app_role)
  OR public.has_role(auth.uid(), 'super_admin'::app_role)
  OR public.has_role(auth.uid(), 'pharmacy_manager'::app_role)
);

ALTER TABLE public.requisitions
  ADD COLUMN IF NOT EXISTS submitted_by UUID REFERENCES auth.users(id),
  ADD COLUMN IF NOT EXISTS submitted_at TIMESTAMP WITH TIME ZONE,
  ADD COLUMN IF NOT EXISTS approved_by UUID REFERENCES auth.users(id),
  ADD COLUMN IF NOT EXISTS approved_at TIMESTAMP WITH TIME ZONE,
  ADD COLUMN IF NOT EXISTS rejected_by UUID REFERENCES auth.users(id),
  ADD COLUMN IF NOT EXISTS rejected_at TIMESTAMP WITH TIME ZONE,
  ADD COLUMN IF NOT EXISTS fulfilled_by UUID REFERENCES auth.users(id),
  ADD COLUMN IF NOT EXISTS fulfilled_at TIMESTAMP WITH TIME ZONE,
  ADD COLUMN IF NOT EXISTS received_by UUID REFERENCES auth.users(id),
  ADD COLUMN IF NOT EXISTS received_at TIMESTAMP WITH TIME ZONE;

ALTER TABLE public.requisitions
  DROP CONSTRAINT IF EXISTS requisitions_status_check;

UPDATE public.requisitions
SET status = 'submitted'
WHERE status = 'pending';

UPDATE public.requisitions
SET status = 'fulfilled'
WHERE status = 'completed';

ALTER TABLE public.requisitions
  ALTER COLUMN status SET DEFAULT 'draft';

ALTER TABLE public.requisitions
  ADD CONSTRAINT requisitions_status_check
  CHECK (status IN ('draft', 'submitted', 'approved', 'rejected', 'fulfilled', 'received'));

CREATE OR REPLACE FUNCTION public.enforce_requisition_status_transition()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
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

  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '28000';
  END IF;

  IF (OLD.submitted_by IS DISTINCT FROM NEW.submitted_by
    OR OLD.submitted_at IS DISTINCT FROM NEW.submitted_at)
    AND NOT (OLD.status = 'draft' AND NEW.status = 'submitted') THEN
    RAISE EXCEPTION 'Submitted audit fields can only change on draft to submitted';
  END IF;

  IF (OLD.approved_by IS DISTINCT FROM NEW.approved_by
    OR OLD.approved_at IS DISTINCT FROM NEW.approved_at)
    AND NOT (OLD.status = 'submitted' AND NEW.status = 'approved') THEN
    RAISE EXCEPTION 'Approved audit fields can only change on submitted to approved';
  END IF;

  IF (OLD.rejected_by IS DISTINCT FROM NEW.rejected_by
    OR OLD.rejected_at IS DISTINCT FROM NEW.rejected_at)
    AND NOT (OLD.status = 'submitted' AND NEW.status = 'rejected') THEN
    RAISE EXCEPTION 'Rejected audit fields can only change on submitted to rejected';
  END IF;

  IF (OLD.fulfilled_by IS DISTINCT FROM NEW.fulfilled_by
    OR OLD.fulfilled_at IS DISTINCT FROM NEW.fulfilled_at)
    AND NOT (OLD.status = 'approved' AND NEW.status = 'fulfilled') THEN
    RAISE EXCEPTION 'Fulfilled audit fields can only change on approved to fulfilled';
  END IF;

  IF (OLD.received_by IS DISTINCT FROM NEW.received_by
    OR OLD.received_at IS DISTINCT FROM NEW.received_at)
    AND NOT (OLD.status = 'fulfilled' AND NEW.status = 'received') THEN
    RAISE EXCEPTION 'Received audit fields can only change on fulfilled to received';
  END IF;

  IF OLD.status = 'draft' AND NEW.status = 'submitted' THEN
    IF NOT (
      public.has_role(v_user_id, 'admin'::app_role)
      OR public.has_role(v_user_id, 'super_admin'::app_role)
      OR public.has_role(v_user_id, 'department_technician'::app_role)
      OR public.has_role(v_user_id, 'manager'::app_role)
    ) THEN
      RAISE EXCEPTION 'Not authorized to submit requisitions' USING ERRCODE = '42501';
    END IF;

    IF NOT public.is_user_in_department(v_user_id, NEW.department_id) THEN
      RAISE EXCEPTION 'User not in requisition department' USING ERRCODE = '42501';
    END IF;

    NEW.submitted_by := v_user_id;
    NEW.submitted_at := now();
    RETURN NEW;
  END IF;

  IF OLD.status = 'submitted' AND NEW.status = 'approved' THEN
    IF NOT (
      public.has_role(v_user_id, 'admin'::app_role)
      OR public.has_role(v_user_id, 'super_admin'::app_role)
      OR public.has_role(v_user_id, 'manager'::app_role)
    ) THEN
      RAISE EXCEPTION 'Not authorized to approve requisitions' USING ERRCODE = '42501';
    END IF;

    IF public.has_role(v_user_id, 'manager'::app_role)
      AND NOT public.is_user_in_department(v_user_id, NEW.department_id) THEN
      RAISE EXCEPTION 'User not in requisition department' USING ERRCODE = '42501';
    END IF;

    NEW.approved_by := v_user_id;
    NEW.approved_at := now();
    RETURN NEW;
  END IF;

  IF OLD.status = 'submitted' AND NEW.status = 'rejected' THEN
    IF NOT (
      public.has_role(v_user_id, 'admin'::app_role)
      OR public.has_role(v_user_id, 'super_admin'::app_role)
      OR public.has_role(v_user_id, 'manager'::app_role)
    ) THEN
      RAISE EXCEPTION 'Not authorized to reject requisitions' USING ERRCODE = '42501';
    END IF;

    IF public.has_role(v_user_id, 'manager'::app_role)
      AND NOT public.is_user_in_department(v_user_id, NEW.department_id) THEN
      RAISE EXCEPTION 'User not in requisition department' USING ERRCODE = '42501';
    END IF;

    NEW.rejected_by := v_user_id;
    NEW.rejected_at := now();
    RETURN NEW;
  END IF;

  IF OLD.status = 'approved' AND NEW.status = 'fulfilled' THEN
    IF NOT (
      public.has_role(v_user_id, 'admin'::app_role)
      OR public.has_role(v_user_id, 'super_admin'::app_role)
      OR (
        (public.has_role(v_user_id, 'pharmacy_manager'::app_role)
          OR public.has_role(v_user_id, 'pharmacy_technician'::app_role))
        AND EXISTS (
          SELECT 1
          FROM public.pharmacy_coverage pc
          WHERE pc.user_id = v_user_id
            AND pc.department_id = NEW.department_id
        )
      )
    ) THEN
      RAISE EXCEPTION 'Not authorized to fulfill requisitions' USING ERRCODE = '42501';
    END IF;

    NEW.fulfilled_by := v_user_id;
    NEW.fulfilled_at := now();
    RETURN NEW;
  END IF;

  IF OLD.status = 'fulfilled' AND NEW.status = 'received' THEN
    IF NOT (
      public.is_user_in_department(v_user_id, NEW.department_id)
      AND (
        public.has_role(v_user_id, 'department_technician'::app_role)
        OR public.has_role(v_user_id, 'manager'::app_role)
      )
    ) THEN
      RAISE EXCEPTION 'Not authorized to receive requisitions' USING ERRCODE = '42501';
    END IF;

    NEW.received_by := v_user_id;
    NEW.received_at := now();
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'Invalid requisition status transition';
END;
$$;

DROP TRIGGER IF EXISTS enforce_requisition_status_transition ON public.requisitions;
CREATE TRIGGER enforce_requisition_status_transition
BEFORE UPDATE ON public.requisitions
FOR EACH ROW
EXECUTE FUNCTION public.enforce_requisition_status_transition();

DROP POLICY IF EXISTS "Block client updates on requisitions" ON public.requisitions;

CREATE POLICY "Workflow roles can update requisitions"
ON public.requisitions
FOR UPDATE
TO authenticated
USING (
  public.has_role(auth.uid(), 'admin'::app_role)
  OR public.has_role(auth.uid(), 'super_admin'::app_role)
  OR (
    public.has_role(auth.uid(), 'manager'::app_role)
    AND public.is_user_in_department(auth.uid(), requisitions.department_id)
  )
  OR (
    public.has_role(auth.uid(), 'department_technician'::app_role)
    AND public.is_user_in_department(auth.uid(), requisitions.department_id)
  )
  OR (
    (public.has_role(auth.uid(), 'pharmacy_manager'::app_role)
      OR public.has_role(auth.uid(), 'pharmacy_technician'::app_role))
    AND EXISTS (
      SELECT 1
      FROM public.pharmacy_coverage pc
      WHERE pc.user_id = auth.uid()
        AND pc.department_id = requisitions.department_id
    )
  )
)
WITH CHECK (
  public.has_role(auth.uid(), 'admin'::app_role)
  OR public.has_role(auth.uid(), 'super_admin'::app_role)
  OR (
    public.has_role(auth.uid(), 'manager'::app_role)
    AND public.is_user_in_department(auth.uid(), requisitions.department_id)
  )
  OR (
    public.has_role(auth.uid(), 'department_technician'::app_role)
    AND public.is_user_in_department(auth.uid(), requisitions.department_id)
  )
  OR (
    (public.has_role(auth.uid(), 'pharmacy_manager'::app_role)
      OR public.has_role(auth.uid(), 'pharmacy_technician'::app_role))
    AND EXISTS (
      SELECT 1
      FROM public.pharmacy_coverage pc
      WHERE pc.user_id = auth.uid()
        AND pc.department_id = requisitions.department_id
    )
  )
);

CREATE POLICY "Pharmacy coverage can view requisitions"
ON public.requisitions
FOR SELECT
TO authenticated
USING (
  (public.has_role(auth.uid(), 'pharmacy_manager'::app_role)
    OR public.has_role(auth.uid(), 'pharmacy_technician'::app_role))
  AND EXISTS (
    SELECT 1
    FROM public.pharmacy_coverage pc
    WHERE pc.user_id = auth.uid()
      AND pc.department_id = requisitions.department_id
  )
);

CREATE POLICY "Pharmacy coverage can view requisition items"
ON public.requisition_items
FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.requisitions r
    JOIN public.pharmacy_coverage pc
      ON pc.department_id = r.department_id
     AND pc.user_id = auth.uid()
    WHERE r.id = requisition_items.requisition_id
      AND (
        public.has_role(auth.uid(), 'pharmacy_manager'::app_role)
        OR public.has_role(auth.uid(), 'pharmacy_technician'::app_role)
      )
  )
);

CREATE OR REPLACE FUNCTION public.rpc_requisition_approve(
  _requisition_id UUID,
  _approvals JSONB
)
RETURNS public.requisitions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_requisition public.requisitions;
  v_item JSONB;
  v_item_id UUID;
  v_approved_qty INTEGER;
  v_requested_qty INTEGER;
  v_item_count INTEGER;
  v_updated_count INTEGER := 0;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '28000';
  END IF;

  IF NOT (
    public.has_role(auth.uid(), 'admin'::app_role)
    OR public.has_role(auth.uid(), 'super_admin'::app_role)
    OR public.has_role(auth.uid(), 'manager'::app_role)
  ) THEN
    RAISE EXCEPTION 'Not authorized to approve requisitions' USING ERRCODE = '42501';
  END IF;

  IF _approvals IS NULL OR jsonb_typeof(_approvals) <> 'array' OR jsonb_array_length(_approvals) = 0 THEN
    RAISE EXCEPTION 'Approval items are required';
  END IF;

  SELECT *
  INTO v_requisition
  FROM public.requisitions
  WHERE id = _requisition_id
  FOR UPDATE;

  IF v_requisition IS NULL THEN
    RAISE EXCEPTION 'Requisition not found';
  END IF;

  IF v_requisition.status <> 'submitted' THEN
    RAISE EXCEPTION 'Requisition is not submitted';
  END IF;

  SELECT COUNT(*)
  INTO v_item_count
  FROM public.requisition_items
  WHERE requisition_id = _requisition_id;

  IF jsonb_array_length(_approvals) <> v_item_count THEN
    RAISE EXCEPTION 'All requisition items must be approved';
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(_approvals)
  LOOP
    v_item_id := (v_item->>'item_id')::uuid;
    v_approved_qty := (v_item->>'approved_quantity')::integer;

    IF v_item_id IS NULL THEN
      RAISE EXCEPTION 'Invalid requisition item id';
    END IF;

    IF v_approved_qty IS NULL OR v_approved_qty < 0 THEN
      RAISE EXCEPTION 'Invalid approved quantity';
    END IF;

    SELECT quantity_requested
    INTO v_requested_qty
    FROM public.requisition_items
    WHERE id = v_item_id AND requisition_id = _requisition_id
    FOR UPDATE;

    IF v_requested_qty IS NULL THEN
      RAISE EXCEPTION 'Requisition item not found';
    END IF;

    IF v_approved_qty > v_requested_qty THEN
      RAISE EXCEPTION 'Approved quantity exceeds requested';
    END IF;

    UPDATE public.requisition_items
    SET quantity_approved = v_approved_qty
    WHERE id = v_item_id;

    v_updated_count := v_updated_count + 1;
  END LOOP;

  IF v_updated_count <> v_item_count THEN
    RAISE EXCEPTION 'Approval item count mismatch';
  END IF;

  UPDATE public.requisitions
  SET status = 'approved'
  WHERE id = _requisition_id
  RETURNING * INTO v_requisition;

  RETURN v_requisition;
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_requisition_fulfill(
  _requisition_id UUID,
  _source_department_id UUID,
  _notes TEXT DEFAULT NULL
)
RETURNS public.requisitions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_requisition public.requisitions;
  v_item public.requisition_items;
  v_batch_id UUID;
  v_batch_qty INTEGER;
  v_source_qty INTEGER;
  v_target_qty INTEGER;
  v_total_stock INTEGER;
  v_source_batch_qty INTEGER;
  v_target_batch_qty INTEGER;
  v_source_batch_product_id UUID;
  v_target_batch_product_id UUID;
  v_has_coverage BOOLEAN;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '28000';
  END IF;

  IF _source_department_id IS NULL THEN
    RAISE EXCEPTION 'Source department is required';
  END IF;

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

    SELECT id, quantity
    INTO v_batch_id, v_batch_qty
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

    INSERT INTO public.stock_movements (
      movement_type,
      batch_id,
      product_id,
      quantity,
      unit_price,
      department_id,
      created_by,
      notes
    ) VALUES (
      'transfer_out',
      v_batch_id,
      v_item.product_id,
      v_item.quantity_approved,
      NULL,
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
      department_id,
      created_by,
      notes
    ) VALUES (
      'transfer_in',
      v_batch_id,
      v_item.product_id,
      v_item.quantity_approved,
      NULL,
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
  SET status = 'fulfilled'
  WHERE id = _requisition_id
  RETURNING * INTO v_requisition;

  RETURN v_requisition;
END;
$$;
