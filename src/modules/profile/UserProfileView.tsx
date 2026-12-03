import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
// @ts-ignore
import { useNavigate, useLocation } from 'react-router-dom';
import Swal from 'sweetalert2';
import {
  ArrowPathIcon,
  ArrowUpTrayIcon,
  KeyIcon,
  TrashIcon,
} from '@heroicons/react/24/outline';
import { CareerEntry, EducationEntry, UserProfile } from '@logic/types';
import {
  fetchCareerFromSupabase,
  fetchEducationFromSupabase,
  fetchProfileFromSupabase,
  upsertProfileToSupabase,
} from '@logic/services/ProfileSupabaseService';
import {
  calculateDynamicAge,
  createProfilePhotoThumbnail,
  deleteProfilePhoto,
  ensureProfileIdentifier,
  ProfilePhotoThumbnail,
  resolveProfilePhotoUrl,
  uploadProfilePhoto,
} from '@logic/services/ProfileService';
import { BRAND_ASSETS } from '@ui/styles/assets';
import { showXeenapsToast, XEENAPS_SWAL_CONFIG } from '@logic/utils';
import {
  FormField,
  FormInput,
  FormPageContainer,
  FormSectionCard,
} from '@ui/components/common/FormComponents';
import { StandardButton } from '@ui/components/common/ButtonComponents';
import { useGuidedTour } from '@logic/context/GuidedTourContext';
import TourTriggerButton from '@ui/components/common/TourTriggerButton';
import { EducationHistorySection } from './components/EducationHistorySection';
import { CareerHistorySection } from './components/CareerHistorySection';
import ChangePasswordModal from './components/ChangePasswordModal';
import { useProfileTourDemo } from './useProfileTourDemo';

const createEmptyProfile = (): UserProfile => ({
  fullName: '',
  photoUrl: '',
  photoFileId: '',
  photoNodeUrl: '',
  birthDate: '',
  address: '',
  email: '',
  phone: '',
  sintaId: '',
  scopusId: '',
  wosId: '',
  googleScholarId: '',
  jobTitle: '',
  affiliation: '',
  uniqueAppId: ensureProfileIdentifier(),
  socialMedia: '',
});

const computeProfileSignature = (profile: UserProfile): string =>
  JSON.stringify({
    fullName: profile.fullName || '',
    photoUrl: profile.photoUrl || '',
    photoFileId: profile.photoFileId || '',
    photoNodeUrl: profile.photoNodeUrl || '',
    birthDate: profile.birthDate || '',
    address: profile.address || '',
    email: profile.email || '',
    phone: profile.phone || '',
    sintaId: profile.sintaId || '',
    scopusId: profile.scopusId || '',
    wosId: profile.wosId || '',
    googleScholarId: profile.googleScholarId || '',
    jobTitle: profile.jobTitle || '',
    affiliation: profile.affiliation || '',
    uniqueAppId: profile.uniqueAppId || '',
    socialMedia: profile.socialMedia || '',
  });

export const UserProfileView: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { requestTourPrompt, startTour } = useGuidedTour();
  const tourDemo = useProfileTourDemo();

  const [profile, setProfile] = useState<UserProfile>(createEmptyProfile);
  const [baselineProfile, setBaselineProfile] =
    useState<UserProfile>(createEmptyProfile);
  const [resolvedPhotoUrl, setResolvedPhotoUrl] = useState<string>('');
  const [educationList, setEducationList] = useState<EducationEntry[]>([]);
  const [careerList, setCareerList] = useState<CareerEntry[]>([]);

  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [isUploadingPhoto, setIsUploadingPhoto] = useState<boolean>(false);
  const [pendingPhotoAction, setPendingPhotoAction] = useState<
    'upload' | 'remove' | null
  >(null);
  const [pendingPhotoPayload, setPendingPhotoPayload] =
    useState<ProfilePhotoThumbnail | null>(null);
  const [pendingPhotoPreview, setPendingPhotoPreview] = useState<string | null>(
    null
  );
  const [isChangePasswordOpen, setIsChangePasswordOpen] = useState<boolean>(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const bypassDirtyGuardRef = useRef<boolean>(false);
  const popRevertStateRef = useRef<{ ignoreNext: boolean; timer: number | null }>({
    ignoreNext: false,
    timer: null,
  });

  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    void Promise.all([
      fetchProfileFromSupabase(),
      fetchEducationFromSupabase(),
      fetchCareerFromSupabase(),
    ])
      .then(async ([fetchedProfile, fetchedEdu, fetchedCareer]) => {
        if (cancelled) return;
        const normalized: UserProfile = {
          ...createEmptyProfile(),
          ...(fetchedProfile || {}),
          uniqueAppId: ensureProfileIdentifier(fetchedProfile?.uniqueAppId),
        };
        const resolved = await resolveProfilePhotoUrl(normalized);
        if (cancelled) return;
        setProfile(normalized);
        setBaselineProfile(normalized);
        setResolvedPhotoUrl(resolved);
        setPendingPhotoAction(null);
        setPendingPhotoPayload(null);
        setPendingPhotoPreview(null);
        setEducationList(fetchedEdu || []);
        setCareerList(fetchedCareer || []);
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (isLoading) return;
    const incoming = location.state as {
      autoStartTour?: boolean;
      startTourId?: string;
      tourReturnRoute?: string;
      tourReopenHubId?: string;
    } | null;
    if (incoming?.autoStartTour || incoming?.startTourId === 'profile') {
      const returnRoute = incoming.tourReturnRoute;
      const reopenHubId = incoming.tourReopenHubId;
      navigate(location.pathname, { replace: true, state: undefined });
      void startTour('profile', {
        ...(returnRoute ? { returnRoute } : {}),
        ...(reopenHubId ? { reopenHubId } : {}),
      });
      return;
    }
    const timer = window.setTimeout(() => {
      requestTourPrompt('profile', 'onboarding');
    }, 450);
    return () => window.clearTimeout(timer);
  }, [isLoading, requestTourPrompt, startTour, location.state, location.pathname, navigate]);

  const isDirty = useMemo(() => {
    if (isLoading) return false;
    return (
      pendingPhotoAction !== null ||
      computeProfileSignature(profile) !== computeProfileSignature(baselineProfile)
    );
  }, [profile, baselineProfile, isLoading, pendingPhotoAction]);

  const isDirtyRef = useRef<boolean>(false);
  isDirtyRef.current = isDirty;

  const profileRef = useRef<UserProfile>(profile);
  profileRef.current = profile;

  const baselineRef = useRef<UserProfile>(baselineProfile);
  baselineRef.current = baselineProfile;

  const pendingPhotoActionRef = useRef<'upload' | 'remove' | null>(
    pendingPhotoAction
  );
  pendingPhotoActionRef.current = pendingPhotoAction;

  const pendingPhotoPayloadRef = useRef<ProfilePhotoThumbnail | null>(
    pendingPhotoPayload
  );
  pendingPhotoPayloadRef.current = pendingPhotoPayload;

  const resolvedPhotoUrlRef = useRef<string>(resolvedPhotoUrl);
  resolvedPhotoUrlRef.current = resolvedPhotoUrl;

  const updateField = <K extends keyof UserProfile>(
    field: K,
    value: UserProfile[K]
  ) => {
    setProfile((prev) => ({ ...prev, [field]: value }));
  };

  const broadcastProfileUpdated = (updated: UserProfile, displayPhoto?: string) => {
    window.dispatchEvent(
      new CustomEvent('xeenaps-profile-updated', {
        detail: {
          ...updated,
          photoUrl: displayPhoto || updated.photoUrl,
        },
      })
    );
  };

  const saveProfileInternal = useCallback(
    async (overrideProfile?: UserProfile): Promise<UserProfile | null> => {
      const current = overrideProfile || profileRef.current;
      const cleanName = (current.fullName || '').trim();
      if (!cleanName) {
        showXeenapsToast('warning', 'Name & Degree is required.');
        return null;
      }

      const photoAction = pendingPhotoActionRef.current;
      const photoPayload = pendingPhotoPayloadRef.current;
      const oldFileId = baselineRef.current.photoFileId;
      const oldNodeUrl = baselineRef.current.photoNodeUrl;

      let nextPhotoUrl = current.photoUrl;
      let nextPhotoFileId = current.photoFileId;
      let nextPhotoNodeUrl = current.photoNodeUrl;
      let nextResolvedUrl = resolvedPhotoUrlRef.current;
      let newlyUploaded: {
        photoUrl: string;
        fileId: string;
        nodeUrl: string;
        nodeId?: string;
        sizeBytes?: number;
      } | null = null;

      setIsSaving(true);
      try {
        if (photoAction === 'upload' && photoPayload) {
          setIsUploadingPhoto(true);
          try {
            newlyUploaded = await uploadProfilePhoto(photoPayload);
          } finally {
            setIsUploadingPhoto(false);
          }
          if (!newlyUploaded) {
            showXeenapsToast('error', 'Failed to upload profile photo.');
            return null;
          }
          nextPhotoUrl = newlyUploaded.photoUrl;
          nextPhotoFileId = newlyUploaded.fileId;
          nextPhotoNodeUrl = newlyUploaded.nodeUrl;
          nextResolvedUrl = newlyUploaded.photoUrl;
        } else if (photoAction === 'remove') {
          nextPhotoUrl = '';
          nextPhotoFileId = '';
          nextPhotoNodeUrl = '';
          nextResolvedUrl = '';
        }

        const payload: UserProfile = {
          ...current,
          fullName: cleanName,
          photoUrl: nextPhotoUrl,
          photoFileId: nextPhotoFileId,
          photoNodeUrl: nextPhotoNodeUrl,
          uniqueAppId: ensureProfileIdentifier(current.uniqueAppId),
        };

        const ok = await upsertProfileToSupabase(payload);
        if (!ok) {
          if (newlyUploaded?.fileId) {
            await deleteProfilePhoto(
              newlyUploaded.fileId,
              newlyUploaded.nodeUrl,
              newlyUploaded.sizeBytes,
              newlyUploaded.nodeId
            ).catch(() => false);
          }
          showXeenapsToast('error', 'Failed to save user profile.');
          return null;
        }

        if (
          (photoAction === 'upload' || photoAction === 'remove') &&
          oldFileId &&
          oldFileId !== nextPhotoFileId
        ) {
          await deleteProfilePhoto(oldFileId, oldNodeUrl).catch(() => false);
        }

        setProfile(payload);
        setBaselineProfile(payload);
        setResolvedPhotoUrl(nextResolvedUrl);
        setPendingPhotoAction(null);
        setPendingPhotoPayload(null);
        setPendingPhotoPreview(null);
        pendingPhotoActionRef.current = null;
        pendingPhotoPayloadRef.current = null;
        resolvedPhotoUrlRef.current = nextResolvedUrl;
        isDirtyRef.current = false;
        (window as any).xeenapsIsDirty = false;

        if (photoAction === 'upload' || photoAction === 'remove') {
          window.dispatchEvent(
            new CustomEvent('xeenaps-instant-photo', { detail: nextResolvedUrl })
          );
        }
        broadcastProfileUpdated(payload, nextResolvedUrl || payload.photoUrl);
        showXeenapsToast('success', 'User profile saved and synced.');
        return payload;
      } finally {
        setIsSaving(false);
      }
    },
    []
  );

  const handleDiscardChanges = useCallback(() => {
    setProfile(baselineRef.current);
    setPendingPhotoAction(null);
    setPendingPhotoPayload(null);
    setPendingPhotoPreview(null);
    pendingPhotoActionRef.current = null;
    pendingPhotoPayloadRef.current = null;
    isDirtyRef.current = false;
    (window as any).xeenapsIsDirty = false;
    showXeenapsToast('info', 'Unsaved profile changes discarded.');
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
      title: 'Unsaved Profile Changes',
      text: 'You have unsaved changes in your User Profile. Save before leaving?',
      showCancelButton: true,
      showDenyButton: true,
      confirmButtonText: 'Save & Continue',
      denyButtonText: 'Discard Changes',
      cancelButtonText: 'Cancel',
    });

    if (res.isConfirmed) {
      const saved = await saveProfileInternal();
      return Boolean(saved);
    }

    if (res.isDenied) {
      handleDiscardChanges();
      return true;
    }

    return false;
  }, [saveProfileInternal, handleDiscardChanges]);

  useEffect(() => {
    (window as any).xeenapsIsDirty = isDirty;
    (window as any).xeenapsConfirmLeaveIfDirty = isDirty
      ? confirmLeaveIfDirty
      : null;

    if (!isDirty) {
      return () => {
        (window as any).xeenapsIsDirty = false;
        (window as any).xeenapsConfirmLeaveIfDirty = null;
      };
    }

    const lockedIdx: number | null =
      typeof window.history.state?.idx === 'number'
        ? window.history.state.idx
        : null;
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
        typeof window.history.state?.idx === 'number'
          ? window.history.state.idx
          : null;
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
          try {
            const parsed = new URL(targetHref);
            navigate(`${parsed.pathname}${parsed.search}${parsed.hash}` || '/');
          } catch {
            navigate('/');
          }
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

  const handleStagePhotoThumbnail = async (file: File) => {
    setIsUploadingPhoto(true);
    try {
      const thumb = await createProfilePhotoThumbnail(file);
      setPendingPhotoPayload(thumb);
      setPendingPhotoPreview(thumb.dataUrl);
      setPendingPhotoAction('upload');
      pendingPhotoPayloadRef.current = thumb;
      pendingPhotoActionRef.current = 'upload';
    } catch {
      showXeenapsToast('error', 'Failed to process selected image.');
    } finally {
      setIsUploadingPhoto(false);
    }
  };

  const handleStageRemovePhoto = () => {
    const hasBaselinePhoto = Boolean(
      baselineRef.current.photoUrl || baselineRef.current.photoFileId
    );
    if (!hasBaselinePhoto) {
      setPendingPhotoAction(null);
      setPendingPhotoPayload(null);
      setPendingPhotoPreview(null);
      pendingPhotoActionRef.current = null;
      pendingPhotoPayloadRef.current = null;
      return;
    }
    setPendingPhotoAction('remove');
    setPendingPhotoPayload(null);
    setPendingPhotoPreview('');
    pendingPhotoActionRef.current = 'remove';
    pendingPhotoPayloadRef.current = null;
  };

  const displayedPhotoUrl = useMemo(() => {
    if (pendingPhotoAction === 'remove') return '';
    if (pendingPhotoPreview) return pendingPhotoPreview;
    return resolvedPhotoUrl || profile.photoUrl || '';
  }, [pendingPhotoAction, pendingPhotoPreview, resolvedPhotoUrl, profile.photoUrl]);

  const viewProfile = tourDemo.isActive ? tourDemo.profile : profile;
  const viewPhotoUrl = tourDemo.isActive ? tourDemo.photoUrl : displayedPhotoUrl;
  const viewIsDirty = tourDemo.isActive ? tourDemo.isDirty : isDirty;
  const viewIsSaving = tourDemo.isActive ? tourDemo.isSaving : isSaving;
  const viewIsUploadingPhoto = tourDemo.isActive
    ? tourDemo.isUploadingPhoto
    : isUploadingPhoto;

  const computedAge = useMemo(
    () => calculateDynamicAge(viewProfile.birthDate),
    [viewProfile.birthDate]
  );

  if (isLoading) {
    return (
      <FormPageContainer>
        <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 space-y-4">
          <div className="h-8 w-56 bg-slate-100 rounded-xl animate-pulse" />
          <div className="h-36 bg-slate-100 rounded-2xl animate-pulse" />
          <div className="h-48 bg-slate-100 rounded-2xl animate-pulse" />
        </div>
      </FormPageContainer>
    );
  }

  return (
    <FormPageContainer className="pb-24 lg:pb-16">
      <div
        data-tour="profile-header"
        className="flex flex-nowrap items-center justify-between gap-2.5 xeenaps-tour-target"
      >
        <div className="flex items-center gap-2 min-w-0">
          <h1 className="text-lg font-extrabold text-primary tracking-tight truncate">
            User Profile
          </h1>
          <TourTriggerButton tourId="profile" />
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <StandardButton
            variant="outline"
            size="compact"
            disabled={viewIsSaving || viewIsUploadingPhoto}
            onClick={() => {
              if (tourDemo.isActive) return;
              setIsChangePasswordOpen(true);
            }}
            icon={<KeyIcon className="w-4 h-4" />}
          >
            <span className="hidden sm:inline">Change Password</span>
            <span className="sm:hidden">Password</span>
          </StandardButton>
          {viewIsDirty && (
            <>
              <StandardButton
                variant="secondary"
                disabled={viewIsSaving || viewIsUploadingPhoto}
                onClick={() => {
                  if (tourDemo.isActive) return;
                  handleDiscardChanges();
                }}
                className="px-3.5 sm:px-4"
              >
                Discard
              </StandardButton>
              <StandardButton
                variant="primary"
                disabled={viewIsSaving || viewIsUploadingPhoto}
                onClick={() => {
                  if (tourDemo.isActive) return;
                  void saveProfileInternal();
                }}
                className={
                  tourDemo.highlightSaveBtn
                    ? 'ring-4 ring-secondary scale-95 transition-transform'
                    : ''
                }
              >
                {viewIsSaving ? 'Saving...' : 'Save'}
              </StandardButton>
            </>
          )}
        </div>
      </div>

      {/* Section 1: Personal Identity & Work Credentials */}
      <FormSectionCard title="Personal Identity & Work Credentials">
        {/* Profile Photo & Name Header Row */}
        <div className="flex flex-col sm:flex-row items-center gap-5 sm:gap-6 border-b border-slate-100 pb-5">
          {/* Avatar & Photo Actions */}
          <div
            data-tour="profile-photo"
            className="flex flex-col items-center space-y-3 shrink-0 xeenaps-tour-target"
          >
            <div className="w-24 h-24 sm:w-28 sm:h-28 rounded-full border-2 border-secondary p-1 bg-slate-50 overflow-hidden shadow-sm">
              <img
                src={viewPhotoUrl || BRAND_ASSETS.USER_DEFAULT}
                alt={viewProfile.fullName || 'User Profile Photo'}
                className="w-full h-full object-cover rounded-full bg-white"
              />
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={(e) => {
                if (tourDemo.isActive) {
                  e.target.value = '';
                  return;
                }
                const file = e.target.files?.[0];
                e.target.value = '';
                if (!file) return;
                if (!file.type.startsWith('image/')) {
                  showXeenapsToast('error', 'Please select a valid image file (JPG, PNG, or WebP).');
                  return;
                }
                if (file.size > 5 * 1024 * 1024) {
                  showXeenapsToast('error', 'Profile photo size must not exceed 5 MB.');
                  return;
                }
                void handleStagePhotoThumbnail(file);
              }}
              className="hidden"
            />

            <div className="flex flex-wrap items-center justify-center gap-2">
              <StandardButton
                variant="outline"
                disabled={viewIsUploadingPhoto || viewIsSaving}
                onClick={() => {
                  if (tourDemo.isActive) return;
                  fileInputRef.current?.click();
                }}
                icon={
                  viewIsUploadingPhoto ? (
                    <ArrowPathIcon className="w-4 h-4 animate-spin" />
                  ) : (
                    <ArrowUpTrayIcon className="w-4 h-4" />
                  )
                }
                className={`px-3.5 ${
                  tourDemo.highlightUploadBtn
                    ? 'ring-4 ring-secondary scale-95 transition-transform'
                    : ''
                }`}
              >
                {(viewIsSaving && pendingPhotoAction === 'upload') ||
                (tourDemo.isActive && viewIsUploadingPhoto)
                  ? 'Uploading...'
                  : viewPhotoUrl
                  ? 'Change Photo'
                  : 'Upload Photo'}
              </StandardButton>

              {viewPhotoUrl && (
                <StandardButton
                  variant="danger"
                  disabled={viewIsUploadingPhoto || viewIsSaving}
                  onClick={() => {
                    if (tourDemo.isActive) return;
                    handleStageRemovePhoto();
                  }}
                  icon={<TrashIcon className="w-4 h-4" />}
                  className="px-3.5"
                >
                  Remove
                </StandardButton>
              )}
            </div>
          </div>

          {/* Name & Degree Field */}
          <div
            data-tour="profile-name"
            className="flex-1 w-full min-w-0 space-y-3 xeenaps-tour-target"
          >
            <FormField label="Name & Degree" required className="w-full">
              <FormInput
                type="text"
                value={viewProfile.fullName}
                onChange={(e) => {
                  if (!tourDemo.isActive) updateField('fullName', e.target.value);
                }}
                placeholder="e.g. Prof. Dr. Ahmad Fauzi, S.T., M.T., Ph.D."
                className="font-semibold text-primary shadow-sm"
              />
            </FormField>
          </div>
        </div>

        {/* 8 Profile Fields: 1 col (Compact), 2 cols (Medium/Expanded), 4 cols (Large) */}
        <div
          data-tour="profile-identity-grid"
          className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 xeenaps-tour-target"
        >
          <div data-tour="profile-dob-age" className="min-w-0 xeenaps-tour-target">
            <FormField label="Date of Birth">
              <FormInput
                type="date"
                value={viewProfile.birthDate}
                onChange={(e) => {
                  if (!tourDemo.isActive) updateField('birthDate', e.target.value);
                }}
              />
            </FormField>
          </div>

          <FormField label="Current Age">
            <div className="w-full min-w-0 min-h-11 px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-100/80 text-base font-semibold text-primary flex items-center">
              {computedAge}
            </div>
          </FormField>

          <FormField label="Job Title / Functional Role">
            <FormInput
              type="text"
              value={viewProfile.jobTitle}
              onChange={(e) => {
                if (!tourDemo.isActive) updateField('jobTitle', e.target.value);
              }}
              placeholder="e.g. Associate Professor"
            />
          </FormField>

          <FormField label="Primary Affiliation / Institution">
            <FormInput
              type="text"
              value={viewProfile.affiliation}
              onChange={(e) => {
                if (!tourDemo.isActive) updateField('affiliation', e.target.value);
              }}
              placeholder="e.g. Universitas Indonesia"
              title={viewProfile.affiliation}
            />
          </FormField>

          <FormField label="Official Email">
            <FormInput
              type="email"
              inputMode="email"
              value={viewProfile.email}
              onChange={(e) => {
                if (!tourDemo.isActive) updateField('email', e.target.value);
              }}
              placeholder="e.g. name@university.ac.id"
              title={viewProfile.email}
            />
          </FormField>

          <FormField label="Phone Number">
            <FormInput
              type="tel"
              inputMode="tel"
              value={viewProfile.phone}
              onChange={(e) => {
                if (!tourDemo.isActive) updateField('phone', e.target.value);
              }}
              placeholder="e.g. +62 812-3456-7890"
            />
          </FormField>

          <FormField label="Social Media Link">
            <FormInput
              type="text"
              inputMode="url"
              value={viewProfile.socialMedia}
              onChange={(e) => {
                if (!tourDemo.isActive) updateField('socialMedia', e.target.value);
              }}
              placeholder="e.g. linkedin.com/in/username"
              title={viewProfile.socialMedia}
            />
          </FormField>

          <FormField label="Residence Address">
            <FormInput
              type="text"
              value={viewProfile.address}
              onChange={(e) => {
                if (!tourDemo.isActive) updateField('address', e.target.value);
              }}
              placeholder="e.g. Depok, West Java"
              title={viewProfile.address}
            />
          </FormField>
        </div>
      </FormSectionCard>

      {/* Section 3: Academic Identifiers */}
      <div data-tour="profile-academic-ids" className="xeenaps-tour-target">
        <FormSectionCard title="Academic Identifiers">
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <FormField label="SINTA ID">
              <FormInput
                type="text"
                value={viewProfile.sintaId}
                onChange={(e) => {
                  if (!tourDemo.isActive) updateField('sintaId', e.target.value);
                }}
                placeholder="e.g. 6012345"
                className="font-mono font-medium text-primary"
              />
            </FormField>

            <FormField label="Scopus Author ID">
              <FormInput
                type="text"
                value={viewProfile.scopusId}
                onChange={(e) => {
                  if (!tourDemo.isActive) updateField('scopusId', e.target.value);
                }}
                placeholder="e.g. 57201234567"
                className="font-mono font-medium text-primary"
              />
            </FormField>

            <FormField label="Web of Science (WoS) ID">
              <FormInput
                type="text"
                value={viewProfile.wosId}
                onChange={(e) => {
                  if (!tourDemo.isActive) updateField('wosId', e.target.value);
                }}
                placeholder="e.g. AAB-1234-2023"
                className="font-mono font-medium text-primary"
              />
            </FormField>

            <FormField label="Google Scholar ID">
              <FormInput
                type="text"
                value={viewProfile.googleScholarId}
                onChange={(e) => {
                  if (!tourDemo.isActive) updateField('googleScholarId', e.target.value);
                }}
                placeholder="e.g. XYz123AbC45J"
                className="font-mono font-medium text-primary"
              />
            </FormField>
          </div>
        </FormSectionCard>
      </div>

      {/* Section 4: Education History */}
      <EducationHistorySection
        entries={educationList}
        onChange={setEducationList}
        tourDemo={tourDemo.educationDemo}
      />

      {/* Section 5: Career Journey */}
      <CareerHistorySection
        entries={careerList}
        onChange={setCareerList}
        tourDemo={tourDemo.careerDemo}
      />

      <ChangePasswordModal
        isOpen={isChangePasswordOpen}
        onClose={() => setIsChangePasswordOpen(false)}
      />
    </FormPageContainer>
  );
};

export default UserProfileView;
