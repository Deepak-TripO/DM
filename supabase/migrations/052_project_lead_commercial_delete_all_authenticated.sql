-- 052_project_lead_commercial_delete_all_authenticated.sql
-- Fix HTTP 403 / "new row violates row-level security policy for table project_lead_entries"
-- Enables Project Lead -> Commercial deletion (soft-delete PATCH + hard DELETE) for ALL authenticated accounts (`auth.uid() IS NOT NULL`)
-- while keeping unauthenticated (`anon`) requests blocked and preserving Student section permissions.

REVOKE ALL ON TABLE public.project_lead_entries FROM anon;
GRANT USAGE ON SCHEMA public TO authenticated;
GRANT ALL ON TABLE public.project_lead_entries TO authenticated;
GRANT SELECT ON TABLE public.task_access TO authenticated;
GRANT SELECT ON TABLE public.folders TO authenticated;

ALTER TABLE public.project_lead_entries ENABLE ROW LEVEL SECURITY;

-- 1. Drop ALL non-internal triggers and ALL existing policies on public.project_lead_entries
DO $$
DECLARE
    trg RECORD;
    pol RECORD;
BEGIN
    FOR trg IN
        SELECT tgname
        FROM pg_trigger
        WHERE tgrelid = 'public.project_lead_entries'::regclass
          AND NOT tgisinternal
    LOOP
        EXECUTE format('DROP TRIGGER IF EXISTS %I ON public.project_lead_entries', trg.tgname);
    END LOOP;

    FOR pol IN
        SELECT policyname
        FROM pg_policies
        WHERE schemaname = 'public'
          AND tablename = 'project_lead_entries'
    LOOP
        EXECUTE format('DROP POLICY IF EXISTS %I ON public.project_lead_entries', pol.policyname);
    END LOOP;
END $$;

DROP FUNCTION IF EXISTS public.enforce_commercial_project_lead_delete_permission();
DROP FUNCTION IF EXISTS public.can_delete_commercial_project_lead(UUID);
DROP FUNCTION IF EXISTS public.is_commercial_project_lead_row(TEXT, TEXT);

-- 2. Commercial row marker helper
CREATE OR REPLACE FUNCTION public.is_commercial_project_lead_row(
    row_area TEXT,
    row_short_notes TEXT
)
RETURNS BOOLEAN AS $$
BEGIN
    RETURN (
        row_area = '__COMMERCIAL__'
        OR COALESCE(row_short_notes, '') LIKE '__COMMERCIAL_JSON__:%'
    );
END;
$$ LANGUAGE plpgsql IMMUTABLE;

GRANT EXECUTE ON FUNCTION public.is_commercial_project_lead_row(TEXT, TEXT) TO authenticated;

-- 3. Authenticated Commercial delete check helper (`auth.uid() IS NOT NULL`)
CREATE OR REPLACE FUNCTION public.can_delete_commercial_project_lead(uid UUID DEFAULT auth.uid())
RETURNS BOOLEAN AS $$
BEGIN
    RETURN COALESCE(uid, auth.uid()) IS NOT NULL;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE SET search_path = public, auth;

GRANT EXECUTE ON FUNCTION public.can_delete_commercial_project_lead(UUID) TO authenticated;

-- 4. Recreate clean RLS policies on public.project_lead_entries
CREATE POLICY "Users can select project_lead_entries"
    ON public.project_lead_entries FOR SELECT
    TO authenticated
    USING (
        auth.uid() IS NOT NULL AND deleted_at IS NULL AND (
            public.is_commercial_project_lead_row(
                project_lead_entries.area,
                project_lead_entries.short_notes
            )
            OR public.is_admin(auth.uid())
            OR created_by = auth.uid()
            OR EXISTS (
                SELECT 1 FROM public.task_access ta
                WHERE ta.task_id = project_lead_entries.task_id
                  AND ta.user_id = auth.uid()
            )
        )
    );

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
            OR EXISTS (
                SELECT 1
                FROM public.task_access ta
                JOIN public.folders uf ON uf.id = ta.task_id
                JOIN public.folders tf ON tf.id = project_lead_entries.task_id
                WHERE ta.user_id = auth.uid()
                  AND uf.deleted_at IS NULL
                  AND tf.deleted_at IS NULL
                  AND REPLACE(LOWER(TRIM(uf.name)), ' ', '') LIKE '%projectlead%'
                  AND REPLACE(LOWER(TRIM(tf.name)), ' ', '') LIKE '%projectlead%'
            )
        )
    );

-- Allows ANY authenticated user (`auth.uid() IS NOT NULL`) to update / soft-delete Commercial rows;
-- preserves existing rules for Student rows.
CREATE POLICY "Users can update project_lead_entries"
    ON public.project_lead_entries FOR UPDATE
    TO authenticated
    USING (
        auth.uid() IS NOT NULL AND (
            public.is_commercial_project_lead_row(
                project_lead_entries.area,
                project_lead_entries.short_notes
            )
            OR public.is_admin(auth.uid())
            OR created_by = auth.uid()
            OR EXISTS (
                SELECT 1 FROM public.task_access ta
                WHERE ta.task_id = project_lead_entries.task_id
                  AND ta.user_id = auth.uid()
            )
        )
    )
    WITH CHECK (
        auth.uid() IS NOT NULL AND (
            public.is_commercial_project_lead_row(
                project_lead_entries.area,
                project_lead_entries.short_notes
            )
            OR public.is_admin(auth.uid())
            OR created_by = auth.uid()
            OR EXISTS (
                SELECT 1 FROM public.task_access ta
                WHERE ta.task_id = project_lead_entries.task_id
                  AND ta.user_id = auth.uid()
            )
        )
    );

-- Allows ANY authenticated user (`auth.uid() IS NOT NULL`) to delete Commercial rows;
-- preserves existing rules for Student rows.
CREATE POLICY "Users can delete project_lead_entries"
    ON public.project_lead_entries FOR DELETE
    TO authenticated
    USING (
        auth.uid() IS NOT NULL AND (
            public.is_commercial_project_lead_row(
                project_lead_entries.area,
                project_lead_entries.short_notes
            )
            OR public.is_admin(auth.uid())
            OR created_by = auth.uid()
            OR EXISTS (
                SELECT 1 FROM public.task_access ta
                WHERE ta.task_id = project_lead_entries.task_id
                  AND ta.user_id = auth.uid()
            )
        )
    );
