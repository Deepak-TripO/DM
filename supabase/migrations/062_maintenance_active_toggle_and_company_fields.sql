-- 062_maintenance_active_toggle_and_company_fields.sql
-- Adds independent Active/Inactive status toggle and stored company snapshot columns
-- (address, mobile_number, company_logo) to public.maintenance_projects.
-- Preserves all existing maintenance records, invoices, expenses, documents, and bugs.

ALTER TABLE public.maintenance_projects
    ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE;

ALTER TABLE public.maintenance_projects
    ADD COLUMN IF NOT EXISTS address TEXT DEFAULT NULL;

ALTER TABLE public.maintenance_projects
    ADD COLUMN IF NOT EXISTS mobile_number TEXT DEFAULT NULL;

ALTER TABLE public.maintenance_projects
    ADD COLUMN IF NOT EXISTS company_logo TEXT DEFAULT NULL;

CREATE INDEX IF NOT EXISTS idx_maintenance_projects_is_active
    ON public.maintenance_projects(is_active);

-- Safely backfill company_logo for existing maintenance records from mid_finance_projects
-- (address and mobile_number are stored in app settings rather than as columns on mid_finance_projects)
UPDATE public.maintenance_projects mp
SET company_logo = COALESCE(mp.company_logo, p.company_logo)
FROM public.mid_finance_projects p
WHERE mp.original_project_id = p.id
  AND mp.company_logo IS NULL
  AND p.company_logo IS NOT NULL;
