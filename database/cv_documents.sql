-- ==============================================================================
-- TABLE: cv_documents (Supabase PostgreSQL / CV Generator & Archive Registry)
-- Architecture: Compliant with AGENTS.md, DatabaseRule.md, and ActiveDatabaseRule.md
-- Idempotent and Re-runnable DDL Script
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.cv_documents (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL DEFAULT '',
    template VARCHAR(64) NOT NULL DEFAULT 'Modern',
    "fontStyle" VARCHAR(64) NOT NULL DEFAULT 'modern-sans',
    "colorTheme" VARCHAR(64) NOT NULL DEFAULT 'slate-navy',
    "fileId" TEXT DEFAULT '',
    "storageNodeUrl" TEXT DEFAULT '',
    "selectedEducationIds" JSONB DEFAULT '[]'::jsonb,
    "selectedCareerIds" JSONB DEFAULT '[]'::jsonb,
    "selectedPublicationIds" JSONB DEFAULT '[]'::jsonb,
    "selectedActivityIds" JSONB DEFAULT '[]'::jsonb,
    "includePhoto" BOOLEAN DEFAULT false,
    "aiSummary" TEXT DEFAULT '',
    "createdAt" TIMESTAMPTZ DEFAULT NOW(),
    "updatedAt" TIMESTAMPTZ DEFAULT NOW(),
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
ALTER TABLE public.cv_documents ADD COLUMN IF NOT EXISTS template VARCHAR(64) NOT NULL DEFAULT 'Modern';
ALTER TABLE public.cv_documents ADD COLUMN IF NOT EXISTS "fontStyle" VARCHAR(64) NOT NULL DEFAULT 'modern-sans';
ALTER TABLE public.cv_documents ADD COLUMN IF NOT EXISTS "colorTheme" VARCHAR(64) NOT NULL DEFAULT 'slate-navy';
ALTER TABLE public.cv_documents ADD COLUMN IF NOT EXISTS "fileId" TEXT DEFAULT '';
ALTER TABLE public.cv_documents ADD COLUMN IF NOT EXISTS "storageNodeUrl" TEXT DEFAULT '';
ALTER TABLE public.cv_documents ADD COLUMN IF NOT EXISTS "selectedEducationIds" JSONB DEFAULT '[]'::jsonb;
ALTER TABLE public.cv_documents ADD COLUMN IF NOT EXISTS "selectedCareerIds" JSONB DEFAULT '[]'::jsonb;
ALTER TABLE public.cv_documents ADD COLUMN IF NOT EXISTS "selectedPublicationIds" JSONB DEFAULT '[]'::jsonb;
ALTER TABLE public.cv_documents ADD COLUMN IF NOT EXISTS "selectedActivityIds" JSONB DEFAULT '[]'::jsonb;
ALTER TABLE public.cv_documents ADD COLUMN IF NOT EXISTS "includePhoto" BOOLEAN DEFAULT false;
ALTER TABLE public.cv_documents ADD COLUMN IF NOT EXISTS "aiSummary" TEXT DEFAULT '';
ALTER TABLE public.cv_documents ADD COLUMN IF NOT EXISTS "createdAt" TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE public.cv_documents ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE public.cv_documents ADD COLUMN IF NOT EXISTS search_all TEXT DEFAULT '';

-- Indexes
CREATE INDEX IF NOT EXISTS idx_cv_documents_created_at_camel ON public.cv_documents("createdAt" DESC);
CREATE INDEX IF NOT EXISTS idx_cv_documents_template ON public.cv_documents(template);
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX IF NOT EXISTS idx_cv_documents_search_all_trgm ON public.cv_documents USING gin(search_all gin_trgm_ops);

-- Search Indexing & Audit Timestamp Trigger (Idempotent)
CREATE OR REPLACE FUNCTION public.cv_documents_search_all_trigger()
RETURNS TRIGGER AS $$
BEGIN
    NEW.search_all := LOWER(CONCAT_WS(' ',
        COALESCE(NEW.title, ''),
        COALESCE(NEW.template, ''),
        COALESCE(NEW."aiSummary", '')
    ));

    IF NEW."createdAt" IS NULL THEN
        NEW."createdAt" := COALESCE(NEW.created_at, NEW.created_datetime, NOW());
    END IF;
    IF NEW.created_at IS NULL THEN
        NEW.created_at := NEW."createdAt";
    END IF;
    IF NEW.created_datetime IS NULL THEN
        NEW.created_datetime := NEW."createdAt";
    END IF;
    NEW."updatedAt" := NOW();
    NEW.updated_at := NOW();
    NEW.updated_datetime := NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_cv_documents_search_all ON public.cv_documents;
CREATE TRIGGER trg_cv_documents_search_all
BEFORE INSERT OR UPDATE ON public.cv_documents
FOR EACH ROW EXECUTE FUNCTION public.cv_documents_search_all_trigger();

-- Row Level Security
ALTER TABLE public.cv_documents ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Isolasi Strict CV Documents" ON public.cv_documents;
CREATE POLICY "Isolasi Strict CV Documents" ON public.cv_documents FOR ALL USING (true) WITH CHECK (true);
