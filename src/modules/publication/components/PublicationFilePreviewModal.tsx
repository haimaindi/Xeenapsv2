import React, { useEffect } from 'react';
import {
  ArrowDownTrayIcon,
  ArrowTopRightOnSquareIcon,
  DocumentTextIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline';

export interface PublicationPreviewTarget {
  url: string;
  label: string;
  mimeType?: string;
}

interface PublicationFilePreviewModalProps {
  preview: PublicationPreviewTarget | null;
  onClose: () => void;
}

export const PublicationFilePreviewModal: React.FC<PublicationFilePreviewModalProps> = ({
  preview,
  onClose,
}) => {
  useEffect(() => {
    if (!preview) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [preview, onClose]);

  if (!preview) return null;

  const lowerUrl = preview.url.toLowerCase();
  const lowerMime = (preview.mimeType || '').toLowerCase();
  const lowerLabel = preview.label.toLowerCase();

  const isImage =
    lowerMime.startsWith('image/') ||
    /\.(png|jpe?g|gif|webp)(\?|$)/i.test(lowerUrl) ||
    /\.(png|jpe?g|gif|webp)$/i.test(lowerLabel);

  const isPdf =
    lowerMime === 'application/pdf' ||
    /\.pdf(\?|$)/i.test(lowerUrl) ||
    /\.pdf$/i.test(lowerLabel);

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-4xl w-full overflow-hidden flex flex-col xeenaps-modal-fit"
      >
        <div className="px-4 py-3 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <DocumentTextIcon className="w-5 h-5 text-primary shrink-0" />
            <span className="text-base sm:text-lg font-bold text-primary truncate">{preview.label}</span>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <a
              href={preview.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-2 min-h-11 px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-primary text-sm font-semibold transition-colors"
            >
              <ArrowTopRightOnSquareIcon className="w-4 h-4 shrink-0" />
              <span>Open in New Tab</span>
            </a>
            <a
              href={preview.url}
              download={preview.label}
              className="inline-flex items-center justify-center gap-2 min-h-11 px-3.5 py-2 rounded-xl bg-primary hover:bg-primary-dark text-white text-sm font-bold transition-colors"
            >
              <ArrowDownTrayIcon className="w-4 h-4 shrink-0" />
              <span>Download File</span>
            </a>
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center justify-center gap-1.5 min-h-11 px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-semibold transition-colors cursor-pointer"
            >
              <XMarkIcon className="w-4 h-4 shrink-0" />
              <span>Close</span>
            </button>
          </div>
        </div>

        <div className="bg-slate-100 p-4 overflow-auto flex-1 min-h-0 flex items-center justify-center py-6">
          {isImage ? (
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
            <div className="bg-white border border-slate-200 rounded-2xl p-6 text-center space-y-3 max-w-md">
              <DocumentTextIcon className="w-10 h-10 text-primary mx-auto" />
              <div className="space-y-1">
                <p className="text-base font-bold text-primary break-words">{preview.label}</p>
                <p className="text-sm text-slate-500">
                  Preview is unavailable for this file type. Use Open in New Tab or Download File above.
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default PublicationFilePreviewModal;
