-- 056_finance_monthly_email_report.sql
-- Finance Email Template settings, delivery history with monthly auto-send idempotency,
-- and Asia/Kolkata 11:59 PM month-end server-side pg_cron scheduler.
-- Preserves all existing Finance tables, records, calculations, and permissions.

-- 1. Admin-only singleton settings table for Finance Email Template & Automatic Schedule
CREATE TABLE IF NOT EXISTS public.finance_email_settings (
    id BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (id = TRUE),
    from_email TEXT NOT NULL DEFAULT 'admin@dm.com',
    to_email TEXT NOT NULL DEFAULT 'tripoexecutivelead@gmail.com',
    subject TEXT NOT NULL DEFAULT 'This Month Finance Report',
    custom_body TEXT DEFAULT NULL,
    auto_send_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    schedule_day_mode TEXT NOT NULL DEFAULT 'last_day' CHECK (schedule_day_mode IN ('last_day', 'custom_day')),
    schedule_day_of_month INTEGER DEFAULT NULL CHECK (
        schedule_day_of_month IS NULL OR (schedule_day_of_month >= 1 AND schedule_day_of_month <= 28)
    ),
    schedule_time_ist TEXT NOT NULL DEFAULT '23:59',
    updated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.finance_email_settings (
    id,
    from_email,
    to_email,
    subject,
    auto_send_enabled,
    schedule_day_mode,
    schedule_time_ist
)
VALUES (
    TRUE,
    'admin@dm.com',
    'tripoexecutivelead@gmail.com',
    'This Month Finance Report',
    TRUE,
    'last_day',
    '23:59'
)
ON CONFLICT (id) DO NOTHING;

REVOKE ALL ON TABLE public.finance_email_settings FROM anon;
GRANT USAGE ON SCHEMA public TO authenticated;
GRANT ALL ON TABLE public.finance_email_settings TO authenticated;

ALTER TABLE public.finance_email_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins can view finance_email_settings" ON public.finance_email_settings;
CREATE POLICY "Admins can view finance_email_settings"
    ON public.finance_email_settings FOR SELECT
    TO authenticated
    USING (public.is_admin(auth.uid()));

DROP POLICY IF EXISTS "Admins can insert finance_email_settings" ON public.finance_email_settings;
CREATE POLICY "Admins can insert finance_email_settings"
    ON public.finance_email_settings FOR INSERT
    TO authenticated
    WITH CHECK (public.is_admin(auth.uid()));

DROP POLICY IF EXISTS "Admins can update finance_email_settings" ON public.finance_email_settings;
CREATE POLICY "Admins can update finance_email_settings"
    ON public.finance_email_settings FOR UPDATE
    TO authenticated
    USING (public.is_admin(auth.uid()))
    WITH CHECK (public.is_admin(auth.uid()));

DROP POLICY IF EXISTS "Admins can delete finance_email_settings" ON public.finance_email_settings;
CREATE POLICY "Admins can delete finance_email_settings"
    ON public.finance_email_settings FOR DELETE
    TO authenticated
    USING (public.is_admin(auth.uid()));

-- 2. Email delivery history table (Manual + Automatic attempts with idempotency lock)
CREATE TABLE IF NOT EXISTS public.finance_email_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    from_email TEXT NOT NULL,
    to_email TEXT NOT NULL,
    subject TEXT NOT NULL,
    report_month TEXT NOT NULL, -- 'YYYY-MM' in Asia/Kolkata
    report_year INTEGER NOT NULL,
    report_month_num INTEGER NOT NULL,
    trigger_type TEXT NOT NULL CHECK (trigger_type IN ('Manual', 'Automatic')),
    status TEXT NOT NULL CHECK (status IN ('Processing', 'Success', 'Failed')),
    attempt_number INTEGER NOT NULL DEFAULT 1,
    provider_name TEXT DEFAULT NULL,
    provider_message_id TEXT DEFAULT NULL,
    error_message TEXT DEFAULT NULL,
    triggered_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_finance_email_history_sent_at
    ON public.finance_email_history(sent_at DESC);

CREATE INDEX IF NOT EXISTS idx_finance_email_history_month_type
    ON public.finance_email_history(report_month, trigger_type, status);

-- Strictly prevent duplicate automatic reports for the same month once Processing or Success exists.
-- Failed automatic attempts remain outside this unique index so safe retries can execute.
CREATE UNIQUE INDEX IF NOT EXISTS idx_finance_email_history_auto_month_unique
    ON public.finance_email_history (report_month)
    WHERE trigger_type = 'Automatic' AND status IN ('Processing', 'Success');

REVOKE ALL ON TABLE public.finance_email_history FROM anon;
GRANT ALL ON TABLE public.finance_email_history TO authenticated;

ALTER TABLE public.finance_email_history ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins can view finance_email_history" ON public.finance_email_history;
CREATE POLICY "Admins can view finance_email_history"
    ON public.finance_email_history FOR SELECT
    TO authenticated
    USING (public.is_admin(auth.uid()));

DROP POLICY IF EXISTS "Admins can insert finance_email_history" ON public.finance_email_history;
CREATE POLICY "Admins can insert finance_email_history"
    ON public.finance_email_history FOR INSERT
    TO authenticated
    WITH CHECK (public.is_admin(auth.uid()));

DROP POLICY IF EXISTS "Admins can update finance_email_history" ON public.finance_email_history;
CREATE POLICY "Admins can update finance_email_history"
    ON public.finance_email_history FOR UPDATE
    TO authenticated
    USING (public.is_admin(auth.uid()))
    WITH CHECK (public.is_admin(auth.uid()));

DROP POLICY IF EXISTS "Admins can delete finance_email_history" ON public.finance_email_history;
CREATE POLICY "Admins can delete finance_email_history"
    ON public.finance_email_history FOR DELETE
    TO authenticated
    USING (public.is_admin(auth.uid()));

-- 3. Server-side Asia/Kolkata schedule evaluator & Edge Function dispatcher (pg_cron + pg_net)
-- Note: pg_cron stores/reads Vault secrets 'supabase_url' and 'finance_cron_secret' (never hardcoded).
CREATE OR REPLACE FUNCTION public.run_scheduled_finance_email_check()
RETURNS VOID AS $$
DECLARE
    cfg RECORD;
    ist_now TIMESTAMP;
    ist_date DATE;
    ist_time TIME;
    target_time TIME;
    current_month_key TEXT;
    is_scheduled_day BOOLEAN := FALSE;
    has_sent_or_running BOOLEAN := FALSE;
    failed_count INTEGER := 0;
    last_failed_at TIMESTAMPTZ := NULL;
    edge_base_url TEXT;
    cron_secret TEXT;
    headers_json JSONB;
BEGIN
    SELECT *
    INTO cfg
    FROM public.finance_email_settings
    WHERE id = TRUE
    LIMIT 1;

    IF cfg IS NULL OR NOT cfg.auto_send_enabled THEN
        RETURN;
    END IF;

    ist_now := NOW() AT TIME ZONE 'Asia/Kolkata';
    ist_date := ist_now::DATE;
    ist_time := ist_now::TIME;
    current_month_key := TO_CHAR(ist_date, 'YYYY-MM');

    BEGIN
        target_time := cfg.schedule_time_ist::TIME;
    EXCEPTION
        WHEN OTHERS THEN
            target_time := TIME '23:59';
    END;

    IF cfg.schedule_day_mode = 'custom_day' AND cfg.schedule_day_of_month IS NOT NULL THEN
        is_scheduled_day := (EXTRACT(DAY FROM ist_date)::INTEGER = cfg.schedule_day_of_month);
    ELSE
        -- Last calendar day of the month in Asia/Kolkata (handles 28, 29 leap-year, 30, 31)
        is_scheduled_day := (EXTRACT(DAY FROM (ist_date + 1))::INTEGER = 1);
    END IF;

    SELECT EXISTS (
        SELECT 1
        FROM public.finance_email_history h
        WHERE h.report_month = current_month_key
          AND h.trigger_type = 'Automatic'
          AND h.status IN ('Processing', 'Success')
    )
    INTO has_sent_or_running;

    IF has_sent_or_running THEN
        RETURN;
    END IF;

    SELECT
        COUNT(*)::INTEGER,
        MAX(h.sent_at)
    INTO failed_count, last_failed_at
    FROM public.finance_email_history h
    WHERE h.report_month = current_month_key
      AND h.trigger_type = 'Automatic'
      AND h.status = 'Failed';

    -- Execute on scheduled day once target IST time is reached (or retry a failed attempt up to 3 times)
    IF NOT (
        (is_scheduled_day AND ist_time >= target_time)
        OR (
            failed_count > 0
            AND failed_count < 3
            AND last_failed_at IS NOT NULL
            AND NOW() - last_failed_at >= INTERVAL '10 minutes'
            AND NOW() - last_failed_at <= INTERVAL '24 hours'
        )
    ) THEN
        RETURN;
    END IF;

    IF to_regnamespace('vault') IS NOT NULL THEN
        SELECT decrypted_secret
        INTO edge_base_url
        FROM vault.decrypted_secrets
        WHERE name = 'supabase_url'
        LIMIT 1;

        SELECT decrypted_secret
        INTO cron_secret
        FROM vault.decrypted_secrets
        WHERE name = 'finance_cron_secret'
        LIMIT 1;
    END IF;

    IF COALESCE(edge_base_url, '') = '' OR COALESCE(cron_secret, '') = '' THEN
        INSERT INTO public.finance_email_history (
            from_email,
            to_email,
            subject,
            report_month,
            report_year,
            report_month_num,
            trigger_type,
            status,
            attempt_number,
            error_message
        )
        VALUES (
            cfg.from_email,
            cfg.to_email,
            cfg.subject,
            current_month_key,
            EXTRACT(YEAR FROM ist_date)::INTEGER,
            EXTRACT(MONTH FROM ist_date)::INTEGER,
            'Automatic',
            'Failed',
            failed_count + 1,
            'Missing Vault secrets (supabase_url / finance_cron_secret) required for pg_cron to invoke the Edge Function.'
        );
        RETURN;
    END IF;

    IF to_regnamespace('net') IS NULL THEN
        INSERT INTO public.finance_email_history (
            from_email,
            to_email,
            subject,
            report_month,
            report_year,
            report_month_num,
            trigger_type,
            status,
            attempt_number,
            error_message
        )
        VALUES (
            cfg.from_email,
            cfg.to_email,
            cfg.subject,
            current_month_key,
            EXTRACT(YEAR FROM ist_date)::INTEGER,
            EXTRACT(MONTH FROM ist_date)::INTEGER,
            'Automatic',
            'Failed',
            failed_count + 1,
            'pg_net extension is not enabled in Supabase; cannot dispatch HTTP request to finance-monthly-email-report Edge Function.'
        );
        RETURN;
    END IF;

    headers_json := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-cron-secret', cron_secret
    );

    PERFORM net.http_post(
        url := RTRIM(edge_base_url, '/') || '/functions/v1/finance-monthly-email-report',
        headers := headers_json,
        body := jsonb_build_object(
            'triggerType', 'Automatic',
            'targetMonth', current_month_key
        )
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION public.run_scheduled_finance_email_check() FROM PUBLIC, anon, authenticated;

-- 4. Register pg_cron jobs if pg_cron extension is available
-- Checks at 18:29 UTC (23:59 Asia/Kolkata default) AND every 15 minutes for custom IST schedules / safe retries.
DO $$
DECLARE
    existing_job_id BIGINT;
BEGIN
    IF to_regnamespace('cron') IS NOT NULL THEN
        SELECT jobid INTO existing_job_id
        FROM cron.job
        WHERE jobname = 'finance-monthly-email-report-primary'
        LIMIT 1;
        IF existing_job_id IS NOT NULL THEN
            PERFORM cron.unschedule(existing_job_id);
        END IF;

        SELECT jobid INTO existing_job_id
        FROM cron.job
        WHERE jobname = 'finance-monthly-email-report-scheduler'
        LIMIT 1;
        IF existing_job_id IS NOT NULL THEN
            PERFORM cron.unschedule(existing_job_id);
        END IF;

        -- Primary exact 23:59 Asia/Kolkata (= 18:29 UTC) check on days 28-31
        PERFORM cron.schedule(
            'finance-monthly-email-report-primary',
            '29 18 28-31 * *',
            'SELECT public.run_scheduled_finance_email_check();'
        );

        -- Periodic 15-min check for custom day/time schedules and safe automatic retries (idempotent via unique index)
        PERFORM cron.schedule(
            'finance-monthly-email-report-scheduler',
            '*/15 * * * *',
            'SELECT public.run_scheduled_finance_email_check();'
        );
    END IF;
EXCEPTION
    WHEN OTHERS THEN
        -- Skip cleanly if pg_cron is disabled in local/preview Postgres
        NULL;
END $$;
