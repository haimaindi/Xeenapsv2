import React, { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { PublicationItem, PublicationStatus } from '@logic/types';
import { fetchPublicationsPaginatedLookahead } from '@logic/services/PublicationService';
import { getPublicationStatusClass } from '@modules/publication/utils/publicationHelpers';

interface ResearchPublicationLinkerModalProps {
  isOpen: boolean;
  linkedPublicationIds: string[];
  onClose: () => void;
  onSaveSelection: (nextIds: string[]) => void;
  onOpenPublicationCreate?: () => void;
}

export const ResearchPublicationLinkerModal: React.FC<ResearchPublicationLinkerModalProps> = ({
  isOpen,
  linkedPublicationIds,
  onClose,
  onSaveSelection,
  onOpenPublicationCreate,
}) => {
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [items, setItems] = useState<PublicationItem[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [draftIds, setDraftIds] = useState<string[]>([]);

  useEffect(() => {
    if (!isOpen) return;
    setDraftIds(linkedPublicationIds || []);
    setSearchInput('');
    setDebouncedSearch('');
    setPage(1);
  }, [isOpen, linkedPublicationIds]);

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

  const loadCandidates = useCallback(async () => {
    if (!isOpen) return;
    setIsLoading(true);
    try {
      const res = await fetchPublicationsPaginatedLookahead(
        page,
        20,
        debouncedSearch,
        {},
        'created_at',
        'desc'
      );
      setItems(res.items || []);
      setHasMore(Boolean(res.hasMore));
    } finally {
      setIsLoading(false);
    }
  }, [isOpen, page, debouncedSearch]);

  useEffect(() => {
    void loadCandidates();
  }, [loadCandidates]);

  const toggleId = (id: string) => {
    setDraftIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  if (!isOpen || typeof document === 'undefined') return null;

  return createPortal(
    <div
      onClick={onClose}
      className="fixed inset-0 xeenaps-modal-overlay bg-slate-900/45 backdrop-blur-sm flex items-center justify-center p-4 sm:p-6 overflow-y-auto"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl xeenaps-modal-fit overflow-hidden flex flex-col"
      >
        <div className="shrink-0 px-5 sm:px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-primary tracking-tight">
              Link Publication Records
            </h3>
            <p className="text-xs text-slate-500">
              Select one or more outputs from the Publication module to link with this research.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-10 px-3.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 text-sm font-semibold cursor-pointer"
          >
            Close
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search publication title, journal, author, or DOI..."
              className="flex-1 min-w-0 min-h-11 px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 text-base text-slate-800 placeholder-slate-400 focus:outline-none focus:bg-white focus:border-primary"
            />
            {onOpenPublicationCreate && (
              <button
                type="button"
                onClick={onOpenPublicationCreate}
                className="min-h-11 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:border-primary text-primary text-sm font-semibold cursor-pointer whitespace-nowrap shrink-0"
              >
                New Publication
              </button>
            )}
          </div>

          <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 max-h-80 overflow-y-auto">
            {isLoading ? (
              <div className="p-6 text-center text-sm text-slate-500">
                Loading publications...
              </div>
            ) : items.length === 0 ? (
              <div className="p-6 text-center space-y-2">
                <p className="text-sm font-semibold text-primary">
                  No matching publications found
                </p>
                <p className="text-xs text-slate-500">
                  Register a new entry in the Publication module or attach an external link.
                </p>
              </div>
            ) : (
              items.map((pub) => {
                const isSelected = draftIds.includes(pub.id);
                return (
                  <label
                    key={pub.id}
                    className={`flex items-start gap-3 px-4 py-3 cursor-pointer transition-colors ${
                      isSelected ? 'bg-sky-50/70' : 'hover:bg-slate-50/80'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => toggleId(pub.id)}
                      className="mt-1 w-4 h-4 rounded border-slate-300 text-primary accent-primary cursor-pointer"
                    />
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="text-sm font-bold text-primary leading-snug">
                        {pub.title || 'Untitled Publication'}
                      </p>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span>{pub.type || 'Journal'}</span>
                        <span aria-hidden="true">·</span>
                        <span>{pub.publisherName || 'No venue'}</span>
                        {pub.year && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">{pub.year}</span>
                          </>
                        )}
                        <span aria-hidden="true">·</span>
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-md border text-xs font-medium ${getPublicationStatusClass(
                            pub.status || PublicationStatus.DRAFT
                          )}`}
                        >
                          {pub.status || PublicationStatus.DRAFT}
                        </span>
                      </div>
                    </div>
                  </label>
                );
              })
            )}
          </div>

          {(page > 1 || hasMore) && (
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span className="font-mono tabular-nums">Page {page}</span>
              <div className="flex items-center gap-2">
                {page > 1 && (
                  <button
                    type="button"
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="min-h-10 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-primary text-sm font-semibold cursor-pointer"
                  >
                    Previous
                  </button>
                )}
                {hasMore && (
                  <button
                    type="button"
                    onClick={() => setPage((p) => p + 1)}
                    className="min-h-10 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-primary text-sm font-semibold cursor-pointer"
                  >
                    Next
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="shrink-0 px-5 sm:px-6 py-4 border-t border-slate-100 bg-slate-50/70 flex items-center justify-between gap-3">
          <span className="text-xs font-medium text-slate-600 tabular-nums">
            {draftIds.length} publication(s) selected
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-11 px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 text-sm font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                onSaveSelection(draftIds);
                onClose();
              }}
              className="min-h-11 px-4 py-2 rounded-xl bg-primary hover:bg-primary-dark text-white text-sm font-bold cursor-pointer"
            >
              Apply Selection
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};

export default ResearchPublicationLinkerModal;
