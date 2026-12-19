-- 051_project_lead_commercial_delete_permissions.sql
-- Self-contained fix for project_lead_entries HTTP 403 errors AND exclusive Commercial delete permissions.
-- Commercial delete access is granted EXCLUSIVELY to exact authenticated emails:
--   1. admin@dm.com
--   2. vishal@gmail.com
--   3. dibhakarsales@gmail.com
-- Preserves Student section permissions and does NOT grant admin/owner privileges to vishal or dibhakarsales.

-- 1. Restore schema, table, and sequence grants required for Project Lead queries & updates
GRANT USAGE ON SCHEMA public TO authenticated;
GRANT ALL ON TABLE public.project_lead_entries TO authenticated;
GRANT ALL ON TABLE public.task_access TO authenticated;
GRANT ALL ON TABLE public.user_permissions TO authenticated;
GRANT ALL ON TABLE public.tripolead_entries TO authenticated;
GRANT SELECT ON TABLE public.admin_users TO authenticated;
GRANT SELECT ON TABLE public.folders TO authenticated;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;

-- 2. Keep is_admin safe and accessible for general app policies (not used as a bypass for Commercial delete)
CREATE OR REPLACE FUNCTION public.is_admin(uid UUID DEFAULT auth.uid())
RETURNS BOOLEAN AS $$
DECLARE
    target_uid UUID := COALESCE(uid, auth.uid());
    u_email TEXT;
    jwt_email TEXT;
BEGIN
    IF target_uid IS NULL THEN
        RETURN FALSE;
    END IF;

    IF uid IS NULL OR uid = auth.uid() THEN
        jwt_email := LOWER(TRIM(COALESCE(auth.jwt() ->> 'email', '')));
        IF jwt_email = 'admin@dm.com' THEN
            RETURN TRUE;
        END IF;
    END IF;

    IF EXISTS (SELECT 1 FROM public.admin_users WHERE user_id = target_uid) THEN
        RETURN TRUE;
    END IF;

    SELECT LOWER(TRIM(COALESCE(email, '')))
    INTO u_email
    FROM auth.users
    WHERE id = target_uid
    LIMIT 1;

    IF u_email = 'admin@dm.com' THEN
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

-- 3. Self-contained Project Lead access helper (covers admin, direct task_access, and Project Lead folders)
CREATE OR REPLACE FUNCTION public.can_access_project_lead(target_task_id UUID, uid UUID DEFAULT auth.uid())
RETURNS BOOLEAN AS $$
DECLARE
    target_uid UUID := COALESCE(uid, auth.uid());
    u_email TEXT := '';
BEGIN
    IF target_uid IS NULL THEN
        RETURN FALSE;
    END IF;

    IF public.is_admin(target_uid) THEN
        RETURN TRUE;
    END IF;

    IF EXISTS (
        SELECT 1 FROM public.task_access ta
        WHERE ta.task_id = target_task_id
          AND ta.user_id = target_uid
    ) THEN
        RETURN TRUE;
    END IF;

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

    IF uid IS NULL OR uid = auth.uid() THEN
        u_email := LOWER(TRIM(COALESCE(auth.jwt() ->> 'email', '')));
    END IF;

    IF u_email = '' THEN
        SELECT LOWER(TRIM(COALESCE(email, '')))
        INTO u_email
        FROM auth.users
        WHERE id = target_uid
        LIMIT 1;
    END IF;

    IF u_email IN ('vishal@gmail.com', 'dibhakarsales@gmail.com') AND EXISTS (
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

-- 4. Commercial row marker helper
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

-- 5. Exclusive Commercial delete permission helper using EXACT authenticated email ONLY
--    Does NOT rely on profiles.role, username, admin_users, or frontend claims.
CREATE OR REPLACE FUNCTION public.can_delete_commercial_project_lead(uid UUID DEFAULT auth.uid())
RETURNS BOOLEAN AS $$
DECLARE
    target_uid UUID := COALESCE(uid, auth.uid());
    u_email TEXT;
    jwt_email TEXT;
BEGIN
    IF target_uid IS NULL THEN
        RETURN FALSE;
    END IF;

    IF uid IS NULL OR uid = auth.uid() THEN
        jwt_email := LOWER(TRIM(COALESCE(auth.jwt() ->> 'email', '')));
        IF jwt_email IN ('admin@dm.com', 'vishal@gmail.com', 'dibhakarsales@gmail.com') THEN
            RETURN TRUE;
        END IF;
    END IF;

    SELECT LOWER(TRIM(COALESCE(email, '')))
    INTO u_email
    FROM auth.users
    WHERE id = target_uid
    LIMIT 1;

    IF u_email IN ('admin@dm.com', 'vishal@gmail.com', 'dibhakarsales@gmail.com') THEN
        RETURN TRUE;
    END IF;

    RETURN FALSE;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE SET search_path = public, auth;

GRANT EXECUTE ON FUNCTION public.can_delete_commercial_project_lead(UUID) TO authenticated;

-- 6. Ensure task_access & admin_users RLS never block legitimate checks
ALTER TABLE public.admin_users ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admins can view admin_users table." ON public.admin_users;
CREATE POLICY "Admins can view admin_users table."
    ON public.admin_users FOR SELECT
    TO authenticated
    USING (auth.uid() = user_id OR public.is_admin(auth.uid()));

ALTER TABLE public.task_access ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users can view own task_access" ON public.task_access;
CREATE POLICY "Users can view own task_access"
    ON public.task_access FOR SELECT
    TO authenticated
    USING (user_id = auth.uid() OR public.is_admin(auth.uid()));

-- 7. Reset ALL existing policies on public.project_lead_entries to remove any conflicting 403 policies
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
            OR (
                public.is_commercial_project_lead_row(
                    project_lead_entries.area,
                    project_lead_entries.short_notes
                )
                AND public.can_delete_commercial_project_lead(auth.uid())
            )
        )
    );

CREATE POLICY "Users can insert project_lead_entries"
    ON public.project_lead_entries FOR INSERT
    TO authenticated
    WITH CHECK (
        auth.uid() IS NOT NULL
        AND public.can_access_project_lead(project_lead_entries.task_id, auth.uid())
    );

CREATE POLICY "Users can update project_lead_entries"
    ON public.project_lead_entries FOR UPDATE
    TO authenticated
    USING (
        public.can_access_project_lead(project_lead_entries.task_id, auth.uid())
        OR created_by = auth.uid()
        OR (
            public.is_commercial_project_lead_row(
                project_lead_entries.area,
                project_lead_entries.short_notes
            )
            AND public.can_delete_commercial_project_lead(auth.uid())
        )
    )
    WITH CHECK (
        (
            public.can_access_project_lead(project_lead_entries.task_id, auth.uid())
            OR created_by = auth.uid()
            OR (
                public.is_commercial_project_lead_row(
                    project_lead_entries.area,
                    project_lead_entries.short_notes
                )
                AND public.can_delete_commercial_project_lead(auth.uid())
            )
        )
        AND (
            NOT public.is_commercial_project_lead_row(
                project_lead_entries.area,
                project_lead_entries.short_notes
            )
            OR project_lead_entries.deleted_at IS NULL
            OR public.can_delete_commercial_project_lead(auth.uid())
        )
    );

CREATE POLICY "Users can delete project_lead_entries"
    ON public.project_lead_entries FOR DELETE
    TO authenticated
    USING (
        CASE
            WHEN public.is_commercial_project_lead_row(
                project_lead_entries.area,
                project_lead_entries.short_notes
            ) THEN public.can_delete_commercial_project_lead(auth.uid())
            ELSE (
                public.can_access_project_lead(project_lead_entries.task_id, auth.uid())
                OR created_by = auth.uid()
            )
        END
    );

-- 8. Trigger guard so direct REST DELETE, soft-delete PATCH, or marker-stripping on Commercial rows
--    by unauthorized users ALWAYS fails with SQLSTATE 42501 (HTTP 403)
CREATE OR REPLACE FUNCTION public.enforce_commercial_project_lead_delete_permission()
RETURNS TRIGGER AS $$
BEGIN
    IF current_user IN ('postgres', 'supabase_admin', 'service_role') AND auth.uid() IS NULL THEN
        IF TG_OP = 'DELETE' THEN
            RETURN OLD;
        END IF;
        RETURN NEW;
    END IF;

    IF TG_OP = 'DELETE' THEN
        IF public.is_commercial_project_lead_row(OLD.area, OLD.short_notes)
           AND NOT public.can_delete_commercial_project_lead(auth.uid()) THEN
            RAISE EXCEPTION 'Access Denied: Only admin@dm.com, vishal@gmail.com, or dibhakarsales@gmail.com can delete Commercial entries.'
                USING ERRCODE = '42501';
        END IF;
        RETURN OLD;
    END IF;

    IF TG_OP = 'UPDATE' THEN
        IF public.is_commercial_project_lead_row(OLD.area, OLD.short_notes) THEN
            IF NEW.deleted_at IS DISTINCT FROM OLD.deleted_at AND NEW.deleted_at IS NOT NULL THEN
                IF NOT public.can_delete_commercial_project_lead(auth.uid()) THEN
                    RAISE EXCEPTION 'Access Denied: Only admin@dm.com, vishal@gmail.com, or dibhakarsales@gmail.com can delete Commercial entries.'
                        USING ERRCODE = '42501';
                END IF;
            END IF;

            IF NOT public.is_commercial_project_lead_row(NEW.area, NEW.short_notes)
               AND NOT public.can_delete_commercial_project_lead(auth.uid()) THEN
                RAISE EXCEPTION 'Access Denied: Cannot alter Commercial record type without delete permission.'
                    USING ERRCODE = '42501';
            END IF;
        END IF;
        RETURN NEW;
    END IF;

    RETURN COALESCE(NEW, OLD);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, auth;

DROP TRIGGER IF EXISTS trg_enforce_commercial_project_lead_delete ON public.project_lead_entries;
CREATE TRIGGER trg_enforce_commercial_project_lead_delete
    BEFORE UPDATE OR DELETE ON public.project_lead_entries
    FOR EACH ROW
    EXECUTE FUNCTION public.enforce_commercial_project_lead_delete_permission();

-- 9. Keep task_access rows synced for vishal@gmail.com (Project Lead + TripO Lead) and dibhakarsales@gmail.com (Project Lead)
--    without granting admin/owner roles.
DO $$
DECLARE
    vishal_uid UUID;
    dibhakar_uid UUID;
    tid UUID;
BEGIN
    SELECT id INTO vishal_uid FROM auth.users WHERE LOWER(email) = 'vishal@gmail.com' LIMIT 1;
    IF vishal_uid IS NOT NULL THEN
        DELETE FROM public.admin_users WHERE user_id = vishal_uid;
        FOR tid IN
            SELECT id FROM public.folders
            WHERE deleted_at IS NULL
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
        DELETE FROM public.admin_users WHERE user_id = dibhakar_uid;
        FOR tid IN
            SELECT id FROM public.folders
            WHERE deleted_at IS NULL
              AND REPLACE(LOWER(TRIM(name)), ' ', '') LIKE '%projectlead%'
        LOOP
            INSERT INTO public.task_access (task_id, user_id)
            VALUES (tid, dibhakar_uid)
            ON CONFLICT (task_id, user_id) DO NOTHING;
        END LOOP;
    END IF;
END $$;
