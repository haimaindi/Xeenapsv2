import { TOUR_MODULES_CATALOG } from '@logic/constants/tourCatalog';
import { AccessMode } from '@logic/services/AccessService';

export type UnrestrictedModuleKey =
  | 'dashboard'
  | 'featured'
  | 'library'
  | 'folders'
  | 'find-literature'
  | 'notebook';

export type GatedModuleKey =
  | 'literature-review'
  | 'brainstorming'
  | 'research'
  | 'publication'
  | 'teaching'
  | 'question-bank'
  | 'activities'
  | 'cv-architect';

export type AppModuleKey = UnrestrictedModuleKey | GatedModuleKey;

export interface GatedModuleMeta {
  key: GatedModuleKey;
  title: string;
  requiredMode: 'plus' | 'pro';
  requiredPlanLabel: 'Plus / Pro' | 'Pro';
  description: string;
  hubId: string;
  mainRoute: string;
  tourIds: string[];
}

export const ACCESS_MODE_TIERS: Record<AccessMode, ReadonlySet<AppModuleKey>> = {
  basic: new Set<AppModuleKey>([
    'dashboard',
    'featured',
    'library',
    'folders',
    'find-literature',
    'notebook',
  ]),
  plus: new Set<AppModuleKey>([
    'dashboard',
    'featured',
    'library',
    'folders',
    'find-literature',
    'notebook',
    'literature-review',
    'brainstorming',
    'research',
    'publication',
  ]),
  pro: new Set<AppModuleKey>([
    'dashboard',
    'featured',
    'library',
    'folders',
    'find-literature',
    'notebook',
    'literature-review',
    'brainstorming',
    'research',
    'publication',
    'teaching',
    'question-bank',
    'activities',
    'cv-architect',
  ]),
};

const getModuleTourIds = (hubId: string): string[] => {
  const mod = TOUR_MODULES_CATALOG.find((item) => item.hubId === hubId);
  if (!mod) return [];
  return mod.sections.filter((sec) => sec.isAvailable).map((sec) => sec.tourId);
};

export const GATED_MODULES_META: Record<GatedModuleKey, GatedModuleMeta> = {
  'literature-review': {
    key: 'literature-review',
    title: 'Literature Review',
    requiredMode: 'plus',
    requiredPlanLabel: 'Plus / Pro',
    description:
      'Run PRISMA systematic screening, Study Cards extraction matrices, AI gap routing, and thematic synthesis.',
    hubId: 'literature-review',
    mainRoute: '/research/literature-review',
    tourIds: getModuleTourIds('literature-review'),
  },
  brainstorming: {
    key: 'brainstorming',
    title: 'Brainstorming',
    requiredMode: 'plus',
    requiredPlanLabel: 'Plus / Pro',
    description:
      'Structure research ideation with observed gap guardrails, discussion pillars, OpenAlex validation, and project promotion.',
    hubId: 'brainstorming',
    mainRoute: '/brainstorming',
    tourIds: getModuleTourIds('brainstorming'),
  },
  research: {
    key: 'research',
    title: 'Research',
    requiredMode: 'plus',
    requiredPlanLabel: 'Plus / Pro',
    description:
      'Manage research workspaces, agendas, rich notes, reference quote finders, and grant finance ledgers.',
    hubId: 'research',
    mainRoute: '/research',
    tourIds: getModuleTourIds('research'),
  },
  publication: {
    key: 'publication',
    title: 'Publication',
    requiredMode: 'plus',
    requiredPlanLabel: 'Plus / Pro',
    description:
      'Track scholarly outputs with multi-axis filters, Crossref DOI imports, APA/Vancouver citations, and LoA documentation.',
    hubId: 'publication',
    mainRoute: '/publication',
    tourIds: getModuleTourIds('publication'),
  },
  teaching: {
    key: 'teaching',
    title: 'Teaching',
    requiredMode: 'pro',
    requiredPlanLabel: 'Pro',
    description:
      'Organize teaching calendars, lesson pedagogy, attached library readings and quizzes, plus BKD workload reporting.',
    hubId: 'teaching',
    mainRoute: '/teaching',
    tourIds: getModuleTourIds('teaching'),
  },
  'question-bank': {
    key: 'question-bank',
    title: 'Question Bank',
    requiredMode: 'pro',
    requiredPlanLabel: 'Pro',
    description:
      'Generate Bloom-calibrated questions grounded in your Library PDFs, run CBT simulations, and export exam packages.',
    hubId: 'question-bank',
    mainRoute: '/questions',
    tourIds: getModuleTourIds('question-bank'),
  },
  activities: {
    key: 'activities',
    title: 'Activities',
    requiredMode: 'pro',
    requiredPlanLabel: 'Pro',
    description:
      'Maintain academic portfolios, certificates, event registries, and documentation vaults in one place.',
    hubId: 'activities',
    mainRoute: '/activities',
    tourIds: getModuleTourIds('activities'),
  },
  'cv-architect': {
    key: 'cv-architect',
    title: 'CV Generator',
    requiredMode: 'pro',
    requiredPlanLabel: 'Pro',
    description:
      'Build Modern, Academic, and Professional A4 CVs synced directly from your profile, publications, and portfolio.',
    hubId: 'cv-architect',
    mainRoute: '/cv-architect',
    tourIds: getModuleTourIds('cv-architect'),
  },
};

export const normalizeAccessModeValue = (val?: unknown): AccessMode => {
  const normalized = String(val || '')
    .trim()
    .toLowerCase();
  if (normalized === 'basic' || normalized === 'plus' || normalized === 'pro') {
    return normalized;
  }
  return 'pro';
};

export const getAccessModeLabel = (mode: AccessMode): string => {
  if (mode === 'basic') return 'Basic';
  if (mode === 'plus') return 'Plus';
  return 'Pro';
};

export const hasModuleAccess = (
  moduleKey: AppModuleKey,
  currentMode: AccessMode
): boolean => {
  return ACCESS_MODE_TIERS[normalizeAccessModeValue(currentMode)].has(moduleKey);
};

export const getModuleKeyForSidebarPath = (
  path: string
): AppModuleKey | null => {
  const normalized = path.replace(/\/+$/, '') || '/';
  if (normalized === '/dashboard' || normalized === '/') return 'dashboard';
  if (normalized === '/collaboration') return 'featured';
  if (normalized === '/library') return 'library';
  if (normalized === '/folders') return 'folders';
  if (normalized === '/find-article' || normalized === '/find-literature') {
    return 'find-literature';
  }
  if (normalized === '/notebook') return 'notebook';
  if (normalized === '/research/literature-review') return 'literature-review';
  if (normalized === '/brainstorming') return 'brainstorming';
  if (normalized === '/research') return 'research';
  if (normalized === '/publication') return 'publication';
  if (normalized === '/teaching') return 'teaching';
  if (normalized === '/questions') return 'question-bank';
  if (normalized === '/activities') return 'activities';
  if (normalized === '/cv-architect') return 'cv-architect';
  return null;
};

export const isSidebarPathAccessible = (
  path: string,
  currentMode: AccessMode
): boolean => {
  const key = getModuleKeyForSidebarPath(path);
  if (!key) return true;
  return hasModuleAccess(key, currentMode);
};
