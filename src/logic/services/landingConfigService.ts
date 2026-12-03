import { BRAND_ASSETS, SPREADSHEET_CONFIG } from '@ui/styles/assets';

export interface LandingConfig {
  exploreMaindiUrl: string;
  addOnStorageUrl: string;
  upgradeUrl: string;
  maindiLogoUrl: string;
  xeenapsLogoUrl: string;
  fetchedAt: number;
}

const LANDING_CONFIG_CACHE_KEY = 'xeenaps_landing_config_v4';
const LANDING_CONFIG_TTL_MS = 5 * 60 * 1000;

const DEFAULT_LANDING_CONFIG: LandingConfig = {
  exploreMaindiUrl: SPREADSHEET_CONFIG.EXPLORE_MAINDI_FALLBACK,
  addOnStorageUrl: SPREADSHEET_CONFIG.ADD_ON_STORAGE_FALLBACK,
  upgradeUrl: SPREADSHEET_CONFIG.UPGRADE_FALLBACK,
  maindiLogoUrl: BRAND_ASSETS.MAINDI_LOGO,
  xeenapsLogoUrl: BRAND_ASSETS.LOGO_FULL,
  fetchedAt: 0,
};

let memoryLandingConfig: LandingConfig | null = null;
let inFlightLandingPromise: Promise<LandingConfig> | null = null;

export const normalizeExternalHttpUrl = (rawUrl: string, fallback: string): string => {
  const cleaned = String(rawUrl || '')
    .replace(/^["']|["']$/g, '')
    .trim();
  if (!cleaned) return fallback;

  const lower = cleaned.toLowerCase();
  if (
    lower.startsWith('javascript:') ||
    lower.startsWith('data:') ||
    lower.startsWith('vbscript:')
  ) {
    return fallback;
  }

  const candidate = /^https?:\/\//i.test(cleaned)
    ? cleaned
    : `https://${cleaned.replace(/^\/+/, '')}`;

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return fallback;
    }
    return parsed.toString();
  } catch {
    return fallback;
  }
};

/**
 * Opens an external http(s) URL in a new browser tab without spawning about:blank.
 * Using a synchronous anchor click keeps the user gesture intact on desktop,
 * mobile Safari/Chrome, and installed standalone PWAs (handing off to default browser).
 */
export const openExternalUrl = (
  rawUrl: string,
  fallback: string = SPREADSHEET_CONFIG.EXPLORE_MAINDI_FALLBACK
): void => {
  const safeUrl = normalizeExternalHttpUrl(rawUrl, fallback);
  if (typeof document === 'undefined') return;
  const anchor = document.createElement('a');
  anchor.href = safeUrl;
  anchor.target = '_blank';
  anchor.rel = 'noopener noreferrer';
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
};

const parseCsvRows = (csvText: string): string[][] => {
  const clean = String(csvText || '').replace(/^\uFEFF/, '');
  const trimmedHead = clean.trimStart().toLowerCase();
  if (trimmedHead.startsWith('<!doctype') || trimmedHead.startsWith('<html')) {
    return [];
  }

  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (ch === '"') {
      if (inQuotes && clean[i + 1] === '"') {
        cell += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      row.push(cell.trim());
      cell = '';
    } else if ((ch === '\n' || ch === '\r') && !inQuotes) {
      if (ch === '\r' && clean[i + 1] === '\n') {
        i++;
      }
      row.push(cell.trim());
      // Keep row positions intact so cell coordinates (C2, C3, C4) always align cleanly
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell.trim());
    rows.push(row);
  }

  return rows;
};

const getCsvCell = (rows: string[][], rowIndex0: number, colIndex0: number): string => {
  return String(rows[rowIndex0]?.[colIndex0] || '').trim();
};

export const getCachedLandingConfig = (): LandingConfig => {
  if (memoryLandingConfig) {
    return memoryLandingConfig;
  }
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(LANDING_CONFIG_CACHE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          memoryLandingConfig = {
            exploreMaindiUrl: normalizeExternalHttpUrl(
              parsed.exploreMaindiUrl,
              DEFAULT_LANDING_CONFIG.exploreMaindiUrl
            ),
            addOnStorageUrl: normalizeExternalHttpUrl(
              parsed.addOnStorageUrl,
              DEFAULT_LANDING_CONFIG.addOnStorageUrl
            ),
            upgradeUrl: normalizeExternalHttpUrl(
              parsed.upgradeUrl,
              DEFAULT_LANDING_CONFIG.upgradeUrl
            ),
            maindiLogoUrl: normalizeExternalHttpUrl(
              parsed.maindiLogoUrl,
              DEFAULT_LANDING_CONFIG.maindiLogoUrl
            ),
            xeenapsLogoUrl: normalizeExternalHttpUrl(
              parsed.xeenapsLogoUrl,
              DEFAULT_LANDING_CONFIG.xeenapsLogoUrl
            ),
            fetchedAt: Number(parsed.fetchedAt) || 0,
          };
          return memoryLandingConfig;
        }
      }
    }
  } catch {
    // Ignore storage error
  }
  return DEFAULT_LANDING_CONFIG;
};

export const fetchLandingConfig = async (forceRefresh = false): Promise<LandingConfig> => {
  const cached = getCachedLandingConfig();
  if (
    !forceRefresh &&
    cached.fetchedAt > 0 &&
    Date.now() - cached.fetchedAt < LANDING_CONFIG_TTL_MS
  ) {
    return cached;
  }

  if (!forceRefresh && inFlightLandingPromise) {
    return inFlightLandingPromise;
  }

  const runFetch = async (): Promise<LandingConfig> => {
    const bust = `_t=${Date.now()}`;
    let exploreMaindiUrl = cached.exploreMaindiUrl;
    let addOnStorageUrl = cached.addOnStorageUrl;
    let upgradeUrl = cached.upgradeUrl;
    let maindiLogoUrl = cached.maindiLogoUrl;
    let xeenapsLogoUrl = cached.xeenapsLogoUrl;

    try {
      const [landingRes, assetRes] = await Promise.allSettled([
        fetch(`${SPREADSHEET_CONFIG.LANDING_CONFIG_CSV}&${bust}`, { cache: 'no-store' }),
        fetch(`${SPREADSHEET_CONFIG.PUBLIC_ASSET_CSV}&${bust}`, { cache: 'no-store' }),
      ]);

      if (landingRes.status === 'fulfilled' && landingRes.value.ok) {
        const csv = await landingRes.value.text();
        const rows = parseCsvRows(csv);
        // Landing!C2 -> row 1, col 2; Landing!C3 -> row 2, col 2; Landing!C4 -> row 3, col 2
        const c2 = getCsvCell(rows, 1, 2);
        const c3 = getCsvCell(rows, 2, 2);
        const c4 = getCsvCell(rows, 3, 2);
        if (c2) {
          exploreMaindiUrl = normalizeExternalHttpUrl(
            c2,
            DEFAULT_LANDING_CONFIG.exploreMaindiUrl
          );
        }
        if (c3) {
          addOnStorageUrl = normalizeExternalHttpUrl(
            c3,
            DEFAULT_LANDING_CONFIG.addOnStorageUrl
          );
        }
        if (c4) {
          upgradeUrl = normalizeExternalHttpUrl(
            c4,
            DEFAULT_LANDING_CONFIG.upgradeUrl
          );
        }
      }

      if (assetRes.status === 'fulfilled' && assetRes.value.ok) {
        const csv = await assetRes.value.text();
        const rows = parseCsvRows(csv);
        // Public Asset!B2 -> row 1, col 1; Public Asset!B3 -> row 2, col 1
        const b2 = getCsvCell(rows, 1, 1);
        const b3 = getCsvCell(rows, 2, 1);
        if (b2) {
          maindiLogoUrl = normalizeExternalHttpUrl(b2, DEFAULT_LANDING_CONFIG.maindiLogoUrl);
        }
        if (b3) {
          xeenapsLogoUrl = normalizeExternalHttpUrl(b3, DEFAULT_LANDING_CONFIG.xeenapsLogoUrl);
        }
      }
    } catch {
      // Fallback safely to cached/defaults
    }

    const updated: LandingConfig = {
      exploreMaindiUrl,
      addOnStorageUrl,
      upgradeUrl,
      maindiLogoUrl,
      xeenapsLogoUrl,
      fetchedAt: Date.now(),
    };
    memoryLandingConfig = updated;
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(LANDING_CONFIG_CACHE_KEY, JSON.stringify(updated));
      }
    } catch {
      // Ignore storage errors
    }
    return updated;
  };

  inFlightLandingPromise = runFetch().finally(() => {
    inFlightLandingPromise = null;
  });

  return inFlightLandingPromise;
};
