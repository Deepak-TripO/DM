-- 053_project_lead_commercial_bucket.sql
-- Create dedicated private Supabase Storage bucket 'project-lead-commercial',
-- metadata table public.project_lead_commercial_files, and bucket-scoped RLS policies.
-- Preserves all existing storage buckets ('files', 'avatars', 'dm-files'), tables, and unrelated policies.

-- 1. Create dedicated private storage bucket 'project-lead-commercial' if it does not exist
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
    'project-lead-commercial',
    'project-lead-commercial',
    false,
    10485760, -- 10 MB max file size
    ARRAY[
        'text/csv',
        'application/csv',
        'text/plain',
        'application/vnd.ms-excel',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'application/octet-stream'
    ]
)
ON CONFLICT (id) DO UPDATE
SET public = EXCLUDED.public,
    file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

-- 2. Create metadata table for Commercial uploaded source files
CREATE TABLE IF NOT EXISTS public.project_lead_commercial_files (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    task_id UUID NOT NULL,
    commercial_lead_id UUID REFERENCES public.project_lead_entries(id) ON DELETE SET NULL,
    original_file_name TEXT NOT NULL,
    storage_path TEXT NOT NULL UNIQUE,
    file_type TEXT NOT NULL,
    file_size BIGINT NOT NULL CHECK (file_size > 0 AND file_size <= 10485760),
    uploaded_by UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
    content_hash TEXT DEFAULT NULL,
    imported_count INTEGER NOT NULL DEFAULT 0,
    uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    deleted_at TIMESTAMPTZ DEFAULT NULL
);

CREATE INDEX IF NOT EXISTS idx_pl_commercial_files_task_active
    ON public.project_lead_commercial_files(task_id, deleted_at, uploaded_at DESC);

CREATE INDEX IF NOT EXISTS idx_pl_commercial_files_uploader
    ON public.project_lead_commercial_files(uploaded_by, deleted_at);

CREATE INDEX IF NOT EXISTS idx_pl_commercial_files_lead_id
    ON public.project_lead_commercial_files(commercial_lead_id)
    WHERE commercial_lead_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_pl_commercial_files_dedupe_hash
    ON public.project_lead_commercial_files(task_id, uploaded_by, content_hash)
    WHERE deleted_at IS NULL AND content_hash IS NOT NULL;

-- Grants & RLS for metadata table
REVOKE ALL ON TABLE public.project_lead_commercial_files FROM anon;
GRANT USAGE ON SCHEMA public TO authenticated;
GRANT ALL ON TABLE public.project_lead_commercial_files TO authenticated;

ALTER TABLE public.project_lead_commercial_files ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated users can select project_lead_commercial_files" ON public.project_lead_commercial_files;
CREATE POLICY "Authenticated users can select project_lead_commercial_files"
    ON public.project_lead_commercial_files FOR SELECT
    TO authenticated
    USING (
        auth.uid() IS NOT NULL AND deleted_at IS NULL AND (
            uploaded_by = auth.uid()
            OR public.is_admin(auth.uid())
            OR EXISTS (
                SELECT 1 FROM public.task_access ta
                WHERE ta.task_id = project_lead_commercial_files.task_id
                  AND ta.user_id = auth.uid()
            )
        )
    );

DROP POLICY IF EXISTS "Authenticated users can insert project_lead_commercial_files" ON public.project_lead_commercial_files;
CREATE POLICY "Authenticated users can insert project_lead_commercial_files"
    ON public.project_lead_commercial_files FOR INSERT
    TO authenticated
    WITH CHECK (
        auth.uid() IS NOT NULL
        AND uploaded_by = auth.uid()
    );

DROP POLICY IF EXISTS "Uploaders or admins can update project_lead_commercial_files" ON public.project_lead_commercial_files;
CREATE POLICY "Uploaders or admins can update project_lead_commercial_files"
    ON public.project_lead_commercial_files FOR UPDATE
    TO authenticated
    USING (
        auth.uid() IS NOT NULL AND (
            uploaded_by = auth.uid()
            OR public.is_admin(auth.uid())
        )
    )
    WITH CHECK (
        auth.uid() IS NOT NULL AND (
            uploaded_by = auth.uid()
            OR public.is_admin(auth.uid())
        )
    );

DROP POLICY IF EXISTS "Uploaders or admins can delete project_lead_commercial_files" ON public.project_lead_commercial_files;
CREATE POLICY "Uploaders or admins can delete project_lead_commercial_files"
    ON public.project_lead_commercial_files FOR DELETE
    TO authenticated
    USING (
        auth.uid() IS NOT NULL AND (
            uploaded_by = auth.uid()
            OR public.is_admin(auth.uid())
        )
    );

-- 3. Bucket-scoped storage.objects RLS policies ONLY for 'project-lead-commercial'
-- Path format: commercial/<task_id>/<auth.uid()>/<file_id>_<sanitized_file_name>
DROP POLICY IF EXISTS "Authenticated users can upload to project-lead-commercial" ON storage.objects;
CREATE POLICY "Authenticated users can upload to project-lead-commercial"
    ON storage.objects FOR INSERT
    TO authenticated
    WITH CHECK (
        bucket_id = 'project-lead-commercial'
        AND auth.uid() IS NOT NULL
        AND (storage.foldername(name))[1] = 'commercial'
        AND (storage.foldername(name))[3] = auth.uid()::text
    );

DROP POLICY IF EXISTS "Authorized users can read project-lead-commercial" ON storage.objects;
CREATE POLICY "Authorized users can read project-lead-commercial"
    ON storage.objects FOR SELECT
    TO authenticated
    USING (
        bucket_id = 'project-lead-commercial'
        AND auth.uid() IS NOT NULL
        AND (
            (storage.foldername(name))[3] = auth.uid()::text
            OR public.is_admin(auth.uid())
            OR EXISTS (
                SELECT 1
                FROM public.project_lead_commercial_files f
                JOIN public.task_access ta ON ta.task_id = f.task_id
                WHERE f.storage_path = name
                  AND f.deleted_at IS NULL
                  AND ta.user_id = auth.uid()
            )
        )
    );

DROP POLICY IF EXISTS "Uploaders or admins can update project-lead-commercial" ON storage.objects;
CREATE POLICY "Uploaders or admins can update project-lead-commercial"
    ON storage.objects FOR UPDATE
    TO authenticated
    USING (
        bucket_id = 'project-lead-commercial'
        AND auth.uid() IS NOT NULL
        AND (
            (storage.foldername(name))[3] = auth.uid()::text
            OR public.is_admin(auth.uid())
        )
    )
    WITH CHECK (
        bucket_id = 'project-lead-commercial'
        AND auth.uid() IS NOT NULL
        AND (
            (storage.foldername(name))[3] = auth.uid()::text
            OR public.is_admin(auth.uid())
        )
    );

DROP POLICY IF EXISTS "Uploaders or admins can delete project-lead-commercial" ON storage.objects;
CREATE POLICY "Uploaders or admins can delete project-lead-commercial"
    ON storage.objects FOR DELETE
    TO authenticated
    USING (
        bucket_id = 'project-lead-commercial'
        AND auth.uid() IS NOT NULL
        AND (
            (storage.foldername(name))[3] = auth.uid()::text
            OR public.is_admin(auth.uid())
        )
    );
