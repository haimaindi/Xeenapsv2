import React, { useCallback, useEffect, useState } from 'react';
// @ts-ignore
import { useNavigate } from 'react-router-dom';
import {
  Plus,
  BookOpenCheck,
  Edit3,
  Trash2,
  ArrowUpRight,
} from 'lucide-react';
import { ReviewProject } from '@logic/types';
import {
  listReviewProjects,
  removeReviewProject,
} from '@logic/services/ReviewService';
import { showXeenapsDeleteConfirm } from '@logic/utils/confirmUtils';
import { showXeenapsToast } from '@logic/utils/toastUtils';
import { useModuleEntranceReady } from '@ui/components/common/loaders';
import { SmartSearchBox } from '@ui/components/common/SearchComponents';
import { CompactDropdown } from '@ui/components/common/FormComponents';
import { StandardButton } from '@ui/components/common/ButtonComponents';
import TourTriggerButton from '@ui/components/common/TourTriggerButton';
import ModuleTourHubModal from '@ui/components/common/ModuleTourHubModal';
import { useRouteTourStarter } from '@logic/hooks/useRouteTourStarter';
import {
  REVIEW_DIRECTORY_TOUR_IDS,
  useReviewDirectoryTourDemo,
} from './useLiteratureReviewTourDemo';

const PAGE_LIMIT = 24;

export const AllReview: React.FC = () => {
  const navigate = useNavigate();
  const markModuleReady = useModuleEntranceReady('literature-review');
  const tourDemo = useReviewDirectoryTourDemo();
  useRouteTourStarter(REVIEW_DIRECTORY_TOUR_IDS);

  const [isTourHubOpen, setIsTourHubOpen] = useState(false);

  const [projects, setProjects] = useState<ReviewProject[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [page, setPage] = useState(1);
  const [isLoading, setIsLoading] = useState(true);
  const [hasInitialFetchDone, setHasInitialFetchDone] = useState(false);

  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [selectedType, setSelectedType] = useState('All');

  useEffect(() => {
    const t = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 220);
    return () => window.clearTimeout(t);
  }, [searchInput]);

  const loadProjects = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await listReviewProjects(
        page,
        PAGE_LIMIT,
        debouncedSearch,
        selectedType
      );
      setProjects(res.items || []);
      setHasMore(page * PAGE_LIMIT < res.totalCount);
    } finally {
      setIsLoading(false);
      setHasInitialFetchDone(true);
    }
  }, [page, debouncedSearch, selectedType]);

  useEffect(() => {
    void loadProjects();
  }, [loadProjects]);

  useEffect(() => {
    if (hasInitialFetchDone || tourDemo.isActive) {
      markModuleReady();
    }
  }, [hasInitialFetchDone, tourDemo.isActive, markModuleReady]);

  const handleOpenProject = (project: ReviewProject) => {
    navigate(`/research/literature-review/${project.id}`, { state: { project } });
  };

  const handleDelete = async (project: ReviewProject) => {
    if (tourDemo.isActive) {
      showXeenapsToast('info', 'Demo preview: Sample reviews stay untouched during the tour.');
      return;
    }
    const confirmed = await showXeenapsDeleteConfirm(1);
    if (!confirmed) return;
    const ok = await removeReviewProject(project.id);
    if (ok) {
      showXeenapsToast('success', 'Literature review project deleted.');
      setProjects((prev) => prev.filter((p) => p.id !== project.id));
    } else {
      showXeenapsToast('error', 'Failed to delete review project.');
    }
  };

  const effectiveProjects = tourDemo.isActive ? tourDemo.projects : projects;
  const effectiveSearchInput = tourDemo.isActive ? tourDemo.searchInput : searchInput;
  const effectiveSelectedType = tourDemo.isActive ? tourDemo.selectedType : selectedType;
  const effectiveIsLoading = tourDemo.isActive ? false : isLoading;

  return (
    <div className="space-y-4 pb-20">
      {/* Open Flush Header matching Notebook & Activities */}
      <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <h1 className="text-lg font-extrabold text-primary tracking-tight truncate">
            Literature &amp; Systematic Review
          </h1>
          <TourTriggerButton
            tourId="review-directory"
            onClick={() => setIsTourHubOpen(true)}
            ariaLabel="Open Literature Review guided tours"
          />
        </div>

        <StandardButton
          data-tour="review-new-btn"
          variant="primary"
          size="md"
          onClick={() => navigate('/research/literature-review/new')}
          icon={<Plus className="w-4 h-4 shrink-0" />}
          className="w-full sm:w-auto shrink-0"
        >
          New Review Project
        </StandardButton>
      </div>

      {/* Search & Methodology Filter */}
      <div
        data-tour="review-controls"
        className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col sm:flex-row sm:items-center gap-3"
      >
        <SmartSearchBox
          value={effectiveSearchInput}
          onChange={setSearchInput}
          placeholder="Search review projects by title, question, or topic..."
          className="flex-1"
        />

        <div className="w-full sm:w-56 shrink-0">
          <CompactDropdown
            value={effectiveSelectedType}
            onChange={(v) => {
              setSelectedType(String(v || 'All'));
              setPage(1);
            }}
            options={[
              { value: 'All', label: 'All Methodologies' },
              { value: 'Systematic', label: 'Systematic Review' },
              { value: 'Scoping', label: 'Scoping Review' },
              { value: 'Narrative', label: 'Narrative Review' },
            ]}
            allowCustom={false}
            isMulti={false}
            placeholder="Filter methodology"
          />
        </div>
      </div>

      {/* Project Grid */}
      {effectiveIsLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="h-44 rounded-2xl bg-white border border-slate-200 p-5 animate-pulse space-y-3"
            >
              <div className="h-4 w-24 rounded bg-slate-100" />
              <div className="h-5 w-3/4 rounded bg-slate-100" />
              <div className="h-12 w-full rounded bg-slate-50" />
            </div>
          ))}
        </div>
      ) : effectiveProjects.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-3">
          <BookOpenCheck className="w-7 h-7 text-primary mx-auto" />
          <h2 className="text-base font-bold text-primary">No Literature Reviews Yet</h2>
          <p className="text-sm text-slate-500 max-w-md mx-auto leading-relaxed">
            Create a Systematic, Scoping, or Narrative Review workspace to screen Library PDFs and citation exports, extract structured Study Cards, and synthesize grounded writing blueprints.
          </p>
          <div className="pt-1">
            <StandardButton
              variant="primary"
              size="md"
              onClick={() => navigate('/research/literature-review/new')}
              icon={<Plus className="w-4 h-4 shrink-0" />}
            >
              Create First Review
            </StandardButton>
          </div>
        </div>
      ) : (
        <>
          <div
            data-tour="review-list"
            className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4"
          >
            {effectiveProjects.map((project) => (
              <div
                key={project.id}
                onClick={() => handleOpenProject(project)}
                className="bg-white rounded-2xl border border-slate-200 p-5 hover:border-primary/40 hover:shadow-md transition-all flex flex-col justify-between gap-4 cursor-pointer"
              >
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="px-2.5 py-0.5 rounded-lg bg-sky-50 text-primary border border-sky-200 font-semibold">
                      {project.reviewType} Review
                    </span>
                    <span className="px-2.5 py-0.5 rounded-lg bg-slate-100 text-slate-700 font-medium">
                      {project.status}
                    </span>
                  </div>

                  <h3 className="text-base font-bold text-primary line-clamp-2 leading-snug">
                    {project.title}
                  </h3>

                  {project.centralQuestion && (
                    <p className="text-xs text-slate-600 line-clamp-3 leading-relaxed">
                      {project.centralQuestion}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 pt-1">
                    {project.topic && <span>Topic: {project.topic}</span>}
                    <span>· Style: {project.citationStyle}</span>
                  </div>
                </div>

                <div
                  onClick={(e) => e.stopPropagation()}
                  className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2"
                >
                  <StandardButton
                    variant="primary"
                    size="compact"
                    onClick={() => handleOpenProject(project)}
                    icon={<ArrowUpRight className="w-4 h-4 shrink-0" />}
                  >
                    Open
                  </StandardButton>

                  <div className="flex items-center gap-1.5">
                    <StandardButton
                      variant="secondary"
                      size="compact"
                      onClick={() => navigate(`/research/literature-review/${project.id}/edit`)}
                      icon={<Edit3 className="w-4 h-4 shrink-0" />}
                    >
                      Edit
                    </StandardButton>
                    <StandardButton
                      variant="danger"
                      size="compact"
                      onClick={() => void handleDelete(project)}
                      icon={<Trash2 className="w-4 h-4 shrink-0" />}
                    >
                      Delete
                    </StandardButton>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {!tourDemo.isActive && (page > 1 || hasMore) && (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
              <span className="text-xs font-normal tabular-nums text-slate-500">
                Page {page}
              </span>
              <div className="flex items-center gap-2">
                <StandardButton
                  variant="outline"
                  size="compact"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  Prev
                </StandardButton>
                <StandardButton
                  variant="outline"
                  size="compact"
                  disabled={!hasMore}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next
                </StandardButton>
              </div>
            </div>
          )}
        </>
      )}

      <ModuleTourHubModal
        hubId="literature-review"
        isOpen={isTourHubOpen}
        onClose={() => setIsTourHubOpen(false)}
      />
    </div>
  );
};

export default AllReview;
