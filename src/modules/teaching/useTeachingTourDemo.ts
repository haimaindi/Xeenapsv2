import { useEffect, useMemo, useRef, useState } from 'react';
import { TeachingItem } from '@logic/types';
import { useGuidedTour } from '@logic/context/GuidedTourContext';
import {
  DEMO_TEACHING_LIST,
  DEMO_TEACHING_PRIMARY,
} from './teachingDemoFixtures';
import {
  ALL_INDICATOR_KEYS,
  ALL_SECTION_KEYS,
  TeachingReportIndicatorKey,
  TeachingReportSectionKey,
} from './utils/teachingReportAggregator';

export const TEACHING_DIRECTORY_TOUR_IDS = ['teaching-directory'];
export const TEACHING_WORKSPACE_TOUR_IDS = [
  'teaching-schedule-tab',
  'teaching-substance-tab',
  'teaching-report-tab',
  'teaching-documentation-vault',
];
export const TEACHING_REPORT_TOUR_IDS = ['teaching-workload-report'];
export const ALL_TEACHING_TOUR_IDS = [
  ...TEACHING_DIRECTORY_TOUR_IDS,
  ...TEACHING_WORKSPACE_TOUR_IDS,
  ...TEACHING_REPORT_TOUR_IDS,
];

export const useTeachingMainTourDemo = () => {
  const { isActive: isTourOpen, activeTourId, activeStepId, stepVersion } =
    useGuidedTour();
  const isActive = Boolean(
    isTourOpen && activeTourId && TEACHING_DIRECTORY_TOUR_IDS.includes(activeTourId)
  );

  const [viewMode, setViewMode] = useState<'calendar' | 'table'>('calendar');
  const [statusFilter, setStatusFilter] = useState<string>('All');
  const runIdRef = useRef(0);

  useEffect(() => {
    const runId = ++runIdRef.current;
    const isCancelled = () => runIdRef.current !== runId;

    const pause = (ms: number) =>
      new Promise<boolean>((resolve) => {
        window.setTimeout(() => resolve(!isCancelled()), ms);
      });

    if (!isActive || !activeStepId) {
      setViewMode('calendar');
      setStatusFilter('All');
      return;
    }

    setViewMode('calendar');
    setStatusFilter('All');

    const animateStep = async () => {
      if (activeStepId === 'teach-dir-views') {
        if (!(await pause(520))) return;
        setViewMode('table');
        if (!(await pause(880))) return;
        setViewMode('calendar');
      }
    };

    void animateStep();

    return () => {
      runIdRef.current += 1;
    };
  }, [isActive, activeStepId, stepVersion]);

  const sessions = useMemo<TeachingItem[]>(() => {
    if (!isActive) return [];
    if (statusFilter === 'All') return DEMO_TEACHING_LIST;
    return DEMO_TEACHING_LIST.filter((s) => s.status === statusFilter);
  }, [isActive, statusFilter]);

  return {
    isActive,
    viewMode,
    statusFilter,
    sessions,
  };
};

export const useTeachingDetailTourDemo = () => {
  const { isActive: isTourOpen, activeTourId, activeStepId } = useGuidedTour();
  const isActive = Boolean(
    isTourOpen && activeTourId && TEACHING_WORKSPACE_TOUR_IDS.includes(activeTourId)
  );

  return {
    isActive,
    activeTourId,
    activeStepId,
    demoSession: DEMO_TEACHING_PRIMARY,
  };
};

export const useTeachingReportTourDemo = () => {
  const { isActive: isTourOpen, activeTourId, activeStepId, stepVersion } =
    useGuidedTour();
  const isActive = Boolean(
    isTourOpen && activeTourId && TEACHING_REPORT_TOUR_IDS.includes(activeTourId)
  );

  const [selectedSections, setSelectedSections] = useState<
    TeachingReportSectionKey[]
  >(() => [...ALL_SECTION_KEYS]);
  const [selectedIndicators, setSelectedIndicators] = useState<
    TeachingReportIndicatorKey[]
  >(() => [...ALL_INDICATOR_KEYS]);
  const [demoExpanded, setDemoExpanded] = useState<boolean>(true);
  const runIdRef = useRef(0);

  useEffect(() => {
    const runId = ++runIdRef.current;
    const isCancelled = () => runIdRef.current !== runId;

    const pause = (ms: number) =>
      new Promise<boolean>((resolve) => {
        window.setTimeout(() => resolve(!isCancelled()), ms);
      });

    if (!isActive || !activeStepId) {
      setSelectedSections([...ALL_SECTION_KEYS]);
      setSelectedIndicators([...ALL_INDICATOR_KEYS]);
      setDemoExpanded(true);
      return;
    }

    setSelectedSections([...ALL_SECTION_KEYS]);
    setSelectedIndicators([...ALL_INDICATOR_KEYS]);
    setDemoExpanded(true);

    const animateStep = async () => {
      if (activeStepId === 'teach-rep-indicators') {
        if (!(await pause(650))) return;
        setDemoExpanded(false);
        if (!(await pause(700))) return;
        setDemoExpanded(true);
      }
    };

    void animateStep();

    return () => {
      runIdRef.current += 1;
    };
  }, [isActive, activeStepId, stepVersion]);

  return {
    isActive,
    sessions: isActive ? DEMO_TEACHING_LIST : [],
    selectedSections,
    selectedIndicators,
    demoExpanded,
  };
};
