-- 058_mid_data_meta_ads.sql
-- Company-wise Meta Ads Management table for MID DATA -> Meta (renamed from Trash).
-- Links records strictly via project_id -> public.mid_finance_projects(id).
-- Never stores Meta passwords, OAuth access tokens, or login credentials.

CREATE TABLE IF NOT EXISTS public.mid_data_meta_ads (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    task_id UUID REFERENCES public.folders(id) ON DELETE SET NULL,
    project_id UUID NOT NULL REFERENCES public.mid_finance_projects(id) ON DELETE CASCADE,
    company_name TEXT NOT NULL,
    project_name TEXT NOT NULL DEFAULT '',
    contact_person TEXT NOT NULL DEFAULT '',
    contact_mobile TEXT NOT NULL DEFAULT '',
    contact_email TEXT NOT NULL DEFAULT '',
    meta_business_name TEXT NOT NULL DEFAULT '',
    business_manager_id TEXT NOT NULL DEFAULT '',
    meta_ad_account_name TEXT NOT NULL DEFAULT '',
    meta_ad_account_id TEXT NOT NULL DEFAULT '',
    facebook_page_name TEXT NOT NULL DEFAULT '',
    facebook_page_url TEXT NOT NULL DEFAULT '',
    instagram_account_name TEXT NOT NULL DEFAULT '',
    instagram_profile_url TEXT NOT NULL DEFAULT '',
    campaign_name TEXT NOT NULL,
    campaign_objective TEXT NOT NULL DEFAULT '',
    campaign_type TEXT NOT NULL DEFAULT '',
    target_audience TEXT NOT NULL DEFAULT '',
    target_location TEXT NOT NULL DEFAULT '',
    daily_budget NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
    monthly_budget NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
    campaign_start_date DATE DEFAULT NULL,
    campaign_end_date DATE DEFAULT NULL,
    campaign_status TEXT NOT NULL DEFAULT 'Draft'
        CHECK (campaign_status IN ('Draft', 'Active', 'Paused', 'Completed')),
    assigned_person TEXT NOT NULL DEFAULT '',
    service_start_date DATE DEFAULT NULL,
    service_end_date DATE DEFAULT NULL,
    management_status TEXT NOT NULL DEFAULT 'Active'
        CHECK (management_status IN ('Active', 'Inactive')),
    notes TEXT NOT NULL DEFAULT '',
    created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_mid_data_meta_ads_project_id
    ON public.mid_data_meta_ads(project_id);

CREATE INDEX IF NOT EXISTS idx_mid_data_meta_ads_task_id
    ON public.mid_data_meta_ads(task_id);

CREATE INDEX IF NOT EXISTS idx_mid_data_meta_ads_statuses
    ON public.mid_data_meta_ads(campaign_status, management_status, created_at DESC);

-- Prevent duplicate campaigns for the same company/project when campaign name and ad account ID match
CREATE UNIQUE INDEX IF NOT EXISTS idx_mid_data_meta_ads_unique_campaign_account
    ON public.mid_data_meta_ads (
        project_id,
        LOWER(TRIM(REGEXP_REPLACE(campaign_name, '\s+', ' ', 'g'))),
        LOWER(TRIM(meta_ad_account_id))
    );

REVOKE ALL ON TABLE public.mid_data_meta_ads FROM anon;
GRANT ALL ON TABLE public.mid_data_meta_ads TO authenticated;

ALTER TABLE public.mid_data_meta_ads ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authorized MID DATA users can view mid_data_meta_ads" ON public.mid_data_meta_ads;
CREATE POLICY "Authorized MID DATA users can view mid_data_meta_ads"
    ON public.mid_data_meta_ads FOR SELECT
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
                      AND ta.task_id = mid_data_meta_ads.task_id
                )
            )
        )
    );

DROP POLICY IF EXISTS "Admins can insert mid_data_meta_ads" ON public.mid_data_meta_ads;
CREATE POLICY "Admins can insert mid_data_meta_ads"
    ON public.mid_data_meta_ads FOR INSERT
    TO authenticated
    WITH CHECK (
        auth.uid() IS NOT NULL
        AND public.is_admin(auth.uid())
    );

DROP POLICY IF EXISTS "Admins can update mid_data_meta_ads" ON public.mid_data_meta_ads;
CREATE POLICY "Admins can update mid_data_meta_ads"
    ON public.mid_data_meta_ads FOR UPDATE
    TO authenticated
    USING (
        auth.uid() IS NOT NULL
        AND public.is_admin(auth.uid())
    )
    WITH CHECK (
        auth.uid() IS NOT NULL
        AND public.is_admin(auth.uid())
    );

DROP POLICY IF EXISTS "Admins can delete mid_data_meta_ads" ON public.mid_data_meta_ads;
CREATE POLICY "Admins can delete mid_data_meta_ads"
    ON public.mid_data_meta_ads FOR DELETE
    TO authenticated
    USING (
        auth.uid() IS NOT NULL
        AND public.is_admin(auth.uid())
    );
