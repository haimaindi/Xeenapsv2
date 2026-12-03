-- STORAGE NODES TABLE (Supabase PostgreSQL / S3 Expansion Sharding)
-- Compliant with RULE[AGENTS_md], DatabaseRule.md, and StorageAndCollaborationRule.md
-- Idempotent and Re-runnable DDL Script

CREATE TABLE IF NOT EXISTS storage_nodes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    node_id VARCHAR(64) UNIQUE NOT NULL,             -- e.g. 'node-02', 'node-03'
    label VARCHAR(128) NOT NULL,                     -- e.g. 'Tigris Secondary Storage'
    provider VARCHAR(64) DEFAULT 'TIGRIS_S3',         -- 'TIGRIS_S3' | 'B2_S3'
    endpoint TEXT NOT NULL,
    bucket TEXT NOT NULL,
    region VARCHAR(64) DEFAULT 'auto',
    access_key_id TEXT NOT NULL,
    encrypted_secret_key TEXT NOT NULL,              -- AES-256-GCM encrypted ciphertext
    iv TEXT NOT NULL,                                -- Initialization Vector (Base64)
    quota_limit_bytes BIGINT DEFAULT 4500000000,     -- 4.5 GB safety limit (Decimal SI)
    used_bytes BIGINT DEFAULT 0,
    object_count INTEGER DEFAULT 0,
    is_locked BOOLEAN DEFAULT false,
    last_calibrated_at TIMESTAMPTZ,
    is_active BOOLEAN DEFAULT false,
    notes TEXT,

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

-- Idempotent Column Additions & Limit Standardization for Existing Tables
ALTER TABLE storage_nodes ALTER COLUMN quota_limit_bytes SET DEFAULT 4500000000;
ALTER TABLE storage_nodes ADD COLUMN IF NOT EXISTS used_bytes BIGINT DEFAULT 0;
ALTER TABLE storage_nodes ADD COLUMN IF NOT EXISTS object_count INTEGER DEFAULT 0;
ALTER TABLE storage_nodes ADD COLUMN IF NOT EXISTS is_locked BOOLEAN DEFAULT false;
ALTER TABLE storage_nodes ADD COLUMN IF NOT EXISTS last_calibrated_at TIMESTAMPTZ;

UPDATE storage_nodes
SET quota_limit_bytes = 4500000000
WHERE quota_limit_bytes IS NULL OR quota_limit_bytes = 4831838208;

UPDATE storage_nodes
SET is_locked = (COALESCE(used_bytes, 0) >= COALESCE(quota_limit_bytes, 4500000000))
WHERE is_locked IS DISTINCT FROM (COALESCE(used_bytes, 0) >= COALESCE(quota_limit_bytes, 4500000000));

-- Index for fast lookup by node_id and active state
CREATE INDEX IF NOT EXISTS idx_storage_nodes_node_id ON storage_nodes(node_id);
CREATE INDEX IF NOT EXISTS idx_storage_nodes_is_active ON storage_nodes(is_active);
CREATE INDEX IF NOT EXISTS idx_storage_nodes_updated_at ON storage_nodes(updated_at DESC);

-- Atomic delta update for DB-backed S3 quota ledger (0 Class A requests)
CREATE OR REPLACE FUNCTION public.adjust_storage_node_usage(
    p_node_id TEXT,
    p_delta_bytes BIGINT,
    p_delta_objects INTEGER DEFAULT 0
)
RETURNS JSONB
LANGUAGE plpgsql
AS $$
DECLARE
    v_used BIGINT := GREATEST(0, COALESCE(p_delta_bytes, 0));
    v_count INTEGER := GREATEST(0, COALESCE(p_delta_objects, 0));
    v_result JSONB;
BEGIN
    IF COALESCE(TRIM(p_node_id), '') = '' THEN
        RETURN NULL;
    END IF;

    IF p_node_id = 'node-01' THEN
        INSERT INTO public.storage_nodes (
            node_id, label, provider, endpoint, bucket, region,
            access_key_id, encrypted_secret_key, iv,
            quota_limit_bytes, used_bytes, object_count, is_locked, is_active,
            notes, created_by, updated_by, updated_at, updated_datetime
        )
        VALUES (
            'node-01', 'Tigris Node 1 (Primary .ENV)', 'TIGRIS_S3', 'ENV_MANAGED', 'ENV_MANAGED', 'auto',
            'ENV_MANAGED', '', '',
            4500000000, v_used, v_count, (v_used >= 4500000000), true,
            'Ledger kuota otomatis untuk node environment utama.', 'admin-01', 'admin-01', NOW(), NOW()
        )
        ON CONFLICT (node_id) DO UPDATE SET
            used_bytes = GREATEST(0, COALESCE(storage_nodes.used_bytes, 0) + COALESCE(p_delta_bytes, 0)),
            object_count = GREATEST(0, COALESCE(storage_nodes.object_count, 0) + COALESCE(p_delta_objects, 0)),
            is_locked = (GREATEST(0, COALESCE(storage_nodes.used_bytes, 0) + COALESCE(p_delta_bytes, 0)) >= COALESCE(storage_nodes.quota_limit_bytes, 4500000000)),
            updated_at = NOW(),
            updated_datetime = NOW(),
            updated_by = 'admin-01'
        RETURNING jsonb_build_object(
            'node_id', node_id,
            'used_bytes', used_bytes,
            'object_count', object_count,
            'is_locked', is_locked,
            'quota_limit_bytes', quota_limit_bytes
        ) INTO v_result;
    ELSE
        UPDATE public.storage_nodes
        SET
            used_bytes = GREATEST(0, COALESCE(used_bytes, 0) + COALESCE(p_delta_bytes, 0)),
            object_count = GREATEST(0, COALESCE(object_count, 0) + COALESCE(p_delta_objects, 0)),
            is_locked = (GREATEST(0, COALESCE(used_bytes, 0) + COALESCE(p_delta_bytes, 0)) >= COALESCE(quota_limit_bytes, 4500000000)),
            updated_at = NOW(),
            updated_datetime = NOW(),
            updated_by = 'admin-01'
        WHERE node_id = p_node_id
        RETURNING jsonb_build_object(
            'node_id', node_id,
            'used_bytes', used_bytes,
            'object_count', object_count,
            'is_locked', is_locked,
            'quota_limit_bytes', quota_limit_bytes
        ) INTO v_result;
    END IF;

    RETURN v_result;
END;
$$;

-- Exact snapshot reconciliation after manual physical ListObjectsV2 audit
CREATE OR REPLACE FUNCTION public.reconcile_storage_node_usage(
    p_node_id TEXT,
    p_used_bytes BIGINT,
    p_object_count INTEGER
)
RETURNS JSONB
LANGUAGE plpgsql
AS $$
DECLARE
    v_used BIGINT := GREATEST(0, COALESCE(p_used_bytes, 0));
    v_count INTEGER := GREATEST(0, COALESCE(p_object_count, 0));
    v_result JSONB;
BEGIN
    IF COALESCE(TRIM(p_node_id), '') = '' THEN
        RETURN NULL;
    END IF;

    IF p_node_id = 'node-01' THEN
        INSERT INTO public.storage_nodes (
            node_id, label, provider, endpoint, bucket, region,
            access_key_id, encrypted_secret_key, iv,
            quota_limit_bytes, used_bytes, object_count, is_locked, last_calibrated_at, is_active,
            notes, created_by, updated_by, updated_at, updated_datetime
        )
        VALUES (
            'node-01', 'Tigris Node 1 (Primary .ENV)', 'TIGRIS_S3', 'ENV_MANAGED', 'ENV_MANAGED', 'auto',
            'ENV_MANAGED', '', '',
            4500000000, v_used, v_count, (v_used >= 4500000000), NOW(), true,
            'Ledger kuota otomatis untuk node environment utama.', 'admin-01', 'admin-01', NOW(), NOW()
        )
        ON CONFLICT (node_id) DO UPDATE SET
            used_bytes = v_used,
            object_count = v_count,
            is_locked = (v_used >= COALESCE(storage_nodes.quota_limit_bytes, 4500000000)),
            last_calibrated_at = NOW(),
            updated_at = NOW(),
            updated_datetime = NOW(),
            updated_by = 'admin-01'
        RETURNING jsonb_build_object(
            'node_id', node_id,
            'used_bytes', used_bytes,
            'object_count', object_count,
            'is_locked', is_locked,
            'quota_limit_bytes', quota_limit_bytes,
            'last_calibrated_at', last_calibrated_at
        ) INTO v_result;
    ELSE
        UPDATE public.storage_nodes
        SET
            used_bytes = v_used,
            object_count = v_count,
            is_locked = (v_used >= COALESCE(quota_limit_bytes, 4500000000)),
            last_calibrated_at = NOW(),
            updated_at = NOW(),
            updated_datetime = NOW(),
            updated_by = 'admin-01'
        WHERE node_id = p_node_id
        RETURNING jsonb_build_object(
            'node_id', node_id,
            'used_bytes', used_bytes,
            'object_count', object_count,
            'is_locked', is_locked,
            'quota_limit_bytes', quota_limit_bytes,
            'last_calibrated_at', last_calibrated_at
        ) INTO v_result;
    END IF;

    RETURN v_result;
END;
$$;

-- Persists active upload target node across sessions and devices
CREATE OR REPLACE FUNCTION public.set_active_storage_node(
    p_node_id TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
AS $$
BEGIN
    IF COALESCE(TRIM(p_node_id), '') = '' THEN
        RETURN false;
    END IF;

    UPDATE public.storage_nodes
    SET
        is_active = false,
        updated_at = NOW(),
        updated_datetime = NOW(),
        updated_by = 'admin-01'
    WHERE node_id <> p_node_id AND is_active = true;

    IF p_node_id = 'node-01' THEN
        INSERT INTO public.storage_nodes (
            node_id, label, provider, endpoint, bucket, region,
            access_key_id, encrypted_secret_key, iv,
            quota_limit_bytes, used_bytes, object_count, is_locked, is_active,
            notes, created_by, updated_by, updated_at, updated_datetime
        )
        VALUES (
            'node-01', 'Tigris Node 1 (Primary .ENV)', 'TIGRIS_S3', 'ENV_MANAGED', 'ENV_MANAGED', 'auto',
            'ENV_MANAGED', '', '',
            4500000000, 0, 0, false, true,
            'Ledger kuota otomatis untuk node environment utama.', 'admin-01', 'admin-01', NOW(), NOW()
        )
        ON CONFLICT (node_id) DO UPDATE SET
            is_active = true,
            updated_at = NOW(),
            updated_datetime = NOW(),
            updated_by = 'admin-01';
    ELSE
        UPDATE public.storage_nodes
        SET
            is_active = true,
            updated_at = NOW(),
            updated_datetime = NOW(),
            updated_by = 'admin-01'
        WHERE node_id = p_node_id;
    END IF;

    RETURN true;
END;
$$;

-- Updates configurable upper storage limit per node and recalculates lock state
CREATE OR REPLACE FUNCTION public.update_storage_node_quota_limit(
    p_node_id TEXT,
    p_quota_limit_bytes BIGINT
)
RETURNS JSONB
LANGUAGE plpgsql
AS $$
DECLARE
    v_limit BIGINT := GREATEST(1000000, COALESCE(p_quota_limit_bytes, 4500000000));
    v_result JSONB;
BEGIN
    IF COALESCE(TRIM(p_node_id), '') = '' THEN
        RETURN NULL;
    END IF;

    IF p_node_id = 'node-01' THEN
        INSERT INTO public.storage_nodes (
            node_id, label, provider, endpoint, bucket, region,
            access_key_id, encrypted_secret_key, iv,
            quota_limit_bytes, used_bytes, object_count, is_locked, is_active,
            notes, created_by, updated_by, updated_at, updated_datetime
        )
        VALUES (
            'node-01', 'Tigris Node 1 (Primary .ENV)', 'TIGRIS_S3', 'ENV_MANAGED', 'ENV_MANAGED', 'auto',
            'ENV_MANAGED', '', '',
            v_limit, 0, 0, false, true,
            'Ledger kuota otomatis untuk node environment utama.', 'admin-01', 'admin-01', NOW(), NOW()
        )
        ON CONFLICT (node_id) DO UPDATE SET
            quota_limit_bytes = v_limit,
            is_locked = (COALESCE(storage_nodes.used_bytes, 0) >= v_limit),
            updated_at = NOW(),
            updated_datetime = NOW(),
            updated_by = 'admin-01'
        RETURNING jsonb_build_object(
            'node_id', node_id,
            'used_bytes', used_bytes,
            'object_count', object_count,
            'is_locked', is_locked,
            'quota_limit_bytes', quota_limit_bytes
        ) INTO v_result;
    ELSE
        UPDATE public.storage_nodes
        SET
            quota_limit_bytes = v_limit,
            is_locked = (COALESCE(used_bytes, 0) >= v_limit),
            updated_at = NOW(),
            updated_datetime = NOW(),
            updated_by = 'admin-01'
        WHERE node_id = p_node_id
        RETURNING jsonb_build_object(
            'node_id', node_id,
            'used_bytes', used_bytes,
            'object_count', object_count,
            'is_locked', is_locked,
            'quota_limit_bytes', quota_limit_bytes
        ) INTO v_result;
    END IF;

    RETURN v_result;
END;
$$;

-- Strict Row Level Security: Hanya pemilik admin-01 yang dapat mengakses data kredensial
ALTER TABLE storage_nodes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Isolasi Strict Storage Nodes" ON storage_nodes;
CREATE POLICY "Isolasi Strict Storage Nodes" ON storage_nodes
FOR ALL
USING (created_by = 'admin-01')
WITH CHECK (created_by = 'admin-01');

