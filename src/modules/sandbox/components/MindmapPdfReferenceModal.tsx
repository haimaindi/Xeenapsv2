import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import {
  XMarkIcon,
  DocumentTextIcon,
  ArrowTopRightOnSquareIcon,
} from '@heroicons/react/24/outline';
import { MindmapCustomNodeData } from '@logic/types/mindmapTypes';

interface MindmapPdfReferenceModalProps {
  selectedNode: MindmapCustomNodeData | null;
  documentTitle?: string;
  isPdfAvailable?: boolean;
  onOpenPdfReader?: (node: MindmapCustomNodeData) => void;
  onClose: () => void;
}

export const MindmapPdfReferenceModal: React.FC<MindmapPdfReferenceModalProps> = ({
  selectedNode,
  documentTitle = 'Academic Document',
  isPdfAvailable = true,
  onOpenPdfReader,
  onClose,
}) => {
  const navigate = useNavigate();

  // Light Dismiss via Escape key
  useEffect(() => {
    if (!selectedNode) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedNode, onClose]);

  if (!selectedNode || typeof document === 'undefined') return null;

  const pageNumber = selectedNode.pageNumber || (selectedNode.depth ? selectedNode.depth + 1 : 1);
  const activeLang = selectedNode.activeDescriptionLanguage || 'original';
  const activeDescription =
    activeLang !== 'original' && selectedNode.descriptionTranslations?.[activeLang]
      ? selectedNode.descriptionTranslations[activeLang]
      : selectedNode.description;

  const handleOpenPdfReader = () => {
    onClose();
    if (onOpenPdfReader) {
      onOpenPdfReader(selectedNode);
      return;
    }
    const returnTo =
      typeof window !== 'undefined'
        ? `${window.location.pathname}${window.location.search}${window.location.hash}`
        : undefined;
    navigate('/sandbox/pdf-viewer', {
      state: {
        targetPage: pageNumber,
        targetTopic: selectedNode.label,
        targetQuote: selectedNode.sourceQuote,
        documentTitle,
        returnTo,
      },
    });
  };

  return createPortal(
    <div
      onClick={onClose}
      className="fixed inset-0 xeenaps-modal-overlay bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-hidden"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="mindmap-source-ref-modal-title"
        className="bg-white rounded-2xl border border-slate-200 shadow-xl max-w-md w-full flex flex-col max-h-full overflow-hidden xeenaps-swal-show"
      >
        {/* Pinned Header */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-100 flex items-center justify-between gap-3 shrink-0 bg-white">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <div className="w-8 h-8 rounded-xl bg-sky-50 border border-sky-100 text-primary flex items-center justify-center shrink-0">
              <DocumentTextIcon className="w-4 h-4" />
            </div>
            <div className="min-w-0 flex-1">
              <h3
                id="mindmap-source-ref-modal-title"
                className="text-base font-bold text-primary tracking-tight leading-snug"
              >
                Source Reference
              </h3>
              <p className="text-xs text-slate-500 font-medium truncate">
                {documentTitle}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
            aria-label="Close"
          >
            <XMarkIcon className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Content Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-3.5 text-xs">
          <div className="p-3.5 rounded-xl bg-slate-50/80 border border-slate-200 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-xs text-primary bg-sky-50 px-2.5 py-0.5 rounded-lg border border-sky-200 truncate">
                {selectedNode.category || 'Topic'}
              </span>
            </div>
            <h4 className="font-bold text-slate-900 text-sm leading-snug break-words">
              {selectedNode.label}
            </h4>
            {activeDescription && (
              <p className="text-slate-600 leading-relaxed break-words">
                {activeDescription}
              </p>
            )}
          </div>

          {selectedNode.sourceQuote && (
            <div className="p-3.5 rounded-xl bg-amber-50/60 border border-amber-200 text-slate-700 space-y-1.5">
              <span className="font-semibold text-xs text-amber-800 block">
                Referenced Passage
              </span>
              <blockquote className="italic text-slate-700 leading-relaxed border-l-2 border-amber-400 pl-2.5 break-words">
                &ldquo;{selectedNode.sourceQuote}&rdquo;
              </blockquote>
            </div>
          )}

          {!isPdfAvailable && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium leading-relaxed">
              This collection entry does not currently have a viewer-supported document attached.
            </div>
          )}
        </div>

        {/* Pinned Footer */}
        <div className="px-4 sm:px-5 py-3.5 border-t border-slate-100 bg-slate-50/50 flex items-center justify-end gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-xl font-bold text-xs transition-colors cursor-pointer"
          >
            Close
          </button>
          <button
            type="button"
            disabled={!isPdfAvailable}
            onClick={handleOpenPdfReader}
            className="px-5 py-2 bg-primary hover:bg-primary-dark disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-xl font-bold text-xs shadow-sm transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <ArrowTopRightOnSquareIcon className="w-4 h-4 shrink-0" />
            <span>Open</span>
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};

export default MindmapPdfReferenceModal;
