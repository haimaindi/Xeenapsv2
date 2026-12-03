import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
// @ts-ignore
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowPathIcon,
  CheckIcon,
  ChevronDownIcon,
  DocumentDuplicateIcon,
  EyeIcon,
  MagnifyingGlassIcon,
} from '@heroicons/react/24/outline';
import { fetchLibraryItemByIdFromSupabase } from '@logic/services/LibrarySupabaseService';
import {
  ensureStorageNodesHydrated,
  resolveDocumentSourceForViewer,
} from '@logic/services/s3StorageService';
import {
  fetchProjectReferences,
  fetchTracerProjectById,
  createSafeResearchId,
  saveProjectReference,
} from '@logic/services/TracerService';
import {
  MultiReferenceVerbatimSearchResult,
  searchVerbatimQuotesAcrossCollections,
} from '@logic/services/verbatimQuoteService';
import {
  LibraryItem,
  TracerProject,
  TracerReference,
  TracerSavedQuote,
  VerbatimEvidenceQuote,
} from '@logic/types';
import { useGuidedTour } from '@logic/context/GuidedTourContext';
import { useRouteTourStarter } from '@logic/hooks/useRouteTourStarter';
import { useGameLoaderState } from '@logic/hooks/useGameLoaderState';
import { formatUserSafeAiError } from '@logic/utils/aiErrorUtils';
import { showXeenapsToast } from '@logic/utils/toastUtils';
import { isItemViewerSupported, ViewerKind } from '@logic/utils/viewerSourceUtils';
import { normalizeVerbatimComparisonText } from '@logic/utils/verbatimVerificationUtils';
import { FormStickyHeader, FormTextarea } from '@ui/components/common/FormComponents';
import { UI_TOKENS } from '@ui/styles/tokens';
import { DocumentViewerLoader, FullscreenGameLoader } from '@ui/components/common/loaders';
import ModuleTourHubModal from '@ui/components/common/ModuleTourHubModal';
import TourTriggerButton from '@ui/components/common/TourTriggerButton';
import { ResearchQuoteFinderSkeleton } from './components/ResearchPageSkeletons';
import {
  DEMO_RESEARCH_LIBRARY_ITEMS,
  DEMO_RESEARCH_PRIMARY,
  DEMO_RESEARCH_REFERENCES,
  DEMO_VERBATIM_FINDER_RESULTS,
  isDemoResearchId,
} from './researchDemoFixtures';
import { RESEARCH_QUOTE_FINDER_TOUR_IDS } from './useResearchTourDemo';

const UnifiedDocumentViewer = React.lazy(
  () => import('@modules/viewer/UnifiedDocumentViewer')
);

interface QuoteFinderRouteState {
  project?: TracerProject;
  references?: TracerReference[];
  selectedRefId?: string;
  returnTo?: string;
}

interface ResearchQuoteFinderPageProps {
  libraryItems?: LibraryItem[];
}

export const ResearchQuoteFinderPage: React.FC<ResearchQuoteFinderPageProps> = ({
  libraryItems = [],
}) => {
  const { id } = useParams<{ id?: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const routeState = (location.state as QuoteFinderRouteState | null) || null;

  const {
    isActive: isTourOpen,
    activeTourId,
    reopenHubRequest,
    clearReopenHubRequest,
  } = useGuidedTour();
  useRouteTourStarter(RESEARCH_QUOTE_FINDER_TOUR_IDS);

  const isTourDemo = Boolean(
    isTourOpen &&
      activeTourId &&
      RESEARCH_QUOTE_FINDER_TOUR_IDS.includes(activeTourId)
  );
  const isDemoMode = isDemoResearchId(id) || isTourDemo;

  const [isTourHubOpen, setIsTourHubOpen] = useState(false);
  const gameLoader = useGameLoaderState('flappy');

  const [project, setProject] = useState<TracerProject | null>(() => {
    if (isDemoResearchId(id)) return DEMO_RESEARCH_PRIMARY;
    if (routeState?.project && routeState.project.id === id) return routeState.project;
    return null;
  });

  const [references, setReferences] = useState<TracerReference[]>(() => {
    if (isDemoResearchId(id)) return DEMO_RESEARCH_REFERENCES;
    if (Array.isArray(routeState?.references) && routeState.references.length > 0) {
      return routeState.references;
    }
    return [];
  });

  const [resolvedMap, setResolvedMap] = useState<Record<string, LibraryItem>>(() => {
    const map: Record<string, LibraryItem> = {};
    for (const item of DEMO_RESEARCH_LIBRARY_ITEMS) {
      map[item.id] = item;
    }
    return map;
  });
  const [missingLibraryIds, setMissingLibraryIds] = useState<Record<string, boolean>>({});
  const [isLoadingRefs, setIsLoadingRefs] = useState<boolean>(() => {
    if (isDemoResearchId(id)) return false;
    return !(Array.isArray(routeState?.references) && routeState.references.length > 0);
  });

  const initialRefParam = searchParams.get('refId') || routeState?.selectedRefId || '';
  const fromNotes = searchParams.get('from') === 'notes';

  const [selectedRefId, setSelectedRefId] = useState<string>(() => {
    if (initialRefParam) return initialRefParam;
    if (isDemoResearchId(id)) return DEMO_RESEARCH_REFERENCES[0]?.id || '';
    if (Array.isArray(routeState?.references) && routeState.references[0]?.id) {
      return routeState.references[0].id;
    }
    return '';
  });

  const [query, setQuery] = useState<string>('');
  const [isScanning, setIsScanning] = useState<boolean>(false);
  const [scanResults, setScanResults] = useState<MultiReferenceVerbatimSearchResult[]>([]);
  const [hasSearched, setHasSearched] = useState<boolean>(false);
  const [selectedCandidateKeys, setSelectedCandidateKeys] = useState<Record<string, boolean>>({});
  const [dismissedCandidateKeys, setDismissedCandidateKeys] = useState<Record<string, boolean>>({});
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [isPinning, setIsPinning] = useState<boolean>(false);

  const [pdfViewerState, setPdfViewerState] = useState<{
    kind: ViewerKind;
    source: string | ArrayBuffer;
    item: LibraryItem;
    initialPage?: number;
    targetQuote?: string;
    targetTopic?: string;
  } | null>(null);

  const [isRefDropdownOpen, setIsRefDropdownOpen] = useState<boolean>(false);
  const abortRef = useRef<AbortController | null>(null);
  const refDropdownContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (!isRefDropdownOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (
        refDropdownContainerRef.current &&
        !refDropdownContainerRef.current.contains(e.target as Node)
      ) {
        setIsRefDropdownOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsRefDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [isRefDropdownOpen]);

  useEffect(() => {
    if (
      reopenHubRequest?.hubId === 'research' &&
      (!reopenHubRequest.returnRoute ||
        reopenHubRequest.returnRoute === location.pathname)
    ) {
      setIsTourHubOpen(true);
      clearReopenHubRequest();
    }
  }, [reopenHubRequest, location.pathname, clearReopenHubRequest]);

  // Hydrate project and attached references
  useEffect(() => {
    if (!id) {
      setIsLoadingRefs(false);
      return;
    }

    if (isDemoResearchId(id)) {
      setProject(DEMO_RESEARCH_PRIMARY);
      setReferences(DEMO_RESEARCH_REFERENCES);
      setIsLoadingRefs(false);
      return;
    }

    let cancelled = false;
    const hasSeedRefs =
      Array.isArray(routeState?.references) && routeState.references.length > 0;
    if (!hasSeedRefs) setIsLoadingRefs(true);

    void Promise.all([
      project ? Promise.resolve(project) : fetchTracerProjectById(id),
      fetchProjectReferences(id),
    ]).then(([projRes, refsRes]) => {
      if (cancelled) return;
      if (projRes) setProject(projRes);
      setReferences(refsRes);
      setIsLoadingRefs(false);
    });

    return () => {
      cancelled = true;
    };
  }, [id]);

  // Ensure a valid single reference is always active when references exist
  useEffect(() => {
    if (references.length === 0) return;
    const exists = references.some((r) => r.id === selectedRefId);
    if (!exists) {
      if (initialRefParam && references.some((r) => r.id === initialRefParam)) {
        setSelectedRefId(initialRefParam);
      } else {
        setSelectedRefId(references[0].id);
      }
    }
  }, [references, selectedRefId, initialRefParam]);

  const libraryById = useMemo(() => {
    const map: Record<string, LibraryItem> = { ...resolvedMap };
    for (const item of libraryItems) {
      map[item.id] = item;
    }
    return map;
  }, [libraryItems, resolvedMap]);

  // Hydrate missing library metadata for attached references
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
      const deadPatch: Record<string, boolean> = {};
      missingIds.forEach((cid, idx) => {
        const item = fetched[idx];
        if (item?.id) {
          patch[item.id] = item;
        } else {
          deadPatch[cid] = true;
        }
      });
      if (Object.keys(patch).length > 0) {
        setResolvedMap((prev) => ({ ...prev, ...patch }));
      }
      if (Object.keys(deadPatch).length > 0) {
        setMissingLibraryIds((prev) => ({ ...prev, ...deadPatch }));
      }
    });

    return () => {
      cancelled = true;
    };
  }, [references, libraryById, missingLibraryIds, isDemoMode]);

  const selectedRef = useMemo(
    () => references.find((r) => r.id === selectedRefId) || null,
    [references, selectedRefId]
  );

  const selectedLibItem = useMemo(
    () => (selectedRef ? libraryById[selectedRef.collectionId] : undefined),
    [selectedRef, libraryById]
  );

  // Tour prepare listener so Quote Finder tour steps always show active query + results cleanly
  useEffect(() => {
    const handleTourPrepare = (e: Event) => {
      const detail = (e as CustomEvent<{ stepId?: string }>).detail;
      const stepId = detail?.stepId;
      if (!stepId) return;

      if (stepId === 'res-qf-prompt') {
        setQuery((prev) => prev || 'information overload detrimental effects working memory');
      } else if (stepId === 'res-qf-results') {
        const ref = references[0] || DEMO_RESEARCH_REFERENCES[0];
        const item =
          (ref && libraryById[ref.collectionId]) || DEMO_RESEARCH_LIBRARY_ITEMS[0];
        if (ref && item) {
          setSelectedRefId(ref.id);
          setQuery((prev) => prev || 'information overload detrimental effects');
          setIsScanning(false);
          setHasSearched(true);
          setScanResults([
            {
              reference: ref,
              item,
              quotes: DEMO_VERBATIM_FINDER_RESULTS,
              contextMode: 'extracted_full',
            },
          ]);
        }
      }
    };

    window.addEventListener('xeenaps-research-tour-prepare', handleTourPrepare);
    return () => {
      window.removeEventListener('xeenaps-research-tour-prepare', handleTourPrepare);
    };
  }, [references, libraryById]);

  const existingQuoteNormsByRefId = useMemo(() => {
    const map: Record<string, Set<string>> = {};
    for (const ref of references) {
      const set = new Set<string>();
      for (const q of ref.quotes || []) {
        const norm = normalizeVerbatimComparisonText(q.originalText);
        if (norm) set.add(norm);
      }
      map[ref.id] = set;
    }
    return map;
  }, [references]);

  const makeCandidateKey = (refId: string, quoteId: string) => `${refId}::${quoteId}`;

  const visibleResults = useMemo(() => {
    return scanResults.map((group) => ({
      ...group,
      quotes: group.quotes.filter(
        (q) => !dismissedCandidateKeys[makeCandidateKey(group.reference.id, q.id)]
      ),
    }));
  }, [scanResults, dismissedCandidateKeys]);

  const totalVisibleQuotes = useMemo(
    () => visibleResults.reduce((acc, g) => acc + g.quotes.length, 0),
    [visibleResults]
  );

  const selectedPinCount = useMemo(() => {
    let count = 0;
    for (const group of visibleResults) {
      for (const q of group.quotes) {
        if (selectedCandidateKeys[makeCandidateKey(group.reference.id, q.id)]) {
          count += 1;
        }
      }
    }
    return count;
  }, [visibleResults, selectedCandidateKeys]);

  const handleSelectReference = (refId: string) => {
    if (isScanning || refId === selectedRefId) return;
    setSelectedRefId(refId);
    setScanResults([]);
    setHasSearched(false);
    setSelectedCandidateKeys({});
    setDismissedCandidateKeys({});
  };

  const handleRunScan = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanQuery = query.trim();
    if (!cleanQuery) {
      showXeenapsToast('warning', 'Enter what evidence or concept you want to find.');
      return;
    }
    if (!selectedRef) {
      showXeenapsToast('warning', 'Select one attached reference to scan.');
      return;
    }
    if (isScanning) return;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setIsScanning(true);
    setHasSearched(false);
    setScanResults([]);
    setSelectedCandidateKeys({});
    setDismissedCandidateKeys({});
    gameLoader.startLoader(
      `Scanning ${selectedLibItem?.title || 'selected reference'} for verbatim evidence...`
    );

    if (isDemoMode) {
      window.setTimeout(() => {
        if (controller.signal.aborted) return;
        const item = selectedLibItem || DEMO_RESEARCH_LIBRARY_ITEMS[0];
        setScanResults([
          {
            reference: selectedRef,
            item,
            quotes: DEMO_VERBATIM_FINDER_RESULTS,
            contextMode: 'extracted_full',
          },
        ]);
        setHasSearched(true);
        setIsScanning(false);
        gameLoader.markComplete();
      }, 900);
      return;
    }

    try {
      let item: LibraryItem | undefined = libraryById[selectedRef.collectionId];
      if (!item || (!item.extractedJsonId && !item._detailHydrated)) {
        const fetched = await fetchLibraryItemByIdFromSupabase(
          selectedRef.collectionId
        ).catch(() => null);
        if (fetched) {
          item = fetched;
          setResolvedMap((prev) => ({ ...prev, [fetched.id]: fetched }));
        }
      }

      if (!item) {
        gameLoader.cancelLoader();
        showXeenapsToast(
          'error',
          'Selected reference could not be loaded from Library.'
        );
        return;
      }

      const results = await searchVerbatimQuotesAcrossCollections({
        references: [{ reference: selectedRef, item }],
        query: cleanQuery,
        onProgress: (completed, total, currentTitle) => {
          gameLoader.updateStatus(
            `Scanning for verbatim quotes (${completed}/${total}): ${currentTitle}`
          );
        },
        signal: controller.signal,
      });

      setScanResults(results);
      setHasSearched(true);
      setIsScanning(false);
      gameLoader.markComplete();
    } catch (err: any) {
      if (err?.name === 'AbortError' || controller.signal.aborted) {
        gameLoader.cancelLoader();
        showXeenapsToast('info', 'Verbatim search stopped.');
        return;
      }
      gameLoader.cancelLoader();
      showXeenapsToast('error', formatUserSafeAiError(err));
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
      setIsScanning(false);
    }
  };

  const handleStopScan = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setIsScanning(false);
    gameLoader.cancelLoader();
  };

  const handleSelectAllFound = () => {
    const next: Record<string, boolean> = {};
    for (const group of visibleResults) {
      const existingNorms = existingQuoteNormsByRefId[group.reference.id];
      for (const q of group.quotes) {
        const norm = normalizeVerbatimComparisonText(q.quote);
        if (!existingNorms?.has(norm)) {
          next[makeCandidateKey(group.reference.id, q.id)] = true;
        }
      }
    }
    setSelectedCandidateKeys(next);
  };

  const handleClearCandidateSelection = () => {
    setSelectedCandidateKeys({});
  };

  const handleToggleCandidate = (refId: string, quoteId: string) => {
    const key = makeCandidateKey(refId, quoteId);
    setSelectedCandidateKeys((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  const handleDiscardCandidate = (refId: string, quoteId: string) => {
    const key = makeCandidateKey(refId, quoteId);
    setDismissedCandidateKeys((prev) => ({ ...prev, [key]: true }));
    setSelectedCandidateKeys((prev) => {
      if (!prev[key]) return prev;
      const copy = { ...prev };
      delete copy[key];
      return copy;
    });
  };

  const handleCopyQuote = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      showXeenapsToast('success', 'Verbatim quote copied.');
      window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1500);
    } catch {
      showXeenapsToast('error', 'Unable to copy quote.');
    }
  };

  const handleVerifyInViewer = useCallback(
    async (
      rawItem: LibraryItem,
      quote: string,
      pageHint?: number,
      topic?: string
    ) => {
      if (isDemoMode) {
        showXeenapsToast(
          'info',
          `Demo preview: Highlights matching text on Page ${pageHint || 1} inside the document viewer.`
        );
        return;
      }

      let item = rawItem;
      if (!item.fileId && !item._detailHydrated) {
        const fetched = await fetchLibraryItemByIdFromSupabase(item.id).catch(
          () => null
        );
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
        showXeenapsToast(
          'error',
          resolved.errorMessage || 'Document could not be loaded.'
        );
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

  const navigateBackTarget = useCallback(
    (savedRef?: TracerReference) => {
      if (routeState?.returnTo) {
        navigate(routeState.returnTo, {
          state: {
            project,
            ref: savedRef || selectedRef,
            activeTab: 'references',
          },
        });
        return;
      }
      if (fromNotes && selectedRef) {
        navigate(`/research/${id}/references/${selectedRef.id}`, {
          state: {
            project,
            ref: savedRef || selectedRef,
            libraryItem: selectedLibItem,
          },
        });
        return;
      }
      navigate(`/research/${id}`, {
        state: {
          project,
          activeTab: 'references',
        },
      });
    },
    [routeState?.returnTo, fromNotes, selectedRef, selectedLibItem, project, id, navigate]
  );

  const handleConfirmPinSelected = async () => {
    if (selectedPinCount === 0 || isPinning || !selectedRef) return;

    const picked: VerbatimEvidenceQuote[] = [];
    for (const group of visibleResults) {
      if (group.reference.id !== selectedRef.id) continue;
      for (const q of group.quotes) {
        const key = makeCandidateKey(group.reference.id, q.id);
        if (selectedCandidateKeys[key]) {
          picked.push(q);
        }
      }
    }
    if (picked.length === 0) return;

    if (isDemoMode) {
      showXeenapsToast(
        'success',
        `Demo preview: Pinned ${picked.length} verified verbatim quote(s).`
      );
      navigateBackTarget();
      return;
    }

    setIsPinning(true);
    try {
      const nowIso = new Date().toISOString();
      const existingQuotes = selectedRef.quotes || [];
      const existingNorms = new Set(
        existingQuotes
          .map((q) => normalizeVerbatimComparisonText(q.originalText))
          .filter(Boolean)
      );

      const newQuotes: TracerSavedQuote[] = [];
      for (const cand of picked) {
        const norm = normalizeVerbatimComparisonText(cand.quote);
        if (!norm || existingNorms.has(norm)) continue;
        existingNorms.add(norm);
        newQuotes.push({
          id: createSafeResearchId(),
          originalText: cand.quote,
          enhancedText: '',
          lang: 'English',
          pageNumber: cand.pageNumber ?? null,
          verified: true,
          sourceQuery: cand.sourceQuery,
          createdAt: nowIso,
        });
      }

      if (newQuotes.length === 0) {
        showXeenapsToast('info', 'Selected quotes were already saved.');
        return;
      }

      const updatedRef: TracerReference = {
        ...selectedRef,
        quotes: [...newQuotes, ...existingQuotes],
        updatedAt: nowIso,
      };
      const ok = await saveProjectReference(updatedRef);
      if (ok) {
        showXeenapsToast(
          'success',
          `Pinned ${newQuotes.length} verified verbatim quote(s).`
        );
        navigateBackTarget(updatedRef);
      } else {
        showXeenapsToast('error', 'Failed to save pinned quotes.');
      }
    } finally {
      setIsPinning(false);
    }
  };

  if (isLoadingRefs) {
    return <ResearchQuoteFinderSkeleton />;
  }

  return (
    <div className="w-full space-y-5 pb-16">
      <ModuleTourHubModal
        hubId="research"
        isOpen={isTourHubOpen}
        onClose={() => setIsTourHubOpen(false)}
      />

      <FormStickyHeader
        title="Verbatim Evidence Finder"
        subtitle={[
          project?.label || project?.title || 'Research Project',
          'Scan one attached Library reference at a time to extract verified verbatim quotes.',
        ]
          .filter(Boolean)
          .join(' · ')}
        onBack={() => navigateBackTarget()}
        actions={
          <div className="flex flex-wrap items-center justify-end gap-2">
            <TourTriggerButton
              tourId="research-quote-finder-page"
              onClick={() => setIsTourHubOpen(true)}
            />
            <button
              type="button"
              disabled={selectedPinCount === 0 || isPinning}
              onClick={() => void handleConfirmPinSelected()}
              className="inline-flex items-center gap-2 min-h-11 px-5 py-2 rounded-xl bg-primary hover:bg-primary-dark text-white text-sm font-bold transition-colors cursor-pointer disabled:opacity-50 shadow-sm whitespace-nowrap shrink-0"
            >
              {isPinning && <ArrowPathIcon className="w-4 h-4 animate-spin shrink-0" />}
              <span>
                {isPinning ? 'Pinning...' : `Pin Selected (${selectedPinCount})`}
              </span>
            </button>
          </div>
        }
      />

      {references.length === 0 ? (
        <div className="bg-white border border-slate-200/90 rounded-2xl p-10 text-center space-y-3 shadow-sm">
          <h2 className="text-lg font-bold text-primary">
            No Attached References Available
          </h2>
          <p className="text-sm text-slate-500 max-w-md mx-auto">
            Link at least one reference from your Library in the Research References tab before running a verbatim evidence scan.
          </p>
          <button
            type="button"
            onClick={() => navigateBackTarget()}
            className="min-h-11 px-4 py-2 rounded-xl bg-primary hover:bg-primary-dark text-white text-sm font-bold cursor-pointer"
          >
            Back to References
          </button>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Top Full-Width Reference Selector + Query Form */}
          <form onSubmit={handleRunScan} className="space-y-5">
            {/* Single-Reference Dropdown Button Selector */}
            <div
              data-tour="quote-finder-ref-selector"
              ref={refDropdownContainerRef}
              className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 shadow-sm space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-primary">
                    Target Attached Reference
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Select one attached Library paper so verbatim scanning preserves exact page anchors.
                  </p>
                </div>
                <span className="px-2.5 py-1 rounded-md bg-slate-100 text-xs font-semibold text-primary tabular-nums">
                  {references.length} attached{' '}
                  {references.length === 1 ? 'reference' : 'references'}
                </span>
              </div>

              <div className="relative">
                <button
                  type="button"
                  disabled={isScanning}
                  aria-haspopup="listbox"
                  aria-expanded={isRefDropdownOpen}
                  onClick={() => setIsRefDropdownOpen((prev) => !prev)}
                  className={`w-full min-h-12 px-4 py-2.5 rounded-xl border text-left flex items-center justify-between gap-3 transition-all cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
                    isRefDropdownOpen
                      ? 'bg-white border-primary ring-2 ring-primary/10'
                      : 'bg-slate-50/70 border-slate-200 hover:bg-white hover:border-slate-300'
                  }`}
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <p className="text-sm font-bold text-primary truncate">
                      {selectedLibItem?.title ||
                        (selectedRef && missingLibraryIds[selectedRef.collectionId]
                          ? 'Removed from Library'
                          : selectedRef
                            ? 'Loading library reference...'
                            : 'Select attached library reference...')}
                    </p>
                    {selectedRef && (
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                        <span className="truncate max-w-xs sm:max-w-md">
                          {(selectedLibItem?.authors || []).join(', ') || 'Unknown Author'}
                        </span>
                        {selectedLibItem?.year && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">{selectedLibItem.year}</span>
                          </>
                        )}
                        <span aria-hidden="true">·</span>
                        <span
                          className={
                            selectedLibItem?.extractedJsonId
                              ? 'text-emerald-700 font-medium'
                              : 'text-slate-500'
                          }
                        >
                          {selectedLibItem?.extractedJsonId
                            ? 'Full Text Ready'
                            : 'Abstract / Metadata'}
                        </span>
                        {(selectedRef.quotes?.length || 0) > 0 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums">
                              {selectedRef.quotes.length} saved
                            </span>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                  <ChevronDownIcon
                    className={`w-4 h-4 text-slate-400 shrink-0 transition-transform duration-150 ${
                      isRefDropdownOpen ? 'rotate-180 text-primary' : ''
                    }`}
                  />
                </button>

                {isRefDropdownOpen && !isScanning && (
                  <div
                    role="listbox"
                    aria-label="Attached library references"
                    className="absolute left-0 right-0 top-full mt-1.5 z-40 bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden"
                  >
                    <div className={`max-h-72 overflow-y-auto divide-y divide-slate-100 py-1 ${UI_TOKENS.dropdown.scrollFit}`}>
                      {references.map((ref) => {
                        const lib = libraryById[ref.collectionId];
                        const isSelected = selectedRefId === ref.id;
                        const savedCount = ref.quotes?.length || 0;

                        return (
                          <button
                            key={ref.id}
                            type="button"
                            role="option"
                            aria-selected={isSelected}
                            onClick={() => {
                              handleSelectReference(ref.id);
                              setIsRefDropdownOpen(false);
                            }}
                            className={`w-full px-4 py-3 text-left flex items-start justify-between gap-3 transition-colors cursor-pointer ${
                              isSelected
                                ? 'bg-sky-50/80 text-primary'
                                : 'hover:bg-slate-50 text-slate-700'
                            }`}
                          >
                            <div className="min-w-0 flex-1 space-y-0.5">
                              <p className="text-sm font-bold text-primary leading-snug line-clamp-2">
                                {lib?.title ||
                                  (missingLibraryIds[ref.collectionId]
                                    ? 'Removed from Library'
                                    : 'Loading library item...')}
                              </p>
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                                <span className="truncate max-w-xs sm:max-w-md">
                                  {(lib?.authors || []).join(', ') || 'Unknown Author'}
                                </span>
                                {lib?.year && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span className="font-mono tabular-nums">{lib.year}</span>
                                  </>
                                )}
                                <span aria-hidden="true">·</span>
                                <span
                                  className={
                                    lib?.extractedJsonId
                                      ? 'text-emerald-700 font-medium'
                                      : 'text-slate-500'
                                  }
                                >
                                  {lib?.extractedJsonId
                                    ? 'Full Text Ready'
                                    : 'Abstract / Metadata'}
                                </span>
                                {savedCount > 0 && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span className="tabular-nums">{savedCount} saved</span>
                                  </>
                                )}
                              </div>
                            </div>
                            {isSelected && (
                              <CheckIcon className="w-4 h-4 text-primary shrink-0 mt-1" />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Evidence Request Prompt */}
            <div
              data-tour="quote-finder-prompt"
              className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 shadow-sm space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor="research-verbatim-query"
                  className="text-base font-bold text-primary"
                >
                  Evidence Request / Search Prompt
                </label>
                {selectedLibItem && (
                  <span className="text-xs text-slate-500 truncate max-w-xl">
                    Scanning: <span className="font-semibold text-primary">{selectedLibItem.title}</span>
                  </span>
                )}
              </div>

              <div className="flex flex-col md:flex-row gap-3 items-stretch md:items-end">
                <div className="flex-1 min-w-0">
                  <FormTextarea
                    id="research-verbatim-query"
                    rows={3}
                    value={query}
                    disabled={isScanning}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Describe the finding, definition, statistical result, limitation, or mechanism to extract word-for-word..."
                  />
                </div>
                <div className="flex items-center justify-end gap-2 shrink-0">
                  {isScanning ? (
                    <button
                      type="button"
                      onClick={handleStopScan}
                      className="min-h-11 px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-bold cursor-pointer whitespace-nowrap"
                    >
                      Stop Scan
                    </button>
                  ) : (
                    <button
                      type="submit"
                      disabled={!query.trim() || !selectedRef}
                      className="inline-flex items-center justify-center gap-2 min-h-11 px-5 py-2.5 rounded-xl bg-primary hover:bg-primary-dark text-white text-sm font-bold cursor-pointer disabled:opacity-50 whitespace-nowrap shadow-sm"
                    >
                      <MagnifyingGlassIcon className="w-4 h-4 shrink-0" />
                      <span>Find Verbatim Quotes</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          </form>

          {/* Scan Results */}
          {hasSearched && !isScanning && (
            <div data-tour="quote-finder-results" className="space-y-4">
              <div className="bg-white border border-slate-200/90 rounded-2xl px-4 sm:px-5 py-3.5 shadow-sm flex flex-wrap items-center justify-between gap-3">
                <span className="text-sm font-bold text-primary tabular-nums">
                  Found {totalVisibleQuotes} verified verbatim{' '}
                  {totalVisibleQuotes === 1 ? 'quote' : 'quotes'}
                </span>
                {totalVisibleQuotes > 0 && (
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={handleSelectAllFound}
                      className="text-sm font-semibold text-primary hover:underline cursor-pointer"
                    >
                      Select All Found
                    </button>
                    <span aria-hidden="true" className="text-slate-300">|</span>
                    <button
                      type="button"
                      onClick={handleClearCandidateSelection}
                      className="text-sm font-semibold text-slate-500 hover:underline cursor-pointer"
                    >
                      Clear Selection
                    </button>
                  </div>
                )}
              </div>

              {totalVisibleQuotes === 0 ? (
                <div className="py-12 px-4 text-center border border-slate-200 rounded-2xl bg-white space-y-2 shadow-sm">
                  <p className="text-base font-bold text-primary">
                    No matching verbatim passages remained
                  </p>
                  <p className="text-sm text-slate-500 max-w-lg mx-auto">
                    Try broadening your evidence prompt or verify that full text has been extracted for the selected reference.
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  {visibleResults.map((group) => {
                    if (group.quotes.length === 0 && !group.error) return null;
                    const existingNorms = existingQuoteNormsByRefId[group.reference.id];
                    const canVerifyViewer = Boolean(
                      group.item &&
                        (isDemoMode || isItemViewerSupported(group.item))
                    );

                    return (
                      <div
                        key={group.reference.id}
                        className="border border-slate-200/90 rounded-2xl overflow-hidden bg-white shadow-sm"
                      >
                        <div className="px-4 sm:px-5 py-3.5 bg-slate-50/80 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-bold text-primary truncate">
                              {group.item.title}
                            </p>
                            <p className="text-xs text-slate-500 mt-0.5">
                              {(group.item.authors || []).join(', ') || 'Unknown Author'}
                              {group.item.year ? ` (${group.item.year})` : ''} ·{' '}
                              {group.contextMode === 'extracted_full'
                                ? 'Full Document Text'
                                : 'Metadata / Abstract'}
                            </p>
                          </div>
                          <span className="px-2.5 py-1 rounded-md bg-white border border-slate-200 text-xs font-semibold text-primary shrink-0 tabular-nums">
                            {group.quotes.length} found
                          </span>
                        </div>

                        {group.error && (
                          <div className="px-4 sm:px-5 py-3 bg-rose-50 text-sm text-rose-700">
                            {group.error}
                          </div>
                        )}

                        <div className="divide-y divide-slate-100">
                          {group.quotes.map((q) => {
                            const key = makeCandidateKey(group.reference.id, q.id);
                            const isChecked = Boolean(selectedCandidateKeys[key]);
                            const alreadySaved = Boolean(
                              existingNorms?.has(normalizeVerbatimComparisonText(q.quote))
                            );

                            return (
                              <div
                                key={q.id}
                                className={`p-4 sm:p-5 space-y-3 transition-colors ${
                                  isChecked ? 'bg-sky-50/50' : 'bg-white'
                                }`}
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <label className="inline-flex items-center gap-2.5 cursor-pointer">
                                    <input
                                      type="checkbox"
                                      checked={isChecked}
                                      disabled={alreadySaved}
                                      onChange={() =>
                                        handleToggleCandidate(group.reference.id, q.id)
                                      }
                                      className="w-4 h-4 rounded border-slate-300 text-primary accent-primary cursor-pointer"
                                    />
                                    <span className="text-sm font-bold text-primary">
                                      {alreadySaved
                                        ? 'Already in Saved Quotes'
                                        : 'Pin Quote'}
                                    </span>
                                  </label>

                                  <div className="flex flex-wrap items-center gap-1.5">
                                    {typeof q.pageNumber === 'number' && q.pageNumber > 0 && (
                                      <span className="px-2.5 py-0.5 rounded-md bg-sky-50 border border-sky-200 text-primary text-xs font-semibold tabular-nums">
                                        Page {q.pageNumber}
                                      </span>
                                    )}
                                    <span className="px-2.5 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-semibold">
                                      Verified Verbatim
                                    </span>
                                  </div>
                                </div>

                                <blockquote className="text-base text-slate-800 italic leading-relaxed border-l-2 border-primary pl-4 py-0.5">
                                  &ldquo;{q.quote}&rdquo;
                                </blockquote>

                                {q.relevanceReason && (
                                  <p className="text-sm text-slate-600 leading-relaxed">
                                    {q.relevanceReason}
                                  </p>
                                )}

                                <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                                  {canVerifyViewer && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void handleVerifyInViewer(
                                          group.item,
                                          q.quote,
                                          q.pageNumber ?? undefined,
                                          group.item.title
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
                                    onClick={() => void handleCopyQuote(key, q.quote)}
                                    className="inline-flex items-center gap-1.5 min-h-10 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-primary text-sm font-semibold cursor-pointer"
                                  >
                                    {copiedKey === key ? (
                                      <CheckIcon className="w-4 h-4 text-emerald-600 shrink-0" />
                                    ) : (
                                      <DocumentDuplicateIcon className="w-4 h-4 shrink-0" />
                                    )}
                                    <span>{copiedKey === key ? 'Copied' : 'Copy'}</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleDiscardCandidate(group.reference.id, q.id)
                                    }
                                    className="min-h-10 px-3 py-1.5 rounded-xl border border-rose-200 bg-white hover:bg-rose-50 text-rose-600 text-sm font-semibold cursor-pointer"
                                  >
                                    Discard
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {totalVisibleQuotes > 0 && (
                <div className="bg-white border border-slate-200/90 rounded-2xl px-4 sm:px-5 py-3.5 shadow-sm flex flex-wrap items-center justify-between gap-3">
                  <span className="text-xs font-medium text-slate-600 tabular-nums">
                    {selectedPinCount} selected to pin (unselected results are discarded)
                  </span>
                  <button
                    type="button"
                    disabled={selectedPinCount === 0 || isPinning}
                    onClick={() => void handleConfirmPinSelected()}
                    className="inline-flex items-center gap-2 min-h-11 px-5 py-2 rounded-xl bg-primary hover:bg-primary-dark text-white text-sm font-bold cursor-pointer disabled:opacity-50 shadow-sm"
                  >
                    {isPinning && <ArrowPathIcon className="w-4 h-4 animate-spin shrink-0" />}
                    <span>
                      {isPinning ? 'Pinning...' : `Pin Selected (${selectedPinCount})`}
                    </span>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      <FullscreenGameLoader
        isOpen={gameLoader.isLoaderOpen}
        isProcessComplete={gameLoader.isProcessComplete}
        mode="quote-finder"
        statusMessage={gameLoader.statusMessage}
        completeTitle="Verbatim Scan Complete!"
        completeMessage="Verified verbatim quotes are ready to review. Keep playing or close to inspect your results."
        onGameChange={gameLoader.setPreferredGame}
        onCancel={handleStopScan}
        onClose={gameLoader.closeLoader}
      />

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

export default ResearchQuoteFinderPage;
