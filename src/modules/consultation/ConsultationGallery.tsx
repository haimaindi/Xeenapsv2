import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ConsultationMessage,
  ConsultationSession,
  FileFormat,
  LibraryItem,
  VerbatimEvidenceQuote,
} from '@logic/types';
import {
  fetchCollectionConsultationSessions,
  generateSessionTitleFromQuestion,
  loadCollectionConsultContextSource,
  loadConsultationSessionPayload,
  renameConsultationSession,
  runCollectionVerbatimSearch,
  saveConsultationSession,
  streamCollectionConsultationReply,
  syncConsultationSessionPinnedQuotes,
  toggleConsultationSessionFavorite,
  deleteConsultationSession,
} from '@logic/services/ConsultationService';
import {
  ensureStorageNodesHydrated,
  resolveDocumentSourceForViewer,
} from '@logic/services/s3StorageService';
import { isItemViewerSupported, ViewerKind } from '@logic/utils/viewerSourceUtils';
import { normalizeVerbatimComparisonText } from '@logic/utils';
import { showXeenapsToast } from '@logic/utils/toastUtils';
import {
  promptUnsavedConsultationAction,
  showXeenapsDeleteConfirm,
} from '@logic/utils/confirmUtils';
import { formatUserSafeAiError } from '@logic/utils/aiErrorUtils';
import {
  ChevronDownIcon,
  ChevronLeftIcon,
  BookmarkIcon,
  TrashIcon,
  PencilIcon,
  CheckIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline';
import { BookmarkIcon as BookmarkSolidIcon } from '@heroicons/react/24/solid';
import { UI_TOKENS } from '@ui/styles/tokens';
import ConsultationSidebar from './components/ConsultationSidebar';
import ConsultationMessageList from './components/ConsultationMessageList';
import ConsultationComposer, {
  ConsultationComposerMode,
} from './components/ConsultationComposer';
import PinnedQuoteModal from './components/PinnedQuoteModal';
import { DocumentViewerLoader } from '@ui/components/common/loaders';
import { useSmartDropdownPosition } from '@logic/hooks';
import { useViewport } from '@logic/hooks/useViewport';
import { useGuidedTour } from '@logic/context/GuidedTourContext';
import {
  DEMO_CONSULTATION_SESSIONS,
  DEMO_CONSULT_FULL_TEXT,
  DEMO_CONSULT_MESSAGES,
  DEMO_PINNED_QUOTES,
  isDemoLibraryId,
} from '@modules/library/libraryDemoFixtures';

const UnifiedDocumentViewer = React.lazy(
  () => import('@modules/viewer/UnifiedDocumentViewer')
);

interface ConsultationGalleryProps {
  collection: LibraryItem;
  onBack: () => void;
  onVerifyEvidencePdf?: (quote: string, pageHint?: number, topic?: string) => void;
}

const buildSessionSnapshotSignature = (
  msgs: ConsultationMessage[],
  pinned: VerbatimEvidenceQuote[]
): string => {
  const msgSig = msgs.map((m) => `${m.id}:${m.text.length}`).join('|');
  const pinSig = pinned.map((p) => p.id).join(',');
  return `${msgs.length}::${msgSig}::${pinSig}`;
};

export const ConsultationGallery: React.FC<ConsultationGalleryProps> = ({
  collection,
  onBack,
  onVerifyEvidencePdf,
}) => {
  const isDemoMode = isDemoLibraryId(collection?.id);
  const { isDesktop } = useViewport();
  const { activeTour, currentStepIndex } = useGuidedTour();
  const activeConsultTourStepId =
    activeTour?.tourId === 'library-consultation'
      ? activeTour.steps[currentStepIndex]?.id || null
      : null;

  const [sessions, setSessions] = useState<ConsultationSession[]>(() =>
    isDemoMode ? DEMO_CONSULTATION_SESSIONS : []
  );
  const [isLoadingSessions, setIsLoadingSessions] = useState<boolean>(() => !isDemoMode);
  const [historySearch, setHistorySearch] = useState<string>('');
  const [mobileView, setMobileView] = useState<'chat' | 'history' | 'pinned'>('chat');
  const [isMobilePanelMenuOpen, setIsMobilePanelMenuOpen] = useState<boolean>(false);
  const mobileMenuRef = useRef<HTMLDivElement>(null);
  const mobileDropdownMenuRef = useRef<HTMLDivElement>(null);
  const mobileMenuPosition = useSmartDropdownPosition({
    isOpen: isMobilePanelMenuOpen,
    containerRef: mobileMenuRef,
    menuRef: mobileDropdownMenuRef,
    preferredAlignX: 'right',
    preferredAlignY: 'bottom',
    estimatedWidthRem: 13,
    estimatedHeightRem: 11,
  });

  // Active Chat Session State (Defaults to an Unsaved Draft)
  const [activeSession, setActiveSession] = useState<ConsultationSession | null>(null);
  const [messages, setMessages] = useState<ConsultationMessage[]>([]);
  const [pinnedQuotes, setPinnedQuotes] = useState<VerbatimEvidenceQuote[]>([]);
  const [savedSnapshotSignature, setSavedSnapshotSignature] = useState<string>(
    buildSessionSnapshotSignature([], [])
  );
  const [draftTitleInput, setDraftTitleInput] = useState<string>('');
  const [isEditingHeaderTitle, setIsEditingHeaderTitle] = useState<boolean>(false);
  const [isSavingSession, setIsSavingSession] = useState<boolean>(false);
  const [sidebarTab, setSidebarTab] = useState<'history' | 'pinned'>('history');
  const [selectedPinnedQuote, setSelectedPinnedQuote] =
    useState<VerbatimEvidenceQuote | null>(null);

  useEffect(() => {
    if (!isMobilePanelMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (mobileMenuRef.current && !mobileMenuRef.current.contains(e.target as Node)) {
        setIsMobilePanelMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [isMobilePanelMenuOpen]);

  // Document Context State (Full Extracted Content OR Metadata + Abstract/Summary Fallback)
  const [fullText, setFullText] = useState<string>('');
  const [isLoadingContext, setIsLoadingContext] = useState<boolean>(false);

  // Composer & Streaming State
  const [composerInput, setComposerInput] = useState<string>('');
  const [composerMode, setComposerMode] = useState<ConsultationComposerMode>('chat');
  const [isStreaming, setIsStreaming] = useState<boolean>(false);
  const streamAbortRef = useRef<AbortController | null>(null);

  // Fallback Viewer State (used only if parent does not supply onVerifyEvidencePdf)
  const [fallbackPdfState, setFallbackPdfState] = useState<{
    kind: ViewerKind;
    source: string | ArrayBuffer;
    initialPage?: number;
    targetQuote?: string;
    targetTopic?: string;
  } | null>(null);

  const canVerifyPdf = useMemo(() => {
    return isItemViewerSupported(collection);
  }, [collection]);

  const currentSnapshotSignature = useMemo(
    () => buildSessionSnapshotSignature(messages, pinnedQuotes),
    [messages, pinnedQuotes]
  );

  const hasUnsavedChanges = useMemo(() => {
    if (isDemoMode) return false;
    if (messages.length === 0 && pinnedQuotes.length === 0) return false;
    if (!activeSession) return true; // Brand new unsaved draft
    return currentSnapshotSignature !== savedSnapshotSignature;
  }, [isDemoMode, messages.length, pinnedQuotes.length, activeSession, currentSnapshotSignature, savedSnapshotSignature]);

  // Global Unsaved Draft Guard (beforeunload + Sidebar navigation guard)
  useEffect(() => {
    (window as any).xeenapsIsDirty = hasUnsavedChanges;

    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!hasUnsavedChanges) return;
      e.preventDefault();
      e.returnValue = '';
    };

    if (hasUnsavedChanges) {
      window.addEventListener('beforeunload', handleBeforeUnload);
    }

    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      (window as any).xeenapsIsDirty = false;
    };
  }, [hasUnsavedChanges]);

  // Abort active stream on unmount
  useEffect(() => {
    return () => {
      streamAbortRef.current?.abort();
    };
  }, []);

  const filteredSessions = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    if (!q) return sessions;
    return sessions.filter(
      (s) =>
        s.title.toLowerCase().includes(q) ||
        (s.lastMessagePreview || '').toLowerCase().includes(q)
    );
  }, [sessions, historySearch]);

  const allPinnedQuotes = useMemo(() => {
    const seenKeys = new Set<string>();
    const result: VerbatimEvidenceQuote[] = [];

    const pushUnique = (list?: VerbatimEvidenceQuote[]) => {
      if (!Array.isArray(list)) return;
      for (const item of list) {
        const norm = normalizeVerbatimComparisonText(item.quote);
        const key = norm || item.id;
        if (!key || seenKeys.has(key)) continue;
        seenKeys.add(key);
        result.push(item);
      }
    };

    pushUnique(pinnedQuotes);
    for (const s of sessions) {
      if (activeSession && s.id === activeSession.id) continue;
      pushUnique(s.pinnedQuotes);
    }
    return result;
  }, [pinnedQuotes, sessions, activeSession]);

  // Load saved sessions once per collection (saves Supabase reads & keeps all pinned quotes available)
  const refreshSessions = useCallback(async () => {
    if (!collection?.id) return;
    if (isDemoMode) {
      setSessions(DEMO_CONSULTATION_SESSIONS);
      setIsLoadingSessions(false);
      return;
    }
    setIsLoadingSessions(true);
    try {
      const res = await fetchCollectionConsultationSessions(collection.id, '');
      setSessions(res.items);
    } finally {
      setIsLoadingSessions(false);
    }
  }, [collection?.id, isDemoMode]);

  useEffect(() => {
    void refreshSessions();
  }, [refreshSessions]);

  // Reset active draft & load document context when collection changes
  useEffect(() => {
    if (isDemoMode) {
      setSessions(DEMO_CONSULTATION_SESSIONS);
      setIsLoadingSessions(false);
      setActiveSession(DEMO_CONSULTATION_SESSIONS[0] || null);
      setMessages(DEMO_CONSULT_MESSAGES);
      setPinnedQuotes(DEMO_PINNED_QUOTES);
      setSavedSnapshotSignature(
        buildSessionSnapshotSignature(DEMO_CONSULT_MESSAGES, DEMO_PINNED_QUOTES)
      );
      setDraftTitleInput(DEMO_CONSULTATION_SESSIONS[0]?.title || '');
      setComposerInput('');
      setFullText(DEMO_CONSULT_FULL_TEXT);
      setIsLoadingContext(false);
      return;
    }

    let cancelled = false;
    const ctrl = new AbortController();

    setActiveSession(null);
    setMessages([]);
    setPinnedQuotes([]);
    setSavedSnapshotSignature(buildSessionSnapshotSignature([], []));
    setDraftTitleInput('');
    setComposerInput('');
    setSidebarTab('history');
    setSelectedPinnedQuote(null);

    const hydrateContext = async () => {
      setIsLoadingContext(true);
      try {
        const ctx = await loadCollectionConsultContextSource(collection, ctrl.signal);
        if (!cancelled) {
          setFullText(ctx.fullText);
        }
      } catch (err: any) {
        if (!cancelled && err?.name !== 'AbortError') {
          setFullText('');
        }
      } finally {
        if (!cancelled) {
          setIsLoadingContext(false);
        }
      }
    };

    void hydrateContext();

    return () => {
      cancelled = true;
      ctrl.abort();
    };
  }, [collection, isDemoMode]);

  const applyConsultTourStep = useCallback((stepId?: string | null) => {
    if (!stepId || !stepId.startsWith('library-consult-')) return;
    setIsMobilePanelMenuOpen(false);
    if (stepId === 'library-consult-sidebar') {
      setSidebarTab('history');
      setMobileView('history');
      setSelectedPinnedQuote(null);
    } else if (stepId === 'library-consult-pinned') {
      setSidebarTab('pinned');
      setMobileView('pinned');
      setSelectedPinnedQuote(null);
    } else if (stepId === 'library-consult-pinned-modal') {
      setSidebarTab('pinned');
      setMobileView('pinned');
      setSelectedPinnedQuote(DEMO_PINNED_QUOTES[0] || null);
    } else {
      setSidebarTab('history');
      setMobileView('chat');
      setSelectedPinnedQuote(null);
    }
  }, []);

  useEffect(() => {
    if (!isDemoMode) return;
    if (activeConsultTourStepId) {
      applyConsultTourStep(activeConsultTourStepId);
    }
    const handlePrepare = (e: Event) => {
      const customEvent = e as CustomEvent<{ stepId?: string }>;
      applyConsultTourStep(customEvent.detail?.stepId);
    };
    window.addEventListener('xeenaps-library-tour-prepare', handlePrepare);
    return () => window.removeEventListener('xeenaps-library-tour-prepare', handlePrepare);
  }, [isDemoMode, activeConsultTourStepId, applyConsultTourStep]);

  const displayTitle = useMemo(() => {
    if (draftTitleInput.trim()) return draftTitleInput.trim();
    if (activeSession?.title) return activeSession.title;
    const firstUser = messages.find((m) => m.sender === 'user')?.text;
    if (firstUser) return generateSessionTitleFromQuestion(firstUser);
    return 'New Consultation';
  }, [draftTitleInput, activeSession?.title, messages]);

  const handleSaveCurrentSession = useCallback(
    async (customTitle?: string): Promise<boolean> => {
      if (isDemoMode) return true;
      if ((messages.length === 0 && pinnedQuotes.length === 0) || isSavingSession) return false;
      setIsSavingSession(true);
      try {
        const resolvedTitle =
          (customTitle && customTitle.trim()) ||
          (draftTitleInput && draftTitleInput.trim()) ||
          undefined;

        const { session, savedToDb } = await saveConsultationSession({
          libraryId: collection.id,
          messages,
          sourceContext: activeSession?.sourceContext || 'consultation',
          existingSession: activeSession,
          customTitle: resolvedTitle,
          pinnedQuotes,
        });

        setActiveSession(session);
        setSavedSnapshotSignature(buildSessionSnapshotSignature(messages, pinnedQuotes));
        setDraftTitleInput(session.title);
        setSessions((prev) => {
          const exists = prev.some((s) => s.id === session.id);
          const next = exists
            ? prev.map((s) => (s.id === session.id ? session : s))
            : [session, ...prev];
          return next;
        });

        showXeenapsToast(
          savedToDb ? 'success' : 'warning',
          savedToDb
            ? 'Consultation session saved to history.'
            : 'Saved locally; run Database Sync in Settings to sync table.'
        );
        return true;
      } catch {
        showXeenapsToast('error', 'Failed to save consultation session.');
        return false;
      } finally {
        setIsSavingSession(false);
      }
    },
    [messages, pinnedQuotes, isSavingSession, draftTitleInput, collection.id, activeSession]
  );

  // Guard helper before discarding/switching/closing while draft has unsaved messages
  const confirmIfUnsavedBeforeAction = useCallback(async (): Promise<boolean> => {
    if (isStreaming) {
      streamAbortRef.current?.abort();
      setIsStreaming(false);
    }

    if (!hasUnsavedChanges) return true;

    const decision = await promptUnsavedConsultationAction(
      'You have an unsaved consultation draft or new messages. Would you like to save to history or discard before continuing?'
    );
    if (decision === 'cancel') return false;
    if (decision === 'save') {
      const ok = await handleSaveCurrentSession();
      return ok;
    }
    return true; // 'discard'
  }, [isStreaming, hasUnsavedChanges, handleSaveCurrentSession]);

  const handleSafeBack = async () => {
    if (isDemoMode) return;
    const canLeave = await confirmIfUnsavedBeforeAction();
    if (!canLeave) return;
    (window as any).xeenapsIsDirty = false;
    onBack();
  };

  const handleNewChat = async () => {
    if (isDemoMode) return;
    if (messages.length === 0 && pinnedQuotes.length === 0 && !activeSession) return;
    const canProceed = await confirmIfUnsavedBeforeAction();
    if (!canProceed) return;

    setActiveSession(null);
    setMessages([]);
    setPinnedQuotes([]);
    setSavedSnapshotSignature(buildSessionSnapshotSignature([], []));
    setDraftTitleInput('');
    setIsEditingHeaderTitle(false);
  };

  const handleDiscardDraft = async () => {
    if (isDemoMode) return;
    if (!hasUnsavedChanges) return;
    if (activeSession) {
      // Revert to previously saved state of this session
      const payload = await loadConsultationSessionPayload(activeSession);
      setMessages(payload.messages);
      setPinnedQuotes(payload.pinnedQuotes);
      setSavedSnapshotSignature(
        buildSessionSnapshotSignature(payload.messages, payload.pinnedQuotes)
      );
      showXeenapsToast('info', 'Unsaved turns discarded.');
    } else {
      setMessages([]);
      setPinnedQuotes([]);
      setSavedSnapshotSignature(buildSessionSnapshotSignature([], []));
      setDraftTitleInput('');
      showXeenapsToast('info', 'Draft discarded.');
    }
  };

  const handleSelectSession = async (target: ConsultationSession): Promise<boolean> => {
    if (isDemoMode) {
      setActiveSession(target);
      setMessages(target.messagesJson || DEMO_CONSULT_MESSAGES);
      setPinnedQuotes(target.pinnedQuotes || DEMO_PINNED_QUOTES);
      setDraftTitleInput(target.title);
      return true;
    }
    if (activeSession?.id === target.id && !hasUnsavedChanges) return true;
    const canSwitch = await confirmIfUnsavedBeforeAction();
    if (!canSwitch) return false;

    const payload = await loadConsultationSessionPayload(target);
    setActiveSession(target);
    setMessages(payload.messages);
    setPinnedQuotes(payload.pinnedQuotes);
    setSavedSnapshotSignature(
      buildSessionSnapshotSignature(payload.messages, payload.pinnedQuotes)
    );
    setDraftTitleInput(target.title);
    setIsEditingHeaderTitle(false);
    return true;
  };

  const handleRenameSession = async (session: ConsultationSession, newTitle: string) => {
    if (isDemoMode) return;
    const { session: updated } = await renameConsultationSession(session, newTitle);
    setSessions((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
    if (activeSession?.id === updated.id) {
      setActiveSession(updated);
      setDraftTitleInput(updated.title);
    }
    showXeenapsToast('success', 'Session renamed.');
  };

  const handleCommitHeaderTitle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isDemoMode) {
      setIsEditingHeaderTitle(false);
      return;
    }
    const cleaned = draftTitleInput.trim();
    setIsEditingHeaderTitle(false);
    if (!cleaned) return;
    if (activeSession) {
      await handleRenameSession(activeSession, cleaned);
    }
  };

  const handleToggleFavorite = async (session: ConsultationSession) => {
    if (isDemoMode) return;
    const { session: updated } = await toggleConsultationSessionFavorite(session);
    setSessions((prev) =>
      prev
        .map((s) => (s.id === updated.id ? updated : s))
        .sort((a, b) => {
          if (a.isFavorite !== b.isFavorite) return a.isFavorite ? -1 : 1;
          return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
        })
    );
    if (activeSession?.id === updated.id) {
      setActiveSession(updated);
    }
  };

  const handleDeleteSession = async (session: ConsultationSession) => {
    if (isDemoMode) return;
    const confirmed = await showXeenapsDeleteConfirm(1);
    if (!confirmed) return;
    const ok = await deleteConsultationSession(session);
    if (ok) {
      setSessions((prev) => prev.filter((s) => s.id !== session.id));
      if (activeSession?.id === session.id) {
        setActiveSession(null);
        setMessages([]);
        setPinnedQuotes([]);
        setSavedSnapshotSignature(buildSessionSnapshotSignature([], []));
        setDraftTitleInput('');
      }
      showXeenapsToast('success', 'Session deleted.');
    }
  };

  const handleTogglePinQuote = useCallback(
    (candidate: VerbatimEvidenceQuote) => {
      if (isDemoMode) return;
      const normCandidate = normalizeVerbatimComparisonText(candidate.quote);
      const matchesQuote = (p: VerbatimEvidenceQuote) =>
        p.id === candidate.id ||
        (Boolean(normCandidate) && normalizeVerbatimComparisonText(p.quote) === normCandidate);

      const isCurrentlyPinnedAnywhere = allPinnedQuotes.some(matchesQuote);

      if (isCurrentlyPinnedAnywhere) {
        const inCurrent = pinnedQuotes.some(matchesQuote);
        if (inCurrent) {
          const nextActivePinned = pinnedQuotes.filter((p) => !matchesQuote(p));
          setPinnedQuotes(nextActivePinned);

          if (activeSession) {
            if (!hasUnsavedChanges) {
              setSavedSnapshotSignature(
                buildSessionSnapshotSignature(messages, nextActivePinned)
              );
            }
            setActiveSession((prev) =>
              prev ? { ...prev, pinnedQuotes: nextActivePinned } : prev
            );
            setSessions((prev) =>
              prev.map((s) =>
                s.id === activeSession.id ? { ...s, pinnedQuotes: nextActivePinned } : s
              )
            );
            void syncConsultationSessionPinnedQuotes(activeSession, nextActivePinned);
          }
        }

        // Also unpin directly from any other saved session holding this quote
        const affectedOtherSessions = sessions.filter(
          (s) => (!activeSession || s.id !== activeSession.id) && (s.pinnedQuotes || []).some(matchesQuote)
        );
        if (affectedOtherSessions.length > 0) {
          const affectedIds = new Set(affectedOtherSessions.map((s) => s.id));
          setSessions((prev) =>
            prev.map((s) =>
              affectedIds.has(s.id)
                ? { ...s, pinnedQuotes: (s.pinnedQuotes || []).filter((p) => !matchesQuote(p)) }
                : s
            )
          );
          for (const other of affectedOtherSessions) {
            const nextOtherPinned = (other.pinnedQuotes || []).filter((p) => !matchesQuote(p));
            void syncConsultationSessionPinnedQuotes(other, nextOtherPinned);
          }
        }

        showXeenapsToast('info', 'Quote unpinned from session.');
        return;
      }

      const nextActivePinned = [candidate, ...pinnedQuotes];
      setPinnedQuotes(nextActivePinned);

      if (activeSession) {
        if (!hasUnsavedChanges) {
          setSavedSnapshotSignature(
            buildSessionSnapshotSignature(messages, nextActivePinned)
          );
        }
        setActiveSession((prev) =>
          prev ? { ...prev, pinnedQuotes: nextActivePinned } : prev
        );
        setSessions((prev) =>
          prev.map((s) =>
            s.id === activeSession.id ? { ...s, pinnedQuotes: nextActivePinned } : s
          )
        );
        void syncConsultationSessionPinnedQuotes(activeSession, nextActivePinned);
      }

      showXeenapsToast('success', 'Verbatim quote pinned to session.');
    },
    [allPinnedQuotes, pinnedQuotes, activeSession, sessions, messages, hasUnsavedChanges]
  );

  const handleVerifyInPdf = useCallback(
    async (quote: string, pageHint?: number, topic?: string) => {
      if (isDemoMode) return;
      if (onVerifyEvidencePdf) {
        onVerifyEvidencePdf(quote, pageHint, topic);
        return;
      }

      if (!canVerifyPdf) {
        showXeenapsToast('info', 'Viewer verification is only available for supported document collections.');
        return;
      }

      showXeenapsToast('info', 'Preparing Viewer...');
      await ensureStorageNodesHydrated().catch(() => {});
      const resolved = await resolveDocumentSourceForViewer({
        fileId: collection.fileId,
        storageNodeUrl: collection.storageNodeUrl,
        url: collection.url,
        format: collection.format,
      });

      if (!resolved.ok || !resolved.source || !resolved.kind) {
        showXeenapsToast('error', resolved.errorMessage || 'Unable to open document in Viewer.');
        return;
      }

      setFallbackPdfState({
        kind: resolved.kind,
        source: resolved.source,
        initialPage: pageHint || 1,
        targetQuote: quote || undefined,
        targetTopic: topic || undefined,
      });
    },
    [onVerifyEvidencePdf, canVerifyPdf, collection.fileId, collection.storageNodeUrl, collection.url, collection.format]
  );

  const getSessionForPinnedQuote = useCallback(
    (
      target: VerbatimEvidenceQuote
    ): { session: ConsultationSession | null; isCurrentActive: boolean } => {
      const normTarget = normalizeVerbatimComparisonText(target.quote);
      const matches = (p: VerbatimEvidenceQuote) =>
        p.id === target.id ||
        (Boolean(normTarget) &&
          normalizeVerbatimComparisonText(p.quote) === normTarget);

      if (pinnedQuotes.some(matches)) {
        return {
          session: activeSession,
          isCurrentActive: true,
        };
      }

      const matchedSession = sessions.find((s) =>
        (s.pinnedQuotes || []).some(matches)
      );
      return {
        session: matchedSession || null,
        isCurrentActive: Boolean(
          matchedSession && activeSession && matchedSession.id === activeSession.id
        ),
      };
    },
    [pinnedQuotes, activeSession, sessions]
  );

  const handleOpenSessionFromPinnedQuote = async (
    targetSession: ConsultationSession | null
  ) => {
    if (targetSession && targetSession.id !== activeSession?.id) {
      const switched = await handleSelectSession(targetSession);
      if (!switched) return;
    }
    setSelectedPinnedQuote(null);
    setMobileView('chat');
  };

  const selectedPinnedMeta = useMemo(() => {
    if (!selectedPinnedQuote) return null;
    return getSessionForPinnedQuote(selectedPinnedQuote);
  }, [selectedPinnedQuote, getSessionForPinnedQuote]);

  const handleSendMessage = async (overrideText?: string) => {
    if (isDemoMode) return;
    const textToSend = (overrideText ?? composerInput).trim();
    if (!textToSend || isStreaming) return;

    const activeMode: ConsultationComposerMode = overrideText ? 'chat' : composerMode;
    const nowTime = new Date().toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
    });

    const userMsg: ConsultationMessage = {
      id: `u_${Date.now()}`,
      sender: 'user',
      text: textToSend,
      timestamp: nowTime,
      mode: activeMode,
    };

    const aiMsgId = `a_${Date.now() + 1}`;
    const aiPlaceholder: ConsultationMessage = {
      id: aiMsgId,
      sender: 'ai',
      text: '',
      timestamp: nowTime,
      mode: activeMode,
    };

    const historyBeforeSend = [...messages];
    setMessages((prev) => [...prev, userMsg, aiPlaceholder]);
    if (!overrideText) setComposerInput('');
    setIsStreaming(true);

    const controller = new AbortController();
    streamAbortRef.current = controller;

    try {
      if (activeMode === 'verbatim') {
        const result = await runCollectionVerbatimSearch({
          item: collection,
          fullText,
          query: textToSend,
          signal: controller.signal,
        });

        setMessages((prev) =>
          prev.map((m) =>
            m.id === aiMsgId
              ? {
                  ...m,
                  mode: 'verbatim',
                  text: result.text,
                  verbatimQuotes: result.verbatimQuotes,
                  timestamp: new Date().toLocaleTimeString('en-US', {
                    hour: '2-digit',
                    minute: '2-digit',
                  }),
                }
              : m
          )
        );
      } else {
        const result = await streamCollectionConsultationReply({
          item: collection,
          fullText,
          question: textToSend,
          history: historyBeforeSend,
          signal: controller.signal,
          onChunk: (_delta, accumulated) => {
            setMessages((prev) =>
              prev.map((m) => (m.id === aiMsgId ? { ...m, text: accumulated } : m))
            );
          },
        });

        const finalAiText = result.text || 'Unable to generate a response for this query.';
        setMessages((prev) =>
          prev.map((m) =>
            m.id === aiMsgId
              ? {
                  ...m,
                  mode: 'chat',
                  text: finalAiText,
                  timestamp: new Date().toLocaleTimeString('en-US', {
                    hour: '2-digit',
                    minute: '2-digit',
                  }),
                }
              : m
          )
        );
      }
    } catch (err: any) {
      if (err?.name === 'AbortError' || controller.signal.aborted) {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === aiMsgId
              ? {
                  ...m,
                  text: m.text ? `${m.text}\n\n*(Generation stopped)*` : '*(Generation stopped)*',
                }
              : m
          )
        );
      } else {
        const safeErr = formatUserSafeAiError(
          err,
          'Unable to complete consultation right now. Please try again.'
        );
        setMessages((prev) =>
          prev.map((m) => (m.id === aiMsgId ? { ...m, text: safeErr } : m))
        );
      }
    } finally {
      setIsStreaming(false);
      streamAbortRef.current = null;
    }
  };

  const handleStopStreaming = () => {
    streamAbortRef.current?.abort();
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-white overflow-hidden">
      {/* Top Consultation Dashboard Bar */}
      <div className="px-3.5 md:px-5 py-2.5 border-b border-slate-200 bg-white flex flex-wrap md:flex-nowrap items-center justify-between gap-x-2.5 gap-y-2 shrink-0">
        <div className="flex items-center gap-2 shrink-0 order-1">
          <button
            type="button"
            onClick={handleSafeBack}
            className="min-h-11 inline-flex items-center gap-1 px-2.5 sm:px-3 py-2 rounded-xl text-primary hover:bg-slate-100 transition-colors text-sm font-semibold shrink-0 cursor-pointer"
          >
            <ChevronLeftIcon className="w-4 h-4" />
            <span>Back</span>
          </button>

          <div className="hidden md:block h-4 border-l border-slate-200 shrink-0" />
        </div>

        <div className="w-full md:w-auto md:flex-1 min-w-0 order-3 md:order-2 pt-1.5 md:pt-0 border-t border-slate-100 md:border-t-0">
          {isEditingHeaderTitle ? (
            <form onSubmit={handleCommitHeaderTitle} className="flex items-center gap-1.5 w-full">
              <input
                type="text"
                value={draftTitleInput}
                onChange={(e) => setDraftTitleInput(e.target.value)}
                placeholder="Enter session title..."
                autoFocus
                className="flex-1 min-w-0 min-h-10 px-2.5 py-1 rounded-lg border border-primary bg-white text-base font-normal text-primary focus:outline-none"
              />
              <button
                type="submit"
                className="min-h-10 min-w-10 inline-flex items-center justify-center rounded-lg bg-primary text-white hover:bg-primary-dark shrink-0 cursor-pointer"
                title="Apply Title"
              >
                <CheckIcon className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setIsEditingHeaderTitle(false)}
                className="min-h-10 min-w-10 inline-flex items-center justify-center rounded-lg bg-slate-100 text-slate-600 hover:bg-slate-200 shrink-0 cursor-pointer"
                title="Cancel"
              >
                <XMarkIcon className="w-4 h-4" />
              </button>
            </form>
          ) : (
            <div className="flex items-center gap-1.5 min-w-0 w-full">
              <h1 className="text-sm font-bold text-primary truncate" title={displayTitle}>
                {displayTitle}
              </h1>
              {messages.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setDraftTitleInput(displayTitle);
                    setIsEditingHeaderTitle(true);
                  }}
                  className="min-h-9 min-w-9 inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-primary hover:bg-slate-100 shrink-0 cursor-pointer"
                  title="Edit Session Title"
                >
                  <PencilIcon className="w-4 h-4" />
                </button>
              )}
            </div>
          )}
        </div>

        {/* Controls: Mobile/Tablet Panel Dropdown (< lg) + Desktop Pinned + Save / Discard */}
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 shrink-0 ml-auto order-2 md:order-3">
          <div className="relative lg:hidden" ref={mobileMenuRef}>
            <button
              type="button"
              onClick={() => setIsMobilePanelMenuOpen((prev) => !prev)}
              className={`min-h-11 inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-sm font-semibold transition-colors cursor-pointer ${
                mobileView !== 'chat'
                  ? 'bg-sky-50 border-primary text-primary'
                  : 'bg-white border-slate-200 text-slate-700 hover:border-primary hover:text-primary'
              }`}
            >
              <span>
                {mobileView === 'history'
                  ? `History (${sessions.length})`
                  : mobileView === 'pinned'
                  ? `Pinned (${allPinnedQuotes.length})`
                  : 'Chat'}
              </span>
              <ChevronDownIcon
                className={`w-4 h-4 shrink-0 transition-transform ${
                  isMobilePanelMenuOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {isMobilePanelMenuOpen && (
              <div
                ref={mobileDropdownMenuRef}
                className={`absolute ${mobileMenuPosition.horizontalClass} ${mobileMenuPosition.verticalClass} w-52 bg-white rounded-2xl shadow-xl border border-slate-200 p-1.5 z-50 space-y-1 ${UI_TOKENS.dropdown.scrollFit}`}
              >
                <button
                  type="button"
                  onClick={() => {
                    setMobileView('chat');
                    setIsMobilePanelMenuOpen(false);
                  }}
                  className={`w-full min-h-10 flex items-center justify-between px-3 py-2 rounded-xl text-sm font-semibold transition-colors cursor-pointer ${
                    mobileView === 'chat'
                      ? 'bg-primary text-white'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <span>Active Chat</span>
                  {mobileView === 'chat' && <CheckIcon className="w-4 h-4 shrink-0" />}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSidebarTab('history');
                    setMobileView('history');
                    setIsMobilePanelMenuOpen(false);
                  }}
                  className={`w-full min-h-10 flex items-center justify-between px-3 py-2 rounded-xl text-sm font-semibold transition-colors cursor-pointer ${
                    mobileView === 'history'
                      ? 'bg-primary text-white'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <span>Saved History ({sessions.length})</span>
                  {mobileView === 'history' && <CheckIcon className="w-4 h-4 shrink-0" />}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSidebarTab('pinned');
                    setMobileView('pinned');
                    setIsMobilePanelMenuOpen(false);
                  }}
                  className={`w-full min-h-10 flex items-center justify-between px-3 py-2 rounded-xl text-sm font-semibold transition-colors cursor-pointer ${
                    mobileView === 'pinned'
                      ? 'bg-primary text-white'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <span>Pinned Quotes ({allPinnedQuotes.length})</span>
                  {mobileView === 'pinned' && <CheckIcon className="w-4 h-4 shrink-0" />}
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => {
              setSidebarTab((prev) => (prev === 'pinned' ? 'history' : 'pinned'));
            }}
            className={`hidden lg:inline-flex min-h-11 items-center gap-1.5 px-3 py-2 rounded-xl border text-sm font-semibold transition-colors cursor-pointer ${
              sidebarTab === 'pinned'
                ? 'bg-secondary/30 border-secondary text-primary'
                : 'bg-white border-slate-200 text-slate-700 hover:border-primary hover:text-primary'
            }`}
          >
            {allPinnedQuotes.length > 0 ? (
              <BookmarkSolidIcon className="w-4 h-4 text-primary" />
            ) : (
              <BookmarkIcon className="w-4 h-4" />
            )}
            <span>Pinned ({allPinnedQuotes.length})</span>
          </button>

          {hasUnsavedChanges && (
            <button
              type="button"
              onClick={handleDiscardDraft}
              disabled={isStreaming || isSavingSession}
              className="min-h-11 inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-rose-50 hover:text-rose-600 hover:border-rose-200 text-slate-600 text-sm font-semibold transition-colors disabled:opacity-50 cursor-pointer"
            >
              <TrashIcon className="w-4 h-4" />
              <span className="hidden sm:inline">Discard</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => void handleSaveCurrentSession()}
            disabled={
              (messages.length === 0 && pinnedQuotes.length === 0) ||
              !hasUnsavedChanges ||
              isStreaming ||
              isSavingSession
            }
            className="min-h-11 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-primary hover:bg-primary-dark text-white text-sm font-semibold transition-colors shadow-sm disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
          >
            <BookmarkIcon className="w-4 h-4" />
            <span>{isSavingSession ? 'Saving...' : 'Save Session'}</span>
          </button>
        </div>
      </div>

      {/* Main Split Workspace: History/Pinned Sidebar (Desktop) OR Proper Full-Width Mobile/Tablet Switchable Panel */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        <ConsultationSidebar
          dataTour={isDesktop ? 'library-consult-sidebar' : undefined}
          sessions={filteredSessions}
          totalSessionsCount={sessions.length}
          activeSessionId={activeSession?.id || null}
          isLoadingSessions={isLoadingSessions}
          searchQuery={historySearch}
          onSearchChange={setHistorySearch}
          onNewChat={() => void handleNewChat()}
          onSelectSession={(s) => void handleSelectSession(s)}
          onRenameSession={handleRenameSession}
          onToggleFavorite={handleToggleFavorite}
          onDeleteSession={handleDeleteSession}
          isMobileDrawerOpen={false}
          onCloseMobileDrawer={() => setMobileView('chat')}
          pinnedQuotes={allPinnedQuotes}
          onTogglePinQuote={handleTogglePinQuote}
          onInspectPinnedQuote={(pq) => setSelectedPinnedQuote(pq)}
          onVerifyInPdf={(quote, pageHint, topic) =>
            void handleVerifyInPdf(quote, pageHint, topic)
          }
          canVerifyPdf={canVerifyPdf}
          activeTab={sidebarTab}
          onTabChange={setSidebarTab}
        />

        {mobileView !== 'chat' && (
          <div
            data-tour={!isDesktop ? 'library-consult-sidebar' : undefined}
            className="flex-1 min-w-0 flex flex-col lg:hidden overflow-hidden"
          >
            <ConsultationSidebar
              renderAsMobilePanel={true}
              sessions={filteredSessions}
              totalSessionsCount={sessions.length}
              activeSessionId={activeSession?.id || null}
              isLoadingSessions={isLoadingSessions}
              searchQuery={historySearch}
              onSearchChange={setHistorySearch}
              onNewChat={() => {
                void handleNewChat();
                setMobileView('chat');
              }}
              onSelectSession={async (s) => {
                const switched = await handleSelectSession(s);
                if (switched) setMobileView('chat');
              }}
              onRenameSession={handleRenameSession}
              onToggleFavorite={handleToggleFavorite}
              onDeleteSession={handleDeleteSession}
              isMobileDrawerOpen={false}
              onCloseMobileDrawer={() => setMobileView('chat')}
              pinnedQuotes={allPinnedQuotes}
              onTogglePinQuote={handleTogglePinQuote}
              onInspectPinnedQuote={(pq) => setSelectedPinnedQuote(pq)}
              onVerifyInPdf={(quote, pageHint, topic) =>
                void handleVerifyInPdf(quote, pageHint, topic)
              }
              canVerifyPdf={canVerifyPdf}
              activeTab={mobileView === 'pinned' ? 'pinned' : 'history'}
              onTabChange={(tab) => {
                setSidebarTab(tab);
                setMobileView(tab);
              }}
            />
          </div>
        )}

        <main
          className={`flex-1 min-w-0 flex-col bg-white overflow-hidden ${
            mobileView !== 'chat' ? 'hidden lg:flex' : 'flex'
          }`}
        >
          <ConsultationMessageList
            collection={collection}
            messages={messages}
            isLoadingContext={isLoadingContext}
            isStreaming={isStreaming}
            onSelectStarterPrompt={(prompt) => void handleSendMessage(prompt)}
            pinnedQuotes={allPinnedQuotes}
            onTogglePinQuote={handleTogglePinQuote}
            onVerifyInPdf={(quote, pageHint, topic) =>
              void handleVerifyInPdf(quote, pageHint, topic)
            }
            canVerifyPdf={canVerifyPdf}
          />

          <ConsultationComposer
            value={composerInput}
            onChange={setComposerInput}
            onSend={() => void handleSendMessage()}
            onStop={handleStopStreaming}
            isStreaming={isStreaming}
            isDisabled={isLoadingContext}
            mode={composerMode}
            onModeChange={setComposerMode}
          />
        </main>
      </div>

      {selectedPinnedQuote && selectedPinnedMeta && (
        <PinnedQuoteModal
          quote={selectedPinnedQuote}
          sourceSession={selectedPinnedMeta.session}
          isCurrentActiveSession={selectedPinnedMeta.isCurrentActive}
          canVerifyPdf={canVerifyPdf}
          fullText={fullText}
          onClose={() => {
            if (!isDemoMode) setSelectedPinnedQuote(null);
          }}
          onVerifyInPdf={(quote, pageHint, topic) =>
            void handleVerifyInPdf(quote, pageHint, topic)
          }
          onOpenSession={handleOpenSessionFromPinnedQuote}
          onUnpinQuote={handleTogglePinQuote}
        />
      )}

      {fallbackPdfState &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed inset-0 xeenaps-pdf-overlay overflow-hidden">
            <React.Suspense
              fallback={<DocumentViewerLoader className="w-full h-full" />}
            >
              <UnifiedDocumentViewer
                kind={fallbackPdfState.kind}
                source={fallbackPdfState.source}
                title={collection.title}
                libraryId={collection.id}
                initialPage={fallbackPdfState.initialPage}
                targetQuote={fallbackPdfState.targetQuote}
                targetTopic={fallbackPdfState.targetTopic}
                onClose={() => setFallbackPdfState(null)}
              />
            </React.Suspense>
          </div>,
          document.body
        )}
    </div>
  );
};

export default ConsultationGallery;
