-- 046_restore_mid_finance_and_rls_policies.sql
-- Restore RLS policies on mid_finance_entries and downstream tables that depend on public.is_admin
-- (e.g. if combined_migration.sql ran DROP FUNCTION public.is_admin CASCADE).
-- Safe and idempotent to run in Supabase SQL Editor.

-- 1. Ensure is_admin exists without CASCADE dropping downstream policies
CREATE OR REPLACE FUNCTION public.is_admin(uid UUID DEFAULT auth.uid())
RETURNS BOOLEAN AS $$
DECLARE
    target_uid UUID := COALESCE(uid, auth.uid());
    u_email TEXT;
BEGIN
    IF target_uid IS NULL THEN
        RETURN FALSE;
    END IF;

    IF EXISTS (SELECT 1 FROM public.admin_users WHERE user_id = target_uid) THEN
        RETURN TRUE;
    END IF;

    SELECT email INTO u_email FROM auth.users WHERE id = target_uid;
    IF u_email IS NOT NULL AND LOWER(u_email) = 'admin@dm.com' THEN
        RETURN TRUE;
    END IF;

    IF EXISTS (
        SELECT 1 FROM public.profiles
        WHERE id = target_uid
          AND (LOWER(COALESCE(role, '')) = 'admin' OR LOWER(COALESCE(username, '')) = 'admin')
    ) THEN
        RETURN TRUE;
    END IF;

    RETURN FALSE;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE;

-- 2. Sync admin@dm.com / admin profiles into public.admin_users and ensure unlocked permissions
DO $$
DECLARE
    admin_uid UUID;
BEGIN
    SELECT id INTO admin_uid
    FROM auth.users
    WHERE LOWER(email) = 'admin@dm.com'
    LIMIT 1;

    IF admin_uid IS NOT NULL THEN
        INSERT INTO public.admin_users (user_id, role)
        VALUES (admin_uid, 'admin')
        ON CONFLICT (user_id) DO UPDATE SET role = 'admin';

        UPDATE public.user_permissions
        SET finance_entry_access = 'unlocked',
            tripolead_entry_access = 'unlocked',
            updated_at = NOW()
        WHERE user_id = admin_uid;
    END IF;
END $$;

-- 3. Restore admin_users RLS policies
ALTER TABLE public.admin_users ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins can view admin_users table." ON public.admin_users;
CREATE POLICY "Admins can view admin_users table."
    ON public.admin_users FOR SELECT
    TO authenticated
    USING (auth.uid() = user_id OR public.is_admin(auth.uid()));

DROP POLICY IF EXISTS "Admins can manage admin_users table." ON public.admin_users;
CREATE POLICY "Admins can manage admin_users table."
    ON public.admin_users FOR ALL
    TO authenticated
    USING (auth.uid() = user_id OR public.is_admin(auth.uid()))
    WITH CHECK (auth.uid() = user_id OR public.is_admin(auth.uid()));

-- 4. Restore mid_finance_entries grants and RLS policies (fixes HTTP 403 on INSERT/UPDATE/DELETE)
GRANT ALL ON TABLE public.mid_finance_entries TO authenticated;
ALTER TABLE public.mid_finance_entries ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated users can view mid finance entries" ON public.mid_finance_entries;
CREATE POLICY "Authenticated users can view mid finance entries"
    ON public.mid_finance_entries FOR SELECT
    TO authenticated
    USING (deleted_at IS NULL OR public.is_admin(auth.uid()));

DROP POLICY IF EXISTS "Allowed users can insert mid finance entries" ON public.mid_finance_entries;
CREATE POLICY "Allowed users can insert mid finance entries"
    ON public.mid_finance_entries FOR INSERT
    TO authenticated
    WITH CHECK (
        auth.uid() IS NOT NULL AND (
            public.is_admin(auth.uid())
            OR NOT EXISTS (
                SELECT 1 FROM public.user_permissions
                WHERE user_id = auth.uid() AND finance_entry_access = 'locked'
            )
        )
    );

DROP POLICY IF EXISTS "Allowed users can update mid finance entries" ON public.mid_finance_entries;
CREATE POLICY "Allowed users can update mid finance entries"
    ON public.mid_finance_entries FOR UPDATE
    TO authenticated
    USING (created_by IS NULL OR created_by = auth.uid() OR public.is_admin(auth.uid()))
    WITH CHECK (created_by IS NULL OR created_by = auth.uid() OR public.is_admin(auth.uid()));

DROP POLICY IF EXISTS "Allowed users can delete mid finance entries" ON public.mid_finance_entries;
CREATE POLICY "Allowed users can delete mid finance entries"
    ON public.mid_finance_entries FOR DELETE
    TO authenticated
    USING (created_by IS NULL OR created_by = auth.uid() OR public.is_admin(auth.uid()));

-- 5. Restore mid_finance_projects UPDATE/DELETE RLS policies if dropped by CASCADE
ALTER TABLE public.mid_finance_projects ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated users can update mid_finance_projects" ON public.mid_finance_projects;
CREATE POLICY "Authenticated users can update mid_finance_projects"
    ON public.mid_finance_projects FOR UPDATE
    TO authenticated
    USING (public.is_admin(auth.uid()) OR created_by = auth.uid() OR created_by IS NULL)
    WITH CHECK (public.is_admin(auth.uid()) OR created_by = auth.uid() OR created_by IS NULL);

DROP POLICY IF EXISTS "Authenticated users can delete mid_finance_projects" ON public.mid_finance_projects;
CREATE POLICY "Authenticated users can delete mid_finance_projects"
    ON public.mid_finance_projects FOR DELETE
    TO authenticated
    USING (public.is_admin(auth.uid()) OR created_by = auth.uid() OR created_by IS NULL);

-- 6. Restore project_lead_entries grants and RLS policies if dropped by CASCADE
GRANT ALL ON TABLE public.project_lead_entries TO authenticated;
ALTER TABLE public.project_lead_entries ENABLE ROW LEVEL SECURITY;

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

-- 7. Restore mid_data_student_projects UPDATE/DELETE RLS policies if dropped by CASCADE
ALTER TABLE public.mid_data_student_projects ENABLE ROW LEVEL SECURITY;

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

-- 8. Restore folders, files, finance_entries, and storage.objects policies if dropped by CASCADE
DROP POLICY IF EXISTS "Admins can view all folders." ON public.folders;
CREATE POLICY "Admins can view all folders."
    ON public.folders FOR SELECT
    USING (public.is_admin(auth.uid()) OR auth.uid() = owner_id);

DROP POLICY IF EXISTS "Admins can manage all folders." ON public.folders;
CREATE POLICY "Admins can manage all folders."
    ON public.folders FOR ALL
    USING (public.is_admin(auth.uid()) OR auth.uid() = owner_id)
    WITH CHECK (public.is_admin(auth.uid()) OR auth.uid() = owner_id);

DROP POLICY IF EXISTS "Users can view assigned folders or admin view all" ON public.folders;
CREATE POLICY "Users can view assigned folders or admin view all"
    ON public.folders FOR SELECT
    USING (
        public.is_admin(auth.uid())
        OR auth.uid() = owner_id
        OR EXISTS (SELECT 1 FROM public.task_access ta WHERE ta.task_id = id AND ta.user_id = auth.uid())
    );

DROP POLICY IF EXISTS "Users can update own files" ON public.files;
CREATE POLICY "Users can update own files"
    ON public.files FOR UPDATE
    TO authenticated
    USING (auth.uid() = owner_id OR public.is_admin(auth.uid()));

DROP POLICY IF EXISTS "Users can delete own files" ON public.files;
CREATE POLICY "Users can delete own files"
    ON public.files FOR DELETE
    TO authenticated
    USING (auth.uid() = owner_id OR public.is_admin(auth.uid()));

ALTER TABLE IF EXISTS public.finance_entries ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allowed users can insert finance entries" ON public.finance_entries;
CREATE POLICY "Allowed users can insert finance entries"
    ON public.finance_entries FOR INSERT
    TO authenticated
    WITH CHECK (
        public.is_admin(auth.uid()) OR (
            NOT EXISTS (
                SELECT 1 FROM public.user_permissions
                WHERE user_id = auth.uid() AND finance_entry_access = 'locked'
            )
        )
    );

DROP POLICY IF EXISTS "Allowed users can update finance entries" ON public.finance_entries;
CREATE POLICY "Allowed users can update finance entries"
    ON public.finance_entries FOR UPDATE
    TO authenticated
    USING (created_by IS NULL OR created_by = auth.uid() OR public.is_admin(auth.uid()))
    WITH CHECK (created_by IS NULL OR created_by = auth.uid() OR public.is_admin(auth.uid()));

DROP POLICY IF EXISTS "Allowed users can delete finance entries" ON public.finance_entries;
CREATE POLICY "Allowed users can delete finance entries"
    ON public.finance_entries FOR DELETE
    TO authenticated
    USING (created_by IS NULL OR created_by = auth.uid() OR public.is_admin(auth.uid()));

DROP POLICY IF EXISTS "Allow authenticated users to upload to their path." ON storage.objects;
CREATE POLICY "Allow authenticated users to upload to their path."
    ON storage.objects FOR INSERT
    TO authenticated
    WITH CHECK (
        bucket_id = 'files'
        AND (storage.foldername(name))[1] = 'users'
        AND (storage.foldername(name))[2] = auth.uid()::text
    );

DROP POLICY IF EXISTS "Allow users to read their own files." ON storage.objects;
CREATE POLICY "Allow users to read their own files."
    ON storage.objects FOR SELECT
    TO authenticated
    USING (
        bucket_id = 'files'
        AND (
            public.is_admin(auth.uid())
            OR ((storage.foldername(name))[1] = 'users' AND (storage.foldername(name))[2] = auth.uid()::text)
        )
    );

DROP POLICY IF EXISTS "Allow authenticated users to upload to dm-files." ON storage.objects;
CREATE POLICY "Allow authenticated users to upload to dm-files."
    ON storage.objects FOR INSERT
    TO authenticated
    WITH CHECK (
        bucket_id = 'dm-files'
        AND (storage.foldername(name))[1] = 'users'
        AND (storage.foldername(name))[2] = auth.uid()::text
    );

DROP POLICY IF EXISTS "Allow users to read their dm-files." ON storage.objects;
CREATE POLICY "Allow users to read their dm-files."
    ON storage.objects FOR SELECT
    TO authenticated
    USING (
        bucket_id = 'dm-files'
        AND (
            public.is_admin(auth.uid())
            OR ((storage.foldername(name))[1] = 'users' AND (storage.foldername(name))[2] = auth.uid()::text)
        )
    );
