-- 065_mid_data_manual_invoices.sql
-- Adds 'manual' to mid_data_invoices_project_type_check so MID DATA -> Admin -> Invoice
-- can permanently store Manual invoices independently of Project and Maintenance records.
-- Ensures unique invoice_number per task_id while preserving all existing records.

DO $$
DECLARE
    constraint_name TEXT;
BEGIN
    SELECT con.conname INTO constraint_name
    FROM pg_constraint con
    JOIN pg_class rel ON rel.oid = con.conrelid
    JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
    WHERE nsp.nspname = 'public'
      AND rel.relname = 'mid_data_invoices'
      AND con.contype = 'c'
      AND pg_get_constraintdef(con.oid) LIKE '%project_type%'
    LIMIT 1;

    IF constraint_name IS NOT NULL THEN
        EXECUTE format('ALTER TABLE public.mid_data_invoices DROP CONSTRAINT %I', constraint_name);
    END IF;
END $$;

ALTER TABLE public.mid_data_invoices
    ADD CONSTRAINT mid_data_invoices_project_type_check
    CHECK (project_type IN ('student_project', 'project', 'maintenance', 'manual'));

ALTER TABLE public.mid_data_invoices
    ADD COLUMN IF NOT EXISTS paid_amount NUMERIC(12, 2) DEFAULT NULL;

ALTER TABLE public.mid_data_invoices
    ADD COLUMN IF NOT EXISTS invoice_status TEXT DEFAULT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_mid_data_invoices_unique_task_number
    ON public.mid_data_invoices (task_id, LOWER(TRIM(invoice_number)));
