-- ==============================================================================
-- TABLES: review_projects, review_items, library_study_cards, review_themes
-- Module: Literature & Systematic Review Workbench
-- Architecture: Compliant with AGENTS.md, DatabaseRule.md, and ActiveDatabaseRule.md
-- Idempotent and Re-runnable DDL Script with Explicit Foreign Key CASCADE
-- ==============================================================================

-- 1. MASTER TABLE: review_projects
CREATE TABLE IF NOT EXISTS public.review_projects (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL DEFAULT '',
    label TEXT DEFAULT '',
    review_type VARCHAR(32) NOT NULL DEFAULT 'Systematic',
    central_question TEXT DEFAULT '',
    topic TEXT DEFAULT '',
    inclusion_criteria TEXT DEFAULT '',
    exclusion_criteria TEXT DEFAULT '',
    include_keywords TEXT[] DEFAULT '{}',
    exclude_keywords TEXT[] DEFAULT '{}',
    citation_style VARCHAR(64) NOT NULL DEFAULT 'APA 7th Edition',
    status VARCHAR(32) NOT NULL DEFAULT 'Screening',
    review_json_id TEXT DEFAULT '',
    corpus_json_id TEXT DEFAULT '',
    storage_node_url TEXT DEFAULT '',
    is_favorite BOOLEAN NOT NULL DEFAULT false,
    search_all TEXT DEFAULT '',

    -- 8 Mandatory Audit Trail Columns
    created_datetime TIMESTAMPTZ DEFAULT NOW(),
    updated_datetime TIMESTAMPTZ DEFAULT NOW(),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    created_by TEXT DEFAULT 'admin-01',
    created_timezone VARCHAR(64) DEFAULT 'Asia/Jakarta',
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    updated_by TEXT DEFAULT 'admin-01',
    updated_timezone VARCHAR(64) DEFAULT 'Asia/Jakarta'
);

ALTER TABLE public.review_projects ADD COLUMN IF NOT EXISTS title TEXT NOT NULL DEFAULT '';
ALTER TABLE public.review_projects ADD COLUMN IF NOT EXISTS label TEXT DEFAULT '';
ALTER TABLE public.review_projects ADD COLUMN IF NOT EXISTS review_type VARCHAR(32) NOT NULL DEFAULT 'Systematic';
ALTER TABLE public.review_projects ADD COLUMN IF NOT EXISTS central_question TEXT DEFAULT '';
ALTER TABLE public.review_projects ADD COLUMN IF NOT EXISTS topic TEXT DEFAULT '';
ALTER TABLE public.review_projects ADD COLUMN IF NOT EXISTS inclusion_criteria TEXT DEFAULT '';
ALTER TABLE public.review_projects ADD COLUMN IF NOT EXISTS exclusion_criteria TEXT DEFAULT '';
ALTER TABLE public.review_projects ADD COLUMN IF NOT EXISTS include_keywords TEXT[] DEFAULT '{}';
ALTER TABLE public.review_projects ADD COLUMN IF NOT EXISTS exclude_keywords TEXT[] DEFAULT '{}';
ALTER TABLE public.review_projects ADD COLUMN IF NOT EXISTS citation_style VARCHAR(64) NOT NULL DEFAULT 'APA 7th Edition';
ALTER TABLE public.review_projects ADD COLUMN IF NOT EXISTS status VARCHAR(32) NOT NULL DEFAULT 'Screening';
ALTER TABLE public.review_projects ADD COLUMN IF NOT EXISTS review_json_id TEXT DEFAULT '';
ALTER TABLE public.review_projects ADD COLUMN IF NOT EXISTS corpus_json_id TEXT DEFAULT '';
ALTER TABLE public.review_projects ADD COLUMN IF NOT EXISTS storage_node_url TEXT DEFAULT '';
ALTER TABLE public.review_projects ADD COLUMN IF NOT EXISTS is_favorite BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE public.review_projects ADD COLUMN IF NOT EXISTS search_all TEXT DEFAULT '';
ALTER TABLE public.review_projects ADD COLUMN IF NOT EXISTS created_datetime TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE public.review_projects ADD COLUMN IF NOT EXISTS updated_datetime TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE public.review_projects ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE public.review_projects ADD COLUMN IF NOT EXISTS created_by TEXT DEFAULT 'admin-01';
ALTER TABLE public.review_projects ADD COLUMN IF NOT EXISTS created_timezone VARCHAR(64) DEFAULT 'Asia/Jakarta';
ALTER TABLE public.review_projects ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE public.review_projects ADD COLUMN IF NOT EXISTS updated_by TEXT DEFAULT 'admin-01';
ALTER TABLE public.review_projects ADD COLUMN IF NOT EXISTS updated_timezone VARCHAR(64) DEFAULT 'Asia/Jakarta';

CREATE INDEX IF NOT EXISTS idx_review_projects_type ON public.review_projects(review_type);
CREATE INDEX IF NOT EXISTS idx_review_projects_status ON public.review_projects(status);
CREATE INDEX IF NOT EXISTS idx_review_projects_created_at ON public.review_projects(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_review_projects_updated_at ON public.review_projects(updated_at DESC);
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX IF NOT EXISTS idx_review_projects_search_all_trgm ON public.review_projects USING gin(search_all gin_trgm_ops);

CREATE OR REPLACE FUNCTION public.review_projects_search_trigger()
RETURNS TRIGGER AS $$
BEGIN
    NEW.search_all := LOWER(CONCAT_WS(' ',
        COALESCE(NEW.title, ''),
        COALESCE(NEW.label, ''),
        COALESCE(NEW.review_type, ''),
        COALESCE(NEW.topic, ''),
        COALESCE(NEW.central_question, ''),
        COALESCE(NEW.inclusion_criteria, ''),
        COALESCE(NEW.exclusion_criteria, ''),
        COALESCE(array_to_string(NEW.include_keywords, ' '), ''),
        COALESCE(array_to_string(NEW.exclude_keywords, ' '), '')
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

DROP TRIGGER IF EXISTS trg_review_projects_search ON public.review_projects;
CREATE TRIGGER trg_review_projects_search
BEFORE INSERT OR UPDATE ON public.review_projects
FOR EACH ROW EXECUTE FUNCTION public.review_projects_search_trigger();

ALTER TABLE public.review_projects ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Isolasi Strict Review Projects" ON public.review_projects;
CREATE POLICY "Isolasi Strict Review Projects" ON public.review_projects
FOR ALL USING (created_by = 'admin-01') WITH CHECK (created_by = 'admin-01');


-- 2. CHILD TABLE: review_items (Per-Project Rayyan Screening & Corpus Workspace)
CREATE TABLE IF NOT EXISTS public.review_items (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL,
    library_item_id TEXT DEFAULT '',
    source_origin VARCHAR(32) NOT NULL DEFAULT 'library',
    pdf_eligibility VARCHAR(32) NOT NULL DEFAULT 'abstract_only',
    title TEXT NOT NULL DEFAULT '',
    authors TEXT[] DEFAULT '{}',
    year VARCHAR(16) DEFAULT '',
    journal_name TEXT DEFAULT '',
    doi TEXT DEFAULT '',
    pmid VARCHAR(32) DEFAULT '',
    arxiv_id VARCHAR(32) DEFAULT '',
    url TEXT DEFAULT '',
    abstract TEXT DEFAULT '',
    keywords TEXT[] DEFAULT '{}',
    screening_status VARCHAR(32) NOT NULL DEFAULT 'Undecided',
    exclusion_reason TEXT DEFAULT '',
    is_duplicate BOOLEAN NOT NULL DEFAULT false,
    duplicate_of_id TEXT DEFAULT '',
    reviewer_notes TEXT DEFAULT '',
    theme_id TEXT DEFAULT '',
    custom_tags TEXT[] DEFAULT '{}',
    search_index TEXT DEFAULT '',
    search_all TEXT DEFAULT '',

    -- 8 Mandatory Audit Trail Columns
    created_datetime TIMESTAMPTZ DEFAULT NOW(),
    updated_datetime TIMESTAMPTZ DEFAULT NOW(),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    created_by TEXT DEFAULT 'admin-01',
    created_timezone VARCHAR(64) DEFAULT 'Asia/Jakarta',
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    updated_by TEXT DEFAULT 'admin-01',
    updated_timezone VARCHAR(64) DEFAULT 'Asia/Jakarta'
);

ALTER TABLE public.review_items ADD COLUMN IF NOT EXISTS project_id TEXT NOT NULL DEFAULT '';
ALTER TABLE public.review_items ADD COLUMN IF NOT EXISTS library_item_id TEXT DEFAULT '';
ALTER TABLE public.review_items ADD COLUMN IF NOT EXISTS source_origin VARCHAR(32) NOT NULL DEFAULT 'library';
ALTER TABLE public.review_items ADD COLUMN IF NOT EXISTS pdf_eligibility VARCHAR(32) NOT NULL DEFAULT 'abstract_only';
ALTER TABLE public.review_items ADD COLUMN IF NOT EXISTS title TEXT NOT NULL DEFAULT '';
ALTER TABLE public.review_items ADD COLUMN IF NOT EXISTS authors TEXT[] DEFAULT '{}';
ALTER TABLE public.review_items ADD COLUMN IF NOT EXISTS year VARCHAR(16) DEFAULT '';
ALTER TABLE public.review_items ADD COLUMN IF NOT EXISTS journal_name TEXT DEFAULT '';
ALTER TABLE public.review_items ADD COLUMN IF NOT EXISTS doi TEXT DEFAULT '';
ALTER TABLE public.review_items ADD COLUMN IF NOT EXISTS pmid VARCHAR(32) DEFAULT '';
ALTER TABLE public.review_items ADD COLUMN IF NOT EXISTS arxiv_id VARCHAR(32) DEFAULT '';
ALTER TABLE public.review_items ADD COLUMN IF NOT EXISTS url TEXT DEFAULT '';
ALTER TABLE public.review_items ADD COLUMN IF NOT EXISTS abstract TEXT DEFAULT '';
ALTER TABLE public.review_items ADD COLUMN IF NOT EXISTS keywords TEXT[] DEFAULT '{}';
ALTER TABLE public.review_items ADD COLUMN IF NOT EXISTS screening_status VARCHAR(32) NOT NULL DEFAULT 'Undecided';
ALTER TABLE public.review_items ADD COLUMN IF NOT EXISTS exclusion_reason TEXT DEFAULT '';
ALTER TABLE public.review_items ADD COLUMN IF NOT EXISTS is_duplicate BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE public.review_items ADD COLUMN IF NOT EXISTS duplicate_of_id TEXT DEFAULT '';
ALTER TABLE public.review_items ADD COLUMN IF NOT EXISTS reviewer_notes TEXT DEFAULT '';
ALTER TABLE public.review_items ADD COLUMN IF NOT EXISTS theme_id TEXT DEFAULT '';
ALTER TABLE public.review_items ADD COLUMN IF NOT EXISTS custom_tags TEXT[] DEFAULT '{}';
ALTER TABLE public.review_items ADD COLUMN IF NOT EXISTS search_index TEXT DEFAULT '';
ALTER TABLE public.review_items ADD COLUMN IF NOT EXISTS search_all TEXT DEFAULT '';
ALTER TABLE public.review_items ADD COLUMN IF NOT EXISTS created_datetime TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE public.review_items ADD COLUMN IF NOT EXISTS updated_datetime TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE public.review_items ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE public.review_items ADD COLUMN IF NOT EXISTS created_by TEXT DEFAULT 'admin-01';
ALTER TABLE public.review_items ADD COLUMN IF NOT EXISTS created_timezone VARCHAR(64) DEFAULT 'Asia/Jakarta';
ALTER TABLE public.review_items ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE public.review_items ADD COLUMN IF NOT EXISTS updated_by TEXT DEFAULT 'admin-01';
ALTER TABLE public.review_items ADD COLUMN IF NOT EXISTS updated_timezone VARCHAR(64) DEFAULT 'Asia/Jakarta';

ALTER TABLE public.review_items DROP CONSTRAINT IF EXISTS fk_review_items_project;
ALTER TABLE public.review_items
    ADD CONSTRAINT fk_review_items_project
    FOREIGN KEY (project_id)
    REFERENCES public.review_projects(id)
    ON DELETE CASCADE
    ON UPDATE CASCADE;

CREATE INDEX IF NOT EXISTS idx_review_items_project ON public.review_items(project_id);
CREATE INDEX IF NOT EXISTS idx_review_items_project_status ON public.review_items(project_id, screening_status);
CREATE INDEX IF NOT EXISTS idx_review_items_library_item ON public.review_items(library_item_id);
CREATE INDEX IF NOT EXISTS idx_review_items_theme ON public.review_items(project_id, theme_id);
CREATE INDEX IF NOT EXISTS idx_review_items_doi ON public.review_items(doi);
CREATE INDEX IF NOT EXISTS idx_review_items_search_all_trgm ON public.review_items USING gin(search_all gin_trgm_ops);
CREATE UNIQUE INDEX IF NOT EXISTS uq_review_items_project_library
    ON public.review_items(project_id, library_item_id)
    WHERE library_item_id IS NOT NULL AND library_item_id <> '';

CREATE OR REPLACE FUNCTION public.review_items_search_trigger()
RETURNS TRIGGER AS $$
BEGIN
    NEW.search_all := LOWER(CONCAT_WS(' ',
        COALESCE(NEW.title, ''),
        COALESCE(array_to_string(NEW.authors, ' '), ''),
        COALESCE(NEW.year, ''),
        COALESCE(NEW.journal_name, ''),
        COALESCE(NEW.doi, ''),
        COALESCE(array_to_string(NEW.keywords, ' '), ''),
        CASE
            WHEN COALESCE(NEW.search_index, '') <> '' THEN left(NEW.search_index, 350)
            ELSE left(COALESCE(NEW.abstract, ''), 350)
        END,
        COALESCE(NEW.exclusion_reason, ''),
        left(COALESCE(NEW.reviewer_notes, ''), 400)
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

DROP TRIGGER IF EXISTS trg_review_items_search ON public.review_items;
CREATE TRIGGER trg_review_items_search
BEFORE INSERT OR UPDATE ON public.review_items
FOR EACH ROW EXECUTE FUNCTION public.review_items_search_trigger();

ALTER TABLE public.review_items ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Isolasi Strict Review Items" ON public.review_items;
CREATE POLICY "Isolasi Strict Review Items" ON public.review_items
FOR ALL USING (created_by = 'admin-01') WITH CHECK (created_by = 'admin-01');


-- 3. CANONICAL REUSABLE TABLE: library_study_cards (One-Door Paper Card JSON)
CREATE TABLE IF NOT EXISTS public.library_study_cards (
    id TEXT PRIMARY KEY,
    library_item_id TEXT DEFAULT '',
    review_item_id TEXT DEFAULT '',
    coverage_type VARCHAR(32) NOT NULL DEFAULT 'abstract_only',
    confidence_level VARCHAR(16) NOT NULL DEFAULT 'medium',
    extraction_status VARCHAR(32) NOT NULL DEFAULT 'pending',
    extraction_error TEXT DEFAULT '',
    manual_locked BOOLEAN NOT NULL DEFAULT false,
    research_question TEXT DEFAULT '',
    study_design TEXT DEFAULT '',
    methodology TEXT DEFAULT '',
    sample_scope TEXT DEFAULT '',
    context_country TEXT DEFAULT '',
    variables_or_intervention TEXT DEFAULT '',
    key_findings JSONB DEFAULT '[]'::jsonb,
    limitations JSONB DEFAULT '[]'::jsonb,
    future_research TEXT DEFAULT '',
    quality_appraisal TEXT DEFAULT '',
    evidence_quotes JSONB DEFAULT '[]'::jsonb,
    compact_summary TEXT DEFAULT '',
    ai_provider VARCHAR(32) DEFAULT '',
    ai_model TEXT DEFAULT '',
    card_json_id TEXT DEFAULT '',
    storage_node_url TEXT DEFAULT '',
    extracted_at TIMESTAMPTZ,

    -- 8 Mandatory Audit Trail Columns
    created_datetime TIMESTAMPTZ DEFAULT NOW(),
    updated_datetime TIMESTAMPTZ DEFAULT NOW(),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    created_by TEXT DEFAULT 'admin-01',
    created_timezone VARCHAR(64) DEFAULT 'Asia/Jakarta',
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    updated_by TEXT DEFAULT 'admin-01',
    updated_timezone VARCHAR(64) DEFAULT 'Asia/Jakarta'
);

ALTER TABLE public.library_study_cards ADD COLUMN IF NOT EXISTS library_item_id TEXT DEFAULT '';
ALTER TABLE public.library_study_cards ADD COLUMN IF NOT EXISTS review_item_id TEXT DEFAULT '';
ALTER TABLE public.library_study_cards ADD COLUMN IF NOT EXISTS coverage_type VARCHAR(32) NOT NULL DEFAULT 'abstract_only';
ALTER TABLE public.library_study_cards ADD COLUMN IF NOT EXISTS confidence_level VARCHAR(16) NOT NULL DEFAULT 'medium';
ALTER TABLE public.library_study_cards ADD COLUMN IF NOT EXISTS extraction_status VARCHAR(32) NOT NULL DEFAULT 'pending';
ALTER TABLE public.library_study_cards ADD COLUMN IF NOT EXISTS extraction_error TEXT DEFAULT '';
ALTER TABLE public.library_study_cards ADD COLUMN IF NOT EXISTS manual_locked BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE public.library_study_cards ADD COLUMN IF NOT EXISTS research_question TEXT DEFAULT '';
ALTER TABLE public.library_study_cards ADD COLUMN IF NOT EXISTS study_design TEXT DEFAULT '';
ALTER TABLE public.library_study_cards ADD COLUMN IF NOT EXISTS methodology TEXT DEFAULT '';
ALTER TABLE public.library_study_cards ADD COLUMN IF NOT EXISTS sample_scope TEXT DEFAULT '';
ALTER TABLE public.library_study_cards ADD COLUMN IF NOT EXISTS context_country TEXT DEFAULT '';
ALTER TABLE public.library_study_cards ADD COLUMN IF NOT EXISTS variables_or_intervention TEXT DEFAULT '';
ALTER TABLE public.library_study_cards ADD COLUMN IF NOT EXISTS key_findings JSONB DEFAULT '[]'::jsonb;
ALTER TABLE public.library_study_cards ADD COLUMN IF NOT EXISTS limitations JSONB DEFAULT '[]'::jsonb;
ALTER TABLE public.library_study_cards ADD COLUMN IF NOT EXISTS future_research TEXT DEFAULT '';
ALTER TABLE public.library_study_cards ADD COLUMN IF NOT EXISTS quality_appraisal TEXT DEFAULT '';
ALTER TABLE public.library_study_cards ADD COLUMN IF NOT EXISTS evidence_quotes JSONB DEFAULT '[]'::jsonb;
ALTER TABLE public.library_study_cards ADD COLUMN IF NOT EXISTS compact_summary TEXT DEFAULT '';
ALTER TABLE public.library_study_cards ADD COLUMN IF NOT EXISTS ai_provider VARCHAR(32) DEFAULT '';
ALTER TABLE public.library_study_cards ADD COLUMN IF NOT EXISTS ai_model TEXT DEFAULT '';
ALTER TABLE public.library_study_cards ADD COLUMN IF NOT EXISTS card_json_id TEXT DEFAULT '';
ALTER TABLE public.library_study_cards ADD COLUMN IF NOT EXISTS storage_node_url TEXT DEFAULT '';
ALTER TABLE public.library_study_cards ADD COLUMN IF NOT EXISTS extracted_at TIMESTAMPTZ;
ALTER TABLE public.library_study_cards ADD COLUMN IF NOT EXISTS created_datetime TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE public.library_study_cards ADD COLUMN IF NOT EXISTS updated_datetime TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE public.library_study_cards ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE public.library_study_cards ADD COLUMN IF NOT EXISTS created_by TEXT DEFAULT 'admin-01';
ALTER TABLE public.library_study_cards ADD COLUMN IF NOT EXISTS created_timezone VARCHAR(64) DEFAULT 'Asia/Jakarta';
ALTER TABLE public.library_study_cards ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE public.library_study_cards ADD COLUMN IF NOT EXISTS updated_by TEXT DEFAULT 'admin-01';
ALTER TABLE public.library_study_cards ADD COLUMN IF NOT EXISTS updated_timezone VARCHAR(64) DEFAULT 'Asia/Jakarta';

CREATE UNIQUE INDEX IF NOT EXISTS uq_library_study_cards_library_item
    ON public.library_study_cards(library_item_id)
    WHERE library_item_id IS NOT NULL AND library_item_id <> '';
CREATE UNIQUE INDEX IF NOT EXISTS uq_library_study_cards_review_item
    ON public.library_study_cards(review_item_id)
    WHERE review_item_id IS NOT NULL AND review_item_id <> '';
CREATE INDEX IF NOT EXISTS idx_library_study_cards_status ON public.library_study_cards(extraction_status);
CREATE INDEX IF NOT EXISTS idx_library_study_cards_design ON public.library_study_cards(study_design);

ALTER TABLE public.library_study_cards ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Isolasi Strict Study Cards" ON public.library_study_cards;
CREATE POLICY "Isolasi Strict Study Cards" ON public.library_study_cards
FOR ALL USING (created_by = 'admin-01') WITH CHECK (created_by = 'admin-01');


-- 4. CHILD TABLE: review_themes (Thematic Clustering & On-Demand Blueprints)
CREATE TABLE IF NOT EXISTS public.review_themes (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL,
    name TEXT NOT NULL DEFAULT '',
    description TEXT DEFAULT '',
    sort_order INTEGER NOT NULL DEFAULT 0,
    review_item_ids TEXT[] DEFAULT '{}',
    consensus_points JSONB DEFAULT '[]'::jsonb,
    contradiction_points JSONB DEFAULT '[]'::jsonb,
    methodology_gaps JSONB DEFAULT '[]'::jsonb,
    blueprint_outline JSONB DEFAULT '[]'::jsonb,
    synthesis_narrative TEXT DEFAULT '',
    cited_item_ids TEXT[] DEFAULT '{}',
    is_generated BOOLEAN NOT NULL DEFAULT false,
    theme_json_id TEXT DEFAULT '',
    storage_node_url TEXT DEFAULT '',

    -- 8 Mandatory Audit Trail Columns
    created_datetime TIMESTAMPTZ DEFAULT NOW(),
    updated_datetime TIMESTAMPTZ DEFAULT NOW(),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    created_by TEXT DEFAULT 'admin-01',
    created_timezone VARCHAR(64) DEFAULT 'Asia/Jakarta',
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    updated_by TEXT DEFAULT 'admin-01',
    updated_timezone VARCHAR(64) DEFAULT 'Asia/Jakarta'
);

ALTER TABLE public.review_themes ADD COLUMN IF NOT EXISTS project_id TEXT NOT NULL DEFAULT '';
ALTER TABLE public.review_themes ADD COLUMN IF NOT EXISTS name TEXT NOT NULL DEFAULT '';
ALTER TABLE public.review_themes ADD COLUMN IF NOT EXISTS description TEXT DEFAULT '';
ALTER TABLE public.review_themes ADD COLUMN IF NOT EXISTS sort_order INTEGER NOT NULL DEFAULT 0;
ALTER TABLE public.review_themes ADD COLUMN IF NOT EXISTS review_item_ids TEXT[] DEFAULT '{}';
ALTER TABLE public.review_themes ADD COLUMN IF NOT EXISTS consensus_points JSONB DEFAULT '[]'::jsonb;
ALTER TABLE public.review_themes ADD COLUMN IF NOT EXISTS contradiction_points JSONB DEFAULT '[]'::jsonb;
ALTER TABLE public.review_themes ADD COLUMN IF NOT EXISTS methodology_gaps JSONB DEFAULT '[]'::jsonb;
ALTER TABLE public.review_themes ADD COLUMN IF NOT EXISTS blueprint_outline JSONB DEFAULT '[]'::jsonb;
ALTER TABLE public.review_themes ADD COLUMN IF NOT EXISTS synthesis_narrative TEXT DEFAULT '';
ALTER TABLE public.review_themes ADD COLUMN IF NOT EXISTS cited_item_ids TEXT[] DEFAULT '{}';
ALTER TABLE public.review_themes ADD COLUMN IF NOT EXISTS is_generated BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE public.review_themes ADD COLUMN IF NOT EXISTS theme_json_id TEXT DEFAULT '';
ALTER TABLE public.review_themes ADD COLUMN IF NOT EXISTS storage_node_url TEXT DEFAULT '';
ALTER TABLE public.review_themes ADD COLUMN IF NOT EXISTS created_datetime TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE public.review_themes ADD COLUMN IF NOT EXISTS updated_datetime TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE public.review_themes ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE public.review_themes ADD COLUMN IF NOT EXISTS created_by TEXT DEFAULT 'admin-01';
ALTER TABLE public.review_themes ADD COLUMN IF NOT EXISTS created_timezone VARCHAR(64) DEFAULT 'Asia/Jakarta';
ALTER TABLE public.review_themes ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE public.review_themes ADD COLUMN IF NOT EXISTS updated_by TEXT DEFAULT 'admin-01';
ALTER TABLE public.review_themes ADD COLUMN IF NOT EXISTS updated_timezone VARCHAR(64) DEFAULT 'Asia/Jakarta';

ALTER TABLE public.review_themes DROP CONSTRAINT IF EXISTS fk_review_themes_project;
ALTER TABLE public.review_themes
    ADD CONSTRAINT fk_review_themes_project
    FOREIGN KEY (project_id)
    REFERENCES public.review_projects(id)
    ON DELETE CASCADE
    ON UPDATE CASCADE;

CREATE INDEX IF NOT EXISTS idx_review_themes_project ON public.review_themes(project_id, sort_order);

-- Idempotent Cleanup: Clear heavy inline fields already sharded to S3
UPDATE public.review_items ri
SET abstract = ''
FROM public.review_projects rp
WHERE ri.project_id = rp.id
  AND COALESCE(rp.corpus_json_id, '') <> ''
  AND rp.corpus_json_id !~ '^(local_|err_|insight_|stored_|blob:)'
  AND COALESCE(ri.abstract, '') <> '';

-- Idempotent Cleanup (Bab 3 Trigram): Trim bloated review_items search_index / search_all to 350 chars
UPDATE public.review_items
SET search_index = left(COALESCE(search_index, ''), 350)
WHERE length(COALESCE(search_index, '')) > 350
   OR length(COALESCE(search_all, '')) > (
        length(COALESCE(title, '')) +
        length(COALESCE(array_to_string(authors, ' '), '')) +
        length(COALESCE(journal_name, '')) +
        length(COALESCE(array_to_string(keywords, ' '), '')) +
        900
   );

UPDATE public.library_study_cards
SET research_question = NULL,
    methodology = NULL,
    sample_scope = NULL,
    variables_or_intervention = NULL,
    key_findings = '[]'::jsonb,
    limitations = '[]'::jsonb,
    future_research = NULL,
    quality_appraisal = NULL,
    evidence_quotes = '[]'::jsonb,
    compact_summary = ''
WHERE COALESCE(card_json_id, '') <> ''
  AND card_json_id !~ '^(local_|err_|insight_|stored_|blob:)'
  AND (
    COALESCE(research_question, '') <> ''
    OR COALESCE(methodology, '') <> ''
    OR COALESCE(compact_summary, '') <> ''
    OR COALESCE(key_findings, '[]'::jsonb) <> '[]'::jsonb
    OR COALESCE(evidence_quotes, '[]'::jsonb) <> '[]'::jsonb
  );

UPDATE public.review_themes
SET consensus_points = '[]'::jsonb,
    contradiction_points = '[]'::jsonb,
    methodology_gaps = '[]'::jsonb,
    blueprint_outline = '[]'::jsonb,
    synthesis_narrative = ''
WHERE COALESCE(theme_json_id, '') <> ''
  AND theme_json_id !~ '^(local_|err_|insight_|stored_|blob:)'
  AND (
    COALESCE(synthesis_narrative, '') <> ''
    OR COALESCE(blueprint_outline, '[]'::jsonb) <> '[]'::jsonb
    OR COALESCE(consensus_points, '[]'::jsonb) <> '[]'::jsonb
  );

ALTER TABLE public.review_themes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Isolasi Strict Review Themes" ON public.review_themes;
CREATE POLICY "Isolasi Strict Review Themes" ON public.review_themes
FOR ALL USING (created_by = 'admin-01') WITH CHECK (created_by = 'admin-01');
