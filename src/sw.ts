import { cleanupOutdatedCaches, precacheAndRoute } from 'workbox-precaching';
import { clientsClaim } from 'workbox-core';
import { registerRoute } from 'workbox-routing';
import { CacheFirst } from 'workbox-strategies';
import { ExpirationPlugin } from 'workbox-expiration';
import { CacheableResponsePlugin } from 'workbox-cacheable-response';

interface SwExtendableEvent extends Event {
  waitUntil(promise: Promise<unknown>): void;
}

interface SwPushEvent extends SwExtendableEvent {
  data?: {
    json(): any;
    text(): string;
  } | null;
}

interface SwWindowClient {
  url: string;
  focus?: () => Promise<SwWindowClient>;
  navigate?: (url: string) => Promise<SwWindowClient | null>;
}

interface SwNotificationClickEvent extends SwExtendableEvent {
  notification: {
    close(): void;
    data?: { url?: string } | null;
  };
}

interface SwGlobalScope {
  __WB_MANIFEST: Array<{ url: string; revision: string | null }>;
  location: Location;
  skipWaiting(): Promise<void>;
  registration: {
    showNotification(
      title: string,
      options?: NotificationOptions & { data?: Record<string, unknown> }
    ): Promise<void>;
  };
  clients: {
    matchAll(options?: {
      type?: 'window' | 'worker' | 'sharedworker' | 'all';
      includeUncontrolled?: boolean;
    }): Promise<SwWindowClient[]>;
    openWindow(url: string): Promise<SwWindowClient | null>;
  };
  addEventListener(type: 'push', listener: (event: SwPushEvent) => void): void;
  addEventListener(
    type: 'notificationclick',
    listener: (event: SwNotificationClickEvent) => void
  ): void;
}

declare const self: SwGlobalScope;

void self.skipWaiting();
clientsClaim();
cleanupOutdatedCaches();
precacheAndRoute(self.__WB_MANIFEST);

registerRoute(
  ({ url }) => url.origin === 'https://fonts.googleapis.com',
  new CacheFirst({
    cacheName: 'google-fonts-cache',
    plugins: [
      new CacheableResponsePlugin({ statuses: [0, 200] }),
      new ExpirationPlugin({ maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 * 365 }),
    ],
  })
);

registerRoute(
  ({ url }) => url.origin === 'https://fonts.gstatic.com',
  new CacheFirst({
    cacheName: 'gstatic-fonts-cache',
    plugins: [
      new CacheableResponsePlugin({ statuses: [0, 200] }),
      new ExpirationPlugin({ maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 * 365 }),
    ],
  })
);

self.addEventListener('push', (event: SwPushEvent) => {
  let payload: {
    title?: string;
    body?: string;
    url?: string;
    icon?: string;
    badge?: string;
    tag?: string;
  } = {};

  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    const rawText = event.data ? event.data.text() : '';
    payload = { body: rawText };
  }

  const title = payload.title || 'Xeenaps Daily Briefing';
  const options: NotificationOptions & { data?: Record<string, unknown> } = {
    body: payload.body || 'You have scheduled research todos or review items today.',
    icon:
      payload.icon ||
      'https://lh3.googleusercontent.com/d/1ZXa5ltVQo_7mnxhA4Iy9e7JMf_IVr1Bx',
    badge:
      payload.badge ||
      'https://lh3.googleusercontent.com/d/1ZpVAXWGLDP2C42Fct0bisloaQLf2095_',
    tag: payload.tag || 'xeenaps-daily-briefing',
    data: { url: payload.url || '/dashboard' },
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event: SwNotificationClickEvent) => {
  event.notification.close();
  const targetUrl = String(event.notification.data?.url || '/dashboard');

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then(async (windowClients) => {
        const origin = self.location.origin;
        const resolvedUrl = targetUrl.startsWith('http')
          ? targetUrl
          : `${origin}${targetUrl.startsWith('/') ? '' : '/'}${targetUrl}`;
        for (const client of windowClients) {
          if (client.url.startsWith(origin)) {
            if (typeof client.navigate === 'function') {
              await client.navigate(resolvedUrl).catch(() => null);
            }
            if (typeof client.focus === 'function') {
              return client.focus();
            }
          }
        }
        return self.clients.openWindow(resolvedUrl);
      })
  );
});
