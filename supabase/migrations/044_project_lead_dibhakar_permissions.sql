-- 044_project_lead_dibhakar_permissions.sql
-- Ensure college_name/year columns exist and restrict Dibhakarsales@gmail.com to Project Lead task ONLY.

ALTER TABLE public.project_lead_entries ADD COLUMN IF NOT EXISTS college_name TEXT DEFAULT NULL;
ALTER TABLE public.project_lead_entries ADD COLUMN IF NOT EXISTS year TEXT DEFAULT NULL;

DO $$
DECLARE
    target_uid UUID;
    project_lead_task_id UUID;
BEGIN
    SELECT id INTO target_uid
    FROM auth.users
    WHERE LOWER(email) = 'dibhakarsales@gmail.com'
    LIMIT 1;

    IF target_uid IS NOT NULL THEN
        -- Ensure non-admin approved profile
        INSERT INTO public.profiles (id, full_name, username, role, approval_status, is_disabled)
        VALUES (target_uid, 'Dibhakar', 'dibhakarsales', 'user', 'approved', false)
        ON CONFLICT (id) DO UPDATE
        SET role = 'user',
            approval_status = 'approved',
            is_disabled = false,
            updated_at = NOW();

        -- Never grant admin privileges
        DELETE FROM public.admin_users WHERE user_id = target_uid;

        -- Find Project Lead root task
        SELECT id INTO project_lead_task_id
        FROM public.folders
        WHERE parent_id IS NULL
          AND deleted_at IS NULL
          AND REPLACE(LOWER(TRIM(name)), ' ', '') LIKE '%projectlead%'
        ORDER BY created_at ASC
        LIMIT 1;

        IF project_lead_task_id IS NOT NULL THEN
            -- Remove access to any other tasks
            DELETE FROM public.task_access
            WHERE user_id = target_uid
              AND task_id <> project_lead_task_id;

            -- Grant Project Lead-only access
            INSERT INTO public.task_access (task_id, user_id)
            VALUES (project_lead_task_id, target_uid)
            ON CONFLICT (task_id, user_id) DO NOTHING;
        END IF;
    END IF;
END $$;
