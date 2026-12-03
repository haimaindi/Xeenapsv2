-- ==============================================================================
-- TABLE: publications (Supabase PostgreSQL / Master Publications Registry)
-- Architecture: Compliant with AGENTS.md, DatabaseRule.md, and ActiveDatabaseRule.md
-- Idempotent and Re-runnable DDL Script
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.publications (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    authors TEXT[] DEFAULT '{}',
    "authorList" JSONB DEFAULT '[]'::jsonb,
    type VARCHAR(64) DEFAULT 'Journal',
    status VARCHAR(32) DEFAULT 'Draft',
    "publisherName" TEXT DEFAULT '',
    "researchDomain" TEXT DEFAULT '',
    affiliation TEXT DEFAULT '',
    indexing VARCHAR(64) DEFAULT '',
    quartile VARCHAR(32) DEFAULT '',
    doi TEXT DEFAULT '',
    issn_isbn TEXT DEFAULT '',
    volume VARCHAR(32) DEFAULT '',
    issue VARCHAR(32) DEFAULT '',
    pages VARCHAR(32) DEFAULT '',
    year VARCHAR(16) DEFAULT '',
    "submissionDate" VARCHAR(32) DEFAULT '',
    "acceptanceDate" VARCHAR(32) DEFAULT '',
    "publicationDate" VARCHAR(32) DEFAULT '',
    "brainstormingId" TEXT DEFAULT '',
    "libraryId" TEXT DEFAULT '',
    "manuscriptLink" TEXT DEFAULT '',
    abstract TEXT DEFAULT '',
    keywords TEXT[] DEFAULT '{}',
    remarks TEXT DEFAULT '',
    "isFavorite" BOOLEAN DEFAULT false,
    "vaultJsonId" TEXT DEFAULT '',
    vault_items JSONB DEFAULT '[]'::jsonb,
    "storageNodeUrl" TEXT DEFAULT '',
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
ALTER TABLE public.publications ADD COLUMN IF NOT EXISTS "authorList" JSONB DEFAULT '[]'::jsonb;
ALTER TABLE public.publications ADD COLUMN IF NOT EXISTS "vaultJsonId" TEXT DEFAULT '';
ALTER TABLE public.publications ADD COLUMN IF NOT EXISTS vault_items JSONB DEFAULT '[]'::jsonb;
ALTER TABLE public.publications ADD COLUMN IF NOT EXISTS "storageNodeUrl" TEXT DEFAULT '';
ALTER TABLE public.publications ADD COLUMN IF NOT EXISTS search_index TEXT DEFAULT '';
ALTER TABLE public.publications ADD COLUMN IF NOT EXISTS search_all TEXT DEFAULT '';
ALTER TABLE public.publications ALTER COLUMN quartile TYPE VARCHAR(32);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_publications_type ON public.publications(type);
CREATE INDEX IF NOT EXISTS idx_publications_status ON public.publications(status);
CREATE INDEX IF NOT EXISTS idx_publications_indexing ON public.publications(indexing);
CREATE INDEX IF NOT EXISTS idx_publications_year ON public.publications(year DESC);
CREATE INDEX IF NOT EXISTS idx_publications_created_at ON public.publications(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_publications_is_favorite ON public.publications("isFavorite");
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX IF NOT EXISTS idx_publications_search_all_trgm ON public.publications USING gin(search_all gin_trgm_ops);

-- Search Indexing & Audit Timestamp Trigger (Idempotent)
CREATE OR REPLACE FUNCTION public.publications_search_all_trigger()
RETURNS TRIGGER AS $$
BEGIN
    NEW.search_all := LOWER(CONCAT_WS(' ',
        COALESCE(NEW.title, ''),
        COALESCE(array_to_string(NEW.authors, ' '), ''),
        regexp_replace(COALESCE(NEW."authorList"::text, ''), '[\[\]"{}:]', ' ', 'g'),
        COALESCE(NEW.type, ''),
        COALESCE(NEW.status, ''),
        COALESCE(NEW."publisherName", ''),
        COALESCE(NEW."researchDomain", ''),
        COALESCE(NEW.affiliation, ''),
        COALESCE(NEW.indexing, ''),
        COALESCE(NEW.quartile, ''),
        COALESCE(NEW.doi, ''),
        COALESCE(NEW.issn_isbn, ''),
        COALESCE(NEW.year, ''),
        COALESCE(array_to_string(NEW.keywords, ' '), ''),
        CASE
            WHEN COALESCE(NEW.search_index, '') <> '' THEN left(NEW.search_index, 700)
            ELSE left(CONCAT_WS(' ', COALESCE(NEW.abstract, ''), COALESCE(NEW.remarks, '')), 700)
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

DROP TRIGGER IF EXISTS trg_publications_search_all ON public.publications;
CREATE TRIGGER trg_publications_search_all
BEFORE INSERT OR UPDATE ON public.publications
FOR EACH ROW EXECUTE FUNCTION public.publications_search_all_trigger();

-- Idempotent Cleanup: Clear heavy inline fields already sharded to S3
UPDATE public.publications
SET abstract = '',
    remarks = '',
    vault_items = '[]'::jsonb
WHERE COALESCE("vaultJsonId", '') <> ''
  AND "vaultJsonId" !~ '^(local_|err_|insight_|stored_|blob:)'
  AND (
    COALESCE(abstract, '') <> ''
    OR COALESCE(remarks, '') <> ''
    OR COALESCE(vault_items, '[]'::jsonb) <> '[]'::jsonb
  );

-- Idempotent Cleanup (Bab 3 Trigram): Trim publications search_index to 700 chars
UPDATE public.publications
SET search_index = left(COALESCE(search_index, ''), 700)
WHERE length(COALESCE(search_index, '')) > 700
   OR length(COALESCE(search_all, '')) > (
        length(COALESCE(title, '')) +
        length(COALESCE(array_to_string(authors, ' '), '')) +
        length(COALESCE("publisherName", '')) +
        length(COALESCE(array_to_string(keywords, ' '), '')) +
        950
   );

-- Row Level Security
ALTER TABLE public.publications ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Isolasi Strict Publications" ON public.publications;
CREATE POLICY "Isolasi Strict Publications" ON public.publications FOR ALL USING (true) WITH CHECK (true);
