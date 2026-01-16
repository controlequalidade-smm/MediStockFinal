-- Add UPDATE and DELETE policies to stock_movements table to maintain audit trail integrity
-- Stock movements should be immutable records for audit purposes
-- Only admins can modify or delete movement records in exceptional cases

-- Deny UPDATE for regular users (only admins can update in exceptional cases)
CREATE POLICY "Only admins can update stock movements"
ON public.stock_movements
FOR UPDATE
TO authenticated
USING (
  public.has_role(auth.uid(), 'admin'::app_role)
)
WITH CHECK (
  public.has_role(auth.uid(), 'admin'::app_role)
);

-- Deny DELETE for regular users (only admins can delete in exceptional cases)
CREATE POLICY "Only admins can delete stock movements"
ON public.stock_movements
FOR DELETE
TO authenticated
USING (
  public.has_role(auth.uid(), 'admin'::app_role)
);