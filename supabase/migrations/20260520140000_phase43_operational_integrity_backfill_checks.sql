-- ============================================================================
-- Phase 4.3B: Operational integrity checks, backfill, validation helpers
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1) transfer_group_id backfill (idempotent)
-- ----------------------------------------------------------------------------
UPDATE public.transfers
SET transfer_group_id = gen_random_uuid()
WHERE transfer_group_id IS NULL;

-- ----------------------------------------------------------------------------
-- 2) Ledger movement quantity attributed to a transfer (by group + notes)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.internal_transfer_ledger_qty(
  _transfer_id uuid,
  _transfer_group_id uuid,
  _product_id uuid,
  _movement_type text
)
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(SUM(sm.quantity), 0)::integer
  FROM public.stock_movements sm
  WHERE sm.movement_type = _movement_type
    AND sm.product_id = _product_id
    AND (
      sm.notes LIKE ('%transfer_id=' || _transfer_id::text || '%')
      OR (
        _transfer_group_id IS NOT NULL
        AND sm.transfer_group_id = _transfer_group_id
      )
    );
$$;

REVOKE ALL ON FUNCTION public.internal_transfer_ledger_qty(uuid, uuid, uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.internal_transfer_ledger_qty(uuid, uuid, uuid, text) FROM anon, authenticated;

-- ----------------------------------------------------------------------------
-- 3) Integrity views
-- ----------------------------------------------------------------------------

CREATE OR REPLACE VIEW public.v_integrity_transfer_dispatch_ledger_gap AS
SELECT
  t.id AS transfer_id,
  t.transfer_group_id,
  t.status AS transfer_status,
  t.source_department_id,
  t.target_department_id,
  ti.id AS transfer_item_id,
  ti.product_id,
  ti.quantity_dispatched,
  public.internal_transfer_ledger_qty(t.id, t.transfer_group_id, ti.product_id, 'transfer_out') AS ledger_out_qty,
  ti.quantity_dispatched
    - public.internal_transfer_ledger_qty(t.id, t.transfer_group_id, ti.product_id, 'transfer_out') AS gap_qty
FROM public.transfers t
INNER JOIN public.transfer_items ti ON ti.transfer_id = t.id
WHERE ti.quantity_dispatched > 0
  AND ti.quantity_dispatched > public.internal_transfer_ledger_qty(t.id, t.transfer_group_id, ti.product_id, 'transfer_out');

COMMENT ON VIEW public.v_integrity_transfer_dispatch_ledger_gap IS
  'Transfers/lines where quantity_dispatched exceeds ledger transfer_out totals.';

CREATE OR REPLACE VIEW public.v_integrity_transfer_receive_ledger_gap AS
SELECT
  t.id AS transfer_id,
  t.transfer_group_id,
  t.status AS transfer_status,
  ti.id AS transfer_item_id,
  ti.product_id,
  ti.quantity_dispatched,
  ti.quantity_received,
  public.internal_transfer_ledger_qty(t.id, t.transfer_group_id, ti.product_id, 'transfer_in') AS ledger_in_qty,
  ti.quantity_received
    - public.internal_transfer_ledger_qty(t.id, t.transfer_group_id, ti.product_id, 'transfer_in') AS gap_qty
FROM public.transfers t
INNER JOIN public.transfer_items ti ON ti.transfer_id = t.id
WHERE ti.quantity_received > 0
  AND ti.quantity_received > public.internal_transfer_ledger_qty(t.id, t.transfer_group_id, ti.product_id, 'transfer_in');

CREATE OR REPLACE VIEW public.v_integrity_requisition_transfer_qty AS
SELECT
  r.id AS requisition_id,
  r.status AS requisition_status,
  t.id AS transfer_id,
  ri.product_id,
  ri.quantity_approved AS req_approved,
  ri.quantity_dispatched AS req_dispatched,
  ri.quantity_received AS req_received,
  ti.quantity_approved AS tr_approved,
  ti.quantity_dispatched AS tr_dispatched,
  ti.quantity_received AS tr_received
FROM public.requisitions r
LEFT JOIN public.transfers t ON t.requisition_id = r.id
LEFT JOIN public.requisition_items ri ON ri.requisition_id = r.id
LEFT JOIN public.transfer_items ti
  ON ti.transfer_id = t.id
 AND ti.product_id = ri.product_id
WHERE r.status IN ('approved', 'partially_fulfilled', 'fulfilled', 'partially_received', 'received')
  AND (
    t.id IS NULL
    OR ri.quantity_approved IS DISTINCT FROM ti.quantity_approved
    OR ri.quantity_dispatched IS DISTINCT FROM ti.quantity_dispatched
    OR ri.quantity_received IS DISTINCT FROM ti.quantity_received
  );

CREATE OR REPLACE VIEW public.v_integrity_department_stock_vs_batch AS
SELECT
  ds.department_id,
  ds.product_id,
  ds.quantity AS department_stock_qty,
  COALESCE(batch_sum.batch_qty, 0) AS batch_stock_sum,
  ds.quantity - COALESCE(batch_sum.batch_qty, 0) AS delta
FROM public.department_stock ds
LEFT JOIN LATERAL (
  SELECT SUM(dbs.quantity)::integer AS batch_qty
  FROM public.department_batch_stock dbs
  WHERE dbs.department_id = ds.department_id
    AND dbs.product_id = ds.product_id
) batch_sum ON true
WHERE ds.quantity IS DISTINCT FROM COALESCE(batch_sum.batch_qty, 0);

CREATE OR REPLACE VIEW public.v_integrity_product_stock_vs_departments AS
SELECT
  p.id AS product_id,
  p.name AS product_name,
  p.current_stock,
  COALESCE(dept_sum.total_qty, 0) AS department_stock_sum,
  p.current_stock - COALESCE(dept_sum.total_qty, 0) AS delta
FROM public.products p
LEFT JOIN LATERAL (
  SELECT SUM(ds.quantity)::integer AS total_qty
  FROM public.department_stock ds
  WHERE ds.product_id = p.id
) dept_sum ON true
WHERE p.current_stock IS DISTINCT FROM COALESCE(dept_sum.total_qty, 0);

CREATE OR REPLACE VIEW public.v_integrity_orphan_transfers AS
SELECT
  t.id AS transfer_id,
  t.status,
  t.requisition_id,
  t.created_at
FROM public.transfers t
WHERE NOT EXISTS (
  SELECT 1 FROM public.transfer_items ti WHERE ti.transfer_id = t.id
);

CREATE OR REPLACE VIEW public.v_integrity_negative_stock AS
SELECT 'department_stock'::text AS source, ds.department_id::text AS ref_id, ds.product_id::text AS product_id, ds.quantity AS qty
FROM public.department_stock ds
WHERE ds.quantity < 0
UNION ALL
SELECT 'department_batch_stock', dbs.department_id::text, dbs.product_id::text, dbs.quantity
FROM public.department_batch_stock dbs
WHERE dbs.quantity < 0
UNION ALL
SELECT 'batches', b.id::text, b.product_id::text, b.quantity
FROM public.batches b
WHERE b.quantity < 0
UNION ALL
SELECT 'products', p.id::text, p.id::text, p.current_stock
FROM public.products p
WHERE p.current_stock < 0;

CREATE OR REPLACE VIEW public.v_integrity_transfer_invalid_logistics AS
SELECT
  t.id AS transfer_id,
  t.status,
  t.source_department_id,
  t.target_department_id,
  t.requisition_id,
  sd.is_central_warehouse AS source_is_central,
  td.is_central_warehouse AS target_is_central
FROM public.transfers t
LEFT JOIN public.departments sd ON sd.id = t.source_department_id
LEFT JOIN public.departments td ON td.id = t.target_department_id
WHERE t.source_department_id = t.target_department_id
   OR COALESCE(sd.is_central_warehouse, false) = false
   OR COALESCE(td.is_central_warehouse, false) = true;

CREATE OR REPLACE VIEW public.v_integrity_transfer_group_id_missing AS
SELECT
  t.id AS transfer_id,
  t.status,
  COALESCE(SUM(ti.quantity_dispatched), 0) AS total_dispatched,
  COALESCE(SUM(ti.quantity_received), 0) AS total_received
FROM public.transfers t
LEFT JOIN public.transfer_items ti ON ti.transfer_id = t.id
WHERE t.transfer_group_id IS NULL
GROUP BY t.id, t.status
HAVING COALESCE(SUM(ti.quantity_dispatched), 0) > 0 OR COALESCE(SUM(ti.quantity_received), 0) > 0;

CREATE OR REPLACE VIEW public.v_integrity_receive_without_dispatch AS
SELECT
  t.id AS transfer_id,
  ti.id AS transfer_item_id,
  ti.product_id,
  ti.quantity_dispatched,
  ti.quantity_received
FROM public.transfers t
INNER JOIN public.transfer_items ti ON ti.transfer_id = t.id
WHERE ti.quantity_received > ti.quantity_dispatched;

-- ----------------------------------------------------------------------------
-- 4) Aggregated integrity runner
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.rpc_run_operational_integrity_checks()
RETURNS TABLE (
  check_code text,
  severity text,
  issue_count bigint,
  details jsonb
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  SELECT 'transfer_dispatch_ledger_gap'::text, 'error'::text,
         COUNT(*)::bigint, jsonb_build_object('sample_transfer_ids', (SELECT jsonb_agg(x.transfer_id) FROM (SELECT transfer_id FROM public.v_integrity_transfer_dispatch_ledger_gap LIMIT 20) x))
  FROM public.v_integrity_transfer_dispatch_ledger_gap
  UNION ALL
  SELECT 'transfer_receive_ledger_gap', 'error',
         COUNT(*)::bigint, jsonb_build_object('sample_transfer_ids', (SELECT jsonb_agg(x.transfer_id) FROM (SELECT transfer_id FROM public.v_integrity_transfer_receive_ledger_gap LIMIT 20) x))
  FROM public.v_integrity_transfer_receive_ledger_gap
  UNION ALL
  SELECT 'requisition_transfer_qty_mismatch', 'error',
         COUNT(*)::bigint, NULL
  FROM public.v_integrity_requisition_transfer_qty
  UNION ALL
  SELECT 'department_stock_vs_batch', 'warning',
         COUNT(*)::bigint, NULL
  FROM public.v_integrity_department_stock_vs_batch
  UNION ALL
  SELECT 'product_stock_vs_departments', 'warning',
         COUNT(*)::bigint, NULL
  FROM public.v_integrity_product_stock_vs_departments
  UNION ALL
  SELECT 'orphan_transfers', 'error',
         COUNT(*)::bigint, NULL
  FROM public.v_integrity_orphan_transfers
  UNION ALL
  SELECT 'negative_stock', 'error',
         COUNT(*)::bigint, NULL
  FROM public.v_integrity_negative_stock
  UNION ALL
  SELECT 'transfer_invalid_logistics', 'error',
         COUNT(*)::bigint, NULL
  FROM public.v_integrity_transfer_invalid_logistics
  UNION ALL
  SELECT 'transfer_group_id_missing', 'warning',
         COUNT(*)::bigint, NULL
  FROM public.v_integrity_transfer_group_id_missing
  UNION ALL
  SELECT 'receive_exceeds_dispatch', 'error',
         COUNT(*)::bigint, NULL
  FROM public.v_integrity_receive_without_dispatch;
END;
$$;

COMMENT ON FUNCTION public.rpc_run_operational_integrity_checks IS
  'Phase 4.3: runs all operational integrity checks; issue_count > 0 indicates drift.';

GRANT EXECUTE ON FUNCTION public.rpc_run_operational_integrity_checks() TO authenticated;

-- ----------------------------------------------------------------------------
-- 5) Controlled ledger backfill (explicit opt-in; idempotent)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.rpc_backfill_transfer_ledger_gaps(
  _dry_run boolean DEFAULT true,
  _row_limit integer DEFAULT 50
)
RETURNS TABLE (
  transfer_id uuid,
  product_id uuid,
  movement_type text,
  gap_qty integer,
  action text,
  message text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_rec record;
  v_remaining integer;
  v_notes text;
  v_backfill_tag text := 'backfill_phase43';
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '28000';
  END IF;

  IF NOT (
    public.has_role(v_uid, 'admin'::app_role)
    OR public.has_role(v_uid, 'super_admin'::app_role)
  ) THEN
    RAISE EXCEPTION 'Not authorized for transfer ledger backfill' USING ERRCODE = '42501';
  END IF;

  PERFORM set_config('app.state_machine_rpc', 'on', true);

  FOR v_rec IN
    SELECT *
    FROM (
      SELECT
        g.transfer_id,
        g.product_id,
        g.gap_qty,
        g.transfer_group_id,
        g.source_department_id,
        g.target_department_id,
        g.transfer_item_id,
        ti.batch_id,
        'transfer_out'::text AS movement_type
      FROM public.v_integrity_transfer_dispatch_ledger_gap g
      INNER JOIN public.transfer_items ti ON ti.id = g.transfer_item_id
      UNION ALL
      SELECT
        g.transfer_id,
        g.product_id,
        g.gap_qty,
        t.transfer_group_id,
        t.source_department_id,
        t.target_department_id,
        g.transfer_item_id,
        ti.batch_id,
        'transfer_in'::text
      FROM public.v_integrity_transfer_receive_ledger_gap g
      INNER JOIN public.transfers t ON t.id = g.transfer_id
      INNER JOIN public.transfer_items ti ON ti.id = g.transfer_item_id
    ) q
    ORDER BY q.transfer_id, q.product_id
    LIMIT GREATEST(_row_limit, 0)
  LOOP
    IF v_rec.transfer_group_id IS NULL THEN
      transfer_id := v_rec.transfer_id;
      product_id := v_rec.product_id;
      movement_type := v_rec.movement_type;
      gap_qty := v_rec.gap_qty;
      action := 'skip';
      message := 'transfer_group_id missing; run transfer_group_id backfill first';
      RETURN NEXT;
      CONTINUE;
    END IF;

    IF EXISTS (
      SELECT 1
      FROM public.stock_movements sm
      WHERE sm.notes LIKE ('%' || v_backfill_tag || '%')
        AND sm.notes LIKE ('%transfer_id=' || v_rec.transfer_id::text || '%')
        AND sm.movement_type = v_rec.movement_type
        AND sm.product_id = v_rec.product_id
        AND sm.quantity = v_rec.gap_qty
    ) THEN
      transfer_id := v_rec.transfer_id;
      product_id := v_rec.product_id;
      movement_type := v_rec.movement_type;
      gap_qty := v_rec.gap_qty;
      action := 'skip';
      message := 'backfill already recorded (idempotent)';
      RETURN NEXT;
      CONTINUE;
    END IF;

    IF _dry_run THEN
      transfer_id := v_rec.transfer_id;
      product_id := v_rec.product_id;
      movement_type := v_rec.movement_type;
      gap_qty := v_rec.gap_qty;
      action := 'dry_run';
      message := 'would post ledger gap';
      RETURN NEXT;
      CONTINUE;
    END IF;

    v_notes := v_backfill_tag || ';transfer_id=' || v_rec.transfer_id::text;

    BEGIN
      IF v_rec.movement_type = 'transfer_out' THEN
        PERFORM public.internal_consume_transfer_delta_ledger(
          'transfer_out',
          v_rec.transfer_id,
          v_rec.transfer_group_id,
          v_rec.source_department_id,
          v_rec.product_id,
          v_rec.batch_id,
          v_rec.gap_qty,
          v_uid,
          v_notes
        );
        IF v_rec.batch_id IS NULL THEN
          UPDATE public.transfer_items ti
          SET batch_id = (
            SELECT sm.batch_id
            FROM public.stock_movements sm
            WHERE sm.transfer_group_id = v_rec.transfer_group_id
              AND sm.movement_type = 'transfer_out'
              AND sm.product_id = v_rec.product_id
              AND sm.notes LIKE ('%' || v_backfill_tag || '%')
            ORDER BY sm.created_at
            LIMIT 1
          )
          WHERE ti.id = v_rec.transfer_item_id
            AND ti.batch_id IS NULL;
        END IF;
        action := 'posted';
        message := 'transfer_out backfill posted';
      ELSE
        IF v_rec.batch_id IS NULL THEN
          RAISE EXCEPTION 'batch_id required for transfer_in backfill';
        END IF;
        PERFORM public.internal_consume_transfer_delta_ledger(
          'transfer_in',
          v_rec.transfer_id,
          v_rec.transfer_group_id,
          v_rec.target_department_id,
          v_rec.product_id,
          v_rec.batch_id,
          v_rec.gap_qty,
          v_uid,
          v_notes
        );
        action := 'posted';
        message := 'transfer_in backfill posted';
      END IF;

      transfer_id := v_rec.transfer_id;
      product_id := v_rec.product_id;
      movement_type := v_rec.movement_type;
      gap_qty := v_rec.gap_qty;
      RETURN NEXT;
    EXCEPTION
      WHEN OTHERS THEN
        transfer_id := v_rec.transfer_id;
        product_id := v_rec.product_id;
        movement_type := v_rec.movement_type;
        gap_qty := v_rec.gap_qty;
        action := 'error';
        message := SQLERRM;
        RETURN NEXT;
    END;
  END LOOP;
END;
$$;

COMMENT ON FUNCTION public.rpc_backfill_transfer_ledger_gaps IS
  'Phase 4.3: posts missing transfer_out/in ledger for detected gaps. Default dry_run=true. Admin/super_admin only.';

REVOKE ALL ON FUNCTION public.rpc_backfill_transfer_ledger_gaps(boolean, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_backfill_transfer_ledger_gaps(boolean, integer) TO authenticated;

-- Read-only grants on integrity views for authenticated (reports/ops)
GRANT SELECT ON public.v_integrity_transfer_dispatch_ledger_gap TO authenticated;
GRANT SELECT ON public.v_integrity_transfer_receive_ledger_gap TO authenticated;
GRANT SELECT ON public.v_integrity_requisition_transfer_qty TO authenticated;
GRANT SELECT ON public.v_integrity_department_stock_vs_batch TO authenticated;
GRANT SELECT ON public.v_integrity_product_stock_vs_departments TO authenticated;
GRANT SELECT ON public.v_integrity_orphan_transfers TO authenticated;
GRANT SELECT ON public.v_integrity_negative_stock TO authenticated;
GRANT SELECT ON public.v_integrity_transfer_invalid_logistics TO authenticated;
GRANT SELECT ON public.v_integrity_transfer_group_id_missing TO authenticated;
GRANT SELECT ON public.v_integrity_receive_without_dispatch TO authenticated;
