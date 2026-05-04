-- ============================================================================
-- Migration: STATE MACHINE SAFE INVARIANTS (POST PROMPT 5 FIXED)
-- Only PostgreSQL-valid CHECK constraints (NO subqueries)
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. REQUISITIONS — STATUS DOMAIN (single source of truth)
-- ----------------------------------------------------------------------------

ALTER TABLE public.requisitions
DROP CONSTRAINT IF EXISTS requisitions_status_check;

ALTER TABLE public.requisitions
ADD CONSTRAINT requisitions_status_check
CHECK (
  status IN (
    'draft',
    'submitted',
    'approved',
    'rejected',
    'partially_fulfilled',
    'fulfilled',
    'partially_received',
    'received',
    'cancelled'
  )
);

-- ----------------------------------------------------------------------------
-- 2. TRANSFERS — STATUS DOMAIN (single source of truth)
-- ----------------------------------------------------------------------------

ALTER TABLE public.transfers
DROP CONSTRAINT IF EXISTS transfers_status_check;

ALTER TABLE public.transfers
ADD CONSTRAINT transfers_status_check
CHECK (
  status IN (
    'draft',
    'dispatched',
    'partially_received',
    'received',
    'rejected',
    'cancelled'
  )
);

-- ----------------------------------------------------------------------------
-- 3. BASIC NOT NULL SAFETY (ONLY IF NOT GUARANTEED ALREADY)
-- ----------------------------------------------------------------------------

ALTER TABLE public.requisitions
ALTER COLUMN status SET NOT NULL;

ALTER TABLE public.transfers
ALTER COLUMN status SET NOT NULL;

-- ----------------------------------------------------------------------------
-- 4. TIMESTAMP CONSISTENCY (SAFE ROW-LEVEL INVARIANTS)
-- ----------------------------------------------------------------------------

ALTER TABLE public.transfers
ADD CONSTRAINT chk_transfers_received_timestamp
CHECK (
  status <> 'received'
  OR received_at IS NOT NULL
);

ALTER TABLE public.transfers
ADD CONSTRAINT chk_transfers_dispatched_timestamp
CHECK (
  status <> 'dispatched'
  OR dispatched_at IS NOT NULL
);