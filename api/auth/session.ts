import {
  applyAuthenticatedCors,
  clearSessionCookie,
  DEV_SESSION_TTL_SECONDS,
  getSessionClaims,
  getSupabaseServerCredentials,
  hashPasswordScrypt,
  setSessionCookie,
  signSessionToken,
  supabaseRestRequest,
  timingSafeStringEqual,
  USER_SESSION_TTL_SECONDS,
  verifyPasswordScrypt,
} from '../_utils/serverSecurity';

const DEFAULT_SECRET_SPREADSHEET_ID = '1bIpHPS7WxBDTmW1ZWhPNNrz5NJwoxHi1kRDdmQDcVvA';
const DEV_CODE_CACHE_TTL_MS = 60_000;
let cachedDevCode: { value: string; fetchedAt: number } | null = null;

function extractFirstCsvCell(csvText: string): string {
  const clean = String(csvText || '').replace(/^\uFEFF/, '');
  const trimmedHead = clean.trimStart().toLowerCase();
  if (trimmedHead.startsWith('<!doctype') || trimmedHead.startsWith('<html')) {
    return '';
  }

  const firstLine = clean.split(/\r?\n/)[0] || '';
  if (!firstLine) return '';

  if (firstLine.startsWith('"')) {
    let i = 1;
    let out = '';
    while (i < firstLine.length) {
      const ch = firstLine[i];
      if (ch === '"') {
        if (firstLine[i + 1] === '"') {
          out += '"';
          i += 2;
          continue;
        }
        break;
      }
      out += ch;
      i++;
    }
    return out.trim();
  }

  return firstLine.split(',')[0].trim();
}

async function fetchDeveloperCodeFromSecretSheet(forceFresh = false): Promise<string> {
  const now = Date.now();
  if (!forceFresh && cachedDevCode && now - cachedDevCode.fetchedAt < DEV_CODE_CACHE_TTL_MS) {
    return cachedDevCode.value;
  }

  const sheetId =
    String(process.env.DEV_SECRET_SPREADSHEET_ID || '').trim() ||
    DEFAULT_SECRET_SPREADSHEET_ID;
  const csvEndpoint = `https://docs.google.com/spreadsheets/d/${encodeURIComponent(
    sheetId
  )}/export?format=csv&gid=0&_t=${now}`;

  try {
    const response = await fetch(csvEndpoint, {
      method: 'GET',
      headers: { Accept: 'text/csv,text/plain;q=0.9,*/*;q=0.8' },
      signal: AbortSignal.timeout(8000),
    });

    if (!response.ok) {
      return cachedDevCode?.value || '';
    }

    const csvText = await response.text();
    const cellA1 = extractFirstCsvCell(csvText);
    if (cellA1) {
      cachedDevCode = { value: cellA1, fetchedAt: now };
      return cellA1;
    }
    return '';
  } catch {
    return cachedDevCode?.value || '';
  }
}

async function verifyDeveloperCodeServerSide(candidate: string): Promise<boolean> {
  const input = String(candidate || '').trim();
  if (!input) return false;

  let expected = await fetchDeveloperCodeFromSecretSheet(false);
  if (expected && timingSafeStringEqual(input, expected)) {
    return true;
  }

  // Re-fetch fresh once in case the spreadsheet code was recently rotated
  expected = await fetchDeveloperCodeFromSecretSheet(true);
  if (expected && timingSafeStringEqual(input, expected)) {
    return true;
  }

  return false;
}

type AccessMode = 'basic' | 'plus' | 'pro';

interface StorageThresholdConfig {
  redMaxRemainingPct: number;
  yellowMaxRemainingPct: number;
}

const DEFAULT_STORAGE_THRESHOLDS: StorageThresholdConfig = {
  redMaxRemainingPct: 10,
  yellowMaxRemainingPct: 30,
};

function normalizeAccessMode(value?: unknown): AccessMode {
  const cleaned = String(value || '')
    .trim()
    .toLowerCase();
  if (cleaned === 'basic' || cleaned === 'plus' || cleaned === 'pro') {
    return cleaned;
  }
  return 'pro';
}

function normalizeStorageThresholds(
  redRaw?: unknown,
  yellowRaw?: unknown
): StorageThresholdConfig {
  const rParsed = Number(redRaw);
  const yParsed = Number(yellowRaw);
  const red = Number.isFinite(rParsed)
    ? Math.min(80, Math.max(1, Math.round(rParsed * 10) / 10))
    : DEFAULT_STORAGE_THRESHOLDS.redMaxRemainingPct;
  const minYellow = Math.min(95, Math.round((red + 1) * 10) / 10);
  const yellow = Number.isFinite(yParsed)
    ? Math.min(95, Math.max(minYellow, Math.round(yParsed * 10) / 10))
    : Math.max(minYellow, DEFAULT_STORAGE_THRESHOLDS.yellowMaxRemainingPct);
  return {
    redMaxRemainingPct: red,
    yellowMaxRemainingPct: yellow,
  };
}

interface AccessRowState {
  exists: boolean;
  hasDbPassword: boolean;
  isCustomPassword: boolean;
  passwordHash: string;
  legacyPlaintext: string;
  accessMode: AccessMode;
  storageThresholds: StorageThresholdConfig;
}

async function fetchUserAccessRow(): Promise<AccessRowState> {
  const { url, key } = getSupabaseServerCredentials();
  if (!url || !key) {
    return {
      exists: false,
      hasDbPassword: false,
      isCustomPassword: false,
      passwordHash: '',
      legacyPlaintext: '',
      accessMode: 'pro',
      storageThresholds: { ...DEFAULT_STORAGE_THRESHOLDS },
    };
  }

  let res = await supabaseRestRequest(
    'access?uuid=eq.admin-01&select=password,password_hash,is_custom_password,access_mode,storage_red_pct,storage_yellow_pct&limit=1'
  ).catch(() => null);

  if (!res?.ok && res?.status === 400) {
    // Graceful fallback if newly added threshold columns have not been synced yet
    res = await supabaseRestRequest(
      'access?uuid=eq.admin-01&select=password,password_hash,is_custom_password,access_mode&limit=1'
    ).catch(() => null);
  }

  if (!res?.ok && res?.status === 400) {
    // Graceful fallback if access_mode column has not been synced yet
    res = await supabaseRestRequest(
      'access?uuid=eq.admin-01&select=password,password_hash,is_custom_password&limit=1'
    ).catch(() => null);
  }

  const row = res?.ok && Array.isArray(res.data) && res.data.length > 0 ? res.data[0] : null;
  if (!row) {
    return {
      exists: false,
      hasDbPassword: false,
      isCustomPassword: false,
      passwordHash: '',
      legacyPlaintext: '',
      accessMode: 'pro',
      storageThresholds: { ...DEFAULT_STORAGE_THRESHOLDS },
    };
  }

  const passwordHash = String(row.password_hash || '').trim();
  const legacyPlaintext = String(row.password || '').trim();
  const hasDbPassword = Boolean(passwordHash || legacyPlaintext);

  return {
    exists: true,
    hasDbPassword,
    isCustomPassword: Boolean(row.is_custom_password || hasDbPassword),
    passwordHash,
    legacyPlaintext,
    accessMode: normalizeAccessMode(row.access_mode),
    storageThresholds: normalizeStorageThresholds(row.storage_red_pct, row.storage_yellow_pct),
  };
}

async function saveAccessMode(mode: AccessMode): Promise<{ ok: boolean; errorText?: string }> {
  const { url, key } = getSupabaseServerCredentials();
  if (!url || !key) {
    return { ok: false, errorText: 'Database is not configured on the server.' };
  }

  const nowIso = new Date().toISOString();
  const existingRes = await supabaseRestRequest('access?uuid=eq.admin-01&select=uuid&limit=1').catch(
    () => null
  );
  const rowExists =
    Boolean(existingRes?.ok) && Array.isArray(existingRes?.data) && existingRes.data.length > 0;

  const res = rowExists
    ? await supabaseRestRequest('access?uuid=eq.admin-01', {
        method: 'PATCH',
        headers: { Prefer: 'return=minimal' },
        body: {
          access_mode: mode,
          updated_at: nowIso,
        },
      })
    : await supabaseRestRequest('access?on_conflict=uuid', {
        method: 'POST',
        headers: {
          Prefer: 'resolution=merge-duplicates,return=minimal',
        },
        body: {
          uuid: 'admin-01',
          is_custom_password: false,
          access_mode: mode,
          updated_at: nowIso,
        },
      });

  if (!res.ok) {
    const errText = String(res.errorText || '');
    if (errText.includes('access_mode') || res.status === 400) {
      return {
        ok: false,
        errorText:
          'Kolom access_mode belum tersedia di Supabase. Jalankan Database Sync di menu Settings terlebih dahulu.',
      };
    }
    return { ok: false, errorText: errText || 'Failed to save access mode.' };
  }
  return { ok: true };
}

async function saveStorageThresholds(
  thresholds: StorageThresholdConfig
): Promise<{ ok: boolean; errorText?: string }> {
  const { url, key } = getSupabaseServerCredentials();
  if (!url || !key) {
    return { ok: false, errorText: 'Database is not configured on the server.' };
  }

  const nowIso = new Date().toISOString();
  const existingRes = await supabaseRestRequest('access?uuid=eq.admin-01&select=uuid&limit=1').catch(
    () => null
  );
  const rowExists =
    Boolean(existingRes?.ok) && Array.isArray(existingRes?.data) && existingRes.data.length > 0;

  const res = rowExists
    ? await supabaseRestRequest('access?uuid=eq.admin-01', {
        method: 'PATCH',
        headers: { Prefer: 'return=minimal' },
        body: {
          storage_red_pct: thresholds.redMaxRemainingPct,
          storage_yellow_pct: thresholds.yellowMaxRemainingPct,
          updated_at: nowIso,
        },
      })
    : await supabaseRestRequest('access?on_conflict=uuid', {
        method: 'POST',
        headers: {
          Prefer: 'resolution=merge-duplicates,return=minimal',
        },
        body: {
          uuid: 'admin-01',
          is_custom_password: false,
          access_mode: 'pro',
          storage_red_pct: thresholds.redMaxRemainingPct,
          storage_yellow_pct: thresholds.yellowMaxRemainingPct,
          updated_at: nowIso,
        },
      });

  if (!res.ok) {
    const errText = String(res.errorText || '');
    if (
      errText.includes('storage_red_pct') ||
      errText.includes('storage_yellow_pct') ||
      res.status === 400
    ) {
      return {
        ok: false,
        errorText:
          'Kolom kriteria storage belum tersedia di Supabase. Jalankan Database Sync di menu Settings terlebih dahulu.',
      };
    }
    return { ok: false, errorText: errText || 'Failed to save storage thresholds.' };
  }
  return { ok: true };
}

async function saveHashedUserPassword(newPassword: string): Promise<{ ok: boolean; errorText?: string }> {
  const { url, key } = getSupabaseServerCredentials();
  if (!url || !key) {
    return { ok: false, errorText: 'Database is not configured on the server.' };
  }

  const passwordHash = hashPasswordScrypt(newPassword);
  const nowIso = new Date().toISOString();

  const res = await supabaseRestRequest('access?on_conflict=uuid', {
    method: 'POST',
    headers: {
      Prefer: 'resolution=merge-duplicates,return=minimal',
    },
    body: {
      uuid: 'admin-01',
      password: null,
      password_hash: passwordHash,
      is_custom_password: true,
      updated_at: nowIso,
    },
  });

  if (!res.ok) {
    return { ok: false, errorText: res.errorText || 'Failed to update password record.' };
  }
  return { ok: true };
}

async function clearCustomUserPasswordToEnvDefault(): Promise<{ ok: boolean; errorText?: string }> {
  const { url, key } = getSupabaseServerCredentials();
  if (!url || !key) {
    return { ok: false, errorText: 'Database is not configured on the server.' };
  }

  const nowIso = new Date().toISOString();
  const res = await supabaseRestRequest('access?on_conflict=uuid', {
    method: 'POST',
    headers: {
      Prefer: 'resolution=merge-duplicates,return=minimal',
    },
    body: {
      uuid: 'admin-01',
      password: null,
      password_hash: null,
      is_custom_password: false,
      updated_at: nowIso,
    },
  });

  if (!res.ok) {
    return { ok: false, errorText: res.errorText || 'Failed to clear custom password.' };
  }
  return { ok: true };
}

async function verifyUserPasscodeServerSide(password: string): Promise<boolean> {
  const input = String(password || '');
  if (!input) return false;

  const accessRow = await fetchUserAccessRow();

  // Tier 3: Custom or developer-reset password in DB overrides .env default completely
  if (accessRow.hasDbPassword) {
    if (accessRow.passwordHash) {
      return verifyPasswordScrypt(input, accessRow.passwordHash);
    }
    if (accessRow.legacyPlaintext) {
      const matched = timingSafeStringEqual(input, accessRow.legacyPlaintext);
      if (matched) {
        // Opportunistically upgrade legacy plaintext row to salted scrypt hash
        void saveHashedUserPassword(input).catch(() => {});
      }
      return matched;
    }
    return false;
  }

  // Tier 2: Default passcode from .env (active only when DB custom password is empty/unset)
  const envPasscode = String(process.env.APP_ACCESS_PASSCODE || '').trim();
  if (!envPasscode) {
    return false;
  }
  return timingSafeStringEqual(input, envPasscode);
}

export default async function handler(req: any, res: any) {
  if (!applyAuthenticatedCors(req, res, 'GET, POST, DELETE, OPTIONS')) return;

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  if (req.method === 'GET') {
    const claims = getSessionClaims(req);
    const action = String(req.query?.action || '').trim();

    if (action === 'password_status') {
      if (!claims) {
        return res.status(401).json({ status: 'error', message: 'Authentication required.' });
      }
      const accessRow = await fetchUserAccessRow();
      return res.status(200).json({
        status: 'success',
        hasCustomPassword: accessRow.hasDbPassword,
        isUsingEnvDefault: !accessRow.hasDbPassword,
        envConfigured: Boolean(String(process.env.APP_ACCESS_PASSCODE || '').trim()),
        accessMode: accessRow.accessMode,
        storageThresholds: accessRow.storageThresholds,
      });
    }

    const accessRow = await fetchUserAccessRow();

    return res.status(200).json({
      status: 'success',
      authenticated: Boolean(claims),
      role: claims?.role ?? null,
      devUnlocked: Boolean(claims?.devUnlocked),
      devExpiresAt: claims?.devExp ? claims.devExp * 1000 : null,
      accessMode: accessRow.accessMode,
      storageThresholds: accessRow.storageThresholds,
    });
  }

  if (req.method === 'DELETE' || (req.method === 'POST' && req.query?.action === 'logout')) {
    clearSessionCookie(res, req);
    return res.status(200).json({
      status: 'success',
      authenticated: false,
      role: null,
      devUnlocked: false,
      devExpiresAt: null,
    });
  }

  if (req.method === 'POST') {
    const action = String(req.body?.action || req.query?.action || 'login').trim();

    if (action === 'unlock_dev') {
      const claims = getSessionClaims(req);
      if (!claims) {
        return res.status(401).json({
          status: 'error',
          message: 'Please sign in first.',
        });
      }

      const code = String(req.body?.code || req.body?.password || '').trim();
      if (!code) {
        return res.status(400).json({
          status: 'error',
          message: 'Developer access code is required.',
        });
      }

      const isDevValid = await verifyDeveloperCodeServerSide(code);
      if (!isDevValid) {
        return res.status(401).json({
          status: 'error',
          message: 'Invalid developer access code.',
        });
      }

      const nowSec = Math.floor(Date.now() / 1000);
      const devExp = nowSec + DEV_SESSION_TTL_SECONDS;
      const upgradedToken = signSessionToken({
        sub: claims.sub,
        role: claims.role,
        devUnlocked: true,
        ttlSeconds:
          claims.role === 'developer' ? DEV_SESSION_TTL_SECONDS : USER_SESSION_TTL_SECONDS,
        devExp,
      });

      setSessionCookie(
        res,
        req,
        upgradedToken,
        claims.role === 'developer' ? DEV_SESSION_TTL_SECONDS : USER_SESSION_TTL_SECONDS
      );

      const accessRow = await fetchUserAccessRow();

      return res.status(200).json({
        status: 'success',
        authenticated: true,
        role: claims.role,
        devUnlocked: true,
        devExpiresAt: devExp * 1000,
        accessMode: accessRow.accessMode,
        storageThresholds: accessRow.storageThresholds,
        token: upgradedToken,
      });
    }

    if (action === 'set_access_mode') {
      const claims = getSessionClaims(req);
      if (!claims || !claims.devUnlocked) {
        return res.status(403).json({
          status: 'error',
          message: 'Developer access is required to change access mode.',
        });
      }

      const rawMode = String(req.body?.accessMode || '')
        .trim()
        .toLowerCase();
      if (rawMode !== 'basic' && rawMode !== 'plus' && rawMode !== 'pro') {
        return res.status(400).json({
          status: 'error',
          message: 'Invalid access mode. Must be basic, plus, or pro.',
        });
      }

      const saved = await saveAccessMode(rawMode);
      if (!saved.ok) {
        return res.status(500).json({
          status: 'error',
          message: saved.errorText || 'Failed to save access mode.',
        });
      }

      return res.status(200).json({
        status: 'success',
        accessMode: rawMode,
        message: `Access mode updated to ${rawMode.toUpperCase()}.`,
      });
    }

    if (action === 'set_storage_thresholds') {
      const claims = getSessionClaims(req);
      if (!claims || !claims.devUnlocked) {
        return res.status(403).json({
          status: 'error',
          message: 'Developer access is required to change storage indicator criteria.',
        });
      }

      const rawRed = Number(req.body?.redMaxRemainingPct);
      const rawYellow = Number(req.body?.yellowMaxRemainingPct);

      if (
        !Number.isFinite(rawRed) ||
        !Number.isFinite(rawYellow) ||
        rawRed < 1 ||
        rawRed > 80 ||
        rawYellow <= rawRed ||
        rawYellow > 95
      ) {
        return res.status(400).json({
          status: 'error',
          message:
            'Kriteria tidak valid: batas merah harus 1–80% dan batas kuning harus lebih besar dari merah (maksimal 95%).',
        });
      }

      const normalized = normalizeStorageThresholds(rawRed, rawYellow);
      const saved = await saveStorageThresholds(normalized);
      if (!saved.ok) {
        return res.status(500).json({
          status: 'error',
          message: saved.errorText || 'Failed to save storage thresholds.',
        });
      }

      return res.status(200).json({
        status: 'success',
        storageThresholds: normalized,
        message: 'Kriteria indikator warna storage berhasil disimpan.',
      });
    }

    if (action === 'change_user_password') {
      const claims = getSessionClaims(req);
      if (!claims) {
        return res.status(401).json({
          status: 'error',
          message: 'Authentication required.',
        });
      }

      const oldPassword = String(req.body?.oldPassword || '');
      const newPassword = String(req.body?.newPassword || '');

      if (!oldPassword || !newPassword) {
        return res.status(400).json({
          status: 'error',
          message: 'Current password and new password are required.',
        });
      }

      if (newPassword.trim().length < 4) {
        return res.status(400).json({
          status: 'error',
          message: 'New password must be at least 4 characters.',
        });
      }

      const oldMatches = await verifyUserPasscodeServerSide(oldPassword);
      if (!oldMatches) {
        return res.status(401).json({
          status: 'error',
          message: 'Current password is incorrect.',
        });
      }

      const saved = await saveHashedUserPassword(newPassword);
      if (!saved.ok) {
        return res.status(500).json({
          status: 'error',
          message: saved.errorText || 'Failed to update password.',
        });
      }

      return res.status(200).json({
        status: 'success',
        message: 'Password updated successfully.',
      });
    }

    if (action === 'dev_reset_user_password') {
      const claims = getSessionClaims(req);
      if (!claims || !claims.devUnlocked) {
        return res.status(403).json({
          status: 'error',
          message: 'Developer access is required to reset user password.',
        });
      }

      const resetToEnvDefault = Boolean(req.body?.resetToEnvDefault);
      if (resetToEnvDefault) {
        const cleared = await clearCustomUserPasswordToEnvDefault();
        if (!cleared.ok) {
          return res.status(500).json({
            status: 'error',
            message: cleared.errorText || 'Failed to reset to default passcode.',
          });
        }
        return res.status(200).json({
          status: 'success',
          message: 'User custom password cleared. Default access key is now active again.',
        });
      }

      const newPassword = String(req.body?.newPassword || '');
      if (!newPassword || newPassword.trim().length < 4) {
        return res.status(400).json({
          status: 'error',
          message: 'Replacement password must be at least 4 characters.',
        });
      }

      const saved = await saveHashedUserPassword(newPassword);
      if (!saved.ok) {
        return res.status(500).json({
          status: 'error',
          message: saved.errorText || 'Failed to reset user password.',
        });
      }

      return res.status(200).json({
        status: 'success',
        message: 'User access password has been reset securely.',
      });
    }

    // Default: login action (Tier 1 Developer -> Tier 3 Custom DB Hash -> Tier 2 .env Default)
    const password = String(req.body?.password || '');
    if (!password) {
      return res.status(400).json({
        status: 'error',
        authenticated: false,
        message: 'Password is required.',
      });
    }

    const isDeveloperLogin = await verifyDeveloperCodeServerSide(password);
    if (isDeveloperLogin) {
      const accessRow = await fetchUserAccessRow();
      const nowSec = Math.floor(Date.now() / 1000);
      const devExp = nowSec + DEV_SESSION_TTL_SECONDS;
      const token = signSessionToken({
        sub: 'admin-01',
        role: 'developer',
        devUnlocked: true,
        ttlSeconds: DEV_SESSION_TTL_SECONDS,
        devExp,
      });
      setSessionCookie(res, req, token, DEV_SESSION_TTL_SECONDS);
      return res.status(200).json({
        status: 'success',
        authenticated: true,
        role: 'developer',
        devUnlocked: true,
        devExpiresAt: devExp * 1000,
        accessMode: accessRow.accessMode,
        storageThresholds: accessRow.storageThresholds,
        token,
      });
    }

    const isUserValid = await verifyUserPasscodeServerSide(password);
    if (isUserValid) {
      const accessRow = await fetchUserAccessRow();
      const token = signSessionToken({
        sub: 'admin-01',
        role: 'user',
        devUnlocked: false,
        ttlSeconds: USER_SESSION_TTL_SECONDS,
      });
      setSessionCookie(res, req, token, USER_SESSION_TTL_SECONDS);
      return res.status(200).json({
        status: 'success',
        authenticated: true,
        role: 'user',
        devUnlocked: false,
        devExpiresAt: null,
        accessMode: accessRow.accessMode,
        storageThresholds: accessRow.storageThresholds,
        token,
      });
    }

    return res.status(401).json({
      status: 'error',
      authenticated: false,
      message: 'Incorrect password.',
    });
  }

  return res.status(405).json({ status: 'error', message: 'Method Not Allowed' });
}
