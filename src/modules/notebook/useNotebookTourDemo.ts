import { useEffect, useMemo, useRef, useState } from 'react';
import { NoteItem } from '@logic/types';
import { useGuidedTour } from '@logic/context/GuidedTourContext';
import {
  DEMO_LIBRARY_NOTES,
  DEMO_NOTE_EDITOR_DRAFT,
} from '@modules/library/libraryDemoFixtures';
import { NotebookFilterTab } from './components/NotebookSidebar';

export const NOTEBOOK_TOUR_IDS = ['notebook-workspace', 'notebook-editor'];

const EDITOR_STEP_IDS = new Set([
  'notebook-editor-topbar',
  'notebook-editor-link-bar',
  'notebook-editor-title-tags',
  'notebook-editor-body',
  'notebook-editor-attachments',
]);

export const DEMO_NOTEBOOK_NOTES: NoteItem[] = [
  ...DEMO_LIBRARY_NOTES,
  {
    id: 'demo-note-3',
    collectionId: '',
    collectionTitle: '',
    label: 'Weekly Thesis Writing Milestones & Adviser Feedback',
    previewText:
      'Standalone memo: align Chapter 2 literature matrix with Prisma screening protocol and verify figure captions.',
    tags: ['Thesis', 'Meeting', 'Milestones'],
    noteColor: 'emerald',
    attachmentsCount: 0,
    noteJsonId: '',
    storageNodeUrl: '',
    isFavorite: true,
    isUsed: false,
    createdAt: '2026-11-24T11:00:00.000Z',
    updatedAt: '2026-11-28T08:15:00.000Z',
  },
  {
    id: 'demo-note-4',
    collectionId: '',
    collectionTitle: '',
    label: 'Lab Grant Equipment Procurement Checklist',
    previewText:
      'Standalone administrative note tracking GPU memory targets for local benchmark evaluation.',
    tags: ['Grant', 'Checklist'],
    noteColor: 'default',
    attachmentsCount: 0,
    noteJsonId: '',
    storageNodeUrl: '',
    isFavorite: false,
    isUsed: false,
    createdAt: '2026-11-21T15:30:00.000Z',
    updatedAt: '2026-11-23T10:10:00.000Z',
  },
];

export const useNotebookTourDemo = () => {
  const { isActive: isTourOpen, activeTourId, activeStepId, stepVersion } = useGuidedTour();
  const isActive = Boolean(isTourOpen && activeTourId && NOTEBOOK_TOUR_IDS.includes(activeTourId));

  const [filterTab, setFilterTab] = useState<NotebookFilterTab>('all');
  const [collectionFilterId, setCollectionFilterId] = useState<string>('');
  const [searchInput, setSearchInput] = useState('');
  const [sortOption, setSortOption] = useState<'updated_desc' | 'created_desc' | 'label_asc'>(
    'updated_desc'
  );
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [showDemoEditor, setShowDemoEditor] = useState(false);

  const runIdRef = useRef(0);

  useEffect(() => {
    const handlePrepare = (e: Event) => {
      const customEvent = e as CustomEvent<{ stepId?: string }>;
      const nextStepId = customEvent.detail?.stepId;
      if (!nextStepId || !nextStepId.startsWith('notebook-')) return;

      setShowDemoEditor(EDITOR_STEP_IDS.has(nextStepId));
    };

    window.addEventListener('xeenaps-notebook-tour-prepare', handlePrepare);
    return () => window.removeEventListener('xeenaps-notebook-tour-prepare', handlePrepare);
  }, []);

  useEffect(() => {
    const runId = ++runIdRef.current;
    const isCancelled = () => runIdRef.current !== runId;

    const pause = (ms: number) =>
      new Promise<boolean>((resolve) => {
        window.setTimeout(() => resolve(!isCancelled()), ms);
      });

    if (!isActive || !activeStepId) {
      setFilterTab('all');
      setCollectionFilterId('');
      setSearchInput('');
      setSortOption('updated_desc');
      setViewMode('grid');
      setShowDemoEditor(false);
      return;
    }

    setShowDemoEditor(EDITOR_STEP_IDS.has(activeStepId));
    setFilterTab('all');
    setCollectionFilterId('');
    setSearchInput('');
    setSortOption('updated_desc');
    setViewMode('grid');

    const animateStep = async () => {
      if (activeStepId === 'notebook-sidebar-nav') {
        const tabs: NotebookFilterTab[] = ['pinned', 'linked', 'standalone', 'all'];
        for (const tab of tabs) {
          if (!(await pause(520))) return;
          setFilterTab(tab);
        }
        return;
      }

      if (activeStepId === 'notebook-library-scope') {
        if (!(await pause(350))) return;
        setCollectionFilterId('demo-lib-1');
        if (!(await pause(600))) return;
        setSortOption('label_asc');
        if (!(await pause(600))) return;
        setCollectionFilterId('');
        setSortOption('updated_desc');
        return;
      }

      if (activeStepId === 'notebook-toolbar-actions') {
        if (!(await pause(450))) return;
        setViewMode('list');
        if (!(await pause(650))) return;
        setViewMode('grid');
      }
    };

    void animateStep();

    return () => {
      runIdRef.current += 1;
    };
  }, [isActive, activeStepId, stepVersion]);

  const filteredNotes = useMemo(() => {
    if (!isActive) return [];
    const q = searchInput.trim().toLowerCase();
    return DEMO_NOTEBOOK_NOTES.filter((note) => {
      if (filterTab === 'pinned' && !note.isFavorite) return false;
      if (filterTab === 'linked' && !note.collectionId) return false;
      if (filterTab === 'standalone' && Boolean(note.collectionId)) return false;
      if (collectionFilterId && note.collectionId !== collectionFilterId) return false;
      if (!q) return true;
      return [note.label, note.previewText, note.collectionTitle || '', ...(note.tags || [])]
        .join(' ')
        .toLowerCase()
        .includes(q);
    }).sort((a, b) => {
      if (sortOption === 'label_asc') return a.label.localeCompare(b.label);
      if (sortOption === 'created_desc') {
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      }
      return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
    });
  }, [isActive, filterTab, collectionFilterId, searchInput, sortOption]);

  return {
    isActive,
    activeStepId,
    notes: filteredNotes,
    filterTab,
    collectionFilterId,
    searchInput,
    sortOption,
    viewMode,
    showDemoEditor,
    editorDraft: DEMO_NOTE_EDITOR_DRAFT,
  };
};
