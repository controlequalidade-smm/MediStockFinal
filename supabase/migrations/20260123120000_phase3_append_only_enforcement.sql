DROP POLICY IF EXISTS "Only admins can update stock movements" ON public.stock_movements;
DROP POLICY IF EXISTS "Only admins can delete stock movements" ON public.stock_movements;
DROP POLICY IF EXISTS "Block client updates on stock_movements" ON public.stock_movements;
DROP POLICY IF EXISTS "Block client deletes on stock_movements" ON public.stock_movements;

CREATE POLICY "Deny updates on stock_movements"
ON public.stock_movements
FOR UPDATE
TO public
USING (false)
WITH CHECK (false);

CREATE POLICY "Deny deletes on stock_movements"
ON public.stock_movements
FOR DELETE
TO public
USING (false);

DROP POLICY IF EXISTS "Deny updates on sales" ON public.sales;
DROP POLICY IF EXISTS "Deny deletes on sales" ON public.sales;

CREATE POLICY "Deny updates on sales"
ON public.sales
FOR UPDATE
TO public
USING (false)
WITH CHECK (false);

CREATE POLICY "Deny deletes on sales"
ON public.sales
FOR DELETE
TO public
USING (false);

DROP POLICY IF EXISTS "Deny updates on sale_items" ON public.sale_items;
DROP POLICY IF EXISTS "Deny deletes on sale_items" ON public.sale_items;

CREATE POLICY "Deny updates on sale_items"
ON public.sale_items
FOR UPDATE
TO public
USING (false)
WITH CHECK (false);

CREATE POLICY "Deny deletes on sale_items"
ON public.sale_items
FOR DELETE
TO public
USING (false);

DROP POLICY IF EXISTS "Block client updates on event_logs" ON public.event_logs;
DROP POLICY IF EXISTS "Block client deletes on event_logs" ON public.event_logs;

CREATE POLICY "Deny updates on event_logs"
ON public.event_logs
FOR UPDATE
TO public
USING (false)
WITH CHECK (false);

CREATE POLICY "Deny deletes on event_logs"
ON public.event_logs
FOR DELETE
TO public
USING (false);

DROP POLICY IF EXISTS "Users can update own notifications" ON public.notifications;
DROP POLICY IF EXISTS "Block client updates on notifications" ON public.notifications;
DROP POLICY IF EXISTS "Block client deletes on notifications" ON public.notifications;

CREATE POLICY "Deny updates on notifications"
ON public.notifications
FOR UPDATE
TO public
USING (false)
WITH CHECK (false);

CREATE POLICY "Allow notification read-state update for owner"
ON public.notifications
FOR UPDATE
TO authenticated
USING (
  user_id = auth.uid()
)
WITH CHECK (
  user_id = auth.uid()
);

CREATE POLICY "Deny deletes on notifications"
ON public.notifications
FOR DELETE
TO public
USING (false);

CREATE OR REPLACE FUNCTION public.enforce_notifications_read_only_update()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF (to_jsonb(NEW) - 'read') IS DISTINCT FROM (to_jsonb(OLD) - 'read') THEN
    RAISE EXCEPTION 'Only notification read state can be updated';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS notifications_read_only_update ON public.notifications;
CREATE TRIGGER notifications_read_only_update
BEFORE UPDATE ON public.notifications
FOR EACH ROW
EXECUTE FUNCTION public.enforce_notifications_read_only_update();
