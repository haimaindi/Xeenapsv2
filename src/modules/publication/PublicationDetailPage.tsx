import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
// @ts-ignore
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { TrashIcon } from '@heroicons/react/24/outline';
import { Pin } from 'lucide-react';
import Swal from 'sweetalert2';
import {
  PublicationAuthor,
  PublicationItem,
  PublicationStatus,
  PublicationVaultItem,
} from '@logic/types';
import {
  cleanDoiString,
  createSafePublicationId,
  deletePublication,
  deletePublicationStorageFile,
  fetchPublicationById,
  fetchPublicationMetadataByDoi,
  savePublication,
  togglePublicationFavorite,
} from '@logic/services/PublicationService';
import { fetchProfileDefaultsCached } from '@logic/services/ProfileSupabaseService';
import {
  showXeenapsDeleteConfirm,
  showXeenapsToast,
  XEENAPS_SWAL_CONFIG,
} from '@logic/utils';
import { useGuidedTour } from '@logic/context/GuidedTourContext';
import { useRouteTourStarter } from '@logic/hooks/useRouteTourStarter';
import TourTriggerButton from '@ui/components/common/TourTriggerButton';
import ModuleTourHubModal from '@ui/components/common/ModuleTourHubModal';
import {
  CompactDropdown,
  FormAutoTextarea,
  FormContentArea,
  FormDropdown,
  FormField,
  FormPageContainer,
  FormStickyHeader,
} from '@ui/components/common/FormComponents';
import { PublicationAuthorBuilder } from './components/PublicationAuthorBuilder';
import { PublicationDocumentation } from './components/PublicationDocumentation';
import {
  PublicationFilePreviewModal,
  PublicationPreviewTarget,
} from './components/PublicationFilePreviewModal';
import { PublicationCitationModal } from './components/PublicationCitationModal';
import {
  getPublicationStatusClass,
  isSafeHttpUrl,
  normalizePublicationUrl,
  PUBLICATION_DOMAIN_OPTIONS,
  PUBLICATION_INDEXING_OPTIONS,
  PUBLICATION_RANK_OPTIONS,
  PUBLICATION_STATUS_OPTIONS,
  PUBLICATION_TYPE_OPTIONS,
} from './utils/publicationHelpers';
import {
  commitStagedPublicationVaultUploads,
  revokeStagedPublicationVaultItems,
  rollbackUploadedPublicationVaultFiles,
  stripTransientPublicationVaultFields,
} from './utils/publicationVaultStaging';
import {
  DEMO_PUBLICATION_PRIMARY,
  isDemoPublicationId,
} from './publicationDemoFixtures';
import {
  ALL_PUBLICATION_TOUR_IDS,
  usePublicationDetailTourDemo,
} from './usePublicationTourDemo';

interface PublicationDetailRouteState {
  publication?: PublicationItem;
}

const createInitialPublicationState = (): PublicationItem => {
  const nowIso = new Date().toISOString();
  return {
    id: createSafePublicationId(),
    title: '',
    authors: [],
    authorList: [],
    type: 'Journal',
    status: PublicationStatus.DRAFT,
    publisherName: '',
    researchDomain: '',
    affiliation: '',
    indexing: '',
    quartile: '',
    doi: '',
    issn_isbn: '',
    volume: '',
    issue: '',
    pages: '',
    year: String(new Date().getFullYear()),
    submissionDate: '',
    acceptanceDate: '',
    publicationDate: '',
    brainstormingId: '',
    libraryId: '',
    manuscriptLink: '',
    abstract: '',
    keywords: [],
    remarks: '',
    isFavorite: false,
    vaultJsonId: '',
    vault_items: [],
    storageNodeUrl: '',
    createdAt: nowIso,
    updatedAt: nowIso,
  };
};

const computePublicationSignature = (item: PublicationItem): string =>
  JSON.stringify({
    title: item.title || '',
    authorList: item.authorList || [],
    authors: item.authors || [],
    type: item.type || '',
    status: item.status || '',
    publisherName: item.publisherName || '',
    researchDomain: item.researchDomain || '',
    affiliation: item.affiliation || '',
    indexing: item.indexing || '',
    quartile: item.quartile || '',
    doi: item.doi || '',
    issn_isbn: item.issn_isbn || '',
    volume: item.volume || '',
    issue: item.issue || '',
    pages: item.pages || '',
    year: item.year || '',
    submissionDate: item.submissionDate || '',
    acceptanceDate: item.acceptanceDate || '',
    publicationDate: item.publicationDate || '',
    manuscriptLink: item.manuscriptLink || '',
    abstract: item.abstract || '',
    keywords: item.keywords || [],
    remarks: item.remarks || '',
    isFavorite: Boolean(item.isFavorite),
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
  });

export const PublicationDetailPage: React.FC = () => {
  const { publicationId } = useParams<{ publicationId?: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const routeState = (location.state as PublicationDetailRouteState | null) || null;

  const isEditMode = Boolean(publicationId && publicationId !== 'new');
  const isDemoPub = isDemoPublicationId(publicationId);

  useRouteTourStarter(ALL_PUBLICATION_TOUR_IDS);
  const { reopenHubRequest, clearReopenHubRequest } = useGuidedTour();
  const tourDemo = usePublicationDetailTourDemo();
  const [isTourHubOpen, setIsTourHubOpen] = useState(false);

  useEffect(() => {
    if (reopenHubRequest?.hubId === 'publication') {
      setIsTourHubOpen(true);
      clearReopenHubRequest();
    }
  }, [reopenHubRequest, clearReopenHubRequest]);

  const [existingPub, setExistingPub] = useState<PublicationItem | null>(
    isDemoPub
      ? DEMO_PUBLICATION_PRIMARY
      : isEditMode && routeState?.publication
      ? routeState.publication
      : null
  );
  const [formState, setFormState] = useState<PublicationItem>(() => {
    if (isDemoPub) return DEMO_PUBLICATION_PRIMARY;
    if (routeState?.publication) return routeState.publication;
    return createInitialPublicationState();
  });
  const [baselinePub, setBaselinePub] = useState<PublicationItem>(() => {
    if (isDemoPub) return DEMO_PUBLICATION_PRIMARY;
    if (routeState?.publication) return routeState.publication;
    return createInitialPublicationState();
  });

  const [isLoadingRecord, setIsLoadingRecord] = useState<boolean>(
    isEditMode && !isDemoPub && !routeState?.publication
  );
  const [notFound, setNotFound] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [isDeleting, setIsDeleting] = useState<boolean>(false);
  const [isPinning, setIsPinning] = useState<boolean>(false);
  const [isFetchingDoi, setIsFetchingDoi] = useState<boolean>(false);
  const [hasAttemptedSubmit, setHasAttemptedSubmit] = useState<boolean>(false);

  const [keywordDraft, setKeywordDraft] = useState('');
  const [previewTarget, setPreviewTarget] = useState<PublicationPreviewTarget | null>(null);
  const [showCitationModal, setShowCitationModal] = useState<boolean>(false);

  const removedSavedS3FilesRef = useRef<PublicationVaultItem[]>([]);
  const bypassDirtyGuardRef = useRef<boolean>(false);
  const popRevertStateRef = useRef<{ ignoreNext: boolean; timer: number | null }>({
    ignoreNext: false,
    timer: null,
  });

  useEffect(() => {
    if (isDemoPub) {
      setExistingPub(DEMO_PUBLICATION_PRIMARY);
      setFormState(DEMO_PUBLICATION_PRIMARY);
      setBaselinePub(DEMO_PUBLICATION_PRIMARY);
      setIsLoadingRecord(false);
      setNotFound(false);
      return;
    }

    if (!isEditMode || !publicationId) {
      const fresh = createInitialPublicationState();
      setExistingPub(null);
      setFormState(fresh);
      setBaselinePub(fresh);
      setIsLoadingRecord(false);
      setNotFound(false);
      let cancelledNew = false;
      void fetchProfileDefaultsCached().then((defaults) => {
        if (cancelledNew || (!defaults.affiliation && !defaults.fullName)) return;
        const defaultAuthors: PublicationAuthor[] = defaults.fullName
          ? [{ name: defaults.fullName, order: 1, role: 'First Author' }]
          : [];
        const applyDefaults = (prev: PublicationItem): PublicationItem => ({
          ...prev,
          affiliation: prev.affiliation.trim() ? prev.affiliation : defaults.affiliation,
          authorList:
            (prev.authorList || []).length > 0 ? prev.authorList : defaultAuthors,
          authors:
            (prev.authors || []).length > 0
              ? prev.authors
              : defaults.fullName
              ? [defaults.fullName]
              : prev.authors,
        });
        setFormState(applyDefaults);
        setBaselinePub(applyDefaults);
      });
      return () => {
        cancelledNew = true;
      };
    }

    if (routeState?.publication && routeState.publication.id === publicationId) {
      const seedPub = routeState.publication;
      setExistingPub(seedPub);
      setFormState(seedPub);
      setBaselinePub(seedPub);
      setIsLoadingRecord(false);
      setNotFound(false);

      let cancelled = false;
      void fetchPublicationById(publicationId).then((fetched) => {
        if (cancelled || !fetched) return;
        setExistingPub(fetched);
        setBaselinePub(fetched);
        setFormState((prev) => {
          if (!isDirtyRef.current) return fetched;
          return {
            ...prev,
            researchDomain:
              prev.researchDomain === seedPub.researchDomain
                ? fetched.researchDomain
                : prev.researchDomain,
            affiliation:
              prev.affiliation === seedPub.affiliation
                ? fetched.affiliation
                : prev.affiliation,
            issn_isbn:
              prev.issn_isbn === seedPub.issn_isbn ? fetched.issn_isbn : prev.issn_isbn,
            submissionDate:
              prev.submissionDate === seedPub.submissionDate
                ? fetched.submissionDate
                : prev.submissionDate,
            acceptanceDate:
              prev.acceptanceDate === seedPub.acceptanceDate
                ? fetched.acceptanceDate
                : prev.acceptanceDate,
            brainstormingId: prev.brainstormingId || fetched.brainstormingId,
            libraryId: prev.libraryId || fetched.libraryId,
            abstract: prev.abstract === seedPub.abstract ? fetched.abstract : prev.abstract,
            keywords:
              (prev.keywords?.length || 0) === 0 && (seedPub.keywords?.length || 0) === 0
                ? fetched.keywords
                : prev.keywords,
            remarks: prev.remarks === seedPub.remarks ? fetched.remarks : prev.remarks,
            vaultJsonId: prev.vaultJsonId || fetched.vaultJsonId,
            vault_items:
              (prev.vault_items?.length || 0) === 0 && (seedPub.vault_items?.length || 0) === 0
                ? fetched.vault_items
                : prev.vault_items,
            storageNodeUrl: prev.storageNodeUrl || fetched.storageNodeUrl,
          };
        });
      });

      return () => {
        cancelled = true;
      };
    }

    let cancelled = false;
    setIsLoadingRecord(true);
    setNotFound(false);

    void fetchPublicationById(publicationId).then((fetched) => {
      if (cancelled) return;
      if (!fetched) {
        setNotFound(true);
        setIsLoadingRecord(false);
        return;
      }
      setExistingPub(fetched);
      setFormState(fetched);
      setBaselinePub(fetched);
      setIsLoadingRecord(false);
    });

    return () => {
      cancelled = true;
    };
  }, [publicationId, isEditMode, isDemoPub, routeState?.publication]);

  const isDirty = useMemo(() => {
    if (isDemoPub || tourDemo.isActive || isLoadingRecord || notFound) return false;
    return computePublicationSignature(formState) !== computePublicationSignature(baselinePub);
  }, [formState, baselinePub, isDemoPub, tourDemo.isActive, isLoadingRecord, notFound]);

  const isDirtyRef = useRef<boolean>(false);
  isDirtyRef.current = isDirty;

  const formStateRef = useRef<PublicationItem>(formState);
  formStateRef.current = formState;

  const baselineRef = useRef<PublicationItem>(baselinePub);
  baselineRef.current = baselinePub;

  useEffect(() => {
    return () => {
      revokeStagedPublicationVaultItems(formStateRef.current.vault_items || []);
    };
  }, []);

  const updateField = <K extends keyof PublicationItem>(
    field: K,
    value: PublicationItem[K]
  ) => {
    setFormState((prev) => ({ ...prev, [field]: value }));
  };

  const handleAuthorsChange = (nextList: PublicationAuthor[]) => {
    setFormState((prev) => ({
      ...prev,
      authorList: nextList,
      authors: nextList.map((a) => a.name.trim()).filter(Boolean),
    }));
  };

  const handleAddKeyword = () => {
    const clean = keywordDraft.trim();
    if (!clean) return;
    const existing = formState.keywords || [];
    if (existing.some((k) => k.toLowerCase() === clean.toLowerCase())) {
      setKeywordDraft('');
      return;
    }
    updateField('keywords', [...existing, clean]);
    setKeywordDraft('');
  };

  const handleRemoveKeyword = (idx: number) => {
    updateField(
      'keywords',
      (formState.keywords || []).filter((_, i) => i !== idx)
    );
  };

  const handleRemovedVaultS3 = (item: PublicationVaultItem) => {
    if (item.fileId) {
      removedSavedS3FilesRef.current.push(item);
    }
  };

  const handleFetchDoiMetadata = async () => {
    if (isDemoPub || tourDemo.isActive) {
      showXeenapsToast('info', 'Demo preview: DOI metadata is pre-filled during the tour.');
      return;
    }
    const cleanDoi = cleanDoiString(formState.doi);
    if (!cleanDoi) {
      showXeenapsToast('error', 'Enter a DOI number first before fetching metadata.');
      return;
    }

    setIsFetchingDoi(true);
    try {
      const meta = await fetchPublicationMetadataByDoi(cleanDoi);
      if (!meta) {
        showXeenapsToast('error', 'DOI not found on Crossref. Check the DOI and try again.');
        return;
      }

      setFormState((prev) => {
        const nextAuthors =
          meta.authorList && meta.authorList.length > 0
            ? meta.authorList
            : prev.authorList || [];
        return {
          ...prev,
          doi: meta.doi || cleanDoi,
          title: meta.title || prev.title,
          authorList: nextAuthors,
          authors: nextAuthors.map((a) => a.name.trim()).filter(Boolean),
          type: meta.type || prev.type,
          publisherName: meta.publisherName || prev.publisherName,
          affiliation: prev.affiliation || meta.affiliation || '',
          issn_isbn: meta.issn_isbn || prev.issn_isbn,
          volume: meta.volume || prev.volume,
          issue: meta.issue || prev.issue,
          pages: meta.pages || prev.pages,
          year: meta.year || prev.year,
          publicationDate: meta.publicationDate || prev.publicationDate,
          manuscriptLink: meta.manuscriptLink || prev.manuscriptLink,
          abstract: meta.abstract || prev.abstract,
        };
      });

      showXeenapsToast('success', 'Bibliographic metadata imported from Crossref.');
    } catch {
      showXeenapsToast('error', 'Failed to reach Crossref API. Please check your connection.');
    } finally {
      setIsFetchingDoi(false);
    }
  };

  const savePublicationInternal = useCallback(async (): Promise<PublicationItem | null> => {
    if (isDemoPub || tourDemo.isActive) {
      showXeenapsToast('info', 'Demo preview: Sample publications stay untouched during the tour.');
      return null;
    }
    const current = formStateRef.current;
    setHasAttemptedSubmit(true);

    const validAuthors = (current.authorList || []).filter((a) => a.name.trim());
    const linkValue = (current.manuscriptLink || '').trim();
    const linkValid =
      !linkValue || isSafeHttpUrl(normalizePublicationUrl(linkValue));

    if (
      !current.title.trim() ||
      !current.publisherName.trim() ||
      validAuthors.length === 0 ||
      !linkValid
    ) {
      showXeenapsToast(
        'error',
        !linkValid
          ? 'Enter a valid Primary Link URL starting with https:// or http://'
          : 'Please complete Title, Publisher/Journal, and at least one Author.'
      );
      return null;
    }

    setIsSaving(true);
    try {
      const stagedCommit = await commitStagedPublicationVaultUploads(
        current.vault_items || []
      );
      if (!stagedCommit.ok) {
        return null;
      }

      const nowIso = new Date().toISOString();
      const normalizedLink = linkValue ? normalizePublicationUrl(linkValue) : '';
      const payload: PublicationItem = {
        ...current,
        id: isEditMode && existingPub ? existingPub.id : current.id || createSafePublicationId(),
        title: current.title.trim(),
        publisherName: current.publisherName.trim(),
        authorList: validAuthors.map((a, idx) => ({
          ...a,
          name: a.name.trim(),
          order: idx + 1,
        })),
        authors: validAuthors.map((a) => a.name.trim()),
        manuscriptLink: normalizedLink,
        doi: cleanDoiString(current.doi) || current.doi.trim(),
        vault_items: stripTransientPublicationVaultFields(stagedCommit.committedItems),
        createdAt: existingPub?.createdAt || current.createdAt || nowIso,
        updatedAt: nowIso,
      };

      const ok = await savePublication(payload);
      if (!ok) {
        await rollbackUploadedPublicationVaultFiles(stagedCommit.newlyUploadedFiles);
        showXeenapsToast('error', 'Failed to save publication record.');
        return null;
      }

      if (removedSavedS3FilesRef.current.length > 0) {
        const deletions = removedSavedS3FilesRef.current
          .filter((r) => Boolean(r.fileId))
          .map((r) => deletePublicationStorageFile(r.fileId, r.nodeUrl, r.sizeBytes, r.nodeId));
        if (deletions.length > 0) {
          await Promise.allSettled(deletions);
        }
      }
      removedSavedS3FilesRef.current = [];

      setExistingPub(payload);
      setFormState(payload);
      setBaselinePub(payload);
      showXeenapsToast(
        'success',
        isEditMode ? 'Publication updated.' : 'Publication created.'
      );
      return payload;
    } finally {
      setIsSaving(false);
    }
  }, [isDemoPub, tourDemo.isActive, isEditMode, existingPub]);

  const handleDiscardChanges = useCallback(() => {
    revokeStagedPublicationVaultItems(formStateRef.current.vault_items || []);
    removedSavedS3FilesRef.current = [];

    setFormState(baselineRef.current);
    isDirtyRef.current = false;
    (window as any).xeenapsIsDirty = false;
    showXeenapsToast('info', 'Unsaved publication changes discarded.');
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
      title: 'Unsaved Publication Changes',
      text: 'You have unsaved changes in this publication. Save before leaving?',
      showCancelButton: true,
      showDenyButton: true,
      confirmButtonText: 'Save & Continue',
      denyButtonText: 'Discard Changes',
      cancelButtonText: 'Cancel',
    });

    if (res.isConfirmed) {
      const saved = await savePublicationInternal();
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
  }, [savePublicationInternal, handleDiscardChanges]);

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
    const canLeave = await confirmLeaveIfDirty();
    if (!canLeave) return;
    navigate('/publication');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const saved = await savePublicationInternal();
    if (saved && !isEditMode) {
      bypassDirtyGuardRef.current = true;
      (window as any).xeenapsIsDirty = false;
      navigate(`/publication/${saved.id}`, {
        state: { publication: saved },
        replace: true,
      });
    }
  };

  const handleTogglePin = async () => {
    if (isDemoPub || tourDemo.isActive) {
      showXeenapsToast('info', 'Demo preview: Sample publications stay untouched during the tour.');
      return;
    }
    if (!isEditMode) {
      updateField('isFavorite', !formState.isFavorite);
      return;
    }
    setIsPinning(true);
    try {
      const updated = await togglePublicationFavorite(formState);
      if (updated) {
        setFormState(updated);
        setBaselinePub((prev) => ({ ...prev, isFavorite: updated.isFavorite }));
        showXeenapsToast(
          'success',
          updated.isFavorite ? 'Publication pinned.' : 'Publication unpinned.'
        );
      }
    } finally {
      setIsPinning(false);
    }
  };

  const handleDelete = async () => {
    if (isDemoPub || tourDemo.isActive) {
      showXeenapsToast('info', 'Demo preview: Sample publications stay untouched during the tour.');
      return;
    }
    if (!existingPub) return;
    const confirmed = await showXeenapsDeleteConfirm(1);
    if (!confirmed) return;

    setIsDeleting(true);
    try {
      const ok = await deletePublication(existingPub.id);
      if (ok) {
        isDirtyRef.current = false;
        (window as any).xeenapsIsDirty = false;
        showXeenapsToast('success', 'Publication deleted.');
        navigate('/publication', { replace: true });
      } else {
        showXeenapsToast('error', 'Failed to delete publication.');
      }
    } finally {
      setIsDeleting(false);
    }
  };

  const isFormBusy = isSaving || isDeleting || isFetchingDoi;

  if (isLoadingRecord) {
    return (
      <FormPageContainer>
        <FormStickyHeader title="Publication Details" onBack={() => void handleBack()} />
        <FormContentArea>
          <div className="space-y-4 animate-pulse">
            <div className="h-10 bg-slate-100 rounded-xl w-2/3" />
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="h-64 bg-slate-100 rounded-xl" />
              <div className="h-64 bg-slate-100 rounded-xl" />
            </div>
          </div>
        </FormContentArea>
      </FormPageContainer>
    );
  }

  if (notFound) {
    return (
      <FormPageContainer>
        <FormStickyHeader
          title="Publication Not Found"
          onBack={() => navigate('/publication')}
        />
        <FormContentArea>
          <div className="py-10 text-center space-y-3">
            <p className="text-sm font-bold text-primary">
              The requested publication record could not be found.
            </p>
            <button
              type="button"
              onClick={() => navigate('/publication')}
              className="inline-flex items-center justify-center min-h-11 px-4 py-2 rounded-xl bg-primary text-white text-sm font-bold hover:bg-primary-dark transition-colors cursor-pointer"
            >
              Return to Publications
            </button>
          </div>
        </FormContentArea>
      </FormPageContainer>
    );
  }

  const titleInvalid = hasAttemptedSubmit && !formState.title.trim();
  const publisherInvalid = hasAttemptedSubmit && !formState.publisherName.trim();
  const authorsInvalid =
    hasAttemptedSubmit &&
    (formState.authorList || []).filter((a) => a.name.trim()).length === 0;
  const normalizedPrimaryLink = formState.manuscriptLink
    ? normalizePublicationUrl(formState.manuscriptLink)
    : '';
  const primaryLinkInvalid =
    hasAttemptedSubmit &&
    Boolean(formState.manuscriptLink.trim()) &&
    !isSafeHttpUrl(normalizedPrimaryLink);
  const canOpenPrimaryLink =
    Boolean(normalizedPrimaryLink) && isSafeHttpUrl(normalizedPrimaryLink);

  return (
    <FormPageContainer>
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4 pb-16">
        <FormStickyHeader
          title={isEditMode ? 'Publication Details' : 'New Publication'}
          subtitle={
            [formState.type, formState.publisherName, formState.year]
              .filter(Boolean)
              .join(' · ') || undefined
          }
          onBack={() => void handleBack()}
          actions={
            <div
              data-tour="publication-detail-header"
              className="flex flex-wrap items-center justify-end gap-2"
            >
              <TourTriggerButton
                tourId="publication-workspace"
                onClick={() => setIsTourHubOpen(true)}
                ariaLabel="Open Publication guided tours"
              />
              <CompactDropdown
                ariaLabel="Publication Status"
                value={formState.status}
                onChange={(val) =>
                  updateField('status', val as PublicationStatus)
                }
                options={PUBLICATION_STATUS_OPTIONS}
                allowCustom={false}
                disabled={isFormBusy}
                triggerClassName={`min-h-11 font-bold whitespace-nowrap ${getPublicationStatusClass(
                  formState.status
                )}`}
              />

              <button
                type="button"
                onClick={() => setShowCitationModal(true)}
                disabled={isFormBusy}
                className="inline-flex items-center justify-center min-h-11 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-primary hover:border-primary text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50"
              >
                Citation
              </button>

              <button
                type="button"
                onClick={() => void handleTogglePin()}
                disabled={isFormBusy || isPinning}
                className={`inline-flex items-center justify-center gap-2 min-h-11 px-3.5 py-2 rounded-xl border text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50 ${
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
                  className="inline-flex items-center justify-center gap-2 min-h-11 px-3.5 py-2 rounded-xl border border-rose-200 bg-white text-rose-600 hover:bg-rose-50 text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50"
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
                {isSaving
                  ? 'Saving...'
                  : isEditMode
                  ? 'Save Changes'
                  : 'Save Publication'}
              </button>
            </div>
          }
        />

        <FormContentArea>
          {/* Top Section: Main Identity */}
          <div
            data-tour="publication-identity-card"
            className="bg-slate-50/60 border border-slate-200/80 rounded-2xl p-4 sm:p-5 space-y-4"
          >
            <h3 className="text-lg font-bold text-primary border-b border-slate-200/70 pb-2.5">
              Main Identity
            </h3>

            <FormField
              label="Publication Title"
              required
              error={titleInvalid ? 'Publication title is required.' : false}
              className="min-w-0"
            >
              <FormAutoTextarea
                value={formState.title}
                onChange={(val) => updateField('title', val)}
                placeholder="e.g. Digital Information Overload in Academic Knowledge Work"
                disabled={isFormBusy}
              />
            </FormField>
          </div>

          {/* Middle Section: Two Cards (Left Classification | Right Metadata & Timeline) */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
            {/* Left Card: Classification */}
            <div
              data-tour="publication-classification-card"
              className="bg-slate-50/50 border border-slate-200/80 rounded-2xl p-4 sm:p-5 space-y-4"
            >
              <h3 className="text-lg font-bold text-primary border-b border-slate-200/70 pb-2.5">
                Classification &amp; Authorship
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <FormField label="Publication Type" required className="min-w-0">
                  <FormDropdown
                    value={formState.type}
                    onChange={(val) => updateField('type', val)}
                    options={PUBLICATION_TYPE_OPTIONS}
                    placeholder="Select or type output type"
                    allowCustom
                    disabled={isFormBusy}
                  />
                </FormField>

                <FormField label="Research Domain" className="min-w-0">
                  <FormDropdown
                    value={formState.researchDomain}
                    onChange={(val) => updateField('researchDomain', val)}
                    options={PUBLICATION_DOMAIN_OPTIONS}
                    placeholder="Select or type research domain"
                    allowCustom
                    disabled={isFormBusy}
                  />
                </FormField>
              </div>

              <FormField
                label="Publisher / Journal / Conference"
                required
                error={
                  publisherInvalid
                    ? 'Journal, conference, or publisher name is required.'
                    : false
                }
                className="min-w-0"
              >
                <input
                  type="text"
                  value={formState.publisherName}
                  onChange={(e) => updateField('publisherName', e.target.value)}
                  placeholder="e.g. IEEE Access, Springer Nature"
                  disabled={isFormBusy}
                  className="w-full min-w-0 min-h-11 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-base font-normal text-slate-800 placeholder:text-slate-400 placeholder:font-normal focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/10 transition-colors disabled:opacity-50"
                />
              </FormField>

              <FormField label="Primary Affiliation" className="min-w-0">
                <input
                  type="text"
                  value={formState.affiliation}
                  onChange={(e) => updateField('affiliation', e.target.value)}
                  placeholder="e.g. Faculty of Medicine, Universitas Indonesia"
                  disabled={isFormBusy}
                  className="w-full min-w-0 min-h-11 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-base font-normal text-slate-800 placeholder:text-slate-400 placeholder:font-normal focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/10 transition-colors disabled:opacity-50"
                />
              </FormField>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <FormField label="Indexing" className="min-w-0">
                  <FormDropdown
                    value={formState.indexing}
                    onChange={(val) => updateField('indexing', val)}
                    options={PUBLICATION_INDEXING_OPTIONS}
                    placeholder="Select or type indexer"
                    allowCustom
                    disabled={isFormBusy}
                  />
                </FormField>

                <FormField label="Rank / Quartile" className="min-w-0">
                  <FormDropdown
                    value={formState.quartile}
                    onChange={(val) => updateField('quartile', val)}
                    options={PUBLICATION_RANK_OPTIONS}
                    placeholder="Select or type rank"
                    allowCustom
                    disabled={isFormBusy}
                  />
                </FormField>
              </div>

              <FormField
                label="Author List"
                required
                error={
                  authorsInvalid
                    ? 'At least one author is required.'
                    : false
                }
                className="min-w-0"
              >
                <PublicationAuthorBuilder
                  authors={formState.authorList || []}
                  onChange={handleAuthorsChange}
                  disabled={isFormBusy}
                />
              </FormField>

              <FormField
                label="Primary Link"
                error={
                  primaryLinkInvalid
                    ? 'Enter a valid URL starting with https:// or http://'
                    : false
                }
                className="min-w-0"
              >
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                  <input
                    type="text"
                    value={formState.manuscriptLink}
                    onChange={(e) => updateField('manuscriptLink', e.target.value)}
                    placeholder="e.g. https://doi.org/..."
                    disabled={isFormBusy}
                    className="w-full sm:flex-1 min-w-0 min-h-11 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-base font-mono font-normal text-slate-800 placeholder:text-slate-400 placeholder:font-normal focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/10 transition-colors disabled:opacity-50"
                  />
                  {canOpenPrimaryLink && (
                    <a
                      href={normalizedPrimaryLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center justify-center min-h-11 px-4 py-2 rounded-xl bg-white border border-slate-200 hover:border-primary text-primary text-sm font-semibold transition-colors shrink-0"
                    >
                      Open Link
                    </a>
                  )}
                </div>
              </FormField>
            </div>

            {/* Right Card: Metadata & Timeline */}
            <div
              data-tour="publication-metadata-card"
              className="bg-slate-50/50 border border-slate-200/80 rounded-2xl p-4 sm:p-5 space-y-4"
            >
              <h3 className="text-lg font-bold text-primary border-b border-slate-200/70 pb-2.5">
                Bibliographic Metadata &amp; Timeline
              </h3>

              <FormField label="DOI Number" className="min-w-0">
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={formState.doi}
                    onChange={(e) => updateField('doi', e.target.value)}
                    placeholder="e.g. 10.1038/s41586-023-00000-0"
                    disabled={isFormBusy}
                    className="w-full sm:flex-1 min-w-0 min-h-11 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-base font-mono font-normal text-slate-800 placeholder:text-slate-400 placeholder:font-normal focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/10 transition-colors disabled:opacity-50"
                  />
                  <button
                    type="button"
                    onClick={() => void handleFetchDoiMetadata()}
                    disabled={isFormBusy || !formState.doi.trim()}
                    className="inline-flex items-center justify-center min-h-11 px-4 py-2 rounded-xl bg-primary hover:bg-primary-dark text-white text-sm font-bold transition-colors cursor-pointer disabled:opacity-50 shrink-0"
                  >
                    {isFetchingDoi ? 'Fetching...' : 'Auto-Fetch Metadata'}
                  </button>
                </div>
              </FormField>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <FormField label="ISSN / ISBN" className="min-w-0">
                  <input
                    type="text"
                    value={formState.issn_isbn}
                    onChange={(e) => updateField('issn_isbn', e.target.value)}
                    placeholder="e.g. 2169-3536"
                    disabled={isFormBusy}
                    className="w-full min-w-0 min-h-11 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-base font-mono font-normal text-slate-800 placeholder:text-slate-400 placeholder:font-normal focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/10 transition-colors disabled:opacity-50"
                  />
                </FormField>

                <FormField label="Publication Year" className="min-w-0">
                  <input
                    type="text"
                    value={formState.year}
                    onChange={(e) => updateField('year', e.target.value)}
                    placeholder="e.g. 2026"
                    disabled={isFormBusy}
                    className="w-full min-w-0 min-h-11 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-base font-mono tabular-nums font-medium text-slate-800 placeholder:text-slate-400 placeholder:font-normal focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/10 transition-colors disabled:opacity-50"
                  />
                </FormField>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <FormField label="Volume" className="min-w-0">
                  <input
                    type="text"
                    value={formState.volume}
                    onChange={(e) => updateField('volume', e.target.value)}
                    placeholder="e.g. 14"
                    disabled={isFormBusy}
                    className="w-full min-w-0 min-h-11 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-base font-mono font-normal text-slate-800 placeholder:text-slate-400 placeholder:font-normal focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/10 transition-colors disabled:opacity-50"
                  />
                </FormField>

                <FormField label="Issue" className="min-w-0">
                  <input
                    type="text"
                    value={formState.issue}
                    onChange={(e) => updateField('issue', e.target.value)}
                    placeholder="e.g. 3"
                    disabled={isFormBusy}
                    className="w-full min-w-0 min-h-11 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-base font-mono font-normal text-slate-800 placeholder:text-slate-400 placeholder:font-normal focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/10 transition-colors disabled:opacity-50"
                  />
                </FormField>

                <FormField label="Pages" className="min-w-0">
                  <input
                    type="text"
                    value={formState.pages}
                    onChange={(e) => updateField('pages', e.target.value)}
                    placeholder="e.g. 112-128"
                    disabled={isFormBusy}
                    className="w-full min-w-0 min-h-11 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-base font-mono font-normal text-slate-800 placeholder:text-slate-400 placeholder:font-normal focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/10 transition-colors disabled:opacity-50"
                  />
                </FormField>
              </div>

              <div className="border-t border-slate-200/70 pt-3.5 grid grid-cols-1 sm:grid-cols-3 gap-4">
                <FormField label="Submission Date" className="min-w-0">
                  <input
                    type="date"
                    value={formState.submissionDate || ''}
                    onChange={(e) => updateField('submissionDate', e.target.value)}
                    disabled={isFormBusy}
                    className="w-full min-w-0 min-h-11 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-base font-mono text-slate-800 focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/10 disabled:opacity-50"
                  />
                </FormField>

                <FormField label="Acceptance Date" className="min-w-0">
                  <input
                    type="date"
                    value={formState.acceptanceDate || ''}
                    onChange={(e) => updateField('acceptanceDate', e.target.value)}
                    disabled={isFormBusy}
                    className="w-full min-w-0 min-h-11 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-base font-mono text-slate-800 focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/10 disabled:opacity-50"
                  />
                </FormField>

                <FormField label="Published Date" className="min-w-0">
                  <input
                    type="date"
                    value={formState.publicationDate || ''}
                    onChange={(e) => updateField('publicationDate', e.target.value)}
                    disabled={isFormBusy}
                    className="w-full min-w-0 min-h-11 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-base font-mono text-slate-800 focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/10 disabled:opacity-50"
                  />
                </FormField>
              </div>
            </div>
          </div>

          {/* Bottom Section: Substance & Process Notes */}
          <div
            data-tour="publication-substance-card"
            className="bg-slate-50/50 border border-slate-200/80 rounded-2xl p-4 sm:p-5 space-y-4"
          >
            <h3 className="text-lg font-bold text-primary border-b border-slate-200/70 pb-2.5">
              Substance &amp; Process Notes
            </h3>

            <FormField label="Abstract">
              <FormAutoTextarea
                value={formState.abstract}
                onChange={(val) => updateField('abstract', val)}
                placeholder="Paste or compose manuscript abstract summary..."
                disabled={isFormBusy}
              />
            </FormField>

            <FormField label="Strategic Keywords">
              <div className="space-y-2.5">
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={keywordDraft}
                    onChange={(e) => setKeywordDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddKeyword();
                      }
                    }}
                    placeholder="e.g. information overload, decision making"
                    disabled={isFormBusy}
                    className="w-full sm:flex-1 min-w-0 min-h-11 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-base font-normal text-slate-800 placeholder:text-slate-400 placeholder:font-normal focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/10 transition-colors disabled:opacity-50"
                  />
                  <button
                    type="button"
                    onClick={handleAddKeyword}
                    disabled={isFormBusy || !keywordDraft.trim()}
                    className="inline-flex items-center justify-center min-h-11 px-4 py-2 rounded-xl bg-white border border-slate-200 hover:border-primary text-primary text-sm font-bold transition-colors cursor-pointer disabled:opacity-50 shrink-0"
                  >
                    Add
                  </button>
                </div>

                {(formState.keywords || []).length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {(formState.keywords || []).map((kw, idx) => (
                      <span
                        key={`${kw}-${idx}`}
                        className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-primary"
                      >
                        <span>{kw}</span>
                        <button
                          type="button"
                          onClick={() => handleRemoveKeyword(idx)}
                          disabled={isFormBusy}
                          className="text-slate-400 hover:text-rose-600 font-bold cursor-pointer px-1"
                        >
                          ×
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </FormField>

            <FormField label="Process Remarks">
              <FormAutoTextarea
                value={formState.remarks}
                onChange={(val) => updateField('remarks', val)}
                placeholder="Track reviewer feedback, revision notes, APC status, or internal follow-ups..."
                disabled={isFormBusy}
              />
            </FormField>
          </div>

          {/* Documentation / Attachments */}
          <div data-tour="publication-docs-card">
            <PublicationDocumentation
              items={formState.vault_items || []}
              onChange={(nextItems) => {
                if (!isDemoPub && !tourDemo.isActive) {
                  updateField('vault_items', nextItems);
                }
              }}
              onRemovedS3File={handleRemovedVaultS3}
              onPreviewFile={setPreviewTarget}
              disabled={isFormBusy}
            />
          </div>
        </FormContentArea>
      </form>

      <PublicationFilePreviewModal
        preview={previewTarget}
        onClose={() => {
          if (previewTarget?.url.startsWith('blob:')) {
            URL.revokeObjectURL(previewTarget.url);
          }
          setPreviewTarget(null);
        }}
      />

      <PublicationCitationModal
        publication={showCitationModal ? formState : null}
        onClose={() => setShowCitationModal(false)}
      />

      <ModuleTourHubModal
        hubId="publication"
        isOpen={isTourHubOpen}
        onClose={() => setIsTourHubOpen(false)}
      />
    </FormPageContainer>
  );
};

export default PublicationDetailPage;
