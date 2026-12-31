-- 066_mid_data_meta_project_and_finance.sql
-- Integrates Meta Project, Meta Invoices (project_type = 'meta'), and per-folder Meta Finance (Expenses + soft-delete guards)
-- cleanly without altering unrelated Project, Maintenance, Manual, or Finance tables.

-- 1. Add Meta Project & soft-delete guard columns on mid_data_meta_folders
ALTER TABLE public.mid_data_meta_folders
    ADD COLUMN IF NOT EXISTS meta_project TEXT NOT NULL DEFAULT '';

ALTER TABLE public.mid_data_meta_folders
    ADD COLUMN IF NOT EXISTS is_deleted BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE public.mid_data_meta_folders
    ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ DEFAULT NULL;

-- 2. Add soft-delete guard columns on mid_data_meta_entries
ALTER TABLE public.mid_data_meta_entries
    ADD COLUMN IF NOT EXISTS is_deleted BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE public.mid_data_meta_entries
    ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ DEFAULT NULL;

CREATE INDEX IF NOT EXISTS idx_mid_data_meta_folders_active
    ON public.mid_data_meta_folders(task_id, is_deleted, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_mid_data_meta_entries_active
    ON public.mid_data_meta_entries(folder_id, is_deleted, created_at DESC);

-- 3. Create mid_data_meta_expenses table linked directly to mid_data_meta_folders
CREATE TABLE IF NOT EXISTS public.mid_data_meta_expenses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    folder_id UUID NOT NULL REFERENCES public.mid_data_meta_folders(id) ON DELETE CASCADE,
    task_id UUID REFERENCES public.folders(id) ON DELETE SET NULL,
    description TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'Ad Spend',
    expense_date DATE NOT NULL DEFAULT CURRENT_DATE,
    amount NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (amount >= 0),
    payment_method TEXT DEFAULT NULL,
    notes TEXT DEFAULT NULL,
    is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
    created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_mid_data_meta_expenses_folder_id
    ON public.mid_data_meta_expenses(folder_id, is_deleted, expense_date DESC);

REVOKE ALL ON TABLE public.mid_data_meta_expenses FROM anon;
GRANT ALL ON TABLE public.mid_data_meta_expenses TO authenticated;

ALTER TABLE public.mid_data_meta_expenses ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated users can manage mid_data_meta_expenses" ON public.mid_data_meta_expenses;
CREATE POLICY "Authenticated users can manage mid_data_meta_expenses"
    ON public.mid_data_meta_expenses FOR ALL
    TO authenticated
    USING (
        auth.uid() IS NOT NULL
        AND (
            public.is_admin(auth.uid())
            OR task_id IS NULL
            OR EXISTS (
                SELECT 1
                FROM public.task_access ta
                WHERE ta.user_id = auth.uid()
                  AND ta.task_id = mid_data_meta_expenses.task_id
            )
            OR created_by = auth.uid()
        )
    )
    WITH CHECK (
        auth.uid() IS NOT NULL
        AND (
            public.is_admin(auth.uid())
            OR task_id IS NULL
            OR EXISTS (
                SELECT 1
                FROM public.task_access ta
                WHERE ta.user_id = auth.uid()
                  AND ta.task_id = mid_data_meta_expenses.task_id
            )
            OR created_by = auth.uid()
        )
    );

-- 4. Extend mid_data_invoices to support project_type = 'meta' and ON DELETE CASCADE meta_folder_id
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
    CHECK (project_type IN ('student_project', 'project', 'maintenance', 'manual', 'meta'));

ALTER TABLE public.mid_data_invoices
    ADD COLUMN IF NOT EXISTS meta_folder_id UUID REFERENCES public.mid_data_meta_folders(id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS idx_mid_data_invoices_meta_folder_id
    ON public.mid_data_invoices(meta_folder_id)
    WHERE meta_folder_id IS NOT NULL;
