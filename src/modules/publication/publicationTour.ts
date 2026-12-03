import { ModuleTourDefinition, TourSectionCatalogItem } from '@logic/types';

const dispatchPublicationTourPrepare = async (
  stepId: string,
  waitMs = 160
): Promise<void> => {
  if (typeof window === 'undefined') return;
  await Promise.resolve();
  window.dispatchEvent(
    new CustomEvent('xeenaps-publication-tour-prepare', { detail: { stepId } })
  );
  await new Promise((resolve) => window.setTimeout(resolve, waitMs));
};

export const PUBLICATION_TOUR_SECTIONS: TourSectionCatalogItem[] = [
  {
    id: 'publication-directory',
    orderLabel: '01',
    tourId: 'publication-directory',
    title: 'Publication Directory, Multi-Filter Search & Citations',
    description:
      'Filter manuscripts and scholarly outputs by Type, Status, Indexing, Year, or Pinned priority; generate APA/Vancouver citations in one click; and launch workspaces safely.',
    estimatedMinutes: '2–3 min',
    targetRoute: '/publication',
    isAvailable: true,
  },
  {
    id: 'publication-workspace',
    orderLabel: '02',
    tourId: 'publication-workspace',
    title: 'Manuscript Metadata, Crossref Auto-Fetch & Staged Vault',
    description:
      'Track ordered Author Roles, import bibliographic fields from DOI via Crossref, record submission-to-publication milestones, and stage supporting file thumbnails before Save.',
    estimatedMinutes: '3–4 min',
    targetRoute: '/publication/demo-pub-1',
    isAvailable: true,
  },
];

export const PUBLICATION_DIRECTORY_TOUR: ModuleTourDefinition = {
  tourId: 'publication-directory',
  title: 'Publication: Scholarly Output Registry',
  subtitle:
    'Search manuscripts, monitor peer-review statuses, copy formatted citations, and organize published and under-review outputs using safe demo records.',
  estimatedMinutes: '2–3 min',
  steps: [
    {
      id: 'pub-dir-welcome',
      title: 'Welcome to the Publication Registry',
      description:
        'Publication centralizes your journal articles, conference proceedings, books, book chapters, and intellectual property (HKI) from early draft to final indexing. All records shown here run safely on offline demo fixtures.',
      placement: 'center',
      onBeforeStep: () => dispatchPublicationTourPrepare('pub-dir-welcome'),
    },
    {
      id: 'pub-dir-add',
      targetSelector: '[data-tour="publication-new-btn"]',
      title: 'Register a New Publication',
      description:
        'Click Add Publication to create a clean record manually or auto-populate its bibliographic fields via a DOI lookup. New records inherit smart defaults from your Profile.',
      placement: 'bottom',
      onBeforeStep: () => dispatchPublicationTourPrepare('pub-dir-add'),
    },
    {
      id: 'pub-dir-toolbar',
      targetSelector: '[data-tour="publication-toolbar"]',
      title: 'Instant Search & Five-Axis Filtering',
      description:
        'Filter instantaneously by Title, Authors, Venue, DOI, or Keywords; combine Type, Peer-Review Status, Indexing (Scopus, SINTA, Web of Science), Year, Sort Order, and Pinned focus.',
      placement: 'bottom',
      onBeforeStep: () => dispatchPublicationTourPrepare('pub-dir-toolbar'),
    },
    {
      id: 'pub-dir-list',
      targetSelector: '[data-tour="publication-list"]',
      title: 'Structured Output Directory & Row Insights',
      description:
        'Inspect ordered author lists, publisher venues, indexing/quartile badges, publication year, and color-coded status tags across responsive mobile cards or desktop tables.',
      placement: 'top',
      onBeforeStep: () => dispatchPublicationTourPrepare('pub-dir-list'),
    },
    {
      id: 'pub-dir-actions',
      targetSelector: '[data-tour="publication-row-actions"]',
      title: 'One-Click Citations, Direct Links, Pin & Delete',
      description:
        'Copy ready-to-paste APA or Vancouver citations via Cite, jump directly to published DOIs via Link, pin key outputs, or safely delete drafts with confirmation prompts.',
      placement: 'left',
      onBeforeStep: () => dispatchPublicationTourPrepare('pub-dir-actions'),
    },
  ],
};

export const PUBLICATION_WORKSPACE_TOUR: ModuleTourDefinition = {
  tourId: 'publication-workspace',
  title: 'Publication: Detail Workspace & Staged Documentation',
  subtitle:
    'Walk through structured authorship, DOI metadata auto-fetch, peer-review timelines, and thumbnail-staged LoA/manuscript documentation.',
  estimatedMinutes: '3–4 min',
  steps: [
    {
      id: 'pub-ws-welcome',
      title: 'Inside the Publication Detail Workspace',
      description:
        'Everything needed to archive, cite, and audit a scholarly output lives on this structured workspace (`demo-pub-1`) with built-in unsaved-change protection.',
      placement: 'center',
      onBeforeStep: () => dispatchPublicationTourPrepare('pub-ws-welcome'),
    },
    {
      id: 'pub-ws-header',
      targetSelector: '[data-tour="publication-detail-header"]',
      title: 'Status Switcher, Citation Modal, Pin & Dirty Guard',
      description:
        'Update peer-review progress inline from Draft through Published, launch the APA/Vancouver Citation Modal anytime, Pin key records, or commit all edits via Save Changes.',
      placement: 'bottom',
      onBeforeStep: () => dispatchPublicationTourPrepare('pub-ws-header'),
    },
    {
      id: 'pub-ws-identity',
      targetSelector: '[data-tour="publication-identity-card"]',
      title: 'Main Identity & Complete Title',
      description:
        'Capture your full canonical manuscript title cleanly with an auto-expanding field so long multi-clause titles always remain readable and scannable.',
      placement: 'bottom',
      onBeforeStep: () => dispatchPublicationTourPrepare('pub-ws-identity'),
    },
    {
      id: 'pub-ws-classification',
      targetSelector: '[data-tour="publication-classification-card"]',
      title: 'Classification, Indexing & Ordered Authorship',
      description:
        'Assign Output Type, Research Domain, Venue, Affiliation, Indexing, and Quartile/Rank—then reorder contributors and assign First, Corresponding, or Co-Author roles.',
      placement: 'right',
      onBeforeStep: () => dispatchPublicationTourPrepare('pub-ws-classification'),
    },
    {
      id: 'pub-ws-metadata',
      targetSelector: '[data-tour="publication-metadata-card"]',
      title: 'DOI Crossref Auto-Fetch & Milestone Dates',
      description:
        'Enter any DOI and click Auto-Fetch Metadata to import Title, Authors, Venue, ISSN/ISBN, Volume/Issue/Pages, Year, and Abstract automatically, alongside Submission, Acceptance, and Published dates.',
      placement: 'left',
      onBeforeStep: () => dispatchPublicationTourPrepare('pub-ws-metadata'),
    },
    {
      id: 'pub-ws-substance',
      targetSelector: '[data-tour="publication-substance-card"]',
      title: 'Abstract, Strategic Keywords & Process Remarks',
      description:
        'Archive abstracts, searchable keyword chips, and internal reviewer-response notes or APC status updates so editorial history stays linked to the manuscript.',
      placement: 'top',
      onBeforeStep: () => dispatchPublicationTourPrepare('pub-ws-substance'),
    },
    {
      id: 'pub-ws-docs',
      targetSelector: '[data-tour="publication-docs-card"]',
      title: 'Staged Documentation Thumbnails & Safe Storage Commit',
      description:
        'Attach OJS/drive links or stage PDFs, LoA letters, and certificates. Uploaded files generate instant local thumbnails first and only commit to cloud storage when you click Save—so discarding never leaves orphan files.',
      placement: 'top',
      onBeforeStep: () => dispatchPublicationTourPrepare('pub-ws-docs'),
    },
  ],
};
