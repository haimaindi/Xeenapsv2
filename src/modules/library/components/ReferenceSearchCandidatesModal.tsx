import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  XMarkIcon,
  BookOpenIcon,
  PlusIcon,
  CheckIcon,
  ArrowTopRightOnSquareIcon,
  ArrowPathIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
} from '@heroicons/react/24/outline';
import { LiteratureArticle } from '@logic/types';
import { isDuplicateReference } from '../utils/libraryReferenceMapper';

interface ReferenceSearchCandidatesModalProps {
  isOpen: boolean;
  candidates: LiteratureArticle[];
  existingReferences: LiteratureArticle[];
  query: string;
  currentPage: number;
  hasMore: boolean;
  isLoadingPage: boolean;
  onClose: () => void;
  onPageChange: (nextPage: number) => void;
  onToggleAddReference: (article: LiteratureArticle) => Promise<void> | void;
}

export const ReferenceSearchCandidatesModal: React.FC<
  ReferenceSearchCandidatesModalProps
> = ({
  isOpen,
  candidates,
  existingReferences,
  query,
  currentPage,
  hasMore,
  isLoadingPage,
  onClose,
  onPageChange,
  onToggleAddReference,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 xeenaps-modal-overlay flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl w-full max-w-4xl shadow-xl border border-slate-200 flex flex-col max-h-modal overflow-hidden"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Select Relevant References"
      >
        {/* Header */}
        <div className="px-4 sm:px-6 py-4 bg-primary text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-white/15 text-white flex items-center justify-center shrink-0">
              <BookOpenIcon className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="font-bold text-sm sm:text-base text-white tracking-tight truncate">
                Select Relevant References
              </h3>
              <p className="text-xs font-medium text-white/80 truncate">
                {candidates.length} Available Results{query ? ` for "${query}"` : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-11 min-w-11 flex items-center justify-center text-white/80 hover:text-white hover:bg-white/10 rounded-xl transition-colors cursor-pointer shrink-0"
            aria-label="Close"
          >
            <XMarkIcon className="w-6 h-6" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 custom-scrollbar space-y-3">
          {isLoadingPage ? (
            <div className="py-16 flex flex-col items-center justify-center gap-3 text-slate-500">
              <ArrowPathIcon className="w-7 h-7 animate-spin text-primary" />
              <span className="text-xs font-semibold">Loading academic references...</span>
            </div>
          ) : candidates.length === 0 ? (
            <div className="py-14 text-center bg-slate-50/70 rounded-2xl border border-dashed border-slate-300 space-y-2 px-4">
              <p className="text-sm font-bold text-primary">
                No New References on This Page
              </p>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                {hasMore
                  ? 'All matching items on this page are already in your reference list. Use Next to check more results.'
                  : 'All matching references for this query are already in your list, or no additional items were found.'}
              </p>
            </div>
          ) : (
            candidates.map((art, idx) => {
              const isAdded = isDuplicateReference(existingReferences, art);
              const readUrl =
                art.pdfUrl ||
                art.oaUrl ||
                (art.doi ? `https://doi.org/${art.doi}` : art.url);
              const authorsText =
                art.authors && art.authors.length > 0
                  ? art.authors.map((a) => a.name).join(', ')
                  : 'Unknown Authors';

              return (
                <div
                  key={art.paperId || art.doi || `${idx}-${art.title}`}
                  className="bg-white p-4 rounded-2xl border border-slate-300 shadow-sm hover:border-primary/50 hover:shadow-md transition-all flex flex-col sm:flex-row items-start justify-between gap-4"
                >
                  <div className="flex-1 min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      {art.year ? (
                        <span className="text-xs font-mono font-medium text-slate-500">
                          Year {art.year}
                        </span>
                      ) : null}
                      {art.citationCount !== undefined && art.citationCount > 0 && (
                        <span className="text-xs font-medium text-slate-500">
                          • {art.citationCount} Citations
                        </span>
                      )}
                      {art.isOpenAccess && (
                        <span className="px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-medium">
                          Open Access
                        </span>
                      )}
                    </div>

                    <h4 className="text-sm font-bold text-primary leading-snug">
                      {art.title}
                    </h4>

                    <p className="text-xs text-slate-600 font-medium leading-relaxed">
                      {authorsText}
                    </p>

                    {art.venue && (
                      <p className="text-xs text-primary/70 italic">{art.venue}</p>
                    )}

                    {art.doi && (
                      <p className="text-xs font-mono text-slate-500 break-all">
                        DOI: {art.doi}
                      </p>
                    )}

                    {art.abstract && (
                      <p className="text-xs text-slate-500 leading-relaxed line-clamp-2 pt-1">
                        {art.abstract}
                      </p>
                    )}
                  </div>

                  <div className="flex sm:flex-col items-center sm:items-end gap-2 shrink-0 w-full sm:w-auto justify-end pt-3 sm:pt-0 border-t sm:border-t-0 border-slate-200">
                    <button
                      type="button"
                      onClick={() => onToggleAddReference(art)}
                      className={`min-h-10 px-3.5 py-2 rounded-xl text-sm font-semibold transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer shadow-sm whitespace-nowrap ${
                        isAdded
                          ? 'bg-secondary text-primary hover:bg-secondary-dark'
                          : 'bg-primary text-white hover:bg-primary-dark'
                      }`}
                    >
                      {isAdded ? (
                        <CheckIcon className="w-4 h-4 stroke-2 shrink-0" />
                      ) : (
                        <PlusIcon className="w-4 h-4 shrink-0" />
                      )}
                      <span>{isAdded ? 'Added' : 'Add to List'}</span>
                    </button>

                    {readUrl && (
                      <a
                        href={readUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-10 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-sm font-bold transition-colors inline-flex items-center gap-1.5 shadow-sm whitespace-nowrap"
                      >
                        <span>Open</span>
                        <ArrowTopRightOnSquareIcon className="w-4 h-4 shrink-0" />
                      </a>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-5 py-3.5 sm:py-4 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2">
            {(currentPage > 1 || hasMore) && (
              <>
                <button
                  type="button"
                  disabled={currentPage <= 1 || isLoadingPage}
                  onClick={() => onPageChange(Math.max(1, currentPage - 1))}
                  className="min-h-11 px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-sm font-bold text-primary hover:bg-slate-100 disabled:opacity-40 transition-colors inline-flex items-center gap-1 cursor-pointer disabled:cursor-not-allowed"
                >
                  <ChevronLeftIcon className="w-4 h-4" />
                  <span>Prev</span>
                </button>
                <span className="min-h-11 px-3.5 py-2 bg-primary text-white rounded-xl text-sm font-bold shadow-sm inline-flex items-center">
                  {currentPage}
                </span>
                {hasMore && (
                  <button
                    type="button"
                    disabled={isLoadingPage}
                    onClick={() => onPageChange(currentPage + 1)}
                    className="min-h-11 px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-sm font-bold text-primary hover:bg-slate-100 disabled:opacity-40 transition-colors inline-flex items-center gap-1 cursor-pointer"
                  >
                    <span>Next</span>
                    <ChevronRightIcon className="w-4 h-4" />
                  </button>
                )}
              </>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="min-h-11 px-5 py-2 bg-primary hover:bg-primary-dark text-white text-sm font-bold rounded-xl transition-colors cursor-pointer shadow-sm"
          >
            Done
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};

export default ReferenceSearchCandidatesModal;
