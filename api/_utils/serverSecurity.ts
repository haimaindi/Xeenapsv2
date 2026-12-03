import crypto from 'crypto';

const EPHEMERAL_FALLBACK_SECRET = crypto.randomBytes(32).toString('hex');
const SESSION_COOKIE_NAME = 'xeenaps_session';
export const USER_SESSION_TTL_SECONDS = 60 * 60 * 24 * 30; // 30 days
export const DEV_SESSION_TTL_SECONDS = 60 * 60 * 2; // 2 hours (auto-locks developer mode)

export type SessionRole = 'user' | 'developer';

export interface SessionClaims {
  sub: string;
  role: SessionRole;
  devUnlocked: boolean;
  iat: number;
  exp: number;
  devExp?: number;
  nonce?: string;
}

function getSigningSecret(): string {
  const secret =
    process.env.APP_SESSION_SECRET ||
    process.env.DB_ENCRYPTION_KEY ||
    process.env.TIGRIS_STORAGE_SECRET_ACCESS_KEY ||
    '';
  return secret.trim() || EPHEMERAL_FALLBACK_SECRET;
}

function getEncryptionKeyBytes(): Buffer {
  const secret =
    process.env.DB_ENCRYPTION_KEY ||
    process.env.APP_SESSION_SECRET ||
    process.env.TIGRIS_STORAGE_SECRET_ACCESS_KEY ||
    EPHEMERAL_FALLBACK_SECRET;
  return crypto.createHash('sha256').update(secret).digest();
}

export function hashPasswordScrypt(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

export function verifyPasswordScrypt(password: string, storedHash: string): boolean {
  if (!password || !storedHash || !storedHash.startsWith('scrypt:')) return false;
  const parts = storedHash.split(':');
  if (parts.length !== 3) return false;
  const [, salt, hashHex] = parts;
  if (!salt || !hashHex) return false;

  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(hashHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function timingSafeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function encryptSecret(plaintext: string): {
  encrypted: string;
  iv: string;
  authTag: string;
} {
  const iv = crypto.randomBytes(12);
  const key = getEncryptionKeyBytes();
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encBuf = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return {
    encrypted: encBuf.toString('base64'),
    iv: iv.toString('base64'),
    authTag: authTag.toString('base64'),
  };
}

export function decryptSecret(encrypted: string, ivB64: string, authTagB64: string): string {
  if (!encrypted || !ivB64 || !authTagB64) return '';
  try {
    const key = getEncryptionKeyBytes();
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      key,
      Buffer.from(ivB64, 'base64')
    );
    decipher.setAuthTag(Buffer.from(authTagB64, 'base64'));
    const decBuf = Buffer.concat([
      decipher.update(Buffer.from(encrypted, 'base64')),
      decipher.final(),
    ]);
    return decBuf.toString('utf8');
  } catch {
    return '';
  }
}

export function maskPostgresUri(rawUri: string): string {
  const trimmed = rawUri.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    const dbName = parsed.pathname.replace(/^\//, '') || 'postgres';
    return `${parsed.hostname}/${dbName}`;
  } catch {
    return 'Configured PostgreSQL URI';
  }
}

export function signSessionToken(
  options:
    | string
    | {
        sub?: string;
        role?: SessionRole;
        devUnlocked?: boolean;
        ttlSeconds?: number;
        devExp?: number;
      } = 'admin-01'
): string {
  const nowSec = Math.floor(Date.now() / 1000);
  const normalized =
    typeof options === 'string'
      ? { sub: options, role: 'user' as SessionRole, devUnlocked: false }
      : options;

  const role: SessionRole = normalized.role === 'developer' ? 'developer' : 'user';
  const devUnlocked = Boolean(normalized.devUnlocked || role === 'developer');
  const ttl =
    typeof normalized.ttlSeconds === 'number' && normalized.ttlSeconds > 0
      ? normalized.ttlSeconds
      : role === 'developer'
      ? DEV_SESSION_TTL_SECONDS
      : USER_SESSION_TTL_SECONDS;

  const devExp = devUnlocked
    ? normalized.devExp && normalized.devExp > nowSec
      ? normalized.devExp
      : nowSec + DEV_SESSION_TTL_SECONDS
    : undefined;

  const payload: SessionClaims = {
    sub: normalized.sub || 'admin-01',
    role,
    devUnlocked,
    iat: nowSec,
    exp: nowSec + ttl,
    ...(devExp ? { devExp } : {}),
    nonce: crypto.randomBytes(8).toString('hex'),
  };

  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(payloadB64)
    .digest('base64url');
  return `${payloadB64}.${sig}`;
}

export function parseAndVerifySessionToken(token: string): SessionClaims | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, providedSig] = parts;
  if (!payloadB64 || !providedSig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(payloadB64)
    .digest('base64url');

  const bufA = Buffer.from(providedSig, 'utf8');
  const bufB = Buffer.from(expectedSig, 'utf8');
  if (bufA.length !== bufB.length || !crypto.timingSafeEqual(bufA, bufB)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
    const nowSec = Math.floor(Date.now() / 1000);
    if (typeof parsed?.exp !== 'number' || parsed.exp <= nowSec) {
      return null;
    }

    const role: SessionRole = parsed.role === 'developer' ? 'developer' : 'user';
    let devUnlocked = Boolean(parsed.devUnlocked);
    const devExp = typeof parsed.devExp === 'number' ? parsed.devExp : undefined;

    if (role === 'developer' && devExp !== undefined && devExp <= nowSec) {
      // Developer login strictly expires after DEV_SESSION_TTL_SECONDS
      return null;
    }

    if (devUnlocked && (!devExp || devExp <= nowSec)) {
      devUnlocked = false;
    }

    return {
      sub: String(parsed.sub || 'admin-01'),
      role,
      devUnlocked,
      iat: Number(parsed.iat || nowSec),
      exp: parsed.exp,
      devExp: devUnlocked ? devExp : undefined,
      nonce: parsed.nonce ? String(parsed.nonce) : undefined,
    };
  } catch {
    return null;
  }
}

export function verifySessionToken(token: string): boolean {
  return parseAndVerifySessionToken(token) !== null;
}

function parseCookies(req: any): Record<string, string> {
  const header = String(req?.headers?.cookie || '');
  const map: Record<string, string> = {};
  if (!header) return map;
  for (const chunk of header.split(';')) {
    const idx = chunk.indexOf('=');
    if (idx <= 0) continue;
    const k = chunk.slice(0, idx).trim();
    const v = chunk.slice(idx + 1).trim();
    if (k) map[k] = decodeURIComponent(v);
  }
  return map;
}

export function extractRequestSessionToken(req: any): string {
  const authHeader = String(req?.headers?.authorization || '');
  if (authHeader.toLowerCase().startsWith('bearer ')) {
    return authHeader.slice(7).trim();
  }
  const cookies = parseCookies(req);
  return cookies[SESSION_COOKIE_NAME] || '';
}

export function getSessionClaims(req: any): SessionClaims | null {
  const token = extractRequestSessionToken(req);
  return parseAndVerifySessionToken(token);
}

export function isRequestAuthenticated(req: any): boolean {
  return getSessionClaims(req) !== null;
}

function isHttpsRequest(req: any): boolean {
  const proto = String(req?.headers?.['x-forwarded-proto'] || '').toLowerCase();
  if (proto.includes('https')) return true;
  const origin = String(req?.headers?.origin || '').toLowerCase();
  if (origin.startsWith('https://')) return true;
  return process.env.NODE_ENV === 'production';
}

export function setSessionCookie(
  res: any,
  req: any,
  token: string,
  maxAgeSeconds: number = USER_SESSION_TTL_SECONDS
): void {
  const isHttps = isHttpsRequest(req);
  const attrs = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${Math.max(60, Math.trunc(maxAgeSeconds))}`,
    isHttps ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (isHttps) {
    attrs.push('Secure', 'Partitioned');
  }
  res.setHeader('Set-Cookie', attrs.join('; '));
}

export function clearSessionCookie(res: any, req: any): void {
  const isHttps = isHttpsRequest(req);
  const attrs = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'Max-Age=0',
    isHttps ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (isHttps) {
    attrs.push('Secure', 'Partitioned');
  }
  res.setHeader('Set-Cookie', attrs.join('; '));
}

export function applyAuthenticatedCors(req: any, res: any, methods: string = 'GET, POST, DELETE, OPTIONS'): boolean {
  const origin = String(req?.headers?.origin || '').trim();
  const host = String(req?.headers?.['x-forwarded-host'] || req?.headers?.host || '').trim();

  if (origin) {
    let allowed = false;
    try {
      const originUrl = new URL(origin);
      if (originUrl.host === host) {
        allowed = true;
      } else if (
        originUrl.hostname === 'localhost' ||
        originUrl.hostname === '127.0.0.1' ||
        originUrl.hostname.endsWith('.vercel.app') ||
        originUrl.hostname.endsWith('.aistudio.google.com')
      ) {
        // Check strictly matching host on non-local deploys
        allowed = originUrl.host === host || (originUrl.hostname === 'localhost' && host.startsWith('localhost')) || (originUrl.hostname === '127.0.0.1' && host.startsWith('127.0.0.1'));
      }
    } catch {
      allowed = false;
    }

    if (!allowed) {
      res.status(403).json({ status: 'error', message: 'Forbidden cross-origin request.' });
      return false;
    }

    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Credentials', 'true');
  }

  res.setHeader('Access-Control-Allow-Methods', methods);
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With');
  return true;
}

export function getSupabaseServerCredentials(): { url: string; key: string } {
  const url = String(process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || '')
    .trim()
    .replace(/\/+$/, '');
  const key = String(
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
      process.env.VITE_SUPABASE_ANON_KEY ||
      process.env.SUPABASE_ANON_KEY ||
      ''
  ).trim();
  return { url, key };
}

export async function supabaseRestRequest(
  restPath: string,
  options: {
    method?: string;
    body?: any;
    headers?: Record<string, string>;
    timeoutMs?: number;
  } = {}
): Promise<{ ok: boolean; status: number; data: any; errorText: string }> {
  const { url, key } = getSupabaseServerCredentials();
  if (!url || !key) {
    return {
      ok: false,
      status: 500,
      data: null,
      errorText: 'Missing Supabase server credentials (VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY).',
    };
  }

  const endpoint = `${url}/rest/v1/${restPath.replace(/^\//, '')}`;
  const response = await fetch(endpoint, {
    method: options.method || 'GET',
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    signal: AbortSignal.timeout(options.timeoutMs || 15000),
  });

  const text = await response.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }

  if (!response.ok) {
    return {
      ok: false,
      status: response.status,
      data,
      errorText: (data && (data.message || data.error || data.hint)) || text || `HTTP ${response.status}`,
    };
  }

  return { ok: true, status: response.status, data, errorText: '' };
}

export interface SystemDbConfigStatus {
  dbMode: 'single' | 'dual';
  hasNeonUri: boolean;
  envHasNeonUrl: boolean;
  neonHostMasked: string;
  lastMigratedAt: string;
}

export async function getSystemDbConfigStatus(): Promise<SystemDbConfigStatus> {
  const envNeon = String(process.env.NEON_DATABASE_URL || process.env.SECONDARY_DATABASE_URL || '').trim();
  const envHasNeonUrl = Boolean(envNeon);

  const res = await supabaseRestRequest(
    'system_db_config?id=eq.default&select=db_mode,neon_encrypted_uri,neon_host_masked,last_migrated_at&limit=1'
  ).catch(() => ({ ok: false, status: 500, data: null, errorText: '' }));

  const row = Array.isArray(res.data) ? res.data[0] : null;
  const dbMode = row?.db_mode === 'dual' ? 'dual' : 'single';
  const storedHasUri = Boolean(row?.neon_encrypted_uri);

  return {
    dbMode,
    hasNeonUri: envHasNeonUrl || storedHasUri,
    envHasNeonUrl,
    neonHostMasked: envHasNeonUrl
      ? maskPostgresUri(envNeon)
      : String(row?.neon_host_masked || ''),
    lastMigratedAt: row?.last_migrated_at ? String(row.last_migrated_at) : '',
  };
}

export async function resolveNeonDatabaseUrl(overrideUri?: string): Promise<string> {
  if (overrideUri && overrideUri.trim()) {
    return overrideUri.trim();
  }
  const envNeon = String(process.env.NEON_DATABASE_URL || process.env.SECONDARY_DATABASE_URL || '').trim();
  if (envNeon) return envNeon;

  const res = await supabaseRestRequest(
    'system_db_config?id=eq.default&select=neon_encrypted_uri,neon_iv,neon_auth_tag&limit=1'
  ).catch(() => ({ ok: false, status: 500, data: null, errorText: '' }));

  const row = Array.isArray(res.data) ? res.data[0] : null;
  if (!row?.neon_encrypted_uri) return '';

  return decryptSecret(
    String(row.neon_encrypted_uri || ''),
    String(row.neon_iv || ''),
    String(row.neon_auth_tag || '')
  );
}
