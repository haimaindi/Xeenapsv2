-- ==============================================================================
-- TABLE: consultations (Supabase PostgreSQL / Unified AI Consultation & Copilot Sessions)
-- Compliant with AGENTS.md, GUIDANCE/DatabaseRule.md, and ActiveDatabaseRule.md
-- Idempotent and Re-runnable DDL Script with Parent-Child CASCADE
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.consultations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid()
);

-- Business Columns
ALTER TABLE public.consultations ADD COLUMN IF NOT EXISTS library_id UUID;
ALTER TABLE public.consultations ADD COLUMN IF NOT EXISTS title TEXT NOT NULL DEFAULT 'New Consultation';
ALTER TABLE public.consultations ADD COLUMN IF NOT EXISTS source_context VARCHAR(32) NOT NULL DEFAULT 'consultation';
ALTER TABLE public.consultations ADD COLUMN IF NOT EXISTS message_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE public.consultations ADD COLUMN IF NOT EXISTS last_message_preview TEXT DEFAULT '';
ALTER TABLE public.consultations ADD COLUMN IF NOT EXISTS session_json_id TEXT DEFAULT '';
ALTER TABLE public.consultations ADD COLUMN IF NOT EXISTS storage_node_url TEXT DEFAULT '';
ALTER TABLE public.consultations ADD COLUMN IF NOT EXISTS messages_json JSONB DEFAULT '[]'::jsonb;
ALTER TABLE public.consultations ADD COLUMN IF NOT EXISTS pinned_quotes JSONB DEFAULT '[]'::jsonb;
ALTER TABLE public.consultations ADD COLUMN IF NOT EXISTS is_favorite BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE public.consultations ADD COLUMN IF NOT EXISTS search_all TEXT;
DROP INDEX IF EXISTS public.idx_consultations_search_vector;
ALTER TABLE public.consultations DROP COLUMN IF EXISTS search_vector;

-- 8 Mandatory Audit Trail Columns (Xeenaps Standard)
ALTER TABLE public.consultations ADD COLUMN IF NOT EXISTS created_datetime TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE public.consultations ADD COLUMN IF NOT EXISTS updated_datetime TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE public.consultations ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE public.consultations ADD COLUMN IF NOT EXISTS created_by TEXT DEFAULT 'admin-01';
ALTER TABLE public.consultations ADD COLUMN IF NOT EXISTS created_timezone VARCHAR(64) DEFAULT 'Asia/Jakarta';
ALTER TABLE public.consultations ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE public.consultations ADD COLUMN IF NOT EXISTS updated_by TEXT DEFAULT 'admin-01';
ALTER TABLE public.consultations ADD COLUMN IF NOT EXISTS updated_timezone VARCHAR(64) DEFAULT 'Asia/Jakarta';

-- Safe Idempotent Foreign Key CASCADE to library_items(id)
ALTER TABLE public.consultations DROP CONSTRAINT IF EXISTS fk_consultations_library_items;
ALTER TABLE public.consultations
    ADD CONSTRAINT fk_consultations_library_items
    FOREIGN KEY (library_id)
    REFERENCES public.library_items(id)
    ON DELETE CASCADE
    ON UPDATE CASCADE;

-- Indexes for Fast Lookup, Sorting, and Search
CREATE INDEX IF NOT EXISTS idx_consultations_library_id ON public.consultations(library_id);
CREATE INDEX IF NOT EXISTS idx_consultations_favorite_updated ON public.consultations(library_id, is_favorite DESC, updated_at DESC);
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX IF NOT EXISTS idx_consultations_search_all_trgm ON public.consultations USING gin(search_all gin_trgm_ops);

-- Search Index (search_all) & Audit Timestamp Trigger (Idempotent)
CREATE OR REPLACE FUNCTION public.consultations_search_vector_trigger()
RETURNS TRIGGER AS $$
BEGIN
    NEW.search_all := CONCAT_WS(' ',
        COALESCE(NEW.title, ''),
        COALESCE(NEW.last_message_preview, ''),
        COALESCE(NEW.source_context, '')
    );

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

DROP TRIGGER IF EXISTS trg_consultations_search_vector ON public.consultations;
CREATE TRIGGER trg_consultations_search_vector
BEFORE INSERT OR UPDATE ON public.consultations
FOR EACH ROW EXECUTE FUNCTION public.consultations_search_vector_trigger();

COMMENT ON COLUMN public.consultations.session_json_id IS 'Primary S3 shard key storing full conversation transcript JSON';
COMMENT ON COLUMN public.consultations.messages_json IS 'Fallback-only transcript JSONB when S3 storage is unconfigured';

-- Idempotent Cleanup (B1.5): Clear stale inline messages_json for sessions already sharded to S3
UPDATE public.consultations
SET messages_json = '[]'::jsonb
WHERE COALESCE(session_json_id, '') <> ''
  AND session_json_id !~ '^(local_|err_|insight_|stored_|blob:)'
  AND messages_json IS NOT NULL
  AND messages_json <> '[]'::jsonb;

-- Row Level Security (RLS) - Strict Personal Workspace Isolation
ALTER TABLE public.consultations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Isolasi Strict Consultations" ON public.consultations;
CREATE POLICY "Isolasi Strict Consultations" ON public.consultations
FOR ALL
USING (created_by = 'admin-01')
WITH CHECK (created_by = 'admin-01');
