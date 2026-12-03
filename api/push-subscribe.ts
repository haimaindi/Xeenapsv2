import crypto from 'crypto';
import * as webpush from 'web-push';
import {
  applyAuthenticatedCors,
  isRequestAuthenticated,
  supabaseRestRequest,
} from './_utils/serverSecurity';
import { getOrCreateVapidCredentials } from './_utils/vapidConfig';
import {
  decodePrefsFromRow,
  encodeUserAgentWithPrefs,
  fetchDefaultDailyPushMap,
  getLocalClockParts,
  resolveDailyMessageForDate,
} from './_utils/defaultPushSheet';

function makeSubId(endpoint: string): string {
  return crypto.createHash('sha256').update(endpoint).digest('hex').slice(0, 24);
}

async function fetchSubscriptionRowsWithFallback(): Promise<{ ok: boolean; rows: any[]; errorText?: string }> {
  let subsRes = await supabaseRestRequest(
    'push_subscriptions?select=id,endpoint,enabled,preferred_hour,preferred_minute,dummy_mode,timezone,last_dispatched_date,user_agent,updated_at&order=updated_at.desc'
  );
  if (!subsRes.ok && (subsRes.errorText?.includes('dummy_mode') || subsRes.errorText?.includes('preferred_minute'))) {
    subsRes = await supabaseRestRequest(
      'push_subscriptions?select=id,endpoint,enabled,preferred_hour,preferred_minute,timezone,last_dispatched_date,user_agent,updated_at&order=updated_at.desc'
    );
  }
  if (!subsRes.ok && subsRes.errorText?.includes('preferred_minute')) {
    subsRes = await supabaseRestRequest(
      'push_subscriptions?select=id,endpoint,enabled,preferred_hour,timezone,last_dispatched_date,user_agent,updated_at&order=updated_at.desc'
    );
  }
  return {
    ok: subsRes.ok,
    rows: Array.isArray(subsRes.data) ? subsRes.data : [],
    errorText: subsRes.errorText,
  };
}

async function upsertOrPatchWithColumnFallback(
  path: string,
  method: 'POST' | 'PATCH',
  preferHeader: string,
  payload: Record<string, any>
) {
  const attemptPayload = { ...payload };
  let res = await supabaseRestRequest(path, {
    method,
    headers: { Prefer: preferHeader },
    body: attemptPayload,
  });

  if (!res.ok && res.errorText?.includes('dummy_mode')) {
    delete attemptPayload.dummy_mode;
    res = await supabaseRestRequest(path, {
      method,
      headers: { Prefer: preferHeader },
      body: attemptPayload,
    });
  }

  if (!res.ok && res.errorText?.includes('preferred_minute')) {
    delete attemptPayload.preferred_minute;
    res = await supabaseRestRequest(path, {
      method,
      headers: { Prefer: preferHeader },
      body: attemptPayload,
    });
  }

  return res;
}

export default async function handler(req: any, res: any) {
  if (!applyAuthenticatedCors(req, res, 'GET, POST, DELETE, OPTIONS')) return;

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  if (!isRequestAuthenticated(req)) {
    return res.status(401).json({ status: 'error', message: 'Authentication required.' });
  }

  const vapidResult = await getOrCreateVapidCredentials();
  if (vapidResult.needsSchemaSync) {
    return res.status(200).json({
      status: 'unconfigured',
      needsSchemaSync: true,
      message: vapidResult.error,
      publicKey: '',
      enabled: false,
      preferredHour: 8,
      preferredMinute: 0,
      dummyMode: false,
      timezone: 'Asia/Jakarta',
      hasSubscription: false,
      subscriptionCount: 0,
      hasCronSecret: Boolean(process.env.CRON_SECRET),
    });
  }

  if (!vapidResult.creds) {
    return res.status(500).json({
      status: 'error',
      message: vapidResult.error || 'VAPID configuration unavailable.',
    });
  }

  const creds = vapidResult.creds;

  if (req.method === 'GET') {
    const { rows } = await fetchSubscriptionRowsWithFallback();
    const activeRows = rows.filter((r: any) => Boolean(r.endpoint));
    const prefRow = rows.find((r: any) => r.id === 'default_preference');
    const latest = activeRows[0] || prefRow || rows[0] || null;
    const decoded = decodePrefsFromRow(latest);

    return res.status(200).json({
      status: 'success',
      needsSchemaSync: false,
      publicKey: creds.publicKey,
      vapidSource: creds.source,
      enabled: latest ? Boolean(latest.enabled) : true,
      preferredHour:
        typeof latest?.preferred_hour === 'number' ? latest.preferred_hour : 8,
      preferredMinute: decoded.preferredMinute,
      dummyMode: decoded.dummyMode,
      timezone: String(latest?.timezone || 'Asia/Jakarta'),
      lastDispatchedDate: String(latest?.last_dispatched_date || ''),
      hasSubscription: activeRows.length > 0,
      subscriptionCount: activeRows.length,
      hasCronSecret: Boolean(process.env.CRON_SECRET),
    });
  }

  if (req.method === 'DELETE') {
    const endpoint = String(req.body?.endpoint || req.query?.endpoint || '').trim();
    if (!endpoint) {
      return res.status(400).json({ status: 'error', message: 'Endpoint is required.' });
    }
    const delRes = await supabaseRestRequest(
      `push_subscriptions?endpoint=eq.${encodeURIComponent(endpoint)}`,
      { method: 'DELETE' }
    );
    if (!delRes.ok) {
      return res.status(500).json({ status: 'error', message: delRes.errorText });
    }
    return res.status(200).json({ status: 'success', message: 'Subscription removed.' });
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ status: 'error', message: 'Method Not Allowed' });
  }

  const body = req.body || {};
  const action = String(body.action || 'subscribe').toLowerCase();
  const nowIso = new Date().toISOString();

  if (action === 'subscribe') {
    const sub = body.subscription || {};
    const endpoint = String(sub.endpoint || '').trim();
    const p256dh = String(sub.keys?.p256dh || '').trim();
    const auth = String(sub.keys?.auth || '').trim();
    if (!endpoint || !p256dh || !auth) {
      return res.status(400).json({
        status: 'error',
        message: 'Valid PushSubscription (endpoint, keys.p256dh, keys.auth) is required.',
      });
    }

    const preferredHour = Math.min(23, Math.max(0, Number(body.preferredHour ?? 8) || 0));
    const preferredMinute = Math.min(59, Math.max(0, Number(body.preferredMinute ?? 0) || 0));
    const dummyMode = Boolean(body.dummyMode);
    const timezone = String(body.timezone || 'Asia/Jakarta').slice(0, 64);
    const enabled = body.enabled !== false;

    const upsertPayload: Record<string, any> = {
      id: makeSubId(endpoint),
      endpoint,
      p256dh,
      auth,
      enabled,
      preferred_hour: preferredHour,
      preferred_minute: preferredMinute,
      dummy_mode: dummyMode,
      timezone,
      last_dispatched_date: '',
      user_agent: encodeUserAgentWithPrefs(
        String(req.headers?.['user-agent'] || ''),
        preferredMinute,
        dummyMode
      ),
      updated_at: nowIso,
      updated_datetime: nowIso,
    };

    const upsertRes = await upsertOrPatchWithColumnFallback(
      'push_subscriptions?on_conflict=id',
      'POST',
      'resolution=merge-duplicates,return=representation',
      upsertPayload
    );

    if (!upsertRes.ok) {
      return res.status(500).json({
        status: 'error',
        message: upsertRes.errorText || 'Failed to save push subscription.',
      });
    }

    return res.status(200).json({
      status: 'success',
      message: 'Browser subscribed for daily notifications.',
      preferredHour,
      preferredMinute,
      dummyMode,
      timezone,
      enabled,
    });
  }

  if (action === 'update_schedule') {
    const preferredHour = Math.min(23, Math.max(0, Number(body.preferredHour ?? 8) || 0));
    const preferredMinute = Math.min(59, Math.max(0, Number(body.preferredMinute ?? 0) || 0));
    const dummyMode = Boolean(body.dummyMode);
    const timezone = String(body.timezone || 'Asia/Jakarta').slice(0, 64);
    const enabled = Boolean(body.enabled);

    const existing = await fetchSubscriptionRowsWithFallback();
    let updatedCount = 0;

    for (const row of existing.rows) {
      const patchPayload: Record<string, any> = {
        enabled,
        preferred_hour: preferredHour,
        preferred_minute: preferredMinute,
        dummy_mode: dummyMode,
        timezone,
        last_dispatched_date: '',
        user_agent: encodeUserAgentWithPrefs(
          String(row.user_agent || ''),
          preferredMinute,
          dummyMode
        ),
        updated_at: nowIso,
        updated_datetime: nowIso,
      };

      const patchRes = await upsertOrPatchWithColumnFallback(
        `push_subscriptions?id=eq.${encodeURIComponent(row.id)}`,
        'PATCH',
        'return=representation',
        patchPayload
      );

      if (patchRes.ok) {
        updatedCount++;
      }
    }

    if (existing.rows.length === 0) {
      const defaultPayload: Record<string, any> = {
        id: 'default_preference',
        endpoint: '',
        p256dh: '',
        auth: '',
        enabled,
        preferred_hour: preferredHour,
        preferred_minute: preferredMinute,
        dummy_mode: dummyMode,
        timezone,
        last_dispatched_date: '',
        user_agent: encodeUserAgentWithPrefs('default_preference', preferredMinute, dummyMode),
        updated_at: nowIso,
        updated_datetime: nowIso,
      };

      const upsertPrefRes = await upsertOrPatchWithColumnFallback(
        'push_subscriptions?on_conflict=id',
        'POST',
        'resolution=merge-duplicates,return=representation',
        defaultPayload
      );

      if (upsertPrefRes.ok) {
        updatedCount = 1;
      }
    }

    return res.status(200).json({
      status: 'success',
      updatedCount,
      enabled,
      preferredHour,
      preferredMinute,
      dummyMode,
      timezone,
      message: 'Jadwal preferensi notifikasi harian berhasil disimpan.',
    });
  }

  if (action === 'test') {
    webpush.setVapidDetails(creds.subject, creds.publicKey, creds.privateKey);
    const subsRes = await supabaseRestRequest(
      'push_subscriptions?endpoint=neq.&select=id,endpoint,p256dh,auth,timezone'
    );
    const rows = Array.isArray(subsRes.data) ? subsRes.data : [];
    const targetEndpoint = String(body.endpoint || '').trim();
    const targets = targetEndpoint
      ? rows.filter((r: any) => r.endpoint === targetEndpoint)
      : rows;

    if (targets.length === 0) {
      return res.status(400).json({
        status: 'error',
        message: 'No subscribed device found. Click "Subscribe This Browser" first.',
      });
    }

    const activeTz = String(body.timezone || targets[0]?.timezone || 'Asia/Jakarta');
    const { dateStr } = getLocalClockParts(activeTz);
    const digitMap = await fetchDefaultDailyPushMap();
    const { digit, message: sheetMessage } = resolveDailyMessageForDate(dateStr, digitMap);

    let sent = 0;
    let removed = 0;
    for (const sub of targets) {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: { p256dh: sub.p256dh, auth: sub.auth },
          },
          JSON.stringify({
            title: 'Xeenaps',
            body: sheetMessage,
            url: '/dashboard',
            tag: `xeenaps-test-push-${Date.now()}`,
          })
        );
        sent++;
      } catch (err: any) {
        if (err?.statusCode === 404 || err?.statusCode === 410) {
          removed++;
          await supabaseRestRequest(
            `push_subscriptions?id=eq.${encodeURIComponent(sub.id)}`,
            { method: 'DELETE' }
          ).catch(() => {});
        } else {
          console.error('[api/push-subscribe] Test push error:', err?.message);
        }
      }
    }

    return res.status(200).json({
      status: sent > 0 ? 'success' : 'error',
      sent,
      removed,
      dateDigit: digit,
      previewMessage: sheetMessage,
      message:
        sent > 0
          ? `Test notification sent (Tanggal digit ${digit}: "${sheetMessage}") to ${sent} device(s).`
          : 'Failed to deliver test notification (stale subscription removed if expired).',
    });
  }

  return res.status(400).json({ status: 'error', message: `Unsupported action: ${action}` });
}
