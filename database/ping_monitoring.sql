-- ====================================================================
-- PING MONITORING TABLE (IDEMPOTENT & RE-RUNNABLE KEEP-ALIVE SCRIPT)
-- Standard: ActiveDatabaseRule.md, DatabaseRule.md, & AGENTS.md
-- Aman dieksekusi berkali-kali di Supabase SQL Editor tanpa error!
-- ====================================================================

-- 1. Buat tabel dasar jika belum ada sama sekali
CREATE TABLE IF NOT EXISTS ping_monitoring (
    id TEXT PRIMARY KEY DEFAULT 'ping-singleton-01'
);

-- 2. Pastikan seluruh kolom terdefinisi (Aman dieksekusi jika tabel/kolom sudah ada)
ALTER TABLE ping_monitoring ADD COLUMN IF NOT EXISTS service_name TEXT NOT NULL DEFAULT 'Supabase PostgreSQL Keep-Alive';
ALTER TABLE ping_monitoring ADD COLUMN IF NOT EXISTS ping_source VARCHAR(64) NOT NULL DEFAULT 'CRON_GAS_02AM';
ALTER TABLE ping_monitoring ADD COLUMN IF NOT EXISTS status VARCHAR(32) NOT NULL DEFAULT 'ACTIVE';
ALTER TABLE ping_monitoring ADD COLUMN IF NOT EXISTS response_time_ms INTEGER DEFAULT 0;
ALTER TABLE ping_monitoring ADD COLUMN IF NOT EXISTS last_ping_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
ALTER TABLE ping_monitoring ADD COLUMN IF NOT EXISTS last_ping_timezone VARCHAR(64) NOT NULL DEFAULT 'Asia/Jakarta';
ALTER TABLE ping_monitoring ADD COLUMN IF NOT EXISTS metadata JSONB DEFAULT '{}'::jsonb;
ALTER TABLE ping_monitoring ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
ALTER TABLE ping_monitoring ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

-- 3. Inisialisasi baris tunggal (Hanya 1 baris ID fixed, tidak akan duplikat)
INSERT INTO ping_monitoring (
    id, 
    service_name, 
    ping_source, 
    status, 
    last_ping_at, 
    last_ping_timezone
) VALUES (
    'ping-singleton-01', 
    'Supabase PostgreSQL Keep-Alive', 
    'INITIALIZATION', 
    'ACTIVE', 
    NOW(), 
    'Asia/Jakarta'
) ON CONFLICT (id) DO UPDATE SET
    service_name = EXCLUDED.service_name,
    status = EXCLUDED.status,
    updated_at = NOW();

-- 4. Trigger otomatis pembaruan updated_at saat di-UPSERT
CREATE OR REPLACE FUNCTION update_ping_timestamp()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_set_updated_at_ping ON ping_monitoring;
CREATE TRIGGER trg_set_updated_at_ping
BEFORE UPDATE ON ping_monitoring
FOR EACH ROW
EXECUTE FUNCTION update_ping_timestamp();

-- 5. Row Level Security (RLS) & Idempotent Policies
ALTER TABLE ping_monitoring ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow public select on ping_monitoring" ON ping_monitoring;
CREATE POLICY "Allow public select on ping_monitoring" 
ON ping_monitoring FOR SELECT USING (true);

DROP POLICY IF EXISTS "Allow public upsert on ping_monitoring" ON ping_monitoring;
CREATE POLICY "Allow public upsert on ping_monitoring" 
ON ping_monitoring FOR ALL USING (true) WITH CHECK (true);
