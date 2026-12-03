import {
  QuestionGenerationConfig,
  QuestionItem,
  LibraryItem,
} from '@logic/types';
import {
  fetchQuestionsFromSupabase,
  fetchQuestionsPaginatedLookahead,
  fetchQuestionsByIds as fetchByIdsSupabase,
  upsertQuestionToSupabase,
  upsertQuestionsBatchToSupabase,
  deleteQuestionFromSupabase,
  deleteQuestionsBatchFromSupabase,
} from './QuestionSupabaseService';
import { generateQuestionsDraftsWithAi } from './QuestionAiService';

/**
 * XEENAPS QUESTION BANK SERVICE
 * Unified coordinator for Supabase registry and AI draft generation.
 */

export const fetchRelatedQuestions = async (
  collectionId: string,
  page: number = 1,
  limit: number = 25,
  search: string = '',
  bloomFilter: string = 'All',
  signal?: AbortSignal
): Promise<{ items: QuestionItem[]; totalCount: number }> => {
  return await fetchQuestionsFromSupabase(
    page,
    limit,
    search,
    collectionId,
    bloomFilter,
    '',
    '',
    'createdAt',
    'desc',
    undefined,
    signal
  );
};

export const fetchRelatedQuestionsLookahead = async (params: {
  collectionId: string;
  page?: number;
  limit?: number;
  search?: string;
  bloomFilter?: string;
  signal?: AbortSignal;
}): Promise<{ items: QuestionItem[]; hasMore: boolean }> => {
  return await fetchQuestionsPaginatedLookahead({
    collectionId: params.collectionId,
    page: params.page || 1,
    limit: params.limit || 25,
    search: params.search || '',
    bloomFilter: params.bloomFilter || 'All',
    sortKey: 'createdAt',
    sortDir: 'desc',
    signal: params.signal,
  });
};

export const fetchAllQuestionsPaginated = async (
  page: number = 1,
  limit: number = 25,
  search: string = '',
  startDate: string = '',
  endDate: string = '',
  bloomFilter: string = 'All',
  sortKey: string = 'createdAt',
  sortDir: string = 'desc',
  signal?: AbortSignal
): Promise<{ items: QuestionItem[]; totalCount: number }> => {
  return await fetchQuestionsFromSupabase(
    page,
    limit,
    search,
    '',
    bloomFilter,
    startDate,
    endDate,
    sortKey,
    sortDir,
    undefined,
    signal
  );
};

export const fetchAllQuestionsLookahead = async (params: {
  page?: number;
  limit?: number;
  search?: string;
  collectionId?: string;
  bloomFilter?: string;
  startDate?: string;
  endDate?: string;
  sortKey?: string;
  sortDir?: 'asc' | 'desc';
  questionIds?: string[];
  signal?: AbortSignal;
}): Promise<{ items: QuestionItem[]; hasMore: boolean }> => {
  return await fetchQuestionsPaginatedLookahead(params);
};

export const fetchQuestionsByIds = async (ids: string[]): Promise<QuestionItem[]> => {
  return await fetchByIdsSupabase(ids);
};

/**
 * Generates AI MCQ drafts in LOCAL MEMORY ONLY.
 * Does NOT save to Supabase until the user explicitly selects & saves drafts.
 */
export const generateQuestionsDraftWorkflow = async (params: {
  collection: LibraryItem;
  config: QuestionGenerationConfig;
  signal?: AbortSignal;
}): Promise<QuestionItem[]> => {
  return await generateQuestionsDraftsWithAi(params);
};

export const saveQuestionRecord = async (item: QuestionItem): Promise<boolean> => {
  const success = await upsertQuestionToSupabase(item);
  if (success && typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('xeenaps-question-updated', { detail: item }));
  }
  return success;
};

export const saveQuestionsBatch = async (items: QuestionItem[]): Promise<boolean> => {
  if (items.length === 0) return true;
  const success = await upsertQuestionsBatchToSupabase(items);
  if (success && typeof window !== 'undefined') {
    for (const q of items) {
      window.dispatchEvent(new CustomEvent('xeenaps-question-updated', { detail: q }));
    }
  }
  return success;
};

export const deleteQuestion = async (id: string): Promise<boolean> => {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('xeenaps-question-deleted', { detail: id }));
  }
  return await deleteQuestionFromSupabase(id);
};

export const deleteQuestionsBatch = async (ids: string[]): Promise<boolean> => {
  if (ids.length === 0) return true;
  const success = await deleteQuestionsBatchFromSupabase(ids);
  if (success && typeof window !== 'undefined') {
    for (const id of ids) {
      window.dispatchEvent(new CustomEvent('xeenaps-question-deleted', { detail: id }));
    }
  }
  return success;
};