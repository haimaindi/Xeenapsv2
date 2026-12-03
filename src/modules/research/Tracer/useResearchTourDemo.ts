import { useEffect, useMemo, useRef, useState } from 'react';
import {
  LibraryItem,
  TracerFinanceItem,
  TracerLog,
  TracerProject,
  TracerReference,
  TracerTodo,
} from '@logic/types';
import { useGuidedTour } from '@logic/context/GuidedTourContext';
import {
  DEMO_RESEARCH_FINANCE_ITEMS,
  DEMO_RESEARCH_LIBRARY_ITEMS,
  DEMO_RESEARCH_NOTES,
  DEMO_RESEARCH_PRIMARY,
  DEMO_RESEARCH_PROJECTS,
  DEMO_RESEARCH_REFERENCES,
  DEMO_RESEARCH_TODOS,
} from './researchDemoFixtures';

export const RESEARCH_MAIN_TOUR_IDS = ['research-directory'];

export const RESEARCH_DETAIL_TOUR_IDS = [
  'research-workspace',
  'research-agenda-notes',
  'research-references',
  'research-finance',
];

export const RESEARCH_NOTE_EDITOR_TOUR_IDS = ['research-note-editor-page'];

export const RESEARCH_REF_NOTES_TOUR_IDS = ['research-ref-notes-page'];

export const RESEARCH_QUOTE_FINDER_TOUR_IDS = ['research-quote-finder-page'];

export const ALL_RESEARCH_TOUR_IDS = [
  ...RESEARCH_MAIN_TOUR_IDS,
  ...RESEARCH_DETAIL_TOUR_IDS,
  ...RESEARCH_NOTE_EDITOR_TOUR_IDS,
  ...RESEARCH_REF_NOTES_TOUR_IDS,
  ...RESEARCH_QUOTE_FINDER_TOUR_IDS,
];

export const useResearchMainTourDemo = () => {
  const { isActive: isTourOpen, activeTourId, activeStepId, stepVersion } =
    useGuidedTour();
  const isActive = Boolean(
    isTourOpen && activeTourId && RESEARCH_MAIN_TOUR_IDS.includes(activeTourId)
  );

  const [searchInput, setSearchInput] = useState('');
  const [selectedStatus, setSelectedStatus] = useState('All');
  const [sortMode, setSortMode] = useState<
    'newest' | 'oldest' | 'progress_desc' | 'title_asc'
  >('newest');

  const runIdRef = useRef(0);

  useEffect(() => {
    const runId = ++runIdRef.current;
    const isCancelled = () => runIdRef.current !== runId;

    const pause = (ms: number) =>
      new Promise<boolean>((resolve) => {
        window.setTimeout(() => resolve(!isCancelled()), ms);
      });

    if (!isActive || !activeStepId) {
      setSearchInput('');
      setSelectedStatus('All');
      setSortMode('newest');
      return;
    }

    setSearchInput('');
    setSelectedStatus('All');
    setSortMode('newest');

    const animateStep = async () => {
      if (activeStepId === 'res-toolbar') {
        if (!(await pause(380))) return;
        setSelectedStatus('In Progress');
        if (!(await pause(650))) return;
        setSelectedStatus('Completed');
        if (!(await pause(650))) return;
        setSelectedStatus('All');
        setSortMode('progress_desc');
        if (!(await pause(600))) return;
        setSortMode('newest');
      }
    };

    void animateStep();

    return () => {
      runIdRef.current += 1;
    };
  }, [isActive, activeStepId, stepVersion]);

  const projects = useMemo<TracerProject[]>(() => {
    if (!isActive) return [];
    const q = searchInput.trim().toLowerCase();
    return DEMO_RESEARCH_PROJECTS.filter((project) => {
      if (selectedStatus !== 'All' && project.status !== selectedStatus) {
        return false;
      }
      if (!q) return true;
      return [
        project.label,
        project.title,
        project.category,
        project.topic,
        (project.authors || []).join(' '),
        (project.keywords || []).join(' '),
      ]
        .join(' ')
        .toLowerCase()
        .includes(q);
    }).sort((a, b) => {
      if (sortMode === 'progress_desc') {
        return Number(b.progress || 0) - Number(a.progress || 0);
      }
      if (sortMode === 'title_asc') {
        return (a.title || a.label).localeCompare(b.title || b.label);
      }
      if (sortMode === 'oldest') {
        return (
          new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
        );
      }
      return (
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );
    });
  }, [isActive, searchInput, selectedStatus, sortMode]);

  return {
    isActive,
    projects,
    searchInput,
    selectedStatus,
    sortMode,
  };
};

export const useResearchDetailTourDemo = () => {
  const { isActive: isTourOpen, activeTourId, activeStepId } = useGuidedTour();
  const isActive = Boolean(
    isTourOpen && activeTourId && RESEARCH_DETAIL_TOUR_IDS.includes(activeTourId)
  );

  const [demoProject, setDemoProject] = useState<TracerProject>(
    DEMO_RESEARCH_PRIMARY
  );
  const [demoTodos, setDemoTodos] = useState<TracerTodo[]>(DEMO_RESEARCH_TODOS);
  const [demoNotes, setDemoNotes] = useState<TracerLog[]>(DEMO_RESEARCH_NOTES);
  const [demoReferences, setDemoReferences] = useState<TracerReference[]>(
    DEMO_RESEARCH_REFERENCES
  );
  const [demoFinanceItems, setDemoFinanceItems] = useState<TracerFinanceItem[]>(
    DEMO_RESEARCH_FINANCE_ITEMS
  );

  useEffect(() => {
    if (!isActive) {
      setDemoProject(DEMO_RESEARCH_PRIMARY);
      setDemoTodos(DEMO_RESEARCH_TODOS);
      setDemoNotes(DEMO_RESEARCH_NOTES);
      setDemoReferences(DEMO_RESEARCH_REFERENCES);
      setDemoFinanceItems(DEMO_RESEARCH_FINANCE_ITEMS);
    }
  }, [isActive, activeTourId]);

  const demoLibraryItems: LibraryItem[] = useMemo(
    () => DEMO_RESEARCH_LIBRARY_ITEMS,
    []
  );

  return {
    isActive,
    activeTourId,
    activeStepId,
    demoProject,
    setDemoProject,
    demoTodos,
    setDemoTodos,
    demoNotes,
    setDemoNotes,
    demoReferences,
    setDemoReferences,
    demoFinanceItems,
    setDemoFinanceItems,
    demoLibraryItems,
  };
};
