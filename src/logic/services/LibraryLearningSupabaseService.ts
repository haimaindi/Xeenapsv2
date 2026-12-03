import { getSupabase } from '../libs/supabaseClient';
import {
  ActiveRecallMode,
  DueReviewItem,
  LearningCourseStatus,
  LearningSessionPayload,
  LearningSessionPurpose,
  LibraryLearningSession,
  LibraryLearningState,
  MaterialComplexityTier,
  RecallDifficulty,
  RecallScope,
  WeakSectionPointer,
} from '@logic/types';
import { getUserTimezone, resolveLearningSessionPurpose } from '@logic/utils';
import { isValidS3AssetKey } from './unifiedStorageService';
import { parseStorageNodeCell } from './s3StorageService';

const STATE_CACHE_PREFIX = 'xeenaps_learning_state_v1_';
const SESSIONS_CACHE_PREFIX = 'xeenaps_learning_sessions_v1_';

const STATE_COLUMNS = [
  'id',
  'library_id',
  'course_status',
  'pretest_session_id',
  'pretest_score',
  'pretest_completed_at',
  'latest_score',
  'best_score',
  'attempt_count',
  'streak_count',
  'current_interval_days',
  'last_reviewed_at',
  'next_review_at',
  'preferred_language',
  'latest_weak_sections',
  'latest_summary_feedback',
  'created_at',
  'updated_at',
].join(',');

const SESSION_LIST_COLUMNS_BASE = [
  'id',
  'library_id',
  'learning_state_id',
  'session_type',
  'difficulty',
  'scope',
  'language',
  'question_count',
  'correct_count',
  'score',
  'complexity_tier',
  'summary_feedback',
  'weak_sections',
  'recommended_next_days',
  'scheduled_next_at',
  'session_json_id',
  'storage_node_url',
  'completed_at',
  'created_at',
  'updated_at',
].join(',');

const SESSION_LIST_COLUMNS = [
  SESSION_LIST_COLUMNS_BASE,
  'custom_focus',
  'session_purpose',
].join(',');

const safeReadLocalState = (libraryId: string): LibraryLearningState | null => {
  try {
    if (typeof window === 'undefined' || !libraryId) return null;
    const raw = localStorage.getItem(`${STATE_CACHE_PREFIX}${libraryId}`);
    if (!raw) return null;
    return JSON.parse(raw) as LibraryLearningState;
  } catch {
    return null;
  }
};

const safeWriteLocalState = (libraryId: string, state: LibraryLearningState): void => {
  try {
    if (typeof window === 'undefined' || !libraryId) return;
    localStorage.setItem(`${STATE_CACHE_PREFIX}${libraryId}`, JSON.stringify(state));
  } catch {
    // Ignore local storage quota errors
  }
};

const safeReadLocalSessions = (libraryId: string): LibraryLearningSession[] => {
  try {
    if (typeof window === 'undefined' || !libraryId) return [];
    const raw = localStorage.getItem(`${SESSIONS_CACHE_PREFIX}${libraryId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

const safeWriteLocalSessions = (
  libraryId: string,
  sessions: LibraryLearningSession[]
): void => {
  try {
    if (typeof window === 'undefined' || !libraryId) return;
    localStorage.setItem(`${SESSIONS_CACHE_PREFIX}${libraryId}`, JSON.stringify(sessions));
  } catch {
    // Ignore local storage quota errors
  }
};

const normalizeWeakSections = (raw: any): WeakSectionPointer[] => {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((w) => w && (w.moduleTitle || w.subtopicHeading || w.reason))
    .map((w) => ({
      moduleTitle: String(w.moduleTitle || 'Core Concept'),
      subtopicHeading: w.subtopicHeading ? String(w.subtopicHeading) : undefined,
      reason: String(w.reason || ''),
      moduleIndex: typeof w.moduleIndex === 'number' ? w.moduleIndex : undefined,
      subtopicIndex: typeof w.subtopicIndex === 'number' ? w.subtopicIndex : undefined,
    }));
};

export const normalizeLearningStateRow = (row: any): LibraryLearningState => {
  return {
    id: String(row.id),
    libraryId: String(row.library_id || row.libraryId || ''),
    courseStatus: (row.course_status || row.courseStatus || 'not_started') as LearningCourseStatus,
    pretestSessionId: row.pretest_session_id || row.pretestSessionId || undefined,
    pretestScore:
      row.pretest_score !== undefined && row.pretest_score !== null
        ? Number(row.pretest_score)
        : row.pretestScore ?? null,
    pretestCompletedAt: row.pretest_completed_at || row.pretestCompletedAt || null,
    latestScore:
      row.latest_score !== undefined && row.latest_score !== null
        ? Number(row.latest_score)
        : row.latestScore ?? null,
    bestScore:
      row.best_score !== undefined && row.best_score !== null
        ? Number(row.best_score)
        : row.bestScore ?? null,
    attemptCount: Number(row.attempt_count ?? row.attemptCount ?? 0),
    streakCount: Number(row.streak_count ?? row.streakCount ?? 0),
    currentIntervalDays: Number(row.current_interval_days ?? row.currentIntervalDays ?? 1),
    lastReviewedAt: row.last_reviewed_at || row.lastReviewedAt || null,
    nextReviewAt: row.next_review_at || row.nextReviewAt || null,
    preferredLanguage: String(row.preferred_language || row.preferredLanguage || 'en'),
    latestWeakSections: normalizeWeakSections(row.latest_weak_sections ?? row.latestWeakSections),
    latestSummaryFeedback: String(
      row.latest_summary_feedback ?? row.latestSummaryFeedback ?? ''
    ),
    createdAt: String(row.created_at || row.createdAt || new Date().toISOString()),
    updatedAt: String(row.updated_at || row.updatedAt || new Date().toISOString()),
  };
};

export const normalizeLearningSessionRow = (row: any): LibraryLearningSession => {
  const payload =
    row.session_payload &&
    typeof row.session_payload === 'object' &&
    Object.keys(row.session_payload).length > 0
      ? (row.session_payload as LearningSessionPayload)
      : row.sessionPayload;

  const sessionType = (row.session_type || row.sessionType || 'quiz') as ActiveRecallMode;
  const scope = (row.scope || 'full') as RecallScope;
  const rawFocus = String(row.custom_focus ?? row.customFocus ?? payload?.customFocus ?? '').trim();
  const customFocus = rawFocus || undefined;
  const sessionPurpose: LearningSessionPurpose = resolveLearningSessionPurpose({
    mode: sessionType,
    scope,
    customFocus,
    sessionPurpose: row.session_purpose || row.sessionPurpose || payload?.sessionPurpose,
  });

    const rawStorageNodeUrl = String(row.storage_node_url ?? row.storageNodeUrl ?? '');
    const parsedMeta = parseStorageNodeCell(rawStorageNodeUrl);
    const rawSize = row.session_size_bytes ?? row.sessionSizeBytes;
    const effectiveSize =
      typeof rawSize === 'number' && Number.isFinite(rawSize) && rawSize >= 0
        ? Math.trunc(rawSize)
        : parsedMeta.sizeBytes;

    return {
      id: String(row.id),
      libraryId: String(row.library_id || row.libraryId || ''),
      learningStateId: row.learning_state_id || row.learningStateId || undefined,
      sessionType,
      difficulty: (row.difficulty || 'diagnostic') as RecallDifficulty,
      scope,
      sessionPurpose,
      customFocus,
      language: String(row.language || 'en'),
      questionCount: Number(row.question_count ?? row.questionCount ?? 0),
      correctCount: Number(row.correct_count ?? row.correctCount ?? 0),
      score: Number(row.score ?? 0),
      complexityTier: (row.complexity_tier || row.complexityTier || 'moderate') as MaterialComplexityTier,
      summaryFeedback: String(row.summary_feedback ?? row.summaryFeedback ?? ''),
      weakSections: normalizeWeakSections(row.weak_sections ?? row.weakSections),
      recommendedNextDays:
        row.recommended_next_days !== undefined && row.recommended_next_days !== null
          ? Number(row.recommended_next_days)
          : row.recommendedNextDays ?? null,
      scheduledNextAt: row.scheduled_next_at || row.scheduledNextAt || null,
      sessionJsonId: String(row.session_json_id ?? row.sessionJsonId ?? ''),
      nodeId: parsedMeta.nodeId,
      storageNodeUrl: rawStorageNodeUrl,
      sessionSizeBytes: effectiveSize,
      sessionPayload: payload,
      completedAt: String(
        row.completed_at || row.completedAt || row.created_at || new Date().toISOString()
      ),
      createdAt: String(row.created_at || row.createdAt || new Date().toISOString()),
      updatedAt: String(row.updated_at || row.updatedAt || new Date().toISOString()),
    };
  };

export const fetchLearningStateFromSupabase = async (
  libraryId: string
): Promise<LibraryLearningState | null> => {
  const cleanId = (libraryId || '').trim();
  if (!cleanId) return null;

  const localCached = safeReadLocalState(cleanId);
  const client = getSupabase();
  if (!client) return localCached;

  try {
    const { data, error } = await client
      .from('library_learning_states')
      .select(STATE_COLUMNS)
      .eq('library_id', cleanId)
      .maybeSingle();

    if (error) {
      console.warn('[LibraryLearningSupabaseService] State fetch fallback:', error.message);
      return localCached;
    }

    if (!data) return localCached;
    const normalized = normalizeLearningStateRow(data);
    safeWriteLocalState(cleanId, normalized);
    return normalized;
  } catch {
    return localCached;
  }
};

export const upsertLearningStateToSupabase = async (
  state: LibraryLearningState
): Promise<{ success: boolean; savedToDb: boolean }> => {
  if (!state.libraryId || !state.id) {
    return { success: false, savedToDb: false };
  }

  safeWriteLocalState(state.libraryId, state);

  const client = getSupabase();
  if (!client) return { success: true, savedToDb: false };

  const nowIso = new Date().toISOString();
  const tz = getUserTimezone();

  const payload = {
    id: state.id,
    library_id: state.libraryId,
    course_status: state.courseStatus,
    pretest_session_id: state.pretestSessionId || null,
    pretest_score: state.pretestScore ?? null,
    pretest_completed_at: state.pretestCompletedAt || null,
    latest_score: state.latestScore ?? null,
    best_score: state.bestScore ?? null,
    attempt_count: state.attemptCount,
    streak_count: state.streakCount,
    current_interval_days: state.currentIntervalDays,
    last_reviewed_at: state.lastReviewedAt || null,
    next_review_at: state.nextReviewAt || null,
    preferred_language: state.preferredLanguage || 'en',
    latest_weak_sections: state.latestWeakSections || [],
    latest_summary_feedback: state.latestSummaryFeedback || '',
    created_datetime: state.createdAt || nowIso,
    updated_datetime: nowIso,
    updated_at: nowIso,
    created_by: 'admin-01',
    updated_by: 'admin-01',
    created_timezone: tz,
    updated_timezone: tz,
  };

  try {
    const { error } = await client
      .from('library_learning_states')
      .upsert(payload, { onConflict: 'library_id' });
    if (error) {
      console.warn('[LibraryLearningSupabaseService] State upsert fallback:', error.message);
      return { success: true, savedToDb: false };
    }
    return { success: true, savedToDb: true };
  } catch {
    return { success: true, savedToDb: false };
  }
};

export const fetchLearningSessionsFromSupabase = async (
  libraryId: string
): Promise<LibraryLearningSession[]> => {
  const cleanId = (libraryId || '').trim();
  if (!cleanId) return [];

  const localCached = safeReadLocalSessions(cleanId);
  const client = getSupabase();
  if (!client) return localCached;

  try {
    let { data, error } = await client
      .from('library_learning_sessions')
      .select(SESSION_LIST_COLUMNS)
      .eq('library_id', cleanId)
      .order('completed_at', { ascending: false });

    if (error && /custom_focus|session_purpose|42703/i.test(error.message || '')) {
      const legacyRes = await client
        .from('library_learning_sessions')
        .select(SESSION_LIST_COLUMNS_BASE)
        .eq('library_id', cleanId)
        .order('completed_at', { ascending: false });
      data = legacyRes.data as any;
      error = legacyRes.error;
    }

    if (error) {
      console.warn('[LibraryLearningSupabaseService] Sessions fetch fallback:', error.message);
      return localCached;
    }

    const normalized = (data || []).map(normalizeLearningSessionRow);
    safeWriteLocalSessions(cleanId, normalized);
    return normalized;
  } catch {
    return localCached;
  }
};

export const upsertLearningSessionToSupabase = async (
  session: LibraryLearningSession
): Promise<{ success: boolean; savedToDb: boolean }> => {
  if (!session.libraryId || !session.id) {
    return { success: false, savedToDb: false };
  }

  const currentLocal = safeReadLocalSessions(session.libraryId);
  const existsIdx = currentLocal.findIndex((s) => s.id === session.id);
  const updatedLocal =
    existsIdx >= 0
      ? currentLocal.map((s) => (s.id === session.id ? session : s))
      : [session, ...currentLocal];
  safeWriteLocalSessions(
    session.libraryId,
    updatedLocal.sort(
      (a, b) => new Date(b.completedAt).getTime() - new Date(a.completedAt).getTime()
    )
  );

  const client = getSupabase();
  if (!client) return { success: true, savedToDb: false };

  const nowIso = new Date().toISOString();
  const tz = getUserTimezone();
  const hasS3Shard = isValidS3AssetKey(session.sessionJsonId);

  const resolvedPurpose = resolveLearningSessionPurpose({
    mode: session.sessionType,
    scope: session.scope,
    customFocus: session.customFocus ?? session.sessionPayload?.customFocus,
    sessionPurpose: session.sessionPurpose ?? session.sessionPayload?.sessionPurpose,
  });

  const dbPayloadBase = {
    id: session.id,
    library_id: session.libraryId,
    learning_state_id: session.learningStateId || null,
    session_type: session.sessionType,
    difficulty: String(session.difficulty || 'diagnostic'),
    scope: session.scope || 'full',
    language: session.language || 'en',
    question_count: session.questionCount,
    correct_count: session.correctCount,
    score: session.score,
    complexity_tier: session.complexityTier || 'moderate',
    summary_feedback: session.summaryFeedback || '',
    weak_sections: session.weakSections || [],
    recommended_next_days: session.recommendedNextDays ?? null,
    scheduled_next_at: session.scheduledNextAt || null,
    session_json_id: session.sessionJsonId || '',
    storage_node_url: session.storageNodeUrl || '',
    session_payload: hasS3Shard ? {} : (session.sessionPayload || {}),
    completed_at: session.completedAt || nowIso,
    created_datetime: session.createdAt || nowIso,
    updated_datetime: nowIso,
    updated_at: nowIso,
    created_by: 'admin-01',
    updated_by: 'admin-01',
    created_timezone: tz,
    updated_timezone: tz,
  };

  const dbPayload = {
    ...dbPayloadBase,
    custom_focus: (session.customFocus ?? session.sessionPayload?.customFocus ?? '').trim(),
    session_purpose: resolvedPurpose,
  };

  try {
    let { error } = await client
      .from('library_learning_sessions')
      .upsert(dbPayload, { onConflict: 'id' });

    if (error && /custom_focus|session_purpose|42703/i.test(error.message || '')) {
      const legacyUpsert = await client
        .from('library_learning_sessions')
        .upsert(dbPayloadBase, { onConflict: 'id' });
      error = legacyUpsert.error;
    }

    if (error) {
      console.warn('[LibraryLearningSupabaseService] Session upsert fallback:', error.message);
      return { success: true, savedToDb: false };
    }
    return { success: true, savedToDb: true };
  } catch {
    return { success: true, savedToDb: false };
  }
};

export const fetchSessionPayloadFallbackFromSupabase = async (
  sessionId: string
): Promise<LearningSessionPayload | null> => {
  const client = getSupabase();
  if (!client || !sessionId) return null;

  try {
    const { data, error } = await client
      .from('library_learning_sessions')
      .select('session_payload')
      .eq('id', sessionId)
      .maybeSingle();

    if (error || !data) return null;
    const payload = (data as any).session_payload;
    if (payload && typeof payload === 'object' && Object.keys(payload).length > 0) {
      return payload as LearningSessionPayload;
    }
    return null;
  } catch {
    return null;
  }
};

export const fetchDueLearningReviewsFromSupabase = async (
  limit: number = 10
): Promise<DueReviewItem[]> => {
  const client = getSupabase();
  if (!client) return [];

  try {
    const endOfToday = new Date();
    endOfToday.setHours(23, 59, 59, 999);

    const { data, error } = await client
      .from('library_learning_states')
      .select(
        `
          ${STATE_COLUMNS},
          library_items!inner(id, title, category, topic, is_deleted)
        `
      )
      .eq('course_status', 'active')
      .not('next_review_at', 'is', null)
      .lte('next_review_at', endOfToday.toISOString())
      .order('next_review_at', { ascending: true })
      .limit(limit);

    if (error || !Array.isArray(data)) {
      return [];
    }

    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);

    return data
      .filter((row: any) => !row.library_items?.is_deleted)
      .map((row: any) => {
        const state = normalizeLearningStateRow(row);
        const reviewDate = state.nextReviewAt ? new Date(state.nextReviewAt) : new Date();
        const isOverdue = reviewDate < startOfToday;
        const diffMs = Math.max(0, startOfToday.getTime() - reviewDate.getTime());
        const daysOverdue = isOverdue ? Math.max(1, Math.ceil(diffMs / (1000 * 60 * 60 * 24))) : 0;

        return {
          learningState: state,
          libraryId: state.libraryId,
          title: String(row.library_items?.title || 'Untitled Collection'),
          category: row.library_items?.category || undefined,
          topic: row.library_items?.topic || undefined,
          isOverdue,
          daysOverdue,
        };
      });
  } catch {
    return [];
  }
};
