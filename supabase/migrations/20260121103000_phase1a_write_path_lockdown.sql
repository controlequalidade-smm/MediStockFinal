-- Phase 1A: Block direct client writes to operational tables

-- stock_movements
DROP POLICY IF EXISTS "Roles can create movements with scope" ON public.stock_movements;
DROP POLICY IF EXISTS "Only admins can update stock movements" ON public.stock_movements;
DROP POLICY IF EXISTS "Only admins can delete stock movements" ON public.stock_movements;

CREATE POLICY "Block client inserts on stock_movements"
ON public.stock_movements
FOR INSERT
TO authenticated
WITH CHECK (false);

CREATE POLICY "Block client updates on stock_movements"
ON public.stock_movements
FOR UPDATE
TO authenticated
USING (false)
WITH CHECK (false);

CREATE POLICY "Block client deletes on stock_movements"
ON public.stock_movements
FOR DELETE
TO authenticated
USING (false);

-- requisitions
DROP POLICY IF EXISTS "Users create own requisitions" ON public.requisitions;
DROP POLICY IF EXISTS "Admins and pharmacy managers manage requisitions" ON public.requisitions;

CREATE POLICY "Block client inserts on requisitions"
ON public.requisitions
FOR INSERT
TO authenticated
WITH CHECK (false);

CREATE POLICY "Block client updates on requisitions"
ON public.requisitions
FOR UPDATE
TO authenticated
USING (false)
WITH CHECK (false);

CREATE POLICY "Block client deletes on requisitions"
ON public.requisitions
FOR DELETE
TO authenticated
USING (false);

-- requisition_items
DROP POLICY IF EXISTS "Create requisition items" ON public.requisition_items;
DROP POLICY IF EXISTS "Users can delete own requisition items" ON public.requisition_items;

CREATE POLICY "Block client inserts on requisition_items"
ON public.requisition_items
FOR INSERT
TO authenticated
WITH CHECK (false);

CREATE POLICY "Block client updates on requisition_items"
ON public.requisition_items
FOR UPDATE
TO authenticated
USING (false)
WITH CHECK (false);

CREATE POLICY "Block client deletes on requisition_items"
ON public.requisition_items
FOR DELETE
TO authenticated
USING (false);

-- notifications
DROP POLICY IF EXISTS "Privileged can create notifications" ON public.notifications;
DROP POLICY IF EXISTS "Users can update own notifications" ON public.notifications;

CREATE POLICY "Block client inserts on notifications"
ON public.notifications
FOR INSERT
TO authenticated
WITH CHECK (false);

CREATE POLICY "Block client updates on notifications"
ON public.notifications
FOR UPDATE
TO authenticated
USING (false)
WITH CHECK (false);

CREATE POLICY "Block client deletes on notifications"
ON public.notifications
FOR DELETE
TO authenticated
USING (false);

-- event_logs
DROP POLICY IF EXISTS "Authenticated can create event logs" ON public.event_logs;

CREATE POLICY "Block client inserts on event_logs"
ON public.event_logs
FOR INSERT
TO authenticated
WITH CHECK (false);

CREATE POLICY "Block client updates on event_logs"
ON public.event_logs
FOR UPDATE
TO authenticated
USING (false)
WITH CHECK (false);

CREATE POLICY "Block client deletes on event_logs"
ON public.event_logs
FOR DELETE
TO authenticated
USING (false);
