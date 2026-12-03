import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  XMarkIcon,
  MagnifyingGlassIcon,
  ArrowPathIcon,
  CheckIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  BookOpenIcon,
} from '@heroicons/react/24/outline';
import { LibraryItem, LibraryType } from '@logic/types';
import { fetchLibraryPaginatedFromSupabase } from '@logic/services/LibrarySupabaseService';
import { getPageFetchLimit } from '@logic/services/fetchingCenter';
import { showXeenapsToast } from '@logic/utils/toastUtils';
import { DEMO_LIBRARY_ITEMS } from '@modules/library/useLibraryTourDemo';

interface QuestionGenerateLibraryModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectLibrary: (item: LibraryItem) => void;
  demoMode?: boolean;
}

const LIBRARY_FILTERS: ('All' | LibraryType)[] = [
  'All',
  LibraryType.LITERATURE,
  LibraryType.TASK,
  LibraryType.PERSONAL,
  LibraryType.OTHER,
];

export const QuestionGenerateLibraryModal: React.FC<QuestionGenerateLibraryModalProps> = ({
  isOpen,
  onClose,
  onSelectLibrary,
  demoMode = false,
}) => {
  const [step, setStep] = useState<'select' | 'preview'>('select');
  const [localSearch, setLocalSearch] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [activeFilter, setActiveFilter] = useState<'All' | LibraryType>('All');
  const [currentPage, setCurrentPage] = useState(1);
  const [serverItems, setServerItems] = useState<LibraryItem[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [selectedItem, setSelectedItem] = useState<LibraryItem | null>(null);

  const itemsPerPage = getPageFetchLimit('Library');
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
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
        setSelectedItem(null);
      }
      return;
    }

    wasOpenRef.current = true;
    if (demoMode) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, demoMode]);

  useEffect(() => {
    if (!isOpen || step !== 'select') return;

    if (demoMode) {
      const q = appliedSearch.trim().toLowerCase();
      const filtered = DEMO_LIBRARY_ITEMS.filter((item) => {
        if (activeFilter !== 'All' && item.type !== activeFilter) return false;
        if (!q) return true;
        return [item.title, item.category, ...(item.authors || [])]
          .join(' ')
          .toLowerCase()
          .includes(q);
      });
      setServerItems(filtered);
      setHasMore(false);
      setIsLoading(false);
      setSelectedItem((prev) => prev || filtered[0] || null);
      return;
    }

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
          'desc'
        );
        if (cancelled) return;
        setServerItems(res.items);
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
  }, [isOpen, demoMode, step, currentPage, itemsPerPage, appliedSearch, activeFilter]);

  if (!isOpen || typeof document === 'undefined') return null;

  const handleSearchTrigger = () => {
    setAppliedSearch(localSearch);
    setCurrentPage(1);
  };

  const handleConfirm = () => {
    if (!selectedItem) return;
    const chosen = selectedItem;
    onClose();
    onSelectLibrary(chosen);
  };

  const getAuthorsText = (libItem: LibraryItem) =>
    libItem.authors && libItem.authors.length > 0
      ? libItem.authors.join(', ')
      : 'Unknown Authors';

  const getVenueText = (libItem: LibraryItem) =>
    libItem.journalName ||
    libItem.pubInfo?.journal ||
    libItem.publisher ||
    libItem.category;

  return createPortal(
    <div
      className="fixed inset-0 xeenaps-modal-overlay bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={demoMode ? undefined : onClose}
    >
      <div
        data-tour="qb-gen-picker-modal"
        className="bg-white w-full max-w-3xl rounded-2xl border border-slate-300 shadow-xl flex flex-col max-h-modal overflow-hidden"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="question-generate-library-title"
      >
        {/* Header */}
        <div className="px-5 md:px-6 py-4 border-b border-slate-200 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-sky-50 border border-sky-100 text-primary flex items-center justify-center shrink-0">
              <BookOpenIcon className="w-4 h-4" />
            </div>
            <h3
              id="question-generate-library-title"
              className="text-base font-bold text-primary tracking-tight truncate"
            >
              {step === 'select'
                ? 'Select Source Document from Library'
                : 'Confirm Source Document'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-11 min-w-11 flex items-center justify-center p-2 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
            aria-label="Close"
          >
            <XMarkIcon className="w-5 h-5" />
          </button>
        </div>

        {/* Step 1: Search & Single Select */}
        {step === 'select' && (
          <>
            <div className="px-5 md:px-6 pt-4 pb-3 border-b border-slate-200 space-y-3 shrink-0 bg-slate-50/50">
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
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 min-h-10 min-w-10 flex items-center justify-center text-slate-400 hover:text-slate-600 cursor-pointer rounded-lg"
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
                  className="w-full sm:w-auto min-h-11 px-4 py-2.5 bg-primary hover:bg-primary-dark text-white text-sm font-bold rounded-xl shadow-sm transition-colors inline-flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer shrink-0"
                >
                  {isLoading ? (
                    <ArrowPathIcon className="w-4 h-4 animate-spin shrink-0" />
                  ) : (
                    <MagnifyingGlassIcon className="w-4 h-4 shrink-0" />
                  )}
                  <span>Search</span>
                </button>
              </div>

              {/* Type Filter Buttons */}
              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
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
                      className={`min-h-11 px-3.5 py-1.5 rounded-xl text-sm font-semibold whitespace-nowrap transition-colors cursor-pointer border ${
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
                    Try adjusting your search keywords or type filter.
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {serverItems.map((libItem) => {
                    const hasExtractedContent = Boolean(libItem.extractedJsonId);
                    const isChecked = selectedItem?.id === libItem.id;
                    const authorsText = getAuthorsText(libItem);
                    const venueText = getVenueText(libItem);

                    return (
                      <button
                        key={libItem.id}
                        type="button"
                        disabled={!hasExtractedContent}
                        title={
                          !hasExtractedContent
                            ? 'Extract document text first to generate questions from this item'
                            : undefined
                        }
                        onClick={() => {
                          if (!hasExtractedContent) return;
                          setSelectedItem((prev) =>
                            prev?.id === libItem.id ? null : libItem
                          );
                        }}
                        className={`w-full text-left p-4 rounded-2xl border transition-all flex items-start gap-3.5 ${
                          !hasExtractedContent
                            ? 'bg-slate-50 border-slate-200 opacity-55 cursor-not-allowed'
                            : isChecked
                              ? 'bg-sky-50/70 border-primary ring-1 ring-primary cursor-pointer'
                              : 'bg-white border-slate-300 hover:border-primary/60 hover:bg-slate-50/50 cursor-pointer'
                        }`}
                      >
                        <div
                          className={`w-5 h-5 rounded-full border flex items-center justify-center shrink-0 mt-0.5 transition-colors ${
                            isChecked
                              ? 'bg-primary border-primary text-white'
                              : 'bg-white border-slate-300'
                          }`}
                        >
                          {isChecked && <CheckIcon className="w-3.5 h-3.5 stroke-2" />}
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
                            {!hasExtractedContent && (
                              <span className="px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-700 text-xs font-semibold">
                                No Extracted Text
                              </span>
                            )}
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
                                .join(' · ')}
                            </p>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Lookahead Pagination Controls (26-row rule) */}
              {(currentPage > 1 || hasMore) && (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-200">
                  <div>
                    {currentPage > 1 && (
                      <button
                        type="button"
                        disabled={isLoading}
                        onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                        className="min-h-11 px-3.5 py-2 bg-white border border-slate-300 hover:border-primary text-primary text-sm font-semibold rounded-xl transition-colors inline-flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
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
                        className="min-h-11 px-3.5 py-2 bg-white border border-slate-300 hover:border-primary text-primary text-sm font-semibold rounded-xl transition-colors inline-flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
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
            <div className="px-5 md:px-6 py-3.5 border-t border-slate-200 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 shrink-0">
              <span className="text-xs font-semibold text-primary truncate max-w-full sm:max-w-sm">
                {selectedItem ? `Selected: ${selectedItem.title}` : 'Select 1 source document'}
              </span>
              <div className="w-full sm:w-auto grid grid-cols-2 sm:flex sm:items-center gap-2.5 sm:ml-auto">
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-11 px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-xl font-semibold text-sm transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={!selectedItem}
                  onClick={() => setStep('preview')}
                  className="min-h-11 px-5 py-2 bg-primary hover:bg-primary-dark text-white rounded-xl font-bold text-sm shadow-sm transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
                >
                  <span>Next</span>
                  <ChevronRightIcon className="w-4 h-4 shrink-0" />
                </button>
              </div>
            </div>
          </>
        )}

        {/* Step 2: Confirm Selected Document */}
        {step === 'preview' && (
          <>
            <div className="flex-1 min-h-0 overflow-y-auto p-5 md:p-6 space-y-3">
              {!selectedItem ? (
                <div className="py-12 text-center bg-slate-50/50 rounded-2xl border-2 border-dashed border-slate-300 space-y-3">
                  <p className="text-sm font-bold text-primary">No Source Selected</p>
                  <button
                    type="button"
                    onClick={() => setStep('select')}
                    className="min-h-11 px-4 py-2 bg-white border border-slate-300 hover:border-primary text-primary text-sm font-semibold rounded-xl transition-colors inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <ChevronLeftIcon className="w-4 h-4" />
                    <span>Back to Selection</span>
                  </button>
                </div>
              ) : (
                <div className="p-4 rounded-2xl border border-slate-300 bg-white space-y-2 shadow-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2 py-0.5 rounded-md bg-sky-50 border border-sky-100 text-primary text-xs font-medium">
                      {selectedItem.type || 'Literature'}
                    </span>
                    {selectedItem.year ? (
                      <span className="text-xs font-mono font-medium text-slate-500">
                        Year {selectedItem.year}
                      </span>
                    ) : null}
                  </div>
                  <h4 className="text-sm font-bold text-primary leading-snug break-words">
                    {selectedItem.title}
                  </h4>
                  <p className="text-xs text-slate-600 font-medium">
                    {getAuthorsText(selectedItem)}
                  </p>
                  {getVenueText(selectedItem) && (
                    <p className="text-xs text-primary/70 italic">{getVenueText(selectedItem)}</p>
                  )}
                  {selectedItem.doi && (
                    <p className="text-xs font-mono text-slate-500">DOI: {selectedItem.doi}</p>
                  )}
                </div>
              )}
            </div>

            {/* Footer Step 2 */}
            <div className="px-5 md:px-6 py-3.5 border-t border-slate-200 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => setStep('select')}
                className="w-full sm:w-auto min-h-11 px-4 py-2 bg-white border border-slate-300 hover:border-primary text-primary rounded-xl font-semibold text-sm transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <ChevronLeftIcon className="w-4 h-4 shrink-0" />
                <span>Back</span>
              </button>

              <div className="w-full sm:w-auto flex flex-col-reverse sm:flex-row sm:items-center gap-2.5 sm:ml-auto">
                <button
                  type="button"
                  onClick={onClose}
                  className="w-full sm:w-auto min-h-11 px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-xl font-semibold text-sm transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirm}
                  disabled={!selectedItem}
                  className="w-full sm:w-auto min-h-11 px-5 py-2 bg-primary hover:bg-primary-dark text-white rounded-xl font-bold text-sm shadow-sm transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
                >
                  Continue to Setup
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

export default QuestionGenerateLibraryModal;
