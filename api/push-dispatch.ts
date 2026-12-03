import crypto from 'crypto';
import * as webpush from 'web-push';
import {
  isRequestAuthenticated,
  supabaseRestRequest,
} from './_utils/serverSecurity';
import { getOrCreateVapidCredentials } from './_utils/vapidConfig';
import {
  decodePrefsFromRow,
  fetchDefaultDailyPushMap,
  getLocalClockParts,
  resolveDailyMessageForDate,
} from './_utils/defaultPushSheet';

function timingSafeMatch(provided: string, expected: string): boolean {
  if (!provided || !expected) return false;
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function addDaysToYmd(ymd: string, days: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y || 2026, (m || 1) - 1, (d || 1) + days));
  return dt.toISOString().slice(0, 10);
}

function joinNaturalEnglishList(parts: string[]): string {
  if (parts.length === 0) return '';
  if (parts.length === 1) return parts[0];
  if (parts.length === 2) return `${parts[0]} and ${parts[1]}`;
  return `${parts.slice(0, -1).join(', ')}, and ${parts[parts.length - 1]}`;
}

function buildFriendlyEnglishReminderBody(counts: {
  overdueTodosCount: number;
  upcomingTodosCount: number;
  dueLearningCount: number;
  todayTeachingCount: number;
}): string {
  const parts: string[] = [];

  if (counts.overdueTodosCount > 0 && counts.upcomingTodosCount > 0) {
    const overdueLabel = counts.overdueTodosCount === 1 ? 'overdue to-do' : 'overdue to-dos';
    const upcomingLabel = counts.upcomingTodosCount === 1 ? 'upcoming deadline' : 'upcoming deadlines';
    parts.push(`${counts.overdueTodosCount} ${overdueLabel} and ${counts.upcomingTodosCount} ${upcomingLabel}`);
  } else if (counts.overdueTodosCount > 0) {
    const label = counts.overdueTodosCount === 1 ? 'overdue research to-do' : 'overdue research to-dos';
    parts.push(`${counts.overdueTodosCount} ${label}`);
  } else if (counts.upcomingTodosCount > 0) {
    const label = counts.upcomingTodosCount === 1 ? 'research to-do due soon' : 'research to-dos due soon';
    parts.push(`${counts.upcomingTodosCount} ${label}`);
  }

  if (counts.dueLearningCount > 0) {
    const label = counts.dueLearningCount === 1 ? 'active recall review' : 'active recall reviews';
    parts.push(`${counts.dueLearningCount} ${label} ready`);
  }

  if (counts.todayTeachingCount > 0) {
    const label = counts.todayTeachingCount === 1 ? 'teaching session' : 'teaching sessions';
    parts.push(`${counts.todayTeachingCount} ${label} today`);
  }

  if (parts.length === 0) return '';
  return `Heads up! You have ${joinNaturalEnglishList(parts)}. Tap to check your dashboard.`;
}

async function fetchActiveSubscriptionsWithFallback() {
  let subsRes = await supabaseRestRequest(
    'push_subscriptions?enabled=eq.true&endpoint=neq.&select=id,endpoint,p256dh,auth,preferred_hour,preferred_minute,dummy_mode,timezone,last_dispatched_date,user_agent'
  );
  if (!subsRes.ok && (subsRes.errorText?.includes('dummy_mode') || subsRes.errorText?.includes('preferred_minute'))) {
    subsRes = await supabaseRestRequest(
      'push_subscriptions?enabled=eq.true&endpoint=neq.&select=id,endpoint,p256dh,auth,preferred_hour,preferred_minute,timezone,last_dispatched_date,user_agent'
    );
  }
  if (!subsRes.ok && subsRes.errorText?.includes('preferred_minute')) {
    subsRes = await supabaseRestRequest(
      'push_subscriptions?enabled=eq.true&endpoint=neq.&select=id,endpoint,p256dh,auth,preferred_hour,timezone,last_dispatched_date,user_agent'
    );
  }
  return subsRes;
}

export default async function handler(req: any, res: any) {
  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  const configuredSecret = String(process.env.CRON_SECRET || '').trim();
  const authHeader = String(req?.headers?.authorization || '');
  const bearer = authHeader.toLowerCase().startsWith('bearer ') ? authHeader.slice(7).trim() : '';
  const querySecret = String(req?.query?.secret || req?.headers?.['x-cron-secret'] || '').trim();
  const hasValidCronSecret = configuredSecret
    ? (timingSafeMatch(bearer, configuredSecret) || timingSafeMatch(querySecret, configuredSecret))
    : true;
  const hasSession = isRequestAuthenticated(req);

  if (!hasValidCronSecret && !hasSession) {
    return res.status(401).json({
      status: 'error',
      message: 'Unauthorized push dispatch request.',
    });
  }

  const vapidRes = await getOrCreateVapidCredentials();
  if (!vapidRes.creds) {
    return res.status(vapidRes.needsSchemaSync ? 200 : 500).json({
      status: vapidRes.needsSchemaSync ? 'unconfigured' : 'error',
      message: vapidRes.error || 'VAPID configuration unavailable.',
      dispatched: 0,
    });
  }

  const creds = vapidRes.creds;
  webpush.setVapidDetails(creds.subject, creds.publicKey, creds.privateKey);

  // Query DB #1 (Supabase) ONLY — NEVER wake Neon DB #2
  const subsRes = await fetchActiveSubscriptionsWithFallback();
  if (!subsRes.ok) {
    return res.status(500).json({
      status: 'error',
      message: subsRes.errorText || 'Failed to load active subscriptions.',
    });
  }

  const subscriptions = Array.isArray(subsRes.data) ? subsRes.data : [];
  if (subscriptions.length === 0) {
    return res.status(200).json({
      status: 'success',
      dispatched: 0,
      skipped: 0,
      message: 'No active subscriptions configured.',
    });
  }

  const nowIso = new Date().toISOString();
  const force = hasSession && String(req.query?.force || req.body?.force || '') === 'true';

  const eligibleSubs: Array<{
    sub: any;
    dateStr: string;
    dummyMode: boolean;
    dispatchedKey: string;
    slotLabel: string;
  }> = [];
  let skipped = 0;
  const skipReasons: string[] = [];

  for (const sub of subscriptions) {
    const tz = String(sub.timezone || 'Asia/Jakarta');
    const { dateStr, hour, minute } = getLocalClockParts(tz);
    const decoded = decodePrefsFromRow(sub);
    const preferredHour = Number(sub.preferred_hour ?? 8);
    const preferredMinute = decoded.preferredMinute;

    const currentLabel = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
    const slotLabel = `${String(preferredHour).padStart(2, '0')}:${String(preferredMinute).padStart(2, '0')}`;
    const dispatchedKey = `${dateStr}@${slotLabel}`;

    const currentTotalMinutes = hour * 60 + minute;
    const preferredTotalMinutes = preferredHour * 60 + preferredMinute;

    if (!force) {
      if (currentTotalMinutes < preferredTotalMinutes) {
        skipped++;
        skipReasons.push(
          `Belum masuk jadwal (sekarang ${currentLabel} ${tz}, jadwal Anda ${slotLabel} ${tz}).`
        );
        continue;
      }
      if (sub.last_dispatched_date === dispatchedKey) {
        skipped++;
        skipReasons.push(
          `Jadwal ${slotLabel} (${dateStr}) sudah terkirim. Pilih jam baru atau klik Save Schedule untuk tes ulang.`
        );
        continue;
      }
    }
    eligibleSubs.push({
      sub,
      dateStr,
      dummyMode: decoded.dummyMode,
      dispatchedKey,
      slotLabel,
    });
  }

  // Lazy-exit: during non-matching times, skip querying tables & Google Sheets to save egress
  if (eligibleSubs.length === 0) {
    return res.status(200).json({
      status: 'success',
      dispatched: 0,
      skipped,
      expiredRemoved: 0,
      message:
        skipReasons[0] ||
        'Belum masuk jadwal atau slot waktu saat ini sudah terkirim.',
      timestamp: nowIso,
    });
  }

  // Fetch reminder data from Primary DB (Supabase DB #1 ONLY) + live Google Sheet default messages
  const [todosRes, learningRes, teachingRes, digitMap] = await Promise.all([
    supabaseRestRequest(
      'tracer_todos?isDone=eq.false&deadline=neq.&select=id,deadline&limit=500'
    ).catch(() => ({ ok: false, data: [] })),
    supabaseRestRequest(
      `library_learning_states?course_status=eq.active&next_review_at=lte.${encodeURIComponent(nowIso)}&select=id&limit=100`
    ).catch(() => ({ ok: false, data: [] })),
    supabaseRestRequest(
      'teaching_items?status=neq.Cancelled&teachingDate=neq.&select=id,teachingDate,status&limit=200'
    ).catch(() => ({ ok: false, data: [] })),
    fetchDefaultDailyPushMap(),
  ]);

  const todoRows = Array.isArray(todosRes.data) ? todosRes.data : [];
  const dueLearningCount = Array.isArray(learningRes.data) ? learningRes.data.length : 0;
  const teachingRows = Array.isArray(teachingRes.data) ? teachingRes.data : [];

  let dispatchedNotifications = 0;
  let dispatchedDevices = 0;
  let expiredRemoved = 0;
  let lastSummarySnapshot = {
    overdueTodosCount: 0,
    upcomingTodosCount: 0,
    dueLearningCount,
    todayTeachingCount: 0,
    dummyModeUsed: false,
  };

  for (const { sub, dateStr, dummyMode, dispatchedKey } of eligibleSubs) {
    const limitDateStr = addDaysToYmd(dateStr, 3);

    let overdueTodosCount = 0;
    let upcomingTodosCount = 0;
    for (const t of todoRows) {
      const deadlinePart = String(t?.deadline || '').slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(deadlinePart)) continue;
      if (deadlinePart < dateStr) {
        overdueTodosCount++;
      } else if (deadlinePart <= limitDateStr) {
        upcomingTodosCount++;
      }
    }

    let todayTeachingCount = 0;
    for (const s of teachingRows) {
      const teachDatePart = String(s?.teachingDate || '').slice(0, 10);
      const status = String(s?.status || '').toLowerCase();
      if (teachDatePart === dateStr && status !== 'cancelled' && status !== 'completed') {
        todayTeachingCount++;
      }
    }

    const totalReminderItems =
      overdueTodosCount + upcomingTodosCount + dueLearningCount + todayTeachingCount;

    lastSummarySnapshot = {
      overdueTodosCount,
      upcomingTodosCount,
      dueLearningCount,
      todayTeachingCount,
      dummyModeUsed: dummyMode,
    };

    const { message: sheetMessage } = resolveDailyMessageForDate(dateStr, digitMap);
    const batchTs = Date.now();

    const payloadsToSend: Array<{ title: string; body: string; url: string; tag: string }> = [];

    if (totalReminderItems > 0) {
      const reminderBody = buildFriendlyEnglishReminderBody({
        overdueTodosCount,
        upcomingTodosCount,
        dueLearningCount,
        todayTeachingCount,
      });
      if (reminderBody) {
        payloadsToSend.push({
          title: 'Xeenaps Daily Reminder',
          body: reminderBody,
          url: '/dashboard',
          tag: `xeenaps-reminder-${dateStr}-${batchTs}`,
        });
      }
    }

    // Default daily notification from Google Sheet (also acts as the scheduled Dummy Mode message)
    payloadsToSend.push({
      title: 'Xeenaps',
      body: sheetMessage,
      url: '/dashboard',
      tag: `xeenaps-default-daily-${dateStr}-${batchTs}`,
    });

    let deviceDeliveredAny = false;
    let deviceExpired = false;

    for (const payload of payloadsToSend) {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: { p256dh: sub.p256dh, auth: sub.auth },
          },
          JSON.stringify(payload)
        );
        dispatchedNotifications++;
        deviceDeliveredAny = true;
      } catch (err: any) {
        if (err?.statusCode === 404 || err?.statusCode === 410) {
          deviceExpired = true;
          break;
        } else {
          console.error('[api/push-dispatch] Send error:', err?.message);
        }
      }
    }

    if (deviceExpired) {
      expiredRemoved++;
      await supabaseRestRequest(
        `push_subscriptions?id=eq.${encodeURIComponent(sub.id)}`,
        { method: 'DELETE' }
      ).catch(() => {});
    } else if (deviceDeliveredAny) {
      dispatchedDevices++;
      await supabaseRestRequest(
        `push_subscriptions?id=eq.${encodeURIComponent(sub.id)}`,
        {
          method: 'PATCH',
          body: {
            last_dispatched_date: dispatchedKey,
            updated_at: nowIso,
            updated_datetime: nowIso,
          },
        }
      ).catch(() => {});
    }
  }

  return res.status(200).json({
    status: 'success',
    dispatched: dispatchedDevices,
    notificationsSent: dispatchedNotifications,
    skipped,
    expiredRemoved,
    ...lastSummarySnapshot,
    timestamp: nowIso,
  });
}
