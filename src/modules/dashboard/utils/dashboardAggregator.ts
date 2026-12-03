import {
  ActivityItem,
  LibraryItem,
  LibraryType,
  PublicationItem,
  PublicationStatus,
  SessionStatus,
  TeachingItem,
  TracerProject,
  TracerStatus,
  TracerTodo,
} from '@logic/types';
import { getCurrentDeviceDate } from '@logic/utils';

export interface GrowthDatasetSeries {
  label: string;
  data: number[];
  borderColor: string;
  backgroundColor: string;
  tension: number;
  fill: boolean;
  pointRadius: number;
  pointHoverRadius: number;
  borderWidth: number;
}

export interface LibraryGrowthChartModel {
  labels: string[];
  datasets: GrowthDatasetSeries[];
  hasAnyData: boolean;
}

const LIBRARY_SERIES_CONFIG: Array<{
  type: LibraryType;
  color: string;
  fillColor: string;
  label: string;
}> = [
  {
    type: LibraryType.LITERATURE,
    color: '#004A74',
    fillColor: 'rgba(0, 74, 116, 0.08)',
    label: 'Literature',
  },
  {
    type: LibraryType.PERSONAL,
    color: '#D97706',
    fillColor: 'rgba(217, 119, 6, 0.08)',
    label: 'Personal',
  },
  {
    type: LibraryType.TASK,
    color: '#059669',
    fillColor: 'rgba(5, 150, 105, 0.08)',
    label: 'Task',
  },
  {
    type: LibraryType.OTHER,
    color: '#64748B',
    fillColor: 'rgba(100, 116, 139, 0.06)',
    label: 'Other',
  },
];

export const buildLibraryGrowthChartData = (
  libraryItems: LibraryItem[],
  isCumulative: boolean
): LibraryGrowthChartModel => {
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const now = new Date();
  const last12Months: Array<{ label: string; year: number; month: number }> = [];

  for (let i = 11; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    last12Months.push({
      label: `${months[d.getMonth()]} ${String(d.getFullYear()).slice(2)}`,
      year: d.getFullYear(),
      month: d.getMonth(),
    });
  }

  const windowStartTime = new Date(
    last12Months[0].year,
    last12Months[0].month,
    1,
    0,
    0,
    0,
    0
  ).getTime();

  const datasets: GrowthDatasetSeries[] = LIBRARY_SERIES_CONFIG.map((cfg) => {
    let baselineBeforeWindow = 0;
    const monthlyCounts = new Array<number>(12).fill(0);

    for (const item of libraryItems) {
      if (item.type !== cfg.type) continue;
      const d = new Date(item.createdAt);
      const time = d.getTime();
      if (Number.isNaN(time)) continue;

      if (time < windowStartTime) {
        baselineBeforeWindow += 1;
        continue;
      }

      const idx = last12Months.findIndex(
        (m) => m.year === d.getFullYear() && m.month === d.getMonth()
      );
      if (idx >= 0) {
        monthlyCounts[idx] += 1;
      }
    }

    let runningTotal = baselineBeforeWindow;
    const data = monthlyCounts.map((count) => {
      if (isCumulative) {
        runningTotal += count;
        return runningTotal;
      }
      return count;
    });

    return {
      label: cfg.label,
      data,
      borderColor: cfg.color,
      backgroundColor: cfg.fillColor,
      tension: 0.35,
      fill: true,
      pointRadius: 2,
      pointHoverRadius: 5,
      borderWidth: 2,
    };
  });

  const hasAnyData =
    libraryItems.length > 0 &&
    datasets.some((ds) => ds.data.some((val) => val > 0));

  return {
    labels: last12Months.map((m) => m.label),
    datasets,
    hasAnyData,
  };
};

export interface DistributionEntry {
  label: string;
  count: number;
  percent: number;
  isOthers?: boolean;
}

export interface DistributionSummary {
  total: number;
  entries: DistributionEntry[];
}

export const buildDistributionStats = (
  libraryItems: LibraryItem[],
  field: 'category' | 'topic',
  topN: number = 5
): DistributionSummary => {
  const counts: Record<string, number> = {};
  let total = 0;

  for (const item of libraryItems) {
    const raw = (item[field] || '').trim();
    if (!raw) continue;
    counts[raw] = (counts[raw] || 0) + 1;
    total += 1;
  }

  if (total === 0) {
    return { total: 0, entries: [] };
  }

  const sorted = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  const topEntries = sorted.slice(0, topN);
  const otherCount = sorted.slice(topN).reduce((sum, [, c]) => sum + c, 0);

  const entries: DistributionEntry[] = topEntries.map(([label, count]) => ({
    label,
    count,
    percent: Math.round((count / total) * 100),
  }));

  if (otherCount > 0) {
    entries.push({
      label: 'Others',
      count: otherCount,
      percent: Math.round((otherCount / total) * 100),
      isOthers: true,
    });
  }

  return { total, entries };
};

export interface PublicationStageRow {
  status: PublicationStatus;
  count: number;
  percent: number;
  barClass: string;
  textClass: string;
}

export interface PublicationPipelineStats {
  total: number;
  publishedCount: number;
  activeReviewCount: number;
  stages: PublicationStageRow[];
  latestPublished: PublicationItem | null;
}

const PUBLICATION_STAGE_ORDER: Array<{
  status: PublicationStatus;
  barClass: string;
  textClass: string;
}> = [
  { status: PublicationStatus.PUBLISHED, barClass: 'bg-emerald-600', textClass: 'text-emerald-700' },
  { status: PublicationStatus.ACCEPTED, barClass: 'bg-sky-600', textClass: 'text-sky-700' },
  { status: PublicationStatus.UNDER_REVIEW, barClass: 'bg-primary', textClass: 'text-primary' },
  { status: PublicationStatus.REVISION, barClass: 'bg-amber-500', textClass: 'text-amber-700' },
  { status: PublicationStatus.SUBMITTED, barClass: 'bg-slate-500', textClass: 'text-slate-700' },
  { status: PublicationStatus.DRAFT, barClass: 'bg-slate-400', textClass: 'text-slate-600' },
  { status: PublicationStatus.REJECTED, barClass: 'bg-rose-500', textClass: 'text-rose-700' },
];

export const buildPublicationPipelineStats = (
  publicationItems: PublicationItem[]
): PublicationPipelineStats => {
  const total = publicationItems.length;
  const counts: Record<string, number> = {};

  for (const item of publicationItems) {
    const key = item.status || PublicationStatus.DRAFT;
    counts[key] = (counts[key] || 0) + 1;
  }

  const stages: PublicationStageRow[] = PUBLICATION_STAGE_ORDER
    .map((cfg) => {
      const count = counts[cfg.status] || 0;
      return {
        status: cfg.status,
        count,
        percent: total > 0 ? Math.round((count / total) * 100) : 0,
        barClass: cfg.barClass,
        textClass: cfg.textClass,
      };
    })
    .filter((row) => row.count > 0);

  const publishedItems = publicationItems
    .filter((p) => p.status === PublicationStatus.PUBLISHED)
    .sort((a, b) => {
      const dateA = a.publicationDate || a.updatedAt || a.createdAt || '';
      const dateB = b.publicationDate || b.updatedAt || b.createdAt || '';
      return dateB.localeCompare(dateA);
    });

  const activeReviewCount =
    (counts[PublicationStatus.SUBMITTED] || 0) +
    (counts[PublicationStatus.UNDER_REVIEW] || 0) +
    (counts[PublicationStatus.REVISION] || 0) +
    (counts[PublicationStatus.ACCEPTED] || 0);

  return {
    total,
    publishedCount: counts[PublicationStatus.PUBLISHED] || 0,
    activeReviewCount,
    stages,
    latestPublished: publishedItems[0] || null,
  };
};

export interface TracerSummaryStats {
  total: number;
  inProgress: number;
  completed: number;
  onHold: number;
  avgProgress: number;
}

export const getTracerStats = (tracerProjects: TracerProject[]): TracerSummaryStats => {
  const total = tracerProjects.length;
  const completed = tracerProjects.filter((t) => t.status === TracerStatus.COMPLETED).length;
  const inProgress = tracerProjects.filter((t) => t.status === TracerStatus.IN_PROGRESS).length;
  const onHold = tracerProjects.filter((t) => t.status === TracerStatus.ON_HOLD).length;
  const activeSet = tracerProjects.filter((t) => t.status === TracerStatus.IN_PROGRESS);
  const avgProgress =
    activeSet.length > 0
      ? Math.round(activeSet.reduce((sum, t) => sum + (Number(t.progress) || 0), 0) / activeSet.length)
      : 0;

  return { total, inProgress, completed, onHold, avgProgress };
};

export const getUpcomingTeachingSessions = (
  teachingItems: TeachingItem[],
  limit: number = 5
): TeachingItem[] => {
  const todayStr = getCurrentDeviceDate();

  return teachingItems
    .filter((t) => {
      if (!t.teachingDate) return false;
      if (t.status === SessionStatus.CANCELLED) return false;
      return t.teachingDate.slice(0, 10) >= todayStr;
    })
    .sort((a, b) => {
      const dateCmp = a.teachingDate.slice(0, 10).localeCompare(b.teachingDate.slice(0, 10));
      if (dateCmp !== 0) return dateCmp;
      return (a.startTime || '').localeCompare(b.startTime || '');
    })
    .slice(0, limit);
};

export const getRecentActivities = (
  activityItems: ActivityItem[],
  limit: number = 5
): ActivityItem[] => {
  return [...activityItems]
    .sort((a, b) => {
      const dateA = a.startDate || a.createdAt || '';
      const dateB = b.startDate || b.createdAt || '';
      return dateB.localeCompare(dateA);
    })
    .slice(0, limit);
};

export const getRecentLibraryItems = (
  libraryItems: LibraryItem[],
  limit: number = 5
): LibraryItem[] => {
  return [...libraryItems]
    .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))
    .slice(0, limit);
};

export const sortUrgentTodos = (todos: TracerTodo[], limit: number = 5): TracerTodo[] => {
  return [...todos]
    .filter((t) => !t.isDone && Boolean(t.deadline))
    .sort((a, b) => (a.deadline || '').localeCompare(b.deadline || ''))
    .slice(0, limit);
};
