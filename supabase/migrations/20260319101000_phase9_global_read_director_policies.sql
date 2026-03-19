"ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'director';"

DROP POLICY IF EXISTS "Authenticated can view departments" ON public.departments;
CREATE POLICY "Authenticated can view departments"
ON public.departments
FOR SELECT
TO authenticated
USING (
  public.has_role(auth.uid(), 'super_admin'::app_role)
  OR public.has_role(auth.uid(), 'director'::app_role)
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
  OR public.has_role(auth.uid(), 'director'::app_role)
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
  OR public.has_role(auth.uid(), 'director'::app_role)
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

DROP POLICY IF EXISTS "Read department features" ON public.department_features;
CREATE POLICY "Read department features"
ON public.department_features
FOR SELECT
TO authenticated
USING (
  public.has_role(auth.uid(), 'admin'::app_role)
  OR public.has_role(auth.uid(), 'super_admin'::app_role)
  OR public.has_role(auth.uid(), 'director'::app_role)
  OR public.is_user_in_department(auth.uid(), department_id)
);

DROP POLICY IF EXISTS "Read sales" ON public.sales;
CREATE POLICY "Read sales"
ON public.sales
FOR SELECT
TO authenticated
USING (
  public.has_role(auth.uid(), 'admin'::app_role)
  OR public.has_role(auth.uid(), 'super_admin'::app_role)
  OR public.has_role(auth.uid(), 'director'::app_role)
  OR public.has_role(auth.uid(), 'pharmacy_manager'::app_role)
  OR public.has_role(auth.uid(), 'pharmacy_technician'::app_role)
  OR public.is_user_in_department(auth.uid(), department_id)
);

DROP POLICY IF EXISTS "Read sale items" ON public.sale_items;
CREATE POLICY "Read sale items"
ON public.sale_items
FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.sales s
    WHERE s.id = sale_id
      AND (
        public.has_role(auth.uid(), 'admin'::app_role)
        OR public.has_role(auth.uid(), 'super_admin'::app_role)
        OR public.has_role(auth.uid(), 'director'::app_role)
        OR public.has_role(auth.uid(), 'pharmacy_manager'::app_role)
        OR public.has_role(auth.uid(), 'pharmacy_technician'::app_role)
        OR public.is_user_in_department(auth.uid(), s.department_id)
      )
  )
);

DROP POLICY IF EXISTS "Admins can view profiles" ON public.profiles;
CREATE POLICY "Admins can view profiles"
ON public.profiles
FOR SELECT
TO authenticated
USING (
  public.has_role(auth.uid(), 'admin'::app_role)
  OR public.has_role(auth.uid(), 'super_admin'::app_role)
  OR public.has_role(auth.uid(), 'director'::app_role)
);

DROP POLICY IF EXISTS "Admins can view roles" ON public.user_roles;
CREATE POLICY "Admins can view roles"
ON public.user_roles
FOR SELECT
TO authenticated
USING (
  public.has_role(auth.uid(), 'admin'::app_role)
  OR public.has_role(auth.uid(), 'super_admin'::app_role)
  OR public.has_role(auth.uid(), 'director'::app_role)
);

CREATE OR REPLACE FUNCTION public.rpc_finance_department_monthly(
  _from DATE,
  _to DATE,
  _department_id UUID DEFAULT NULL
)
RETURNS TABLE (
  month DATE,
  department_id UUID,
  consumed_value_mzn NUMERIC,
  transfer_out_value_mzn NUMERIC,
  transfer_in_value_mzn NUMERIC,
  sales_cogs_mzn NUMERIC
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  WITH accessible_departments AS (
    SELECT d.id AS department_id
    FROM public.departments d
    WHERE
      public.has_role(auth.uid(), 'admin'::app_role)
      OR public.has_role(auth.uid(), 'super_admin'::app_role)
      OR public.has_role(auth.uid(), 'director'::app_role)
      OR public.has_role(auth.uid(), 'pharmacy_manager'::app_role)
      OR (
        public.has_role(auth.uid(), 'manager'::app_role)
        AND public.is_user_in_department(auth.uid(), d.id)
      )
      OR (
        public.has_role(auth.uid(), 'pharmacy_technician'::app_role)
        AND (
          public.is_central_department(d.id)
          OR EXISTS (
            SELECT 1
            FROM public.pharmacy_coverage pc
            WHERE pc.user_id = auth.uid()
              AND pc.department_id = d.id
          )
        )
      )
  ),
  filtered_departments AS (
    SELECT department_id
    FROM accessible_departments
    WHERE _department_id IS NULL OR department_id = _department_id
  ),
  base AS (
    SELECT month, department_id
    FROM public.v_finance_department_consumption_monthly
    WHERE month BETWEEN date_trunc('month', _from)::date AND date_trunc('month', _to)::date
    UNION
    SELECT month, from_department_id AS department_id
    FROM public.v_finance_department_transfers_monthly
    WHERE direction = 'outbound'
      AND month BETWEEN date_trunc('month', _from)::date AND date_trunc('month', _to)::date
    UNION
    SELECT month, to_department_id AS department_id
    FROM public.v_finance_department_transfers_monthly
    WHERE direction = 'inbound'
      AND month BETWEEN date_trunc('month', _from)::date AND date_trunc('month', _to)::date
    UNION
    SELECT month, department_id
    FROM public.v_finance_department_sales_monthly
    WHERE month BETWEEN date_trunc('month', _from)::date AND date_trunc('month', _to)::date
  )
  SELECT
    b.month::date AS month,
    b.department_id,
    COALESCE(c.consumed_value_mzn, 0) AS consumed_value_mzn,
    COALESCE(t_out.value_mzn, 0) AS transfer_out_value_mzn,
    COALESCE(t_in.value_mzn, 0) AS transfer_in_value_mzn,
    COALESCE(s.cogs_mzn, 0) AS sales_cogs_mzn
  FROM base b
  JOIN filtered_departments fd ON fd.department_id = b.department_id
  LEFT JOIN public.v_finance_department_consumption_monthly c
    ON c.month = b.month AND c.department_id = b.department_id
  LEFT JOIN public.v_finance_department_transfers_monthly t_out
    ON t_out.month = b.month AND t_out.from_department_id = b.department_id AND t_out.direction = 'outbound'
  LEFT JOIN public.v_finance_department_transfers_monthly t_in
    ON t_in.month = b.month AND t_in.to_department_id = b.department_id AND t_in.direction = 'inbound'
  LEFT JOIN public.v_finance_department_sales_monthly s
    ON s.month = b.month AND s.department_id = b.department_id
  ORDER BY b.month, b.department_id;
$$;

CREATE OR REPLACE FUNCTION public.rpc_finance_stock_valuation(
  _department_id UUID DEFAULT NULL
)
RETURNS TABLE (
  department_id UUID,
  product_id UUID,
  stock_qty_total INTEGER,
  stock_value_mzn NUMERIC
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  WITH accessible_departments AS (
    SELECT d.id AS department_id
    FROM public.departments d
    WHERE
      public.has_role(auth.uid(), 'admin'::app_role)
      OR public.has_role(auth.uid(), 'super_admin'::app_role)
      OR public.has_role(auth.uid(), 'director'::app_role)
      OR public.has_role(auth.uid(), 'pharmacy_manager'::app_role)
      OR (
        public.has_role(auth.uid(), 'manager'::app_role)
        AND public.is_user_in_department(auth.uid(), d.id)
      )
      OR (
        public.has_role(auth.uid(), 'pharmacy_technician'::app_role)
        AND (
          public.is_central_department(d.id)
          OR EXISTS (
            SELECT 1
            FROM public.pharmacy_coverage pc
            WHERE pc.user_id = auth.uid()
              AND pc.department_id = d.id
          )
        )
      )
  ),
  filtered_departments AS (
    SELECT department_id
    FROM accessible_departments
    WHERE _department_id IS NULL OR department_id = _department_id
  )
  SELECT v.department_id, v.product_id, v.stock_qty_total, v.stock_value_mzn
  FROM public.v_finance_department_stock_valuation_product v
  JOIN filtered_departments fd ON fd.department_id = v.department_id
  ORDER BY v.department_id, v.product_id;
$$;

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
    OR public.has_role(auth.uid(), 'director'::app_role)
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
