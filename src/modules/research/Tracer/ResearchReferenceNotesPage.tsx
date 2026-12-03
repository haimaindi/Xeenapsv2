import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
// @ts-ignore
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import Swal from 'sweetalert2';
import {
  AcademicCapIcon,
  ArrowPathIcon,
  BookOpenIcon,
  CheckIcon,
  DocumentDuplicateIcon,
  EyeIcon,
  MagnifyingGlassIcon,
  SparklesIcon,
  TrashIcon,
} from '@heroicons/react/24/outline';
import {
  LibraryItem,
  TracerProject,
  TracerReference,
  TracerSavedQuote,
} from '@logic/types';
import { fetchLibraryItemByIdFromSupabase } from '@logic/services/LibrarySupabaseService';
import {
  ensureStorageNodesHydrated,
  resolveDocumentSourceForViewer,
} from '@logic/services/s3StorageService';
import {
  createSafeResearchId,
  fetchProjectReferences,
  fetchTracerProjectById,
  saveProjectReference,
} from '@logic/services/TracerService';
import {
  confirmDiscardUnsavedChanges,
  showXeenapsDeleteConfirm,
  showXeenapsToast,
  XEENAPS_SWAL_CONFIG,
} from '@logic/utils';
import { isItemViewerSupported, ViewerKind } from '@logic/utils/viewerSourceUtils';
import { PARAPHRASE_STYLE_OPTIONS } from '@logic/services/quoteParaphraseService';
import { useGuidedTour } from '@logic/context/GuidedTourContext';
import { useRouteTourStarter } from '@logic/hooks/useRouteTourStarter';
import { CitationModal } from '@modules/library/components/CitationModal';
import {
  FormAutoTextarea,
  FormField,
  FormInput,
  FormStickyHeader,
  FormTextarea,
} from '@ui/components/common/FormComponents';
import { DocumentViewerLoader } from '@ui/components/common/loaders';
import ModuleTourHubModal from '@ui/components/common/ModuleTourHubModal';
import TourTriggerButton from '@ui/components/common/TourTriggerButton';
import { ResearchReferenceNotesSkeleton } from './components/ResearchPageSkeletons';
import { QuoteParaphraseModal } from './components/QuoteParaphraseModal';
import {
  DEMO_RESEARCH_LIBRARY_ITEMS,
  DEMO_RESEARCH_PRIMARY,
  DEMO_RESEARCH_REFERENCES,
  isDemoResearchId,
} from './researchDemoFixtures';
import { RESEARCH_REF_NOTES_TOUR_IDS } from './useResearchTourDemo';

const UnifiedDocumentViewer = React.lazy(
  () => import('@modules/viewer/UnifiedDocumentViewer')
);

interface ReferenceNotesRouteState {
  project?: TracerProject;
  ref?: TracerReference;
  libraryItem?: LibraryItem;
}

interface ResearchReferenceNotesPageProps {
  libraryItems?: LibraryItem[];
}

const getStyleLabel = (styleId?: string): string | null => {
  if (!styleId) return null;
  const found = PARAPHRASE_STYLE_OPTIONS.find((s) => s.id === styleId);
  return found ? found.label : styleId;
};

export const ResearchReferenceNotesPage: React.FC<
  ResearchReferenceNotesPageProps
> = ({ libraryItems = [] }) => {
  const { id, refId } = useParams<{ id?: string; refId?: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const routeState = (location.state as ReferenceNotesRouteState | null) || null;

  const { isActive: isTourOpen, activeTourId, reopenHubRequest, clearReopenHubRequest } =
    useGuidedTour();
  useRouteTourStarter(RESEARCH_REF_NOTES_TOUR_IDS);

  const isTourDemo = Boolean(
    isTourOpen &&
      activeTourId &&
      RESEARCH_REF_NOTES_TOUR_IDS.includes(activeTourId)
  );
  const isDemoMode = isDemoResearchId(id) || isTourDemo;

  const [isTourHubOpen, setIsTourHubOpen] = useState(false);

  const [project, setProject] = useState<TracerProject | null>(() => {
    if (isDemoResearchId(id)) return DEMO_RESEARCH_PRIMARY;
    if (routeState?.project && routeState.project.id === id) return routeState.project;
    return null;
  });

  const [activeRef, setActiveRef] = useState<TracerReference | null>(() => {
    if (isDemoResearchId(id)) {
      return (
        DEMO_RESEARCH_REFERENCES.find((r) => r.id === refId) ||
        DEMO_RESEARCH_REFERENCES[0]
      );
    }
    if (routeState?.ref && routeState.ref.id === refId) return routeState.ref;
    return null;
  });

  const [resolvedLibraryItem, setResolvedLibraryItem] =
    useState<LibraryItem | null>(() => {
      if (routeState?.libraryItem) return routeState.libraryItem;
      return null;
    });

  const [isLoading, setIsLoading] = useState<boolean>(() => {
    if (isDemoResearchId(id)) return false;
    return !(routeState?.ref && routeState.ref.id === refId);
  });
  const [notFound, setNotFound] = useState<boolean>(false);

  const [draftNote, setDraftNote] = useState<string>(activeRef?.note || '');
  const [draftQuotes, setDraftQuotes] = useState<TracerSavedQuote[]>(
    activeRef?.quotes || []
  );
  const [baselineNote, setBaselineNote] = useState<string>(activeRef?.note || '');
  const [baselineQuotes, setBaselineQuotes] = useState<TracerSavedQuote[]>(
    activeRef?.quotes || []
  );

  const [newQuoteOriginal, setNewQuoteOriginal] = useState('');
  const [newQuoteEnhanced, setNewQuoteEnhanced] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const [paraphraseTarget, setParaphraseTarget] =
    useState<TracerSavedQuote | null>(null);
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

  const bypassDirtyGuardRef = useRef(false);
  const popRevertStateRef = useRef<{ ignoreNext: boolean; timer: number | null }>({
    ignoreNext: false,
    timer: null,
  });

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

  // Hydrate project & reference if needed
  useEffect(() => {
    if (!id || !refId) {
      setNotFound(true);
      setIsLoading(false);
      return;
    }

    if (isDemoResearchId(id)) {
      const demoMatch =
        DEMO_RESEARCH_REFERENCES.find((r) => r.id === refId) ||
        DEMO_RESEARCH_REFERENCES[0];
      setProject(DEMO_RESEARCH_PRIMARY);
      setActiveRef(demoMatch);
      setDraftNote(demoMatch.note || '');
      setBaselineNote(demoMatch.note || '');
      setDraftQuotes(demoMatch.quotes || []);
      setBaselineQuotes(demoMatch.quotes || []);
      const demoLib =
        DEMO_RESEARCH_LIBRARY_ITEMS.find((l) => l.id === demoMatch.collectionId) ||
        DEMO_RESEARCH_LIBRARY_ITEMS[0];
      setResolvedLibraryItem(demoLib || null);
      setNotFound(false);
      setIsLoading(false);
      return;
    }

    let cancelled = false;
    const hasSeed = routeState?.ref && routeState.ref.id === refId;
    if (!hasSeed) setIsLoading(true);
    setNotFound(false);

    void Promise.all([
      project ? Promise.resolve(project) : fetchTracerProjectById(id),
      fetchProjectReferences(id),
    ]).then(([projRes, refsRes]) => {
      if (cancelled) return;
      if (projRes) setProject(projRes);
      const matched = refsRes.find((r) => r.id === refId);
      if (!matched) {
        if (!hasSeed) {
          setNotFound(true);
          setIsLoading(false);
        }
        return;
      }
      setActiveRef(matched);
      setDraftNote(matched.note || '');
      setBaselineNote(matched.note || '');
      setDraftQuotes(matched.quotes || []);
      setBaselineQuotes(matched.quotes || []);
      setIsLoading(false);
    });

    return () => {
      cancelled = true;
    };
  }, [id, refId]);

  const effectiveLibraryItem = useMemo<LibraryItem | undefined>(() => {
    if (!activeRef) return undefined;
    if (resolvedLibraryItem && resolvedLibraryItem.id === activeRef.collectionId) {
      return resolvedLibraryItem;
    }
    const demoLib = DEMO_RESEARCH_LIBRARY_ITEMS.find(
      (item) => item.id === activeRef.collectionId
    );
    if (demoLib) return demoLib;
    return libraryItems.find((item) => item.id === activeRef.collectionId);
  }, [activeRef, resolvedLibraryItem, libraryItems]);

  // Fetch missing library metadata if not yet available
  useEffect(() => {
    if (!activeRef?.collectionId || effectiveLibraryItem || isDemoMode) return;
    let cancelled = false;
    void fetchLibraryItemByIdFromSupabase(activeRef.collectionId).then((fetched) => {
      if (!cancelled && fetched) {
        setResolvedLibraryItem(fetched);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [activeRef?.collectionId, effectiveLibraryItem, isDemoMode]);

  const isDirty = useMemo(() => {
    if (!activeRef || isLoading || notFound) return false;
    if (draftNote.trim() !== String(baselineNote || '').trim()) return true;
    if (newQuoteOriginal.trim() || newQuoteEnhanced.trim()) return true;
    if (draftQuotes.length !== baselineQuotes.length) return true;
    return JSON.stringify(draftQuotes) !== JSON.stringify(baselineQuotes);
  }, [
    activeRef,
    isLoading,
    notFound,
    draftNote,
    baselineNote,
    newQuoteOriginal,
    newQuoteEnhanced,
    draftQuotes,
    baselineQuotes,
  ]);

  const isDirtyRef = useRef(false);
  isDirtyRef.current = isDirty;

  const handleSave = useCallback(async (): Promise<boolean> => {
    if (!activeRef || isSaving) return false;
    const nowIso = new Date().toISOString();

    if (isDemoMode) {
      const updatedDemo: TracerReference = {
        ...activeRef,
        note: draftNote.trim(),
        quotes: draftQuotes,
        updatedAt: nowIso,
      };
      setActiveRef(updatedDemo);
      setBaselineNote(updatedDemo.note);
      setBaselineQuotes(updatedDemo.quotes || []);
      isDirtyRef.current = false;
      (window as any).xeenapsIsDirty = false;
      showXeenapsToast('success', 'Demo reference notes updated (offline preview).');
      return true;
    }

    const updated: TracerReference = {
      ...activeRef,
      note: draftNote.trim(),
      quotes: draftQuotes,
      updatedAt: nowIso,
    };

    setIsSaving(true);
    try {
      const ok = await saveProjectReference(updated);
      if (!ok) {
        showXeenapsToast('error', 'Failed to update reference notes.');
        return false;
      }
      setActiveRef(updated);
      setBaselineNote(updated.note);
      setBaselineQuotes(updated.quotes || []);
      isDirtyRef.current = false;
      (window as any).xeenapsIsDirty = false;
      showXeenapsToast('success', 'Reference notes updated.');
      return true;
    } finally {
      setIsSaving(false);
    }
  }, [activeRef, isSaving, isDemoMode, draftNote, draftQuotes]);

  const confirmLeaveIfDirty = useCallback(async (): Promise<boolean> => {
    if (bypassDirtyGuardRef.current) {
      bypassDirtyGuardRef.current = false;
      return true;
    }
    if (!isDirtyRef.current) return true;

    const res = await Swal.fire({
      ...XEENAPS_SWAL_CONFIG,
      icon: 'question',
      title: 'Unsaved Reference Notes',
      text: 'You have unsaved notes or quote edits for this reference. Save before leaving?',
      showCancelButton: true,
      showDenyButton: true,
      confirmButtonText: 'Save & Continue',
      denyButtonText: 'Discard Changes',
      cancelButtonText: 'Cancel',
    });

    if (res.isConfirmed) {
      return await handleSave();
    }
    if (res.isDenied) {
      isDirtyRef.current = false;
      (window as any).xeenapsIsDirty = false;
      return true;
    }
    return false;
  }, [handleSave]);

  useEffect(() => {
    (window as any).xeenapsIsDirty = isDirty;
    (window as any).xeenapsConfirmLeaveIfDirty = isDirty ? confirmLeaveIfDirty : null;

    if (!isDirty) {
      return () => {
        (window as any).xeenapsIsDirty = false;
        (window as any).xeenapsConfirmLeaveIfDirty = null;
      };
    }

    const lockedIdx: number | null =
      typeof window.history.state?.idx === 'number' ? window.history.state.idx : null;
    const lockedHref = window.location.href;
    const lockedHistoryState = window.history.state;

    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
      return '';
    };

    const handlePopStateCapture = (e: PopStateEvent) => {
      if (popRevertStateRef.current.ignoreNext) {
        popRevertStateRef.current.ignoreNext = false;
        if (popRevertStateRef.current.timer !== null) {
          window.clearTimeout(popRevertStateRef.current.timer);
          popRevertStateRef.current.timer = null;
        }
        e.stopImmediatePropagation();
        return;
      }

      if (!(window as any).xeenapsIsDirty) return;
      e.stopImmediatePropagation();

      const nextIdx: number | null =
        typeof window.history.state?.idx === 'number' ? window.history.state.idx : null;
      const targetHref = window.location.href;
      const delta = lockedIdx !== null && nextIdx !== null ? nextIdx - lockedIdx : 0;

      if (delta !== 0) {
        popRevertStateRef.current.ignoreNext = true;
        if (popRevertStateRef.current.timer !== null) {
          window.clearTimeout(popRevertStateRef.current.timer);
        }
        popRevertStateRef.current.timer = window.setTimeout(() => {
          popRevertStateRef.current.ignoreNext = false;
          popRevertStateRef.current.timer = null;
        }, 500);
        window.history.go(-delta);
      } else if (window.location.href !== lockedHref) {
        window.history.replaceState(lockedHistoryState, '', lockedHref);
      }

      void confirmLeaveIfDirty().then((ok) => {
        if (!ok) return;
        (window as any).xeenapsIsDirty = false;
        if (delta !== 0) {
          window.history.go(delta);
        } else if (targetHref !== lockedHref) {
          const hashIdx = targetHref.indexOf('#');
          const nextRoute = hashIdx >= 0 ? targetHref.slice(hashIdx + 1) : '/';
          navigate(nextRoute || '/');
        }
      });
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    window.addEventListener('popstate', handlePopStateCapture, true);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      window.removeEventListener('popstate', handlePopStateCapture, true);
      if (popRevertStateRef.current.timer !== null) {
        window.clearTimeout(popRevertStateRef.current.timer);
        popRevertStateRef.current.timer = null;
      }
      (window as any).xeenapsIsDirty = false;
      (window as any).xeenapsConfirmLeaveIfDirty = null;
    };
  }, [isDirty, confirmLeaveIfDirty, navigate]);

  const handleBack = async () => {
    const ok = await confirmLeaveIfDirty();
    if (!ok) return;
    bypassDirtyGuardRef.current = true;
    navigate(`/research/${id}`, {
      state: { project, activeTab: 'references' },
    });
  };

  const handleOpenQuoteFinder = async () => {
    if (!activeRef) return;
    const ok = await confirmLeaveIfDirty();
    if (!ok) return;
    bypassDirtyGuardRef.current = true;
    navigate(`/research/${id}/quotes/find?refId=${activeRef.id}&from=notes`, {
      state: {
        project,
        selectedRefId: activeRef.id,
        returnTo: location.pathname,
      },
    });
  };

  const handleOpenInLibrary = async () => {
    if (!activeRef) return;
    const ok = await confirmLeaveIfDirty();
    if (!ok) return;
    bypassDirtyGuardRef.current = true;
    navigate('/library', {
      state: {
        openItemId: activeRef.collectionId,
        returnToTracerProject: id,
        returnToRef: activeRef.id,
      },
    });
  };

  const handleAddQuoteToDraft = () => {
    const orig = newQuoteOriginal.trim();
    if (!orig) return;
    const nextQuote: TracerSavedQuote = {
      id: createSafeResearchId(),
      originalText: orig,
      enhancedText: newQuoteEnhanced.trim(),
      lang: 'English',
      createdAt: new Date().toISOString(),
    };
    setDraftQuotes((prev) => [nextQuote, ...prev]);
    setNewQuoteOriginal('');
    setNewQuoteEnhanced('');
    showXeenapsToast('success', 'Quote added to list. Click Save Notes to persist.');
  };

  const handleSaveParaphrase = async (updatedQuote: TracerSavedQuote) => {
    if (!activeRef) return;
    const nextQuotes = draftQuotes.map((q) =>
      q.id === updatedQuote.id ? updatedQuote : q
    );
    setDraftQuotes(nextQuotes);
    setParaphraseTarget(null);

    if (isDemoMode) {
      setBaselineQuotes(nextQuotes);
      showXeenapsToast('success', 'Demo paraphrase updated (offline preview).');
      return;
    }

    const updatedRef: TracerReference = {
      ...activeRef,
      note: draftNote.trim(),
      quotes: nextQuotes,
      updatedAt: new Date().toISOString(),
    };
    const ok = await saveProjectReference(updatedRef);
    if (ok) {
      setActiveRef(updatedRef);
      setBaselineNote(updatedRef.note);
      setBaselineQuotes(nextQuotes);
      showXeenapsToast('success', 'Paraphrase saved to quote.');
    } else {
      showXeenapsToast('error', 'Failed to save paraphrase.');
    }
  };

  const handleRemoveSavedQuote = async (quoteId: string) => {
    if (!activeRef) return;
    const confirmed = await showXeenapsDeleteConfirm(1);
    if (!confirmed) return;

    const nextQuotes = draftQuotes.filter((q) => q.id !== quoteId);
    setDraftQuotes(nextQuotes);
    showXeenapsToast('success', 'Quote removed from draft.');
  };

  const handleCopy = async (key: string, text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      showXeenapsToast('success', `${label} copied to clipboard.`);
      window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1500);
    } catch {
      showXeenapsToast('error', 'Unable to copy text.');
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
          `Demo preview: Verifies Page ${pageHint || 1} directly inside the PDF viewer with highlighted text.`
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
          setResolvedLibraryItem(fetched);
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

  if (isLoading) {
    return <ResearchReferenceNotesSkeleton />;
  }

  if (notFound || !activeRef) {
    return (
      <div className="w-full py-6 space-y-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-3">
          <h2 className="text-lg font-bold text-primary">Reference Not Found</h2>
          <p className="text-sm text-slate-500">
            The requested reference note record could not be found in this research project.
          </p>
          <button
            type="button"
            onClick={() => navigate(`/research/${id || ''}`)}
            className="min-h-11 px-4 py-2 rounded-xl bg-primary hover:bg-primary-dark text-white text-sm font-bold cursor-pointer"
          >
            Back to Research
          </button>
        </div>
      </div>
    );
  }

  const authorsText =
    effectiveLibraryItem?.authors && effectiveLibraryItem.authors.length > 0
      ? effectiveLibraryItem.authors.join(', ')
      : 'Unknown Author';

  const canVerifyViewer = Boolean(
    effectiveLibraryItem && (isDemoMode || isItemViewerSupported(effectiveLibraryItem))
  );

  return (
    <div className="w-full space-y-5 pb-16">
      <ModuleTourHubModal
        hubId="research"
        isOpen={isTourHubOpen}
        onClose={() => setIsTourHubOpen(false)}
      />

      <FormStickyHeader
        title={effectiveLibraryItem?.title || 'Reference Notes & Quotes'}
        subtitle={[
          project?.label || project?.title || 'Research Project',
          authorsText,
          effectiveLibraryItem?.year,
          `${draftQuotes.length} saved ${draftQuotes.length === 1 ? 'quote' : 'quotes'}`,
        ]
          .filter(Boolean)
          .join(' · ')}
        onBack={() => void handleBack()}
        actions={
          <div className="flex flex-wrap items-center justify-end gap-2">
            {isDirty && (
              <span className="px-2.5 py-1 rounded-md bg-amber-50 border border-amber-200 text-amber-800 text-xs font-semibold">
                Unsaved Changes
              </span>
            )}
            <TourTriggerButton
              tourId="research-ref-notes-page"
              onClick={() => setIsTourHubOpen(true)}
            />
            <button
              type="button"
              onClick={() => void handleOpenInLibrary()}
              className="inline-flex items-center gap-1.5 min-h-11 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:border-primary text-primary text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <BookOpenIcon className="w-4 h-4 shrink-0" />
              <span>Open in Library</span>
            </button>
            <button
              type="button"
              onClick={() => void handleOpenQuoteFinder()}
              data-tour="ref-notes-finder-btn"
              className="inline-flex items-center gap-1.5 min-h-11 px-3.5 py-2 rounded-xl border border-primary/30 bg-sky-50 hover:bg-sky-100 text-primary text-sm font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <MagnifyingGlassIcon className="w-4 h-4 shrink-0" />
              <span>Find Verbatim Quotes</span>
            </button>
            <button
              type="button"
              disabled={isSaving}
              onClick={() => void handleSave()}
              className="inline-flex items-center gap-2 min-h-11 px-5 py-2 rounded-xl bg-primary hover:bg-primary-dark text-white text-sm font-bold transition-colors cursor-pointer disabled:opacity-50 shadow-sm whitespace-nowrap shrink-0"
            >
              {isSaving && <ArrowPathIcon className="w-4 h-4 animate-spin shrink-0" />}
              <span>{isSaving ? 'Saving...' : 'Save Notes'}</span>
            </button>
          </div>
        }
      />

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Left Column: Reference Metadata, Relevance Note & Manual Quote Composer */}
        <div className="xl:col-span-5 space-y-5 min-w-0">
          {/* Reference Summary Card */}
          <div
            data-tour="ref-notes-summary"
            className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 shadow-sm space-y-3"
          >
            <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 pb-3">
              <div className="min-w-0 space-y-1">
                <h3 className="text-lg font-bold text-primary leading-snug">
                  Reference Overview
                </h3>
                <p className="text-xs text-slate-500">
                  {authorsText}
                  {effectiveLibraryItem?.year ? ` · ${effectiveLibraryItem.year}` : ''}
                  {effectiveLibraryItem?.publisher
                    ? ` · ${effectiveLibraryItem.publisher}`
                    : ''}
                </p>
              </div>

              {effectiveLibraryItem && (
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setCitationState({ item: effectiveLibraryItem })}
                    className="inline-flex items-center gap-1.5 min-h-10 px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:border-primary text-primary text-sm font-semibold cursor-pointer"
                  >
                    <AcademicCapIcon className="w-4 h-4 shrink-0" />
                    <span>Cite</span>
                  </button>
                  {canVerifyViewer && (
                    <button
                      type="button"
                      onClick={() =>
                        void handleVerifyInViewer(
                          effectiveLibraryItem,
                          '',
                          1,
                          effectiveLibraryItem.title
                        )
                      }
                      className="inline-flex items-center gap-1.5 min-h-10 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-primary text-sm font-semibold cursor-pointer"
                    >
                      <EyeIcon className="w-4 h-4 shrink-0" />
                      <span>Open Document</span>
                    </button>
                  )}
                </div>
              )}
            </div>

            {effectiveLibraryItem?.abstract && (
              <p className="text-sm text-slate-600 leading-relaxed">
                {effectiveLibraryItem.abstract}
              </p>
            )}
          </div>

          {/* Project Relevance Note */}
          <div
            data-tour="ref-notes-relevance"
            className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 shadow-sm space-y-3"
          >
            <FormField label="Project Relevance Note">
              <FormAutoTextarea
                value={draftNote}
                onChange={setDraftNote}
                placeholder="How does this paper support your methodology, gap, or discussion..."
                disabled={isSaving}
              />
            </FormField>
          </div>

          {/* Add Quote Manually */}
          <div
            data-tour="ref-notes-manual-composer"
            className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 shadow-sm space-y-4"
          >
            <div className="border-b border-slate-100 pb-3">
              <h3 className="text-lg font-bold text-primary">
                Add Quote Manually
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Paste any verbatim passage manually or attach a quick paraphrase note.
              </p>
            </div>

            <FormField label="Verbatim Excerpt">
              <FormTextarea
                rows={3}
                value={newQuoteOriginal}
                onChange={(e) => setNewQuoteOriginal(e.target.value)}
                placeholder="Paste verbatim excerpt word-for-word..."
                disabled={isSaving}
              />
            </FormField>

            <FormField label="Paraphrase or Synthesis Note (Optional)">
              <FormInput
                type="text"
                value={newQuoteEnhanced}
                onChange={(e) => setNewQuoteEnhanced(e.target.value)}
                placeholder="e.g. Useful for Introduction Section 1.2 framing"
                disabled={isSaving}
              />
            </FormField>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleAddQuoteToDraft}
                disabled={!newQuoteOriginal.trim() || isSaving}
                className="min-h-11 px-4 py-2 rounded-xl border border-slate-200 bg-white hover:border-primary text-primary text-sm font-bold cursor-pointer disabled:opacity-50"
              >
                Add Quote to List
              </button>
            </div>
          </div>
        </div>

        {/* Right Column: Full-Width Saved Quotes Collection */}
        <div
          data-tour="ref-notes-quotes-list"
          className="xl:col-span-7 bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 shadow-sm space-y-4 min-w-0"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
            <div>
              <h3 className="text-lg font-bold text-primary">
                Saved Verbatim Quotes ({draftQuotes.length})
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Verify original pages directly in the document viewer, paraphrase into academic styles and languages, or insert citations.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleOpenQuoteFinder()}
              className="inline-flex items-center gap-1.5 min-h-10 px-3.5 py-1.5 rounded-xl border border-sky-200 bg-sky-50 hover:bg-sky-100 text-primary text-sm font-semibold cursor-pointer whitespace-nowrap"
            >
              <MagnifyingGlassIcon className="w-4 h-4 shrink-0" />
              <span>Scan More Quotes</span>
            </button>
          </div>

          {draftQuotes.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-8 text-center space-y-2.5">
              <p className="text-sm font-semibold text-primary">
                No quotes saved for this reference yet
              </p>
              <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
                Paste a verbatim passage manually on the left or launch Find Verbatim Quotes to extract page-anchored excerpts.
              </p>
              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => void handleOpenQuoteFinder()}
                  className="min-h-11 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary hover:bg-primary-dark text-white text-sm font-bold cursor-pointer"
                >
                  <MagnifyingGlassIcon className="w-4 h-4" />
                  <span>Find Verbatim Quotes</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {draftQuotes.map((q) => {
                const styleLabel = getStyleLabel(q.paraphraseStyle);

                return (
                  <div
                    key={q.id}
                    className="rounded-xl border border-slate-200 bg-slate-50/40 p-4 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        {typeof q.pageNumber === 'number' && q.pageNumber > 0 && (
                          <span className="px-2.5 py-0.5 rounded-md bg-sky-50 border border-sky-200 text-primary text-xs font-semibold tabular-nums">
                            Page {q.pageNumber}
                          </span>
                        )}
                        {q.verified && (
                          <span className="px-2.5 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-semibold">
                            Verified Verbatim
                          </span>
                        )}
                        {q.sourceQuery && (
                          <span className="text-xs text-slate-500">
                            Query: {q.sourceQuery}
                          </span>
                        )}
                      </div>
                    </div>

                    <blockquote className="text-base text-slate-800 italic leading-relaxed border-l-2 border-primary pl-4 py-0.5">
                      &ldquo;{q.originalText}&rdquo;
                    </blockquote>

                    {q.enhancedText && (
                      <div className="bg-sky-50/70 border border-sky-200/80 rounded-xl p-3.5 space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-bold text-primary">
                            Academic Paraphrase
                            {q.lang ? ` · ${q.lang}` : ''}
                            {styleLabel ? ` · ${styleLabel}` : ''}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              void handleCopy(
                                `para_${q.id}`,
                                q.enhancedText,
                                'Paraphrase'
                              )
                            }
                            className="inline-flex items-center gap-1 min-h-8 px-2.5 py-1 rounded-lg bg-white border border-sky-200 text-primary text-xs font-semibold cursor-pointer"
                          >
                            {copiedKey === `para_${q.id}` ? (
                              <CheckIcon className="w-3.5 h-3.5 text-emerald-600" />
                            ) : (
                              <DocumentDuplicateIcon className="w-3.5 h-3.5" />
                            )}
                            <span>{copiedKey === `para_${q.id}` ? 'Copied' : 'Copy'}</span>
                          </button>
                        </div>
                        <p className="text-sm text-slate-800 leading-relaxed">
                          {q.enhancedText}
                        </p>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-200/70">
                      {canVerifyViewer && effectiveLibraryItem && (
                        <button
                          type="button"
                          onClick={() =>
                            void handleVerifyInViewer(
                              effectiveLibraryItem,
                              q.originalText,
                              q.pageNumber ?? undefined,
                              effectiveLibraryItem.title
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
                        onClick={() => setParaphraseTarget(q)}
                        className="inline-flex items-center gap-1.5 min-h-10 px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:border-primary text-primary text-sm font-semibold cursor-pointer"
                      >
                        <SparklesIcon className="w-4 h-4 shrink-0" />
                        <span>{q.enhancedText ? 'Edit Paraphrase' : 'Paraphrase'}</span>
                      </button>

                      {effectiveLibraryItem && (
                        <button
                          type="button"
                          onClick={() =>
                            setCitationState({
                              item: effectiveLibraryItem,
                              initialPage: q.pageNumber ?? null,
                              quoteText: q.enhancedText || q.originalText,
                            })
                          }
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
                            `orig_${q.id}`,
                            q.originalText,
                            'Verbatim quote'
                          )
                        }
                        className="inline-flex items-center gap-1.5 min-h-10 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-primary text-sm font-semibold cursor-pointer"
                      >
                        {copiedKey === `orig_${q.id}` ? (
                          <CheckIcon className="w-4 h-4 text-emerald-600" />
                        ) : (
                          <DocumentDuplicateIcon className="w-4 h-4" />
                        )}
                        <span>{copiedKey === `orig_${q.id}` ? 'Copied' : 'Copy'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleRemoveSavedQuote(q.id)}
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
      </div>

      {paraphraseTarget && (
        <QuoteParaphraseModal
          quote={paraphraseTarget}
          referenceItem={effectiveLibraryItem}
          onSave={(updatedQuote) => void handleSaveParaphrase(updatedQuote)}
          onClose={() => setParaphraseTarget(null)}
        />
      )}

      {citationState && (
        <CitationModal
          item={citationState.item}
          initialPage={citationState.initialPage}
          quoteText={citationState.quoteText}
          onClose={() => setCitationState(null)}
        />
      )}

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

export default ResearchReferenceNotesPage;
