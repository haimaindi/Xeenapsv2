import React, { useState, useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  XMarkIcon,
  MagnifyingGlassIcon,
  ArrowPathIcon,
  CheckIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  TrashIcon,
  BookOpenIcon,
} from '@heroicons/react/24/outline';
import { LibraryItem, LibraryType, LiteratureArticle } from '@logic/types';
import { fetchLibraryPaginatedFromSupabase } from '@logic/services/LibrarySupabaseService';
import { getPageFetchLimit } from '@logic/services/fetchingCenter';
import { showXeenapsToast } from '@logic/utils/toastUtils';
import {
  isDuplicateReference,
  mapLibraryItemToLiteratureArticle,
} from '../utils/libraryReferenceMapper';

interface LinkLibraryReferenceModalProps {
  isOpen: boolean;
  currentLibraryItemId: string;
  existingReferences: LiteratureArticle[];
  onClose: () => void;
  onConfirm: (articles: LiteratureArticle[]) => Promise<void> | void;
}

const LIBRARY_FILTERS: ('All' | LibraryType)[] = [
  'All',
  LibraryType.LITERATURE,
  LibraryType.TASK,
  LibraryType.PERSONAL,
  LibraryType.OTHER,
];

export const LinkLibraryReferenceModal: React.FC<LinkLibraryReferenceModalProps> = ({
  isOpen,
  currentLibraryItemId,
  existingReferences,
  onClose,
  onConfirm,
}) => {
  const [step, setStep] = useState<'select' | 'preview'>('select');
  const [localSearch, setLocalSearch] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [activeFilter, setActiveFilter] = useState<'All' | LibraryType>('All');
  const [currentPage, setCurrentPage] = useState(1);
  const [serverItems, setServerItems] = useState<LibraryItem[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  // Selected items keyed by LibraryItem.id to preserve multi-page & multi-search selections
  const [selectedMap, setSelectedMap] = useState<Record<string, LibraryItem>>({});

  const itemsPerPage = getPageFetchLimit('Library');
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const isSavingRef = useRef(isSaving);
  isSavingRef.current = isSaving;
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (!isOpen) {
      if (wasOpenRef.current) {
        wasOpenRef.current = false;
        setStep('select');
        setLocalSearch('');
        setAppliedSearch('');
        setActiveFilter('All');
        setCurrentPage(1);
        setServerItems([]);
        setHasMore(false);
        setSelectedMap({});
        setIsSaving(false);
      }
      return;
    }

    wasOpenRef.current = true;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSavingRef.current) {
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen]);

  const excludedLibraryIds = useMemo(() => {
    const ids = new Set<string>();
    if (currentLibraryItemId) {
      ids.add(currentLibraryItemId);
    }
    for (const ref of existingReferences) {
      if (ref.libraryItemId) {
        ids.add(ref.libraryItemId);
      }
    }
    return Array.from(ids);
  }, [currentLibraryItemId, existingReferences]);

  useEffect(() => {
    if (!isOpen || step !== 'select') return;

    let cancelled = false;
    const loadLibraryItems = async () => {
      setIsLoading(true);
      try {
        const res = await fetchLibraryPaginatedFromSupabase(
          currentPage,
          itemsPerPage,
          appliedSearch,
          activeFilter,
          '',
          'createdAt',
          'desc',
          currentLibraryItemId,
          excludedLibraryIds
        );
        if (cancelled) return;
        const filtered = res.items.filter((lib) => {
          if (lib.id === currentLibraryItemId || excludedLibraryIds.includes(lib.id)) {
            return false;
          }
          const candidate = mapLibraryItemToLiteratureArticle(lib);
          return !isDuplicateReference(existingReferences, candidate);
        });
        setServerItems(filtered);
        setHasMore(res.hasMore);
      } catch {
        if (!cancelled) {
          showXeenapsToast('error', 'Failed to load Library items.');
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    };

    loadLibraryItems();
    return () => {
      cancelled = true;
    };
  }, [
    isOpen,
    step,
    currentPage,
    itemsPerPage,
    appliedSearch,
    activeFilter,
    currentLibraryItemId,
    excludedLibraryIds,
    existingReferences,
  ]);

  const selectedItems = useMemo(() => Object.values(selectedMap), [selectedMap]);
  const selectedCount = selectedItems.length;

  const previewArticles = useMemo(
    () => selectedItems.map(mapLibraryItemToLiteratureArticle),
    [selectedItems]
  );

  if (!isOpen || typeof document === 'undefined') return null;

  const handleSearchTrigger = () => {
    setAppliedSearch(localSearch);
    setCurrentPage(1);
  };

  const handleToggleItem = (libItem: LibraryItem) => {
    setSelectedMap((prev) => {
      const next = { ...prev };
      if (next[libItem.id]) {
        delete next[libItem.id];
      } else {
        next[libItem.id] = libItem;
      }
      return next;
    });
  };

  const handleRemoveFromPreview = (libraryItemId?: string) => {
    if (!libraryItemId) return;
    setSelectedMap((prev) => {
      const next = { ...prev };
      delete next[libraryItemId];
      return next;
    });
  };

  const handleConfirmLink = async () => {
    if (previewArticles.length === 0 || isSaving) return;
    setIsSaving(true);
    try {
      await onConfirm(previewArticles);
      onClose();
    } catch {
      showXeenapsToast('error', 'Failed to link selected references.');
    } finally {
      setIsSaving(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 xeenaps-modal-overlay bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={() => {
        if (!isSaving) onClose();
      }}
    >
      <div
        className="bg-white w-full max-w-3xl rounded-2xl border border-slate-300 shadow-xl flex flex-col max-h-modal overflow-hidden"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="link-library-modal-title"
      >
        {/* Header */}
        <div className="px-4 sm:px-5 md:px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-sky-50 border border-sky-100 text-primary flex items-center justify-center shrink-0">
              <BookOpenIcon className="w-4 h-4" />
            </div>
            <h3
              id="link-library-modal-title"
              className="text-base font-bold text-primary tracking-tight truncate"
            >
              {step === 'select'
                ? 'Select References from Library'
                : 'Preview Selected References'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            className="min-h-11 min-w-11 flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer disabled:opacity-50 shrink-0"
            aria-label="Close"
          >
            <XMarkIcon className="w-5 h-5" />
          </button>
        </div>

        {/* Step 1: Search & Multi-Select */}
        {step === 'select' && (
          <>
            <div className="px-4 sm:px-5 md:px-6 pt-4 pb-3 border-b border-slate-200 space-y-3 shrink-0 bg-slate-50/50">
              <div className="flex flex-col sm:flex-row gap-2">
                <div className="relative flex-1">
                  <input
                    type="text"
                    value={localSearch}
                    onChange={(e) => setLocalSearch(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleSearchTrigger();
                    }}
                    placeholder="Search title, author, topic, or abstract..."
                    className="w-full min-h-11 px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl text-base font-normal text-primary outline-none focus:border-primary transition-colors pr-10"
                  />
                  {localSearch && (
                    <button
                      type="button"
                      onClick={() => {
                        setLocalSearch('');
                        setAppliedSearch('');
                        setCurrentPage(1);
                      }}
                      className="absolute right-2 top-1/2 -translate-y-1/2 min-h-10 min-w-10 flex items-center justify-center text-slate-400 hover:text-slate-600 cursor-pointer"
                      aria-label="Clear Search"
                    >
                      <XMarkIcon className="w-4 h-4" />
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  onClick={handleSearchTrigger}
                  disabled={isLoading}
                  className="min-h-11 px-4 py-2.5 bg-primary hover:bg-primary-dark text-white text-sm font-bold rounded-xl shadow-sm transition-colors inline-flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer shrink-0"
                >
                  {isLoading ? (
                    <ArrowPathIcon className="w-4 h-4 animate-spin shrink-0" />
                  ) : (
                    <MagnifyingGlassIcon className="w-4 h-4 shrink-0" />
                  )}
                  <span>Search</span>
                </button>
              </div>

              {/* Type Filter Pills (Matching LibraryMain) */}
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                {LIBRARY_FILTERS.map((filter) => {
                  const isActive = activeFilter === filter;
                  return (
                    <button
                      key={filter}
                      type="button"
                      onClick={() => {
                        setActiveFilter(filter);
                        setCurrentPage(1);
                      }}
                      className={`min-h-10 px-3 py-1.5 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors cursor-pointer border ${
                        isActive
                          ? 'bg-primary text-white border-primary shadow-sm'
                          : 'bg-white text-slate-600 border-slate-300 hover:border-primary hover:text-primary'
                      }`}
                    >
                      {filter}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Library Items List */}
            <div className="flex-1 min-h-0 overflow-y-auto p-5 md:p-6 space-y-2.5">
              {isLoading ? (
                <div className="space-y-2.5">
                  {[1, 2, 3, 4].map((skeleton) => (
                    <div
                      key={skeleton}
                      className="p-4 rounded-2xl border border-slate-200 bg-slate-50/70 space-y-2 animate-pulse"
                    >
                      <div className="h-4 w-3/4 bg-slate-200 rounded" />
                      <div className="h-3 w-1/2 bg-slate-200 rounded" />
                    </div>
                  ))}
                </div>
              ) : serverItems.length === 0 ? (
                <div className="py-12 text-center bg-slate-50/50 rounded-2xl border-2 border-dashed border-slate-300 space-y-2">
                  <BookOpenIcon className="w-8 h-8 text-slate-300 mx-auto" />
                  <p className="text-sm font-bold text-primary">No Matching Library Items</p>
                  <p className="text-xs text-slate-500">
                    {hasMore
                      ? 'All items on this page are already linked. Click Next to view more items.'
                      : 'Try adjusting your search keywords or type filter.'}
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {serverItems.map((libItem) => {
                    const isChecked = Boolean(selectedMap[libItem.id]);
                    const authorsText =
                      libItem.authors && libItem.authors.length > 0
                        ? libItem.authors.join(', ')
                        : 'Unknown Authors';
                    const venueText =
                      libItem.journalName ||
                      libItem.pubInfo?.journal ||
                      libItem.publisher ||
                      libItem.category;

                    return (
                      <button
                        key={libItem.id}
                        type="button"
                        onClick={() => handleToggleItem(libItem)}
                        className={`w-full text-left p-4 rounded-2xl border transition-all flex items-start gap-3.5 cursor-pointer ${
                          isChecked
                            ? 'bg-sky-50/70 border-primary ring-1 ring-primary'
                            : 'bg-white border-slate-300 hover:border-primary/60 hover:bg-slate-50/50'
                        }`}
                      >
                        <div
                          className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 mt-0.5 transition-colors ${
                            isChecked
                              ? 'bg-primary border-primary text-white'
                              : 'bg-white border-slate-300'
                          }`}
                        >
                          {isChecked && (
                            <CheckIcon className="w-3.5 h-3.5 stroke-2" />
                          )}
                        </div>

                        <div className="flex-1 min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200 text-xs font-medium text-slate-600">
                              {libItem.type || 'Literature'}
                            </span>
                            {libItem.year ? (
                              <span className="text-xs font-mono font-medium text-slate-500">
                                {libItem.year}
                              </span>
                            ) : null}
                          </div>

                          <h4 className="text-sm font-bold text-primary leading-snug break-words">
                            {libItem.title}
                          </h4>

                          <p className="text-xs text-slate-600 font-medium truncate">
                            {authorsText}
                          </p>

                          {(venueText || libItem.doi) && (
                            <p className="text-xs text-slate-500 truncate">
                              {[venueText, libItem.doi ? `DOI: ${libItem.doi}` : '']
                                .filter(Boolean)
                                .join(' • ')}
                            </p>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Pagination Controls (26-row lookahead: Next chevron only rendered when 26th item exists) */}
              {(currentPage > 1 || hasMore) && (
                <div className="flex items-center justify-between pt-3 border-t border-slate-200">
                  <div>
                    {currentPage > 1 && (
                      <button
                        type="button"
                        disabled={isLoading}
                        onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                        className="min-h-11 px-3.5 py-2 bg-white border border-slate-300 hover:border-primary text-primary text-sm font-semibold rounded-xl transition-colors inline-flex items-center gap-1 disabled:opacity-40 cursor-pointer"
                        aria-label="Previous Page"
                      >
                        <ChevronLeftIcon className="w-4 h-4 shrink-0" />
                        <span>Previous</span>
                      </button>
                    )}
                  </div>

                  <div>
                    {hasMore && (
                      <button
                        type="button"
                        disabled={isLoading}
                        onClick={() => setCurrentPage((p) => p + 1)}
                        className="min-h-11 px-3.5 py-2 bg-white border border-slate-300 hover:border-primary text-primary text-sm font-semibold rounded-xl transition-colors inline-flex items-center gap-1 disabled:opacity-40 cursor-pointer"
                        aria-label="Next Page"
                      >
                        <span>Next</span>
                        <ChevronRightIcon className="w-4 h-4 shrink-0" />
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Footer Step 1 */}
            <div className="px-4 sm:px-5 md:px-6 py-3.5 border-t border-slate-200 bg-slate-50/70 flex items-center justify-between gap-3 shrink-0">
              <span className="text-sm font-semibold text-primary">
                {selectedCount} selected
              </span>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-11 px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-xl font-semibold text-sm transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={selectedCount === 0}
                  onClick={() => setStep('preview')}
                  className="min-h-11 px-5 py-2 bg-primary hover:bg-primary-dark text-white rounded-xl font-bold text-sm shadow-sm transition-colors inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <span>Next</span>
                  <ChevronRightIcon className="w-4 h-4 shrink-0" />
                </button>
              </div>
            </div>
          </>
        )}

        {/* Step 2: Preview & Confirm */}
        {step === 'preview' && (
          <>
            <div className="flex-1 min-h-0 overflow-y-auto p-5 md:p-6 space-y-3">
              {previewArticles.length === 0 ? (
                <div className="py-12 text-center bg-slate-50/50 rounded-2xl border-2 border-dashed border-slate-300 space-y-3">
                  <p className="text-sm font-bold text-primary">
                    No References Selected
                  </p>
                  <p className="text-xs text-slate-500">
                    Go back to select at least one reference from your Library.
                  </p>
                  <button
                    type="button"
                    onClick={() => setStep('select')}
                    className="px-4 py-2 bg-white border border-slate-300 hover:border-primary text-primary text-xs font-semibold rounded-xl transition-colors inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <ChevronLeftIcon className="w-3.5 h-3.5" />
                    <span>Back to Selection</span>
                  </button>
                </div>
              ) : (
                previewArticles.map((art, idx) => {
                  const authorsText =
                    art.authors && art.authors.length > 0
                      ? art.authors.map((a) => a.name).join(', ')
                      : 'Unknown Authors';

                  return (
                    <div
                      key={art.libraryItemId || art.paperId || idx}
                      className="p-4 rounded-2xl border border-slate-300 bg-white flex flex-col sm:flex-row items-start justify-between gap-3.5 shadow-sm"
                    >
                      <div className="flex items-start gap-3 flex-1 min-w-0">
                        <span className="shrink-0 w-7 h-7 rounded-full bg-primary text-white text-xs font-bold flex items-center justify-center">
                          {idx + 1}
                        </span>

                        <div className="flex-1 min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="px-2 py-0.5 rounded-md bg-sky-50 border border-sky-100 text-primary text-xs font-medium">
                              In Library
                            </span>
                            {art.year ? (
                              <span className="text-xs font-mono font-medium text-slate-500">
                                Year {art.year}
                              </span>
                            ) : null}
                          </div>

                          <h4 className="text-sm font-bold text-primary leading-snug break-words">
                            {art.title}
                          </h4>

                          <p className="text-xs text-slate-600 font-medium break-words">
                            {authorsText}
                          </p>

                          {art.venue && (
                            <p className="text-xs text-primary/70 italic break-words">{art.venue}</p>
                          )}

                          {art.doi && (
                            <p className="text-xs font-mono text-slate-500 break-all">
                              DOI: {art.doi}
                            </p>
                          )}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleRemoveFromPreview(art.libraryItemId)}
                        disabled={isSaving}
                        className="min-h-10 px-3.5 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-sm font-bold transition-colors inline-flex items-center gap-1.5 cursor-pointer shadow-sm shrink-0 self-end sm:self-start disabled:opacity-50"
                        title="Remove from Selection"
                        aria-label="Remove from Selection"
                      >
                        <TrashIcon className="w-4 h-4 shrink-0" />
                        <span>Remove</span>
                      </button>
                    </div>
                  );
                })
              )}
            </div>

            {/* Footer Step 2 */}
            <div className="px-4 sm:px-5 md:px-6 py-3.5 border-t border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => setStep('select')}
                disabled={isSaving}
                className="min-h-11 px-4 py-2 bg-white border border-slate-300 hover:border-primary text-primary rounded-xl font-semibold text-sm transition-colors inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <ChevronLeftIcon className="w-4 h-4 shrink-0" />
                <span>Back</span>
              </button>

              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={isSaving}
                  className="min-h-11 px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-xl font-semibold text-sm transition-colors cursor-pointer disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirmLink}
                  disabled={previewArticles.length === 0 || isSaving}
                  className="min-h-11 px-5 py-2 bg-primary hover:bg-primary-dark text-white rounded-xl font-bold text-sm shadow-sm transition-colors inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isSaving && (
                    <ArrowPathIcon className="w-4 h-4 animate-spin shrink-0" />
                  )}
                  <span>
                    {isSaving
                      ? 'Saving...'
                      : `Confirm (${previewArticles.length})`}
                  </span>
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>,
    document.body
  );
};

export default LinkLibraryReferenceModal;
