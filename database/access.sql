-- ==============================================================================
-- TABLE: access (Supabase PostgreSQL / Single-Tenant Access Gate & Salted Hash)
-- Architecture: Compliant with AGENTS.md, DatabaseRule.md, and ActiveDatabaseRule.md
-- Idempotent and Re-runnable DDL Script
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.access (
    uuid TEXT PRIMARY KEY DEFAULT 'admin-01',
    password TEXT,
    password_hash TEXT,
    is_custom_password BOOLEAN NOT NULL DEFAULT FALSE,
    access_mode TEXT NOT NULL DEFAULT 'pro',
    storage_red_pct NUMERIC(5,2) NOT NULL DEFAULT 10,
    storage_yellow_pct NUMERIC(5,2) NOT NULL DEFAULT 30,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.access ADD COLUMN IF NOT EXISTS password TEXT;
ALTER TABLE public.access ADD COLUMN IF NOT EXISTS password_hash TEXT;
ALTER TABLE public.access ADD COLUMN IF NOT EXISTS is_custom_password BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE public.access ADD COLUMN IF NOT EXISTS access_mode TEXT NOT NULL DEFAULT 'pro';
ALTER TABLE public.access ADD COLUMN IF NOT EXISTS storage_red_pct NUMERIC(5,2) NOT NULL DEFAULT 10;
ALTER TABLE public.access ADD COLUMN IF NOT EXISTS storage_yellow_pct NUMERIC(5,2) NOT NULL DEFAULT 30;
ALTER TABLE public.access ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE public.access ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

-- Audit Timestamp Trigger (Idempotent)
CREATE OR REPLACE FUNCTION public.access_updated_at_trigger()
RETURNS TRIGGER AS $$
BEGIN
    IF NEW.created_at IS NULL THEN
        NEW.created_at := NOW();
    END IF;
    NEW.updated_at := NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_access_updated_at ON public.access;
CREATE TRIGGER trg_access_updated_at
BEFORE INSERT OR UPDATE ON public.access
FOR EACH ROW EXECUTE FUNCTION public.access_updated_at_trigger();

ALTER TABLE public.access ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow Server Access Management" ON public.access;
CREATE POLICY "Allow Server Access Management" ON public.access
FOR ALL
USING (true)
WITH CHECK (true);
