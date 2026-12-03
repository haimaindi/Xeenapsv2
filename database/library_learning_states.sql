-- ==============================================================================
-- TABLE: library_learning_states (Supabase PostgreSQL / Per-Collection Active Learning & Spaced Repetition State)
-- Compliant with AGENTS.md, GUIDANCE/DatabaseRule.md, GUIDANCE/TimeRule.md, and ActiveDatabaseRule.md
-- Idempotent and Re-runnable DDL Script with Parent-Child CASCADE
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.library_learning_states (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid()
);

-- Business Columns
ALTER TABLE public.library_learning_states ADD COLUMN IF NOT EXISTS library_id UUID;
ALTER TABLE public.library_learning_states ADD COLUMN IF NOT EXISTS course_status VARCHAR(32) NOT NULL DEFAULT 'not_started';
ALTER TABLE public.library_learning_states ADD COLUMN IF NOT EXISTS pretest_session_id UUID;
ALTER TABLE public.library_learning_states ADD COLUMN IF NOT EXISTS pretest_score INTEGER;
ALTER TABLE public.library_learning_states ADD COLUMN IF NOT EXISTS pretest_completed_at TIMESTAMPTZ;
ALTER TABLE public.library_learning_states ADD COLUMN IF NOT EXISTS latest_score INTEGER;
ALTER TABLE public.library_learning_states ADD COLUMN IF NOT EXISTS best_score INTEGER;
ALTER TABLE public.library_learning_states ADD COLUMN IF NOT EXISTS attempt_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE public.library_learning_states ADD COLUMN IF NOT EXISTS streak_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE public.library_learning_states ADD COLUMN IF NOT EXISTS current_interval_days INTEGER NOT NULL DEFAULT 1;
ALTER TABLE public.library_learning_states ADD COLUMN IF NOT EXISTS last_reviewed_at TIMESTAMPTZ;
ALTER TABLE public.library_learning_states ADD COLUMN IF NOT EXISTS next_review_at TIMESTAMPTZ;
ALTER TABLE public.library_learning_states ADD COLUMN IF NOT EXISTS preferred_language VARCHAR(16) NOT NULL DEFAULT 'en';
ALTER TABLE public.library_learning_states ADD COLUMN IF NOT EXISTS latest_weak_sections JSONB DEFAULT '[]'::jsonb;
ALTER TABLE public.library_learning_states ADD COLUMN IF NOT EXISTS latest_summary_feedback TEXT DEFAULT '';

-- 8 Mandatory Audit Trail Columns (Xeenaps Standard)
ALTER TABLE public.library_learning_states ADD COLUMN IF NOT EXISTS created_datetime TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE public.library_learning_states ADD COLUMN IF NOT EXISTS updated_datetime TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE public.library_learning_states ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE public.library_learning_states ADD COLUMN IF NOT EXISTS created_by TEXT DEFAULT 'admin-01';
ALTER TABLE public.library_learning_states ADD COLUMN IF NOT EXISTS created_timezone VARCHAR(64) DEFAULT 'Asia/Jakarta';
ALTER TABLE public.library_learning_states ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE public.library_learning_states ADD COLUMN IF NOT EXISTS updated_by TEXT DEFAULT 'admin-01';
ALTER TABLE public.library_learning_states ADD COLUMN IF NOT EXISTS updated_timezone VARCHAR(64) DEFAULT 'Asia/Jakarta';

-- Safe Idempotent Unique Constraint per Library Item
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'uq_library_learning_states_library_id'
    ) THEN
        ALTER TABLE public.library_learning_states
            ADD CONSTRAINT uq_library_learning_states_library_id UNIQUE (library_id);
    END IF;
END $$;

-- Safe Idempotent Foreign Key CASCADE to library_items(id)
ALTER TABLE public.library_learning_states DROP CONSTRAINT IF EXISTS fk_learning_states_library_items;
ALTER TABLE public.library_learning_states
    ADD CONSTRAINT fk_learning_states_library_items
    FOREIGN KEY (library_id)
    REFERENCES public.library_items(id)
    ON DELETE CASCADE
    ON UPDATE CASCADE;

-- Indexes for Dashboard Due Queries & Fast Lookup
CREATE INDEX IF NOT EXISTS idx_learning_states_library_id ON public.library_learning_states(library_id);
CREATE INDEX IF NOT EXISTS idx_learning_states_due_schedule ON public.library_learning_states(course_status, next_review_at);
CREATE INDEX IF NOT EXISTS idx_learning_states_updated_at ON public.library_learning_states(updated_at DESC);

-- Audit Timestamp Sync Trigger (Idempotent)
CREATE OR REPLACE FUNCTION public.library_learning_states_sync_trigger()
RETURNS TRIGGER AS $$
BEGIN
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

DROP TRIGGER IF EXISTS trg_library_learning_states_sync ON public.library_learning_states;
CREATE TRIGGER trg_library_learning_states_sync
BEFORE INSERT OR UPDATE ON public.library_learning_states
FOR EACH ROW EXECUTE FUNCTION public.library_learning_states_sync_trigger();

-- Row Level Security (RLS) - Strict Personal Workspace Isolation
ALTER TABLE public.library_learning_states ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Isolasi Strict Learning States" ON public.library_learning_states;
CREATE POLICY "Isolasi Strict Learning States" ON public.library_learning_states
FOR ALL
USING (created_by = 'admin-01')
WITH CHECK (created_by = 'admin-01');
