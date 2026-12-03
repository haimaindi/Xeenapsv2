import React, { useCallback, useEffect, useMemo, useState } from 'react';
// @ts-ignore
import { useNavigate } from 'react-router-dom';
import { ChevronLeft, FileSpreadsheet, FileText } from 'lucide-react';
import { TeachingItem } from '@logic/types';
import { fetchAllTeachingForReport } from '@logic/services/TeachingService';
import { useAsyncWorkflow } from '@logic/hooks/useAsyncWorkflow';
import { useRouteTourStarter } from '@logic/hooks/useRouteTourStarter';
import { showXeenapsToast } from '@logic/utils/toastUtils';
import { CardGridSkeleton } from '@ui/components/common/LoadingComponents';
import TourTriggerButton from '@ui/components/common/TourTriggerButton';
import ModuleTourHubModal from '@ui/components/common/ModuleTourHubModal';
import {
  aggregateTeachingReport,
  ALL_INDICATOR_KEYS,
  ALL_SECTION_KEYS,
  EMPTY_REPORT_CONTEXT_FILTERS,
  extractReportFilterOptions,
  filterTeachingItemsForReport,
  resolvePeriodPresetRange,
  TeachingReportContextFilters,
  TeachingReportIndicatorKey,
  TeachingReportPeriodPreset,
  TeachingReportSectionKey,
} from './utils/teachingReportAggregator';
import {
  exportTeachingReportToPdf,
  exportTeachingReportToXlsx,
} from './utils/teachingReportExportService';
import TeachingReportFilters from './components/report/TeachingReportFilters';
import TeachingReportIndicatorSelector from './components/report/TeachingReportIndicatorSelector';
import TeachingReportCharts from './components/report/TeachingReportCharts';
import TeachingReportTables from './components/report/TeachingReportTables';
import {
  TEACHING_REPORT_TOUR_IDS,
  useTeachingReportTourDemo,
} from './useTeachingTourDemo';

const PERIOD_LABEL_MAP: Record<TeachingReportPeriodPreset, string> = {
  this_month: 'This Month',
  last_6_months: 'Last 6 Months',
  this_year: 'This Year',
  all_time: 'All Time',
  custom: 'Custom Range',
};

const TeachingReportPage: React.FC = () => {
  const navigate = useNavigate();
  const workflow = useAsyncWorkflow(30000);
  const tourDemo = useTeachingReportTourDemo();
  const [isTourHubOpen, setIsTourHubOpen] = useState(false);

  useRouteTourStarter(TEACHING_REPORT_TOUR_IDS);

  const initialRange = useMemo(() => resolvePeriodPresetRange('last_6_months'), []);
  const [periodPreset, setPeriodPreset] =
    useState<TeachingReportPeriodPreset>('last_6_months');
  const [startDate, setStartDate] = useState<string>(initialRange.startDate);
  const [endDate, setEndDate] = useState<string>(initialRange.endDate);

  const [contextFilters, setContextFilters] = useState<TeachingReportContextFilters>(
    EMPTY_REPORT_CONTEXT_FILTERS
  );
  const [selectedSections, setSelectedSections] = useState<TeachingReportSectionKey[]>(
    () => [...ALL_SECTION_KEYS]
  );
  const [selectedIndicators, setSelectedIndicators] = useState<
    TeachingReportIndicatorKey[]
  >(() => [...ALL_INDICATOR_KEYS]);

  const [rawItems, setRawItems] = useState<TeachingItem[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isExportingXlsx, setIsExportingXlsx] = useState<boolean>(false);
  const [isExportingPdf, setIsExportingPdf] = useState<boolean>(false);

  const loadReportData = useCallback(() => {
    if (tourDemo.isActive) {
      setIsLoading(false);
      return;
    }
    workflow.execute(
      async (signal) => {
        setIsLoading(true);
        const items = await fetchAllTeachingForReport(
          startDate || undefined,
          endDate || undefined,
          signal
        );
        setRawItems(items);
      },
      () => setIsLoading(false),
      () => setIsLoading(false)
    );
  }, [startDate, endDate, workflow.execute, tourDemo.isActive]);

  useEffect(() => {
    loadReportData();
  }, [loadReportData]);

  useEffect(() => {
    const handleUpdate = (e: Event) => {
      const updated = (e as CustomEvent<TeachingItem>).detail;
      if (!updated?.id) return;
      setRawItems((prev) => {
        const exists = prev.some((i) => i.id === updated.id);
        return exists
          ? prev.map((i) => (i.id === updated.id ? updated : i))
          : [updated, ...prev];
      });
    };

    const handleDelete = (e: Event) => {
      const deletedId = (e as CustomEvent<string>).detail;
      if (!deletedId) return;
      setRawItems((prev) => prev.filter((i) => i.id !== deletedId));
    };

    window.addEventListener('xeenaps-teaching-updated', handleUpdate as EventListener);
    window.addEventListener('xeenaps-teaching-deleted', handleDelete as EventListener);
    return () => {
      window.removeEventListener('xeenaps-teaching-updated', handleUpdate as EventListener);
      window.removeEventListener('xeenaps-teaching-deleted', handleDelete as EventListener);
    };
  }, []);

  const handleSelectPreset = (preset: TeachingReportPeriodPreset) => {
    setPeriodPreset(preset);
    const range = resolvePeriodPresetRange(preset);
    setStartDate(range.startDate);
    setEndDate(range.endDate);
  };

  const handleChangeDateRange = (nextStart: string, nextEnd: string) => {
    setPeriodPreset('custom');
    setStartDate(nextStart);
    setEndDate(nextEnd);
  };

  const handleResetFilters = () => {
    setContextFilters(EMPTY_REPORT_CONTEXT_FILTERS);
  };

  const effectiveRawItems = tourDemo.isActive ? tourDemo.sessions : rawItems;
  const effectiveSelectedSections = tourDemo.isActive
    ? tourDemo.selectedSections
    : selectedSections;
  const effectiveSelectedIndicators = tourDemo.isActive
    ? tourDemo.selectedIndicators
    : selectedIndicators;
  const effectiveIsLoading = tourDemo.isActive ? false : isLoading;

  const filterOptions = useMemo(
    () => extractReportFilterOptions(effectiveRawItems),
    [effectiveRawItems]
  );

  const filteredItems = useMemo(
    () => filterTeachingItemsForReport(effectiveRawItems, contextFilters),
    [effectiveRawItems, contextFilters]
  );

  const aggregation = useMemo(
    () => aggregateTeachingReport(filteredItems),
    [filteredItems]
  );

  const canExport =
    !effectiveIsLoading &&
    effectiveSelectedSections.length > 0 &&
    effectiveSelectedIndicators.length > 0 &&
    filteredItems.length > 0;

  const handleExportXlsx = async () => {
    if (tourDemo.isActive) return;
    if (
      effectiveSelectedSections.length === 0 ||
      effectiveSelectedIndicators.length === 0
    ) {
      showXeenapsToast('warning', 'Select at least one section and one indicator.');
      return;
    }
    setIsExportingXlsx(true);
    try {
      await exportTeachingReportToXlsx({
        aggregation,
        selectedSections: effectiveSelectedSections,
        selectedIndicators: effectiveSelectedIndicators,
        periodLabel: PERIOD_LABEL_MAP[periodPreset],
        startDate,
        endDate,
        contextFilters,
      });
      showXeenapsToast('success', 'Teaching report exported to Excel.');
    } catch {
      showXeenapsToast('error', 'Failed to export Excel report.');
    } finally {
      setIsExportingXlsx(false);
    }
  };

  const handleExportPdf = async () => {
    if (tourDemo.isActive) return;
    if (
      effectiveSelectedSections.length === 0 ||
      effectiveSelectedIndicators.length === 0
    ) {
      showXeenapsToast('warning', 'Select at least one section and one indicator.');
      return;
    }
    setIsExportingPdf(true);
    try {
      await exportTeachingReportToPdf({
        aggregation,
        selectedSections: effectiveSelectedSections,
        selectedIndicators: effectiveSelectedIndicators,
        periodLabel: PERIOD_LABEL_MAP[periodPreset],
        startDate,
        endDate,
        contextFilters,
      });
      showXeenapsToast('success', 'Teaching report exported to PDF.');
    } catch {
      showXeenapsToast('error', 'Failed to export PDF report.');
    } finally {
      setIsExportingPdf(false);
    }
  };

  const hasInd = (key: TeachingReportIndicatorKey) =>
    effectiveSelectedIndicators.includes(key);
  const hasSec = (key: TeachingReportSectionKey) =>
    effectiveSelectedSections.includes(key);

  const kpiCards = useMemo(() => {
    const cards: Array<{ label: string; value: string; sub: string }> = [
      {
        label: 'Unique Courses',
        value: String(aggregation.kpis.uniqueCoursesCount),
        sub: 'Distinct course & class groups',
      },
    ];

    if (hasInd('credits')) {
      cards.push({
        label: 'Total Credits',
        value: `${aggregation.kpis.totalCredits}`,
        sub: `Theory ${aggregation.kpis.totalTheoryCredits} · Practical ${aggregation.kpis.totalPracticalCredits}`,
      });
    }

    if (hasInd('sessions')) {
      cards.push({
        label: 'Session Realization',
        value: `${aggregation.kpis.completedSessions} / ${aggregation.kpis.totalSessions}`,
        sub: `${aggregation.kpis.realizationPct}% completed · ${aggregation.kpis.plannedSessions} planned`,
      });
    }

    if (hasInd('hours')) {
      cards.push({
        label: 'Teaching Hours',
        value: `${aggregation.kpis.actualHours} hrs`,
        sub: `Planned ${aggregation.kpis.plannedHours} hrs`,
      });
    }

    if (hasInd('attendance')) {
      cards.push({
        label: 'Average Attendance',
        value: `${aggregation.kpis.averageAttendancePct}%`,
        sub: `${aggregation.kpis.attendanceTrackedSessions} tracked sessions`,
      });
    }

    if (hasInd('evidence')) {
      cards.push({
        label: 'Evidence Readiness',
        value: `${aggregation.kpis.evidenceReadinessPct}%`,
        sub: `${aggregation.kpis.coursesWithSkCount}/${aggregation.kpis.uniqueCoursesCount} courses with SK`,
      });
    }

    return cards;
  }, [aggregation.kpis, effectiveSelectedIndicators]);

  return (
    <div className="space-y-4 pb-20">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => navigate('/teaching')}
            className="inline-flex items-center justify-center gap-1.5 min-h-11 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:border-primary text-sm font-semibold text-primary transition-colors cursor-pointer shrink-0 shadow-sm"
          >
            <ChevronLeft className="w-4 h-4 shrink-0" />
            <span>Back</span>
          </button>

          <div className="flex items-center gap-2 min-w-0">
            <h1 className="text-lg font-extrabold text-primary tracking-tight truncate">
              Teaching Workload Report
            </h1>
            <TourTriggerButton
              tourId="teaching-workload-report"
              onClick={() => setIsTourHubOpen(true)}
              ariaLabel="Open Teaching guided tours"
            />
          </div>
        </div>

        <div
          data-tour="teaching-report-exports"
          className="flex flex-wrap items-center gap-2 shrink-0"
        >
          <button
            type="button"
            disabled={!canExport || isExportingXlsx}
            onClick={() => void handleExportXlsx()}
            className="inline-flex items-center justify-center gap-2 min-h-11 px-4 py-2 rounded-xl border border-slate-200 bg-white hover:border-primary text-primary text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed shadow-sm"
          >
            <FileSpreadsheet className="w-4 h-4 shrink-0" />
            <span>{isExportingXlsx ? 'Exporting...' : 'Export .xlsx'}</span>
          </button>

          <button
            type="button"
            disabled={!canExport || isExportingPdf}
            onClick={() => void handleExportPdf()}
            className="inline-flex items-center justify-center gap-2 min-h-11 px-4 py-2 rounded-xl bg-primary hover:bg-primary-dark text-white text-sm font-bold transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed shadow-sm"
          >
            <FileText className="w-4 h-4 shrink-0" />
            <span>{isExportingPdf ? 'Exporting...' : 'Export .pdf'}</span>
          </button>
        </div>
      </div>

      <TeachingReportFilters
        dataTour="teaching-report-filters"
        periodPreset={periodPreset}
        startDate={startDate}
        endDate={endDate}
        onSelectPreset={handleSelectPreset}
        onChangeDateRange={handleChangeDateRange}
        contextFilters={contextFilters}
        filterOptions={filterOptions}
        onUpdateContextFilters={setContextFilters}
        onResetAll={handleResetFilters}
        totalLoadedCount={effectiveRawItems.length}
        filteredCount={filteredItems.length}
      />

      <TeachingReportIndicatorSelector
        dataTour="teaching-report-indicators"
        selectedSections={effectiveSelectedSections}
        selectedIndicators={effectiveSelectedIndicators}
        onChangeSections={setSelectedSections}
        onChangeIndicators={setSelectedIndicators}
        forcedExpanded={tourDemo.isActive ? tourDemo.demoExpanded : undefined}
      />

      {effectiveIsLoading ? (
        <CardGridSkeleton count={6} />
      ) : (
        <div className="space-y-4">
          {effectiveSelectedSections.length === 0 && (
            <div className="bg-white border border-dashed border-slate-200 rounded-2xl p-10 text-center space-y-2">
              <p className="text-sm font-bold text-primary">No report sections selected</p>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Select at least one section above to view analysis and download reports.
              </p>
            </div>
          )}

          {hasSec('kpi') && (
            <div
              data-tour="teaching-report-kpis"
              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5"
            >
              {kpiCards.map((card) => (
                <div
                  key={card.label}
                  className="bg-white border border-slate-200 rounded-2xl p-4 space-y-1 shadow-sm"
                >
                  <p className="text-xs font-semibold text-slate-500">
                    {card.label}
                  </p>
                  <p className="text-2xl font-semibold text-primary tabular-nums">
                    {card.value}
                  </p>
                  <p className="text-xs font-normal text-slate-500 tabular-nums">
                    {card.sub}
                  </p>
                </div>
              ))}
            </div>
          )}

          {hasSec('charts') && (
            <TeachingReportCharts
              dataTour="teaching-report-charts"
              aggregation={aggregation}
              selectedIndicators={effectiveSelectedIndicators}
            />
          )}

          {(hasSec('courseMatrix') || hasSec('sessionLog')) && (
            <TeachingReportTables
              dataTour="teaching-report-tables"
              aggregation={aggregation}
              selectedIndicators={effectiveSelectedIndicators}
              showCourseMatrix={hasSec('courseMatrix')}
              showSessionLog={hasSec('sessionLog')}
              onOpenSession={(sessionId) => navigate(`/teaching/${sessionId}`)}
            />
          )}
        </div>
      )}

      <ModuleTourHubModal
        hubId="teaching"
        isOpen={isTourHubOpen}
        onClose={() => setIsTourHubOpen(false)}
      />
    </div>
  );
};

export default TeachingReportPage;
