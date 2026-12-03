import { Pool } from 'pg';
import {
  applyAuthenticatedCors,
  encryptSecret,
  getSystemDbConfigStatus,
  isRequestAuthenticated,
  maskPostgresUri,
  resolveNeonDatabaseUrl,
  supabaseRestRequest,
} from './_utils/serverSecurity';

export default async function handler(req: any, res: any) {
  if (!applyAuthenticatedCors(req, res, 'GET, POST, OPTIONS')) return;

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  if (!isRequestAuthenticated(req)) {
    return res.status(401).json({
      status: 'error',
      message: 'Authentication required.',
    });
  }

  if (req.method === 'GET') {
    try {
      const config = await getSystemDbConfigStatus();
      return res.status(200).json({
        status: 'success',
        ...config,
      });
    } catch (err: any) {
      return res.status(500).json({
        status: 'error',
        message: err?.message || 'Failed to read database configuration.',
      });
    }
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ status: 'error', message: 'Method Not Allowed' });
  }

  const body = req.body || {};
  const action = String(body.action || '').toLowerCase();

  if (action === 'test_neon') {
    const uriToTest = await resolveNeonDatabaseUrl(String(body.neonUri || ''));
    if (!uriToTest) {
      return res.status(400).json({
        status: 'error',
        message: 'Neon PostgreSQL URI is required to test connection.',
      });
    }

    const pool = new Pool({
      connectionString: uriToTest,
      ssl: { rejectUnauthorized: false },
      max: 2,
      connectionTimeoutMillis: 12000,
    });

    const startTime = Date.now();
    try {
      const client = await pool.connect();
      try {
        await client.query('SELECT 1 AS ok');
        const sizeRes = await client.query(`
          SELECT
            pg_database_size(current_database())::bigint AS db_bytes,
            (SELECT count(*)::int FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE') AS tables_count
        `);
        const stats = sizeRes.rows[0] || {};
        return res.status(200).json({
          status: 'success',
          latencyMs: Date.now() - startTime,
          hostMasked: maskPostgresUri(uriToTest),
          dbBytes: Number(stats.db_bytes || 0),
          tablesCount: Number(stats.tables_count || 0),
          message: 'Neon PostgreSQL connection verified successfully.',
        });
      } finally {
        client.release();
      }
    } catch (err: any) {
      return res.status(400).json({
        status: 'error',
        message: err?.message || 'Failed to connect to Neon PostgreSQL URI.',
      });
    } finally {
      await pool.end().catch(() => {});
    }
  }

  if (action === 'save_config') {
    const dbMode = body.dbMode === 'dual' ? 'dual' : 'single';
    const rawNeonUri = String(body.neonUri || '').trim();
    const clearStoredNeon = Boolean(body.clearStoredNeon);

    const existing = await getSystemDbConfigStatus();
    if (dbMode === 'dual' && !rawNeonUri && !existing.hasNeonUri) {
      return res.status(400).json({
        status: 'error',
        message: 'Provide a valid Neon PostgreSQL URI (or configure NEON_DATABASE_URL on server) before enabling 2 DB mode.',
      });
    }

    const patch: Record<string, any> = {
      id: 'default',
      db_mode: dbMode,
      updated_at: new Date().toISOString(),
      updated_datetime: new Date().toISOString(),
    };

    if (clearStoredNeon) {
      patch.neon_encrypted_uri = '';
      patch.neon_iv = '';
      patch.neon_auth_tag = '';
      patch.neon_host_masked = '';
    } else if (rawNeonUri) {
      const enc = encryptSecret(rawNeonUri);
      patch.neon_encrypted_uri = enc.encrypted;
      patch.neon_iv = enc.iv;
      patch.neon_auth_tag = enc.authTag;
      patch.neon_host_masked = maskPostgresUri(rawNeonUri);
    }

    const saveRes = await supabaseRestRequest('system_db_config?on_conflict=id', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
      body: patch,
    });

    if (!saveRes.ok) {
      return res.status(saveRes.status === 404 ? 400 : 500).json({
        status: 'error',
        message:
          saveRes.errorText?.includes('system_db_config') || saveRes.status === 404
            ? 'Table system_db_config does not exist yet. Run Primary DB Schema Sync first.'
            : saveRes.errorText || 'Failed to persist Dual-DB configuration.',
      });
    }

    const updated = await getSystemDbConfigStatus();
    return res.status(200).json({
      status: 'success',
      ...updated,
    });
  }

  return res.status(400).json({
    status: 'error',
    message: `Unsupported action: ${action}`,
  });
}
