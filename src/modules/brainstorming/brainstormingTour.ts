import { ModuleTourDefinition } from '@logic/types';

export interface BrainstormingTourSectionItem {
  id: string;
  orderLabel: string;
  tourId: string;
  title: string;
  description: string;
  estimatedMinutes: string;
  targetRoute: string;
  isAvailable: boolean;
}

const dispatchBrainstormingTourPrepare = async (
  stepId: string,
  waitMs = 150
): Promise<void> => {
  if (typeof window === 'undefined') return;
  await Promise.resolve();
  window.dispatchEvent(
    new CustomEvent('xeenaps-brainstorming-tour-prepare', { detail: { stepId } })
  );
  await new Promise((resolve) => window.setTimeout(resolve, waitMs));
};

const dispatchBrainstormingDetailTourPrepare = async (
  stepId: string,
  waitMs = 150
): Promise<void> => {
  if (typeof window === 'undefined') return;
  await Promise.resolve();
  window.dispatchEvent(
    new CustomEvent('xeenaps-brainstorming-detail-tour-prepare', {
      detail: { stepId },
    })
  );
  await new Promise((resolve) => window.setTimeout(resolve, waitMs));
};

export const BRAINSTORMING_TOUR_SECTIONS: BrainstormingTourSectionItem[] = [
  {
    id: 'workspace',
    orderLabel: '01',
    tourId: 'brainstorming-workspace',
    title: 'Brainstorming Workspace, Status Lifecycle & Directory',
    description:
      'Search sessions across labels and research gaps, filter by ideation status (Raw Idea to Ready for Research), sort cleanly, and use compact row actions.',
    estimatedMinutes: '2 min',
    targetRoute: '/brainstorming',
    isAvailable: true,
  },
  {
    id: 'ideation',
    orderLabel: '02',
    tourId: 'brainstorming-ideation',
    title: 'Ideation Studio, User-Owned Gap & AI Concept Synthesis',
    description:
      'Draft rough ideas while protecting your User-Owned Observed Gap, trigger multi-language AI synthesis, refine title proposals, discussion pillars, variables, and working abstracts.',
    estimatedMinutes: '3 min',
    targetRoute: '/brainstorming/demo-bs-1',
    isAvailable: true,
  },
  {
    id: 'literature',
    orderLabel: '03',
    tourId: 'brainstorming-literature',
    title: 'Literature Grounding, Query Curation & Research Promotion',
    description:
      'Execute single or parallel OpenAlex queries without losing curated papers, filter Open Access articles, capture scratchpad notes, and promote directly into a Research Project.',
    estimatedMinutes: '2 min',
    targetRoute: '/brainstorming/demo-bs-1',
    isAvailable: true,
  },
];

export const BRAINSTORMING_WORKSPACE_TOUR: ModuleTourDefinition = {
  tourId: 'brainstorming-workspace',
  title: 'Brainstorming: Workspace & Session Directory',
  subtitle:
    'Organize early research thoughts, monitor pillar and reference readiness, and jump straight into promoted Research Projects using safe demo data.',
  estimatedMinutes: '2 min',
  steps: [
    {
      id: 'bs-welcome',
      title: 'Pre-Research Ideation & Concept Lab',
      description:
        'Brainstorming helps you turn unstructured research curiosities into defensible academic concepts before committing to a full Research Project. Everything in this walkthrough uses isolated offline demo sessions.',
      placement: 'center',
      onBeforeStep: () => dispatchBrainstormingTourPrepare('bs-welcome'),
    },
    {
      id: 'bs-new-btn',
      targetSelector: '[data-tour="brainstorming-new-btn"]',
      title: 'Start a New Ideation Session',
      description:
        'Create a dedicated workspace for any topic or problem hypothesis. Each session tracks its lifecycle from Raw Idea and Exploring through Ready for Research or Archived.',
      placement: 'bottom',
      onBeforeStep: () => dispatchBrainstormingTourPrepare('bs-new-btn'),
    },
    {
      id: 'bs-toolbar',
      targetSelector: '[data-tour="brainstorming-toolbar"]',
      title: 'Instant Search, Status Filter & Sorting',
      description:
        'Filter sessions by Label, Rough Idea, Proposed Title, or Observed Gap; scope by Status (such as Exploring or Ready for Research); and sort by newest, oldest, or alphabetical title.',
      placement: 'bottom',
      onBeforeStep: () => dispatchBrainstormingTourPrepare('bs-toolbar'),
    },
    {
      id: 'bs-table',
      targetSelector: '[data-tour="brainstorming-table"]',
      title: 'Concept Overview, Pillars & Linked Research Shortcut',
      description:
        'Each row summarizes the Session Label, working Proposed Title, Gap snippet, Discussion Pillar count, Selected References ratio, and a direct Open Research link once promoted.',
      placement: 'top',
      onBeforeStep: () => dispatchBrainstormingTourPrepare('bs-table'),
    },
    {
      id: 'bs-row-actions',
      targetSelector: '[data-tour="brainstorming-row-actions"]',
      title: 'Compact Vertical Actions & Lookahead Pagination',
      description:
        'Star priority ideas to the top of your mental queue, Open the full Ideation Studio, or Delete obsolete drafts cleanly from a narrow right-aligned action stack.',
      placement: 'left',
      onBeforeStep: () => dispatchBrainstormingTourPrepare('bs-row-actions'),
    },
  ],
};

export const BRAINSTORMING_IDEATION_TOUR: ModuleTourDefinition = {
  tourId: 'brainstorming-ideation',
  title: 'Brainstorming: Ideation Studio & AI Synthesis',
  subtitle:
    'Walk through the 4-part Ideation Workspace: User-Owned Gap protection, AI synthesis, per-field translation/regeneration, and Discussion Pillars.',
  estimatedMinutes: '3 min',
  steps: [
    {
      id: 'bs-detail-welcome',
      title: 'Inside the Brainstorming Studio',
      description:
        'This workspace guides you from raw intuition to a structured conceptual roadmap. All changes shown here run on an isolated demo session (`demo-bs-1`) without writing to your database.',
      placement: 'center',
      onBeforeStep: () => dispatchBrainstormingDetailTourPrepare('bs-detail-welcome'),
    },
    {
      id: 'bs-detail-header',
      targetSelector: '[data-tour="brainstorming-detail-header"]',
      title: 'Lifecycle Status, Safe Save Guard & Research Promotion',
      description:
        'Switch Session Status inline, open an already-linked Research Project, Save Changes with automatic unsaved-navigation protection, or click Send to Research when ready.',
      placement: 'bottom',
      onBeforeStep: () => dispatchBrainstormingDetailTourPrepare('bs-detail-header'),
    },
    {
      id: 'bs-section-input',
      targetSelector: '[data-tour="brainstorming-section-input"]',
      title: 'Section 1: Rough Idea & User-Owned Observed Gap',
      description:
        'Capture your Session Label, Rough Idea, and Observed Gap. By strict academic guardrail, AI never invents or overwrites your Observed Gap—you verify and author the research gap yourself after checking real papers.',
      placement: 'bottom',
      onBeforeStep: () => dispatchBrainstormingDetailTourPrepare('bs-section-input'),
    },
    {
      id: 'bs-ai-synthesize',
      targetSelector: '[data-tour="brainstorming-ai-synthesize"]',
      title: 'Synthesize or Re-Synthesize with AI',
      description:
        'Click Synthesize with AI to choose your output language and generate exploration angles, problem framing, 3 tentative titles, variables, questions, methodology, discussion pillars, AND English OpenAlex search queries together.',
      placement: 'left',
      onBeforeStep: () => dispatchBrainstormingDetailTourPrepare('bs-ai-synthesize'),
    },
    {
      id: 'bs-title-proposals',
      targetSelector: '[data-tour="brainstorming-title-proposals"]',
      title: 'Tentative Title Proposals & Working Title Selection',
      description:
        'Compare AI-generated academic title options and click Use This Title to adopt one immediately—or customize your Chosen Proposed Academic Title directly below.',
      placement: 'top',
      onBeforeStep: () => dispatchBrainstormingDetailTourPrepare('bs-title-proposals'),
    },
    {
      id: 'bs-angles-framing',
      targetSelector: '[data-tour="brainstorming-angles-framing"]',
      title: 'Angles, Framing & Per-Field Copy / Translate / AI Generate',
      description:
        'Every field includes a dedicated toolbar to regenerate just that field with AI, copy clean text to clipboard, or translate into multiple academic languages while keeping the Original text switchable.',
      placement: 'top',
      onBeforeStep: () => dispatchBrainstormingDetailTourPrepare('bs-angles-framing'),
    },
    {
      id: 'bs-variables-methods',
      targetSelector: '[data-tour="brainstorming-variables-methods"]',
      title: 'Key Variables, Questions, Methodology & Target Scope',
      description:
        'Add or remove construct chips cleanly, refine line-by-line Investigation Questions, and align Methodology Options with your Targeted Population before designing instruments.',
      placement: 'top',
      onBeforeStep: () => dispatchBrainstormingDetailTourPrepare('bs-variables-methods'),
    },
    {
      id: 'bs-pillars',
      targetSelector: '[data-tour="brainstorming-pillars"]',
      title: 'Discussion Pillars, Strategic Keywords & Working Abstract',
      description:
        'Structure 3–5 editable Discussion Pillars outlining your analytical sub-topics, refine Strategic Keywords, and generate a cohesive Proposed Working Abstract when your framing stabilizes.',
      placement: 'top',
      onBeforeStep: () => dispatchBrainstormingDetailTourPrepare('bs-pillars'),
    },
  ],
};

export const BRAINSTORMING_LITERATURE_TOUR: ModuleTourDefinition = {
  tourId: 'brainstorming-literature',
  title: 'Brainstorming: Literature Explorer & Research Promotion',
  subtitle:
    'Test OpenAlex search queries, curate Open Access evidence, record scratchpad findings, and promote everything into a Research Project.',
  estimatedMinutes: '2 min',
  steps: [
    {
      id: 'bs-lit-welcome',
      title: 'Evidence-Grounded Validation Before Research',
      description:
        'Instead of relying on unverified AI citations, Section 3 and Section 4 connect your brainstormed concept directly to real OpenAlex & CrossRef publications so you can validate your gap.',
      placement: 'center',
      onBeforeStep: () => dispatchBrainstormingDetailTourPrepare('bs-lit-welcome'),
    },
    {
      id: 'bs-lit-queries',
      targetSelector: '[data-tour="brainstorming-lit-queries"]',
      title: 'Editable Search Queries: Single Run vs. Fetch All',
      description:
        'Click Fetch All Queries to sweep all AI queries in parallel, or refine individual Boolean/keyword queries and click Run Query (fetches up to 15 results and merges them cleanly without erasing unselected papers from other queries). Use Add Query to test your own search terms.',
      placement: 'top',
      onBeforeStep: () => dispatchBrainstormingDetailTourPrepare('bs-lit-queries'),
    },
    {
      id: 'bs-lit-filters',
      targetSelector: '[data-tour="brainstorming-lit-filters"]',
      title: 'All / Selected / Open Access Triage Tabs',
      description:
        'Switch instantly between All fetched papers, your curated Selected shortlist, or Open Access PDFs—and use Clear Unselected to tidy up noise once you have picked key papers.',
      placement: 'top',
      onBeforeStep: () => dispatchBrainstormingDetailTourPrepare('bs-lit-filters'),
    },
    {
      id: 'bs-lit-card',
      targetSelector: '[data-tour="brainstorming-lit-card"]',
      title: 'Reference Inspection & Selection for Research',
      description:
        'Expand abstracts inline, inspect citation counts and venues, open PDFs or DOIs in a new tab, and click Select for Research to include a publication in your final project bundle.',
      placement: 'top',
      onBeforeStep: () => dispatchBrainstormingDetailTourPrepare('bs-lit-card'),
    },
    {
      id: 'bs-scratchpad-promote',
      targetSelector: '[data-tour="brainstorming-scratchpad-promote"]',
      title: 'Scratchpad Notes, Readiness Summary & Send to Research',
      description:
        'Record contradictions or synthesis notes while reading papers, verify Discussion Pillars + Selected References + User-Owned Gap status in the Readiness Summary, and click Send to Research to create a linked Research Project and Library entries automatically.',
      placement: 'top',
      onBeforeStep: () => dispatchBrainstormingDetailTourPrepare('bs-scratchpad-promote'),
    },
  ],
};
