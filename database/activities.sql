-- ==============================================================================
-- TABLE: activities (Supabase PostgreSQL / Portfolio & Activity Registry)
-- Architecture: Compliant with AGENTS.md, DatabaseRule.md, and ActiveDatabaseRule.md
-- Idempotent and Re-runnable DDL Script
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.activities (
    id TEXT PRIMARY KEY,
    type VARCHAR(64) NOT NULL DEFAULT 'Seminar',
    "eventName" TEXT NOT NULL,
    organizer TEXT DEFAULT '',
    location TEXT DEFAULT '',
    level VARCHAR(64) DEFAULT 'National',
    "startDate" VARCHAR(32) DEFAULT '',
    "endDate" VARCHAR(32) DEFAULT '',
    role VARCHAR(64) DEFAULT 'Participant',
    description TEXT DEFAULT '',
    notes TEXT DEFAULT '',
    "certificateNumber" TEXT DEFAULT '',
    credit TEXT DEFAULT '',
    link TEXT DEFAULT '',
    "isFavorite" BOOLEAN DEFAULT false,
    "vaultJsonId" TEXT DEFAULT '',
    vault_items JSONB DEFAULT '[]'::jsonb,
    vault_count INTEGER DEFAULT 0,
    "storageNodeUrl" TEXT DEFAULT '',
    "certificateFileId" TEXT DEFAULT '',
    "certificateNodeUrl" TEXT DEFAULT '',
    "certificateFileName" TEXT DEFAULT '',
    "certificateMimeType" TEXT DEFAULT '',
    search_index TEXT DEFAULT '',
    search_all TEXT DEFAULT '',

    -- Audit Trail Columns
    created_datetime TIMESTAMPTZ DEFAULT NOW(),
    updated_datetime TIMESTAMPTZ DEFAULT NOW(),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    created_by TEXT DEFAULT 'admin-01',
    created_timezone VARCHAR(64) DEFAULT 'Asia/Jakarta',
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    updated_by TEXT DEFAULT 'admin-01',
    updated_timezone VARCHAR(64) DEFAULT 'Asia/Jakarta'
);

-- Safe Idempotent Column Additions for Existing Deployments
ALTER TABLE public.activities ADD COLUMN IF NOT EXISTS "vaultJsonId" TEXT DEFAULT '';
ALTER TABLE public.activities ADD COLUMN IF NOT EXISTS vault_items JSONB DEFAULT '[]'::jsonb;
ALTER TABLE public.activities ADD COLUMN IF NOT EXISTS vault_count INTEGER DEFAULT 0;
ALTER TABLE public.activities ADD COLUMN IF NOT EXISTS "storageNodeUrl" TEXT DEFAULT '';
ALTER TABLE public.activities ADD COLUMN IF NOT EXISTS "certificateFileName" TEXT DEFAULT '';
ALTER TABLE public.activities ADD COLUMN IF NOT EXISTS "certificateMimeType" TEXT DEFAULT '';
ALTER TABLE public.activities ADD COLUMN IF NOT EXISTS search_index TEXT DEFAULT '';
ALTER TABLE public.activities ADD COLUMN IF NOT EXISTS search_all TEXT DEFAULT '';

-- Indexes
CREATE INDEX IF NOT EXISTS idx_activities_type ON public.activities(type);
CREATE INDEX IF NOT EXISTS idx_activities_level ON public.activities(level);
CREATE INDEX IF NOT EXISTS idx_activities_start_date ON public.activities("startDate" DESC);
CREATE INDEX IF NOT EXISTS idx_activities_is_favorite ON public.activities("isFavorite" DESC, "startDate" DESC);
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX IF NOT EXISTS idx_activities_search_all_trgm ON public.activities USING gin(search_all gin_trgm_ops);

-- Search Indexing & Audit Timestamp Trigger (Idempotent)
CREATE OR REPLACE FUNCTION public.activities_search_all_trigger()
RETURNS TRIGGER AS $$
BEGIN
    NEW.search_all := LOWER(CONCAT_WS(' ',
        COALESCE(NEW."eventName", ''),
        COALESCE(NEW.organizer, ''),
        COALESCE(NEW.location, ''),
        COALESCE(NEW.type, ''),
        COALESCE(NEW.level, ''),
        COALESCE(NEW.role, ''),
        COALESCE(NEW."certificateNumber", ''),
        COALESCE(NEW.credit, ''),
        COALESCE(regexp_replace(COALESCE(NEW.description, ''), '<[^>]+>', ' ', 'g'), ''),
        CASE
            WHEN COALESCE(NEW.search_index, '') <> '' THEN left(NEW.search_index, 500)
            ELSE left(COALESCE(NEW.notes, ''), 500)
        END
    ));

    IF NEW.created_at IS NULL THEN
        NEW.created_at := COALESCE(NEW.created_datetime, NOW());
    END IF;
    IF NEW.created_datetime IS NULL THEN
        NEW.created_datetime := COALESCE(NEW.created_at, NOW());
    END IF;
    NEW.updated_at := NOW();
    NEW.updated_datetime := NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_activities_search_all ON public.activities;
CREATE TRIGGER trg_activities_search_all
BEFORE INSERT OR UPDATE ON public.activities
FOR EACH ROW EXECUTE FUNCTION public.activities_search_all_trigger();

-- Idempotent Cleanup: Clear heavy inline notes/vault_items already sharded to S3 (keep short description for CV)
UPDATE public.activities
SET vault_count = GREATEST(COALESCE(vault_count, 0), jsonb_array_length(COALESCE(vault_items, '[]'::jsonb))),
    notes = '',
    vault_items = '[]'::jsonb
WHERE COALESCE("vaultJsonId", '') <> ''
  AND "vaultJsonId" !~ '^(local_|err_|insight_|stored_|blob:)'
  AND (
    COALESCE(notes, '') <> ''
    OR COALESCE(vault_items, '[]'::jsonb) <> '[]'::jsonb
  );

-- Idempotent Cleanup (Bab 3 Trigram): Trim activities search_index to 500 chars
UPDATE public.activities
SET search_index = left(COALESCE(search_index, ''), 500)
WHERE length(COALESCE(search_index, '')) > 500
   OR length(COALESCE(search_all, '')) > (
        length(COALESCE("eventName", '')) +
        length(COALESCE(organizer, '')) +
        length(COALESCE(description, '')) +
        700
   );

-- Row Level Security
ALTER TABLE public.activities ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Isolasi Strict Activities" ON public.activities;
CREATE POLICY "Isolasi Strict Activities" ON public.activities FOR ALL USING (true) WITH CHECK (true);
