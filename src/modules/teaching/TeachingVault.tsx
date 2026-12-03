import React, { useEffect, useMemo, useRef, useState } from 'react';
// @ts-ignore
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { TeachingItem, TeachingVaultItem } from '@logic/types';
import {
  deleteTeachingStorageFile,
  fetchTeachingById,
  saveTeachingItem,
} from '@logic/services/TeachingService';
import { useRouteTourStarter } from '@logic/hooks/useRouteTourStarter';
import { showXeenapsToast } from '@logic/utils';
import {
  FormContentArea,
  FormPageContainer,
  FormStickyHeader,
} from '@ui/components/common/FormComponents';
import TourTriggerButton from '@ui/components/common/TourTriggerButton';
import ModuleTourHubModal from '@ui/components/common/ModuleTourHubModal';
import { TeachingDocumentationFolder } from './components/TeachingDocumentationFolder';
import {
  commitStagedTeachingUploads,
  isStagedTeachingVaultItem,
  rollbackUploadedTeachingFiles,
  stripTransientTeachingVaultFields,
} from './utils/teachingVaultStaging';
import { isDemoTeachingId } from './teachingDemoFixtures';
import {
  TEACHING_WORKSPACE_TOUR_IDS,
  useTeachingDetailTourDemo,
} from './useTeachingTourDemo';

interface TeachingVaultLocationState {
  item?: TeachingItem;
  baselineItem?: TeachingItem | null;
  returnTab?: 'schedule' | 'substance' | 'report';
  isNewSession?: boolean;
}

const computeVaultSignature = (items: TeachingVaultItem[] = []): string =>
  JSON.stringify(
    items.map((v) => ({
      id: v.id || '',
      type: v.type,
      label: v.label || '',
      url: v.url || '',
      fileId: v.fileId || '',
      stagedKey: v._stagedFile
        ? `${v._stagedFile.name}:${v._stagedFile.size}:${v.id || ''}`
        : '',
    }))
  );

export const TeachingVault: React.FC = () => {
  const { sessionId } = useParams<{ sessionId: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const routeState = (location.state as TeachingVaultLocationState | null) || null;
  const isDemoMode = isDemoTeachingId(sessionId);
  const tourDemo = useTeachingDetailTourDemo();
  const [isTourHubOpen, setIsTourHubOpen] = useState(false);

  useRouteTourStarter(TEACHING_WORKSPACE_TOUR_IDS);

  const [session, setSession] = useState<TeachingItem | null>(
    isDemoMode ? tourDemo.demoSession : routeState?.item || null
  );
  const [isPersistedSession, setIsPersistedSession] = useState<boolean>(
    !isDemoMode && !routeState?.isNewSession && Boolean(sessionId && sessionId !== 'new')
  );
  const [isLoading, setIsLoading] = useState<boolean>(!isDemoMode && !routeState?.item);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [saveStatusText, setSaveStatusText] = useState<string>('Save Changes');

  const removedFilesRef = useRef<TeachingVaultItem[]>([]);
  const baselineRef = useRef<TeachingItem | null>(
    isDemoMode ? tourDemo.demoSession : routeState?.baselineItem ?? null
  );

  useEffect(() => {
    if (isDemoMode) {
      setSession(tourDemo.demoSession);
      baselineRef.current = tourDemo.demoSession;
      setIsPersistedSession(false);
      setIsLoading(false);
      return;
    }
    if (routeState?.baselineItem !== undefined) {
      baselineRef.current = routeState.baselineItem;
    }
  }, [isDemoMode, tourDemo.demoSession, routeState?.baselineItem]);

  useEffect(() => {
    if (isDemoMode) return;

    if (routeState?.item) {
      setSession(routeState.item);
      setIsLoading(false);
    }

    if (!sessionId || sessionId === 'new' || routeState?.isNewSession) {
      setIsPersistedSession(false);
      setIsLoading(false);
      return;
    }

    if (routeState?.item) {
      setIsPersistedSession(true);
      return;
    }

    let cancelled = false;
    setIsLoading(true);
    void fetchTeachingById(sessionId).then((fetched) => {
      if (cancelled) return;
      setSession(fetched);
      if (!baselineRef.current && fetched) {
        baselineRef.current = fetched;
      }
      setIsPersistedSession(Boolean(fetched));
      setIsLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [isDemoMode, sessionId, routeState]);

  const hasUnsavedVaultChanges = useMemo(() => {
    if (!session || isDemoMode) return false;
    const baselineVault = baselineRef.current?.vault_items || [];
    return computeVaultSignature(session.vault_items) !== computeVaultSignature(baselineVault);
  }, [session, isDemoMode]);

  const stagedVaultCount = useMemo(
    () => (session?.vault_items || []).filter(isStagedTeachingVaultItem).length,
    [session?.vault_items]
  );

  const handleBack = () => {
    if (isDemoMode) {
      navigate('/teaching/demo-teach-1');
      return;
    }

    if (routeState?.isNewSession || sessionId === 'new') {
      navigate('/teaching/new', {
        state: {
          item: session || routeState?.item,
          baselineItem: baselineRef.current ?? null,
          activeTab: routeState?.returnTab || 'schedule',
        },
      });
      return;
    }

    if (sessionId) {
      navigate(`/teaching/${sessionId}`, {
        state: {
          item: session || routeState?.item,
          baselineItem: baselineRef.current ?? undefined,
          activeTab: routeState?.returnTab || 'schedule',
        },
      });
    } else {
      navigate('/teaching');
    }
  };

  const handleVaultChange = (nextItems: TeachingVaultItem[]) => {
    if (!session || isDemoMode) return;
    setSession({
      ...session,
      vault_items: nextItems,
      updatedAt: new Date().toISOString(),
    });
  };

  const handleSaveVault = async () => {
    if (!session || !isPersistedSession || isDemoMode) return;

    setIsSaving(true);
    setSaveStatusText('Uploading & Saving...');
    let uploadedFilesForRollback: Array<{
      fileId?: string;
      nodeUrl?: string;
      sizeBytes?: number;
      nodeId?: string;
    }> = [];

    try {
      const stagedCommit = await commitStagedTeachingUploads(
        [],
        session.vault_items || [],
        (statusText) => setSaveStatusText(statusText)
      );

      if (!stagedCommit.ok) return;
      uploadedFilesForRollback = stagedCommit.newlyUploadedFiles;

      setSaveStatusText('Saving documentation...');
      const updatedPayload: TeachingItem = {
        ...session,
        vault_items: stripTransientTeachingVaultFields(stagedCommit.committedVaultItems),
        updatedAt: new Date().toISOString(),
      };

      const ok = await saveTeachingItem(updatedPayload);
      if (!ok) {
        await rollbackUploadedTeachingFiles(uploadedFilesForRollback);
        showXeenapsToast('error', 'Failed to save documentation.');
        return;
      }

      if (removedFilesRef.current.length > 0) {
        const deletions = removedFilesRef.current
          .filter((removed) => Boolean(removed.fileId))
          .map((removed) =>
            deleteTeachingStorageFile(
              removed.fileId,
              removed.nodeUrl,
              removed.sizeBytes,
              removed.nodeId
            )
          );
        if (deletions.length > 0) {
          await Promise.allSettled(deletions);
        }
      }
      removedFilesRef.current = [];

      setSession(updatedPayload);
      baselineRef.current = updatedPayload;
      showXeenapsToast('success', 'Documentation saved.');
    } finally {
      setIsSaving(false);
      setSaveStatusText('Save Changes');
    }
  };

  if (isLoading) {
    return (
      <FormPageContainer>
        <FormStickyHeader title="Documentation" onBack={handleBack} />
        <FormContentArea>
          <div className="h-40 bg-slate-100 rounded-xl animate-pulse" />
        </FormContentArea>
      </FormPageContainer>
    );
  }

  if (!session) {
    return (
      <FormPageContainer>
        <FormStickyHeader title="Documentation" onBack={() => navigate('/teaching')} />
        <FormContentArea>
          <div className="py-10 text-center space-y-3">
            <p className="text-sm font-bold text-primary">Session not found</p>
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

  return (
    <FormPageContainer>
      <div data-tour="teaching-vault-header">
        <FormStickyHeader
          title="Documentation"
          subtitle={session.courseTitle || session.label || undefined}
          onBack={handleBack}
          actions={
            <div className="flex flex-wrap items-center justify-end gap-2">
              <TourTriggerButton
                tourId="teaching-documentation-vault"
                onClick={() => setIsTourHubOpen(true)}
                ariaLabel="Open Teaching guided tours"
              />
              {isPersistedSession && (
                <button
                  type="button"
                  onClick={() => void handleSaveVault()}
                  disabled={isSaving || (!hasUnsavedVaultChanges && stagedVaultCount === 0)}
                  className="min-h-11 px-4 py-2 rounded-xl bg-primary hover:bg-primary-dark text-white text-sm font-bold transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isSaving ? saveStatusText : 'Save Changes'}
                </button>
              )}
            </div>
          }
        />
      </div>

      <FormContentArea>
        <TeachingDocumentationFolder
          items={session.vault_items || []}
          onChange={handleVaultChange}
          onRemovedS3File={(item) => removedFilesRef.current.push(item)}
          disabled={isSaving}
          readOnlyDemo={isDemoMode}
        />
      </FormContentArea>

      <ModuleTourHubModal
        hubId="teaching"
        isOpen={isTourHubOpen}
        onClose={() => setIsTourHubOpen(false)}
      />
    </FormPageContainer>
  );
};

export default TeachingVault;
