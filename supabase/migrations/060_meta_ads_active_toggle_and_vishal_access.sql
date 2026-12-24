-- 060_meta_ads_active_toggle_and_vishal_access.sql
-- 1. Add separate is_active management toggle column to public.meta_campaigns
--    (keeps campaign_status separate for advertising progress).
-- 2. Grant vishal@gmail.com full non-admin access to TripO Lead, Meta Ads, and Project Lead,
--    and update Meta Ads RLS policies so frontend & backend permissions match.

-- 1. Add is_active column to public.meta_campaigns
ALTER TABLE public.meta_campaigns
ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE;

CREATE INDEX IF NOT EXISTS idx_meta_campaigns_is_active
    ON public.meta_campaigns(is_active);

-- 2. Provision vishal@gmail.com access strictly for TripO Lead, Meta Ads, and Project Lead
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
        -- Keep standard non-admin approved profile
        INSERT INTO public.profiles (id, full_name, username, role, approval_status, is_disabled)
        VALUES (target_uid, 'Vishal', 'vishal', 'user', 'approved', false)
        ON CONFLICT (id) DO UPDATE
        SET role = 'user',
            approval_status = 'approved',
            is_disabled = false,
            updated_at = NOW();

        -- Never grant Admin or Owner privileges
        DELETE FROM public.admin_users WHERE user_id = target_uid;

        -- Ensure TripO Lead entry creation is unlocked
        INSERT INTO public.user_permissions (user_id, tripolead_entry_access)
        VALUES (target_uid, 'unlocked')
        ON CONFLICT (user_id) DO UPDATE
        SET tripolead_entry_access = 'unlocked',
            updated_at = NOW();

        -- Resolve root task IDs for TripO Lead, Meta Ads, and Project Lead
        SELECT COALESCE(ARRAY_AGG(id), ARRAY[]::UUID[])
        INTO allowed_task_ids
        FROM public.folders
        WHERE parent_id IS NULL
          AND deleted_at IS NULL
          AND (
              REPLACE(LOWER(TRIM(name)), ' ', '') LIKE '%tripo%'
              OR REPLACE(LOWER(TRIM(name)), ' ', '') = 'metaads'
              OR REPLACE(LOWER(TRIM(name)), ' ', '') LIKE '%projectlead%'
          );

        -- Remove access to unrelated tasks (Finance, MID DATA, Freelance Lead, Proof, etc.)
        DELETE FROM public.task_access
        WHERE user_id = target_uid
          AND NOT (task_id = ANY(allowed_task_ids));

        -- Assign full task_access for the three authorized tasks
        FOREACH tid IN ARRAY allowed_task_ids LOOP
            INSERT INTO public.task_access (task_id, user_id)
            VALUES (tid, target_uid)
            ON CONFLICT (task_id, user_id) DO NOTHING;
        END LOOP;
    END IF;
END $$;

-- 3. Update Meta Ads RLS policies so Admins, assigned task_access users, and vishal@gmail.com
--    have full CRUD access (campaigns, Active/Inactive toggle, performance entries, lead links).
DROP POLICY IF EXISTS "Authorized users can insert meta_campaigns" ON public.meta_campaigns;
CREATE POLICY "Authorized users can insert meta_campaigns"
    ON public.meta_campaigns FOR INSERT
    TO authenticated
    WITH CHECK (
        auth.uid() IS NOT NULL
        AND (
            public.is_admin(auth.uid())
            OR LOWER(auth.jwt() ->> 'email') = 'vishal@gmail.com'
            OR (
                task_id IS NOT NULL
                AND EXISTS (
                    SELECT 1 FROM public.task_access ta
                    WHERE ta.user_id = auth.uid()
                      AND ta.task_id = meta_campaigns.task_id
                )
            )
        )
    );

DROP POLICY IF EXISTS "Authorized users can update meta_campaigns" ON public.meta_campaigns;
CREATE POLICY "Authorized users can update meta_campaigns"
    ON public.meta_campaigns FOR UPDATE
    TO authenticated
    USING (
        auth.uid() IS NOT NULL
        AND (
            public.is_admin(auth.uid())
            OR LOWER(auth.jwt() ->> 'email') = 'vishal@gmail.com'
            OR created_by = auth.uid()
            OR (
                task_id IS NOT NULL
                AND EXISTS (
                    SELECT 1 FROM public.task_access ta
                    WHERE ta.user_id = auth.uid()
                      AND ta.task_id = meta_campaigns.task_id
                )
            )
        )
    )
    WITH CHECK (
        auth.uid() IS NOT NULL
        AND (
            public.is_admin(auth.uid())
            OR LOWER(auth.jwt() ->> 'email') = 'vishal@gmail.com'
            OR created_by = auth.uid()
            OR (
                task_id IS NOT NULL
                AND EXISTS (
                    SELECT 1 FROM public.task_access ta
                    WHERE ta.user_id = auth.uid()
                      AND ta.task_id = meta_campaigns.task_id
                )
            )
        )
    );

DROP POLICY IF EXISTS "Authorized users can delete meta_campaigns" ON public.meta_campaigns;
CREATE POLICY "Authorized users can delete meta_campaigns"
    ON public.meta_campaigns FOR DELETE
    TO authenticated
    USING (
        auth.uid() IS NOT NULL
        AND (
            public.is_admin(auth.uid())
            OR LOWER(auth.jwt() ->> 'email') = 'vishal@gmail.com'
            OR created_by = auth.uid()
            OR (
                task_id IS NOT NULL
                AND EXISTS (
                    SELECT 1 FROM public.task_access ta
                    WHERE ta.user_id = auth.uid()
                      AND ta.task_id = meta_campaigns.task_id
                )
            )
        )
    );

DROP POLICY IF EXISTS "Authorized users can manage meta_campaign_performance" ON public.meta_campaign_performance;
CREATE POLICY "Authorized users can manage meta_campaign_performance"
    ON public.meta_campaign_performance FOR ALL
    TO authenticated
    USING (
        auth.uid() IS NOT NULL
        AND (
            public.is_admin(auth.uid())
            OR LOWER(auth.jwt() ->> 'email') = 'vishal@gmail.com'
            OR EXISTS (
                SELECT 1 FROM public.meta_campaigns c
                WHERE c.id = meta_campaign_performance.campaign_id
                  AND (
                      c.created_by = auth.uid()
                      OR (
                          c.task_id IS NOT NULL
                          AND EXISTS (
                              SELECT 1 FROM public.task_access ta
                              WHERE ta.user_id = auth.uid()
                                AND ta.task_id = c.task_id
                          )
                      )
                  )
            )
        )
    )
    WITH CHECK (
        auth.uid() IS NOT NULL
        AND (
            public.is_admin(auth.uid())
            OR LOWER(auth.jwt() ->> 'email') = 'vishal@gmail.com'
            OR EXISTS (
                SELECT 1 FROM public.meta_campaigns c
                WHERE c.id = meta_campaign_performance.campaign_id
                  AND (
                      c.created_by = auth.uid()
                      OR (
                          c.task_id IS NOT NULL
                          AND EXISTS (
                              SELECT 1 FROM public.task_access ta
                              WHERE ta.user_id = auth.uid()
                                AND ta.task_id = c.task_id
                          )
                      )
                  )
            )
        )
    );

DROP POLICY IF EXISTS "Authorized users can insert meta_campaign_leads" ON public.meta_campaign_leads;
CREATE POLICY "Authorized users can insert meta_campaign_leads"
    ON public.meta_campaign_leads FOR INSERT
    TO authenticated
    WITH CHECK (
        auth.uid() IS NOT NULL
        AND (
            public.is_admin(auth.uid())
            OR LOWER(auth.jwt() ->> 'email') = 'vishal@gmail.com'
            OR EXISTS (
                SELECT 1 FROM public.meta_campaigns c
                WHERE c.id = meta_campaign_leads.campaign_id
                  AND (
                      c.created_by = auth.uid()
                      OR (
                          c.task_id IS NOT NULL
                          AND EXISTS (
                              SELECT 1 FROM public.task_access ta
                              WHERE ta.user_id = auth.uid()
                                AND ta.task_id = c.task_id
                          )
                      )
                  )
            )
        )
    );

DROP POLICY IF EXISTS "Authorized users can delete meta_campaign_leads" ON public.meta_campaign_leads;
CREATE POLICY "Authorized users can delete meta_campaign_leads"
    ON public.meta_campaign_leads FOR DELETE
    TO authenticated
    USING (
        auth.uid() IS NOT NULL
        AND (
            public.is_admin(auth.uid())
            OR LOWER(auth.jwt() ->> 'email') = 'vishal@gmail.com'
            OR EXISTS (
                SELECT 1 FROM public.meta_campaigns c
                WHERE c.id = meta_campaign_leads.campaign_id
                  AND (
                      c.created_by = auth.uid()
                      OR (
                          c.task_id IS NOT NULL
                          AND EXISTS (
                              SELECT 1 FROM public.task_access ta
                              WHERE ta.user_id = auth.uid()
                                AND ta.task_id = c.task_id
                          )
                      )
                  )
            )
        )
    );
