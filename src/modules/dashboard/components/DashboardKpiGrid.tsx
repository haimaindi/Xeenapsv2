import React from 'react';
import { BookOpen, FileCheck2, GraduationCap, Microscope } from 'lucide-react';
import { TracerSummaryStats } from '../utils/dashboardAggregator';

interface DashboardKpiGridProps {
  isLoading: boolean;
  totalLibraryCount: number;
  literatureCount: number;
  favoriteLibraryCount: number;
  dueReviewCount: number;
  overdueReviewCount: number;
  tracerStats: TracerSummaryStats;
  urgentTodoCount: number;
  totalPublications: number;
  publishedCount: number;
  upcomingTeachingCount: number;
  onOpenLibrary: () => void;
  onFocusReviews: () => void;
  onOpenResearch: () => void;
  onOpenPublications: () => void;
}

export const DashboardKpiGrid: React.FC<DashboardKpiGridProps> = ({
  isLoading,
  totalLibraryCount,
  literatureCount,
  favoriteLibraryCount,
  dueReviewCount,
  overdueReviewCount,
  tracerStats,
  urgentTodoCount,
  totalPublications,
  publishedCount,
  upcomingTeachingCount,
  onOpenLibrary,
  onFocusReviews,
  onOpenResearch,
  onOpenPublications,
}) => {
  if (isLoading) {
    return (
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 md:gap-4">
        {[0, 1, 2, 3].map((idx) => (
          <div
            key={idx}
            className="bg-white border border-slate-200 rounded-2xl p-4 md:p-5 space-y-3 animate-pulse"
          >
            <div className="flex items-center justify-between">
              <div className="h-3.5 w-24 bg-slate-100 rounded" />
              <div className="w-8 h-8 bg-slate-100 rounded-xl" />
            </div>
            <div className="h-7 w-16 bg-slate-100 rounded" />
            <div className="h-3 w-32 bg-slate-100 rounded" />
          </div>
        ))}
      </section>
    );
  }

  const cards = [
    {
      id: 'library',
      label: 'Library Collections',
      value: totalLibraryCount,
      meta: `${literatureCount} Literature · ${favoriteLibraryCount} Favorites`,
      icon: BookOpen,
      accentClass: 'bg-sky-50 text-primary',
      onClick: onOpenLibrary,
    },
    {
      id: 'reviews',
      label: 'Reviews Due',
      value: dueReviewCount,
      meta:
        overdueReviewCount > 0
          ? `${overdueReviewCount} overdue · Ready for active recall`
          : dueReviewCount > 0
          ? 'Scheduled for today'
          : 'All recall schedules up to date',
      icon: GraduationCap,
      accentClass:
        overdueReviewCount > 0
          ? 'bg-rose-50 text-rose-600'
          : 'bg-amber-50 text-amber-700',
      onClick: onFocusReviews,
    },
    {
      id: 'research',
      label: 'Research Pipeline',
      value: tracerStats.inProgress,
      meta:
        urgentTodoCount > 0
          ? `${tracerStats.completed} completed · ${urgentTodoCount} urgent to-dos`
          : `${tracerStats.completed} completed · ${tracerStats.total} total`,
      icon: Microscope,
      accentClass: 'bg-emerald-50 text-emerald-700',
      onClick: onOpenResearch,
    },
    {
      id: 'publications',
      label: 'Scholarly Output',
      value: totalPublications,
      meta: `${publishedCount} published · ${upcomingTeachingCount} upcoming teaching`,
      icon: FileCheck2,
      accentClass: 'bg-slate-100 text-slate-700',
      onClick: onOpenPublications,
    },
  ];

  return (
    <section className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 md:gap-4">
      {cards.map((card) => {
        const Icon = card.icon;
        return (
          <button
            key={card.id}
            type="button"
            onClick={card.onClick}
            className="bg-white border border-slate-200 hover:border-primary/40 hover:bg-slate-50/50 rounded-2xl p-4 md:p-5 text-left shadow-sm transition-colors cursor-pointer flex flex-col justify-between gap-3"
          >
            <div className="flex items-center justify-between gap-2 w-full">
              <span className="text-xs font-semibold text-slate-500 truncate">
                {card.label}
              </span>
              <span
                className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${card.accentClass}`}
              >
                <Icon className="w-4 h-4" />
              </span>
            </div>

            <div className="space-y-1">
              <p className="text-2xl md:text-3xl font-extrabold text-primary tracking-tight tabular-nums leading-none">
                {card.value}
              </p>
              <p className="text-xs text-slate-500 truncate tabular-nums">
                {card.meta}
              </p>
            </div>
          </button>
        );
      })}
    </section>
  );
};
