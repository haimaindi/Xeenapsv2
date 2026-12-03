import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
// @ts-ignore
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import Swal from 'sweetalert2';
import { ArrowPathIcon, TrashIcon } from '@heroicons/react/24/outline';
import {
  ResearchVaultItem,
  TracerLog,
  TracerLogAttachment,
  TracerProject,
} from '@logic/types';
import {
  createSafeResearchId,
  deleteProjectNote,
  deleteResearchStorageFile,
  fetchProjectNotes,
  fetchTracerProjectById,
  saveProjectNote,
} from '@logic/services/TracerService';
import { useGuidedTour } from '@logic/context/GuidedTourContext';
import { useRouteTourStarter } from '@logic/hooks/useRouteTourStarter';
import {
  showXeenapsDeleteConfirm,
  showXeenapsToast,
  XEENAPS_SWAL_CONFIG,
} from '@logic/utils';
import {
  FormField,
  FormInput,
  FormPageContainer,
  FormStickyHeader,
} from '@ui/components/common/FormComponents';
import { RichTextEditor } from '@ui/components/common/RichTextEditor';
import ModuleTourHubModal from '@ui/components/common/ModuleTourHubModal';
import TourTriggerButton from '@ui/components/common/TourTriggerButton';
import { ResearchDocumentationFolder } from './components/ResearchDocumentationFolder';
import { ResearchNoteEditorSkeleton } from './components/ResearchPageSkeletons';
import { formatDateTimeDisplay } from './utils/researchHelpers';
import {
  commitStagedVaultUploads,
  isStagedVaultItem,
  revokeStagedVaultItems,
  rollbackUploadedVaultFiles,
  stripTransientVaultFields,
} from './utils/researchVaultStaging';
import {
  DEMO_RESEARCH_NOTES,
  DEMO_RESEARCH_PRIMARY,
  isDemoResearchId,
} from './researchDemoFixtures';
import { RESEARCH_NOTE_EDITOR_TOUR_IDS } from './useResearchTourDemo';

interface NoteEditorRouteState {
  note?: TracerLog;
  project?: TracerProject;
  projectLabel?: string;
}

const getLocalDateTimeInput = (iso?: string): string => {
  const dt = iso ? new Date(iso) : new Date();
  const safe = Number.isNaN(dt.getTime()) ? new Date() : dt;
  const y = safe.getFullYear();
  const m = String(safe.getMonth() + 1).padStart(2, '0');
  const d = String(safe.getDate()).padStart(2, '0');
  const hh = String(safe.getHours()).padStart(2, '0');
  const mm = String(safe.getMinutes()).padStart(2, '0');
  return `${y}-${m}-${d}T${hh}:${mm}`;
};

const normalizeRichHtml = (html: string): string =>
  (html || '')
    .replace(/<p><br><\/p>/gi, '')
    .replace(/<div><br><\/div>/gi, '')
    .trim();

const computeNoteSignature = (
  title: string,
  dateStr: string,
  description: string,
  attachments: ResearchVaultItem[]
): string =>
  JSON.stringify({
    title: title.trim(),
    dateStr: dateStr.trim(),
    description: normalizeRichHtml(description),
    attachments: attachments.map((a) => ({
      id: a.id || '',
      type: a.type,
      label: a.label || '',
      url: a.url || '',
      fileId: a.fileId || '',
      sizeBytes: a.sizeBytes || 0,
      isStaged: isStagedVaultItem(a),
    })),
  });

export const ResearchNoteEditorPage: React.FC = () => {
  const { id, noteId } = useParams<{ id?: string; noteId?: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const routeState = (location.state as NoteEditorRouteState | null) || null;

  const isEditMode = Boolean(noteId && noteId !== 'new');
  const {
    isActive: isTourOpen,
    activeTourId,
    reopenHubRequest,
    clearReopenHubRequest,
  } = useGuidedTour();
  useRouteTourStarter(RESEARCH_NOTE_EDITOR_TOUR_IDS);

  const isTourDemo = Boolean(
    isTourOpen &&
      activeTourId &&
      RESEARCH_NOTE_EDITOR_TOUR_IDS.includes(activeTourId)
  );
  const isDemoMode = isDemoResearchId(id) || isTourDemo;

  const [isTourHubOpen, setIsTourHubOpen] = useState(false);

  const [project, setProject] = useState<TracerProject | null>(() => {
    if (isDemoResearchId(id)) return DEMO_RESEARCH_PRIMARY;
    if (routeState?.project && routeState.project.id === id) return routeState.project;
    return null;
  });

  const seededNote = useMemo<TracerLog | null>(() => {
    if (isDemoResearchId(id)) {
      if (!isEditMode) return null;
      return (
        DEMO_RESEARCH_NOTES.find((n) => n.id === noteId) ||
        DEMO_RESEARCH_NOTES[0] ||
        null
      );
    }
    if (isEditMode && routeState?.note && routeState.note.id === noteId) {
      return routeState.note;
    }
    return null;
  }, [id, noteId, isEditMode, routeState?.note]);

  const [editingNote, setEditingNote] = useState<TracerLog | null>(seededNote);
  const [isLoading, setIsLoading] = useState<boolean>(() => {
    if (isDemoResearchId(id)) return false;
    if (!isEditMode) return false;
    return !(routeState?.note && routeState.note.id === noteId);
  });
  const [notFound, setNotFound] = useState<boolean>(false);

  const [draftTitle, setDraftTitle] = useState<string>(() => seededNote?.title || '');
  const [draftDate, setDraftDate] = useState<string>(() =>
    getLocalDateTimeInput(seededNote?.date || seededNote?.createdAt)
  );
  const [draftDescription, setDraftDescription] = useState<string>(
    () => seededNote?.description || ''
  );
  const [draftAttachments, setDraftAttachments] = useState<ResearchVaultItem[]>(
    () => ((seededNote?.vault_items || []) as ResearchVaultItem[])
  );

  const [baselineSignature, setBaselineSignature] = useState<string>(() =>
    computeNoteSignature(
      seededNote?.title || '',
      getLocalDateTimeInput(seededNote?.date || seededNote?.createdAt),
      seededNote?.description || '',
      (seededNote?.vault_items || []) as ResearchVaultItem[]
    )
  );

  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [saveStatusText, setSaveStatusText] = useState<string>('Saving Note...');

  const draftAttachmentsRef = useRef<ResearchVaultItem[]>(draftAttachments);
  draftAttachmentsRef.current = draftAttachments;
  const removedSavedS3FilesRef = useRef<ResearchVaultItem[]>([]);
  const bypassDirtyGuardRef = useRef<boolean>(false);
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

  // Revoke staged blobs on unmount
  useEffect(() => {
    return () => {
      revokeStagedVaultItems(draftAttachmentsRef.current);
    };
  }, []);

  // Hydrate project + note when entered directly or refreshed
  useEffect(() => {
    if (!id) {
      setNotFound(true);
      setIsLoading(false);
      return;
    }

    if (isDemoResearchId(id)) {
      const demoMatch = isEditMode
        ? DEMO_RESEARCH_NOTES.find((n) => n.id === noteId) ||
          DEMO_RESEARCH_NOTES[0] ||
          null
        : null;
      const dt = getLocalDateTimeInput(demoMatch?.date || demoMatch?.createdAt);
      const atts = (demoMatch?.vault_items || []) as ResearchVaultItem[];
      setProject(DEMO_RESEARCH_PRIMARY);
      setEditingNote(demoMatch);
      setDraftTitle(demoMatch?.title || '');
      setDraftDate(dt);
      setDraftDescription(demoMatch?.description || '');
      setDraftAttachments(atts);
      setBaselineSignature(
        computeNoteSignature(
          demoMatch?.title || '',
          dt,
          demoMatch?.description || '',
          atts
        )
      );
      setNotFound(false);
      setIsLoading(false);
      return;
    }

    let cancelled = false;
    const hasSeedNote = Boolean(
      isEditMode && routeState?.note && routeState.note.id === noteId
    );
    if (isEditMode && !hasSeedNote) {
      setIsLoading(true);
    }
    setNotFound(false);

    void Promise.all([
      project ? Promise.resolve(project) : fetchTracerProjectById(id),
      isEditMode ? fetchProjectNotes(id) : Promise.resolve<TracerLog[]>([]),
    ]).then(([projRes, notesRes]) => {
      if (cancelled) return;
      if (projRes) setProject(projRes);

      if (!isEditMode) {
        setIsLoading(false);
        return;
      }

      const matched = notesRes.find((n) => n.id === noteId);
      if (!matched) {
        if (!hasSeedNote) {
          setNotFound(true);
          setIsLoading(false);
        }
        return;
      }

      // Hydrate fields cleanly only when user hasn't already started editing seeded copy
      if (!hasSeedNote) {
        const dt = getLocalDateTimeInput(matched.date || matched.createdAt);
        const atts = (matched.vault_items || []) as ResearchVaultItem[];
        setEditingNote(matched);
        setDraftTitle(matched.title || '');
        setDraftDate(dt);
        setDraftDescription(matched.description || '');
        setDraftAttachments(atts);
        setBaselineSignature(
          computeNoteSignature(
            matched.title || '',
            dt,
            matched.description || '',
            atts
          )
        );
      } else {
        setEditingNote(matched);
      }
      setIsLoading(false);
    });

    return () => {
      cancelled = true;
    };
  }, [id, noteId, isEditMode]);

  const isDirty = useMemo(() => {
    if (isLoading || notFound || isTourDemo) return false;
    const currentSig = computeNoteSignature(
      draftTitle,
      draftDate,
      draftDescription,
      draftAttachments
    );
    return currentSig !== baselineSignature;
  }, [
    isLoading,
    notFound,
    isTourDemo,
    draftTitle,
    draftDate,
    draftDescription,
    draftAttachments,
    baselineSignature,
  ]);

  const isDirtyRef = useRef<boolean>(false);
  isDirtyRef.current = isDirty;

  const handleRemovedS3File = (removedItem: ResearchVaultItem) => {
    if (isStagedVaultItem(removedItem) || isDemoMode) return;
    if (removedItem.fileId) {
      removedSavedS3FilesRef.current.push(removedItem);
    }
  };

  const handleSaveNote = useCallback(async (): Promise<TracerLog | null> => {
    if (!id || isSaving) return null;
    if (!draftTitle.trim()) {
      showXeenapsToast('warning', 'Please enter a Note Title before saving.');
      return null;
    }

    const parsedDate = draftDate ? new Date(draftDate) : new Date();
    const isoDate = Number.isNaN(parsedDate.getTime())
      ? new Date().toISOString()
      : parsedDate.toISOString();
    const nowIso = new Date().toISOString();

    if (isDemoMode) {
      const cleanAttachments = stripTransientVaultFields(draftAttachments);
      const demoSaved: TracerLog = {
        id: editingNote?.id || createSafeResearchId(),
        projectId: id,
        date: isoDate,
        title: draftTitle.trim(),
        logJsonId: editingNote?.logJsonId || '',
        storageNodeUrl: editingNote?.storageNodeUrl || '',
        description: draftDescription,
        vault_items: cleanAttachments as TracerLogAttachment[],
        createdAt: editingNote?.createdAt || nowIso,
        updatedAt: nowIso,
      };
      revokeStagedVaultItems(draftAttachments);
      setEditingNote(demoSaved);
      setDraftAttachments(cleanAttachments);
      setBaselineSignature(
        computeNoteSignature(
          demoSaved.title,
          draftDate,
          demoSaved.description,
          cleanAttachments
        )
      );
      isDirtyRef.current = false;
      (window as any).xeenapsIsDirty = false;
      showXeenapsToast('success', 'Demo note saved (offline preview).');
      return demoSaved;
    }

    setIsSaving(true);
    setSaveStatusText('Preparing attachments...');
    let newlyUploadedFiles: ResearchVaultItem[] = [];

    try {
      const uploadRes = await commitStagedVaultUploads(
        draftAttachments,
        (status) => setSaveStatusText(status)
      );
      if (!uploadRes.ok) {
        return null;
      }

      newlyUploadedFiles = uploadRes.newlyUploadedFiles;
      setSaveStatusText('Saving note...');

      const committedClean = stripTransientVaultFields(uploadRes.committedItems);
      const nextNote: TracerLog = {
        id: editingNote?.id || createSafeResearchId(),
        projectId: id,
        date: isoDate,
        title: draftTitle.trim(),
        logJsonId: editingNote?.logJsonId || '',
        storageNodeUrl: editingNote?.storageNodeUrl || '',
        description: draftDescription,
        vault_items: committedClean as TracerLogAttachment[],
        createdAt: editingNote?.createdAt || nowIso,
        updatedAt: nowIso,
      };

      const ok = await saveProjectNote(nextNote);
      if (!ok) {
        await rollbackUploadedVaultFiles(newlyUploadedFiles);
        showXeenapsToast('error', 'Failed to save research note.');
        return null;
      }

      if (removedSavedS3FilesRef.current.length > 0) {
        const deletions = removedSavedS3FilesRef.current
          .filter((removed) => Boolean(removed.fileId))
          .map((removed) =>
            deleteResearchStorageFile(
              removed.fileId,
              removed.nodeUrl,
              removed.sizeBytes,
              removed.nodeId
            )
          );
        if (deletions.length > 0) {
          await Promise.allSettled(deletions);
        }
        removedSavedS3FilesRef.current = [];
      }

      setEditingNote(nextNote);
      setDraftAttachments(committedClean);
      setBaselineSignature(
        computeNoteSignature(
          nextNote.title,
          draftDate,
          nextNote.description,
          committedClean
        )
      );
      isDirtyRef.current = false;
      (window as any).xeenapsIsDirty = false;
      showXeenapsToast('success', editingNote ? 'Note updated.' : 'Note saved.');

      if (!isEditMode) {
        bypassDirtyGuardRef.current = true;
        navigate(`/research/${id}/notes/${nextNote.id}`, {
          replace: true,
          state: {
            note: nextNote,
            project: project || routeState?.project,
            projectLabel: project?.label || routeState?.projectLabel,
          },
        });
      }

      return nextNote;
    } finally {
      setIsSaving(false);
      setSaveStatusText('Saving Note...');
    }
  }, [
    id,
    isSaving,
    draftTitle,
    draftDate,
    draftDescription,
    draftAttachments,
    isDemoMode,
    editingNote,
    isEditMode,
    navigate,
    project,
    routeState?.project,
    routeState?.projectLabel,
  ]);

  const confirmLeaveIfDirty = useCallback(async (): Promise<boolean> => {
    if (bypassDirtyGuardRef.current) {
      bypassDirtyGuardRef.current = false;
      return true;
    }
    if (!isDirtyRef.current) return true;

    const res = await Swal.fire({
      ...XEENAPS_SWAL_CONFIG,
      icon: 'question',
      title: 'Unsaved Research Note',
      text: 'You have unsaved changes in this research note. Save before leaving?',
      showCancelButton: true,
      showDenyButton: true,
      confirmButtonText: 'Save & Continue',
      denyButtonText: 'Discard Changes',
      cancelButtonText: 'Cancel',
    });

    if (res.isConfirmed) {
      const saved = await handleSaveNote();
      return Boolean(saved);
    }

    if (res.isDenied) {
      revokeStagedVaultItems(draftAttachmentsRef.current);
      removedSavedS3FilesRef.current = [];
      isDirtyRef.current = false;
      (window as any).xeenapsIsDirty = false;
      return true;
    }

    return false;
  }, [handleSaveNote]);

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
    navigate(`/research/${id || ''}`, {
      state: {
        project: project || routeState?.project,
        activeTab: 'notes',
      },
    });
  };

  const handleDeleteNote = async () => {
    if (!editingNote || isSaving) return;
    const confirmed = await showXeenapsDeleteConfirm(1);
    if (!confirmed) return;

    if (isDemoMode) {
      showXeenapsToast('info', 'Demo mode: Note deletion is disabled in the walkthrough.');
      return;
    }

    const ok = await deleteProjectNote(
      editingNote.id,
      editingNote.vault_items as ResearchVaultItem[]
    );
    if (ok) {
      revokeStagedVaultItems(draftAttachmentsRef.current);
      bypassDirtyGuardRef.current = true;
      isDirtyRef.current = false;
      (window as any).xeenapsIsDirty = false;
      showXeenapsToast('success', 'Note deleted.');
      navigate(`/research/${id || ''}`, {
        replace: true,
        state: {
          project: project || routeState?.project,
          activeTab: 'notes',
        },
      });
    } else {
      showXeenapsToast('error', 'Failed to delete note.');
    }
  };

  if (isLoading) {
    return (
      <FormPageContainer className="pb-16">
        <ResearchNoteEditorSkeleton />
      </FormPageContainer>
    );
  }

  if (notFound) {
    return (
      <FormPageContainer className="pb-16">
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-3 shadow-sm">
          <h2 className="text-lg font-bold text-primary">Research Note Not Found</h2>
          <p className="text-sm text-slate-500">
            The requested research note could not be found in this study project.
          </p>
          <button
            type="button"
            onClick={() =>
              navigate(`/research/${id || ''}`, { state: { activeTab: 'notes' } })
            }
            className="min-h-11 px-4 py-2 rounded-xl bg-primary hover:bg-primary-dark text-white text-sm font-bold cursor-pointer"
          >
            Back to Notes
          </button>
        </div>
      </FormPageContainer>
    );
  }

  const projectDisplayLabel =
    project?.label || project?.title || routeState?.projectLabel || 'Research Project';

  const headerSubtitle = [
    projectDisplayLabel,
    editingNote
      ? `Logged ${formatDateTimeDisplay(editingNote.date || editingNote.createdAt)}`
      : 'New Chronological Field / Supervision Note',
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <FormPageContainer className="pb-16">
      <ModuleTourHubModal
        hubId="research"
        isOpen={isTourHubOpen}
        onClose={() => setIsTourHubOpen(false)}
      />

      <div data-tour="research-note-editor-header">
        <FormStickyHeader
          title={editingNote ? editingNote.title || 'Edit Research Note' : 'New Research Note'}
          subtitle={headerSubtitle}
          onBack={() => void handleBack()}
          actions={
            <div className="flex flex-wrap items-center justify-end gap-2">
              {isDirty && (
                <span className="px-2.5 py-1 rounded-md bg-amber-50 border border-amber-200 text-amber-800 text-xs font-semibold">
                  Unsaved Changes
                </span>
              )}
              <TourTriggerButton
                tourId="research-note-editor-page"
                onClick={() => setIsTourHubOpen(true)}
              />
              {editingNote && (
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => void handleDeleteNote()}
                  className="inline-flex items-center gap-1.5 min-h-11 px-3.5 py-2 rounded-xl border border-rose-200 bg-white hover:bg-rose-50 text-rose-600 text-sm font-bold transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <TrashIcon className="w-4 h-4 shrink-0" />
                  <span>Delete Note</span>
                </button>
              )}
              <button
                type="button"
                disabled={isSaving || !draftTitle.trim()}
                onClick={() => void handleSaveNote()}
                className="inline-flex items-center gap-2 min-h-11 px-5 py-2 rounded-xl bg-primary hover:bg-primary-dark text-white text-sm font-bold transition-colors cursor-pointer disabled:opacity-50 shadow-sm whitespace-nowrap shrink-0"
              >
                {isSaving && <ArrowPathIcon className="w-4 h-4 animate-spin shrink-0" />}
                <span>{isSaving ? saveStatusText : 'Save Note'}</span>
              </button>
            </div>
          }
        />
      </div>

      {/* Main Editor Workspace */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void handleSaveNote();
        }}
        className="space-y-5"
      >
        <div
          data-tour="research-note-editor-canvas"
          className="bg-white border border-slate-200/90 rounded-2xl p-5 sm:p-6 shadow-sm space-y-5"
        >
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
            <FormField label="Note Title" required className="md:col-span-8">
              <FormInput
                type="text"
                required
                value={draftTitle}
                onChange={(e) => setDraftTitle(e.target.value)}
                placeholder="e.g. Supervisor Review #4, Field Observation, Revision Log"
                disabled={isSaving}
              />
            </FormField>

            <FormField label="Date & Time" className="md:col-span-4">
              <FormInput
                type="datetime-local"
                value={draftDate}
                onChange={(e) => setDraftDate(e.target.value)}
                disabled={isSaving}
                className="font-mono"
              />
            </FormField>
          </div>

          <FormField label="Note Content">
            <RichTextEditor
              key={editingNote ? `res-note-${editingNote.id}` : 'res-note-new'}
              value={draftDescription}
              onChange={setDraftDescription}
              disabled={isSaving}
              placeholder="Write supervision notes, analytical insights, field findings, or revision details..."
              heightClass="h-80"
            />
          </FormField>
        </div>

        <div data-tour="research-note-editor-attachments">
          <ResearchDocumentationFolder
            items={draftAttachments}
            onChange={setDraftAttachments}
            onRemovedS3File={handleRemovedS3File}
            disabled={isSaving}
            title="Note Attachments"
            emptyMessage="No files or links attached to this note."
          />
        </div>
      </form>
    </FormPageContainer>
  );
};

export default ResearchNoteEditorPage;
