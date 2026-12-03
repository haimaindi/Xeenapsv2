import { useEffect, useMemo, useRef, useState } from 'react';
import {
  LibraryStudyCard,
  ReviewProject,
  ReviewScreeningItem,
  ReviewThemeGroup,
} from '@logic/types';
import { useGuidedTour } from '@logic/context/GuidedTourContext';
import {
  DEMO_REVIEW_CARDS,
  DEMO_REVIEW_ITEMS,
  DEMO_REVIEW_LIBRARY_MAP,
  DEMO_REVIEW_LIST,
  DEMO_REVIEW_PROJECT,
  DEMO_REVIEW_THEMES,
} from './literatureReviewDemoFixtures';

export const REVIEW_DIRECTORY_TOUR_IDS = ['review-directory'];
export const REVIEW_PROTOCOL_TOUR_IDS = ['review-protocol'];
export const REVIEW_WORKSPACE_TOUR_IDS = [
  'review-screening',
  'review-matrix',
  'review-blueprint',
];
export const ALL_REVIEW_TOUR_IDS = [
  ...REVIEW_DIRECTORY_TOUR_IDS,
  ...REVIEW_PROTOCOL_TOUR_IDS,
  ...REVIEW_WORKSPACE_TOUR_IDS,
];

export const useReviewDirectoryTourDemo = () => {
  const { isActive: isTourOpen, activeTourId, activeStepId, stepVersion } =
    useGuidedTour();
  const isActive = Boolean(
    isTourOpen && activeTourId && REVIEW_DIRECTORY_TOUR_IDS.includes(activeTourId)
  );

  const [searchInput, setSearchInput] = useState('');
  const [selectedType, setSelectedType] = useState('All');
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
      setSelectedType('All');
      return;
    }

    setSearchInput('');
    setSelectedType('All');

    const animateStep = async () => {
      if (activeStepId === 'rev-dir-controls') {
        if (!(await pause(450))) return;
        setSelectedType('Systematic');
        if (!(await pause(700))) return;
        setSelectedType('All');
      }
    };

    void animateStep();

    return () => {
      runIdRef.current += 1;
    };
  }, [isActive, activeStepId, stepVersion]);

  const projects = useMemo<ReviewProject[]>(() => {
    if (!isActive) return [];
    const q = searchInput.trim().toLowerCase();
    return DEMO_REVIEW_LIST.filter((p) => {
      if (selectedType !== 'All' && p.reviewType !== selectedType) return false;
      if (!q) return true;
      return `${p.title} ${p.centralQuestion} ${p.topic || ''}`.toLowerCase().includes(q);
    });
  }, [isActive, searchInput, selectedType]);

  return {
    isActive,
    projects,
    searchInput,
    selectedType,
  };
};

export const useReviewDetailTourDemo = () => {
  const { isActive: isTourOpen, activeTourId, activeStepId } = useGuidedTour();
  const isActive = Boolean(
    isTourOpen && activeTourId && REVIEW_WORKSPACE_TOUR_IDS.includes(activeTourId)
  );

  const demoCards: LibraryStudyCard[] = useMemo(() => DEMO_REVIEW_CARDS, []);
  const demoItems: ReviewScreeningItem[] = useMemo(() => DEMO_REVIEW_ITEMS, []);
  const demoThemes: ReviewThemeGroup[] = useMemo(() => DEMO_REVIEW_THEMES, []);

  return {
    isActive,
    activeTourId,
    activeStepId,
    demoProject: DEMO_REVIEW_PROJECT,
    demoItems,
    demoCards,
    demoThemes,
    demoLibraryMap: DEMO_REVIEW_LIBRARY_MAP,
  };
};
