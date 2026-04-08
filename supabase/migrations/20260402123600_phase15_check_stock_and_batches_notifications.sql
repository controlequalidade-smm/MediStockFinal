-- ============================================================================
-- Phase 15 (slice 3): stock and batch notification scanning helper
-- Scope: execution helper only; no cron/trigger/RLS/frontend changes
-- Idempotent and additive
-- ============================================================================

DROP FUNCTION IF EXISTS public.check_stock_and_batches_for_notifications();

CREATE OR REPLACE FUNCTION public.check_stock_and_batches_for_notifications()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_low_stock_created_or_updated integer := 0;
  v_low_stock_resolved integer := 0;
  v_expiring_batches_created_or_updated integer := 0;
  v_expiring_batches_resolved integer := 0;
  v_expired_batches_created_or_updated integer := 0;
  v_expired_batches_resolved integer := 0;
  v_now date := CURRENT_DATE;
  v_window_end date := (CURRENT_DATE + 30);
  v_resolved integer := 0;
  r_product record;
  r_batch record;
BEGIN
  -- Low stock: notify when below minimum, resolve when recovered.
  FOR r_product IN
    SELECT
      p.id,
      p.name,
      COALESCE(p.current_stock, 0) AS current_stock,
      COALESCE(p.min_stock, 0) AS min_stock
    FROM public.products p
  LOOP
    IF r_product.current_stock < r_product.min_stock THEN
      PERFORM public.notify_low_stock(
        r_product.id,
        NULL::uuid,
        r_product.name,
        r_product.current_stock,
        r_product.min_stock
      );
      v_low_stock_created_or_updated := v_low_stock_created_or_updated + 1;
    ELSE
      v_resolved := public.resolve_notifications_for_entity(
        'product',
        r_product.id,
        'low_stock'
      );
      v_low_stock_resolved := v_low_stock_resolved + COALESCE(v_resolved, 0);
    END IF;
  END LOOP;

  -- Batch checks for quantity > 0: expiring window + expired.
  FOR r_batch IN
    SELECT
      b.id,
      b.product_id,
      b.quantity,
      b.expiry_date,
      p.name AS product_name
    FROM public.batches b
    JOIN public.products p ON p.id = b.product_id
    WHERE COALESCE(b.quantity, 0) > 0
  LOOP
    -- Expiring notifications (0..30 days inclusive from today).
    IF r_batch.expiry_date IS NOT NULL
       AND r_batch.expiry_date >= v_now
       AND r_batch.expiry_date <= v_window_end THEN
      PERFORM public.notify_batch_expiring(
        r_batch.id,
        r_batch.product_id,
        r_batch.product_name,
        NULL::uuid,
        (r_batch.expiry_date - v_now),
        r_batch.quantity
      );
      v_expiring_batches_created_or_updated := v_expiring_batches_created_or_updated + 1;
    ELSE
      v_resolved := public.resolve_notifications_for_entity(
        'batch',
        r_batch.id,
        'expiring_batch'
      );
      v_expiring_batches_resolved := v_expiring_batches_resolved + COALESCE(v_resolved, 0);
    END IF;

    -- Expired notifications for quantity > 0.
    IF r_batch.expiry_date IS NOT NULL
       AND r_batch.expiry_date < v_now THEN
      PERFORM public.notify_batch_expired(
        r_batch.id,
        r_batch.product_id,
        r_batch.product_name,
        NULL::uuid,
        r_batch.quantity
      );
      v_expired_batches_created_or_updated := v_expired_batches_created_or_updated + 1;
    END IF;
  END LOOP;

  -- Resolve expired_batch notifications when batch quantity reaches zero.
  FOR r_batch IN
    SELECT
      b.id
    FROM public.batches b
    WHERE COALESCE(b.quantity, 0) = 0
  LOOP
    v_resolved := public.resolve_notifications_for_entity(
      'batch',
      r_batch.id,
      'expired_batch'
    );
    v_expired_batches_resolved := v_expired_batches_resolved + COALESCE(v_resolved, 0);
  END LOOP;

  RETURN jsonb_build_object(
    'low_stock_created_or_updated', v_low_stock_created_or_updated,
    'low_stock_resolved', v_low_stock_resolved,
    'expiring_batches_created_or_updated', v_expiring_batches_created_or_updated,
    'expiring_batches_resolved', v_expiring_batches_resolved,
    'expired_batches_created_or_updated', v_expired_batches_created_or_updated,
    'expired_batches_resolved', v_expired_batches_resolved
  );
END;
$$;
