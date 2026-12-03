-- ==============================================================================
-- TABLE: notes (Supabase PostgreSQL / Unified Library-Linked & Independent Notes)
-- Compliant with AGENTS.md, GUIDANCE/DatabaseRule.md, and ActiveDatabaseRule.md
-- Idempotent and Re-runnable DDL Script with Nullable Parent CASCADE
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.notes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid()
);

-- Business Columns
ALTER TABLE public.notes ADD COLUMN IF NOT EXISTS collection_id UUID;
ALTER TABLE public.notes ADD COLUMN IF NOT EXISTS collection_title TEXT DEFAULT '';
ALTER TABLE public.notes ADD COLUMN IF NOT EXISTS label TEXT NOT NULL DEFAULT 'Untitled Note';
ALTER TABLE public.notes ADD COLUMN IF NOT EXISTS preview_text TEXT DEFAULT '';
ALTER TABLE public.notes ADD COLUMN IF NOT EXISTS tags TEXT[] NOT NULL DEFAULT '{}';
ALTER TABLE public.notes ADD COLUMN IF NOT EXISTS note_color VARCHAR(24) NOT NULL DEFAULT 'default';
ALTER TABLE public.notes ADD COLUMN IF NOT EXISTS attachments_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE public.notes ADD COLUMN IF NOT EXISTS note_json_id TEXT DEFAULT '';
ALTER TABLE public.notes ADD COLUMN IF NOT EXISTS storage_node_url TEXT DEFAULT '';
ALTER TABLE public.notes ADD COLUMN IF NOT EXISTS content_json JSONB DEFAULT '{}'::jsonb;
ALTER TABLE public.notes ADD COLUMN IF NOT EXISTS search_index TEXT DEFAULT '';
ALTER TABLE public.notes ADD COLUMN IF NOT EXISTS is_favorite BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE public.notes ADD COLUMN IF NOT EXISTS is_used BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE public.notes ADD COLUMN IF NOT EXISTS search_all TEXT;
DROP INDEX IF EXISTS public.idx_notes_search_vector;
ALTER TABLE public.notes DROP COLUMN IF EXISTS search_vector;

-- 8 Mandatory Audit Trail Columns (Xeenaps Standard)
ALTER TABLE public.notes ADD COLUMN IF NOT EXISTS created_datetime TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE public.notes ADD COLUMN IF NOT EXISTS updated_datetime TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE public.notes ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE public.notes ADD COLUMN IF NOT EXISTS created_by TEXT DEFAULT 'admin-01';
ALTER TABLE public.notes ADD COLUMN IF NOT EXISTS created_timezone VARCHAR(64) DEFAULT 'Asia/Jakarta';
ALTER TABLE public.notes ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE public.notes ADD COLUMN IF NOT EXISTS updated_by TEXT DEFAULT 'admin-01';
ALTER TABLE public.notes ADD COLUMN IF NOT EXISTS updated_timezone VARCHAR(64) DEFAULT 'Asia/Jakarta';

-- Safe Idempotent Foreign Key CASCADE to library_items(id) (Nullable for standalone notes)
ALTER TABLE public.notes DROP CONSTRAINT IF EXISTS fk_notes_library_items;
ALTER TABLE public.notes
    ADD CONSTRAINT fk_notes_library_items
    FOREIGN KEY (collection_id)
    REFERENCES public.library_items(id)
    ON DELETE CASCADE
    ON UPDATE CASCADE;

-- Indexes for Fast Scoped Lookup, Pinned Sorting, and Search
CREATE INDEX IF NOT EXISTS idx_notes_collection_id ON public.notes(collection_id);
CREATE INDEX IF NOT EXISTS idx_notes_favorite_updated ON public.notes(is_favorite DESC, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_notes_collection_favorite ON public.notes(collection_id, is_favorite DESC, updated_at DESC);
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX IF NOT EXISTS idx_notes_search_all_trgm ON public.notes USING gin(search_all gin_trgm_ops);

-- Search Index (search_all) & Audit Timestamp Trigger (Idempotent)
CREATE OR REPLACE FUNCTION public.notes_search_vector_trigger()
RETURNS TRIGGER AS $$
BEGIN
    NEW.search_all := LOWER(CONCAT_WS(' ',
        COALESCE(NEW.label, ''),
        COALESCE(NEW.collection_title, ''),
        CASE
            WHEN COALESCE(NEW.search_index, '') <> '' THEN left(NEW.search_index, 900)
            ELSE COALESCE(NEW.preview_text, '')
        END,
        COALESCE(array_to_string(NEW.tags, ' '), '')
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

DROP TRIGGER IF EXISTS trg_notes_search_vector ON public.notes;
CREATE TRIGGER trg_notes_search_vector
BEFORE INSERT OR UPDATE ON public.notes
FOR EACH ROW EXECUTE FUNCTION public.notes_search_vector_trigger();

COMMENT ON COLUMN public.notes.note_json_id IS 'Primary Tigris S3 shard key storing rich HTML content and attachments JSON';
COMMENT ON COLUMN public.notes.content_json IS 'Fallback-only note content JSONB when S3 storage is unconfigured';

-- Idempotent Cleanup (B1.5): Clear stale inline content_json for notes already sharded to S3
UPDATE public.notes
SET content_json = '{}'::jsonb
WHERE COALESCE(note_json_id, '') <> ''
  AND note_json_id !~ '^(local_|err_|insight_|stored_|blob:)'
  AND content_json IS NOT NULL
  AND content_json <> '{}'::jsonb;

-- Idempotent Cleanup (Bab 3 Trigram): Trim bloated notes search_index to 900 chars
UPDATE public.notes
SET search_index = left(COALESCE(search_index, ''), 900)
WHERE length(COALESCE(search_index, '')) > 900
   OR length(COALESCE(search_all, '')) > (
        length(COALESCE(label, '')) +
        length(COALESCE(collection_title, '')) +
        length(COALESCE(array_to_string(tags, ' '), '')) +
        1050
   );

-- Row Level Security (RLS) - Strict Personal Workspace Isolation
ALTER TABLE public.notes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Isolasi Strict Notes" ON public.notes;
CREATE POLICY "Isolasi Strict Notes" ON public.notes
FOR ALL
USING (created_by = 'admin-01')
WITH CHECK (created_by = 'admin-01');
