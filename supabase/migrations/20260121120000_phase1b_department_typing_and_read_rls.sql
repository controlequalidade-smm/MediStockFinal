ALTER TABLE public.departments
ADD COLUMN IF NOT EXISTS type text
CHECK (type IN (
  'central_warehouse',
  'intermediate_warehouse',
  'clinical'
));

UPDATE public.departments
SET type = 'clinical'
WHERE type IS NULL;

INSERT INTO public.departments (name, type)
SELECT 'Central Warehouse', 'central_warehouse'
WHERE NOT EXISTS (
  SELECT 1 FROM public.departments WHERE type = 'central_warehouse'
);

DROP POLICY IF EXISTS "Authenticated can view departments" ON public.departments;
CREATE POLICY "Authenticated can view departments"
ON public.departments
FOR SELECT
TO authenticated
USING (
  public.has_role(auth.uid(), 'super_admin'::app_role)
  OR public.has_role(auth.uid(), 'admin'::app_role)
  OR public.has_role(auth.uid(), 'pharmacy_manager'::app_role)
  OR (
    public.has_role(auth.uid(), 'pharmacy_technician'::app_role)
    AND (
      type = 'clinical'
      OR public.is_user_in_department(auth.uid(), id)
    )
  )
  OR (
    public.has_role(auth.uid(), 'manager'::app_role)
    AND public.is_user_in_department(auth.uid(), id)
  )
);

DROP POLICY IF EXISTS "Read department stock" ON public.department_stock;
CREATE POLICY "Read department stock"
ON public.department_stock
FOR SELECT
TO authenticated
USING (
  public.has_role(auth.uid(), 'super_admin'::app_role)
  OR public.has_role(auth.uid(), 'admin'::app_role)
  OR public.has_role(auth.uid(), 'pharmacy_manager'::app_role)
  OR (
    public.has_role(auth.uid(), 'pharmacy_technician'::app_role)
    AND (
      EXISTS (
        SELECT 1
        FROM public.departments d
        WHERE d.id = department_id
          AND d.type = 'clinical'
      )
      OR public.is_user_in_department(auth.uid(), department_id)
    )
  )
  OR (
    public.has_role(auth.uid(), 'manager'::app_role)
    AND public.is_user_in_department(auth.uid(), department_id)
  )
);

DROP POLICY IF EXISTS "Authenticated can view movements" ON public.stock_movements;
CREATE POLICY "Authenticated can view movements"
ON public.stock_movements
FOR SELECT
TO authenticated
USING (
  public.has_role(auth.uid(), 'super_admin'::app_role)
  OR public.has_role(auth.uid(), 'admin'::app_role)
  OR public.has_role(auth.uid(), 'pharmacy_manager'::app_role)
  OR (
    public.has_role(auth.uid(), 'pharmacy_technician'::app_role)
    AND (
      EXISTS (
        SELECT 1
        FROM public.departments d
        WHERE d.id = department_id
          AND d.type = 'clinical'
      )
      OR public.is_user_in_department(auth.uid(), department_id)
    )
  )
  OR (
    public.has_role(auth.uid(), 'manager'::app_role)
    AND public.is_user_in_department(auth.uid(), department_id)
  )
);
