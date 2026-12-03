import React, { useMemo, useState } from 'react';
import {
  CategoryScale,
  Chart as ChartJS,
  Filler,
  Legend,
  LinearScale,
  LineElement,
  PointElement,
  Title,
  Tooltip,
} from 'chart.js';
import { Line } from 'react-chartjs-2';
import { BarChart3, Layers, TrendingUp } from 'lucide-react';
import { LibraryItem } from '@logic/types';
import { useViewport } from '@logic/hooks/useViewport';
import {
  buildDistributionStats,
  buildLibraryGrowthChartData,
} from '../utils/dashboardAggregator';

ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Title,
  Tooltip,
  Legend,
  Filler
);

interface DashboardAnalyticsSectionProps {
  isLoading: boolean;
  libraryItems: LibraryItem[];
  onOpenAddCollection: () => void;
}

export const DashboardAnalyticsSection: React.FC<DashboardAnalyticsSectionProps> = ({
  isLoading,
  libraryItems,
  onOpenAddCollection,
}) => {
  const { isMobile } = useViewport();
  const [isCumulative, setIsCumulative] = useState(true);
  const [distributionField, setDistributionField] = useState<'category' | 'topic'>('category');

  const growthChart = useMemo(
    () => buildLibraryGrowthChartData(libraryItems, isCumulative),
    [libraryItems, isCumulative]
  );

  const distribution = useMemo(
    () => buildDistributionStats(libraryItems, distributionField, 5),
    [libraryItems, distributionField]
  );

  return (
    <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
      {/* Left: Library Growth Trend */}
      <div className="lg:col-span-8 bg-white border border-slate-200 rounded-2xl p-4 md:p-6 shadow-sm flex flex-col justify-between gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-primary shrink-0" />
              <h2 className="text-sm font-bold text-primary tracking-tight">
                Library Growth
              </h2>
            </div>

            <div className="inline-flex items-center bg-slate-100 p-1 rounded-xl">
              <button
                type="button"
                onClick={() => setIsCumulative(true)}
                className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  isCumulative
                    ? 'bg-primary text-white shadow-sm'
                    : 'text-slate-500 hover:text-primary'
                }`}
              >
                Cumulative
              </button>
              <button
                type="button"
                onClick={() => setIsCumulative(false)}
                className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  !isCumulative
                    ? 'bg-primary text-white shadow-sm'
                    : 'text-slate-500 hover:text-primary'
                }`}
              >
                Monthly
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-medium text-slate-600">
            {growthChart.datasets.map((ds) => (
              <div key={ds.label} className="inline-flex items-center gap-1.5">
                <span
                  className="w-2.5 h-2.5 rounded-sm shrink-0"
                  style={{ backgroundColor: ds.borderColor }}
                />
                <span>{ds.label}</span>
              </div>
            ))}
          </div>
        </div>

        {isLoading ? (
          <div className="h-56 md:h-64 w-full rounded-xl bg-slate-50 animate-pulse" />
        ) : !growthChart.hasAnyData ? (
          <div className="h-56 md:h-64 rounded-xl border border-dashed border-slate-200 bg-slate-50/70 flex flex-col items-center justify-center p-6 text-center gap-3">
            <p className="text-xs font-medium text-slate-500">
              No library growth data recorded yet. Add your first collection to visualize trends over the past 12 months.
            </p>
            <button
              type="button"
              onClick={onOpenAddCollection}
              className="px-3.5 py-2 rounded-xl bg-primary hover:bg-primary-dark text-white text-xs font-semibold transition-colors cursor-pointer"
            >
              Add Collection
            </button>
          </div>
        ) : (
          <div className={`${isMobile ? 'h-52' : 'h-64'} w-full`}>
            <Line
              data={{
                labels: growthChart.labels,
                datasets: growthChart.datasets,
              }}
              options={{
                responsive: true,
                maintainAspectRatio: false,
                interaction: {
                  mode: 'index',
                  intersect: false,
                },
                plugins: {
                  legend: { display: false },
                  ...({ datalabels: { display: false } } as Record<string, unknown>),
                  tooltip: {
                    backgroundColor: '#0F172A',
                    titleFont: { size: 11, weight: 'bold' },
                    bodyFont: { size: 12 },
                    padding: 10,
                    cornerRadius: 8,
                    displayColors: true,
                  },
                },
                scales: {
                  y: {
                    beginAtZero: true,
                    border: { display: false },
                    grid: { color: '#F1F5F9' },
                    ticks: {
                      precision: 0,
                      font: { size: 11 },
                      color: '#64748B',
                    },
                  },
                  x: {
                    border: { display: false },
                    grid: { display: false },
                    ticks: {
                      maxRotation: 0,
                      autoSkip: true,
                      maxTicksLimit: isMobile ? 6 : 12,
                      font: { size: 11 },
                      color: '#64748B',
                    },
                  },
                },
              }}
            />
          </div>
        )}
      </div>

      {/* Right: Category / Topic Distribution */}
      <div className="lg:col-span-4 bg-white border border-slate-200 rounded-2xl p-4 md:p-6 shadow-sm flex flex-col justify-between gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-primary shrink-0" />
            <h2 className="text-sm font-bold text-primary tracking-tight">
              Distribution
            </h2>
          </div>

          <div className="inline-flex items-center bg-slate-100 p-1 rounded-xl">
            <button
              type="button"
              onClick={() => setDistributionField('category')}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                distributionField === 'category'
                  ? 'bg-white text-primary shadow-sm'
                  : 'text-slate-500 hover:text-primary'
              }`}
            >
              Categories
            </button>
            <button
              type="button"
              onClick={() => setDistributionField('topic')}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                distributionField === 'topic'
                  ? 'bg-white text-primary shadow-sm'
                  : 'text-slate-500 hover:text-primary'
              }`}
            >
              Topics
            </button>
          </div>
        </div>

        {isLoading ? (
          <div className="space-y-3.5 animate-pulse flex-1">
            {[0, 1, 2, 3, 4].map((idx) => (
              <div key={idx} className="space-y-1.5">
                <div className="h-3 w-1/2 bg-slate-100 rounded" />
                <div className="h-2 w-full bg-slate-100 rounded-full" />
              </div>
            ))}
          </div>
        ) : distribution.entries.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-6 text-center my-auto space-y-2">
            <BarChart3 className="w-5 h-5 text-slate-400 mx-auto" />
            <p className="text-xs font-medium text-slate-500">
              No {distributionField === 'category' ? 'categories' : 'topics'} recorded yet.
            </p>
          </div>
        ) : (
          <div className="space-y-3 flex-1 flex flex-col justify-center">
            {distribution.entries.map((entry) => (
              <div key={entry.label} className="space-y-1">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span
                    className={`font-semibold truncate ${
                      entry.isOthers ? 'text-slate-500' : 'text-slate-800'
                    }`}
                  >
                    {entry.label}
                  </span>
                  <span className="text-slate-500 font-mono tabular-nums shrink-0">
                    {entry.count} ({entry.percent}%)
                  </span>
                </div>
                <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      entry.isOthers ? 'bg-slate-400' : 'bg-primary'
                    }`}
                    style={{ width: `${Math.max(4, entry.percent)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
};
