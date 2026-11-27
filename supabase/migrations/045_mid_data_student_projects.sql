-- 045_mid_data_student_projects.sql
-- Create table and child tables with RLS policies for MID DATA -> Student Project section

CREATE TABLE IF NOT EXISTS public.mid_data_student_projects (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    task_id UUID NOT NULL,
    student_name TEXT NOT NULL,
    mobile_number TEXT NOT NULL,
    college_name TEXT NOT NULL,
    studying_year TEXT NOT NULL,
    location TEXT NOT NULL,
    project_domain TEXT NOT NULL,
    project_title TEXT NOT NULL,
    budget NUMERIC(12, 2) NOT NULL DEFAULT 0,
    created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_mid_data_student_projects_task_id
    ON public.mid_data_student_projects(task_id);
CREATE INDEX IF NOT EXISTS idx_mid_data_student_projects_created_at
    ON public.mid_data_student_projects(created_at DESC);

CREATE TABLE IF NOT EXISTS public.mid_data_student_project_payments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_project_id UUID NOT NULL REFERENCES public.mid_data_student_projects(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    date DATE NOT NULL,
    amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'Pending',
    payment_method TEXT DEFAULT NULL,
    payment_method_custom TEXT DEFAULT NULL,
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_mid_data_sp_payments_project_id
    ON public.mid_data_student_project_payments(student_project_id);

CREATE TABLE IF NOT EXISTS public.mid_data_student_project_documents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_project_id UUID NOT NULL REFERENCES public.mid_data_student_projects(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    file_type TEXT,
    file_size BIGINT,
    file_data TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_mid_data_sp_docs_project_id
    ON public.mid_data_student_project_documents(student_project_id);

CREATE TABLE IF NOT EXISTS public.mid_data_student_project_invoices (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_project_id UUID NOT NULL REFERENCES public.mid_data_student_projects(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    invoice_number TEXT,
    invoice_date DATE,
    amount NUMERIC(12, 2),
    file_type TEXT,
    file_size BIGINT,
    file_data TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_mid_data_sp_invoices_project_id
    ON public.mid_data_student_project_invoices(student_project_id);

CREATE TABLE IF NOT EXISTS public.mid_data_student_project_expenses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_project_id UUID NOT NULL REFERENCES public.mid_data_student_projects(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    category TEXT DEFAULT 'General',
    description TEXT,
    date DATE NOT NULL,
    amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
    receipt_name TEXT,
    receipt_url TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_mid_data_sp_expenses_project_id
    ON public.mid_data_student_project_expenses(student_project_id);

ALTER TABLE public.mid_data_student_projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mid_data_student_project_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mid_data_student_project_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mid_data_student_project_invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mid_data_student_project_expenses ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated users can view mid_data_student_projects" ON public.mid_data_student_projects;
CREATE POLICY "Authenticated users can view mid_data_student_projects"
    ON public.mid_data_student_projects FOR SELECT
    TO authenticated
    USING (true);

DROP POLICY IF EXISTS "Authenticated users can insert mid_data_student_projects" ON public.mid_data_student_projects;
CREATE POLICY "Authenticated users can insert mid_data_student_projects"
    ON public.mid_data_student_projects FOR INSERT
    TO authenticated
    WITH CHECK (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "Authenticated users can update mid_data_student_projects" ON public.mid_data_student_projects;
CREATE POLICY "Authenticated users can update mid_data_student_projects"
    ON public.mid_data_student_projects FOR UPDATE
    TO authenticated
    USING (public.is_admin(auth.uid()) OR created_by = auth.uid() OR created_by IS NULL)
    WITH CHECK (public.is_admin(auth.uid()) OR created_by = auth.uid() OR created_by IS NULL);

DROP POLICY IF EXISTS "Authenticated users can delete mid_data_student_projects" ON public.mid_data_student_projects;
CREATE POLICY "Authenticated users can delete mid_data_student_projects"
    ON public.mid_data_student_projects FOR DELETE
    TO authenticated
    USING (public.is_admin(auth.uid()) OR created_by = auth.uid() OR created_by IS NULL);

DROP POLICY IF EXISTS "Authenticated users can manage mid_data_sp_payments" ON public.mid_data_student_project_payments;
CREATE POLICY "Authenticated users can manage mid_data_sp_payments"
    ON public.mid_data_student_project_payments FOR ALL
    TO authenticated
    USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Authenticated users can manage mid_data_sp_documents" ON public.mid_data_student_project_documents;
CREATE POLICY "Authenticated users can manage mid_data_sp_documents"
    ON public.mid_data_student_project_documents FOR ALL
    TO authenticated
    USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Authenticated users can manage mid_data_sp_invoices" ON public.mid_data_student_project_invoices;
CREATE POLICY "Authenticated users can manage mid_data_sp_invoices"
    ON public.mid_data_student_project_invoices FOR ALL
    TO authenticated
    USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Authenticated users can manage mid_data_sp_expenses" ON public.mid_data_student_project_expenses;
CREATE POLICY "Authenticated users can manage mid_data_sp_expenses"
    ON public.mid_data_student_project_expenses FOR ALL
    TO authenticated
    USING (true) WITH CHECK (true);
