-- Phase 9A: add director role (must be in its own migration/transaction)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_enum e
    JOIN pg_type t ON t.oid = e.enumtypid
    JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE n.nspname = 'public'
      AND t.typname = 'app_role'
      AND e.enumlabel = 'director'
  ) THEN
    ALTER TYPE public.app_role ADD VALUE 'director';
  END IF;
END $$;