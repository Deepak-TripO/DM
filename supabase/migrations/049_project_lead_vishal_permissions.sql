-- 049_project_lead_vishal_permissions.sql
-- Grant vishal@gmail.com non-admin access and entry-creation permissions ONLY for Project Lead and TripO Lead,
-- revoke any other task access (including Freelance Lead, Finance, MID DATA, MID Finance, Proof),
-- and ensure RLS enforces task_access strictly for all users without affecting other users.

DO $$
DECLARE
    target_uid UUID;
    allowed_task_ids UUID[];
    tid UUID;
BEGIN
    SELECT id INTO target_uid
    FROM auth.users
    WHERE LOWER(email) = 'vishal@gmail.com'
    LIMIT 1;

    IF target_uid IS NOT NULL THEN
        -- 1. Ensure standard non-admin approved user profile
        INSERT INTO public.profiles (id, full_name, username, role, approval_status, is_disabled)
        VALUES (target_uid, 'Vishal', 'vishal', 'user', 'approved', false)
        ON CONFLICT (id) DO UPDATE
        SET role = 'user',
            approval_status = 'approved',
            is_disabled = false,
            updated_at = NOW();

        -- Never grant Admin or Owner privileges
        DELETE FROM public.admin_users WHERE user_id = target_uid;

        -- 2. Ensure TripO Lead entry creation is unlocked for vishal@gmail.com
        INSERT INTO public.user_permissions (user_id, tripolead_entry_access)
        VALUES (target_uid, 'unlocked')
        ON CONFLICT (user_id) DO UPDATE
        SET tripolead_entry_access = 'unlocked',
            updated_at = NOW();

        -- 3. Resolve root Project Lead and TripO Lead task IDs
        SELECT COALESCE(ARRAY_AGG(id), ARRAY[]::UUID[])
        INTO allowed_task_ids
        FROM public.folders
        WHERE parent_id IS NULL
          AND deleted_at IS NULL
          AND (
              REPLACE(LOWER(TRIM(name)), ' ', '') LIKE '%projectlead%'
              OR REPLACE(LOWER(TRIM(name)), ' ', '') LIKE '%tripo%'
          );

        -- Remove task access to all other tasks (Finance, MID DATA, MID Finance, Freelance Lead, Proof, etc.)
        DELETE FROM public.task_access
        WHERE user_id = target_uid
          AND NOT (task_id = ANY(allowed_task_ids));

        -- Grant task_access for Project Lead and TripO Lead
        FOREACH tid IN ARRAY allowed_task_ids LOOP
            INSERT INTO public.task_access (task_id, user_id)
            VALUES (tid, target_uid)
            ON CONFLICT (task_id, user_id) DO NOTHING;
        END LOOP;
    END IF;
END $$;

-- 4. Enforce task_access-scoped RLS on public.tripolead_entries (prevent direct API bypass)
ALTER TABLE IF EXISTS public.tripolead_entries ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated users can manage tripolead entries." ON public.tripolead_entries;
DROP POLICY IF EXISTS "Authenticated users can select tripolead entries." ON public.tripolead_entries;
DROP POLICY IF EXISTS "Users can view tripolead entries" ON public.tripolead_entries;
DROP POLICY IF EXISTS "Authorized users can view tripolead entries" ON public.tripolead_entries;

CREATE POLICY "Authorized users can view tripolead entries"
    ON public.tripolead_entries FOR SELECT
    TO authenticated
    USING (
        public.is_admin(auth.uid())
        OR EXISTS (
            SELECT 1 FROM public.task_access ta
            WHERE ta.task_id = tripolead_entries.task_id
              AND ta.user_id = auth.uid()
        )
    );

DROP POLICY IF EXISTS "Allowed users can insert tripolead entries" ON public.tripolead_entries;
CREATE POLICY "Allowed users can insert tripolead entries"
    ON public.tripolead_entries FOR INSERT
    TO authenticated
    WITH CHECK (
        auth.uid() IS NOT NULL AND (
            public.is_admin(auth.uid())
            OR (
                EXISTS (
                    SELECT 1 FROM public.task_access ta
                    WHERE ta.task_id = tripolead_entries.task_id
                      AND ta.user_id = auth.uid()
                )
                AND NOT EXISTS (
                    SELECT 1 FROM public.user_permissions up
                    WHERE up.user_id = auth.uid()
                      AND up.tripolead_entry_access = 'locked'
                )
            )
        )
    );

DROP POLICY IF EXISTS "Admins and Vishal can update tripolead entries" ON public.tripolead_entries;
CREATE POLICY "Admins and Vishal can update tripolead entries"
    ON public.tripolead_entries FOR UPDATE
    TO authenticated
    USING (
        public.is_admin(auth.uid()) OR (
            LOWER(auth.jwt() ->> 'email') = 'vishal@gmail.com'
            AND EXISTS (
                SELECT 1 FROM public.task_access ta
                WHERE ta.task_id = tripolead_entries.task_id
                  AND ta.user_id = auth.uid()
            )
        )
    )
    WITH CHECK (
        public.is_admin(auth.uid()) OR (
            LOWER(auth.jwt() ->> 'email') = 'vishal@gmail.com'
            AND EXISTS (
                SELECT 1 FROM public.task_access ta
                WHERE ta.task_id = tripolead_entries.task_id
                  AND ta.user_id = auth.uid()
            )
        )
    );

DROP POLICY IF EXISTS "Admins and Vishal can delete tripolead entries" ON public.tripolead_entries;
CREATE POLICY "Admins and Vishal can delete tripolead entries"
    ON public.tripolead_entries FOR DELETE
    TO authenticated
    USING (
        public.is_admin(auth.uid()) OR (
            LOWER(auth.jwt() ->> 'email') = 'vishal@gmail.com'
            AND EXISTS (
                SELECT 1 FROM public.task_access ta
                WHERE ta.task_id = tripolead_entries.task_id
                  AND ta.user_id = auth.uid()
            )
        )
    );

-- 5. Remove legacy hardcoded Vishal access from freelancelead_entries (Admins & task_access only)
ALTER TABLE IF EXISTS public.freelancelead_entries ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated users can select freelancelead entries" ON public.freelancelead_entries;
CREATE POLICY "Authenticated users can select freelancelead entries"
    ON public.freelancelead_entries FOR SELECT
    TO authenticated
    USING (
        public.is_admin(auth.uid())
        OR (
            deleted_at IS NULL
            AND EXISTS (
                SELECT 1 FROM public.task_access ta
                WHERE ta.task_id = freelancelead_entries.task_id
                  AND ta.user_id = auth.uid()
            )
        )
    );

DROP POLICY IF EXISTS "Authenticated users can insert freelancelead entries" ON public.freelancelead_entries;
CREATE POLICY "Authenticated users can insert freelancelead entries"
    ON public.freelancelead_entries FOR INSERT
    TO authenticated
    WITH CHECK (
        auth.uid() IS NOT NULL AND (
            public.is_admin(auth.uid())
            OR EXISTS (
                SELECT 1 FROM public.task_access ta
                WHERE ta.task_id = freelancelead_entries.task_id
                  AND ta.user_id = auth.uid()
            )
        )
    );

DROP POLICY IF EXISTS "Admins and Vishal can update freelancelead entries" ON public.freelancelead_entries;
DROP POLICY IF EXISTS "Admins can update freelancelead entries" ON public.freelancelead_entries;
CREATE POLICY "Admins can update freelancelead entries"
    ON public.freelancelead_entries FOR UPDATE
    TO authenticated
    USING (public.is_admin(auth.uid()))
    WITH CHECK (public.is_admin(auth.uid()));

DROP POLICY IF EXISTS "Admins and Vishal can delete freelancelead entries" ON public.freelancelead_entries;
DROP POLICY IF EXISTS "Admins can delete freelancelead entries" ON public.freelancelead_entries;
CREATE POLICY "Admins can delete freelancelead entries"
    ON public.freelancelead_entries FOR DELETE
    TO authenticated
    USING (public.is_admin(auth.uid()));
