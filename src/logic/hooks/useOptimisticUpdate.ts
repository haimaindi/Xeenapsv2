import { useState, useCallback } from 'react';

export interface Identifiable {
  id: string | number;
  [key: string]: any;
}

export interface PerformCreateOptions<T extends Identifiable> {
  items: T[];
  setItems: React.Dispatch<React.SetStateAction<T[]>>;
  newItem: T;
  syncAction: () => Promise<T | any>;
  onSuccess?: (serverItem: T) => void;
  onError?: (error: any) => void;
}

/**
 * Standard Optimistic Update Hook for Zero-Latency Silent CRUD Operations.
 * Supports both multi-argument signatures (backward compatibility across modules)
 * and object option signatures.
 */
export function useOptimisticUpdate<T extends Identifiable>() {
  const [isUpdating, setIsUpdating] = useState<boolean>(false);
  const [error, setError] = useState<Error | null>(null);

  /**
   * Optimistic Update: Supports positional arguments and object arguments.
   */
  const performUpdate = useCallback(
    async (
      itemsOrOptions: any,
      setItemsArg?: any,
      targetIdsArg?: any,
      updaterArg?: any,
      syncActionArg?: any,
      onRollbackArg?: any
    ): Promise<boolean> => {
      setIsUpdating(true);
      setError(null);

      // Branch 1: Object Options Signature
      if (
        typeof itemsOrOptions === 'object' &&
        itemsOrOptions !== null &&
        'items' in itemsOrOptions &&
        'setItems' in itemsOrOptions &&
        'updater' in itemsOrOptions
      ) {
        const { items, setItems, targetId, updater, syncAction, onSuccess, onError: errCb } = itemsOrOptions;
        const originalItem = items.find((item: T) => item.id === targetId);
        if (!originalItem) {
          setIsUpdating(false);
          return false;
        }

        setItems((prev: T[]) =>
          prev.map((item: T) => (item.id === targetId ? updater(item) : item))
        );

        try {
          await syncAction();
          onSuccess?.();
          return true;
        } catch (err: any) {
          setItems((prev: T[]) =>
            prev.map((item: T) => (item.id === targetId ? originalItem : item))
          );
          setError(err);
          errCb?.(err, originalItem);
          return false;
        } finally {
          setIsUpdating(false);
        }
      }

      // Branch 2: Positional Arguments Signature (Backward Compatible)
      const items: T[] = itemsOrOptions;
      const setItems: React.Dispatch<React.SetStateAction<T[]>> = setItemsArg;
      const targetIds: (string | number)[] = Array.isArray(targetIdsArg) ? targetIdsArg : [targetIdsArg];
      const updater: (item: T) => T = updaterArg;
      const syncAction: (updatedItem: T) => Promise<any> = syncActionArg;
      const onRollback: ((originalItems: T[]) => void) | undefined = onRollbackArg;

      const previousItems = [...items];

      // Optimistic state change
      setItems((prev) =>
        prev.map((item) => (targetIds.includes(item.id) ? updater(item) : item))
      );

      try {
        const targetItems = items.filter((item) => targetIds.includes(item.id));
        const updatedItems = targetItems.map(updater);

        await Promise.all(updatedItems.map((item) => syncAction(item)));
        return true;
      } catch (err: any) {
        // Rollback
        setItems(previousItems);
        setError(err instanceof Error ? err : new Error(String(err)));
        onRollback?.(previousItems);
        return false;
      } finally {
        setIsUpdating(false);
      }
    },
    []
  );

  /**
   * Optimistic Delete: Supports positional arguments and object arguments.
   */
  const performDelete = useCallback(
    async (
      itemsOrOptions: any,
      setItemsArg?: any,
      targetIdsArg?: any,
      syncActionArg?: any,
      onRollbackArg?: any
    ): Promise<boolean> => {
      setIsUpdating(true);
      setError(null);

      // Branch 1: Object Options Signature
      if (
        typeof itemsOrOptions === 'object' &&
        itemsOrOptions !== null &&
        'items' in itemsOrOptions &&
        'setItems' in itemsOrOptions &&
        'targetId' in itemsOrOptions
      ) {
        const { items, setItems, targetId, syncAction, onSuccess, onError: errCb } = itemsOrOptions;
        const targetIndex = items.findIndex((item: T) => item.id === targetId);
        const originalItem = items[targetIndex];
        if (!originalItem) {
          setIsUpdating(false);
          return false;
        }

        setItems((prev: T[]) => prev.filter((item: T) => item.id !== targetId));

        try {
          await syncAction();
          onSuccess?.();
          return true;
        } catch (err: any) {
          setItems((prev: T[]) => {
            const restored = [...prev];
            restored.splice(targetIndex, 0, originalItem);
            return restored;
          });
          setError(err);
          errCb?.(err, originalItem);
          return false;
        } finally {
          setIsUpdating(false);
        }
      }

      // Branch 2: Positional Arguments Signature (Backward Compatible)
      const items: T[] = itemsOrOptions;
      const setItems: React.Dispatch<React.SetStateAction<T[]>> = setItemsArg;
      const targetIds: (string | number)[] = Array.isArray(targetIdsArg) ? targetIdsArg : [targetIdsArg];
      const syncAction: (id: string | number) => Promise<any> = syncActionArg;
      const onRollback: ((originalItems: T[]) => void) | undefined = onRollbackArg;

      const previousItems = [...items];

      // Optimistic delete
      setItems((prev) => prev.filter((item) => !targetIds.includes(item.id)));

      try {
        await Promise.all(targetIds.map((id) => syncAction(id)));
        return true;
      } catch (err: any) {
        // Rollback
        setItems(previousItems);
        setError(err instanceof Error ? err : new Error(String(err)));
        onRollback?.(previousItems);
        return false;
      } finally {
        setIsUpdating(false);
      }
    },
    []
  );

  /**
   * Optimistic Create: Instantly prepend new item to list, sync to DB, then reconcile with server item.
   */
  const performCreate = useCallback(
    async ({
      items,
      setItems,
      newItem,
      syncAction,
      onSuccess,
      onError: errCb,
    }: PerformCreateOptions<T>): Promise<boolean> => {
      setItems((prev) => [newItem, ...prev]);
      setIsUpdating(true);
      setError(null);

      try {
        const serverResult = await syncAction();
        if (serverResult && typeof serverResult === 'object' && 'id' in serverResult) {
          setItems((prev) =>
            prev.map((item) => (item.id === newItem.id ? { ...item, ...serverResult } : item))
          );
        }
        onSuccess?.(serverResult);
        return true;
      } catch (err: any) {
        setItems((prev) => prev.filter((item) => item.id !== newItem.id));
        setError(err);
        errCb?.(err);
        return false;
      } finally {
        setIsUpdating(false);
      }
    },
    []
  );

  return {
    performUpdate,
    performDelete,
    performCreate,
    isUpdating,
    isSyncing: isUpdating,
    error,
    syncError: error,
  };
}
