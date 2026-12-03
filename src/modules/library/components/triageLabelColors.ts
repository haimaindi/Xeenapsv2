import { ExplanationTriage, ExplanationTriageLabel } from '@logic/types';

export interface TriageColorOption {
  id: string;
  label: string;
  swatchClass: string;
  badgeClass: string;
  isDark: boolean;
}

export const TRIAGE_COLOR_OPTIONS: TriageColorOption[] = [
  {
    id: 'primary',
    label: 'Deep Blue',
    swatchClass: 'bg-primary border-primary-dark',
    badgeClass: 'bg-primary text-white border-primary',
    isDark: true,
  },
  {
    id: 'secondary',
    label: 'Gold Yellow',
    swatchClass: 'bg-secondary border-secondary-dark',
    badgeClass: 'bg-secondary text-primary border-secondary',
    isDark: false,
  },
  {
    id: 'sky',
    label: 'Soft Sky',
    swatchClass: 'bg-sky-200 border-sky-400',
    badgeClass: 'bg-sky-100 text-sky-900 border-sky-200',
    isDark: false,
  },
  {
    id: 'emerald',
    label: 'Soft Emerald',
    swatchClass: 'bg-emerald-200 border-emerald-400',
    badgeClass: 'bg-emerald-100 text-emerald-900 border-emerald-200',
    isDark: false,
  },
  {
    id: 'amber',
    label: 'Soft Amber',
    swatchClass: 'bg-amber-200 border-amber-400',
    badgeClass: 'bg-amber-100 text-amber-950 border-amber-200',
    isDark: false,
  },
  {
    id: 'rose',
    label: 'Soft Rose',
    swatchClass: 'bg-rose-200 border-rose-400',
    badgeClass: 'bg-rose-100 text-rose-900 border-rose-200',
    isDark: false,
  },
  {
    id: 'indigo',
    label: 'Soft Indigo',
    swatchClass: 'bg-indigo-200 border-indigo-400',
    badgeClass: 'bg-indigo-100 text-indigo-900 border-indigo-200',
    isDark: false,
  },
  {
    id: 'purple',
    label: 'Soft Purple',
    swatchClass: 'bg-purple-200 border-purple-400',
    badgeClass: 'bg-purple-100 text-purple-900 border-purple-200',
    isDark: false,
  },
  {
    id: 'teal',
    label: 'Teal Solid',
    swatchClass: 'bg-teal-600 border-teal-700',
    badgeClass: 'bg-teal-600 text-white border-teal-600',
    isDark: true,
  },
  {
    id: 'crimson',
    label: 'Crimson Solid',
    swatchClass: 'bg-rose-600 border-rose-700',
    badgeClass: 'bg-rose-600 text-white border-rose-600',
    isDark: true,
  },
  {
    id: 'dark',
    label: 'Charcoal',
    swatchClass: 'bg-slate-800 border-slate-900',
    badgeClass: 'bg-slate-800 text-white border-slate-800',
    isDark: true,
  },
  {
    id: 'slate',
    label: 'Neutral Slate',
    swatchClass: 'bg-slate-200 border-slate-400',
    badgeClass: 'bg-slate-100 text-slate-800 border-slate-200',
    isDark: false,
  },
];

export const getTriageLabelClasses = (colorId?: string): string => {
  switch ((colorId || 'primary').toLowerCase().trim()) {
    case 'secondary':
      return 'bg-secondary text-primary border-secondary';
    case 'sky':
      return 'bg-sky-100 text-sky-900 border-sky-200';
    case 'emerald':
      return 'bg-emerald-100 text-emerald-900 border-emerald-200';
    case 'amber':
      return 'bg-amber-100 text-amber-950 border-amber-200';
    case 'rose':
      return 'bg-rose-100 text-rose-900 border-rose-200';
    case 'indigo':
      return 'bg-indigo-100 text-indigo-900 border-indigo-200';
    case 'purple':
      return 'bg-purple-100 text-purple-900 border-purple-200';
    case 'teal':
      return 'bg-teal-600 text-white border-teal-600';
    case 'crimson':
      return 'bg-rose-600 text-white border-rose-600';
    case 'dark':
      return 'bg-slate-800 text-white border-slate-800';
    case 'slate':
      return 'bg-slate-100 text-slate-800 border-slate-200';
    case 'primary':
    default:
      return 'bg-primary text-white border-primary';
  }
};

export const isTriageColorDark = (colorId?: string): boolean => {
  switch ((colorId || 'primary').toLowerCase().trim()) {
    case 'primary':
    case 'teal':
    case 'crimson':
    case 'dark':
      return true;
    default:
      return false;
  }
};

export const resolveTriageLabels = (triage?: ExplanationTriage): ExplanationTriageLabel[] => {
  if (!triage) return [];
  if (Array.isArray(triage.labels)) {
    return triage.labels;
  }
  const synthesized: ExplanationTriageLabel[] = [];
  if (triage.studyType) {
    synthesized.push({ text: triage.studyType, bgColor: 'primary' });
  }
  if (triage.methodologyLabel) {
    synthesized.push({ text: triage.methodologyLabel, bgColor: 'sky' });
  }
  if (triage.sampleOrScope && triage.sampleOrScope !== 'N/A') {
    synthesized.push({ text: triage.sampleOrScope, bgColor: 'slate' });
  }
  return synthesized;
};
