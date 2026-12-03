import { useEffect, useRef, useState } from 'react';
import {
  AcademicSearchField,
  LiteratureArticle,
  PicoQueryCriteria,
} from '@logic/types';
import { AcademicSearchResponse } from '@logic/services/academicSearchService';
import { SavedLiteratureItem } from '@logic/services/SavedLiteratureService';
import { useGuidedTour } from '@logic/context/GuidedTourContext';

export const FIND_LIT_TOUR_IDS = ['find-lit-search', 'find-lit-results'];

export const DEMO_LITERATURE_RESULTS: LiteratureArticle[] = [
  {
    paperId: 'demo-art-1',
    title: 'Attention Is All You Need: Parallel Sequence Modeling for Academic Discovery',
    authors: [{ name: 'Ashish Vaswani' }, { name: 'Noam Shazeer' }, { name: 'Niki Parmar' }],
    year: 2024,
    doi: '10.5555/demo.transformer.2024',
    url: 'https://arxiv.org/abs/1706.03762',
    venue: 'Advances in Neural Information Processing Systems (NeurIPS)',
    citationCount: 94210,
    abstract:
      'We propose the Transformer, a network architecture based solely on multi-head self-attention, eliminating recurrent loops while achieving state-of-the-art semantic representation and constant O(1) path length between tokens.',
    isOpenAccess: true,
    pdfUrl: 'https://arxiv.org/pdf/1706.03762.pdf',
    oaUrl: 'https://arxiv.org/abs/1706.03762',
    oaStatus: 'gold',
    sourceApi: 'OpenAlex',
  },
  {
    paperId: 'demo-art-2',
    title: 'Systematic Review of Spaced Repetition and Active Recall in STEM Curricula',
    authors: [{ name: 'Dr. Elena Vance' }, { name: 'Marcus Chen' }],
    year: 2025,
    doi: '10.1007/demo.recall.2025',
    url: 'https://doi.org/10.1007/demo.recall.2025',
    venue: 'Educational Psychology Review',
    citationCount: 142,
    abstract:
      'Across 38 controlled cohorts, spaced testing combined with Bloom-calibrated feedback yielded a 31% improvement in 14-day retention compared with passive rereading.',
    isOpenAccess: true,
    oaUrl: 'https://doi.org/10.1007/demo.recall.2025',
    oaStatus: 'green',
    sourceApi: 'OpenAlex',
  },
  {
    paperId: 'demo-art-3',
    title: 'Deep Learning Triage for Diabetic Retinopathy Screening: A Multi-Center PICO Meta-Analysis',
    authors: [{ name: 'Dr. Maya Lin' }, { name: 'Kenji Sato' }],
    year: 2025,
    doi: '10.1016/demo.dr.2025',
    url: 'https://doi.org/10.1016/demo.dr.2025',
    venue: 'The Lancet Digital Health',
    citationCount: 286,
    abstract:
      'Evaluating sensitivity and specificity of transformer-based fundus screening pipelines versus manual ophthalmology triage across primary clinics.',
    isOpenAccess: false,
    oaStatus: 'closed',
    sourceApi: 'OpenAlex',
  },
];

export const DEMO_SAVED_LITERATURE: SavedLiteratureItem[] = [
  {
    ...DEMO_LITERATURE_RESULTS[0],
    savedAt: '2026-11-28T10:15:00.000Z',
  },
  {
    ...DEMO_LITERATURE_RESULTS[1],
    savedAt: '2026-11-27T16:40:00.000Z',
  },
];

const DEMO_SEARCH_RESPONSE: AcademicSearchResponse = {
  items: DEMO_LITERATURE_RESULTS,
  totalCount: 1248,
  page: 1,
  limit: 15,
  hasMore: true,
  oaCount: 2,
  source: 'OpenAlex (Demo Preview)',
};

const RESULTS_STEP_IDS = new Set([
  'find-lit-results-list',
  'find-lit-add-btn',
  'find-lit-pdf-modal',
  'find-lit-save-btn',
  'find-lit-saved-tab',
]);

export const useFindLiteratureTourDemo = () => {
  const { isActive: isTourOpen, activeTourId, activeStepId, stepVersion } = useGuidedTour();
  const isActive = Boolean(isTourOpen && activeTourId && FIND_LIT_TOUR_IDS.includes(activeTourId));

  const [activeTab, setActiveTab] = useState<'search' | 'saved'>('search');
  const [searchMode, setSearchMode] = useState<'standard' | 'pico' | 'peo' | 'spider'>('standard');
  const [searchField, setSearchField] = useState<AcademicSearchField>('all');
  const [showSyntaxTips, setShowSyntaxTips] = useState(false);
  const [queryInput, setQueryInput] = useState('');
  const [submittedQuery, setSubmittedQuery] = useState('');
  const [picoState, setPicoState] = useState<PicoQueryCriteria>({
    population: '',
    intervention: '',
    comparison: '',
    outcome: '',
  });
  const [yearStart, setYearStart] = useState('');
  const [yearEnd, setYearEnd] = useState('');
  const [sortBy, setSortBy] = useState<'relevance' | 'publication_date' | 'cited_by_count'>('relevance');
  const [openAccessOnly, setOpenAccessOnly] = useState(false);
  const [searchResponse, setSearchResponse] = useState<AcademicSearchResponse | null>(null);
  const [pendingAddRef, setPendingAddRef] = useState<LiteratureArticle | null>(null);
  const [savedIds, setSavedIds] = useState<Set<string>>(
    () => new Set(['demo-art-1', 'demo-art-2'])
  );

  const runIdRef = useRef(0);

  // Synchronous listener so DOM elements mount before tooltip placement calculates
  useEffect(() => {
    const handlePrepare = (e: Event) => {
      const customEvent = e as CustomEvent<{ stepId?: string }>;
      const nextStepId = customEvent.detail?.stepId;
      if (!nextStepId || !nextStepId.startsWith('find-lit-')) return;

      setActiveTab(nextStepId === 'find-lit-saved-tab' ? 'saved' : 'search');
      setShowSyntaxTips(nextStepId === 'find-lit-standard-syntax');
      setPendingAddRef(nextStepId === 'find-lit-pdf-modal' ? DEMO_LITERATURE_RESULTS[0] : null);

      if (nextStepId === 'find-lit-pico-demo') {
        setSearchMode('pico');
        setPicoState({
          population: 'diabetic retinopathy',
          intervention: 'deep learning OR transformer',
          comparison: 'manual grading',
          outcome: 'sensitivity OR diagnostic accuracy',
        });
      } else {
        setSearchMode('standard');
      }

      if (RESULTS_STEP_IDS.has(nextStepId)) {
        setQueryInput('transformer AND "self-attention"');
        setSubmittedQuery('transformer AND "self-attention"');
        setSearchResponse(DEMO_SEARCH_RESPONSE);
      } else {
        setSearchResponse(null);
      }
    };

    window.addEventListener('xeenaps-find-literature-tour-prepare', handlePrepare);
    return () => window.removeEventListener('xeenaps-find-literature-tour-prepare', handlePrepare);
  }, []);

  useEffect(() => {
    const runId = ++runIdRef.current;
    const isCancelled = () => runIdRef.current !== runId;

    const pause = (ms: number) =>
      new Promise<boolean>((resolve) => {
        window.setTimeout(() => resolve(!isCancelled()), ms);
      });

    if (!isActive || !activeStepId) {
      setActiveTab('search');
      setSearchMode('standard');
      setSearchField('all');
      setShowSyntaxTips(false);
      setQueryInput('');
      setSubmittedQuery('');
      setPicoState({ population: '', intervention: '', comparison: '', outcome: '' });
      setYearStart('');
      setYearEnd('');
      setSortBy('relevance');
      setOpenAccessOnly(false);
      setSearchResponse(null);
      setPendingAddRef(null);
      return;
    }

    setActiveTab(activeStepId === 'find-lit-saved-tab' ? 'saved' : 'search');
    setShowSyntaxTips(activeStepId === 'find-lit-standard-syntax');
    setPendingAddRef(activeStepId === 'find-lit-pdf-modal' ? DEMO_LITERATURE_RESULTS[0] : null);
    setSearchField('all');
    setYearStart('');
    setYearEnd('');
    setSortBy('relevance');
    setOpenAccessOnly(false);
    setSavedIds(new Set(['demo-art-1', 'demo-art-2']));

    if (activeStepId === 'find-lit-pico-demo') {
      setSearchMode('pico');
      setPicoState({
        population: 'diabetic retinopathy',
        intervention: 'deep learning OR transformer',
        comparison: 'manual grading',
        outcome: 'sensitivity OR diagnostic accuracy',
      });
    } else {
      setSearchMode('standard');
    }

    if (RESULTS_STEP_IDS.has(activeStepId)) {
      setQueryInput('transformer AND "self-attention"');
      setSubmittedQuery('transformer AND "self-attention"');
      setSearchResponse(DEMO_SEARCH_RESPONSE);
    } else {
      setQueryInput('');
      setSubmittedQuery('');
      setSearchResponse(null);
    }

    const animateStep = async () => {
      if (activeStepId === 'find-lit-mode-switcher') {
        const modes: Array<'standard' | 'pico' | 'peo' | 'spider'> = [
          'pico',
          'peo',
          'spider',
          'standard',
        ];
        for (const m of modes) {
          if (!(await pause(520))) return;
          setSearchMode(m);
        }
        return;
      }

      if (activeStepId === 'find-lit-standard-syntax') {
        if (!(await pause(350))) return;
        setQueryInput('transformer AND "self-attention"');
        return;
      }

      if (activeStepId === 'find-lit-filters-bar') {
        if (!(await pause(320))) return;
        setYearStart('2022');
        setYearEnd('2026');
        if (!(await pause(500))) return;
        setSortBy('cited_by_count');
        if (!(await pause(500))) return;
        setOpenAccessOnly(true);
        return;
      }

      if (activeStepId === 'find-lit-save-btn') {
        if (!(await pause(450))) return;
        setSavedIds((prev) => {
          const next = new Set(prev);
          next.add('demo-art-1');
          return next;
        });
      }
    };

    void animateStep();

    return () => {
      runIdRef.current += 1;
    };
  }, [isActive, activeStepId, stepVersion]);

  return {
    isActive,
    activeStepId,
    activeTab,
    searchMode,
    searchField,
    showSyntaxTips,
    queryInput,
    submittedQuery,
    picoState,
    yearStart,
    yearEnd,
    sortBy,
    openAccessOnly,
    searchResponse,
    pendingAddRef,
    savedIds,
    savedItems: DEMO_SAVED_LITERATURE,
  };
};
