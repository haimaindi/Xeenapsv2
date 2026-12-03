import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
// @ts-ignore
import { useNavigate } from 'react-router-dom';
import {
  LibraryItem,
  TracerReference,
  TracerSavedQuote,
} from '@logic/types';
import {
  fetchLibraryItemByIdFromSupabase,
  fetchLibraryPaginatedFromSupabase,
} from '@logic/services/LibrarySupabaseService';
import {
  ensureStorageNodesHydrated,
  resolveDocumentSourceForViewer,
} from '@logic/services/s3StorageService';
import { isItemViewerSupported, ViewerKind } from '@logic/utils/viewerSourceUtils';
import {
  createSafeResearchId,
  deleteProjectReference,
  saveProjectReference,
} from '@logic/services/TracerService';
import {
  showXeenapsDeleteConfirm,
  showXeenapsToast,
} from '@logic/utils';
import { CitationModal } from '@modules/library/components/CitationModal';
import { SmartSearchBox } from '@ui/components/common/SearchComponents';
import { DocumentViewerLoader } from '@ui/components/common/loaders';
import { QuoteParaphraseModal } from './QuoteParaphraseModal';
import { ResearchQuotesManager } from './ResearchQuotesManager';
import { DEMO_RESEARCH_LIBRARY_ITEMS } from '../researchDemoFixtures';

const UnifiedDocumentViewer = React.lazy(
  () => import('@modules/viewer/UnifiedDocumentViewer')
);

interface ResearchReferencesTabProps {
  projectId: string;
  references: TracerReference[];
  libraryItems: LibraryItem[];
  isLoading: boolean;
  isDemoMode?: boolean;
  reopenReferenceId?: string;
  onReferencesChange: (nextRefs: TracerReference[]) => void;
}

export const ResearchReferencesTab: React.FC<ResearchReferencesTabProps> = ({
  projectId,
  references,
  libraryItems,
  isLoading,
  isDemoMode = false,
  reopenReferenceId,
  onReferencesChange,
}) => {
  const navigate = useNavigate();

  const [searchQuery, setSearchQuery] = useState('');
  const [resolvedMap, setResolvedMap] = useState<Record<string, LibraryItem>>({});
  const [missingLibraryIds, setMissingLibraryIds] = useState<Record<string, boolean>>({});
  const [subView, setSubView] = useState<'references' | 'quotes'>('references');

  // Picker Modal State
  const [isPickerOpen, setIsPickerOpen] = useState(false);
  const [pickerSearch, setPickerSearch] = useState('');
  const [appliedPickerSearch, setAppliedPickerSearch] = useState('');
  const [pickerPage, setPickerPage] = useState(1);
  const [pickerHasMore, setPickerHasMore] = useState(false);
  const [pickerCandidates, setPickerCandidates] = useState<LibraryItem[]>([]);
  const [isPickerLoading, setIsPickerLoading] = useState(false);
  const [selectedCandidateIds, setSelectedCandidateIds] = useState<string[]>([]);
  const [isAddingRefs, setIsAddingRefs] = useState(false);

  // Paraphrase, Citation, PDF Viewer States
  const [paraphraseTarget, setParaphraseTarget] = useState<{
    ref: TracerReference;
    quote: TracerSavedQuote;
  } | null>(null);
  const [citationState, setCitationState] = useState<{
    item: LibraryItem;
    initialPage?: number | null;
    quoteText?: string;
  } | null>(null);
  const [pdfViewerState, setPdfViewerState] = useState<{
    kind: ViewerKind;
    source: string | ArrayBuffer;
    item: LibraryItem;
    initialPage?: number;
    targetQuote?: string;
    targetTopic?: string;
  } | null>(null);

  const handledReopenRefId = useRef<string | undefined>(undefined);

  const libraryById = useMemo(() => {
    const map: Record<string, LibraryItem> = { ...resolvedMap };
    for (const item of libraryItems) {
      map[item.id] = item;
    }
    return map;
  }, [libraryItems, resolvedMap]);

  // Tour prepare listener for subview transitions
  useEffect(() => {
    const handleTourPrepare = (e: Event) => {
      const detail = (e as CustomEvent<{ stepId?: string }>).detail;
      const stepId = detail?.stepId;
      if (!stepId) return;
      if (stepId === 'res-quotes-manager') {
        setSubView('quotes');
      } else if (
        stepId === 'res-refs-welcome' ||
        stepId === 'res-refs-subtabs' ||
        stepId === 'res-refs-list' ||
        stepId === 'res-refs-actions'
      ) {
        setSubView('references');
      }
    };
    window.addEventListener('xeenaps-research-tour-prepare', handleTourPrepare);
    return () => {
      window.removeEventListener('xeenaps-research-tour-prepare', handleTourPrepare);
    };
  }, []);

  // Fetch any missing linked library items not in root cache
  useEffect(() => {
    if (isDemoMode) return;
    const missingIds = Array.from(
      new Set(
        references
          .map((r) => r.collectionId)
          .filter((cid) => cid && !libraryById[cid] && !missingLibraryIds[cid])
      )
    );

    if (missingIds.length === 0) return;

    let cancelled = false;
    void Promise.all(
      missingIds.map((cid) => fetchLibraryItemByIdFromSupabase(cid).catch(() => null))
    ).then((fetched) => {
      if (cancelled) return;
      const patch: Record<string, LibraryItem> = {};
      const deletedPatch: Record<string, boolean> = {};
      missingIds.forEach((cid, idx) => {
        const item = fetched[idx];
        if (item?.id) {
          patch[item.id] = item;
        } else {
          deletedPatch[cid] = true;
        }
      });
      if (Object.keys(patch).length > 0) {
        setResolvedMap((prev) => ({ ...prev, ...patch }));
      }
      if (Object.keys(deletedPatch).length > 0) {
        setMissingLibraryIds((prev) => ({ ...prev, ...deletedPatch }));
      }
    });

    return () => {
      cancelled = true;
    };
  }, [references, libraryById, missingLibraryIds, isDemoMode]);

  const handleOpenReferenceNotesPage = useCallback(
    (ref: TracerReference) => {
      navigate(`/research/${projectId}/references/${ref.id}`, {
        state: {
          ref,
          libraryItem: libraryById[ref.collectionId],
        },
      });
    },
    [navigate, projectId, libraryById]
  );

  const handleOpenQuoteFinderPage = useCallback(
    (refId?: string) => {
      const targetQuery = refId ? `?refId=${encodeURIComponent(refId)}&from=tab` : '';
      navigate(`/research/${projectId}/quotes/find${targetQuery}`, {
        state: {
          references,
          selectedRefId: refId || references[0]?.id,
          returnTo: `/research/${projectId}`,
        },
      });
    },
    [navigate, projectId, references]
  );

  useEffect(() => {
    if (!reopenReferenceId || references.length === 0) return;
    if (handledReopenRefId.current === reopenReferenceId) return;
    const match = references.find((r) => r.id === reopenReferenceId);
    if (match) {
      handledReopenRefId.current = reopenReferenceId;
      handleOpenReferenceNotesPage(match);
    }
  }, [reopenReferenceId, references, handleOpenReferenceNotesPage]);

  const existingCollectionIds = useMemo(
    () => references.map((r) => r.collectionId),
    [references]
  );

  const loadPickerCandidates = useCallback(async () => {
    if (!isPickerOpen) return;
    if (isDemoMode) {
      const q = appliedPickerSearch.trim().toLowerCase();
      const filtered = DEMO_RESEARCH_LIBRARY_ITEMS.filter(
        (item) =>
          !existingCollectionIds.includes(item.id) &&
          (!q ||
            [item.title, ...(item.authors || []), item.topic, item.year]
              .join(' ')
              .toLowerCase()
              .includes(q))
      );
      setPickerCandidates(filtered);
      setPickerHasMore(false);
      setIsPickerLoading(false);
      return;
    }

    setIsPickerLoading(true);
    try {
      const res = await fetchLibraryPaginatedFromSupabase(
        pickerPage,
        20,
        appliedPickerSearch,
        'All',
        '',
        'createdAt',
        'desc',
        undefined,
        existingCollectionIds
      );
      setPickerCandidates(res.items || []);
      setPickerHasMore(Boolean(res.hasMore));
    } finally {
      setIsPickerLoading(false);
    }
  }, [isPickerOpen, isDemoMode, pickerPage, appliedPickerSearch, existingCollectionIds]);

  const totalSavedQuotesCount = useMemo(
    () => references.reduce((sum, ref) => sum + (ref.quotes?.length || 0), 0),
    [references]
  );

  useEffect(() => {
    if (!isPickerOpen) {
      setPickerSearch('');
      setAppliedPickerSearch('');
      setPickerPage(1);
      setSelectedCandidateIds([]);
      return;
    }
    void loadPickerCandidates();
  }, [isPickerOpen, loadPickerCandidates]);

  useEffect(() => {
    if (
      !pdfViewerState &&
      !citationState &&
      !paraphraseTarget &&
      !isPickerOpen
    ) {
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (typeof document !== 'undefined' && document.querySelector('.swal2-container')) {
        return;
      }
      if (pdfViewerState) {
        setPdfViewerState(null);
        return;
      }
      if (citationState) {
        return;
      }
      if (paraphraseTarget) {
        setParaphraseTarget(null);
        return;
      }
      if (isPickerOpen) {
        setIsPickerOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pdfViewerState, citationState, paraphraseTarget, isPickerOpen]);

  const filteredReferences = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return references;
    return references.filter((ref) => {
      const lib = libraryById[ref.collectionId];
      const hay = [
        lib?.title || '',
        (lib?.authors || []).join(' '),
        lib?.topic || '',
        lib?.category || '',
        lib?.year || '',
        ref.note || '',
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [references, libraryById, searchQuery]);

  const handleConfirmAddFromLibrary = async () => {
    if (selectedCandidateIds.length === 0 || isAddingRefs) return;

    if (isDemoMode) {
      const nowIso = new Date().toISOString();
      const created: TracerReference[] = selectedCandidateIds.map((cid) => ({
        id: createSafeResearchId(),
        projectId,
        collectionId: cid,
        contentJsonId: '',
        storageNodeUrl: '',
        quotes: [],
        note: '',
        createdAt: nowIso,
        updatedAt: nowIso,
      }));
      onReferencesChange([...created, ...references]);
      showXeenapsToast('success', `Demo preview: Linked ${created.length} reference(s).`);
      setIsPickerOpen(false);
      return;
    }

    setIsAddingRefs(true);
    try {
      const nowIso = new Date().toISOString();
      const created: TracerReference[] = [];
      for (const cid of selectedCandidateIds) {
        const ref: TracerReference = {
          id: createSafeResearchId(),
          projectId,
          collectionId: cid,
          contentJsonId: '',
          storageNodeUrl: '',
          quotes: [],
          note: '',
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        const ok = await saveProjectReference(ref);
        if (ok) created.push(ref);
      }

      if (created.length > 0) {
        onReferencesChange([...created, ...references]);
        showXeenapsToast('success', `Added ${created.length} reference(s) to project.`);
        setIsPickerOpen(false);
      } else {
        showXeenapsToast('error', 'Failed to link selected library items.');
      }
    } finally {
      setIsAddingRefs(false);
    }
  };

  const handleRemoveReference = async (ref: TracerReference) => {
    const confirmed = await showXeenapsDeleteConfirm(1);
    if (!confirmed) return;

    if (isDemoMode) {
      onReferencesChange(references.filter((r) => r.id !== ref.id));
      showXeenapsToast('success', 'Demo reference removed (offline preview).');
      return;
    }

    const ok = await deleteProjectReference(ref.id);
    if (ok) {
      onReferencesChange(references.filter((r) => r.id !== ref.id));
      showXeenapsToast('success', 'Reference removed from project.');
    } else {
      showXeenapsToast('error', 'Failed to remove reference.');
    }
  };

  const handleSaveParaphrase = async (updatedQuote: TracerSavedQuote) => {
    if (!paraphraseTarget) return;
    const { ref } = paraphraseTarget;
    const currentRef = references.find((r) => r.id === ref.id) || ref;
    const nextQuotes = (currentRef.quotes || []).map((q) =>
      q.id === updatedQuote.id ? updatedQuote : q
    );
    const updatedRef: TracerReference = {
      ...currentRef,
      quotes: nextQuotes,
      updatedAt: new Date().toISOString(),
    };

    if (isDemoMode) {
      onReferencesChange(
        references.map((r) => (r.id === updatedRef.id ? updatedRef : r))
      );
      setParaphraseTarget(null);
      showXeenapsToast('success', 'Demo paraphrase saved (offline preview).');
      return;
    }

    const ok = await saveProjectReference(updatedRef);
    if (ok) {
      onReferencesChange(
        references.map((r) => (r.id === updatedRef.id ? updatedRef : r))
      );
      setParaphraseTarget(null);
      showXeenapsToast('success', 'Paraphrase saved to quote.');
    } else {
      showXeenapsToast('error', 'Failed to save paraphrase.');
    }
  };

  const handleRemoveSavedQuote = async (ref: TracerReference, quoteId: string) => {
    const confirmed = await showXeenapsDeleteConfirm(1);
    if (!confirmed) return;

    const nextQuotes = (ref.quotes || []).filter((q) => q.id !== quoteId);
    const updatedRef: TracerReference = {
      ...ref,
      quotes: nextQuotes,
      updatedAt: new Date().toISOString(),
    };

    if (isDemoMode) {
      onReferencesChange(
        references.map((r) => (r.id === updatedRef.id ? updatedRef : r))
      );
      showXeenapsToast('success', 'Demo quote removed (offline preview).');
      return;
    }

    const ok = await saveProjectReference(updatedRef);
    if (ok) {
      onReferencesChange(
        references.map((r) => (r.id === updatedRef.id ? updatedRef : r))
      );
      showXeenapsToast('success', 'Quote removed.');
    } else {
      showXeenapsToast('error', 'Failed to remove quote.');
    }
  };

  const handleVerifyInPdf = useCallback(
    async (
      rawItem: LibraryItem,
      quote: string,
      pageHint?: number,
      topic?: string
    ) => {
      if (isDemoMode) {
        showXeenapsToast(
          'info',
          `Demo preview: Verifies Page ${pageHint || 1} inside the document viewer.`
        );
        return;
      }

      let item = rawItem;
      if (!item.fileId && !item._detailHydrated) {
        const fetched = await fetchLibraryItemByIdFromSupabase(item.id).catch(() => null);
        if (fetched) {
          item = fetched;
          setResolvedMap((prev) => ({ ...prev, [fetched.id]: fetched }));
        }
      }

      if (!isItemViewerSupported(item)) {
        showXeenapsToast(
          'info',
          'Viewer verification is available for PDF, DOCX, PPTX, Google Docs, Google Slides, and supported Google Drive documents.'
        );
        return;
      }

      showXeenapsToast('info', 'Preparing Viewer...');
      await ensureStorageNodesHydrated().catch(() => {});

      const resolved = await resolveDocumentSourceForViewer({
        fileId: item.fileId,
        storageNodeUrl: item.storageNodeUrl,
        url: item.url,
        format: item.format,
      });

      if (!resolved.ok || !resolved.source || !resolved.kind) {
        showXeenapsToast('error', resolved.errorMessage || 'Document could not be loaded.');
        return;
      }

      setPdfViewerState({
        kind: resolved.kind,
        source: resolved.source,
        item,
        initialPage: pageHint || 1,
        targetQuote: quote,
        targetTopic: topic || item.title,
      });
    },
    [isDemoMode]
  );

  return (
    <div className="space-y-4">
      {/* Sub-view Tabs & Toolbar */}
      <div
        data-tour="research-references-toolbar"
        className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-sm space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div
            data-tour="research-references-subtabs"
            className="inline-flex items-center p-1 rounded-xl bg-slate-100 border border-slate-200/80"
          >
            <button
              type="button"
              onClick={() => setSubView('references')}
              className={`min-h-10 px-3.5 py-1.5 rounded-lg text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                subView === 'references'
                  ? 'bg-white text-primary shadow-sm'
                  : 'text-slate-600 hover:text-primary'
              }`}
            >
              Attached References ({references.length})
            </button>
            <button
              type="button"
              onClick={() => setSubView('quotes')}
              className={`min-h-10 px-3.5 py-1.5 rounded-lg text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                subView === 'quotes'
                  ? 'bg-white text-primary shadow-sm'
                  : 'text-slate-600 hover:text-primary'
              }`}
            >
              Quotes Manager ({totalSavedQuotesCount})
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {references.length > 0 && (
              <button
                type="button"
                onClick={() => handleOpenQuoteFinderPage(references[0]?.id)}
                className="min-h-11 px-4 py-2 rounded-xl border border-primary/30 bg-sky-50 hover:bg-sky-100 text-primary text-sm font-bold transition-colors cursor-pointer whitespace-nowrap"
              >
                Find Verbatim Quotes
              </button>
            )}
            <button
              type="button"
              onClick={() => setIsPickerOpen(true)}
              className="min-h-11 px-4 py-2 rounded-xl bg-primary hover:bg-primary-dark text-white text-sm font-bold transition-colors cursor-pointer whitespace-nowrap shadow-sm"
            >
              Add from Library
            </button>
          </div>
        </div>

        {subView === 'references' && (
          <div className="w-full">
            <SmartSearchBox
              value={searchQuery}
              onChange={setSearchQuery}
              placeholder="Search linked references by title, author, year, or topic..."
            />
          </div>
        )}
      </div>

      {subView === 'quotes' ? (
        <ResearchQuotesManager
          references={references}
          libraryById={libraryById}
          isDemoMode={isDemoMode}
          onVerifyInPdf={(item, quote, pageHint, topic) =>
            void handleVerifyInPdf(item, quote, pageHint, topic)
          }
          onParaphraseQuote={(ref, quote) => setParaphraseTarget({ ref, quote })}
          onCiteQuote={(ref, quote) => {
            const item = libraryById[ref.collectionId];
            if (item) {
              setCitationState({
                item,
                initialPage: quote.pageNumber ?? null,
                quoteText: quote.enhancedText || quote.originalText,
              });
            }
          }}
          onRemoveQuote={(ref, quoteId) => void handleRemoveSavedQuote(ref, quoteId)}
          onOpenFinder={(refId) => handleOpenQuoteFinderPage(refId)}
        />
      ) : (
        <div
          data-tour="research-references-list"
          className="bg-white border border-slate-200/90 rounded-2xl shadow-sm overflow-hidden"
        >
          {isLoading ? (
            <div className="p-6 space-y-3 animate-pulse">
              {[1, 2, 3].map((row) => (
                <div key={row} className="h-16 bg-slate-100 rounded-xl" />
              ))}
            </div>
          ) : filteredReferences.length === 0 ? (
            <div className="py-12 px-4 text-center space-y-3">
              <p className="text-base font-bold text-primary">
                {references.length === 0
                  ? 'No references linked to this research yet'
                  : 'No references match your search'}
              </p>
              <p className="text-sm text-slate-500 max-w-md mx-auto">
                Curate articles, books, or sources from your Library to track literature grounding and key quotes for this project.
              </p>
              {references.length === 0 && (
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() => setIsPickerOpen(true)}
                    className="min-h-11 px-4 py-2 rounded-xl bg-primary hover:bg-primary-dark text-white text-sm font-bold cursor-pointer"
                  >
                    Link First Reference
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {filteredReferences.map((ref, idx) => {
                const lib = libraryById[ref.collectionId];
                const authorsText =
                  lib?.authors && lib.authors.length > 0
                    ? lib.authors.join(', ')
                    : 'Unknown Author';
                const quotesCount = ref.quotes?.length || 0;

                return (
                  <div
                    key={ref.id}
                    className="p-4 sm:p-5 hover:bg-slate-50/70 transition-colors flex flex-col lg:flex-row lg:items-center justify-between gap-3"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="text-base font-bold text-primary leading-snug">
                        {lib?.title ||
                          (missingLibraryIds[ref.collectionId]
                            ? 'Removed from Library'
                            : 'Loading library item...')}
                      </p>

                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span>{authorsText}</span>
                        {lib?.year && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">{lib.year}</span>
                          </>
                        )}
                        {(lib?.topic || lib?.category) && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{lib.topic || lib.category}</span>
                          </>
                        )}
                        {quotesCount > 0 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-primary font-semibold tabular-nums">
                              {quotesCount} {quotesCount === 1 ? 'quote' : 'quotes'}
                            </span>
                          </>
                        )}
                      </div>

                      {ref.note && (
                        <p className="text-sm text-slate-600 pt-1 line-clamp-2">
                          {ref.note}
                        </p>
                      )}
                    </div>

                    <div
                      data-tour={idx === 0 ? 'research-reference-row-actions' : undefined}
                      className="flex flex-wrap items-center gap-2 shrink-0"
                    >
                      <button
                        type="button"
                        onClick={() => handleOpenQuoteFinderPage(ref.id)}
                        className="min-h-10 px-3 py-1.5 rounded-xl border border-sky-200 bg-sky-50 hover:bg-sky-100 text-primary text-sm font-semibold cursor-pointer whitespace-nowrap"
                      >
                        Find Quotes
                      </button>
                      {lib && (
                        <button
                          type="button"
                          onClick={() => setCitationState({ item: lib })}
                          className="min-h-10 px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:border-primary text-primary text-sm font-semibold cursor-pointer whitespace-nowrap"
                        >
                          Cite
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          navigate('/library', {
                            state: {
                              openItemId: ref.collectionId,
                              returnToTracerProject: projectId,
                              returnToRef: ref.id,
                            },
                          })
                        }
                        className="min-h-10 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-primary text-sm font-semibold cursor-pointer whitespace-nowrap"
                      >
                        Open in Library
                      </button>
                      <button
                        type="button"
                        onClick={() => handleOpenReferenceNotesPage(ref)}
                        className="min-h-10 px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:border-primary text-primary text-sm font-semibold cursor-pointer whitespace-nowrap"
                      >
                        Notes &amp; Quotes
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleRemoveReference(ref)}
                        className="min-h-10 px-3 py-1.5 rounded-xl border border-rose-200 bg-white hover:bg-rose-50 text-rose-600 text-sm font-semibold cursor-pointer whitespace-nowrap"
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Library Picker Modal */}
      {isPickerOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            onClick={() => setIsPickerOpen(false)}
            className="fixed inset-0 xeenaps-modal-overlay bg-slate-900/45 backdrop-blur-sm flex items-center justify-center p-4 sm:p-6 overflow-y-auto"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl xeenaps-modal-fit overflow-hidden flex flex-col"
            >
              <div className="shrink-0 px-5 sm:px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
                <div>
                  <h3 className="text-lg font-bold text-primary tracking-tight">
                    Add References from Library
                  </h3>
                  <p className="text-xs text-slate-500">
                    Select collections to link to this research project.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsPickerOpen(false)}
                  className="min-h-10 px-3.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 text-sm font-semibold cursor-pointer"
                >
                  Close
                </button>
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto p-5 sm:p-6 space-y-4">
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={pickerSearch}
                    onChange={(e) => setPickerSearch(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        setPickerPage(1);
                        setAppliedPickerSearch(pickerSearch.trim());
                      }
                    }}
                    placeholder="Search title, author, topic, or keyword..."
                    className="flex-1 min-h-11 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-base text-slate-800 placeholder-slate-400 focus:outline-none focus:bg-white focus:border-primary"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setPickerPage(1);
                      setAppliedPickerSearch(pickerSearch.trim());
                    }}
                    className="min-h-11 px-4 py-2 rounded-xl border border-slate-200 bg-white hover:border-primary text-primary text-sm font-bold cursor-pointer"
                  >
                    Search
                  </button>
                </div>

                <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 max-h-80 overflow-y-auto">
                  {isPickerLoading ? (
                    <div className="p-6 text-center text-sm text-slate-500">
                      Searching library...
                    </div>
                  ) : pickerCandidates.length === 0 ? (
                    <div className="p-6 text-center text-sm text-slate-500">
                      No available library items found matching your query.
                    </div>
                  ) : (
                    pickerCandidates.map((item) => {
                      const checked = selectedCandidateIds.includes(item.id);
                      return (
                        <label
                          key={item.id}
                          className={`flex items-start gap-3 px-4 py-3 cursor-pointer transition-colors ${
                            checked ? 'bg-sky-50/70' : 'hover:bg-slate-50/80'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setSelectedCandidateIds((prev) =>
                                prev.includes(item.id)
                                  ? prev.filter((id) => id !== item.id)
                                  : [...prev, item.id]
                              )
                            }
                            className="mt-1 w-4 h-4 rounded border-slate-300 text-primary accent-primary cursor-pointer"
                          />
                          <div className="min-w-0 flex-1 space-y-1">
                            <p className="text-sm font-bold text-primary leading-snug">
                              {item.title}
                            </p>
                            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                              <span>{(item.authors || []).join(', ') || 'Unknown Author'}</span>
                              {item.year && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-mono tabular-nums">{item.year}</span>
                                </>
                              )}
                              {(item.topic || item.category) && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span>{item.topic || item.category}</span>
                                </>
                              )}
                            </div>
                          </div>
                        </label>
                      );
                    })
                  )}
                </div>

                {(pickerPage > 1 || pickerHasMore) && (
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span className="font-mono tabular-nums">Page {pickerPage}</span>
                    <div className="flex items-center gap-2">
                      {pickerPage > 1 && (
                        <button
                          type="button"
                          onClick={() => setPickerPage((p) => Math.max(1, p - 1))}
                          className="min-h-10 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-primary text-sm font-semibold cursor-pointer"
                        >
                          Previous
                        </button>
                      )}
                      {pickerHasMore && (
                        <button
                          type="button"
                          onClick={() => setPickerPage((p) => p + 1)}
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
                  {selectedCandidateIds.length} item(s) selected
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={isAddingRefs}
                    onClick={() => setIsPickerOpen(false)}
                    className="min-h-11 px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 text-sm font-semibold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={isAddingRefs || selectedCandidateIds.length === 0}
                    onClick={() => void handleConfirmAddFromLibrary()}
                    className="min-h-11 px-4 py-2 rounded-xl bg-primary hover:bg-primary-dark text-white text-sm font-bold cursor-pointer disabled:opacity-50"
                  >
                    {isAddingRefs ? 'Adding...' : 'Add Selected'}
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Academic Quote Paraphraser Modal */}
      {paraphraseTarget && (
        <QuoteParaphraseModal
          quote={paraphraseTarget.quote}
          referenceItem={libraryById[paraphraseTarget.ref.collectionId]}
          onSave={(updatedQuote) => void handleSaveParaphrase(updatedQuote)}
          onClose={() => setParaphraseTarget(null)}
        />
      )}

      {/* Citation Modal */}
      {citationState && (
        <CitationModal
          item={citationState.item}
          initialPage={citationState.initialPage}
          quoteText={citationState.quoteText}
          onClose={() => setCitationState(null)}
        />
      )}

      {/* Inline Unified Document Viewer */}
      {pdfViewerState && (
        <React.Suspense fallback={<DocumentViewerLoader />}>
          <UnifiedDocumentViewer
            kind={pdfViewerState.kind}
            source={pdfViewerState.source}
            title={pdfViewerState.item.title}
            libraryId={pdfViewerState.item.id}
            initialPage={pdfViewerState.initialPage}
            targetQuote={pdfViewerState.targetQuote}
            targetTopic={pdfViewerState.targetTopic}
            onClose={() => setPdfViewerState(null)}
          />
        </React.Suspense>
      )}
    </div>
  );
};

export default ResearchReferencesTab;
