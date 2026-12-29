-- 064_mid_data_meta_folders.sql
-- Two-step company-specific Meta Ads folder workflow for MID DATA -> Meta.
-- Step 1: mid_data_meta_folders (Company Information + Meta Business Information)
-- Step 2: mid_data_meta_entries (Advertising Information linked to folder_id)
-- Storage: Private bucket 'mid-data-meta-media' for company logos and campaign images/videos.
-- Never stores Meta passwords, personal login credentials, or access tokens.

-- 1. Company-specific Meta Folders Table
CREATE TABLE IF NOT EXISTS public.mid_data_meta_folders (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    task_id UUID REFERENCES public.folders(id) ON DELETE SET NULL,
    company_name TEXT NOT NULL,
    company_address TEXT NOT NULL DEFAULT '',
    mobile_number TEXT NOT NULL DEFAULT '',
    company_logo_path TEXT DEFAULT NULL,
    meta_business_name TEXT NOT NULL,
    meta_business_id TEXT NOT NULL DEFAULT '',
    meta_ad_account_name TEXT NOT NULL DEFAULT '',
    meta_ad_account_id TEXT NOT NULL DEFAULT '',
    meta_business_page_name TEXT NOT NULL DEFAULT '',
    meta_business_page_url TEXT NOT NULL DEFAULT '',
    created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_mid_data_meta_folders_task_id
    ON public.mid_data_meta_folders(task_id);

CREATE INDEX IF NOT EXISTS idx_mid_data_meta_folders_created_at
    ON public.mid_data_meta_folders(created_at DESC);

-- Prevent duplicate folders for the same company and Meta Business Account
CREATE UNIQUE INDEX IF NOT EXISTS idx_mid_data_meta_folders_unique_company_business
    ON public.mid_data_meta_folders (
        LOWER(TRIM(REGEXP_REPLACE(company_name, '\s+', ' ', 'g'))),
        LOWER(TRIM(REGEXP_REPLACE(meta_business_name, '\s+', ' ', 'g'))),
        LOWER(TRIM(meta_business_id))
    );

-- 2. Advertising Information Entries Table (linked to mid_data_meta_folders)
CREATE TABLE IF NOT EXISTS public.mid_data_meta_entries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    folder_id UUID NOT NULL REFERENCES public.mid_data_meta_folders(id) ON DELETE CASCADE,
    task_id UUID REFERENCES public.folders(id) ON DELETE SET NULL,
    company_name TEXT NOT NULL,
    campaign_name TEXT NOT NULL,
    campaign_objective TEXT NOT NULL
        CHECK (campaign_objective IN ('Awareness', 'Traffic', 'Engagement', 'Leads', 'App Promotion', 'Sales')),
    campaign_id TEXT NOT NULL DEFAULT '',
    ad_account_name TEXT NOT NULL DEFAULT '',
    campaign_start_date DATE DEFAULT NULL,
    campaign_end_date DATE DEFAULT NULL,
    daily_budget NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (daily_budget >= 0),
    total_budget NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (total_budget >= 0),
    amount_spent NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (amount_spent >= 0),
    total_reach BIGINT NOT NULL DEFAULT 0 CHECK (total_reach >= 0),
    total_impressions BIGINT NOT NULL DEFAULT 0 CHECK (total_impressions >= 0),
    total_leads BIGINT NOT NULL DEFAULT 0 CHECK (total_leads >= 0),
    campaign_status TEXT NOT NULL DEFAULT 'Active'
        CHECK (campaign_status IN ('Active', 'Inactive')),
    notes TEXT NOT NULL DEFAULT '',
    media_path TEXT DEFAULT NULL,
    media_type TEXT DEFAULT NULL CHECK (media_type IS NULL OR media_type IN ('image', 'video')),
    media_name TEXT DEFAULT NULL,
    created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_mid_data_meta_entries_folder_id
    ON public.mid_data_meta_entries(folder_id);

CREATE INDEX IF NOT EXISTS idx_mid_data_meta_entries_task_id
    ON public.mid_data_meta_entries(task_id);

CREATE INDEX IF NOT EXISTS idx_mid_data_meta_entries_status_created
    ON public.mid_data_meta_entries(campaign_status, created_at DESC);

-- 3. Permissions & RLS Policies
REVOKE ALL ON TABLE public.mid_data_meta_folders FROM anon;
REVOKE ALL ON TABLE public.mid_data_meta_entries FROM anon;
GRANT ALL ON TABLE public.mid_data_meta_folders TO authenticated;
GRANT ALL ON TABLE public.mid_data_meta_entries TO authenticated;

ALTER TABLE public.mid_data_meta_folders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mid_data_meta_entries ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated users can manage mid_data_meta_folders" ON public.mid_data_meta_folders;
CREATE POLICY "Authenticated users can manage mid_data_meta_folders"
    ON public.mid_data_meta_folders FOR ALL
    TO authenticated
    USING (
        auth.uid() IS NOT NULL
        AND (
            public.is_admin(auth.uid())
            OR task_id IS NULL
            OR EXISTS (
                SELECT 1
                FROM public.task_access ta
                WHERE ta.user_id = auth.uid()
                  AND ta.task_id = mid_data_meta_folders.task_id
            )
            OR created_by = auth.uid()
        )
    )
    WITH CHECK (
        auth.uid() IS NOT NULL
        AND (
            public.is_admin(auth.uid())
            OR task_id IS NULL
            OR EXISTS (
                SELECT 1
                FROM public.task_access ta
                WHERE ta.user_id = auth.uid()
                  AND ta.task_id = mid_data_meta_folders.task_id
            )
            OR created_by = auth.uid()
        )
    );

DROP POLICY IF EXISTS "Authenticated users can manage mid_data_meta_entries" ON public.mid_data_meta_entries;
CREATE POLICY "Authenticated users can manage mid_data_meta_entries"
    ON public.mid_data_meta_entries FOR ALL
    TO authenticated
    USING (
        auth.uid() IS NOT NULL
        AND (
            public.is_admin(auth.uid())
            OR task_id IS NULL
            OR EXISTS (
                SELECT 1
                FROM public.task_access ta
                WHERE ta.user_id = auth.uid()
                  AND ta.task_id = mid_data_meta_entries.task_id
            )
            OR created_by = auth.uid()
        )
    )
    WITH CHECK (
        auth.uid() IS NOT NULL
        AND (
            public.is_admin(auth.uid())
            OR task_id IS NULL
            OR EXISTS (
                SELECT 1
                FROM public.task_access ta
                WHERE ta.user_id = auth.uid()
                  AND ta.task_id = mid_data_meta_entries.task_id
            )
            OR created_by = auth.uid()
        )
    );

-- 4. Private Storage Bucket for Company Logos and Campaign Media (up to 50 MB)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
    'mid-data-meta-media',
    'mid-data-meta-media',
    false,
    52428800,
    ARRAY[
        'image/jpeg',
        'image/jpg',
        'image/png',
        'image/webp',
        'image/gif',
        'image/svg+xml',
        'video/mp4',
        'video/webm',
        'video/quicktime'
    ]
)
ON CONFLICT (id) DO UPDATE
SET public = EXCLUDED.public,
    file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "Authenticated users can manage mid-data-meta-media" ON storage.objects;
CREATE POLICY "Authenticated users can manage mid-data-meta-media"
    ON storage.objects FOR ALL
    TO authenticated
    USING (bucket_id = 'mid-data-meta-media' AND auth.uid() IS NOT NULL)
    WITH CHECK (bucket_id = 'mid-data-meta-media' AND auth.uid() IS NOT NULL);
