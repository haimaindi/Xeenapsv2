import React, { useState, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { Paperclip, Search, X } from 'lucide-react';
import { LibraryItem, ReviewPdfEligibility, ReviewScreeningItem } from '@logic/types';
import { fetchLibraryPaginatedFromSupabase } from '@logic/services/LibrarySupabaseService';
import { getReviewPdfEligibility } from '@logic/utils/reviewEligibilityUtils';
import { showXeenapsToast } from '@logic/utils/toastUtils';
import { StandardButton } from '@ui/components/common/ButtonComponents';
import { FormInput } from '@ui/components/common/FormComponents';

interface ReviewAttachPdfModalProps {
  isOpen: boolean;
  reviewItem: ReviewScreeningItem | null;
  onClose: () => void;
  onAttachSelected: (
    reviewItemId: string,
    libraryItem: LibraryItem,
    eligibility: ReviewPdfEligibility
  ) => void;
}

export const ReviewAttachPdfModal: React.FC<ReviewAttachPdfModalProps> = ({
  isOpen,
  reviewItem,
  onClose,
  onAttachSelected,
}) => {
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [items, setItems] = useState<LibraryItem[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    const t = window.setTimeout(() => {
      setDebouncedSearch(search.trim());
      setPage(1);
    }, 220);
    return () => window.clearTimeout(t);
  }, [search]);

  useEffect(() => {
    if (isOpen && reviewItem) {
      setSearch(reviewItem.title.split(' ').slice(0, 4).join(' '));
      setPage(1);
    } else if (!isOpen) {
      setSearch('');
      setDebouncedSearch('');
    }
  }, [isOpen, reviewItem]);

  const loadCandidates = useCallback(async () => {
    if (!isOpen) return;
    setIsLoading(true);
    try {
      const res = await fetchLibraryPaginatedFromSupabase(
        page,
        20,
        debouncedSearch,
        'All',
        '',
        'createdAt',
        'desc'
      );
      setItems(res.items);
      setHasMore(res.hasMore);
    } finally {
      setIsLoading(false);
    }
  }, [isOpen, page, debouncedSearch]);

  useEffect(() => {
    void loadCandidates();
  }, [loadCandidates]);

  const handleAttach = (libItem: LibraryItem) => {
    if (!reviewItem) return;
    const eligibility = getReviewPdfEligibility(libItem);
    if (!eligibility) {
      showXeenapsToast(
        'warning',
        'Selected item must be an Uploaded PDF or public Google Drive PDF with extracted text.'
      );
      return;
    }
    onAttachSelected(reviewItem.id, libItem, eligibility);
    showXeenapsToast('success', 'Full-text Library PDF attached in workspace.');
    onClose();
  };

  if (!isOpen || !reviewItem || typeof document === 'undefined') return null;

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm">
      <div className="w-full max-w-2xl bg-white rounded-2xl border border-slate-200 shadow-xl overflow-hidden flex flex-col xeenaps-modal-fit">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Paperclip className="w-4 h-4 text-primary shrink-0" />
            <h3 className="text-base font-bold text-primary tracking-tight truncate">
              Attach Full-Text Library PDF
            </h3>
          </div>
          <StandardButton
            variant="secondary"
            size="compact"
            onClick={onClose}
            icon={<X className="w-4 h-4 shrink-0" />}
          >
            Close
          </StandardButton>
        </div>

        <div className="p-5 sm:p-6 space-y-4 overflow-y-auto flex-1 min-h-0">
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
            <p className="text-xs font-semibold text-slate-500">Target Citation</p>
            <p className="text-sm font-bold text-primary mt-0.5 line-clamp-2">
              {reviewItem.title}
            </p>
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <FormInput
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search uploaded PDFs or Google Drive PDFs in Library..."
              className="pl-10"
            />
          </div>

          <div className="space-y-2 max-h-72 overflow-y-auto">
            {isLoading ? (
              <div className="py-8 text-center text-sm text-slate-500">
                Searching library...
              </div>
            ) : items.length === 0 ? (
              <div className="py-8 text-center text-sm text-slate-500">
                No matching items found. Upload the PDF or Google Drive PDF link to Library first.
              </div>
            ) : (
              items.map((lib) => {
                const eligible = getReviewPdfEligibility(lib);
                return (
                  <div
                    key={lib.id}
                    className="p-3 rounded-xl border border-slate-200 bg-white flex flex-wrap sm:flex-nowrap items-center justify-between gap-3"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-bold text-primary truncate">{lib.title}</div>
                      <div className="text-xs text-slate-500 mt-0.5 truncate">
                        {eligible === 'upload_pdf'
                          ? 'Uploaded PDF Ready'
                          : eligible === 'gdrive_pdf'
                          ? 'Google Drive PDF Ready'
                          : 'Ineligible (Needs Uploaded PDF or GDrive PDF)'}
                      </div>
                    </div>
                    <StandardButton
                      variant="primary"
                      size="compact"
                      disabled={!eligible}
                      onClick={() => handleAttach(lib)}
                      className="shrink-0"
                    >
                      Attach PDF
                    </StandardButton>
                  </div>
                );
              })
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
            <div className="flex items-center gap-2">
              <StandardButton
                variant="outline"
                size="compact"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Prev
              </StandardButton>
              <span className="text-xs font-normal tabular-nums text-slate-600">
                Page {page}
              </span>
              <StandardButton
                variant="outline"
                size="compact"
                disabled={!hasMore}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </StandardButton>
            </div>
            <StandardButton variant="secondary" size="compact" onClick={onClose}>
              Done
            </StandardButton>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};

export default ReviewAttachPdfModal;
