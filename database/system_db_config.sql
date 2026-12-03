-- ==============================================================================
-- TABLE: system_db_config (Supabase DB #1 - Dual-DB Routing & Encrypted Neon Config)
-- Architecture: Compliant with AGENTS.md, DatabaseRule.md, and ActiveDatabaseRule.md
-- Idempotent and Re-runnable DDL Script
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.system_db_config (
    id TEXT PRIMARY KEY
);

ALTER TABLE public.system_db_config ADD COLUMN IF NOT EXISTS db_mode VARCHAR(16) NOT NULL DEFAULT 'single';
ALTER TABLE public.system_db_config ADD COLUMN IF NOT EXISTS neon_encrypted_uri TEXT DEFAULT '';
ALTER TABLE public.system_db_config ADD COLUMN IF NOT EXISTS neon_iv TEXT DEFAULT '';
ALTER TABLE public.system_db_config ADD COLUMN IF NOT EXISTS neon_auth_tag TEXT DEFAULT '';
ALTER TABLE public.system_db_config ADD COLUMN IF NOT EXISTS neon_host_masked TEXT DEFAULT '';
ALTER TABLE public.system_db_config ADD COLUMN IF NOT EXISTS last_migrated_at TIMESTAMPTZ;

-- 8 Mandatory Audit Trail Columns (Xeenaps Standard)
ALTER TABLE public.system_db_config ADD COLUMN IF NOT EXISTS created_datetime TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE public.system_db_config ADD COLUMN IF NOT EXISTS updated_datetime TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE public.system_db_config ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE public.system_db_config ADD COLUMN IF NOT EXISTS created_by TEXT DEFAULT 'admin-01';
ALTER TABLE public.system_db_config ADD COLUMN IF NOT EXISTS created_timezone VARCHAR(64) DEFAULT 'Asia/Jakarta';
ALTER TABLE public.system_db_config ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE public.system_db_config ADD COLUMN IF NOT EXISTS updated_by TEXT DEFAULT 'admin-01';
ALTER TABLE public.system_db_config ADD COLUMN IF NOT EXISTS updated_timezone VARCHAR(64) DEFAULT 'Asia/Jakarta';

INSERT INTO public.system_db_config (id, db_mode)
VALUES ('default', 'single')
ON CONFLICT (id) DO NOTHING;

-- Audit Trigger (Idempotent)
CREATE OR REPLACE FUNCTION public.system_db_config_audit_trigger()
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

DROP TRIGGER IF EXISTS trg_system_db_config_audit ON public.system_db_config;
CREATE TRIGGER trg_system_db_config_audit
BEFORE INSERT OR UPDATE ON public.system_db_config
FOR EACH ROW EXECUTE FUNCTION public.system_db_config_audit_trigger();

ALTER TABLE public.system_db_config ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow Server Config Access" ON public.system_db_config;
CREATE POLICY "Allow Server Config Access" ON public.system_db_config
FOR ALL
USING (true)
WITH CHECK (true);
