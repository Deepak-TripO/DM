-- 050_fix_project_lead_entries_403.sql
-- Fix HTTP 403 Forbidden on PATCH / DELETE / INSERT / SELECT for public.project_lead_entries.
-- Root causes addressed cleanly and idempotently:
--   1. Ensure table-level GRANT ALL to authenticated (missed in 043/046).
--   2. Ensure task_access / user_permissions / folders grants & RLS allow authorized queries.
--   3. Dynamically drop any leftover/restrictive policies on project_lead_entries.
--   4. Evaluate Project Lead access safely via SECURITY DEFINER helper without leaking to unauthorized users.

-- 1. Restore required schema, table, and sequence grants
GRANT USAGE ON SCHEMA public TO authenticated;
GRANT ALL ON TABLE public.project_lead_entries TO authenticated;
GRANT ALL ON TABLE public.task_access TO authenticated;
GRANT ALL ON TABLE public.user_permissions TO authenticated;
GRANT ALL ON TABLE public.tripolead_entries TO authenticated;
GRANT SELECT ON TABLE public.admin_users TO authenticated;
GRANT SELECT ON TABLE public.folders TO authenticated;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;

-- 2. Ensure is_admin exists without dropping dependent policies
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
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE SET search_path = public, auth;

GRANT EXECUTE ON FUNCTION public.is_admin(UUID) TO authenticated;

-- 3. SECURITY DEFINER helper for Project Lead row access (Admin OR explicit task_access to the task / a Project Lead root task)
CREATE OR REPLACE FUNCTION public.can_access_project_lead(target_task_id UUID, uid UUID DEFAULT auth.uid())
RETURNS BOOLEAN AS $$
DECLARE
    target_uid UUID := COALESCE(uid, auth.uid());
BEGIN
    IF target_uid IS NULL THEN
        RETURN FALSE;
    END IF;

    IF public.is_admin(target_uid) THEN
        RETURN TRUE;
    END IF;

    -- Direct task_access match
    IF EXISTS (
        SELECT 1 FROM public.task_access ta
        WHERE ta.task_id = target_task_id
          AND ta.user_id = target_uid
    ) THEN
        RETURN TRUE;
    END IF;

    -- Match if user has task_access to a Project Lead folder AND target_task_id is a Project Lead folder
    IF EXISTS (
        SELECT 1
        FROM public.task_access ta
        JOIN public.folders uf ON uf.id = ta.task_id
        WHERE ta.user_id = target_uid
          AND uf.deleted_at IS NULL
          AND REPLACE(LOWER(TRIM(uf.name)), ' ', '') LIKE '%projectlead%'
    ) AND EXISTS (
        SELECT 1
        FROM public.folders tf
        WHERE tf.id = target_task_id
          AND tf.deleted_at IS NULL
          AND REPLACE(LOWER(TRIM(tf.name)), ' ', '') LIKE '%projectlead%'
    ) THEN
        RETURN TRUE;
    END IF;

    RETURN FALSE;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE SET search_path = public, auth;

GRANT EXECUTE ON FUNCTION public.can_access_project_lead(UUID, UUID) TO authenticated;

-- 3b. Ensure task_access and admin_users RLS policies do not block legitimate checks/provisioning
ALTER TABLE public.admin_users ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admins can view admin_users table." ON public.admin_users;
CREATE POLICY "Admins can view admin_users table."
    ON public.admin_users FOR SELECT
    TO authenticated
    USING (auth.uid() = user_id OR public.is_admin(auth.uid()));

ALTER TABLE public.task_access ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Authenticated users can manage task_access" ON public.task_access;
DROP POLICY IF EXISTS "Users can view own task_access" ON public.task_access;
CREATE POLICY "Users can view own task_access"
    ON public.task_access FOR SELECT
    TO authenticated
    USING (user_id = auth.uid() OR public.is_admin(auth.uid()));

DROP POLICY IF EXISTS "Admins can manage task_access" ON public.task_access;
CREATE POLICY "Admins can manage task_access"
    ON public.task_access FOR ALL
    TO authenticated
    USING (public.is_admin(auth.uid()))
    WITH CHECK (public.is_admin(auth.uid()));

-- 4. Reset all RLS policies on project_lead_entries cleanly (removes any conflicting/restrictive policies)
ALTER TABLE public.project_lead_entries ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
    pol RECORD;
BEGIN
    FOR pol IN
        SELECT policyname
        FROM pg_policies
        WHERE schemaname = 'public'
          AND tablename = 'project_lead_entries'
    LOOP
        EXECUTE format('DROP POLICY IF EXISTS %I ON public.project_lead_entries', pol.policyname);
    END LOOP;
END $$;

CREATE POLICY "Users can select project_lead_entries"
    ON public.project_lead_entries FOR SELECT
    TO authenticated
    USING (
        deleted_at IS NULL AND (
            public.can_access_project_lead(project_lead_entries.task_id, auth.uid())
            OR created_by = auth.uid()
        )
    );

CREATE POLICY "Users can insert project_lead_entries"
    ON public.project_lead_entries FOR INSERT
    TO authenticated
    WITH CHECK (
        auth.uid() IS NOT NULL AND (
            public.can_access_project_lead(project_lead_entries.task_id, auth.uid())
        )
    );

CREATE POLICY "Users can update project_lead_entries"
    ON public.project_lead_entries FOR UPDATE
    TO authenticated
    USING (
        public.can_access_project_lead(project_lead_entries.task_id, auth.uid())
        OR created_by = auth.uid()
    )
    WITH CHECK (
        public.can_access_project_lead(project_lead_entries.task_id, auth.uid())
        OR created_by = auth.uid()
    );

CREATE POLICY "Users can delete project_lead_entries"
    ON public.project_lead_entries FOR DELETE
    TO authenticated
    USING (
        public.can_access_project_lead(project_lead_entries.task_id, auth.uid())
        OR created_by = auth.uid()
    );

-- 5. Ensure vishal@gmail.com (Project Lead + TripO Lead) and Dibhakarsales@gmail.com (Project Lead) task_access rows exist
DO $$
DECLARE
    vishal_uid UUID;
    dibhakar_uid UUID;
    tid UUID;
BEGIN
    SELECT id INTO vishal_uid FROM auth.users WHERE LOWER(email) = 'vishal@gmail.com' LIMIT 1;
    IF vishal_uid IS NOT NULL THEN
        DELETE FROM public.task_access
        WHERE user_id = vishal_uid
          AND task_id NOT IN (
              SELECT id FROM public.folders
              WHERE parent_id IS NULL
                AND deleted_at IS NULL
                AND (
                    REPLACE(LOWER(TRIM(name)), ' ', '') LIKE '%projectlead%'
                    OR REPLACE(LOWER(TRIM(name)), ' ', '') LIKE '%tripo%'
                )
          );

        FOR tid IN
            SELECT id FROM public.folders
            WHERE parent_id IS NULL
              AND deleted_at IS NULL
              AND (
                  REPLACE(LOWER(TRIM(name)), ' ', '') LIKE '%projectlead%'
                  OR REPLACE(LOWER(TRIM(name)), ' ', '') LIKE '%tripo%'
              )
        LOOP
            INSERT INTO public.task_access (task_id, user_id)
            VALUES (tid, vishal_uid)
            ON CONFLICT (task_id, user_id) DO NOTHING;
        END LOOP;
    END IF;

    SELECT id INTO dibhakar_uid FROM auth.users WHERE LOWER(email) = 'dibhakarsales@gmail.com' LIMIT 1;
    IF dibhakar_uid IS NOT NULL THEN
        DELETE FROM public.task_access
        WHERE user_id = dibhakar_uid
          AND task_id NOT IN (
              SELECT id FROM public.folders
              WHERE parent_id IS NULL
                AND deleted_at IS NULL
                AND REPLACE(LOWER(TRIM(name)), ' ', '') LIKE '%projectlead%'
          );

        FOR tid IN
            SELECT id FROM public.folders
            WHERE parent_id IS NULL
              AND deleted_at IS NULL
              AND REPLACE(LOWER(TRIM(name)), ' ', '') LIKE '%projectlead%'
        LOOP
            INSERT INTO public.task_access (task_id, user_id)
            VALUES (tid, dibhakar_uid)
            ON CONFLICT (task_id, user_id) DO NOTHING;
        END LOOP;
    END IF;
END $$;
