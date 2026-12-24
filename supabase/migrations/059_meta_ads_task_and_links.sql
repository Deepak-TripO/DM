-- 059_meta_ads_task_and_links.sql
-- Independent Meta Ads task tables, storage bucket, RLS policies, and root task folder.
-- Connects TripO campaigns to public.tripolead_entries and MID Technology campaigns
-- to public.project_lead_entries (Commercial) via meta_campaign_leads without altering
-- existing lead records or unrelated tables.

-- 1. Meta Campaigns table
CREATE TABLE IF NOT EXISTS public.meta_campaigns (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    task_id UUID REFERENCES public.folders(id) ON DELETE SET NULL,
    company_type TEXT NOT NULL CHECK (company_type IN ('TripO', 'MID Technology')),
    campaign_name TEXT NOT NULL,
    campaign_objective TEXT NOT NULL CHECK (
        campaign_objective IN (
            'Awareness',
            'Traffic',
            'Engagement',
            'Leads',
            'App Promotion',
            'Sales'
        )
    ),
    per_day_amount NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (per_day_amount >= 0),
    media_url TEXT DEFAULT NULL,
    media_type TEXT DEFAULT NULL CHECK (media_type IS NULL OR media_type IN ('image', 'video')),
    media_name TEXT DEFAULT NULL,
    campaign_status TEXT NOT NULL DEFAULT 'Active' CHECK (
        campaign_status IN ('Draft', 'Active', 'Paused', 'Completed')
    ),
    created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_meta_campaigns_company_created
    ON public.meta_campaigns(company_type, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_meta_campaigns_task_id
    ON public.meta_campaigns(task_id);

REVOKE ALL ON TABLE public.meta_campaigns FROM anon;
GRANT USAGE ON SCHEMA public TO authenticated;
GRANT ALL ON TABLE public.meta_campaigns TO authenticated;

ALTER TABLE public.meta_campaigns ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated users can view meta_campaigns" ON public.meta_campaigns;
CREATE POLICY "Authenticated users can view meta_campaigns"
    ON public.meta_campaigns FOR SELECT
    TO authenticated
    USING (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "Authorized users can insert meta_campaigns" ON public.meta_campaigns;
CREATE POLICY "Authorized users can insert meta_campaigns"
    ON public.meta_campaigns FOR INSERT
    TO authenticated
    WITH CHECK (
        auth.uid() IS NOT NULL
        AND (
            public.is_admin(auth.uid())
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

-- 2. Meta Campaign Performance table (prevents duplicate campaign + date entries)
CREATE TABLE IF NOT EXISTS public.meta_campaign_performance (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    campaign_id UUID NOT NULL REFERENCES public.meta_campaigns(id) ON DELETE CASCADE,
    performance_date DATE NOT NULL,
    amount_spent NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (amount_spent >= 0),
    reach INTEGER NOT NULL DEFAULT 0 CHECK (reach >= 0),
    notes TEXT DEFAULT NULL,
    created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_meta_campaign_performance_unique_date
    ON public.meta_campaign_performance(campaign_id, performance_date);

CREATE INDEX IF NOT EXISTS idx_meta_campaign_performance_campaign_date
    ON public.meta_campaign_performance(campaign_id, performance_date DESC);

REVOKE ALL ON TABLE public.meta_campaign_performance FROM anon;
GRANT ALL ON TABLE public.meta_campaign_performance TO authenticated;

ALTER TABLE public.meta_campaign_performance ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated users can view meta_campaign_performance" ON public.meta_campaign_performance;
CREATE POLICY "Authenticated users can view meta_campaign_performance"
    ON public.meta_campaign_performance FOR SELECT
    TO authenticated
    USING (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "Authorized users can manage meta_campaign_performance" ON public.meta_campaign_performance;
CREATE POLICY "Authorized users can manage meta_campaign_performance"
    ON public.meta_campaign_performance FOR ALL
    TO authenticated
    USING (
        auth.uid() IS NOT NULL
        AND EXISTS (
            SELECT 1 FROM public.meta_campaigns c
            WHERE c.id = meta_campaign_performance.campaign_id
              AND (
                  public.is_admin(auth.uid())
                  OR c.created_by = auth.uid()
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
    WITH CHECK (
        auth.uid() IS NOT NULL
        AND EXISTS (
            SELECT 1 FROM public.meta_campaigns c
            WHERE c.id = meta_campaign_performance.campaign_id
              AND (
                  public.is_admin(auth.uid())
                  OR c.created_by = auth.uid()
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
    );

-- 3. Meta Campaign Leads association table (links campaigns to existing TripO Lead & Project Lead records)
CREATE TABLE IF NOT EXISTS public.meta_campaign_leads (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    campaign_id UUID NOT NULL REFERENCES public.meta_campaigns(id) ON DELETE CASCADE,
    company_type TEXT NOT NULL CHECK (company_type IN ('TripO', 'MID Technology')),
    lead_record_id UUID NOT NULL,
    lead_task_id UUID DEFAULT NULL,
    created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_meta_campaign_leads_unique
    ON public.meta_campaign_leads(campaign_id, company_type, lead_record_id);

CREATE INDEX IF NOT EXISTS idx_meta_campaign_leads_record
    ON public.meta_campaign_leads(company_type, lead_record_id);

CREATE INDEX IF NOT EXISTS idx_meta_campaign_leads_campaign_created
    ON public.meta_campaign_leads(campaign_id, created_at DESC);

REVOKE ALL ON TABLE public.meta_campaign_leads FROM anon;
GRANT ALL ON TABLE public.meta_campaign_leads TO authenticated;

ALTER TABLE public.meta_campaign_leads ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated users can view meta_campaign_leads" ON public.meta_campaign_leads;
CREATE POLICY "Authenticated users can view meta_campaign_leads"
    ON public.meta_campaign_leads FOR SELECT
    TO authenticated
    USING (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "Authorized users can insert meta_campaign_leads" ON public.meta_campaign_leads;
CREATE POLICY "Authorized users can insert meta_campaign_leads"
    ON public.meta_campaign_leads FOR INSERT
    TO authenticated
    WITH CHECK (
        auth.uid() IS NOT NULL
        AND EXISTS (
            SELECT 1 FROM public.meta_campaigns c
            WHERE c.id = meta_campaign_leads.campaign_id
              AND (
                  public.is_admin(auth.uid())
                  OR c.created_by = auth.uid()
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
    );

DROP POLICY IF EXISTS "Authorized users can delete meta_campaign_leads" ON public.meta_campaign_leads;
CREATE POLICY "Authorized users can delete meta_campaign_leads"
    ON public.meta_campaign_leads FOR DELETE
    TO authenticated
    USING (
        auth.uid() IS NOT NULL
        AND EXISTS (
            SELECT 1 FROM public.meta_campaigns c
            WHERE c.id = meta_campaign_leads.campaign_id
              AND (
                  public.is_admin(auth.uid())
                  OR c.created_by = auth.uid()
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
    );

-- 4. Private Storage Bucket for Meta Ads Campaign Media (Images & Videos up to 50 MB)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
    'meta-ads-media',
    'meta-ads-media',
    false,
    52428800,
    ARRAY[
        'image/jpeg',
        'image/jpg',
        'image/png',
        'image/webp',
        'image/gif',
        'video/mp4',
        'video/webm',
        'video/quicktime'
    ]
)
ON CONFLICT (id) DO UPDATE
SET public = EXCLUDED.public,
    file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "Authenticated users can upload meta-ads-media" ON storage.objects;
CREATE POLICY "Authenticated users can upload meta-ads-media"
    ON storage.objects FOR INSERT
    TO authenticated
    WITH CHECK (
        bucket_id = 'meta-ads-media'
        AND auth.uid() IS NOT NULL
    );

DROP POLICY IF EXISTS "Authenticated users can read meta-ads-media" ON storage.objects;
CREATE POLICY "Authenticated users can read meta-ads-media"
    ON storage.objects FOR SELECT
    TO authenticated
    USING (
        bucket_id = 'meta-ads-media'
        AND auth.uid() IS NOT NULL
    );

DROP POLICY IF EXISTS "Authenticated users can update meta-ads-media" ON storage.objects;
CREATE POLICY "Authenticated users can update meta-ads-media"
    ON storage.objects FOR UPDATE
    TO authenticated
    USING (
        bucket_id = 'meta-ads-media'
        AND auth.uid() IS NOT NULL
    )
    WITH CHECK (
        bucket_id = 'meta-ads-media'
        AND auth.uid() IS NOT NULL
    );

DROP POLICY IF EXISTS "Authenticated users can delete meta-ads-media" ON storage.objects;
CREATE POLICY "Authenticated users can delete meta-ads-media"
    ON storage.objects FOR DELETE
    TO authenticated
    USING (
        bucket_id = 'meta-ads-media'
        AND auth.uid() IS NOT NULL
    );

-- 5. Auto-provision independent root task folder 'Meta Ads' if not present
DO $$
DECLARE
    first_admin_id UUID;
BEGIN
    SELECT user_id INTO first_admin_id FROM public.admin_users LIMIT 1;
    IF first_admin_id IS NULL THEN
        SELECT id INTO first_admin_id FROM auth.users ORDER BY created_at ASC LIMIT 1;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM public.folders
        WHERE LOWER(REPLACE(TRIM(name), ' ', '')) = 'metaads'
          AND parent_id IS NULL
          AND deleted_at IS NULL
    ) THEN
        INSERT INTO public.folders (name, parent_id, owner_id)
        VALUES ('Meta Ads', NULL, first_admin_id);
    END IF;
END $$;
