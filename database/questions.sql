-- ==============================================================================
-- TABLES: questions, question_folders, & question_folder_items (Supabase PostgreSQL)
-- Compliant with AGENTS.md, GUIDANCE/DatabaseRule.md, and ActiveDatabaseRule.md
-- Idempotent and Re-runnable DDL Script with Explicit Foreign Key CASCADE
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.questions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid()
);

-- Business Columns for questions (preserving camelCase API field compatibility)
ALTER TABLE public.questions ADD COLUMN IF NOT EXISTS "collectionId" UUID;
ALTER TABLE public.questions ADD COLUMN IF NOT EXISTS "collectionTitle" TEXT DEFAULT '';
ALTER TABLE public.questions ADD COLUMN IF NOT EXISTS "bloomLevel" VARCHAR(32) NOT NULL DEFAULT 'C2 Understand';
ALTER TABLE public.questions ADD COLUMN IF NOT EXISTS "customLabel" TEXT DEFAULT '';
ALTER TABLE public.questions ADD COLUMN IF NOT EXISTS "questionText" TEXT NOT NULL DEFAULT '';
ALTER TABLE public.questions ADD COLUMN IF NOT EXISTS options JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE public.questions ADD COLUMN IF NOT EXISTS "correctAnswer" VARCHAR(8) NOT NULL DEFAULT 'A';
ALTER TABLE public.questions ADD COLUMN IF NOT EXISTS "reasoningCorrect" TEXT DEFAULT '';
ALTER TABLE public.questions ADD COLUMN IF NOT EXISTS "reasoningDistractors" JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE public.questions ADD COLUMN IF NOT EXISTS "verbatimReference" TEXT DEFAULT '';
ALTER TABLE public.questions ADD COLUMN IF NOT EXISTS "evidencePage" INTEGER;
ALTER TABLE public.questions ADD COLUMN IF NOT EXISTS "sourceSection" TEXT DEFAULT '';
ALTER TABLE public.questions ADD COLUMN IF NOT EXISTS language VARCHAR(64) NOT NULL DEFAULT 'English';
ALTER TABLE public.questions ADD COLUMN IF NOT EXISTS "createdAt" TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE public.questions ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE public.questions ADD COLUMN IF NOT EXISTS search_all TEXT;
DROP INDEX IF EXISTS public.idx_questions_search_vector;
ALTER TABLE public.questions DROP COLUMN IF EXISTS search_vector;

-- 8 Mandatory Audit Trail Columns (Xeenaps Standard)
ALTER TABLE public.questions ADD COLUMN IF NOT EXISTS created_datetime TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE public.questions ADD COLUMN IF NOT EXISTS updated_datetime TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE public.questions ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE public.questions ADD COLUMN IF NOT EXISTS created_by TEXT DEFAULT 'admin-01';
ALTER TABLE public.questions ADD COLUMN IF NOT EXISTS created_timezone VARCHAR(64) DEFAULT 'Asia/Jakarta';
ALTER TABLE public.questions ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE public.questions ADD COLUMN IF NOT EXISTS updated_by TEXT DEFAULT 'admin-01';
ALTER TABLE public.questions ADD COLUMN IF NOT EXISTS updated_timezone VARCHAR(64) DEFAULT 'Asia/Jakarta';

-- Safe Idempotent Foreign Key CASCADE to library_items(id)
ALTER TABLE public.questions DROP CONSTRAINT IF EXISTS fk_questions_library_items;
ALTER TABLE public.questions
    ADD CONSTRAINT fk_questions_library_items
    FOREIGN KEY ("collectionId")
    REFERENCES public.library_items(id)
    ON DELETE CASCADE
    ON UPDATE CASCADE;

-- Indexes for Fast Lookup, Filtering, and Search
CREATE INDEX IF NOT EXISTS idx_questions_collection_id ON public.questions("collectionId");
CREATE INDEX IF NOT EXISTS idx_questions_bloom_level ON public.questions("bloomLevel");
CREATE INDEX IF NOT EXISTS idx_questions_created_at ON public.questions("createdAt" DESC);
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX IF NOT EXISTS idx_questions_search_all_trgm ON public.questions USING gin(search_all gin_trgm_ops);

-- Search Index (search_all) & Audit Timestamp Trigger (Idempotent)
CREATE OR REPLACE FUNCTION public.questions_search_vector_trigger()
RETURNS TRIGGER AS $$
BEGIN
    NEW.search_all := CONCAT_WS(' ',
        COALESCE(NEW."questionText", ''),
        COALESCE(NEW."customLabel", ''),
        COALESCE(NEW."bloomLevel", ''),
        COALESCE(NEW."collectionTitle", ''),
        left(COALESCE(NEW."verbatimReference", ''), 250),
        COALESCE(NEW."sourceSection", ''),
        COALESCE(NEW.language, '')
    );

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

DROP TRIGGER IF EXISTS trg_questions_search_vector ON public.questions;
CREATE TRIGGER trg_questions_search_vector
BEFORE INSERT OR UPDATE ON public.questions
FOR EACH ROW EXECUTE FUNCTION public.questions_search_vector_trigger();

-- Idempotent Cleanup (Bab 3 Trigram): Re-index questions whose verbatimReference exceeded 250 chars
UPDATE public.questions
SET search_all = search_all
WHERE length(COALESCE("verbatimReference", '')) > 250
  AND length(COALESCE(search_all, '')) > (
       length(COALESCE("questionText", '')) +
       length(COALESCE("customLabel", '')) +
       length(COALESCE("collectionTitle", '')) +
       400
  );

-- Row Level Security (RLS)
ALTER TABLE public.questions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Isolasi Strict Questions" ON public.questions;
CREATE POLICY "Isolasi Strict Questions" ON public.questions
FOR ALL
USING (created_by = 'admin-01')
WITH CHECK (created_by = 'admin-01');


-- ==============================================================================
-- TABLE: question_folders (Non-Destructive Question Groups / Exam Sets)
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.question_folders (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid()
);

ALTER TABLE public.question_folders ADD COLUMN IF NOT EXISTS name TEXT NOT NULL DEFAULT 'Untitled Group';
ALTER TABLE public.question_folders ADD COLUMN IF NOT EXISTS description TEXT DEFAULT '';
ALTER TABLE public.question_folders ADD COLUMN IF NOT EXISTS color VARCHAR(32) NOT NULL DEFAULT '#004A74';
ALTER TABLE public.question_folders ADD COLUMN IF NOT EXISTS is_pinned BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE public.question_folders ADD COLUMN IF NOT EXISTS search_all TEXT;
DROP INDEX IF EXISTS public.idx_question_folders_search_vector;
ALTER TABLE public.question_folders DROP COLUMN IF EXISTS search_vector;

-- 8 Mandatory Audit Trail Columns
ALTER TABLE public.question_folders ADD COLUMN IF NOT EXISTS created_datetime TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE public.question_folders ADD COLUMN IF NOT EXISTS updated_datetime TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE public.question_folders ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE public.question_folders ADD COLUMN IF NOT EXISTS created_by TEXT DEFAULT 'admin-01';
ALTER TABLE public.question_folders ADD COLUMN IF NOT EXISTS created_timezone VARCHAR(64) DEFAULT 'Asia/Jakarta';
ALTER TABLE public.question_folders ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE public.question_folders ADD COLUMN IF NOT EXISTS updated_by TEXT DEFAULT 'admin-01';
ALTER TABLE public.question_folders ADD COLUMN IF NOT EXISTS updated_timezone VARCHAR(64) DEFAULT 'Asia/Jakarta';

CREATE INDEX IF NOT EXISTS idx_question_folders_pinned_updated ON public.question_folders(is_pinned DESC, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_question_folders_search_all_trgm ON public.question_folders USING gin(search_all gin_trgm_ops);

CREATE OR REPLACE FUNCTION public.question_folders_search_vector_trigger()
RETURNS TRIGGER AS $$
BEGIN
    NEW.search_all := CONCAT_WS(' ',
        COALESCE(NEW.name, ''),
        COALESCE(NEW.description, '')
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

DROP TRIGGER IF EXISTS trg_question_folders_search_vector ON public.question_folders;
CREATE TRIGGER trg_question_folders_search_vector
BEFORE INSERT OR UPDATE ON public.question_folders
FOR EACH ROW EXECUTE FUNCTION public.question_folders_search_vector_trigger();

ALTER TABLE public.question_folders ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Isolasi Strict Question Folders" ON public.question_folders;
CREATE POLICY "Isolasi Strict Question Folders" ON public.question_folders
FOR ALL
USING (created_by = 'admin-01')
WITH CHECK (created_by = 'admin-01');


-- ==============================================================================
-- JUNCTION TABLE: question_folder_items (Many-to-Many Question Group <-> Question)
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.question_folder_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid()
);

ALTER TABLE public.question_folder_items ADD COLUMN IF NOT EXISTS folder_id UUID NOT NULL;
ALTER TABLE public.question_folder_items ADD COLUMN IF NOT EXISTS question_id UUID NOT NULL;
ALTER TABLE public.question_folder_items ADD COLUMN IF NOT EXISTS added_at TIMESTAMPTZ DEFAULT NOW();

-- 8 Mandatory Audit Trail Columns
ALTER TABLE public.question_folder_items ADD COLUMN IF NOT EXISTS created_datetime TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE public.question_folder_items ADD COLUMN IF NOT EXISTS updated_datetime TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE public.question_folder_items ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE public.question_folder_items ADD COLUMN IF NOT EXISTS created_by TEXT DEFAULT 'admin-01';
ALTER TABLE public.question_folder_items ADD COLUMN IF NOT EXISTS created_timezone VARCHAR(64) DEFAULT 'Asia/Jakarta';
ALTER TABLE public.question_folder_items ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE public.question_folder_items ADD COLUMN IF NOT EXISTS updated_by TEXT DEFAULT 'admin-01';
ALTER TABLE public.question_folder_items ADD COLUMN IF NOT EXISTS updated_timezone VARCHAR(64) DEFAULT 'Asia/Jakarta';

ALTER TABLE public.question_folder_items DROP CONSTRAINT IF EXISTS fk_question_folder_items_folder;
ALTER TABLE public.question_folder_items
    ADD CONSTRAINT fk_question_folder_items_folder
    FOREIGN KEY (folder_id)
    REFERENCES public.question_folders(id)
    ON DELETE CASCADE
    ON UPDATE CASCADE;

ALTER TABLE public.question_folder_items DROP CONSTRAINT IF EXISTS fk_question_folder_items_question;
ALTER TABLE public.question_folder_items
    ADD CONSTRAINT fk_question_folder_items_question
    FOREIGN KEY (question_id)
    REFERENCES public.questions(id)
    ON DELETE CASCADE
    ON UPDATE CASCADE;

ALTER TABLE public.question_folder_items DROP CONSTRAINT IF EXISTS uq_question_folder_items_pair;
ALTER TABLE public.question_folder_items
    ADD CONSTRAINT uq_question_folder_items_pair
    UNIQUE (folder_id, question_id);

CREATE INDEX IF NOT EXISTS idx_question_folder_items_folder_id ON public.question_folder_items(folder_id);
CREATE INDEX IF NOT EXISTS idx_question_folder_items_question_id ON public.question_folder_items(question_id);

CREATE OR REPLACE FUNCTION public.question_folder_items_audit_trigger()
RETURNS TRIGGER AS $$
BEGIN
    IF NEW.created_at IS NULL THEN
        NEW.created_at := COALESCE(NEW.created_datetime, NOW());
    END IF;
    IF NEW.created_datetime IS NULL THEN
        NEW.created_datetime := COALESCE(NEW.created_at, NOW());
    END IF;
    IF NEW.added_at IS NULL THEN
        NEW.added_at := NOW();
    END IF;
    NEW.updated_at := NOW();
    NEW.updated_datetime := NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_question_folder_items_audit ON public.question_folder_items;
CREATE TRIGGER trg_question_folder_items_audit
BEFORE INSERT OR UPDATE ON public.question_folder_items
FOR EACH ROW EXECUTE FUNCTION public.question_folder_items_audit_trigger();

CREATE OR REPLACE FUNCTION public.question_folder_items_touch_folder_trigger()
RETURNS TRIGGER AS $$
DECLARE
    target_folder_id UUID;
BEGIN
    target_folder_id := COALESCE(NEW.folder_id, OLD.folder_id);
    IF target_folder_id IS NOT NULL THEN
        UPDATE public.question_folders
        SET updated_at = NOW(),
            updated_datetime = NOW()
        WHERE id = target_folder_id;
    END IF;
    RETURN COALESCE(NEW, OLD);
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_question_folder_items_touch_folder ON public.question_folder_items;
CREATE TRIGGER trg_question_folder_items_touch_folder
AFTER INSERT OR DELETE ON public.question_folder_items
FOR EACH ROW EXECUTE FUNCTION public.question_folder_items_touch_folder_trigger();

ALTER TABLE public.question_folder_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Isolasi Strict Question Folder Items" ON public.question_folder_items;
CREATE POLICY "Isolasi Strict Question Folder Items" ON public.question_folder_items
FOR ALL
USING (created_by = 'admin-01')
WITH CHECK (created_by = 'admin-01');
