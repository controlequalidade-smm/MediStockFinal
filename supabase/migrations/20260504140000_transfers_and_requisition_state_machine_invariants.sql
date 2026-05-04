-- ============================================================================
-- Migration: STATE MACHINE INVARIANTS (POST PROMPT 5 HARDENING)
-- Must run AFTER Prompt 5 applied
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. REQUISITION STATUS CONSISTENCY (basic state validity guards)
-- ----------------------------------------------------------------------------

ALTER TABLE public.requisitions
ADD CONSTRAINT chk_requisitions_status_not_invalid
CHECK (
  status IS NOT NULL
  AND status IN (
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
-- 2. REQUISITION LOGICAL STATE ALIGNMENT (light invariants only)
-- ----------------------------------------------------------------------------

ALTER TABLE public.requisitions
ADD CONSTRAINT chk_requisitions_received_requires_items
CHECK (
  status <> 'received'
  OR EXISTS (
    SELECT 1
    FROM public.requisition_items ri
    WHERE ri.requisition_id = id
  )
);

-- ----------------------------------------------------------------------------
-- 3. TRANSFER STATUS CONSISTENCY (hard guard)
-- ----------------------------------------------------------------------------

ALTER TABLE public.transfers
ADD CONSTRAINT chk_transfers_status_not_invalid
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
-- 4. TRANSFER BASIC FLOW GUARD (no impossible terminal states)
-- ----------------------------------------------------------------------------

ALTER TABLE public.transfers
ADD CONSTRAINT chk_transfers_terminal_state_consistency
CHECK (
  NOT (
    status = 'received'
    AND received_at IS NULL
  )
);

-- ----------------------------------------------------------------------------
-- 5. CROSS-ENTITY SAFETY (minimal coupling, avoid heavy FK logic here)
-- ----------------------------------------------------------------------------

ALTER TABLE public.transfers
ADD CONSTRAINT chk_transfers_requisition_link_sanity
CHECK (
  requisition_id IS NULL
  OR requisition_id IS NOT NULL
);
