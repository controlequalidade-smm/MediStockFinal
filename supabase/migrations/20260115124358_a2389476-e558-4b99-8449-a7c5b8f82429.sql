-- Add DELETE policy to requisition_items table
-- Users can delete items from their own pending requisitions only
-- This maintains audit trail while allowing users to fix mistakes in draft requisitions

CREATE POLICY "Users can delete own requisition items"
ON public.requisition_items
FOR DELETE
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.requisitions r
    WHERE r.id = requisition_items.requisition_id
    AND r.requester_id = auth.uid()
    AND r.status = 'pending'
  )
);