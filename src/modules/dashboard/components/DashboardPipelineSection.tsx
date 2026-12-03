import React, { useMemo, useState } from 'react';
import {
  Award,
  BookOpen,
  ChevronRight,
  ClipboardCheck,
  FileText,
} from 'lucide-react';
import { ActivityItem, LibraryItem, PublicationItem } from '@logic/types';
import { formatUserDate } from '@logic/utils';
import {
  getRecentActivities,
  getRecentLibraryItems,
  PublicationPipelineStats,
} from '../utils/dashboardAggregator';

interface DashboardPipelineSectionProps {
  isLoading: boolean;
  publicationStats: PublicationPipelineStats;
  libraryItems: LibraryItem[];
  activityItems: ActivityItem[];
  onOpenPublications: () => void;
  onOpenPublicationDetail: (item: PublicationItem) => void;
  onOpenLibrary: () => void;
  onOpenLibraryItem: (item: LibraryItem) => void;
  onOpenActivities: () => void;
  onOpenActivityDetail: (item: ActivityItem) => void;
}

export const DashboardPipelineSection: React.FC<DashboardPipelineSectionProps> = ({
  isLoading,
  publicationStats,
  libraryItems,
  activityItems,
  onOpenPublications,
  onOpenPublicationDetail,
  onOpenLibrary,
  onOpenLibraryItem,
  onOpenActivities,
  onOpenActivityDetail,
}) => {
  const [recentTab, setRecentTab] = useState<'collections' | 'portfolio'>('collections');

  const recentLibrary = useMemo(
    () => getRecentLibraryItems(libraryItems, 5),
    [libraryItems]
  );

  const recentActivities = useMemo(
    () => getRecentActivities(activityItems, 5),
    [activityItems]
  );

  return (
    <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
      {/* Left: Publication Pipeline */}
      <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-4 md:p-6 shadow-sm flex flex-col justify-between gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FileText className="w-4 h-4 text-primary shrink-0" />
            <h2 className="text-sm font-bold text-primary tracking-tight">
              Publication Status
            </h2>
          </div>

          <button
            type="button"
            onClick={onOpenPublications}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-primary text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>View Showcase</span>
            <ChevronRight className="w-3.5 h-3.5 shrink-0" />
          </button>
        </div>

        {isLoading ? (
          <div className="space-y-3 animate-pulse flex-1">
            {[0, 1, 2, 3].map((idx) => (
              <div key={idx} className="space-y-1.5">
                <div className="h-3 w-1/3 bg-slate-100 rounded" />
                <div className="h-2 w-full bg-slate-100 rounded-full" />
              </div>
            ))}
          </div>
        ) : publicationStats.total === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-6 text-center my-auto space-y-3">
            <p className="text-xs font-medium text-slate-500">
              No publication records yet. Track manuscripts from draft to published showcase.
            </p>
            <button
              type="button"
              onClick={onOpenPublications}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:border-primary text-primary text-xs font-semibold transition-colors cursor-pointer"
            >
              <span>Open Publications</span>
              <ChevronRight className="w-3.5 h-3.5 shrink-0" />
            </button>
          </div>
        ) : (
          <div className="space-y-4 flex-1 flex flex-col justify-between">
            <div className="space-y-2.5">
              {publicationStats.stages.map((stage) => (
                <div key={stage.status} className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className={`font-semibold ${stage.textClass}`}>
                      {stage.status}
                    </span>
                    <span className="text-slate-500 font-mono tabular-nums">
                      {stage.count} ({stage.percent}%)
                    </span>
                  </div>
                  <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${stage.barClass}`}
                      style={{ width: `${Math.max(4, stage.percent)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>

            <div className="pt-3 border-t border-slate-100">
              <p className="text-xs font-semibold text-slate-500 mb-1">
                Recent Achievement
              </p>
              {publicationStats.latestPublished ? (
                <button
                  type="button"
                  onClick={() => onOpenPublicationDetail(publicationStats.latestPublished!)}
                  className="w-full text-left group flex items-center justify-between gap-2 cursor-pointer"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 line-clamp-2 group-hover:text-primary transition-colors">
                      {publicationStats.latestPublished.title}
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                      {publicationStats.latestPublished.publisherName || 'Published'}
                      {publicationStats.latestPublished.publicationDate
                        ? ` · ${formatUserDate(publicationStats.latestPublished.publicationDate)}`
                        : publicationStats.latestPublished.year
                        ? ` · ${publicationStats.latestPublished.year}`
                        : ''}
                    </p>
                  </div>
                  <ChevronRight className="w-4 h-4 text-slate-300 group-hover:text-primary shrink-0 transition-colors" />
                </button>
              ) : (
                <p className="text-xs text-slate-400">
                  No published items yet.
                </p>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Right: Recent Collections / Recent Portfolio */}
      <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-4 md:p-6 shadow-sm flex flex-col justify-between gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center bg-slate-100 p-1 rounded-xl">
            <button
              type="button"
              onClick={() => setRecentTab('collections')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                recentTab === 'collections'
                  ? 'bg-white text-primary shadow-sm'
                  : 'text-slate-500 hover:text-primary'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5 shrink-0" />
              <span>Recent Collections</span>
            </button>
            <button
              type="button"
              onClick={() => setRecentTab('portfolio')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                recentTab === 'portfolio'
                  ? 'bg-white text-primary shadow-sm'
                  : 'text-slate-500 hover:text-primary'
              }`}
            >
              <ClipboardCheck className="w-3.5 h-3.5 shrink-0" />
              <span>Recent Portfolio</span>
            </button>
          </div>

          <button
            type="button"
            onClick={recentTab === 'collections' ? onOpenLibrary : onOpenActivities}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-primary text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>{recentTab === 'collections' ? 'All Collections' : 'Activities'}</span>
            <ChevronRight className="w-3.5 h-3.5 shrink-0" />
          </button>
        </div>

        {isLoading ? (
          <div className="divide-y divide-slate-100 animate-pulse">
            {[0, 1, 2, 3].map((idx) => (
              <div key={idx} className="py-3 space-y-2">
                <div className="h-3 w-36 bg-slate-100 rounded" />
                <div className="h-4 w-3/4 bg-slate-100 rounded" />
              </div>
            ))}
          </div>
        ) : recentTab === 'collections' ? (
          recentLibrary.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-6 text-center my-auto space-y-3">
              <p className="text-xs font-medium text-slate-500">
                No collections in your library yet.
              </p>
              <button
                type="button"
                onClick={onOpenLibrary}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:border-primary text-primary text-xs font-semibold transition-colors cursor-pointer"
              >
                <span>Open Library</span>
                <ChevronRight className="w-3.5 h-3.5 shrink-0" />
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 flex-1">
              {recentLibrary.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onOpenLibraryItem(item)}
                  className="w-full py-3 px-2 -mx-2 rounded-xl hover:bg-slate-50 text-left transition-colors cursor-pointer flex items-center justify-between gap-3 group"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 tabular-nums">
                      <span className="font-semibold text-primary">{item.type}</span>
                      {item.category && (
                        <>
                          <span className="text-slate-300" aria-hidden="true">·</span>
                          <span>{item.category}</span>
                        </>
                      )}
                      {item.topic && (
                        <>
                          <span className="text-slate-300" aria-hidden="true">·</span>
                          <span className="truncate max-w-xs">{item.topic}</span>
                        </>
                      )}
                      <span className="text-slate-300" aria-hidden="true">·</span>
                      <span>{formatUserDate(item.createdAt)}</span>
                    </div>
                    <h3 className="text-sm font-semibold text-slate-900 truncate group-hover:text-primary transition-colors">
                      {item.title || 'Untitled Collection'}
                    </h3>
                  </div>
                  <ChevronRight className="w-4 h-4 text-slate-300 group-hover:text-primary shrink-0 transition-colors" />
                </button>
              ))}
            </div>
          )
        ) : recentActivities.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-6 text-center my-auto space-y-3">
            <p className="text-xs font-medium text-slate-500">
              No portfolio activities recorded yet.
            </p>
            <button
              type="button"
              onClick={onOpenActivities}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:border-primary text-primary text-xs font-semibold transition-colors cursor-pointer"
            >
              <span>Open Activities</span>
              <ChevronRight className="w-3.5 h-3.5 shrink-0" />
            </button>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 flex-1">
            {recentActivities.map((a) => (
              <button
                key={a.id}
                type="button"
                onClick={() => onOpenActivityDetail(a)}
                className="w-full py-3 px-2 -mx-2 rounded-xl hover:bg-slate-50 text-left transition-colors cursor-pointer flex items-center justify-between gap-3 group"
              >
                <div className="w-9 h-9 rounded-xl bg-slate-100 text-primary flex items-center justify-center shrink-0">
                  <Award className="w-4 h-4" />
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 tabular-nums">
                    <span className="font-semibold text-primary">
                      {formatUserDate(a.startDate)}
                    </span>
                    {a.role && (
                      <>
                        <span className="text-slate-300" aria-hidden="true">·</span>
                        <span>{a.role}</span>
                      </>
                    )}
                    {a.level && (
                      <>
                        <span className="text-slate-300" aria-hidden="true">·</span>
                        <span>{a.level}</span>
                      </>
                    )}
                  </div>
                  <h3 className="text-sm font-semibold text-slate-900 truncate group-hover:text-primary transition-colors">
                    {a.eventName}
                  </h3>
                  {a.organizer && (
                    <p className="text-xs text-slate-500 truncate">{a.organizer}</p>
                  )}
                </div>
                <ChevronRight className="w-4 h-4 text-slate-300 group-hover:text-primary shrink-0 transition-colors" />
              </button>
            ))}
          </div>
        )}
      </div>
    </section>
  );
};
