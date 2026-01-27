ALTER TABLE public.department_stock
  ADD CONSTRAINT department_stock_quantity_non_negative CHECK (quantity >= 0) NOT VALID;

ALTER TABLE public.batches
  ADD CONSTRAINT batches_quantity_non_negative CHECK (quantity >= 0) NOT VALID;

ALTER TABLE public.products
  ADD CONSTRAINT products_current_stock_non_negative CHECK (current_stock >= 0) NOT VALID;

CREATE OR REPLACE VIEW public.v_stock_reconciliation_department AS
SELECT
  COALESCE(ds.department_id, sm.department_id) AS department_id,
  COALESCE(ds.product_id, sm.product_id) AS product_id,
  COALESCE(ds.quantity, 0) AS department_stock_qty,
  COALESCE(sm.computed_qty_from_movements, 0) AS computed_qty_from_movements,
  COALESCE(ds.quantity, 0) - COALESCE(sm.computed_qty_from_movements, 0) AS delta,
  (COALESCE(ds.quantity, 0) - COALESCE(sm.computed_qty_from_movements, 0) = 0) AS is_match
FROM public.department_stock ds
FULL OUTER JOIN (
  SELECT
    department_id,
    product_id,
    SUM(
      CASE
        WHEN movement_type IN ('purchase', 'transfer_in', 'adjustment_positive', 'transfer_reversal') THEN quantity
        WHEN movement_type IN ('sale', 'consumption', 'breakage', 'transfer_out', 'adjustment_negative') THEN -quantity
        ELSE 0
      END
    ) AS computed_qty_from_movements
  FROM public.stock_movements
  GROUP BY department_id, product_id
) sm
  ON sm.department_id = ds.department_id
  AND sm.product_id = ds.product_id;

CREATE OR REPLACE VIEW public.v_stock_reconciliation_product AS
WITH department_totals AS (
  SELECT product_id, SUM(quantity) AS total_qty
  FROM public.department_stock
  GROUP BY product_id
)
SELECT
  p.id AS product_id,
  COALESCE(p.current_stock, 0) AS current_stock,
  COALESCE(dt.total_qty, 0) AS total_qty_from_department_stock,
  COALESCE(p.current_stock, 0) - COALESCE(dt.total_qty, 0) AS delta,
  (COALESCE(p.current_stock, 0) - COALESCE(dt.total_qty, 0) = 0) AS is_match
FROM public.products p
LEFT JOIN department_totals dt ON dt.product_id = p.id;

CREATE OR REPLACE FUNCTION public.rpc_stock_reconciliation_report()
RETURNS TABLE (
  department_id UUID,
  product_id UUID,
  department_stock_qty INTEGER,
  computed_qty_from_movements INTEGER,
  delta INTEGER,
  is_match BOOLEAN
)
LANGUAGE sql
AS $$
  SELECT
    department_id,
    product_id,
    department_stock_qty,
    computed_qty_from_movements,
    delta,
    is_match
  FROM public.v_stock_reconciliation_department;
$$;

-- negatives
-- select * from public.department_stock where quantity < 0;
-- select * from public.batches where quantity < 0;
-- select * from public.products where current_stock < 0;
-- reconciliation mismatches
-- select * from public.v_stock_reconciliation_department where delta <> 0 order by abs(delta) desc limit 50;
-- select count(*) from public.v_stock_reconciliation_department where delta <> 0;
-- select * from public.v_stock_reconciliation_product where delta <> 0 order by abs(delta) desc limit 50;
-- select count(*) from public.v_stock_reconciliation_product where delta <> 0;
-- constraints status
-- select conname, convalidated from pg_constraint where conname in (
--   'department_stock_quantity_non_negative',
--   'batches_quantity_non_negative',
--   'products_current_stock_non_negative'
-- );
-- validate constraints (manual)
-- ALTER TABLE public.department_stock VALIDATE CONSTRAINT department_stock_quantity_non_negative;
-- ALTER TABLE public.batches VALIDATE CONSTRAINT batches_quantity_non_negative;
-- ALTER TABLE public.products VALIDATE CONSTRAINT products_current_stock_non_negative;
