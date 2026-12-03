/**
 * TIME & TIMEZONE UTILITIES (TimeRule Compliant)
 * Centralized datetime formatting, device timezone detection, and relative time helpers.
 */

/**
 * Returns the client's current IANA Timezone identifier (e.g. 'Asia/Jakarta', 'America/New_York')
 */
export const getUserTimezone = (): string => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Jakarta';
  } catch {
    return 'Asia/Jakarta';
  }
};

/**
 * Alias for auditUtils compatibility
 */
export const getClientTimezone = getUserTimezone;

/**
 * Returns the current device timestamp in ISO 8601 UTC format.
 */
export const getCurrentDeviceISO = (): string => {
  return new Date().toISOString();
};

/**
 * Returns the current device local date string formatted as YYYY-MM-DD.
 */
export const getCurrentDeviceDate = (): string => {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

/**
 * Returns the current device local time string formatted as HH:mm.
 */
export const getCurrentDeviceTime = (): string => {
  const now = new Date();
  const hours = String(now.getHours()).padStart(2, '0');
  const minutes = String(now.getMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
};

/**
 * Formats an ISO string or Date into a localized Date + Time string (e.g., '25 Sep 2026, 15:44').
 */
export const formatUserDateTime = (
  dateInput?: string | number | Date | null,
  options?: Intl.DateTimeFormatOptions
): string => {
  if (!dateInput) return '-';
  try {
    const d = new Date(dateInput);
    if (isNaN(d.getTime())) return String(dateInput);

    const defaultOptions: Intl.DateTimeFormatOptions = {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      ...options,
    };

    return new Intl.DateTimeFormat(undefined, defaultOptions).format(d);
  } catch {
    return String(dateInput);
  }
};

/**
 * Formats an ISO string or Date into a localized Date only string (e.g., '25 Sep 2026').
 */
export const formatUserDate = (
  dateInput?: string | number | Date | null,
  options?: Intl.DateTimeFormatOptions
): string => {
  if (!dateInput) return '-';
  try {
    const d = new Date(dateInput);
    if (isNaN(d.getTime())) return String(dateInput);

    const defaultOptions: Intl.DateTimeFormatOptions = {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      ...options,
    };

    return new Intl.DateTimeFormat(undefined, defaultOptions).format(d);
  } catch {
    return String(dateInput);
  }
};

/**
 * Formats an ISO string or Date into a localized Time only string (e.g., '15:44').
 */
export const formatUserTime = (
  dateInput?: string | number | Date | null,
  options?: Intl.DateTimeFormatOptions
): string => {
  if (!dateInput) return '-';
  try {
    const d = new Date(dateInput);
    if (isNaN(d.getTime())) return String(dateInput);

    const defaultOptions: Intl.DateTimeFormatOptions = {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      ...options,
    };

    return new Intl.DateTimeFormat(undefined, defaultOptions).format(d);
  } catch {
    return String(dateInput);
  }
};

/**
 * Calculates human-readable relative time (e.g., 'Just now', '5m ago', '2h ago', 'Yesterday', '3d ago').
 */
export const getRelativeTime = (dateInput?: string | number | Date | null): string => {
  if (!dateInput) return '-';
  try {
    const d = new Date(dateInput);
    if (isNaN(d.getTime())) return String(dateInput);

    const now = new Date();
    const diffMs = now.getTime() - d.getTime();
    const diffSec = Math.floor(diffMs / 1000);
    const diffMin = Math.floor(diffSec / 60);
    const diffHours = Math.floor(diffMin / 60);
    const diffDays = Math.floor(diffHours / 24);

    if (diffSec < 45) return 'Just now';
    if (diffMin < 60) return `${diffMin}m ago`;
    if (diffHours < 24) return `${diffHours}h ago`;
    if (diffDays === 1) return 'Yesterday';
    if (diffDays < 30) return `${diffDays}d ago`;

    return formatUserDate(d);
  } catch {
    return String(dateInput);
  }
};
