-- 063_maintenance_amount.sql
-- Adds mandatory/stored base Maintenance Amount column to public.maintenance_projects.
-- Preserves all existing maintenance records, invoices, expenses, documents, and bugs.

ALTER TABLE public.maintenance_projects
    ADD COLUMN IF NOT EXISTS maintenance_amount NUMERIC(12,2) NOT NULL DEFAULT 0.00;
