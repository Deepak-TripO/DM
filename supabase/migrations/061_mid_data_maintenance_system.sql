-- 061_mid_data_maintenance_system.sql
-- Full Maintenance Management System inside MID DATA -> Project -> Maintenance:
--   1. maintenance_projects
--   2. maintenance_documents (+ private 'maintenance-documents' storage bucket)
--   3. maintenance_expenses
--   4. maintenance_bugs
--   5. Extend existing public.mid_data_invoices to support project_type = 'maintenance',
--      optional maintenance_id FK, paid_amount, and invoice_status without duplicating tables.

-- 1. maintenance_projects
CREATE TABLE IF NOT EXISTS public.maintenance_projects (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    task_id UUID REFERENCES public.folders(id) ON DELETE SET NULL,
    company_id UUID NOT NULL,
    original_project_id UUID NOT NULL REFERENCES public.mid_finance_projects(id) ON DELETE CASCADE,
    maintenance_code TEXT NOT NULL UNIQUE,
    maintenance_name TEXT NOT NULL,
    company_name TEXT NOT NULL,
    project_name TEXT NOT NULL,
    start_date DATE NOT NULL,
    end_date DATE NOT NULL CHECK (end_date >= start_date),
    created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_maintenance_projects_task_id
    ON public.maintenance_projects(task_id);
CREATE INDEX IF NOT EXISTS idx_maintenance_projects_original_project_id
    ON public.maintenance_projects(original_project_id);
CREATE INDEX IF NOT EXISTS idx_maintenance_projects_created_at
    ON public.maintenance_projects(created_at DESC);

REVOKE ALL ON TABLE public.maintenance_projects FROM anon;
GRANT USAGE ON SCHEMA public TO authenticated;
GRANT ALL ON TABLE public.maintenance_projects TO authenticated;

ALTER TABLE public.maintenance_projects ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated users can manage maintenance_projects" ON public.maintenance_projects;
CREATE POLICY "Authenticated users can manage maintenance_projects"
    ON public.maintenance_projects FOR ALL
    TO authenticated
    USING (auth.uid() IS NOT NULL)
    WITH CHECK (auth.uid() IS NOT NULL);

-- 2. maintenance_documents
CREATE TABLE IF NOT EXISTS public.maintenance_documents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    maintenance_id UUID NOT NULL REFERENCES public.maintenance_projects(id) ON DELETE CASCADE,
    document_name TEXT NOT NULL,
    storage_path TEXT NOT NULL UNIQUE,
    file_type TEXT NOT NULL DEFAULT '',
    file_size BIGINT NOT NULL DEFAULT 0 CHECK (file_size >= 0),
    uploaded_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_maintenance_documents_maintenance_id
    ON public.maintenance_documents(maintenance_id, uploaded_at DESC);

REVOKE ALL ON TABLE public.maintenance_documents FROM anon;
GRANT ALL ON TABLE public.maintenance_documents TO authenticated;

ALTER TABLE public.maintenance_documents ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated users can manage maintenance_documents" ON public.maintenance_documents;
CREATE POLICY "Authenticated users can manage maintenance_documents"
    ON public.maintenance_documents FOR ALL
    TO authenticated
    USING (auth.uid() IS NOT NULL)
    WITH CHECK (auth.uid() IS NOT NULL);

-- 3. maintenance_expenses
CREATE TABLE IF NOT EXISTS public.maintenance_expenses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    maintenance_id UUID NOT NULL REFERENCES public.maintenance_projects(id) ON DELETE CASCADE,
    description TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'General',
    expense_date DATE NOT NULL DEFAULT CURRENT_DATE,
    amount NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (amount >= 0),
    payment_method TEXT DEFAULT NULL,
    notes TEXT DEFAULT NULL,
    created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_maintenance_expenses_maintenance_id
    ON public.maintenance_expenses(maintenance_id, expense_date DESC);

REVOKE ALL ON TABLE public.maintenance_expenses FROM anon;
GRANT ALL ON TABLE public.maintenance_expenses TO authenticated;

ALTER TABLE public.maintenance_expenses ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated users can manage maintenance_expenses" ON public.maintenance_expenses;
CREATE POLICY "Authenticated users can manage maintenance_expenses"
    ON public.maintenance_expenses FOR ALL
    TO authenticated
    USING (auth.uid() IS NOT NULL)
    WITH CHECK (auth.uid() IS NOT NULL);

-- 4. maintenance_bugs
CREATE TABLE IF NOT EXISTS public.maintenance_bugs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    maintenance_id UUID NOT NULL REFERENCES public.maintenance_projects(id) ON DELETE CASCADE,
    bug_title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_maintenance_bugs_maintenance_id
    ON public.maintenance_bugs(maintenance_id, created_at DESC);

REVOKE ALL ON TABLE public.maintenance_bugs FROM anon;
GRANT ALL ON TABLE public.maintenance_bugs TO authenticated;

ALTER TABLE public.maintenance_bugs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated users can manage maintenance_bugs" ON public.maintenance_bugs;
CREATE POLICY "Authenticated users can manage maintenance_bugs"
    ON public.maintenance_bugs FOR ALL
    TO authenticated
    USING (auth.uid() IS NOT NULL)
    WITH CHECK (auth.uid() IS NOT NULL);

-- 5. Extend existing public.mid_data_invoices (reuses same invoice table)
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
    CHECK (project_type IN ('student_project', 'project', 'maintenance'));

ALTER TABLE public.mid_data_invoices
    ADD COLUMN IF NOT EXISTS maintenance_id UUID REFERENCES public.maintenance_projects(id) ON DELETE SET NULL;

ALTER TABLE public.mid_data_invoices
    ADD COLUMN IF NOT EXISTS paid_amount NUMERIC(12, 2) DEFAULT NULL;

ALTER TABLE public.mid_data_invoices
    ADD COLUMN IF NOT EXISTS invoice_status TEXT DEFAULT NULL;

CREATE INDEX IF NOT EXISTS idx_mid_data_invoices_maintenance_id
    ON public.mid_data_invoices(maintenance_id)
    WHERE maintenance_id IS NOT NULL;

-- 6. Private Storage Bucket for Maintenance Documents (up to 50 MB)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
    'maintenance-documents',
    'maintenance-documents',
    false,
    52428800,
    ARRAY[
        'application/pdf',
        'image/jpeg',
        'image/jpg',
        'image/png',
        'image/webp',
        'image/svg+xml',
        'text/plain',
        'text/csv',
        'application/msword',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'application/vnd.ms-excel',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'application/zip',
        'application/octet-stream'
    ]
)
ON CONFLICT (id) DO UPDATE
SET public = EXCLUDED.public,
    file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "Authenticated users can manage maintenance-documents" ON storage.objects;
CREATE POLICY "Authenticated users can manage maintenance-documents"
    ON storage.objects FOR ALL
    TO authenticated
    USING (bucket_id = 'maintenance-documents' AND auth.uid() IS NOT NULL)
    WITH CHECK (bucket_id = 'maintenance-documents' AND auth.uid() IS NOT NULL);
