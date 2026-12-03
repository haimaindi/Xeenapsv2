import { ActivityLevel, ActivityRole, ActivityType } from '@logic/types';

export const ACTIVITY_TYPE_OPTIONS: ActivityType[] = [
  ActivityType.SEMINAR,
  ActivityType.WORKSHOP,
  ActivityType.CONFERENCE,
  ActivityType.AWARDEE_SCHOLARSHIP,
  ActivityType.COMMITTEE,
  ActivityType.TRAINING,
  ActivityType.OTHER,
];

export const ACTIVITY_LEVEL_OPTIONS: ActivityLevel[] = [
  ActivityLevel.LOCAL,
  ActivityLevel.REGIONAL,
  ActivityLevel.NATIONAL,
  ActivityLevel.INTERNATIONAL,
];

export const ACTIVITY_ROLE_OPTIONS: ActivityRole[] = [
  ActivityRole.PARTICIPANT,
  ActivityRole.SPEAKER,
  ActivityRole.MODERATOR,
  ActivityRole.COMMITTEE,
  ActivityRole.AWARDEE,
];

export const getActivityTypeBadgeClass = (type: ActivityType | string): string => {
  switch (type) {
    case ActivityType.CONFERENCE:
      return 'bg-sky-50 text-primary border-sky-200';
    case ActivityType.WORKSHOP:
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    case ActivityType.AWARDEE_SCHOLARSHIP:
    case ActivityType.AWARD:
      return 'bg-amber-50 text-amber-800 border-amber-200';
    case ActivityType.COMMITTEE:
      return 'bg-slate-100 text-slate-700 border-slate-200';
    case ActivityType.TRAINING:
    case ActivityType.CERTIFICATION:
      return 'bg-teal-50 text-teal-700 border-teal-200';
    default:
      return 'bg-slate-50 text-slate-700 border-slate-200';
  }
};

export const getActivityLevelBadgeClass = (level: ActivityLevel | string): string => {
  switch (level) {
    case ActivityLevel.INTERNATIONAL:
      return 'bg-primary text-white border-primary';
    case ActivityLevel.NATIONAL:
      return 'bg-sky-50 text-primary border-sky-200';
    case ActivityLevel.REGIONAL:
      return 'bg-slate-100 text-slate-700 border-slate-200';
    default:
      return 'bg-slate-50 text-slate-600 border-slate-200';
  }
};

export const normalizeActivityUrl = (raw: string): string => {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^[a-z0-9.-]+\.[a-z]{2,}/i.test(trimmed)) {
    return `https://${trimmed}`;
  }
  return trimmed;
};

export const isSafeHttpUrl = (raw: string): boolean => {
  const trimmed = (raw || '').trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
};

export const getHostDisplayLabel = (url: string): string => {
  try {
    const parsed = new URL(url);
    return parsed.hostname.replace(/^www\./i, '');
  } catch {
    return 'External Link';
  }
};

export const isEndDateValid = (startDate: string, endDate: string): boolean => {
  if (!startDate || !endDate) return true;
  return endDate >= startDate;
};

export const formatActivityDateSingle = (dateStr?: string): string => {
  if (!dateStr) return '-';
  const clean = dateStr.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) {
    const [y, m, d] = clean.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    if (!isNaN(dt.getTime())) {
      return new Intl.DateTimeFormat('en-US', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      }).format(dt);
    }
  }
  const dt = new Date(clean);
  if (isNaN(dt.getTime())) return clean;
  return new Intl.DateTimeFormat('en-US', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(dt);
};

export const formatActivityDateRange = (startDate?: string, endDate?: string): string => {
  if (!startDate && !endDate) return 'No date set';
  if (startDate && (!endDate || endDate === startDate)) {
    return formatActivityDateSingle(startDate);
  }
  if (!startDate && endDate) {
    return formatActivityDateSingle(endDate);
  }
  return `${formatActivityDateSingle(startDate)} – ${formatActivityDateSingle(endDate)}`;
};

export const stripActivityHtml = (html?: string): string => {
  if (!html) return '';
  if (typeof DOMParser !== 'undefined') {
    try {
      const doc = new DOMParser().parseFromString(html, 'text/html');
      return (doc.body.textContent || '').replace(/\s+/g, ' ').trim();
    } catch {
      // Fallback below
    }
  }
  return String(html)
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
};

export const formatFileSizeLabel = (bytes: number): string => {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
};
