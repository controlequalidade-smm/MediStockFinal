CREATE TABLE IF NOT EXISTS public.finance_month_closings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  month DATE NOT NULL,
  department_id UUID NOT NULL REFERENCES public.departments(id) ON DELETE RESTRICT,
  opening_qty INTEGER NOT NULL DEFAULT 0,
  opening_value_mzn NUMERIC NOT NULL DEFAULT 0,
  inbound_qty INTEGER NOT NULL DEFAULT 0,
  inbound_value_mzn NUMERIC NOT NULL DEFAULT 0,
  outbound_qty INTEGER NOT NULL DEFAULT 0,
  outbound_value_mzn NUMERIC NOT NULL DEFAULT 0,
  consumption_qty INTEGER NOT NULL DEFAULT 0,
  consumption_value_mzn NUMERIC NOT NULL DEFAULT 0,
  sales_qty INTEGER NOT NULL DEFAULT 0,
  sales_cogs_mzn NUMERIC NOT NULL DEFAULT 0,
  adjustments_qty INTEGER NOT NULL DEFAULT 0,
  adjustments_value_mzn NUMERIC NOT NULL DEFAULT 0,
  closing_qty INTEGER NOT NULL DEFAULT 0,
  closing_value_mzn NUMERIC NOT NULL DEFAULT 0,
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (month, department_id),
  CHECK (date_trunc('month', month::timestamp)::date = month)
);

CREATE OR REPLACE FUNCTION public.fn_finance_valuation_at(
  _department_id UUID,
  _as_of TIMESTAMPTZ
)
RETURNS TABLE (
  qty_total INTEGER,
  value_mzn NUMERIC
)
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  WITH batch_deltas AS (
    SELECT
      sm.batch_id,
      SUM(
        CASE
          WHEN sm.movement_type IN ('purchase', 'return', 'adjustment_positive', 'transfer_in', 'transfer_reversal') THEN sm.quantity
          WHEN sm.movement_type IN ('consumption', 'breakage', 'adjustment_negative', 'transfer_out', 'sale') THEN -sm.quantity
          ELSE 0
        END
      ) AS qty_delta
    FROM public.stock_movements sm
    WHERE sm.department_id = _department_id
      AND sm.batch_id IS NOT NULL
      AND sm.created_at < _as_of
    GROUP BY sm.batch_id
  )
  SELECT
    COALESCE(SUM(bd.qty_delta), 0)::integer AS qty_total,
    COALESCE(SUM(bd.qty_delta * b.unit_cost), 0) AS value_mzn
  FROM batch_deltas bd
  JOIN public.batches b ON b.id = bd.batch_id;
$$;

CREATE OR REPLACE FUNCTION public.rpc_finance_close_month(
  _month DATE,
  _department_id UUID
)
RETURNS public.finance_month_closings
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_existing public.finance_month_closings;
  v_month_start DATE;
  v_next_month_start DATE;
  v_month_start_ts TIMESTAMPTZ;
  v_next_month_start_ts TIMESTAMPTZ;
  v_current_month_start DATE;
  v_open_qty INTEGER;
  v_open_val NUMERIC;
  v_close_qty INTEGER;
  v_close_val NUMERIC;
  v_inbound_qty INTEGER;
  v_outbound_qty INTEGER;
  v_consumption_qty INTEGER;
  v_sales_qty INTEGER;
  v_inbound_val NUMERIC;
  v_outbound_val NUMERIC;
  v_consumption_val NUMERIC;
  v_sales_val NUMERIC;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '28000';
  END IF;
  IF _month IS NULL OR _department_id IS NULL THEN
    RAISE EXCEPTION 'Month and department are required';
  END IF;
  v_month_start := date_trunc('month', _month::timestamp)::date;
  IF v_month_start <> _month THEN
    RAISE EXCEPTION 'Month must be first day of month';
  END IF;
  v_current_month_start := date_trunc('month', (now() AT TIME ZONE 'Africa/Maputo'))::date;
  IF _month >= v_current_month_start THEN
    RAISE EXCEPTION 'Month must be before current month';
  END IF;
  IF NOT (
    public.has_role(auth.uid(), 'admin'::app_role)
    OR public.has_role(auth.uid(), 'super_admin'::app_role)
    OR public.has_role(auth.uid(), 'pharmacy_manager'::app_role)
    OR (
      public.has_role(auth.uid(), 'manager'::app_role)
      AND public.is_user_in_department(auth.uid(), _department_id)
    )
    OR (
      public.has_role(auth.uid(), 'pharmacy_technician'::app_role)
      AND (
        public.is_central_department(_department_id)
        OR EXISTS (
          SELECT 1
          FROM public.pharmacy_coverage pc
          WHERE pc.user_id = auth.uid()
            AND pc.department_id = _department_id
        )
      )
    )
  ) THEN
    RAISE EXCEPTION 'Not authorized for finance close' USING ERRCODE = '42501';
  END IF;
  SELECT *
  INTO v_existing
  FROM public.finance_month_closings
  WHERE month = _month AND department_id = _department_id;
  IF v_existing IS NOT NULL THEN
    RETURN v_existing;
  END IF;
  v_next_month_start := (v_month_start + interval '1 month')::date;
  v_month_start_ts := (v_month_start::timestamp AT TIME ZONE 'Africa/Maputo');
  v_next_month_start_ts := (v_next_month_start::timestamp AT TIME ZONE 'Africa/Maputo');
  SELECT qty_total, value_mzn
  INTO v_open_qty, v_open_val
  FROM public.fn_finance_valuation_at(_department_id, v_month_start_ts);
  SELECT qty_total, value_mzn
  INTO v_close_qty, v_close_val
  FROM public.fn_finance_valuation_at(_department_id, v_next_month_start_ts);
  SELECT COALESCE(SUM(quantity), 0), COALESCE(SUM(line_cost), 0)
  INTO v_inbound_qty, v_inbound_val
  FROM public.stock_movements
  WHERE department_id = _department_id
    AND movement_type = 'transfer_in'
    AND created_at >= v_month_start_ts
    AND created_at < v_next_month_start_ts;
  SELECT COALESCE(SUM(quantity), 0), COALESCE(SUM(line_cost), 0)
  INTO v_outbound_qty, v_outbound_val
  FROM public.stock_movements
  WHERE department_id = _department_id
    AND movement_type = 'transfer_out'
    AND created_at >= v_month_start_ts
    AND created_at < v_next_month_start_ts;
  SELECT COALESCE(SUM(quantity), 0), COALESCE(SUM(line_cost), 0)
  INTO v_consumption_qty, v_consumption_val
  FROM public.stock_movements
  WHERE department_id = _department_id
    AND movement_type = 'consumption'
    AND created_at >= v_month_start_ts
    AND created_at < v_next_month_start_ts;
  SELECT COALESCE(SUM(quantity), 0), COALESCE(SUM(line_cost), 0)
  INTO v_sales_qty, v_sales_val
  FROM public.stock_movements
  WHERE department_id = _department_id
    AND movement_type = 'sale'
    AND created_at >= v_month_start_ts
    AND created_at < v_next_month_start_ts;
  INSERT INTO public.finance_month_closings (
    month,
    department_id,
    opening_qty,
    opening_value_mzn,
    inbound_qty,
    inbound_value_mzn,
    outbound_qty,
    outbound_value_mzn,
    consumption_qty,
    consumption_value_mzn,
    sales_qty,
    sales_cogs_mzn,
    adjustments_qty,
    adjustments_value_mzn,
    closing_qty,
    closing_value_mzn,
    created_by
  ) VALUES (
    _month,
    _department_id,
    COALESCE(v_open_qty, 0),
    COALESCE(v_open_val, 0),
    COALESCE(v_inbound_qty, 0),
    COALESCE(v_inbound_val, 0),
    COALESCE(v_outbound_qty, 0),
    COALESCE(v_outbound_val, 0),
    COALESCE(v_consumption_qty, 0),
    COALESCE(v_consumption_val, 0),
    COALESCE(v_sales_qty, 0),
    COALESCE(v_sales_val, 0),
    0,
    0,
    COALESCE(v_close_qty, 0),
    COALESCE(v_close_val, 0),
    auth.uid()
  )
  RETURNING * INTO v_existing;
  RETURN v_existing;
END;
$$;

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
    RAISE EXCEPTION 'Month is closed for department';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_finance_month_closing_lock ON public.stock_movements;
CREATE TRIGGER trg_enforce_finance_month_closing_lock
BEFORE INSERT ON public.stock_movements
FOR EACH ROW
EXECUTE FUNCTION public.enforce_finance_month_closing_lock();

CREATE OR REPLACE FUNCTION public.rpc_finance_export_department_month(
  _department_id UUID,
  _month DATE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_snapshot public.finance_month_closings;
  v_month_start DATE;
  v_next_month_start DATE;
  v_month_start_ts TIMESTAMPTZ;
  v_next_month_start_ts TIMESTAMPTZ;
  v_open_qty INTEGER;
  v_open_val NUMERIC;
  v_close_qty INTEGER;
  v_close_val NUMERIC;
  v_inbound_qty INTEGER;
  v_outbound_qty INTEGER;
  v_consumption_qty INTEGER;
  v_sales_qty INTEGER;
  v_inbound_val NUMERIC;
  v_outbound_val NUMERIC;
  v_consumption_val NUMERIC;
  v_sales_val NUMERIC;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '28000';
  END IF;
  IF _month IS NULL OR _department_id IS NULL THEN
    RAISE EXCEPTION 'Month and department are required';
  END IF;
  v_month_start := date_trunc('month', _month::timestamp)::date;
  IF v_month_start <> _month THEN
    RAISE EXCEPTION 'Month must be first day of month';
  END IF;
  IF NOT (
    public.has_role(auth.uid(), 'admin'::app_role)
    OR public.has_role(auth.uid(), 'super_admin'::app_role)
    OR public.has_role(auth.uid(), 'pharmacy_manager'::app_role)
    OR (
      public.has_role(auth.uid(), 'manager'::app_role)
      AND public.is_user_in_department(auth.uid(), _department_id)
    )
    OR (
      public.has_role(auth.uid(), 'pharmacy_technician'::app_role)
      AND (
        public.is_central_department(_department_id)
        OR EXISTS (
          SELECT 1
          FROM public.pharmacy_coverage pc
          WHERE pc.user_id = auth.uid()
            AND pc.department_id = _department_id
        )
      )
    )
  ) THEN
    RAISE EXCEPTION 'Not authorized for finance export' USING ERRCODE = '42501';
  END IF;
  v_next_month_start := (v_month_start + interval '1 month')::date;
  v_month_start_ts := (v_month_start::timestamp AT TIME ZONE 'Africa/Maputo');
  v_next_month_start_ts := (v_next_month_start::timestamp AT TIME ZONE 'Africa/Maputo');
  SELECT *
  INTO v_snapshot
  FROM public.finance_month_closings
  WHERE month = _month AND department_id = _department_id;
  SELECT qty_total, value_mzn
  INTO v_open_qty, v_open_val
  FROM public.fn_finance_valuation_at(_department_id, v_month_start_ts);
  SELECT qty_total, value_mzn
  INTO v_close_qty, v_close_val
  FROM public.fn_finance_valuation_at(_department_id, v_next_month_start_ts);
  SELECT COALESCE(SUM(quantity), 0), COALESCE(SUM(line_cost), 0)
  INTO v_inbound_qty, v_inbound_val
  FROM public.stock_movements
  WHERE department_id = _department_id
    AND movement_type = 'transfer_in'
    AND created_at >= v_month_start_ts
    AND created_at < v_next_month_start_ts;
  SELECT COALESCE(SUM(quantity), 0), COALESCE(SUM(line_cost), 0)
  INTO v_outbound_qty, v_outbound_val
  FROM public.stock_movements
  WHERE department_id = _department_id
    AND movement_type = 'transfer_out'
    AND created_at >= v_month_start_ts
    AND created_at < v_next_month_start_ts;
  SELECT COALESCE(SUM(quantity), 0), COALESCE(SUM(line_cost), 0)
  INTO v_consumption_qty, v_consumption_val
  FROM public.stock_movements
  WHERE department_id = _department_id
    AND movement_type = 'consumption'
    AND created_at >= v_month_start_ts
    AND created_at < v_next_month_start_ts;
  SELECT COALESCE(SUM(quantity), 0), COALESCE(SUM(line_cost), 0)
  INTO v_sales_qty, v_sales_val
  FROM public.stock_movements
  WHERE department_id = _department_id
    AND movement_type = 'sale'
    AND created_at >= v_month_start_ts
    AND created_at < v_next_month_start_ts;
  RETURN jsonb_build_object(
    'month', _month,
    'department_id', _department_id,
    'snapshot', CASE WHEN v_snapshot IS NULL THEN NULL ELSE to_jsonb(v_snapshot) END,
    'opening', jsonb_build_object('qty_total', COALESCE(v_open_qty, 0), 'value_mzn', COALESCE(v_open_val, 0)),
    'closing', jsonb_build_object('qty_total', COALESCE(v_close_qty, 0), 'value_mzn', COALESCE(v_close_val, 0)),
    'flows', jsonb_build_object(
      'inbound_qty', COALESCE(v_inbound_qty, 0),
      'inbound_value_mzn', COALESCE(v_inbound_val, 0),
      'outbound_qty', COALESCE(v_outbound_qty, 0),
      'outbound_value_mzn', COALESCE(v_outbound_val, 0),
      'consumption_qty', COALESCE(v_consumption_qty, 0),
      'consumption_value_mzn', COALESCE(v_consumption_val, 0),
      'sales_qty', COALESCE(v_sales_qty, 0),
      'sales_cogs_mzn', COALESCE(v_sales_val, 0),
      'adjustments_qty', 0,
      'adjustments_value_mzn', 0
    )
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_finance_export_org_month(
  _month DATE
)
RETURNS JSONB
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  WITH exports AS (
    SELECT
      d.id AS department_id,
      public.rpc_finance_export_department_month(d.id, _month) AS payload
    FROM public.departments d
  )
  SELECT jsonb_build_object(
    'month', _month,
    'departments', COALESCE(jsonb_agg(payload ORDER BY department_id), '[]'::jsonb),
    'totals', jsonb_build_object(
      'opening_value_mzn', COALESCE(SUM((payload->'opening'->>'value_mzn')::numeric), 0),
      'closing_value_mzn', COALESCE(SUM((payload->'closing'->>'value_mzn')::numeric), 0),
      'inbound_value_mzn', COALESCE(SUM((payload->'flows'->>'inbound_value_mzn')::numeric), 0),
      'outbound_value_mzn', COALESCE(SUM((payload->'flows'->>'outbound_value_mzn')::numeric), 0),
      'consumption_value_mzn', COALESCE(SUM((payload->'flows'->>'consumption_value_mzn')::numeric), 0),
      'sales_cogs_mzn', COALESCE(SUM((payload->'flows'->>'sales_cogs_mzn')::numeric), 0),
      'adjustments_value_mzn', COALESCE(SUM((payload->'flows'->>'adjustments_value_mzn')::numeric), 0)
    )
  )
  FROM exports;
$$;

CREATE INDEX IF NOT EXISTS idx_stock_movements_department_created_at
  ON public.stock_movements (department_id, created_at);
CREATE INDEX IF NOT EXISTS idx_stock_movements_movement_created_at
  ON public.stock_movements (movement_type, created_at);
CREATE INDEX IF NOT EXISTS idx_finance_month_closings_month_department
  ON public.finance_month_closings (month, department_id);
