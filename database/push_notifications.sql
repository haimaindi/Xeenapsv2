-- ==============================================================================
-- TABLES: push_subscriptions & push_vapid_config (Supabase DB #1)
-- Module: Daily User-Configurable Web Push Notification Scheduler
-- Architecture: Compliant with AGENTS.md, DatabaseRule.md, and ActiveDatabaseRule.md
-- Idempotent and Re-runnable DDL Script
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.push_subscriptions (
    id TEXT PRIMARY KEY
);

ALTER TABLE public.push_subscriptions ADD COLUMN IF NOT EXISTS endpoint TEXT NOT NULL DEFAULT '';
ALTER TABLE public.push_subscriptions ADD COLUMN IF NOT EXISTS p256dh TEXT NOT NULL DEFAULT '';
ALTER TABLE public.push_subscriptions ADD COLUMN IF NOT EXISTS auth TEXT NOT NULL DEFAULT '';
ALTER TABLE public.push_subscriptions ADD COLUMN IF NOT EXISTS enabled BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE public.push_subscriptions ADD COLUMN IF NOT EXISTS preferred_hour INTEGER NOT NULL DEFAULT 8;
ALTER TABLE public.push_subscriptions ADD COLUMN IF NOT EXISTS preferred_minute INTEGER NOT NULL DEFAULT 0;
ALTER TABLE public.push_subscriptions ADD COLUMN IF NOT EXISTS dummy_mode BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE public.push_subscriptions ADD COLUMN IF NOT EXISTS timezone VARCHAR(64) NOT NULL DEFAULT 'Asia/Jakarta';
ALTER TABLE public.push_subscriptions ADD COLUMN IF NOT EXISTS last_dispatched_date VARCHAR(32) DEFAULT '';
ALTER TABLE public.push_subscriptions ALTER COLUMN last_dispatched_date TYPE VARCHAR(32);
ALTER TABLE public.push_subscriptions ADD COLUMN IF NOT EXISTS user_agent TEXT DEFAULT '';

-- 8 Mandatory Audit Trail Columns (Xeenaps Standard)
ALTER TABLE public.push_subscriptions ADD COLUMN IF NOT EXISTS created_datetime TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE public.push_subscriptions ADD COLUMN IF NOT EXISTS updated_datetime TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE public.push_subscriptions ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE public.push_subscriptions ADD COLUMN IF NOT EXISTS created_by TEXT DEFAULT 'admin-01';
ALTER TABLE public.push_subscriptions ADD COLUMN IF NOT EXISTS created_timezone VARCHAR(64) DEFAULT 'Asia/Jakarta';
ALTER TABLE public.push_subscriptions ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE public.push_subscriptions ADD COLUMN IF NOT EXISTS updated_by TEXT DEFAULT 'admin-01';
ALTER TABLE public.push_subscriptions ADD COLUMN IF NOT EXISTS updated_timezone VARCHAR(64) DEFAULT 'Asia/Jakarta';

CREATE UNIQUE INDEX IF NOT EXISTS uq_push_subscriptions_endpoint
    ON public.push_subscriptions(endpoint)
    WHERE endpoint IS NOT NULL AND endpoint <> '';
CREATE INDEX IF NOT EXISTS idx_push_subscriptions_enabled_hour
    ON public.push_subscriptions(enabled, preferred_hour);
CREATE INDEX IF NOT EXISTS idx_push_subscriptions_enabled_time
    ON public.push_subscriptions(enabled, preferred_hour, preferred_minute);

CREATE OR REPLACE FUNCTION public.push_subscriptions_audit_trigger()
RETURNS TRIGGER AS $$
BEGIN
    IF NEW.preferred_hour IS NULL OR NEW.preferred_hour < 0 OR NEW.preferred_hour > 23 THEN
        NEW.preferred_hour := 8;
    END IF;
    IF NEW.preferred_minute IS NULL OR NEW.preferred_minute < 0 OR NEW.preferred_minute > 59 THEN
        NEW.preferred_minute := 0;
    END IF;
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

DROP TRIGGER IF EXISTS trg_push_subscriptions_audit ON public.push_subscriptions;
CREATE TRIGGER trg_push_subscriptions_audit
BEFORE INSERT OR UPDATE ON public.push_subscriptions
FOR EACH ROW EXECUTE FUNCTION public.push_subscriptions_audit_trigger();

ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow Push Subscriptions Access" ON public.push_subscriptions;
CREATE POLICY "Allow Push Subscriptions Access" ON public.push_subscriptions
FOR ALL
USING (true)
WITH CHECK (true);


-- Server-managed VAPID keypair fallback table (private key stored AES-256-GCM encrypted)
CREATE TABLE IF NOT EXISTS public.push_vapid_config (
    id TEXT PRIMARY KEY
);

ALTER TABLE public.push_vapid_config ADD COLUMN IF NOT EXISTS public_key TEXT NOT NULL DEFAULT '';
ALTER TABLE public.push_vapid_config ADD COLUMN IF NOT EXISTS private_key_encrypted TEXT NOT NULL DEFAULT '';
ALTER TABLE public.push_vapid_config ADD COLUMN IF NOT EXISTS private_key_iv TEXT NOT NULL DEFAULT '';
ALTER TABLE public.push_vapid_config ADD COLUMN IF NOT EXISTS private_key_auth_tag TEXT NOT NULL DEFAULT '';
ALTER TABLE public.push_vapid_config ADD COLUMN IF NOT EXISTS subject TEXT NOT NULL DEFAULT 'mailto:admin@xeenaps.local';

-- 8 Mandatory Audit Trail Columns
ALTER TABLE public.push_vapid_config ADD COLUMN IF NOT EXISTS created_datetime TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE public.push_vapid_config ADD COLUMN IF NOT EXISTS updated_datetime TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE public.push_vapid_config ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE public.push_vapid_config ADD COLUMN IF NOT EXISTS created_by TEXT DEFAULT 'admin-01';
ALTER TABLE public.push_vapid_config ADD COLUMN IF NOT EXISTS created_timezone VARCHAR(64) DEFAULT 'Asia/Jakarta';
ALTER TABLE public.push_vapid_config ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE public.push_vapid_config ADD COLUMN IF NOT EXISTS updated_by TEXT DEFAULT 'admin-01';
ALTER TABLE public.push_vapid_config ADD COLUMN IF NOT EXISTS updated_timezone VARCHAR(64) DEFAULT 'Asia/Jakarta';

ALTER TABLE public.push_vapid_config ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow Push VAPID Access" ON public.push_vapid_config;
CREATE POLICY "Allow Push VAPID Access" ON public.push_vapid_config
FOR ALL
USING (true)
WITH CHECK (true);
