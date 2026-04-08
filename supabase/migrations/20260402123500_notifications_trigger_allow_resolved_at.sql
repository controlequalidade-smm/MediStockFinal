-- ============================================================================
-- Phase 15: adjust notifications read-only trigger to also allow resolved_at
-- Scope: trigger function only (no RLS changes)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.enforce_notifications_read_only_update()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Only "read" and "resolved_at" may change on UPDATE.
  IF (to_jsonb(NEW) - 'read' - 'resolved_at')
     IS DISTINCT FROM
     (to_jsonb(OLD) - 'read' - 'resolved_at') THEN
    RAISE EXCEPTION 'Only notification read and resolved_at fields can be updated';
  END IF;

  RETURN NEW;
END;
$$;

-- Preserve existing trigger name/behavior while keeping migration idempotent.
DROP TRIGGER IF EXISTS notifications_read_only_update ON public.notifications;
CREATE TRIGGER notifications_read_only_update
BEFORE UPDATE ON public.notifications
FOR EACH ROW
EXECUTE FUNCTION public.enforce_notifications_read_only_update();
