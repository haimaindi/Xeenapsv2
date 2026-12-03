-- ==============================================================================
-- TABLE: saved_literature (Supabase PostgreSQL)
-- Compliant with AGENTS.md, GUIDANCE/DatabaseRule.md, and ActiveDatabaseRule.md
-- Idempotent and Re-runnable DDL Script for Marked/Pinned Literature
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.saved_literature (
    id TEXT PRIMARY KEY
);

-- Business Columns for saved_literature
ALTER TABLE public.saved_literature ADD COLUMN IF NOT EXISTS title TEXT NOT NULL DEFAULT '';
ALTER TABLE public.saved_literature ADD COLUMN IF NOT EXISTS authors JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE public.saved_literature ADD COLUMN IF NOT EXISTS year INTEGER DEFAULT 0;
ALTER TABLE public.saved_literature ADD COLUMN IF NOT EXISTS doi TEXT DEFAULT '';
ALTER TABLE public.saved_literature ADD COLUMN IF NOT EXISTS venue TEXT DEFAULT '';
ALTER TABLE public.saved_literature ADD COLUMN IF NOT EXISTS "citationCount" INTEGER DEFAULT 0;
ALTER TABLE public.saved_literature ADD COLUMN IF NOT EXISTS abstract TEXT DEFAULT '';
ALTER TABLE public.saved_literature ADD COLUMN IF NOT EXISTS "isOpenAccess" BOOLEAN DEFAULT false;
ALTER TABLE public.saved_literature ADD COLUMN IF NOT EXISTS "pdfUrl" TEXT DEFAULT '';
ALTER TABLE public.saved_literature ADD COLUMN IF NOT EXISTS "oaUrl" TEXT DEFAULT '';
ALTER TABLE public.saved_literature ADD COLUMN IF NOT EXISTS url TEXT DEFAULT '';
ALTER TABLE public.saved_literature ADD COLUMN IF NOT EXISTS "sourceApi" VARCHAR(64) DEFAULT 'Global';
ALTER TABLE public.saved_literature ADD COLUMN IF NOT EXISTS "savedAt" TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE public.saved_literature ADD COLUMN IF NOT EXISTS lit_json_id TEXT DEFAULT '';
ALTER TABLE public.saved_literature ADD COLUMN IF NOT EXISTS storage_node_url TEXT DEFAULT '';
ALTER TABLE public.saved_literature ADD COLUMN IF NOT EXISTS search_index TEXT DEFAULT '';
ALTER TABLE public.saved_literature ADD COLUMN IF NOT EXISTS search_all TEXT;

-- 8 Mandatory Audit Trail Columns (Xeenaps Standard)
ALTER TABLE public.saved_literature ADD COLUMN IF NOT EXISTS created_datetime TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE public.saved_literature ADD COLUMN IF NOT EXISTS updated_datetime TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE public.saved_literature ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE public.saved_literature ADD COLUMN IF NOT EXISTS created_by TEXT DEFAULT 'admin-01';
ALTER TABLE public.saved_literature ADD COLUMN IF NOT EXISTS created_timezone VARCHAR(64) DEFAULT 'Asia/Jakarta';
ALTER TABLE public.saved_literature ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE public.saved_literature ADD COLUMN IF NOT EXISTS updated_by TEXT DEFAULT 'admin-01';
ALTER TABLE public.saved_literature ADD COLUMN IF NOT EXISTS updated_timezone VARCHAR(64) DEFAULT 'Asia/Jakarta';

-- Indexes for Fast Anti-Full-Table-Scan Lookup, Filtering, and Pagination
CREATE INDEX IF NOT EXISTS idx_saved_literature_saved_at ON public.saved_literature("savedAt" DESC);
CREATE INDEX IF NOT EXISTS idx_saved_literature_year ON public.saved_literature(year);
CREATE INDEX IF NOT EXISTS idx_saved_literature_doi ON public.saved_literature(doi);

CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX IF NOT EXISTS idx_saved_literature_search_all_trgm ON public.saved_literature USING gin(search_all gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_saved_literature_title_trgm ON public.saved_literature USING gin(title gin_trgm_ops);

-- Search Text Generation Trigger (Idempotent)
CREATE OR REPLACE FUNCTION public.saved_literature_search_trigger()
RETURNS TRIGGER AS $$
BEGIN
    NEW.search_all := LOWER(CONCAT_WS(' ',
        COALESCE(NEW.title, ''),
        COALESCE(NEW.venue, ''),
        COALESCE(NEW.doi, ''),
        regexp_replace(COALESCE(NEW.authors::text, ''), '[\[\]"{}]', ' ', 'g'),
        CASE
            WHEN COALESCE(NEW.search_index, '') <> '' THEN left(NEW.search_index, 400)
            ELSE left(COALESCE(NEW.abstract, ''), 400)
        END
    ));
    NEW.updated_at := NOW();
    NEW.updated_datetime := NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_saved_literature_search ON public.saved_literature;
CREATE TRIGGER trg_saved_literature_search
BEFORE INSERT OR UPDATE ON public.saved_literature
FOR EACH ROW EXECUTE FUNCTION public.saved_literature_search_trigger();

-- Idempotent Cleanup: Clear inline abstract when already sharded to S3
UPDATE public.saved_literature
SET abstract = ''
WHERE COALESCE(lit_json_id, '') <> ''
  AND lit_json_id !~ '^(local_|err_|insight_|stored_|blob:)'
  AND COALESCE(abstract, '') <> '';

-- Idempotent Cleanup (Bab 3 Trigram): Trim search_index to 400 chars
UPDATE public.saved_literature
SET search_index = left(COALESCE(search_index, ''), 400)
WHERE length(COALESCE(search_index, '')) > 400
   OR length(COALESCE(search_all, '')) > (
        length(COALESCE(title, '')) +
        length(COALESCE(venue, '')) +
        length(COALESCE(authors::text, '')) +
        550
   );

-- Enable RLS with Open Public Policy (Idempotent)
ALTER TABLE public.saved_literature ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Public Full Access on saved_literature" ON public.saved_literature;
CREATE POLICY "Public Full Access on saved_literature"
ON public.saved_literature
FOR ALL
TO public
USING (true)
WITH CHECK (true);
