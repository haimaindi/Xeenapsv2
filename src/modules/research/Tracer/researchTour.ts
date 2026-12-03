import { ModuleTourDefinition, TourSectionCatalogItem } from '@logic/types';

const dispatchResearchTourPrepare = async (
  stepId: string,
  waitMs = 180
): Promise<void> => {
  if (typeof window === 'undefined') return;
  await Promise.resolve();
  window.dispatchEvent(
    new CustomEvent('xeenaps-research-tour-prepare', { detail: { stepId } })
  );
  await new Promise((resolve) => window.setTimeout(resolve, waitMs));
};

export const RESEARCH_TOUR_SECTIONS: TourSectionCatalogItem[] = [
  {
    id: 'research-directory',
    orderLabel: '01',
    tourId: 'research-directory',
    title: 'Research Directory, Filters & Project Actions',
    description:
      'Search studies by label, title, domain, authors, or keywords; filter by milestone status; inspect timelines and progress bars; and open or delete records.',
    estimatedMinutes: '2 min',
    targetRoute: '/research',
    isAvailable: true,
  },
  {
    id: 'research-workspace',
    orderLabel: '02',
    tourId: 'research-workspace',
    title: 'Project Identity, Scientific Framework & Staged Documentation',
    description:
      'Manage research metadata, milestone sliders, research gaps, linked Publication outcomes, and deferred Documentation file uploads that preview instantly before saving.',
    estimatedMinutes: '3 min',
    targetRoute: '/research/demo-res-1',
    isAvailable: true,
  },
  {
    id: 'research-agenda-notes',
    orderLabel: '03',
    tourId: 'research-agenda-notes',
    title: '14-Day Task Agenda Heatmap & Chronological Notes Timeline',
    description:
      'Schedule time-boxed research tasks on the interactive 14-day workload heatmap, record expandable Completion Remarks, and launch the dedicated Research Note Editor.',
    estimatedMinutes: '3 min',
    targetRoute: '/research/demo-res-1',
    isAvailable: true,
  },
  {
    id: 'research-note-editor-page',
    orderLabel: '04',
    tourId: 'research-note-editor-page',
    title: 'Dedicated Full-Width Research Note Editor',
    description:
      'Write supervision logs and fieldwork analyses on a spacious independent editor page with persistent rich-text formatting and deferred thumbnail attachments.',
    estimatedMinutes: '2 min',
    targetRoute: '/research/demo-res-1/notes/demo-note-1',
    isAvailable: true,
  },
  {
    id: 'research-references',
    orderLabel: '05',
    tourId: 'research-references',
    title: 'Attached Library References & Unified Quotes Manager',
    description:
      'Link verified Library collections, jump directly to Notes & Quotes or single-paper Verbatim Search, generate APA/IEEE citations, and manage all pinned quotes.',
    estimatedMinutes: '3 min',
    targetRoute: '/research/demo-res-1',
    isAvailable: true,
  },
  {
    id: 'research-ref-notes-page',
    orderLabel: '06',
    tourId: 'research-ref-notes-page',
    title: 'Dedicated Reference Notes & Verbatim Quotes Studio',
    description:
      'Work comfortably on the full-width Reference Notes page to document relevance rationales, add manual excerpts, verify PDF pages inline, and craft academic paraphrases.',
    estimatedMinutes: '2 min',
    targetRoute: '/research/demo-res-1/references/demo-res-ref-1',
    isAvailable: true,
  },
  {
    id: 'research-quote-finder-page',
    orderLabel: '07',
    tourId: 'research-quote-finder-page',
    title: 'Full-Width Single-Reference Verbatim Quote Finder',
    description:
      'Focus deep scanning on one attached paper at a time with the interactive Games Loader, inspect verified page-numbered matches, verify in the viewer, and pin selected quotes.',
    estimatedMinutes: '2 min',
    targetRoute: '/research/demo-res-1/quotes/find',
    isAvailable: true,
  },
  {
    id: 'research-finance',
    orderLabel: '08',
    tourId: 'research-finance',
    title: 'Multi-Currency Research Ledger, FX Conversion & XLS/PDF Export',
    description:
      'Track credit grants and debit expenses across currency ledgers with dot-thousand FX conversion, staged receipts, and watermarked XLS & PDF exports.',
    estimatedMinutes: '3 min',
    targetRoute: '/research/demo-res-1',
    isAvailable: true,
  },
];

export const RESEARCH_DIRECTORY_TOUR: ModuleTourDefinition = {
  tourId: 'research-directory',
  title: 'Research: Directory & Project Tracking',
  subtitle:
    'Navigate active research projects, filter milestones by status, and launch workspaces using safe offline demo records.',
  estimatedMinutes: '2 min',
  steps: [
    {
      id: 'res-dir-welcome',
      title: 'Welcome to the Research Command Hub',
      description:
        'The Research module consolidates your entire empirical study lifecycle—identity, 14-day agenda, rich-text field notes, library evidence & verbatim quotes, deliverables, and multi-currency grants—into one unified hub.',
      placement: 'center',
      onBeforeStep: () => dispatchResearchTourPrepare('res-dir-welcome'),
    },
    {
      id: 'res-new-btn',
      targetSelector: '[data-tour="research-new-btn"]',
      title: 'Create a New Research Study',
      description:
        'Start a brand-new research record from scratch—or promote an existing concept directly from Brainstorming—complete with smart unsaved-change protection.',
      placement: 'bottom',
      onBeforeStep: () => dispatchResearchTourPrepare('res-new-btn'),
    },
    {
      id: 'res-toolbar',
      targetSelector: '[data-tour="research-toolbar"]',
      title: 'Multi-Field Search, Status Scoping & Sort',
      description:
        'Filter instantaneously across Label, Title, Domain, Authors, or Strategic Keywords, narrow rows by lifecycle status (In Progress, Completed, etc.), and sort by progress or timeline.',
      placement: 'bottom',
      onBeforeStep: () => dispatchResearchTourPrepare('res-toolbar'),
    },
    {
      id: 'res-table',
      targetSelector: '[data-tour="research-table"]',
      title: 'Study Overview, Dates, Milestone Bars & Output Count',
      description:
        'Each study displays its code badge, timeline window, visual milestone completion meter, and total linked publications or external deliverables.',
      placement: 'top',
      onBeforeStep: () => dispatchResearchTourPrepare('res-table'),
    },
    {
      id: 'res-row-actions',
      targetSelector: '[data-tour="research-row-actions"]',
      title: 'Quick Open & Safe Deletion',
      description:
        'Click Open (or any study title) to enter the full 6-tab Research Workspace, or remove obsolete drafts with confirmation safeguards.',
      placement: 'left',
      onBeforeStep: () => dispatchResearchTourPrepare('res-row-actions'),
    },
  ],
};

export const RESEARCH_WORKSPACE_TOUR: ModuleTourDefinition = {
  tourId: 'research-workspace',
  title: 'Research: Identity, Framework & Documentation',
  subtitle:
    'Configure scientific study identity, milestone sliders, linked publications, and staged documentation files.',
  estimatedMinutes: '3 min',
  steps: [
    {
      id: 'res-ws-welcome',
      title: 'Inside the Research Project Workspace',
      description:
        'Every Research Project features six specialized tabs built for long-term academic execution. This walkthrough runs safely on an offline demo dissertation project (`THESIS-2026`).',
      placement: 'center',
      onBeforeStep: () => dispatchResearchTourPrepare('res-ws-welcome'),
    },
    {
      id: 'res-ws-header',
      targetSelector: '[data-tour="research-detail-header"]',
      title: 'Sticky Workspace Controls & Save Guard',
      description:
        'Adjust overall study Status inline, view unsaved-change badges in real time, and click Save Changes—preventing accidental browser or route navigation loss.',
      placement: 'bottom',
      onBeforeStep: () => dispatchResearchTourPrepare('res-ws-header'),
    },
    {
      id: 'res-ws-tabs',
      targetSelector: '[data-tour="research-detail-tabs"]',
      title: '6-Tab Domain Architecture',
      description:
        'Switch seamlessly between Identity, To Do heatmap, rich-text Notes, References & Quotes, Finance Ledger, and Result & Documentation—each showing live item counters.',
      placement: 'bottom',
      onBeforeStep: () => dispatchResearchTourPrepare('res-ws-tabs'),
    },
    {
      id: 'res-identity-section',
      targetSelector: '[data-tour="research-identity-section"]',
      title: 'Identity, Timeline & Milestone Progress Slider',
      description:
        'Define your project Label, Category, target start/end dates, Author Team chips, and manual milestone completion percentage (kept cleanly independent from daily To Do counts).',
      placement: 'top',
      onBeforeStep: () => dispatchResearchTourPrepare('res-identity-section'),
    },
    {
      id: 'res-framework-section',
      targetSelector: '[data-tour="research-framework-section"]',
      title: 'Scientific Substance & Research Framework',
      description:
        'Capture your Full Title, Domain, Problem Justification, Research Gap, Investigation Questions, Methodology, Target Population, and Strategic Keywords in auto-expanding editors.',
      placement: 'top',
      onBeforeStep: () => dispatchResearchTourPrepare('res-framework-section'),
    },
    {
      id: 'res-result-pubs',
      targetSelector: '[data-tour="research-result-publications"]',
      title: 'Linked Publication Outputs & External Links',
      description:
        'Connect manuscripts tracked in the Publication module or attach external preprints, OSF registries, and conference drafts cleanly.',
      placement: 'bottom',
      onBeforeStep: () => dispatchResearchTourPrepare('res-result-pubs'),
    },
    {
      id: 'res-docs-section',
      targetSelector: '[data-tour="research-result-docs"]',
      title: 'Deferred Documentation Uploads (Thumbnail First, Upload on Save)',
      description:
        'Upload IRB permits, instruments, or datasets with instant local thumbnail previews (`Ready to upload`). Files never touch cloud storage until you click Save Changes, saving quota if you discard or edit.',
      placement: 'top',
      onBeforeStep: () => dispatchResearchTourPrepare('res-docs-section'),
    },
  ],
};

export const RESEARCH_AGENDA_NOTES_TOUR: ModuleTourDefinition = {
  tourId: 'research-agenda-notes',
  title: 'Research: 14-Day Agenda & Field Notes',
  subtitle:
    'Plan multi-day research milestones on the heatmap grid and record persistent rich-text lab/field notes.',
  estimatedMinutes: '3 min',
  steps: [
    {
      id: 'res-todo-toolbar',
      targetSelector: '[data-tour="research-todo-toolbar"]',
      title: '14-Day Agenda Window & Status Filter',
      description:
        'Switch between All, Active, and Done tasks; step across weeks with Prev / Today / Next; and monitor active workload counts without scrolling away.',
      placement: 'bottom',
      onBeforeStep: () => dispatchResearchTourPrepare('res-todo-toolbar'),
    },
    {
      id: 'res-todo-heatmap',
      targetSelector: '[data-tour="research-todo-heatmap"]',
      title: 'Interactive Heatmap Grid & Expandable Completion Remarks',
      description:
        'Check tasks done inline, click any task bar to edit dates or document detailed outcomes in the full-width, vertically expandable Completion Remarks field, or click a date column to schedule a new task.',
      placement: 'top',
      onBeforeStep: () => dispatchResearchTourPrepare('res-todo-heatmap'),
    },
    {
      id: 'res-todo-legend',
      targetSelector: '[data-tour="research-todo-legend"]',
      title: 'Urgency Color Signals (Active, Due Soon, Overdue, Done)',
      description:
        'End-boundary blocks automatically highlight Amber when due within 3 days, Rose when overdue, and Emerald once completed.',
      placement: 'top',
      onBeforeStep: () => dispatchResearchTourPrepare('res-todo-legend'),
    },
    {
      id: 'res-notes-toolbar',
      targetSelector: '[data-tour="research-notes-toolbar"]',
      title: 'Chronological Research Log & Independent Note Editor',
      description:
        'Search across saved note titles and findings, or click Add Note to open the spacious, full-width Research Note Editor page.',
      placement: 'bottom',
      onBeforeStep: () => dispatchResearchTourPrepare('res-notes-toolbar'),
    },
    {
      id: 'res-notes-timeline',
      targetSelector: '[data-tour="research-notes-timeline"]',
      title: 'Open, Review & Persistently Re-Edit Research Logs',
      description:
        'Click any note card or Open to launch its dedicated page with full rich-text content persistence and deferred thumbnail attachments.',
      placement: 'top',
      onBeforeStep: () => dispatchResearchTourPrepare('res-notes-timeline'),
    },
  ],
};

export const RESEARCH_NOTE_EDITOR_PAGE_TOUR: ModuleTourDefinition = {
  tourId: 'research-note-editor-page',
  title: 'Research: Dedicated Research Note Editor',
  subtitle:
    'Compose long-form supervision notes and fieldwork logs on an independent full-width page with deferred file thumbnails.',
  estimatedMinutes: '2 min',
  steps: [
    {
      id: 'res-noteed-welcome',
      title: 'Full-Width Research Note Studio',
      description:
        'Instead of a cramped popup dialog, every Research Note opens in an independent full-width workspace designed for comfortable long-form authoring across desktop and mobile viewports.',
      placement: 'center',
      onBeforeStep: () => dispatchResearchTourPrepare('res-noteed-welcome'),
    },
    {
      id: 'res-noteed-header',
      targetSelector: '[data-tour="research-note-editor-header"]',
      title: 'Sticky Header, Save Note & Unsaved-Change Guard',
      description:
        'Track live `Unsaved Changes` indicators, delete obsolete logs safely, or click Save Note—navigation guards protect your draft from accidental browser back or reload clicks.',
      placement: 'bottom',
      onBeforeStep: () => dispatchResearchTourPrepare('res-noteed-header'),
    },
    {
      id: 'res-noteed-canvas',
      targetSelector: '[data-tour="research-note-editor-canvas"]',
      title: 'Persistent Note Title, Timestamp & Rich-Text Canvas',
      description:
        'Edit your Note Title, Date & Time, and formatted rich-text body (`Bold`, lists, toggles). Saved formatting and headings hydrate reliably every time you reopen the note.',
      placement: 'top',
      onBeforeStep: () => dispatchResearchTourPrepare('res-noteed-canvas'),
    },
    {
      id: 'res-noteed-attachments',
      targetSelector: '[data-tour="research-note-editor-attachments"]',
      title: 'Deferred Attachment Thumbnails (Upload on Save)',
      description:
        'Attach IRB permits, instruments, or dataset links with instant local thumbnails (`Pending Upload`). Uploaded files never consume storage until you commit via Save Note.',
      placement: 'top',
      onBeforeStep: () => dispatchResearchTourPrepare('res-noteed-attachments'),
    },
  ],
};

export const RESEARCH_REFERENCES_TOUR: ModuleTourDefinition = {
  tourId: 'research-references',
  title: 'Research: Linked References & Quotes Manager',
  subtitle:
    'Organize literature grounding, open full-width study workspaces per paper, and manage paraphrased quotes.',
  estimatedMinutes: '3 min',
  steps: [
    {
      id: 'res-refs-welcome',
      targetSelector: '[data-tour="research-references-toolbar"]',
      title: 'Curated Project Literature Hub',
      description:
        'Link multiple Library items directly to your Research project, search linked titles/authors/notes, or launch Add from Library to expand your evidence base.',
      placement: 'bottom',
      onBeforeStep: () => dispatchResearchTourPrepare('res-refs-welcome'),
    },
    {
      id: 'res-refs-subtabs',
      targetSelector: '[data-tour="research-references-subtabs"]',
      title: 'Switch Between References & Quotes Manager',
      description:
        'Inspect attached papers one by one under Attached References, or switch to Quotes Manager to filter and copy all verified verbatim quotes collected across the entire project.',
      placement: 'bottom',
      onBeforeStep: () => dispatchResearchTourPrepare('res-refs-subtabs'),
    },
    {
      id: 'res-refs-list',
      targetSelector: '[data-tour="research-references-list"]',
      title: 'Attached Reference Cards & Relevance Previews',
      description:
        'Each row displays authors, publication year, saved quote count, and a live preview of your project-specific Relevance Note.',
      placement: 'top',
      onBeforeStep: () => dispatchResearchTourPrepare('res-refs-list'),
    },
    {
      id: 'res-refs-actions',
      targetSelector: '[data-tour="research-reference-row-actions"]',
      title: 'Dedicated Pages for Notes & Single-Paper Verbatim Finder',
      description:
        'Click Find Quotes to launch the full-width Single-Reference Verbatim Finder pre-targeted on that paper, or click Notes & Quotes to open its full-width Reference Notes page.',
      placement: 'left',
      onBeforeStep: () => dispatchResearchTourPrepare('res-refs-actions'),
    },
    {
      id: 'res-quotes-manager',
      targetSelector: '[data-tour="research-quotes-manager"]',
      title: 'Unified Quotes Manager Across All Papers',
      description:
        'Search saved verbatim quotes and paraphrases, filter by reference via dropdown, verify exact PDF pages, generate academic paraphrases, create citations, or copy cleanly.',
      placement: 'top',
      onBeforeStep: () => dispatchResearchTourPrepare('res-quotes-manager'),
    },
  ],
};

export const RESEARCH_REF_NOTES_PAGE_TOUR: ModuleTourDefinition = {
  tourId: 'research-ref-notes-page',
  title: 'Research: Dedicated Reference Notes & Quotes Studio',
  subtitle:
    'Work inside the independent full-width page for deep reading notes, manual excerpts, PDF verification, and academic paraphrasing.',
  estimatedMinutes: '2 min',
  steps: [
    {
      id: 'res-refnotes-welcome',
      title: 'Full-Width Reference Synthesis Studio',
      description:
        'Clicking Notes & Quotes opens a spacious independent page dedicated to a single linked paper—giving your relevance notes and long verbatim excerpts full reading room.',
      placement: 'center',
      onBeforeStep: () => dispatchResearchTourPrepare('res-refnotes-welcome'),
    },
    {
      id: 'res-refnotes-summary',
      targetSelector: '[data-tour="ref-notes-summary"]',
      title: 'Reference Abstract & Quick Viewer Access',
      description:
        'Review publication details and abstract inline, copy formatted citations via Cite, or launch Open Document to inspect the source file immediately.',
      placement: 'bottom',
      onBeforeStep: () => dispatchResearchTourPrepare('res-refnotes-summary'),
    },
    {
      id: 'res-refnotes-relevance',
      targetSelector: '[data-tour="ref-notes-relevance"]',
      title: 'Project Relevance Note',
      description:
        'Articulate specifically how this source anchors your methodology, gap, or discussion section—protected by unsaved-change navigation prompts until you click Save Notes.',
      placement: 'top',
      onBeforeStep: () => dispatchResearchTourPrepare('res-refnotes-relevance'),
    },
    {
      id: 'res-refnotes-manual',
      targetSelector: '[data-tour="ref-notes-manual-composer"]',
      title: 'Add Verbatim Quotes Manually',
      description:
        'Paste exact passages from printed sources or interviews along with an optional synthesis note, then append them straight into your reference quote list.',
      placement: 'top',
      onBeforeStep: () => dispatchResearchTourPrepare('res-refnotes-manual'),
    },
    {
      id: 'res-refnotes-quotes',
      targetSelector: '[data-tour="ref-notes-quotes-list"]',
      title: 'Verified Page Anchors, AI Paraphrase & Citations',
      description:
        'Inspect Page badges and Verified Verbatim tags, jump directly to that quote inside the Document Viewer (`Verify in Viewer`), paraphrase across languages and academic styles, or cite cleanly.',
      placement: 'left',
      onBeforeStep: () => dispatchResearchTourPrepare('res-refnotes-quotes'),
    },
    {
      id: 'res-refnotes-finder',
      targetSelector: '[data-tour="ref-notes-finder-btn"]',
      title: 'Jump Straight to Verbatim Quote Finder',
      description:
        'Need more evidence from this paper? Click Find Verbatim Quotes in the header to scan it deeply and pin newly verified excerpts back here.',
      placement: 'bottom',
      onBeforeStep: () => dispatchResearchTourPrepare('res-refnotes-finder'),
    },
  ],
};

export const RESEARCH_QUOTE_FINDER_PAGE_TOUR: ModuleTourDefinition = {
  tourId: 'research-quote-finder-page',
  title: 'Research: Single-Reference Verbatim Evidence Finder',
  subtitle:
    'Scan one Library reference deeply to extract verified, page-accurate verbatim quotes without truncation.',
  estimatedMinutes: '2 min',
  steps: [
    {
      id: 'res-qf-welcome',
      title: 'Dedicated Verbatim Evidence Finder Page',
      description:
        'Scanning one full-text academic paper at a time provides maximum context precision so every extracted quote preserves exact wording and page numbers.',
      placement: 'center',
      onBeforeStep: () => dispatchResearchTourPrepare('res-qf-welcome'),
    },
    {
      id: 'res-qf-selector',
      targetSelector: '[data-tour="quote-finder-ref-selector"]',
      title: 'Single-Reference Dropdown Selector',
      description:
        'Choose one attached Library paper from the dropdown selector. Papers marked Full Text Ready scan your extracted PDF content page by page.',
      placement: 'bottom',
      onBeforeStep: () => dispatchResearchTourPrepare('res-qf-selector'),
    },
    {
      id: 'res-qf-prompt',
      targetSelector: '[data-tour="quote-finder-prompt"]',
      title: 'Run Deep Scan with the Fullscreen Games Loader',
      description:
        'Describe the empirical finding, statistical result, or limitation to extract, then click Find Verbatim Quotes. While the scanner analyzes the paper, play Flappy or Snake in the Fullscreen Games Loader—or cancel anytime.',
      placement: 'bottom',
      onBeforeStep: () => dispatchResearchTourPrepare('res-qf-prompt'),
    },
    {
      id: 'res-qf-results',
      targetSelector: '[data-tour="quote-finder-results"]',
      title: 'Verify Word-for-Word, Discard Noise & Pin Selected',
      description:
        'Check `Page` badges and `Verify in Viewer` links before committing—select specific quotes (or Select All Found) and click Pin Selected in the sticky header or footer to save them to this reference.',
      placement: 'top',
      onBeforeStep: () => dispatchResearchTourPrepare('res-qf-results'),
    },
  ],
};

export const RESEARCH_FINANCE_TOUR: ModuleTourDefinition = {
  tourId: 'research-finance',
  title: 'Research: Multi-Currency Ledger, FX & Reports',
  subtitle:
    'Master cross-currency FX conversion with dot-thousand formatting, staged receipts, and watermarked XLS & PDF exports.',
  estimatedMinutes: '3 min',
  steps: [
    {
      id: 'res-fin-summary',
      targetSelector: '[data-tour="research-finance-summary"]',
      title: 'Independent Ledger Balance per Primary Currency',
      description:
        'Each currency ledger (`IDR`, `USD`, etc.) tracks Credit In, Debit Out, and Current Balance cleanly with 3-digit dot separators (`1.835.000`) and comma decimals.',
      placement: 'bottom',
      onBeforeStep: () => dispatchResearchTourPrepare('res-fin-summary'),
    },
    {
      id: 'res-fin-toolbar',
      targetSelector: '[data-tour="research-finance-toolbar"]',
      title: 'Filter Currency, Export XLS / PDF with Watermark & Add Entries',
      description:
        'Filter rows by Ledger Currency, search transaction descriptions, export formal reports in real `.xls` workbook (`Export XLS`) or landscape `PDF` (`Export PDF`) stamped with the `Xeenaps | Smart Personal Learning Platform` watermark, or click Add Transaction.',
      placement: 'bottom',
      onBeforeStep: () => dispatchResearchTourPrepare('res-fin-toolbar'),
    },
    {
      id: 'res-fin-ledger',
      targetSelector: '[data-tour="research-finance-ledger"]',
      title: 'Cross-Currency FX Conversion (e.g. 100 USD -> IDR 1.835.000)',
      description:
        'Set Post to Ledger Currency (e.g., `IDR`) and Transaction Currency (`USD`). Enter `100` USD and Exchange Rate `18.350` (`1 USD = 18.350 IDR`)—dots stay strictly 3-digit thousand separators even when backspacing—automatically posting `-IDR 1.835.000` with staged receipt previews.',
      placement: 'top',
      onBeforeStep: () => dispatchResearchTourPrepare('res-fin-ledger'),
    },
  ],
};
