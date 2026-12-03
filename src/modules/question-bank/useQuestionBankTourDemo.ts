import { useEffect, useMemo, useRef, useState } from 'react';
import { QuestionFolder } from '@logic/types';
import { useGuidedTour } from '@logic/context/GuidedTourContext';
import {
  DEMO_QB_DRAFT_QUESTIONS,
  DEMO_QB_SAVED_QUESTIONS,
} from '@modules/library/libraryDemoFixtures';

export const QB_TOUR_IDS = ['qb-workspace', 'qb-workflows'];

export const DEMO_QB_GROUPS: QuestionFolder[] = [
  {
    id: 'demo-qgrp-1',
    name: 'Transformer Architecture Mastery Pool',
    description: 'Exam bank covering scaled dot-product attention, complexity bounds, and positional encodings.',
    color: '#004A74',
    isPinned: true,
    questionCount: 12,
    createdAt: '2026-11-18T00:00:00.000Z',
    updatedAt: '2026-11-28T00:00:00.000Z',
  },
  {
    id: 'demo-qgrp-2',
    name: 'Midterm Seminar Quiz — Week 04',
    description: 'Mixed C2–C5 diagnostic items calibrated for classroom active recall.',
    color: '#059669',
    isPinned: false,
    questionCount: 8,
    createdAt: '2026-11-22T00:00:00.000Z',
    updatedAt: '2026-11-27T00:00:00.000Z',
  },
];

export const useQuestionBankTourDemo = () => {
  const { isActive: isTourOpen, activeTourId, activeStepId, stepVersion } = useGuidedTour();
  const isActive = Boolean(isTourOpen && activeTourId && QB_TOUR_IDS.includes(activeTourId));

  const [activeView, setActiveView] = useState<'all' | 'groups'>('all');
  const [searchInput, setSearchInput] = useState('');
  const [bloomFilter, setBloomFilter] = useState<string>('All');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [isGeneratePickerOpen, setIsGeneratePickerOpen] = useState(false);
  const [isGenerateSetupOpen, setIsGenerateSetupOpen] = useState(false);
  const [isSimSetupOpen, setIsSimSetupOpen] = useState(false);
  const [isGroupModalOpen, setIsGroupModalOpen] = useState(false);

  const runIdRef = useRef(0);

  useEffect(() => {
    const handlePrepare = (e: Event) => {
      const customEvent = e as CustomEvent<{ stepId?: string }>;
      const nextStepId = customEvent.detail?.stepId;
      if (!nextStepId || !nextStepId.startsWith('qb-')) return;

      setActiveView(nextStepId === 'qb-groups-grid' ? 'groups' : 'all');
      setSelectedIds(nextStepId === 'qb-first-row' ? [DEMO_QB_SAVED_QUESTIONS[0].id] : []);
      setIsGeneratePickerOpen(nextStepId === 'qb-gen-picker-modal');
      setIsGenerateSetupOpen(nextStepId === 'qb-gen-setup-modal');
      setIsSimSetupOpen(nextStepId === 'qb-sim-setup-modal');
      setIsGroupModalOpen(nextStepId === 'qb-group-modal');
    };

    window.addEventListener('xeenaps-qb-tour-prepare', handlePrepare);
    return () => window.removeEventListener('xeenaps-qb-tour-prepare', handlePrepare);
  }, []);

  useEffect(() => {
    const runId = ++runIdRef.current;
    const isCancelled = () => runIdRef.current !== runId;

    const pause = (ms: number) =>
      new Promise<boolean>((resolve) => {
        window.setTimeout(() => resolve(!isCancelled()), ms);
      });

    if (!isActive || !activeStepId) {
      setActiveView('all');
      setSearchInput('');
      setBloomFilter('All');
      setSelectedIds([]);
      setIsGeneratePickerOpen(false);
      setIsGenerateSetupOpen(false);
      setIsSimSetupOpen(false);
      setIsGroupModalOpen(false);
      return;
    }

    setActiveView(activeStepId === 'qb-groups-grid' ? 'groups' : 'all');
    setSearchInput('');
    setBloomFilter('All');
    setSelectedIds(activeStepId === 'qb-first-row' ? [DEMO_QB_SAVED_QUESTIONS[0].id] : []);
    setIsGeneratePickerOpen(activeStepId === 'qb-gen-picker-modal');
    setIsGenerateSetupOpen(activeStepId === 'qb-gen-setup-modal');
    setIsSimSetupOpen(activeStepId === 'qb-sim-setup-modal');
    setIsGroupModalOpen(activeStepId === 'qb-group-modal');

    const animateStep = async () => {
      if (activeStepId === 'qb-view-switcher') {
        if (!(await pause(450))) return;
        setActiveView('groups');
        if (!(await pause(650))) return;
        setActiveView('all');
        return;
      }

      if (activeStepId === 'qb-filter-bar') {
        if (!(await pause(400))) return;
        setBloomFilter('C4 Analyze');
        if (!(await pause(650))) return;
        setBloomFilter('All');
      }
    };

    void animateStep();

    return () => {
      runIdRef.current += 1;
    };
  }, [isActive, activeStepId, stepVersion]);

  const filteredQuestions = useMemo(() => {
    if (!isActive) return [];
    const q = searchInput.trim().toLowerCase();
    return DEMO_QB_SAVED_QUESTIONS.filter((item) => {
      if (bloomFilter !== 'All' && item.bloomLevel !== bloomFilter) return false;
      if (!q) return true;
      return [item.questionText, item.customLabel, item.verbatimReference, item.collectionTitle]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [isActive, searchInput, bloomFilter]);

  return {
    isActive,
    activeStepId,
    activeView,
    searchInput,
    bloomFilter,
    questions: filteredQuestions,
    draftQuestions: DEMO_QB_DRAFT_QUESTIONS,
    selectedDraftIds: [DEMO_QB_DRAFT_QUESTIONS[0].id],
    groups: DEMO_QB_GROUPS,
    selectedIds,
    isGeneratePickerOpen,
    isGenerateSetupOpen,
    isSimSetupOpen,
    isGroupModalOpen,
  };
};
