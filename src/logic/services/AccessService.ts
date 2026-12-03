import {
  DEFAULT_STORAGE_THRESHOLDS,
  normalizeStorageThresholds,
  setCachedStorageThresholds,
  StorageThresholdConfig,
} from './storageQuotaService';

export type SessionRole = 'user' | 'developer';
export type AccessMode = 'basic' | 'plus' | 'pro';

export interface SessionStatus {
  authenticated: boolean;
  role: SessionRole | null;
  devUnlocked: boolean;
  devExpiresAt: number | null;
  accessMode: AccessMode;
  storageThresholds?: StorageThresholdConfig;
}

const normalizeAccessMode = (val?: unknown): AccessMode => {
  const cleaned = String(val || '')
    .trim()
    .toLowerCase();
  if (cleaned === 'basic' || cleaned === 'plus' || cleaned === 'pro') {
    return cleaned;
  }
  return 'pro';
};

let inMemorySessionToken = '';
let currentSessionStatus: SessionStatus = {
  authenticated: false,
  role: null,
  devUnlocked: false,
  devExpiresAt: null,
  accessMode: 'pro',
  storageThresholds: { ...DEFAULT_STORAGE_THRESHOLDS },
};

const emitAuthUpdated = (status: SessionStatus) => {
  currentSessionStatus = status;
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('xeenaps-auth-updated', { detail: status }));
  }
};

export const getSessionToken = (): string => inMemorySessionToken;

export const getCurrentSessionStatus = (): SessionStatus => currentSessionStatus;

export const getAuthHeaders = (): Record<string, string> => {
  return inMemorySessionToken
    ? { Authorization: `Bearer ${inMemorySessionToken}` }
    : {};
};

export const verifyAccessPassword = async (password: string): Promise<boolean> => {
  try {
    const res = await fetch('/api/auth/session', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ action: 'login', password }),
    });
    const data = await res.json().catch(() => null);
    if (res.ok && data?.authenticated) {
      inMemorySessionToken = String(data.token || '');
      const storageThresholds = normalizeStorageThresholds(data.storageThresholds);
      setCachedStorageThresholds(storageThresholds, true);
      emitAuthUpdated({
        authenticated: true,
        role: data.role === 'developer' ? 'developer' : 'user',
        devUnlocked: Boolean(data.devUnlocked),
        devExpiresAt: typeof data.devExpiresAt === 'number' ? data.devExpiresAt : null,
        accessMode: normalizeAccessMode(data.accessMode),
        storageThresholds,
      });
      return true;
    }
    return false;
  } catch (err) {
    console.error('Access verification logic encountered an issue.', err);
    return false;
  }
};

export const checkServerSessionStatus = async (): Promise<SessionStatus> => {
  try {
    const res = await fetch('/api/auth/session', {
      method: 'GET',
      headers: getAuthHeaders(),
      credentials: 'include',
    });
    const data = await res.json().catch(() => null);
    const accessMode = normalizeAccessMode(data?.accessMode);
    const storageThresholds = data?.storageThresholds
      ? setCachedStorageThresholds(data.storageThresholds, true)
      : currentSessionStatus.storageThresholds || { ...DEFAULT_STORAGE_THRESHOLDS };

    if (res.ok && data?.authenticated) {
      const status: SessionStatus = {
        authenticated: true,
        role: data.role === 'developer' ? 'developer' : 'user',
        devUnlocked: Boolean(data.devUnlocked),
        devExpiresAt: typeof data.devExpiresAt === 'number' ? data.devExpiresAt : null,
        accessMode,
        storageThresholds,
      };
      emitAuthUpdated(status);
      return status;
    }
    const empty: SessionStatus = {
      authenticated: false,
      role: null,
      devUnlocked: false,
      devExpiresAt: null,
      accessMode,
      storageThresholds,
    };
    emitAuthUpdated(empty);
    return empty;
  } catch {
    const empty: SessionStatus = {
      authenticated: false,
      role: null,
      devUnlocked: false,
      devExpiresAt: null,
      accessMode: currentSessionStatus.accessMode || 'pro',
      storageThresholds: currentSessionStatus.storageThresholds || { ...DEFAULT_STORAGE_THRESHOLDS },
    };
    emitAuthUpdated(empty);
    return empty;
  }
};

export const checkServerSession = async (): Promise<boolean> => {
  const status = await checkServerSessionStatus();
  return status.authenticated;
};

export const verifyDeveloperCode = async (
  code: string
): Promise<{ ok: boolean; message?: string; status?: SessionStatus }> => {
  try {
    const res = await fetch('/api/auth/session', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...getAuthHeaders(),
      },
      credentials: 'include',
      body: JSON.stringify({ action: 'unlock_dev', code }),
    });
    const data = await res.json().catch(() => null);
    if (res.ok && data?.authenticated && data?.devUnlocked) {
      if (data.token) {
        inMemorySessionToken = String(data.token);
      }
      const storageThresholds = data.storageThresholds
        ? setCachedStorageThresholds(data.storageThresholds, true)
        : currentSessionStatus.storageThresholds || { ...DEFAULT_STORAGE_THRESHOLDS };
      const nextStatus: SessionStatus = {
        authenticated: true,
        role: data.role === 'developer' ? 'developer' : 'user',
        devUnlocked: true,
        devExpiresAt: typeof data.devExpiresAt === 'number' ? data.devExpiresAt : null,
        accessMode: normalizeAccessMode(data.accessMode ?? currentSessionStatus.accessMode),
        storageThresholds,
      };
      emitAuthUpdated(nextStatus);
      return { ok: true, status: nextStatus };
    }
    return {
      ok: false,
      message: data?.message || 'Invalid developer access code.',
    };
  } catch {
    return {
      ok: false,
      message: 'Failed to verify developer access code.',
    };
  }
};

export const getPasswordStatus = async (): Promise<{
  hasCustomPassword: boolean;
  isUsingEnvDefault: boolean;
  envConfigured: boolean;
  accessMode: AccessMode;
  storageThresholds?: StorageThresholdConfig;
} | null> => {
  try {
    const res = await fetch('/api/auth/session?action=password_status', {
      method: 'GET',
      headers: getAuthHeaders(),
      credentials: 'include',
    });
    const data = await res.json().catch(() => null);
    if (res.ok && data?.status === 'success') {
      const accessMode = normalizeAccessMode(data.accessMode ?? currentSessionStatus.accessMode);
      const storageThresholds = data.storageThresholds
        ? setCachedStorageThresholds(data.storageThresholds, true)
        : currentSessionStatus.storageThresholds || { ...DEFAULT_STORAGE_THRESHOLDS };
      if (accessMode !== currentSessionStatus.accessMode) {
        emitAuthUpdated({
          ...currentSessionStatus,
          accessMode,
          storageThresholds,
        });
      }
      return {
        hasCustomPassword: Boolean(data.hasCustomPassword),
        isUsingEnvDefault: Boolean(data.isUsingEnvDefault),
        envConfigured: Boolean(data.envConfigured),
        accessMode,
        storageThresholds,
      };
    }
    return null;
  } catch {
    return null;
  }
};

export const setServerAccessMode = async (
  mode: AccessMode
): Promise<{ ok: boolean; accessMode?: AccessMode; message: string }> => {
  try {
    const res = await fetch('/api/auth/session', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...getAuthHeaders(),
      },
      credentials: 'include',
      body: JSON.stringify({
        action: 'set_access_mode',
        accessMode: mode,
      }),
    });
    const data = await res.json().catch(() => null);
    if (res.ok && data?.status === 'success') {
      const resolvedMode = normalizeAccessMode(data.accessMode || mode);
      emitAuthUpdated({
        ...currentSessionStatus,
        accessMode: resolvedMode,
      });
      return {
        ok: true,
        accessMode: resolvedMode,
        message: data?.message || 'Access mode updated.',
      };
    }
    return {
      ok: false,
      message: data?.message || 'Failed to update access mode.',
    };
  } catch {
    return { ok: false, message: 'Network error while updating access mode.' };
  }
};

export const setServerStorageThresholds = async (
  thresholds: StorageThresholdConfig
): Promise<{ ok: boolean; thresholds?: StorageThresholdConfig; message: string }> => {
  try {
    const res = await fetch('/api/auth/session', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...getAuthHeaders(),
      },
      credentials: 'include',
      body: JSON.stringify({
        action: 'set_storage_thresholds',
        redMaxRemainingPct: thresholds.redMaxRemainingPct,
        yellowMaxRemainingPct: thresholds.yellowMaxRemainingPct,
      }),
    });
    const data = await res.json().catch(() => null);
    if (res.ok && data?.status === 'success') {
      const resolved = setCachedStorageThresholds(data.storageThresholds || thresholds, true);
      emitAuthUpdated({
        ...currentSessionStatus,
        storageThresholds: resolved,
      });
      return {
        ok: true,
        thresholds: resolved,
        message: data?.message || 'Kriteria indikator warna storage berhasil disimpan.',
      };
    }
    return {
      ok: false,
      message: data?.message || 'Gagal menyimpan kriteria warna storage.',
    };
  } catch {
    return { ok: false, message: 'Network error while updating storage thresholds.' };
  }
};

export const changeUserPassword = async (
  oldPassword: string,
  newPassword: string
): Promise<{ ok: boolean; message: string }> => {
  try {
    const res = await fetch('/api/auth/session', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...getAuthHeaders(),
      },
      credentials: 'include',
      body: JSON.stringify({
        action: 'change_user_password',
        oldPassword,
        newPassword,
      }),
    });
    const data = await res.json().catch(() => null);
    return {
      ok: Boolean(res.ok && data?.status === 'success'),
      message: data?.message || (res.ok ? 'Password updated successfully.' : 'Failed to update password.'),
    };
  } catch {
    return { ok: false, message: 'Network error while updating password.' };
  }
};

export const devResetUserPassword = async (payload: {
  newPassword?: string;
  resetToEnvDefault?: boolean;
}): Promise<{ ok: boolean; message: string }> => {
  try {
    const res = await fetch('/api/auth/session', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...getAuthHeaders(),
      },
      credentials: 'include',
      body: JSON.stringify({
        action: 'dev_reset_user_password',
        ...payload,
      }),
    });
    const data = await res.json().catch(() => null);
    return {
      ok: Boolean(res.ok && data?.status === 'success'),
      message: data?.message || (res.ok ? 'User password reset.' : 'Failed to reset user password.'),
    };
  } catch {
    return { ok: false, message: 'Network error while resetting user password.' };
  }
};

export const logoutSession = async (): Promise<void> => {
  const prevHeaders = getAuthHeaders();
  inMemorySessionToken = '';
  emitAuthUpdated({
    authenticated: false,
    role: null,
    devUnlocked: false,
    devExpiresAt: null,
    accessMode: currentSessionStatus.accessMode || 'pro',
  });
  try {
    localStorage.removeItem('xeenaps_access_token');
  } catch {
    // Ignore storage clear errors
  }
  try {
    await fetch('/api/auth/session', {
      method: 'DELETE',
      headers: prevHeaders,
      credentials: 'include',
    });
  } catch {
    // Best-effort cookie clear
  }
};
