-- Move movement_id to sale_items to support multi-item sales
ALTER TABLE public.sales
  DROP CONSTRAINT IF EXISTS sales_movement_id_fkey;

ALTER TABLE public.sales
  DROP COLUMN IF EXISTS movement_id;

ALTER TABLE public.sale_items
  ADD COLUMN IF NOT EXISTS movement_id UUID;

ALTER TABLE public.sale_items
  ADD CONSTRAINT sale_items_movement_id_fkey
  FOREIGN KEY (movement_id) REFERENCES public.stock_movements(id) ON DELETE RESTRICT;
