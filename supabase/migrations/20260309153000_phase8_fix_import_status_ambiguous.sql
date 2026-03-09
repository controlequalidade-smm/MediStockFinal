CREATE OR REPLACE FUNCTION public.rpc_import_stock_init_status(
  _job_id UUID
)
RETURNS TABLE (
  job_id UUID,
  status TEXT,
  total_rows INTEGER,
  applied_rows INTEGER,
  failed_rows INTEGER,
  pending_rows INTEGER
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_total INTEGER;
  v_applied INTEGER;
  v_failed INTEGER;
  v_pending INTEGER;
  v_status TEXT;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '28000';
  END IF;
  IF NOT (
    public.has_role(auth.uid(), 'admin'::app_role)
    OR public.has_role(auth.uid(), 'super_admin'::app_role)
  ) THEN
    RAISE EXCEPTION 'Not authorized' USING ERRCODE = '42501';
  END IF;

  SELECT j.total_rows, j.applied_rows, j.failed_rows, j.status
  INTO v_total, v_applied, v_failed, v_status
  FROM public.import_jobs j
  WHERE j.id = _job_id;

  SELECT COUNT(*) INTO v_pending
  FROM public.import_job_rows r
  WHERE r.job_id = _job_id AND r.status = 'pending';

  RETURN QUERY SELECT _job_id, v_status, v_total, v_applied, v_failed, v_pending;
END;
$$;
