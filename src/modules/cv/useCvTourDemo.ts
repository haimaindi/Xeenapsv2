import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CVColorThemeId,
  CVDocument,
  CVFontStyle,
  CVTemplateType,
} from '@logic/types';
import { useGuidedTour } from '@logic/context/GuidedTourContext';
import { DEMO_CV_LIST, DEMO_CV_PRIMARY, DEMO_CV_SOURCE_DATA } from './cvDemoFixtures';

export const CV_DIRECTORY_TOUR_IDS = ['cv-directory'];
export const CV_BUILDER_TOUR_IDS = ['cv-builder', 'cv-preview'];
export const ALL_CV_TOUR_IDS = [...CV_DIRECTORY_TOUR_IDS, ...CV_BUILDER_TOUR_IDS];

export const useCvDirectoryTourDemo = () => {
  const { isActive: isTourOpen, activeTourId, activeStepId, stepVersion } =
    useGuidedTour();
  const isActive = Boolean(
    isTourOpen &&
      activeTourId &&
      CV_DIRECTORY_TOUR_IDS.includes(activeTourId)
  );

  const [searchQuery, setSearchQuery] = useState('');
  const [templateFilter, setTemplateFilter] = useState('All Templates');
  const runIdRef = useRef(0);

  useEffect(() => {
    const runId = ++runIdRef.current;
    const isCancelled = () => runIdRef.current !== runId;
    const pause = (ms: number) =>
      new Promise<boolean>((resolve) => {
        window.setTimeout(() => resolve(!isCancelled()), ms);
      });

    if (!isActive || !activeStepId) {
      setSearchQuery('');
      setTemplateFilter('All Templates');
      return;
    }

    setSearchQuery('');
    setTemplateFilter('All Templates');

    const animate = async () => {
      if (activeStepId === 'cv-dir-filters') {
        if (!(await pause(380))) return;
        setTemplateFilter(CVTemplateType.ACADEMIC);
        if (!(await pause(750))) return;
        setTemplateFilter(CVTemplateType.PROFESSIONAL);
        if (!(await pause(750))) return;
        setTemplateFilter('All Templates');
      }
    };

    void animate();
    return () => {
      runIdRef.current += 1;
    };
  }, [isActive, activeStepId, stepVersion]);

  const demoList = useMemo<CVDocument[]>(() => {
    if (!isActive) return [];
    const q = searchQuery.trim().toLowerCase();
    return DEMO_CV_LIST.filter((item) => {
      if (templateFilter !== 'All Templates' && item.template !== templateFilter) {
        return false;
      }
      if (!q) return true;
      return `${item.title} ${item.template} ${item.aiSummary}`
        .toLowerCase()
        .includes(q);
    });
  }, [isActive, searchQuery, templateFilter]);

  return {
    isActive,
    cvList: demoList,
    searchQuery,
    templateFilter,
  };
};

export const useCvBuilderTourDemo = () => {
  const { isActive: isTourOpen, activeTourId, activeStepId, stepVersion } =
    useGuidedTour();
  const isActive = Boolean(
    isTourOpen &&
      activeTourId &&
      CV_BUILDER_TOUR_IDS.includes(activeTourId)
  );

  const [demoViewMode, setDemoViewMode] = useState<'edit' | 'preview'>('edit');
  const [demoTemplate, setDemoTemplate] = useState<CVTemplateType>(CVTemplateType.MODERN);
  const [demoFontStyle, setDemoFontStyle] = useState<CVFontStyle>('modern-sans');
  const [demoColorTheme, setDemoColorTheme] = useState<CVColorThemeId>('slate-navy');
  const runIdRef = useRef(0);

  useEffect(() => {
    const runId = ++runIdRef.current;
    const isCancelled = () => runIdRef.current !== runId;
    const pause = (ms: number) =>
      new Promise<boolean>((resolve) => {
        window.setTimeout(() => resolve(!isCancelled()), ms);
      });

    if (!isActive || !activeTourId) {
      setDemoViewMode('edit');
      setDemoTemplate(CVTemplateType.MODERN);
      setDemoFontStyle('modern-sans');
      setDemoColorTheme('slate-navy');
      return;
    }

    if (activeTourId === 'cv-preview') {
      setDemoViewMode('preview');
    } else {
      setDemoViewMode('edit');
    }

    const animate = async () => {
      if (activeTourId === 'cv-preview' && activeStepId === 'cv-preview-toolbar') {
        setDemoTemplate(CVTemplateType.MODERN);
        setDemoFontStyle('modern-sans');
        setDemoColorTheme('slate-navy');
        if (!(await pause(1100))) return;

        setDemoTemplate(CVTemplateType.ACADEMIC);
        setDemoFontStyle('modern-sans');
        setDemoColorTheme('academic-charcoal');
        if (!(await pause(1200))) return;

        setDemoTemplate(CVTemplateType.PROFESSIONAL);
        setDemoFontStyle('classic-serif');
        setDemoColorTheme('xeenaps-ocean');
        if (!(await pause(1200))) return;

        setDemoTemplate(CVTemplateType.MODERN);
        setDemoFontStyle('modern-sans');
        setDemoColorTheme('slate-navy');
      }
    };

    void animate();
    return () => {
      runIdRef.current += 1;
    };
  }, [isActive, activeTourId, activeStepId, stepVersion]);

  useEffect(() => {
    if (!isActive) return;
    const handler = (event: Event) => {
      const detail = (event as CustomEvent<{ stepId?: string }>).detail;
      const stepId = detail?.stepId || '';
      if (stepId.startsWith('cv-preview-')) {
        setDemoViewMode('preview');
      } else if (stepId.startsWith('cv-builder-')) {
        setDemoViewMode('edit');
      }
    };
    window.addEventListener('xeenaps-cv-tour-prepare', handler as EventListener);
    return () => {
      window.removeEventListener('xeenaps-cv-tour-prepare', handler as EventListener);
    };
  }, [isActive]);

  return {
    isActive,
    activeTourId,
    activeStepId,
    demoViewMode,
    demoTemplate,
    demoFontStyle,
    demoColorTheme,
    demoCv: DEMO_CV_PRIMARY,
    demoSourceData: DEMO_CV_SOURCE_DATA,
  };
};
