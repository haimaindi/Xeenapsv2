import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityItem } from '@logic/types';
import { useGuidedTour } from '@logic/context/GuidedTourContext';
import {
  DEMO_ACTIVITY_CERT_PREVIEW_DATA_URL,
  DEMO_ACTIVITY_LIST,
  DEMO_ACTIVITY_PRIMARY,
} from './activitiesDemoFixtures';

export const ACTIVITIES_MAIN_TOUR_IDS = ['activities-directory'];
export const ACTIVITIES_DETAIL_TOUR_IDS = ['activities-workspace'];
export const ALL_ACTIVITIES_TOUR_IDS = [
  ...ACTIVITIES_MAIN_TOUR_IDS,
  ...ACTIVITIES_DETAIL_TOUR_IDS,
];

type SortMode = 'pinned_date_desc' | 'date_desc' | 'date_asc' | 'title_asc';

export const useActivitiesMainTourDemo = () => {
  const { isActive: isTourOpen, activeTourId, activeStepId, stepVersion } =
    useGuidedTour();
  const isActive = Boolean(
    isTourOpen && activeTourId && ACTIVITIES_MAIN_TOUR_IDS.includes(activeTourId)
  );

  const [searchInput, setSearchInput] = useState('');
  const [onlyPinned, setOnlyPinned] = useState(false);
  const [selectedType, setSelectedType] = useState('All');
  const [selectedLevel, setSelectedLevel] = useState('All');
  const [sortMode, setSortMode] = useState<SortMode>('pinned_date_desc');
  const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid');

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
      setOnlyPinned(false);
      setSelectedType('All');
      setSelectedLevel('All');
      setSortMode('pinned_date_desc');
      setViewMode('grid');
      return;
    }

    setSearchInput('');
    setOnlyPinned(false);
    setSelectedType('All');
    setSelectedLevel('All');
    setSortMode('pinned_date_desc');
    setViewMode('grid');

    const animateStep = async () => {
      if (activeStepId === 'act-dir-controls') {
        if (!(await pause(420))) return;
        setViewMode('table');
        if (!(await pause(750))) return;
        setOnlyPinned(true);
        if (!(await pause(650))) return;
        setOnlyPinned(false);
        setViewMode('grid');
      }
    };

    void animateStep();

    return () => {
      runIdRef.current += 1;
    };
  }, [isActive, activeStepId, stepVersion]);

  const demoActivities = useMemo<ActivityItem[]>(() => {
    if (!isActive) return [];
    const q = searchInput.trim().toLowerCase();
    return DEMO_ACTIVITY_LIST.filter((item) => {
      if (onlyPinned && !item.isFavorite) return false;
      if (selectedType !== 'All' && item.type !== selectedType) return false;
      if (selectedLevel !== 'All' && item.level !== selectedLevel) return false;
      if (!q) return true;
      return [
        item.eventName,
        item.organizer,
        item.location,
        item.certificateNumber,
      ]
        .join(' ')
        .toLowerCase()
        .includes(q);
    }).sort((a, b) => {
      if (sortMode === 'title_asc') {
        return a.eventName.localeCompare(b.eventName);
      }
      if (sortMode === 'date_asc') {
        return (a.startDate || '').localeCompare(b.startDate || '');
      }
      if (sortMode === 'date_desc') {
        return (b.startDate || '').localeCompare(a.startDate || '');
      }
      if (a.isFavorite !== b.isFavorite) return a.isFavorite ? -1 : 1;
      return (b.startDate || '').localeCompare(a.startDate || '');
    });
  }, [
    isActive,
    searchInput,
    onlyPinned,
    selectedType,
    selectedLevel,
    sortMode,
  ]);

  return {
    isActive,
    activities: demoActivities,
    totalCount: demoActivities.length,
    searchInput,
    onlyPinned,
    selectedType,
    selectedLevel,
    sortMode,
    viewMode,
  };
};

export const useActivitiesDetailTourDemo = () => {
  const { isActive: isTourOpen, activeTourId, activeStepId } = useGuidedTour();
  const isActive = Boolean(
    isTourOpen &&
      activeTourId &&
      ACTIVITIES_DETAIL_TOUR_IDS.includes(activeTourId)
  );

  return {
    isActive,
    activeStepId,
    demoActivity: DEMO_ACTIVITY_PRIMARY,
    demoCertPreviewUrl: DEMO_ACTIVITY_CERT_PREVIEW_DATA_URL,
  };
};
