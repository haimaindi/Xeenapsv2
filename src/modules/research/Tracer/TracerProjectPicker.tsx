import React, { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  LibraryItem,
  TracerProject,
  TracerReference,
  TracerStatus,
} from '@logic/types';
import {
  createSafeResearchId,
  deleteProjectReference,
  fetchReferenceProjectsForCollection,
  fetchTracerProjectsPaginatedLookahead,
  saveProjectReference,
  saveTracerProject,
} from '@logic/services/TracerService';
import { showXeenapsToast } from '@logic/utils';
import { getLocalDateIso, getResearchStatusClass } from './utils/researchHelpers';
import { DEMO_TRACER_PROJECTS, isDemoLibraryId } from '@modules/library/libraryDemoFixtures';

interface TracerProjectPickerProps {
  isOpen?: boolean;
  item: LibraryItem;
  onClose?: () => void;
}

const PAGE_LIMIT = 25;

export const TracerProjectPicker: React.FC<TracerProjectPickerProps> = ({
  isOpen = true,
  item,
  onClose,
}) => {
  const isDemoMode = isDemoLibraryId(item?.id);

  const handleClose = useCallback(() => {
    if (onClose) onClose();
  }, [onClose]);

  const [projects, setProjects] = useState<TracerProject[]>([]);
  const [selectedMap, setSelectedMap] = useState<Record<string, boolean>>({});
  const [initialRefByProjectId, setInitialRefByProjectId] = useState<
    Record<string, TracerReference>
  >({});

  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const [isCreating, setIsCreating] = useState(false);
  const [newLabel, setNewLabel] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const [isCreatingSubmit, setIsCreatingSubmit] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      setSearchQuery('');
      setDebouncedSearch('');
      setIsCreating(false);
      setNewLabel('');
      setNewTitle('');
      return;
    }
  }, [isOpen, item.id]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, handleClose]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchQuery.trim());
    }, 220);
    return () => window.clearTimeout(timer);
  }, [searchQuery]);

  // Load existing references for this LibraryItem once when modal opens
  useEffect(() => {
    if (!isOpen || !item?.id) return;
    if (isDemoMode) {
      setInitialRefByProjectId({});
      setSelectedMap({ 'demo-tracer-1': true });
      return;
    }
    let cancelled = false;
    void fetchReferenceProjectsForCollection(item.id).then((refs) => {
      if (cancelled) return;
      const refMap: Record<string, TracerReference> = {};
      const boolMap: Record<string, boolean> = {};
      for (const ref of refs) {
        if (ref.projectId) {
          refMap[ref.projectId] = ref;
          boolMap[ref.projectId] = true;
        }
      }
      setInitialRefByProjectId(refMap);
      setSelectedMap(boolMap);
    });
    return () => {
      cancelled = true;
    };
  }, [isOpen, item?.id, isDemoMode]);

  const loadProjectsPage = useCallback(
    async (targetPage: number, append: boolean) => {
      if (isDemoMode) {
        const q = debouncedSearch.toLowerCase();
        const filtered = DEMO_TRACER_PROJECTS.filter(
          (p) =>
            !q ||
            (p.title || '').toLowerCase().includes(q) ||
            (p.label || '').toLowerCase().includes(q)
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
        const res = await fetchTracerProjectsPaginatedLookahead(
          targetPage,
          PAGE_LIMIT,
          debouncedSearch
        );
        const incoming = res.items || [];
        setProjects((prev) => {
          if (!append) return incoming;
          const seen = new Set(prev.map((p) => p.id));
          const merged = [...prev];
          for (const p of incoming) {
            if (!seen.has(p.id)) merged.push(p);
          }
          return merged;
        });
        setHasMore(Boolean(res.hasMore));
        setPage(targetPage);
      } finally {
        setIsLoading(false);
        setIsLoadingMore(false);
      }
    },
    [debouncedSearch, isDemoMode]
  );

  useEffect(() => {
    if (!isOpen) return;
    void loadProjectsPage(1, false);
  }, [isOpen, debouncedSearch, loadProjectsPage]);

  const toggleProject = (projectId: string) => {
    setSelectedMap((prev) => ({
      ...prev,
      [projectId]: !prev[projectId],
    }));
  };

  const handleQuickCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isDemoMode) return;
    const labelClean = newLabel.trim();
    const titleClean = newTitle.trim();
    if ((!labelClean && !titleClean) || isCreatingSubmit) return;

    setIsCreatingSubmit(true);
    try {
      const nowIso = new Date().toISOString();
      const created: TracerProject = {
        id: createSafeResearchId(),
        label: labelClean || titleClean,
        title: titleClean || labelClean,
        authors: [],
        startDate: getLocalDateIso(new Date()),
        estEndDate: '',
        progress: 0,
        status: TracerStatus.IN_PROGRESS,
        category: 'Research',
        topic: '',
        problemStatement: '',
        researchGap: '',
        researchQuestion: '',
        methodology: '',
        population: '',
        keywords: [],
        linkedPublicationIds: [],
        externalPublications: [],
        vault_items: [],
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      const ok = await saveTracerProject(created);
      if (!ok) {
        showXeenapsToast('error', 'Failed to create research project.');
        return;
      }

      setProjects((prev) => [created, ...prev]);
      setSelectedMap((prev) => ({ ...prev, [created.id]: true }));
      setNewLabel('');
      setNewTitle('');
      setIsCreating(false);
      showXeenapsToast('success', 'Research project created.');
    } finally {
      setIsCreatingSubmit(false);
    }
  };

  const handleSave = async () => {
    if (isDemoMode) {
      handleClose();
      return;
    }
    if (isSaving || !item?.id) return;

    const allProjectIds = new Set<string>([
      ...Object.keys(initialRefByProjectId),
      ...Object.keys(selectedMap),
    ]);

    const toCreate: string[] = [];
    const toDelete: TracerReference[] = [];

    for (const projectId of allProjectIds) {
      const wasLinked = Boolean(initialRefByProjectId[projectId]);
      const wantLinked = Boolean(selectedMap[projectId]);
      if (!wasLinked && wantLinked) {
        toCreate.push(projectId);
      } else if (wasLinked && !wantLinked) {
        toDelete.push(initialRefByProjectId[projectId]);
      }
    }

    if (toCreate.length === 0 && toDelete.length === 0) {
      handleClose();
      return;
    }

    setIsSaving(true);
    try {
      const nowIso = new Date().toISOString();
      const createResults = await Promise.all(
        toCreate.map((projectId) =>
          saveProjectReference({
            id: createSafeResearchId(),
            projectId,
            collectionId: item.id,
            contentJsonId: '',
            storageNodeUrl: '',
            quotes: [],
            note: '',
            createdAt: nowIso,
            updatedAt: nowIso,
          })
        )
      );

      const deleteResults = await Promise.all(
        toDelete.map((ref) => deleteProjectReference(ref.id))
      );

      if ([...createResults, ...deleteResults].every(Boolean)) {
        showXeenapsToast('success', 'Research references updated.');
        handleClose();
      } else {
        showXeenapsToast('error', 'Failed to update one or more research references.');
      }
    } finally {
      setIsSaving(false);
    }
  };

  if (!isOpen || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={handleClose}
    >
      <div
        data-tour="library-conn-tracer-modal"
        className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden flex flex-col xeenaps-modal-fit"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-primary">
              Attach to Research Project
            </h3>
            <p className="text-xs text-slate-500 truncate">
              {item.title || 'Untitled Collection'}
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition-colors cursor-pointer shrink-0"
          >
            Close
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4 overflow-y-auto flex-1 min-h-0">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search research projects..."
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-base md:text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:bg-white focus:border-primary transition-colors"
          />

          {isCreating ? (
            <form
              onSubmit={(e) => void handleQuickCreate(e)}
              className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2"
            >
              <input
                type="text"
                value={newLabel}
                onChange={(e) => setNewLabel(e.target.value)}
                placeholder="Project label (e.g. Thesis Ch. 2)"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-base md:text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:border-primary"
                autoFocus
              />
              <input
                type="text"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="Full research title (optional)"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-base md:text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:border-primary"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setIsCreating(false);
                    setNewLabel('');
                    setNewTitle('');
                  }}
                  className="px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-slate-600 text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isCreatingSubmit || (!newLabel.trim() && !newTitle.trim())}
                  className="px-3.5 py-1.5 rounded-xl bg-primary hover:bg-primary-dark text-white text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
                >
                  {isCreatingSubmit ? 'Creating...' : 'Create'}
                </button>
              </div>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => setIsCreating(true)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-dashed border-slate-300 text-xs font-semibold text-primary hover:bg-slate-50 transition-colors cursor-pointer text-left"
            >
              New Research Project
            </button>
          )}

          <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 border border-slate-100 rounded-2xl">
            {isLoading ? (
              <div className="p-6 text-center text-xs text-slate-400 font-medium">
                Loading research projects...
              </div>
            ) : projects.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400 font-medium">
                No research projects found. Create one above.
              </div>
            ) : (
              <>
                {projects.map((project) => {
                  const checked = Boolean(selectedMap[project.id]);
                  const meta = [project.label, project.category, project.status]
                    .filter(Boolean)
                    .join(' · ');

                  return (
                    <button
                      key={project.id}
                      type="button"
                      onClick={() => toggleProject(project.id)}
                      className={`w-full flex items-center justify-between gap-3 px-4 py-3 text-left transition-colors cursor-pointer ${
                        checked ? 'bg-sky-50/60' : 'bg-white hover:bg-slate-50'
                      }`}
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex items-center gap-2">
                          <p className="text-xs font-bold text-primary truncate">
                            {project.title || project.label || 'Untitled Research'}
                          </p>
                          <span
                            className={`px-2 py-0.5 rounded-full text-xs font-semibold border shrink-0 ${getResearchStatusClass(
                              project.status
                            )}`}
                          >
                            {project.progress ?? 0}%
                          </span>
                        </div>
                        {meta && (
                          <p className="text-xs text-slate-400 truncate">{meta}</p>
                        )}
                      </div>

                      <span
                        className={`px-2.5 py-1 rounded-lg text-xs font-semibold shrink-0 transition-colors ${
                          checked
                            ? 'bg-primary text-white'
                            : 'bg-slate-100 text-primary'
                        }`}
                      >
                        {checked ? 'Selected' : 'Select'}
                      </span>
                    </button>
                  );
                })}

                {hasMore && (
                  <div className="p-2.5 bg-slate-50/70 text-center">
                    <button
                      type="button"
                      disabled={isLoadingMore}
                      onClick={() => void loadProjectsPage(page + 1, true)}
                      className="px-3.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-primary transition-colors disabled:opacity-50 cursor-pointer"
                    >
                      {isLoadingMore ? 'Loading...' : 'Load More Projects'}
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-100 bg-slate-50/70 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={handleClose}
            className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50 transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={isSaving || isLoading}
            className="px-4 py-2 rounded-xl bg-primary hover:bg-primary-dark text-white text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
          >
            {isSaving ? 'Saving...' : 'Save'}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};

export default TracerProjectPicker;
