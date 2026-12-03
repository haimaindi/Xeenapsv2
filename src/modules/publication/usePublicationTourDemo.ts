import { useEffect, useMemo, useRef, useState } from 'react';
import { PublicationItem } from '@logic/types';
import { useGuidedTour } from '@logic/context/GuidedTourContext';
import {
  DEMO_PUBLICATION_LIST,
  DEMO_PUBLICATION_PRIMARY,
} from './publicationDemoFixtures';

export const PUBLICATION_MAIN_TOUR_IDS = ['publication-directory'];
export const PUBLICATION_DETAIL_TOUR_IDS = ['publication-workspace'];
export const ALL_PUBLICATION_TOUR_IDS = [
  ...PUBLICATION_MAIN_TOUR_IDS,
  ...PUBLICATION_DETAIL_TOUR_IDS,
];

type SortMode = 'newest' | 'oldest' | 'year_desc' | 'title_asc';

export const usePublicationMainTourDemo = () => {
  const { isActive: isTourOpen, activeTourId, activeStepId, stepVersion } =
    useGuidedTour();
  const isActive = Boolean(
    isTourOpen &&
      activeTourId &&
      PUBLICATION_MAIN_TOUR_IDS.includes(activeTourId)
  );

  const [searchInput, setSearchInput] = useState('');
  const [selectedType, setSelectedType] = useState('All');
  const [selectedStatus, setSelectedStatus] = useState('All');
  const [selectedIndexing, setSelectedIndexing] = useState('All');
  const [onlyPinned, setOnlyPinned] = useState(false);
  const [sortMode, setSortMode] = useState<SortMode>('newest');
  const [demoCitationTarget, setDemoCitationTarget] =
    useState<PublicationItem | null>(null);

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
      setSelectedStatus('All');
      setSelectedIndexing('All');
      setOnlyPinned(false);
      setSortMode('newest');
      setDemoCitationTarget(null);
      return;
    }

    setSearchInput('');
    setSelectedType('All');
    setSelectedStatus('All');
    setSelectedIndexing('All');
    setOnlyPinned(false);
    setSortMode('newest');
    setDemoCitationTarget(null);

    const animateStep = async () => {
      if (activeStepId === 'pub-dir-toolbar') {
        if (!(await pause(380))) return;
        setSelectedStatus('Published');
        if (!(await pause(650))) return;
        setSelectedStatus('All');
        setOnlyPinned(true);
        if (!(await pause(650))) return;
        setOnlyPinned(false);
      }
    };

    void animateStep();

    return () => {
      runIdRef.current += 1;
    };
  }, [isActive, activeStepId, stepVersion]);

  const demoPublications = useMemo<PublicationItem[]>(() => {
    if (!isActive) return [];
    const q = searchInput.trim().toLowerCase();
    return DEMO_PUBLICATION_LIST.filter((item) => {
      if (onlyPinned && !item.isFavorite) return false;
      if (selectedType !== 'All' && item.type !== selectedType) return false;
      if (selectedStatus !== 'All' && item.status !== selectedStatus) return false;
      if (selectedIndexing !== 'All' && item.indexing !== selectedIndexing)
        return false;
      if (!q) return true;
      return [
        item.title,
        item.publisherName,
        item.doi,
        ...(item.authors || []),
        ...(item.keywords || []),
      ]
        .join(' ')
        .toLowerCase()
        .includes(q);
    }).sort((a, b) => {
      if (sortMode === 'title_asc') {
        return a.title.localeCompare(b.title);
      }
      if (sortMode === 'year_desc') {
        return (b.year || '').localeCompare(a.year || '');
      }
      if (sortMode === 'oldest') {
        return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
      }
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
  }, [
    isActive,
    searchInput,
    selectedType,
    selectedStatus,
    selectedIndexing,
    onlyPinned,
    sortMode,
  ]);

  return {
    isActive,
    publications: demoPublications,
    searchInput,
    selectedType,
    selectedStatus,
    selectedIndexing,
    onlyPinned,
    sortMode,
    demoCitationTarget,
    setDemoCitationTarget,
  };
};

export const usePublicationDetailTourDemo = () => {
  const { isActive: isTourOpen, activeTourId, activeStepId } = useGuidedTour();
  const isActive = Boolean(
    isTourOpen &&
      activeTourId &&
      PUBLICATION_DETAIL_TOUR_IDS.includes(activeTourId)
  );

  return {
    isActive,
    activeStepId,
    demoPublication: DEMO_PUBLICATION_PRIMARY,
  };
};
