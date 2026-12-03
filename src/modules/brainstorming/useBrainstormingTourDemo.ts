import { useEffect, useMemo, useRef, useState } from 'react';
import { BrainstormingItem } from '@logic/types';
import { useGuidedTour } from '@logic/context/GuidedTourContext';
import {
  DEMO_BRAINSTORMING_PRIMARY,
  DEMO_BRAINSTORMING_SESSIONS,
} from './brainstormingDemoFixtures';

export const BRAINSTORMING_MAIN_TOUR_IDS = ['brainstorming-workspace'];
export const BRAINSTORMING_DETAIL_TOUR_IDS = [
  'brainstorming-ideation',
  'brainstorming-literature',
];

export const useBrainstormingMainTourDemo = () => {
  const { isActive: isTourOpen, activeTourId, activeStepId, stepVersion } =
    useGuidedTour();
  const isActive = Boolean(
    isTourOpen &&
      activeTourId &&
      BRAINSTORMING_MAIN_TOUR_IDS.includes(activeTourId)
  );

  const [searchInput, setSearchInput] = useState('');
  const [selectedStatus, setSelectedStatus] = useState('All');
  const [sortMode, setSortMode] = useState<'newest' | 'oldest' | 'title_asc'>(
    'newest'
  );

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
      if (activeStepId === 'bs-toolbar') {
        if (!(await pause(380))) return;
        setSelectedStatus('Exploring');
        if (!(await pause(650))) return;
        setSelectedStatus('Ready for Research');
        if (!(await pause(650))) return;
        setSelectedStatus('All');
        setSortMode('title_asc');
        if (!(await pause(550))) return;
        setSortMode('newest');
      }
    };

    void animateStep();

    return () => {
      runIdRef.current += 1;
    };
  }, [isActive, activeStepId, stepVersion]);

  const demoSessions = useMemo<BrainstormingItem[]>(() => {
    if (!isActive) return [];
    const q = searchInput.trim().toLowerCase();
    return DEMO_BRAINSTORMING_SESSIONS.filter((item) => {
      if (selectedStatus !== 'All' && item.sessionStatus !== selectedStatus) {
        return false;
      }
      if (!q) return true;
      return [
        item.label,
        item.roughIdea,
        item.proposedTitle,
        item.researchGap,
      ]
        .join(' ')
        .toLowerCase()
        .includes(q);
    }).sort((a, b) => {
      if (sortMode === 'title_asc') {
        return (a.proposedTitle || a.label).localeCompare(
          b.proposedTitle || b.label
        );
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
    sessions: demoSessions,
    searchInput,
    selectedStatus,
    sortMode,
  };
};

export const useBrainstormingDetailTourDemo = () => {
  const { isActive: isTourOpen, activeTourId, activeStepId } = useGuidedTour();
  const isActive = Boolean(
    isTourOpen &&
      activeTourId &&
      BRAINSTORMING_DETAIL_TOUR_IDS.includes(activeTourId)
  );

  useEffect(() => {
    if (!isActive || !activeStepId) return;
    if (
      activeStepId === 'bs-lit-queries' ||
      activeStepId === 'bs-lit-filters' ||
      activeStepId === 'bs-lit-card'
    ) {
      window.dispatchEvent(
        new CustomEvent('xeenaps-brainstorming-lit-demo-step', {
          detail: { stepId: activeStepId },
        })
      );
    }
  }, [isActive, activeStepId]);

  return {
    isActive,
    activeStepId,
    demoSession: DEMO_BRAINSTORMING_PRIMARY,
  };
};
