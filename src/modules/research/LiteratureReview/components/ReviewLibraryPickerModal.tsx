import React, { useState, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { Folder, FileText, Search, X, Check } from 'lucide-react';
import { LibraryFolder, LibraryItem } from '@logic/types';
import { fetchLibraryPaginatedFromSupabase } from '@logic/services/LibrarySupabaseService';
import {
  fetchFolderItemIds,
  fetchLibraryFoldersPaginated,
} from '@logic/services/LibraryFolderService';
import { fetchLibraryItemsByIdsFromSupabase } from '@logic/services/ReviewSupabaseService';
import { getReviewPdfEligibility } from '@logic/utils/reviewEligibilityUtils';
import { showXeenapsToast } from '@logic/utils/toastUtils';
import { StandardButton } from '@ui/components/common/ButtonComponents';
import { FormInput } from '@ui/components/common/FormComponents';

interface ReviewLibraryPickerModalProps {
  isOpen: boolean;
  existingLibraryIds: Set<string>;
  onClose: () => void;
  onAddLibraryItems: (libraryItems: LibraryItem[], sourceLabel?: string) => void;
}

export const ReviewLibraryPickerModal: React.FC<ReviewLibraryPickerModalProps> = ({
  isOpen,
  existingLibraryIds,
  onClose,
  onAddLibraryItems,
}) => {
  const [activeMode, setActiveMode] = useState<'items' | 'folders'>('items');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');

  const [items, setItems] = useState<LibraryItem[]>([]);
  const [itemsPage, setItemsPage] = useState(1);
  const [itemsHasMore, setItemsHasMore] = useState(false);
  const [isLoadingItems, setIsLoadingItems] = useState(false);
  const [selectedMap, setSelectedMap] = useState<Map<string, LibraryItem>>(new Map());

  const [folders, setFolders] = useState<LibraryFolder[]>([]);
  const [foldersPage, setFoldersPage] = useState(1);
  const [foldersHasMore, setFoldersHasMore] = useState(false);
  const [isLoadingFolders, setIsLoadingFolders] = useState(false);
  const [importingFolderId, setImportingFolderId] = useState<string | null>(null);

  useEffect(() => {
    const t = window.setTimeout(() => {
      setDebouncedSearch(search.trim());
      setItemsPage(1);
      setFoldersPage(1);
    }, 220);
    return () => window.clearTimeout(t);
  }, [search]);

  const loadLibraryItems = useCallback(async () => {
    if (!isOpen || activeMode !== 'items') return;
    setIsLoadingItems(true);
    try {
      const res = await fetchLibraryPaginatedFromSupabase(
        itemsPage,
        25,
        debouncedSearch,
        'All',
        '',
        'createdAt',
        'desc'
      );
      setItems(res.items);
      setItemsHasMore(res.hasMore);
    } finally {
      setIsLoadingItems(false);
    }
  }, [isOpen, activeMode, itemsPage, debouncedSearch]);

  const loadFolders = useCallback(async () => {
    if (!isOpen || activeMode !== 'folders') return;
    setIsLoadingFolders(true);
    try {
      const res = await fetchLibraryFoldersPaginated({
        page: foldersPage,
        limit: 25,
        search: debouncedSearch,
        sortKey: 'updated_at',
        sortDir: 'desc',
      });
      setFolders(res.folders);
      setFoldersHasMore(res.hasMore);
    } finally {
      setIsLoadingFolders(false);
    }
  }, [isOpen, activeMode, foldersPage, debouncedSearch]);

  useEffect(() => {
    void loadLibraryItems();
  }, [loadLibraryItems]);

  useEffect(() => {
    void loadFolders();
  }, [loadFolders]);

  useEffect(() => {
    if (!isOpen) {
      setSearch('');
      setDebouncedSearch('');
      setSelectedMap(new Map());
      setItemsPage(1);
      setFoldersPage(1);
    }
  }, [isOpen]);

  const toggleItemSelection = (item: LibraryItem) => {
    if (!getReviewPdfEligibility(item) || existingLibraryIds.has(item.id)) return;
    setSelectedMap((prev) => {
      const next = new Map(prev);
      if (next.has(item.id)) next.delete(item.id);
      else next.set(item.id, item);
      return next;
    });
  };

  const handleAddSelected = () => {
    const list = Array.from(selectedMap.values());
    if (list.length === 0) return;
    onAddLibraryItems(list);
    setSelectedMap(new Map());
    onClose();
  };

  const handleImportFolder = async (folder: LibraryFolder) => {
    setImportingFolderId(folder.id);
    try {
      const ids = await fetchFolderItemIds(folder.id);
      if (ids.length === 0) {
        showXeenapsToast('info', 'This folder has no collection items.');
        return;
      }
      const libItems = await fetchLibraryItemsByIdsFromSupabase(ids);
      onAddLibraryItems(libItems, folder.name);
      onClose();
    } finally {
      setImportingFolderId(null);
    }
  };

  if (!isOpen || typeof document === 'undefined') return null;

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm">
      <div className="w-full max-w-3xl bg-white rounded-2xl border border-slate-200 shadow-xl overflow-hidden flex flex-col xeenaps-modal-fit">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <FileText className="w-4 h-4 text-primary shrink-0" />
            <h3 className="text-base font-bold text-primary tracking-tight truncate">
              Add Full-Text PDF Sources From Library
            </h3>
          </div>
          <StandardButton
            variant="secondary"
            size="compact"
            onClick={onClose}
            icon={<X className="w-4 h-4 shrink-0" />}
          >
            Close
          </StandardButton>
        </div>

        <div className="px-5 sm:px-6 pt-4 pb-3 border-b border-slate-100 space-y-3 bg-slate-50/50">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100">
              <button
                type="button"
                onClick={() => setActiveMode('items')}
                className={`min-h-10 px-3.5 py-2 rounded-lg text-sm font-semibold transition-colors cursor-pointer ${
                  activeMode === 'items'
                    ? 'bg-primary text-white'
                    : 'text-slate-600 hover:text-primary'
                }`}
              >
                Library Items
              </button>
              <button
                type="button"
                onClick={() => setActiveMode('folders')}
                className={`min-h-10 px-3.5 py-2 rounded-lg text-sm font-semibold transition-colors cursor-pointer ${
                  activeMode === 'folders'
                    ? 'bg-primary text-white'
                    : 'text-slate-600 hover:text-primary'
                }`}
              >
                Import From Folder
              </button>
            </div>

            <p className="text-xs font-normal text-slate-500">
              Eligible: Uploaded PDF &amp; Google Drive PDF links with extracted text
            </p>
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <FormInput
              type="text"
              surface="inset"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={
                activeMode === 'items'
                  ? 'Search library by title, abstract, or year...'
                  : 'Search library folders...'
              }
              className="pl-10"
            />
          </div>
        </div>

        <div className="p-5 sm:p-6 flex-1 min-h-0 overflow-y-auto space-y-2.5">
          {activeMode === 'items' ? (
            isLoadingItems ? (
              <div className="py-10 text-center text-sm text-slate-500">
                Loading library collections...
              </div>
            ) : items.length === 0 ? (
              <div className="py-10 text-center text-sm text-slate-500">
                No library items match your search.
              </div>
            ) : (
              items.map((item) => {
                const eligibility = getReviewPdfEligibility(item);
                const alreadyAdded = existingLibraryIds.has(item.id);
                const isSelected = selectedMap.has(item.id);
                const canSelect = Boolean(eligibility) && !alreadyAdded;

                return (
                  <div
                    key={item.id}
                    onClick={() => canSelect && toggleItemSelection(item)}
                    className={`p-3.5 rounded-xl border transition-colors flex items-start justify-between gap-3 ${
                      canSelect
                        ? isSelected
                          ? 'border-primary bg-sky-50/60 cursor-pointer'
                          : 'border-slate-200 bg-white hover:border-primary/40 cursor-pointer'
                        : 'border-slate-100 bg-slate-50 opacity-70'
                    }`}
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <div
                        className={`mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${
                          isSelected
                            ? 'bg-primary border-primary text-white'
                            : 'bg-white border-slate-300'
                        }`}
                      >
                        {isSelected && <Check className="w-3.5 h-3.5" />}
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-primary line-clamp-2">
                          {item.title || 'Untitled Document'}
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5 truncate">
                          {(item.authors || []).slice(0, 3).join(', ') || 'Unknown Author'} ·{' '}
                          <span className="font-mono font-normal tabular-nums">
                            {item.year || 'n.d.'}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="shrink-0 flex items-center gap-2 text-xs">
                      {alreadyAdded ? (
                        <span className="px-2.5 py-1 rounded-lg bg-slate-200 text-slate-700 font-medium">
                          In Review
                        </span>
                      ) : eligibility === 'upload_pdf' ? (
                        <span className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 font-medium">
                          Uploaded PDF
                        </span>
                      ) : eligibility === 'gdrive_pdf' ? (
                        <span className="px-2.5 py-1 rounded-lg bg-sky-50 text-primary border border-sky-200 font-medium">
                          GDrive PDF
                        </span>
                      ) : (
                        <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-500 border border-slate-200 font-normal">
                          Non-PDF / No Text
                        </span>
                      )}
                    </div>
                  </div>
                );
              })
            )
          ) : isLoadingFolders ? (
            <div className="py-10 text-center text-sm text-slate-500">
              Loading folders...
            </div>
          ) : folders.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-500">
              No folders found.
            </div>
          ) : (
            folders.map((folder) => {
              const busy = importingFolderId === folder.id;
              return (
                <div
                  key={folder.id}
                  className="p-3.5 rounded-xl border border-slate-200 bg-white flex flex-wrap sm:flex-nowrap items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <Folder className="w-5 h-5 text-primary shrink-0" />
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-primary truncate">{folder.name}</div>
                      <div className="text-xs text-slate-500 font-normal tabular-nums">
                        {folder.itemCount ?? 0} collection items
                      </div>
                    </div>
                  </div>
                  <StandardButton
                    variant="primary"
                    size="compact"
                    disabled={busy}
                    onClick={() => void handleImportFolder(folder)}
                    className="shrink-0"
                  >
                    {busy ? 'Importing...' : 'Import Eligible PDFs'}
                  </StandardButton>
                </div>
              );
            })
          )}
        </div>

        <div className="px-5 sm:px-6 py-4 border-t border-slate-100 bg-slate-50/50 flex flex-wrap items-center justify-between gap-3">
          {activeMode === 'items' ? (
            <>
              <div className="flex items-center gap-2">
                <StandardButton
                  variant="outline"
                  size="compact"
                  disabled={itemsPage <= 1}
                  onClick={() => setItemsPage((p) => Math.max(1, p - 1))}
                >
                  Prev
                </StandardButton>
                <span className="text-xs font-normal tabular-nums text-slate-600">
                  Page {itemsPage}
                </span>
                <StandardButton
                  variant="outline"
                  size="compact"
                  disabled={!itemsHasMore}
                  onClick={() => setItemsPage((p) => p + 1)}
                >
                  Next
                </StandardButton>
              </div>
              <StandardButton
                variant="primary"
                size="md"
                disabled={selectedMap.size === 0}
                onClick={handleAddSelected}
              >
                {`Add Selected (${selectedMap.size}) to Screening`}
              </StandardButton>
            </>
          ) : (
            <div className="flex items-center gap-2">
              <StandardButton
                variant="outline"
                size="compact"
                disabled={foldersPage <= 1}
                onClick={() => setFoldersPage((p) => Math.max(1, p - 1))}
              >
                Prev
              </StandardButton>
              <span className="text-xs font-normal tabular-nums text-slate-600">
                Page {foldersPage}
              </span>
              <StandardButton
                variant="outline"
                size="compact"
                disabled={!foldersHasMore}
                onClick={() => setFoldersPage((p) => p + 1)}
              >
                Next
              </StandardButton>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};

export default ReviewLibraryPickerModal;
