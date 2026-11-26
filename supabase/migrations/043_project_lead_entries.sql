-- 043_project_lead_entries.sql
-- Create project_lead_entries table and RLS policies for Project Lead task

CREATE TABLE IF NOT EXISTS public.project_lead_entries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    task_id UUID NOT NULL,
    name TEXT NOT NULL,
    mobile_number TEXT DEFAULT NULL,
    college_name TEXT DEFAULT NULL,
    year TEXT DEFAULT NULL,
    company_name TEXT DEFAULT NULL,
    district TEXT DEFAULT NULL,
    area TEXT DEFAULT NULL,
    location_link TEXT DEFAULT NULL,
    status TEXT DEFAULT 'Pending',
    approach_date DATE DEFAULT NULL,
    short_notes TEXT DEFAULT NULL,
    created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    deleted_at TIMESTAMPTZ DEFAULT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.project_lead_entries ADD COLUMN IF NOT EXISTS college_name TEXT DEFAULT NULL;
ALTER TABLE public.project_lead_entries ADD COLUMN IF NOT EXISTS year TEXT DEFAULT NULL;

CREATE INDEX IF NOT EXISTS idx_project_lead_entries_task_id ON public.project_lead_entries(task_id);
CREATE INDEX IF NOT EXISTS idx_project_lead_entries_deleted_at ON public.project_lead_entries(deleted_at);
CREATE INDEX IF NOT EXISTS idx_project_lead_entries_status ON public.project_lead_entries(status);

ALTER TABLE public.project_lead_entries ENABLE ROW LEVEL SECURITY;

-- 1. SELECT Policy: Admins or users assigned to this task (or creator) can view active entries
DROP POLICY IF EXISTS "Users can select project_lead_entries" ON public.project_lead_entries;
CREATE POLICY "Users can select project_lead_entries"
    ON public.project_lead_entries FOR SELECT
    TO authenticated
    USING (
        deleted_at IS NULL AND (
            public.is_admin(auth.uid())
            OR created_by = auth.uid()
            OR EXISTS (
                SELECT 1 FROM public.task_access ta
                WHERE ta.task_id = project_lead_entries.task_id
                  AND ta.user_id = auth.uid()
            )
        )
    );

-- 2. INSERT Policy: Admins or users assigned to this task can insert entries
DROP POLICY IF EXISTS "Users can insert project_lead_entries" ON public.project_lead_entries;
CREATE POLICY "Users can insert project_lead_entries"
    ON public.project_lead_entries FOR INSERT
    TO authenticated
    WITH CHECK (
        auth.uid() IS NOT NULL AND (
            public.is_admin(auth.uid())
            OR EXISTS (
                SELECT 1 FROM public.task_access ta
                WHERE ta.task_id = project_lead_entries.task_id
                  AND ta.user_id = auth.uid()
            )
        )
    );

-- 3. UPDATE Policy: Admins or users assigned to this task (or creator) can update entries
DROP POLICY IF EXISTS "Users can update project_lead_entries" ON public.project_lead_entries;
CREATE POLICY "Users can update project_lead_entries"
    ON public.project_lead_entries FOR UPDATE
    TO authenticated
    USING (
        public.is_admin(auth.uid())
        OR created_by = auth.uid()
        OR EXISTS (
            SELECT 1 FROM public.task_access ta
            WHERE ta.task_id = project_lead_entries.task_id
              AND ta.user_id = auth.uid()
        )
    )
    WITH CHECK (
        public.is_admin(auth.uid())
        OR created_by = auth.uid()
        OR EXISTS (
            SELECT 1 FROM public.task_access ta
            WHERE ta.task_id = project_lead_entries.task_id
              AND ta.user_id = auth.uid()
        )
    );

-- 4. DELETE Policy: Admins or users assigned to this task (or creator) can delete entries
DROP POLICY IF EXISTS "Users can delete project_lead_entries" ON public.project_lead_entries;
CREATE POLICY "Users can delete project_lead_entries"
    ON public.project_lead_entries FOR DELETE
    TO authenticated
    USING (
        public.is_admin(auth.uid())
        OR created_by = auth.uid()
        OR EXISTS (
            SELECT 1 FROM public.task_access ta
            WHERE ta.task_id = project_lead_entries.task_id
              AND ta.user_id = auth.uid()
        )
    );
