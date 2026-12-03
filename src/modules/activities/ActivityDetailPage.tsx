import React, { useEffect, useRef, useState } from 'react';
// @ts-ignore
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { TrashIcon } from '@heroicons/react/24/outline';
import { Pin } from 'lucide-react';
import {
  ActivityItem,
  ActivityLevel,
  ActivityRole,
  ActivityType,
  ActivityVaultItem,
} from '@logic/types';
import {
  checkActivityStorageQuota,
  createSafeActivityId,
  deleteActivity,
  deleteActivityStorageFile,
  fetchActivityById,
  saveActivity,
  toggleActivityFavorite,
  uploadActivityFileToS3,
} from '@logic/services/ActivityService';
import {
  getCurrentDeviceDate,
  showXeenapsDeleteConfirm,
  showXeenapsToast,
  XEENAPS_SWAL_CONFIG,
} from '@logic/utils';
import Swal from 'sweetalert2';
import { useGuidedTour } from '@logic/context/GuidedTourContext';
import { useRouteTourStarter } from '@logic/hooks/useRouteTourStarter';
import TourTriggerButton from '@ui/components/common/TourTriggerButton';
import ModuleTourHubModal from '@ui/components/common/ModuleTourHubModal';
import {
  FormAutoTextarea,
  FormContentArea,
  FormDropdown,
  FormField,
  FormPageContainer,
  FormStickyHeader,
} from '@ui/components/common/FormComponents';
import {
  ACTIVITY_LEVEL_OPTIONS,
  ACTIVITY_ROLE_OPTIONS,
  ACTIVITY_TYPE_OPTIONS,
  isEndDateValid,
  isSafeHttpUrl,
  normalizeActivityUrl,
} from './utils/activityHelpers';
import {
  commitStagedActivityVaultUploads,
  isStagedActivityVaultItem,
  revokeStagedActivityVaultItems,
  rollbackUploadedActivityVaultFiles,
  stripTransientActivityVaultFields,
} from './utils/activityVaultStaging';
import {
  DEMO_ACTIVITY_CERT_PREVIEW_DATA_URL,
  DEMO_ACTIVITY_PRIMARY,
  isDemoActivityId,
} from './activitiesDemoFixtures';
import {
  ALL_ACTIVITIES_TOUR_IDS,
  useActivitiesDetailTourDemo,
} from './useActivitiesTourDemo';
import { ActivityRichEditor } from './components/ActivityRichEditor';
import { ActivityCertificateUploader } from './components/ActivityCertificateUploader';
import { ActivityDocumentationFolder } from './components/ActivityDocumentationFolder';
import {
  ActivityFilePreviewModal,
  ActivityPreviewTarget,
} from './components/ActivityFilePreviewModal';

interface ActivityFormState {
  eventName: string;
  link: string;
  organizer: string;
  location: string;
  type: ActivityType;
  level: ActivityLevel;
  role: ActivityRole;
  startDate: string;
  endDate: string;
  certificateNumber: string;
  credit: string;
  description: string;
  isFavorite: boolean;
  certificateFileId: string;
  certificateNodeUrl: string;
  certificateFileName: string;
  certificateMimeType: string;
  vault_items: ActivityVaultItem[];
}

const createInitialFormState = (): ActivityFormState => {
  const today = getCurrentDeviceDate();
  return {
    eventName: '',
    link: '',
    organizer: '',
    location: '',
    type: ActivityType.SEMINAR,
    level: ActivityLevel.NATIONAL,
    role: ActivityRole.PARTICIPANT,
    startDate: today,
    endDate: today,
    certificateNumber: '',
    credit: '',
    description: '',
    isFavorite: false,
    certificateFileId: '',
    certificateNodeUrl: '',
    certificateFileName: '',
    certificateMimeType: '',
    vault_items: [],
  };
};

const mapItemToFormState = (item: ActivityItem): ActivityFormState => ({
  eventName: item.eventName || '',
  link: item.link || '',
  organizer: item.organizer || '',
  location: item.location || '',
  type: item.type || ActivityType.SEMINAR,
  level: item.level || ActivityLevel.NATIONAL,
  role: item.role || ActivityRole.PARTICIPANT,
  startDate: item.startDate || '',
  endDate: item.endDate || item.startDate || '',
  certificateNumber: item.certificateNumber || '',
  credit: item.credit || '',
  description: item.description || '',
  isFavorite: Boolean(item.isFavorite),
  certificateFileId: item.certificateFileId || '',
  certificateNodeUrl: item.certificateNodeUrl || '',
  certificateFileName: item.certificateFileName || '',
  certificateMimeType: item.certificateMimeType || '',
  vault_items: Array.isArray(item.vault_items) ? item.vault_items : [],
});

export const ActivityDetailPage: React.FC = () => {
  const { activityId } = useParams<{ activityId?: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const routeState = (location.state as { activity?: ActivityItem } | null) || null;

  const isEditMode = Boolean(activityId && activityId !== 'new');
  const isDemoAct = isDemoActivityId(activityId);

  useRouteTourStarter(ALL_ACTIVITIES_TOUR_IDS);
  const { reopenHubRequest, clearReopenHubRequest } = useGuidedTour();
  const tourDemo = useActivitiesDetailTourDemo();
  const [isTourHubOpen, setIsTourHubOpen] = useState(false);

  useEffect(() => {
    if (reopenHubRequest?.hubId === 'activities') {
      setIsTourHubOpen(true);
      clearReopenHubRequest();
    }
  }, [reopenHubRequest, clearReopenHubRequest]);

  const [existingActivity, setExistingActivity] = useState<ActivityItem | null>(
    isDemoAct ? DEMO_ACTIVITY_PRIMARY : routeState?.activity || null
  );
  const [formState, setFormState] = useState<ActivityFormState>(() =>
    isDemoAct
      ? mapItemToFormState(DEMO_ACTIVITY_PRIMARY)
      : routeState?.activity
      ? mapItemToFormState(routeState.activity)
      : createInitialFormState()
  );

  const [stagedCertFile, setStagedCertFile] = useState<File | null>(null);
  const [isLoadingRecord, setIsLoadingRecord] = useState<boolean>(
    isEditMode && !isDemoAct && !routeState?.activity
  );
  const [notFound, setNotFound] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [isPinning, setIsPinning] = useState<boolean>(false);
  const [isDeleting, setIsDeleting] = useState<boolean>(false);
  const [hasAttemptedSubmit, setHasAttemptedSubmit] = useState<boolean>(false);
  const [previewTarget, setPreviewTarget] = useState<ActivityPreviewTarget | null>(null);

  const removedSavedCertRef = useRef<{ fileId: string; nodeUrl: string } | null>(null);
  const removedSavedVaultFilesRef = useRef<ActivityVaultItem[]>([]);
  const editedFieldsRef = useRef<Set<keyof ActivityFormState>>(new Set());
  const vaultItemsRef = useRef<ActivityVaultItem[]>(formState.vault_items);
  vaultItemsRef.current = formState.vault_items;

  useEffect(() => {
    return () => {
      revokeStagedActivityVaultItems(vaultItemsRef.current || []);
    };
  }, []);

  const updateFormField = <K extends keyof ActivityFormState>(
    field: K,
    value: ActivityFormState[K]
  ) => {
    editedFieldsRef.current.add(field);
    setFormState((prev) => ({ ...prev, [field]: value }));
  };

  useEffect(() => {
    editedFieldsRef.current.clear();

    if (isDemoAct) {
      setExistingActivity(DEMO_ACTIVITY_PRIMARY);
      setFormState(mapItemToFormState(DEMO_ACTIVITY_PRIMARY));
      setStagedCertFile(null);
      setIsLoadingRecord(false);
      setNotFound(false);
      return;
    }

    if (!isEditMode || !activityId) {
      setExistingActivity(null);
      setFormState(createInitialFormState());
      setStagedCertFile(null);
      setIsLoadingRecord(false);
      setNotFound(false);
      return;
    }

    if (routeState?.activity && routeState.activity.id === activityId) {
      setExistingActivity(routeState.activity);
      setFormState(mapItemToFormState(routeState.activity));
      setIsLoadingRecord(false);
      setNotFound(false);

      let cancelled = false;
      void fetchActivityById(activityId).then((fetched) => {
        if (cancelled || !fetched) return;
        setExistingActivity(fetched);
        const fullForm = mapItemToFormState(fetched);
        setFormState((prev) => {
          const edited = editedFieldsRef.current;
          if (edited.size === 0) return fullForm;
          const next = { ...fullForm };
          for (const key of edited) {
            (next as any)[key] = prev[key];
          }
          return next;
        });
      });

      return () => {
        cancelled = true;
      };
    }

    let cancelled = false;
    setIsLoadingRecord(true);
    setNotFound(false);

    void fetchActivityById(activityId).then((fetched) => {
      if (cancelled) return;
      if (!fetched) {
        setNotFound(true);
        setIsLoadingRecord(false);
        return;
      }
      setExistingActivity(fetched);
      setFormState(mapItemToFormState(fetched));
      setIsLoadingRecord(false);
    });

    return () => {
      cancelled = true;
    };
  }, [activityId, isEditMode, isDemoAct, routeState?.activity]);

  const titleInvalid = hasAttemptedSubmit && !formState.eventName.trim();
  const organizerInvalid = hasAttemptedSubmit && !formState.organizer.trim();
  const dateRangeInvalid = !isEndDateValid(formState.startDate, formState.endDate);
  const normalizedLink = formState.link.trim() ? normalizeActivityUrl(formState.link) : '';
  const linkInvalid =
    Boolean(formState.link.trim()) && !isSafeHttpUrl(normalizedLink);

  const handleBack = () => {
    navigate('/activities');
  };

  const handleTogglePin = async () => {
    if (isDemoAct || tourDemo.isActive) {
      showXeenapsToast('info', 'Demo preview: Sample activities stay untouched during the tour.');
      return;
    }
    if (!isEditMode || !existingActivity) {
      setFormState((prev) => ({ ...prev, isFavorite: !prev.isFavorite }));
      return;
    }

    setIsPinning(true);
    try {
      const updated = await toggleActivityFavorite({
        ...existingActivity,
        isFavorite: formState.isFavorite,
      });
      if (updated) {
        setExistingActivity(updated);
        setFormState((prev) => ({ ...prev, isFavorite: updated.isFavorite }));
        showXeenapsToast(
          'success',
          updated.isFavorite ? 'Activity pinned.' : 'Activity unpinned.'
        );
      }
    } finally {
      setIsPinning(false);
    }
  };

  const handleSelectCertificate = (file: File) => {
    if (formState.certificateFileId) {
      removedSavedCertRef.current = {
        fileId: formState.certificateFileId,
        nodeUrl: formState.certificateNodeUrl,
      };
    }
    setStagedCertFile(file);
  };

  const handleRemoveCertificate = () => {
    if (formState.certificateFileId) {
      removedSavedCertRef.current = {
        fileId: formState.certificateFileId,
        nodeUrl: formState.certificateNodeUrl,
      };
    }
    setStagedCertFile(null);
    editedFieldsRef.current.add('certificateFileId');
    editedFieldsRef.current.add('certificateNodeUrl');
    editedFieldsRef.current.add('certificateFileName');
    editedFieldsRef.current.add('certificateMimeType');
    setFormState((prev) => ({
      ...prev,
      certificateFileId: '',
      certificateNodeUrl: '',
      certificateFileName: '',
      certificateMimeType: '',
    }));
    showXeenapsToast('info', 'Certificate removed.');
  };

  const handleVaultItemsChange = (nextVaultItems: ActivityVaultItem[]) => {
    editedFieldsRef.current.add('vault_items');
    setFormState((prev) => ({ ...prev, vault_items: nextVaultItems }));
  };

  const handleRemovedVaultFile = (removedItem: ActivityVaultItem) => {
    if (removedItem.fileId) {
      removedSavedVaultFilesRef.current.push(removedItem);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isDemoAct || tourDemo.isActive) {
      showXeenapsToast('info', 'Demo preview: Sample activities stay untouched during the tour.');
      return;
    }
    setHasAttemptedSubmit(true);

    if (!formState.eventName.trim()) {
      showXeenapsToast('error', 'Activity Title is required.');
      return;
    }

    if (!formState.organizer.trim()) {
      showXeenapsToast('error', 'Organizer is required.');
      return;
    }

    if (dateRangeInvalid) {
      showXeenapsToast('error', 'End Date cannot be earlier than Start Date.');
      return;
    }

    if (linkInvalid) {
      showXeenapsToast('error', 'Please enter a valid Event Link URL starting with https:// or http://.');
      return;
    }

    setIsSaving(true);
    let newlyUploadedCert: {
      fileId: string;
      nodeId?: string;
      encodedNodeUrl: string;
      sizeBytes: number;
    } | null = null;
    let newlyUploadedVaultFiles: ActivityVaultItem[] = [];

    try {
      const hasStagedVaultFiles = formState.vault_items.some(isStagedActivityVaultItem);
      if (stagedCertFile && !hasStagedVaultFiles) {
        let certQuota: { ok: boolean; reason?: 'NO_CONFIG' | 'QUOTA_EXCEEDED' } = { ok: true };
        try {
          certQuota = await checkActivityStorageQuota(stagedCertFile.size);
        } catch {
          certQuota = { ok: false, reason: 'NO_CONFIG' };
        }
        if (!certQuota.ok) {
          await Swal.fire({
            ...XEENAPS_SWAL_CONFIG,
            icon: 'warning',
            title: certQuota.reason === 'NO_CONFIG' ? 'Storage Not Configured' : 'Storage Full',
            text:
              certQuota.reason === 'NO_CONFIG'
                ? 'Please configure an active S3 storage node in Settings before uploading certificate files.'
                : 'Your remaining storage quota is insufficient for this certificate file.',
          });
          return;
        }
      }

      const stagedCommit = await commitStagedActivityVaultUploads(
        formState.vault_items,
        stagedCertFile?.size || 0
      );
      if (!stagedCommit.ok) {
        return;
      }
      newlyUploadedVaultFiles = stagedCommit.newlyUploadedFiles;

      let certificateFileId = formState.certificateFileId;
      let certificateNodeUrl = formState.certificateNodeUrl;
      let certificateFileName = formState.certificateFileName;
      let certificateMimeType = formState.certificateMimeType;

      if (stagedCertFile) {
        const uploadedCert = await uploadActivityFileToS3(stagedCertFile);
        if (!uploadedCert) {
          await rollbackUploadedActivityVaultFiles(newlyUploadedVaultFiles);
          showXeenapsToast(
            'error',
            'Failed to upload certificate file. Check your S3 Storage configuration.'
          );
          return;
        }
        newlyUploadedCert = {
          fileId: uploadedCert.fileId,
          nodeId: uploadedCert.nodeId,
          encodedNodeUrl: uploadedCert.encodedNodeUrl,
          sizeBytes: uploadedCert.sizeBytes,
        };
        certificateFileId = uploadedCert.fileId;
        certificateNodeUrl = uploadedCert.encodedNodeUrl;
        certificateFileName = uploadedCert.fileName;
        certificateMimeType = uploadedCert.mimeType;
      }

      const nowIso = new Date().toISOString();
      const targetId = isEditMode && existingActivity ? existingActivity.id : createSafeActivityId();

      const payload: ActivityItem = {
        id: targetId,
        type: formState.type,
        eventName: formState.eventName.trim(),
        organizer: formState.organizer.trim(),
        location: formState.location.trim(),
        level: formState.level,
        startDate: formState.startDate,
        endDate: formState.endDate || formState.startDate,
        role: formState.role,
        description: formState.description,
        notes: existingActivity?.notes || '',
        certificateNumber: formState.certificateNumber.trim(),
        credit: formState.credit.trim(),
        link: normalizedLink,
        isFavorite: Boolean(formState.isFavorite),
        vaultJsonId: existingActivity?.vaultJsonId || '',
        vault_items: stripTransientActivityVaultFields(stagedCommit.committedItems),
        storageNodeUrl: existingActivity?.storageNodeUrl || '',
        certificateFileId,
        certificateNodeUrl,
        certificateFileName,
        certificateMimeType,
        createdAt: existingActivity?.createdAt || nowIso,
        updatedAt: nowIso,
      };

      const ok = await saveActivity(payload);
      if (!ok) {
        if (newlyUploadedCert) {
          await deleteActivityStorageFile(
            newlyUploadedCert.fileId,
            newlyUploadedCert.encodedNodeUrl,
            newlyUploadedCert.sizeBytes,
            newlyUploadedCert.nodeId
          ).catch(() => false);
        }
        await rollbackUploadedActivityVaultFiles(newlyUploadedVaultFiles);
        showXeenapsToast('error', 'Failed to save activity record.');
        return;
      }

      const deletions: Promise<boolean>[] = [];
      if (removedSavedCertRef.current?.fileId) {
        deletions.push(
          deleteActivityStorageFile(
            removedSavedCertRef.current.fileId,
            removedSavedCertRef.current.nodeUrl
          )
        );
      }
      for (const removedVault of removedSavedVaultFilesRef.current) {
        if (removedVault.fileId) {
          deletions.push(
            deleteActivityStorageFile(
              removedVault.fileId,
              removedVault.nodeUrl,
              removedVault.sizeBytes,
              removedVault.nodeId
            )
          );
        }
      }
      if (deletions.length > 0) {
        await Promise.allSettled(deletions);
      }
      removedSavedCertRef.current = null;
      removedSavedVaultFilesRef.current = [];

      setExistingActivity(payload);
      setStagedCertFile(null);
      setFormState(mapItemToFormState(payload));
      showXeenapsToast(
        'success',
        isEditMode ? 'Activity updated successfully.' : 'Activity added successfully.'
      );

      if (!isEditMode) {
        navigate(`/activities/${payload.id}`, {
          state: { activity: payload },
          replace: true,
        });
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async () => {
    if (isDemoAct || tourDemo.isActive) {
      showXeenapsToast('info', 'Demo preview: Sample activities stay untouched during the tour.');
      return;
    }
    if (!existingActivity) return;
    const confirmed = await showXeenapsDeleteConfirm(1);
    if (!confirmed) return;

    setIsDeleting(true);
    try {
      const ok = await deleteActivity(existingActivity.id);
      if (ok) {
        showXeenapsToast('success', 'Activity deleted.');
        navigate('/activities', { replace: true });
      } else {
        showXeenapsToast('error', 'Failed to delete activity.');
      }
    } finally {
      setIsDeleting(false);
    }
  };

  const isFormBusy = isSaving || isDeleting;

  if (isLoadingRecord) {
    return (
      <FormPageContainer>
        <FormStickyHeader title="Activity Details" onBack={handleBack} />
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
        <FormStickyHeader title="Activity Not Found" onBack={handleBack} />
        <FormContentArea>
          <div className="py-10 text-center space-y-3">
            <p className="text-sm font-bold text-primary">
              The requested activity record could not be found.
            </p>
            <button
              type="button"
              onClick={handleBack}
              className="inline-flex items-center gap-2 min-h-11 px-4 py-2 rounded-xl bg-primary text-white text-sm font-bold hover:bg-primary-dark transition-colors cursor-pointer"
            >
              <span>Return to Activities</span>
            </button>
          </div>
        </FormContentArea>
      </FormPageContainer>
    );
  }

  return (
    <FormPageContainer>
      <form onSubmit={handleSubmit} className="space-y-4 pb-16">
        <FormStickyHeader
          title={isEditMode ? 'Activity Details' : 'Add Activity'}
          onBack={handleBack}
          actions={
            <div
              data-tour="activities-detail-header"
              className="flex flex-wrap items-center justify-end gap-2"
            >
              <TourTriggerButton
                tourId="activities-workspace"
                onClick={() => setIsTourHubOpen(true)}
                ariaLabel="Open Activities guided tours"
              />
              <button
                type="button"
                onClick={() => void handleTogglePin()}
                disabled={isFormBusy || isPinning}
                className={`inline-flex items-center gap-2 min-h-11 px-3.5 py-2 rounded-xl border text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50 ${
                  formState.isFavorite
                    ? 'bg-amber-50 border-amber-300 text-amber-800 hover:bg-amber-100'
                    : 'bg-white border-slate-200 text-slate-700 hover:border-primary hover:text-primary'
                }`}
              >
                <Pin className="w-4 h-4 shrink-0" />
                <span>{formState.isFavorite ? 'Pinned' : 'Pin'}</span>
              </button>

              {isEditMode && (
                <button
                  type="button"
                  onClick={() => void handleDelete()}
                  disabled={isFormBusy}
                  className="inline-flex items-center gap-2 min-h-11 px-3.5 py-2 rounded-xl border border-rose-200 bg-white text-rose-600 hover:bg-rose-50 text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50"
                >
                  <TrashIcon className="w-4 h-4 shrink-0" />
                  <span>{isDeleting ? 'Deleting...' : 'Delete'}</span>
                </button>
              )}

              <button
                type="submit"
                disabled={isFormBusy}
                className="inline-flex items-center justify-center min-h-11 px-4 py-2 rounded-xl bg-primary hover:bg-primary-dark text-white text-sm font-bold transition-colors cursor-pointer disabled:opacity-50"
              >
                {isSaving ? 'Saving...' : isEditMode ? 'Save Changes' : 'Save Activity'}
              </button>
            </div>
          }
        />

        <FormContentArea>
          {/* Section 1: Basic Information & Organizer */}
          <div data-tour="activities-basic-section" className="space-y-4">
            <h3 className="text-lg font-bold text-primary border-b border-slate-100 pb-2.5">
              Basic Information &amp; Organizer
            </h3>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
              <FormField
                label="Activity Title"
                required
                error={titleInvalid ? 'Activity Title is required.' : false}
                className="lg:col-span-7 min-w-0"
              >
                <FormAutoTextarea
                  value={formState.eventName}
                  onChange={(val) => updateFormField('eventName', val)}
                  placeholder="e.g. International Conference on Digital Learning 2026"
                  disabled={isFormBusy}
                />
              </FormField>

              <FormField
                label="Organizer"
                required
                error={organizerInvalid ? 'Organizer is required.' : false}
                className="lg:col-span-5 min-w-0"
              >
                <input
                  type="text"
                  value={formState.organizer}
                  onChange={(e) => updateFormField('organizer', e.target.value)}
                  placeholder="e.g. Universitas Indonesia"
                  disabled={isFormBusy}
                  className="w-full min-w-0 min-h-11 px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50/70 text-base font-normal text-slate-800 placeholder:text-slate-400 placeholder:font-normal focus:outline-none focus:bg-white focus:border-primary focus:ring-2 focus:ring-primary/10 transition-colors disabled:opacity-50"
                />
              </FormField>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <FormField
                label="Event Link"
                error={
                  linkInvalid
                    ? 'Enter a valid URL starting with https:// or http://'
                    : false
                }
                className="min-w-0"
              >
                <input
                  type="text"
                  value={formState.link}
                  onChange={(e) => updateFormField('link', e.target.value)}
                  placeholder="e.g. https://event-website.org/program"
                  disabled={isFormBusy}
                  className="w-full min-w-0 min-h-11 px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50/70 text-base font-mono font-normal text-slate-800 placeholder:text-slate-400 placeholder:font-normal focus:outline-none focus:bg-white focus:border-primary focus:ring-2 focus:ring-primary/10 transition-colors disabled:opacity-50"
                />
              </FormField>

              <FormField label="Specific Location" className="min-w-0">
                <input
                  type="text"
                  value={formState.location}
                  onChange={(e) => updateFormField('location', e.target.value)}
                  placeholder="e.g. Jakarta, Indonesia or Online"
                  disabled={isFormBusy}
                  className="w-full min-w-0 min-h-11 px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50/70 text-base font-normal text-slate-800 placeholder:text-slate-400 placeholder:font-normal focus:outline-none focus:bg-white focus:border-primary focus:ring-2 focus:ring-primary/10 transition-colors disabled:opacity-50"
                />
              </FormField>
            </div>
          </div>

          {/* Section 2: Classification & Timeline */}
          <div
            data-tour="activities-classification-section"
            className="bg-slate-50/50 p-4 sm:p-5 rounded-2xl border border-slate-200/70 space-y-4"
          >
            <h3 className="text-lg font-bold text-primary border-b border-slate-200/60 pb-2.5">
              Classification &amp; Timeline
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
              <FormField label="Activity Type" required className="min-w-0">
                <FormDropdown
                  value={formState.type}
                  onChange={(val) => updateFormField('type', val as ActivityType)}
                  options={ACTIVITY_TYPE_OPTIONS}
                  placeholder="Select activity type"
                  allowCustom={false}
                  disabled={isFormBusy}
                />
              </FormField>

              <FormField label="Level" required className="min-w-0">
                <FormDropdown
                  value={formState.level}
                  onChange={(val) => updateFormField('level', val as ActivityLevel)}
                  options={ACTIVITY_LEVEL_OPTIONS}
                  placeholder="Select level"
                  allowCustom={false}
                  disabled={isFormBusy}
                />
              </FormField>

              <FormField label="Assigned Role" required className="min-w-0">
                <FormDropdown
                  value={formState.role}
                  onChange={(val) => updateFormField('role', val as ActivityRole)}
                  options={ACTIVITY_ROLE_OPTIONS}
                  placeholder="Select role"
                  allowCustom={false}
                  disabled={isFormBusy}
                />
              </FormField>

              <FormField label="Start Date" required className="min-w-0">
                <input
                  type="date"
                  value={formState.startDate}
                  onChange={(e) => {
                    const nextStart = e.target.value;
                    editedFieldsRef.current.add('startDate');
                    editedFieldsRef.current.add('endDate');
                    setFormState((prev) => ({
                      ...prev,
                      startDate: nextStart,
                      endDate: !prev.endDate || prev.endDate < nextStart ? nextStart : prev.endDate,
                    }));
                  }}
                  disabled={isFormBusy}
                  className="w-full min-w-0 min-h-11 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-base font-mono font-medium text-slate-800 focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/10 transition-colors disabled:opacity-50"
                />
              </FormField>

              <FormField
                label="End Date"
                required
                error={dateRangeInvalid ? 'End Date must be on or after Start Date.' : false}
                className="min-w-0"
              >
                <input
                  type="date"
                  value={formState.endDate}
                  min={formState.startDate || undefined}
                  onChange={(e) => updateFormField('endDate', e.target.value)}
                  disabled={isFormBusy}
                  className="w-full min-w-0 min-h-11 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-base font-mono font-medium text-slate-800 focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/10 transition-colors disabled:opacity-50"
                />
              </FormField>
            </div>
          </div>

          {/* Section 3: Credentials & Points */}
          <div data-tour="activities-credentials-section" className="space-y-4">
            <h3 className="text-lg font-bold text-primary border-b border-slate-100 pb-2.5">
              Credentials &amp; Credit Points
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <FormField label="Certificate Number" className="min-w-0">
                <input
                  type="text"
                  value={formState.certificateNumber}
                  onChange={(e) => updateFormField('certificateNumber', e.target.value)}
                  placeholder="e.g. CERT-2026-00419"
                  disabled={isFormBusy}
                  className="w-full min-w-0 min-h-11 px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50/70 text-base font-mono font-normal text-slate-800 placeholder:text-slate-400 placeholder:font-normal focus:outline-none focus:bg-white focus:border-primary focus:ring-2 focus:ring-primary/10 transition-colors disabled:opacity-50"
                />
              </FormField>

              <FormField label="Credit Points" className="min-w-0">
                <input
                  type="text"
                  value={formState.credit}
                  onChange={(e) => updateFormField('credit', e.target.value)}
                  placeholder="e.g. 2.0 SKP, 3 SKS, or 10 JPL"
                  disabled={isFormBusy}
                  className="w-full min-w-0 min-h-11 px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50/70 text-base font-mono font-normal text-slate-800 placeholder:text-slate-400 placeholder:font-normal focus:outline-none focus:bg-white focus:border-primary focus:ring-2 focus:ring-primary/10 transition-colors disabled:opacity-50"
                />
              </FormField>
            </div>

            <FormField label="Certificate File (PDF, JPG, PNG)">
              <ActivityCertificateUploader
                stagedFile={stagedCertFile}
                existingFileId={formState.certificateFileId}
                existingNodeUrl={formState.certificateNodeUrl}
                existingFileName={formState.certificateFileName}
                existingMimeType={formState.certificateMimeType}
                demoPreviewUrl={
                  isDemoAct || tourDemo.isActive
                    ? DEMO_ACTIVITY_CERT_PREVIEW_DATA_URL
                    : undefined
                }
                onSelectFile={(file) => {
                  if (!isDemoAct && !tourDemo.isActive) {
                    handleSelectCertificate(file);
                  }
                }}
                onRemoveFile={() => {
                  if (!isDemoAct && !tourDemo.isActive) {
                    handleRemoveCertificate();
                  }
                }}
                onPreviewUrl={setPreviewTarget}
                disabled={isFormBusy}
              />
            </FormField>
          </div>

          {/* Section 4: Activity Summary */}
          <div data-tour="activities-summary-section">
            <FormField label="Activity Summary">
              <ActivityRichEditor
                value={formState.description}
                onChange={(val) => updateFormField('description', val)}
                disabled={isFormBusy}
              />
            </FormField>
          </div>

          {/* Section 5: Documentation Folder */}
          <div data-tour="activities-docs-section">
            <ActivityDocumentationFolder
              items={formState.vault_items}
              onChange={(next) => {
                if (!isDemoAct && !tourDemo.isActive) {
                  handleVaultItemsChange(next);
                }
              }}
              onRemovedS3File={handleRemovedVaultFile}
              onPreviewFile={setPreviewTarget}
              disabled={isFormBusy}
            />
          </div>
        </FormContentArea>
      </form>

      <ActivityFilePreviewModal
        preview={previewTarget}
        onClose={() => {
          if (previewTarget?.url.startsWith('blob:')) {
            URL.revokeObjectURL(previewTarget.url);
          }
          setPreviewTarget(null);
        }}
      />

      <ModuleTourHubModal
        hubId="activities"
        isOpen={isTourHubOpen}
        onClose={() => setIsTourHubOpen(false)}
      />
    </FormPageContainer>
  );
};

export default ActivityDetailPage;
