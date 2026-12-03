import React, { useCallback, useEffect, useMemo, useState } from 'react';
// @ts-ignore
import { Route, Routes, useNavigate } from 'react-router-dom';
import { PlusIcon } from '@heroicons/react/24/outline';
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Table2,
  Trash2,
} from 'lucide-react';
import { SessionStatus, TeachingItem } from '@logic/types';
import {
  deleteTeachingItem,
  fetchTeachingPaginatedLookahead,
} from '@logic/services/TeachingService';
import { useAsyncWorkflow } from '@logic/hooks/useAsyncWorkflow';
import { useGuidedTour } from '@logic/context/GuidedTourContext';
import { useRouteTourStarter } from '@logic/hooks/useRouteTourStarter';
import { showXeenapsDeleteConfirm } from '@logic/utils/confirmUtils';
import { showXeenapsToast } from '@logic/utils/toastUtils';
import { lazyWithRetry } from '@logic/utils/lazyWithRetry';
import { routeImporters } from '@logic/utils/routePreloader';
import { SmartSearchBox } from '@ui/components/common/SearchComponents';
import { CompactDropdown } from '@ui/components/common/FormComponents';
import {
  CardGridSkeleton,
  GlobalAppLoader,
  TableSkeletonRows,
} from '@ui/components/common/LoadingComponents';
import { useModuleEntranceReady } from '@ui/components/common/loaders';
import TourTriggerButton from '@ui/components/common/TourTriggerButton';
import ModuleTourHubModal from '@ui/components/common/ModuleTourHubModal';
import {
  formatTeachingDate,
  formatTeachingLongDate,
  getLocalDateStr,
  getTeachingColorMeta,
  getTeachingStatusClass,
  SESSION_STATUS_OPTIONS,
  timeToMinutes,
} from './utils/teachingHelpers';
import {
  TEACHING_DIRECTORY_TOUR_IDS,
  useTeachingMainTourDemo,
} from './useTeachingTourDemo';

const TeachingDetail = lazyWithRetry(routeImporters.TeachingDetail);
const TeachingReportPage = lazyWithRetry(routeImporters.TeachingReportPage);
const TeachingVault = lazyWithRetry(routeImporters.TeachingVault);
const AttachedQuestion = lazyWithRetry(routeImporters.AttachedQuestion);

const TEACHING_PHRASES = [
  'Search Course Title...',
  'Search Teaching Topic...',
  'Search Session Label...',
  'Search Institution...',
];

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const TABLE_PAGE_LIMIT = 25;

const TeachingDashboard: React.FC = () => {
  const navigate = useNavigate();
  const workflow = useAsyncWorkflow(30000);
  const { reopenHubRequest, clearReopenHubRequest } = useGuidedTour();

  useRouteTourStarter(TEACHING_DIRECTORY_TOUR_IDS);
  const tourDemo = useTeachingMainTourDemo();
  const [isTourHubOpen, setIsTourHubOpen] = useState(false);

  useEffect(() => {
    if (reopenHubRequest?.hubId === 'teaching') {
      setIsTourHubOpen(true);
      clearReopenHubRequest();
    }
  }, [reopenHubRequest, clearReopenHubRequest]);

  const [viewMode, setViewMode] = useState<'calendar' | 'table'>('calendar');
  const [selectedMonth, setSelectedMonth] = useState(() => new Date());
  const [selectedDate, setSelectedDate] = useState<string | null>(() =>
    getLocalDateStr()
  );

  const [localSearch, setLocalSearch] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('All');
  const [tempDateRange, setTempDateRange] = useState({ start: '', end: '' });
  const [appliedDateRange, setAppliedDateRange] = useState({ start: '', end: '' });

  const [calendarItems, setCalendarItems] = useState<TeachingItem[]>([]);
  const [tableItems, setTableItems] = useState<TeachingItem[]>([]);
  const [tablePage, setTablePage] = useState(1);
  const [tableHasMore, setTableHasMore] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [hasInitialFetchDone, setHasInitialFetchDone] = useState(false);

  const monthRange = useMemo(() => {
    const year = selectedMonth.getFullYear();
    const month = selectedMonth.getMonth();
    const start = getLocalDateStr(new Date(year, month, 1));
    const end = getLocalDateStr(new Date(year, month + 1, 0));
    return { start, end };
  }, [selectedMonth]);

  const loadData = useCallback(() => {
    workflow.execute(
      async (signal) => {
        setIsLoading(true);
        if (viewMode === 'table') {
          const res = await fetchTeachingPaginatedLookahead(
            tablePage,
            TABLE_PAGE_LIMIT,
            appliedSearch,
            appliedDateRange.start,
            appliedDateRange.end,
            signal,
            { status: statusFilter }
          );
          setTableItems(res.items || []);
          setTableHasMore(Boolean(res.hasMore));
        } else {
          const rangeStart = appliedDateRange.start || monthRange.start;
          const rangeEnd = appliedDateRange.end || monthRange.end;
          const res = await fetchTeachingPaginatedLookahead(
            1,
            200,
            appliedSearch,
            rangeStart,
            rangeEnd,
            signal,
            { status: statusFilter }
          );
          setCalendarItems(res.items || []);
        }
      },
      () => {
        setIsLoading(false);
        setHasInitialFetchDone(true);
      },
      () => {
        setIsLoading(false);
        setHasInitialFetchDone(true);
      }
    );
  }, [
    viewMode,
    tablePage,
    appliedSearch,
    appliedDateRange,
    statusFilter,
    monthRange,
    workflow.execute,
  ]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const markModuleReady = useModuleEntranceReady('teaching');
  useEffect(() => {
    if (hasInitialFetchDone || tourDemo.isActive) {
      markModuleReady();
    }
  }, [hasInitialFetchDone, tourDemo.isActive, markModuleReady]);

  useEffect(() => {
    const handleUpdate = (e: Event) => {
      const updated = (e as CustomEvent<TeachingItem>).detail;
      if (!updated?.id) return;
      const patchList = (prev: TeachingItem[]) => {
        const idx = prev.findIndex((i) => i.id === updated.id);
        if (idx > -1) return prev.map((i) => (i.id === updated.id ? updated : i));
        return [updated, ...prev];
      };
      setCalendarItems(patchList);
      setTableItems(patchList);
    };

    const handleDeleteEvent = (e: Event) => {
      const id = (e as CustomEvent<string>).detail;
      if (!id) return;
      setCalendarItems((prev) => prev.filter((i) => i.id !== id));
      setTableItems((prev) => prev.filter((i) => i.id !== id));
    };

    window.addEventListener('xeenaps-teaching-updated', handleUpdate as EventListener);
    window.addEventListener(
      'xeenaps-teaching-deleted',
      handleDeleteEvent as EventListener
    );
    return () => {
      window.removeEventListener(
        'xeenaps-teaching-updated',
        handleUpdate as EventListener
      );
      window.removeEventListener(
        'xeenaps-teaching-deleted',
        handleDeleteEvent as EventListener
      );
    };
  }, []);

  const handleOpenCreate = (prefilledDate?: string) => {
    if (tourDemo.isActive) return;
    navigate('/teaching/new', {
      state: prefilledDate ? { prefilledDate } : undefined,
    });
  };

  const handleOpenSession = (item: TeachingItem) => {
    if (tourDemo.isActive) return;
    navigate(`/teaching/${item.id}`, { state: { item } });
  };

  const handleDelete = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    if (tourDemo.isActive) return;
    const confirmed = await showXeenapsDeleteConfirm(1);
    if (!confirmed) return;

    const prevCalendar = calendarItems;
    const prevTable = tableItems;
    setCalendarItems((prev) => prev.filter((i) => i.id !== id));
    setTableItems((prev) => prev.filter((i) => i.id !== id));

    const success = await deleteTeachingItem(id);
    if (success) {
      showXeenapsToast('success', 'Teaching session deleted.');
    } else {
      setCalendarItems(prevCalendar);
      setTableItems(prevTable);
      showXeenapsToast('error', 'Failed to delete teaching session.');
    }
  };

  const handleSearchSubmit = () => {
    if (tourDemo.isActive) return;
    setTablePage(1);
    setAppliedSearch(localSearch);
  };

  const handleStatusChange = (val: string) => {
    if (tourDemo.isActive) return;
    setTablePage(1);
    setStatusFilter(val || 'All');
  };

  const handleApplyRange = () => {
    if (tourDemo.isActive) return;
    setTablePage(1);
    setAppliedDateRange({ ...tempDateRange });
  };

  const handleResetFilters = () => {
    if (tourDemo.isActive) return;
    setLocalSearch('');
    setAppliedSearch('');
    setStatusFilter('All');
    setTempDateRange({ start: '', end: '' });
    setAppliedDateRange({ start: '', end: '' });
    setTablePage(1);
  };

  const effectiveViewMode = tourDemo.isActive ? tourDemo.viewMode : viewMode;
  const effectiveStatusFilter = tourDemo.isActive ? tourDemo.statusFilter : statusFilter;
  const effectiveCalendarItems = tourDemo.isActive ? tourDemo.sessions : calendarItems;
  const effectiveTableItems = tourDemo.isActive ? tourDemo.sessions : tableItems;
  const effectiveIsLoading = tourDemo.isActive ? false : isLoading;

  const calendarDays = useMemo(() => {
    const year = selectedMonth.getFullYear();
    const month = selectedMonth.getMonth();
    const totalDays = new Date(year, month + 1, 0).getDate();
    const startDay = new Date(year, month, 1).getDay();
    const days: (Date | null)[] = [];
    for (let i = 0; i < startDay; i++) days.push(null);
    for (let d = 1; d <= totalDays; d++) days.push(new Date(year, month, d));
    const trailing = (7 - (days.length % 7)) % 7;
    for (let i = 0; i < trailing; i++) days.push(null);
    return days;
  }, [selectedMonth]);

  const sessionsByDate = useMemo(() => {
    const map: Record<string, TeachingItem[]> = {};
    effectiveCalendarItems.forEach((item) => {
      const dateStr = item.teachingDate;
      if (!dateStr) return;
      if (!map[dateStr]) map[dateStr] = [];
      map[dateStr].push(item);
    });
    return map;
  }, [effectiveCalendarItems]);

  const dailySessions = useMemo(() => {
    if (!selectedDate) return [];
    const rawSessions = sessionsByDate[selectedDate] || [];
    return [...rawSessions].sort(
      (a, b) => timeToMinutes(a.startTime) - timeToMinutes(b.startTime)
    );
  }, [selectedDate, sessionsByDate]);

  const hasActiveFilters = Boolean(
    appliedSearch ||
      appliedDateRange.start ||
      appliedDateRange.end ||
      statusFilter !== 'All'
  );

  const statusDropdownOptions = useMemo(
    () => ['All', ...SESSION_STATUS_OPTIONS],
    []
  );

  const tableRangeStart =
    effectiveTableItems.length === 0 ? 0 : (tablePage - 1) * TABLE_PAGE_LIMIT + 1;
  const tableRangeEnd =
    (tablePage - 1) * TABLE_PAGE_LIMIT + effectiveTableItems.length;

  return (
    <div className="space-y-4 pb-20">
      {/* Header & Top Actions */}
      <div className="flex flex-wrap lg:flex-nowrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <h1 className="text-lg font-extrabold text-primary tracking-tight truncate">
            Teaching
          </h1>
          <TourTriggerButton
            tourId="teaching-directory"
            onClick={() => setIsTourHubOpen(true)}
            ariaLabel="Open Teaching guided tours"
          />
        </div>

        <div
          data-tour="teaching-top-actions"
          className="flex flex-wrap items-center justify-end gap-2 w-full sm:w-auto"
        >
          <div className="inline-flex bg-slate-100 p-1 rounded-xl border border-slate-200/80">
            <button
              type="button"
              onClick={() => {
                if (!tourDemo.isActive) setViewMode('calendar');
              }}
              className={`inline-flex items-center justify-center gap-1.5 min-h-10 px-3.5 py-2 rounded-lg text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                effectiveViewMode === 'calendar'
                  ? 'bg-primary text-white shadow-sm'
                  : 'text-slate-600 hover:text-primary'
              }`}
            >
              <CalendarDays className="w-4 h-4 shrink-0" />
              <span>Calendar View</span>
            </button>
            <button
              type="button"
              onClick={() => {
                if (tourDemo.isActive) return;
                setViewMode('table');
                setTablePage(1);
              }}
              className={`inline-flex items-center justify-center gap-1.5 min-h-10 px-3.5 py-2 rounded-lg text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                effectiveViewMode === 'table'
                  ? 'bg-primary text-white shadow-sm'
                  : 'text-slate-600 hover:text-primary'
              }`}
            >
              <Table2 className="w-4 h-4 shrink-0" />
              <span>Table View</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              if (!tourDemo.isActive) navigate('/teaching/report');
            }}
            className="inline-flex items-center justify-center min-h-11 px-4 py-2 rounded-xl border border-slate-200 bg-white hover:border-primary text-primary text-sm font-semibold transition-colors cursor-pointer shrink-0"
          >
            Report
          </button>

          <button
            type="button"
            onClick={() => handleOpenCreate()}
            className="inline-flex items-center justify-center gap-2 min-h-11 px-4 py-2 rounded-xl bg-primary hover:bg-primary-dark text-white text-sm font-bold transition-colors cursor-pointer shrink-0 shadow-sm"
          >
            <PlusIcon className="w-4 h-4 shrink-0" />
            <span>Add Session</span>
          </button>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div
        data-tour="teaching-filter-bar"
        className="bg-white border border-slate-200/80 rounded-2xl p-3.5 sm:p-4 space-y-3 shadow-sm"
      >
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-center">
          <div className="lg:col-span-5">
            <SmartSearchBox
              value={localSearch}
              onChange={(val) => {
                if (!tourDemo.isActive) setLocalSearch(val);
              }}
              onSearch={handleSearchSubmit}
              phrases={TEACHING_PHRASES}
              className="max-w-none w-full"
            />
          </div>

          <div className="lg:col-span-3">
            <CompactDropdown
              ariaLabel="Filter by status"
              value={effectiveStatusFilter}
              onChange={handleStatusChange}
              options={statusDropdownOptions}
              placeholder="Status"
              allowCustom={false}
              triggerClassName="min-h-11"
            />
          </div>

          <div className="lg:col-span-4 flex flex-wrap items-center gap-2">
            <input
              type="date"
              aria-label="From Date"
              value={tempDateRange.start}
              onChange={(e) => {
                if (tourDemo.isActive) return;
                setTempDateRange((prev) => ({ ...prev, start: e.target.value }));
              }}
              className="flex-1 min-w-0 min-h-11 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50/80 text-base font-normal tabular-nums text-slate-800 focus:outline-none focus:bg-white focus:border-primary focus:ring-2 focus:ring-primary/10 transition-colors"
            />
            <span className="text-xs font-medium text-slate-500">to</span>
            <input
              type="date"
              aria-label="Until Date"
              value={tempDateRange.end}
              onChange={(e) => {
                if (tourDemo.isActive) return;
                setTempDateRange((prev) => ({ ...prev, end: e.target.value }));
              }}
              className="flex-1 min-w-0 min-h-11 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50/80 text-base font-normal tabular-nums text-slate-800 focus:outline-none focus:bg-white focus:border-primary focus:ring-2 focus:ring-primary/10 transition-colors"
            />
            {(tempDateRange.start || tempDateRange.end) && (
              <button
                type="button"
                onClick={handleApplyRange}
                className="min-h-11 sm:min-h-10 px-3.5 py-2 rounded-xl bg-primary hover:bg-primary-dark text-white text-sm font-semibold transition-colors cursor-pointer"
              >
                Apply
              </button>
            )}
            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="min-h-11 sm:min-h-10 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-sm font-semibold transition-colors cursor-pointer"
              >
                Reset
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Main Content */}
      {effectiveIsLoading ? (
        effectiveViewMode === 'table' ? (
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <table className="w-full text-left border-collapse">
              <tbody>
                <TableSkeletonRows count={6} cols={6} />
              </tbody>
            </table>
          </div>
        ) : (
          <CardGridSkeleton count={6} />
        )
      ) : effectiveViewMode === 'table' ? (
        <div className="space-y-4">
          {effectiveTableItems.length === 0 ? (
            <div className="bg-white border border-dashed border-slate-200 rounded-2xl p-12 text-center space-y-3">
              <p className="text-base font-bold text-primary">
                No teaching sessions found
              </p>
              <p className="text-sm text-slate-500">
                Adjust your search filters or create a new teaching session.
              </p>
              <button
                type="button"
                onClick={() => handleOpenCreate()}
                className="inline-flex items-center justify-center gap-2 min-h-11 px-4 py-2 rounded-xl bg-primary hover:bg-primary-dark text-white text-sm font-bold transition-colors cursor-pointer"
              >
                <PlusIcon className="w-4 h-4 shrink-0" />
                <span>Add Session</span>
              </button>
            </div>
          ) : (
            <div className="bg-white border border-slate-200/80 rounded-2xl overflow-hidden shadow-sm">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50/90 border-b border-slate-200 text-xs font-bold text-primary">
                      <th className="px-4 py-3 text-center">Session</th>
                      <th className="px-4 py-3 text-center">Course &amp; Topic</th>
                      <th className="px-4 py-3 text-center">Schedule</th>
                      <th className="px-4 py-3 text-center">Attendance</th>
                      <th className="px-4 py-3 text-center">Status</th>
                      <th className="px-4 py-3 text-center">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {effectiveTableItems.map((item) => {
                      const colorMeta = getTeachingColorMeta(item.eventColor);
                      const sessionMeta = [item.courseCode, item.classGroup, item.mode]
                        .filter(Boolean)
                        .join(' · ');
                      const attendanceLabel =
                        item.plannedStudents > 0
                          ? `${item.totalStudentsPresent || 0}/${item.plannedStudents} (${item.attendancePercentage || 0}%)`
                          : `${item.totalStudentsPresent || 0} Present`;

                      return (
                        <tr
                          key={item.id}
                          onClick={() => handleOpenSession(item)}
                          className="hover:bg-slate-50/70 transition-colors cursor-pointer"
                        >
                          <td className="px-4 py-3.5 align-top">
                            <div className="space-y-1">
                              <div className="inline-flex items-center gap-2">
                                <span
                                  className={`w-2.5 h-2.5 rounded-full shrink-0 ${colorMeta.dotClass}`}
                                />
                                <span className="text-sm font-bold text-primary">
                                  {item.label || 'Untitled Session'}
                                </span>
                              </div>
                              {sessionMeta && (
                                <p className="text-xs text-slate-500">{sessionMeta}</p>
                              )}
                            </div>
                          </td>

                          <td className="px-4 py-3.5 align-top max-w-xs">
                            <div className="space-y-0.5">
                              <p className="text-sm font-bold text-slate-900 leading-snug">
                                {item.courseTitle || 'Untitled Course'}
                              </p>
                              {item.topic && (
                                <p className="text-xs text-slate-500 line-clamp-2">
                                  {item.topic}
                                </p>
                              )}
                            </div>
                          </td>

                          <td className="px-4 py-3.5 align-top">
                            <div className="space-y-0.5 text-sm">
                              <p className="font-normal tabular-nums text-slate-800">
                                {formatTeachingDate(item.teachingDate)}
                              </p>
                              <p className="text-xs font-normal tabular-nums text-slate-600">
                                {item.startTime} - {item.endTime}
                              </p>
                              {item.location && (
                                <p className="text-xs text-slate-400 truncate max-w-xs">
                                  {item.location}
                                </p>
                              )}
                            </div>
                          </td>

                          <td className="px-4 py-3.5 align-top">
                            <span className="text-sm font-normal tabular-nums text-slate-700">
                              {attendanceLabel}
                            </span>
                          </td>

                          <td className="px-4 py-3.5 align-top">
                            <span
                              className={`inline-flex items-center px-2.5 py-0.5 rounded-lg border text-xs font-semibold ${getTeachingStatusClass(
                                item.status
                              )}`}
                            >
                              {item.status || SessionStatus.PLANNED}
                            </span>
                          </td>

                          <td
                            onClick={(e) => e.stopPropagation()}
                            className="px-4 py-3.5 align-top text-right"
                          >
                            <div className="inline-flex items-center justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => handleOpenSession(item)}
                                className="inline-flex items-center justify-center gap-1.5 min-h-11 sm:min-h-10 px-3.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-primary text-sm font-semibold transition-colors cursor-pointer"
                              >
                                <ExternalLink className="w-4 h-4 shrink-0" />
                                <span>Open</span>
                              </button>
                              <button
                                type="button"
                                onClick={(e) => void handleDelete(e, item.id)}
                                className="inline-flex items-center justify-center gap-1.5 min-h-11 sm:min-h-10 px-3 py-1.5 rounded-xl border border-rose-200 bg-white text-rose-600 hover:bg-rose-50 text-sm font-semibold transition-colors cursor-pointer"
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

          {(effectiveTableItems.length > 0 || tablePage > 1) && (
            <div className="bg-white border border-slate-200 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-sm text-slate-600">
              <span className="font-normal tabular-nums">
                {effectiveTableItems.length > 0
                  ? `Showing ${tableRangeStart} to ${tableRangeEnd}`
                  : `Page ${tablePage}`}
              </span>
              <div className="flex items-center gap-2">
                {tablePage > 1 && (
                  <button
                    type="button"
                    onClick={() => setTablePage((p) => Math.max(1, p - 1))}
                    className="inline-flex items-center justify-center gap-1.5 min-h-11 sm:min-h-10 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-primary hover:border-primary text-sm font-semibold transition-colors cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4 shrink-0" />
                    <span>Previous</span>
                  </button>
                )}
                {!tourDemo.isActive && tableHasMore && (
                  <button
                    type="button"
                    onClick={() => setTablePage((p) => p + 1)}
                    className="inline-flex items-center justify-center gap-1.5 min-h-11 sm:min-h-10 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-primary hover:border-primary text-sm font-semibold transition-colors cursor-pointer"
                  >
                    <span>Next</span>
                    <ChevronRight className="w-4 h-4 shrink-0" />
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      ) : (
        /* CALENDAR VIEW */
        <div className="space-y-5">
          <div
            data-tour="teaching-calendar-grid"
            className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden shadow-sm"
          >
            <div className="px-4 md:px-6 py-4 bg-slate-50/70 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-lg font-extrabold text-primary tracking-tight">
                {MONTH_NAMES[selectedMonth.getMonth()]}{' '}
                <span className="font-semibold tabular-nums">
                  {selectedMonth.getFullYear()}
                </span>
              </h2>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (tourDemo.isActive) return;
                    setSelectedMonth(
                      new Date(
                        selectedMonth.getFullYear(),
                        selectedMonth.getMonth() - 1,
                        1
                      )
                    );
                  }}
                  className="inline-flex items-center justify-center gap-1.5 min-h-11 sm:min-h-10 px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:border-primary text-primary text-sm font-semibold transition-colors cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4 shrink-0" />
                  <span>Previous</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (tourDemo.isActive) return;
                    const today = new Date();
                    setSelectedMonth(today);
                    setSelectedDate(getLocalDateStr(today));
                  }}
                  className="inline-flex items-center justify-center min-h-11 sm:min-h-10 px-4 py-2 rounded-xl bg-white border border-slate-200 hover:border-primary text-primary text-sm font-semibold transition-colors cursor-pointer"
                >
                  Today
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (tourDemo.isActive) return;
                    setSelectedMonth(
                      new Date(
                        selectedMonth.getFullYear(),
                        selectedMonth.getMonth() + 1,
                        1
                      )
                    );
                  }}
                  className="inline-flex items-center justify-center gap-1.5 min-h-11 sm:min-h-10 px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:border-primary text-primary text-sm font-semibold transition-colors cursor-pointer"
                >
                  <span>Next</span>
                  <ChevronRight className="w-4 h-4 shrink-0" />
                </button>
              </div>
            </div>

            <div className="p-3 md:p-5">
              <div className="grid grid-cols-7 border-b border-slate-200 pb-2 mb-2">
                {WEEKDAYS.map((day) => (
                  <div
                    key={day}
                    className="text-center text-xs font-semibold text-slate-500"
                  >
                    {day}
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-7 border-t border-l border-slate-200 rounded-xl overflow-hidden">
                {calendarDays.map((date, idx) => {
                  if (!date) {
                    return (
                      <div
                        key={`pad-${idx}`}
                        className="bg-slate-50/50 min-h-20 md:min-h-28 border-r border-b border-slate-200"
                      />
                    );
                  }

                  const dateStr = getLocalDateStr(date);
                  const daySessions = sessionsByDate[dateStr] || [];
                  const isToday = dateStr === getLocalDateStr();
                  const isSelected = selectedDate === dateStr;

                  return (
                    <div
                      key={dateStr}
                      onClick={() => setSelectedDate(dateStr)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setSelectedDate(dateStr);
                        }
                      }}
                      className={`min-h-20 md:min-h-28 p-2 border-r border-b border-slate-200 cursor-pointer transition-colors flex flex-col justify-between ${
                        isSelected
                          ? 'bg-sky-50/70 ring-2 ring-inset ring-primary'
                          : 'bg-white hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span
                          className={`w-7 h-7 inline-flex items-center justify-center rounded-full text-sm font-normal tabular-nums ${
                            isToday
                              ? 'bg-primary text-white'
                              : isSelected
                              ? 'bg-sky-100 text-primary'
                              : 'text-slate-700'
                          }`}
                        >
                          {date.getDate()}
                        </span>
                        {daySessions.length > 0 && (
                          <span className="hidden md:inline text-xs font-normal tabular-nums text-slate-500">
                            {daySessions.length}
                          </span>
                        )}
                      </div>

                      <div className="mt-1.5 space-y-1">
                        <div className="flex flex-wrap gap-1">
                          {daySessions.slice(0, 4).map((s) => {
                            const colorMeta = getTeachingColorMeta(s.eventColor);
                            return (
                              <span
                                key={s.id}
                                className={`w-2 h-2 rounded-full shrink-0 ${colorMeta.dotClass}`}
                              />
                            );
                          })}
                        </div>
                        {daySessions.slice(0, 1).map((s) => (
                          <p
                            key={`${s.id}-lbl`}
                            className="hidden md:block text-xs font-medium text-slate-600 truncate"
                          >
                            {s.courseCode || s.label || s.courseTitle}
                          </p>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {selectedDate && (
            <div
              data-tour="teaching-daily-panel"
              className="bg-white border border-slate-200/80 rounded-2xl overflow-hidden shadow-sm"
            >
              <div className="px-5 py-4 bg-slate-50/70 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold text-primary">
                    {formatTeachingLongDate(selectedDate)}
                  </h3>
                  <p className="text-sm text-slate-500 font-normal tabular-nums">
                    {dailySessions.length} session
                    {dailySessions.length === 1 ? '' : 's'}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => handleOpenCreate(selectedDate)}
                  className="inline-flex items-center justify-center gap-2 min-h-11 sm:min-h-10 px-4 py-2 rounded-xl bg-primary hover:bg-primary-dark text-white text-sm font-bold transition-colors cursor-pointer"
                >
                  <PlusIcon className="w-4 h-4 shrink-0" />
                  <span>Add Session</span>
                </button>
              </div>

              <div className="p-4 space-y-3">
                {dailySessions.length === 0 ? (
                  <p className="text-sm text-slate-500 text-center py-6">
                    No teaching sessions scheduled for this date.
                  </p>
                ) : (
                  dailySessions.map((s) => {
                    const colorMeta = getTeachingColorMeta(s.eventColor);
                    const metaLine = [
                      s.institution,
                      s.faculty,
                      s.program,
                      s.classGroup,
                    ]
                      .filter(Boolean)
                      .join(' · ');

                    return (
                      <div
                        key={s.id}
                        onClick={() => handleOpenSession(s)}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            handleOpenSession(s);
                          }
                        }}
                        className="p-4 rounded-xl border border-slate-200 hover:border-primary/50 bg-white flex flex-col md:flex-row md:items-center justify-between gap-3 cursor-pointer transition-colors"
                      >
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`w-2.5 h-2.5 rounded-full shrink-0 ${colorMeta.dotClass}`}
                            />
                            <span className="text-sm font-normal tabular-nums text-primary">
                              {s.startTime} - {s.endTime}
                            </span>
                            <span className="text-sm font-semibold text-slate-600">
                              {s.label}
                            </span>
                          </div>
                          <h4 className="text-base font-bold text-slate-900 truncate">
                            {s.courseTitle || 'Untitled Course'}
                          </h4>
                          {metaLine && (
                            <p className="text-xs text-slate-500 truncate">{metaLine}</p>
                          )}
                        </div>

                        <div
                          onClick={(e) => e.stopPropagation()}
                          className="flex flex-wrap items-center gap-2 shrink-0"
                        >
                          <span
                            className={`px-2.5 py-1 rounded-lg border text-xs font-semibold ${getTeachingStatusClass(
                              s.status
                            )}`}
                          >
                            {s.status}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleOpenSession(s)}
                            className="inline-flex items-center justify-center gap-1.5 min-h-11 sm:min-h-10 px-3.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-primary text-sm font-semibold transition-colors cursor-pointer"
                          >
                            <ExternalLink className="w-4 h-4 shrink-0" />
                            <span>Open</span>
                          </button>
                          <button
                            type="button"
                            onClick={(e) => void handleDelete(e, s.id)}
                            className="inline-flex items-center justify-center gap-1.5 min-h-11 sm:min-h-10 px-3 py-1.5 rounded-xl border border-rose-200 bg-white text-rose-600 hover:bg-rose-50 text-sm font-semibold transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4 shrink-0" />
                            <span>Delete</span>
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Teaching Guided Tour Hub Modal */}
      <ModuleTourHubModal
        hubId="teaching"
        isOpen={isTourHubOpen}
        onClose={() => setIsTourHubOpen(false)}
      />
    </div>
  );
};

const TeachingMain: React.FC = () => {
  return (
    <React.Suspense fallback={<GlobalAppLoader />}>
      <Routes>
        <Route path="/" element={<TeachingDashboard />} />
        <Route path="/report" element={<TeachingReportPage />} />
        <Route path="/new" element={<TeachingDetail />} />
        <Route path="/:sessionId" element={<TeachingDetail />} />
        <Route path="/:sessionId/vault" element={<TeachingVault />} />
        <Route path="/:sessionId/questions" element={<AttachedQuestion />} />
      </Routes>
    </React.Suspense>
  );
};

export default TeachingMain;
