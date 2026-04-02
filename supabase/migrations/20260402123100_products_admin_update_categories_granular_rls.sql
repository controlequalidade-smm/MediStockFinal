-- ============================================================================
-- Products: allow admin + super_admin to UPDATE (replace super_admin-only).
-- Categories: replace broad "Admins can manage categories" with granular RLS.
-- Idempotent: DROP POLICY IF EXISTS before each CREATE POLICY.
-- Scope: public.products, public.categories only.
-- ============================================================================

-- --------------------------------------------------------------------------
-- PRODUCTS
-- --------------------------------------------------------------------------

-- Previous migration used super_admin-only updates; widen to admin + super_admin.
DROP POLICY IF EXISTS "products_update_super_admin" ON public.products;
DROP POLICY IF EXISTS "products_update_admin_super_admin" ON public.products;

-- Admins and super_admin may update product rows (existing triggers still apply).
CREATE POLICY "products_update_admin_super_admin"
ON public.products
FOR UPDATE
TO authenticated
USING (
  public.has_role(auth.uid(), 'admin'::public.app_role)
  OR public.is_super_admin()
)
WITH CHECK (
  public.has_role(auth.uid(), 'admin'::public.app_role)
  OR public.is_super_admin()
);

-- --------------------------------------------------------------------------
-- CATEGORIES
-- --------------------------------------------------------------------------

-- Remove single FOR ALL policy; replace with operation-specific policies.
DROP POLICY IF EXISTS "Admins can manage categories" ON public.categories;

-- Any authenticated role may read categories.
DROP POLICY IF EXISTS "Authenticated can view categories" ON public.categories;
CREATE POLICY "Authenticated can view categories"
ON public.categories
FOR SELECT
TO authenticated
USING (true);

DROP POLICY IF EXISTS "categories_insert_admin_pharmacy_manager" ON public.categories;
-- Insert: admin and pharmacy_manager only.
CREATE POLICY "categories_insert_admin_pharmacy_manager"
ON public.categories
FOR INSERT
TO authenticated
WITH CHECK (
  public.has_role(auth.uid(), 'admin'::public.app_role)
  OR public.has_role(auth.uid(), 'pharmacy_manager'::public.app_role)
);

DROP POLICY IF EXISTS "categories_update_admin_super_admin" ON public.categories;
CREATE POLICY "categories_update_admin_super_admin"
ON public.categories
FOR UPDATE
TO authenticated
USING (
  public.has_role(auth.uid(), 'admin'::public.app_role)
  OR public.is_super_admin()
)
WITH CHECK (
  public.has_role(auth.uid(), 'admin'::public.app_role)
  OR public.is_super_admin()
);

DROP POLICY IF EXISTS "categories_delete_super_admin" ON public.categories;
CREATE POLICY "categories_delete_super_admin"
ON public.categories
FOR DELETE
TO authenticated
USING (public.is_super_admin());
