-- Per-department stock tracking
CREATE TABLE IF NOT EXISTS public.department_stock (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  department_id UUID NOT NULL REFERENCES public.departments(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  quantity INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  UNIQUE (department_id, product_id)
);

CREATE INDEX IF NOT EXISTS idx_department_stock_department_id ON public.department_stock(department_id);
CREATE INDEX IF NOT EXISTS idx_department_stock_product_id ON public.department_stock(product_id);

ALTER TABLE public.department_stock ENABLE ROW LEVEL SECURITY;

-- Read policy: managers and pharmacy roles can see all; department technicians see own; admins see all
CREATE POLICY "Read department stock"
ON public.department_stock
FOR SELECT
TO authenticated
USING (
  public.has_role(auth.uid(), 'admin'::app_role)
  OR public.has_role(auth.uid(), 'super_admin'::app_role)
  OR public.has_role(auth.uid(), 'pharmacy_manager'::app_role)
  OR public.has_role(auth.uid(), 'pharmacy_technician'::app_role)
  OR public.has_role(auth.uid(), 'manager'::app_role)
  OR public.is_user_in_department(auth.uid(), department_id)
);

-- Keep updated_at in sync
CREATE TRIGGER update_department_stock_updated_at
BEFORE UPDATE ON public.department_stock
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Backfill central warehouse stock if central department exists
DO $$
DECLARE
  v_central_id UUID;
BEGIN
  SELECT id INTO v_central_id
  FROM public.departments
  WHERE is_central_warehouse = true
  ORDER BY created_at
  LIMIT 1;

  IF v_central_id IS NOT NULL THEN
    INSERT INTO public.department_stock (department_id, product_id, quantity)
    SELECT v_central_id, p.id, COALESCE(p.current_stock, 0)
    FROM public.products p
    WHERE NOT EXISTS (
      SELECT 1 FROM public.department_stock ds
      WHERE ds.department_id = v_central_id AND ds.product_id = p.id
    );
  END IF;
END;
$$;
