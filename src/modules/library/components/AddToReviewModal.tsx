import React, { useState, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
// @ts-ignore
import { useNavigate } from 'react-router-dom';
import {
  BookOpenCheck,
  Plus,
  Search,
  X,
  ArrowUpRight,
  AlertCircle,
} from 'lucide-react';
import { LibraryItem, ReviewProject, ReviewProjectType } from '@logic/types';
import {
  addLibraryItemsToReview,
  listReviewProjects,
  saveReviewProject,
} from '@logic/services/ReviewService';
import { getReviewPdfEligibility } from '@logic/utils/reviewEligibilityUtils';
import { showXeenapsToast } from '@logic/utils/toastUtils';
import { FormDropdown } from '@ui/components/common/FormComponents';
import { DEMO_REVIEW_PROJECTS, isDemoLibraryId } from '../libraryDemoFixtures';

interface AddToReviewModalProps {
  isOpen: boolean;
  item: LibraryItem;
  onClose: () => void;
  onSuccess?: () => void;
}

const REVIEW_TYPE_OPTIONS = [
  { value: 'Systematic', label: 'Systematic Review' },
  { value: 'Scoping', label: 'Scoping Review' },
  { value: 'Narrative', label: 'Narrative Review' },
];

const AddToReviewModal: React.FC<AddToReviewModalProps> = ({
  isOpen,
  item,
  onClose,
  onSuccess,
}) => {
  const navigate = useNavigate();
  const [projects, setProjects] = useState<ReviewProject[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [submittingProjectId, setSubmittingProjectId] = useState<string | null>(null);
  const [addedProject, setAddedProject] = useState<ReviewProject | null>(null);

  const [isCreating, setIsCreating] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newQuestion, setNewQuestion] = useState('');
  const [newType, setNewType] = useState<ReviewProjectType>('Systematic');
  const [isCreatingSubmit, setIsCreatingSubmit] = useState(false);

  const isDemoMode = isDemoLibraryId(item?.id);
  const eligibility = getReviewPdfEligibility(item);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchQuery.trim());
    }, 220);
    return () => window.clearTimeout(timer);
  }, [searchQuery]);

  const loadProjects = useCallback(
    async (targetPage: number, append: boolean) => {
      if (isDemoMode) {
        const q = debouncedSearch.toLowerCase();
        const filtered = DEMO_REVIEW_PROJECTS.filter(
          (p) =>
            !q ||
            p.title.toLowerCase().includes(q) ||
            p.reviewType.toLowerCase().includes(q)
        );
        setProjects(filtered);
        setHasMore(false);
        setPage(1);
        setIsLoading(false);
        setIsLoadingMore(false);
        return;
      }

      if (append) setIsLoadingMore(true);
      else setIsLoading(true);

      try {
        const res = await listReviewProjects(targetPage, 25, debouncedSearch);
        setProjects((prev) => {
          if (!append) return res.items;
          const seen = new Set(prev.map((p) => p.id));
          const merged = [...prev];
          for (const p of res.items) {
            if (!seen.has(p.id)) merged.push(p);
          }
          return merged;
        });
        setHasMore(targetPage * 25 < res.totalCount);
        setPage(targetPage);
      } finally {
        setIsLoading(false);
        setIsLoadingMore(false);
      }
    },
    [debouncedSearch, isDemoMode]
  );

  useEffect(() => {
    if (!isOpen) {
      setSearchQuery('');
      setDebouncedSearch('');
      setIsCreating(false);
      setNewTitle('');
      setNewQuestion('');
      setNewType('Systematic');
      setAddedProject(null);
      return;
    }
    void loadProjects(1, false);
  }, [isOpen, loadProjects]);

  const handleAssignToProject = async (project: ReviewProject) => {
    if (isDemoMode) return;
    if (!eligibility) {
      showXeenapsToast(
        'warning',
        'Only Uploaded PDFs and Google Drive PDF links with extracted text can be added.'
      );
      return;
    }
    setSubmittingProjectId(project.id);
    try {
      const res = await addLibraryItemsToReview(project.id, [item], 'Undecided');
      if (res.added > 0) {
        showXeenapsToast('success', `Added to "${project.title}" for screening.`);
        setAddedProject(project);
        onSuccess?.();
      } else if (res.skippedDuplicates > 0) {
        showXeenapsToast('info', `This source is already inside "${project.title}".`);
        setAddedProject(project);
      } else {
        showXeenapsToast(
          'warning',
          'Item was not added because it does not meet PDF full-text eligibility.'
        );
      }
    } finally {
      setSubmittingProjectId(null);
    }
  };

  const handleCreateAndAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isDemoMode || !newTitle.trim() || !eligibility) return;
    setIsCreatingSubmit(true);
    try {
      const nowIso = new Date().toISOString();
      const newProject: ReviewProject = {
        id: crypto.randomUUID(),
        title: newTitle.trim(),
        label: newType,
        reviewType: newType,
        centralQuestion: newQuestion.trim(),
        topic: item.topic || '',
        inclusionCriteria: '',
        exclusionCriteria: '',
        includeKeywords: [],
        excludeKeywords: [],
        citationStyle: 'APA 7th Edition',
        status: 'Screening',
        isFavorite: false,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      const ok = await saveReviewProject(newProject);

      if (!ok) {
        showXeenapsToast('error', 'Failed to create review project.');
        return;
      }

      const res = await addLibraryItemsToReview(newProject.id, [item], 'Undecided');
      if (res.added > 0) {
        showXeenapsToast('success', `Created "${newProject.title}" and added source.`);
        setProjects((prev) => [newProject, ...prev]);
        setAddedProject(newProject);
        setIsCreating(false);
        setNewTitle('');
        setNewQuestion('');
        onSuccess?.();
      }
    } finally {
      setIsCreatingSubmit(false);
    }
  };

  if (!isOpen || typeof document === 'undefined') return null;

  return createPortal(
    <div className="fixed inset-0 xeenaps-modal-overlay flex items-end sm:items-center justify-center p-2 sm:p-4 bg-slate-900/40 backdrop-blur-sm">
      <div
        data-tour="library-conn-review-modal"
        className="w-full max-w-lg bg-white rounded-2xl border border-slate-200 shadow-xl overflow-hidden flex flex-col max-h-modal"
      >
        <div className="px-4 sm:px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <BookOpenCheck className="w-5 h-5 text-primary shrink-0" />
            <h3 className="text-base font-bold text-primary tracking-tight truncate">
              Add to Literature Review
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-11 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 text-slate-600 hover:bg-slate-200 text-sm font-semibold transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4 shrink-0" />
            <span>Close</span>
          </button>
        </div>

        <div className="p-6 space-y-4 overflow-y-auto">
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
            <p className="text-xs font-semibold text-slate-500">Selected Library Source</p>
            <p className="text-sm font-bold text-primary mt-0.5 line-clamp-2">
              {item.title || 'Untitled Document'}
            </p>
            <div className="flex flex-wrap items-center gap-2 mt-2">
              {eligibility === 'upload_pdf' && (
                <span className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-semibold">
                  Eligible: Uploaded PDF (Full-Text Ready)
                </span>
              )}
              {eligibility === 'gdrive_pdf' && (
                <span className="px-2.5 py-1 rounded-lg bg-sky-50 text-primary border border-sky-200 text-xs font-semibold">
                  Eligible: Google Drive PDF (Full-Text Ready)
                </span>
              )}
              {!eligibility && (
                <div className="w-full flex items-start gap-2 p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-medium">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    Only Uploaded PDFs and public Google Drive PDF links with extracted text can be attached directly from Library to Literature Review. Abstract-only external citations can be imported via .ris / .bib / .csv inside the Review workspace.
                  </span>
                </div>
              )}
            </div>
          </div>

          {addedProject && (
            <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs font-semibold text-emerald-800">
                Source queued in "{addedProject.title}" (0 AI tokens used).
              </div>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  navigate(`/research/literature-review/${addedProject.id}`);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-primary text-white hover:bg-primary-dark text-xs font-bold transition-colors cursor-pointer"
              >
                <span>Open Review Workspace</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {eligibility && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="relative flex-1 min-w-0">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search existing review projects..."
                    className="w-full min-h-11 pl-10 pr-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50/80 text-base font-normal text-slate-800 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-primary"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setIsCreating((prev) => !prev)}
                  className="min-h-11 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 text-primary hover:bg-slate-200 text-sm font-semibold transition-colors cursor-pointer shrink-0"
                >
                  <Plus className="w-4 h-4 shrink-0" />
                  <span>{isCreating ? 'Cancel New' : 'New Project'}</span>
                </button>
              </div>

              {isCreating && (
                <form
                  onSubmit={handleCreateAndAdd}
                  className="p-4 rounded-xl bg-slate-50/80 border border-slate-200 space-y-3"
                >
                  <div className="space-y-1">
                    <label className="block text-sm font-semibold text-primary">
                      Project Title <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={newTitle}
                      onChange={(e) => setNewTitle(e.target.value)}
                      placeholder="e.g., AI Feedback in Higher Education"
                      className="w-full min-h-11 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-base font-normal text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-primary"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-sm font-semibold text-primary">Review Type</label>
                    <FormDropdown
                      value={newType}
                      onChange={(val) => setNewType((val as ReviewProjectType) || 'Systematic')}
                      options={REVIEW_TYPE_OPTIONS}
                      allowCustom={false}
                      isMulti={false}
                      placeholder="Select review type"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-sm font-semibold text-primary">
                      Central Research Question
                    </label>
                    <input
                      type="text"
                      value={newQuestion}
                      onChange={(e) => setNewQuestion(e.target.value)}
                      placeholder="Optional focal review question"
                      className="w-full min-h-11 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-base font-normal text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-primary"
                    />
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={isCreatingSubmit || !newTitle.trim()}
                      className="min-h-11 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary text-white hover:bg-primary-dark disabled:opacity-50 text-sm font-bold transition-colors cursor-pointer"
                    >
                      <span>{isCreatingSubmit ? 'Creating Project...' : 'Create & Add Source'}</span>
                    </button>
                  </div>
                </form>
              )}

              <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                {isLoading ? (
                  <div className="py-8 text-center text-xs font-medium text-slate-500">
                    Loading review projects...
                  </div>
                ) : projects.length === 0 ? (
                  <div className="py-8 text-center text-xs font-medium text-slate-500">
                    No review projects found. Create a new project above to begin.
                  </div>
                ) : (
                  projects.map((project) => {
                    const isBusy = submittingProjectId === project.id;
                    return (
                      <div
                        key={project.id}
                        className="p-3.5 rounded-xl border border-slate-200 bg-white hover:border-primary/40 flex items-center justify-between gap-3 transition-colors"
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-primary truncate">
                            {project.title}
                          </div>
                          <div className="text-xs text-slate-500 mt-0.5 truncate">
                            {project.reviewType} Review · {project.status}
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleAssignToProject(project)}
                          className="shrink-0 min-h-10 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-primary text-white hover:bg-primary-dark disabled:opacity-50 text-sm font-semibold transition-colors cursor-pointer"
                        >
                          <span>{isBusy ? 'Adding...' : 'Add Source'}</span>
                        </button>
                      </div>
                    );
                  })
                )}

                {hasMore && !isLoading && (
                  <div className="pt-2 text-center">
                    <button
                      type="button"
                      disabled={isLoadingMore}
                      onClick={() => void loadProjects(page + 1, true)}
                      className="min-h-11 px-4 py-2 rounded-xl bg-slate-100 text-primary hover:bg-slate-200 text-sm font-semibold transition-colors cursor-pointer"
                    >
                      {isLoadingMore ? 'Loading More...' : 'Load More Projects'}
                    </button>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};

export default AddToReviewModal;
