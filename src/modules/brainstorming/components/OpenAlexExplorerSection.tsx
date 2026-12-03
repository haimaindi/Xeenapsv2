import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowPathIcon,
  ArrowTopRightOnSquareIcon,
  BookOpenIcon,
  CheckCircleIcon,
  MagnifyingGlassIcon,
  PlusIcon,
  TrashIcon,
} from '@heroicons/react/24/outline';
import { BrainstormingRecommendedRef } from '@logic/types';
import { BrainstormingFieldToolbar } from './BrainstormingFieldToolbar';
import { isSafeExternalUrl } from '../utils/brainstormingHelpers';

interface OpenAlexExplorerSectionProps {
  queries: string[];
  references: BrainstormingRecommendedRef[];
  isFetchingRefs: boolean;
  onUpdateQueries: (next: string[]) => void;
  onRunQuery: (queryIndex: number) => void;
  onRunAllQueries: () => void;
  onToggleSelectRef: (paperId: string) => void;
  onClearUnselected: () => void;
  savedTranslations?: Record<string, string>;
  activeLanguage?: string;
  translatingField: string | null;
  openTranslationMenu: string | null;
  setOpenTranslationMenu: (menuKey: string | null) => void;
  onSelectLanguage: (fieldKey: string, langCode: string) => void;
  onTranslateField: (fieldKey: string, langCode: string) => void;
}

type RefFilterTab = 'all' | 'selected' | 'oa';

export const OpenAlexExplorerSection: React.FC<OpenAlexExplorerSectionProps> = ({
  queries,
  references,
  isFetchingRefs,
  onUpdateQueries,
  onRunQuery,
  onRunAllQueries,
  onToggleSelectRef,
  onClearUnselected,
  savedTranslations = {},
  activeLanguage = 'original',
  translatingField,
  openTranslationMenu,
  setOpenTranslationMenu,
  onSelectLanguage,
  onTranslateField,
}) => {
  const [newQueryInput, setNewQueryInput] = useState('');
  const [filterTab, setFilterTab] = useState<RefFilterTab>('all');
  const [expandedAbstracts, setExpandedAbstracts] = useState<Record<string, boolean>>({});

  useEffect(() => {
    const handleDemoStep = (e: Event) => {
      const stepId = (e as CustomEvent<{ stepId?: string }>).detail?.stepId;
      if (stepId === 'bs-lit-queries') {
        setFilterTab('all');
        setExpandedAbstracts({});
      } else if (stepId === 'bs-lit-filters') {
        setFilterTab('oa');
        window.setTimeout(() => setFilterTab('selected'), 550);
        window.setTimeout(() => setFilterTab('all'), 1100);
      } else if (stepId === 'bs-lit-card' && references[0]?.paperId) {
        setFilterTab('all');
        setExpandedAbstracts({ [references[0].paperId]: true });
      }
    };

    window.addEventListener('xeenaps-brainstorming-lit-demo-step', handleDemoStep);
    return () =>
      window.removeEventListener('xeenaps-brainstorming-lit-demo-step', handleDemoStep);
  }, [references]);

  const selectedCount = useMemo(
    () => references.filter((r) => r.isSelected).length,
    [references]
  );
  const oaCount = useMemo(
    () => references.filter((r) => Boolean(r.isOpenAccess)).length,
    [references]
  );
  const unselectedCount = references.length - selectedCount;

  const filteredRefs = useMemo(() => {
    if (filterTab === 'selected') return references.filter((r) => r.isSelected);
    if (filterTab === 'oa') return references.filter((r) => Boolean(r.isOpenAccess));
    return references;
  }, [references, filterTab]);

  const handleQueryChange = (idx: number, val: string) => {
    const next = [...queries];
    next[idx] = val;
    onUpdateQueries(next);
  };

  const handleRemoveQuery = (idx: number) => {
    onUpdateQueries(queries.filter((_, i) => i !== idx));
  };

  const handleAddQuery = () => {
    const clean = newQueryInput.trim();
    if (!clean) return;
    onUpdateQueries([...queries, clean]);
    setNewQueryInput('');
  };

  const toggleAbstract = (paperId: string) => {
    setExpandedAbstracts((prev) => ({ ...prev, [paperId]: !prev[paperId] }));
  };

  return (
    <div className="bg-white border border-slate-200/90 rounded-2xl p-4 md:p-6 shadow-sm space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
        <div>
          <h3 className="text-lg font-bold text-primary">
            Literature Explorer
          </h3>
        </div>

        <button
          type="button"
          disabled={isFetchingRefs || queries.every((q) => !q.trim())}
          onClick={onRunAllQueries}
          className="inline-flex items-center justify-center gap-1.5 min-h-11 px-4 py-2 rounded-xl bg-primary hover:bg-primary-dark text-white text-sm font-bold transition-colors cursor-pointer disabled:opacity-50 shrink-0"
        >
          {isFetchingRefs ? (
            <ArrowPathIcon className="w-4 h-4 animate-spin shrink-0" />
          ) : (
            <MagnifyingGlassIcon className="w-4 h-4 shrink-0" />
          )}
          <span>{isFetchingRefs ? 'Fetching Literature...' : 'Fetch All Queries'}</span>
        </button>
      </div>

      {/* Editable Queries Block with Copy + Translate Toolbar */}
      <div data-tour="brainstorming-lit-queries" className="space-y-3">
        <BrainstormingFieldToolbar
          fieldKey="openalexQueries"
          label="Search Queries"
          originalText={queries.join('\n')}
          savedTranslations={savedTranslations}
          activeLanguage={activeLanguage}
          translatingField={translatingField}
          openTranslationMenu={openTranslationMenu}
          setOpenTranslationMenu={setOpenTranslationMenu}
          onSelectLanguage={onSelectLanguage}
          onTranslateField={onTranslateField}
        />

        {queries.length > 0 ? (
          <div className="space-y-2.5">
            {queries.map((q, idx) => (
              <div
                key={`oa-query-${idx}`}
                className="flex flex-col sm:flex-row items-stretch sm:items-start gap-2"
              >
                <textarea
                  rows={2}
                  value={q}
                  onChange={(e) => handleQueryChange(idx, e.target.value)}
                  placeholder="Enter Boolean or keyword query..."
                  className="flex-1 min-w-0 min-h-11 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-primary focus:outline-none text-base font-normal text-slate-800 placeholder:text-slate-400 placeholder:font-normal resize-y leading-relaxed"
                />
                <div className="grid grid-cols-2 sm:flex items-center gap-2 shrink-0 pt-0.5">
                  <button
                    type="button"
                    disabled={isFetchingRefs || !q.trim()}
                    onClick={() => onRunQuery(idx)}
                    className="min-h-11 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:border-primary text-primary text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <MagnifyingGlassIcon className="w-4 h-4 shrink-0" />
                    <span>Run Query</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRemoveQuery(idx)}
                    className="min-h-11 px-3 py-2 rounded-xl border border-rose-200 bg-white hover:bg-rose-50 text-rose-600 text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <TrashIcon className="w-4 h-4 shrink-0" />
                    <span>Remove</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-sm text-slate-400 italic">
            No search queries yet. Run AI synthesis or add a custom query below.
          </p>
        )}

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-1">
          <input
            type="text"
            value={newQueryInput}
            onChange={(e) => setNewQueryInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleAddQuery();
              }
            }}
            placeholder="Add custom search query (e.g. blended learning AND higher education)..."
            className="flex-1 min-w-0 min-h-11 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white focus:border-primary focus:outline-none text-base font-normal text-slate-800 placeholder:text-slate-400 placeholder:font-normal"
          />
          <button
            type="button"
            disabled={!newQueryInput.trim()}
            onClick={handleAddQuery}
            className="min-h-11 px-4 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-primary text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 shrink-0"
          >
            <PlusIcon className="w-4 h-4 shrink-0" />
            <span>Add Query</span>
          </button>
        </div>
      </div>

      {/* Results Controls */}
      <div
        data-tour="brainstorming-lit-filters"
        className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100"
      >
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setFilterTab('all')}
            className={`min-h-11 px-3.5 py-2 rounded-xl text-sm font-semibold border transition-colors cursor-pointer ${
              filterTab === 'all'
                ? 'bg-primary text-white border-primary'
                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
            }`}
          >
            All ({references.length})
          </button>
          <button
            type="button"
            onClick={() => setFilterTab('selected')}
            className={`min-h-11 px-3.5 py-2 rounded-xl text-sm font-semibold border transition-colors cursor-pointer ${
              filterTab === 'selected'
                ? 'bg-emerald-600 text-white border-emerald-600'
                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
            }`}
          >
            Selected ({selectedCount})
          </button>
          <button
            type="button"
            onClick={() => setFilterTab('oa')}
            className={`min-h-11 px-3.5 py-2 rounded-xl text-sm font-semibold border transition-colors cursor-pointer ${
              filterTab === 'oa'
                ? 'bg-sky-700 text-white border-sky-700'
                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
            }`}
          >
            Open Access ({oaCount})
          </button>
        </div>

        {unselectedCount > 0 && (
          <button
            type="button"
            onClick={onClearUnselected}
            className="min-h-11 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 text-sm font-semibold transition-colors cursor-pointer"
          >
            Clear Unselected
          </button>
        )}
      </div>

      {/* Paper Cards */}
      {isFetchingRefs && references.length === 0 ? (
        <div className="space-y-3">
          {[1, 2, 3].map((idx) => (
            <div
              key={idx}
              className="h-28 rounded-xl bg-slate-100 animate-pulse"
            />
          ))}
        </div>
      ) : filteredRefs.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-6 text-center space-y-2">
          <BookOpenIcon className="w-7 h-7 text-slate-400 mx-auto" />
          <p className="text-sm font-semibold text-slate-600">
            {references.length === 0
              ? 'No scholarly literature fetched yet.'
              : 'No references match the active filter.'}
          </p>
          <p className="text-sm text-slate-500 max-w-md mx-auto">
            {references.length === 0
              ? 'Run AI synthesis or click Fetch All Queries to search real scholarly publications.'
              : 'Switch tabs above to inspect other fetched publications.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredRefs.map((ref, refIdx) => {
            const cleanDoi = (ref.doi || '')
              .replace(/^https?:\/\/doi\.org\//i, '')
              .trim();
            const doiHref = cleanDoi ? `https://doi.org/${cleanDoi}` : '';
            const primaryHref =
              (isSafeExternalUrl(ref.pdfUrl) && ref.pdfUrl) ||
              (isSafeExternalUrl(ref.oaUrl) && ref.oaUrl) ||
              (isSafeExternalUrl(doiHref) && doiHref) ||
              (isSafeExternalUrl(ref.url) && ref.url) ||
              '';
            const authorsDisplay =
              ref.authors && ref.authors.length > 0
                ? ref.authors.length > 4
                  ? `${ref.authors.slice(0, 4).join(', ')} et al.`
                  : ref.authors.join(', ')
                : 'Unknown Authors';
            const isAbstractOpen = Boolean(expandedAbstracts[ref.paperId]);

            return (
              <div
                key={ref.paperId}
                data-tour={refIdx === 0 ? 'brainstorming-lit-card' : undefined}
                className={`rounded-xl border p-4 transition-colors space-y-2.5 ${
                  ref.isSelected
                    ? 'border-emerald-300 bg-emerald-50/30'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="space-y-1 flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {ref.year > 0 && (
                        <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-mono text-xs font-semibold">
                          {ref.year}
                        </span>
                      )}
                      <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 font-mono text-xs font-medium">
                        {ref.citationCount || 0} citations
                      </span>
                      {ref.isOpenAccess && (
                        <span className="px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-semibold">
                          Open Access
                        </span>
                      )}
                      {ref.queryUsed && (
                        <span className="px-2 py-0.5 rounded-md bg-sky-50 border border-sky-200 text-sky-700 text-xs font-medium truncate max-w-xs">
                          Query: {ref.queryUsed}
                        </span>
                      )}
                    </div>

                    <h4 className="text-base font-bold text-primary leading-snug">
                      {ref.title}
                    </h4>

                    <p className="text-sm text-slate-600">
                      {authorsDisplay}
                      {ref.venue ? ` · ${ref.venue}` : ''}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => onToggleSelectRef(ref.paperId)}
                    className={`min-h-11 px-3.5 py-2 rounded-xl text-sm font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer shrink-0 border ${
                      ref.isSelected
                        ? 'bg-emerald-600 text-white border-emerald-600 hover:bg-emerald-700'
                        : 'bg-white text-primary border-slate-200 hover:border-primary hover:bg-sky-50'
                    }`}
                  >
                    <CheckCircleIcon className="w-4 h-4 shrink-0" />
                    <span>
                      {ref.isSelected ? 'Selected for Research' : 'Select Reference'}
                    </span>
                  </button>
                </div>

                {/* Metadata Links + Abstract Toggle */}
                <div className="flex flex-wrap items-center gap-3 pt-1 text-sm">
                  {cleanDoi && (
                    <a
                      href={doiHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-10 inline-flex items-center gap-1.5 text-primary font-semibold hover:underline"
                    >
                      <span>DOI: {cleanDoi}</span>
                      <ArrowTopRightOnSquareIcon className="w-4 h-4 shrink-0" />
                    </a>
                  )}

                  {primaryHref && primaryHref !== doiHref && (
                    <a
                      href={primaryHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-10 inline-flex items-center gap-1.5 text-emerald-700 font-semibold hover:underline"
                    >
                      <span>Open Source</span>
                      <ArrowTopRightOnSquareIcon className="w-4 h-4 shrink-0" />
                    </a>
                  )}

                  {ref.abstract ? (
                    <button
                      type="button"
                      onClick={() => toggleAbstract(ref.paperId)}
                      className="min-h-10 inline-flex items-center text-slate-600 hover:text-primary font-semibold underline cursor-pointer"
                    >
                      {isAbstractOpen ? 'Hide Abstract' : 'Read Abstract'}
                    </button>
                  ) : (
                    <span className="text-slate-400">No abstract indexed</span>
                  )}
                </div>

                {isAbstractOpen && ref.abstract && (
                  <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3.5 text-sm text-slate-700 leading-relaxed">
                    {ref.abstract}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default OpenAlexExplorerSection;
