-- 055_commercial_lead_duplicate_prevention.sql
-- Concurrency-safe database duplicate prevention for Project Lead -> Commercial rows.
-- Uniqueness rule (case-insensitive, space-normalized, formatting-normalized mobile):
--   Block when ALL 4 normalized fields match an active Commercial record:
--     1. Company Name
--     2. Address
--     3. Mobile Number
--     4. Service
--   Allow when Service (or Address / Mobile Number / Company Name) is different.
-- Preserves all historical records, Student entries, and existing RLS policies untouched.

-- 1. Text normalization helper (trim, collapse whitespace, lowercase)
CREATE OR REPLACE FUNCTION public.normalize_commercial_lead_text(raw TEXT)
RETURNS TEXT AS $$
    SELECT LOWER(REGEXP_REPLACE(BTRIM(COALESCE(raw, '')), '\s+', ' ', 'g'));
$$ LANGUAGE SQL IMMUTABLE;

-- 2. Mobile normalization helper (digits only, stripping optional leading +91 / 0 for 10-digit numbers)
CREATE OR REPLACE FUNCTION public.normalize_commercial_lead_mobile(raw TEXT)
RETURNS TEXT AS $$
DECLARE
    digits TEXT := REGEXP_REPLACE(COALESCE(raw, ''), '[^0-9]', '', 'g');
BEGIN
    IF LENGTH(digits) = 12 AND LEFT(digits, 2) = '91' THEN
        RETURN SUBSTRING(digits FROM 3);
    END IF;
    IF LENGTH(digits) = 11 AND LEFT(digits, 1) = '0' THEN
        RETURN SUBSTRING(digits FROM 2);
    END IF;
    RETURN digits;
END;
$$ LANGUAGE plpgsql IMMUTABLE;

-- 3. Safe JSON field extractor for '__COMMERCIAL_JSON__:{...}' metadata in short_notes
CREATE OR REPLACE FUNCTION public.extract_commercial_json_field(
    raw_notes TEXT,
    field_name TEXT
)
RETURNS TEXT AS $$
BEGIN
    IF COALESCE(raw_notes, '') NOT LIKE '__COMMERCIAL_JSON__:%' THEN
        RETURN '';
    END IF;
    RETURN COALESCE(SUBSTRING(raw_notes FROM 21)::jsonb ->> field_name, '');
EXCEPTION
    WHEN OTHERS THEN
        RETURN '';
END;
$$ LANGUAGE plpgsql IMMUTABLE;

-- 4. Canonical composite duplicate key helper for Commercial rows
CREATE OR REPLACE FUNCTION public.commercial_lead_duplicate_key(
    row_company_name TEXT,
    row_name TEXT,
    row_mobile_number TEXT,
    row_location_link TEXT,
    row_short_notes TEXT
)
RETURNS TEXT AS $$
DECLARE
    eff_company TEXT := COALESCE(NULLIF(BTRIM(row_company_name), ''), NULLIF(BTRIM(row_name), ''), '');
    eff_address TEXT := public.extract_commercial_json_field(row_short_notes, 'address');
    eff_service TEXT := COALESCE(
        NULLIF(BTRIM(row_location_link), ''),
        public.extract_commercial_json_field(row_short_notes, 'service'),
        ''
    );
BEGIN
    RETURN (
        public.normalize_commercial_lead_text(eff_company) || '|' ||
        public.normalize_commercial_lead_text(eff_address) || '|' ||
        public.normalize_commercial_lead_mobile(row_mobile_number) || '|' ||
        public.normalize_commercial_lead_text(eff_service)
    );
END;
$$ LANGUAGE plpgsql IMMUTABLE;

GRANT EXECUTE ON FUNCTION public.normalize_commercial_lead_text(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.normalize_commercial_lead_mobile(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.extract_commercial_json_field(TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.commercial_lead_duplicate_key(TEXT, TEXT, TEXT, TEXT, TEXT) TO authenticated;

-- 5. Non-unique expression index for fast duplicate lookups without failing on historical data
CREATE INDEX IF NOT EXISTS idx_project_lead_commercial_dedupe_lookup
    ON public.project_lead_entries (
        task_id,
        public.commercial_lead_duplicate_key(company_name, name, mobile_number, location_link, short_notes)
    )
    WHERE deleted_at IS NULL
      AND (area = '__COMMERCIAL__' OR COALESCE(short_notes, '') LIKE '__COMMERCIAL_JSON__:%');

-- 6. Concurrency-safe BEFORE INSERT OR UPDATE trigger preventing new duplicates
CREATE OR REPLACE FUNCTION public.enforce_commercial_lead_uniqueness()
RETURNS TRIGGER AS $$
DECLARE
    new_key TEXT;
    old_key TEXT;
BEGIN
    -- Ignore non-Commercial (Student) rows and soft-deleted rows
    IF NOT public.is_commercial_project_lead_row(NEW.area, NEW.short_notes)
       OR NEW.deleted_at IS NOT NULL THEN
        RETURN NEW;
    END IF;

    new_key := public.commercial_lead_duplicate_key(
        NEW.company_name,
        NEW.name,
        NEW.mobile_number,
        NEW.location_link,
        NEW.short_notes
    );

    -- On UPDATE of an already-active row, allow edits that do not alter the 4-field duplicate key (e.g. Status / District edits)
    IF TG_OP = 'UPDATE' AND OLD.deleted_at IS NULL THEN
        old_key := public.commercial_lead_duplicate_key(
            OLD.company_name,
            OLD.name,
            OLD.mobile_number,
            OLD.location_link,
            OLD.short_notes
        );
        IF new_key = old_key THEN
            RETURN NEW;
        END IF;
    END IF;

    -- Serialize concurrent writes targeting the same task + normalized 4-field lead key
    PERFORM pg_advisory_xact_lock(hashtext(NEW.task_id::TEXT || '|' || new_key));

    IF EXISTS (
        SELECT 1
        FROM public.project_lead_entries e
        WHERE e.id <> NEW.id
          AND e.task_id = NEW.task_id
          AND e.deleted_at IS NULL
          AND public.is_commercial_project_lead_row(e.area, e.short_notes)
          AND public.commercial_lead_duplicate_key(
              e.company_name,
              e.name,
              e.mobile_number,
              e.location_link,
              e.short_notes
          ) = new_key
    ) THEN
        RAISE EXCEPTION 'This Commercial lead already exists with the same company name, address, mobile number, and service.'
            USING ERRCODE = '23505';
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_enforce_commercial_lead_uniqueness ON public.project_lead_entries;
CREATE TRIGGER trg_enforce_commercial_lead_uniqueness
    BEFORE INSERT OR UPDATE ON public.project_lead_entries
    FOR EACH ROW
    EXECUTE FUNCTION public.enforce_commercial_lead_uniqueness();
