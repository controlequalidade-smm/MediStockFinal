-- ============================================================================
-- Phase 15 (slice 1): additive notifications schema improvements
-- Scope: columns + minimal indexes only (no RLS/policy changes)
-- Idempotent and safe to run multiple times
-- ============================================================================

-- New optional entity linkage fields
ALTER TABLE public.notifications
  ADD COLUMN IF NOT EXISTS entity_type text;

ALTER TABLE public.notifications
  ADD COLUMN IF NOT EXISTS entity_id uuid;

-- Priority for ordering/routing (minimal default)
ALTER TABLE public.notifications
  ADD COLUMN IF NOT EXISTS priority text NOT NULL DEFAULT 'medium';

-- Resolution marker for active vs resolved filtering
ALTER TABLE public.notifications
  ADD COLUMN IF NOT EXISTS resolved_at timestamptz;

-- Flexible event payload extension
ALTER TABLE public.notifications
  ADD COLUMN IF NOT EXISTS metadata jsonb;

-- Optional deduplication key
ALTER TABLE public.notifications
  ADD COLUMN IF NOT EXISTS fingerprint text;

-- Minimal indexes requested
CREATE INDEX IF NOT EXISTS idx_notifications_fingerprint
  ON public.notifications (fingerprint);

CREATE INDEX IF NOT EXISTS idx_notifications_entity
  ON public.notifications (entity_type, entity_id);

CREATE INDEX IF NOT EXISTS idx_notifications_resolved_at
  ON public.notifications (resolved_at);
