-- Policies that reference new enum values (run after enum expansion)

-- Products: managers must be read-only; admins + pharmacy roles can manage
DROP POLICY IF EXISTS "Admins and managers can manage products" ON public.products;
CREATE POLICY "Admins and pharmacy roles can manage products"
ON public.products
FOR ALL
TO authenticated
USING (
  public.has_role(auth.uid(), 'admin'::app_role)
  OR public.has_role(auth.uid(), 'super_admin'::app_role)
  OR public.has_role(auth.uid(), 'pharmacy_manager'::app_role)
  OR public.has_role(auth.uid(), 'pharmacy_technician'::app_role)
)
WITH CHECK (
  public.has_role(auth.uid(), 'admin'::app_role)
  OR public.has_role(auth.uid(), 'super_admin'::app_role)
  OR public.has_role(auth.uid(), 'pharmacy_manager'::app_role)
  OR public.has_role(auth.uid(), 'pharmacy_technician'::app_role)
);

-- Batches: managers must be read-only; admins + pharmacy roles can manage
DROP POLICY IF EXISTS "Admins and managers can manage batches" ON public.batches;
CREATE POLICY "Admins and pharmacy roles can manage batches"
ON public.batches
FOR ALL
TO authenticated
USING (
  public.has_role(auth.uid(), 'admin'::app_role)
  OR public.has_role(auth.uid(), 'super_admin'::app_role)
  OR public.has_role(auth.uid(), 'pharmacy_manager'::app_role)
  OR public.has_role(auth.uid(), 'pharmacy_technician'::app_role)
)
WITH CHECK (
  public.has_role(auth.uid(), 'admin'::app_role)
  OR public.has_role(auth.uid(), 'super_admin'::app_role)
  OR public.has_role(auth.uid(), 'pharmacy_manager'::app_role)
  OR public.has_role(auth.uid(), 'pharmacy_technician'::app_role)
);

-- Stock movements: prevent manager writes; allow pharmacy roles on central and transfers
DROP POLICY IF EXISTS "Authenticated can create movements" ON public.stock_movements;
CREATE POLICY "Roles can create movements with scope"
ON public.stock_movements
FOR INSERT
TO authenticated
WITH CHECK (
  auth.uid() = created_by
  AND (
    public.has_role(auth.uid(), 'admin'::app_role)
    OR public.has_role(auth.uid(), 'super_admin'::app_role)
    OR (
      (public.has_role(auth.uid(), 'pharmacy_manager'::app_role)
        OR public.has_role(auth.uid(), 'pharmacy_technician'::app_role))
      AND (
        movement_type IN ('transfer_in', 'transfer_out', 'transfer_reversal')
        OR public.is_central_department(department_id)
      )
    )
    OR (
      public.has_role(auth.uid(), 'department_technician'::app_role)
      AND public.is_user_in_department(auth.uid(), department_id)
    )
  )
);

-- Stock movements: only admins/super_admins can update/delete
DROP POLICY IF EXISTS "Only admins can update stock movements" ON public.stock_movements;
CREATE POLICY "Only admins can update stock movements"
ON public.stock_movements
FOR UPDATE
TO authenticated
USING (
  public.has_role(auth.uid(), 'admin'::app_role)
  OR public.has_role(auth.uid(), 'super_admin'::app_role)
)
WITH CHECK (
  public.has_role(auth.uid(), 'admin'::app_role)
  OR public.has_role(auth.uid(), 'super_admin'::app_role)
);

DROP POLICY IF EXISTS "Only admins can delete stock movements" ON public.stock_movements;
CREATE POLICY "Only admins can delete stock movements"
ON public.stock_movements
FOR DELETE
TO authenticated
USING (
  public.has_role(auth.uid(), 'admin'::app_role)
  OR public.has_role(auth.uid(), 'super_admin'::app_role)
);
