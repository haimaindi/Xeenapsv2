import { ModuleTourDefinition } from '@logic/types';

export interface QuestionBankTourSectionItem {
  id: string;
  orderLabel: string;
  tourId: string;
  title: string;
  description: string;
  estimatedMinutes: string;
  targetRoute: string;
  isAvailable: boolean;
}

const dispatchQbTourPrepare = async (stepId: string, waitMs = 150): Promise<void> => {
  if (typeof window === 'undefined') return;
  await Promise.resolve();
  window.dispatchEvent(
    new CustomEvent('xeenaps-qb-tour-prepare', { detail: { stepId } })
  );
  await new Promise((resolve) => window.setTimeout(resolve, waitMs));
};

const dispatchQbDetailTourPrepare = async (stepId: string, waitMs = 150): Promise<void> => {
  if (typeof window === 'undefined') return;
  await Promise.resolve();
  window.dispatchEvent(
    new CustomEvent('xeenaps-qb-detail-tour-prepare', { detail: { stepId } })
  );
  await new Promise((resolve) => window.setTimeout(resolve, waitMs));
};

export const QUESTION_BANK_TOUR_SECTIONS: QuestionBankTourSectionItem[] = [
  {
    id: 'workspace',
    orderLabel: '01',
    tourId: 'qb-workspace',
    title: 'Question Bank, Bloom Filters, Drafts & Groups',
    description:
      'Filter questions by source document and Bloom’s Taxonomy (C1–C6), manage Unsaved AI Drafts, organize custom Question Groups, and run bulk actions.',
    estimatedMinutes: '2 min',
    targetRoute: '/questions',
    isAvailable: true,
  },
  {
    id: 'workflows',
    orderLabel: '02',
    tourId: 'qb-workflows',
    title: 'AI Question Generation, CBT Setup & Group Creation',
    description:
      'Pick any Library document to generate Bloom-calibrated multiple-choice questions, configure CBT Exam Simulations, and build custom Question Groups.',
    estimatedMinutes: '2 min',
    targetRoute: '/questions',
    isAvailable: true,
  },
  {
    id: 'detail',
    orderLabel: '03',
    tourId: 'qb-detail',
    title: 'Question Details, Verbatim Evidence & Inline Editor',
    description:
      'Inspect 5-option rationales, verify verbatim source quotes inside the original PDF viewer, and edit stems, keys, or distractors inline.',
    estimatedMinutes: '1–2 min',
    targetRoute: '/questions/demo-q-1',
    isAvailable: true,
  },
];

export const QB_WORKSPACE_TOUR: ModuleTourDefinition = {
  tourId: 'qb-workspace',
  title: 'Question Bank: Workspace & Groups',
  subtitle:
    'Organize compiled questions, review unsaved AI drafts, filter by Bloom level, and structure Question Groups using safe demo data.',
  estimatedMinutes: '2 min',
  steps: [
    {
      id: 'qb-welcome',
      title: 'Master Question Bank & Exam Vault',
      description:
        'Question Bank centralizes all saved and draft multiple-choice questions generated across your Library. Every question preserves 5-option rationales and verbatim PDF evidence. This tour runs completely offline with safe sample items.',
      placement: 'center',
      onBeforeStep: () => dispatchQbTourPrepare('qb-welcome'),
    },
    {
      id: 'qb-view-switcher',
      targetSelector: '[data-tour="qb-view-switcher"]',
      title: 'Switch Between All Questions & Question Groups',
      description:
        'Browse every compiled question in one master feed (All Questions), or switch to Question Groups to organize exams, quizzes, and module drills cleanly.',
      placement: 'bottom',
      onBeforeStep: () => dispatchQbTourPrepare('qb-view-switcher'),
    },
    {
      id: 'qb-filter-bar',
      targetSelector: '[data-tour="qb-filter-bar"]',
      title: 'Search, Source Document Picker & Bloom C1–C6 Filter',
      description:
        'Search question stems, topics, or quoted evidence; scope to any Source Document; and filter immediately across Bloom’s Taxonomy levels (C1 Remember through C6 Create).',
      placement: 'bottom',
      onBeforeStep: () => dispatchQbTourPrepare('qb-filter-bar'),
    },
    {
      id: 'qb-drafts-banner',
      targetSelector: '[data-tour="qb-drafts-banner"]',
      title: 'Unsaved AI Drafts Review Tray',
      description:
        'Questions generated here appear first as Unsaved Drafts in Local Memory. Resume CBT Simulation to test-drive them, inspect Details, check checkboxes, and click Save Selected—or Discard unwanted items without cluttering your database.',
      placement: 'bottom',
      onBeforeStep: () => dispatchQbTourPrepare('qb-drafts-banner'),
    },
    {
      id: 'qb-first-row',
      targetSelector: '[data-tour="qb-first-row"]',
      title: 'Row Actions & Batch Selection Bar',
      description:
        'Select items to activate batch Simulate Selected, Export Selected, Add to Group, and Delete Permanently—or use quick row actions (Details, Verify PDF, Simulate, Export, Add to Group).',
      placement: 'top',
      onBeforeStep: () => dispatchQbTourPrepare('qb-first-row'),
    },
    {
      id: 'qb-groups-grid',
      targetSelector: '[data-tour="qb-groups-grid"]',
      title: 'Organize, Pin, Simulate & Export Question Groups',
      description:
        'In Question Groups, Pin key exam sets, edit metadata, Open Group to curate members, or launch full-group CBT Simulation and Word/PDF/Excel/CSV Export with one click.',
      placement: 'top',
      onBeforeStep: () => dispatchQbTourPrepare('qb-groups-grid', 160),
    },
  ],
};

export const QB_WORKFLOWS_TOUR: ModuleTourDefinition = {
  tourId: 'qb-workflows',
  title: 'Question Bank: Generate, Simulate & Group',
  subtitle:
    'Walk through the three core workflows: selecting a Library document for AI generation, configuring CBT simulations, and creating Question Groups.',
  estimatedMinutes: '2 min',
  steps: [
    {
      id: 'qb-header-actions',
      targetSelector: '[data-tour="qb-header-actions"]',
      title: 'Top Action Controls',
      description:
        'From the top bar you can Simulate View or Export View for the current filtered list, create a New Question Group, or launch Generate Questions on any document in your Library.',
      placement: 'bottom',
      onBeforeStep: () => dispatchQbTourPrepare('qb-header-actions'),
    },
    {
      id: 'qb-gen-picker-modal',
      targetSelector: '[data-tour="qb-gen-picker-modal"]',
      title: 'Step 1: Pick Any Source Document',
      description:
        'Clicking Generate Questions opens the searchable Library Picker. Pick a collection with extracted text, preview its title and metadata, and proceed to exam calibration.',
      placement: 'right',
      onBeforeStep: () => dispatchQbTourPrepare('qb-gen-picker-modal', 180),
    },
    {
      id: 'qb-gen-setup-modal',
      targetSelector: '[data-tour="library-qb-setup-modal"]',
      title: 'Step 2: Configure Bloom Taxonomy & Prompt',
      description:
        'Target Specific Bloom levels (C1–C6), All Levels, or Random mix; set question count, output language, topic label, and optional focus instructions before generating grounded drafts.',
      placement: 'right',
      onBeforeStep: () => dispatchQbTourPrepare('qb-gen-setup-modal', 180),
    },
    {
      id: 'qb-sim-setup-modal',
      targetSelector: '[data-tour="library-qb-setup-modal"]',
      title: 'CBT Focus Mode Configuration',
      description:
        'Before launching distraction-free CBT Focus Mode on any view, group, or selection, toggle whether final scoring & review telemetry should be shown and whether questions should be shuffled.',
      placement: 'right',
      onBeforeStep: () => dispatchQbTourPrepare('qb-sim-setup-modal', 180),
    },
    {
      id: 'qb-group-modal',
      targetSelector: '[data-tour="qb-group-modal"]',
      title: 'Create & Color-Code Question Groups',
      description:
        'Click New Question Group to bundle related questions into named exam sets (for example, "Midterm Exam Pool — Neural Networks") with custom scope notes and color markers.',
      placement: 'right',
      onBeforeStep: () => dispatchQbTourPrepare('qb-group-modal', 180),
    },
  ],
};

export const QB_DETAIL_TOUR: ModuleTourDefinition = {
  tourId: 'qb-detail',
  title: 'Question Bank: Question Details & Editor',
  subtitle:
    'Inspect option rationales, verify verbatim source quotes inside the original PDF, and edit questions inline.',
  estimatedMinutes: '1–2 min',
  steps: [
    {
      id: 'qb-detail-header',
      targetSelector: '[data-tour="qb-detail-header"]',
      title: 'Question Metadata & Detail Actions',
      description:
        'Review the Bloom level, topic label, language, and source Library document at a glance. From this bar you can Edit inline, Simulate in CBT Focus Mode, Export, or Delete.',
      placement: 'bottom',
      onBeforeStep: () => dispatchQbDetailTourPrepare('qb-detail-header', 180),
    },
    {
      id: 'qb-detail-options',
      targetSelector: '[data-tour="qb-detail-options"]',
      title: 'Stem & Full 5-Option Diagnostic Rationales',
      description:
        'Every item includes a clear academic stem, the highlighted Correct answer with justification, and specific explanations for why each distractor (B–E) is incorrect.',
      placement: 'top',
      onBeforeStep: () => dispatchQbDetailTourPrepare('qb-detail-options'),
    },
    {
      id: 'qb-detail-evidence',
      targetSelector: '[data-tour="qb-detail-evidence"]',
      title: 'Verbatim Source Evidence & PDF Verification',
      description:
        'Inspect the exact verbatim quote, page number, and section heading that justify the correct answer—and click Verify in Viewer to jump directly to that highlighted passage inside the PDF.',
      placement: 'top',
      onBeforeStep: () => dispatchQbDetailTourPrepare('qb-detail-evidence'),
    },
    {
      id: 'qb-detail-edit',
      targetSelector: '[data-tour="qb-detail-edit-area"]',
      title: 'Full Inline Editor for Calibration',
      description:
        'Click Edit to modify Bloom level, topic label, question stem, option wording, click any option key (A–E) to reassign the correct answer, update rationales, and refine the verbatim quote.',
      placement: 'top',
      onBeforeStep: () => dispatchQbDetailTourPrepare('qb-detail-edit', 180),
    },
  ],
};
