import { getAuthHeaders } from './AccessService';

export interface PushNotificationStatus {
  status: 'success' | 'unconfigured' | 'error';
  needsSchemaSync: boolean;
  publicKey: string;
  vapidSource?: 'env' | 'database';
  enabled: boolean;
  preferredHour: number;
  preferredMinute: number;
  dummyMode: boolean;
  timezone: string;
  lastDispatchedDate: string;
  hasSubscription: boolean;
  subscriptionCount: number;
  hasCronSecret: boolean;
  message?: string;
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export const isPushSupportedInBrowser = (): boolean => {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
};

export const isStandalonePwa = (): boolean => {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true
  );
};

export const registerPwaServiceWorker = async (): Promise<ServiceWorkerRegistration | null> => {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return null;
  try {
    const existing = await navigator.serviceWorker.getRegistration();
    if (existing) return existing;
    return await navigator.serviceWorker.register('/sw.js', { scope: '/' });
  } catch {
    return null;
  }
};

export const fetchPushNotificationStatus = async (): Promise<PushNotificationStatus> => {
  const res = await fetch('/api/push-subscribe', {
    method: 'GET',
    headers: getAuthHeaders(),
    credentials: 'include',
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.message || `HTTP ${res.status}: Failed to inspect push settings.`);
  }
  return data as PushNotificationStatus;
};

const getReadyRegistration = async (timeoutMs: number = 8000): Promise<ServiceWorkerRegistration> => {
  if (!('serviceWorker' in navigator)) {
    throw new Error('Service Worker tidak didukung pada browser ini.');
  }

  let reg = await navigator.serviceWorker.getRegistration();
  if (!reg) {
    try {
      reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
    } catch (e: any) {
      console.warn('[Push] Direct /sw.js registration attempt error:', e);
    }
  }

  const readyPromise = navigator.serviceWorker.ready;
  const timeoutPromise = new Promise<ServiceWorkerRegistration>((_, reject) =>
    setTimeout(
      () =>
        reject(
          new Error(
            'Service Worker belum siap atau dibatasi oleh browser/preview frame. Silakan buka aplikasi langsung di tab baru (URL langsung) atau install sebagai PWA di HP Anda.'
          )
        ),
      timeoutMs
    )
  );

  return Promise.race([readyPromise, timeoutPromise]);
};

export const subscribeCurrentBrowserForDailyPush = async (params: {
  publicKey: string;
  preferredHour: number;
  preferredMinute?: number;
  dummyMode?: boolean;
  timezone: string;
  enabled?: boolean;
}): Promise<{ ok: boolean; message: string }> => {
  if (!isPushSupportedInBrowser()) {
    return {
      ok: false,
      message: 'Browser atau frame preview ini tidak mendukung Web Push Notifications.',
    };
  }

  let permission: NotificationPermission;
  try {
    permission = await Notification.requestPermission();
  } catch (err: any) {
    return {
      ok: false,
      message: 'Browser memblokir permintaan izin notifikasi (kemungkinan karena dibuka di dalam frame preview). Silakan buka di tab baru.',
    };
  }

  if (permission !== 'granted') {
    return {
      ok: false,
      message:
        permission === 'denied'
          ? 'Izin notifikasi ditolak oleh browser. Klik ikon gembok/setelan di address bar untuk mengizinkan notifikasi.'
          : `Izin notifikasi tidak diberikan (status: ${permission}).`,
    };
  }

  const registration = await getReadyRegistration();
  let subscription = await registration.pushManager.getSubscription();

  if (!subscription) {
    const applicationServerKey = urlBase64ToUint8Array(params.publicKey);
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: applicationServerKey as any,
    });
  }

  const res = await fetch('/api/push-subscribe', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeaders(),
    },
    credentials: 'include',
    body: JSON.stringify({
      action: 'subscribe',
      subscription: subscription.toJSON(),
      preferredHour: params.preferredHour,
      preferredMinute: params.preferredMinute ?? 0,
      dummyMode: Boolean(params.dummyMode),
      timezone: params.timezone,
      enabled: params.enabled !== false,
    }),
  });

  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.message || 'Gagal mendaftarkan push subscription.');
  }

  return { ok: true, message: data?.message || 'Perangkat berhasil terdaftar untuk notifikasi harian.' };
};

export const updateDailyPushSchedule = async (params: {
  enabled: boolean;
  preferredHour: number;
  preferredMinute?: number;
  dummyMode?: boolean;
  timezone: string;
  resetDispatchLock?: boolean;
}): Promise<{ ok: boolean; updatedCount: number; message: string }> => {
  const res = await fetch('/api/push-subscribe', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeaders(),
    },
    credentials: 'include',
    body: JSON.stringify({
      action: 'update_schedule',
      enabled: params.enabled,
      preferredHour: params.preferredHour,
      preferredMinute: params.preferredMinute ?? 0,
      dummyMode: Boolean(params.dummyMode),
      timezone: params.timezone,
      resetDispatchLock: Boolean(params.resetDispatchLock),
    }),
  });

  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.message || 'Failed to update schedule.');
  }

  return {
    ok: true,
    updatedCount: Number(data?.updatedCount || 0),
    message: data?.message || 'Schedule saved.',
  };
};

export const unsubscribeCurrentBrowserFromPush = async (): Promise<{ ok: boolean }> => {
  if (!isPushSupportedInBrowser()) return { ok: true };
  try {
    const registration = await getReadyRegistration(3000);
    const subscription = await registration.pushManager.getSubscription();
    if (!subscription) return { ok: true };

    const endpoint = subscription.endpoint;
    await subscription.unsubscribe().catch(() => {});

    await fetch('/api/push-subscribe', {
      method: 'DELETE',
      headers: {
        'Content-Type': 'application/json',
        ...getAuthHeaders(),
      },
      credentials: 'include',
      body: JSON.stringify({ endpoint }),
    });
  } catch (_) {}

  return { ok: true };
};

export const sendTestPushNotification = async (
  timezone?: string
): Promise<{ ok: boolean; message: string }> => {
  let endpoint = '';
  if (isPushSupportedInBrowser()) {
    try {
      const reg = await getReadyRegistration(3000);
      const sub = await reg.pushManager.getSubscription();
      if (sub) endpoint = sub.endpoint;
    } catch {
      // Fall back to sending to any active registered endpoint
    }
  }

  const res = await fetch('/api/push-subscribe', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeaders(),
    },
    credentials: 'include',
    body: JSON.stringify({ action: 'test', endpoint, timezone }),
  });

  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.message || 'Failed to send test push notification.');
  }

  return { ok: data?.status === 'success', message: data?.message || 'Test dispatched.' };
};

export interface CronSimulationResult {
  status: string;
  dispatched: number;
  notificationsSent?: number;
  skipped: number;
  expiredRemoved?: number;
  overdueTodosCount?: number;
  upcomingTodosCount?: number;
  dueLearningCount?: number;
  todayTeachingCount?: number;
  message?: string;
}

export const triggerPushDispatchCheck = async (): Promise<CronSimulationResult> => {
  const res = await fetch('/api/push-dispatch', {
    method: 'GET',
    headers: getAuthHeaders(),
    credentials: 'include',
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.message || `HTTP ${res.status}: Failed to run cron dispatch check.`);
  }
  return data as CronSimulationResult;
};

const PWA_PUSH_PROMPTED_KEY = 'xeenaps_pwa_push_prompted_v1';
const PWA_PUSH_SYNCED_ENDPOINT_KEY = 'xeenaps_pwa_push_synced_endpoint_v1';
let silentSyncPromise: Promise<boolean> | null = null;

export const hasPromptedPwaPushPermission = (): boolean => {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(PWA_PUSH_PROMPTED_KEY) === '1';
  } catch {
    return false;
  }
};

export const requestPwaPushPermissionOnFirstLaunch = async (): Promise<
  NotificationPermission | 'unsupported'
> => {
  if (typeof window === 'undefined' || window.self !== window.top || !isPushSupportedInBrowser()) {
    return 'unsupported';
  }

  await registerPwaServiceWorker().catch(() => null);

  if (Notification.permission !== 'default') {
    try {
      localStorage.setItem(PWA_PUSH_PROMPTED_KEY, '1');
    } catch {}
    return Notification.permission;
  }

  try {
    const result = await Notification.requestPermission();
    if (result !== 'default') {
      try {
        localStorage.setItem(PWA_PUSH_PROMPTED_KEY, '1');
      } catch {}
    }
    return result;
  } catch {
    return 'default';
  }
};

export const ensureDevicePushSubscriptionSynced = async (): Promise<boolean> => {
  if (typeof window === 'undefined' || window.self !== window.top || !isPushSupportedInBrowser()) {
    return false;
  }
  if (Notification.permission !== 'granted') {
    return false;
  }
  if (silentSyncPromise) {
    return silentSyncPromise;
  }

  const run = async (): Promise<boolean> => {
    try {
      const registration = await getReadyRegistration(8000);
      const status = await fetchPushNotificationStatus();
      if (!status.publicKey || status.needsSchemaSync) {
        return false;
      }

      let subscription = await registration.pushManager.getSubscription();
      let isNewSubscription = false;

      if (!subscription) {
        const applicationServerKey = urlBase64ToUint8Array(status.publicKey);
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: applicationServerKey as any,
        });
        isNewSubscription = true;
      }

      let lastSyncedEndpoint = '';
      try {
        lastSyncedEndpoint = localStorage.getItem(PWA_PUSH_SYNCED_ENDPOINT_KEY) || '';
      } catch {}

      if (!isNewSubscription && lastSyncedEndpoint === subscription.endpoint && status.hasSubscription) {
        return true;
      }

      const detectedTz =
        typeof Intl !== 'undefined'
          ? Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Jakarta'
          : 'Asia/Jakarta';

      const res = await fetch('/api/push-subscribe', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getAuthHeaders(),
        },
        credentials: 'include',
        body: JSON.stringify({
          action: 'subscribe',
          subscription: subscription.toJSON(),
          preferredHour: typeof status.preferredHour === 'number' ? status.preferredHour : 8,
          preferredMinute: typeof status.preferredMinute === 'number' ? status.preferredMinute : 0,
          dummyMode: Boolean(status.dummyMode),
          timezone: status.timezone || detectedTz,
          enabled: status.enabled !== false,
        }),
      });

      if (!res.ok) return false;

      try {
        localStorage.setItem(PWA_PUSH_SYNCED_ENDPOINT_KEY, subscription.endpoint);
      } catch {}
      return true;
    } catch {
      return false;
    }
  };

  silentSyncPromise = run().finally(() => {
    silentSyncPromise = null;
  });

  return silentSyncPromise;
};

