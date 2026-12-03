import React, { useState } from 'react';
import {
  BookOpenCheck,
  CalendarClock,
  ChevronRight,
  GraduationCap,
  MapPin,
  Target,
} from 'lucide-react';
import { DueReviewItem, LibraryItem, TeachingItem, TracerTodo } from '@logic/types';
import { getUrgencyLabel } from '@logic/services/NotificationService';
import { formatUserDate } from '@logic/utils';

interface DashboardActionQueueProps {
  isLoadingReviews: boolean;
  isLoadingSchedule: boolean;
  dueReviews: DueReviewItem[];
  libraryItems: LibraryItem[];
  upcomingTeaching: TeachingItem[];
  urgentTodos: TracerTodo[];
  onOpenReview: (rev: DueReviewItem, matchedLib?: LibraryItem) => void;
  onOpenTeaching: (session: TeachingItem) => void;
  onOpenTodo: (todo: TracerTodo) => void;
  onViewAllLibrary: () => void;
  onViewAllTeaching: () => void;
  onViewAllResearch: () => void;
}

export const DashboardActionQueue: React.FC<DashboardActionQueueProps> = ({
  isLoadingReviews,
  isLoadingSchedule,
  dueReviews,
  libraryItems,
  upcomingTeaching,
  urgentTodos,
  onOpenReview,
  onOpenTeaching,
  onOpenTodo,
  onViewAllLibrary,
  onViewAllTeaching,
  onViewAllResearch,
}) => {
  const [agendaTab, setAgendaTab] = useState<'teaching' | 'todos'>('teaching');

  return (
    <section
      id="dashboard-action-queue"
      className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch"
    >
      {/* Left: Active Recall Queue */}
      <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-4 md:p-6 shadow-sm flex flex-col justify-between gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <GraduationCap className="w-4 h-4 text-primary shrink-0" />
            <h2 className="text-sm font-bold text-primary tracking-tight">
              Reviews Due
            </h2>
          </div>

          <div className="flex items-center gap-3">
            <span className="text-xs font-medium text-slate-500 tabular-nums">
              {dueReviews.length} collection(s) ready for active recall
            </span>
            <button
              type="button"
              onClick={onViewAllLibrary}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-primary text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <span>Open Library</span>
              <ChevronRight className="w-3.5 h-3.5 shrink-0" />
            </button>
          </div>
        </div>

        {isLoadingReviews ? (
          <div className="divide-y divide-slate-100 animate-pulse">
            {[0, 1, 2].map((idx) => (
              <div key={idx} className="py-3.5 space-y-2">
                <div className="h-3.5 w-32 bg-slate-100 rounded" />
                <div className="h-4 w-3/4 bg-slate-100 rounded" />
              </div>
            ))}
          </div>
        ) : dueReviews.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-6 text-center my-auto space-y-3">
            <p className="text-xs font-medium text-slate-500">
              All scheduled active recall reviews are up to date. Open any collection&apos;s Performance panel to schedule your next session.
            </p>
            <button
              type="button"
              onClick={onViewAllLibrary}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:border-primary text-primary text-xs font-semibold transition-colors cursor-pointer"
            >
              <span>Browse Library</span>
              <ChevronRight className="w-3.5 h-3.5 shrink-0" />
            </button>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 flex-1">
            {dueReviews.map((rev) => {
              const matchedLib = libraryItems.find((i) => i.id === rev.libraryId);
              return (
                <button
                  key={rev.libraryId}
                  type="button"
                  onClick={() => onOpenReview(rev, matchedLib)}
                  className="w-full py-3 px-2 -mx-2 rounded-xl hover:bg-slate-50 text-left transition-colors cursor-pointer flex items-center justify-between gap-4 group"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs tabular-nums">
                      <span
                        className={`font-semibold ${
                          rev.isOverdue ? 'text-rose-600' : 'text-amber-700'
                        }`}
                      >
                        {rev.isOverdue ? `${rev.daysOverdue}d overdue` : 'Due today'}
                      </span>
                      <span className="text-slate-300" aria-hidden="true">·</span>
                      <span className="text-slate-500">
                        {formatUserDate(rev.learningState.nextReviewAt)}
                      </span>
                      <span className="text-slate-300" aria-hidden="true">·</span>
                      <span className="text-slate-500">
                        Streak {rev.learningState.streakCount}
                        {rev.learningState.latestScore !== null &&
                        rev.learningState.latestScore !== undefined
                          ? ` · Last ${rev.learningState.latestScore}%`
                          : ''}
                      </span>
                    </div>
                    <h3 className="text-sm font-semibold text-slate-900 line-clamp-1 group-hover:text-primary transition-colors">
                      {rev.title}
                    </h3>
                  </div>

                  <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-100 group-hover:bg-primary group-hover:text-white text-primary text-xs font-semibold transition-colors shrink-0 whitespace-nowrap">
                    <span>Start Review</span>
                    <ChevronRight className="w-3.5 h-3.5 shrink-0" />
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Right: Upcoming Teaching & Urgent Research To-Dos */}
      <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-4 md:p-6 shadow-sm flex flex-col justify-between gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center bg-slate-100 p-1 rounded-xl">
            <button
              type="button"
              onClick={() => setAgendaTab('teaching')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                agendaTab === 'teaching'
                  ? 'bg-white text-primary shadow-sm'
                  : 'text-slate-500 hover:text-primary'
              }`}
            >
              <BookOpenCheck className="w-3.5 h-3.5 shrink-0" />
              <span>Teaching</span>
              <span className="tabular-nums text-slate-400">({upcomingTeaching.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setAgendaTab('todos')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                agendaTab === 'todos'
                  ? 'bg-white text-primary shadow-sm'
                  : 'text-slate-500 hover:text-primary'
              }`}
            >
              <Target className="w-3.5 h-3.5 shrink-0" />
              <span>To-Dos</span>
              <span
                className={`tabular-nums ${
                  urgentTodos.length > 0 ? 'text-rose-600' : 'text-slate-400'
                }`}
              >
                ({urgentTodos.length})
              </span>
            </button>
          </div>

          <button
            type="button"
            onClick={agendaTab === 'teaching' ? onViewAllTeaching : onViewAllResearch}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-primary text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>{agendaTab === 'teaching' ? 'Schedule' : 'View Research'}</span>
            <ChevronRight className="w-3.5 h-3.5 shrink-0" />
          </button>
        </div>

        {agendaTab === 'teaching' ? (
          isLoadingSchedule ? (
            <div className="divide-y divide-slate-100 animate-pulse">
              {[0, 1, 2].map((idx) => (
                <div key={idx} className="py-3 space-y-2">
                  <div className="h-3 w-28 bg-slate-100 rounded" />
                  <div className="h-4 w-2/3 bg-slate-100 rounded" />
                </div>
              ))}
            </div>
          ) : upcomingTeaching.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-6 text-center my-auto space-y-3">
              <p className="text-xs font-medium text-slate-500">
                No upcoming teaching sessions scheduled from today onward.
              </p>
              <button
                type="button"
                onClick={onViewAllTeaching}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:border-primary text-primary text-xs font-semibold transition-colors cursor-pointer"
              >
                <span>Open Teaching</span>
                <ChevronRight className="w-3.5 h-3.5 shrink-0" />
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 flex-1">
              {upcomingTeaching.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onOpenTeaching(t)}
                  className="w-full py-3 px-2 -mx-2 rounded-xl hover:bg-slate-50 text-left transition-colors cursor-pointer flex items-center justify-between gap-3 group"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 tabular-nums">
                      <span className="font-semibold text-primary">
                        {formatUserDate(t.teachingDate)}
                      </span>
                      {t.startTime && (
                        <>
                          <span className="text-slate-300" aria-hidden="true">·</span>
                          <span className="font-mono">{t.startTime}</span>
                        </>
                      )}
                      {t.mode && (
                        <>
                          <span className="text-slate-300" aria-hidden="true">·</span>
                          <span>{t.mode}</span>
                        </>
                      )}
                    </div>
                    <h3 className="text-sm font-semibold text-slate-900 truncate group-hover:text-primary transition-colors">
                      {t.courseTitle || t.label || 'Untitled Session'}
                    </h3>
                    <p className="text-xs text-slate-500 truncate flex items-center gap-1">
                      <MapPin className="w-3 h-3 shrink-0 text-slate-400" />
                      <span className="truncate">{t.location || 'Location not set'}</span>
                    </p>
                  </div>
                  <ChevronRight className="w-4 h-4 text-slate-300 group-hover:text-primary shrink-0 transition-colors" />
                </button>
              ))}
            </div>
          )
        ) : isLoadingReviews ? (
          <div className="divide-y divide-slate-100 animate-pulse">
            {[0, 1, 2].map((idx) => (
              <div key={idx} className="py-3 space-y-2">
                <div className="h-3 w-28 bg-slate-100 rounded" />
                <div className="h-4 w-2/3 bg-slate-100 rounded" />
              </div>
            ))}
          </div>
        ) : urgentTodos.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-6 text-center my-auto space-y-3">
            <p className="text-xs font-medium text-slate-500">
              No overdue or upcoming research to-dos within the next 3 days.
            </p>
            <button
              type="button"
              onClick={onViewAllResearch}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:border-primary text-primary text-xs font-semibold transition-colors cursor-pointer"
            >
              <span>Open Research</span>
              <ChevronRight className="w-3.5 h-3.5 shrink-0" />
            </button>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 flex-1">
            {urgentTodos.map((todo) => {
              const urgencyLabel = getUrgencyLabel(todo) || 'Pending';
              const isOverdue = urgencyLabel === 'Overdue';
              return (
                <button
                  key={todo.id}
                  type="button"
                  onClick={() => onOpenTodo(todo)}
                  className="w-full py-3 px-2 -mx-2 rounded-xl hover:bg-slate-50 text-left transition-colors cursor-pointer flex items-center justify-between gap-3 group"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs tabular-nums">
                      <span
                        className={`font-semibold ${
                          isOverdue ? 'text-rose-600' : 'text-amber-700'
                        }`}
                      >
                        {urgencyLabel}
                      </span>
                      <span className="text-slate-300" aria-hidden="true">·</span>
                      <span className="text-slate-500 inline-flex items-center gap-1">
                        <CalendarClock className="w-3 h-3 shrink-0 text-slate-400" />
                        <span>{formatUserDate(todo.deadline)}</span>
                      </span>
                    </div>
                    <h3 className="text-sm font-semibold text-slate-900 truncate group-hover:text-primary transition-colors">
                      {todo.title}
                    </h3>
                    {todo.description && (
                      <p className="text-xs text-slate-500 line-clamp-1">
                        {todo.description}
                      </p>
                    )}
                  </div>
                  <ChevronRight className="w-4 h-4 text-slate-300 group-hover:text-primary shrink-0 transition-colors" />
                </button>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
};
