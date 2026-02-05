ALTER TABLE public.stock_movements
  ADD CONSTRAINT stock_movements_line_cost_consistency CHECK (line_cost = unit_cost * quantity) NOT VALID;

ALTER TABLE public.batches
  ALTER COLUMN unit_cost DROP DEFAULT;

ALTER TABLE public.batches
  DROP CONSTRAINT IF EXISTS batches_unit_cost_check;

ALTER TABLE public.batches
  ADD CONSTRAINT batches_unit_cost_check CHECK (unit_cost > 0) NOT VALID;

CREATE OR REPLACE FUNCTION public.enforce_stock_movement_costs()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_batch_unit_cost NUMERIC;
BEGIN
  IF NEW.movement_type IN ('consumption','breakage','adjustment_negative','transfer_out','transfer_in','sale') THEN
    IF NEW.batch_id IS NOT NULL AND NEW.product_id IS NOT NULL THEN
      SELECT unit_cost INTO v_batch_unit_cost
      FROM public.batches
      WHERE id = NEW.batch_id AND product_id = NEW.product_id
      FOR UPDATE;
    END IF;
    IF NEW.unit_cost IS NULL THEN
      IF v_batch_unit_cost IS NULL THEN
        RAISE EXCEPTION 'Unit cost is required for stock movements';
      END IF;
      NEW.unit_cost := v_batch_unit_cost;
    END IF;
  ELSE
    NEW.unit_cost := COALESCE(NEW.unit_cost, 0);
  END IF;
  IF NEW.unit_cost < 0 THEN
    NEW.unit_cost := 0;
  END IF;
  NEW.line_cost := COALESCE(NEW.unit_cost, 0) * COALESCE(NEW.quantity, 0);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_stock_movement_costs ON public.stock_movements;
CREATE TRIGGER trg_enforce_stock_movement_costs
BEFORE INSERT OR UPDATE ON public.stock_movements
FOR EACH ROW
EXECUTE FUNCTION public.enforce_stock_movement_costs();

UPDATE public.stock_movements sm
SET unit_cost = COALESCE(sm.unit_cost, b.unit_cost),
    line_cost = COALESCE(COALESCE(sm.unit_cost, b.unit_cost), 0) * sm.quantity
FROM public.batches b
WHERE sm.batch_id = b.id
  AND (
    sm.unit_cost IS NULL
    OR sm.unit_cost < 0
    OR sm.line_cost IS NULL
    OR sm.line_cost <> COALESCE(COALESCE(sm.unit_cost, b.unit_cost), 0) * sm.quantity
  );

UPDATE public.stock_movements sm
SET line_cost = COALESCE(sm.unit_cost, 0) * sm.quantity
WHERE sm.batch_id IS NULL
  AND (
    sm.unit_cost IS NULL
    OR sm.unit_cost < 0
    OR sm.line_cost IS NULL
    OR sm.line_cost <> COALESCE(sm.unit_cost, 0) * sm.quantity
  );

ALTER TABLE public.stock_movements VALIDATE CONSTRAINT stock_movements_unit_cost_check;
ALTER TABLE public.stock_movements VALIDATE CONSTRAINT stock_movements_line_cost_check;
ALTER TABLE public.stock_movements VALIDATE CONSTRAINT stock_movements_line_cost_consistency;
ALTER TABLE public.batches VALIDATE CONSTRAINT batches_unit_cost_check;

CREATE OR REPLACE VIEW public.v_finance_department_consumption_monthly AS
SELECT
  date_trunc('month', created_at AT TIME ZONE 'Africa/Maputo')::date AS month,
  department_id,
  COALESCE(SUM(quantity), 0) AS consumed_qty_total,
  COALESCE(SUM(line_cost), 0) AS consumed_value_mzn
FROM public.stock_movements
WHERE movement_type = 'consumption'
GROUP BY date_trunc('month', created_at AT TIME ZONE 'Africa/Maputo')::date, department_id;

CREATE OR REPLACE VIEW public.v_finance_department_transfers_monthly AS
SELECT
  date_trunc('month', created_at AT TIME ZONE 'Africa/Maputo')::date AS month,
  department_id AS from_department_id,
  NULL::uuid AS to_department_id,
  product_id,
  'outbound'::text AS direction,
  COALESCE(SUM(quantity), 0) AS qty_total,
  COALESCE(SUM(line_cost), 0) AS value_mzn
FROM public.stock_movements
WHERE movement_type = 'transfer_out'
GROUP BY date_trunc('month', created_at AT TIME ZONE 'Africa/Maputo')::date, department_id, product_id
UNION ALL
SELECT
  date_trunc('month', created_at AT TIME ZONE 'Africa/Maputo')::date AS month,
  NULL::uuid AS from_department_id,
  department_id AS to_department_id,
  product_id,
  'inbound'::text AS direction,
  COALESCE(SUM(quantity), 0) AS qty_total,
  COALESCE(SUM(line_cost), 0) AS value_mzn
FROM public.stock_movements
WHERE movement_type = 'transfer_in'
GROUP BY date_trunc('month', created_at AT TIME ZONE 'Africa/Maputo')::date, department_id, product_id;

CREATE OR REPLACE VIEW public.v_finance_transfers_pairwise_monthly AS
WITH outbound AS (
  SELECT
    transfer_group_id,
    date_trunc('month', created_at AT TIME ZONE 'Africa/Maputo')::date AS month,
    department_id AS from_department_id,
    COALESCE(SUM(quantity), 0) AS qty_total,
    COALESCE(SUM(line_cost), 0) AS value_mzn
  FROM public.stock_movements
  WHERE movement_type = 'transfer_out'
    AND transfer_group_id IS NOT NULL
  GROUP BY transfer_group_id, date_trunc('month', created_at AT TIME ZONE 'Africa/Maputo')::date, department_id
),
inbound AS (
  SELECT
    transfer_group_id,
    date_trunc('month', created_at AT TIME ZONE 'Africa/Maputo')::date AS month,
    department_id AS to_department_id,
    COALESCE(SUM(quantity), 0) AS qty_total,
    COALESCE(SUM(line_cost), 0) AS value_mzn
  FROM public.stock_movements
  WHERE movement_type = 'transfer_in'
    AND transfer_group_id IS NOT NULL
  GROUP BY transfer_group_id, date_trunc('month', created_at AT TIME ZONE 'Africa/Maputo')::date, department_id
)
SELECT
  o.month,
  o.from_department_id,
  i.to_department_id,
  o.qty_total,
  o.value_mzn
FROM outbound o
JOIN inbound i
  ON i.transfer_group_id = o.transfer_group_id
  AND i.month = o.month;

CREATE OR REPLACE VIEW public.v_finance_department_transfers_net_monthly AS
SELECT
  month,
  department_id,
  SUM(qty_delta) AS net_qty_total,
  SUM(value_delta) AS net_value_mzn
FROM (
  SELECT
    month,
    from_department_id AS department_id,
    -qty_total AS qty_delta,
    -value_mzn AS value_delta
  FROM public.v_finance_department_transfers_monthly
  WHERE direction = 'outbound'
  UNION ALL
  SELECT
    month,
    to_department_id AS department_id,
    qty_total AS qty_delta,
    value_mzn AS value_delta
  FROM public.v_finance_department_transfers_monthly
  WHERE direction = 'inbound'
) t
GROUP BY month, department_id;

CREATE OR REPLACE VIEW public.v_finance_department_sales_monthly AS
SELECT
  date_trunc('month', created_at AT TIME ZONE 'Africa/Maputo')::date AS month,
  department_id,
  COALESCE(SUM(quantity), 0) AS sold_qty_total,
  COALESCE(SUM(line_cost), 0) AS cogs_mzn
FROM public.stock_movements
WHERE movement_type = 'sale'
GROUP BY date_trunc('month', created_at AT TIME ZONE 'Africa/Maputo')::date, department_id;

CREATE OR REPLACE VIEW public.v_finance_department_stock_valuation_product AS
SELECT
  dbs.department_id,
  dbs.product_id,
  COALESCE(SUM(dbs.quantity), 0) AS stock_qty_total,
  COALESCE(SUM(dbs.quantity * b.unit_cost), 0) AS stock_value_mzn
FROM public.department_batch_stock dbs
JOIN public.batches b ON b.id = dbs.batch_id
GROUP BY dbs.department_id, dbs.product_id;

CREATE OR REPLACE VIEW public.v_finance_department_stock_valuation AS
SELECT
  department_id,
  COALESCE(SUM(stock_qty_total), 0) AS stock_qty_total,
  COALESCE(SUM(stock_value_mzn), 0) AS stock_value_mzn
FROM public.v_finance_department_stock_valuation_product
GROUP BY department_id;

CREATE OR REPLACE VIEW public.v_finance_central_warehouse_summary_monthly AS
SELECT
  date_trunc('month', sm.created_at AT TIME ZONE 'Africa/Maputo')::date AS month,
  COALESCE(SUM(CASE WHEN sm.movement_type = 'transfer_out' AND d.is_central_warehouse THEN sm.line_cost END), 0) AS outbound_value_mzn,
  COALESCE(SUM(CASE WHEN sm.movement_type = 'transfer_in' AND d.is_central_warehouse THEN sm.line_cost END), 0) AS inbound_value_mzn
FROM public.stock_movements sm
JOIN public.departments d ON d.id = sm.department_id
GROUP BY date_trunc('month', sm.created_at AT TIME ZONE 'Africa/Maputo')::date;

CREATE OR REPLACE VIEW public.v_finance_central_stock_valuation_now AS
SELECT
  COALESCE(SUM(dbs.quantity * b.unit_cost), 0) AS stock_value_mzn
FROM public.department_batch_stock dbs
JOIN public.batches b ON b.id = dbs.batch_id
JOIN public.departments d ON d.id = dbs.department_id
WHERE d.is_central_warehouse = true;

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

REVOKE ALL ON TABLE public.v_finance_department_consumption_monthly FROM anon, authenticated;
REVOKE ALL ON TABLE public.v_finance_department_transfers_monthly FROM anon, authenticated;
REVOKE ALL ON TABLE public.v_finance_department_transfers_net_monthly FROM anon, authenticated;
REVOKE ALL ON TABLE public.v_finance_transfers_pairwise_monthly FROM anon, authenticated;
REVOKE ALL ON TABLE public.v_finance_department_sales_monthly FROM anon, authenticated;
REVOKE ALL ON TABLE public.v_finance_department_stock_valuation_product FROM anon, authenticated;
REVOKE ALL ON TABLE public.v_finance_department_stock_valuation FROM anon, authenticated;
REVOKE ALL ON TABLE public.v_finance_central_warehouse_summary_monthly FROM anon, authenticated;
REVOKE ALL ON TABLE public.v_finance_central_stock_valuation_now FROM anon, authenticated;

GRANT EXECUTE ON FUNCTION public.rpc_finance_department_monthly(date, date, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_finance_stock_valuation(uuid) TO authenticated;

CREATE INDEX IF NOT EXISTS idx_stock_movements_department_created_at
ON public.stock_movements(department_id, created_at);

CREATE INDEX IF NOT EXISTS idx_stock_movements_type_created_at
ON public.stock_movements(movement_type, created_at);

CREATE INDEX IF NOT EXISTS idx_stock_movements_department_type_created_at
ON public.stock_movements(department_id, movement_type, created_at);

CREATE INDEX IF NOT EXISTS idx_stock_movements_product_created_at
ON public.stock_movements(product_id, created_at);

CREATE INDEX IF NOT EXISTS idx_stock_movements_transfer_group_created_at
ON public.stock_movements(transfer_group_id, created_at);
