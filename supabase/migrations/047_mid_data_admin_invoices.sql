-- 047_mid_data_admin_invoices.sql
-- Create isolated invoice template and generated invoice tables for MID DATA -> Admin -> Invoice

CREATE TABLE IF NOT EXISTS public.mid_data_invoice_templates (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    task_id UUID NOT NULL UNIQUE,
    company_name TEXT NOT NULL DEFAULT '',
    company_logo TEXT DEFAULT NULL,
    company_address TEXT NOT NULL DEFAULT '',
    terms_and_conditions TEXT NOT NULL DEFAULT '',
    updated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_mid_data_invoice_templates_task_id
    ON public.mid_data_invoice_templates(task_id);

CREATE TABLE IF NOT EXISTS public.mid_data_invoices (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    task_id UUID NOT NULL,
    invoice_number TEXT NOT NULL,
    invoice_date DATE NOT NULL,
    project_type TEXT NOT NULL CHECK (project_type IN ('student_project', 'project')),
    project_id UUID NOT NULL,
    project_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
    item_name TEXT NOT NULL,
    amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
    payment_method TEXT NOT NULL,
    payment_method_custom TEXT DEFAULT NULL,
    template_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_mid_data_invoices_task_id
    ON public.mid_data_invoices(task_id);
CREATE INDEX IF NOT EXISTS idx_mid_data_invoices_created_at
    ON public.mid_data_invoices(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_mid_data_invoices_project_id
    ON public.mid_data_invoices(project_id);

ALTER TABLE public.mid_data_invoice_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mid_data_invoices ENABLE ROW LEVEL SECURITY;

GRANT ALL ON TABLE public.mid_data_invoice_templates TO authenticated;
GRANT ALL ON TABLE public.mid_data_invoices TO authenticated;

DROP POLICY IF EXISTS "Authenticated users can view mid_data_invoice_templates" ON public.mid_data_invoice_templates;
CREATE POLICY "Authenticated users can view mid_data_invoice_templates"
    ON public.mid_data_invoice_templates FOR SELECT
    TO authenticated
    USING (true);

DROP POLICY IF EXISTS "Authenticated users can upsert mid_data_invoice_templates" ON public.mid_data_invoice_templates;
CREATE POLICY "Authenticated users can upsert mid_data_invoice_templates"
    ON public.mid_data_invoice_templates FOR ALL
    TO authenticated
    USING (auth.uid() IS NOT NULL)
    WITH CHECK (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "Authenticated users can view mid_data_invoices" ON public.mid_data_invoices;
CREATE POLICY "Authenticated users can view mid_data_invoices"
    ON public.mid_data_invoices FOR SELECT
    TO authenticated
    USING (true);

DROP POLICY IF EXISTS "Authenticated users can manage mid_data_invoices" ON public.mid_data_invoices;
CREATE POLICY "Authenticated users can manage mid_data_invoices"
    ON public.mid_data_invoices FOR ALL
    TO authenticated
    USING (auth.uid() IS NOT NULL)
    WITH CHECK (auth.uid() IS NOT NULL);
