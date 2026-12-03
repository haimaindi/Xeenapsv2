import React, { useState, useEffect } from 'react';
import {
  Search,
  BookOpen,
  ExternalLink,
  FileText,
  ArrowRight,
  ArrowLeft,
  Calendar,
  Sparkles,
  ChevronDown,
  ChevronUp,
  Copy,
  Check,
  HelpCircle,
  Bookmark,
  Plus,
} from 'lucide-react';
import { searchAcademicPapers, AcademicSearchResponse } from '@logic/services/academicSearchService';
import {
  LiteratureArticle,
  AcademicSearchParams,
  AcademicSearchField,
  PicoQueryCriteria,
  SpiderQueryCriteria,
  PeoQueryCriteria,
} from '@logic/types';
import {
  buildPicoQueryString,
  buildSpiderQueryString,
  buildPeoQueryString,
} from '@logic/utils/academicQueryParser';
import { showXeenapsToast } from '@logic/utils/toastUtils';
import { CompactDropdown } from '@ui/components/common/FormDropdown';
import {
  getSavedLiteratureIds,
  getSavedLiteratureCount,
  toggleSaveLiteratureItem,
} from '@logic/services/SavedLiteratureService';
import { SavedLiteratureView } from './SavedLiteratureView';
import { PdfRecommendationModal } from './components/PdfRecommendationModal';
import { CompactActionMenu, CompactActionMenuItem } from './components/CompactActionMenu';
import TourTriggerButton from '@ui/components/common/TourTriggerButton';
import ModuleTourHubModal from '@ui/components/common/ModuleTourHubModal';
import { useGuidedTour } from '@logic/context/GuidedTourContext';
import { useRouteTourStarter } from '@logic/hooks/useRouteTourStarter';
import { FIND_LIT_TOUR_IDS, useFindLiteratureTourDemo } from './useFindLiteratureTourDemo';

type SearchModeType = 'standard' | 'pico' | 'peo' | 'spider';

const SEARCH_MODE_OPTIONS: { label: string; value: SearchModeType }[] = [
  { label: 'Standard Search', value: 'standard' },
  { label: 'PICO Framework', value: 'pico' },
  { label: 'PEO Framework', value: 'peo' },
  { label: 'SPIDER Framework', value: 'spider' },
];

const SEARCH_FIELD_OPTIONS: { label: string; value: AcademicSearchField }[] = [
  { label: 'All Fields', value: 'all' },
  { label: 'Title Only', value: 'title' },
  { label: 'Author Name', value: 'author' },
];

const SORT_OPTIONS: { label: string; value: 'relevance' | 'publication_date' | 'cited_by_count' }[] = [
  { label: 'Most Relevant', value: 'relevance' },
  { label: 'Most Cited', value: 'cited_by_count' },
  { label: 'Newest Year', value: 'publication_date' },
];

const PAGE_SIZE_OPTIONS: { label: string; value: string }[] = [
  { label: '10 per page', value: '10' },
  { label: '15 per page', value: '15' },
  { label: '25 per page', value: '25' },
];

export const AcademicSearchSandboxMain: React.FC = () => {
  const [isTourHubOpen, setIsTourHubOpen] = useState(false);
  const [isCompactModeSwitcher, setIsCompactModeSwitcher] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 1280 : false
  );
  const [isMobileCard, setIsMobileCard] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );

  const { reopenHubRequest, clearReopenHubRequest } = useGuidedTour();
  useRouteTourStarter(FIND_LIT_TOUR_IDS);
  const tourDemo = useFindLiteratureTourDemo();

  useEffect(() => {
    const handleResize = () => {
      setIsCompactModeSwitcher(window.innerWidth < 1280);
      setIsMobileCard(window.innerWidth < 768);
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  useEffect(() => {
    if (reopenHubRequest?.hubId === 'find-literature') {
      setIsTourHubOpen(true);
      clearReopenHubRequest();
    }
  }, [reopenHubRequest, clearReopenHubRequest]);

  // Navigation Tabs: Search vs Saved Literature
  const [activeTab, setActiveTab] = useState<'search' | 'saved'>('search');
  const [savedIds, setSavedIds] = useState<Set<string>>(() => getSavedLiteratureIds());
  const [savedCount, setSavedCount] = useState<number>(() => getSavedLiteratureCount());
  const [pendingAddRef, setPendingAddRef] = useState<LiteratureArticle | null>(null);

  // Search Mode & Framework States
  const [searchMode, setSearchMode] = useState<SearchModeType>('standard');
  const [searchField, setSearchField] = useState<AcademicSearchField>('all');
  const [showSyntaxTips, setShowSyntaxTips] = useState(false);
  const [isCopiedBoolean, setIsCopiedBoolean] = useState(false);

  // Standard Query
  const [queryInput, setQueryInput] = useState('');
  const [submittedQuery, setSubmittedQuery] = useState('');

  // PICO Framework State
  const [picoState, setPicoState] = useState<PicoQueryCriteria>({
    population: '',
    intervention: '',
    comparison: '',
    outcome: '',
  });

  // PEO Framework State
  const [peoState, setPeoState] = useState<PeoQueryCriteria>({
    population: '',
    exposure: '',
    outcome: '',
  });

  // SPIDER Framework State
  const [spiderState, setSpiderState] = useState<SpiderQueryCriteria>({
    sample: '',
    phenomenon: '',
    design: '',
    evaluation: '',
    researchType: '',
  });

  // Filter & Pagination States
  const [yearStart, setYearStart] = useState<string>('');
  const [yearEnd, setYearEnd] = useState<string>('');
  const [sortBy, setSortBy] = useState<'relevance' | 'publication_date' | 'cited_by_count'>('relevance');
  const [openAccessOnly, setOpenAccessOnly] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);

  // Results & Loading States
  const [isLoading, setIsLoading] = useState(false);
  const [searchResponse, setSearchResponse] = useState<AcademicSearchResponse | null>(null);
  const [expandedAbstracts, setExpandedAbstracts] = useState<Record<string, boolean>>({});

  // Effective demo-overridden states during active guided tour
  const effectiveActiveTab = tourDemo.isActive ? tourDemo.activeTab : activeTab;
  const effectiveSearchMode = tourDemo.isActive ? tourDemo.searchMode : searchMode;
  const effectiveSearchField = tourDemo.isActive ? tourDemo.searchField : searchField;
  const effectiveShowSyntaxTips = tourDemo.isActive ? tourDemo.showSyntaxTips : showSyntaxTips;
  const effectiveQueryInput = tourDemo.isActive ? tourDemo.queryInput : queryInput;
  const effectiveSubmittedQuery = tourDemo.isActive ? tourDemo.submittedQuery : submittedQuery;
  const effectivePicoState = tourDemo.isActive ? tourDemo.picoState : picoState;
  const effectiveYearStart = tourDemo.isActive ? tourDemo.yearStart : yearStart;
  const effectiveYearEnd = tourDemo.isActive ? tourDemo.yearEnd : yearEnd;
  const effectiveSortBy = tourDemo.isActive ? tourDemo.sortBy : sortBy;
  const effectiveOpenAccessOnly = tourDemo.isActive ? tourDemo.openAccessOnly : openAccessOnly;
  const effectiveSearchResponse = tourDemo.isActive ? tourDemo.searchResponse : searchResponse;
  const effectivePendingAddRef = tourDemo.isActive ? tourDemo.pendingAddRef : pendingAddRef;
  const effectiveSavedIds = tourDemo.isActive ? tourDemo.savedIds : savedIds;
  const effectiveSavedCount = tourDemo.isActive ? tourDemo.savedItems.length : savedCount;

  // Computed Live Boolean Queries
  const livePicoQuery = buildPicoQueryString(effectivePicoState);
  const livePeoQuery = buildPeoQueryString(peoState);
  const liveSpiderQuery = buildSpiderQueryString(spiderState);

  // Execution Handler
  const handlePerformSearch = async (targetPage = 1) => {
    if (tourDemo.isActive) {
      showXeenapsToast('info', 'Demo preview: Searches run on offline scholarly fixtures during the tour.');
      return;
    }

    let effectiveQuery = '';

    if (searchMode === 'standard') {
      effectiveQuery = queryInput.trim();
      if (!effectiveQuery) {
        showXeenapsToast('warning', 'Please enter a search keyword or topic first.');
        return;
      }
    } else if (searchMode === 'pico') {
      effectiveQuery = livePicoQuery.trim();
      if (!effectiveQuery) {
        showXeenapsToast(
          'warning',
          'Please fill in at least one PICO criterion (Population, Intervention, or Outcome).'
        );
        return;
      }
    } else if (searchMode === 'peo') {
      effectiveQuery = livePeoQuery.trim();
      if (!effectiveQuery) {
        showXeenapsToast(
          'warning',
          'Please fill in at least one PEO criterion (Population, Exposure, or Outcome).'
        );
        return;
      }
    } else if (searchMode === 'spider') {
      effectiveQuery = liveSpiderQuery.trim();
      if (!effectiveQuery) {
        showXeenapsToast(
          'warning',
          'Please fill in at least one SPIDER criterion (Sample, Phenomenon, or Design).'
        );
        return;
      }
    }

    setIsLoading(true);
    setCurrentPage(targetPage);
    setSubmittedQuery(effectiveQuery);

    const params: AcademicSearchParams = {
      query: effectiveQuery,
      page: targetPage,
      limit: pageSize,
      sortBy,
      openAccessOnly,
      searchField: searchMode === 'standard' ? searchField : 'all',
      searchMode,
      pico: searchMode === 'pico' ? picoState : undefined,
      peo: searchMode === 'peo' ? peoState : undefined,
      spider: searchMode === 'spider' ? spiderState : undefined,
      yearStart: yearStart ? parseInt(yearStart, 10) : undefined,
      yearEnd: yearEnd ? parseInt(yearEnd, 10) : undefined,
    };

    try {
      const response = await searchAcademicPapers(params);
      setSearchResponse(response);
      if (response.items.length === 0) {
        showXeenapsToast('info', 'No articles found matching those search criteria.');
      }
    } catch (err: any) {
      console.error('Academic search execution error:', err);
      showXeenapsToast('error', 'Failed to load search results from academic repositories.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      void handlePerformSearch(1);
    }
  };

  const copyToClipboard = (text: string) => {
    if (!text) return;
    void navigator.clipboard.writeText(text);
    setIsCopiedBoolean(true);
    showXeenapsToast('success', 'Boolean query copied.');
    window.setTimeout(() => setIsCopiedBoolean(false), 2000);
  };

  const toggleAbstract = (paperId: string) => {
    setExpandedAbstracts((prev) => ({
      ...prev,
      [paperId]: !prev[paperId],
    }));
  };

  const handleToggleSave = async (article: LiteratureArticle, isSaved: boolean) => {
    if (tourDemo.isActive) {
      showXeenapsToast('info', 'Demo preview: Saved shortlist stays untouched during the tour.');
      return;
    }
    await toggleSaveLiteratureItem(article);
    setSavedIds(getSavedLiteratureIds());
    setSavedCount(getSavedLiteratureCount());
    showXeenapsToast(
      isSaved ? 'info' : 'success',
      isSaved ? 'Removed from saved literature.' : 'Saved literature item.'
    );
  };

  const inputClass =
    'w-full min-h-11 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-base font-medium text-slate-800 placeholder-slate-400 focus:outline-none focus:bg-white focus:border-primary transition-colors';

  return (
    <div className="space-y-4 sm:space-y-5 pb-12 flex-1 flex flex-col min-h-0">
      {/* Top Page Header: Adaptive across Mobile, Tablet, Compact Laptop, and Wide Desktop */}
      <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3 shrink-0">
        <div className="flex items-center justify-between xl:justify-start gap-3 min-w-0">
          <div className="flex items-center gap-2 min-w-0">
            <h1 className="text-lg font-extrabold text-primary tracking-tight truncate">
              Find Literature
            </h1>
            <TourTriggerButton
              tourId="find-lit-search"
              onClick={() => setIsTourHubOpen(true)}
              ariaLabel="Open Find Literature guided tours"
            />
          </div>
          <div
            data-tour="find-lit-tabs"
            className="inline-flex items-center gap-1 p-1 min-h-11 rounded-xl bg-white border border-slate-200 shrink-0"
          >
            <button
              type="button"
              onClick={() => {
                if (!tourDemo.isActive) setActiveTab('search');
              }}
              className={`min-h-9 px-3 py-1.5 rounded-lg text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                effectiveActiveTab === 'search'
                  ? 'bg-primary text-white shadow-sm'
                  : 'text-slate-600 hover:text-primary'
              }`}
            >
              Search
            </button>
            <button
              type="button"
              onClick={() => {
                if (!tourDemo.isActive) setActiveTab('saved');
              }}
              className={`min-h-9 px-3 py-1.5 rounded-lg text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                effectiveActiveTab === 'saved'
                  ? 'bg-primary text-white shadow-sm'
                  : 'text-slate-600 hover:text-primary'
              }`}
            >
              {effectiveSavedCount > 0 ? `Saved (${effectiveSavedCount})` : 'Saved'}
            </button>
          </div>
        </div>

        {effectiveActiveTab === 'search' && (
          <>
            {/* Compact / Mobile / Tablet / Laptop (< xl): Dropdown for Search Mode + Boolean Guide */}
            <div className="flex items-center justify-between sm:justify-end gap-2 w-full xl:hidden">
              <div
                data-tour={isCompactModeSwitcher ? 'find-lit-mode-switcher' : undefined}
                className="flex-1 sm:flex-initial sm:w-52 min-w-0"
              >
                <CompactDropdown
                  options={SEARCH_MODE_OPTIONS}
                  value={effectiveSearchMode}
                  onChange={(val) => {
                    if (!tourDemo.isActive) setSearchMode(val as SearchModeType);
                  }}
                  placeholder="Search Mode"
                />
              </div>

              {effectiveSearchMode === 'standard' && (
                <button
                  type="button"
                  onClick={() => {
                    if (!tourDemo.isActive) setShowSyntaxTips((prev) => !prev);
                  }}
                  className="min-h-11 inline-flex items-center justify-center gap-2 px-3.5 py-2.5 bg-white border border-slate-200 hover:border-primary text-primary rounded-xl font-semibold text-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <HelpCircle className="w-4 h-4 shrink-0" />
                  <span>Boolean Guide</span>
                </button>
              )}
            </div>

            {/* Wide Desktop (>= xl): Segmented Controls on Single Line */}
            <div className="hidden xl:flex items-center gap-2 shrink-0">
              {effectiveSearchMode === 'standard' && (
                <button
                  type="button"
                  onClick={() => {
                    if (!tourDemo.isActive) setShowSyntaxTips((prev) => !prev);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 bg-white border border-slate-200 hover:border-primary text-primary rounded-xl font-semibold text-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <HelpCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>Boolean Guide</span>
                </button>
              )}

              <div
                data-tour={!isCompactModeSwitcher ? 'find-lit-mode-switcher' : undefined}
                className="inline-flex items-center gap-0.5 p-1 rounded-xl bg-white border border-slate-200 shrink-0"
              >
                <button
                  type="button"
                  onClick={() => {
                    if (!tourDemo.isActive) setSearchMode('standard');
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    effectiveSearchMode === 'standard'
                      ? 'bg-primary text-white shadow-sm'
                      : 'text-slate-600 hover:text-primary'
                  }`}
                >
                  Standard Search
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!tourDemo.isActive) setSearchMode('pico');
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    effectiveSearchMode === 'pico'
                      ? 'bg-primary text-white shadow-sm'
                      : 'text-slate-600 hover:text-primary'
                  }`}
                >
                  PICO Framework
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!tourDemo.isActive) setSearchMode('peo');
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    effectiveSearchMode === 'peo'
                      ? 'bg-primary text-white shadow-sm'
                      : 'text-slate-600 hover:text-primary'
                  }`}
                >
                  PEO Framework
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!tourDemo.isActive) setSearchMode('spider');
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    effectiveSearchMode === 'spider'
                      ? 'bg-primary text-white shadow-sm'
                      : 'text-slate-600 hover:text-primary'
                  }`}
                >
                  SPIDER Framework
                </button>
              </div>
            </div>
          </>
        )}
      </div>

      {/* Conditional Content: Search vs Saved Literature */}
      {effectiveActiveTab === 'saved' ? (
        <SavedLiteratureView
          onNavigateToSearch={() => {
            if (!tourDemo.isActive) setActiveTab('search');
          }}
          demoMode={tourDemo.isActive}
          demoItems={tourDemo.savedItems}
        />
      ) : (
        <>
          {/* Main Search & Filter Card */}
          <div className="bg-white border border-slate-200 rounded-2xl p-3.5 sm:p-4 md:p-5 space-y-3.5 sm:space-y-4 shadow-sm">
          {/* Syntax Tips Helper Accordion */}
          {effectiveShowSyntaxTips && effectiveSearchMode === 'standard' && (
            <div className="p-3.5 sm:p-4 bg-sky-50/70 border border-sky-100 rounded-xl text-xs text-slate-700 space-y-2">
              <p className="font-bold text-primary flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-primary shrink-0" />
                <span>Academic Search Engine Syntax</span>
              </p>
              <ul className="grid grid-cols-1 md:grid-cols-2 gap-2 list-disc list-inside text-slate-600">
                <li className="break-words">
                  <span className="font-semibold text-slate-800">Boolean AND / OR / NOT:</span>{' '}
                  <code className="bg-white px-1.5 py-0.5 rounded border border-slate-200 text-primary font-mono break-all">
                    diabetes AND metformin NOT insulin
                  </code>
                </li>
                <li className="break-words">
                  <span className="font-semibold text-slate-800">Exact Phrase (Quotes):</span>{' '}
                  <code className="bg-white px-1.5 py-0.5 rounded border border-slate-200 text-primary font-mono">
                    "systematic review"
                  </code>{' '}
                  or{' '}
                  <code className="bg-white px-1.5 py-0.5 rounded border border-slate-200 text-primary font-mono">
                    "deep learning"
                  </code>
                </li>
                <li className="break-words">
                  <span className="font-semibold text-slate-800">Prefix Truncation (*):</span>{' '}
                  <code className="bg-white px-1.5 py-0.5 rounded border border-slate-200 text-primary font-mono">
                    nurs*
                  </code>{' '}
                  matches nurse, nursing, nurses
                </li>
                <li className="break-words">
                  <span className="font-semibold text-slate-800">Target Specific Fields:</span>{' '}
                  <code className="bg-white px-1.5 py-0.5 rounded border border-slate-200 text-primary font-mono break-all">
                    title:(glaucoma) AND author:(lecun)
                  </code>
                </li>
              </ul>
            </div>
          )}

          {/* MODE 1: Standard Search Box */}
          {effectiveSearchMode === 'standard' && (
            <div
              data-tour="find-lit-standard-controls"
              className="flex flex-col sm:flex-row items-stretch gap-2.5"
            >
              <div className="sm:w-44 md:w-48 shrink-0">
                <CompactDropdown
                  options={SEARCH_FIELD_OPTIONS}
                  value={effectiveSearchField}
                  onChange={(val) => {
                    if (!tourDemo.isActive) setSearchField(val as AcademicSearchField);
                  }}
                  placeholder="All Fields"
                />
              </div>

              <div className="relative flex-1 min-w-0">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={effectiveQueryInput}
                  onChange={(e) => {
                    if (!tourDemo.isActive) setQueryInput(e.target.value);
                  }}
                  onKeyDown={handleKeyDown}
                  placeholder="Enter topic, Boolean operators (AND, OR, NOT), exact phrase..."
                  className="w-full min-h-11 pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-base font-medium text-slate-800 placeholder-slate-400 focus:outline-none focus:bg-white focus:border-primary transition-colors"
                />
              </div>

              <button
                type="button"
                onClick={() => void handlePerformSearch(1)}
                disabled={isLoading}
                className="w-full sm:w-auto min-h-11 px-5 py-2.5 bg-primary hover:bg-primary-dark text-white font-bold text-sm rounded-xl transition-colors shadow-sm disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {isLoading ? (
                  <>
                    <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    <span>Searching...</span>
                  </>
                ) : (
                  <>
                    <Search className="w-4 h-4 shrink-0" />
                    <span>Search Articles</span>
                  </>
                )}
              </button>
            </div>
          )}

          {/* MODE 2: PICO Framework Form */}
          {effectiveSearchMode === 'pico' && (
            <div data-tour="find-lit-framework-form" className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-primary flex items-center gap-1.5">
                    <span className="w-5 h-5 rounded-md bg-primary text-white text-xs font-bold flex items-center justify-center shrink-0">
                      P
                    </span>
                    <span>Population / Problem</span>
                  </label>
                  <input
                    type="text"
                    value={effectivePicoState.population || ''}
                    onChange={(e) => {
                      if (!tourDemo.isActive) {
                        setPicoState((prev) => ({ ...prev, population: e.target.value }));
                      }
                    }}
                    onKeyDown={handleKeyDown}
                    placeholder="e.g. diabetic retinopathy OR elderly patients"
                    className={inputClass}
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-primary flex items-center gap-1.5">
                    <span className="w-5 h-5 rounded-md bg-primary text-white text-xs font-bold flex items-center justify-center shrink-0">
                      I
                    </span>
                    <span>Intervention</span>
                  </label>
                  <input
                    type="text"
                    value={effectivePicoState.intervention || ''}
                    onChange={(e) => {
                      if (!tourDemo.isActive) {
                        setPicoState((prev) => ({ ...prev, intervention: e.target.value }));
                      }
                    }}
                    onKeyDown={handleKeyDown}
                    placeholder="e.g. deep learning OR convolutional neural network"
                    className={inputClass}
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-primary flex items-center gap-1.5">
                    <span className="w-5 h-5 rounded-md bg-primary text-white text-xs font-bold flex items-center justify-center shrink-0">
                      C
                    </span>
                    <span>Comparison / Control (Optional)</span>
                  </label>
                  <input
                    type="text"
                    value={effectivePicoState.comparison || ''}
                    onChange={(e) => {
                      if (!tourDemo.isActive) {
                        setPicoState((prev) => ({ ...prev, comparison: e.target.value }));
                      }
                    }}
                    onKeyDown={handleKeyDown}
                    placeholder="e.g. standard ophthalmoscopy OR manual screening"
                    className={inputClass}
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-primary flex items-center gap-1.5">
                    <span className="w-5 h-5 rounded-md bg-primary text-white text-xs font-bold flex items-center justify-center shrink-0">
                      O
                    </span>
                    <span>Outcome</span>
                  </label>
                  <input
                    type="text"
                    value={effectivePicoState.outcome || ''}
                    onChange={(e) => {
                      if (!tourDemo.isActive) {
                        setPicoState((prev) => ({ ...prev, outcome: e.target.value }));
                      }
                    }}
                    onKeyDown={handleKeyDown}
                    placeholder="e.g. diagnostic accuracy OR sensitivity OR specificity"
                    className={inputClass}
                  />
                </div>
              </div>

              <div className="p-3 sm:p-3.5 bg-slate-50 border border-slate-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex-1 text-xs min-w-0">
                  <span className="font-semibold text-slate-500 block mb-1">
                    Live Boolean Query Preview
                  </span>
                  <code className="text-primary font-mono break-all font-semibold">
                    {livePicoQuery || '(Fill in PICO fields above to generate a Boolean query)'}
                  </code>
                </div>

                <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 w-full sm:w-auto shrink-0">
                  {livePicoQuery && (
                    <button
                      type="button"
                      onClick={() => copyToClipboard(livePicoQuery)}
                      className="min-h-11 justify-center px-3.5 py-2 bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-xl text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap cursor-pointer"
                    >
                      {isCopiedBoolean ? (
                        <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                      ) : (
                        <Copy className="w-4 h-4 shrink-0" />
                      )}
                      <span>{isCopiedBoolean ? 'Copied' : 'Copy Query'}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void handlePerformSearch(1)}
                    disabled={isLoading || !livePicoQuery}
                    className={`min-h-11 justify-center px-4 py-2 bg-primary hover:bg-primary-dark text-white font-bold text-sm rounded-xl transition-colors shadow-sm disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center gap-2 whitespace-nowrap cursor-pointer ${!livePicoQuery ? 'col-span-2' : ''}`}
                  >
                    {isLoading ? (
                      <>
                        <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                        <span>Searching...</span>
                      </>
                    ) : (
                      <>
                        <Search className="w-4 h-4 shrink-0" />
                        <span>Search PICO</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* MODE 3: PEO Framework Form */}
          {effectiveSearchMode === 'peo' && (
            <div data-tour="find-lit-framework-form" className="space-y-3.5">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-primary flex items-center gap-1.5">
                    <span className="w-5 h-5 rounded-md bg-primary text-white text-xs font-bold flex items-center justify-center shrink-0">
                      P
                    </span>
                    <span>Population / Problem</span>
                  </label>
                  <input
                    type="text"
                    value={peoState.population || ''}
                    onChange={(e) =>
                      setPeoState((prev) => ({ ...prev, population: e.target.value }))
                    }
                    onKeyDown={handleKeyDown}
                    placeholder="e.g. nursing students OR healthcare workers"
                    className={inputClass}
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-primary flex items-center gap-1.5">
                    <span className="w-5 h-5 rounded-md bg-primary text-white text-xs font-bold flex items-center justify-center shrink-0">
                      E
                    </span>
                    <span>Exposure</span>
                  </label>
                  <input
                    type="text"
                    value={peoState.exposure || ''}
                    onChange={(e) =>
                      setPeoState((prev) => ({ ...prev, exposure: e.target.value }))
                    }
                    onKeyDown={handleKeyDown}
                    placeholder="e.g. clinical placement OR shift work"
                    className={inputClass}
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-primary flex items-center gap-1.5">
                    <span className="w-5 h-5 rounded-md bg-primary text-white text-xs font-bold flex items-center justify-center shrink-0">
                      O
                    </span>
                    <span>Outcome</span>
                  </label>
                  <input
                    type="text"
                    value={peoState.outcome || ''}
                    onChange={(e) =>
                      setPeoState((prev) => ({ ...prev, outcome: e.target.value }))
                    }
                    onKeyDown={handleKeyDown}
                    placeholder="e.g. burnout OR psychological stress"
                    className={inputClass}
                  />
                </div>
              </div>

              <div className="p-3 sm:p-3.5 bg-slate-50 border border-slate-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex-1 text-xs min-w-0">
                  <span className="font-semibold text-slate-500 block mb-1">
                    Live Boolean Query Preview
                  </span>
                  <code className="text-primary font-mono break-all font-semibold">
                    {livePeoQuery || '(Fill in PEO fields above to generate a Boolean query)'}
                  </code>
                </div>

                <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 w-full sm:w-auto shrink-0">
                  {livePeoQuery && (
                    <button
                      type="button"
                      onClick={() => copyToClipboard(livePeoQuery)}
                      className="min-h-11 justify-center px-3.5 py-2 bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-xl text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap cursor-pointer"
                    >
                      {isCopiedBoolean ? (
                        <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                      ) : (
                        <Copy className="w-4 h-4 shrink-0" />
                      )}
                      <span>{isCopiedBoolean ? 'Copied' : 'Copy Query'}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void handlePerformSearch(1)}
                    disabled={isLoading || !livePeoQuery}
                    className={`min-h-11 justify-center px-4 py-2 bg-primary hover:bg-primary-dark text-white font-bold text-sm rounded-xl transition-colors shadow-sm disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center gap-2 whitespace-nowrap cursor-pointer ${!livePeoQuery ? 'col-span-2' : ''}`}
                  >
                    {isLoading ? (
                      <>
                        <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                        <span>Searching...</span>
                      </>
                    ) : (
                      <>
                        <Search className="w-4 h-4 shrink-0" />
                        <span>Search PEO</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* MODE 4: SPIDER Framework Form */}
          {effectiveSearchMode === 'spider' && (
            <div data-tour="find-lit-framework-form" className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-primary flex items-center gap-1.5">
                    <span className="w-5 h-5 rounded-md bg-primary text-white text-xs font-bold flex items-center justify-center shrink-0">
                      S
                    </span>
                    <span>Sample</span>
                  </label>
                  <input
                    type="text"
                    value={spiderState.sample || ''}
                    onChange={(e) =>
                      setSpiderState((prev) => ({ ...prev, sample: e.target.value }))
                    }
                    onKeyDown={handleKeyDown}
                    placeholder="e.g. medical students OR junior doctors"
                    className={inputClass}
                  />
                </div>

                <div className="space-y-1.5 sm:col-span-2 lg:col-span-2">
                  <label className="text-xs font-semibold text-primary flex items-center gap-1.5">
                    <span className="w-5 h-5 rounded-md bg-primary text-white text-xs font-bold flex items-center justify-center shrink-0">
                      PI
                    </span>
                    <span>Phenomenon of Interest</span>
                  </label>
                  <input
                    type="text"
                    value={spiderState.phenomenon || ''}
                    onChange={(e) =>
                      setSpiderState((prev) => ({ ...prev, phenomenon: e.target.value }))
                    }
                    onKeyDown={handleKeyDown}
                    placeholder="e.g. burnout OR psychological distress during residency"
                    className={inputClass}
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-primary flex items-center gap-1.5">
                    <span className="w-5 h-5 rounded-md bg-primary text-white text-xs font-bold flex items-center justify-center shrink-0">
                      D
                    </span>
                    <span>Design</span>
                  </label>
                  <input
                    type="text"
                    value={spiderState.design || ''}
                    onChange={(e) =>
                      setSpiderState((prev) => ({ ...prev, design: e.target.value }))
                    }
                    onKeyDown={handleKeyDown}
                    placeholder="e.g. interviews OR focus groups OR case study"
                    className={inputClass}
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-primary flex items-center gap-1.5">
                    <span className="w-5 h-5 rounded-md bg-primary text-white text-xs font-bold flex items-center justify-center shrink-0">
                      E
                    </span>
                    <span>Evaluation</span>
                  </label>
                  <input
                    type="text"
                    value={spiderState.evaluation || ''}
                    onChange={(e) =>
                      setSpiderState((prev) => ({ ...prev, evaluation: e.target.value }))
                    }
                    onKeyDown={handleKeyDown}
                    placeholder="e.g. coping strategies OR experiences"
                    className={inputClass}
                  />
                </div>

                <div className="space-y-1.5 sm:col-span-2 lg:col-span-1">
                  <label className="text-xs font-semibold text-primary flex items-center gap-1.5">
                    <span className="w-5 h-5 rounded-md bg-primary text-white text-xs font-bold flex items-center justify-center shrink-0">
                      R
                    </span>
                    <span>Research Type</span>
                  </label>
                  <input
                    type="text"
                    value={spiderState.researchType || ''}
                    onChange={(e) =>
                      setSpiderState((prev) => ({ ...prev, researchType: e.target.value }))
                    }
                    onKeyDown={handleKeyDown}
                    placeholder="e.g. qualitative OR mixed methods"
                    className={inputClass}
                  />
                </div>
              </div>

              <div className="p-3 sm:p-3.5 bg-slate-50 border border-slate-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex-1 text-xs min-w-0">
                  <span className="font-semibold text-slate-500 block mb-1">
                    Live Boolean Query Preview
                  </span>
                  <code className="text-primary font-mono break-all font-semibold">
                    {liveSpiderQuery || '(Fill in SPIDER fields above to generate a Boolean query)'}
                  </code>
                </div>

                <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 w-full sm:w-auto shrink-0">
                  {liveSpiderQuery && (
                    <button
                      type="button"
                      onClick={() => copyToClipboard(liveSpiderQuery)}
                      className="min-h-11 justify-center px-3.5 py-2 bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-xl text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap cursor-pointer"
                    >
                      {isCopiedBoolean ? (
                        <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                      ) : (
                        <Copy className="w-4 h-4 shrink-0" />
                      )}
                      <span>{isCopiedBoolean ? 'Copied' : 'Copy Query'}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void handlePerformSearch(1)}
                    disabled={isLoading || !liveSpiderQuery}
                    className={`min-h-11 justify-center px-4 py-2 bg-primary hover:bg-primary-dark text-white font-bold text-sm rounded-xl transition-colors shadow-sm disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center gap-2 whitespace-nowrap cursor-pointer ${!liveSpiderQuery ? 'col-span-2' : ''}`}
                  >
                    {isLoading ? (
                      <>
                        <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                        <span>Searching...</span>
                      </>
                    ) : (
                      <>
                        <Search className="w-4 h-4 shrink-0" />
                        <span>Search SPIDER</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Search Filters Bar: Grid on Mobile (< sm), Flex on sm+ */}
          <div
            data-tour="find-lit-filters-bar"
            className="pt-3.5 border-t border-slate-100 grid grid-cols-2 sm:flex sm:flex-wrap items-center justify-between gap-2.5 sm:gap-3 text-sm"
          >
            {/* Year Range */}
            <div className="col-span-2 sm:w-auto min-h-11 flex items-center gap-2 text-slate-800 bg-slate-50/80 px-3 py-1.5 rounded-xl border border-slate-200 font-medium">
              <Calendar className="w-4 h-4 text-slate-400 shrink-0" />
              <span className="font-semibold text-slate-700 text-sm shrink-0">Year</span>
              <input
                type="number"
                value={effectiveYearStart}
                onChange={(e) => {
                  if (!tourDemo.isActive) setYearStart(e.target.value);
                }}
                placeholder="From"
                className="w-full min-w-0 sm:w-20 min-h-9 px-2 py-1 bg-white border border-slate-200 rounded-lg text-center font-mono text-base text-slate-800 focus:outline-none focus:border-primary"
              />
              <span className="text-slate-400 shrink-0">-</span>
              <input
                type="number"
                value={effectiveYearEnd}
                onChange={(e) => {
                  if (!tourDemo.isActive) setYearEnd(e.target.value);
                }}
                placeholder="To"
                className="w-full min-w-0 sm:w-20 min-h-9 px-2 py-1 bg-white border border-slate-200 rounded-lg text-center font-mono text-base text-slate-800 focus:outline-none focus:border-primary"
              />
            </div>

            {/* Sort Option */}
            <div className="col-span-1 sm:w-44 min-w-0">
              <CompactDropdown
                options={SORT_OPTIONS}
                value={effectiveSortBy}
                onChange={(val) => {
                  if (!tourDemo.isActive) {
                    setSortBy(val as 'relevance' | 'publication_date' | 'cited_by_count');
                  }
                }}
                placeholder="Sort by"
              />
            </div>

            {/* Items Per Page */}
            <div className="col-span-1 sm:w-36 min-w-0">
              <CompactDropdown
                options={PAGE_SIZE_OPTIONS}
                value={String(pageSize)}
                onChange={(val) => {
                  if (!tourDemo.isActive) setPageSize(Number(val));
                }}
                placeholder="Per page"
              />
            </div>

            {/* Open Access Filter Toggle */}
            <label className="col-span-2 sm:w-auto sm:ml-auto min-h-11 flex items-center justify-between sm:justify-start gap-2 cursor-pointer select-none px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-200 hover:bg-slate-100/70 transition-colors">
              <span className="text-sm text-slate-700 font-semibold whitespace-nowrap">Open Access only</span>
              <input
                type="checkbox"
                checked={effectiveOpenAccessOnly}
                onChange={(e) => {
                  if (!tourDemo.isActive) setOpenAccessOnly(e.target.checked);
                }}
                className="w-4 h-4 rounded text-primary focus:ring-primary accent-primary border-slate-300 cursor-pointer"
              />
            </label>
          </div>
      </div>

      {/* Results Metadata Summary */}
      {effectiveSearchResponse && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-1 text-xs text-slate-500">
          <div className="min-w-0 break-words">
            <span>
              Found{' '}
              <span className="font-bold text-primary tabular-nums">
                {effectiveSearchResponse.totalCount.toLocaleString()}
              </span>{' '}
              articles for{' '}
              <span className="font-semibold text-slate-800">"{effectiveSubmittedQuery}"</span>
            </span>
          </div>
        </div>
      )}

      {/* Results List */}
      <div data-tour="find-lit-results-list" className="space-y-3.5">
        {isLoading && !tourDemo.isActive ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-8 sm:p-12 text-center shadow-sm">
            <div className="w-9 h-9 border-2 border-primary/20 border-t-primary rounded-full animate-spin mx-auto mb-3" />
            <h3 className="text-sm font-bold text-primary">
              Querying Global Academic Repositories...
            </h3>
            <p className="text-xs text-slate-500 mt-1">
              Fetching titles, authors, abstracts, Open Access status, and direct links.
            </p>
          </div>
        ) : effectiveSearchResponse && effectiveSearchResponse.items.length > 0 ? (
          effectiveSearchResponse.items.map((article: LiteratureArticle, idx: number) => {
            const isOpen = expandedAbstracts[article.paperId];
            const authorText =
              article.authors.map((a) => a.name).join(', ') || 'Unknown Authors';
            const openUrl =
              article.pdfUrl ||
              article.oaUrl ||
              (article.doi ? `https://doi.org/${article.doi}` : article.url);
            const isSaved = effectiveSavedIds.has(
              (article.paperId || article.doi || article.title).toLowerCase()
            );

            const mobileActionItems: CompactActionMenuItem[] = [
              {
                id: 'toggle-save',
                label: isSaved ? 'Remove Saved' : 'Save Article',
                icon: (
                  <Bookmark
                    className={`w-3.5 h-3.5 ${isSaved ? 'fill-amber-600 text-amber-600' : ''}`}
                  />
                ),
                tone: isSaved ? 'active' : 'default',
                onClick: () => void handleToggleSave(article, isSaved),
              },
              ...(article.doi
                ? [
                    {
                      id: 'open-doi',
                      label: 'Open DOI',
                      icon: <ExternalLink className="w-3.5 h-3.5" />,
                      href: `https://doi.org/${article.doi}`,
                    },
                  ]
                : []),
            ];

            return (
              <div
                key={article.paperId || idx}
                className={`bg-white rounded-2xl border transition-colors p-3.5 sm:p-4 md:p-5 shadow-sm ${
                  article.isOpenAccess ? 'border-emerald-200' : 'border-slate-200'
                }`}
              >
                <div className="flex flex-col md:flex-row md:items-start justify-between gap-3 md:gap-4">
                  <div className="flex-1 space-y-2 min-w-0">
                    {/* Top Metadata Row */}
                    <div className="flex flex-wrap items-center gap-2">
                      {article.isOpenAccess && (
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-lg text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                          Open Access
                        </span>
                      )}

                      {article.year > 0 && (
                        <span className="text-xs font-mono font-semibold text-slate-600 bg-slate-100 px-2 py-0.5 rounded-lg">
                          {article.year}
                        </span>
                      )}

                      {article.citationCount > 0 && (
                        <span className="text-xs font-semibold text-primary bg-sky-50 px-2 py-0.5 rounded-lg border border-sky-100 tabular-nums">
                          {article.citationCount} Citations
                        </span>
                      )}
                    </div>

                    {/* Title */}
                    <h2 className="text-base font-bold text-primary leading-snug break-words">
                      {article.title}
                    </h2>

                    {/* Authors & Venue */}
                    <div className="text-sm text-slate-600 space-y-0.5">
                      <p className="line-clamp-1 font-medium">
                        <span className="text-slate-400">Authors:</span> {authorText}
                      </p>
                      {article.venue && (
                        <p className="text-slate-500 line-clamp-1">
                          <span className="text-slate-400">Journal / Venue:</span> {article.venue}
                        </p>
                      )}
                    </div>

                    {/* Abstract Section */}
                    {article.abstract && (
                      <div className="pt-1">
                        <p
                          className={`text-xs text-slate-600 leading-relaxed ${
                            isOpen ? '' : 'line-clamp-2'
                          }`}
                        >
                          {article.abstract}
                        </p>
                        {article.abstract.length > 160 && (
                          <button
                            type="button"
                            onClick={() => toggleAbstract(article.paperId)}
                            className="text-xs text-primary hover:underline font-semibold mt-1 inline-flex items-center gap-1 cursor-pointer"
                          >
                            {isOpen ? (
                              <>
                                <span>Hide Abstract</span>
                                <ChevronUp className="w-3.5 h-3.5" />
                              </>
                            ) : (
                              <>
                                <span>Read More</span>
                                <ChevronDown className="w-3.5 h-3.5" />
                              </>
                            )}
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Desktop Action Buttons Column */}
                  <div className="hidden md:flex md:flex-col md:items-end justify-start gap-2 shrink-0">
                    {openUrl && (
                      <a
                        href={openUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 transition-colors shadow-sm whitespace-nowrap cursor-pointer"
                      >
                        <BookOpen className="w-3.5 h-3.5 shrink-0" />
                        <span>Open</span>
                      </a>
                    )}

                    <button
                      type="button"
                      data-tour={idx === 0 && !isMobileCard ? 'find-lit-first-add-btn' : undefined}
                      onClick={() => {
                        if (!tourDemo.isActive) setPendingAddRef(article);
                      }}
                      className="px-3 py-1.5 bg-primary hover:bg-primary-dark text-white rounded-xl text-xs font-bold shadow-sm transition-colors inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <Plus className="w-3.5 h-3.5 shrink-0" />
                      <span>Add to Library</span>
                    </button>

                    <button
                      type="button"
                      data-tour={idx === 0 && !isMobileCard ? 'find-lit-first-save-btn' : undefined}
                      onClick={() => void handleToggleSave(article, isSaved)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                        isSaved
                          ? 'bg-amber-100 text-amber-900 border border-amber-300'
                          : 'bg-white hover:bg-amber-50 text-slate-700 border border-slate-200 hover:border-amber-200'
                      }`}
                    >
                      <Bookmark className={`w-3.5 h-3.5 shrink-0 ${isSaved ? 'fill-amber-600 text-amber-600' : ''}`} />
                      <span>{isSaved ? 'Saved' : 'Save'}</span>
                    </button>

                    {article.doi && (
                      <a
                        href={`https://doi.org/${article.doi}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs text-slate-400 hover:text-primary underline font-mono truncate max-w-xs"
                        title={`DOI: ${article.doi}`}
                      >
                        DOI: {article.doi}
                      </a>
                    )}
                  </div>

                  {/* Mobile / Compact Action Row (Fits 1 line cleanly with Actions Dropdown) */}
                  <div className="flex md:hidden items-center gap-2 pt-2.5 border-t border-slate-100">
                    <button
                      type="button"
                      data-tour={idx === 0 && isMobileCard ? 'find-lit-first-add-btn' : undefined}
                      onClick={() => {
                        if (!tourDemo.isActive) setPendingAddRef(article);
                      }}
                      className="flex-1 min-w-0 min-h-11 px-3 py-2 bg-primary hover:bg-primary-dark text-white rounded-xl text-sm font-bold shadow-sm transition-colors inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
                    >
                      <Plus className="w-4 h-4 shrink-0" />
                      <span className="truncate">Add to Library</span>
                    </button>

                    {openUrl && (
                      <a
                        href={openUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-11 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-sm font-bold text-white bg-emerald-600 hover:bg-emerald-700 transition-colors shadow-sm whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <BookOpen className="w-4 h-4 shrink-0" />
                        <span>Open</span>
                      </a>
                    )}

                    <span
                      data-tour={idx === 0 && isMobileCard ? 'find-lit-first-save-btn' : undefined}
                      className="inline-flex shrink-0"
                    >
                      <CompactActionMenu label="Actions" items={mobileActionItems} />
                    </span>
                  </div>
                </div>
              </div>
            );
          })
        ) : effectiveSearchResponse ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-8 sm:p-12 text-center shadow-sm">
            <FileText className="w-10 h-10 text-slate-300 mx-auto mb-3" />
            <h3 className="text-base font-bold text-slate-700">No Matching Articles Found</h3>
            <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">
              Try broader keywords, adjust the year range, or verify your query syntax.
            </p>
          </div>
        ) : (
          <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-8 sm:p-12 text-center">
            <div className="w-11 h-11 rounded-xl bg-sky-50 text-primary flex items-center justify-center mx-auto mb-3">
              <BookOpen className="w-5 h-5" />
            </div>
            <h3 className="text-base font-bold text-primary">Ready to Search</h3>
            <p className="text-sm text-slate-500 mt-1 max-w-lg mx-auto leading-relaxed">
              Enter your research keywords above to search global academic literature. Open Access articles are prioritized at the top.
            </p>
          </div>
        )}
      </div>

      {/* Pagination Bar */}
      {effectiveSearchResponse && effectiveSearchResponse.totalCount > pageSize && (
        <div className="flex items-center justify-between gap-2 bg-white rounded-2xl border border-slate-200 px-3.5 sm:px-5 py-3 shadow-sm text-sm">
          <button
            type="button"
            disabled={currentPage <= 1 || isLoading || tourDemo.isActive}
            onClick={() => void handlePerformSearch(currentPage - 1)}
            className="min-h-11 inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200 text-primary hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" />
            <span>Previous</span>
          </button>

          <span className="text-slate-500 font-medium tabular-nums whitespace-nowrap text-xs sm:text-sm">
            Page <span className="font-bold text-primary">{currentPage}</span> of{' '}
            <span className="font-bold text-primary">
              {Math.ceil(effectiveSearchResponse.totalCount / pageSize)}
            </span>
          </span>

          <button
            type="button"
            disabled={!effectiveSearchResponse.hasMore || isLoading || tourDemo.isActive}
            onClick={() => void handlePerformSearch(currentPage + 1)}
            className="min-h-11 inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200 text-primary hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>Next</span>
            <ArrowRight className="w-4 h-4 shrink-0" />
          </button>
        </div>
      )}
        </>
      )}

      {/* PDF Recommendation Modal before Add to Library */}
      <PdfRecommendationModal
        article={effectivePendingAddRef}
        onClose={() => {
          if (!tourDemo.isActive) setPendingAddRef(null);
        }}
        demoMode={tourDemo.isActive}
      />

      <ModuleTourHubModal
        hubId="find-literature"
        isOpen={isTourHubOpen}
        onClose={() => setIsTourHubOpen(false)}
      />
    </div>
  );
};

export default AcademicSearchSandboxMain;
