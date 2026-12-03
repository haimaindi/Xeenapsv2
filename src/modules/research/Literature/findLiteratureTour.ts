import { ModuleTourDefinition } from '@logic/types';

export interface FindLiteratureTourSectionItem {
  id: string;
  orderLabel: string;
  tourId: string;
  title: string;
  description: string;
  estimatedMinutes: string;
  targetRoute: string;
  isAvailable: boolean;
}

const dispatchFindLitTourPrepare = async (stepId: string, waitMs = 140): Promise<void> => {
  if (typeof window === 'undefined') return;
  await Promise.resolve();
  window.dispatchEvent(
    new CustomEvent('xeenaps-find-literature-tour-prepare', { detail: { stepId } })
  );
  await new Promise((resolve) => window.setTimeout(resolve, waitMs));
};

export const FIND_LITERATURE_TOUR_SECTIONS: FindLiteratureTourSectionItem[] = [
  {
    id: 'search-frameworks',
    orderLabel: '01',
    tourId: 'find-lit-search',
    title: 'Search Modes, Clinical Frameworks & Filters',
    description:
      'Use Standard Boolean search alongside PICO, PEO, and SPIDER frameworks, syntax helpers, publication year ranges, and Open Access filtering.',
    estimatedMinutes: '2 min',
    targetRoute: '/find-article',
    isAvailable: true,
  },
  {
    id: 'results-curation',
    orderLabel: '02',
    tourId: 'find-lit-results',
    title: 'Results Inspection, PDF Intake & Saved Literature',
    description:
      'Evaluate abstracts and citation metrics, follow the recommended PDF-first workflow into Library, save papers to shortlist, and export citations.',
    estimatedMinutes: '1–2 min',
    targetRoute: '/find-article',
    isAvailable: true,
  },
];

export const FIND_LITERATURE_SEARCH_TOUR: ModuleTourDefinition = {
  tourId: 'find-lit-search',
  title: 'Find Literature: Search & Frameworks',
  subtitle:
    'Master structured scholarly discovery across Standard, PICO, PEO, and SPIDER query builders with offline demo results.',
  estimatedMinutes: '2 min',
  steps: [
    {
      id: 'find-lit-welcome',
      title: 'Global Scholarly Literature Discovery',
      description:
        'Find Literature queries global open scholarly repositories right inside Xeenaps, prioritizing Open Access papers with direct PDF links. Throughout this tour, all searches and toggles run on safe demo fixtures.',
      placement: 'center',
      onBeforeStep: () => dispatchFindLitTourPrepare('find-lit-welcome'),
    },
    {
      id: 'find-lit-tabs',
      targetSelector: '[data-tour="find-lit-tabs"]',
      title: 'Search Workspace & Saved Shortlist Tabs',
      description:
        'Toggle seamlessly between Search (live discovery across repositories) and Saved (your persistent bookmark queue showing how many candidate papers you have shortlisted).',
      placement: 'bottom',
      onBeforeStep: () => dispatchFindLitTourPrepare('find-lit-tabs'),
    },
    {
      id: 'find-lit-mode-switcher',
      targetSelector: '[data-tour="find-lit-mode-switcher"]',
      title: 'Four Research Search Modes',
      description:
        'Pick Standard Search for keyword or Boolean expressions, or switch to PICO (Clinical/Quantitative), PEO (Qualitative/Observational), or SPIDER (Mixed/Qualitative synthesis) structured forms.',
      placement: 'bottom',
      onBeforeStep: () => dispatchFindLitTourPrepare('find-lit-mode-switcher'),
    },
    {
      id: 'find-lit-standard-syntax',
      targetSelector: '[data-tour="find-lit-standard-controls"]',
      title: 'Targeted Field Search & Boolean Syntax Guide',
      description:
        'Scope Standard Search to All Fields, Title Only, or Author Name. Open Boolean Guide anytime for quick examples of AND / OR / NOT, exact quotes ("..."), wildcard truncation (*), and ti: / au: prefixes.',
      placement: 'bottom',
      onBeforeStep: () => dispatchFindLitTourPrepare('find-lit-standard-syntax'),
    },
    {
      id: 'find-lit-pico-demo',
      targetSelector: '[data-tour="find-lit-framework-form"]',
      title: 'Live PICO / PEO / SPIDER Query Builder',
      description:
        'Fill in structured fields (such as Population, Intervention, Comparison, and Outcome) and Xeenaps automatically compiles a clean Boolean query preview you can copy or run with one click.',
      placement: 'bottom',
      onBeforeStep: () => dispatchFindLitTourPrepare('find-lit-pico-demo'),
    },
    {
      id: 'find-lit-filters-bar',
      targetSelector: '[data-tour="find-lit-filters-bar"]',
      title: 'Year Range, Sorting & Open Access Filter',
      description:
        'Constrain results by From–To publication years, sort by Most Relevant, Most Cited, or Newest Year, choose results per page (10/15/25), and toggle Open Access only to focus on freely downloadable PDFs.',
      placement: 'top',
      onBeforeStep: () => dispatchFindLitTourPrepare('find-lit-filters-bar'),
    },
  ],
};

export const FIND_LITERATURE_RESULTS_TOUR: ModuleTourDefinition = {
  tourId: 'find-lit-results',
  title: 'Find Literature: Results, Intake & Saved',
  subtitle:
    'Inspect abstracts, import papers into Library with full-text PDF guidance, and organize your Saved Literature shortlist.',
  estimatedMinutes: '1–2 min',
  steps: [
    {
      id: 'find-lit-results-list',
      targetSelector: '[data-tour="find-lit-results-list"]',
      title: 'Inspect Abstracts, Citations & Open Access Links',
      description:
        'Each result displays Open Access badges, publication year, citation count, authors, journal venue, and an expandable abstract (Read More / Hide Abstract). Click Open or the DOI link to inspect the publisher copy.',
      placement: 'top',
      onBeforeStep: () => dispatchFindLitTourPrepare('find-lit-results-list', 160),
    },
    {
      id: 'find-lit-add-btn',
      targetSelector: '[data-tour="find-lit-first-add-btn"]',
      title: 'Send Candidate Articles to Your Library',
      description:
        'Clicking Add to Library guides you through choosing the highest-quality ingestion path so your Mind Map, AI Explanation, and Question Bank work on complete text rather than abstract metadata alone.',
      placement: 'left',
      onBeforeStep: () => dispatchFindLitTourPrepare('find-lit-add-btn'),
    },
    {
      id: 'find-lit-pdf-modal',
      targetSelector: '[data-tour="find-lit-pdf-modal"]',
      title: 'PDF Upload Recommendation Dialog',
      description:
        'Click Open Source to download the original publisher PDF and upload it directly in Add Collection for full extraction—or click Add Metadata Only to prefill bibliographic fields immediately.',
      placement: 'right',
      onBeforeStep: () => dispatchFindLitTourPrepare('find-lit-pdf-modal', 180),
    },
    {
      id: 'find-lit-save-btn',
      targetSelector: '[data-tour="find-lit-first-save-btn"]',
      title: 'Shortlist Papers with Save',
      description:
        'Not ready to import a paper yet? Click Save to bookmark it into your persistent Saved Literature queue without cluttering your main Library.',
      placement: 'left',
      onBeforeStep: () => dispatchFindLitTourPrepare('find-lit-save-btn'),
    },
    {
      id: 'find-lit-saved-tab',
      targetSelector: '[data-tour="find-lit-saved-workspace"]',
      title: 'Manage & Cite Saved Literature',
      description:
        'Inside the Saved tab, search saved abstracts, filter by year range, sort by Newest Saved or Most Cited, copy formatted citations with one click, promote items to Library, or remove reviewed candidates.',
      placement: 'top',
      onBeforeStep: () => dispatchFindLitTourPrepare('find-lit-saved-tab', 180),
    },
  ],
};
