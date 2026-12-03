import { ModuleTourDefinition, TourSectionCatalogItem } from '@logic/types';

export type ReviewTourTab = 'screening' | 'matrix' | 'blueprint';

const dispatchReviewTourPrepare = async (
  stepId: string,
  tab?: ReviewTourTab,
  waitMs = 160
): Promise<void> => {
  if (typeof window === 'undefined') return;
  await Promise.resolve();
  window.dispatchEvent(
    new CustomEvent('xeenaps-review-tour-prepare', {
      detail: { stepId, tab },
    })
  );
  await new Promise((resolve) => window.setTimeout(resolve, waitMs));
};

export const LITERATURE_REVIEW_TOUR_SECTIONS: TourSectionCatalogItem[] = [
  {
    id: 'review-directory',
    orderLabel: '01',
    tourId: 'review-directory',
    title: 'Review Directory & Methodology Filters',
    description:
      'Create Systematic, Scoping, or Narrative review projects, filter by methodology, search protocols, and open multi-stage review workspaces.',
    estimatedMinutes: '2 min',
    targetRoute: '/research/literature-review',
    isAvailable: true,
  },
  {
    id: 'review-protocol',
    orderLabel: '02',
    tourId: 'review-protocol',
    title: 'Protocol Setup: PICO, Inclusion/Exclusion Rules & Highlighters',
    description:
      'Configure methodology, citation style, central research question, eligibility criteria, and include/exclude screening highlighter keywords.',
    estimatedMinutes: '2–3 min',
    targetRoute: '/research/literature-review/demo-rev-1/edit',
    isAvailable: true,
  },
  {
    id: 'review-screening',
    orderLabel: '03',
    tourId: 'review-screening',
    title: 'Tab 1: Title & Abstract Screening, PRISMA Counters & Save Guard',
    description:
      'Add eligible PDFs or import .ris/.bib/.csv batches, scan duplicates, triage Include/Maybe/Exclude instantaneously in memory, and commit safely with dirty guards.',
    estimatedMinutes: '3–4 min',
    targetRoute: '/research/literature-review/demo-rev-1',
    isAvailable: true,
  },
  {
    id: 'review-matrix',
    orderLabel: '04',
    tourId: 'review-matrix',
    title: 'Tab 2: Study Cards Matrix, Auto AI Routing & Dual Loaders',
    description:
      'Understand automatic compact vs long-text routing, batch extraction via Game Loader, single-row inline spinner extraction, and Manual Lock editing.',
    estimatedMinutes: '3–4 min',
    targetRoute: '/research/literature-review/demo-rev-1',
    isAvailable: true,
  },
  {
    id: 'review-blueprint',
    orderLabel: '05',
    tourId: 'review-blueprint',
    title: 'Tab 3: Corpus Analytics, Thematic Blueprints & CSL Exports',
    description:
      'Visualize year and coverage breakdowns, auto-cluster or build themes, synthesize citation-whitelisted outlines, and export Workbook/DOCX/PDF/RIS/BIB packages.',
    estimatedMinutes: '3–4 min',
    targetRoute: '/research/literature-review/demo-rev-1',
    isAvailable: true,
  },
];

export const REVIEW_PROTOCOL_TOUR: ModuleTourDefinition = {
  tourId: 'review-protocol',
  title: 'Literature Review: Protocol Configuration & Eligibility Criteria',
  subtitle:
    'Learn how to fill out your review protocol form cleanly using an isolated sample project before screening studies.',
  estimatedMinutes: '2–3 min',
  steps: [
    {
      id: 'rev-proto-welcome',
      title: 'Designing Your Review Protocol',
      description:
        'A rigorous Literature Review begins with a clear protocol. Here you define methodology, citation formatting, central question, eligibility boundaries, and screening highlighters without altering your saved workspace.',
      placement: 'center',
      onBeforeStep: () => dispatchReviewTourPrepare('rev-proto-welcome'),
    },
    {
      id: 'rev-proto-identity',
      targetSelector: '[data-tour="review-form-identity"]',
      title: 'Title, Methodology, Citation Style & Stage',
      description:
        'Enter a descriptive Project Title and pick Systematic, Scoping, or Narrative methodology. Citation Style controls live reference lists and manuscript exports, while Workflow Stage tracks your current phase.',
      placement: 'bottom',
      onBeforeStep: () => dispatchReviewTourPrepare('rev-proto-identity'),
    },
    {
      id: 'rev-proto-question',
      targetSelector: '[data-tour="review-form-question"]',
      title: 'Central Research Question (PICO / PEO)',
      description:
        'Formulate the overarching PICO or PEO question guiding this review. Both Study Card extraction and Thematic Blueprint synthesis align against this question.',
      placement: 'bottom',
      onBeforeStep: () => dispatchReviewTourPrepare('rev-proto-question'),
    },
    {
      id: 'rev-proto-criteria',
      targetSelector: '[data-tour="review-form-criteria"]',
      title: 'Inclusion & Exclusion Criteria',
      description:
        'Document explicit Inclusion rules (eligible populations, study designs, timeframe, measurable outcomes) and Exclusion rules (editorials, wrong cohorts, secondary reviews) to keep screening transparent and reproducible.',
      placement: 'top',
      onBeforeStep: () => dispatchReviewTourPrepare('rev-proto-criteria'),
    },
    {
      id: 'rev-proto-keywords',
      targetSelector: '[data-tour="review-form-keywords"]',
      title: 'Include & Exclude Highlighter Keywords',
      description:
        'Type keywords (e.g., RCT, clinical reasoning or editorial) and press Enter to register chips. During Title & Abstract Screening, matching terms highlight automatically inside candidate abstracts.',
      placement: 'top',
      onBeforeStep: () => dispatchReviewTourPrepare('rev-proto-keywords'),
    },
    {
      id: 'rev-proto-actions',
      targetSelector: '[data-tour="review-form-actions"]',
      title: 'Create / Save Protocol & Dirty Change Guard',
      description:
        'Click Create Review Project (or Save Changes when editing) to persist your protocol. Navigating away with unsubmitted edits triggers an Unsaved Protocol confirmation prompt.',
      placement: 'top',
      onBeforeStep: () => dispatchReviewTourPrepare('rev-proto-actions'),
    },
  ],
};

export const REVIEW_DIRECTORY_TOUR: ModuleTourDefinition = {
  tourId: 'review-directory',
  title: 'Literature Review: Directory & Review Protocols',
  subtitle:
    'Manage Systematic, Scoping, and Narrative review workspaces safely using isolated demo records.',
  estimatedMinutes: '2 min',
  steps: [
    {
      id: 'rev-dir-welcome',
      title: 'Welcome to Literature & Systematic Review',
      description:
        'This module guides your end-to-end evidence review—from PRISMA title/abstract screening to structured Study Card extraction, thematic clustering, and citation-formatted manuscript blueprints. Everything shown during this walkthrough uses offline demo data.',
      placement: 'center',
      onBeforeStep: () => dispatchReviewTourPrepare('rev-dir-welcome'),
    },
    {
      id: 'rev-dir-new',
      targetSelector: '[data-tour="review-new-btn"]',
      title: 'Create a New Review Protocol',
      description:
        'Click New Review Project to define your methodology (Systematic, Scoping, or Narrative), PICO/PEO central research question, inclusion/exclusion rules, highlighter keywords, and default citation style.',
      placement: 'bottom',
      onBeforeStep: () => dispatchReviewTourPrepare('rev-dir-new'),
    },
    {
      id: 'rev-dir-controls',
      targetSelector: '[data-tour="review-controls"]',
      title: 'Search & Methodology Filter',
      description:
        'Filter projects by review methodology or search instantly across project titles, research questions, and domain topics.',
      placement: 'bottom',
      onBeforeStep: () => dispatchReviewTourPrepare('rev-dir-controls'),
    },
    {
      id: 'rev-dir-list',
      targetSelector: '[data-tour="review-list"]',
      title: 'Review Workspaces & Quick Actions',
      description:
        'Each card displays methodology, current workflow stage, central question, and citation style. Open the workspace to screen literature, Edit Protocol anytime, or remove archived projects.',
      placement: 'top',
      onBeforeStep: () => dispatchReviewTourPrepare('rev-dir-list'),
    },
  ],
};

export const REVIEW_SCREENING_TOUR: ModuleTourDefinition = {
  tourId: 'review-screening',
  title: 'Literature Review: Screening, PRISMA & Dirty Save Guard',
  subtitle:
    'Triage candidate studies instantaneously with keyword highlighting, duplicate detection, and explicit Save Changes commit protection.',
  estimatedMinutes: '3–4 min',
  steps: [
    {
      id: 'rev-scr-welcome',
      title: 'Inside the Review Workspace (Screening Tab)',
      description:
        'The workspace tracks PRISMA screening, structured Study Cards, and synthesis Blueprints in one stateful session (`demo-rev-1`). No changes are written until you explicitly save.',
      placement: 'center',
      onBeforeStep: () => dispatchReviewTourPrepare('rev-scr-welcome', 'screening'),
    },
    {
      id: 'rev-scr-protocol',
      targetSelector: '[data-tour="review-protocol-strip"]',
      title: 'Protocol Strip & Stage Switcher',
      description:
        'Inspect methodology, workflow stage, citation style, and your central research question at a glance while switching seamlessly across Screening, Study Cards & Matrix, and Blueprint & Export.',
      placement: 'bottom',
      onBeforeStep: () => dispatchReviewTourPrepare('rev-scr-protocol', 'screening'),
    },
    {
      id: 'rev-scr-prisma',
      targetSelector: '[data-tour="review-prisma-strip"]',
      title: 'Real-Time PRISMA Flow Counters',
      description:
        'Watch Total Identified, Duplicates Flagged, Undecided, Maybe, Excluded, and Included counts (with PDF vs Abstract-Only breakdown) update instantaneously as you triage.',
      placement: 'bottom',
      onBeforeStep: () => dispatchReviewTourPrepare('rev-scr-prisma', 'screening'),
    },
    {
      id: 'rev-scr-toolbar',
      targetSelector: '[data-tour="review-screening-toolbar"]',
      title: 'Ingest Sources, Deduplicate & Filter',
      description:
        'Pull full-text PDFs directly from your Library, bulk-import .ris/.bib/.csv citation exports with 0 AI tokens, run deterministic DOI/title duplicate scanning, or slice records by screening status and coverage.',
      placement: 'bottom',
      onBeforeStep: () => dispatchReviewTourPrepare('rev-scr-toolbar', 'screening'),
    },
    {
      id: 'rev-scr-card',
      targetSelector: '[data-tour="review-screening-list"]',
      title: 'Instant Include / Maybe / Exclude & Highlighting',
      description:
        'Include and Exclude highlighter keywords stand out inside titles and abstracts. Clicking Include, Maybe, Exclude, choosing an Exclusion Reason, or saving a Reviewer Note updates locally in 0ms—without slow network delays or noisy debounces.',
      placement: 'top',
      onBeforeStep: () => dispatchReviewTourPrepare('rev-scr-card', 'screening'),
    },
    {
      id: 'rev-scr-save-guard',
      targetSelector: '[data-tour="review-save-area"]',
      title: 'Explicit Save Changes & Navigation Protection',
      description:
        'Whenever you modify screening decisions, study cards, or themes, Save Changes activates and protects your browser tab, Back navigation, and sidebar transitions so pending work is never lost accidentally.',
      placement: 'bottom',
      onBeforeStep: () => dispatchReviewTourPrepare('rev-scr-save-guard', 'screening'),
    },
  ],
};

export const REVIEW_MATRIX_TOUR: ModuleTourDefinition = {
  tourId: 'review-matrix',
  title: 'Literature Review: Study Cards, Auto AI Routing & Matrix',
  subtitle:
    'Extract structured methodology, findings, and verified verbatim quotes with automatic routing and dual progress loaders.',
  estimatedMinutes: '3–4 min',
  steps: [
    {
      id: 'rev-mat-welcome',
      title: 'Study Cards & Characteristics Matrix',
      description:
        'Every citation marked as Include flows into this matrix. Here you extract empirical metadata and inspect side-by-side study characteristics.',
      placement: 'center',
      onBeforeStep: () => dispatchReviewTourPrepare('rev-mat-welcome', 'matrix'),
    },
    {
      id: 'rev-mat-batch',
      targetSelector: '[data-tour="review-matrix-header"]',
      title: 'Smart Auto-Routing & Batch Game Loader',
      description:
        'The engine automatically selects the best pathway by source length—routing compact abstracts fast and using full-context handling for full-text PDFs with zero manual model setup. Running batch extraction opens the interactive Game Loader while cards stage safely into your dirty workspace.',
      placement: 'bottom',
      onBeforeStep: () => dispatchReviewTourPrepare('rev-mat-batch', 'matrix'),
    },
    {
      id: 'rev-mat-table',
      targetSelector: '[data-tour="review-matrix-table"]',
      title: 'Row Inspection, Manual Locking & Single-Item Spinner',
      description:
        'Inspect Coverage (Full-Text PDF vs Abstract-Only), attach missing PDFs inline, verify quoted page anchors, or trigger single-item Extract—which runs right inside the button with a clean spinner instead of interrupting your screen.',
      placement: 'top',
      onBeforeStep: () => dispatchReviewTourPrepare('rev-mat-table', 'matrix'),
    },
    {
      id: 'rev-mat-inspect',
      targetSelector: '[data-tour="review-matrix-table"]',
      title: 'Manual Edit & Overwrite Lock',
      description:
        'Click Inspect & Edit on any row to refine fields or review verbatim quote verification. Saving a manual edit marks the Study Card as Manual Locked and stages it for your explicit Save Changes commit.',
      placement: 'top',
      onBeforeStep: () => dispatchReviewTourPrepare('rev-mat-inspect', 'matrix'),
    },
  ],
};

export const REVIEW_BLUEPRINT_TOUR: ModuleTourDefinition = {
  tourId: 'review-blueprint',
  title: 'Literature Review: Analytics, Blueprints & CSL Exports',
  subtitle:
    'Synthesize thematic consensus, contradictions, and methodological gaps grounded strictly in whitelisted Study Cards.',
  estimatedMinutes: '3–4 min',
  steps: [
    {
      id: 'rev-bp-welcome',
      title: 'Synthesis Blueprint & Deterministic Exports',
      description:
        'Turn extracted Study Cards into publication-ready consensus matrices, contradiction maps, writing outlines, and deterministic CSL bibliographies.',
      placement: 'center',
      onBeforeStep: () => dispatchReviewTourPrepare('rev-bp-welcome', 'blueprint'),
    },
    {
      id: 'rev-bp-charts',
      targetSelector: '[data-tour="review-blueprint-charts"]',
      title: 'Zero-AI Corpus Breakdown Charts',
      description:
        'Publication Year and Evidence Coverage Integrity charts compute deterministically on your included studies without spending AI tokens.',
      placement: 'bottom',
      onBeforeStep: () => dispatchReviewTourPrepare('rev-bp-charts', 'blueprint'),
    },
    {
      id: 'rev-bp-themes',
      targetSelector: '[data-tour="review-blueprint-themes-header"]',
      title: 'Auto-Group or Manually Curate Synthesis Themes',
      description:
        'Click Auto-Group Themes to cluster included Study Cards automatically or add custom themes manually. New clusters, edits, and deletions stage locally until you click Save Changes.',
      placement: 'bottom',
      onBeforeStep: () => dispatchReviewTourPrepare('rev-bp-themes', 'blueprint'),
    },
    {
      id: 'rev-bp-cards',
      targetSelector: '[data-tour="review-blueprint-theme-list"]',
      title: 'Reassign Studies & Generate Grounded Blueprints',
      description:
        'Move papers between themes cleanly, then click Generate Blueprint on any theme to produce Consensus Findings, Contradictions & Tensions, Methodological Gaps, and Writing Outlines strictly bounded to whitelisted study IDs.',
      placement: 'top',
      onBeforeStep: () => dispatchReviewTourPrepare('rev-bp-cards', 'blueprint'),
    },
    {
      id: 'rev-bp-export',
      targetSelector: '[data-tour="review-blueprint-export"]',
      title: 'Client-Side Export Package & CSL Bibliography',
      description:
        'Download formatted Matrix Workbooks (.xlsx/.csv), Synthesis Blueprints (.docx/.pdf/.md), or citation bundles (.ris/.bib) alongside your live CSL reference list.',
      placement: 'top',
      onBeforeStep: () => dispatchReviewTourPrepare('rev-bp-export', 'blueprint'),
    },
  ],
};
