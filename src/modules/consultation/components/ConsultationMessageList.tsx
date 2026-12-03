import React, { useEffect, useRef, useState } from 'react';
import {
  ConsultationMessage,
  LibraryItem,
  VerbatimEvidenceQuote,
} from '@logic/types';
import { normalizeVerbatimComparisonText } from '@logic/utils';
import { AcademicRichText } from '@ui/components/common/AcademicRichText';
import {
  BookmarkIcon,
  CheckBadgeIcon,
  CheckIcon,
  DocumentDuplicateIcon,
  DocumentMagnifyingGlassIcon,
  SparklesIcon,
} from '@heroicons/react/24/outline';
import { BookmarkIcon as BookmarkSolidIcon } from '@heroicons/react/24/solid';
import { showXeenapsToast } from '@logic/utils/toastUtils';

interface ConsultationMessageListProps {
  collection: LibraryItem;
  messages: ConsultationMessage[];
  isLoadingContext: boolean;
  isStreaming: boolean;
  onSelectStarterPrompt: (prompt: string) => void;
  pinnedQuotes?: VerbatimEvidenceQuote[];
  onTogglePinQuote?: (quote: VerbatimEvidenceQuote) => void;
  onVerifyInPdf?: (quote: string, pageHint?: number, topic?: string) => void;
  canVerifyPdf?: boolean;
}

const STARTER_PROMPTS = [
  'Summarize the core thesis, methodology, and main findings of this work.',
  'Identify key methodological limitations, assumptions, or potential research gaps.',
  'Explain the primary theoretical concepts or formulas in clear, structured steps.',
  'Suggest promising follow-up research questions building on this collection.',
];

const extractReferencedPages = (text: string): number[] => {
  if (!text) return [];
  const regex = /\[?Pages?\s+(\d{1,4})\]?/gi;
  const seen = new Set<number>();
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    const num = parseInt(match[1], 10);
    if (Number.isFinite(num) && num > 0) {
      seen.add(num);
    }
    if (seen.size >= 8) break;
  }
  return Array.from(seen);
};

export const ConsultationMessageList: React.FC<ConsultationMessageListProps> = ({
  collection,
  messages,
  isLoadingContext,
  isStreaming,
  onSelectStarterPrompt,
  pinnedQuotes = [],
  onTogglePinQuote,
  onVerifyInPdf,
  canVerifyPdf = false,
}) => {
  const bottomRef = useRef<HTMLDivElement>(null);
  const copyTimerRef = useRef<number | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, isStreaming]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const handleCopyText = (copyKey: string, text: string, label: string = 'Response') => {
    if (!text) return;
    navigator.clipboard.writeText(text);
    setCopiedId(copyKey);
    if (copyTimerRef.current) {
      window.clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = window.setTimeout(() => {
      setCopiedId(null);
    }, 1800);
    showXeenapsToast('info', `${label} copied to clipboard.`);
  };

  const isQuotePinned = (candidate: VerbatimEvidenceQuote): boolean => {
    const normCandidate = normalizeVerbatimComparisonText(candidate.quote);
    return pinnedQuotes.some(
      (p) =>
        p.id === candidate.id ||
        (normCandidate && normalizeVerbatimComparisonText(p.quote) === normCandidate)
    );
  };

  if (messages.length === 0) {
    return (
      <div className="flex-1 overflow-y-auto px-4 md:px-6 py-6 flex flex-col justify-center">
        <div className="max-w-4xl mx-auto w-full space-y-5">
          <div className="space-y-2 text-center">
            <div className="w-10 h-10 rounded-2xl bg-sky-50 text-primary flex items-center justify-center mx-auto border border-sky-100">
              <SparklesIcon className="w-5 h-5" />
            </div>
            <h2 className="text-base md:text-lg font-bold text-primary tracking-tight leading-snug line-clamp-2">
              {collection.title}
            </h2>
            {isLoadingContext && (
              <p className="text-xs text-slate-400">Preparing context...</p>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {STARTER_PROMPTS.map((prompt) => (
              <button
                key={prompt}
                type="button"
                disabled={isLoadingContext || isStreaming}
                onClick={() => onSelectStarterPrompt(prompt)}
                className="text-left p-4 rounded-2xl border border-slate-200 bg-slate-50/70 hover:bg-white hover:border-primary/40 hover:shadow-sm transition-all text-sm font-medium text-slate-700 leading-relaxed disabled:opacity-50 cursor-pointer"
              >
                {prompt}
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      data-tour="library-consult-messages"
      className="flex-1 overflow-y-auto px-4 md:px-6 py-4"
    >
      <div className="max-w-5xl mx-auto w-full space-y-4">
        {messages.map((msg, index) => {
          const isUser = msg.sender === 'user';
          const isLastAiStreaming = isStreaming && !isUser && index === messages.length - 1;
          const isCopied = copiedId === msg.id;
          const hasVerbatimCards =
            !isUser && Array.isArray(msg.verbatimQuotes) && msg.verbatimQuotes.length > 0;
          const referencedPages =
            !isUser && !hasVerbatimCards && !isLastAiStreaming
              ? extractReferencedPages(msg.text)
              : [];

          return (
            <div
              key={msg.id}
              className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
            >
              {isUser ? (
                <div className="max-w-2xl bg-primary text-white rounded-2xl rounded-tr-sm px-4 py-2.5 shadow-sm space-y-1">
                  {msg.mode === 'verbatim' && (
                    <span className="inline-block text-xs font-semibold text-secondary">
                      Verbatim Quote Search
                    </span>
                  )}
                  <p className="text-sm leading-relaxed whitespace-pre-wrap break-words">
                    {msg.text}
                  </p>
                  <div className="flex items-center justify-end gap-2 text-xs text-sky-100/80">
                    {typeof msg.pageNumber === 'number' && (
                      <span>Page {msg.pageNumber}</span>
                    )}
                    {msg.timestamp && <span>{msg.timestamp}</span>}
                  </div>
                </div>
              ) : (
                <div className="w-full space-y-2.5 pb-4 border-b border-slate-100 last:border-b-0">
                  <div className="flex items-center gap-2 text-xs font-semibold text-primary">
                    <span>
                      {msg.mode === 'verbatim' ? 'Verbatim Evidence Finder' : 'AI Consultant'}
                    </span>
                    {typeof msg.pageNumber === 'number' && (
                      <>
                        <span aria-hidden="true" className="text-slate-300">·</span>
                        <span className="font-normal text-slate-500">Page {msg.pageNumber}</span>
                      </>
                    )}
                    {msg.timestamp && (
                      <>
                        <span aria-hidden="true" className="text-slate-300">·</span>
                        <span className="font-normal text-slate-400">{msg.timestamp}</span>
                      </>
                    )}
                  </div>

                  {msg.text ? (
                    <AcademicRichText content={msg.text} variant="light" className="text-sm" />
                  ) : (
                    <div className="flex items-center gap-2 text-xs text-slate-500 py-1">
                      <span className="w-4 h-4 border-2 border-primary border-t-transparent rounded-full animate-spin shrink-0" />
                      <span>
                        {msg.mode === 'verbatim'
                          ? 'Scanning document for verified verbatim quotes...'
                          : 'Thinking...'}
                      </span>
                    </div>
                  )}

                  {hasVerbatimCards && (
                    <div className="space-y-2.5 pt-1">
                      {msg.verbatimQuotes!.map((vq) => {
                        const pinned = isQuotePinned(vq);
                        const qCopied = copiedId === `vq_${vq.id}`;
                        return (
                          <div
                            key={vq.id}
                            className="p-3.5 rounded-2xl border border-slate-200 bg-slate-50/70 space-y-2.5"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-2">
                                {typeof vq.pageNumber === 'number' && vq.pageNumber > 0 && (
                                  <span className="px-2 py-0.5 rounded-md bg-sky-100 text-primary text-xs font-bold tabular-nums">
                                    Page {vq.pageNumber}
                                  </span>
                                )}
                                <span
                                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-semibold ${
                                    vq.verified
                                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                      : 'bg-amber-50 text-amber-700 border border-amber-200'
                                  }`}
                                >
                                  <CheckBadgeIcon className="w-3.5 h-3.5" />
                                  <span>{vq.verified ? 'Verified Verbatim' : 'Unverified'}</span>
                                </span>
                              </div>

                              <div className="flex flex-wrap items-center gap-1.5">
                                {canVerifyPdf && onVerifyInPdf && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onVerifyInPdf(
                                        vq.quote,
                                        vq.pageNumber ?? undefined,
                                        vq.sourceQuery || 'Verbatim Evidence'
                                      )
                                    }
                                    className="min-h-10 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-sky-200 bg-white hover:bg-sky-50 text-primary text-xs font-semibold transition-colors cursor-pointer"
                                  >
                                    <DocumentMagnifyingGlassIcon className="w-4 h-4" />
                                    <span>Verify in Viewer</span>
                                  </button>
                                )}

                                {onTogglePinQuote && (
                                  <button
                                    type="button"
                                    onClick={() => onTogglePinQuote(vq)}
                                    className={`min-h-10 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                                      pinned
                                        ? 'bg-secondary/30 border-secondary text-primary'
                                        : 'bg-white border-slate-200 text-slate-700 hover:border-primary hover:text-primary'
                                    }`}
                                  >
                                    {pinned ? (
                                      <BookmarkSolidIcon className="w-4 h-4 text-primary" />
                                    ) : (
                                      <BookmarkIcon className="w-4 h-4" />
                                    )}
                                    <span>{pinned ? 'Pinned' : 'Pin Quote'}</span>
                                  </button>
                                )}

                                <button
                                  type="button"
                                  onClick={() =>
                                    handleCopyText(
                                      `vq_${vq.id}`,
                                      vq.pageNumber
                                        ? `"${vq.quote}" (p. ${vq.pageNumber})`
                                        : `"${vq.quote}"`,
                                      'Quote'
                                    )
                                  }
                                  className="min-h-10 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 text-xs font-medium transition-colors cursor-pointer"
                                >
                                  {qCopied ? (
                                    <CheckIcon className="w-4 h-4 text-emerald-600" />
                                  ) : (
                                    <DocumentDuplicateIcon className="w-4 h-4" />
                                  )}
                                  <span>{qCopied ? 'Copied' : 'Copy'}</span>
                                </button>
                              </div>
                            </div>

                            <blockquote className="text-sm text-slate-800 italic leading-relaxed border-l-2 border-primary/50 pl-3 bg-white/80 py-2 pr-3 rounded-r-xl">
                              &ldquo;{vq.quote}&rdquo;
                            </blockquote>

                            {vq.relevanceReason && (
                              <p className="text-xs text-slate-600 leading-relaxed">
                                {vq.relevanceReason}
                              </p>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {msg.text && !isLastAiStreaming && (
                    <div className="pt-1 flex flex-wrap items-center justify-start gap-2">
                      <button
                        type="button"
                        onClick={() => handleCopyText(msg.id, msg.text)}
                        className={`min-h-10 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border transition-colors cursor-pointer ${
                          isCopied
                            ? 'bg-sky-50 text-primary border-sky-200'
                            : 'bg-white text-slate-500 border-slate-200 hover:text-primary hover:bg-slate-50'
                        }`}
                        title="Copy Response"
                      >
                        {isCopied ? (
                          <CheckIcon className="w-4 h-4" />
                        ) : (
                          <DocumentDuplicateIcon className="w-4 h-4" />
                        )}
                        <span>{isCopied ? 'Copied' : 'Copy'}</span>
                      </button>

                      {canVerifyPdf &&
                        onVerifyInPdf &&
                        referencedPages.map((pg) => (
                          <button
                            key={pg}
                            type="button"
                            onClick={() =>
                              onVerifyInPdf('', pg, `Referenced Page ${pg}`)
                            }
                            className="min-h-10 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border border-sky-200 bg-sky-50/70 hover:bg-sky-100 text-primary transition-colors cursor-pointer"
                          >
                            <DocumentMagnifyingGlassIcon className="w-4 h-4" />
                            <span>Verify Page {pg}</span>
                          </button>
                        ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
        <div ref={bottomRef} />
      </div>
    </div>
  );
};

export default ConsultationMessageList;
