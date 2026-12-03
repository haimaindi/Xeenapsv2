import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
// @ts-ignore
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import Swal from 'sweetalert2';
import {
  BookOpen,
  ChevronLeft,
  FileText,
  Loader2,
  Pin,
  Plus,
  RefreshCw,
  Save,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import {
  LibraryItem,
  NoteAttachment,
  NoteColorTheme,
  NoteContent,
  NoteItem,
} from '@logic/types';
import { fetchLibraryItemByIdFromSupabase } from '@logic/services/LibrarySupabaseService';
import {
  createSafeNoteUuid,
  deleteNoteComplete,
  deleteUploadedNoteAttachment,
  fetchNoteById,
  fetchNoteContent,
  saveNote,
  uploadNoteAttachment,
} from '@logic/services/NoteService';
import {
  XEENAPS_SWAL_CONFIG,
  showXeenapsDeleteConfirm,
  showXeenapsToast,
} from '@logic/utils';
import { formatShortNoteDate, getNoteThemeOptions } from './utils/noteMediaUtils';
import { NoteRichEditor, QuickAttachmentRequestType } from './components/NoteRichEditor';
import {
  AttachmentComposerTab,
  NoteAttachmentsBar,
  StagedLocalAttachmentFile,
} from './components/NoteAttachmentsBar';
import { NoteLibraryPickerModal } from './components/NoteLibraryPickerModal';
import { isDemoLibraryId } from '@modules/library/libraryDemoFixtures';
import { DEMO_LIBRARY_ITEMS } from '@modules/library/useLibraryTourDemo';

interface NoteEditorRouteState {
  note?: NoteItem;
  collectionTitle?: string;
  returnPath?: string;
  returnState?: any;
  originSource?: string;
}

const promptUnsavedNoteAction = async (): Promise<'save' | 'discard' | 'cancel'> => {
  const result = await Swal.fire({
    ...XEENAPS_SWAL_CONFIG,
    icon: 'warning',
    title: 'Unsaved Note Changes',
    text: 'You have unsaved edits in this note. Would you like to save them before leaving?',
    showDenyButton: true,
    showCancelButton: true,
    confirmButtonText: 'Save',
    denyButtonText: 'Discard',
    cancelButtonText: 'Cancel',
    customClass: {
      ...XEENAPS_SWAL_CONFIG.customClass,
      confirmButton:
        'bg-primary text-white px-5 py-2.5 rounded-xl font-bold text-xs hover:bg-primary-dark transition-colors border-none outline-none cursor-pointer',
      denyButton:
        'bg-rose-600 text-white px-5 py-2.5 rounded-xl font-bold text-xs hover:bg-rose-700 transition-colors border-none outline-none cursor-pointer',
      cancelButton:
        'bg-slate-100 text-slate-600 px-5 py-2.5 rounded-xl font-bold text-xs hover:bg-slate-200 transition-colors border-none outline-none cursor-pointer',
    },
  });
  if (result.isConfirmed) return 'save';
  if (result.isDenied) return 'discard';
  return 'cancel';
};

export const NoteEditorPage: React.FC<{
  libraryItems?: LibraryItem[];
  demoCollectionId?: string;
  demoNote?: NoteItem;
  demoContent?: NoteContent;
  onBackOverride?: () => void;
}> = ({
  libraryItems = [],
  demoCollectionId,
  demoNote,
  demoContent,
  onBackOverride,
}) => {
  const { id: routeCollectionId, noteId: routeNoteId } = useParams<{
    id?: string;
    noteId?: string;
  }>();
  const navigate = useNavigate();
  const location = useLocation();
  const routeState = (location.state as NoteEditorRouteState | null) || null;

  const lockedCollectionId = (demoCollectionId || routeCollectionId || '').trim();
  const isLibraryScoped = Boolean(lockedCollectionId);
  const isDemoMode = Boolean(demoNote || isDemoLibraryId(lockedCollectionId));
  const isNewMode =
    !demoNote &&
    (!routeNoteId ||
      routeNoteId === 'new' ||
      location.pathname.endsWith('/new'));

  const returnMetaRef = useRef<NoteEditorRouteState>({
    returnPath: routeState?.returnPath,
    returnState: routeState?.returnState,
    originSource: routeState?.originSource,
    collectionTitle: routeState?.collectionTitle,
  });

  useEffect(() => {
    const incoming = location.state as NoteEditorRouteState | null;
    if (incoming) {
      if (incoming.returnPath) returnMetaRef.current.returnPath = incoming.returnPath;
      if (incoming.returnState !== undefined) returnMetaRef.current.returnState = incoming.returnState;
      if (incoming.originSource) returnMetaRef.current.originSource = incoming.originSource;
      if (incoming.collectionTitle) returnMetaRef.current.collectionTitle = incoming.collectionTitle;
    }
  }, [location.state]);

  const [lockedCollectionTitle, setLockedCollectionTitle] = useState<string>(() => {
    if (!lockedCollectionId) return '';
    return (
      routeState?.collectionTitle ||
      libraryItems.find((i) => i.id === lockedCollectionId)?.title ||
      ''
    );
  });

  useEffect(() => {
    if (!lockedCollectionId) {
      setLockedCollectionTitle('');
      return;
    }
    if (isDemoLibraryId(lockedCollectionId)) {
      setLockedCollectionTitle(DEMO_LIBRARY_ITEMS[0].title);
      return;
    }
    const localTitle =
      routeState?.collectionTitle ||
      libraryItems.find((i) => i.id === lockedCollectionId)?.title;
    if (localTitle) {
      setLockedCollectionTitle(localTitle);
      return;
    }
    let cancelled = false;
    void fetchLibraryItemByIdFromSupabase(lockedCollectionId).then((fetched) => {
      if (!cancelled && fetched?.title) {
        setLockedCollectionTitle(fetched.title);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [lockedCollectionId, routeState?.collectionTitle, libraryItems]);

  const [note, setNote] = useState<NoteItem | null>(null);
  const [isExistingSaved, setIsExistingSaved] = useState(false);
  const [isLoadingNote, setIsLoadingNote] = useState(true);
  const [notFoundError, setNotFoundError] = useState(false);

  const [label, setLabel] = useState('');
  const [collectionId, setCollectionId] = useState('');
  const [collectionTitle, setCollectionTitle] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [tagDraft, setTagDraft] = useState('');
  const [noteColor, setNoteColor] = useState<NoteColorTheme>('default');
  const [isFavorite, setIsFavorite] = useState(false);
  const [description, setDescription] = useState('');
  const [attachments, setAttachments] = useState<NoteAttachment[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isLibraryPickerOpen, setIsLibraryPickerOpen] = useState(false);
  const [requestedTab, setRequestedTab] = useState<{
    tab: AttachmentComposerTab;
    nonce: number;
  } | null>(null);

  const baselineRef = useRef<{
    label: string;
    collectionId: string;
    tagsKey: string;
    noteColor: NoteColorTheme;
    isFavorite: boolean;
    description: string;
    attachmentsKey: string;
  }>({
    label: '',
    collectionId: '',
    tagsKey: '[]',
    noteColor: 'default',
    isFavorite: false,
    description: '',
    attachmentsKey: '[]',
  });

  const sessionUploadedFilesRef = useRef<NoteAttachment[]>([]);
  const pendingDeleteFilesRef = useRef<NoteAttachment[]>([]);
  const [pendingFiles, setPendingFiles] = useState<Record<string, StagedLocalAttachmentFile>>({});
  const pendingFilesRef = useRef<Record<string, StagedLocalAttachmentFile>>({});

  const revokeAllPendingPreviews = useCallback(() => {
    const current = pendingFilesRef.current;
    Object.values(current).forEach((entry) => {
      if (entry.previewUrl) {
        URL.revokeObjectURL(entry.previewUrl);
      }
    });
    pendingFilesRef.current = {};
    setPendingFiles({});
  }, []);

  useEffect(() => {
    return () => {
      revokeAllPendingPreviews();
    };
  }, [revokeAllPendingPreviews]);

  const applyHydratedState = useCallback(
    (targetNote: NoteItem, content: NoteContent, savedFlag: boolean) => {
      const initLabel = targetNote.label || '';
      const initCollId = lockedCollectionId || targetNote.collectionId || '';
      const initCollTitle = lockedCollectionId
        ? lockedCollectionTitle || targetNote.collectionTitle || ''
        : targetNote.collectionTitle || '';
      const initTags = Array.isArray(targetNote.tags) ? targetNote.tags : [];
      const initColor: NoteColorTheme = targetNote.noteColor || 'default';
      const initFav = Boolean(targetNote.isFavorite);
      const initDesc = content.description || '';
      const initAtts = Array.isArray(content.attachments) ? content.attachments : [];

      revokeAllPendingPreviews();
      setNote(targetNote);
      setIsExistingSaved(savedFlag);
      setLabel(initLabel);
      setCollectionId(initCollId);
      setCollectionTitle(initCollTitle);
      setTags(initTags);
      setTagDraft('');
      setNoteColor(initColor);
      setIsFavorite(initFav);
      setDescription(initDesc);
      setAttachments(initAtts);
      setRequestedTab(null);

      baselineRef.current = {
        label: initLabel,
        collectionId: initCollId,
        tagsKey: JSON.stringify(initTags),
        noteColor: initColor,
        isFavorite: initFav,
        description: initDesc,
        attachmentsKey: JSON.stringify(initAtts),
      };

      sessionUploadedFilesRef.current = [];
      pendingDeleteFilesRef.current = [];
    },
    [lockedCollectionId, lockedCollectionTitle, revokeAllPendingPreviews]
  );

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;

    const hydrate = async () => {
      setNotFoundError(false);

      if (demoNote && demoContent) {
        applyHydratedState(demoNote, demoContent, true);
        setIsLoadingNote(false);
        return;
      }

      if (isNewMode) {
        const nowIso = new Date().toISOString();
        const draft: NoteItem = {
          id: createSafeNoteUuid(),
          collectionId: lockedCollectionId || '',
          collectionTitle: lockedCollectionTitle || '',
          label: '',
          previewText: '',
          tags: [],
          noteColor: 'default',
          attachmentsCount: 0,
          noteJsonId: '',
          storageNodeUrl: '',
          isFavorite: false,
          isUsed: false,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        applyHydratedState(draft, { description: '', attachments: [] }, false);
        setIsLoadingNote(false);
        return;
      }

      setIsLoadingNote(true);
      try {
        let targetNote =
          routeState?.note && routeState.note.id === routeNoteId
            ? routeState.note
            : null;

        if (!targetNote && routeNoteId) {
          targetNote = await fetchNoteById(routeNoteId);
        }

        if (cancelled || controller.signal.aborted) return;

        if (!targetNote) {
          setNotFoundError(true);
          setIsLoadingNote(false);
          return;
        }

        let loadedContent = targetNote.contentJson || null;
        if (!loadedContent) {
          loadedContent = await fetchNoteContent(
            targetNote,
            targetNote.storageNodeUrl,
            controller.signal
          );
        }

        if (cancelled || controller.signal.aborted) return;

        applyHydratedState(
          targetNote,
          loadedContent || { description: '', attachments: [] },
          true
        );
      } catch (err: any) {
        if (err?.name !== 'AbortError' && !cancelled) {
          showXeenapsToast('warning', 'Loaded empty fallback because note content could not be read.');
        }
      } finally {
        if (!cancelled) {
          setIsLoadingNote(false);
        }
      }
    };

    void hydrate();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [
    isNewMode,
    routeNoteId,
    lockedCollectionId,
    routeState?.note,
    demoNote,
    demoContent,
    applyHydratedState,
  ]);

  useEffect(() => {
    if (lockedCollectionId && lockedCollectionTitle) {
      setCollectionId(lockedCollectionId);
      setCollectionTitle(lockedCollectionTitle);
    }
  }, [lockedCollectionId, lockedCollectionTitle]);

  const contentDirty = useMemo(() => {
    if (!note || isLoadingNote) return false;
    return (
      description !== baselineRef.current.description ||
      JSON.stringify(attachments) !== baselineRef.current.attachmentsKey
    );
  }, [note, isLoadingNote, description, attachments]);

  const isDirty = useMemo(() => {
    if (!note || isLoadingNote) return false;
    return (
      contentDirty ||
      label !== baselineRef.current.label ||
      collectionId !== baselineRef.current.collectionId ||
      JSON.stringify(tags) !== baselineRef.current.tagsKey ||
      noteColor !== baselineRef.current.noteColor ||
      isFavorite !== baselineRef.current.isFavorite
    );
  }, [
    note,
    isLoadingNote,
    contentDirty,
    label,
    collectionId,
    tags,
    noteColor,
    isFavorite,
  ]);

  const handleSelectCollection = (selected: { id: string; title: string } | null) => {
    if (!selected) {
      setCollectionId('');
      setCollectionTitle('');
      return;
    }
    setCollectionId(selected.id);
    setCollectionTitle(selected.title);
  };

  const commitTagDraft = () => {
    const cleaned = tagDraft.replace(/,/g, '').trim();
    if (!cleaned) {
      setTagDraft('');
      return;
    }
    if (!tags.some((t) => t.toLowerCase() === cleaned.toLowerCase())) {
      setTags((prev) => [...prev, cleaned].slice(0, 12));
    }
    setTagDraft('');
  };

  const cleanupTempUploadsOnDiscard = useCallback(async () => {
    const temps = [...sessionUploadedFilesRef.current];
    sessionUploadedFilesRef.current = [];
    revokeAllPendingPreviews();
    for (const att of temps) {
      await deleteUploadedNoteAttachment(att);
    }
  }, [revokeAllPendingPreviews]);

  const lastSavedItemRef = useRef<NoteItem | null>(null);

  const handleSaveInternal = useCallback(
    async (options?: { skipPostSaveNavigate?: boolean }): Promise<boolean> => {
      if (!note || isSaving || isLoadingNote) return false;
      if (isDemoMode) {
        showXeenapsToast('info', 'Demo preview: Note edits in the tour sandbox are temporary.');
        return true;
      }
      setIsSaving(true);
      const newlyUploadedBatch: NoteAttachment[] = [];
      try {
        const resolvedAttachments: NoteAttachment[] = [];
        const uploadedIds: string[] = [];

        for (const att of attachments) {
          const staged = att.id ? pendingFilesRef.current[att.id] : undefined;
          if (att.type === 'FILE' && !att.fileId && staged) {
            const uploaded = await uploadNoteAttachment(staged.file);
            if (!uploaded) {
              // Rollback any files uploaded so far in this save attempt
              for (const rollbackAtt of newlyUploadedBatch) {
                await deleteUploadedNoteAttachment(rollbackAtt).catch(() => {});
              }
              showXeenapsToast('error', `Failed to upload "${att.label}". Verify Storage settings first.`);
              return false;
            }
            const persistedAtt: NoteAttachment = {
              id: att.id,
              type: 'FILE',
              label: att.label || staged.file.name,
              fileId: uploaded.fileId,
              nodeId: uploaded.nodeId,
              nodeUrl: uploaded.nodeUrl,
              mimeType: uploaded.mimeType,
              sizeBytes: uploaded.sizeBytes,
            };
            newlyUploadedBatch.push(persistedAtt);
            if (att.id) uploadedIds.push(att.id);
            resolvedAttachments.push(persistedAtt);
          } else {
            resolvedAttachments.push(att);
          }
        }

        const finalTags = tagDraft.trim()
          ? Array.from(
              new Set([...tags, tagDraft.replace(/,/g, '').trim()].filter(Boolean))
            ).slice(0, 12)
          : tags;

        const draftItem: NoteItem = {
          ...note,
          label: label.trim() || 'Untitled Note',
          collectionId: lockedCollectionId || collectionId || '',
          collectionTitle: lockedCollectionId
            ? lockedCollectionTitle || collectionTitle || ''
            : collectionTitle || '',
          tags: finalTags,
          noteColor,
          isFavorite,
        };

        const res = await saveNote(
          draftItem,
          { description, attachments: resolvedAttachments },
          { contentDirty: contentDirty || newlyUploadedBatch.length > 0 }
        );

        if (!res) {
          for (const rollbackAtt of newlyUploadedBatch) {
            await deleteUploadedNoteAttachment(rollbackAtt).catch(() => {});
          }
          showXeenapsToast('error', 'Failed to save note.');
          return false;
        }

        if (uploadedIds.length > 0) {
          const nextPending = { ...pendingFilesRef.current };
          for (const uid of uploadedIds) {
            const entry = nextPending[uid];
            if (entry?.previewUrl) URL.revokeObjectURL(entry.previewUrl);
            delete nextPending[uid];
          }
          pendingFilesRef.current = nextPending;
          setPendingFiles(nextPending);
          setAttachments(resolvedAttachments);
        }

        const toDelete = [...pendingDeleteFilesRef.current];
        pendingDeleteFilesRef.current = [];
        sessionUploadedFilesRef.current = [];
        if (toDelete.length > 0) {
          await Promise.allSettled(toDelete.map((att) => deleteUploadedNoteAttachment(att)));
        }

        lastSavedItemRef.current = res.item;
        setNote(res.item);
        setIsExistingSaved(true);
        baselineRef.current = {
          label: res.item.label,
          collectionId: res.item.collectionId,
          tagsKey: JSON.stringify(finalTags),
          noteColor,
          isFavorite,
          description,
          attachmentsKey: JSON.stringify(resolvedAttachments),
        };
        if (tagDraft.trim()) {
          setTags(finalTags);
          setTagDraft('');
        }
        (window as any).xeenapsIsDirty = false;
        showXeenapsToast(
          'success',
          res.savedToDb ? 'Note saved.' : 'Note saved to local cache.'
        );

        if (isNewMode && !options?.skipPostSaveNavigate) {
          const targetRoute = isLibraryScoped
            ? `/library/${lockedCollectionId}/notes/${res.item.id}`
            : `/notebook/${res.item.id}`;
          navigate(targetRoute, {
            replace: true,
            state: {
              note: res.item,
              collectionTitle: lockedCollectionTitle || res.item.collectionTitle,
              returnPath: returnMetaRef.current.returnPath,
              returnState: returnMetaRef.current.returnState,
              originSource: returnMetaRef.current.originSource,
            },
          });
        }

        return true;
      } finally {
        setIsSaving(false);
      }
    },
    [
      note,
      isSaving,
      isLoadingNote,
      tagDraft,
      tags,
      label,
      lockedCollectionId,
      collectionId,
      lockedCollectionTitle,
      collectionTitle,
      noteColor,
      isFavorite,
      description,
      attachments,
      contentDirty,
      isNewMode,
      isLibraryScoped,
      navigate,
    ]
  );

  const confirmLeaveEditor = useCallback(
    async (options?: { skipPostSaveNavigate?: boolean }): Promise<boolean> => {
      if (!isDirty) return true;
      const decision = await promptUnsavedNoteAction();
      if (decision === 'cancel') return false;
      if (decision === 'save') {
        return await handleSaveInternal(options);
      }
      await cleanupTempUploadsOnDiscard();
      (window as any).xeenapsIsDirty = false;
      return true;
    },
    [isDirty, handleSaveInternal, cleanupTempUploadsOnDiscard]
  );

  useEffect(() => {
    if (isDemoMode) {
      (window as any).xeenapsIsDirty = false;
      (window as any).xeenapsConfirmLeaveIfDirty = null;
      return;
    }

    (window as any).xeenapsIsDirty = isDirty;
    (window as any).xeenapsConfirmLeaveIfDirty = isDirty ? confirmLeaveEditor : null;

    if (!isDirty) {
      return () => {
        (window as any).xeenapsIsDirty = false;
        (window as any).xeenapsConfirmLeaveIfDirty = null;
      };
    }

    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
      return '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      (window as any).xeenapsIsDirty = false;
      (window as any).xeenapsConfirmLeaveIfDirty = null;
    };
  }, [isDemoMode, isDirty, confirmLeaveEditor]);

  const navigateBackToDashboard = useCallback(() => {
    if (isLibraryScoped) {
      navigate(`/library/${lockedCollectionId}/notes`, {
        replace: true,
        state: {
          returnPath: returnMetaRef.current.returnPath,
          returnState: returnMetaRef.current.returnState,
          originSource: returnMetaRef.current.originSource,
        },
      });
      return;
    }
    navigate('/notebook', { replace: true });
  }, [isLibraryScoped, lockedCollectionId, navigate]);

  const handleRequestBack = async () => {
    if (onBackOverride) {
      onBackOverride();
      return;
    }
    const ok = await confirmLeaveEditor();
    if (ok) {
      navigateBackToDashboard();
    }
  };

  const effectiveCollectionId = (lockedCollectionId || collectionId || '').trim();
  const effectiveCollectionTitle =
    (lockedCollectionId ? lockedCollectionTitle : collectionTitle) ||
    libraryItems.find((i) => i.id === effectiveCollectionId)?.title ||
    '';

  const handleOpenLinkedLibrary = async () => {
    if (isDemoMode) {
      showXeenapsToast('info', 'Demo preview: This note stays linked to its parent Library item.');
      return;
    }
    if (!effectiveCollectionId) {
      if (!isLibraryScoped) {
        setIsLibraryPickerOpen(true);
      }
      return;
    }

    lastSavedItemRef.current = null;
    if (isDirty) {
      const ok = await confirmLeaveEditor({ skipPostSaveNavigate: true });
      if (!ok) return;
    }

    const savedItem = lastSavedItemRef.current;
    const resolvedFromPath = savedItem
      ? isLibraryScoped
        ? `/library/${lockedCollectionId}/notes/${savedItem.id}`
        : `/notebook/${savedItem.id}`
      : isNewMode
      ? isLibraryScoped
        ? `/library/${lockedCollectionId}/notes`
        : '/notebook'
      : location.pathname;

    const resolvedFromState = {
      note: savedItem || (!isNewMode ? note : undefined),
      collectionTitle: effectiveCollectionTitle,
      returnPath: returnMetaRef.current.returnPath,
      returnState: returnMetaRef.current.returnState,
      originSource: returnMetaRef.current.originSource,
    };

    const matchedLibItem = libraryItems.find((i) => i.id === effectiveCollectionId);

    navigate('/library', {
      state: {
        openItemId: effectiveCollectionId,
        ...(matchedLibItem ? { openItem: matchedLibItem } : {}),
        fromPath: resolvedFromPath,
        fromState: resolvedFromState,
      },
    });
  };

  const handleDeleteNote = async () => {
    if (!note || !isExistingSaved || isDeleting) return;
    if (isDemoMode) {
      showXeenapsToast('info', 'Demo preview: Sample notes cannot be deleted during the tour.');
      return;
    }
    const confirmed = await showXeenapsDeleteConfirm(1);
    if (!confirmed) return;
    setIsDeleting(true);
    try {
      await cleanupTempUploadsOnDiscard();
      const ok = await deleteNoteComplete({
        ...note,
        contentJson: { description, attachments },
      });
      if (!ok) {
        showXeenapsToast('error', 'Failed to delete note.');
        return;
      }
      (window as any).xeenapsIsDirty = false;
      (window as any).xeenapsConfirmLeaveIfDirty = null;
      showXeenapsToast('success', 'Note deleted.');
      navigateBackToDashboard();
    } finally {
      setIsDeleting(false);
    }
  };

  const themeOptions = getNoteThemeOptions();

  if (notFoundError) {
    return (
      <div className="w-full max-w-3xl mx-auto py-12 px-4 text-center space-y-3">
        <h2 className="text-lg font-extrabold text-primary">Note Not Found</h2>
        <p className="text-xs text-slate-500">
          This note may have been deleted or moved.
        </p>
        <button
          type="button"
          onClick={navigateBackToDashboard}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary text-white text-xs font-bold hover:bg-primary-dark transition-colors cursor-pointer"
        >
          <ChevronLeft className="w-4 h-4" />
          <span>Back to Notes</span>
        </button>
      </div>
    );
  }

  return (
    <div data-tour="library-notes-editor" className="flex flex-col min-h-full bg-white">
      <div className="sticky top-0 z-20 bg-white/95 backdrop-blur-sm border-b border-slate-200 px-3 md:px-5 py-2.5 space-y-2">
        <div
          data-tour="notebook-editor-topbar"
          className="flex items-center justify-between gap-2"
        >
          <button
            type="button"
            onClick={() => void handleRequestBack()}
            className="min-h-11 inline-flex items-center gap-1 px-3 py-2 rounded-xl text-primary hover:bg-slate-100 transition-colors text-sm font-bold shrink-0 cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4 shrink-0" />
            <span>Back</span>
          </button>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <div className="hidden sm:flex items-center gap-1.5 px-2.5 min-h-11 rounded-xl bg-slate-50 border border-slate-200">
              {themeOptions.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setNoteColor(opt.id)}
                  title={opt.label}
                  aria-label={`Color ${opt.label}`}
                  className={`w-5 h-5 rounded-full border transition-transform cursor-pointer ${opt.swatchClass} ${
                    noteColor === opt.id ? 'ring-2 ring-primary ring-offset-1 scale-110' : ''
                  }`}
                />
              ))}
            </div>

            <button
              type="button"
              onClick={() => setIsFavorite((prev) => !prev)}
              className={`min-h-11 inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-sm font-semibold transition-colors shrink-0 cursor-pointer ${
                isFavorite
                  ? 'bg-primary text-white border-primary'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
              title={isFavorite ? 'Unpin Note' : 'Pin Note'}
            >
              <Pin className="w-4 h-4 shrink-0" />
              <span>{isFavorite ? 'Pinned' : 'Pin'}</span>
            </button>

            {isExistingSaved && (
              <button
                type="button"
                onClick={() => void handleDeleteNote()}
                disabled={isDeleting || isSaving}
                className="min-h-11 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-rose-200 bg-white text-rose-600 hover:bg-rose-50 text-sm font-semibold transition-colors disabled:opacity-50 shrink-0 cursor-pointer"
                title="Delete Note"
                aria-label="Delete Note"
              >
                <Trash2 className="w-4 h-4 shrink-0" />
                <span className="hidden sm:inline">Delete</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => void handleSaveInternal()}
              disabled={isSaving || isLoadingNote}
              className="min-h-11 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary text-white hover:bg-primary-dark text-sm font-bold shadow-sm transition-colors disabled:opacity-60 shrink-0 cursor-pointer"
            >
              {isSaving ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                  <span>Saving...</span>
                </>
              ) : (
                <>
                  <Save className="w-4 h-4 shrink-0" />
                  <span>Save</span>
                </>
              )}
            </button>
          </div>
        </div>

        {(effectiveCollectionId || !isLibraryScoped) && (
          <div
            data-tour="notebook-editor-link-bar"
            className="w-full flex items-center gap-2"
          >
            {effectiveCollectionId ? (
              <>
                <button
                  type="button"
                  onClick={() => void handleOpenLinkedLibrary()}
                  title="Open Linked Library Detail"
                  className="flex-1 min-w-0 min-h-11 inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50/80 hover:bg-sky-50/70 hover:border-primary/40 text-sm font-semibold text-primary transition-colors cursor-pointer"
                >
                  <BookOpen className="w-4 h-4 text-primary shrink-0" />
                  <span className="truncate">
                    {effectiveCollectionTitle || 'Linked Collection'}
                  </span>
                </button>

                {!isLibraryScoped && (
                  <button
                    type="button"
                    onClick={() => {
                      if (isDemoMode) {
                        showXeenapsToast('info', 'Demo preview: Linked library picker stays fixed during the tour.');
                        return;
                      }
                      setIsLibraryPickerOpen(true);
                    }}
                    title="Change Linked Library"
                    aria-label="Change Linked Library"
                    className="min-h-11 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 hover:border-primary/40 text-slate-700 hover:text-primary text-sm font-semibold transition-colors shrink-0 cursor-pointer"
                  >
                    <RefreshCw className="w-4 h-4 shrink-0" />
                    <span>Change</span>
                  </button>
                )}
              </>
            ) : (
              <button
                type="button"
                onClick={() => {
                  if (isDemoMode) {
                    showXeenapsToast('info', 'Demo preview: Linked library picker stays fixed during the tour.');
                    return;
                  }
                  setIsLibraryPickerOpen(true);
                }}
                title="Link to Library Collection"
                className="w-full min-h-11 inline-flex items-center justify-between gap-2 px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50/70 hover:bg-white hover:border-primary/40 text-sm font-semibold text-slate-600 hover:text-primary transition-colors cursor-pointer"
              >
                <span className="inline-flex items-center gap-2 min-w-0">
                  <FileText className="w-4 h-4 text-slate-400 shrink-0" />
                  <span className="truncate">Standalone Note</span>
                </span>
                <span className="inline-flex items-center gap-1.5 text-primary shrink-0">
                  <RefreshCw className="w-4 h-4 shrink-0" />
                  <span>Link to Library</span>
                </span>
              </button>
            )}
          </div>
        )}
      </div>

      <div className="w-full max-w-5xl mx-auto px-3 sm:px-6 md:px-10 py-5 md:py-7 space-y-4">
        {isLoadingNote || !note ? (
          <div className="space-y-4 py-2">
            <div className="h-9 w-2/3 rounded-xl bg-slate-100 animate-pulse" />
            <div className="h-5 w-1/3 rounded-lg bg-slate-100 animate-pulse" />
            <div className="h-72 rounded-xl bg-slate-100 animate-pulse" />
          </div>
        ) : (
          <>
            <div data-tour="notebook-editor-title-tags" className="space-y-3">
              <input
                type="text"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="Untitled Note"
                className="w-full text-xl md:text-2xl font-bold text-primary tracking-tight placeholder-slate-300 bg-transparent border-none outline-none"
              />

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="inline-flex items-center gap-1 text-slate-400 mr-0.5">
                    <Tag className="w-3.5 h-3.5" />
                    <span>Tags:</span>
                  </span>

                  {tags.map((tag) => (
                    <span
                      key={tag}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-medium"
                    >
                      <span>#{tag}</span>
                      <button
                        type="button"
                        onClick={() => setTags((prev) => prev.filter((t) => t !== tag))}
                        className="text-slate-400 hover:text-rose-600 transition-colors cursor-pointer"
                        aria-label={`Remove tag ${tag}`}
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}

                  <div className="inline-flex items-center gap-1">
                    <input
                      type="text"
                      value={tagDraft}
                      onChange={(e) => setTagDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ',') {
                          e.preventDefault();
                          commitTagDraft();
                        }
                      }}
                      onBlur={commitTagDraft}
                      placeholder="Add tag..."
                      className="w-32 min-h-10 px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50/70 text-base font-normal text-slate-700 focus:outline-none focus:bg-white focus:border-primary"
                    />
                    {tagDraft.trim() && (
                      <button
                        type="button"
                        onClick={commitTagDraft}
                        className="min-h-10 min-w-10 inline-flex items-center justify-center rounded-lg bg-slate-100 text-primary hover:bg-slate-200 transition-colors cursor-pointer"
                        title="Add Tag"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>

                {note.updatedAt && (
                  <span className="font-mono text-xs text-slate-400 shrink-0">
                    Updated {formatShortNoteDate(note.updatedAt)}
                  </span>
                )}
              </div>
            </div>

            <div className="flex sm:hidden items-center gap-1.5 min-h-11">
              <span className="text-xs font-semibold text-slate-500 mr-1">Color:</span>
              {themeOptions.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setNoteColor(opt.id)}
                  title={opt.label}
                  aria-label={`Color ${opt.label}`}
                  className="min-h-11 min-w-10 inline-flex items-center justify-center rounded-xl cursor-pointer"
                >
                  <span
                    className={`w-6 h-6 rounded-full border ${opt.swatchClass} ${
                      noteColor === opt.id ? 'ring-2 ring-primary ring-offset-1 scale-110' : ''
                    }`}
                  />
                </button>
              ))}
            </div>

            <div data-tour="notebook-editor-body">
              <NoteRichEditor
                noteKey={note.id}
                value={description}
                onChange={setDescription}
                fullPage={true}
                onRequestAttachmentTab={(tab: QuickAttachmentRequestType) =>
                  setRequestedTab({ tab, nonce: Date.now() })
                }
              />
            </div>

            <div
              data-tour="notebook-editor-attachments"
              className="pt-3 border-t border-slate-200"
            >
              <NoteAttachmentsBar
                attachments={attachments}
                onChange={setAttachments}
                requestedTab={requestedTab}
                pendingFiles={pendingFiles}
                onStageLocalFile={(att, staged) => {
                  if (!att.id) return;
                  const nextMap = { ...pendingFilesRef.current, [att.id]: staged };
                  pendingFilesRef.current = nextMap;
                  setPendingFiles(nextMap);
                }}
                onRemovedPendingFile={(attId) => {
                  const existing = pendingFilesRef.current[attId];
                  if (existing?.previewUrl) {
                    URL.revokeObjectURL(existing.previewUrl);
                  }
                  const nextMap = { ...pendingFilesRef.current };
                  delete nextMap[attId];
                  pendingFilesRef.current = nextMap;
                  setPendingFiles(nextMap);
                }}
                onRemovedS3File={(att) => {
                  const sessionIdx = sessionUploadedFilesRef.current.findIndex(
                    (x) => x.fileId === att.fileId
                  );
                  if (sessionIdx >= 0) {
                    sessionUploadedFilesRef.current.splice(sessionIdx, 1);
                    void deleteUploadedNoteAttachment(att);
                  } else {
                    pendingDeleteFilesRef.current.push(att);
                  }
                }}
              />
            </div>
          </>
        )}
      </div>

      <NoteLibraryPickerModal
        isOpen={isLibraryPickerOpen}
        currentCollectionId={effectiveCollectionId}
        onClose={() => setIsLibraryPickerOpen(false)}
        onSelectCollection={handleSelectCollection}
      />
    </div>
  );
};

export default NoteEditorPage;
