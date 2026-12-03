import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
// @ts-ignore
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import Swal from 'sweetalert2';
import { FolderOpen, Save, Trash2 } from 'lucide-react';
import {
  AssignmentType,
  CourseType,
  EducationLevel,
  SessionMode,
  SessionStatus,
  TeachingItem,
  TeachingRole,
  TeachingSlideAttachment,
} from '@logic/types';
import {
  createSafeTeachingId,
  deleteTeachingItem,
  deleteTeachingStorageFile,
  fetchTeachingById,
  saveTeachingItem,
} from '@logic/services/TeachingService';
import { fetchProfileDefaultsCached } from '@logic/services/ProfileSupabaseService';
import { useRouteTourStarter } from '@logic/hooks/useRouteTourStarter';
import {
  getCurrentDeviceDate,
  showXeenapsDeleteConfirm,
  showXeenapsToast,
  XEENAPS_SWAL_CONFIG,
} from '@logic/utils';
import {
  CompactDropdown,
  FormContentArea,
  FormPageContainer,
  FormStickyHeader,
} from '@ui/components/common/FormComponents';
import TourTriggerButton from '@ui/components/common/TourTriggerButton';
import ModuleTourHubModal from '@ui/components/common/ModuleTourHubModal';
import { TeachingScheduleTab } from './components/TeachingScheduleTab';
import {
  TeachingResourcePickerMode,
  TeachingSubstanceTab,
} from './components/TeachingSubstanceTab';
import { TeachingReportTab } from './components/TeachingReportTab';
import {
  TeachingFilePreviewModal,
  TeachingPreviewTarget,
} from './components/TeachingFilePreviewModal';
import {
  ResourcePicker,
  SelectedLibraryAttachment,
  SelectedQuestionAttachment,
} from './ResourcePicker';
import {
  calculateActualDuration,
  calculateAttendancePercentage,
  getTeachingStatusClass,
  SESSION_STATUS_OPTIONS,
} from './utils/teachingHelpers';
import {
  commitStagedTeachingUploads,
  isStagedTeachingSlide,
  revokeStagedTeachingSlides,
  revokeStagedTeachingVaultItems,
  rollbackUploadedTeachingFiles,
  stripTransientTeachingSlideFields,
  stripTransientTeachingVaultFields,
} from './utils/teachingVaultStaging';
import { isDemoTeachingId } from './teachingDemoFixtures';
import {
  TEACHING_WORKSPACE_TOUR_IDS,
  useTeachingDetailTourDemo,
} from './useTeachingTourDemo';

type TeachingTabKey = 'schedule' | 'substance' | 'report';

interface TeachingDetailRouteState {
  item?: TeachingItem;
  baselineItem?: TeachingItem | null;
  activeTab?: TeachingTabKey;
  prefilledDate?: string;
}

const getBaselineStorageKey = (key: string) => `xeenaps_teaching_baseline_${key}`;

const computeTeachingSignature = (item: TeachingItem): string =>
  JSON.stringify({
    label: item.label || '',
    teachingDate: item.teachingDate || '',
    startTime: item.startTime || '',
    endTime: item.endTime || '',
    institution: item.institution || '',
    faculty: item.faculty || '',
    program: item.program || '',
    academicYear: item.academicYear || '',
    semester: item.semester || '',
    classGroup: item.classGroup || '',
    meetingNo: Number(item.meetingNo || 0),
    mode: item.mode || '',
    plannedStudents: Number(item.plannedStudents || 0),
    location: item.location || '',
    eventColor: item.eventColor || '',
    skReference: item.skReference || '',
    courseCode: item.courseCode || '',
    courseTitle: item.courseTitle || '',
    theoryCredits: Number(item.theoryCredits || 0),
    practicalCredits: Number(item.practicalCredits || 0),
    courseType: item.courseType || '',
    educationLevel: item.educationLevel || '',
    topic: item.topic || '',
    method: item.method || '',
    role: item.role || '',
    learningOutcomes: item.learningOutcomes || '',
    referenceLinks: item.referenceLinks || [],
    presentationId: (item.presentationId || []).map((s) => ({
      id: s.id || '',
      title: s.title || '',
      url: s.url || '',
      fileId: s.fileId || '',
      stagedKey: s._stagedFile
        ? `${s._stagedFile.name}:${s._stagedFile.size}:${s.id || ''}`
        : '',
    })),
    questionBankId: item.questionBankId || [],
    attachmentLink: item.attachmentLink || [],
    syllabusLink: item.syllabusLink || '',
    lectureNotesLink: item.lectureNotesLink || '',
    actualStartTime: item.actualStartTime || '',
    actualEndTime: item.actualEndTime || '',
    totalStudentsPresent: Number(item.totalStudentsPresent || 0),
    attendanceListLink: item.attendanceListLink || '',
    assignmentType: item.assignmentType || '',
    assessmentCriteria: item.assessmentCriteria || '',
    problems: item.problems || '',
    reflection: item.reflection || '',
    vault_items: (item.vault_items || []).map((v) => ({
      id: v.id || '',
      type: v.type,
      label: v.label || '',
      url: v.url || '',
      fileId: v.fileId || '',
      stagedKey: v._stagedFile
        ? `${v._stagedFile.name}:${v._stagedFile.size}:${v.id || ''}`
        : '',
    })),
    status: item.status || '',
  });

const createInitialTeachingState = (prefilledDate?: string): TeachingItem => {
  const yearNow = new Date().getFullYear();
  const nowIso = new Date().toISOString();
  return {
    id: createSafeTeachingId(),
    label: '',
    teachingDate: prefilledDate || getCurrentDeviceDate(),
    startTime: '08:00',
    endTime: '10:00',
    institution: '',
    faculty: '',
    program: '',
    academicYear: `${yearNow}/${yearNow + 1}`,
    semester: 'Odd',
    classGroup: '',
    meetingNo: 1,
    mode: SessionMode.OFFLINE,
    plannedStudents: 0,
    location: '',
    eventColor: '#004A74',
    skReference: '',
    courseCode: '',
    courseTitle: '',
    theoryCredits: 2,
    practicalCredits: 0,
    courseType: CourseType.WAJIB_PRODI,
    educationLevel: EducationLevel.S1,
    topic: '',
    method: 'Lecture',
    role: TeachingRole.MANDIRI,
    learningOutcomes: '',
    referenceLinks: [],
    presentationId: [],
    questionBankId: [],
    attachmentLink: [],
    syllabusLink: '',
    lectureNotesLink: '',
    actualStartTime: '',
    actualEndTime: '',
    teachingDuration: '',
    totalStudentsPresent: 0,
    attendancePercentage: 0,
    attendanceListLink: '',
    assignmentType: AssignmentType.NONE,
    assessmentCriteria: '',
    problems: '',
    reflection: '',
    vaultJsonId: '',
    vault_items: [],
    storageNodeUrl: '',
    status: SessionStatus.PLANNED,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
};

export const TeachingDetail: React.FC = () => {
  const { sessionId } = useParams<{ sessionId?: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const routeState = (location.state as TeachingDetailRouteState | null) || null;

  const isDemoMode = isDemoTeachingId(sessionId);
  const tourDemo = useTeachingDetailTourDemo();
  const [isTourHubOpen, setIsTourHubOpen] = useState(false);

  useRouteTourStarter(TEACHING_WORKSPACE_TOUR_IDS);

  const isEditMode = !isDemoMode && Boolean(sessionId && sessionId !== 'new');
  const baselineStorageKey = getBaselineStorageKey(sessionId || 'new');

  const [activeTab, setActiveTab] = useState<TeachingTabKey>(
    routeState?.activeTab || 'schedule'
  );
  const [existingItem, setExistingItem] = useState<TeachingItem | null>(
    isDemoMode
      ? tourDemo.demoSession
      : isEditMode && routeState?.item
      ? routeState.item
      : null
  );
  const [formState, setFormState] = useState<TeachingItem>(() => {
    if (isDemoMode) return tourDemo.demoSession;
    if (routeState?.item) return routeState.item;
    return createInitialTeachingState(routeState?.prefilledDate);
  });
  const [baselineItem, setBaselineItem] = useState<TeachingItem | null>(() => {
    if (isDemoMode) return tourDemo.demoSession;
    if (routeState?.baselineItem !== undefined) {
      return routeState.baselineItem;
    }
    if (routeState?.item && isEditMode) {
      try {
        const stored = sessionStorage.getItem(baselineStorageKey);
        if (stored) return JSON.parse(stored) as TeachingItem;
      } catch {
        // Ignore storage errors
      }
      return routeState.item;
    }
    return null;
  });

  const [isLoadingRecord, setIsLoadingRecord] = useState<boolean>(
    !isDemoMode && isEditMode && !routeState?.item
  );
  const [notFound, setNotFound] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [saveStatusText, setSaveStatusText] = useState<string>(
    isEditMode ? 'Save Changes' : 'Save Session'
  );
  const [isDeleting, setIsDeleting] = useState<boolean>(false);
  const [hasAttemptedSubmit, setHasAttemptedSubmit] = useState<boolean>(false);

  const [pickerMode, setPickerMode] = useState<TeachingResourcePickerMode | null>(null);
  const [previewTarget, setPreviewTarget] = useState<TeachingPreviewTarget | null>(null);

  const removedSavedSlideFilesRef = useRef<TeachingSlideAttachment[]>([]);
  const bypassDirtyGuardRef = useRef<boolean>(false);
  const popRevertStateRef = useRef<{ ignoreNext: boolean; timer: number | null }>({
    ignoreNext: false,
    timer: null,
  });

  useEffect(() => {
    setSaveStatusText(isEditMode ? 'Save Changes' : 'Save Session');
  }, [isEditMode]);

  useEffect(() => {
    if (routeState?.activeTab) {
      setActiveTab(routeState.activeTab);
    }
  }, [routeState?.activeTab]);

  useEffect(() => {
    const handleTourPrepare = (e: Event) => {
      const detail = (
        e as CustomEvent<{ stepId?: string; targetTab?: TeachingTabKey }>
      ).detail;
      if (detail?.targetTab) {
        setActiveTab(detail.targetTab);
      }
    };
    window.addEventListener(
      'xeenaps-teaching-tour-prepare',
      handleTourPrepare as EventListener
    );
    return () => {
      window.removeEventListener(
        'xeenaps-teaching-tour-prepare',
        handleTourPrepare as EventListener
      );
    };
  }, []);

  useEffect(() => {
    if (isDemoMode) {
      setExistingItem(tourDemo.demoSession);
      setBaselineItem(tourDemo.demoSession);
      setFormState(tourDemo.demoSession);
      setIsLoadingRecord(false);
      setNotFound(false);
      return;
    }

    if (!isEditMode || !sessionId) {
      if (routeState?.item) {
        setFormState(routeState.item);
        let restoredBaseline: TeachingItem | null =
          routeState.baselineItem !== undefined ? routeState.baselineItem : null;
        if (routeState.baselineItem === undefined) {
          try {
            const stored = sessionStorage.getItem(getBaselineStorageKey('new'));
            if (stored) restoredBaseline = JSON.parse(stored) as TeachingItem;
          } catch {
            restoredBaseline = null;
          }
        }
        setBaselineItem(
          restoredBaseline || createInitialTeachingState(routeState?.prefilledDate)
        );
      } else {
        const fresh = createInitialTeachingState(routeState?.prefilledDate);
        setFormState(fresh);
        setBaselineItem(fresh);
        try {
          sessionStorage.removeItem(getBaselineStorageKey('new'));
        } catch {
          // Ignore
        }
        void fetchProfileDefaultsCached().then((defaults) => {
          if (!defaults.affiliation) return;
          setFormState((prev) =>
            prev.institution.trim()
              ? prev
              : { ...prev, institution: defaults.affiliation }
          );
          setBaselineItem((prev) =>
            prev && !prev.institution.trim()
              ? { ...prev, institution: defaults.affiliation }
              : prev
          );
        });
      }
      setExistingItem(null);
      setIsLoadingRecord(false);
      setNotFound(false);
      return;
    }

    if (routeState?.item && routeState.item.id === sessionId) {
      const seedItem = routeState.item;
      const returnedFromSubpage = routeState.baselineItem !== undefined;
      let resolvedBaseline = routeState.baselineItem;
      if (resolvedBaseline === undefined) {
        try {
          const stored = sessionStorage.getItem(getBaselineStorageKey(sessionId));
          if (stored) resolvedBaseline = JSON.parse(stored) as TeachingItem;
        } catch {
          resolvedBaseline = undefined;
        }
      }
      const effectiveBaseline = resolvedBaseline || seedItem;
      setExistingItem(effectiveBaseline);
      setBaselineItem(effectiveBaseline);
      setFormState(seedItem);
      setIsLoadingRecord(false);
      setNotFound(false);

      let cancelled = false;
      void fetchTeachingById(sessionId).then((fetched) => {
        if (cancelled || !fetched) return;
        setExistingItem(fetched);
        setBaselineItem(fetched);
        if (!isDirtyRef.current && !returnedFromSubpage) {
          setFormState(fetched);
        } else {
          setFormState((prev) => ({
            ...prev,
            skReference:
              prev.skReference === seedItem.skReference
                ? fetched.skReference
                : prev.skReference,
            learningOutcomes:
              prev.learningOutcomes === seedItem.learningOutcomes
                ? fetched.learningOutcomes
                : prev.learningOutcomes,
            referenceLinks: prev.referenceLinks?.length
              ? prev.referenceLinks
              : fetched.referenceLinks,
            presentationId: prev.presentationId?.length
              ? prev.presentationId
              : fetched.presentationId,
            questionBankId: prev.questionBankId?.length
              ? prev.questionBankId
              : fetched.questionBankId,
            attachmentLink: prev.attachmentLink?.length
              ? prev.attachmentLink
              : fetched.attachmentLink,
            syllabusLink:
              prev.syllabusLink === seedItem.syllabusLink
                ? fetched.syllabusLink
                : prev.syllabusLink,
            lectureNotesLink:
              prev.lectureNotesLink === seedItem.lectureNotesLink
                ? fetched.lectureNotesLink
                : prev.lectureNotesLink,
            actualStartTime:
              prev.actualStartTime === seedItem.actualStartTime
                ? fetched.actualStartTime
                : prev.actualStartTime,
            actualEndTime:
              prev.actualEndTime === seedItem.actualEndTime
                ? fetched.actualEndTime
                : prev.actualEndTime,
            teachingDuration: prev.teachingDuration || fetched.teachingDuration,
            attendanceListLink:
              prev.attendanceListLink === seedItem.attendanceListLink
                ? fetched.attendanceListLink
                : prev.attendanceListLink,
            assessmentCriteria:
              prev.assessmentCriteria === seedItem.assessmentCriteria
                ? fetched.assessmentCriteria
                : prev.assessmentCriteria,
            problems:
              prev.problems === seedItem.problems ? fetched.problems : prev.problems,
            reflection:
              prev.reflection === seedItem.reflection
                ? fetched.reflection
                : prev.reflection,
            vaultJsonId: prev.vaultJsonId || fetched.vaultJsonId,
            vault_items: returnedFromSubpage
              ? prev.vault_items
              : prev.vault_items?.length
              ? prev.vault_items
              : fetched.vault_items,
            storageNodeUrl: prev.storageNodeUrl || fetched.storageNodeUrl,
          }));
        }
      });

      return () => {
        cancelled = true;
      };
    }

    let cancelled = false;
    setIsLoadingRecord(true);
    setNotFound(false);

    void fetchTeachingById(sessionId).then((fetched) => {
      if (cancelled) return;
      if (!fetched) {
        setNotFound(true);
        setIsLoadingRecord(false);
        return;
      }
      setExistingItem(fetched);
      setBaselineItem(fetched);
      setFormState(fetched);
      setIsLoadingRecord(false);
    });

    return () => {
      cancelled = true;
    };
  }, [
    isDemoMode,
    tourDemo.demoSession,
    sessionId,
    isEditMode,
    routeState?.item,
    routeState?.baselineItem,
    routeState?.prefilledDate,
  ]);

  const isDirty = useMemo(() => {
    if (isDemoMode || isLoadingRecord || notFound) return false;
    if (!baselineItem) return false;
    return computeTeachingSignature(formState) !== computeTeachingSignature(baselineItem);
  }, [isDemoMode, formState, baselineItem, isLoadingRecord, notFound]);

  const isDirtyRef = useRef<boolean>(false);
  isDirtyRef.current = isDirty;

  const formStateRef = useRef<TeachingItem>(formState);
  formStateRef.current = formState;

  const baselineItemRef = useRef<TeachingItem | null>(baselineItem);
  baselineItemRef.current = baselineItem;

  const handleUpdateField = <K extends keyof TeachingItem>(
    field: K,
    value: TeachingItem[K]
  ) => {
    if (isDemoMode) return;
    setFormState((prev) => ({ ...prev, [field]: value }));
  };

  const handleRemovedSlideFile = (removedSlide: TeachingSlideAttachment) => {
    if (!isStagedTeachingSlide(removedSlide) && removedSlide.fileId) {
      removedSavedSlideFilesRef.current.push(removedSlide);
    }
  };

  const saveSessionInternal = useCallback(async (): Promise<TeachingItem | null> => {
    const current = formStateRef.current;
    if (isDemoMode) return current;

    setHasAttemptedSubmit(true);

    const scheduleMissing =
      !current.label.trim() ||
      !current.teachingDate.trim() ||
      !current.startTime.trim() ||
      !current.endTime.trim();

    if (scheduleMissing) {
      setActiveTab('schedule');
      showXeenapsToast(
        'error',
        'Please complete Session Label, Date, Start Time, and End Time in Schedule.'
      );
      return null;
    }

    if (current.endTime < current.startTime) {
      setActiveTab('schedule');
      showXeenapsToast('error', 'End Time cannot be earlier than Start Time.');
      return null;
    }

    const substanceMissing =
      !current.courseCode.trim() ||
      !current.courseTitle.trim() ||
      !current.topic.trim();

    if (substanceMissing) {
      setActiveTab('substance');
      showXeenapsToast(
        'error',
        'Please complete Course Code, Course Title, and Planned Topic in Substance.'
      );
      return null;
    }

    if (
      current.actualStartTime &&
      current.actualEndTime &&
      current.actualEndTime < current.actualStartTime
    ) {
      setActiveTab('report');
      showXeenapsToast('error', 'Actual End Time cannot be earlier than Actual Start Time.');
      return null;
    }

    setIsSaving(true);
    setSaveStatusText('Preparing files...');
    let uploadedFilesForRollback: Array<{
      fileId?: string;
      nodeUrl?: string;
      sizeBytes?: number;
      nodeId?: string;
    }> = [];

    try {
      const stagedCommit = await commitStagedTeachingUploads(
        current.presentationId || [],
        current.vault_items || [],
        (statusText) => setSaveStatusText(statusText)
      );

      if (!stagedCommit.ok) {
        return null;
      }

      uploadedFilesForRollback = stagedCommit.newlyUploadedFiles;
      setSaveStatusText(isEditMode ? 'Saving changes...' : 'Saving session...');

      const nowIso = new Date().toISOString();
      const payload: TeachingItem = {
        ...current,
        id:
          isEditMode && existingItem
            ? existingItem.id
            : current.id || createSafeTeachingId(),
        presentationId: stripTransientTeachingSlideFields(
          stagedCommit.committedSlides
        ),
        vault_items: stripTransientTeachingVaultFields(
          stagedCommit.committedVaultItems
        ),
        teachingDuration: calculateActualDuration(
          current.actualStartTime,
          current.actualEndTime
        ),
        attendancePercentage: calculateAttendancePercentage(
          current.totalStudentsPresent,
          current.plannedStudents
        ),
        createdAt: existingItem?.createdAt || current.createdAt || nowIso,
        updatedAt: nowIso,
      };

      const ok = await saveTeachingItem(payload);
      if (!ok) {
        await rollbackUploadedTeachingFiles(uploadedFilesForRollback);
        showXeenapsToast('error', 'Failed to save teaching session.');
        return null;
      }

      const deletions: Promise<unknown>[] = [];
      if (removedSavedSlideFilesRef.current.length > 0) {
        for (const s of removedSavedSlideFilesRef.current) {
          if (s.fileId) {
            deletions.push(
              deleteTeachingStorageFile(s.fileId, s.nodeUrl, s.sizeBytes, s.nodeId)
            );
          }
        }
      }

      const nextVaultFileIds = new Set(
        (payload.vault_items || []).map((v) => v.fileId).filter(Boolean)
      );
      for (const prevVault of baselineItemRef.current?.vault_items || []) {
        if (prevVault.fileId && !nextVaultFileIds.has(prevVault.fileId)) {
          deletions.push(
            deleteTeachingStorageFile(
              prevVault.fileId,
              prevVault.nodeUrl,
              prevVault.sizeBytes,
              prevVault.nodeId
            )
          );
        }
      }

      if (deletions.length > 0) {
        await Promise.allSettled(deletions);
      }
      removedSavedSlideFilesRef.current = [];

      setExistingItem(payload);
      setBaselineItem(payload);
      setFormState(payload);
      try {
        sessionStorage.removeItem(baselineStorageKey);
        sessionStorage.removeItem(getBaselineStorageKey('new'));
      } catch {
        // Ignore
      }
      showXeenapsToast(
        'success',
        isEditMode ? 'Teaching session updated.' : 'Teaching session created.'
      );
      return payload;
    } finally {
      setIsSaving(false);
      setSaveStatusText(isEditMode ? 'Save Changes' : 'Save Session');
    }
  }, [isDemoMode, isEditMode, existingItem, baselineStorageKey]);

  const handleDiscardChanges = useCallback(() => {
    revokeStagedTeachingSlides(formStateRef.current.presentationId || []);
    revokeStagedTeachingVaultItems(formStateRef.current.vault_items || []);
    removedSavedSlideFilesRef.current = [];

    if (!isEditMode) {
      for (const vaultFile of formStateRef.current.vault_items || []) {
        if (vaultFile.fileId) {
          void deleteTeachingStorageFile(
            vaultFile.fileId,
            vaultFile.nodeUrl,
            vaultFile.sizeBytes,
            vaultFile.nodeId
          );
        }
      }
    }

    if (baselineItemRef.current) {
      setFormState(baselineItemRef.current);
    }
    try {
      sessionStorage.removeItem(baselineStorageKey);
      sessionStorage.removeItem(getBaselineStorageKey('new'));
    } catch {
      // Ignore
    }
    isDirtyRef.current = false;
    (window as any).xeenapsIsDirty = false;
    showXeenapsToast('info', 'Unsaved teaching changes discarded.');
  }, [isEditMode, baselineStorageKey]);

  const confirmLeaveIfDirty = useCallback(async (): Promise<boolean> => {
    if (isDemoMode) return true;
    if (bypassDirtyGuardRef.current) {
      bypassDirtyGuardRef.current = false;
      return true;
    }
    if (!isDirtyRef.current) return true;

    const res = await Swal.fire({
      ...XEENAPS_SWAL_CONFIG,
      icon: 'question',
      title: 'Unsaved Teaching Changes',
      text: 'You have unsaved modifications in this teaching session. Do you want to save before leaving?',
      showCancelButton: true,
      showDenyButton: true,
      confirmButtonText: 'Save & Continue',
      denyButtonText: 'Discard Changes',
      cancelButtonText: 'Cancel',
    });

    if (res.isConfirmed) {
      const saved = await saveSessionInternal();
      if (!saved) return false;
      isDirtyRef.current = false;
      (window as any).xeenapsIsDirty = false;
      return true;
    }

    if (res.isDenied) {
      handleDiscardChanges();
      return true;
    }

    return false;
  }, [isDemoMode, saveSessionInternal, handleDiscardChanges]);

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
      const delta =
        lockedIdx !== null && nextIdx !== null ? nextIdx - lockedIdx : 0;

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

  const persistBaselineBeforeSubNavigation = () => {
    bypassDirtyGuardRef.current = true;
    (window as any).xeenapsIsDirty = false;
    (window as any).xeenapsConfirmLeaveIfDirty = null;
    if (baselineItemRef.current) {
      try {
        sessionStorage.setItem(
          baselineStorageKey,
          JSON.stringify(baselineItemRef.current)
        );
      } catch {
        // Ignore storage errors
      }
    }
  };

  const handleBack = async () => {
    const canLeave = await confirmLeaveIfDirty();
    if (!canLeave) return;
    try {
      sessionStorage.removeItem(baselineStorageKey);
      sessionStorage.removeItem(getBaselineStorageKey('new'));
    } catch {
      // Ignore
    }
    navigate('/teaching');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isDemoMode) {
      showXeenapsToast('info', 'Tour demo mode: changes are previewed safely offline.');
      return;
    }
    const saved = await saveSessionInternal();
    if (saved && !isEditMode) {
      bypassDirtyGuardRef.current = true;
      (window as any).xeenapsIsDirty = false;
      navigate(`/teaching/${saved.id}`, {
        state: { item: saved, baselineItem: saved, activeTab },
        replace: true,
      });
    }
  };

  const handleDelete = async () => {
    if (isDemoMode || !existingItem) return;
    const confirmed = await showXeenapsDeleteConfirm(1);
    if (!confirmed) return;

    setIsDeleting(true);
    try {
      const ok = await deleteTeachingItem(existingItem.id);
      if (ok) {
        isDirtyRef.current = false;
        (window as any).xeenapsIsDirty = false;
        try {
          sessionStorage.removeItem(baselineStorageKey);
        } catch {
          // Ignore
        }
        showXeenapsToast('success', 'Teaching session deleted.');
        navigate('/teaching', { replace: true });
      } else {
        showXeenapsToast('error', 'Failed to delete teaching session.');
      }
    } finally {
      setIsDeleting(false);
    }
  };

  const handleOpenDocumentationPage = () => {
    if (isDemoMode) {
      navigate(`/teaching/${sessionId}/vault`);
      return;
    }
    persistBaselineBeforeSubNavigation();
    const targetId = isEditMode && sessionId ? sessionId : 'new';
    navigate(`/teaching/${targetId}/vault`, {
      state: {
        item: formState,
        baselineItem: baselineItemRef.current,
        returnTab: activeTab,
        isNewSession: !isEditMode,
      },
    });
  };

  const handleOpenLibraryItem = (libraryId: string) => {
    if (isDemoMode) return;
    persistBaselineBeforeSubNavigation();
    navigate('/library', {
      state: {
        openItemId: libraryId,
        returnToTeaching: isEditMode && sessionId ? sessionId : 'new',
        activeTab: 'substance',
        teachingItem: formState,
      },
    });
  };

  const handleOpenQuestionsWorkspace = () => {
    if (isDemoMode) return;
    persistBaselineBeforeSubNavigation();
    const targetId = isEditMode && sessionId ? sessionId : formState.id;
    navigate(`/teaching/${targetId}/questions`, {
      state: { item: formState },
    });
  };

  const handleConfirmLibrary = (items: SelectedLibraryAttachment[]) => {
    if (isDemoMode) return;
    const existingIds = new Set(formState.referenceLinks.map((r) => r.id));
    const additions = items.filter((i) => !existingIds.has(i.id));
    if (additions.length > 0) {
      handleUpdateField('referenceLinks', [...formState.referenceLinks, ...additions]);
      showXeenapsToast('success', `${additions.length} library reference(s) attached.`);
    }
  };

  const handleConfirmSlides = (items: TeachingSlideAttachment[]) => {
    if (isDemoMode) return;
    const existingIds = new Set(formState.presentationId.map((s) => s.id));
    const additions = items.filter((i) => !existingIds.has(i.id));
    if (additions.length > 0) {
      handleUpdateField('presentationId', [...formState.presentationId, ...additions]);
      showXeenapsToast('success', `${additions.length} presentation(s) attached.`);
    }
  };

  const handleConfirmQuestions = (items: SelectedQuestionAttachment[]) => {
    if (isDemoMode) return;
    const existingIds = new Set(formState.questionBankId.map((q) => q.id));
    const additions = items.filter((i) => !existingIds.has(i.id));
    if (additions.length > 0) {
      handleUpdateField('questionBankId', [...formState.questionBankId, ...additions]);
      showXeenapsToast('success', `${additions.length} question(s) attached.`);
    }
  };

  const isFormBusy = isSaving || isDeleting;
  const activeTourIdForTab =
    activeTab === 'schedule'
      ? 'teaching-schedule-tab'
      : activeTab === 'substance'
      ? 'teaching-substance-tab'
      : 'teaching-report-tab';

  if (isLoadingRecord) {
    return (
      <FormPageContainer>
        <FormStickyHeader title="Teaching Session" onBack={() => void handleBack()} />
        <FormContentArea>
          <div className="space-y-4 animate-pulse">
            <div className="h-10 bg-slate-100 rounded-xl w-2/3" />
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="h-12 bg-slate-100 rounded-xl" />
              <div className="h-12 bg-slate-100 rounded-xl" />
            </div>
            <div className="h-32 bg-slate-100 rounded-xl" />
          </div>
        </FormContentArea>
      </FormPageContainer>
    );
  }

  if (notFound) {
    return (
      <FormPageContainer>
        <FormStickyHeader title="Session Not Found" onBack={() => navigate('/teaching')} />
        <FormContentArea>
          <div className="py-10 text-center space-y-3">
            <p className="text-sm font-bold text-primary">
              The requested teaching session could not be found.
            </p>
            <button
              type="button"
              onClick={() => navigate('/teaching')}
              className="min-h-11 px-4 py-2 rounded-xl bg-primary text-white text-sm font-bold hover:bg-primary-dark transition-colors cursor-pointer"
            >
              Return to Teaching
            </button>
          </div>
        </FormContentArea>
      </FormPageContainer>
    );
  }

  const headerTitle = formState.courseTitle.trim()
    ? formState.courseTitle
    : isEditMode || isDemoMode
    ? formState.label || 'Teaching Session'
    : 'New Teaching Session';

  const headerSubtitle = [
    formState.label,
    formState.teachingDate,
    formState.startTime && formState.endTime
      ? `${formState.startTime} - ${formState.endTime}`
      : '',
  ]
    .filter(Boolean)
    .join(' · ');

  const alreadyAttachedIds =
    pickerMode === 'library'
      ? formState.referenceLinks.map((r) => r.id)
      : pickerMode === 'slides'
      ? formState.presentationId.map((s) => s.id)
      : pickerMode === 'questions'
      ? formState.questionBankId.map((q) => q.id)
      : [];

  return (
    <FormPageContainer>
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4 pb-16">
        <div data-tour="teaching-detail-header">
          <FormStickyHeader
            title={headerTitle}
            subtitle={headerSubtitle || undefined}
            onBack={() => void handleBack()}
            actions={
              <div className="flex flex-wrap items-center justify-end gap-2">
                <TourTriggerButton
                  tourId={activeTourIdForTab}
                  onClick={() => setIsTourHubOpen(true)}
                  ariaLabel="Open Teaching guided tours"
                />

                <CompactDropdown
                  ariaLabel="Session Realization Status"
                  value={formState.status}
                  onChange={(val) =>
                    handleUpdateField('status', val as SessionStatus)
                  }
                  options={SESSION_STATUS_OPTIONS}
                  allowCustom={false}
                  disabled={isFormBusy || isDemoMode}
                  triggerClassName={`min-h-11 font-semibold whitespace-nowrap ${getTeachingStatusClass(
                    formState.status
                  )}`}
                />

                <button
                  type="button"
                  onClick={handleOpenDocumentationPage}
                  disabled={isFormBusy}
                  className="inline-flex items-center justify-center gap-2 min-h-11 px-4 py-2 rounded-xl border border-slate-200 bg-white text-primary hover:border-primary text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50"
                >
                  <FolderOpen className="w-4 h-4 shrink-0" />
                  <span>Documentation</span>
                </button>

                {isEditMode && (
                  <button
                    type="button"
                    onClick={() => void handleDelete()}
                    disabled={isFormBusy}
                    className="inline-flex items-center justify-center gap-2 min-h-11 px-4 py-2 rounded-xl border border-rose-200 bg-white text-rose-600 hover:bg-rose-50 text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <Trash2 className="w-4 h-4 shrink-0" />
                    <span>{isDeleting ? 'Deleting...' : 'Delete'}</span>
                  </button>
                )}

                <button
                  type="submit"
                  disabled={isFormBusy || isDemoMode}
                  className="inline-flex items-center justify-center gap-2 min-h-11 px-4 py-2 rounded-xl bg-primary hover:bg-primary-dark text-white text-sm font-bold transition-colors cursor-pointer disabled:opacity-50"
                >
                  <Save className="w-4 h-4 shrink-0" />
                  <span>{isSaving ? saveStatusText : isEditMode ? 'Save Changes' : 'Save Session'}</span>
                </button>
              </div>
            }
          />
        </div>

        {/* 3 Main Lifecycle Tabs */}
        <div
          data-tour="teaching-detail-tabs"
          className="bg-slate-100 p-1 rounded-xl grid grid-cols-3 sm:inline-flex items-center gap-1 border border-slate-200/80"
        >
          {(
            [
              { key: 'schedule', label: '1. Schedule' },
              { key: 'substance', label: '2. Substance' },
              { key: 'report', label: '3. Report' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key)}
              className={`min-h-11 sm:min-h-10 px-3 sm:px-4 py-2 rounded-lg text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap text-center ${
                activeTab === tab.key
                  ? 'bg-primary text-white shadow-sm'
                  : 'text-slate-600 hover:text-primary hover:bg-white/70'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <FormContentArea>
          {activeTab === 'schedule' && (
            <TeachingScheduleTab
              formState={formState}
              onUpdateField={handleUpdateField}
              hasAttemptedSubmit={hasAttemptedSubmit}
              disabled={isFormBusy || isDemoMode}
            />
          )}

          {activeTab === 'substance' && (
            <TeachingSubstanceTab
              formState={formState}
              onUpdateField={handleUpdateField}
              onOpenResourcePicker={(mode) => {
                if (!isDemoMode) setPickerMode(mode);
              }}
              onOpenLibraryItem={handleOpenLibraryItem}
              onOpenQuestionsWorkspace={handleOpenQuestionsWorkspace}
              onRemovedSlideFile={handleRemovedSlideFile}
              onPreviewFile={setPreviewTarget}
              hasAttemptedSubmit={hasAttemptedSubmit}
              disabled={isFormBusy || isDemoMode}
            />
          )}

          {activeTab === 'report' && (
            <TeachingReportTab
              formState={formState}
              onUpdateField={handleUpdateField}
              disabled={isFormBusy || isDemoMode}
            />
          )}
        </FormContentArea>
      </form>

      {/* Resource Attachment Picker Modal */}
      {pickerMode && !isDemoMode && (
        <ResourcePicker
          isOpen
          mode={pickerMode}
          alreadyAttachedIds={alreadyAttachedIds}
          onConfirmLibrary={handleConfirmLibrary}
          onConfirmSlides={handleConfirmSlides}
          onConfirmQuestions={handleConfirmQuestions}
          onClose={() => setPickerMode(null)}
        />
      )}

      {/* File Preview Modal */}
      <TeachingFilePreviewModal
        preview={previewTarget}
        onClose={() => setPreviewTarget(null)}
      />

      {/* Teaching Guided Tour Hub Modal */}
      <ModuleTourHubModal
        hubId="teaching"
        isOpen={isTourHubOpen}
        onClose={() => setIsTourHubOpen(false)}
      />
    </FormPageContainer>
  );
};

export default TeachingDetail;
