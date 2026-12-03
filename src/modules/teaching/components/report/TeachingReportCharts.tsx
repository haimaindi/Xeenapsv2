import React, { useMemo } from 'react';
import {
  ArcElement,
  BarElement,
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
import { Bar, Doughnut, Line } from 'react-chartjs-2';
import { SessionMode, SessionStatus } from '@logic/types';
import {
  TeachingReportAggregation,
  TeachingReportIndicatorKey,
} from '../../utils/teachingReportAggregator';

ChartJS.register(
  CategoryScale,
  LinearScale,
  BarElement,
  ArcElement,
  PointElement,
  LineElement,
  Title,
  Tooltip,
  Legend,
  Filler
);

interface TeachingReportChartsProps {
  aggregation: TeachingReportAggregation;
  selectedIndicators: TeachingReportIndicatorKey[];
  dataTour?: string;
}

export const TeachingReportCharts: React.FC<TeachingReportChartsProps> = ({
  aggregation,
  selectedIndicators,
  dataTour,
}) => {
  const showCredits = selectedIndicators.includes('credits');
  const showSessions = selectedIndicators.includes('sessions');
  const showHours = selectedIndicators.includes('hours');

  const courseBarData = useMemo(() => {
    const topCourses = aggregation.courses.slice(0, 10);
    const labels = topCourses.map((c) => {
      const name = c.courseCode || c.courseTitle;
      const group = c.classGroup ? ` (${c.classGroup})` : '';
      const full = `${name}${group}`;
      return full.length > 24 ? `${full.slice(0, 22)}...` : full;
    });

    const datasets: Array<{
      label: string;
      data: number[];
      backgroundColor: string;
      borderRadius: number;
    }> = [];

    if (showCredits) {
      datasets.push({
        label: 'Total Credits',
        data: topCourses.map((c) => c.totalCredits),
        backgroundColor: '#004A74',
        borderRadius: 6,
      });
    }

    if (showSessions || !showCredits) {
      datasets.push({
        label: 'Completed Sessions',
        data: topCourses.map((c) => c.completedSessions),
        backgroundColor: '#0284C7',
        borderRadius: 6,
      });
      datasets.push({
        label: 'Total Sessions',
        data: topCourses.map((c) => c.totalSessions),
        backgroundColor: '#CBD5E1',
        borderRadius: 6,
      });
    }

    return { labels, datasets };
  }, [aggregation.courses, showCredits, showSessions]);

  const statusDoughnutData = useMemo(() => {
    const statuses = [
      SessionStatus.COMPLETED,
      SessionStatus.PLANNED,
      SessionStatus.RESCHEDULED,
      SessionStatus.SUBSTITUTED,
      SessionStatus.CANCELLED,
    ];
    return {
      labels: statuses,
      datasets: [
        {
          data: statuses.map((st) => aggregation.statusCounts[st] || 0),
          backgroundColor: ['#059669', '#EAB308', '#F97316', '#7C3AED', '#E11D48'],
          borderWidth: 1,
          borderColor: '#FFFFFF',
        },
      ],
    };
  }, [aggregation.statusCounts]);

  const modeDoughnutData = useMemo(() => {
    const modes = [SessionMode.OFFLINE, SessionMode.ONLINE, SessionMode.HYBRID];
    return {
      labels: modes,
      datasets: [
        {
          data: modes.map((m) => aggregation.modeCounts[m] || 0),
          backgroundColor: ['#004A74', '#0284C7', '#FED400'],
          borderWidth: 1,
          borderColor: '#FFFFFF',
        },
      ],
    };
  }, [aggregation.modeCounts]);

  const monthlyTrendData = useMemo(() => {
    const labels = aggregation.monthlyTrend.map((m) => m.label);
    if (showHours) {
      return {
        labels,
        datasets: [
          {
            label: 'Actual Hours',
            data: aggregation.monthlyTrend.map((m) => m.actualHours),
            borderColor: '#004A74',
            backgroundColor: 'rgba(0, 74, 116, 0.12)',
            fill: true,
            tension: 0.3,
          },
          {
            label: 'Planned Hours',
            data: aggregation.monthlyTrend.map((m) => m.plannedHours),
            borderColor: '#94A3B8',
            backgroundColor: 'rgba(148, 163, 184, 0.08)',
            borderDash: [5, 5],
            fill: false,
            tension: 0.3,
          },
        ],
      };
    }

    return {
      labels,
      datasets: [
        {
          label: 'Completed Sessions',
          data: aggregation.monthlyTrend.map((m) => m.completedCount),
          borderColor: '#059669',
          backgroundColor: 'rgba(5, 150, 105, 0.12)',
          fill: true,
          tension: 0.3,
        },
        {
          label: 'Scheduled Sessions',
          data: aggregation.monthlyTrend.map((m) => m.sessionCount),
          borderColor: '#004A74',
          backgroundColor: 'rgba(0, 74, 116, 0.06)',
          fill: false,
          tension: 0.3,
        },
      ],
    };
  }, [aggregation.monthlyTrend, showHours]);

  const barOptions = useMemo(
    () => ({
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {
          position: 'bottom' as const,
          labels: { boxWidth: 12, font: { size: 11 } },
        },
        datalabels: { display: false },
      },
      scales: {
        y: { beginAtZero: true, ticks: { precision: 0, font: { size: 11 } } },
        x: { ticks: { font: { size: 10 } } },
      },
    }),
    []
  );

  const doughnutOptions = useMemo(
    () => ({
      responsive: true,
      maintainAspectRatio: false,
      cutout: '62%',
      plugins: {
        legend: {
          position: 'bottom' as const,
          labels: { boxWidth: 10, font: { size: 11 } },
        },
        datalabels: { display: false },
      },
    }),
    []
  );

  const lineOptions = useMemo(
    () => ({
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {
          position: 'bottom' as const,
          labels: { boxWidth: 12, font: { size: 11 } },
        },
        datalabels: { display: false },
      },
      scales: {
        y: { beginAtZero: true, ticks: { font: { size: 11 } } },
        x: { ticks: { font: { size: 11 } } },
      },
    }),
    []
  );

  if (aggregation.sessions.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center">
        <p className="text-sm font-semibold text-slate-600">
          No chart data available for the selected filters.
        </p>
      </div>
    );
  }

  return (
    <div data-tour={dataTour} className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      <div className="lg:col-span-6 bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3 shadow-sm">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-base font-bold text-primary leading-snug">
            {showCredits ? 'Credits & Sessions by Course' : 'Sessions by Course'}
          </h3>
          <span className="text-xs font-normal tabular-nums text-slate-500">
            Top {Math.min(10, aggregation.courses.length)}
          </span>
        </div>
        <div className="h-64">
          <Bar data={courseBarData} options={barOptions} />
        </div>
      </div>

      <div className="lg:col-span-6 bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3 shadow-sm">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-base font-bold text-primary leading-snug">
            {showHours ? 'Monthly Teaching Hours' : 'Monthly Session Activity'}
          </h3>
          <span className="text-xs font-normal tabular-nums text-slate-500">
            {aggregation.monthlyTrend.length} month
            {aggregation.monthlyTrend.length === 1 ? '' : 's'}
          </span>
        </div>
        <div className="h-64">
          <Line data={monthlyTrendData} options={lineOptions} />
        </div>
      </div>

      <div className="lg:col-span-6 bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3 shadow-sm">
        <h3 className="text-base font-bold text-primary leading-snug">
          Session Status Distribution
        </h3>
        <div className="h-60">
          <Doughnut data={statusDoughnutData} options={doughnutOptions} />
        </div>
      </div>

      <div className="lg:col-span-6 bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3 shadow-sm">
        <h3 className="text-base font-bold text-primary leading-snug">
          Delivery Mode Distribution
        </h3>
        <div className="h-60">
          <Doughnut data={modeDoughnutData} options={doughnutOptions} />
        </div>
      </div>
    </div>
  );
};

export default TeachingReportCharts;
