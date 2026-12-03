import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ConsultationSession,
  VerbatimEvidenceQuote,
} from '@logic/types';
import { verifyAndLocateVerbatimQuote } from '@logic/utils';
import { showXeenapsToast } from '@logic/utils/toastUtils';
import {
  ChatBubbleLeftRightIcon,
  CheckBadgeIcon,
  CheckIcon,
  DocumentDuplicateIcon,
  DocumentMagnifyingGlassIcon,
  ExclamationTriangleIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline';
import { BookmarkIcon as BookmarkSolidIcon } from '@heroicons/react/24/solid';

interface PinnedQuoteModalProps {
  quote: VerbatimEvidenceQuote;
  sourceSession: ConsultationSession | null;
  isCurrentActiveSession: boolean;
  canVerifyPdf: boolean;
  fullText: string;
  onClose: () => void;
  onVerifyInPdf: (quote: string, pageHint?: number, topic?: string) => void;
  onOpenSession: (session: ConsultationSession | null) => Promise<void> | void;
  onUnpinQuote: (quote: VerbatimEvidenceQuote) => void;
}

export const PinnedQuoteModal: React.FC<PinnedQuoteModalProps> = ({
  quote,
  sourceSession,
  isCurrentActiveSession,
  canVerifyPdf,
  fullText,
  onClose,
  onVerifyInPdf,
  onOpenSession,
  onUnpinQuote,
}) => {
  const [copied, setCopied] = useState<boolean>(false);
  const [isOpeningSession, setIsOpeningSession] = useState<boolean>(false);
  const [textCheckResult, setTextCheckResult] = useState<{
    checked: boolean;
    verified: boolean;
    pageNumber: number | null;
  } | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      if (copyTimerRef.current) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, [onClose]);

  const effectivePage = textCheckResult?.checked
    ? textCheckResult.pageNumber ?? quote.pageNumber
    : quote.pageNumber;
  const effectiveVerified = textCheckResult?.checked
    ? textCheckResult.verified
    : quote.verified;

  const handleCopy = async () => {
    const formatted =
      typeof effectivePage === 'number' && effectivePage > 0
        ? `"${quote.quote}" (p. ${effectivePage})`
        : `"${quote.quote}"`;
    try {
      await navigator.clipboard.writeText(formatted);
      setCopied(true);
      if (copyTimerRef.current) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopied(false);
      }, 1800);
      showXeenapsToast('info', 'Pinned quote copied to clipboard.');
    } catch {
      showXeenapsToast('error', 'Unable to copy quote.');
    }
  };

  const handleCheckVerbatim = () => {
    if (canVerifyPdf) {
      onClose();
      onVerifyInPdf(
        quote.quote,
        effectivePage ?? undefined,
        quote.sourceQuery || 'Pinned Verbatim Quote'
      );
      return;
    }

    if (fullText.trim()) {
      const res = verifyAndLocateVerbatimQuote(
        quote.quote,
        quote.pageNumber,
        fullText
      );
      setTextCheckResult({
        checked: true,
        verified: res.verified,
        pageNumber: res.pageNumber,
      });
      showXeenapsToast(
        res.verified ? 'success' : 'warning',
        res.verified
          ? res.pageNumber
            ? `Exact verbatim match verified on Page ${res.pageNumber}.`
            : 'Exact verbatim match verified in document text.'
          : 'Could not confirm exact verbatim match in extracted text.'
      );
      return;
    }

    showXeenapsToast(
      'info',
      'Document viewer and extracted text are unavailable for this item.'
    );
  };

  const handleOpenSessionClick = async () => {
    if (isOpeningSession) return;
    setIsOpeningSession(true);
    try {
      await onOpenSession(sourceSession);
    } finally {
      setIsOpeningSession(false);
    }
  };

  const handleUnpinClick = () => {
    onUnpinQuote(quote);
    onClose();
  };

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 xeenaps-modal-overlay flex items-end sm:items-center justify-center p-0 sm:p-4 md:p-6 bg-slate-950/60 backdrop-blur-sm font-sans"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="pinned-quote-modal-title"
    >
      <div
        data-tour="library-consult-pinned-modal"
        className="bg-white rounded-t-3xl sm:rounded-3xl w-full sm:max-w-xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden max-h-modal"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 sm:px-6 sm:py-5 border-b border-slate-200 flex items-start justify-between gap-3 bg-white shrink-0">
          <div className="min-w-0 flex-1 space-y-1">
            <h3
              id="pinned-quote-modal-title"
              className="text-base font-bold text-primary leading-snug"
            >
              Pinned Verbatim Quote
            </h3>

            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
              {typeof effectivePage === 'number' && effectivePage > 0 && (
                <>
                  <span className="font-semibold text-primary tabular-nums">
                    Page {effectivePage}
                  </span>
                  <span aria-hidden="true" className="text-slate-300">
                    ·
                  </span>
                </>
              )}

              <span
                className={`inline-flex items-center gap-1 font-semibold ${
                  effectiveVerified ? 'text-emerald-700' : 'text-amber-700'
                }`}
              >
                {effectiveVerified ? (
                  <CheckBadgeIcon className="w-4 h-4 shrink-0" />
                ) : (
                  <ExclamationTriangleIcon className="w-4 h-4 shrink-0" />
                )}
                <span>
                  {effectiveVerified ? 'Verified Verbatim' : 'Unverified'}
                </span>
              </span>

              <span aria-hidden="true" className="text-slate-300">
                ·
              </span>

              <span className="truncate max-w-full" title={sourceSession?.title || 'Current Draft'}>
                {sourceSession ? sourceSession.title : 'Current Unsaved Draft'}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="min-h-11 min-w-11 inline-flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer shrink-0"
            aria-label="Close modal"
            title="Close"
          >
            <XMarkIcon className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Quote Content */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-4">
          <div className="p-4 rounded-2xl border border-slate-200 bg-slate-50/70">
            <blockquote className="text-base italic text-slate-800 leading-relaxed whitespace-pre-wrap break-words">
              &ldquo;{quote.quote}&rdquo;
            </blockquote>
          </div>

          {quote.sourceQuery && (
            <div className="space-y-1">
              <p className="text-xs font-semibold text-slate-500">
                Search Prompt
              </p>
              <p className="text-sm text-slate-700 leading-relaxed break-words">
                {quote.sourceQuery}
              </p>
            </div>
          )}

          {quote.relevanceReason && (
            <div className="space-y-1">
              <p className="text-xs font-semibold text-slate-500">
                Relevance Context
              </p>
              <p className="text-sm text-slate-700 leading-relaxed break-words">
                {quote.relevanceReason}
              </p>
            </div>
          )}

          {textCheckResult?.checked && (
            <div
              className={`p-3 rounded-xl border text-xs font-medium flex items-center gap-2 ${
                textCheckResult.verified
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-amber-50 border-amber-200 text-amber-800'
              }`}
            >
              {textCheckResult.verified ? (
                <CheckBadgeIcon className="w-4 h-4 shrink-0" />
              ) : (
                <ExclamationTriangleIcon className="w-4 h-4 shrink-0" />
              )}
              <span>
                {textCheckResult.verified
                  ? textCheckResult.pageNumber
                    ? `Confirmed exact match in extracted text on Page ${textCheckResult.pageNumber}.`
                    : 'Confirmed exact match in extracted document text.'
                  : 'Could not confirm an exact verbatim match in the extracted text.'}
              </span>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-4 sm:px-6 border-t border-slate-200 bg-slate-50/60 shrink-0 flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={handleUnpinClick}
            className="min-h-11 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-rose-50 hover:text-rose-600 hover:border-rose-200 text-slate-600 text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <BookmarkSolidIcon className="w-4 h-4 text-primary" />
            <span>Unpin</span>
          </button>

          <div className="flex flex-wrap items-center justify-end gap-2 flex-1">
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="min-h-11 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              {copied ? (
                <CheckIcon className="w-4 h-4 text-emerald-600" />
              ) : (
                <DocumentDuplicateIcon className="w-4 h-4" />
              )}
              <span>{copied ? 'Copied' : 'Copy Quote'}</span>
            </button>

            <button
              type="button"
              disabled={isOpeningSession}
              onClick={() => void handleOpenSessionClick()}
              className="min-h-11 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:border-primary hover:text-primary text-slate-700 text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <ChatBubbleLeftRightIcon className="w-4 h-4" />
              <span>
                {isOpeningSession
                  ? 'Opening...'
                  : sourceSession
                    ? isCurrentActiveSession
                      ? 'Open Active Chat'
                      : 'Open Session'
                    : 'Open Draft Chat'}
              </span>
            </button>

            {(canVerifyPdf || Boolean(fullText.trim())) && (
              <button
                type="button"
                onClick={handleCheckVerbatim}
                className="min-h-11 inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-primary hover:bg-primary-dark text-white text-sm font-semibold transition-colors shadow-sm cursor-pointer whitespace-nowrap shrink-0"
              >
                <DocumentMagnifyingGlassIcon className="w-4 h-4" />
                <span>Check Verbatim</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};

export default PinnedQuoteModal;
