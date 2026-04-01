CREATE TABLE IF NOT EXISTS public.audit_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id UUID NOT NULL REFERENCES auth.users(id),
  actor_role TEXT NOT NULL,
  action TEXT NOT NULL,
  entity TEXT NOT NULL,
  entity_id UUID,
  department_id UUID REFERENCES public.departments(id),
  reason TEXT,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  request_id UUID,
  ip INET,
  user_agent TEXT,
  correlation_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_audit_events_created_at
  ON public.audit_events(created_at DESC);

CREATE INDEX IF NOT EXISTS idx_audit_events_department_created_at
  ON public.audit_events(department_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_audit_events_actor_created_at
  ON public.audit_events(actor_user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_audit_events_action_created_at
  ON public.audit_events(action, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_audit_events_entity_created_at
  ON public.audit_events(entity, created_at DESC);

ALTER TABLE public.audit_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Audit events global read" ON public.audit_events;
CREATE POLICY "Audit events global read"
ON public.audit_events
FOR SELECT
TO authenticated
USING (
  public.has_role(auth.uid(), 'super_admin'::app_role)
  OR public.has_role(auth.uid(), 'director'::app_role)
);

DROP POLICY IF EXISTS "Audit events scoped read" ON public.audit_events;
CREATE POLICY "Audit events scoped read"
ON public.audit_events
FOR SELECT
TO authenticated
USING (
  (
    public.has_role(auth.uid(), 'admin'::app_role)
    OR public.has_role(auth.uid(), 'manager'::app_role)
  )
  AND department_id IS NOT NULL
  AND public.is_user_in_department(auth.uid(), department_id)
);

DROP POLICY IF EXISTS "Audit events deny insert" ON public.audit_events;
CREATE POLICY "Audit events deny insert"
ON public.audit_events
FOR INSERT
TO authenticated
WITH CHECK (false);

DROP POLICY IF EXISTS "Audit events deny update" ON public.audit_events;
CREATE POLICY "Audit events deny update"
ON public.audit_events
FOR UPDATE
TO authenticated
USING (false)
WITH CHECK (false);

DROP POLICY IF EXISTS "Audit events deny delete" ON public.audit_events;
CREATE POLICY "Audit events deny delete"
ON public.audit_events
FOR DELETE
TO authenticated
USING (false);

CREATE OR REPLACE FUNCTION public.rpc_audit_log(
  _action TEXT,
  _entity TEXT,
  _entity_id UUID DEFAULT NULL,
  _department_id UUID DEFAULT NULL,
  _reason TEXT DEFAULT NULL,
  _payload JSONB DEFAULT '{}'::jsonb,
  _request_id UUID DEFAULT NULL,
  _ip INET DEFAULT NULL,
  _user_agent TEXT DEFAULT NULL,
  _correlation_id TEXT DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor_role public.app_role;
  v_audit_id UUID;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '28000';
  END IF;

  IF _action IS NULL OR btrim(_action) = '' THEN
    RAISE EXCEPTION 'Action is required';
  END IF;

  IF _entity IS NULL OR btrim(_entity) = '' THEN
    RAISE EXCEPTION 'Entity is required';
  END IF;

  SELECT ur.role
  INTO v_actor_role
  FROM public.user_roles ur
  WHERE ur.user_id = auth.uid()
  LIMIT 1;

  IF v_actor_role IS NULL THEN
    RAISE EXCEPTION 'User role not found' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.audit_events (
    actor_user_id,
    actor_role,
    action,
    entity,
    entity_id,
    department_id,
    reason,
    payload,
    request_id,
    ip,
    user_agent,
    correlation_id
  )
  VALUES (
    auth.uid(),
    v_actor_role::text,
    btrim(_action),
    btrim(_entity),
    _entity_id,
    _department_id,
    NULLIF(btrim(COALESCE(_reason, '')), ''),
    COALESCE(_payload, '{}'::jsonb),
    _request_id,
    _ip,
    _user_agent,
    _correlation_id
  )
  RETURNING id INTO v_audit_id;

  RETURN v_audit_id;
END;
$$;

REVOKE ALL ON TABLE public.audit_events FROM anon, authenticated;
GRANT SELECT ON TABLE public.audit_events TO authenticated;

GRANT EXECUTE ON FUNCTION public.rpc_audit_log(
  TEXT, TEXT, UUID, UUID, TEXT, JSONB, UUID, INET, TEXT, TEXT
) TO authenticated;
