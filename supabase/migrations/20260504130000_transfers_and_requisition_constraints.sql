-- ============================================================================
-- Migration: add strict canonical CHECK constraints for requisition_items/transfer_items
-- ============================================================================

-- ----------------------------------------------------------------------------
-- REQUISITION_ITEMS CONSTRAINTS
-- ----------------------------------------------------------------------------

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'chk_requisition_items_quantity_requested_nonnegative'
  ) THEN
    ALTER TABLE public.requisition_items
      ADD CONSTRAINT chk_requisition_items_quantity_requested_nonnegative
      CHECK (quantity_requested >= 0);
  END IF;
END
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'chk_requisition_items_quantity_approved_nonnegative'
  ) THEN
    ALTER TABLE public.requisition_items
      ADD CONSTRAINT chk_requisition_items_quantity_approved_nonnegative
      CHECK (quantity_approved >= 0);
  END IF;
END
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'chk_requisition_items_quantity_dispatched_nonnegative'
  ) THEN
    ALTER TABLE public.requisition_items
      ADD CONSTRAINT chk_requisition_items_quantity_dispatched_nonnegative
      CHECK (quantity_dispatched >= 0);
  END IF;
END
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'chk_requisition_items_quantity_received_nonnegative'
  ) THEN
    ALTER TABLE public.requisition_items
      ADD CONSTRAINT chk_requisition_items_quantity_received_nonnegative
      CHECK (quantity_received >= 0);
  END IF;
END
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'chk_requisition_items_quantity_rejected_nonnegative'
  ) THEN
    ALTER TABLE public.requisition_items
      ADD CONSTRAINT chk_requisition_items_quantity_rejected_nonnegative
      CHECK (quantity_rejected >= 0);
  END IF;
END
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'chk_requisition_items_dispatched_lte_approved'
  ) THEN
    ALTER TABLE public.requisition_items
      ADD CONSTRAINT chk_requisition_items_dispatched_lte_approved
      CHECK (quantity_dispatched <= quantity_approved);
  END IF;
END
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'chk_requisition_items_received_lte_approved'
  ) THEN
    ALTER TABLE public.requisition_items
      ADD CONSTRAINT chk_requisition_items_received_lte_approved
      CHECK (quantity_received <= quantity_approved);
  END IF;
END
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'chk_requisition_items_rejected_lte_dispatched'
  ) THEN
    ALTER TABLE public.requisition_items
      ADD CONSTRAINT chk_requisition_items_rejected_lte_dispatched
      CHECK (quantity_rejected <= quantity_dispatched);
  END IF;
END
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'chk_requisition_items_received_plus_rejected_lte_dispatched'
  ) THEN
    ALTER TABLE public.requisition_items
      ADD CONSTRAINT chk_requisition_items_received_plus_rejected_lte_dispatched
      CHECK (quantity_received + quantity_rejected <= quantity_dispatched);
  END IF;
END
$$;

-- ----------------------------------------------------------------------------
-- TRANSFER_ITEMS CONSTRAINTS
-- ----------------------------------------------------------------------------

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'chk_transfer_items_quantity_approved_nonnegative'
  ) THEN
    ALTER TABLE public.transfer_items
      ADD CONSTRAINT chk_transfer_items_quantity_approved_nonnegative
      CHECK (quantity_approved >= 0);
  END IF;
END
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'chk_transfer_items_quantity_dispatched_nonnegative'
  ) THEN
    ALTER TABLE public.transfer_items
      ADD CONSTRAINT chk_transfer_items_quantity_dispatched_nonnegative
      CHECK (quantity_dispatched >= 0);
  END IF;
END
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'chk_transfer_items_quantity_received_nonnegative'
  ) THEN
    ALTER TABLE public.transfer_items
      ADD CONSTRAINT chk_transfer_items_quantity_received_nonnegative
      CHECK (quantity_received >= 0);
  END IF;
END
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'chk_transfer_items_quantity_rejected_nonnegative'
  ) THEN
    ALTER TABLE public.transfer_items
      ADD CONSTRAINT chk_transfer_items_quantity_rejected_nonnegative
      CHECK (quantity_rejected >= 0);
  END IF;
END
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'chk_transfer_items_dispatched_lte_approved'
  ) THEN
    ALTER TABLE public.transfer_items
      ADD CONSTRAINT chk_transfer_items_dispatched_lte_approved
      CHECK (quantity_dispatched <= quantity_approved);
  END IF;
END
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'chk_transfer_items_received_lte_approved'
  ) THEN
    ALTER TABLE public.transfer_items
      ADD CONSTRAINT chk_transfer_items_received_lte_approved
      CHECK (quantity_received <= quantity_approved);
  END IF;
END
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'chk_transfer_items_rejected_lte_dispatched'
  ) THEN
    ALTER TABLE public.transfer_items
      ADD CONSTRAINT chk_transfer_items_rejected_lte_dispatched
      CHECK (quantity_rejected <= quantity_dispatched);
  END IF;
END
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'chk_transfer_items_received_plus_rejected_lte_dispatched'
  ) THEN
    ALTER TABLE public.transfer_items
      ADD CONSTRAINT chk_transfer_items_received_plus_rejected_lte_dispatched
      CHECK (quantity_received + quantity_rejected <= quantity_dispatched);
  END IF;
END
$$;
