import React, { useEffect } from 'react';
import { DnaLoader } from '@ui/components/common/loaders';

export interface TeachingPreviewTarget {
  id?: string;
  url: string;
  label: string;
  mimeType?: string;
  isLink?: boolean;
}

interface TeachingFilePreviewModalProps {
  preview: TeachingPreviewTarget | null;
  hasPrevious?: boolean;
  hasNext?: boolean;
  isLoadingItem?: boolean;
  onPrevious?: () => void;
  onNext?: () => void;
  onDelete?: () => void;
  onClose: () => void;
}

export const TeachingFilePreviewModal: React.FC<TeachingFilePreviewModalProps> = ({
  preview,
  hasPrevious = false,
  hasNext = false,
  isLoadingItem = false,
  onPrevious,
  onNext,
  onDelete,
  onClose,
}) => {
  useEffect(() => {
    if (!preview) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowLeft' && hasPrevious && onPrevious) onPrevious();
      if (e.key === 'ArrowRight' && hasNext && onNext) onNext();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [preview, hasPrevious, hasNext, onPrevious, onNext, onClose]);

  if (!preview) return null;

  const lowerUrl = preview.url.toLowerCase();
  const lowerMime = (preview.mimeType || '').toLowerCase();
  const lowerLabel = preview.label.toLowerCase();

  const isImage =
    !preview.isLink &&
    (lowerMime.startsWith('image/') ||
      /\.(png|jpe?g|gif|webp)(\?|$)/i.test(lowerUrl) ||
      /\.(png|jpe?g|gif|webp)$/i.test(lowerLabel));

  const isPdf =
    !preview.isLink &&
    (lowerMime === 'application/pdf' ||
      /\.pdf(\?|$)/i.test(lowerUrl) ||
      /\.pdf$/i.test(lowerLabel));

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-4xl w-full overflow-hidden flex flex-col xeenaps-modal-fit"
      >
        <div className="px-4 py-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0 flex-1">
            <span className="text-sm font-bold text-primary truncate block">
              {preview.label}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {(hasPrevious || hasNext) && (
              <>
                <button
                  type="button"
                  onClick={onPrevious}
                  disabled={!hasPrevious || isLoadingItem}
                  className="min-h-11 sm:min-h-10 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:border-primary text-primary text-sm font-semibold transition-colors cursor-pointer disabled:opacity-40"
                >
                  Previous
                </button>
                <button
                  type="button"
                  onClick={onNext}
                  disabled={!hasNext || isLoadingItem}
                  className="min-h-11 sm:min-h-10 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:border-primary text-primary text-sm font-semibold transition-colors cursor-pointer disabled:opacity-40"
                >
                  Next
                </button>
              </>
            )}

            {preview.url && (
              preview.isLink ? (
                <a
                  href={preview.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center min-h-11 sm:min-h-10 px-4 py-2 rounded-xl bg-primary hover:bg-primary-dark text-white text-sm font-bold transition-colors"
                >
                  Open Link
                </a>
              ) : (
                <a
                  href={preview.url}
                  download={preview.label}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center min-h-11 sm:min-h-10 px-4 py-2 rounded-xl bg-primary hover:bg-primary-dark text-white text-sm font-bold transition-colors"
                >
                  Download
                </a>
              )
            )}

            {onDelete && (
              <button
                type="button"
                onClick={onDelete}
                className="min-h-11 sm:min-h-10 px-3.5 py-2 rounded-xl border border-rose-200 bg-white text-rose-600 hover:bg-rose-50 text-sm font-semibold transition-colors cursor-pointer"
              >
                Delete
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              className="min-h-11 sm:min-h-10 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-sm font-semibold transition-colors cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>

        <div className="bg-slate-100 p-4 overflow-auto flex-1 min-h-0 flex items-center justify-center py-6">
          {isLoadingItem ? (
            <div className="py-16 flex items-center justify-center">
              <DnaLoader size="md" orientation="horizontal" tone="primary" rungs={10} showRungs={true} />
            </div>
          ) : isImage ? (
            <img
              src={preview.url}
              alt={preview.label}
              className="max-h-96 w-auto rounded-xl object-contain bg-white border border-slate-200"
            />
          ) : isPdf ? (
            <iframe
              src={preview.url}
              title={preview.label}
              className="w-full h-96 rounded-xl border border-slate-200 bg-white"
            />
          ) : (
            <div className="bg-white border border-slate-200 rounded-2xl p-6 text-center space-y-2 max-w-md">
              <p className="text-sm font-bold text-primary break-words">{preview.label}</p>
              {preview.isLink && preview.url && (
                <p className="text-xs font-mono text-slate-500 break-all">{preview.url}</p>
              )}
              <p className="text-xs text-slate-500">
                {preview.isLink
                  ? 'Use Open Link above to view this resource.'
                  : 'Preview unavailable. Use Download above.'}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default TeachingFilePreviewModal;
