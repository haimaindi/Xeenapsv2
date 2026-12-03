/**
 * VERCEL SERVERLESS FUNCTION: /api/cron-ping
 * Scheduled keep-alive cron job to prevent Supabase auto-pausing.
 * Compliant with GUIDANCE/cronguide.md & GUIDANCE/ActiveDatabaseRule.md.
 */

export default async function handler(req: any, res: any) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  const SUPABASE_URL = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL;
  const SUPABASE_KEY = process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY;

  if (!SUPABASE_URL || !SUPABASE_KEY) {
    return res.status(500).json({
      status: 'error',
      message: 'Missing Supabase credentials (VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY)',
    });
  }

  const cleanUrl = SUPABASE_URL.replace(/\/$/, '');
  const endpoint = `${cleanUrl}/rest/v1/ping_monitoring?on_conflict=id`;

  const now = new Date().toISOString();
  const payload = {
    id: 'ping-singleton-01',
    service_name: 'Supabase PostgreSQL Keep-Alive',
    ping_source: 'VERCEL_CRON_02AM',
    status: 'ACTIVE',
    last_ping_at: now,
    last_ping_timezone: 'Asia/Jakarta',
    metadata: {
      invokedBy: req.headers?.['user-agent'] || 'Vercel-Cron',
      timestamp: now,
    },
    updated_at: now,
  };

  const startTime = Date.now();

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        apikey: SUPABASE_KEY,
        Authorization: `Bearer ${SUPABASE_KEY}`,
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates',
      },
      body: JSON.stringify(payload),
    });

    const responseTimeMs = Date.now() - startTime;

    if (!response.ok) {
      const errText = await response.text();
      return res.status(response.status).json({
        status: 'error',
        statusCode: response.status,
        responseTimeMs,
        message: errText || 'Failed to ping Supabase keep-alive table',
      });
    }

    return res.status(200).json({
      status: 'success',
      statusCode: response.status,
      responseTimeMs,
      pingSource: 'VERCEL_CRON_02AM',
      lastPingAt: now,
      message: 'Keep-alive ping successfully recorded in Supabase ping_monitoring table.',
    });
  } catch (err: any) {
    const responseTimeMs = Date.now() - startTime;
    return res.status(500).json({
      status: 'error',
      responseTimeMs,
      message: err?.message || 'Unexpected exception during keep-alive ping',
    });
  }
}
