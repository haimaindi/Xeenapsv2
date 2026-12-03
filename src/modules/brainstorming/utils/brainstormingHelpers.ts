import { BrainstormingStatus } from '@logic/types';

export const BRAINSTORMING_STATUS_OPTIONS: BrainstormingStatus[] = [
  'Raw Idea',
  'Exploring',
  'Ready for Research',
  'Archived',
];

export const getBrainstormingStatusClass = (status?: string): string => {
  switch (status) {
    case 'Exploring':
      return 'bg-sky-50 text-sky-700 border-sky-300';
    case 'Ready for Research':
      return 'bg-emerald-50 text-emerald-700 border-emerald-300';
    case 'Archived':
      return 'bg-slate-100 text-slate-700 border-slate-300';
    case 'Raw Idea':
    default:
      return 'bg-yellow-50 text-yellow-800 border-yellow-300';
  }
};

export const formatBrainstormingDate = (isoString?: string): string => {
  if (!isoString) return '-';
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
};

export const isSafeExternalUrl = (url?: string): boolean => {
  if (!url) return false;
  return /^https?:\/\//i.test(url.trim());
};
