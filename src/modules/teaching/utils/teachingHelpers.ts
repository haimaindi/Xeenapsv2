import {
  AssignmentType,
  CourseType,
  EducationLevel,
  SessionMode,
  SessionStatus,
  TeachingRole,
} from '@logic/types';

export const SESSION_MODE_OPTIONS: SessionMode[] = [
  SessionMode.OFFLINE,
  SessionMode.ONLINE,
  SessionMode.HYBRID,
];

export const COURSE_TYPE_OPTIONS: CourseType[] = [
  CourseType.WAJIB_PRODI,
  CourseType.WAJIB_NASIONAL,
  CourseType.WAJIB_INSTUTIUSI,
  CourseType.PILIHAN,
];

export const EDUCATION_LEVEL_OPTIONS: EducationLevel[] = [
  EducationLevel.DIPLOMA,
  EducationLevel.S1,
  EducationLevel.S2,
  EducationLevel.S3,
  EducationLevel.PROFESI,
];

export const TEACHING_ROLE_OPTIONS: TeachingRole[] = [
  TeachingRole.MANDIRI,
  TeachingRole.TEAM_TEACHING,
  TeachingRole.COORDINATOR,
];

export const ASSIGNMENT_TYPE_OPTIONS: AssignmentType[] = [
  AssignmentType.NONE,
  AssignmentType.QUIZ,
  AssignmentType.INDIVIDUAL_TASK,
  AssignmentType.GROUP_PROJECT,
];

export const SESSION_STATUS_OPTIONS: SessionStatus[] = [
  SessionStatus.PLANNED,
  SessionStatus.COMPLETED,
  SessionStatus.RESCHEDULED,
  SessionStatus.CANCELLED,
  SessionStatus.SUBSTITUTED,
];

export const TEACHING_METHOD_OPTIONS: string[] = [
  'Lecture',
  'Seminar',
  'Discussion',
  'Practicum',
  'Case Study',
  'Project-Based',
  'Workshop',
  'Field Study',
];

export const SEMESTER_OPTIONS: string[] = [
  'Odd',
  'Even',
  'Short',
  '1',
  '2',
  '3',
  '4',
  '5',
  '6',
  '7',
  '8',
];

export interface TeachingColorMeta {
  value: string;
  label: string;
  dotClass: string;
  badgeClass: string;
}

export const COLOR_IDENTITY_SWATCHES: TeachingColorMeta[] = [
  {
    value: '#004A74',
    label: 'Navy',
    dotClass: 'bg-primary',
    badgeClass: 'bg-sky-50 text-primary border-sky-200',
  },
  {
    value: '#0284C7',
    label: 'Sky',
    dotClass: 'bg-sky-600',
    badgeClass: 'bg-sky-50 text-sky-700 border-sky-200',
  },
  {
    value: '#059669',
    label: 'Emerald',
    dotClass: 'bg-emerald-600',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  {
    value: '#D97706',
    label: 'Amber',
    dotClass: 'bg-amber-600',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  {
    value: '#E11D48',
    label: 'Rose',
    dotClass: 'bg-rose-600',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
  },
  {
    value: '#7C3AED',
    label: 'Violet',
    dotClass: 'bg-violet-600',
    badgeClass: 'bg-violet-50 text-violet-700 border-violet-200',
  },
  {
    value: '#475569',
    label: 'Slate',
    dotClass: 'bg-slate-600',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
  },
];

export const getTeachingColorMeta = (colorValue?: string): TeachingColorMeta => {
  const normalized = (colorValue || '').trim().toUpperCase();
  const match = COLOR_IDENTITY_SWATCHES.find(
    (swatch) =>
      swatch.value.toUpperCase() === normalized ||
      swatch.label.toUpperCase() === normalized
  );
  return match || COLOR_IDENTITY_SWATCHES[0];
};

export const getTeachingStatusClass = (status?: SessionStatus | string): string => {
  switch (status) {
    case SessionStatus.COMPLETED:
      return 'bg-emerald-50 text-emerald-700 border-emerald-300';
    case SessionStatus.CANCELLED:
      return 'bg-rose-50 text-rose-700 border-rose-300';
    case SessionStatus.RESCHEDULED:
      return 'bg-orange-50 text-orange-800 border-orange-300';
    case SessionStatus.SUBSTITUTED:
      return 'bg-violet-50 text-violet-700 border-violet-300';
    case SessionStatus.PLANNED:
    default:
      return 'bg-yellow-50 text-yellow-800 border-yellow-300';
  }
};

export const timeToMinutes = (time?: string): number => {
  if (!time) return 0;
  const parts = time.split(':');
  const hours = parseInt(parts[0], 10) || 0;
  const minutes = parseInt(parts[1], 10) || 0;
  return hours * 60 + minutes;
};

export const calculateActualDuration = (
  actualStartTime?: string,
  actualEndTime?: string
): string => {
  if (!actualStartTime || !actualEndTime) return '';
  const startMins = timeToMinutes(actualStartTime);
  const endMins = timeToMinutes(actualEndTime);
  if (endMins <= startMins) return '';
  const diff = endMins - startMins;
  const hrs = Math.floor(diff / 60);
  const mins = diff % 60;
  if (hrs > 0 && mins > 0) return `${hrs}h ${mins}m`;
  if (hrs > 0) return `${hrs}h`;
  return `${mins}m`;
};

export const calculateAttendancePercentage = (
  actualAttendance?: number,
  plannedStudents?: number
): number => {
  const present = Number(actualAttendance || 0);
  const planned = Number(plannedStudents || 0);
  if (!Number.isFinite(present) || !Number.isFinite(planned) || planned <= 0 || present <= 0) {
    return 0;
  }
  return Math.min(100, Math.round((present / planned) * 1000) / 10);
};

export const getLocalDateStr = (d: Date = new Date()): string => {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

export const formatTeachingDate = (dateStr?: string): string => {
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

export const formatTeachingLongDate = (dateStr?: string): string => {
  if (!dateStr) return '-';
  const clean = dateStr.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) {
    const [y, m, d] = clean.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    if (!isNaN(dt.getTime())) {
      return new Intl.DateTimeFormat('en-US', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      }).format(dt);
    }
  }
  const dt = new Date(clean);
  if (isNaN(dt.getTime())) return clean;
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(dt);
};

export const normalizeTeachingUrl = (raw: string): string => {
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

export const formatFileSizeLabel = (bytes: number): string => {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
};

export const stripTeachingHtml = (html?: string): string => {
  if (!html) return '';
  return String(html)
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
};

export const isLibraryPresentationCandidate = (item: {
  format?: string;
  url?: string;
  fileId?: string;
  title?: string;
}): boolean => {
  const fmt = (item.format || '').trim().toUpperCase();
  if (fmt === 'PPT' || fmt === 'PPTX') return true;

  const url = (item.url || '').trim().toLowerCase();
  const fileId = (item.fileId || '').trim().toLowerCase();
  const title = (item.title || '').trim().toLowerCase();

  if (/\.(ppt|pptx)(\?|#|$)/i.test(url) || /\.(ppt|pptx)$/i.test(fileId) || /\.(ppt|pptx)$/i.test(title)) {
    return true;
  }

  return (
    url.includes('docs.google.com/presentation') ||
    url.includes('slides.google.') ||
    url.includes('slideshare.net') ||
    url.includes('speakerdeck.com') ||
    url.includes('canva.com') ||
    url.includes('pitch.com')
  );
};
