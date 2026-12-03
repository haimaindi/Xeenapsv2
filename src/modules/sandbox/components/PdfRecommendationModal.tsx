import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, X, Plus, ExternalLink } from 'lucide-react';
import { LiteratureArticle } from '@logic/types';

import { showXeenapsToast } from '@logic/utils/toastUtils';

interface PdfRecommendationModalProps {
  article: LiteratureArticle | null;
  onClose: () => void;
  demoMode?: boolean;
}

export const PdfRecommendationModal: React.FC<PdfRecommendationModalProps> = ({
  article,
  onClose,
  demoMode = false,
}) => {
  const navigate = useNavigate();

  useEffect(() => {
    if (!article || demoMode) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [article, demoMode, onClose]);

  if (!article || typeof document === 'undefined') return null;

  const externalUrl =
    article.pdfUrl || article.oaUrl || (article.doi ? `https://doi.org/${article.doi}` : article.url);

  const handleProceedMetadataAdd = () => {
    if (demoMode) {
      showXeenapsToast('info', 'Demo preview: Opens Add Collection prefilled with article metadata.');
      return;
    }
    onClose();
    navigate('/add', {
      state: {
        prefilledReference: {
          ...article,
        },
      },
    });
  };

  const handleOpenSource = () => {
    if (demoMode) {
      showXeenapsToast('info', 'Demo preview: Opens publisher page so you can download the full PDF.');
      return;
    }
    onClose();
    if (externalUrl) {
      window.open(externalUrl, '_blank', 'noopener,noreferrer');
    }
  };

  return createPortal(
    <div
      onClick={demoMode ? undefined : onClose}
      className="fixed inset-0 z-50 xeenaps-modal-overlay bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-hidden"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        data-tour="find-lit-pdf-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="pdf-rec-modal-title"
        className="bg-white rounded-2xl border border-slate-200 shadow-xl max-w-md w-full flex flex-col max-h-modal overflow-hidden"
      >
        {/* Pinned Header */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-100 flex items-center justify-between gap-3 shrink-0 bg-white">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <div className="w-9 h-9 rounded-xl bg-amber-50 border border-amber-200 text-amber-600 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-4 h-4" />
            </div>
            <h3
              id="pdf-rec-modal-title"
              className="text-lg font-bold text-primary tracking-tight truncate"
            >
              PDF Upload Recommended
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-3 text-sm">
          <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200 text-slate-700 leading-relaxed space-y-1.5">
            <p className="font-semibold text-amber-900">
              Open Source, Download PDF &amp; Upload Directly
            </p>
            <p>
              {externalUrl
                ? 'Click Open Source first to visit the publisher page and download the original PDF file, then upload it directly into Xeenaps. Full-text extraction enables valid Mind Maps, AI Explanations, Q&A, and deeper exploration—rather than saving metadata only without document content.'
                : 'We recommend downloading the original PDF file first and uploading it directly into Xeenaps. Full-text extraction enables valid Mind Maps, AI Explanations, Q&A, and deeper exploration—rather than saving metadata only without document content.'}
            </p>
          </div>

          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-1">
            <span className="text-slate-500 text-xs font-semibold block">Target Article:</span>
            <p className="font-bold text-slate-800 line-clamp-2">{article.title}</p>
            {article.doi && (
              <p className="text-slate-500 font-mono text-xs">DOI: {article.doi}</p>
            )}
          </div>
        </div>

        {/* Pinned Footer */}
        <div className="px-4 sm:px-5 py-3.5 border-t border-slate-100 bg-slate-50/50 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="min-h-11 px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-bold text-sm transition-colors cursor-pointer"
          >
            Cancel
          </button>

          <button
            type="button"
            onClick={handleProceedMetadataAdd}
            className="min-h-11 px-4 py-2.5 bg-white hover:bg-slate-50 text-primary border border-slate-200 rounded-xl font-bold text-sm transition-colors inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>Add Metadata Only</span>
          </button>

          {externalUrl && (
            <button
              type="button"
              onClick={handleOpenSource}
              className="min-h-11 px-4 py-2.5 bg-primary hover:bg-primary-dark text-white rounded-xl font-bold text-sm shadow-sm transition-colors inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <ExternalLink className="w-4 h-4 shrink-0" />
              <span>Open Source</span>
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};

export default PdfRecommendationModal;
