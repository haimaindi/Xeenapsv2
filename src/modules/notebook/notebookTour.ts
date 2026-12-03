import { ModuleTourDefinition } from '@logic/types';

export interface NotebookTourSectionItem {
  id: string;
  orderLabel: string;
  tourId: string;
  title: string;
  description: string;
  estimatedMinutes: string;
  targetRoute: string;
  isAvailable: boolean;
}

const dispatchNotebookTourPrepare = async (stepId: string, waitMs = 140): Promise<void> => {
  if (typeof window === 'undefined') return;
  await Promise.resolve();
  window.dispatchEvent(
    new CustomEvent('xeenaps-notebook-tour-prepare', { detail: { stepId } })
  );
  await new Promise((resolve) => window.setTimeout(resolve, waitMs));
};

export const NOTEBOOK_TOUR_SECTIONS: NotebookTourSectionItem[] = [
  {
    id: 'workspace',
    orderLabel: '01',
    tourId: 'notebook-workspace',
    title: 'Notebook Workspace, Scopes & Views',
    description:
      'Filter between All Notes, Pinned, Library Linked, and Standalone memos; scope by any source paper; search tags; and switch Grid/List layouts.',
    estimatedMinutes: '1–2 min',
    targetRoute: '/notebook',
    isAvailable: true,
  },
  {
    id: 'editor',
    orderLabel: '02',
    tourId: 'notebook-editor',
    title: 'Full-Page Note Editor, Linking & Attachments',
    description:
      'Write formatted notes, apply theme colors and pin status, attach files or links, add searchable #tags, and link or swap parent Library sources.',
    estimatedMinutes: '2 min',
    targetRoute: '/notebook',
    isAvailable: true,
  },
];

export const NOTEBOOK_WORKSPACE_TOUR: ModuleTourDefinition = {
  tourId: 'notebook-workspace',
  title: 'Notebook: Workspace & Filtering',
  subtitle:
    'Manage standalone memos and Library-linked reading notes in a single unified workspace using safe demo notes.',
  estimatedMinutes: '1–2 min',
  steps: [
    {
      id: 'notebook-welcome',
      title: 'Unified Academic Notebook',
      description:
        'Your Notebook brings together standalone research ideas and deep reading notes linked to Library papers. Every filter, view switch, and preview in this tour uses isolated demo notes.',
      placement: 'center',
      onBeforeStep: () => dispatchNotebookTourPrepare('notebook-welcome'),
    },
    {
      id: 'notebook-sidebar-nav',
      targetSelector: '[data-tour="notebook-sidebar-nav"]',
      title: 'Four Quick Filter Views',
      description:
        'Switch between All Notes, Pinned (star-marked priority notes), Library Linked (notes anchored to a specific paper or book), and Standalone (independent research memos or meeting logs).',
      placement: 'right',
      onBeforeStep: () => dispatchNotebookTourPrepare('notebook-sidebar-nav'),
    },
    {
      id: 'notebook-library-scope',
      targetSelector: '[data-tour="notebook-library-scope"]',
      title: 'Library Scope, Search & Sort Controls',
      description:
        'Filter notes attached to a specific Library document using Library Scope, search across titles, tags, or source names, and sort by Last Edited, Created Date, or Title (A–Z).',
      placement: 'right',
      onBeforeStep: () => dispatchNotebookTourPrepare('notebook-library-scope'),
    },
    {
      id: 'notebook-toolbar-actions',
      targetSelector: '[data-tour="notebook-toolbar-actions"]',
      title: 'Grid/List Switcher & New Note',
      description:
        'Toggle between spacious visual cards (Grid) and compact rows (List), or click New Note to launch the distraction-free full-page editor.',
      placement: 'bottom',
      onBeforeStep: () => dispatchNotebookTourPrepare('notebook-toolbar-actions'),
    },
    {
      id: 'notebook-cards-grid',
      targetSelector: '[data-tour="notebook-cards-grid"]',
      title: 'Inspect Cards, Tags & Pin Shortcuts',
      description:
        'Each note card highlights its color swatch, Pin star button, linked Library reference badge, searchable #tags, and quick preview snippet. Click any card to open it in the editor.',
      placement: 'top',
      onBeforeStep: () => dispatchNotebookTourPrepare('notebook-cards-grid'),
    },
  ],
};

export const NOTEBOOK_EDITOR_TOUR: ModuleTourDefinition = {
  tourId: 'notebook-editor',
  title: 'Notebook: Rich Editor & Attachments',
  subtitle:
    'Format notes, organize colors and #tags, link source documents, and attach supporting links or files.',
  estimatedMinutes: '2 min',
  steps: [
    {
      id: 'notebook-editor-topbar',
      targetSelector: '[data-tour="notebook-editor-topbar"]',
      title: 'Sticky Editor Bar: Theme Color, Pin & Save',
      description:
        'Customize the note color theme, toggle Pin status, delete if needed, and save changes. Unsaved edit guards also protect you from accidentally losing changes before navigating away.',
      placement: 'bottom',
      onBeforeStep: () => dispatchNotebookTourPrepare('notebook-editor-topbar', 220),
    },
    {
      id: 'notebook-editor-link-bar',
      targetSelector: '[data-tour="notebook-editor-link-bar"]',
      title: 'Link or Switch Parent Library Document',
      description:
        'Keep a note Standalone or bind it to any Library collection. Linked notes let you jump straight into that document’s full Learning Studio anytime or change the linked paper.',
      placement: 'bottom',
      onBeforeStep: () => dispatchNotebookTourPrepare('notebook-editor-link-bar'),
    },
    {
      id: 'notebook-editor-title-tags',
      targetSelector: '[data-tour="notebook-editor-title-tags"]',
      title: 'Note Title & Searchable #Tags',
      description:
        'Edit your note title inline and add up to 12 searchable #tags (press Enter or comma to commit) so related synthesis notes stay effortless to filter later.',
      placement: 'bottom',
      onBeforeStep: () => dispatchNotebookTourPrepare('notebook-editor-title-tags'),
    },
    {
      id: 'notebook-editor-body',
      targetSelector: '[data-tour="notebook-editor-body"]',
      title: 'Rich Academic Writing Canvas',
      description:
        'Format headings, bullet points, callouts, checklists, blockquotes, and equations in the rich text canvas—ideal for literature synthesis, reading takeaways, or lab notes.',
      placement: 'top',
      onBeforeStep: () => dispatchNotebookTourPrepare('notebook-editor-body'),
    },
    {
      id: 'notebook-editor-attachments',
      targetSelector: '[data-tour="notebook-editor-attachments"]',
      title: 'Files, Images & Reference Link Attachments',
      description:
        'Attach supplementary diagrams, PDFs, or external web/DOI links right below the editor canvas so all supporting evidence travels alongside your note.',
      placement: 'top',
      onBeforeStep: () => dispatchNotebookTourPrepare('notebook-editor-attachments'),
    },
  ],
};
