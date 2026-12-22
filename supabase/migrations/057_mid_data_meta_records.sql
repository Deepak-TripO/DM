-- 057_mid_data_meta_records.sql
-- Company-wise Meta Ads management records inside MID DATA -> Maintenance -> Meta.
-- Strictly links to existing public.mid_finance_projects(id) via project_id (no duplicate companies).

CREATE TABLE IF NOT EXISTS public.mid_data_meta_records (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    task_id UUID REFERENCES public.folders(id) ON DELETE SET NULL,
    project_id UUID NOT NULL REFERENCES public.mid_finance_projects(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    ad_account_name TEXT NOT NULL DEFAULT '',
    ad_account_id TEXT NOT NULL DEFAULT '',
    monthly_budget NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
    status TEXT NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'Paused', 'Pending', 'Completed')),
    start_date DATE DEFAULT NULL,
    notes TEXT NOT NULL DEFAULT '',
    created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_mid_data_meta_records_project_id
    ON public.mid_data_meta_records(project_id);

CREATE INDEX IF NOT EXISTS idx_mid_data_meta_records_task_id
    ON public.mid_data_meta_records(task_id);

CREATE INDEX IF NOT EXISTS idx_mid_data_meta_records_project_created
    ON public.mid_data_meta_records(project_id, created_at DESC);

REVOKE ALL ON TABLE public.mid_data_meta_records FROM anon;
GRANT ALL ON TABLE public.mid_data_meta_records TO authenticated;

ALTER TABLE public.mid_data_meta_records ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authorized users can view mid_data_meta_records" ON public.mid_data_meta_records;
CREATE POLICY "Authorized users can view mid_data_meta_records"
    ON public.mid_data_meta_records FOR SELECT
    TO authenticated
    USING (
        auth.uid() IS NOT NULL
        AND (
            public.is_admin(auth.uid())
            OR (
                task_id IS NOT NULL
                AND EXISTS (
                    SELECT 1
                    FROM public.task_access ta
                    WHERE ta.user_id = auth.uid()
                      AND ta.task_id = mid_data_meta_records.task_id
                )
            )
        )
    );

DROP POLICY IF EXISTS "Authorized users can insert mid_data_meta_records" ON public.mid_data_meta_records;
CREATE POLICY "Authorized users can insert mid_data_meta_records"
    ON public.mid_data_meta_records FOR INSERT
    TO authenticated
    WITH CHECK (
        auth.uid() IS NOT NULL
        AND (
            public.is_admin(auth.uid())
            OR (
                task_id IS NOT NULL
                AND EXISTS (
                    SELECT 1
                    FROM public.task_access ta
                    WHERE ta.user_id = auth.uid()
                      AND ta.task_id = mid_data_meta_records.task_id
                )
            )
        )
    );

DROP POLICY IF EXISTS "Authorized users can update mid_data_meta_records" ON public.mid_data_meta_records;
CREATE POLICY "Authorized users can update mid_data_meta_records"
    ON public.mid_data_meta_records FOR UPDATE
    TO authenticated
    USING (
        auth.uid() IS NOT NULL
        AND (
            public.is_admin(auth.uid())
            OR (
                task_id IS NOT NULL
                AND EXISTS (
                    SELECT 1
                    FROM public.task_access ta
                    WHERE ta.user_id = auth.uid()
                      AND ta.task_id = mid_data_meta_records.task_id
                )
            )
        )
    )
    WITH CHECK (
        auth.uid() IS NOT NULL
        AND (
            public.is_admin(auth.uid())
            OR (
                task_id IS NOT NULL
                AND EXISTS (
                    SELECT 1
                    FROM public.task_access ta
                    WHERE ta.user_id = auth.uid()
                      AND ta.task_id = mid_data_meta_records.task_id
                )
            )
        )
    );

DROP POLICY IF EXISTS "Authorized users can delete mid_data_meta_records" ON public.mid_data_meta_records;
CREATE POLICY "Authorized users can delete mid_data_meta_records"
    ON public.mid_data_meta_records FOR DELETE
    TO authenticated
    USING (
        auth.uid() IS NOT NULL
        AND (
            public.is_admin(auth.uid())
            OR (
                task_id IS NOT NULL
                AND EXISTS (
                    SELECT 1
                    FROM public.task_access ta
                    WHERE ta.user_id = auth.uid()
                      AND ta.task_id = mid_data_meta_records.task_id
                )
            )
        )
    );
