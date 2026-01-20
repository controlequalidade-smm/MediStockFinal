-- Department feature flags (finance module enablement)
CREATE TABLE IF NOT EXISTS public.department_features (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  department_id UUID NOT NULL REFERENCES public.departments(id) ON DELETE CASCADE,
  feature_key TEXT NOT NULL,
  enabled BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  UNIQUE (department_id, feature_key)
);

CREATE INDEX IF NOT EXISTS idx_department_features_department_id ON public.department_features(department_id);
CREATE INDEX IF NOT EXISTS idx_department_features_feature_key ON public.department_features(feature_key);

ALTER TABLE public.department_features ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Read department features"
ON public.department_features
FOR SELECT
TO authenticated
USING (
  public.has_role(auth.uid(), 'admin'::app_role)
  OR public.has_role(auth.uid(), 'super_admin'::app_role)
  OR public.is_user_in_department(auth.uid(), department_id)
);

CREATE POLICY "Admins manage department features"
ON public.department_features
FOR ALL
TO authenticated
USING (
  public.has_role(auth.uid(), 'admin'::app_role)
  OR public.has_role(auth.uid(), 'super_admin'::app_role)
);

CREATE TRIGGER update_department_features_updated_at
BEFORE UPDATE ON public.department_features
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE OR REPLACE FUNCTION public.has_feature(_department_id UUID, _feature_key TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE((
    SELECT enabled
    FROM public.department_features
    WHERE department_id = _department_id
      AND feature_key = _feature_key
    LIMIT 1
  ), false);
$$;

-- Enable finance for central warehouse by default if present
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
    INSERT INTO public.department_features (department_id, feature_key, enabled)
    VALUES (v_central_id, 'finance', true)
    ON CONFLICT (department_id, feature_key) DO NOTHING;
  END IF;
END;
$$;
