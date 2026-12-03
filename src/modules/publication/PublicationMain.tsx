import React, { useCallback, useEffect, useMemo, useState } from 'react';
// @ts-ignore
import { Route, Routes, useNavigate } from 'react-router-dom';
import { PlusIcon } from '@heroicons/react/24/outline';
import { Pin, Trash2 } from 'lucide-react';
import { PublicationItem, PublicationStatus } from '@logic/types';
import {
  deletePublication,
  fetchPublicationsPaginatedLookahead,
  togglePublicationFavorite,
} from '@logic/services/PublicationService';
import { showXeenapsDeleteConfirm, showXeenapsToast } from '@logic/utils';
import { lazyWithRetry } from '@logic/utils/lazyWithRetry';
import { routeImporters } from '@logic/utils/routePreloader';
import { GlobalAppLoader } from '@ui/components/common/LoadingComponents';
import { useModuleEntranceReady } from '@ui/components/common/loaders';
import { SmartSearchBox } from '@ui/components/common/SearchComponents';
import { CompactDropdown } from '@ui/components/common/FormComponents';
import TourTriggerButton from '@ui/components/common/TourTriggerButton';
import ModuleTourHubModal from '@ui/components/common/ModuleTourHubModal';
import { useGuidedTour } from '@logic/context/GuidedTourContext';
import { useRouteTourStarter } from '@logic/hooks/useRouteTourStarter';
import { PublicationCitationModal } from './components/PublicationCitationModal';
import {
  ALL_PUBLICATION_TOUR_IDS,
  usePublicationMainTourDemo,
} from './usePublicationTourDemo';

const PublicationDetailPage = lazyWithRetry(routeImporters.PublicationDetailPage);
import {
  getOrderedAuthors,
  getPublicationStatusClass,
  isSafeHttpUrl,
  normalizePublicationUrl,
  PUBLICATION_INDEXING_OPTIONS,
  PUBLICATION_STATUS_OPTIONS,
  PUBLICATION_TYPE_OPTIONS,
} from './utils/publicationHelpers';

const PAGE_LIMIT = 24;

type SortMode = 'newest' | 'oldest' | 'year_desc' | 'title_asc';

const PublicationDirectory: React.FC = () => {
  const navigate = useNavigate();

  const { reopenHubRequest, clearReopenHubRequest } = useGuidedTour();
  useRouteTourStarter(ALL_PUBLICATION_TOUR_IDS);
  const tourDemo = usePublicationMainTourDemo();
  const [isTourHubOpen, setIsTourHubOpen] = useState(false);

  useEffect(() => {
    if (reopenHubRequest?.hubId === 'publication') {
      setIsTourHubOpen(true);
      clearReopenHubRequest();
    }
  }, [reopenHubRequest, clearReopenHubRequest]);

  const [publications, setPublications] = useState<PublicationItem[]>([]);
  const [hasMore, setHasMore] = useState<boolean>(false);
  const [page, setPage] = useState<number>(1);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [hasInitialFetchDone, setHasInitialFetchDone] = useState<boolean>(false);

  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [selectedType, setSelectedType] = useState('All');
  const [selectedStatus, setSelectedStatus] = useState('All');
  const [selectedIndexing, setSelectedIndexing] = useState('All');
  const [selectedYear, setSelectedYear] = useState('All');
  const [onlyPinned, setOnlyPinned] = useState(false);
  const [sortMode, setSortMode] = useState<SortMode>('newest');

  const [citationTarget, setCitationTarget] = useState<PublicationItem | null>(null);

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
      case 'year_desc':
        return { sortKey: 'year', sortDir: 'desc' };
      case 'title_asc':
        return { sortKey: 'title', sortDir: 'asc' };
      case 'newest':
      default:
        return { sortKey: 'created_at', sortDir: 'desc' };
    }
  }, [sortMode]);

  const yearOptions = useMemo(() => {
    const currentYear = new Date().getFullYear();
    const baseYears = Array.from({ length: 12 }, (_, idx) => String(currentYear + 1 - idx));
    const itemYears = publications.map((p) => p.year).filter(Boolean);
    const merged = Array.from(new Set([...baseYears, ...itemYears])).sort((a, b) =>
      b.localeCompare(a)
    );
    return ['All', ...merged];
  }, [publications]);

  const loadPublications = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await fetchPublicationsPaginatedLookahead(
        page,
        PAGE_LIMIT,
        debouncedSearch,
        {
          type: selectedType,
          status: selectedStatus,
          indexing: selectedIndexing,
          year: selectedYear,
          onlyFavorites: onlyPinned,
        },
        sortConfig.sortKey,
        sortConfig.sortDir
      );
      setPublications(res.items || []);
      setHasMore(Boolean(res.hasMore));
    } finally {
      setIsLoading(false);
      setHasInitialFetchDone(true);
    }
  }, [
    page,
    debouncedSearch,
    selectedType,
    selectedStatus,
    selectedIndexing,
    selectedYear,
    onlyPinned,
    sortConfig,
  ]);

  useEffect(() => {
    void loadPublications();
  }, [loadPublications]);

  const markModuleReady = useModuleEntranceReady('publication');
  useEffect(() => {
    if (hasInitialFetchDone || tourDemo.isActive) {
      markModuleReady();
    }
  }, [hasInitialFetchDone, tourDemo.isActive, markModuleReady]);

  useEffect(() => {
    const handleUpdated = (e: Event) => {
      const updated = (e as CustomEvent<PublicationItem>).detail;
      if (!updated?.id) return;
      setPublications((prev) => {
        const exists = prev.some((item) => item.id === updated.id);
        if (!exists) return [updated, ...prev];
        return prev.map((item) => (item.id === updated.id ? updated : item));
      });
    };

    const handleDeleted = (e: Event) => {
      const deletedId = (e as CustomEvent<string>).detail;
      if (!deletedId) return;
      setPublications((prev) => prev.filter((item) => item.id !== deletedId));
    };

    window.addEventListener('xeenaps-publication-updated', handleUpdated as EventListener);
    window.addEventListener('xeenaps-publication-deleted', handleDeleted as EventListener);
    return () => {
      window.removeEventListener('xeenaps-publication-updated', handleUpdated as EventListener);
      window.removeEventListener('xeenaps-publication-deleted', handleDeleted as EventListener);
    };
  }, []);

  const handleOpenPublication = (publication: PublicationItem) => {
    navigate(`/publication/${publication.id}`, { state: { publication } });
  };

  const handleTogglePin = async (publication: PublicationItem) => {
    const updated = await togglePublicationFavorite(publication);
    if (updated) {
      if (onlyPinned && !updated.isFavorite) {
        setPublications((prev) => prev.filter((item) => item.id !== updated.id));
      } else {
        setPublications((prev) =>
          prev.map((item) => (item.id === updated.id ? updated : item))
        );
      }
      showXeenapsToast(
        'success',
        updated.isFavorite ? 'Publication pinned.' : 'Publication unpinned.'
      );
    }
  };

  const handleDeletePublication = async (publication: PublicationItem) => {
    const confirmed = await showXeenapsDeleteConfirm(1);
    if (!confirmed) return;
    const ok = await deletePublication(publication.id);
    if (ok) {
      showXeenapsToast('success', 'Publication deleted.');
    } else {
      showXeenapsToast('error', 'Failed to delete publication.');
    }
  };

  const resetFilters = () => {
    setSearchInput('');
    setDebouncedSearch('');
    setSelectedType('All');
    setSelectedStatus('All');
    setSelectedIndexing('All');
    setSelectedYear('All');
    setOnlyPinned(false);
    setPage(1);
  };

  const hasActiveFilters =
    Boolean(debouncedSearch) ||
    selectedType !== 'All' ||
    selectedStatus !== 'All' ||
    selectedIndexing !== 'All' ||
    selectedYear !== 'All' ||
    onlyPinned;

  const effectivePublications = tourDemo.isActive
    ? tourDemo.publications
    : publications;
  const effectiveSearchInput = tourDemo.isActive
    ? tourDemo.searchInput
    : searchInput;
  const effectiveSelectedType = tourDemo.isActive
    ? tourDemo.selectedType
    : selectedType;
  const effectiveSelectedStatus = tourDemo.isActive
    ? tourDemo.selectedStatus
    : selectedStatus;
  const effectiveSelectedIndexing = tourDemo.isActive
    ? tourDemo.selectedIndexing
    : selectedIndexing;
  const effectiveOnlyPinned = tourDemo.isActive
    ? tourDemo.onlyPinned
    : onlyPinned;
  const effectiveSortMode = tourDemo.isActive ? tourDemo.sortMode : sortMode;
  const effectiveIsLoading = tourDemo.isActive ? false : isLoading;
  const effectiveCitationTarget = tourDemo.isActive
    ? tourDemo.demoCitationTarget
    : citationTarget;

  return (
    <div className="space-y-4 pb-16">
      {/* Header */}
      <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <h1 className="text-lg font-extrabold text-primary tracking-tight truncate">
            Publication
          </h1>
          <TourTriggerButton
            tourId="publication-directory"
            onClick={() => setIsTourHubOpen(true)}
            ariaLabel="Open Publication guided tours"
          />
        </div>

        <button
          type="button"
          data-tour="publication-new-btn"
          onClick={() => {
            if (!tourDemo.isActive) navigate('/publication/new');
          }}
          className="inline-flex items-center justify-center gap-2 min-h-11 px-4 py-2 rounded-xl bg-primary hover:bg-primary-dark text-white text-sm font-bold transition-colors cursor-pointer shrink-0 shadow-sm"
        >
          <PlusIcon className="w-4 h-4 shrink-0" />
          <span>Add Publication</span>
        </button>
      </div>

      {/* Filter Toolbar */}
      <div
        data-tour="publication-toolbar"
        className="bg-white border border-slate-200/90 rounded-2xl p-3.5 sm:p-4 space-y-3 shadow-sm"
      >
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-center">
          <div className="lg:col-span-5">
            <SmartSearchBox
              value={effectiveSearchInput}
              onChange={(val) => {
                if (!tourDemo.isActive) setSearchInput(val);
              }}
              placeholder="Search title, authors, journal, DOI, or keywords..."
              className="max-w-none"
            />
          </div>

          <div className="lg:col-span-7 grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 justify-start lg:justify-end">
            <div className="w-full sm:w-36">
              <CompactDropdown
                value={effectiveSelectedType}
                onChange={(val) => {
                  if (tourDemo.isActive) return;
                  setSelectedType(val);
                  setPage(1);
                }}
                options={['All', ...PUBLICATION_TYPE_OPTIONS]}
                placeholder="Type"
                allowCustom={false}
              />
            </div>

            <div className="w-full sm:w-36">
              <CompactDropdown
                value={effectiveSelectedStatus}
                onChange={(val) => {
                  if (tourDemo.isActive) return;
                  setSelectedStatus(val);
                  setPage(1);
                }}
                options={['All', ...PUBLICATION_STATUS_OPTIONS]}
                placeholder="Status"
                allowCustom={false}
              />
            </div>

            <div className="w-full sm:w-36">
              <CompactDropdown
                value={effectiveSelectedIndexing}
                onChange={(val) => {
                  if (tourDemo.isActive) return;
                  setSelectedIndexing(val);
                  setPage(1);
                }}
                options={['All', ...PUBLICATION_INDEXING_OPTIONS]}
                placeholder="Indexing"
                allowCustom={false}
              />
            </div>

            <div className="w-full sm:w-28">
              <CompactDropdown
                value={selectedYear}
                onChange={(val) => {
                  if (tourDemo.isActive) return;
                  setSelectedYear(val);
                  setPage(1);
                }}
                options={yearOptions}
                placeholder="Year"
                allowCustom={false}
              />
            </div>

            <div className="w-full sm:w-36">
              <CompactDropdown
                value={effectiveSortMode}
                onChange={(val) => {
                  if (tourDemo.isActive) return;
                  setSortMode(val as SortMode);
                  setPage(1);
                }}
                options={[
                  { label: 'Newest First', value: 'newest' },
                  { label: 'Oldest First', value: 'oldest' },
                  { label: 'Year (Newest)', value: 'year_desc' },
                  { label: 'Title (A-Z)', value: 'title_asc' },
                ]}
                placeholder="Sort"
                allowCustom={false}
              />
            </div>

            <button
              type="button"
              onClick={() => {
                if (tourDemo.isActive) return;
                setOnlyPinned(!onlyPinned);
                setPage(1);
              }}
              className={`inline-flex items-center justify-center gap-2 min-h-11 sm:min-h-10 px-3.5 py-2 rounded-xl border text-sm font-semibold transition-colors cursor-pointer ${
                effectiveOnlyPinned
                  ? 'bg-amber-50 border-amber-300 text-amber-800'
                  : 'bg-white border-slate-200 text-slate-700 hover:border-primary hover:text-primary'
              }`}
            >
              <Pin className="w-4 h-4 shrink-0" />
              <span>Pinned</span>
            </button>

            {hasActiveFilters && !tourDemo.isActive && (
              <button
                type="button"
                onClick={resetFilters}
                className="col-span-2 sm:col-span-1 inline-flex items-center justify-center min-h-11 sm:min-h-10 px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-sm font-semibold text-slate-700 cursor-pointer"
              >
                Reset
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Directory List */}
      <div
        data-tour="publication-list"
        className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-sm"
      >
        {effectiveIsLoading ? (
          <div className="p-4 sm:p-6 space-y-3 animate-pulse">
            {[1, 2, 3, 4].map((row) => (
              <div key={row} className="h-14 bg-slate-100 rounded-xl" />
            ))}
          </div>
        ) : effectivePublications.length === 0 ? (
          <div className="py-12 px-4 text-center space-y-3">
            <p className="text-base font-bold text-primary">No publication records found</p>
            <p className="text-sm text-slate-500 max-w-md mx-auto leading-relaxed">
              {hasActiveFilters
                ? 'Try clearing or adjusting your active search and filter criteria.'
                : 'Add your journal articles, books, proceedings, or intellectual property outputs to begin archiving.'}
            </p>
            {!hasActiveFilters && !tourDemo.isActive && (
              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => navigate('/publication/new')}
                  className="inline-flex items-center justify-center min-h-11 px-4 py-2 rounded-xl bg-primary hover:bg-primary-dark text-white text-sm font-bold transition-colors cursor-pointer"
                >
                  Add First Publication
                </button>
              </div>
            )}
          </div>
        ) : (
          <>
            {/* Mobile Card Layout */}
            <div className="grid grid-cols-1 gap-3.5 p-3.5 md:hidden">
              {effectivePublications.map((pub) => {
                const orderedAuthors = getOrderedAuthors(pub);
                const authorSummary =
                  orderedAuthors.length > 0
                    ? orderedAuthors.map((a) => a.name).join(', ')
                    : 'No authors listed';
                const linkTarget = pub.manuscriptLink
                  ? normalizePublicationUrl(pub.manuscriptLink)
                  : pub.doi
                  ? `https://doi.org/${pub.doi.replace(/^https?:\/\/(dx\.)?doi\.org\//i, '')}`
                  : '';
                const hasValidLink = Boolean(linkTarget) && isSafeHttpUrl(linkTarget);

                return (
                  <div
                    key={pub.id}
                    onClick={() => handleOpenPublication(pub)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        handleOpenPublication(pub);
                      }
                    }}
                    className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 hover:border-primary/40 transition-colors cursor-pointer"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-lg border text-xs font-semibold ${getPublicationStatusClass(
                            pub.status || PublicationStatus.DRAFT
                          )}`}
                        >
                          {pub.status || PublicationStatus.DRAFT}
                        </span>
                        {pub.indexing && (
                          <span className="px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200 text-slate-700 text-xs font-semibold">
                            {pub.indexing}
                          </span>
                        )}
                        {pub.quartile && (
                          <span className="px-2 py-0.5 rounded-md bg-sky-50 border border-sky-200 text-primary text-xs font-bold">
                            {pub.quartile}
                          </span>
                        )}
                      </div>
                      {pub.year && (
                        <span className="text-xs font-mono font-semibold text-slate-600">
                          {pub.year}
                        </span>
                      )}
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-start gap-1.5">
                        {pub.isFavorite && (
                          <Pin className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                        )}
                        <h3 className="text-base font-bold text-primary leading-snug line-clamp-2">
                          {pub.title || 'Untitled Publication'}
                        </h3>
                      </div>
                      <p className="text-sm text-slate-600 leading-relaxed line-clamp-2">
                        {authorSummary}
                      </p>
                      <p className="text-xs font-medium text-slate-500 truncate">
                        {[pub.publisherName, pub.type].filter(Boolean).join(' · ') || 'Journal'}
                      </p>
                    </div>

                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="pt-2.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setCitationTarget(pub)}
                          className="inline-flex items-center justify-center min-h-11 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:border-primary text-primary text-sm font-semibold transition-colors cursor-pointer"
                        >
                          Cite
                        </button>
                        {hasValidLink && (
                          <a
                            href={linkTarget}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center justify-center min-h-11 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:border-primary text-primary text-sm font-semibold transition-colors"
                          >
                            Link
                          </a>
                        )}
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void handleTogglePin(pub)}
                          aria-label={pub.isFavorite ? 'Unpin' : 'Pin'}
                          className={`inline-flex items-center justify-center min-h-11 min-w-11 px-3 py-2 rounded-xl border transition-colors cursor-pointer ${
                            pub.isFavorite
                              ? 'bg-amber-50 border-amber-300 text-amber-700'
                              : 'bg-white border-slate-200 text-slate-600 hover:border-primary hover:text-primary'
                          }`}
                        >
                          <Pin className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeletePublication(pub)}
                          aria-label="Delete publication"
                          className="inline-flex items-center justify-center min-h-11 min-w-11 px-3 py-2 rounded-xl border border-rose-200 bg-white text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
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
                    <th className="py-3 px-4 text-center">Publication Title &amp; Authors</th>
                    <th className="py-3 px-3 text-center">Type &amp; Venue</th>
                    <th className="py-3 px-3 text-center">Indexing &amp; Rank</th>
                    <th className="py-3 px-3 text-center">Year</th>
                    <th className="py-3 px-3 text-center">Status</th>
                    <th className="py-3 px-4 text-center">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {effectivePublications.map((pub, pubIdx) => {
                    const orderedAuthors = getOrderedAuthors(pub);
                    const authorSummary =
                      orderedAuthors.length > 0
                        ? orderedAuthors.map((a) => a.name).join(', ')
                        : 'No authors listed';
                    const linkTarget = pub.manuscriptLink
                      ? normalizePublicationUrl(pub.manuscriptLink)
                      : pub.doi
                      ? `https://doi.org/${pub.doi.replace(/^https?:\/\/(dx\.)?doi\.org\//i, '')}`
                      : '';
                    const hasValidLink = Boolean(linkTarget) && isSafeHttpUrl(linkTarget);

                    return (
                      <tr
                        key={pub.id}
                        onClick={() => handleOpenPublication(pub)}
                        className="hover:bg-slate-50/80 transition-colors cursor-pointer"
                      >
                        <td className="py-3.5 px-4 max-w-md">
                          <div className="space-y-1">
                            <div className="flex items-start gap-1.5">
                              {pub.isFavorite && (
                                <Pin className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                              )}
                              <p className="text-base font-bold text-primary leading-snug line-clamp-2">
                                {pub.title || 'Untitled Publication'}
                              </p>
                            </div>
                            <p className="text-sm text-slate-600 whitespace-normal break-words leading-relaxed">{authorSummary}</p>
                          </div>
                        </td>

                        <td className="py-3.5 px-3 max-w-xs">
                          <div className="space-y-0.5">
                            <p className="font-semibold text-slate-800 truncate">
                              {pub.publisherName || '-'}
                            </p>
                            <p className="text-xs text-slate-500">{pub.type || 'Journal'}</p>
                          </div>
                        </td>

                        <td className="py-3.5 px-3">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {pub.indexing && (
                              <span className="px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200 text-slate-700 text-xs font-semibold">
                                {pub.indexing}
                              </span>
                            )}
                            {pub.quartile && (
                              <span className="px-2 py-0.5 rounded-md bg-sky-50 border border-sky-200 text-primary text-xs font-bold">
                                {pub.quartile}
                              </span>
                            )}
                            {!pub.indexing && !pub.quartile && (
                              <span className="text-slate-400">-</span>
                            )}
                          </div>
                        </td>

                        <td className="py-3.5 px-3 font-mono font-semibold text-slate-700">
                          {pub.year || '-'}
                        </td>

                        <td className="py-3.5 px-3">
                          <span
                            className={`inline-flex items-center px-2.5 py-0.5 rounded-lg border text-xs font-semibold ${getPublicationStatusClass(
                              pub.status || PublicationStatus.DRAFT
                            )}`}
                          >
                            {pub.status || PublicationStatus.DRAFT}
                          </span>
                        </td>

                        <td
                          data-tour={pubIdx === 0 ? 'publication-row-actions' : undefined}
                          className="py-3.5 px-4 text-right"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                if (tourDemo.isActive) {
                                  tourDemo.setDemoCitationTarget(pub);
                                } else {
                                  setCitationTarget(pub);
                                }
                              }}
                              className="inline-flex items-center justify-center min-h-11 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:border-primary text-primary text-sm font-semibold transition-colors cursor-pointer"
                            >
                              Cite
                            </button>

                            {hasValidLink && (
                              <a
                                href={linkTarget}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center justify-center min-h-11 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:border-primary text-primary text-sm font-semibold transition-colors"
                              >
                                Link
                              </a>
                            )}

                            <button
                              type="button"
                              onClick={() => {
                                if (!tourDemo.isActive) void handleTogglePin(pub);
                              }}
                              aria-label={pub.isFavorite ? 'Unpin' : 'Pin'}
                              className={`inline-flex items-center justify-center min-h-11 min-w-11 p-2 rounded-xl border transition-colors cursor-pointer ${
                                pub.isFavorite
                                  ? 'bg-amber-50 border-amber-300 text-amber-700'
                                  : 'bg-white border-slate-200 text-slate-500 hover:border-primary hover:text-primary'
                              }`}
                            >
                              <Pin className="w-4 h-4" />
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                if (!tourDemo.isActive) void handleDeletePublication(pub);
                              }}
                              aria-label="Delete publication"
                              className="inline-flex items-center justify-center min-h-11 min-w-11 p-2 rounded-xl border border-rose-200 bg-white text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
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

        {(page > 1 || hasMore) && (
          <div className="px-4 py-3 border-t border-slate-100 bg-slate-50/70 flex items-center justify-between gap-3">
            <span className="text-sm font-mono font-semibold text-slate-600">
              Page {page}
            </span>
            <div className="flex items-center gap-2">
              {page > 1 && (
                <button
                  type="button"
                  disabled={isLoading}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="inline-flex items-center justify-center min-h-11 px-4 py-2 rounded-xl border border-slate-200 bg-white hover:border-primary text-primary text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50"
                >
                  Previous
                </button>
              )}
              {hasMore && (
                <button
                  type="button"
                  disabled={isLoading}
                  onClick={() => setPage((p) => p + 1)}
                  className="inline-flex items-center justify-center min-h-11 px-4 py-2 rounded-xl border border-slate-200 bg-white hover:border-primary text-primary text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50"
                >
                  Next
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      <PublicationCitationModal
        publication={effectiveCitationTarget}
        onClose={() => {
          if (tourDemo.isActive) {
            tourDemo.setDemoCitationTarget(null);
          } else {
            setCitationTarget(null);
          }
        }}
      />

      <ModuleTourHubModal
        hubId="publication"
        isOpen={isTourHubOpen}
        onClose={() => setIsTourHubOpen(false)}
      />
    </div>
  );
};

export const PublicationMain: React.FC = () => {
  return (
    <React.Suspense fallback={<GlobalAppLoader />}>
      <Routes>
        <Route path="/" element={<PublicationDirectory />} />
        <Route path="/new" element={<PublicationDetailPage />} />
        <Route path="/:publicationId" element={<PublicationDetailPage />} />
      </Routes>
    </React.Suspense>
  );
};

export default PublicationMain;
