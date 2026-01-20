-- Phase 0 + Phase 1: Role alignment and manager read-only RLS

-- Extend role enum (keep legacy 'user' for compatibility)
ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'super_admin';
ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'pharmacy_manager';
ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'pharmacy_technician';
ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'department_technician';


-- Central warehouse marker
ALTER TABLE public.departments
ADD COLUMN IF NOT EXISTS is_central_warehouse BOOLEAN NOT NULL DEFAULT false;

-- Helper functions for department checks
CREATE OR REPLACE FUNCTION public.is_user_in_department(_user_id UUID, _department_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.user_departments ud
        WHERE ud.user_id = _user_id
          AND ud.department_id = _department_id
    )
$$;

CREATE OR REPLACE FUNCTION public.is_central_department(_department_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.departments d
        WHERE d.id = _department_id
          AND d.is_central_warehouse = true
    )
$$;

-- NOTE: policies that reference new enum values are applied in a later migration
