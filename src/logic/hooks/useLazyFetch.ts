import { useState, useCallback, useEffect } from 'react';
import { getPageFetchLimit, PaginatedResult } from '@logic/services/fetchingCenter';

export interface UseLazyFetchOptions<T> {
  pageKey: string;
  fetcher: (pageNumber: number) => Promise<PaginatedResult<T>>;
  initialAutoFetch?: boolean;
}

export interface UseLazyFetchReturn<T> {
  items: T[];
  pageNumber: number;
  limit: number;
  total: number;
  hasMore: boolean;
  isLoading: boolean;
  isLoadingMore: boolean;
  error: any;
  loadMore: () => Promise<void>;
  refresh: () => Promise<void>;
  setItems: React.Dispatch<React.SetStateAction<T[]>>;
}

/**
 * Reusable React Hook for Lazy Loading & Infinite Scrolling.
 * Coordinates with `fetchingCenter.ts` to automatically handle pagination states.
 */
export function useLazyFetch<T>({
  pageKey,
  fetcher,
  initialAutoFetch = true,
}: UseLazyFetchOptions<T>): UseLazyFetchReturn<T> {
  const [items, setItems] = useState<T[]>([]);
  const [pageNumber, setPageNumber] = useState<number>(1);
  const [total, setTotal] = useState<number>(0);
  const [hasMore, setHasMore] = useState<boolean>(true);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isLoadingMore, setIsLoadingMore] = useState<boolean>(false);
  const [error, setError] = useState<any>(null);

  const limit = getPageFetchLimit(pageKey);

  const fetchPage = useCallback(
    async (page: number, isInitial: boolean = false) => {
      if (isInitial) {
        setIsLoading(true);
      } else {
        setIsLoadingMore(true);
      }
      setError(null);

      try {
        const result = await fetcher(page);
        if (isInitial) {
          setItems(result.data);
        } else {
          setItems((prev) => [...prev, ...result.data]);
        }
        setTotal(result.total);
        setHasMore(result.hasMore);
        setPageNumber(page);
      } catch (err) {
        setError(err);
      } finally {
        if (isInitial) {
          setIsLoading(false);
        } else {
          setIsLoadingMore(false);
        }
      }
    },
    [fetcher]
  );

  const loadMore = useCallback(async () => {
    if (!hasMore || isLoading || isLoadingMore) return;
    await fetchPage(pageNumber + 1, false);
  }, [hasMore, isLoading, isLoadingMore, pageNumber, fetchPage]);

  const refresh = useCallback(async () => {
    setPageNumber(1);
    setHasMore(true);
    await fetchPage(1, true);
  }, [fetchPage]);

  useEffect(() => {
    if (initialAutoFetch) {
      refresh();
    }
  }, [initialAutoFetch]); // eslint-disable-line react-hooks/exhaustive-deps

  return {
    items,
    pageNumber,
    limit,
    total,
    hasMore,
    isLoading,
    isLoadingMore,
    error,
    loadMore,
    refresh,
    setItems,
  };
}
