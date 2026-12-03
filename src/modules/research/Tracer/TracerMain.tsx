import React, { useCallback, useEffect, useMemo, useState } from 'react';
// @ts-ignore
import { useLocation, useNavigate } from 'react-router-dom';
import { PlusIcon } from '@heroicons/react/24/outline';
import { TracerProject } from '@logic/types';
import {
  deleteTracerProject,
  fetchTracerProjectsPaginatedLookahead,
} from '@logic/services/TracerService';
import { useGuidedTour } from '@logic/context/GuidedTourContext';
import { useRouteTourStarter } from '@logic/hooks/useRouteTourStarter';
import { showXeenapsDeleteConfirm, showXeenapsToast } from '@logic/utils';
import { DropdownOption, FormDropdown } from '@ui/components/common/FormComponents';
import { SmartSearchBox } from '@ui/components/common/SearchComponents';
import ModuleTourHubModal from '@ui/components/common/ModuleTourHubModal';
import TourTriggerButton from '@ui/components/common/TourTriggerButton';
import { useModuleEntranceReady } from '@ui/components/common/loaders';
import {
  formatShortDisplayDate,
  getResearchStatusClass,
  RESEARCH_STATUS_OPTIONS,
} from './utils/researchHelpers';
import {
  RESEARCH_MAIN_TOUR_IDS,
  useResearchMainTourDemo,
} from './useResearchTourDemo';

const PAGE_LIMIT = 24;

type SortMode = 'newest' | 'oldest' | 'progress_desc' | 'title_asc';

const SORT_OPTIONS: DropdownOption[] = [
  { label: 'Newest First', value: 'newest' },
  { label: 'Oldest First', value: 'oldest' },
  { label: 'Progress (Highest)', value: 'progress_desc' },
  { label: 'Title (A-Z)', value: 'title_asc' },
];

export const TracerMain: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { reopenHubRequest, clearReopenHubRequest } = useGuidedTour();
  useRouteTourStarter(RESEARCH_MAIN_TOUR_IDS);
  const tourDemo = useResearchMainTourDemo();

  const [isTourHubOpen, setIsTourHubOpen] = useState(false);

  const [projects, setProjects] = useState<TracerProject[]>([]);
  const [hasMore, setHasMore] = useState<boolean>(false);
  const [page, setPage] = useState<number>(1);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [hasInitialFetchDone, setHasInitialFetchDone] = useState<boolean>(false);

  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [selectedStatus, setSelectedStatus] = useState('All');
  const [sortMode, setSortMode] = useState<SortMode>('newest');

  useEffect(() => {
    if (
      reopenHubRequest?.hubId === 'research' &&
      (!reopenHubRequest.returnRoute ||
        reopenHubRequest.returnRoute === location.pathname)
    ) {
      setIsTourHubOpen(true);
      clearReopenHubRequest();
    }
  }, [reopenHubRequest, location.pathname, clearReopenHubRequest]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 240);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const sortConfig = useMemo(() => {
    switch (sortMode) {
      case 'oldest':
        return { sortKey: 'createdAt', sortDir: 'asc' };
      case 'progress_desc':
        return { sortKey: 'progress', sortDir: 'desc' };
      case 'title_asc':
        return { sortKey: 'title', sortDir: 'asc' };
      case 'newest':
      default:
        return { sortKey: 'createdAt', sortDir: 'desc' };
    }
  }, [sortMode]);

  const loadProjects = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await fetchTracerProjectsPaginatedLookahead(
        page,
        PAGE_LIMIT,
        debouncedSearch,
        {
          status: selectedStatus,
        },
        sortConfig.sortKey,
        sortConfig.sortDir
      );
      setProjects(res.items || []);
      setHasMore(Boolean(res.hasMore));
    } finally {
      setIsLoading(false);
      setHasInitialFetchDone(true);
    }
  }, [page, debouncedSearch, selectedStatus, sortConfig]);

  useEffect(() => {
    void loadProjects();
  }, [loadProjects]);

  const markModuleReady = useModuleEntranceReady('research');
  useEffect(() => {
    if (hasInitialFetchDone || tourDemo.isActive) {
      markModuleReady();
    }
  }, [hasInitialFetchDone, tourDemo.isActive, markModuleReady]);

  useEffect(() => {
    const handleUpdated = (e: Event) => {
      const updated = (e as CustomEvent<TracerProject>).detail;
      if (!updated?.id) return;
      setProjects((prev) => {
        const exists = prev.some((item) => item.id === updated.id);
        if (!exists) return [updated, ...prev];
        return prev.map((item) => (item.id === updated.id ? updated : item));
      });
    };

    const handleDeleted = (e: Event) => {
      const deletedId = (e as CustomEvent<string>).detail;
      if (!deletedId) return;
      setProjects((prev) => prev.filter((item) => item.id !== deletedId));
    };

    window.addEventListener('xeenaps-tracer-updated', handleUpdated as EventListener);
    window.addEventListener('xeenaps-tracer-deleted', handleDeleted as EventListener);
    return () => {
      window.removeEventListener('xeenaps-tracer-updated', handleUpdated as EventListener);
      window.removeEventListener('xeenaps-tracer-deleted', handleDeleted as EventListener);
    };
  }, []);

  const displayProjects = tourDemo.isActive ? tourDemo.projects : projects;
  const displaySearch = tourDemo.isActive ? tourDemo.searchInput : searchInput;
  const displayStatus = tourDemo.isActive ? tourDemo.selectedStatus : selectedStatus;
  const displaySort = tourDemo.isActive ? tourDemo.sortMode : sortMode;
  const displayLoading = tourDemo.isActive ? false : isLoading;

  const handleOpenProject = (project: TracerProject) => {
    navigate(`/research/${project.id}`, { state: { project } });
  };

  const handleDeleteProject = async (project: TracerProject) => {
    const confirmed = await showXeenapsDeleteConfirm(1);
    if (!confirmed) return;
    if (tourDemo.isActive) {
      showXeenapsToast('info', 'Demo mode: Project deletion is disabled in the walkthrough.');
      return;
    }
    const ok = await deleteTracerProject(project.id);
    if (ok) {
      showXeenapsToast('success', 'Research project deleted.');
    } else {
      showXeenapsToast('error', 'Failed to delete research project.');
    }
  };

  const resetFilters = () => {
    setSearchInput('');
    setDebouncedSearch('');
    setSelectedStatus('All');
    setSortMode('newest');
    setPage(1);
  };

  const hasActiveFilters =
    Boolean(debouncedSearch) ||
    displayStatus !== 'All' ||
    displaySort !== 'newest';

  return (
    <div className="space-y-4 pb-16">
      <ModuleTourHubModal
        hubId="research"
        isOpen={isTourHubOpen}
        onClose={() => setIsTourHubOpen(false)}
      />

      {/* Header */}
      <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <h1 className="text-lg font-extrabold text-primary tracking-tight truncate">
            Research
          </h1>
          <TourTriggerButton
            tourId="research-directory"
            onClick={() => setIsTourHubOpen(true)}
          />
        </div>

        <button
          type="button"
          data-tour="research-new-btn"
          onClick={() => navigate('/research/new')}
          className="inline-flex items-center justify-center gap-1.5 min-h-11 px-4 py-2 rounded-xl bg-primary hover:bg-primary-dark text-white text-sm font-bold transition-colors cursor-pointer shrink-0 shadow-sm"
        >
          <PlusIcon className="w-4 h-4 shrink-0" />
          <span>Add Research</span>
        </button>
      </div>

      {/* Filter Toolbar */}
      <div
        data-tour="research-toolbar"
        className="bg-white border border-slate-200/90 rounded-2xl p-3.5 sm:p-4 space-y-3 shadow-sm"
      >
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-center">
          <div className="lg:col-span-6">
            <SmartSearchBox
              value={displaySearch}
              onChange={setSearchInput}
              placeholder="Search research label, title, domain, authors, or keywords..."
              className="max-w-none"
            />
          </div>

          <div className="lg:col-span-6 grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 justify-start lg:justify-end">
            <div className="w-full min-w-0 sm:w-44">
              <FormDropdown
                ariaLabel="Filter research status"
                value={displayStatus}
                onChange={(val) => {
                  setSelectedStatus(val);
                  setPage(1);
                }}
                options={['All', ...RESEARCH_STATUS_OPTIONS]}
                placeholder="Status"
                allowCustom={false}
                menuAutoWidth
              />
            </div>

            <div className="w-full min-w-0 sm:w-48">
              <FormDropdown
                ariaLabel="Sort research projects"
                value={displaySort}
                onChange={(val) => {
                  setSortMode(val as SortMode);
                  setPage(1);
                }}
                options={SORT_OPTIONS}
                placeholder="Sort"
                allowCustom={false}
                menuAutoWidth
              />
            </div>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="col-span-2 sm:col-span-1 inline-flex items-center justify-center min-h-11 px-4 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-sm font-semibold text-slate-700 transition-colors cursor-pointer"
              >
                Reset
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Directory Table */}
      <div
        data-tour="research-table"
        className="bg-white border border-slate-200/90 rounded-2xl shadow-sm overflow-hidden"
      >
        {displayLoading ? (
          <div className="p-6 space-y-3">
            {[1, 2, 3, 4, 5].map((row) => (
              <div
                key={row}
                className="h-14 rounded-xl bg-slate-100 animate-pulse"
              />
            ))}
          </div>
        ) : displayProjects.length === 0 ? (
          <div className="py-16 px-4 text-center space-y-3">
            <h3 className="text-base font-bold text-primary">
              {hasActiveFilters
                ? 'No matching research projects'
                : 'No research projects yet'}
            </h3>
            <p className="text-sm text-slate-500 max-w-md mx-auto">
              {hasActiveFilters
                ? 'Try adjusting your search keywords or status filter.'
                : 'Start tracking a research study to manage its milestone progress, 14-day agenda, notes, curated references, and project budget.'}
            </p>
            <div className="pt-1">
              {hasActiveFilters ? (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="min-h-11 px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-primary text-sm font-semibold cursor-pointer"
                >
                  Clear Filters
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => navigate('/research/new')}
                  className="min-h-11 px-4 py-2.5 rounded-xl bg-primary hover:bg-primary-dark text-white text-sm font-bold cursor-pointer"
                >
                  Create Research Project
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/70 text-xs font-semibold text-slate-500">
                  <th className="py-3 px-4">Research Study</th>
                  <th className="py-3 px-3">Timeline</th>
                  <th className="py-3 px-3">Milestone Progress</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {displayProjects.map((project, idx) => {
                  const pct = Math.min(100, Math.max(0, Number(project.progress || 0)));
                  const authorsText = (project.authors || []).join(', ');
                  const metaLine = [
                    project.category,
                    project.topic,
                    authorsText,
                  ]
                    .filter(Boolean)
                    .join(' · ');

                  const linkedCount =
                    (project.linkedPublicationIds?.length || 0) +
                    (typeof project.externalPubsCount === 'number'
                      ? project.externalPubsCount
                      : project.externalPublications?.length || 0);

                  return (
                    <tr
                      key={project.id}
                      className="hover:bg-slate-50/70 transition-colors"
                    >
                      <td className="py-3.5 px-4 max-w-lg">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            {project.label && (
                              <span className="px-2 py-0.5 rounded-md bg-slate-100 text-primary font-semibold text-xs shrink-0">
                                {project.label}
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() => handleOpenProject(project)}
                              className="text-sm font-bold text-primary hover:underline text-left cursor-pointer"
                            >
                              {project.title ||
                                project.label ||
                                'Untitled Research Project'}
                            </button>
                          </div>

                          {(metaLine || linkedCount > 0) && (
                            <p className="text-xs text-slate-500 truncate">
                              {[
                                metaLine,
                                linkedCount > 0
                                  ? `${linkedCount} linked ${
                                      linkedCount === 1 ? 'output' : 'outputs'
                                    }`
                                  : '',
                              ]
                                .filter(Boolean)
                                .join(' · ')}
                            </p>
                          )}
                        </div>
                      </td>

                      <td className="py-3.5 px-3 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                        {project.startDate
                          ? formatShortDisplayDate(project.startDate)
                          : '-'}
                        {' – '}
                        {project.estEndDate
                          ? formatShortDisplayDate(project.estEndDate)
                          : 'Ongoing'}
                      </td>

                      <td className="py-3.5 px-3 w-48">
                        <div className="flex items-center gap-2.5">
                          <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all ${
                                pct >= 100 ? 'bg-emerald-600' : 'bg-primary'
                              }`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <span className="font-mono tabular-nums font-bold text-primary w-10 text-right">
                            {pct}%
                          </span>
                        </div>
                      </td>

                      <td className="py-3.5 px-3 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2.5 py-1 rounded-md text-xs font-semibold border ${getResearchStatusClass(
                            project.status
                          )}`}
                        >
                          {project.status}
                        </span>
                      </td>

                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <div
                          data-tour={idx === 0 ? 'research-row-actions' : undefined}
                          className="inline-flex items-center gap-1.5"
                        >
                          <button
                            type="button"
                            onClick={() => handleOpenProject(project)}
                            className="min-h-10 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:border-primary text-primary text-sm font-semibold transition-colors cursor-pointer"
                          >
                            Open
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteProject(project)}
                            className="min-h-10 px-3 py-1.5 rounded-lg border border-rose-200 bg-white hover:bg-rose-50 text-rose-600 text-sm font-semibold transition-colors cursor-pointer"
                          >
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Lookahead Pagination Footer */}
        {(displayProjects.length > 0 || page > 1) && (
          <div className="px-4 py-3 border-t border-slate-100 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-slate-500 font-medium tabular-nums">
              Page {page} · {displayProjects.length}{' '}
              {displayProjects.length === 1 ? 'project' : 'projects'}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1 || displayLoading || tourDemo.isActive}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="min-h-10 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-sm font-semibold transition-colors cursor-pointer disabled:opacity-40"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={!hasMore || displayLoading || tourDemo.isActive}
                onClick={() => setPage((p) => p + 1)}
                className="min-h-10 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-primary text-sm font-semibold transition-colors cursor-pointer disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default TracerMain;
