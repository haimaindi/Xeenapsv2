import { ModuleTourDefinition, TourSectionCatalogItem } from '@logic/types';

const dispatchActivitiesTourPrepare = async (
  stepId: string,
  waitMs = 160
): Promise<void> => {
  if (typeof window === 'undefined') return;
  await Promise.resolve();
  window.dispatchEvent(
    new CustomEvent('xeenaps-activities-tour-prepare', { detail: { stepId } })
  );
  await new Promise((resolve) => window.setTimeout(resolve, waitMs));
};

export const ACTIVITIES_TOUR_SECTIONS: TourSectionCatalogItem[] = [
  {
    id: 'activities-directory',
    orderLabel: '01',
    tourId: 'activities-directory',
    title: 'Activities Portfolio, Summary Strip & Grid/Table Views',
    description:
      'Track total activities, pinned highlights, certificates, and attachments; switch between Grid cards and Table views; and filter by Type, Level, or date order.',
    estimatedMinutes: '2–3 min',
    targetRoute: '/activities',
    isAvailable: true,
  },
  {
    id: 'activities-workspace',
    orderLabel: '02',
    tourId: 'activities-workspace',
    title: 'Event Profile, Ratio Certificate Preview & Staged Vault',
    description:
      'Log organizer, dates, role, SKP/JPL credits, natural-ratio certificate thumbnails, rich activity summaries, and staged supporting file thumbnails before saving.',
    estimatedMinutes: '3–4 min',
    targetRoute: '/activities/demo-act-1',
    isAvailable: true,
  },
];

export const ACTIVITIES_DIRECTORY_TOUR: ModuleTourDefinition = {
  tourId: 'activities-directory',
  title: 'Activities: Academic Portfolio & Event Registry',
  subtitle:
    'Browse seminars, conferences, workshops, scholarships, and committee appointments using isolated offline demo records.',
  estimatedMinutes: '2–3 min',
  steps: [
    {
      id: 'act-dir-welcome',
      title: 'Welcome to Your Academic Activities Portfolio',
      description:
        'Activities organizes your non-publication academic track record—conferences, workshops, invited speaker engagements, scholarships, committee service, and verified certificates—ready for CV generation and accreditation audits. All items here run safely on offline demo data.',
      placement: 'center',
      onBeforeStep: () => dispatchActivitiesTourPrepare('act-dir-welcome'),
    },
    {
      id: 'act-dir-add',
      targetSelector: '[data-tour="activities-new-btn"]',
      title: 'Log a New Activity',
      description:
        'Click Add Activity to record a new event with smart date-range validation, credit points, an aspect-ratio certificate preview, and supporting documentation files.',
      placement: 'bottom',
      onBeforeStep: () => dispatchActivitiesTourPrepare('act-dir-add'),
    },
    {
      id: 'act-dir-summary',
      targetSelector: '[data-tour="activities-summary-strip"]',
      title: 'Live Portfolio Snapshot Strip',
      description:
        'Monitor your registry totals at a glance: Total Activities recorded, Pinned highlights, verified Certificates logged, and total attached Documentation Items.',
      placement: 'bottom',
      onBeforeStep: () => dispatchActivitiesTourPrepare('act-dir-summary'),
    },
    {
      id: 'act-dir-controls',
      targetSelector: '[data-tour="activities-controls"]',
      title: 'Multi-Field Search, Pin Focus & Grid / Table Switcher',
      description:
        'Search across Event Title, Organizer, Location, Certificate Number, or attachments; toggle All Activities vs Pinned Only; switch between Grid and Table layouts; and filter by Type, Level, or Sort order.',
      placement: 'bottom',
      onBeforeStep: () => dispatchActivitiesTourPrepare('act-dir-controls'),
    },
    {
      id: 'act-dir-cards',
      targetSelector: '[data-tour="activities-list"]',
      title: 'Cards, Badges & Instant Event Actions',
      description:
        'Each activity shows color-coded Type, Level, and Role badges, normalized date ranges, credit/certificate indicators, and quick Pin, Event Link, Open, or Delete controls.',
      placement: 'top',
      onBeforeStep: () => dispatchActivitiesTourPrepare('act-dir-cards'),
    },
  ],
};

export const ACTIVITIES_WORKSPACE_TOUR: ModuleTourDefinition = {
  tourId: 'activities-workspace',
  title: 'Activities: Event Details, Certificate Ratio Preview & Documentation',
  subtitle:
    'Walk through organizer metadata, date guards, natural-ratio certificate thumbnails, rich summaries, and staged supporting files.',
  estimatedMinutes: '3–4 min',
  steps: [
    {
      id: 'act-ws-welcome',
      title: 'Inside the Activity Detail Workspace',
      description:
        'Every credential and proof document for an academic engagement lives together in this structured form (`demo-act-1`). Nothing you preview here writes to your real database.',
      placement: 'center',
      onBeforeStep: () => dispatchActivitiesTourPrepare('act-ws-welcome'),
    },
    {
      id: 'act-ws-header',
      targetSelector: '[data-tour="activities-detail-header"]',
      title: 'Pin Priority, Delete & Atomic Save Controls',
      description:
        'Highlight key milestones with Pin, safely delete obsolete entries, or click Save Changes to commit metadata, staged certificate files, and staged documentation attachments together.',
      placement: 'bottom',
      onBeforeStep: () => dispatchActivitiesTourPrepare('act-ws-header'),
    },
    {
      id: 'act-ws-basic',
      targetSelector: '[data-tour="activities-basic-section"]',
      title: 'Basic Information, Organizer & Location',
      description:
        'Record the canonical Event Title, organizing institution, external Event Link, and physical or hybrid location for audit-ready accreditation reporting.',
      placement: 'bottom',
      onBeforeStep: () => dispatchActivitiesTourPrepare('act-ws-basic'),
    },
    {
      id: 'act-ws-timeline',
      targetSelector: '[data-tour="activities-classification-section"]',
      title: 'Classification, Role & Validated Timeline',
      description:
        'Specify Activity Type (Conference, Workshop, Scholarship, Committee, Training), Recognition Level (Local to International), Assigned Role, and guarded Start/End dates.',
      placement: 'bottom',
      onBeforeStep: () => dispatchActivitiesTourPrepare('act-ws-timeline'),
    },
    {
      id: 'act-ws-cert',
      targetSelector: '[data-tour="activities-credentials-section"]',
      title: 'Certificate Number, Credit Points & Ratio-Matched Thumbnail',
      description:
        'Store your certificate code and SKP/SKS/JPL credits, then stage a PDF, JPG, or PNG certificate. The uploader renders a crisp preview preserving the file’s actual landscape or portrait aspect ratio—falling back to a clean placeholder only if needed—and uploads on Save.',
      placement: 'top',
      onBeforeStep: () => dispatchActivitiesTourPrepare('act-ws-cert'),
    },
    {
      id: 'act-ws-summary',
      targetSelector: '[data-tour="activities-summary-section"]',
      title: 'Rich-Text Activity Summary',
      description:
        'Document keynote topics, sessions chaired, institutional outcomes, and follow-up deliverables using structured rich-text formatting.',
      placement: 'top',
      onBeforeStep: () => dispatchActivitiesTourPrepare('act-ws-summary'),
    },
    {
      id: 'act-ws-docs',
      targetSelector: '[data-tour="activities-docs-section"]',
      title: 'Staged Documentation Folder & Instant Thumbnails',
      description:
        'Attach recording URLs or stage assignment letters (Surat Tugas), rundowns, photos, and presentation decks. Staged files display immediate thumbnails and only upload to cloud storage when you click Save Changes.',
      placement: 'top',
      onBeforeStep: () => dispatchActivitiesTourPrepare('act-ws-docs'),
    },
  ],
};
