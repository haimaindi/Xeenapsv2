import { ModuleTourDefinition, TourSectionCatalogItem } from '@logic/types';

const dispatchCvTourPrepare = async (
  stepId: string,
  waitMs = 180
): Promise<void> => {
  if (typeof window === 'undefined') return;
  await Promise.resolve();
  window.dispatchEvent(
    new CustomEvent('xeenaps-cv-tour-prepare', { detail: { stepId } })
  );
  await new Promise((resolve) => window.setTimeout(resolve, waitMs));
};

export const CV_TOUR_SECTIONS: TourSectionCatalogItem[] = [
  {
    id: 'cv-directory',
    orderLabel: '01',
    tourId: 'cv-directory',
    title: 'CV Directory, Search, Template Filter & Quick Export',
    description:
      'Browse saved CV configurations, filter by layout template, launch Preview or Edit, and export print-ready PDFs on demand without storing duplicate PDF files.',
    estimatedMinutes: '1–2 min',
    targetRoute: '/cv-architect',
    isAvailable: true,
  },
  {
    id: 'cv-builder',
    orderLabel: '02',
    tourId: 'cv-builder',
    title: 'Curate Profile, Font Style, Color Theme & AI Statement',
    description:
      'Configure your CV title, template, typography, color palette, portrait option, multi-select source records with year-range filters, and grounded AI statement drafting.',
    estimatedMinutes: '2–3 min',
    targetRoute: '/cv-architect/demo-cv-1',
    isAvailable: true,
  },
  {
    id: 'cv-preview',
    orderLabel: '03',
    tourId: 'cv-preview',
    title: 'Live A4 Multi-Page Preview, Template Switcher & 1:1 PDF Export',
    description:
      'Inspect smart A4 page breaks, compare Modern, Academic, and Professional layouts live with custom fonts and colors, and print or download exact-parity PDFs.',
    estimatedMinutes: '2 min',
    targetRoute: '/cv-architect/demo-cv-1?mode=preview',
    isAvailable: true,
  },
];

export const CV_DIRECTORY_TOUR: ModuleTourDefinition = {
  tourId: 'cv-directory',
  title: 'CV Generator: Saved Versions & On-Demand Export',
  subtitle:
    'Organize tailored CV configurations for grants, tenure, or accreditation and render fresh PDFs anytime using safe demo records.',
  estimatedMinutes: '1–2 min',
  steps: [
    {
      id: 'cv-dir-welcome',
      title: 'Welcome to CV Generator',
      description:
        'CV Generator saves lightweight CV configurations—never static file uploads—so your Profile, Education, Career, Publications, and Activities stay reusable across unlimited CV versions.',
      placement: 'center',
      onBeforeStep: () => dispatchCvTourPrepare('cv-dir-welcome'),
    },
    {
      id: 'cv-dir-new-btn',
      targetSelector: '[data-tour="cv-dir-new-btn"]',
      title: 'Create a New Tailored CV',
      description:
        'Click New CV to assemble a fresh version for a specific grant call, faculty review, or conference bio without affecting your existing configurations.',
      placement: 'bottom',
      onBeforeStep: () => dispatchCvTourPrepare('cv-dir-new-btn'),
    },
    {
      id: 'cv-dir-filters',
      targetSelector: '[data-tour="cv-dir-filters"]',
      title: 'Search & Filter by Layout Template',
      description:
        'Search across CV titles or statement text and narrow results between Modern, Academic, and Professional templates.',
      placement: 'bottom',
      onBeforeStep: () => dispatchCvTourPrepare('cv-dir-filters'),
    },
    {
      id: 'cv-dir-list',
      targetSelector: '[data-tour="cv-dir-list"]',
      title: 'Saved CV Configurations',
      description:
        'Each row displays the active template, font and color choices, selected item counts across all four academic domains, and last-updated timestamp.',
      placement: 'top',
      onBeforeStep: () => dispatchCvTourPrepare('cv-dir-list'),
    },
    {
      id: 'cv-dir-actions',
      targetSelector: '[data-tour="cv-dir-actions"]',
      title: 'Preview, Edit, Download PDF & Delete',
      description:
        'Open the multi-page A4 Preview, jump straight to Configure mode, generate and download a fresh 1:1 PDF on the spot, or delete outdated versions cleanly.',
      placement: 'left',
      onBeforeStep: () => dispatchCvTourPrepare('cv-dir-actions'),
    },
  ],
};

export const CV_BUILDER_TOUR: ModuleTourDefinition = {
  tourId: 'cv-builder',
  title: 'CV Generator: Builder Configuration & Curation',
  subtitle:
    'Choose template, typography, and color palette, verify synced profile data, select records by year range, and generate your CV.',
  estimatedMinutes: '2–3 min',
  steps: [
    {
      id: 'cv-builder-welcome',
      title: 'Inside the CV Builder Workspace',
      description:
        'This guided tour uses an isolated demo dossier so you can inspect every styling, curation, and generation step without modifying your saved records.',
      placement: 'center',
      onBeforeStep: () => dispatchCvTourPrepare('cv-builder-welcome'),
    },
    {
      id: 'cv-builder-header',
      targetSelector: '[data-tour="cv-builder-header"]',
      title: 'Configure / Preview Switcher, Discard & Save CV',
      description:
        'Toggle between Configure and Preview anytime. Whenever you make edits, Discard and Save CV actions appear alongside automatic unsaved-changes protection.',
      placement: 'bottom',
      onBeforeStep: () => dispatchCvTourPrepare('cv-builder-header'),
    },
    {
      id: 'cv-builder-identity',
      targetSelector: '[data-tour="cv-builder-identity"]',
      title: 'Title, Template, Font Style, Color Theme & Photo',
      description:
        'Name your CV version, select Modern (Sidebar & Timeline), Academic (Editorial Rules), or Professional (Structured Tables), customize Font Style and Color Theme, and toggle your portrait photo.',
      placement: 'bottom',
      onBeforeStep: () => dispatchCvTourPrepare('cv-builder-identity'),
    },
    {
      id: 'cv-builder-profile',
      targetSelector: '[data-tour="cv-builder-profile"]',
      title: 'Smart Profile Identity Sync',
      description:
        'Your name, title, affiliation, contact channels, and academic researcher IDs (SINTA, Scopus, WoS, Google Scholar) sync directly from Profile—while private fields stay excluded.',
      placement: 'top',
      onBeforeStep: () => dispatchCvTourPrepare('cv-builder-profile'),
    },
    {
      id: 'cv-builder-sections',
      targetSelector: '[data-tour="cv-builder-sections"]',
      title: 'Curate Source Sections with Keyword & Year Filters',
      description:
        'Check only the Education, Career, Publications, and Activities relevant to your target audience. Publications and Activities include year-range filters plus one-click Select All or Clear.',
      placement: 'top',
      onBeforeStep: () => dispatchCvTourPrepare('cv-builder-sections'),
    },
    {
      id: 'cv-builder-statement',
      targetSelector: '[data-tour="cv-builder-statement"]',
      title: 'Professional Statement & Grounded AI Drafting',
      description:
        'Write a tailored executive summary manually or let AI draft one strictly grounded in the Profile, Education, Career, Publications, and Activities you checked above.',
      placement: 'top',
      onBeforeStep: () => dispatchCvTourPrepare('cv-builder-statement'),
    },
  ],
};

export const CV_PREVIEW_TOUR: ModuleTourDefinition = {
  tourId: 'cv-preview',
  title: 'CV Generator: Live A4 Preview & Exact PDF Export',
  subtitle:
    'Compare all three layouts in real time with smart A4 pagination, responsive scaling, browser printing, and deterministic PDF generation.',
  estimatedMinutes: '2 min',
  steps: [
    {
      id: 'cv-preview-welcome',
      title: 'Print-Parity A4 Multi-Page Preview',
      description:
        'Every page rendered here uses the exact same A4 pagination layout engine as the PDF exporter—ensuring headings never orphan, entries never split awkwardly, and tables repeat column headers cleanly.',
      placement: 'center',
      onBeforeStep: () => dispatchCvTourPrepare('cv-preview-welcome', 220),
    },
    {
      id: 'cv-preview-toolbar',
      targetSelector: '[data-tour="cv-preview-toolbar"]',
      title: 'Live Template, Font Style & Color Theme Controls',
      description:
        'Watch the A4 pages re-flow live across Modern, Academic, and Professional templates, or adjust Font Style and Color Theme directly from the preview toolbar.',
      placement: 'bottom',
      onBeforeStep: () => dispatchCvTourPrepare('cv-preview-toolbar', 220),
    },
    {
      id: 'cv-preview-sheet',
      targetSelector: '[data-tour="cv-preview-sheet"]',
      title: 'Smart A4 Pagination & Clean Page Breaks',
      description:
        'Each card represents an exact 595.28 × 841.89 pt A4 page with proportional typography, continuation headers, page counters, and consistent margins across every template.',
      placement: 'top',
      onBeforeStep: () => dispatchCvTourPrepare('cv-preview-sheet', 200),
    },
    {
      id: 'cv-preview-export',
      targetSelector: '[data-tour="cv-preview-export"]',
      title: 'Print CV or Download Exact-Parity PDF',
      description:
        'Use Print CV for crisp browser-native printing or Download PDF to generate a fresh, vector-clean A4 PDF on demand with zero server file storage overhead.',
      placement: 'bottom',
      onBeforeStep: () => dispatchCvTourPrepare('cv-preview-export', 180),
    },
  ],
};
