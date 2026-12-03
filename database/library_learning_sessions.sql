-- ==============================================================================
-- TABLE: library_learning_sessions (Supabase PostgreSQL / Active Recall & Pre-test Session History Registry)
-- Compliant with AGENTS.md, GUIDANCE/DatabaseRule.md, GUIDANCE/TimeRule.md, and ActiveDatabaseRule.md
-- Idempotent and Re-runnable DDL Script with Parent-Child CASCADE
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.library_learning_sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid()
);

-- Business Columns
ALTER TABLE public.library_learning_sessions ADD COLUMN IF NOT EXISTS library_id UUID;
ALTER TABLE public.library_learning_sessions ADD COLUMN IF NOT EXISTS learning_state_id UUID;
ALTER TABLE public.library_learning_sessions ADD COLUMN IF NOT EXISTS session_type VARCHAR(32) NOT NULL DEFAULT 'quiz';
ALTER TABLE public.library_learning_sessions ADD COLUMN IF NOT EXISTS difficulty VARCHAR(48) NOT NULL DEFAULT 'diagnostic';
ALTER TABLE public.library_learning_sessions ADD COLUMN IF NOT EXISTS scope VARCHAR(32) NOT NULL DEFAULT 'full';
ALTER TABLE public.library_learning_sessions ADD COLUMN IF NOT EXISTS language VARCHAR(16) NOT NULL DEFAULT 'en';
ALTER TABLE public.library_learning_sessions ADD COLUMN IF NOT EXISTS question_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE public.library_learning_sessions ADD COLUMN IF NOT EXISTS correct_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE public.library_learning_sessions ADD COLUMN IF NOT EXISTS score INTEGER NOT NULL DEFAULT 0;
ALTER TABLE public.library_learning_sessions ADD COLUMN IF NOT EXISTS complexity_tier VARCHAR(32) DEFAULT 'moderate';
ALTER TABLE public.library_learning_sessions ADD COLUMN IF NOT EXISTS summary_feedback TEXT DEFAULT '';
ALTER TABLE public.library_learning_sessions ADD COLUMN IF NOT EXISTS weak_sections JSONB DEFAULT '[]'::jsonb;
ALTER TABLE public.library_learning_sessions ADD COLUMN IF NOT EXISTS recommended_next_days INTEGER;
ALTER TABLE public.library_learning_sessions ADD COLUMN IF NOT EXISTS scheduled_next_at TIMESTAMPTZ;
ALTER TABLE public.library_learning_sessions ADD COLUMN IF NOT EXISTS session_json_id TEXT DEFAULT '';
ALTER TABLE public.library_learning_sessions ADD COLUMN IF NOT EXISTS storage_node_url TEXT DEFAULT '';
ALTER TABLE public.library_learning_sessions ADD COLUMN IF NOT EXISTS session_payload JSONB DEFAULT '{}'::jsonb;
ALTER TABLE public.library_learning_sessions ADD COLUMN IF NOT EXISTS custom_focus TEXT DEFAULT '';
ALTER TABLE public.library_learning_sessions ADD COLUMN IF NOT EXISTS session_purpose VARCHAR(24) NOT NULL DEFAULT 'mastery';
ALTER TABLE public.library_learning_sessions ADD COLUMN IF NOT EXISTS completed_at TIMESTAMPTZ DEFAULT NOW();

-- 8 Mandatory Audit Trail Columns (Xeenaps Standard)
ALTER TABLE public.library_learning_sessions ADD COLUMN IF NOT EXISTS created_datetime TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE public.library_learning_sessions ADD COLUMN IF NOT EXISTS updated_datetime TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE public.library_learning_sessions ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE public.library_learning_sessions ADD COLUMN IF NOT EXISTS created_by TEXT DEFAULT 'admin-01';
ALTER TABLE public.library_learning_sessions ADD COLUMN IF NOT EXISTS created_timezone VARCHAR(64) DEFAULT 'Asia/Jakarta';
ALTER TABLE public.library_learning_sessions ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE public.library_learning_sessions ADD COLUMN IF NOT EXISTS updated_by TEXT DEFAULT 'admin-01';
ALTER TABLE public.library_learning_sessions ADD COLUMN IF NOT EXISTS updated_timezone VARCHAR(64) DEFAULT 'Asia/Jakarta';

-- Safe Idempotent Foreign Key CASCADE to library_items(id)
ALTER TABLE public.library_learning_sessions DROP CONSTRAINT IF EXISTS fk_learning_sessions_library_items;
ALTER TABLE public.library_learning_sessions
    ADD CONSTRAINT fk_learning_sessions_library_items
    FOREIGN KEY (library_id)
    REFERENCES public.library_items(id)
    ON DELETE CASCADE
    ON UPDATE CASCADE;

-- Safe Idempotent Foreign Key CASCADE to library_learning_states(id)
ALTER TABLE public.library_learning_sessions DROP CONSTRAINT IF EXISTS fk_learning_sessions_learning_states;
ALTER TABLE public.library_learning_sessions
    ADD CONSTRAINT fk_learning_sessions_learning_states
    FOREIGN KEY (learning_state_id)
    REFERENCES public.library_learning_states(id)
    ON DELETE CASCADE
    ON UPDATE CASCADE;

-- Indexes for History Listing & Lookup
CREATE INDEX IF NOT EXISTS idx_learning_sessions_library_completed ON public.library_learning_sessions(library_id, completed_at DESC);
CREATE INDEX IF NOT EXISTS idx_learning_sessions_type ON public.library_learning_sessions(library_id, session_type);
CREATE INDEX IF NOT EXISTS idx_learning_sessions_state_id ON public.library_learning_sessions(learning_state_id);

-- Audit Timestamp Sync Trigger (Idempotent)
CREATE OR REPLACE FUNCTION public.library_learning_sessions_sync_trigger()
RETURNS TRIGGER AS $$
BEGIN
    IF NEW.created_at IS NULL THEN
        NEW.created_at := COALESCE(NEW.created_datetime, NOW());
    END IF;
    IF NEW.created_datetime IS NULL THEN
        NEW.created_datetime := COALESCE(NEW.created_at, NOW());
    END IF;
    IF NEW.completed_at IS NULL THEN
        NEW.completed_at := NOW();
    END IF;
    NEW.updated_at := NOW();
    NEW.updated_datetime := NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_library_learning_sessions_sync ON public.library_learning_sessions;
CREATE TRIGGER trg_library_learning_sessions_sync
BEFORE INSERT OR UPDATE ON public.library_learning_sessions
FOR EACH ROW EXECUTE FUNCTION public.library_learning_sessions_sync_trigger();

COMMENT ON COLUMN public.library_learning_sessions.session_json_id IS 'Primary Tigris S3 shard key storing full questions, keys, answers, and AI evaluation payload';
COMMENT ON COLUMN public.library_learning_sessions.session_payload IS 'Fallback-only JSONB payload when Tigris S3 storage is unconfigured';

-- Idempotent Cleanup (B1.5): Clear stale inline session_payload for sessions already sharded to S3
UPDATE public.library_learning_sessions
SET session_payload = '{}'::jsonb
WHERE COALESCE(session_json_id, '') <> ''
  AND session_json_id !~ '^(local_|err_|insight_|stored_|blob:)'
  AND session_payload IS NOT NULL
  AND session_payload <> '{}'::jsonb;

-- Row Level Security (RLS) - Strict Personal Workspace Isolation
ALTER TABLE public.library_learning_sessions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Isolasi Strict Learning Sessions" ON public.library_learning_sessions;
CREATE POLICY "Isolasi Strict Learning Sessions" ON public.library_learning_sessions
FOR ALL
USING (created_by = 'admin-01')
WITH CHECK (created_by = 'admin-01');
