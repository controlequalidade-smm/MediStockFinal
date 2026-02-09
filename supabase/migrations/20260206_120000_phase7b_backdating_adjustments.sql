ALTER TABLE public.stock_movements
  ADD COLUMN IF NOT EXISTS backdated_reason TEXT;

ALTER TABLE public.stock_movements
  ADD COLUMN IF NOT EXISTS backdated_by UUID REFERENCES auth.users(id);

ALTER TABLE public.stock_movements
  ADD COLUMN IF NOT EXISTS backdated_at TIMESTAMPTZ;

ALTER TABLE public.stock_movements
  DROP CONSTRAINT IF EXISTS stock_movements_backdated_reason_check;

ALTER TABLE public.stock_movements
  ADD CONSTRAINT stock_movements_backdated_reason_check
  CHECK (backdated_at IS NULL OR COALESCE(trim(backdated_reason), '') <> '') NOT VALID;

ALTER TABLE public.stock_movements
  VALIDATE CONSTRAINT stock_movements_backdated_reason_check;

CREATE OR REPLACE FUNCTION public.enforce_finance_month_closing_lock()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_month DATE;
BEGIN
  IF NEW.department_id IS NULL THEN
    RETURN NEW;
  END IF;
  v_month := date_trunc('month', NEW.created_at AT TIME ZONE 'Africa/Maputo')::date;
  IF EXISTS (
    SELECT 1
    FROM public.finance_month_closings
    WHERE month = v_month AND department_id = NEW.department_id
  ) THEN
    IF NEW.movement_type IN ('adjustment_positive', 'adjustment_negative')
      AND (
        public.has_role(auth.uid(), 'admin'::app_role)
        OR public.has_role(auth.uid(), 'super_admin'::app_role)
      )
    THEN
      IF COALESCE(trim(NEW.backdated_reason), '') = '' THEN
        RAISE EXCEPTION 'Backdated reason is required' USING ERRCODE = '42501';
      END IF;
      NEW.backdated_by := auth.uid();
      NEW.backdated_at := now();
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'Month is closed for department' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_finance_month_closing_lock ON public.stock_movements;
CREATE TRIGGER trg_enforce_finance_month_closing_lock
BEFORE INSERT ON public.stock_movements
FOR EACH ROW
EXECUTE FUNCTION public.enforce_finance_month_closing_lock();
