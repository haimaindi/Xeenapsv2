import React, { useState, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { Check, FolderPlus, Search, X } from 'lucide-react';
import { LibraryItem } from '@logic/types';
import { fetchLibraryPaginatedFromSupabase } from '@logic/services/LibrarySupabaseService';
import { addItemsToFolder } from '@logic/services/LibraryFolderService';
import { UI_TOKENS } from '@ui/styles/tokens';
import { showXeenapsToast } from '@logic/utils/toastUtils';
import { DEMO_LIBRARY_ITEMS } from '../useLibraryTourDemo';

interface FolderLibraryPickerModalProps {
  isOpen: boolean;
  folderId: string;
  folderName: string;
  existingMemberIds: string[];
  demoMode?: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

const FolderLibraryPickerModal: React.FC<FolderLibraryPickerModalProps> = ({
  isOpen,
  folderId,
  folderName,
  existingMemberIds,
  demoMode = false,
  onClose,
  onSuccess,
}) => {
  const [search, setSearch] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<LibraryItem[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const loadCandidates = useCallback(async () => {
    if (!isOpen) return;
    if (demoMode) {
      const q = appliedSearch.trim().toLowerCase();
      const filtered = DEMO_LIBRARY_ITEMS.filter((item) => {
        if (existingMemberIds.includes(item.id)) return false;
        if (!q) return true;
        return [item.title, item.topic, ...(item.authors || [])].join(' ').toLowerCase().includes(q);
      });
      setItems(filtered.length > 0 ? filtered : DEMO_LIBRARY_ITEMS.slice(4));
      setHasMore(false);
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    try {
      const res = await fetchLibraryPaginatedFromSupabase(
        page,
        20,
        appliedSearch,
        'All',
        '',
        'createdAt',
        'desc',
        undefined,
        existingMemberIds
      );
      setItems(res.items);
      setHasMore(res.hasMore);
    } finally {
      setIsLoading(false);
    }
  }, [isOpen, demoMode, page, appliedSearch, existingMemberIds]);

  useEffect(() => {
    if (!isOpen) {
      setSelectedIds([]);
      setSearch('');
      setAppliedSearch('');
      setPage(1);
      return;
    }
    void loadCandidates();
  }, [isOpen, loadCandidates]);

  const toggleItem = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((itemId) => itemId !== id) : [...prev, id]
    );
  };

  const handleConfirmAdd = async () => {
    if (selectedIds.length === 0 || isSubmitting) return;
    if (demoMode) {
      showXeenapsToast('info', 'Demo preview: Selected collections are not modified during the tour.');
      onClose();
      return;
    }
    setIsSubmitting(true);
    try {
      const ok = await addItemsToFolder(folderId, selectedIds);
      if (ok) {
        showXeenapsToast(
          'success',
          `Added ${selectedIds.length} collection(s) to "${folderName}".`
        );
        onSuccess();
        onClose();
      } else {
        showXeenapsToast('error', 'Failed to add collections to folder.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!isOpen || typeof document === 'undefined') return null;

  return createPortal(
    <div className={UI_TOKENS.modal.backdrop} style={{ zIndex: 1100 }} onClick={onClose}>
      <div
        data-tour="folders-picker-modal"
        className={`${UI_TOKENS.modal.container} max-w-2xl`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className={UI_TOKENS.modal.header}>
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-2 rounded-xl bg-sky-50 text-primary shrink-0">
              <FolderPlus className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-lg font-bold text-primary">Add Collections to Folder</h3>
              <p className="text-xs text-slate-500 font-medium truncate">
                Target folder: {folderName}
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
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    setPage(1);
                    setAppliedSearch(search);
                  }
                }}
                placeholder="Search title, author, topic, or keyword..."
                className={UI_TOKENS.input.search}
              />
            </div>
            <button
              type="button"
              onClick={() => {
                setPage(1);
                setAppliedSearch(search);
              }}
              className={UI_TOKENS.button.outline}
            >
              Search
            </button>
          </div>

          <div className="max-h-80 overflow-y-auto custom-scrollbar divide-y divide-slate-100 border border-slate-100 rounded-2xl">
            {isLoading ? (
              <div className="p-8 text-center text-xs text-slate-400 font-medium">
                Searching library...
              </div>
            ) : items.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-400 font-medium">
                No available library collections found.
              </div>
            ) : (
              items.map((item) => {
                const checked = selectedIds.includes(item.id);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => toggleItem(item.id)}
                    className={`w-full min-h-11 flex items-start justify-between gap-3 px-3.5 sm:px-4 py-3 text-left transition-colors cursor-pointer ${
                      checked ? 'bg-sky-50/70' : 'bg-white hover:bg-slate-50'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-base font-bold text-primary line-clamp-2">{item.title}</p>
                      <p className="text-xs text-slate-500 mt-0.5 truncate">
                        {[
                          item.authors?.join(', '),
                          item.year,
                          item.topic || item.category,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    </div>
                    <span
                      className={`mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                        checked
                          ? 'bg-primary border-primary text-white'
                          : 'bg-white border-slate-300'
                      }`}
                    >
                      {checked && <Check className="w-3.5 h-3.5" strokeWidth={3} />}
                    </span>
                  </button>
                );
              })
            )}
          </div>

          {(page > 1 || hasMore) && (
            <div className="flex items-center justify-between text-xs text-slate-500 pt-1">
              <span>Page {page}</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className={UI_TOKENS.button.outline}
                >
                  Prev
                </button>
                <button
                  type="button"
                  disabled={!hasMore}
                  onClick={() => setPage((p) => p + 1)}
                  className={UI_TOKENS.button.outline}
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="px-4 py-3.5 sm:px-6 sm:py-4 border-t border-slate-100 bg-slate-50/50 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
          <span className="text-sm font-semibold text-slate-500">
            {selectedIds.length} selected
          </span>
          <div className="grid grid-cols-2 sm:flex sm:items-center gap-2.5">
            <button type="button" onClick={onClose} className={UI_TOKENS.button.outline}>
              Cancel
            </button>
            <button
              type="button"
              disabled={selectedIds.length === 0 || isSubmitting}
              onClick={handleConfirmAdd}
              className={UI_TOKENS.button.primary}
            >
              {isSubmitting ? 'Adding...' : 'Add Selected'}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};

export default FolderLibraryPickerModal;
