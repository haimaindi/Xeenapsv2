-- ==============================================================================
-- TABLE: brainstorming (Supabase PostgreSQL / Research Ideation & OpenAlex Explorer)
-- Architecture: Compliant with AGENTS.md, DatabaseRule.md, and ActiveDatabaseRule.md
-- Idempotent and Re-runnable DDL Script
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.brainstorming (
    id TEXT PRIMARY KEY,
    label TEXT DEFAULT '',
    "roughIdea" TEXT DEFAULT '',
    "proposedTitle" TEXT DEFAULT '',
    "problemStatement" TEXT DEFAULT '',
    "researchGap" TEXT DEFAULT '',
    "researchQuestion" TEXT DEFAULT '',
    methodology TEXT DEFAULT '',
    population TEXT DEFAULT '',
    keywords TEXT[] DEFAULT '{}',
    pillars TEXT[] DEFAULT '{}',
    "proposedAbstract" TEXT DEFAULT '',
    "externalRefs" TEXT[] DEFAULT '{}',
    "internalRefs" TEXT[] DEFAULT '{}',
    "isFavorite" BOOLEAN DEFAULT false,
    "isUsed" BOOLEAN DEFAULT false,
    session_status VARCHAR(32) DEFAULT 'Raw Idea',
    target_language VARCHAR(16) DEFAULT 'en',
    exploration_angles JSONB DEFAULT '[]'::jsonb,
    title_proposals JSONB DEFAULT '[]'::jsonb,
    key_variables JSONB DEFAULT '[]'::jsonb,
    investigation_questions JSONB DEFAULT '[]'::jsonb,
    discussion_pillars JSONB DEFAULT '[]'::jsonb,
    openalex_queries JSONB DEFAULT '[]'::jsonb,
    recommended_references JSONB DEFAULT '[]'::jsonb,
    scratchpad_notes TEXT DEFAULT '',
    linked_research_id TEXT DEFAULT '',
    field_translations JSONB DEFAULT '{}'::jsonb,
    brainstorming_json_id TEXT DEFAULT '',
    storage_node_url TEXT DEFAULT '',
    pillars_count INTEGER DEFAULT 0,
    refs_total_count INTEGER DEFAULT 0,
    refs_selected_count INTEGER DEFAULT 0,
    search_index TEXT DEFAULT '',
    search_all TEXT DEFAULT '',
    "createdAt" TIMESTAMPTZ DEFAULT NOW(),
    "updatedAt" TIMESTAMPTZ DEFAULT NOW(),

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

-- Idempotent Schema Evolutions
ALTER TABLE public.brainstorming ADD COLUMN IF NOT EXISTS session_status VARCHAR(32) DEFAULT 'Raw Idea';
ALTER TABLE public.brainstorming ADD COLUMN IF NOT EXISTS target_language VARCHAR(16) DEFAULT 'en';
ALTER TABLE public.brainstorming ADD COLUMN IF NOT EXISTS exploration_angles JSONB DEFAULT '[]'::jsonb;
ALTER TABLE public.brainstorming ADD COLUMN IF NOT EXISTS title_proposals JSONB DEFAULT '[]'::jsonb;
ALTER TABLE public.brainstorming ADD COLUMN IF NOT EXISTS key_variables JSONB DEFAULT '[]'::jsonb;
ALTER TABLE public.brainstorming ADD COLUMN IF NOT EXISTS investigation_questions JSONB DEFAULT '[]'::jsonb;
ALTER TABLE public.brainstorming ADD COLUMN IF NOT EXISTS discussion_pillars JSONB DEFAULT '[]'::jsonb;
ALTER TABLE public.brainstorming ADD COLUMN IF NOT EXISTS openalex_queries JSONB DEFAULT '[]'::jsonb;
ALTER TABLE public.brainstorming ADD COLUMN IF NOT EXISTS recommended_references JSONB DEFAULT '[]'::jsonb;
ALTER TABLE public.brainstorming ADD COLUMN IF NOT EXISTS scratchpad_notes TEXT DEFAULT '';
ALTER TABLE public.brainstorming ADD COLUMN IF NOT EXISTS linked_research_id TEXT DEFAULT '';
ALTER TABLE public.brainstorming ADD COLUMN IF NOT EXISTS field_translations JSONB DEFAULT '{}'::jsonb;
ALTER TABLE public.brainstorming ADD COLUMN IF NOT EXISTS brainstorming_json_id TEXT DEFAULT '';
ALTER TABLE public.brainstorming ADD COLUMN IF NOT EXISTS storage_node_url TEXT DEFAULT '';
ALTER TABLE public.brainstorming ADD COLUMN IF NOT EXISTS pillars_count INTEGER DEFAULT 0;
ALTER TABLE public.brainstorming ADD COLUMN IF NOT EXISTS refs_total_count INTEGER DEFAULT 0;
ALTER TABLE public.brainstorming ADD COLUMN IF NOT EXISTS refs_selected_count INTEGER DEFAULT 0;
ALTER TABLE public.brainstorming ADD COLUMN IF NOT EXISTS search_index TEXT DEFAULT '';
ALTER TABLE public.brainstorming ADD COLUMN IF NOT EXISTS search_all TEXT DEFAULT '';
ALTER TABLE public.brainstorming ADD COLUMN IF NOT EXISTS "createdAt" TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE public.brainstorming ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMPTZ DEFAULT NOW();

-- Indexes
CREATE INDEX IF NOT EXISTS idx_brainstorming_created_at ON public.brainstorming(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_brainstorming_created_at_camel ON public.brainstorming("createdAt" DESC);
CREATE INDEX IF NOT EXISTS idx_brainstorming_is_favorite ON public.brainstorming("isFavorite");
CREATE INDEX IF NOT EXISTS idx_brainstorming_session_status ON public.brainstorming(session_status);
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX IF NOT EXISTS idx_brainstorming_search_all_trgm ON public.brainstorming USING gin(search_all gin_trgm_ops);

-- Search Vector & Audit Trigger
CREATE OR REPLACE FUNCTION public.brainstorming_search_all_trigger()
RETURNS TRIGGER AS $$
BEGIN
    NEW.search_all := LOWER(CONCAT_WS(' ',
        COALESCE(NEW.label, ''),
        COALESCE(NEW."roughIdea", ''),
        COALESCE(NEW."proposedTitle", ''),
        COALESCE(NEW."researchGap", ''),
        COALESCE(NEW.session_status, ''),
        COALESCE(array_to_string(NEW.keywords, ' '), ''),
        COALESCE(array_to_string(NEW.pillars, ' '), ''),
        CASE
            WHEN COALESCE(NEW.search_index, '') <> '' THEN left(NEW.search_index, 700)
            ELSE left(CONCAT_WS(' ',
                COALESCE(NEW."problemStatement", ''),
                COALESCE(NEW."researchQuestion", ''),
                COALESCE(NEW.methodology, ''),
                COALESCE(NEW.population, ''),
                COALESCE(NEW.scratchpad_notes, '')
            ), 700)
        END
    ));

    IF NEW."createdAt" IS NULL THEN
        NEW."createdAt" := COALESCE(NEW.created_at, NOW());
    END IF;
    IF NEW.created_at IS NULL THEN
        NEW.created_at := COALESCE(NEW."createdAt", NOW());
    END IF;
    IF NEW.created_datetime IS NULL THEN
        NEW.created_datetime := COALESCE(NEW.created_at, NOW());
    END IF;
    NEW."updatedAt" := NOW();
    NEW.updated_at := NOW();
    NEW.updated_datetime := NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_brainstorming_search_all ON public.brainstorming;
CREATE TRIGGER trg_brainstorming_search_all
BEFORE INSERT OR UPDATE ON public.brainstorming
FOR EACH ROW EXECUTE FUNCTION public.brainstorming_search_all_trigger();

-- Idempotent Cleanup: Clear heavy inline columns when session payload is already sharded to S3
UPDATE public.brainstorming
SET "problemStatement" = '',
    "researchQuestion" = '',
    methodology = '',
    population = '',
    "proposedAbstract" = '',
    "externalRefs" = '{}',
    "internalRefs" = '{}',
    exploration_angles = '[]'::jsonb,
    title_proposals = '[]'::jsonb,
    key_variables = '[]'::jsonb,
    investigation_questions = '[]'::jsonb,
    discussion_pillars = '[]'::jsonb,
    openalex_queries = '[]'::jsonb,
    recommended_references = '[]'::jsonb,
    scratchpad_notes = '',
    field_translations = '{}'::jsonb
WHERE COALESCE(brainstorming_json_id, '') <> ''
  AND brainstorming_json_id !~ '^(local_|err_|insight_|stored_|blob:)'
  AND (
    COALESCE(recommended_references, '[]'::jsonb) <> '[]'::jsonb
    OR COALESCE(discussion_pillars, '[]'::jsonb) <> '[]'::jsonb
    OR COALESCE(field_translations, '{}'::jsonb) <> '{}'::jsonb
    OR COALESCE("proposedAbstract", '') <> ''
    OR COALESCE(scratchpad_notes, '') <> ''
  );

-- Idempotent Cleanup (Bab 3 Trigram): Trim search_index to 700 chars
UPDATE public.brainstorming
SET search_index = left(COALESCE(search_index, ''), 700)
WHERE length(COALESCE(search_index, '')) > 700
   OR length(COALESCE(search_all, '')) > (
        length(COALESCE(label, '')) +
        length(COALESCE("roughIdea", '')) +
        length(COALESCE("proposedTitle", '')) +
        length(COALESCE("researchGap", '')) +
        length(COALESCE(array_to_string(keywords, ' '), '')) +
        length(COALESCE(array_to_string(pillars, ' '), '')) +
        900
   );

-- Row Level Security
ALTER TABLE public.brainstorming ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Isolasi Strict Brainstorming" ON public.brainstorming;
CREATE POLICY "Isolasi Strict Brainstorming" ON public.brainstorming FOR ALL USING (true) WITH CHECK (true);
