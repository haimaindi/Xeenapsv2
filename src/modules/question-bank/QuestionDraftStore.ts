import { QuestionItem } from '@logic/types';

/**
 * In-memory session store for AI-generated draft questions prior to Supabase save.
 * Ensures local-memory drafts remain intact when navigating to/from QuestionDetailView.
 * Never persists to database or localStorage.
 */
const draftMemoryStore = new Map<string, QuestionItem[]>();

export const SIDEBAR_DRAFT_STORE_KEY = '__sidebar__';

export const getStoredDraftQuestions = (key: string): QuestionItem[] => {
  if (!key) return [];
  return draftMemoryStore.get(key) || [];
};

export const setStoredDraftQuestions = (key: string, drafts: QuestionItem[]): void => {
  if (!key) return;
  if (!drafts || drafts.length === 0) {
    draftMemoryStore.delete(key);
  } else {
    draftMemoryStore.set(key, drafts);
  }
};

export const updateStoredDraftQuestion = (key: string, updated: QuestionItem): void => {
  if (!key) return;
  const list = draftMemoryStore.get(key);
  if (!list) return;
  draftMemoryStore.set(
    key,
    list.map((q) => (q.id === updated.id ? updated : q))
  );
};

export const removeStoredDraftQuestion = (key: string, questionId: string): void => {
  if (!key) return;
  const list = draftMemoryStore.get(key);
  if (!list) return;
  const next = list.filter((q) => q.id !== questionId);
  if (next.length === 0) {
    draftMemoryStore.delete(key);
  } else {
    draftMemoryStore.set(key, next);
  }
};

export const clearStoredDraftQuestions = (key: string): void => {
  if (!key) return;
  draftMemoryStore.delete(key);
};
