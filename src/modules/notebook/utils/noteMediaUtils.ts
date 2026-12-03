import DOMPurify from 'dompurify';
import { NoteColorTheme } from '@logic/types';

export interface VideoEmbedInfo {
  provider: 'youtube' | 'vimeo' | 'drive' | 'direct';
  embedUrl: string;
  originalUrl: string;
}

export interface NoteThemeStyle {
  id: NoteColorTheme;
  label: string;
  cardClass: string;
  swatchClass: string;
  badgeClass: string;
}

const VALID_THEMES: NoteColorTheme[] = [
  'default',
  'sky',
  'amber',
  'emerald',
  'rose',
  'slate',
];

export const getNoteThemeOptions = (): NoteThemeStyle[] => [
  {
    id: 'default',
    label: 'White',
    cardClass: 'bg-white border-slate-200 hover:border-primary/40',
    swatchClass: 'bg-white border-slate-300',
    badgeClass: 'bg-slate-100 text-slate-600 border-slate-200',
  },
  {
    id: 'sky',
    label: 'Sky',
    cardClass: 'bg-sky-50/70 border-sky-200/80 hover:border-sky-400',
    swatchClass: 'bg-sky-200 border-sky-400',
    badgeClass: 'bg-white/80 text-sky-800 border-sky-200',
  },
  {
    id: 'amber',
    label: 'Warm Amber',
    cardClass: 'bg-amber-50/70 border-amber-200/80 hover:border-amber-400',
    swatchClass: 'bg-amber-200 border-amber-400',
    badgeClass: 'bg-white/80 text-amber-800 border-amber-200',
  },
  {
    id: 'emerald',
    label: 'Mint',
    cardClass: 'bg-emerald-50/70 border-emerald-200/80 hover:border-emerald-400',
    swatchClass: 'bg-emerald-200 border-emerald-400',
    badgeClass: 'bg-white/80 text-emerald-800 border-emerald-200',
  },
  {
    id: 'rose',
    label: 'Soft Rose',
    cardClass: 'bg-rose-50/70 border-rose-200/80 hover:border-rose-400',
    swatchClass: 'bg-rose-200 border-rose-400',
    badgeClass: 'bg-white/80 text-rose-800 border-rose-200',
  },
  {
    id: 'slate',
    label: 'Cool Slate',
    cardClass: 'bg-slate-100/80 border-slate-300/80 hover:border-slate-400',
    swatchClass: 'bg-slate-300 border-slate-500',
    badgeClass: 'bg-white/80 text-slate-700 border-slate-200',
  },
];

export const getNoteThemeStyle = (color?: NoteColorTheme): NoteThemeStyle => {
  const safeId: NoteColorTheme =
    color && VALID_THEMES.includes(color) ? color : 'default';
  return (
    getNoteThemeOptions().find((opt) => opt.id === safeId) ||
    getNoteThemeOptions()[0]
  );
};

export const normalizeNoteUrlInput = (raw: string): string => {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  if (/^(https?:\/\/|mailto:)/i.test(trimmed)) return trimmed;
  if (/^[a-z0-9.-]+\.[a-z]{2,}(\/|$)/i.test(trimmed)) {
    return `https://${trimmed}`;
  }
  return trimmed;
};

export const isSafeNoteUrl = (raw: string): boolean => {
  const normalized = normalizeNoteUrlInput(raw);
  if (!normalized) return false;
  try {
    const parsed = new URL(normalized);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' || parsed.protocol === 'mailto:';
  } catch {
    return false;
  }
};

export const getNoteUrlHostLabel = (raw: string): string => {
  const normalized = normalizeNoteUrlInput(raw);
  try {
    const parsed = new URL(normalized);
    return parsed.hostname.replace(/^www\./i, '');
  } catch {
    return raw;
  }
};

export const parseNoteVideoEmbed = (rawUrl: string): VideoEmbedInfo | null => {
  const normalized = normalizeNoteUrlInput(rawUrl);
  if (!isSafeNoteUrl(normalized)) return null;

  try {
    const parsed = new URL(normalized);
    const host = parsed.hostname.toLowerCase();
    const pathname = parsed.pathname;

    if (host.includes('youtube.com') || host === 'youtu.be') {
      let videoId = '';
      if (host === 'youtu.be') {
        videoId = pathname.replace(/^\//, '').split('/')[0] || '';
      } else if (pathname.startsWith('/watch')) {
        videoId = parsed.searchParams.get('v') || '';
      } else if (pathname.startsWith('/shorts/')) {
        videoId = pathname.split('/')[2] || '';
      } else if (pathname.startsWith('/embed/')) {
        videoId = pathname.split('/')[2] || '';
      }
      if (videoId && /^[a-zA-Z0-9_-]{6,20}$/.test(videoId)) {
        return {
          provider: 'youtube',
          embedUrl: `https://www.youtube.com/embed/${videoId}`,
          originalUrl: normalized,
        };
      }
    }

    if (host.includes('vimeo.com')) {
      const match = pathname.match(/\/(?:video\/)?(\d{5,15})/);
      if (match?.[1]) {
        return {
          provider: 'vimeo',
          embedUrl: `https://player.vimeo.com/video/${match[1]}`,
          originalUrl: normalized,
        };
      }
    }

    if (host.includes('drive.google.com')) {
      const driveMatch = pathname.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
      if (driveMatch?.[1]) {
        return {
          provider: 'drive',
          embedUrl: `https://drive.google.com/file/d/${driveMatch[1]}/preview`,
          originalUrl: normalized,
        };
      }
    }

    if (/\.(mp4|webm|ogg|mov)(\?.*)?$/i.test(pathname)) {
      return {
        provider: 'direct',
        embedUrl: normalized,
        originalUrl: normalized,
      };
    }
  } catch {
    return null;
  }

  return null;
};

export const sanitizeNoteHtml = (rawHtml: string): string => {
  if (!rawHtml) return '';
  return DOMPurify.sanitize(rawHtml, {
    ALLOWED_TAGS: [
      'h1',
      'h2',
      'h3',
      'p',
      'div',
      'span',
      'b',
      'strong',
      'i',
      'em',
      'u',
      's',
      'strike',
      'del',
      'ul',
      'ol',
      'li',
      'blockquote',
      'pre',
      'code',
      'hr',
      'br',
      'a',
      'details',
      'summary',
      'input',
    ],
    ALLOWED_ATTR: [
      'href',
      'target',
      'rel',
      'class',
      'open',
      'type',
      'checked',
      'contenteditable',
      'data-todo',
      'data-checked',
      'data-todo-check',
      'data-todo-text',
      'data-toggle',
      'data-toggle-btn',
      'data-toggle-body',
      'role',
      'aria-checked',
    ],
    ALLOW_DATA_ATTR: false,
  });
};

export const formatShortNoteDate = (isoString?: string): string => {
  if (!isoString) return '';
  const dt = new Date(isoString);
  if (Number.isNaN(dt.getTime())) return '';
  return dt.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
};
