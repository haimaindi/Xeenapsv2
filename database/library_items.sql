-- ==============================================================================
-- TABLE: library_items (Supabase PostgreSQL / Master Scientific Library Registry)
-- Architecture: Compliant with AGENTS.md, DatabaseRule.md, and ActiveDatabaseRule.md
-- Idempotent and Re-runnable DDL Script
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.library_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    title TEXT NOT NULL,
    type VARCHAR(32) NOT NULL DEFAULT 'Literature',
    category VARCHAR(64) NOT NULL DEFAULT 'General',
    topic TEXT,
    subTopic TEXT,
    authors TEXT[] DEFAULT '{}',
    publisher TEXT,
    year VARCHAR(16),
    fullDate VARCHAR(32),
    pubInfo JSONB DEFAULT '{}'::jsonb,
    identifiers JSONB DEFAULT '{}'::jsonb,
    journalName TEXT,
    volume VARCHAR(32),
    issue VARCHAR(32),
    pages VARCHAR(32),
    doi TEXT,
    issn VARCHAR(32),
    isbn VARCHAR(32),
    pmid VARCHAR(32),
    arxivId VARCHAR(32),
    bibcode VARCHAR(32),
    source VARCHAR(32) NOT NULL DEFAULT 'LINK',
    format VARCHAR(32) NOT NULL DEFAULT 'PDF',
    url TEXT,
    fileId TEXT,
    imageView TEXT,
    youtubeId TEXT,
    tags JSONB DEFAULT '{"keywords": [], "labels": []}'::jsonb,
    abstract TEXT,
    mainInfo TEXT,
    summary TEXT,
    strength TEXT,
    weakness TEXT,
    researchMethodology TEXT,
    unfamiliarTerminology TEXT,
    quickTipsForYou TEXT,
    inTextHarvard TEXT,
    bibHarvard TEXT,
    supportingReferences JSONB DEFAULT '{}'::jsonb,
    mindmap_data JSONB,
    extractedJsonId TEXT,
    insightJsonId TEXT,
    explanation_json_id TEXT DEFAULT '',
    mindmap_json_id TEXT DEFAULT '',
    supporting_json_id TEXT DEFAULT '',
    storageNodeUrl TEXT,
    storage_manifest JSONB DEFAULT '{}'::jsonb,
    isFavorite BOOLEAN NOT NULL DEFAULT false,
    isBookmarked BOOLEAN NOT NULL DEFAULT false,
    is_first_open BOOLEAN NOT NULL DEFAULT true,
    is_deleted BOOLEAN NOT NULL DEFAULT false,
    search_all TEXT,

    -- 8 Mandatory Audit Trail Columns (Xeenaps Standard)
    created_datetime TIMESTAMPTZ DEFAULT NOW(),
    updated_datetime TIMESTAMPTZ DEFAULT NOW(),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    created_by TEXT DEFAULT 'admin-01',
    created_timezone VARCHAR(64) DEFAULT 'Asia/Jakarta',
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    updated_by TEXT DEFAULT 'admin-01',
    updated_timezone VARCHAR(64) DEFAULT 'Asia/Jakarta'
);

-- Idempotent Column Additions for Existing Tables / Migrations (Canonical Lowercase)
ALTER TABLE public.library_items ADD COLUMN IF NOT EXISTS subtopic TEXT;
ALTER TABLE public.library_items ADD COLUMN IF NOT EXISTS fulldate VARCHAR(32);
ALTER TABLE public.library_items ADD COLUMN IF NOT EXISTS pubinfo JSONB DEFAULT '{}'::jsonb;
ALTER TABLE public.library_items ADD COLUMN IF NOT EXISTS identifiers JSONB DEFAULT '{}'::jsonb;
ALTER TABLE public.library_items ADD COLUMN IF NOT EXISTS journalname TEXT;
ALTER TABLE public.library_items ADD COLUMN IF NOT EXISTS volume VARCHAR(32);
ALTER TABLE public.library_items ADD COLUMN IF NOT EXISTS issue VARCHAR(32);
ALTER TABLE public.library_items ADD COLUMN IF NOT EXISTS pages VARCHAR(32);
ALTER TABLE public.library_items ADD COLUMN IF NOT EXISTS doi TEXT;
ALTER TABLE public.library_items ADD COLUMN IF NOT EXISTS issn VARCHAR(32);
ALTER TABLE public.library_items ADD COLUMN IF NOT EXISTS isbn VARCHAR(32);
ALTER TABLE public.library_items ADD COLUMN IF NOT EXISTS pmid VARCHAR(32);
ALTER TABLE public.library_items ADD COLUMN IF NOT EXISTS arxivid VARCHAR(32);
ALTER TABLE public.library_items ADD COLUMN IF NOT EXISTS bibcode VARCHAR(32);
ALTER TABLE public.library_items ADD COLUMN IF NOT EXISTS fileid TEXT;
ALTER TABLE public.library_items ADD COLUMN IF NOT EXISTS imageview TEXT;
ALTER TABLE public.library_items ADD COLUMN IF NOT EXISTS youtubeid TEXT;
ALTER TABLE public.library_items ALTER COLUMN youtubeid TYPE TEXT;
ALTER TABLE public.library_items ADD COLUMN IF NOT EXISTS tags JSONB DEFAULT '{"keywords": [], "labels": []}'::jsonb;
ALTER TABLE public.library_items ADD COLUMN IF NOT EXISTS abstract TEXT;
ALTER TABLE public.library_items ADD COLUMN IF NOT EXISTS maininfo TEXT;
ALTER TABLE public.library_items ADD COLUMN IF NOT EXISTS summary TEXT;
ALTER TABLE public.library_items ADD COLUMN IF NOT EXISTS strength TEXT;
ALTER TABLE public.library_items ADD COLUMN IF NOT EXISTS weakness TEXT;
ALTER TABLE public.library_items ADD COLUMN IF NOT EXISTS researchmethodology TEXT;
ALTER TABLE public.library_items ADD COLUMN IF NOT EXISTS unfamiliarterminology TEXT;
ALTER TABLE public.library_items ADD COLUMN IF NOT EXISTS quicktipsforyou TEXT;
ALTER TABLE public.library_items ADD COLUMN IF NOT EXISTS intextharvard TEXT;
ALTER TABLE public.library_items ADD COLUMN IF NOT EXISTS bibharvard TEXT;
ALTER TABLE public.library_items ADD COLUMN IF NOT EXISTS supportingreferences JSONB DEFAULT '{}'::jsonb;
ALTER TABLE public.library_items ADD COLUMN IF NOT EXISTS mindmap_data JSONB;
ALTER TABLE public.library_items ADD COLUMN IF NOT EXISTS extractedjsonid TEXT;
ALTER TABLE public.library_items ADD COLUMN IF NOT EXISTS insightjsonid TEXT;
ALTER TABLE public.library_items ADD COLUMN IF NOT EXISTS explanation_json_id TEXT DEFAULT '';
ALTER TABLE public.library_items ADD COLUMN IF NOT EXISTS mindmap_json_id TEXT DEFAULT '';
ALTER TABLE public.library_items ADD COLUMN IF NOT EXISTS supporting_json_id TEXT DEFAULT '';
ALTER TABLE public.library_items ADD COLUMN IF NOT EXISTS storagenodeurl TEXT;
ALTER TABLE public.library_items ADD COLUMN IF NOT EXISTS storage_manifest JSONB DEFAULT '{}'::jsonb;
ALTER TABLE public.library_items ADD COLUMN IF NOT EXISTS isfavorite BOOLEAN DEFAULT false;
ALTER TABLE public.library_items ADD COLUMN IF NOT EXISTS isbookmarked BOOLEAN DEFAULT false;
ALTER TABLE public.library_items ADD COLUMN IF NOT EXISTS is_deleted BOOLEAN DEFAULT false;
ALTER TABLE public.library_items ADD COLUMN IF NOT EXISTS search_all TEXT;

-- Idempotent Cleanup (Fase B.1): Remove unused TSVECTOR column & GIN index on supportingreferences
DROP INDEX IF EXISTS public.idx_library_items_search_vector;
DROP INDEX IF EXISTS public.idx_library_items_supporting_refs;
ALTER TABLE public.library_items DROP COLUMN IF EXISTS search_vector;

-- Safe Idempotent Addition & Legacy Backfill for is_first_open:
-- Pre-existing rows created before this migration are marked false so they do not trigger first-open Pre-test unexpectedly;
-- Future newly created rows inherit DEFAULT true.
DO $$
DECLARE
    had_first_open BOOLEAN;
BEGIN
    SELECT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'library_items' AND column_name = 'is_first_open'
    ) INTO had_first_open;

    ALTER TABLE public.library_items ADD COLUMN IF NOT EXISTS is_first_open BOOLEAN NOT NULL DEFAULT true;

    IF NOT had_first_open THEN
        UPDATE public.library_items SET is_first_open = false;
    END IF;
END $$;

-- Safe Idempotent Data Rescue: Merge any non-empty values from legacy quoted camelCase columns into canonical lowercase columns
DO $$
DECLARE
    has_col BOOLEAN;
    col_pair RECORD;
BEGIN
    -- JSONB columns: preserve keys from both, preferring non-empty canonical lowercase keys on conflict
    SELECT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'library_items' AND column_name = 'supportingReferences'
    ) INTO has_col;
    IF has_col THEN
        EXECUTE '
            UPDATE public.library_items
            SET supportingreferences = COALESCE(NULLIF("supportingReferences", ''{}''::jsonb), ''{}''::jsonb)
                                     || COALESCE(NULLIF(supportingreferences, ''{}''::jsonb), ''{}''::jsonb)
            WHERE "supportingReferences" IS NOT NULL AND "supportingReferences" <> ''{}''::jsonb;
        ';
    END IF;

    SELECT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'library_items' AND column_name = 'pubInfo'
    ) INTO has_col;
    IF has_col THEN
        EXECUTE '
            UPDATE public.library_items
            SET pubinfo = COALESCE(NULLIF("pubInfo", ''{}''::jsonb), ''{}''::jsonb)
                        || COALESCE(NULLIF(pubinfo, ''{}''::jsonb), ''{}''::jsonb)
            WHERE "pubInfo" IS NOT NULL AND "pubInfo" <> ''{}''::jsonb;
        ';
    END IF;

    -- Text columns
    FOR col_pair IN SELECT * FROM (VALUES
        ('subTopic', 'subtopic'),
        ('fullDate', 'fulldate'),
        ('fileId', 'fileid'),
        ('imageView', 'imageview'),
        ('youtubeId', 'youtubeid'),
        ('journalName', 'journalname'),
        ('arxivId', 'arxivid'),
        ('mainInfo', 'maininfo'),
        ('extractedJsonId', 'extractedjsonid'),
        ('insightJsonId', 'insightjsonid'),
        ('storageNodeUrl', 'storagenodeurl')
    ) AS t(camel_col, lower_col)
    LOOP
        SELECT EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_schema = 'public' AND table_name = 'library_items' AND column_name = col_pair.camel_col
        ) INTO has_col;
        IF has_col THEN
            EXECUTE format(
                'UPDATE public.library_items SET %I = COALESCE(NULLIF(%I, ''''), NULLIF(%I, ''''), %I) WHERE %I IS NOT NULL AND %I <> ''''',
                col_pair.lower_col, col_pair.lower_col, col_pair.camel_col, col_pair.lower_col, col_pair.camel_col, col_pair.camel_col
            );
        END IF;
    END LOOP;

    -- Boolean columns
    SELECT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'library_items' AND column_name = 'isFavorite'
    ) INTO has_col;
    IF has_col THEN
        EXECUTE 'UPDATE public.library_items SET isfavorite = COALESCE(isfavorite, false) OR COALESCE("isFavorite", false) WHERE "isFavorite" IS TRUE;';
    END IF;

    SELECT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'library_items' AND column_name = 'isBookmarked'
    ) INTO has_col;
    IF has_col THEN
        EXECUTE 'UPDATE public.library_items SET isbookmarked = COALESCE(isbookmarked, false) OR COALESCE("isBookmarked", false) WHERE "isBookmarked" IS TRUE;';
    END IF;

    -- Timestamp columns
    SELECT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'library_items' AND column_name = 'createdAt'
    ) INTO has_col;
    IF has_col THEN
        EXECUTE 'UPDATE public.library_items SET created_at = COALESCE(created_at, "createdAt", NOW()), created_datetime = COALESCE(created_datetime, "createdAt", created_at, NOW()) WHERE "createdAt" IS NOT NULL;';
    END IF;

    SELECT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'library_items' AND column_name = 'updatedAt'
    ) INTO has_col;
    IF has_col THEN
        EXECUTE 'UPDATE public.library_items SET updated_at = COALESCE(updated_at, "updatedAt", NOW()), updated_datetime = COALESCE(updated_datetime, "updatedAt", updated_at, NOW()) WHERE "updatedAt" IS NOT NULL;';
    END IF;
END $$;

-- Drop duplicate quoted camelCase columns after data rescue (keeps schema single-source & db-sync clean)
ALTER TABLE public.library_items DROP COLUMN IF EXISTS "createdAt";
ALTER TABLE public.library_items DROP COLUMN IF EXISTS "updatedAt";
ALTER TABLE public.library_items DROP COLUMN IF EXISTS "extractedJsonId";
ALTER TABLE public.library_items DROP COLUMN IF EXISTS "insightJsonId";
ALTER TABLE public.library_items DROP COLUMN IF EXISTS "storageNodeUrl";
ALTER TABLE public.library_items DROP COLUMN IF EXISTS "subTopic";
ALTER TABLE public.library_items DROP COLUMN IF EXISTS "fullDate";
ALTER TABLE public.library_items DROP COLUMN IF EXISTS "fileId";
ALTER TABLE public.library_items DROP COLUMN IF EXISTS "imageView";
ALTER TABLE public.library_items DROP COLUMN IF EXISTS "youtubeId";
ALTER TABLE public.library_items DROP COLUMN IF EXISTS "journalName";
ALTER TABLE public.library_items DROP COLUMN IF EXISTS "arxivId";
ALTER TABLE public.library_items DROP COLUMN IF EXISTS "mainInfo";
ALTER TABLE public.library_items DROP COLUMN IF EXISTS "pubInfo";
ALTER TABLE public.library_items DROP COLUMN IF EXISTS "supportingReferences";
ALTER TABLE public.library_items DROP COLUMN IF EXISTS "isFavorite";
ALTER TABLE public.library_items DROP COLUMN IF EXISTS "isBookmarked";

-- Indexes for Ultra-Fast Filter, Sort, and Search
CREATE INDEX IF NOT EXISTS idx_library_items_type ON public.library_items(type);
CREATE INDEX IF NOT EXISTS idx_library_items_category ON public.library_items(category);
CREATE INDEX IF NOT EXISTS idx_library_items_topic ON public.library_items(topic);
CREATE INDEX IF NOT EXISTS idx_library_items_is_favorite ON public.library_items(isfavorite);
CREATE INDEX IF NOT EXISTS idx_library_items_is_bookmarked ON public.library_items(isbookmarked);
CREATE INDEX IF NOT EXISTS idx_library_items_insight_json_id ON public.library_items(insightjsonid);
CREATE INDEX IF NOT EXISTS idx_library_items_explanation_json_id ON public.library_items(explanation_json_id);
CREATE INDEX IF NOT EXISTS idx_library_items_mindmap_json_id ON public.library_items(mindmap_json_id);
CREATE INDEX IF NOT EXISTS idx_library_items_supporting_json_id ON public.library_items(supporting_json_id);
CREATE INDEX IF NOT EXISTS idx_library_items_extracted_json_id ON public.library_items(extractedjsonid);

COMMENT ON COLUMN public.library_items.abstract IS 'Tab Overview abstract stored directly in Supabase PostgreSQL';
COMMENT ON COLUMN public.library_items.supportingreferences IS 'Tab Image, Video, Audio lightweight metadata, translatedLanguages flags, and queries stored inline in Supabase JSONB';
COMMENT ON COLUMN public.library_items.explanation_json_id IS 'Dedicated S3 shard key for Tab Explanation JSON (explanation_*.json)';
COMMENT ON COLUMN public.library_items.mindmap_json_id IS 'Dedicated S3 shard key for Tab Mind Map JSON (mindmap_*.json), lazy-loaded on tab open';
COMMENT ON COLUMN public.library_items.supporting_json_id IS 'Dedicated S3 shard key for heavy supporting payloads: audios[].scriptTurns, structuredReferences, and abstractTranslations (supporting_*.json)';
COMMENT ON COLUMN public.library_items.insightjsonid IS 'Legacy combined detail JSON shard key (detail_*.json) preserved for backward-compatible reads';
COMMENT ON COLUMN public.library_items.storage_manifest IS 'Per-asset multi-node S3 location and byte size ledger (mainFile, extracted, explanation, mindmap, supporting, detailLegacy)';
CREATE INDEX IF NOT EXISTS idx_library_items_created_at ON public.library_items(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_library_items_updated_at ON public.library_items(updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_library_items_tags ON public.library_items USING gin(tags);
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX IF NOT EXISTS idx_library_items_search_all_trgm ON public.library_items USING gin(search_all gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_library_items_url_trgm ON public.library_items USING gin(url gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_library_items_format_trgm ON public.library_items USING gin(format gin_trgm_ops);

-- Search Index (search_all) & Audit Timestamp Trigger (Idempotent, Canonical Lowercase Columns)
CREATE OR REPLACE FUNCTION public.library_items_search_vector_trigger() 
RETURNS TRIGGER AS $$
DECLARE
    tag_keywords TEXT := '';
    tag_labels TEXT := '';
    tag_keyqueries TEXT := '';
BEGIN
    IF NEW.tags IS NOT NULL AND jsonb_typeof(NEW.tags) = 'object' THEN
        IF jsonb_typeof(NEW.tags->'keywords') = 'array' THEN
            SELECT string_agg(val, ' ') INTO tag_keywords FROM jsonb_array_elements_text(NEW.tags->'keywords') AS val;
        END IF;
        IF jsonb_typeof(NEW.tags->'labels') = 'array' THEN
            SELECT string_agg(val, ' ') INTO tag_labels FROM jsonb_array_elements_text(NEW.tags->'labels') AS val;
        END IF;
        IF jsonb_typeof(NEW.tags->'keyqueries') = 'array' THEN
            SELECT string_agg(val, ' ') INTO tag_keyqueries FROM jsonb_array_elements_text(NEW.tags->'keyqueries') AS val;
        ELSIF jsonb_typeof(NEW.tags->'keyqueries') = 'string' THEN
            tag_keyqueries := COALESCE(NEW.tags->>'keyqueries', '');
        END IF;
    END IF;

    NEW.search_all := CONCAT_WS(' ', 
        COALESCE(NEW.title, ''), 
        COALESCE(array_to_string(NEW.authors, ' '), ''),
        COALESCE(NEW.year, ''),
        COALESCE(NEW.topic, ''), 
        COALESCE(NEW.subtopic, ''), 
        COALESCE(NEW.publisher, ''), 
        COALESCE(NEW.journalname, ''),
        COALESCE(NEW.category, ''),
        COALESCE(NEW.doi, ''),
        COALESCE(NEW.issn, ''),
        COALESCE(NEW.isbn, ''),
        COALESCE(NEW.pmid, ''),
        COALESCE(NEW.arxivid, ''),
        COALESCE(NEW.bibcode, ''),
        COALESCE(tag_keywords, ''),
        COALESCE(tag_labels, ''),
        left(COALESCE(tag_keyqueries, ''), 400)
    );

    -- Keep timestamps in sync
    IF NEW.created_at IS NULL THEN
        NEW.created_at := COALESCE(NEW.created_datetime, NOW());
    END IF;
    IF NEW.created_datetime IS NULL THEN
        NEW.created_datetime := COALESCE(NEW.created_at, NOW());
    END IF;
    NEW.updated_at := NOW();
    NEW.updated_datetime := NOW();
    NEW.isfavorite := COALESCE(NEW.isfavorite, false);
    NEW.isbookmarked := COALESCE(NEW.isbookmarked, false);

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_library_items_search_vector ON public.library_items;
CREATE TRIGGER trg_library_items_search_vector
BEFORE INSERT OR UPDATE ON public.library_items
FOR EACH ROW EXECUTE FUNCTION public.library_items_search_vector_trigger();

-- Idempotent Backfill: Migrate any legacy pubinfo/identifiers JSONB into flat columns and clear redundant JSONB copies (B1.3)
UPDATE public.library_items
SET
    journalname = COALESCE(NULLIF(journalname, ''), NULLIF(pubinfo->>'journal', ''), journalname),
    volume      = COALESCE(NULLIF(volume, ''), NULLIF(pubinfo->>'vol', ''), volume),
    issue       = COALESCE(NULLIF(issue, ''), NULLIF(pubinfo->>'issue', ''), issue),
    pages       = COALESCE(NULLIF(pages, ''), NULLIF(pubinfo->>'pages', ''), pages),
    doi         = COALESCE(NULLIF(doi, ''), NULLIF(identifiers->>'doi', ''), doi),
    issn        = COALESCE(NULLIF(issn, ''), NULLIF(identifiers->>'issn', ''), issn),
    isbn        = COALESCE(NULLIF(isbn, ''), NULLIF(identifiers->>'isbn', ''), isbn),
    pmid        = COALESCE(NULLIF(pmid, ''), NULLIF(identifiers->>'pmid', ''), pmid),
    arxivid     = COALESCE(NULLIF(arxivid, ''), NULLIF(identifiers->>'arxiv', ''), arxivid),
    bibcode     = COALESCE(NULLIF(bibcode, ''), NULLIF(identifiers->>'bibcode', ''), bibcode),
    pubinfo     = '{}'::jsonb,
    identifiers = '{}'::jsonb
WHERE (pubinfo IS NOT NULL AND pubinfo <> '{}'::jsonb)
   OR (identifiers IS NOT NULL AND identifiers <> '{}'::jsonb);

-- Idempotent Cleanup (B1.5): Clear stale inline explanation & mind map columns for items already sharded to S3
UPDATE public.library_items
SET
    summary               = CASE WHEN COALESCE(explanation_json_id, '') <> '' AND explanation_json_id !~ '^(local_|err_|insight_|stored_|blob:)' THEN '' ELSE summary END,
    strength              = CASE WHEN COALESCE(explanation_json_id, '') <> '' AND explanation_json_id !~ '^(local_|err_|insight_|stored_|blob:)' THEN '' ELSE strength END,
    weakness              = CASE WHEN COALESCE(explanation_json_id, '') <> '' AND explanation_json_id !~ '^(local_|err_|insight_|stored_|blob:)' THEN '' ELSE weakness END,
    researchmethodology   = CASE WHEN COALESCE(explanation_json_id, '') <> '' AND explanation_json_id !~ '^(local_|err_|insight_|stored_|blob:)' THEN '' ELSE researchmethodology END,
    unfamiliarterminology = CASE WHEN COALESCE(explanation_json_id, '') <> '' AND explanation_json_id !~ '^(local_|err_|insight_|stored_|blob:)' THEN '' ELSE unfamiliarterminology END,
    quicktipsforyou       = CASE WHEN COALESCE(explanation_json_id, '') <> '' AND explanation_json_id !~ '^(local_|err_|insight_|stored_|blob:)' THEN '' ELSE quicktipsforyou END,
    mindmap_data          = CASE WHEN COALESCE(mindmap_json_id, '') <> '' AND mindmap_json_id !~ '^(local_|err_|insight_|stored_|blob:)' THEN NULL ELSE mindmap_data END
WHERE (
    COALESCE(explanation_json_id, '') <> ''
    AND explanation_json_id !~ '^(local_|err_|insight_|stored_|blob:)'
    AND (
        COALESCE(summary, '') <> ''
        OR COALESCE(strength, '') <> ''
        OR COALESCE(weakness, '') <> ''
        OR COALESCE(researchmethodology, '') <> ''
        OR COALESCE(unfamiliarterminology, '') <> ''
        OR COALESCE(quicktipsforyou, '') <> ''
    )
) OR (
    COALESCE(mindmap_json_id, '') <> ''
    AND mindmap_json_id !~ '^(local_|err_|insight_|stored_|blob:)'
    AND mindmap_data IS NOT NULL
);

-- Idempotent Backfill: Refresh search_all for rows missing indexed fields (authors/year/identifiers) or still containing bloated abstract/maininfo (B2.3)
UPDATE public.library_items
SET search_all = search_all
WHERE search_all IS NULL
   OR search_all = ''
   OR (
     array_length(authors, 1) > 0
     AND search_all NOT ILIKE '%' || authors[1] || '%'
   )
   OR (
     COALESCE(year, '') <> ''
     AND search_all NOT ILIKE '%' || year || '%'
   )
   OR (
     COALESCE(pmid, '') <> ''
     AND search_all NOT ILIKE '%' || pmid || '%'
   )
   OR (
     COALESCE(arxivid, '') <> ''
     AND search_all NOT ILIKE '%' || arxivid || '%'
   )
   OR (
     jsonb_typeof(tags->'keyqueries') = 'array'
     AND jsonb_array_length(tags->'keyqueries') > 0
     AND COALESCE(tags->'keyqueries'->>0, '') <> ''
     AND search_all NOT ILIKE '%' || (tags->'keyqueries'->>0) || '%'
   )
   OR (
     COALESCE(abstract, '') <> ''
     AND length(abstract) > 60
     AND search_all ILIKE '%' || left(abstract, 60) || '%'
   )
   OR (
     COALESCE(maininfo, '') <> ''
     AND length(maininfo) > 60
     AND search_all ILIKE '%' || left(maininfo, 60) || '%'
   );

-- Row Level Security (RLS) - Isolasi Strict Personal Workspace
ALTER TABLE public.library_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Isolasi Strict Library Items" ON public.library_items;
CREATE POLICY "Isolasi Strict Library Items" ON public.library_items
FOR ALL
USING (created_by = 'admin-01')
WITH CHECK (created_by = 'admin-01');
