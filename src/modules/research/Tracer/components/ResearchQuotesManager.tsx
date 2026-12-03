import React, { useMemo, useState } from 'react';
import {
  AcademicCapIcon,
  CheckIcon,
  DocumentDuplicateIcon,
  EyeIcon,
  MagnifyingGlassIcon,
  SparklesIcon,
  TrashIcon,
} from '@heroicons/react/24/outline';
import { PARAPHRASE_STYLE_OPTIONS } from '@logic/services/quoteParaphraseService';
import {
  LibraryItem,
  TracerReference,
  TracerSavedQuote,
} from '@logic/types';
import { showXeenapsToast } from '@logic/utils/toastUtils';
import { isItemViewerSupported } from '@logic/utils/viewerSourceUtils';
import { CompactDropdown, DropdownOption } from '@ui/components/common/FormComponents';
import { SmartSearchBox } from '@ui/components/common/SearchComponents';

interface ResearchQuotesManagerProps {
  references: TracerReference[];
  libraryById: Record<string, LibraryItem>;
  isDemoMode?: boolean;
  onVerifyInPdf: (
    item: LibraryItem,
    quote: string,
    pageHint?: number,
    topic?: string
  ) => void;
  onParaphraseQuote: (ref: TracerReference, quote: TracerSavedQuote) => void;
  onCiteQuote: (ref: TracerReference, quote: TracerSavedQuote) => void;
  onRemoveQuote: (ref: TracerReference, quoteId: string) => void;
  onOpenFinder: (refId?: string) => void;
}

interface QuoteRowEntry {
  ref: TracerReference;
  item?: LibraryItem;
  quote: TracerSavedQuote;
}

const getStyleLabel = (styleId?: string): string | null => {
  if (!styleId) return null;
  const found = PARAPHRASE_STYLE_OPTIONS.find((s) => s.id === styleId);
  return found ? found.label : styleId;
};

export const ResearchQuotesManager: React.FC<ResearchQuotesManagerProps> = ({
  references,
  libraryById,
  isDemoMode = false,
  onVerifyInPdf,
  onParaphraseQuote,
  onCiteQuote,
  onRemoveQuote,
  onOpenFinder,
}) => {
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [filterRefId, setFilterRefId] = useState<string>('ALL');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const allQuoteEntries = useMemo<QuoteRowEntry[]>(() => {
    const entries: QuoteRowEntry[] = [];
    for (const ref of references) {
      const item = libraryById[ref.collectionId];
      for (const quote of ref.quotes || []) {
        entries.push({ ref, item, quote });
      }
    }
    return entries.sort((a, b) =>
      String(b.quote.createdAt || '').localeCompare(String(a.quote.createdAt || ''))
    );
  }, [references, libraryById]);

  const refFilterOptions = useMemo<DropdownOption[]>(() => {
    return [
      {
        label: `All Attached References (${allQuoteEntries.length})`,
        value: 'ALL',
      },
      ...references.map((ref) => {
        const lib = libraryById[ref.collectionId];
        return {
          label: `${(lib?.title || 'Reference').slice(0, 56)} (${
            ref.quotes?.length || 0
          })`,
          value: ref.id,
        };
      }),
    ];
  }, [references, libraryById, allQuoteEntries.length]);

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allQuoteEntries.filter(({ ref, item, quote }) => {
      if (filterRefId !== 'ALL' && ref.id !== filterRefId) return false;
      if (!q) return true;
      const haystack = [
        quote.originalText || '',
        quote.enhancedText || '',
        quote.sourceQuery || '',
        item?.title || '',
        (item?.authors || []).join(' '),
        item?.year || '',
        ref.note || '',
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [allQuoteEntries, filterRefId, searchQuery]);

  const handleCopy = async (id: string, text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      showXeenapsToast('success', `${label} copied to clipboard.`);
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1500);
    } catch {
      showXeenapsToast('error', 'Unable to copy text.');
    }
  };

  return (
    <div data-tour="research-quotes-manager" className="space-y-4">
      {/* Filter & Search Bar */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-sm flex flex-col md:flex-row md:items-center gap-3">
        <div className="flex-1 min-w-0">
          <SmartSearchBox
            value={searchQuery}
            onChange={setSearchQuery}
            placeholder="Search saved verbatim quotes, paraphrases, titles, or authors..."
          />
        </div>
        <div className="w-full md:w-72 shrink-0">
          <CompactDropdown
            ariaLabel="Filter quotes by reference"
            value={filterRefId}
            onChange={setFilterRefId}
            options={refFilterOptions}
            allowCustom={false}
            menuAutoWidth
            triggerClassName="w-full justify-between min-h-11"
          />
        </div>
      </div>

      {/* Quotes List */}
      {filteredEntries.length === 0 ? (
        <div className="bg-white border border-slate-200/90 rounded-2xl shadow-sm py-12 px-4 text-center space-y-3">
          <p className="text-base font-bold text-primary">
            {allQuoteEntries.length === 0
              ? 'No pinned quotes collected yet'
              : 'No quotes match your search filter'}
          </p>
          <p className="text-sm text-slate-500 max-w-md mx-auto">
            Use Verbatim Evidence Finder to scan an attached Library paper, pin verified verbatim passages, paraphrase them into multiple academic styles and languages, and insert page-accurate citations.
          </p>
          {references.length > 0 && allQuoteEntries.length === 0 && (
            <div className="pt-1">
              <button
                type="button"
                onClick={() => onOpenFinder(filterRefId !== 'ALL' ? filterRefId : undefined)}
                className="inline-flex items-center gap-1.5 min-h-11 px-4 py-2 rounded-xl bg-primary hover:bg-primary-dark text-white text-sm font-bold cursor-pointer shadow-sm"
              >
                <MagnifyingGlassIcon className="w-4 h-4 shrink-0" />
                <span>Find Verbatim Quotes</span>
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {filteredEntries.map(({ ref, item, quote }) => {
            const canVerifyViewer = Boolean(
              item && (isDemoMode || isItemViewerSupported(item))
            );
            const styleLabel = getStyleLabel(quote.paraphraseStyle);
            const authorsText =
              item?.authors && item.authors.length > 0
                ? item.authors.join(', ')
                : 'Unknown Author';

            return (
              <div
                key={quote.id}
                className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 shadow-sm space-y-3"
              >
                {/* Header Metadata */}
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <p className="text-sm font-bold text-primary leading-snug">
                      {item?.title || 'Loading library reference...'}
                    </p>
                    <p className="text-xs text-slate-500">
                      {authorsText}
                      {item?.year ? ` · ${item.year}` : ''}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {typeof quote.pageNumber === 'number' && quote.pageNumber > 0 && (
                      <span className="px-2.5 py-0.5 rounded-md bg-sky-50 border border-sky-200 text-primary text-xs font-semibold tabular-nums">
                        Page {quote.pageNumber}
                      </span>
                    )}
                    {quote.verified && (
                      <span className="px-2.5 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-semibold">
                        Verified Verbatim
                      </span>
                    )}
                  </div>
                </div>

                {/* Query tag if present */}
                {quote.sourceQuery && (
                  <p className="text-xs text-slate-500">
                    Query: <span className="font-medium text-slate-700">{quote.sourceQuery}</span>
                  </p>
                )}

                {/* Verbatim Excerpt */}
                <blockquote className="text-base text-slate-800 italic leading-relaxed border-l-2 border-primary pl-4 py-0.5">
                  &ldquo;{quote.originalText}&rdquo;
                </blockquote>

                {/* Paraphrased Version */}
                {quote.enhancedText && (
                  <div className="bg-sky-50/70 border border-sky-200/80 rounded-xl p-3.5 space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold text-primary">
                        Academic Paraphrase
                        {quote.lang ? ` · ${quote.lang}` : ''}
                        {styleLabel ? ` · ${styleLabel}` : ''}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          void handleCopy(
                            `para_${quote.id}`,
                            quote.enhancedText,
                            'Paraphrase'
                          )
                        }
                        className="inline-flex items-center gap-1 min-h-8 px-2.5 py-1 rounded-lg bg-white border border-sky-200 text-primary text-xs font-semibold cursor-pointer"
                      >
                        {copiedId === `para_${quote.id}` ? (
                          <CheckIcon className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <DocumentDuplicateIcon className="w-3.5 h-3.5" />
                        )}
                        <span>{copiedId === `para_${quote.id}` ? 'Copied' : 'Copy'}</span>
                      </button>
                    </div>
                    <p className="text-sm text-slate-800 leading-relaxed">
                      {quote.enhancedText}
                    </p>
                  </div>
                )}

                {/* Action Bar */}
                <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-100">
                  {canVerifyViewer && item && (
                    <button
                      type="button"
                      onClick={() =>
                        onVerifyInPdf(
                          item,
                          quote.originalText,
                          quote.pageNumber ?? undefined,
                          item.title
                        )
                      }
                      className="inline-flex items-center gap-1.5 min-h-10 px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:border-primary text-primary text-sm font-semibold cursor-pointer"
                    >
                      <EyeIcon className="w-4 h-4 shrink-0" />
                      <span>Verify in Viewer</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => onParaphraseQuote(ref, quote)}
                    className="inline-flex items-center gap-1.5 min-h-10 px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:border-primary text-primary text-sm font-semibold cursor-pointer"
                  >
                    <SparklesIcon className="w-4 h-4 shrink-0" />
                    <span>{quote.enhancedText ? 'Edit Paraphrase' : 'Paraphrase'}</span>
                  </button>

                  {item && (
                    <button
                      type="button"
                      onClick={() => onCiteQuote(ref, quote)}
                      className="inline-flex items-center gap-1.5 min-h-10 px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:border-primary text-primary text-sm font-semibold cursor-pointer"
                    >
                      <AcademicCapIcon className="w-4 h-4 shrink-0" />
                      <span>Cite</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() =>
                      void handleCopy(
                        `orig_${quote.id}`,
                        quote.originalText,
                        'Verbatim quote'
                      )
                    }
                    className="inline-flex items-center gap-1.5 min-h-10 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-primary text-sm font-semibold cursor-pointer"
                  >
                    {copiedId === `orig_${quote.id}` ? (
                      <CheckIcon className="w-4 h-4 text-emerald-600 shrink-0" />
                    ) : (
                      <DocumentDuplicateIcon className="w-4 h-4 shrink-0" />
                    )}
                    <span>{copiedId === `orig_${quote.id}` ? 'Copied' : 'Copy Verbatim'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onRemoveQuote(ref, quote.id)}
                    className="inline-flex items-center gap-1.5 min-h-10 px-3 py-1.5 rounded-xl border border-rose-200 bg-white hover:bg-rose-50 text-rose-600 text-sm font-semibold cursor-pointer"
                  >
                    <TrashIcon className="w-4 h-4 shrink-0" />
                    <span>Remove</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default ResearchQuotesManager;
