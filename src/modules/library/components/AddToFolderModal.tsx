import React, { useState, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { Folder, FolderPlus, Check, X, Plus, Search, CornerDownRight } from 'lucide-react';
import {
  fetchLibraryFolderTreePaginated,
  FolderTreeEntry,
  fetchItemFolderIds,
  createLibraryFolder,
  addItemsToFolder,
  setItemFolders,
} from '@logic/services/LibraryFolderService';
import { getPageFetchLimit } from '@logic/services/fetchingCenter';
import { UI_TOKENS } from '@ui/styles/tokens';
import { showXeenapsToast } from '@logic/utils/toastUtils';
import { DEMO_FOLDERS, isDemoLibraryId } from '../libraryDemoFixtures';

interface AddToFolderModalProps {
  isOpen: boolean;
  itemIds: string[];
  mode?: 'add' | 'manage';
  itemTitle?: string;
  excludeFolderId?: string;
  onClose: () => void;
  onSuccess?: () => void;
}

const getDepthIndentClass = (depth: number): string => {
  if (depth <= 0) return 'pl-4';
  if (depth === 1) return 'pl-8';
  if (depth === 2) return 'pl-12';
  return 'pl-16';
};

const AddToFolderModal: React.FC<AddToFolderModalProps> = ({
  isOpen,
  itemIds,
  mode = 'add',
  itemTitle,
  excludeFolderId,
  onClose,
  onSuccess,
}) => {
  const [folderEntries, setFolderEntries] = useState<FolderTreeEntry[]>([]);
  const [selectedFolderIds, setSelectedFolderIds] = useState<string[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const [isCreating, setIsCreating] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [isCreatingSubmit, setIsCreatingSubmit] = useState(false);

  const isDemoMode = itemIds.some(isDemoLibraryId);
  const pageLimit = getPageFetchLimit('Library');

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchQuery.trim());
    }, 220);
    return () => window.clearTimeout(timer);
  }, [searchQuery]);

  const loadFolderPage = useCallback(
    async (targetPage: number, append: boolean) => {
      if (isDemoMode) {
        const q = debouncedSearch.toLowerCase();
        const filtered = DEMO_FOLDERS.filter(
          (entry) =>
            (!excludeFolderId || entry.folder.id !== excludeFolderId) &&
            (!q || entry.folder.name.toLowerCase().includes(q))
        );
        setFolderEntries(filtered);
        setHasMore(false);
        setPage(1);
        setIsLoading(false);
        setIsLoadingMore(false);
        return;
      }

      if (append) setIsLoadingMore(true);
      else setIsLoading(true);

      try {
        const res = await fetchLibraryFolderTreePaginated({
          page: targetPage,
          limit: pageLimit,
          search: debouncedSearch,
          sortKey: 'updated_at',
          sortDir: 'desc',
          excludeFolderId,
        });

        setFolderEntries((prev) => {
          if (!append) return res.entries;
          const seen = new Set(prev.map((e) => e.folder.id));
          const merged = [...prev];
          for (const entry of res.entries) {
            if (!seen.has(entry.folder.id)) {
              seen.add(entry.folder.id);
              merged.push(entry);
            }
          }
          return merged;
        });
        setHasMore(res.hasMore);
        setPage(targetPage);
      } finally {
        setIsLoading(false);
        setIsLoadingMore(false);
      }
    },
    [pageLimit, debouncedSearch, excludeFolderId, isDemoMode]
  );

  useEffect(() => {
    if (!isOpen) {
      setSearchQuery('');
      setDebouncedSearch('');
      setIsCreating(false);
      setNewFolderName('');
      return;
    }

    let cancelled = false;
    const loadSelections = async () => {
      if (isDemoMode) {
        setSelectedFolderIds(mode === 'manage' ? ['demo-folder-1'] : []);
        return;
      }
      if (mode === 'manage' && itemIds.length === 1) {
        const existing = await fetchItemFolderIds(itemIds[0]);
        if (!cancelled) setSelectedFolderIds(existing);
      } else {
        setSelectedFolderIds([]);
      }
    };
    void loadSelections();
    return () => {
      cancelled = true;
    };
  }, [isOpen, mode, itemIds, isDemoMode]);

  useEffect(() => {
    if (!isOpen) return;
    void loadFolderPage(1, false);
  }, [isOpen, debouncedSearch, loadFolderPage]);

  const toggleFolder = (folderId: string) => {
    setSelectedFolderIds((prev) =>
      prev.includes(folderId) ? prev.filter((id) => id !== folderId) : [...prev, folderId]
    );
  };

  const handleQuickCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isDemoMode) return;
    const clean = newFolderName.trim();
    if (!clean || isCreatingSubmit) return;

    setIsCreatingSubmit(true);
    try {
      const created = await createLibraryFolder({ name: clean });
      if (created) {
        setFolderEntries((prev) => [{ folder: created, depth: 0 }, ...prev]);
        setSelectedFolderIds((prev) =>
          prev.includes(created.id) ? prev : [...prev, created.id]
        );
        setNewFolderName('');
        setIsCreating(false);
        showXeenapsToast('success', `Folder "${created.name}" created.`);
      } else {
        showXeenapsToast('error', 'Failed to create folder.');
      }
    } finally {
      setIsCreatingSubmit(false);
    }
  };

  const handleSave = async () => {
    if (isDemoMode) {
      onClose();
      return;
    }
    if (isSaving || itemIds.length === 0) return;

    if (mode === 'add' && selectedFolderIds.length === 0) {
      showXeenapsToast('warning', 'Please select at least one folder.');
      return;
    }

    setIsSaving(true);
    try {
      let ok = false;
      if (mode === 'manage' && itemIds.length === 1) {
        ok = await setItemFolders(itemIds[0], selectedFolderIds);
      } else {
        const results = await Promise.all(
          selectedFolderIds.map((fId) => addItemsToFolder(fId, itemIds))
        );
        ok = results.every(Boolean);
      }

      if (ok) {
        showXeenapsToast(
          'success',
          mode === 'manage'
            ? 'Folder memberships updated.'
            : `Added ${itemIds.length} item(s) to selected folder(s).`
        );
        onSuccess?.();
        onClose();
      } else {
        showXeenapsToast('error', 'Failed to update folder assignments.');
      }
    } finally {
      setIsSaving(false);
    }
  };

  if (!isOpen || typeof document === 'undefined') return null;

  return createPortal(
    <div className={UI_TOKENS.modal.backdrop} style={{ zIndex: 1100 }} onClick={onClose}>
      <div
        data-tour="library-conn-folder-modal"
        className={`${UI_TOKENS.modal.container} max-w-md`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className={UI_TOKENS.modal.header}>
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-2 rounded-xl bg-sky-50 text-primary shrink-0">
              <FolderPlus className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-lg font-bold text-primary">
                {mode === 'manage' ? 'Manage Folders' : 'Add to Folder'}
              </h3>
              <p className="text-xs text-slate-500 font-medium truncate">
                {itemTitle || `${itemIds.length} collection(s) selected`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className={UI_TOKENS.button.icon}
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className={UI_TOKENS.modal.body}>
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search folders..."
              className="w-full min-h-11 pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-base text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-0 focus:bg-white focus:border-primary transition-colors"
            />
          </div>

          {isCreating ? (
            <form onSubmit={handleQuickCreate} className="flex flex-wrap sm:flex-nowrap items-center gap-2">
              <input
                type="text"
                value={newFolderName}
                onChange={(e) => setNewFolderName(e.target.value)}
                placeholder="Folder name (e.g. Course Materials A)"
                className={`${UI_TOKENS.input.base} flex-1 min-w-0`}
                autoFocus
              />
              <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 w-full sm:w-auto sm:justify-end shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setIsCreating(false);
                    setNewFolderName('');
                  }}
                  className={UI_TOKENS.button.ghost}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isCreatingSubmit || !newFolderName.trim()}
                  className={UI_TOKENS.button.primary}
                >
                  {isCreatingSubmit ? '...' : 'Create'}
                </button>
              </div>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => setIsCreating(true)}
              className="w-full min-h-11 flex items-center gap-2 px-3.5 py-2.5 rounded-xl border border-dashed border-slate-300 text-sm font-semibold text-primary hover:bg-slate-50 active:scale-95 transition-all cursor-pointer"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span>New Folder</span>
            </button>
          )}

          <div className="max-h-64 overflow-y-auto custom-scrollbar divide-y divide-slate-100 border border-slate-100 rounded-2xl">
            {isLoading ? (
              <div className="p-6 text-center text-xs text-slate-400 font-medium">
                Loading folders...
              </div>
            ) : folderEntries.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400 font-medium">
                No folders found. Create one above.
              </div>
            ) : (
              <>
                {folderEntries.map(({ folder, depth }) => {
                  const checked = selectedFolderIds.includes(folder.id);
                  const isChild = depth > 0;
                  return (
                    <button
                      key={folder.id}
                      type="button"
                      onClick={() => toggleFolder(folder.id)}
                      className={`w-full min-h-11 flex items-center justify-between gap-3 pr-4 py-3 text-left transition-colors cursor-pointer ${getDepthIndentClass(depth)} ${
                        checked ? 'bg-sky-50/60' : 'bg-white hover:bg-slate-50'
                      }`}
                    >
                      <div
                        className={`flex items-center gap-2.5 min-w-0 flex-1 ${
                          isChild ? 'border-l-2 border-slate-200 pl-2.5' : ''
                        }`}
                      >
                        {isChild && (
                          <CornerDownRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        )}
                        <Folder
                          className="w-4 h-4 shrink-0"
                          style={{ color: folder.color || '#004A74' }}
                          fill={checked ? (folder.color || '#004A74') : 'none'}
                        />
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-primary truncate">
                            {folder.name}
                          </p>
                          <p className="text-xs text-slate-400 tabular-nums">
                            {folder.itemCount || 0} item(s)
                          </p>
                        </div>
                      </div>
                      <span
                        className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                          checked
                            ? 'bg-primary border-primary text-white'
                            : 'bg-white border-slate-300'
                        }`}
                      >
                        {checked && <Check className="w-3.5 h-3.5" strokeWidth={3} />}
                      </span>
                    </button>
                  );
                })}
                {hasMore && (
                  <div className="p-2.5 bg-slate-50/70 text-center">
                    <button
                      type="button"
                      disabled={isLoadingMore}
                      onClick={() => void loadFolderPage(page + 1, true)}
                      className="min-h-11 px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-sm font-semibold text-primary transition-colors disabled:opacity-50 cursor-pointer"
                    >
                      {isLoadingMore ? 'Loading more...' : 'Load More Folders'}
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        </div>

        <div className="px-4 py-3.5 sm:px-6 sm:py-4 border-t border-slate-100 bg-slate-50/50 grid grid-cols-2 sm:flex sm:items-center sm:justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className={UI_TOKENS.button.outline}
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={isSaving || isLoading}
            className={UI_TOKENS.button.primary}
          >
            {isSaving ? 'Saving...' : mode === 'manage' ? 'Save Folders' : 'Add to Folder'}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};

export default AddToFolderModal;
