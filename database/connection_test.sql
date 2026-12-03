-- CONNECTION TEST ITEMS TABLE (Supabase PostgreSQL / Relational DB)
-- Compliant with RULE[AGENTS_md], DatabaseRule.md, and ActiveDatabaseRule.md
-- Idempotent and Re-runnable DDL Script

CREATE TABLE IF NOT EXISTS connection_test_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    test_title TEXT NOT NULL,
    test_category VARCHAR(64) DEFAULT 'DATABASE_TEST',
    payload JSONB DEFAULT '{}'::jsonb,
    notes TEXT,
    status VARCHAR(32) DEFAULT 'SUCCESS',
    
    -- Standard Audit Trail Columns
    created_datetime TIMESTAMPTZ DEFAULT NOW(),
    updated_datetime TIMESTAMPTZ DEFAULT NOW(),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    created_by TEXT DEFAULT 'admin-01',
    created_timezone VARCHAR(64) DEFAULT 'Asia/Jakarta',
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    updated_by TEXT DEFAULT 'admin-01',
    updated_timezone VARCHAR(64) DEFAULT 'Asia/Jakarta'
);

-- Index for fast sorting by updated_at
CREATE INDEX IF NOT EXISTS idx_connection_test_updated_at ON connection_test_items(updated_at DESC);
