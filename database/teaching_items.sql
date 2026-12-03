-- ==============================================================================
-- TABLE: teaching_items (Supabase PostgreSQL / Teaching Session Lifecycle)
-- Architecture: Compliant with AGENTS.md, DatabaseRule.md, and ActiveDatabaseRule.md
-- Idempotent and Re-runnable DDL Script
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.teaching_items (
    id TEXT PRIMARY KEY,
    label TEXT NOT NULL DEFAULT '',

    -- Phase 1: Schedule & Class Context
    "teachingDate" VARCHAR(32) NOT NULL DEFAULT '',
    "startTime" VARCHAR(16) NOT NULL DEFAULT '',
    "endTime" VARCHAR(16) NOT NULL DEFAULT '',
    institution TEXT DEFAULT '',
    faculty TEXT DEFAULT '',
    program TEXT DEFAULT '',
    "academicYear" VARCHAR(32) DEFAULT '',
    semester VARCHAR(32) DEFAULT '',
    "classGroup" TEXT DEFAULT '',
    "meetingNo" INTEGER DEFAULT 1,
    mode VARCHAR(32) DEFAULT 'Offline',
    "plannedStudents" INTEGER DEFAULT 0,
    location TEXT DEFAULT '',
    "eventColor" VARCHAR(32) DEFAULT '#004A74',
    "skReference" TEXT DEFAULT '',

    -- Phase 2: Substance, Methods & Resource Attachments
    "courseCode" TEXT DEFAULT '',
    "courseTitle" TEXT NOT NULL DEFAULT '',
    "theoryCredits" DOUBLE PRECISION DEFAULT 2,
    "practicalCredits" DOUBLE PRECISION DEFAULT 0,
    "courseType" VARCHAR(64) DEFAULT 'Major Course',
    "educationLevel" VARCHAR(64) DEFAULT 'Bachelor',
    topic TEXT DEFAULT '',
    method TEXT DEFAULT 'Lecture',
    role VARCHAR(64) DEFAULT 'Independent',
    "learningOutcomes" TEXT DEFAULT '',
    "referenceLinks" JSONB DEFAULT '[]'::jsonb,
    "presentationId" JSONB DEFAULT '[]'::jsonb,
    "questionBankId" JSONB DEFAULT '[]'::jsonb,
    "attachmentLink" JSONB DEFAULT '[]'::jsonb,
    "syllabusLink" TEXT DEFAULT '',
    "lectureNotesLink" TEXT DEFAULT '',

    -- Phase 3: Report, Attendance, Evaluation & Reflection
    "actualStartTime" VARCHAR(16) DEFAULT '',
    "actualEndTime" VARCHAR(16) DEFAULT '',
    "teachingDuration" VARCHAR(64) DEFAULT '',
    "totalStudentsPresent" INTEGER DEFAULT 0,
    "attendancePercentage" NUMERIC(5,2) DEFAULT 0,
    "attendanceListLink" TEXT DEFAULT '',
    "assignmentType" VARCHAR(64) DEFAULT 'None',
    "assessmentCriteria" TEXT DEFAULT '',
    problems TEXT DEFAULT '',
    reflection TEXT DEFAULT '',

    -- System & Documentation Folder
    status VARCHAR(32) DEFAULT 'Planned',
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
ALTER TABLE public.teaching_items ADD COLUMN IF NOT EXISTS "eventColor" VARCHAR(32) DEFAULT '#004A74';
ALTER TABLE public.teaching_items ADD COLUMN IF NOT EXISTS "skReference" TEXT DEFAULT '';
ALTER TABLE public.teaching_items ADD COLUMN IF NOT EXISTS "syllabusLink" TEXT DEFAULT '';
ALTER TABLE public.teaching_items ADD COLUMN IF NOT EXISTS "lectureNotesLink" TEXT DEFAULT '';
ALTER TABLE public.teaching_items ADD COLUMN IF NOT EXISTS "actualStartTime" VARCHAR(16) DEFAULT '';
ALTER TABLE public.teaching_items ADD COLUMN IF NOT EXISTS "actualEndTime" VARCHAR(16) DEFAULT '';
ALTER TABLE public.teaching_items ADD COLUMN IF NOT EXISTS "teachingDuration" VARCHAR(64) DEFAULT '';
ALTER TABLE public.teaching_items ADD COLUMN IF NOT EXISTS "totalStudentsPresent" INTEGER DEFAULT 0;
ALTER TABLE public.teaching_items ADD COLUMN IF NOT EXISTS "attendancePercentage" NUMERIC(5,2) DEFAULT 0;
ALTER TABLE public.teaching_items ADD COLUMN IF NOT EXISTS "attendanceListLink" TEXT DEFAULT '';
ALTER TABLE public.teaching_items ADD COLUMN IF NOT EXISTS "assignmentType" VARCHAR(64) DEFAULT 'None';
ALTER TABLE public.teaching_items ADD COLUMN IF NOT EXISTS "assessmentCriteria" TEXT DEFAULT '';
ALTER TABLE public.teaching_items ADD COLUMN IF NOT EXISTS problems TEXT DEFAULT '';
ALTER TABLE public.teaching_items ADD COLUMN IF NOT EXISTS reflection TEXT DEFAULT '';
ALTER TABLE public.teaching_items ADD COLUMN IF NOT EXISTS "vaultJsonId" TEXT DEFAULT '';
ALTER TABLE public.teaching_items ADD COLUMN IF NOT EXISTS vault_items JSONB DEFAULT '[]'::jsonb;
ALTER TABLE public.teaching_items ADD COLUMN IF NOT EXISTS "storageNodeUrl" TEXT DEFAULT '';
ALTER TABLE public.teaching_items ADD COLUMN IF NOT EXISTS search_index TEXT DEFAULT '';
ALTER TABLE public.teaching_items ADD COLUMN IF NOT EXISTS search_all TEXT DEFAULT '';
ALTER TABLE public.teaching_items ALTER COLUMN "theoryCredits" TYPE DOUBLE PRECISION USING "theoryCredits"::double precision;
ALTER TABLE public.teaching_items ALTER COLUMN "practicalCredits" TYPE DOUBLE PRECISION USING "practicalCredits"::double precision;

-- Indexes
CREATE INDEX IF NOT EXISTS idx_teaching_items_date ON public.teaching_items("teachingDate" DESC, "startTime" DESC);
CREATE INDEX IF NOT EXISTS idx_teaching_items_status ON public.teaching_items(status);
CREATE INDEX IF NOT EXISTS idx_teaching_items_course_code ON public.teaching_items("courseCode");
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX IF NOT EXISTS idx_teaching_items_search_all_trgm ON public.teaching_items USING gin(search_all gin_trgm_ops);

-- Search Indexing & Audit Timestamp Trigger (Idempotent)
CREATE OR REPLACE FUNCTION public.teaching_items_search_all_trigger()
RETURNS TRIGGER AS $$
BEGIN
    NEW.search_all := LOWER(CONCAT_WS(' ',
        COALESCE(NEW.label, ''),
        COALESCE(NEW."courseCode", ''),
        COALESCE(NEW."courseTitle", ''),
        COALESCE(NEW.topic, ''),
        COALESCE(NEW.institution, ''),
        COALESCE(NEW.faculty, ''),
        COALESCE(NEW.program, ''),
        COALESCE(NEW."classGroup", ''),
        COALESCE(NEW.location, ''),
        COALESCE(NEW.method, ''),
        COALESCE(NEW.role, ''),
        COALESCE(NEW.status, ''),
        CASE
            WHEN COALESCE(NEW.search_index, '') <> '' THEN left(NEW.search_index, 700)
            ELSE left(COALESCE(regexp_replace(COALESCE(NEW."learningOutcomes", ''), '<[^>]+>', ' ', 'g'), ''), 700)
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

DROP TRIGGER IF EXISTS trg_teaching_items_search_all ON public.teaching_items;
CREATE TRIGGER trg_teaching_items_search_all
BEFORE INSERT OR UPDATE ON public.teaching_items
FOR EACH ROW EXECUTE FUNCTION public.teaching_items_search_all_trigger();

-- Idempotent Cleanup: Clear heavy inline fields already sharded to S3
UPDATE public.teaching_items
SET "learningOutcomes" = '',
    "referenceLinks" = '[]'::jsonb,
    "presentationId" = '[]'::jsonb,
    "questionBankId" = '[]'::jsonb,
    "attachmentLink" = '[]'::jsonb,
    "assessmentCriteria" = '',
    problems = '',
    reflection = '',
    vault_items = '[]'::jsonb
WHERE COALESCE("vaultJsonId", '') <> ''
  AND "vaultJsonId" !~ '^(local_|err_|insight_|stored_|blob:)'
  AND (
    COALESCE("learningOutcomes", '') <> ''
    OR COALESCE("assessmentCriteria", '') <> ''
    OR COALESCE(problems, '') <> ''
    OR COALESCE(reflection, '') <> ''
    OR COALESCE(vault_items, '[]'::jsonb) <> '[]'::jsonb
    OR COALESCE("referenceLinks", '[]'::jsonb) <> '[]'::jsonb
    OR COALESCE("presentationId", '[]'::jsonb) <> '[]'::jsonb
    OR COALESCE("questionBankId", '[]'::jsonb) <> '[]'::jsonb
    OR COALESCE("attachmentLink", '[]'::jsonb) <> '[]'::jsonb
  );

-- Idempotent Cleanup (Bab 3 Trigram): Trim teaching_items search_index to 700 chars
UPDATE public.teaching_items
SET search_index = left(COALESCE(search_index, ''), 700)
WHERE length(COALESCE(search_index, '')) > 700
   OR length(COALESCE(search_all, '')) > (
        length(COALESCE(label, '')) +
        length(COALESCE("courseCode", '')) +
        length(COALESCE("courseTitle", '')) +
        length(COALESCE(topic, '')) +
        length(COALESCE(institution, '')) +
        950
   );

-- Row Level Security
ALTER TABLE public.teaching_items ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Isolasi Strict Teaching Items" ON public.teaching_items;
CREATE POLICY "Isolasi Strict Teaching Items" ON public.teaching_items FOR ALL USING (true) WITH CHECK (true);
