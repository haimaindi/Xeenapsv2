import React, { useCallback, useEffect, useMemo, useState } from 'react';
// @ts-ignore
import { useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowTopRightOnSquareIcon,
  PlusIcon,
  StarIcon,
} from '@heroicons/react/24/outline';
import { StarIcon as StarIconSolid } from '@heroicons/react/24/solid';
import { BrainstormingItem } from '@logic/types';
import {
  deleteBrainstorming,
  fetchBrainstormingPaginatedLookahead,
  toggleBrainstormingFavorite,
} from '@logic/services/BrainstormingService';
import { showXeenapsDeleteConfirm, showXeenapsToast } from '@logic/utils';
import { CompactDropdown } from '@ui/components/common/FormComponents';
import { SmartSearchBox } from '@ui/components/common/SearchComponents';
import { useModuleEntranceReady } from '@ui/components/common/loaders';
import { useGuidedTour } from '@logic/context/GuidedTourContext';
import { useRouteTourStarter } from '@logic/hooks/useRouteTourStarter';
import TourTriggerButton from '@ui/components/common/TourTriggerButton';
import ModuleTourHubModal from '@ui/components/common/ModuleTourHubModal';
import {
  BRAINSTORMING_STATUS_OPTIONS,
  formatBrainstormingDate,
  getBrainstormingStatusClass,
} from './utils/brainstormingHelpers';
import {
  BRAINSTORMING_MAIN_TOUR_IDS,
  useBrainstormingMainTourDemo,
} from './useBrainstormingTourDemo';

const PAGE_LIMIT = 24;

type SortMode = 'newest' | 'oldest' | 'title_asc';

export const BrainstormingMain: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { reopenHubRequest, clearReopenHubRequest } = useGuidedTour();
  useRouteTourStarter(BRAINSTORMING_MAIN_TOUR_IDS);
  const tourDemo = useBrainstormingMainTourDemo();

  const [sessions, setSessions] = useState<BrainstormingItem[]>([]);
  const [hasMore, setHasMore] = useState<boolean>(false);
  const [page, setPage] = useState<number>(1);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [hasInitialFetchDone, setHasInitialFetchDone] = useState<boolean>(false);
  const [isTourHubOpen, setIsTourHubOpen] = useState<boolean>(false);

  useEffect(() => {
    if (
      reopenHubRequest?.hubId === 'brainstorming' &&
      (!reopenHubRequest.returnRoute ||
        reopenHubRequest.returnRoute === location.pathname)
    ) {
      setIsTourHubOpen(true);
      clearReopenHubRequest();
    }
  }, [reopenHubRequest, clearReopenHubRequest, location.pathname]);

  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [selectedStatus, setSelectedStatus] = useState('All');
  const [sortMode, setSortMode] = useState<SortMode>('newest');

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 240);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const sortConfig = useMemo(() => {
    switch (sortMode) {
      case 'oldest':
        return { sortKey: 'created_at', sortDir: 'asc' };
      case 'title_asc':
        return { sortKey: 'proposedTitle', sortDir: 'asc' };
      case 'newest':
      default:
        return { sortKey: 'created_at', sortDir: 'desc' };
    }
  }, [sortMode]);

  const loadSessions = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await fetchBrainstormingPaginatedLookahead(
        page,
        PAGE_LIMIT,
        debouncedSearch,
        { status: selectedStatus },
        sortConfig.sortKey,
        sortConfig.sortDir
      );
      setSessions(res.items || []);
      setHasMore(Boolean(res.hasMore));
    } finally {
      setIsLoading(false);
      setHasInitialFetchDone(true);
    }
  }, [page, debouncedSearch, selectedStatus, sortConfig]);

  useEffect(() => {
    void loadSessions();
  }, [loadSessions]);

  const markModuleReady = useModuleEntranceReady('brainstorming');
  useEffect(() => {
    if (hasInitialFetchDone || tourDemo.isActive) {
      markModuleReady();
    }
  }, [hasInitialFetchDone, tourDemo.isActive, markModuleReady]);

  useEffect(() => {
    const handleUpdated = (e: Event) => {
      const updated = (e as CustomEvent<BrainstormingItem>).detail;
      if (!updated?.id) return;
      setSessions((prev) => {
        const exists = prev.some((item) => item.id === updated.id);
        if (!exists) return [updated, ...prev];
        return prev.map((item) => (item.id === updated.id ? updated : item));
      });
    };

    const handleDeleted = (e: Event) => {
      const deletedId = (e as CustomEvent<string>).detail;
      if (!deletedId) return;
      setSessions((prev) => prev.filter((item) => item.id !== deletedId));
    };

    window.addEventListener('xeenaps-brainstorming-updated', handleUpdated as EventListener);
    window.addEventListener('xeenaps-brainstorming-deleted', handleDeleted as EventListener);
    return () => {
      window.removeEventListener('xeenaps-brainstorming-updated', handleUpdated as EventListener);
      window.removeEventListener('xeenaps-brainstorming-deleted', handleDeleted as EventListener);
    };
  }, []);

  const handleOpenSession = (session: BrainstormingItem) => {
    navigate(`/brainstorming/${session.id}`, { state: { session } });
  };

  const handleToggleFavorite = async (session: BrainstormingItem) => {
    if (tourDemo.isActive) {
      showXeenapsToast('info', 'Demo mode: tour actions do not modify your database.');
      return;
    }
    const updated = await toggleBrainstormingFavorite(session);
    if (!updated) {
      showXeenapsToast('error', 'Failed to update favorite status.');
    }
  };

  const handleDeleteSession = async (session: BrainstormingItem) => {
    if (tourDemo.isActive) {
      showXeenapsToast('info', 'Demo mode: tour actions do not modify your database.');
      return;
    }
    const confirmed = await showXeenapsDeleteConfirm(1);
    if (!confirmed) return;
    const ok = await deleteBrainstorming(session.id);
    if (ok) {
      showXeenapsToast('success', 'Brainstorming session deleted.');
    } else {
      showXeenapsToast('error', 'Failed to delete brainstorming session.');
    }
  };

  const resetFilters = () => {
    setSearchInput('');
    setDebouncedSearch('');
    setSelectedStatus('All');
    setSortMode('newest');
    setPage(1);
  };

  const displayedSessions = tourDemo.isActive ? tourDemo.sessions : sessions;
  const effectiveSearchInput = tourDemo.isActive ? tourDemo.searchInput : searchInput;
  const effectiveStatus = tourDemo.isActive ? tourDemo.selectedStatus : selectedStatus;
  const effectiveSortMode = tourDemo.isActive ? tourDemo.sortMode : sortMode;
  const effectiveLoading = tourDemo.isActive ? false : isLoading;

  const hasActiveFilters =
    Boolean(tourDemo.isActive ? tourDemo.searchInput : debouncedSearch) ||
    effectiveStatus !== 'All' ||
    effectiveSortMode !== 'newest';

  return (
    <div className="space-y-4 pb-16">
      <ModuleTourHubModal
        hubId="brainstorming"
        isOpen={isTourHubOpen}
        onClose={() => setIsTourHubOpen(false)}
      />

      {/* Header */}
      <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <h1 className="text-lg font-extrabold text-primary tracking-tight truncate">
            Brainstorming
          </h1>
          <TourTriggerButton
            tourId="brainstorming-workspace"
            onClick={() => setIsTourHubOpen(true)}
            ariaLabel="Open Brainstorming Guided Tours"
          />
        </div>

        <button
          type="button"
          data-tour="brainstorming-new-btn"
          onClick={() => navigate('/brainstorming/new')}
          className="inline-flex items-center justify-center gap-2 min-h-11 px-4 py-2 rounded-xl bg-primary hover:bg-primary-dark text-white text-sm font-bold transition-colors cursor-pointer shrink-0 shadow-sm"
        >
          <PlusIcon className="w-4 h-4 shrink-0" />
          <span>New Session</span>
        </button>
      </div>

      {/* Filter Toolbar */}
      <div
        data-tour="brainstorming-toolbar"
        className="bg-white border border-slate-200/90 rounded-2xl p-3.5 sm:p-4 space-y-3 shadow-sm"
      >
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-center">
          <div className="lg:col-span-6">
            <SmartSearchBox
              value={effectiveSearchInput}
              onChange={setSearchInput}
              placeholder="Search session label, rough idea, proposed title, or observed gap..."
              className="max-w-none"
            />
          </div>

          <div className="lg:col-span-6 grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 justify-start lg:justify-end">
            <div className="w-full sm:w-44">
              <CompactDropdown
                value={effectiveStatus}
                onChange={(val) => {
                  setSelectedStatus(val);
                  setPage(1);
                }}
                options={['All', ...BRAINSTORMING_STATUS_OPTIONS]}
                placeholder="Status"
                allowCustom={false}
              />
            </div>

            <div className="w-full sm:w-40">
              <CompactDropdown
                value={effectiveSortMode}
                onChange={(val) => {
                  setSortMode(val as SortMode);
                  setPage(1);
                }}
                options={[
                  { label: 'Newest First', value: 'newest' },
                  { label: 'Oldest First', value: 'oldest' },
                  { label: 'Title (A-Z)', value: 'title_asc' },
                ]}
                placeholder="Sort"
                allowCustom={false}
              />
            </div>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="col-span-2 sm:col-span-1 inline-flex items-center justify-center min-h-11 sm:min-h-10 px-4 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-sm font-semibold text-slate-700 transition-colors cursor-pointer"
              >
                Reset
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Directory Table & Mobile Cards */}
      <div
        data-tour="brainstorming-table"
        className="bg-white border border-slate-200/90 rounded-2xl shadow-sm overflow-hidden"
      >
        {effectiveLoading ? (
          <div className="p-4 sm:p-6 space-y-3">
            {[1, 2, 3, 4, 5].map((row) => (
              <div
                key={row}
                className="h-14 rounded-xl bg-slate-100 animate-pulse"
              />
            ))}
          </div>
        ) : displayedSessions.length === 0 ? (
          <div className="py-14 px-4 text-center space-y-3">
            <h3 className="text-base font-bold text-primary">
              {hasActiveFilters
                ? 'No matching brainstorming sessions'
                : 'No brainstorming sessions yet'}
            </h3>
            <p className="text-sm text-slate-500 max-w-md mx-auto leading-relaxed">
              {hasActiveFilters
                ? 'Try adjusting your search keywords or status filters.'
                : 'Start a brainstorming session to structure rough ideas, generate scholarly search queries, and validate your observed gap with real literature.'}
            </p>
            <div className="pt-1">
              {hasActiveFilters ? (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="inline-flex items-center justify-center min-h-11 px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-primary text-sm font-semibold cursor-pointer"
                >
                  Clear Filters
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => navigate('/brainstorming/new')}
                  className="inline-flex items-center justify-center min-h-11 px-4 py-2 rounded-xl bg-primary hover:bg-primary-dark text-white text-sm font-bold cursor-pointer"
                >
                  Create Brainstorming Session
                </button>
              )}
            </div>
          </div>
        ) : (
          <>
            {/* Mobile Card View */}
            <div className="grid grid-cols-1 gap-3.5 p-3.5 md:hidden">
              {displayedSessions.map((session) => {
                const status =
                  session.sessionStatus || (session.isUsed ? 'Ready for Research' : 'Raw Idea');
                const pillarCount =
                  typeof session.pillarsCount === 'number'
                    ? session.pillarsCount
                    : Array.isArray(session.discussionPillars)
                    ? session.discussionPillars.length
                    : 0;
                const refTotal =
                  typeof session.refsTotalCount === 'number'
                    ? session.refsTotalCount
                    : Array.isArray(session.recommendedReferences)
                    ? session.recommendedReferences.length
                    : 0;
                const selectedRefCount =
                  typeof session.refsSelectedCount === 'number'
                    ? session.refsSelectedCount
                    : Array.isArray(session.recommendedReferences)
                    ? session.recommendedReferences.filter((r) => r.isSelected).length
                    : 0;
                const displayTitle =
                  session.proposedTitle ||
                  session.titleProposals?.[0] ||
                  session.label ||
                  'Untitled Brainstorming Session';
                const snippet = session.researchGap || session.roughIdea || '';

                return (
                  <div
                    key={session.id}
                    className="rounded-xl border border-slate-200 bg-white p-4 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-lg text-xs font-semibold border ${getBrainstormingStatusClass(
                            status
                          )}`}
                        >
                          {status}
                        </span>
                        {session.label && (
                          <span className="px-2 py-0.5 rounded-md bg-slate-100 text-primary font-semibold text-xs">
                            {session.label}
                          </span>
                        )}
                      </div>
                      <span className="text-xs font-mono tabular-nums text-slate-500">
                        {formatBrainstormingDate(session.updatedAt || session.createdAt)}
                      </span>
                    </div>

                    <div className="space-y-1.5">
                      <button
                        type="button"
                        onClick={() => handleOpenSession(session)}
                        className="text-base font-bold text-primary hover:underline text-left leading-snug cursor-pointer"
                      >
                        {displayTitle}
                      </button>
                      {snippet && (
                        <p className="text-sm text-slate-600 leading-relaxed line-clamp-2">
                          {snippet}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 font-medium">
                      <span>
                        {pillarCount} {pillarCount === 1 ? 'pillar' : 'pillars'} · {selectedRefCount}/{refTotal} refs selected
                      </span>
                      {session.linkedResearchId && (
                        <button
                          type="button"
                          onClick={() => navigate(`/research/${session.linkedResearchId}`)}
                          className="inline-flex items-center gap-1 text-sm font-semibold text-emerald-700 hover:underline cursor-pointer"
                        >
                          <span>Open Research</span>
                          <ArrowTopRightOnSquareIcon className="w-4 h-4 shrink-0" />
                        </button>
                      )}
                    </div>

                    <div className="pt-2.5 border-t border-slate-100 grid grid-cols-3 gap-2">
                      <button
                        type="button"
                        onClick={() => void handleToggleFavorite(session)}
                        className="min-h-11 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                      >
                        {session.isFavorite ? (
                          <StarIconSolid className="w-4 h-4 text-amber-500 shrink-0" />
                        ) : (
                          <StarIcon className="w-4 h-4 text-slate-400 shrink-0" />
                        )}
                        <span>{session.isFavorite ? 'Starred' : 'Star'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleOpenSession(session)}
                        className="min-h-11 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:border-primary text-primary text-sm font-semibold inline-flex items-center justify-center transition-colors cursor-pointer"
                      >
                        Open
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleDeleteSession(session)}
                        className="min-h-11 px-3 py-2 rounded-xl border border-rose-200 bg-white hover:bg-rose-50 text-rose-600 text-sm font-semibold inline-flex items-center justify-center transition-colors cursor-pointer"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop Table View */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50/90 border-b border-slate-200 text-xs font-bold text-primary">
                    <th className="py-3 px-4 text-center">Session &amp; Concept</th>
                    <th className="py-3 px-3 text-center">Evidence &amp; Pillars</th>
                    <th className="py-3 px-3 text-center">Status</th>
                    <th className="py-3 px-3 text-center">Updated</th>
                    <th className="py-3 px-4 text-right w-px whitespace-nowrap">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {displayedSessions.map((session, sessionIdx) => {
                    const status =
                      session.sessionStatus || (session.isUsed ? 'Ready for Research' : 'Raw Idea');
                    const pillarCount =
                      typeof session.pillarsCount === 'number'
                        ? session.pillarsCount
                        : Array.isArray(session.discussionPillars)
                        ? session.discussionPillars.length
                        : 0;
                    const refTotal =
                      typeof session.refsTotalCount === 'number'
                        ? session.refsTotalCount
                        : Array.isArray(session.recommendedReferences)
                        ? session.recommendedReferences.length
                        : 0;
                    const selectedRefCount =
                      typeof session.refsSelectedCount === 'number'
                        ? session.refsSelectedCount
                        : Array.isArray(session.recommendedReferences)
                        ? session.recommendedReferences.filter((r) => r.isSelected).length
                        : 0;
                    const displayTitle =
                      session.proposedTitle ||
                      session.titleProposals?.[0] ||
                      session.label ||
                      'Untitled Brainstorming Session';
                    const snippet = session.researchGap || session.roughIdea || '';

                    return (
                      <tr
                        key={session.id}
                        className="hover:bg-slate-50/70 transition-colors"
                      >
                        <td className="py-3.5 px-4 max-w-lg">
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              {session.label && (
                                <span className="px-2 py-0.5 rounded-md bg-slate-100 text-primary font-semibold text-xs shrink-0">
                                  {session.label}
                                </span>
                              )}
                              <button
                                type="button"
                                onClick={() => handleOpenSession(session)}
                                className="text-base font-bold text-primary hover:underline text-left cursor-pointer"
                              >
                                {displayTitle}
                              </button>
                            </div>

                            {snippet && (
                              <p className="text-sm text-slate-600 line-clamp-2">
                                {snippet}
                              </p>
                            )}
                          </div>
                        </td>

                        <td className="py-3.5 px-3 whitespace-nowrap text-slate-600">
                          <div className="space-y-0.5 font-medium">
                            <p>
                              {pillarCount} {pillarCount === 1 ? 'pillar' : 'pillars'}
                            </p>
                            <p className="text-xs text-slate-500">
                              {selectedRefCount}/{refTotal} refs selected
                            </p>
                          </div>
                        </td>

                        <td className="py-3.5 px-3 whitespace-nowrap">
                          <div className="flex flex-col items-start gap-1">
                            <span
                              className={`inline-flex items-center px-2.5 py-0.5 rounded-lg text-xs font-semibold border ${getBrainstormingStatusClass(
                                status
                              )}`}
                            >
                              {status}
                            </span>
                            {session.linkedResearchId && (
                              <button
                                type="button"
                                onClick={() =>
                                  navigate(`/research/${session.linkedResearchId}`)
                                }
                                className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline cursor-pointer"
                              >
                                <span>Open Research</span>
                                <ArrowTopRightOnSquareIcon className="w-3.5 h-3.5 shrink-0" />
                              </button>
                            )}
                          </div>
                        </td>

                        <td className="py-3.5 px-3 font-mono tabular-nums text-xs text-slate-500 whitespace-nowrap">
                          {formatBrainstormingDate(session.updatedAt || session.createdAt)}
                        </td>

                        <td className="py-3 px-4 text-right whitespace-nowrap w-px align-middle">
                          <div
                            data-tour={sessionIdx === 0 ? 'brainstorming-row-actions' : undefined}
                            className="inline-flex flex-col items-end gap-1.5"
                          >
                            <button
                              type="button"
                              onClick={() => void handleToggleFavorite(session)}
                              className="w-24 min-h-9 px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                            >
                              {session.isFavorite ? (
                                <StarIconSolid className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                              ) : (
                                <StarIcon className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                              )}
                              <span>{session.isFavorite ? 'Starred' : 'Star'}</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => handleOpenSession(session)}
                              className="w-24 min-h-9 px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white hover:border-primary text-primary text-xs font-semibold inline-flex items-center justify-center transition-colors cursor-pointer whitespace-nowrap"
                            >
                              Open
                            </button>

                            <button
                              type="button"
                              onClick={() => void handleDeleteSession(session)}
                              className="w-24 min-h-9 px-2.5 py-1.5 rounded-xl border border-rose-200 bg-white hover:bg-rose-50 text-rose-600 text-xs font-semibold inline-flex items-center justify-center transition-colors cursor-pointer whitespace-nowrap"
                            >
                              Delete
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}

        {/* Lookahead Pagination Footer */}
        {(displayedSessions.length > 0 || page > 1) && (
          <div className="px-4 py-3 border-t border-slate-100 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2 text-sm">
            <span className="text-slate-600 font-medium">
              Page {page} · {displayedSessions.length}{' '}
              {displayedSessions.length === 1 ? 'session' : 'sessions'}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1 || effectiveLoading || tourDemo.isActive}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center justify-center min-h-11 px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-sm font-semibold transition-colors cursor-pointer disabled:opacity-40"
              >
                Previous
              </button>
              {hasMore && !tourDemo.isActive && (
                <button
                  type="button"
                  disabled={effectiveLoading}
                  onClick={() => setPage((p) => p + 1)}
                  className="inline-flex items-center justify-center min-h-11 px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-primary text-sm font-semibold transition-colors cursor-pointer disabled:opacity-40"
                >
                  Next
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default BrainstormingMain;
