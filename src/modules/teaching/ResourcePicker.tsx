import React, { useCallback, useEffect, useState } from 'react';
import {
  LibraryItem,
  QuestionItem,
  TeachingSlideAttachment,
} from '@logic/types';
import {
  fetchLibraryPaginatedFromSupabase,
  fetchLibrarySlidesPaginatedFromSupabase,
} from '@logic/services/LibrarySupabaseService';
import { fetchAllQuestionsLookahead } from '@logic/services/QuestionService';
import { TeachingResourcePickerMode } from './components/TeachingSubstanceTab';

export type SelectedLibraryAttachment = { id: string; title: string };
export type SelectedQuestionAttachment = {
  id: string;
  label: string;
  questionText: string;
};

interface ResourcePickerProps {
  isOpen: boolean;
  mode: TeachingResourcePickerMode;
  alreadyAttachedIds: string[];
  onConfirmLibrary?: (items: SelectedLibraryAttachment[]) => void;
  onConfirmSlides?: (items: TeachingSlideAttachment[]) => void;
  onConfirmQuestions?: (items: SelectedQuestionAttachment[]) => void;
  onClose: () => void;
}

const PAGE_SIZE = 25;

const inferSlideMimeType = (format?: string): string | undefined => {
  const fmt = (format || '').trim().toUpperCase();
  if (fmt === 'PPT') return 'application/vnd.ms-powerpoint';
  if (fmt === 'PPTX') {
    return 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
  }
  return undefined;
};

export const ResourcePicker: React.FC<ResourcePickerProps> = ({
  isOpen,
  mode,
  alreadyAttachedIds,
  onConfirmLibrary,
  onConfirmSlides,
  onConfirmQuestions,
  onClose,
}) => {
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  const [libraryItems, setLibraryItems] = useState<LibraryItem[]>([]);
  const [slideItems, setSlideItems] = useState<LibraryItem[]>([]);
  const [questionItems, setQuestionItems] = useState<QuestionItem[]>([]);

  const [selectedLibraryMap, setSelectedLibraryMap] = useState<
    Record<string, SelectedLibraryAttachment>
  >({});
  const [selectedSlideMap, setSelectedSlideMap] = useState<
    Record<string, TeachingSlideAttachment>
  >({});
  const [selectedQuestionMap, setSelectedQuestionMap] = useState<
    Record<string, SelectedQuestionAttachment>
  >({});

  useEffect(() => {
    if (!isOpen) return;
    setSearchInput('');
    setDebouncedSearch('');
    setPage(1);
    setSelectedLibraryMap({});
    setSelectedSlideMap({});
    setSelectedQuestionMap({});
  }, [isOpen, mode]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 240);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const loadEntries = useCallback(
    async (targetPage: number) => {
      setIsLoading(true);
      try {
        if (mode === 'library') {
          const res = await fetchLibraryPaginatedFromSupabase(
            targetPage,
            PAGE_SIZE,
            debouncedSearch,
            'All',
            '',
            'createdAt',
            'desc',
            undefined,
            alreadyAttachedIds
          );
          setLibraryItems(res.items || []);
          setHasMore(Boolean(res.hasMore));
        } else if (mode === 'slides') {
          const res = await fetchLibrarySlidesPaginatedFromSupabase(
            targetPage,
            PAGE_SIZE,
            debouncedSearch,
            'createdAt',
            'desc',
            alreadyAttachedIds
          );
          setSlideItems(res.items || []);
          setHasMore(Boolean(res.hasMore));
        } else {
          const res = await fetchAllQuestionsLookahead({
            page: targetPage,
            limit: PAGE_SIZE,
            search: debouncedSearch,
          });
          setQuestionItems(res.items || []);
          setHasMore(Boolean(res.hasMore));
        }
      } finally {
        setIsLoading(false);
      }
    },
    [mode, debouncedSearch, alreadyAttachedIds]
  );

  useEffect(() => {
    if (!isOpen) return;
    void loadEntries(page);
  }, [isOpen, page, loadEntries]);

  if (!isOpen) return null;

  const toggleLibrary = (item: LibraryItem) => {
    if (alreadyAttachedIds.includes(item.id)) return;
    setSelectedLibraryMap((prev) => {
      if (prev[item.id]) {
        const next = { ...prev };
        delete next[item.id];
        return next;
      }
      return {
        ...prev,
        [item.id]: {
          id: item.id,
          title: item.title || 'Untitled Collection',
        },
      };
    });
  };

  const toggleSlide = (item: LibraryItem) => {
    if (alreadyAttachedIds.includes(item.id)) return;
    setSelectedSlideMap((prev) => {
      if (prev[item.id]) {
        const next = { ...prev };
        delete next[item.id];
        return next;
      }
      return {
        ...prev,
        [item.id]: {
          id: item.id,
          title: item.title || 'Presentation Slides',
          url: item.url || undefined,
          fileId: item.fileId || undefined,
          nodeUrl: item.storageNodeUrl || undefined,
          mimeType: inferSlideMimeType(item.format),
        },
      };
    });
  };

  const toggleQuestion = (item: QuestionItem) => {
    if (alreadyAttachedIds.includes(item.id)) return;
    setSelectedQuestionMap((prev) => {
      if (prev[item.id]) {
        const next = { ...prev };
        delete next[item.id];
        return next;
      }
      return {
        ...prev,
        [item.id]: {
          id: item.id,
          label: item.customLabel || item.bloomLevel || 'Question',
          questionText: item.questionText || '',
        },
      };
    });
  };

  const selectedCount =
    mode === 'library'
      ? Object.keys(selectedLibraryMap).length
      : mode === 'slides'
      ? Object.keys(selectedSlideMap).length
      : Object.keys(selectedQuestionMap).length;

  const handleConfirm = () => {
    if (mode === 'library' && onConfirmLibrary) {
      onConfirmLibrary(Object.values(selectedLibraryMap));
    } else if (mode === 'slides' && onConfirmSlides) {
      onConfirmSlides(Object.values(selectedSlideMap));
    } else if (mode === 'questions' && onConfirmQuestions) {
      onConfirmQuestions(Object.values(selectedQuestionMap));
    }
    onClose();
  };

  const titleText =
    mode === 'library'
      ? 'Attach Library References'
      : mode === 'slides'
      ? 'Select from Presentation'
      : 'Attach Question Bank Items';

  const currentCount =
    mode === 'library'
      ? libraryItems.length
      : mode === 'slides'
      ? slideItems.length
      : questionItems.length;

  const rangeStart = currentCount === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const rangeEnd = (page - 1) * PAGE_SIZE + currentCount;

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-3xl w-full overflow-hidden flex flex-col xeenaps-modal-fit"
      >
        <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-base font-bold text-primary">{titleText}</h2>
            <p className="text-xs text-slate-500">
              {mode === 'slides'
                ? 'Library presentations matching PPT, PPTX, or slide links.'
                : 'Select one or more items to attach to this session.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-11 sm:min-h-10 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-sm font-semibold transition-colors cursor-pointer shrink-0"
          >
            Close
          </button>
        </div>

        <div className="p-4 border-b border-slate-100">
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder={
              mode === 'library'
                ? 'Search library titles, authors, or topics...'
                : mode === 'slides'
                ? 'Search PPT, PPTX, or presentation links...'
                : 'Search question text or labels...'
            }
            className="w-full min-h-11 px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50/80 text-base font-normal text-slate-800 placeholder:text-slate-400 placeholder:font-normal focus:outline-none focus:bg-white focus:border-primary focus:ring-2 focus:ring-primary/10 transition-colors"
          />
        </div>

        <div className="p-4 overflow-y-auto space-y-2 flex-1 min-h-0">
          {isLoading ? (
            <div className="py-12 text-center text-xs font-semibold text-primary">
              Loading items...
            </div>
          ) : currentCount === 0 ? (
            <div className="py-12 text-center space-y-1">
              <p className="text-xs font-semibold text-slate-600">No items found</p>
              <p className="text-xs text-slate-400">
                {mode === 'slides'
                  ? 'No PPT, PPTX, or slide links found in Library for this query.'
                  : 'Try a different keyword or add items in the corresponding module first.'}
              </p>
            </div>
          ) : (
            <>
              {mode === 'library' &&
                libraryItems.map((item) => {
                  const isAttached = alreadyAttachedIds.includes(item.id);
                  const isSelected = Boolean(selectedLibraryMap[item.id]);
                  const meta = [item.type, item.format, item.year, item.authors?.[0]]
                    .filter(Boolean)
                    .join(' · ');
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => toggleLibrary(item)}
                      disabled={isAttached}
                      className={`w-full text-left p-3 rounded-xl border transition-colors flex items-center justify-between gap-3 cursor-pointer disabled:opacity-60 disabled:cursor-default ${
                        isSelected
                          ? 'bg-sky-50/60 border-primary'
                          : 'bg-white border-slate-200 hover:border-primary/50'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-bold text-primary truncate">
                          {item.title || 'Untitled Collection'}
                        </p>
                        {meta && (
                          <p className="text-xs text-slate-500 truncate mt-0.5">{meta}</p>
                        )}
                      </div>
                      <span
                        className={`px-2.5 py-1 rounded-lg text-xs font-semibold shrink-0 ${
                          isAttached
                            ? 'bg-slate-100 text-slate-500'
                            : isSelected
                            ? 'bg-primary text-white'
                            : 'bg-slate-100 text-primary'
                        }`}
                      >
                        {isAttached ? 'Attached' : isSelected ? 'Selected' : 'Select'}
                      </span>
                    </button>
                  );
                })}

              {mode === 'slides' &&
                slideItems.map((item) => {
                  const isAttached = alreadyAttachedIds.includes(item.id);
                  const isSelected = Boolean(selectedSlideMap[item.id]);
                  const meta = [
                    item.format || (item.url ? 'Slide Link' : ''),
                    item.year,
                    item.authors?.[0],
                  ]
                    .filter(Boolean)
                    .join(' · ');
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => toggleSlide(item)}
                      disabled={isAttached}
                      className={`w-full text-left p-3 rounded-xl border transition-colors flex items-center justify-between gap-3 cursor-pointer disabled:opacity-60 disabled:cursor-default ${
                        isSelected
                          ? 'bg-sky-50/60 border-primary'
                          : 'bg-white border-slate-200 hover:border-primary/50'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-bold text-primary truncate">
                          {item.title || 'Untitled Presentation'}
                        </p>
                        {meta && (
                          <p className="text-xs text-slate-500 truncate mt-0.5">{meta}</p>
                        )}
                      </div>
                      <span
                        className={`px-2.5 py-1 rounded-lg text-xs font-semibold shrink-0 ${
                          isAttached
                            ? 'bg-slate-100 text-slate-500'
                            : isSelected
                            ? 'bg-primary text-white'
                            : 'bg-slate-100 text-primary'
                        }`}
                      >
                        {isAttached ? 'Attached' : isSelected ? 'Selected' : 'Select'}
                      </span>
                    </button>
                  );
                })}

              {mode === 'questions' &&
                questionItems.map((item) => {
                  const isAttached = alreadyAttachedIds.includes(item.id);
                  const isSelected = Boolean(selectedQuestionMap[item.id]);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => toggleQuestion(item)}
                      disabled={isAttached}
                      className={`w-full text-left p-3 rounded-xl border transition-colors flex items-center justify-between gap-3 cursor-pointer disabled:opacity-60 disabled:cursor-default ${
                        isSelected
                          ? 'bg-sky-50/60 border-primary'
                          : 'bg-white border-slate-200 hover:border-primary/50'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-bold text-primary truncate">
                          {item.customLabel || item.bloomLevel || 'Question'}
                        </p>
                        <p className="text-xs text-slate-600 line-clamp-2 mt-0.5">
                          {item.questionText}
                        </p>
                      </div>
                      <span
                        className={`px-2.5 py-1 rounded-lg text-xs font-semibold shrink-0 ${
                          isAttached
                            ? 'bg-slate-100 text-slate-500'
                            : isSelected
                            ? 'bg-primary text-white'
                            : 'bg-slate-100 text-primary'
                        }`}
                      >
                        {isAttached ? 'Attached' : isSelected ? 'Selected' : 'Select'}
                      </span>
                    </button>
                  );
                })}
            </>
          )}
        </div>

        {(currentCount > 0 || page > 1) && (
          <div className="px-5 py-2.5 border-t border-slate-100 flex items-center justify-between gap-3 bg-white text-xs text-slate-500 tabular-nums">
            <span>
              {currentCount > 0 ? `Showing ${rangeStart} to ${rangeEnd}` : `Page ${page}`}
            </span>
            <div className="flex items-center gap-2">
              {page > 1 && (
                <button
                  type="button"
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={isLoading}
                  className="min-h-11 sm:min-h-10 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:border-primary text-primary text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50"
                >
                  Previous
                </button>
              )}
              {hasMore && (
                <button
                  type="button"
                  onClick={() => setPage((p) => p + 1)}
                  disabled={isLoading}
                  className="min-h-11 sm:min-h-10 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:border-primary text-primary text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50"
                >
                  Next
                </button>
              )}
            </div>
          </div>
        )}

        <div className="px-5 py-3.5 border-t border-slate-100 flex items-center justify-between gap-3 bg-slate-50/70">
          <span className="text-sm font-medium text-slate-600 tabular-nums">
            {selectedCount} selected
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-11 sm:min-h-10 px-4 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 text-sm font-semibold hover:bg-slate-50 transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleConfirm}
              disabled={selectedCount === 0}
              className="min-h-11 sm:min-h-10 px-4 py-2 rounded-xl bg-primary hover:bg-primary-dark text-white text-sm font-bold transition-colors cursor-pointer disabled:opacity-50"
            >
              Attach Selected ({selectedCount})
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ResourcePicker;
