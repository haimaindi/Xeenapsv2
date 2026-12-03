import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowPathIcon,
  BookOpenIcon,
  CheckIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  MagnifyingGlassIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline';
import { LibraryItem, LibraryType } from '@logic/types';
import { fetchLibraryPaginatedFromSupabase } from '@logic/services/LibrarySupabaseService';
import { getPageFetchLimit } from '@logic/services/fetchingCenter';
import { showXeenapsToast } from '@logic/utils/toastUtils';

interface NoteLibraryPickerModalProps {
  isOpen: boolean;
  currentCollectionId: string;
  onClose: () => void;
  onSelectCollection: (collection: { id: string; title: string } | null) => void;
}

const LIBRARY_FILTERS: ('All' | LibraryType)[] = [
  'All',
  LibraryType.LITERATURE,
  LibraryType.TASK,
  LibraryType.PERSONAL,
  LibraryType.OTHER,
];

export const NoteLibraryPickerModal: React.FC<NoteLibraryPickerModalProps> = ({
  isOpen,
  currentCollectionId,
  onClose,
  onSelectCollection,
}) => {
  const [localSearch, setLocalSearch] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [activeFilter, setActiveFilter] = useState<'All' | LibraryType>('All');
  const [currentPage, setCurrentPage] = useState(1);
  const [serverItems, setServerItems] = useState<LibraryItem[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [selectedItem, setSelectedItem] = useState<{ id: string; title: string } | null>(null);

  const itemsPerPage = getPageFetchLimit('Library');
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (!isOpen) {
      if (wasOpenRef.current) {
        wasOpenRef.current = false;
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
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;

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

    void loadLibraryItems();
    return () => {
      cancelled = true;
    };
  }, [isOpen, currentPage, itemsPerPage, appliedSearch, activeFilter]);

  if (!isOpen || typeof document === 'undefined') return null;

  const handleSearchTrigger = () => {
    setAppliedSearch(localSearch);
    setCurrentPage(1);
  };

  const effectiveSelectedId = selectedItem?.id ?? currentCollectionId;

  return createPortal(
    <div
      className="fixed inset-0 xeenaps-modal-overlay bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-white w-full max-w-3xl rounded-2xl border border-slate-300 shadow-xl flex flex-col max-h-full overflow-hidden"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="note-library-picker-title"
      >
        <div className="px-5 md:px-6 py-4 border-b border-slate-200 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-sky-50 border border-sky-100 text-primary flex items-center justify-center shrink-0">
              <BookOpenIcon className="w-4 h-4" />
            </div>
            <h3
              id="note-library-picker-title"
              className="text-base font-bold text-primary tracking-tight"
            >
              Link Note to Library Collection
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
            aria-label="Close"
          >
            <XMarkIcon className="w-5 h-5" />
          </button>
        </div>

        <div className="px-5 md:px-6 pt-4 pb-3 border-b border-slate-200 space-y-3 shrink-0 bg-slate-50/50">
          <div className="flex gap-2">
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
                  className="absolute right-2 top-1/2 -translate-y-1/2 min-h-9 min-w-9 inline-flex items-center justify-center text-slate-400 hover:text-slate-600 cursor-pointer"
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
                  className={`min-h-10 px-3.5 py-2 rounded-xl text-sm font-semibold whitespace-nowrap transition-colors cursor-pointer border ${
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
                const isSelected = effectiveSelectedId === libItem.id;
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
                    onClick={() => setSelectedItem({ id: libItem.id, title: libItem.title })}
                    className={`w-full text-left p-4 rounded-2xl border transition-all flex items-start gap-3.5 cursor-pointer ${
                      isSelected
                        ? 'bg-sky-50/70 border-primary ring-1 ring-primary'
                        : 'bg-white border-slate-300 hover:border-primary/60 hover:bg-slate-50/50'
                    }`}
                  >
                    <div
                      className={`w-5 h-5 rounded-full border flex items-center justify-center shrink-0 mt-0.5 transition-colors ${
                        isSelected
                          ? 'bg-primary border-primary text-white'
                          : 'bg-white border-slate-300'
                      }`}
                    >
                      {isSelected && <CheckIcon className="w-3.5 h-3.5 stroke-2" />}
                    </div>

                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-medium text-slate-600">
                          {libItem.type || 'Literature'}
                        </span>
                        {libItem.year ? (
                          <span className="text-xs font-mono font-medium text-slate-500">
                            · {libItem.year}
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

          {(currentPage > 1 || hasMore) && (
            <div className="flex items-center justify-between pt-3 border-t border-slate-200">
              <div>
                {currentPage > 1 && (
                  <button
                    type="button"
                    disabled={isLoading}
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    className="px-3 py-1.5 bg-white border border-slate-300 hover:border-primary text-primary text-xs font-semibold rounded-xl transition-colors inline-flex items-center gap-1 disabled:opacity-40 cursor-pointer"
                    aria-label="Previous Page"
                  >
                    <ChevronLeftIcon className="w-4 h-4 shrink-0" />
                    <span>Previous</span>
                  </button>
                )}
              </div>

              <span className="text-xs font-mono text-slate-400">Page {currentPage}</span>

              <div>
                {hasMore && (
                  <button
                    type="button"
                    disabled={isLoading}
                    onClick={() => setCurrentPage((p) => p + 1)}
                    className="px-3 py-1.5 bg-white border border-slate-300 hover:border-primary text-primary text-xs font-semibold rounded-xl transition-colors inline-flex items-center gap-1 disabled:opacity-40 cursor-pointer"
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

        <div className="px-5 md:px-6 py-3.5 border-t border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
          <div>
            {currentCollectionId && (
              <button
                type="button"
                onClick={() => {
                  onSelectCollection(null);
                  onClose();
                }}
                className="min-h-11 px-4 py-2 bg-white border border-slate-300 hover:border-rose-300 hover:text-rose-600 text-slate-600 rounded-xl font-semibold text-sm transition-colors cursor-pointer"
              >
                Unlink (Standalone Note)
              </button>
            )}
          </div>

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
              disabled={!selectedItem}
              onClick={() => {
                if (!selectedItem) return;
                onSelectCollection(selectedItem);
                onClose();
              }}
              className="min-h-11 px-5 py-2 bg-primary hover:bg-primary-dark text-white rounded-xl font-bold text-sm shadow-sm transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Select Collection
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};

export default NoteLibraryPickerModal;
