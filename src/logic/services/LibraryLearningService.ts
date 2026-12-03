import {
  ActiveRecallMode,
  DueReviewItem,
  LearningSessionPayload,
  LearningSessionPurpose,
  LibraryItem,
  LibraryLearningSession,
  LibraryLearningState,
  MaterialComplexityTier,
  RecallDifficulty,
  RecallScope,
  WeakSectionPointer,
} from '@logic/types';
import {
  calculateAdaptiveSpacedRepetition,
  resolveLearningSessionPurpose,
} from '@logic/utils';
import {
  patchLibraryItemMetadataInSupabase,
} from './LibrarySupabaseService';
import {
  fetchDueLearningReviewsFromSupabase,
  fetchLearningSessionsFromSupabase,
  fetchLearningStateFromSupabase,
  fetchSessionPayloadFallbackFromSupabase,
  upsertLearningSessionToSupabase,
  upsertLearningStateToSupabase,
} from './LibraryLearningSupabaseService';
import {
  getCachedS3Shard,
  setCachedS3Shard,
} from './libraryCacheService';
import {
  ensureStorageNodesHydrated,
  readTextFileFromS3,
  resolveS3ConfigForFile,
  uploadFileToS3Node,
  deleteFileFromS3Node,
  encodeStorageNodeCell,
  parseStorageNodeCell,
  getActiveS3Config,
  resolveNodeIdForConfig,
} from './s3StorageService';
import { deleteCachedS3Shard } from './libraryCacheService';
import { isValidS3AssetKey } from './unifiedStorageService';

const createSafeUuid = (): string => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
};

export const markLibraryFirstOpenSeen = async (libraryId: string): Promise<boolean> => {
  if (!libraryId) return false;
  return await patchLibraryItemMetadataInSupabase(libraryId, {
    is_first_open: false,
  });
};

export const loadCollectionLearningOverview = async (
  libraryId: string
): Promise<{
  state: LibraryLearningState | null;
  sessions: LibraryLearningSession[];
}> => {
  const [state, sessions] = await Promise.all([
    fetchLearningStateFromSupabase(libraryId),
    fetchLearningSessionsFromSupabase(libraryId),
  ]);
  return { state, sessions };
};

export const loadLearningSessionDetailPayload = async (
  session: LibraryLearningSession
): Promise<LearningSessionPayload | null> => {
  if (session.sessionPayload && Object.keys(session.sessionPayload).length > 0) {
    return session.sessionPayload;
  }

  if (isValidS3AssetKey(session.sessionJsonId)) {
    const cached = await getCachedS3Shard<LearningSessionPayload>(session.sessionJsonId);
    if (cached) return cached;

    try {
      await ensureStorageNodesHydrated().catch(() => {});
      const cfg = resolveS3ConfigForFile({
        nodeId: session.nodeId,
        nodeUrl: session.storageNodeUrl || session.sessionJsonId,
      });
      let res = await readTextFileFromS3(session.sessionJsonId, cfg);
      if (!res.success && session.storageNodeUrl) {
        res = await readTextFileFromS3(session.sessionJsonId, undefined);
      }
      if (res.success && res.content) {
        const parsed = JSON.parse(res.content) as LearningSessionPayload;
        await setCachedS3Shard(session.sessionJsonId, 'learning', parsed);
        return parsed;
      }
    } catch (err) {
      console.warn('[LibraryLearningService] Failed reading S3 session payload:', err);
    }
  }

  if (session.id) {
    return await fetchSessionPayloadFallbackFromSupabase(session.id);
  }
  return null;
};

export const saveCompletedLearningSession = async (params: {
  item: LibraryItem;
  existingState: LibraryLearningState | null;
  mode: ActiveRecallMode;
  difficulty: RecallDifficulty;
  scope: RecallScope;
  language: string;
  complexityTier: MaterialComplexityTier;
  questionCount: number;
  correctCount: number;
  score: number;
  summaryFeedback: string;
  weakSections: WeakSectionPointer[];
  payloadBody: Omit<
    LearningSessionPayload,
    'version' | 'sessionId' | 'libraryId' | 'createdAt'
  >;
}): Promise<{
  state: LibraryLearningState;
  session: LibraryLearningSession;
  recommendedDays: number;
  suggestedNextAtIso: string;
  scheduleRationale: string;
}> => {
  const {
    item,
    existingState,
    mode,
    difficulty,
    scope,
    language,
    complexityTier,
    questionCount,
    correctCount,
    score,
    summaryFeedback,
    weakSections,
    payloadBody,
  } = params;

  const nowIso = new Date().toISOString();
  const sessionId = createSafeUuid();
  const stateId = existingState?.id || createSafeUuid();

  const cleanCustomFocus = (payloadBody.customFocus || '').trim() || undefined;
  const sessionPurpose: LearningSessionPurpose = resolveLearningSessionPurpose({
    mode,
    scope,
    customFocus: cleanCustomFocus,
    sessionPurpose: payloadBody.sessionPurpose,
  });
  const isDrill = mode !== 'pretest' && sessionPurpose === 'drill';

  const repetition = calculateAdaptiveSpacedRepetition({
    scorePercent: score,
    currentStreak: existingState?.streakCount || 0,
    currentIntervalDays: existingState?.currentIntervalDays || 1,
    sessionType: mode,
  });

  const fullPayload: LearningSessionPayload = {
    version: 1,
    sessionId,
    libraryId: item.id,
    createdAt: nowIso,
    ...payloadBody,
    sessionPurpose,
    ...(cleanCustomFocus ? { customFocus: cleanCustomFocus } : {}),
  };

  let sessionJsonId = '';
  let storageNodeUrl = '';
  let sessionSizeBytes: number | undefined;

  try {
    await ensureStorageNodesHydrated().catch(() => {});
    const activeConfig = getActiveS3Config();
    const jsonString = JSON.stringify(fullPayload, null, 2);
    const blob = new Blob([jsonString], { type: 'application/json;charset=utf-8' });
    const file = new File([blob], `learning_session_${sessionId}.json`, {
      type: 'application/json',
    });
    const uploadRes = await uploadFileToS3Node(file, activeConfig);
    if (uploadRes.status === 'success' && isValidS3AssetKey(uploadRes.fileId)) {
      const sizeBytes = uploadRes.sizeBytes ?? file.size;
      const nodeId = uploadRes.nodeId || (activeConfig ? resolveNodeIdForConfig(activeConfig) : undefined);
      sessionJsonId = uploadRes.fileId;
      sessionSizeBytes = sizeBytes;
      storageNodeUrl = encodeStorageNodeCell({
        url: uploadRes.storageNodeUrl,
        nodeId,
        sizeBytes,
      });
      await setCachedS3Shard(uploadRes.fileId, 'learning', fullPayload);
    }
  } catch (err) {
    console.warn('[LibraryLearningService] S3 upload skipped, storing fallback in DB:', err);
  }

  const nextBestScore =
    mode === 'pretest' || isDrill
      ? existingState?.bestScore ?? null
      : Math.max(score, existingState?.bestScore ?? 0);

  const nextState: LibraryLearningState = {
    id: stateId,
    libraryId: item.id,
    courseStatus: existingState?.courseStatus === 'completed' ? 'active' : 'active',
    pretestSessionId:
      mode === 'pretest' ? sessionId : existingState?.pretestSessionId,
    pretestScore: mode === 'pretest' ? score : existingState?.pretestScore ?? null,
    pretestCompletedAt:
      mode === 'pretest' ? nowIso : existingState?.pretestCompletedAt ?? null,
    latestScore:
      mode === 'pretest' || isDrill ? existingState?.latestScore ?? null : score,
    bestScore: nextBestScore,
    attemptCount:
      mode === 'pretest'
        ? existingState?.attemptCount ?? 0
        : (existingState?.attemptCount ?? 0) + 1,
    streakCount:
      mode === 'pretest' || isDrill
        ? existingState?.streakCount ?? 0
        : repetition.nextStreak,
    currentIntervalDays:
      mode === 'pretest' || isDrill
        ? existingState?.currentIntervalDays ?? 1
        : repetition.nextIntervalDays,
    lastReviewedAt: nowIso,
    nextReviewAt: isDrill
      ? existingState?.nextReviewAt ?? null
      : existingState?.nextReviewAt || repetition.suggestedNextAtIso,
    preferredLanguage: language || existingState?.preferredLanguage || 'en',
    latestWeakSections: isDrill
      ? existingState?.latestWeakSections || []
      : weakSections,
    latestSummaryFeedback: isDrill
      ? existingState?.latestSummaryFeedback || ''
      : summaryFeedback,
    createdAt: existingState?.createdAt || nowIso,
    updatedAt: nowIso,
  };

  await upsertLearningStateToSupabase(nextState);

  const sessionRecord: LibraryLearningSession = {
    id: sessionId,
    libraryId: item.id,
    learningStateId: stateId,
    sessionType: mode,
    difficulty,
    scope,
    sessionPurpose,
    customFocus: cleanCustomFocus,
    language,
    questionCount,
    correctCount,
    score,
    complexityTier,
    summaryFeedback,
    weakSections,
    recommendedNextDays: isDrill ? null : repetition.nextIntervalDays,
    scheduledNextAt: isDrill ? null : nextState.nextReviewAt,
    sessionJsonId,
    nodeId: parseStorageNodeCell(storageNodeUrl).nodeId,
    storageNodeUrl,
    sessionSizeBytes,
    sessionPayload: fullPayload,
    completedAt: nowIso,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const sessionRes = await upsertLearningSessionToSupabase(sessionRecord);
  if (!sessionRes.success && sessionJsonId && isValidS3AssetKey(sessionJsonId)) {
    const newlyCreatedMeta = parseStorageNodeCell(storageNodeUrl);
    const rollbackCfg = resolveS3ConfigForFile({
      nodeId: newlyCreatedMeta.nodeId,
      nodeUrl: newlyCreatedMeta.url || sessionJsonId,
    });
    await deleteFileFromS3Node(
      sessionJsonId,
      rollbackCfg,
      newlyCreatedMeta.sizeBytes,
      newlyCreatedMeta.nodeId
    ).catch(() => false);
    void deleteCachedS3Shard(sessionJsonId);
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('xeenaps-learning-updated', { detail: item.id }));
    window.dispatchEvent(new CustomEvent('xeenaps-notif-refresh'));
  }

  return {
    state: nextState,
    session: sessionRecord,
    recommendedDays: repetition.nextIntervalDays,
    suggestedNextAtIso: repetition.suggestedNextAtIso,
    scheduleRationale: isDrill
      ? 'Targeted practice drill recorded without altering your main Document Mastery score or streak.'
      : repetition.rationale,
  };
};

export const updateLearningScheduleOrStop = async (params: {
  libraryId: string;
  existingState: LibraryLearningState;
  latestSession?: LibraryLearningSession | null;
  action: 'reschedule' | 'complete' | 'pause';
  nextReviewAtIso?: string | null;
}): Promise<LibraryLearningState> => {
  const { libraryId, existingState, latestSession, action, nextReviewAtIso } = params;
  const nowIso = new Date().toISOString();

  const updatedState: LibraryLearningState = {
    ...existingState,
    courseStatus:
      action === 'complete'
        ? 'completed'
        : action === 'pause'
        ? 'paused'
        : 'active',
    nextReviewAt:
      action === 'reschedule' ? nextReviewAtIso || existingState.nextReviewAt : null,
    updatedAt: nowIso,
  };

  await upsertLearningStateToSupabase(updatedState);

  if (action === 'reschedule' && latestSession && nextReviewAtIso) {
    await upsertLearningSessionToSupabase({
      ...latestSession,
      scheduledNextAt: nextReviewAtIso,
      updatedAt: nowIso,
    });
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('xeenaps-learning-updated', { detail: libraryId }));
    window.dispatchEvent(new CustomEvent('xeenaps-notif-refresh'));
  }

  return updatedState;
};

export const fetchDueLearningReviews = async (limit?: number): Promise<DueReviewItem[]> => {
  return await fetchDueLearningReviewsFromSupabase(limit);
};
