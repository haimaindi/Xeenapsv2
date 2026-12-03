import React, { useCallback, useEffect, useMemo, useState } from 'react';
// @ts-ignore
import { Route, Routes, useNavigate } from 'react-router-dom';
import {
  ArrowTopRightOnSquareIcon,
  PlusIcon,
  Squares2X2Icon,
  TableCellsIcon,
} from '@heroicons/react/24/outline';
import {
  Award,
  Calendar,
  ClipboardCheck,
  FileCheck2,
  FolderOpen,
  Pin,
  Trash2,
} from 'lucide-react';
import { ActivityItem } from '@logic/types';
import {
  deleteActivity,
  fetchActivitiesPaginated,
  toggleActivityFavorite,
} from '@logic/services/ActivityService';
import { showXeenapsDeleteConfirm, showXeenapsToast } from '@logic/utils';
import { lazyWithRetry } from '@logic/utils/lazyWithRetry';
import { routeImporters } from '@logic/utils/routePreloader';
import { GlobalAppLoader } from '@ui/components/common/LoadingComponents';
import { useModuleEntranceReady } from '@ui/components/common/loaders';
import { SmartSearchBox } from '@ui/components/common/SearchComponents';
import { CompactDropdown } from '@ui/components/common/FormComponents';
import TourTriggerButton from '@ui/components/common/TourTriggerButton';
import ModuleTourHubModal from '@ui/components/common/ModuleTourHubModal';
import { useGuidedTour } from '@logic/context/GuidedTourContext';
import { useRouteTourStarter } from '@logic/hooks/useRouteTourStarter';
import { ActivityCard } from './components/ActivityCard';
import {
  ALL_ACTIVITIES_TOUR_IDS,
  useActivitiesMainTourDemo,
} from './useActivitiesTourDemo';

const ActivityDetailPage = lazyWithRetry(routeImporters.ActivityDetailPage);
import {
  ACTIVITY_LEVEL_OPTIONS,
  ACTIVITY_TYPE_OPTIONS,
  formatActivityDateRange,
  getActivityLevelBadgeClass,
  getActivityTypeBadgeClass,
  isSafeHttpUrl,
  normalizeActivityUrl,
} from './utils/activityHelpers';

const PAGE_LIMIT = 24;

type SortMode = 'pinned_date_desc' | 'date_desc' | 'date_asc' | 'title_asc';

const ActivityDirectory: React.FC = () => {
  const navigate = useNavigate();

  const { reopenHubRequest, clearReopenHubRequest } = useGuidedTour();
  useRouteTourStarter(ALL_ACTIVITIES_TOUR_IDS);
  const tourDemo = useActivitiesMainTourDemo();
  const [isTourHubOpen, setIsTourHubOpen] = useState(false);

  useEffect(() => {
    if (reopenHubRequest?.hubId === 'activities') {
      setIsTourHubOpen(true);
      clearReopenHubRequest();
    }
  }, [reopenHubRequest, clearReopenHubRequest]);

  const [activities, setActivities] = useState<ActivityItem[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [page, setPage] = useState(1);
  const [isLoading, setIsLoading] = useState(true);
  const [hasInitialFetchDone, setHasInitialFetchDone] = useState(false);

  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [onlyPinned, setOnlyPinned] = useState(false);
  const [selectedType, setSelectedType] = useState('All');
  const [selectedLevel, setSelectedLevel] = useState('All');
  const [sortMode, setSortMode] = useState<SortMode>('pinned_date_desc');
  const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid');

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 240);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const sortConfig = useMemo(() => {
    switch (sortMode) {
      case 'date_asc':
        return { sortKey: 'startDate', sortDir: 'asc', pinnedFirst: false };
      case 'title_asc':
        return { sortKey: 'eventName', sortDir: 'asc', pinnedFirst: false };
      case 'date_desc':
        return { sortKey: 'startDate', sortDir: 'desc', pinnedFirst: false };
      case 'pinned_date_desc':
      default:
        return { sortKey: 'startDate', sortDir: 'desc', pinnedFirst: true };
    }
  }, [sortMode]);

  const loadActivities = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await fetchActivitiesPaginated(
        page,
        PAGE_LIMIT,
        debouncedSearch,
        '',
        '',
        selectedType,
        undefined,
        sortConfig.sortKey,
        sortConfig.sortDir,
        {
          level: selectedLevel,
          onlyFavorites: onlyPinned,
          pinnedFirst: sortConfig.pinnedFirst,
        }
      );
      setActivities(res.items || []);
      setTotalCount(res.totalCount || 0);
    } finally {
      setIsLoading(false);
      setHasInitialFetchDone(true);
    }
  }, [page, debouncedSearch, selectedType, selectedLevel, onlyPinned, sortConfig]);

  useEffect(() => {
    void loadActivities();
  }, [loadActivities]);

  const markModuleReady = useModuleEntranceReady('activities');
  useEffect(() => {
    if (hasInitialFetchDone || tourDemo.isActive) {
      markModuleReady();
    }
  }, [hasInitialFetchDone, tourDemo.isActive, markModuleReady]);

  useEffect(() => {
    const handleUpdated = (e: Event) => {
      const updated = (e as CustomEvent<ActivityItem>).detail;
      if (!updated?.id) return;
      setActivities((prev) => {
        const exists = prev.some((item) => item.id === updated.id);
        if (!exists) return [updated, ...prev];
        return prev.map((item) => (item.id === updated.id ? updated : item));
      });
    };

    const handleDeleted = (e: Event) => {
      const deletedId = (e as CustomEvent<string>).detail;
      if (!deletedId) return;
      setActivities((prev) => prev.filter((item) => item.id !== deletedId));
      setTotalCount((prev) => Math.max(0, prev - 1));
    };

    window.addEventListener('xeenaps-activity-updated', handleUpdated as EventListener);
    window.addEventListener('xeenaps-activity-deleted', handleDeleted as EventListener);
    return () => {
      window.removeEventListener('xeenaps-activity-updated', handleUpdated as EventListener);
      window.removeEventListener('xeenaps-activity-deleted', handleDeleted as EventListener);
    };
  }, []);

  const handleOpenActivity = (activity: ActivityItem) => {
    navigate(`/activities/${activity.id}`, { state: { activity } });
  };

  const handleTogglePin = async (activity: ActivityItem) => {
    const updated = await toggleActivityFavorite(activity);
    if (updated) {
      if (onlyPinned && !updated.isFavorite) {
        setActivities((prev) => prev.filter((item) => item.id !== updated.id));
        setTotalCount((prev) => Math.max(0, prev - 1));
      } else {
        setActivities((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
      }
      showXeenapsToast(
        'success',
        updated.isFavorite ? 'Activity pinned.' : 'Activity unpinned.'
      );
    }
  };

  const handleDeleteActivity = async (activity: ActivityItem) => {
    const confirmed = await showXeenapsDeleteConfirm(1);
    if (!confirmed) return;

    const ok = await deleteActivity(activity.id);
    if (ok) {
      showXeenapsToast('success', 'Activity deleted.');
    } else {
      showXeenapsToast('error', 'Failed to delete activity.');
    }
  };

  const handleResetFilters = () => {
    setSearchInput('');
    setDebouncedSearch('');
    setOnlyPinned(false);
    setSelectedType('All');
    setSelectedLevel('All');
    setSortMode('pinned_date_desc');
    setPage(1);
  };

  const hasActiveFilters = Boolean(
    debouncedSearch || onlyPinned || selectedType !== 'All' || selectedLevel !== 'All'
  );

  const summaryStats = useMemo(() => {
    const pinnedCount = activities.filter((a) => a.isFavorite).length;
    const certCount = activities.filter(
      (a) => Boolean(a.certificateFileId || a.certificateNumber)
    ).length;
    const vaultCount = activities.reduce(
      (acc, a) => acc + (a.vaultCount ?? (Array.isArray(a.vault_items) ? a.vault_items.length : 0)),
      0
    );
    return { pinnedCount, certCount, vaultCount };
  }, [activities]);

  const effectiveActivities = tourDemo.isActive ? tourDemo.activities : activities;
  const effectiveTotalCount = tourDemo.isActive ? tourDemo.totalCount : totalCount;
  const effectiveSearchInput = tourDemo.isActive ? tourDemo.searchInput : searchInput;
  const effectiveOnlyPinned = tourDemo.isActive ? tourDemo.onlyPinned : onlyPinned;
  const effectiveSelectedType = tourDemo.isActive ? tourDemo.selectedType : selectedType;
  const effectiveSelectedLevel = tourDemo.isActive ? tourDemo.selectedLevel : selectedLevel;
  const effectiveSortMode = tourDemo.isActive ? tourDemo.sortMode : sortMode;
  const effectiveViewMode = tourDemo.isActive ? tourDemo.viewMode : viewMode;
  const effectiveIsLoading = tourDemo.isActive ? false : isLoading;

  const effectiveSummaryStats = useMemo(() => {
    if (!tourDemo.isActive) return summaryStats;
    const pinnedCount = effectiveActivities.filter((a) => a.isFavorite).length;
    const certCount = effectiveActivities.filter(
      (a) => Boolean(a.certificateFileId || a.certificateNumber)
    ).length;
    const vaultCount = effectiveActivities.reduce(
      (acc, a) => acc + (a.vaultCount ?? (Array.isArray(a.vault_items) ? a.vault_items.length : 0)),
      0
    );
    return { pinnedCount, certCount, vaultCount };
  }, [tourDemo.isActive, effectiveActivities, summaryStats]);

  const totalPages = Math.max(1, Math.ceil(effectiveTotalCount / PAGE_LIMIT));

  return (
    <div className="space-y-4 pb-20">
      {/* Top Page Header */}
      <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <h1 className="text-lg font-extrabold text-primary tracking-tight truncate">
            Activities
          </h1>
          <TourTriggerButton
            tourId="activities-directory"
            onClick={() => setIsTourHubOpen(true)}
            ariaLabel="Open Activities guided tours"
          />
        </div>

        <button
          type="button"
          data-tour="activities-new-btn"
          onClick={() => {
            if (!tourDemo.isActive) navigate('/activities/new');
          }}
          className="inline-flex items-center justify-center gap-2 min-h-11 px-4 py-2 rounded-xl bg-primary hover:bg-primary-dark text-white text-sm font-bold transition-colors shrink-0 cursor-pointer"
        >
          <PlusIcon className="w-4 h-4 shrink-0" />
          <span>Add Activity</span>
        </button>
      </div>

      {/* Summary Strip */}
      <div
        data-tour="activities-summary-strip"
        className="grid grid-cols-2 lg:grid-cols-4 gap-3"
      >
        <div className="bg-white border border-slate-200 rounded-2xl p-3.5 flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-slate-500">Total Activities</p>
            <p className="text-xl font-bold text-primary font-mono tabular-nums mt-0.5">
              {effectiveTotalCount}
            </p>
          </div>
          <ClipboardCheck className="w-5 h-5 text-slate-400 shrink-0" />
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-3.5 flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-slate-500">Pinned</p>
            <p className="text-xl font-bold text-primary font-mono tabular-nums mt-0.5">
              {effectiveSummaryStats.pinnedCount}
            </p>
          </div>
          <Pin className="w-5 h-5 text-amber-500 shrink-0" />
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-3.5 flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-slate-500">Certificates</p>
            <p className="text-xl font-bold text-primary font-mono tabular-nums mt-0.5">
              {effectiveSummaryStats.certCount}
            </p>
          </div>
          <FileCheck2 className="w-5 h-5 text-emerald-600 shrink-0" />
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-3.5 flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-slate-500">Documentation Items</p>
            <p className="text-xl font-bold text-primary font-mono tabular-nums mt-0.5">
              {effectiveSummaryStats.vaultCount}
            </p>
          </div>
          <FolderOpen className="w-5 h-5 text-slate-400 shrink-0" />
        </div>
      </div>

      {/* Search, Filter & View Bar */}
      <div
        data-tour="activities-controls"
        className="bg-white border border-slate-200 rounded-2xl p-3.5 space-y-3"
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <SmartSearchBox
            value={effectiveSearchInput}
            onChange={(val) => {
              if (!tourDemo.isActive) setSearchInput(val);
            }}
            placeholder="Search activity title, organizer, location, certificate number, or attachments..."
            className="max-w-none"
          />

          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                if (tourDemo.isActive) return;
                setOnlyPinned(false);
                setPage(1);
              }}
              className={`inline-flex items-center justify-center min-h-11 px-3.5 py-2 rounded-xl border text-sm font-semibold transition-colors cursor-pointer ${
                !effectiveOnlyPinned
                  ? 'bg-primary text-white border-primary'
                  : 'bg-white text-slate-700 border-slate-200 hover:border-primary hover:text-primary'
              }`}
            >
              All Activities
            </button>

            <button
              type="button"
              onClick={() => {
                if (tourDemo.isActive) return;
                setOnlyPinned(true);
                setPage(1);
              }}
              className={`inline-flex items-center justify-center gap-2 min-h-11 px-3.5 py-2 rounded-xl border text-sm font-semibold transition-colors cursor-pointer ${
                effectiveOnlyPinned
                  ? 'bg-primary text-white border-primary'
                  : 'bg-white text-slate-700 border-slate-200 hover:border-primary hover:text-primary'
              }`}
            >
              <Pin className="w-4 h-4 shrink-0" />
              <span>Pinned Only</span>
            </button>

            <div className="hidden md:flex items-center gap-1 p-1 rounded-xl bg-slate-100 min-h-11">
              <button
                type="button"
                onClick={() => {
                  if (!tourDemo.isActive) setViewMode('grid');
                }}
                className={`inline-flex items-center gap-1.5 min-h-9 px-3 py-1.5 rounded-lg text-sm font-semibold transition-colors cursor-pointer ${
                  effectiveViewMode === 'grid'
                    ? 'bg-white text-primary shadow-sm'
                    : 'text-slate-600 hover:text-primary'
                }`}
              >
                <Squares2X2Icon className="w-4 h-4 shrink-0" />
                <span>Grid View</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!tourDemo.isActive) setViewMode('table');
                }}
                className={`inline-flex items-center gap-1.5 min-h-9 px-3 py-1.5 rounded-lg text-sm font-semibold transition-colors cursor-pointer ${
                  effectiveViewMode === 'table'
                    ? 'bg-white text-primary shadow-sm'
                    : 'text-slate-600 hover:text-primary'
                }`}
              >
                <TableCellsIcon className="w-4 h-4 shrink-0" />
                <span>Table View</span>
              </button>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
          <CompactDropdown
            label="Activity Type"
            value={effectiveSelectedType}
            onChange={(val) => {
              if (tourDemo.isActive) return;
              setSelectedType(val);
              setPage(1);
            }}
            options={['All', ...ACTIVITY_TYPE_OPTIONS]}
            allowCustom={false}
          />

          <CompactDropdown
            label="Level"
            value={effectiveSelectedLevel}
            onChange={(val) => {
              if (tourDemo.isActive) return;
              setSelectedLevel(val);
              setPage(1);
            }}
            options={['All', ...ACTIVITY_LEVEL_OPTIONS]}
            allowCustom={false}
          />

          <CompactDropdown
            label="Sort By"
            value={effectiveSortMode}
            onChange={(val) => {
              if (tourDemo.isActive) return;
              setSortMode(val as SortMode);
              setPage(1);
            }}
            options={[
              { label: 'Pinned First (Newest Date)', value: 'pinned_date_desc' },
              { label: 'Newest Date', value: 'date_desc' },
              { label: 'Oldest Date', value: 'date_asc' },
              { label: 'Title (A-Z)', value: 'title_asc' },
            ]}
            allowCustom={false}
          />
        </div>
      </div>

      {/* Main Content */}
      <div data-tour="activities-list">
      {effectiveIsLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 animate-pulse">
          {[1, 2, 3, 4, 5, 6].map((idx) => (
            <div
              key={idx}
              className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3"
            >
              <div className="flex gap-2">
                <div className="h-5 w-20 bg-slate-100 rounded-lg" />
                <div className="h-5 w-16 bg-slate-100 rounded-lg" />
              </div>
              <div className="h-5 w-4/5 bg-slate-100 rounded-lg" />
              <div className="h-4 w-1/2 bg-slate-100 rounded-lg" />
              <div className="h-4 w-2/3 bg-slate-100 rounded-lg" />
            </div>
          ))}
        </div>
      ) : effectiveActivities.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-8 sm:p-10 text-center space-y-3">
          <ClipboardCheck className="w-10 h-10 text-slate-300 mx-auto" />
          <div className="space-y-1.5">
            <h2 className="text-base font-bold text-primary">
              {hasActiveFilters
                ? 'No matching activities found'
                : 'No activities recorded yet'}
            </h2>
            <p className="text-sm text-slate-500 max-w-md mx-auto leading-relaxed">
              {hasActiveFilters
                ? 'Try clearing or adjusting your search query, type, or pinned filter.'
                : 'Log your seminars, workshops, conferences, scholarships, committee roles, and certificates in one organized registry.'}
            </p>
          </div>
          <div className="pt-1 flex justify-center gap-2">
            {hasActiveFilters && !tourDemo.isActive ? (
              <button
                type="button"
                onClick={handleResetFilters}
                className="inline-flex items-center justify-center gap-2 min-h-11 px-4 py-2 rounded-xl border border-slate-200 bg-white text-primary hover:border-primary text-sm font-semibold transition-colors cursor-pointer"
              >
                <span>Reset Filters</span>
              </button>
            ) : !tourDemo.isActive ? (
              <button
                type="button"
                onClick={() => navigate('/activities/new')}
                className="inline-flex items-center justify-center gap-2 min-h-11 px-4 py-2 rounded-xl bg-primary hover:bg-primary-dark text-white text-sm font-bold transition-colors cursor-pointer"
              >
                <PlusIcon className="w-4 h-4 shrink-0" />
                <span>Log First Activity</span>
              </button>
            ) : null}
          </div>
        </div>
      ) : (
        <>
          {/* Mobile Cards Always / Desktop Grid when viewMode === 'grid' */}
          <div
            className={
              effectiveViewMode === 'table'
                ? 'grid grid-cols-1 md:hidden gap-4'
                : 'grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4'
            }
          >
            {effectiveActivities.map((activity) => (
              <ActivityCard
                key={activity.id}
                activity={activity}
                onOpen={handleOpenActivity}
                onTogglePin={(item) => {
                  if (!tourDemo.isActive) void handleTogglePin(item);
                }}
                onDelete={(item) => {
                  if (!tourDemo.isActive) void handleDeleteActivity(item);
                }}
              />
            ))}
          </div>

          {/* Desktop Table View */}
          {effectiveViewMode === 'table' && (
            <div className="hidden md:block bg-white border border-slate-200 rounded-2xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50/90 border-b border-slate-200 text-xs font-bold text-primary">
                      <th className="px-4 py-3 text-center">
                        Activity &amp; Organizer
                      </th>
                      <th className="px-4 py-3 text-center">
                        Classification
                      </th>
                      <th className="px-4 py-3 text-center">
                        Timeline &amp; Location
                      </th>
                      <th className="px-4 py-3 text-center">
                        Credentials &amp; Folder
                      </th>
                      <th className="px-4 py-3 text-center">
                        Actions
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {effectiveActivities.map((activity) => {
                      const vaultCount =
                        activity.vaultCount ??
                        (Array.isArray(activity.vault_items) ? activity.vault_items.length : 0);
                      const safeEventLink =
                        activity.link && isSafeHttpUrl(normalizeActivityUrl(activity.link))
                          ? normalizeActivityUrl(activity.link)
                          : '';

                      return (
                        <tr
                          key={activity.id}
                          onClick={() => handleOpenActivity(activity)}
                          className="hover:bg-slate-50/70 transition-colors cursor-pointer"
                        >
                          <td className="px-4 py-3.5 align-top max-w-xs">
                            <div className="space-y-1">
                              <div className="flex items-start gap-2">
                                <span className="text-base font-bold text-primary leading-snug">
                                  {activity.eventName || 'Untitled Activity'}
                                </span>
                                {activity.isFavorite && (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-xs font-semibold shrink-0">
                                    <Pin className="w-3 h-3 shrink-0" />
                                    <span>Pinned</span>
                                  </span>
                                )}
                              </div>
                              <p className="text-sm font-medium text-slate-600">
                                {activity.organizer || 'Unspecified Organizer'}
                              </p>
                              {safeEventLink && (
                                <a
                                  href={safeEventLink}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  onClick={(e) => e.stopPropagation()}
                                  className="inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline"
                                >
                                  <ArrowTopRightOnSquareIcon className="w-4 h-4 shrink-0" />
                                  <span>Event Link</span>
                                </a>
                              )}
                            </div>
                          </td>

                          <td className="px-4 py-3.5 align-top">
                            <div className="flex flex-wrap gap-1.5">
                              <span
                                className={`inline-flex items-center px-2 py-0.5 rounded-lg border text-xs font-semibold ${getActivityTypeBadgeClass(
                                  activity.type
                                )}`}
                              >
                                {activity.type}
                              </span>
                              <span
                                className={`inline-flex items-center px-2 py-0.5 rounded-lg border text-xs font-semibold ${getActivityLevelBadgeClass(
                                  activity.level
                                )}`}
                              >
                                {activity.level}
                              </span>
                              <span className="inline-flex items-center px-2 py-0.5 rounded-lg border border-slate-200 bg-slate-50 text-slate-700 text-xs font-medium">
                                {activity.role}
                              </span>
                            </div>
                          </td>

                          <td className="px-4 py-3.5 align-top">
                            <div className="space-y-1 text-sm text-slate-600">
                              <div className="flex items-center gap-1.5 font-mono tabular-nums">
                                <Calendar className="w-4 h-4 text-slate-400 shrink-0" />
                                <span>
                                  {formatActivityDateRange(activity.startDate, activity.endDate)}
                                </span>
                              </div>
                              {activity.location && (
                                <p className="text-slate-500">{activity.location}</p>
                              )}
                            </div>
                          </td>

                          <td className="px-4 py-3.5 align-top">
                            <div className="space-y-1 text-sm">
                              {activity.credit && (
                                <div className="inline-flex items-center gap-1 font-mono tabular-nums font-semibold text-primary mr-3">
                                  <Award className="w-4 h-4 shrink-0" />
                                  <span>{activity.credit}</span>
                                </div>
                              )}
                              {Boolean(activity.certificateFileId || activity.certificateNumber) && (
                                <div className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                                  <FileCheck2 className="w-4 h-4 shrink-0" />
                                  <span>
                                    {activity.certificateNumber || 'Certificate Attached'}
                                  </span>
                                </div>
                              )}
                              {vaultCount > 0 && (
                                <div className="flex items-center gap-1 font-mono tabular-nums text-slate-600">
                                  <FolderOpen className="w-4 h-4 shrink-0" />
                                  <span>{vaultCount} Files / Links</span>
                                </div>
                              )}
                            </div>
                          </td>

                          <td
                            onClick={(e) => e.stopPropagation()}
                            className="px-4 py-3.5 align-top text-right"
                          >
                            <div className="inline-flex items-center justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => void handleTogglePin(activity)}
                                className={`inline-flex items-center gap-1.5 min-h-11 px-3.5 py-2 rounded-xl border text-sm font-semibold transition-colors cursor-pointer ${
                                  activity.isFavorite
                                    ? 'bg-primary text-white border-primary hover:bg-primary-dark'
                                    : 'bg-white text-slate-700 border-slate-200 hover:border-primary hover:text-primary'
                                }`}
                              >
                                <Pin className="w-4 h-4 shrink-0" />
                                <span>{activity.isFavorite ? 'Pinned' : 'Pin'}</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => handleOpenActivity(activity)}
                                className="inline-flex items-center gap-1.5 min-h-11 px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-primary text-sm font-semibold transition-colors cursor-pointer"
                              >
                                <span>Open</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => void handleDeleteActivity(activity)}
                                className="inline-flex items-center gap-1.5 min-h-11 px-3.5 py-2 rounded-xl border border-rose-200 bg-white text-rose-600 hover:bg-rose-50 text-sm font-semibold transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4 shrink-0" />
                                <span>Delete</span>
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Pagination Footer */}
          {!tourDemo.isActive && effectiveTotalCount > PAGE_LIMIT && (
            <div className="bg-white border border-slate-200 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-sm font-semibold text-slate-600">
              <span className="font-mono tabular-nums">
                Page {page} of {totalPages} · {effectiveTotalCount} Activities
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="inline-flex items-center justify-center min-h-11 px-4 py-2 rounded-xl border border-slate-200 bg-white text-primary hover:border-primary text-sm font-semibold disabled:opacity-40 transition-colors cursor-pointer"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="inline-flex items-center justify-center min-h-11 px-4 py-2 rounded-xl border border-slate-200 bg-white text-primary hover:border-primary text-sm font-semibold disabled:opacity-40 transition-colors cursor-pointer"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </>
      )}
      </div>

      <ModuleTourHubModal
        hubId="activities"
        isOpen={isTourHubOpen}
        onClose={() => setIsTourHubOpen(false)}
      />
    </div>
  );
};

export const ActivityMain: React.FC = () => {
  return (
    <React.Suspense fallback={<GlobalAppLoader />}>
      <Routes>
        <Route index element={<ActivityDirectory />} />
        <Route path="new" element={<ActivityDetailPage />} />
        <Route path=":activityId" element={<ActivityDetailPage />} />
        <Route path="*" element={<ActivityDirectory />} />
      </Routes>
    </React.Suspense>
  );
};

export default ActivityMain;
