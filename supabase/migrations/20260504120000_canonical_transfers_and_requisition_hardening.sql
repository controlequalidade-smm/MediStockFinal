-- ============================================================================
-- Migration: canonical transfers + requisition extensions + status domains
-- ============================================================================

-- ----------------------------------------------------------------------------
-- PART 1 — CREATE public.transfers
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.transfers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  status text NOT NULL DEFAULT 'draft',
  source_department_id uuid NOT NULL REFERENCES public.departments (id),
  target_department_id uuid NOT NULL REFERENCES public.departments (id),
  requisition_id uuid NULL REFERENCES public.requisitions (id),
  transfer_group_id uuid NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid NOT NULL REFERENCES auth.users (id),
  dispatched_at timestamptz NULL,
  received_at timestamptz NULL,
  rejected_at timestamptz NULL,
  cancelled_at timestamptz NULL,
  rejection_reason text NULL
);

COMMENT ON TABLE public.transfers IS 'Logistics header for stock transfers; status CHECK in PART 5.';
COMMENT ON COLUMN public.transfers.transfer_group_id IS 'Optional link to the same UUID used on paired stock_movements rows for this transfer (out/in grouping).';

-- ----------------------------------------------------------------------------
-- PART 1 — CREATE public.transfer_items
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.transfer_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  transfer_id uuid NOT NULL REFERENCES public.transfers (id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.products (id),
  batch_id uuid NULL REFERENCES public.batches (id),
  quantity_approved integer NOT NULL DEFAULT 0,
  quantity_dispatched integer NOT NULL DEFAULT 0,
  quantity_received integer NOT NULL DEFAULT 0,
  quantity_rejected integer NOT NULL DEFAULT 0,
  rejection_reason text NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.transfer_items IS 'Per-line transfer quantities; quantity validation CHECKs deferred to a later migration.';

-- ----------------------------------------------------------------------------
-- PART 2 — EXTEND public.requisition_items
-- ----------------------------------------------------------------------------
ALTER TABLE public.requisition_items
  ADD COLUMN IF NOT EXISTS quantity_suggested integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS quantity_dispatched integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS quantity_received integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS quantity_rejected integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS quantity_adjustment_reason text NULL;

-- ----------------------------------------------------------------------------
-- PART 3 — EXTEND public.requisitions
-- ----------------------------------------------------------------------------
ALTER TABLE public.requisitions
  ADD COLUMN IF NOT EXISTS is_proactive boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS rejection_reason text NULL,
  ADD COLUMN IF NOT EXISTS closed_reason text NULL,
  ADD COLUMN IF NOT EXISTS closed_at timestamptz NULL,
  ADD COLUMN IF NOT EXISTS closed_by uuid NULL REFERENCES auth.users (id);

-- ----------------------------------------------------------------------------
-- PART 4 — REQUISITIONS: status NOT NULL + strict CHECK
-- ----------------------------------------------------------------------------
UPDATE public.requisitions
SET status = 'draft'
WHERE status IS NULL;

ALTER TABLE public.requisitions
  DROP CONSTRAINT IF EXISTS requisitions_status_check;

ALTER TABLE public.requisitions
  ADD CONSTRAINT requisitions_status_check CHECK (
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

ALTER TABLE public.requisitions
  ALTER COLUMN status SET NOT NULL;

ALTER TABLE public.requisitions
  ALTER COLUMN status SET DEFAULT 'draft';

COMMENT ON CONSTRAINT requisitions_status_check ON public.requisitions IS 'Canonical requisition status domain; status is NOT NULL.';

-- ----------------------------------------------------------------------------
-- PART 5 — TRANSFERS: status CHECK
-- ----------------------------------------------------------------------------
ALTER TABLE public.transfers
  DROP CONSTRAINT IF EXISTS transfers_status_check;

ALTER TABLE public.transfers
  ADD CONSTRAINT transfers_status_check CHECK (
    status IN (
      'draft',
      'dispatched',
      'partially_received',
      'received',
      'rejected',
      'cancelled'
    )
  );

COMMENT ON CONSTRAINT transfers_status_check ON public.transfers IS 'Canonical transfer header status domain.';

-- ----------------------------------------------------------------------------
-- Indexes (after all ALTER TABLE)
-- ----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_transfer_items_transfer_id
  ON public.transfer_items (transfer_id);

CREATE INDEX IF NOT EXISTS idx_requisition_items_requisition_id
  ON public.requisition_items (requisition_id);

CREATE INDEX IF NOT EXISTS idx_transfers_requisition_id
  ON public.transfers (requisition_id);

-- ----------------------------------------------------------------------------
-- NOTE: enable RLS + policies for new tables in a follow-up migration
-- ----------------------------------------------------------------------------
