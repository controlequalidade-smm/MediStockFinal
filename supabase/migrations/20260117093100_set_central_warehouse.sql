-- Set default central warehouse if none configured
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.departments WHERE is_central_warehouse = true
  ) THEN
    UPDATE public.departments
    SET is_central_warehouse = true
    WHERE name ILIKE '%armazem%central%'
       OR name ILIKE '%armazém%central%';
  END IF;
END;
$$;
