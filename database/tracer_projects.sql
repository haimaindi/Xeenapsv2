-- ==============================================================================
-- TABLES: tracer_projects, tracer_todos, tracer_logs, tracer_references, tracer_finance
-- Module: Research (formerly Tracer)
-- Architecture: Compliant with AGENTS.md, DatabaseRule.md, and ActiveDatabaseRule.md
-- Idempotent and Re-runnable DDL Script with Explicit Foreign Key CASCADE
-- ==============================================================================

-- 1. MASTER TABLE: tracer_projects
CREATE TABLE IF NOT EXISTS public.tracer_projects (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL DEFAULT '',
    label TEXT DEFAULT '',
    topic TEXT DEFAULT '',
    "problemStatement" TEXT DEFAULT '',
    "researchGap" TEXT DEFAULT '',
    "researchQuestion" TEXT DEFAULT '',
    methodology TEXT DEFAULT '',
    population TEXT DEFAULT '',
    keywords TEXT[] DEFAULT '{}',
    category VARCHAR(64) DEFAULT 'Research',
    authors TEXT[] DEFAULT '{}',
    "startDate" VARCHAR(32) DEFAULT '',
    "estEndDate" VARCHAR(32) DEFAULT '',
    status VARCHAR(32) DEFAULT 'In Progress',
    progress INTEGER DEFAULT 0,
    "linkedPublicationIds" TEXT[] DEFAULT '{}',
    "externalPublications" JSONB DEFAULT '[]'::jsonb,
    "externalPubsCount" INTEGER DEFAULT 0,
    vault_items JSONB DEFAULT '[]'::jsonb,
    "vaultJsonId" TEXT DEFAULT '',
    "storageNodeUrl" TEXT DEFAULT '',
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

ALTER TABLE public.tracer_projects ADD COLUMN IF NOT EXISTS "linkedPublicationIds" TEXT[] DEFAULT '{}';
ALTER TABLE public.tracer_projects ADD COLUMN IF NOT EXISTS "externalPublications" JSONB DEFAULT '[]'::jsonb;
ALTER TABLE public.tracer_projects ADD COLUMN IF NOT EXISTS "externalPubsCount" INTEGER DEFAULT 0;
ALTER TABLE public.tracer_projects ADD COLUMN IF NOT EXISTS vault_items JSONB DEFAULT '[]'::jsonb;
ALTER TABLE public.tracer_projects ADD COLUMN IF NOT EXISTS "vaultJsonId" TEXT DEFAULT '';
ALTER TABLE public.tracer_projects ADD COLUMN IF NOT EXISTS "storageNodeUrl" TEXT DEFAULT '';
ALTER TABLE public.tracer_projects ADD COLUMN IF NOT EXISTS search_index TEXT DEFAULT '';
ALTER TABLE public.tracer_projects ADD COLUMN IF NOT EXISTS search_all TEXT DEFAULT '';
ALTER TABLE public.tracer_projects ADD COLUMN IF NOT EXISTS "createdAt" TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE public.tracer_projects ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMPTZ DEFAULT NOW();

CREATE INDEX IF NOT EXISTS idx_tracer_projects_status ON public.tracer_projects(status);
CREATE INDEX IF NOT EXISTS idx_tracer_projects_category ON public.tracer_projects(category);
CREATE INDEX IF NOT EXISTS idx_tracer_projects_created_at ON public.tracer_projects("createdAt" DESC);
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX IF NOT EXISTS idx_tracer_projects_search_all_trgm ON public.tracer_projects USING gin(search_all gin_trgm_ops);

CREATE OR REPLACE FUNCTION public.tracer_projects_search_all_trigger()
RETURNS TRIGGER AS $$
BEGIN
    NEW.search_all := LOWER(CONCAT_WS(' ',
        COALESCE(NEW.title, ''),
        COALESCE(NEW.label, ''),
        COALESCE(NEW.topic, ''),
        COALESCE(NEW.category, ''),
        COALESCE(NEW.status, ''),
        COALESCE(array_to_string(NEW.authors, ' '), ''),
        COALESCE(array_to_string(NEW.keywords, ' '), ''),
        CASE
            WHEN COALESCE(NEW.search_index, '') <> '' THEN left(NEW.search_index, 700)
            ELSE left(CONCAT_WS(' ',
                COALESCE(NEW."problemStatement", ''),
                COALESCE(NEW."researchGap", ''),
                COALESCE(NEW."researchQuestion", ''),
                COALESCE(NEW.methodology, ''),
                COALESCE(NEW.population, '')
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

DROP TRIGGER IF EXISTS trg_tracer_projects_search_all ON public.tracer_projects;
CREATE TRIGGER trg_tracer_projects_search_all
BEFORE INSERT OR UPDATE ON public.tracer_projects
FOR EACH ROW EXECUTE FUNCTION public.tracer_projects_search_all_trigger();

ALTER TABLE public.tracer_projects ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Isolasi Strict Tracer Projects" ON public.tracer_projects;
CREATE POLICY "Isolasi Strict Tracer Projects" ON public.tracer_projects FOR ALL USING (true) WITH CHECK (true);


-- 2. CHILD TABLE: tracer_todos (Tab 2: To Do / 14-Day Agenda Heatmap)
CREATE TABLE IF NOT EXISTS public.tracer_todos (
    id TEXT PRIMARY KEY,
    "projectId" TEXT NOT NULL,
    title TEXT NOT NULL DEFAULT '',
    description TEXT DEFAULT '',
    "startDate" VARCHAR(32) DEFAULT '',
    deadline VARCHAR(32) DEFAULT '',
    "linkLabel" TEXT DEFAULT '',
    "linkUrl" TEXT DEFAULT '',
    "isDone" BOOLEAN DEFAULT false,
    "completedDate" VARCHAR(32) DEFAULT '',
    "completionRemarks" TEXT DEFAULT '',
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

ALTER TABLE public.tracer_todos ADD COLUMN IF NOT EXISTS "startDate" VARCHAR(32) DEFAULT '';
ALTER TABLE public.tracer_todos ADD COLUMN IF NOT EXISTS deadline VARCHAR(32) DEFAULT '';
ALTER TABLE public.tracer_todos ADD COLUMN IF NOT EXISTS "linkLabel" TEXT DEFAULT '';
ALTER TABLE public.tracer_todos ADD COLUMN IF NOT EXISTS "linkUrl" TEXT DEFAULT '';
ALTER TABLE public.tracer_todos ADD COLUMN IF NOT EXISTS "isDone" BOOLEAN DEFAULT false;
ALTER TABLE public.tracer_todos ADD COLUMN IF NOT EXISTS "completedDate" VARCHAR(32) DEFAULT '';
ALTER TABLE public.tracer_todos ADD COLUMN IF NOT EXISTS "completionRemarks" TEXT DEFAULT '';
ALTER TABLE public.tracer_todos ADD COLUMN IF NOT EXISTS "createdAt" TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE public.tracer_todos ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMPTZ DEFAULT NOW();

ALTER TABLE public.tracer_todos DROP CONSTRAINT IF EXISTS fk_tracer_todos_project;
ALTER TABLE public.tracer_todos
    ADD CONSTRAINT fk_tracer_todos_project
    FOREIGN KEY ("projectId")
    REFERENCES public.tracer_projects(id)
    ON DELETE CASCADE
    ON UPDATE CASCADE;

CREATE INDEX IF NOT EXISTS idx_tracer_todos_project ON public.tracer_todos("projectId");
CREATE INDEX IF NOT EXISTS idx_tracer_todos_done_deadline ON public.tracer_todos("isDone", deadline);

ALTER TABLE public.tracer_todos ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Isolasi Strict Tracer Todos" ON public.tracer_todos;
CREATE POLICY "Isolasi Strict Tracer Todos" ON public.tracer_todos FOR ALL USING (true) WITH CHECK (true);


-- 3. CHILD TABLE: tracer_logs (Tab 3: Notes)
CREATE TABLE IF NOT EXISTS public.tracer_logs (
    id TEXT PRIMARY KEY,
    "projectId" TEXT NOT NULL,
    date VARCHAR(64) DEFAULT '',
    title TEXT NOT NULL DEFAULT '',
    "logJsonId" TEXT DEFAULT '',
    "storageNodeUrl" TEXT DEFAULT '',
    description TEXT DEFAULT '',
    vault_items JSONB DEFAULT '[]'::jsonb,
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

ALTER TABLE public.tracer_logs ADD COLUMN IF NOT EXISTS "logJsonId" TEXT DEFAULT '';
ALTER TABLE public.tracer_logs ADD COLUMN IF NOT EXISTS "storageNodeUrl" TEXT DEFAULT '';
ALTER TABLE public.tracer_logs ADD COLUMN IF NOT EXISTS description TEXT DEFAULT '';
ALTER TABLE public.tracer_logs ADD COLUMN IF NOT EXISTS vault_items JSONB DEFAULT '[]'::jsonb;
ALTER TABLE public.tracer_logs ADD COLUMN IF NOT EXISTS "createdAt" TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE public.tracer_logs ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMPTZ DEFAULT NOW();

ALTER TABLE public.tracer_logs DROP CONSTRAINT IF EXISTS fk_tracer_logs_project;
ALTER TABLE public.tracer_logs
    ADD CONSTRAINT fk_tracer_logs_project
    FOREIGN KEY ("projectId")
    REFERENCES public.tracer_projects(id)
    ON DELETE CASCADE
    ON UPDATE CASCADE;

CREATE INDEX IF NOT EXISTS idx_tracer_logs_project_date ON public.tracer_logs("projectId", date DESC);

ALTER TABLE public.tracer_logs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Isolasi Strict Tracer Logs" ON public.tracer_logs;
CREATE POLICY "Isolasi Strict Tracer Logs" ON public.tracer_logs FOR ALL USING (true) WITH CHECK (true);


-- 4. CHILD TABLE: tracer_references (Tab 4: References)
CREATE TABLE IF NOT EXISTS public.tracer_references (
    id TEXT PRIMARY KEY,
    "projectId" TEXT NOT NULL,
    "collectionId" TEXT NOT NULL,
    "contentJsonId" TEXT DEFAULT '',
    "storageNodeUrl" TEXT DEFAULT '',
    quotes JSONB DEFAULT '[]'::jsonb,
    note TEXT DEFAULT '',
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

ALTER TABLE public.tracer_references ADD COLUMN IF NOT EXISTS "contentJsonId" TEXT DEFAULT '';
ALTER TABLE public.tracer_references ADD COLUMN IF NOT EXISTS "storageNodeUrl" TEXT DEFAULT '';
ALTER TABLE public.tracer_references ADD COLUMN IF NOT EXISTS quotes JSONB DEFAULT '[]'::jsonb;
ALTER TABLE public.tracer_references ADD COLUMN IF NOT EXISTS note TEXT DEFAULT '';
ALTER TABLE public.tracer_references ADD COLUMN IF NOT EXISTS "createdAt" TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE public.tracer_references ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMPTZ DEFAULT NOW();

ALTER TABLE public.tracer_references DROP CONSTRAINT IF EXISTS fk_tracer_references_project;
ALTER TABLE public.tracer_references
    ADD CONSTRAINT fk_tracer_references_project
    FOREIGN KEY ("projectId")
    REFERENCES public.tracer_projects(id)
    ON DELETE CASCADE
    ON UPDATE CASCADE;

CREATE INDEX IF NOT EXISTS idx_tracer_references_project ON public.tracer_references("projectId");
CREATE INDEX IF NOT EXISTS idx_tracer_references_collection ON public.tracer_references("collectionId");

ALTER TABLE public.tracer_references ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Isolasi Strict Tracer References" ON public.tracer_references;
CREATE POLICY "Isolasi Strict Tracer References" ON public.tracer_references FOR ALL USING (true) WITH CHECK (true);


-- 5. CHILD TABLE: tracer_finance (Tab 5: Multi-Currency Single-Currency-Per-Tx Ledger)
CREATE TABLE IF NOT EXISTS public.tracer_finance (
    id TEXT PRIMARY KEY,
    "projectId" TEXT NOT NULL,
    date VARCHAR(64) DEFAULT '',
    currency VARCHAR(16) NOT NULL DEFAULT 'IDR',
    category VARCHAR(64) DEFAULT '',
    "exchangeRate" NUMERIC(18,4),
    "reportingCurrency" VARCHAR(16) DEFAULT '',
    credit NUMERIC(18,2) DEFAULT 0,
    debit NUMERIC(18,2) DEFAULT 0,
    balance NUMERIC(18,2) DEFAULT 0,
    description TEXT DEFAULT '',
    "attachmentsJsonId" TEXT DEFAULT '',
    "storageNodeUrl" TEXT DEFAULT '',
    attachments JSONB DEFAULT '[]'::jsonb,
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

ALTER TABLE public.tracer_finance ADD COLUMN IF NOT EXISTS "attachmentsJsonId" TEXT DEFAULT '';
ALTER TABLE public.tracer_finance ADD COLUMN IF NOT EXISTS "storageNodeUrl" TEXT DEFAULT '';
ALTER TABLE public.tracer_finance ADD COLUMN IF NOT EXISTS currency VARCHAR(16) NOT NULL DEFAULT 'IDR';
ALTER TABLE public.tracer_finance ADD COLUMN IF NOT EXISTS category VARCHAR(64) DEFAULT '';
ALTER TABLE public.tracer_finance ADD COLUMN IF NOT EXISTS "exchangeRate" NUMERIC(18,4);
ALTER TABLE public.tracer_finance ADD COLUMN IF NOT EXISTS "reportingCurrency" VARCHAR(16) DEFAULT '';
ALTER TABLE public.tracer_finance ADD COLUMN IF NOT EXISTS attachments JSONB DEFAULT '[]'::jsonb;
ALTER TABLE public.tracer_finance ADD COLUMN IF NOT EXISTS "createdAt" TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE public.tracer_finance ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMPTZ DEFAULT NOW();

ALTER TABLE public.tracer_finance DROP CONSTRAINT IF EXISTS fk_tracer_finance_project;
ALTER TABLE public.tracer_finance
    ADD CONSTRAINT fk_tracer_finance_project
    FOREIGN KEY ("projectId")
    REFERENCES public.tracer_projects(id)
    ON DELETE CASCADE
    ON UPDATE CASCADE;

CREATE INDEX IF NOT EXISTS idx_tracer_finance_project_date ON public.tracer_finance("projectId", date ASC);
CREATE INDEX IF NOT EXISTS idx_tracer_finance_currency ON public.tracer_finance("projectId", currency);

-- Idempotent Cleanup: Clear heavy inline fields for Tracer records already sharded to S3
UPDATE public.tracer_projects
SET "problemStatement" = '',
    "researchGap" = '',
    "researchQuestion" = '',
    methodology = '',
    population = '',
    "externalPublications" = '[]'::jsonb,
    vault_items = '[]'::jsonb
WHERE COALESCE("vaultJsonId", '') <> ''
  AND "vaultJsonId" !~ '^(local_|err_|insight_|stored_|blob:)'
  AND (
    COALESCE(vault_items, '[]'::jsonb) <> '[]'::jsonb
    OR COALESCE("externalPublications", '[]'::jsonb) <> '[]'::jsonb
    OR COALESCE("problemStatement", '') <> ''
    OR COALESCE("researchQuestion", '') <> ''
  );

-- Idempotent Cleanup (Bab 3 Trigram): Trim tracer_projects search_index to 700 chars
UPDATE public.tracer_projects
SET search_index = left(COALESCE(search_index, ''), 700)
WHERE length(COALESCE(search_index, '')) > 700
   OR length(COALESCE(search_all, '')) > (
        length(COALESCE(title, '')) +
        length(COALESCE(label, '')) +
        length(COALESCE(topic, '')) +
        length(COALESCE(array_to_string(authors, ' '), '')) +
        length(COALESCE(array_to_string(keywords, ' '), '')) +
        900
   );

UPDATE public.tracer_logs
SET description = '',
    vault_items = '[]'::jsonb
WHERE COALESCE("logJsonId", '') <> ''
  AND "logJsonId" !~ '^(local_|err_|insight_|stored_|blob:)'
  AND (COALESCE(description, '') <> '' OR COALESCE(vault_items, '[]'::jsonb) <> '[]'::jsonb);

UPDATE public.tracer_references
SET quotes = '[]'::jsonb,
    note = ''
WHERE COALESCE("contentJsonId", '') <> ''
  AND "contentJsonId" !~ '^(local_|err_|insight_|stored_|blob:)'
  AND (COALESCE(quotes, '[]'::jsonb) <> '[]'::jsonb OR COALESCE(note, '') <> '');

UPDATE public.tracer_finance
SET attachments = '[]'::jsonb
WHERE COALESCE("attachmentsJsonId", '') <> ''
  AND "attachmentsJsonId" !~ '^(local_|err_|insight_|stored_|blob:)'
  AND COALESCE(attachments, '[]'::jsonb) <> '[]'::jsonb;

ALTER TABLE public.tracer_finance ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Isolasi Strict Tracer Finance" ON public.tracer_finance;
CREATE POLICY "Isolasi Strict Tracer Finance" ON public.tracer_finance FOR ALL USING (true) WITH CHECK (true);
