-- APP API KEYS TABLE (Supabase PostgreSQL / External Scraper & AI Service Keys)
-- Compliant with RULE[AGENTS_md], DatabaseRule.md, and ActiveDatabaseRule.md
-- Idempotent and Re-runnable DDL Script

CREATE TABLE IF NOT EXISTS app_api_keys (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    provider VARCHAR(64) NOT NULL DEFAULT 'scrapingant', -- 'scrapingant' | 'scrapingbee' | 'gemini' | 'groq'
    key_value TEXT NOT NULL,
    label VARCHAR(128) NOT NULL,
    is_active BOOLEAN DEFAULT true,
    notes TEXT,
    quota_cache JSONB DEFAULT '{}'::jsonb,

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

-- Index for fast lookup by provider and active state
CREATE INDEX IF NOT EXISTS idx_app_api_keys_provider ON app_api_keys(provider);
CREATE INDEX IF NOT EXISTS idx_app_api_keys_is_active ON app_api_keys(is_active);
CREATE INDEX IF NOT EXISTS idx_app_api_keys_updated_at ON app_api_keys(updated_at DESC);

-- Strict Row Level Security: Hanya pemilik admin-01 yang dapat mengakses data kredensial
ALTER TABLE app_api_keys ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Isolasi Strict App Api Keys" ON app_api_keys;
CREATE POLICY "Isolasi Strict App Api Keys" ON app_api_keys
FOR ALL
USING (created_by = 'admin-01')
WITH CHECK (created_by = 'admin-01');
