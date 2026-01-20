-- Enforce manager read-only by tightening write policies

-- Suppliers: remove manager write access
DROP POLICY IF EXISTS "Admins and managers can manage suppliers" ON public.suppliers;
CREATE POLICY "Admins and pharmacy managers can manage suppliers"
ON public.suppliers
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

-- Requisitions: remove manager write access, allow admin/pharmacy_manager
DROP POLICY IF EXISTS "Admins and managers manage requisitions" ON public.requisitions;
CREATE POLICY "Admins and pharmacy managers manage requisitions"
ON public.requisitions
FOR UPDATE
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

-- Requisitions: block managers from creating new requisitions
DROP POLICY IF EXISTS "Users create own requisitions" ON public.requisitions;
CREATE POLICY "Users create own requisitions"
ON public.requisitions
FOR INSERT
TO authenticated
WITH CHECK (
  auth.uid() = requester_id
  AND NOT public.has_role(auth.uid(), 'manager'::app_role)
);

-- Requisition items: block managers from creating or deleting
DROP POLICY IF EXISTS "Create requisition items" ON public.requisition_items;
CREATE POLICY "Create requisition items"
ON public.requisition_items
FOR INSERT
TO authenticated
WITH CHECK (
  EXISTS (
    SELECT 1
    FROM public.requisitions r
    WHERE r.id = requisition_id
      AND r.requester_id = auth.uid()
  )
  AND NOT public.has_role(auth.uid(), 'manager'::app_role)
);

DROP POLICY IF EXISTS "Users can delete own requisition items" ON public.requisition_items;
CREATE POLICY "Users can delete own requisition items"
ON public.requisition_items
FOR DELETE
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.requisitions r
    WHERE r.id = requisition_id
      AND r.requester_id = auth.uid()
      AND r.status = 'pending'
  )
  AND NOT public.has_role(auth.uid(), 'manager'::app_role)
);
