import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
// @ts-ignore
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import Swal from 'sweetalert2';
import {
  LibraryItem,
  ResearchVaultItem,
  TracerFinanceItem,
  TracerLog,
  TracerProject,
  TracerReference,
  TracerStatus,
  TracerTodo,
} from '@logic/types';
import {
  createSafeResearchId,
  deleteResearchStorageFile,
  deleteTracerProject,
  fetchProjectFinance,
  fetchProjectNotes,
  fetchProjectReferences,
  fetchProjectTodos,
  fetchTracerProjectById,
  saveTracerProject,
} from '@logic/services/TracerService';
import { fetchProfileDefaultsCached } from '@logic/services/ProfileSupabaseService';
import { useGuidedTour } from '@logic/context/GuidedTourContext';
import { useRouteTourStarter } from '@logic/hooks/useRouteTourStarter';
import {
  showXeenapsDeleteConfirm,
  showXeenapsToast,
  XEENAPS_SWAL_CONFIG,
} from '@logic/utils';
import {
  CompactDropdown,
  FormPageContainer,
  FormStickyHeader,
} from '@ui/components/common/FormComponents';
import ModuleTourHubModal from '@ui/components/common/ModuleTourHubModal';
import TourTriggerButton from '@ui/components/common/TourTriggerButton';
import { ResearchIdentityTab } from './components/ResearchIdentityTab';
import { ResearchTodoTab } from './components/ResearchTodoTab';
import { ResearchNotesTab } from './components/ResearchNotesTab';
import { ResearchReferencesTab } from './components/ResearchReferencesTab';
import { ResearchFinanceTab } from './components/ResearchFinanceTab';
import { ResearchResultAndDocumentationTab } from './components/ResearchResultAndDocumentationTab';
import { ResearchDetailSkeleton } from './components/ResearchPageSkeletons';
import {
  getLocalDateIso,
  getResearchStatusClass,
  RESEARCH_STATUS_OPTIONS,
} from './utils/researchHelpers';
import {
  commitStagedVaultUploads,
  isStagedVaultItem,
  revokeStagedVaultItems,
  rollbackUploadedVaultFiles,
  stripTransientVaultFields,
} from './utils/researchVaultStaging';
import {
  DEMO_RESEARCH_FINANCE_ITEMS,
  DEMO_RESEARCH_LIBRARY_ITEMS,
  DEMO_RESEARCH_NOTES,
  DEMO_RESEARCH_PRIMARY,
  DEMO_RESEARCH_REFERENCES,
  DEMO_RESEARCH_TODOS,
  isDemoResearchId,
} from './researchDemoFixtures';
import {
  RESEARCH_DETAIL_TOUR_IDS,
  useResearchDetailTourDemo,
} from './useResearchTourDemo';

export type ResearchWorkspaceTab =
  | 'identity'
  | 'todo'
  | 'notes'
  | 'references'
  | 'finance'
  | 'result';

interface TracerDetailRouteState {
  project?: TracerProject;
  activeTab?: ResearchWorkspaceTab;
  reopenReference?: string;
}

interface TracerDetailProps {
  libraryItems?: LibraryItem[];
}

const TABS: { id: ResearchWorkspaceTab; label: string }[] = [
  { id: 'identity', label: 'Identity' },
  { id: 'todo', label: 'To Do' },
  { id: 'notes', label: 'Notes' },
  { id: 'references', label: 'References' },
  { id: 'finance', label: 'Finance' },
  { id: 'result', label: 'Result & Documentation' },
];

const createInitialResearchState = (): TracerProject => {
  const nowIso = new Date().toISOString();
  return {
    id: createSafeResearchId(),
    label: '',
    title: '',
    authors: [],
    startDate: getLocalDateIso(new Date()),
    estEndDate: '',
    progress: 0,
    status: TracerStatus.IN_PROGRESS,
    category: 'Research',
    topic: '',
    problemStatement: '',
    researchGap: '',
    researchQuestion: '',
    methodology: '',
    population: '',
    keywords: [],
    linkedPublicationIds: [],
    externalPublications: [],
    vault_items: [],
    createdAt: nowIso,
    updatedAt: nowIso,
  };
};

const computeResearchSignature = (project: TracerProject): string =>
  JSON.stringify({
    label: project.label || '',
    title: project.title || '',
    authors: project.authors || [],
    startDate: project.startDate || '',
    estEndDate: project.estEndDate || '',
    progress: Number(project.progress || 0),
    status: project.status || TracerStatus.IN_PROGRESS,
    category: project.category || '',
    topic: project.topic || '',
    problemStatement: project.problemStatement || '',
    researchGap: project.researchGap || '',
    researchQuestion: project.researchQuestion || '',
    methodology: project.methodology || '',
    population: project.population || '',
    keywords: project.keywords || [],
    linkedPublicationIds: project.linkedPublicationIds || [],
    externalPublications: project.externalPublications || [],
    vault_items: (project.vault_items || []).map((v) => ({
      id: v.id || '',
      type: v.type,
      label: v.label || '',
      url: v.url || '',
      fileId: v.fileId || '',
      sizeBytes: v.sizeBytes || 0,
      mimeType: v.mimeType || '',
      isStaged: isStagedVaultItem(v),
    })),
  });

export const TracerDetail: React.FC<TracerDetailProps> = ({
  libraryItems = [],
}) => {
  const { id } = useParams<{ id?: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const routeState = (location.state as TracerDetailRouteState | null) || null;

  const { reopenHubRequest, clearReopenHubRequest } = useGuidedTour();
  useRouteTourStarter(RESEARCH_DETAIL_TOUR_IDS);
  const tourDemo = useResearchDetailTourDemo();

  const isDemoId = isDemoResearchId(id);
  const isDemoMode = isDemoId || tourDemo.isActive;
  const isEditMode = Boolean(id && id !== 'new');

  const [isTourHubOpen, setIsTourHubOpen] = useState(false);

  const [activeTab, setActiveTab] = useState<ResearchWorkspaceTab>(() => {
    if (routeState?.reopenReference) return 'references';
    if (routeState?.activeTab) return routeState.activeTab;
    return 'identity';
  });

  const [reopenReferenceId, setReopenReferenceId] = useState<string | undefined>(
    routeState?.reopenReference
  );

  const [formState, setFormState] = useState<TracerProject>(() => {
    if (isDemoResearchId(id)) return DEMO_RESEARCH_PRIMARY;
    if (isEditMode && routeState?.project && routeState.project.id === id) {
      return routeState.project;
    }
    return createInitialResearchState();
  });

  const [baselineProject, setBaselineProject] = useState<TracerProject>(() => {
    if (isDemoResearchId(id)) return DEMO_RESEARCH_PRIMARY;
    if (isEditMode && routeState?.project && routeState.project.id === id) {
      return routeState.project;
    }
    return createInitialResearchState();
  });

  const [isLoadingProject, setIsLoadingProject] = useState<boolean>(() => {
    if (isDemoResearchId(id)) return false;
    return isEditMode && !(routeState?.project && routeState.project.id === id);
  });
  const [notFound, setNotFound] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [savingStatusText, setSavingStatusText] = useState<string>('');
  const [isDeleting, setIsDeleting] = useState<boolean>(false);
  const [hasAttemptedSubmit, setHasAttemptedSubmit] = useState<boolean>(false);

  // Sub-collections
  const [todos, setTodos] = useState<TracerTodo[]>(() =>
    isDemoResearchId(id) ? DEMO_RESEARCH_TODOS : []
  );
  const [notes, setNotes] = useState<TracerLog[]>(() =>
    isDemoResearchId(id) ? DEMO_RESEARCH_NOTES : []
  );
  const [references, setReferences] = useState<TracerReference[]>(() =>
    isDemoResearchId(id) ? DEMO_RESEARCH_REFERENCES : []
  );
  const [financeItems, setFinanceItems] = useState<TracerFinanceItem[]>(() =>
    isDemoResearchId(id) ? DEMO_RESEARCH_FINANCE_ITEMS : []
  );
  const [isLoadingSubcollections, setIsLoadingSubcollections] = useState<boolean>(false);

  // S3 cleanup & dirty-nav refs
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

  // Listen to Research Tour prepare events for automatic tab switching
  useEffect(() => {
    const handleTourPrepare = (e: Event) => {
      const stepId = (e as CustomEvent<{ stepId?: string }>).detail?.stepId;
      if (!stepId) return;

      if (
        stepId === 'res-ws-welcome' ||
        stepId === 'res-ws-header' ||
        stepId === 'res-ws-tabs' ||
        stepId === 'res-identity-section' ||
        stepId === 'res-framework-section'
      ) {
        setActiveTab('identity');
      } else if (stepId === 'res-docs-section' || stepId === 'res-result-pubs') {
        setActiveTab('result');
      } else if (stepId.startsWith('res-todo-')) {
        setActiveTab('todo');
      } else if (stepId.startsWith('res-notes-')) {
        setActiveTab('notes');
      } else if (stepId.startsWith('res-refs-') || stepId.startsWith('res-quotes-')) {
        setActiveTab('references');
      } else if (stepId.startsWith('res-fin-')) {
        setActiveTab('finance');
      }
    };

    window.addEventListener('xeenaps-research-tour-prepare', handleTourPrepare);
    return () => {
      window.removeEventListener('xeenaps-research-tour-prepare', handleTourPrepare);
    };
  }, []);

  // Respond to routeState tab transitions (Header todo notif, Library returnToTracerProject)
  useEffect(() => {
    if (routeState?.reopenReference) {
      setActiveTab('references');
      setReopenReferenceId(routeState.reopenReference);
    } else if (routeState?.activeTab) {
      setActiveTab(routeState.activeTab);
    }
  }, [routeState?.activeTab, routeState?.reopenReference]);

  // Load project + subcollections when route id changes
  useEffect(() => {
    if (isDemoResearchId(id)) {
      setFormState(DEMO_RESEARCH_PRIMARY);
      setBaselineProject(DEMO_RESEARCH_PRIMARY);
      setTodos(DEMO_RESEARCH_TODOS);
      setNotes(DEMO_RESEARCH_NOTES);
      setReferences(DEMO_RESEARCH_REFERENCES);
      setFinanceItems(DEMO_RESEARCH_FINANCE_ITEMS);
      setIsLoadingProject(false);
      setIsLoadingSubcollections(false);
      setNotFound(false);
      removedSavedS3FilesRef.current = [];
      return;
    }

    if (!isEditMode || !id) {
      const fresh = createInitialResearchState();
      setFormState(fresh);
      setBaselineProject(fresh);
      setIsLoadingProject(false);
      setNotFound(false);
      setTodos([]);
      setNotes([]);
      setReferences([]);
      setFinanceItems([]);
      removedSavedS3FilesRef.current = [];
      let cancelledNew = false;
      void fetchProfileDefaultsCached().then((defaults) => {
        if (cancelledNew || !defaults.fullName) return;
        setFormState((prev) =>
          (prev.authors || []).length > 0
            ? prev
            : { ...prev, authors: [defaults.fullName] }
        );
        setBaselineProject((prev) =>
          (prev.authors || []).length > 0
            ? prev
            : { ...prev, authors: [defaults.fullName] }
        );
      });
      return () => {
        cancelledNew = true;
      };
    }

    let cancelled = false;
    const hasSeedProject =
      routeState?.project && routeState.project.id === id;

    if (hasSeedProject && routeState?.project) {
      const seedProject = routeState.project;
      setFormState(seedProject);
      setBaselineProject(seedProject);
      setIsLoadingProject(false);
      setNotFound(false);

      void fetchTracerProjectById(id).then((fetched) => {
        if (cancelled || !fetched) return;
        setBaselineProject(fetched);
        setFormState((prev) => {
          if (!isDirtyRef.current) return fetched;
          return {
            ...prev,
            problemStatement:
              prev.problemStatement === seedProject.problemStatement
                ? fetched.problemStatement
                : prev.problemStatement,
            researchGap:
              prev.researchGap === seedProject.researchGap
                ? fetched.researchGap
                : prev.researchGap,
            researchQuestion:
              prev.researchQuestion === seedProject.researchQuestion
                ? fetched.researchQuestion
                : prev.researchQuestion,
            methodology:
              prev.methodology === seedProject.methodology
                ? fetched.methodology
                : prev.methodology,
            population:
              prev.population === seedProject.population
                ? fetched.population
                : prev.population,
            keywords:
              (prev.keywords?.length || 0) === 0 && (seedProject.keywords?.length || 0) === 0
                ? fetched.keywords
                : prev.keywords,
            vault_items:
              (prev.vault_items?.length || 0) === 0 && (seedProject.vault_items?.length || 0) === 0
                ? fetched.vault_items
                : prev.vault_items,
            externalPublications:
              (prev.externalPublications?.length || 0) === 0 &&
              (seedProject.externalPublications?.length || 0) === 0
                ? fetched.externalPublications
                : prev.externalPublications,
            vaultJsonId: prev.vaultJsonId || fetched.vaultJsonId,
            storageNodeUrl: prev.storageNodeUrl || fetched.storageNodeUrl,
          };
        });
      });
    } else {
      setIsLoadingProject(true);
      setNotFound(false);
      void fetchTracerProjectById(id).then((fetched) => {
        if (cancelled) return;
        if (!fetched) {
          setNotFound(true);
          setIsLoadingProject(false);
          return;
        }
        setFormState(fetched);
        setBaselineProject(fetched);
        setIsLoadingProject(false);
      });
    }

    setIsLoadingSubcollections(true);
    void Promise.all([
      fetchProjectTodos(id),
      fetchProjectNotes(id),
      fetchProjectReferences(id),
      fetchProjectFinance(id),
    ]).then(([todosRes, notesRes, refsRes, finRes]) => {
      if (cancelled) return;
      setTodos(todosRes);
      setNotes(notesRes);
      setReferences(refsRes);
      setFinanceItems(finRes);
      setIsLoadingSubcollections(false);
    });

    return () => {
      cancelled = true;
    };
  }, [id, isEditMode, routeState?.project]);

  const activeProject = tourDemo.isActive && !isDemoId ? tourDemo.demoProject : formState;
  const activeTodos = tourDemo.isActive ? tourDemo.demoTodos : todos;
  const activeNotes = tourDemo.isActive ? tourDemo.demoNotes : notes;
  const activeReferences = tourDemo.isActive ? tourDemo.demoReferences : references;
  const activeFinanceItems = tourDemo.isActive ? tourDemo.demoFinanceItems : financeItems;

  const effectiveLibraryItems = useMemo(() => {
    if (isDemoMode) {
      return [...DEMO_RESEARCH_LIBRARY_ITEMS, ...libraryItems];
    }
    return libraryItems;
  }, [isDemoMode, libraryItems]);

  const isDirty = useMemo(() => {
    if (isLoadingProject || notFound || tourDemo.isActive) return false;
    return (
      computeResearchSignature(formState) !==
      computeResearchSignature(baselineProject)
    );
  }, [formState, baselineProject, isLoadingProject, notFound, tourDemo.isActive]);

  const isDirtyRef = useRef<boolean>(false);
  isDirtyRef.current = isDirty;

  const formStateRef = useRef<TracerProject>(formState);
  formStateRef.current = formState;

  const baselineRef = useRef<TracerProject>(baselineProject);
  baselineRef.current = baselineProject;

  // Revoke any staged blob URLs if component unmounts
  useEffect(() => {
    return () => {
      revokeStagedVaultItems(formStateRef.current.vault_items || []);
    };
  }, []);

  const updateField = <K extends keyof TracerProject>(
    field: K,
    value: TracerProject[K]
  ) => {
    if (tourDemo.isActive && !isDemoId) {
      tourDemo.setDemoProject((prev) => ({ ...prev, [field]: value }));
      return;
    }
    setFormState((prev) => ({ ...prev, [field]: value }));
  };

  const handleRemovedS3File = (item: ResearchVaultItem) => {
    if (isStagedVaultItem(item) || isDemoMode) return;
    if (item.fileId) {
      removedSavedS3FilesRef.current.push(item);
    }
  };

  const saveProjectInternal = useCallback(async (): Promise<TracerProject | null> => {
    const current = formStateRef.current;
    setHasAttemptedSubmit(true);

    const cleanLabel = (current.label || '').trim();
    const cleanTitle = (current.title || '').trim();

    if (!cleanLabel && !cleanTitle) {
      showXeenapsToast('error', 'Please enter a Research Label or Full Research Title.');
      setActiveTab('identity');
      return null;
    }

    const clampedProgress = Math.min(
      100,
      Math.max(0, Math.round(Number(current.progress || 0)))
    );

    if (isDemoMode) {
      const cleanVault = stripTransientVaultFields(current.vault_items || []);
      const demoSaved: TracerProject = {
        ...current,
        label: cleanLabel || cleanTitle,
        title: cleanTitle || cleanLabel,
        progress: clampedProgress,
        vault_items: cleanVault,
        updatedAt: new Date().toISOString(),
      };
      revokeStagedVaultItems(current.vault_items || []);
      setFormState(demoSaved);
      setBaselineProject(demoSaved);
      isDirtyRef.current = false;
      (window as any).xeenapsIsDirty = false;
      showXeenapsToast('success', 'Demo research project saved (offline preview).');
      return demoSaved;
    }

    setIsSaving(true);
    setSavingStatusText('Saving...');
    let uploadedVaultFiles: ResearchVaultItem[] = [];

    try {
      const stagedCommit = await commitStagedVaultUploads(
        current.vault_items || [],
        (statusText) => setSavingStatusText(statusText)
      );
      if (!stagedCommit.ok) {
        return null;
      }

      uploadedVaultFiles = stagedCommit.newlyUploadedFiles;

      setSavingStatusText('Saving project...');
      const payload: TracerProject = {
        ...current,
        label: cleanLabel || cleanTitle,
        title: cleanTitle || cleanLabel,
        progress: clampedProgress,
        vault_items: stripTransientVaultFields(stagedCommit.committedItems),
        updatedAt: new Date().toISOString(),
      };

      const ok = await saveTracerProject(payload);
      if (!ok) {
        await rollbackUploadedVaultFiles(uploadedVaultFiles);
        showXeenapsToast('error', 'Failed to save research project.');
        return null;
      }

      // Clean up S3 files removed from previously saved baseline
      if (removedSavedS3FilesRef.current.length > 0) {
        const deletions = removedSavedS3FilesRef.current
          .filter((r) => Boolean(r.fileId))
          .map((r) => deleteResearchStorageFile(r.fileId, r.nodeUrl, r.sizeBytes, r.nodeId));
        if (deletions.length > 0) {
          await Promise.allSettled(deletions);
        }
        removedSavedS3FilesRef.current = [];
      }

      setFormState(payload);
      setBaselineProject(payload);
      isDirtyRef.current = false;
      (window as any).xeenapsIsDirty = false;
      showXeenapsToast(
        'success',
        isEditMode ? 'Research project updated.' : 'Research project created.'
      );
      return payload;
    } finally {
      setIsSaving(false);
      setSavingStatusText('');
    }
  }, [isEditMode, isDemoMode]);

  const handleDiscardChanges = useCallback(() => {
    revokeStagedVaultItems(formStateRef.current.vault_items || []);
    removedSavedS3FilesRef.current = [];

    setFormState(baselineRef.current);
    isDirtyRef.current = false;
    (window as any).xeenapsIsDirty = false;
    showXeenapsToast('info', 'Unsaved research changes discarded.');
  }, []);

  const confirmLeaveIfDirty = useCallback(async (): Promise<boolean> => {
    if (bypassDirtyGuardRef.current) {
      bypassDirtyGuardRef.current = false;
      return true;
    }
    if (!isDirtyRef.current) return true;

    const res = await Swal.fire({
      ...XEENAPS_SWAL_CONFIG,
      icon: 'question',
      title: 'Unsaved Research Changes',
      text: 'You have unsaved changes in this research project. Save before leaving?',
      showCancelButton: true,
      showDenyButton: true,
      confirmButtonText: 'Save & Continue',
      denyButtonText: 'Discard Changes',
      cancelButtonText: 'Cancel',
    });

    if (res.isConfirmed) {
      const saved = await saveProjectInternal();
      if (!saved) return false;
      return true;
    }

    if (res.isDenied) {
      handleDiscardChanges();
      return true;
    }

    return false;
  }, [saveProjectInternal, handleDiscardChanges]);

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

  const handleSaveClick = async () => {
    const saved = await saveProjectInternal();
    if (!saved) return;
    if (!isEditMode && !isDemoMode) {
      bypassDirtyGuardRef.current = true;
      navigate(`/research/${saved.id}`, {
        replace: true,
        state: { project: saved, activeTab },
      });
    }
  };

  const handleSaveAndOpenTab = async (targetTab: ResearchWorkspaceTab) => {
    const saved = await saveProjectInternal();
    if (!saved) return;
    bypassDirtyGuardRef.current = true;
    setActiveTab(targetTab);
    if (!isEditMode && !isDemoMode) {
      navigate(`/research/${saved.id}`, {
        replace: true,
        state: { project: saved, activeTab: targetTab },
      });
    }
  };

  const handleBack = async () => {
    const ok = await confirmLeaveIfDirty();
    if (!ok) return;
    navigate('/research');
  };

  const handleDeleteProject = async () => {
    if (!isEditMode || !activeProject.id || isDeleting) return;
    const confirmed = await showXeenapsDeleteConfirm(1);
    if (!confirmed) return;

    if (isDemoMode) {
      showXeenapsToast('info', 'Demo mode: Project deletion is disabled for demo preview.');
      return;
    }

    setIsDeleting(true);
    try {
      const ok = await deleteTracerProject(activeProject.id);
      if (ok) {
        bypassDirtyGuardRef.current = true;
        isDirtyRef.current = false;
        (window as any).xeenapsIsDirty = false;
        showXeenapsToast('success', 'Research project deleted.');
        navigate('/research', { replace: true });
      } else {
        showXeenapsToast('error', 'Failed to delete research project.');
      }
    } finally {
      setIsDeleting(false);
    }
  };

  if (isLoadingProject) {
    return (
      <FormPageContainer className="pb-16">
        <ResearchDetailSkeleton />
      </FormPageContainer>
    );
  }

  if (notFound) {
    return (
      <FormPageContainer>
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-3">
          <h2 className="text-lg font-bold text-primary">
            Research Project Not Found
          </h2>
          <p className="text-sm text-slate-500">
            The requested research project may have been removed or is unavailable.
          </p>
          <button
            type="button"
            onClick={() => navigate('/research')}
            className="min-h-11 px-4 py-2 rounded-xl bg-primary hover:bg-primary-dark text-white text-sm font-bold cursor-pointer"
          >
            Back to Research Directory
          </button>
        </div>
      </FormPageContainer>
    );
  }

  const headerTitle =
    activeProject.label ||
    activeProject.title ||
    (isEditMode ? 'Research Project' : 'New Research Project');

  const headerSubtitle = [
    activeProject.category || 'Research',
    activeProject.status,
    `Milestone Progress: ${Math.min(100, Math.max(0, Number(activeProject.progress || 0)))}%`,
  ]
    .filter(Boolean)
    .join(' · ');

  const canRenderSubtabs = isEditMode || tourDemo.isActive;

  return (
    <FormPageContainer className="pb-16">
      <ModuleTourHubModal
        hubId="research"
        isOpen={isTourHubOpen}
        onClose={() => setIsTourHubOpen(false)}
      />

      <div data-tour="research-detail-header">
        <FormStickyHeader
          title={headerTitle}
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
                tourId="research-workspace"
                onClick={() => setIsTourHubOpen(true)}
              />
              <CompactDropdown
                ariaLabel="Research Status"
                value={activeProject.status || TracerStatus.IN_PROGRESS}
                onChange={(val) => updateField('status', val as TracerStatus)}
                options={RESEARCH_STATUS_OPTIONS}
                allowCustom={false}
                disabled={isSaving || isDeleting}
                triggerClassName={`min-h-11 font-bold whitespace-nowrap ${getResearchStatusClass(
                  activeProject.status || TracerStatus.IN_PROGRESS
                )}`}
              />
              {isEditMode && (
                <button
                  type="button"
                  onClick={() => void handleDeleteProject()}
                  disabled={isDeleting || isSaving}
                  className="min-h-11 px-3.5 py-2 rounded-xl border border-rose-200 bg-white hover:bg-rose-50 text-rose-600 text-sm font-bold transition-colors cursor-pointer disabled:opacity-50"
                >
                  {isDeleting ? 'Deleting...' : 'Delete'}
                </button>
              )}
              <button
                type="button"
                onClick={() => void handleSaveClick()}
                disabled={isSaving || isDeleting}
                className="min-h-11 px-4 py-2 rounded-xl bg-primary hover:bg-primary-dark text-white text-sm font-bold transition-colors cursor-pointer disabled:opacity-50 shadow-sm"
              >
                {isSaving
                  ? savingStatusText || 'Saving...'
                  : isEditMode
                  ? 'Save Changes'
                  : 'Create Research'}
              </button>
            </div>
          }
        />
      </div>

      {/* 6-Tab Workspace Navigation */}
      <div
        data-tour="research-detail-tabs"
        className="bg-white border border-slate-200/90 rounded-2xl p-1.5 shadow-sm overflow-x-auto"
      >
        <div className="flex items-center gap-1.5">
          {TABS.map((tab) => {
            const isActive = activeTab === tab.id;
            const resultItemsCount =
              (activeProject.linkedPublicationIds?.length || 0) +
              (activeProject.externalPublications?.length || 0) +
              (activeProject.vault_items?.length || 0);
            const countBadge =
              tab.id === 'todo'
                ? activeTodos.length
                : tab.id === 'notes'
                ? activeNotes.length
                : tab.id === 'references'
                ? activeReferences.length
                : tab.id === 'finance'
                ? activeFinanceItems.length
                : tab.id === 'result'
                ? resultItemsCount
                : null;
            const showCountBadge =
              countBadge !== null &&
              countBadge > 0 &&
              (canRenderSubtabs || tab.id === 'result');

            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-2 min-h-10 px-4 py-2 rounded-xl text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isActive
                    ? 'bg-primary text-white shadow-sm'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-primary'
                }`}
              >
                <span>{tab.label}</span>
                {showCountBadge && (
                  <span
                    className={`px-1.5 py-0.5 rounded-md font-mono tabular-nums text-xs ${
                      isActive
                        ? 'bg-white/20 text-white'
                        : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {countBadge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Tab Content */}
      {activeTab === 'identity' && (
        <ResearchIdentityTab
          project={activeProject}
          isBusy={isSaving || isDeleting}
          hasAttemptedSubmit={hasAttemptedSubmit}
          onUpdateField={updateField}
        />
      )}

      {activeTab === 'result' && (
        <ResearchResultAndDocumentationTab
          project={activeProject}
          isBusy={isSaving || isDeleting}
          onUpdateField={updateField}
          onRemovedS3File={handleRemovedS3File}
        />
      )}

      {activeTab !== 'identity' && activeTab !== 'result' && !canRenderSubtabs && (
        <div className="bg-white border border-slate-200/90 rounded-2xl p-6 sm:p-10 text-center space-y-3 shadow-sm">
          <h3 className="text-base font-bold text-primary">
            Save Research Identity First
          </h3>
          <p className="text-sm text-slate-500 max-w-md mx-auto leading-relaxed">
            Create this research project first so tasks, notes, curated references, and financial ledger entries can be securely linked to it.
          </p>
          <div className="pt-1 flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('identity')}
              className="min-h-11 px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-sm font-semibold cursor-pointer"
            >
              Back to Identity
            </button>
            <button
              type="button"
              disabled={isSaving}
              onClick={() => void handleSaveAndOpenTab(activeTab)}
              className="min-h-11 px-4 py-2 rounded-xl bg-primary hover:bg-primary-dark text-white text-sm font-bold cursor-pointer disabled:opacity-50"
            >
              {isSaving ? savingStatusText || 'Saving...' : 'Create Research & Continue'}
            </button>
          </div>
        </div>
      )}

      {activeTab === 'todo' && canRenderSubtabs && (
        <ResearchTodoTab
          projectId={activeProject.id}
          todos={activeTodos}
          isLoading={isLoadingSubcollections && !isDemoMode}
          isDemoMode={isDemoMode}
          onTodosChange={tourDemo.isActive ? tourDemo.setDemoTodos : setTodos}
        />
      )}

      {activeTab === 'notes' && canRenderSubtabs && (
        <ResearchNotesTab
          projectId={activeProject.id}
          projectLabel={activeProject.label || activeProject.title}
          notes={activeNotes}
          isLoading={isLoadingSubcollections && !isDemoMode}
          isDemoMode={isDemoMode}
          onNotesChange={tourDemo.isActive ? tourDemo.setDemoNotes : setNotes}
        />
      )}

      {activeTab === 'references' && canRenderSubtabs && (
        <ResearchReferencesTab
          projectId={activeProject.id}
          references={activeReferences}
          libraryItems={effectiveLibraryItems}
          isLoading={isLoadingSubcollections && !isDemoMode}
          isDemoMode={isDemoMode}
          reopenReferenceId={reopenReferenceId}
          onReferencesChange={
            tourDemo.isActive ? tourDemo.setDemoReferences : setReferences
          }
        />
      )}

      {activeTab === 'finance' && canRenderSubtabs && (
        <ResearchFinanceTab
          projectId={activeProject.id}
          projectLabel={activeProject.label || activeProject.title}
          items={activeFinanceItems}
          isLoading={isLoadingSubcollections && !isDemoMode}
          isDemoMode={isDemoMode}
          onItemsChange={
            tourDemo.isActive ? tourDemo.setDemoFinanceItems : setFinanceItems
          }
        />
      )}
    </FormPageContainer>
  );
};

export default TracerDetail;
