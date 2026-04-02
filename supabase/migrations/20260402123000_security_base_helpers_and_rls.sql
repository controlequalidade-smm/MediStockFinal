-- ============================================================================
-- Security base hardening (incremental, minimalista)
-- Escopo:
--   products, batches, stock_movements, requisitions, requisition_items,
--   notifications, audit_events
-- ============================================================================

-- --------------------------------------------------------------------------
-- Helpers de segurança (reutilizáveis nas policies)
-- --------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.get_current_user_role()
RETURNS public.app_role
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    (
      SELECT ur.role
      FROM public.user_roles ur
      WHERE ur.user_id = auth.uid()
      ORDER BY CASE ur.role
        WHEN 'super_admin' THEN 1
        WHEN 'director' THEN 2
        WHEN 'admin' THEN 3
        WHEN 'manager' THEN 4
        WHEN 'pharmacy_manager' THEN 5
        WHEN 'pharmacy_technician' THEN 6
        WHEN 'department_technician' THEN 7
        WHEN 'user' THEN 8
        ELSE 99
      END
      LIMIT 1
    ),
    'user'::public.app_role
  );
$$;

CREATE OR REPLACE FUNCTION public.get_current_user_departments()
RETURNS uuid[]
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    ARRAY(
      SELECT ud.department_id
      FROM public.user_departments ud
      WHERE ud.user_id = auth.uid()
      ORDER BY ud.department_id
    ),
    ARRAY[]::uuid[]
  );
$$;

CREATE OR REPLACE FUNCTION public.is_super_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.has_role(auth.uid(), 'super_admin'::public.app_role);
$$;

CREATE OR REPLACE FUNCTION public.can_access_department(_department_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    CASE
      WHEN auth.uid() IS NULL OR _department_id IS NULL THEN false
      WHEN public.has_role(auth.uid(), 'super_admin'::public.app_role) THEN true
      WHEN public.has_role(auth.uid(), 'director'::public.app_role) THEN true
      WHEN public.has_role(auth.uid(), 'admin'::public.app_role) THEN true
      WHEN public.has_role(auth.uid(), 'pharmacy_technician'::public.app_role) THEN
        EXISTS (
          SELECT 1
          FROM public.departments d
          WHERE d.id = _department_id
            AND (
              d.type = 'clinical'
              OR public.is_user_in_department(auth.uid(), _department_id)
            )
        )
      ELSE public.is_user_in_department(auth.uid(), _department_id)
    END;
$$;

CREATE OR REPLACE FUNCTION public.can_manage_stock(_department_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    CASE
      WHEN auth.uid() IS NULL OR _department_id IS NULL THEN false
      WHEN public.has_role(auth.uid(), 'super_admin'::public.app_role) THEN true
      WHEN public.has_role(auth.uid(), 'admin'::public.app_role) THEN true
      WHEN public.has_role(auth.uid(), 'pharmacy_manager'::public.app_role) THEN true
      WHEN public.has_role(auth.uid(), 'pharmacy_technician'::public.app_role) THEN public.can_access_department(_department_id)
      WHEN public.has_role(auth.uid(), 'department_technician'::public.app_role) THEN public.can_access_department(_department_id)
      ELSE false
    END;
$$;

-- --------------------------------------------------------------------------
-- PRODUCTS
-- --------------------------------------------------------------------------

DROP POLICY IF EXISTS "Authenticated can view products" ON public.products;
DROP POLICY IF EXISTS "Admins can insert products" ON public.products;
DROP POLICY IF EXISTS "Super admins can update products" ON public.products;
DROP POLICY IF EXISTS "Super admins can delete products" ON public.products;

CREATE POLICY "products_read_authenticated"
ON public.products
FOR SELECT
TO authenticated
USING (true);

CREATE POLICY "products_insert_admin_pharmacy_manager"
ON public.products
FOR INSERT
TO authenticated
WITH CHECK (
  public.has_role(auth.uid(), 'admin'::public.app_role)
  OR public.is_super_admin()
  OR public.has_role(auth.uid(), 'pharmacy_manager'::public.app_role)
);

CREATE POLICY "products_update_super_admin"
ON public.products
FOR UPDATE
TO authenticated
USING (public.is_super_admin())
WITH CHECK (public.is_super_admin());

CREATE POLICY "products_delete_super_admin"
ON public.products
FOR DELETE
TO authenticated
USING (public.is_super_admin());

-- --------------------------------------------------------------------------
-- BATCHES
-- --------------------------------------------------------------------------

DROP POLICY IF EXISTS "Authenticated can view batches" ON public.batches;
DROP POLICY IF EXISTS "Admins can insert batches" ON public.batches;
DROP POLICY IF EXISTS "Super admins can update batches" ON public.batches;
DROP POLICY IF EXISTS "Super admins can delete batches" ON public.batches;

CREATE POLICY "batches_read_authenticated"
ON public.batches
FOR SELECT
TO authenticated
USING (true);

CREATE POLICY "batches_insert_admin_pharmacy_manager"
ON public.batches
FOR INSERT
TO authenticated
WITH CHECK (
  public.has_role(auth.uid(), 'admin'::public.app_role)
  OR public.is_super_admin()
  OR public.has_role(auth.uid(), 'pharmacy_manager'::public.app_role)
);

CREATE POLICY "batches_update_super_admin"
ON public.batches
FOR UPDATE
TO authenticated
USING (public.is_super_admin())
WITH CHECK (public.is_super_admin());

CREATE POLICY "batches_delete_super_admin"
ON public.batches
FOR DELETE
TO authenticated
USING (public.is_super_admin());

-- --------------------------------------------------------------------------
-- STOCK_MOVEMENTS
-- --------------------------------------------------------------------------

DROP POLICY IF EXISTS "Authenticated can view movements" ON public.stock_movements;
DROP POLICY IF EXISTS "Block client inserts on stock_movements" ON public.stock_movements;
DROP POLICY IF EXISTS "Deny updates on stock_movements" ON public.stock_movements;
DROP POLICY IF EXISTS "Deny deletes on stock_movements" ON public.stock_movements;

CREATE POLICY "stock_movements_read_scoped"
ON public.stock_movements
FOR SELECT
TO authenticated
USING (
  department_id IS NOT NULL
  AND public.can_access_department(department_id)
);

CREATE POLICY "stock_movements_insert_block_direct"
ON public.stock_movements
FOR INSERT
TO authenticated
WITH CHECK (false);

CREATE POLICY "stock_movements_update_deny"
ON public.stock_movements
FOR UPDATE
TO public
USING (false)
WITH CHECK (false);

CREATE POLICY "stock_movements_delete_deny"
ON public.stock_movements
FOR DELETE
TO public
USING (false);

-- --------------------------------------------------------------------------
-- REQUISITIONS
-- --------------------------------------------------------------------------

DROP POLICY IF EXISTS "Users view own requisitions" ON public.requisitions;
DROP POLICY IF EXISTS "Pharmacy coverage can view requisitions" ON public.requisitions;
DROP POLICY IF EXISTS "Block client inserts on requisitions" ON public.requisitions;
DROP POLICY IF EXISTS "Workflow roles can update requisitions" ON public.requisitions;
DROP POLICY IF EXISTS "Block client deletes on requisitions" ON public.requisitions;

CREATE POLICY "requisitions_read_scoped_or_owner"
ON public.requisitions
FOR SELECT
TO authenticated
USING (
  requester_id = auth.uid()
  OR public.can_access_department(department_id)
);

CREATE POLICY "requisitions_insert_block_direct"
ON public.requisitions
FOR INSERT
TO authenticated
WITH CHECK (false);

CREATE POLICY "requisitions_update_workflow_scoped"
ON public.requisitions
FOR UPDATE
TO authenticated
USING (
  (
    public.has_role(auth.uid(), 'admin'::public.app_role)
    OR public.is_super_admin()
    OR public.has_role(auth.uid(), 'manager'::public.app_role)
    OR public.has_role(auth.uid(), 'pharmacy_manager'::public.app_role)
    OR public.has_role(auth.uid(), 'pharmacy_technician'::public.app_role)
    OR public.has_role(auth.uid(), 'department_technician'::public.app_role)
  )
  AND public.can_access_department(department_id)
)
WITH CHECK (
  (
    public.has_role(auth.uid(), 'admin'::public.app_role)
    OR public.is_super_admin()
    OR public.has_role(auth.uid(), 'manager'::public.app_role)
    OR public.has_role(auth.uid(), 'pharmacy_manager'::public.app_role)
    OR public.has_role(auth.uid(), 'pharmacy_technician'::public.app_role)
    OR public.has_role(auth.uid(), 'department_technician'::public.app_role)
  )
  AND public.can_access_department(department_id)
);

CREATE POLICY "requisitions_delete_block_direct"
ON public.requisitions
FOR DELETE
TO authenticated
USING (false);

-- --------------------------------------------------------------------------
-- REQUISITION_ITEMS
-- --------------------------------------------------------------------------

DROP POLICY IF EXISTS "View requisition items" ON public.requisition_items;
DROP POLICY IF EXISTS "Pharmacy coverage can view requisition items" ON public.requisition_items;
DROP POLICY IF EXISTS "Block client inserts on requisition_items" ON public.requisition_items;
DROP POLICY IF EXISTS "Block client updates on requisition_items" ON public.requisition_items;
DROP POLICY IF EXISTS "Block client deletes on requisition_items" ON public.requisition_items;

CREATE POLICY "requisition_items_read_scoped"
ON public.requisition_items
FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.requisitions r
    WHERE r.id = requisition_items.requisition_id
      AND (
        r.requester_id = auth.uid()
        OR public.can_access_department(r.department_id)
      )
  )
);

CREATE POLICY "requisition_items_insert_block_direct"
ON public.requisition_items
FOR INSERT
TO authenticated
WITH CHECK (false);

CREATE POLICY "requisition_items_update_block_direct"
ON public.requisition_items
FOR UPDATE
TO authenticated
USING (false)
WITH CHECK (false);

CREATE POLICY "requisition_items_delete_block_direct"
ON public.requisition_items
FOR DELETE
TO authenticated
USING (false);

-- --------------------------------------------------------------------------
-- NOTIFICATIONS
-- --------------------------------------------------------------------------

DROP POLICY IF EXISTS "Users can view notifications" ON public.notifications;
DROP POLICY IF EXISTS "Block client inserts on notifications" ON public.notifications;
DROP POLICY IF EXISTS "Deny updates on notifications" ON public.notifications;
DROP POLICY IF EXISTS "Allow notification read-state update for owner" ON public.notifications;
DROP POLICY IF EXISTS "Deny deletes on notifications" ON public.notifications;

CREATE POLICY "notifications_read_scoped"
ON public.notifications
FOR SELECT
TO authenticated
USING (
  user_id = auth.uid()
  OR (
    target_roles IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.user_roles ur
      WHERE ur.user_id = auth.uid()
        AND ur.role::text = ANY(target_roles)
    )
  )
  OR (
    target_department_id IS NOT NULL
    AND public.can_access_department(target_department_id)
  )
  OR public.has_role(auth.uid(), 'admin'::public.app_role)
  OR public.is_super_admin()
);

CREATE POLICY "notifications_insert_block_direct"
ON public.notifications
FOR INSERT
TO authenticated
WITH CHECK (false);

CREATE POLICY "notifications_update_deny"
ON public.notifications
FOR UPDATE
TO public
USING (false)
WITH CHECK (false);

CREATE POLICY "notifications_update_owner_read_state"
ON public.notifications
FOR UPDATE
TO authenticated
USING (user_id = auth.uid())
WITH CHECK (user_id = auth.uid());

CREATE POLICY "notifications_delete_deny"
ON public.notifications
FOR DELETE
TO public
USING (false);

-- --------------------------------------------------------------------------
-- AUDIT_EVENTS
-- --------------------------------------------------------------------------

DROP POLICY IF EXISTS "Audit events global read" ON public.audit_events;
DROP POLICY IF EXISTS "Audit events scoped read" ON public.audit_events;
DROP POLICY IF EXISTS "Audit events deny insert" ON public.audit_events;
DROP POLICY IF EXISTS "Audit events deny update" ON public.audit_events;
DROP POLICY IF EXISTS "Audit events deny delete" ON public.audit_events;

CREATE POLICY "audit_events_read_global"
ON public.audit_events
FOR SELECT
TO authenticated
USING (
  public.is_super_admin()
  OR public.has_role(auth.uid(), 'director'::public.app_role)
);

CREATE POLICY "audit_events_read_scoped"
ON public.audit_events
FOR SELECT
TO authenticated
USING (
  (
    public.has_role(auth.uid(), 'admin'::public.app_role)
    OR public.has_role(auth.uid(), 'manager'::public.app_role)
  )
  AND department_id IS NOT NULL
  AND public.can_access_department(department_id)
);

CREATE POLICY "audit_events_insert_deny"
ON public.audit_events
FOR INSERT
TO authenticated
WITH CHECK (false);

CREATE POLICY "audit_events_update_deny"
ON public.audit_events
FOR UPDATE
TO authenticated
USING (false)
WITH CHECK (false);

CREATE POLICY "audit_events_delete_deny"
ON public.audit_events
FOR DELETE
TO authenticated
USING (false);
