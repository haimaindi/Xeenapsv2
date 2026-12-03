import React from 'react';

const RELOAD_STORAGE_KEY = 'xeenaps_lazy_chunk_reload_at';
const RELOAD_COOLDOWN_MS = 15000;

const isDynamicImportError = (error: unknown): boolean => {
  const msg = String((error as any)?.message || error || '').toLowerCase();
  return (
    msg.includes('failed to fetch dynamically imported module') ||
    msg.includes('importing a module script failed') ||
    msg.includes('error loading dynamically imported module') ||
    msg.includes('loading chunk') ||
    msg.includes('loading css chunk') ||
    msg.includes('outdated optimize dep')
  );
};

export function lazyWithRetry<T extends React.ComponentType<any>>(
  importer: () => Promise<{ default: T }>
): React.LazyExoticComponent<T> {
  return React.lazy(async () => {
    try {
      const mod = await importer();
      try {
        sessionStorage.removeItem(RELOAD_STORAGE_KEY);
      } catch {}
      return mod;
    } catch (firstError) {
      if (!isDynamicImportError(firstError)) {
        throw firstError;
      }

      // Brief retry in case Vite dev server or proxy is warming up
      await new Promise((resolve) => window.setTimeout(resolve, 350));

      try {
        const retryMod = await importer();
        try {
          sessionStorage.removeItem(RELOAD_STORAGE_KEY);
        } catch {}
        return retryMod;
      } catch (secondError) {
        if (typeof window !== 'undefined' && isDynamicImportError(secondError)) {
          try {
            const lastReloadRaw = sessionStorage.getItem(RELOAD_STORAGE_KEY);
            const lastReloadAt = lastReloadRaw ? Number(lastReloadRaw) : 0;
            const now = Date.now();
            if (!lastReloadAt || now - lastReloadAt > RELOAD_COOLDOWN_MS) {
              sessionStorage.setItem(RELOAD_STORAGE_KEY, String(now));
              window.location.reload();
              return new Promise<{ default: T }>(() => {});
            }
          } catch {}
        }
        throw secondError;
      }
    }
  });
}
