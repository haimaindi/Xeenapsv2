/**
 * FETCHING CENTER & LAZY LOADING REGISTRY
 * Centralized configuration for dynamic page-based fetching limits.
 * Compliant with FetchingRule.md & AGENTS.md.
 */

export type PageFetchKey =
  | 'DEFAULT'
  | 'dummypage'
  | 'DaftarAkun'
  | 'Library'
  | 'Activities'
  | 'Teaching'
  | 'Tracer'
  | 'Publications'
  | 'Brainstorming'
  | (string & {});

/**
 * Single Source of Truth for Page/Module Fetch Limits.
 * Customize the batch size per page here.
 */
export const PAGE_FETCH_LIMITS: Record<string, number> = {
  DEFAULT: 20,       // Default fallback if page is not specified or forgotten
  dummypage: 10,     // Dummy page batch size (10 items)
  DaftarAkun: 15,    // DaftarAkun module (15 items)
  Library: 25,       // Library module (25 items)
  Activities: 20,    // Activities module (20 items)
  Teaching: 20,      // Teaching sessions (20 items)
  Tracer: 15,        // Tracer projects/tasks (15 items)
  Publications: 15,  // Publications module (15 items)
  Brainstorming: 15, // Brainstorming module (15 items)
};

/**
 * Gets the configured page fetch limit for a given page key.
 * Automatically falls back to DEFAULT if the key is not found.
 */
export const getPageFetchLimit = (pageKey?: string): number => {
  if (!pageKey) return PAGE_FETCH_LIMITS.DEFAULT;
  return PAGE_FETCH_LIMITS[pageKey] ?? PAGE_FETCH_LIMITS.DEFAULT;
};

/**
 * Calculates zero-based `from` and `to` range parameters for Supabase/PostgreSQL `.range(from, to)`.
 * Page numbers start from 1.
 * 
 * Example (limit = 10):
 * - Page 1: from = 0, to = 9 (10 items)
 * - Page 2: from = 10, to = 19 (10 items)
 */
export const calculateFetchRange = (
  pageKey: string,
  pageNumber: number = 1
): { from: number; to: number; limit: number } => {
  const limit = getPageFetchLimit(pageKey);
  const normalizedPage = Math.max(1, pageNumber);
  const from = (normalizedPage - 1) * limit;
  const to = from + limit - 1;

  return { from, to, limit };
};

export interface PaginatedResult<T> {
  data: T[];
  total: number;
  pageNumber: number;
  limit: number;
  hasMore: boolean;
}
