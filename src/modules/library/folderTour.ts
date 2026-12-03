import { ModuleTourDefinition } from '@logic/types';

export interface FolderTourSectionItem {
  id: string;
  orderLabel: string;
  tourId: string;
  title: string;
  description: string;
  estimatedMinutes: string;
  targetRoute: string;
  isAvailable: boolean;
}

const dispatchFolderTourPrepare = async (stepId: string, waitMs = 130): Promise<void> => {
  if (typeof window === 'undefined') return;
  await Promise.resolve();
  window.dispatchEvent(
    new CustomEvent('xeenaps-folder-tour-prepare', { detail: { stepId } })
  );
  await new Promise((resolve) => window.setTimeout(resolve, waitMs));
};

export const FOLDER_TOUR_SECTIONS: FolderTourSectionItem[] = [
  {
    id: 'workspace',
    orderLabel: '01',
    tourId: 'folders-workspace',
    title: 'Folder Workspace, Sorting & Creation',
    description:
      'Organize references into color-coded folders without duplicating files, switch between Grid and List layouts, pin priority courses, and create folders.',
    estimatedMinutes: '1–2 min',
    targetRoute: '/folders',
    isAvailable: true,
  },
  {
    id: 'contents',
    orderLabel: '02',
    tourId: 'folders-contents',
    title: 'Inside Folders, Subfolders & Bulk Curation',
    description:
      'Navigate nested subfolders via breadcrumbs, link existing Library collections into folders, filter items, and run batch folder actions safely.',
    estimatedMinutes: '2 min',
    targetRoute: '/folders',
    isAvailable: true,
  },
];

export const FOLDERS_WORKSPACE_TOUR: ModuleTourDefinition = {
  tourId: 'folders-workspace',
  title: 'Folders: Workspace & Creation',
  subtitle:
    'Learn how Xeenaps organizes papers and learning materials into virtual folders with zero duplicate storage.',
  estimatedMinutes: '1–2 min',
  steps: [
    {
      id: 'folders-welcome',
      title: 'Virtual Folders Without Duplication',
      description:
        'Folders act like smart playlists for your Library. You can place the same paper inside multiple course, thesis, or reading folders without ever duplicating files or consuming extra storage quota. All tour previews run on safe demo data.',
      placement: 'center',
      onBeforeStep: () => dispatchFolderTourPrepare('folders-welcome'),
    },
    {
      id: 'folders-search-sort',
      targetSelector: '[data-tour="folders-search-bar"]',
      title: 'Search & Sort Folders',
      description:
        'Search across folder names and descriptions, or pick a sort preset from the dropdown—Last Edited (Newest/Oldest), Created Date, or Name (A–Z / Z–A). Pinned folders stay prioritized for instant access.',
      placement: 'bottom',
      onBeforeStep: () => dispatchFolderTourPrepare('folders-search-sort'),
    },
    {
      id: 'folders-view-toggle',
      targetSelector: '[data-tour="folders-view-toggle"]',
      title: 'Grid & List View Modes',
      description:
        'Switch between Grid cards (showing accent colors, item counts, subfolder counts, and descriptions) and a compact sortable List table depending on how many folders you manage.',
      placement: 'bottom',
      onBeforeStep: () => dispatchFolderTourPrepare('folders-view-toggle'),
    },
    {
      id: 'folders-list-preview',
      targetSelector: '[data-tour="folders-collection-area"]',
      title: 'Compact List View Overview',
      description:
        'In List mode, click table column headers such as Folder Name, Last Edited, or Created to sort ascending or descending, and access quick Pin, Edit, and Delete buttons per row.',
      placement: 'top',
      onBeforeStep: () => dispatchFolderTourPrepare('folders-list-preview'),
    },
    {
      id: 'folders-new-btn',
      targetSelector: '[data-tour="folders-new-btn"]',
      title: 'Create a New Folder',
      description:
        'Click New Folder anytime to create a top-level folder for a course, seminar week, systematic review topic, or grant milestone.',
      placement: 'bottom',
      onBeforeStep: () => dispatchFolderTourPrepare('folders-new-btn'),
    },
    {
      id: 'folders-form-modal',
      targetSelector: '[data-tour="folders-form-modal"]',
      title: 'Folder Name, Scope Note & Accent Color',
      description:
        'Give the folder a clear title, optionally describe its course or project scope, and choose one of six accent colors so folders stand out visually across pickers and sidebars.',
      placement: 'right',
      onBeforeStep: () => dispatchFolderTourPrepare('folders-form-modal', 180),
    },
    {
      id: 'folders-card-menu',
      targetSelector: '[data-tour="folders-card-menu"]',
      title: 'Pin, Rename & Delete Controls',
      description:
        'Open the three-dot menu on any folder card to Pin/Unpin it at the top, Rename/Edit its color and description, or delete the folder (which safely removes the folder wrapper while keeping every Library item intact).',
      placement: 'right',
      onBeforeStep: () => dispatchFolderTourPrepare('folders-card-menu', 160),
    },
  ],
};

export const FOLDERS_CONTENTS_TOUR: ModuleTourDefinition = {
  tourId: 'folders-contents',
  title: 'Folders: Subfolders & Collection Curation',
  subtitle:
    'Explore nested subfolders, linking existing Library collections, filtering inside a folder, and batch management.',
  estimatedMinutes: '2 min',
  steps: [
    {
      id: 'folders-inside-header',
      targetSelector: '[data-tour="folders-inside-header"]',
      title: 'Breadcrumb Path & Folder Actions',
      description:
        'Inside a folder, use Back or clickable breadcrumbs to jump up levels, edit or delete the active folder, create a New Subfolder (supporting nested hierarchies), or click Add Collections.',
      placement: 'bottom',
      onBeforeStep: () => dispatchFolderTourPrepare('folders-inside-header', 180),
    },
    {
      id: 'folders-subfolders',
      targetSelector: '[data-tour="folders-subfolders-section"]',
      title: 'Nested Subfolders Grid',
      description:
        'Subfolders belonging to the active folder appear cleanly above the items table, making it easy to structure big topics like "Deep Learning Foundations -> Transformer Architectures".',
      placement: 'bottom',
      onBeforeStep: () => dispatchFolderTourPrepare('folders-subfolders'),
    },
    {
      id: 'folders-picker-modal',
      targetSelector: '[data-tour="folders-picker-modal"]',
      title: 'Add Existing Collections to Folder',
      description:
        'Clicking Add Collections opens the searchable Library Picker. Select multiple papers, tasks, or readings—items already inside this folder are excluded automatically so you never add duplicates.',
      placement: 'right',
      onBeforeStep: () => dispatchFolderTourPrepare('folders-picker-modal', 200),
    },
    {
      id: 'folders-items-filters',
      targetSelector: '[data-tour="folders-items-filters"]',
      title: 'Filter Inside Any Folder',
      description:
        'Narrow down collections inside the current folder by Library Type (Literature, Task, Personal, Other) as well as Favorite and Bookmark status—identical to the main Library workspace.',
      placement: 'bottom',
      onBeforeStep: () => dispatchFolderTourPrepare('folders-items-filters'),
    },
    {
      id: 'folders-quick-access',
      targetSelector: '[data-tour="folders-quick-access"]',
      title: 'Batch Remove, Copy & Status Updates',
      description:
        'Select one or more items to reveal the Quick Access Bar: Remove from Folder (detaches items from this folder only), Copy to Another Folder, or toggle Bookmark and Favorite in batch.',
      placement: 'bottom',
      onBeforeStep: () => dispatchFolderTourPrepare('folders-quick-access'),
    },
    {
      id: 'folders-open-collection',
      targetSelector: '[data-tour="folders-first-collection"]',
      title: 'Open Full Learning Studio from Any Folder',
      description:
        'Click any collection row or card inside a folder to open the full Library Detail View—complete with Explanation, Mind Map, Video, Audio, Viewer, Consultation, and Question Bank.',
      placement: 'top',
      onBeforeStep: () => dispatchFolderTourPrepare('folders-open-collection'),
    },
  ],
};
