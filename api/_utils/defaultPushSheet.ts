export const DEFAULT_PUSH_SHEET_CSV_URL =
  'https://docs.google.com/spreadsheets/d/1wq4XAsNfGQrLKUYtwJfsK9mNyCCm5LAu3QWkBF1z-rI/export?format=csv&gid=0';

const FALLBACK_DIGIT_MESSAGES: Record<string, string> = {
  '0': 'Jangan lupa buka xeenaps',
  '1': 'Hai, sudah buka koleksimu hari ini',
  '2': 'Yuk, lihat koleksimu minggu kemarin',
  '3': 'Ikut seminar? Jangan lupa dicatet ya',
  '4': 'Jangan lupa buka xeenaps',
  '5': 'Hai, sudah buka koleksimu hari ini',
  '6': 'Yuk, lihat koleksimu minggu kemarin',
  '7': 'Ikut seminar? Jangan lupa dicatet ya',
  '8': 'Jangan lupa buka xeenaps',
  '9': 'Hai, sudah buka koleksimu hari ini',
};

export interface LocalClockParts {
  dateStr: string;
  dayLastDigit: string;
  hour: number;
  minute: number;
}

export function getLocalClockParts(timeZone: string): LocalClockParts {
  const safeTz = timeZone || 'Asia/Jakarta';
  try {
    const fmt = new Intl.DateTimeFormat('en-CA', {
      timeZone: safeTz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
    const parts = fmt.formatToParts(new Date());
    const map: Record<string, string> = {};
    for (const p of parts) {
      map[p.type] = p.value;
    }
    const rawHour = Number(map.hour ?? 0);
    const minute = Number(map.minute ?? 0);
    const dayStr = String(map.day || '01').padStart(2, '0');
    return {
      dateStr: `${map.year}-${map.month}-${dayStr}`,
      dayLastDigit: dayStr.slice(-1),
      hour: rawHour === 24 ? 0 : rawHour,
      minute,
    };
  } catch {
    const now = new Date();
    const dateStr = now.toISOString().slice(0, 10);
    return {
      dateStr,
      dayLastDigit: dateStr.slice(8, 10).slice(-1),
      hour: now.getUTCHours(),
      minute: now.getUTCMinutes(),
    };
  }
}

export function parseCsvMatrix(csvText: string): string[][] {
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentCell = '';
  let inQuotes = false;

  for (let i = 0; i < csvText.length; i++) {
    const ch = csvText[i];
    const next = csvText[i + 1];

    if (ch === '"') {
      if (inQuotes && next === '"') {
        currentCell += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      currentRow.push(currentCell.trim());
      currentCell = '';
    } else if ((ch === '\n' || ch === '\r') && !inQuotes) {
      if (ch === '\r' && next === '\n') {
        i++;
      }
      currentRow.push(currentCell.trim());
      if (currentRow.some((cell) => cell.length > 0)) {
        rows.push(currentRow);
      }
      currentRow = [];
      currentCell = '';
    } else {
      currentCell += ch;
    }
  }

  currentRow.push(currentCell.trim());
  if (currentRow.some((cell) => cell.length > 0)) {
    rows.push(currentRow);
  }

  return rows;
}

function normalizeHeaderKey(header: string): string {
  return String(header || '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

export async function fetchDefaultDailyPushMap(): Promise<Record<string, string>> {
  const merged: Record<string, string> = { ...FALLBACK_DIGIT_MESSAGES };
  try {
    const separator = DEFAULT_PUSH_SHEET_CSV_URL.includes('?') ? '&' : '?';
    const url = `${DEFAULT_PUSH_SHEET_CSV_URL}${separator}_t=${Date.now()}`;
    const res = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'text/csv,text/plain;q=0.9,*/*;q=0.8' },
      cache: 'no-store',
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return merged;

    const text = await res.text();
    const trimmed = (text || '').trim().toLowerCase();
    if (!trimmed || trimmed.startsWith('<!doctype html') || trimmed.includes('<html')) {
      return merged;
    }

    const matrix = parseCsvMatrix(text);
    if (matrix.length < 2) return merged;

    const headers = matrix[0].map(normalizeHeaderKey);
    const idxDigit = Math.max(
      0,
      headers.findIndex((h) => ['angkatanggal', 'tanggal', 'angka', 'digit'].includes(h))
    );
    const matchedMsgIdx = headers.findIndex((h) =>
      ['pesan', 'message', 'notif', 'toast'].includes(h)
    );
    const idxMsg = matchedMsgIdx !== -1 ? matchedMsgIdx : 1;

    for (let i = 1; i < matrix.length; i++) {
      const row = matrix[i];
      const rawDigit = String(row[idxDigit] ?? '').trim();
      const rawMsg = String(row[idxMsg] ?? '').trim();
      if (!rawDigit || !rawMsg) continue;
      const digit = rawDigit.slice(-1);
      if (/^[0-9]$/.test(digit)) {
        merged[digit] = rawMsg;
      }
    }
  } catch (err: any) {
    console.warn('[defaultPushSheet] Sheet fetch fallback used:', err?.message);
  }
  return merged;
}

export function resolveDailyMessageForDate(
  dateStr: string,
  digitMap: Record<string, string>
): { digit: string; message: string } {
  const daySegment = String(dateStr || '').slice(8, 10);
  const digit = /^[0-9]$/.test(daySegment.slice(-1)) ? daySegment.slice(-1) : '0';
  const message =
    digitMap[digit] ||
    FALLBACK_DIGIT_MESSAGES[digit] ||
    'Jangan lupa buka xeenaps';
  return { digit, message };
}

const PREF_MARKER = '||xp:';

export function stripPrefMarkerFromUserAgent(rawUa: string): string {
  const str = String(rawUa || '');
  const idx = str.indexOf(PREF_MARKER);
  return idx >= 0 ? str.slice(0, idx).trim() : str.trim();
}

export function encodeUserAgentWithPrefs(
  rawUa: string,
  minute: number,
  dummyMode: boolean
): string {
  const base = stripPrefMarkerFromUserAgent(rawUa).slice(0, 150);
  const payload = JSON.stringify({
    m: Math.min(59, Math.max(0, Math.floor(Number(minute) || 0))),
    d: Boolean(dummyMode),
  });
  return `${base}${PREF_MARKER}${payload}`;
}

export function decodePrefsFromRow(row: any): {
  preferredMinute: number;
  dummyMode: boolean;
} {
  let encodedM: number | null = null;
  let encodedD: boolean | null = null;

  const ua = String(row?.user_agent || '');
  const idx = ua.indexOf(PREF_MARKER);
  if (idx >= 0) {
    try {
      const parsed = JSON.parse(ua.slice(idx + PREF_MARKER.length));
      if (typeof parsed?.m === 'number' && Number.isFinite(parsed.m)) {
        encodedM = Math.min(59, Math.max(0, Math.floor(parsed.m)));
      }
      if (typeof parsed?.d === 'boolean') {
        encodedD = parsed.d;
      }
    } catch {
      // ignore malformed suffix
    }
  }

  const preferredMinute =
    typeof row?.preferred_minute === 'number' && Number.isFinite(row.preferred_minute)
      ? Math.min(59, Math.max(0, Math.floor(row.preferred_minute)))
      : encodedM ?? 0;

  const dummyMode =
    typeof row?.dummy_mode === 'boolean' ? row.dummy_mode : encodedD ?? false;

  return { preferredMinute, dummyMode };
}
