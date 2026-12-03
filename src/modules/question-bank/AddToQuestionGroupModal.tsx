import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  CheckIcon,
  MagnifyingGlassIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline';
import { QuestionFolder } from '@logic/types';
import {
  fetchQuestionFoldersPaginated,
  createQuestionFolder,
  addQuestionsToGroup,
} from '@logic/services/QuestionFolderService';
import { showXeenapsToast } from '@logic/utils/toastUtils';

interface AddToQuestionGroupModalProps {
  isOpen: boolean;
  questionIds: string[];
  onClose: () => void;
  onSuccess?: () => void;
}

const getGroupColorBgClass = (color?: string): string => {
  switch (color) {
    case '#0284C7':
      return 'bg-sky-600';
    case '#059669':
      return 'bg-emerald-600';
    case '#D97706':
      return 'bg-amber-600';
    case '#7C3AED':
      return 'bg-violet-600';
    case '#475569':
      return 'bg-slate-600';
    default:
      return 'bg-primary';
  }
};

export const AddToQuestionGroupModal: React.FC<AddToQuestionGroupModalProps> = ({
  isOpen,
  questionIds,
  onClose,
  onSuccess,
}) => {
  const [groups, setGroups] = useState<QuestionFolder[]>([]);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [selectedGroupIds, setSelectedGroupIds] = useState<string[]>([]);
  const [isSaving, setIsSaving] = useState(false);

  const [newGroupName, setNewGroupName] = useState('');
  const [isCreatingGroup, setIsCreatingGroup] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setSelectedGroupIds([]);
    setPage(1);
    setIsLoading(true);
    fetchQuestionFoldersPaginated({ search, page: 1, limit: 25 })
      .then((res) => {
        setGroups(res.folders);
        setHasMore(res.hasMore);
      })
      .finally(() => setIsLoading(false));
  }, [isOpen, search]);

  if (!isOpen || typeof document === 'undefined') return null;

  const handleLoadMoreGroups = async () => {
    if (isLoadingMore || !hasMore) return;
    const nextPage = page + 1;
    setIsLoadingMore(true);
    try {
      const res = await fetchQuestionFoldersPaginated({ search, page: nextPage, limit: 25 });
      setGroups((prev) => [...prev, ...res.folders]);
      setHasMore(res.hasMore);
      setPage(nextPage);
    } finally {
      setIsLoadingMore(false);
    }
  };

  const toggleGroup = (id: string) => {
    setSelectedGroupIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleQuickCreateGroup = async () => {
    const trimmed = newGroupName.trim();
    if (!trimmed || isCreatingGroup) return;
    setIsCreatingGroup(true);
    try {
      const created = await createQuestionFolder({ name: trimmed });
      if (created) {
        setGroups((prev) => [created, ...prev]);
        setSelectedGroupIds((prev) => [...prev, created.id]);
        setNewGroupName('');
        showXeenapsToast('success', `Group "${created.name}" created.`);
      }
    } finally {
      setIsCreatingGroup(false);
    }
  };

  const handleConfirm = async () => {
    if (selectedGroupIds.length === 0 || questionIds.length === 0 || isSaving) return;
    setIsSaving(true);
    try {
      let okAll = true;
      for (const groupId of selectedGroupIds) {
        const ok = await addQuestionsToGroup(groupId, questionIds);
        if (!ok) okAll = false;
      }
      if (okAll) {
        showXeenapsToast(
          'success',
          `Added ${questionIds.length} question(s) to ${selectedGroupIds.length} group(s).`
        );
        onSuccess?.();
        onClose();
      } else {
        showXeenapsToast('warning', 'Some group assignments could not be completed.');
      }
    } finally {
      setIsSaving(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 xeenaps-modal-overlay bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-white w-full max-w-md rounded-2xl border border-slate-200 shadow-xl flex flex-col max-h-modal overflow-hidden"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
      >
        <div className="px-5 md:px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
          <div>
            <h3 className="text-base font-bold text-primary tracking-tight">
              Add to Question Group
            </h3>
            <p className="text-xs text-slate-500 font-medium mt-0.5 tabular-nums">
              {questionIds.length} question{questionIds.length === 1 ? '' : 's'} selected
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-11 min-w-11 flex items-center justify-center p-2 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
            aria-label="Close"
          >
            <XMarkIcon className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto p-5 md:p-6 space-y-4">
          {/* Search existing groups */}
          <div className="relative">
            <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
              <MagnifyingGlassIcon className="w-4 h-4" />
            </div>
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search question groups..."
              className="w-full min-h-11 pl-10 pr-3.5 py-2.5 bg-slate-50/80 border border-slate-200 rounded-xl text-base font-normal text-slate-800 placeholder-slate-400 focus:outline-none focus:bg-white focus:border-primary focus:ring-2 focus:ring-primary/10 transition-colors"
            />
          </div>

          {/* Quick create inline */}
          <div className="flex flex-col sm:flex-row sm:items-center gap-2">
            <input
              type="text"
              value={newGroupName}
              onChange={(e) => setNewGroupName(e.target.value)}
              placeholder="Or create a new group..."
              className="w-full min-h-11 px-3.5 py-2.5 bg-slate-50/80 border border-slate-200 rounded-xl text-base font-normal text-slate-800 placeholder-slate-400 focus:outline-none focus:bg-white focus:border-primary focus:ring-2 focus:ring-primary/10 transition-colors"
            />
            <button
              type="button"
              onClick={handleQuickCreateGroup}
              disabled={!newGroupName.trim() || isCreatingGroup}
              className="w-full sm:w-auto min-h-11 px-4 py-2.5 bg-white border border-slate-200 hover:border-primary text-primary rounded-xl font-semibold text-sm transition-colors cursor-pointer disabled:opacity-50 shrink-0"
            >
              {isCreatingGroup ? 'Adding...' : 'Add'}
            </button>
          </div>

          {/* Group List */}
          <div className="max-h-64 overflow-y-auto space-y-2 pr-1">
            {isLoading ? (
              <div className="py-8 text-center text-sm text-slate-500">Loading groups...</div>
            ) : groups.length === 0 ? (
              <div className="py-8 text-center text-sm text-slate-500">
                No question groups found. Create one above to organize exams.
              </div>
            ) : (
              <>
                {groups.map((grp) => {
                  const isSelected = selectedGroupIds.includes(grp.id);
                  return (
                    <button
                      key={grp.id}
                      type="button"
                      onClick={() => toggleGroup(grp.id)}
                      className={`w-full min-h-11 flex items-center justify-between gap-3 p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                        isSelected
                          ? 'border-primary bg-sky-50/70'
                          : 'border-slate-200 bg-white hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`w-2.5 h-2.5 rounded-full shrink-0 ${getGroupColorBgClass(grp.color)}`}
                        />
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-primary truncate">
                            {grp.name}
                          </div>
                          <div className="text-xs text-slate-500 tabular-nums">
                            {grp.questionCount || 0} questions
                          </div>
                        </div>
                      </div>
                      <div
                        className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                          isSelected
                            ? 'bg-primary border-primary text-white'
                            : 'border-slate-300 bg-white'
                        }`}
                      >
                        {isSelected && <CheckIcon className="w-3.5 h-3.5 stroke-2" />}
                      </div>
                    </button>
                  );
                })}
                {hasMore && (
                  <div className="pt-1 text-center">
                    <button
                      type="button"
                      onClick={() => void handleLoadMoreGroups()}
                      disabled={isLoadingMore}
                      className="min-h-11 px-4 py-2 bg-white border border-slate-200 hover:border-primary text-primary rounded-xl text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50"
                    >
                      {isLoadingMore ? 'Loading...' : 'Load More'}
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        </div>

        <div className="px-5 md:px-6 py-3.5 border-t border-slate-200 bg-slate-50/70 grid grid-cols-2 sm:flex sm:items-center sm:justify-end gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="min-h-11 px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-xl font-semibold text-sm transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={selectedGroupIds.length === 0 || isSaving}
            className="min-h-11 px-5 py-2 bg-primary hover:bg-primary-dark text-white rounded-xl font-bold text-sm shadow-sm transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
          >
            {isSaving ? 'Assigning...' : 'Assign to Group'}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};

export default AddToQuestionGroupModal;
