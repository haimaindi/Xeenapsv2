import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  CheckCircle2,
  ChevronRight,
  Clock,
  GraduationCap,
  RefreshCw,
} from 'lucide-react';
import {
  fetchNotifications,
  getUrgencyLabel,
  NotificationData,
} from '@logic/services/NotificationService';
import { DueReviewItem, TracerTodo } from '@logic/types';
import { formatUserDate } from '@logic/utils';
import { FormPageContainer, FormSectionCard } from '@ui/components/common/FormComponents';
import { StandardButton } from '@ui/components/common/ButtonComponents';

const getTodoUrgencyBadgeClass = (todo: TracerTodo): string => {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const deadline = new Date(todo.deadline);

  if (today > deadline) {
    return 'bg-rose-50 text-rose-700 border-rose-200';
  }
  const diffDays = Math.ceil((deadline.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
  if (diffDays === 0) {
    return 'bg-amber-50 text-amber-800 border-amber-200';
  }
  return 'bg-sky-50 text-primary border-sky-200';
};

export const NotificationsPage: React.FC = () => {
  const navigate = useNavigate();
  const [notifications, setNotifications] = useState<NotificationData>({
    todos: [],
    learningDue: [],
  });
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [hasLoadedOnce, setHasLoadedOnce] = useState<boolean>(false);

  const loadNotifications = useCallback(async () => {
    setIsLoading(true);
    try {
      const data = await fetchNotifications();
      setNotifications(data);
    } finally {
      setHasLoadedOnce(true);
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadNotifications();

    const handleRefreshSignal = () => {
      void loadNotifications();
    };
    window.addEventListener('xeenaps-notif-refresh', handleRefreshSignal);
    return () => {
      window.removeEventListener('xeenaps-notif-refresh', handleRefreshSignal);
    };
  }, [loadNotifications]);

  const todos = notifications.todos || [];
  const learningDue = notifications.learningDue || [];
  const totalCount = todos.length + learningDue.length;

  const handleOpenTodo = (todo: TracerTodo) => {
    navigate(`/research/${todo.projectId}`, { state: { activeTab: 'todo' } });
  };

  const handleOpenReview = (review: DueReviewItem) => {
    navigate(`/library/${review.libraryId}/performance`, {
      state: {
        returnPath: '/notifications',
        originSource: 'notifications',
      },
    });
  };

  return (
    <FormPageContainer className="pb-24 lg:pb-12">
      {/* Top Page Header (matched to AppTourHubPage style, no icon or subheading) */}
      <div className="flex flex-wrap md:flex-nowrap items-center justify-between gap-2.5 shrink-0">
        <div className="order-1 flex items-center gap-2 sm:gap-3 min-w-0 flex-1 md:flex-initial">
          <div className="min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              <h1 className="text-lg font-extrabold text-primary tracking-tight truncate">
                Notifications
              </h1>
              {hasLoadedOnce && (
                <span
                  className={`inline-flex items-center px-2 py-0.5 rounded-lg text-xs font-semibold border tabular-nums shrink-0 ${
                    totalCount > 0
                      ? 'bg-rose-50 text-rose-700 border-rose-200'
                      : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  }`}
                >
                  {totalCount > 0 ? `${totalCount} Pending` : 'All Clear'}
                </span>
              )}
            </div>
          </div>
        </div>

        <StandardButton
          variant="outline"
          size="compact"
          disabled={isLoading}
          onClick={() => void loadNotifications()}
          icon={<RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />}
          className="order-2 md:ml-auto shrink-0"
        >
          Refresh
        </StandardButton>
      </div>

      {isLoading && !hasLoadedOnce ? (
        <FormSectionCard className="max-w-3xl mx-auto">
          <div className="space-y-3">
            {[1, 2, 3].map((idx) => (
              <div
                key={idx}
                className="flex items-center gap-3 p-3.5 rounded-xl border border-slate-100 bg-slate-50/50 animate-pulse"
              >
                <div className="w-9 h-9 rounded-xl bg-slate-200 shrink-0" />
                <div className="flex-1 space-y-2 min-w-0">
                  <div className="h-4 w-2/3 bg-slate-200 rounded" />
                  <div className="h-3 w-1/3 bg-slate-100 rounded" />
                </div>
              </div>
            ))}
          </div>
        </FormSectionCard>
      ) : totalCount === 0 ? (
        <FormSectionCard className="max-w-2xl mx-auto">
          <div className="py-10 flex flex-col items-center text-center space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-emerald-50 border border-emerald-100 flex items-center justify-center text-emerald-600">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <h2 className="text-base font-bold text-primary">You&apos;re all caught up</h2>
              <p className="text-sm text-slate-500">
                No pending research tasks or learning reviews due right now.
              </p>
            </div>
            <StandardButton
              variant="outline"
              size="compact"
              onClick={() => navigate('/dashboard')}
            >
              Go to Dashboard
            </StandardButton>
          </div>
        </FormSectionCard>
      ) : (
        <div className="space-y-4 max-w-3xl mx-auto">
          {todos.length > 0 && (
            <FormSectionCard
              title="Research Tasks"
              actions={
                <span className="text-xs font-semibold text-slate-500 tabular-nums">
                  {todos.length} {todos.length === 1 ? 'item' : 'items'}
                </span>
              }
            >
              <div className="divide-y divide-slate-100 -mx-2">
                {todos.map((todo) => {
                  const urgencyLabel = getUrgencyLabel(todo) || 'Upcoming';
                  return (
                    <button
                      key={todo.id}
                      type="button"
                      onClick={() => handleOpenTodo(todo)}
                      className="w-full px-3 py-3 rounded-xl hover:bg-slate-50 transition-colors flex items-start gap-3 text-left group cursor-pointer"
                    >
                      <div className="w-9 h-9 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-center text-primary shrink-0 group-hover:bg-white transition-colors">
                        <Clock className="w-4 h-4" />
                      </div>
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-sm font-semibold text-primary leading-snug break-words">
                            {todo.title}
                          </p>
                          <span
                            className={`shrink-0 px-2 py-0.5 rounded-lg text-xs font-semibold border whitespace-nowrap ${getTodoUrgencyBadgeClass(todo)}`}
                          >
                            {urgencyLabel}
                          </span>
                        </div>
                        {todo.description && (
                          <p className="text-xs text-slate-500 line-clamp-1">
                            {todo.description}
                          </p>
                        )}
                        {todo.deadline && (
                          <p className="text-xs text-slate-400 font-mono tabular-nums">
                            Due {formatUserDate(todo.deadline)}
                          </p>
                        )}
                      </div>
                      <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-primary shrink-0 mt-1 transition-colors" />
                    </button>
                  );
                })}
              </div>
            </FormSectionCard>
          )}

          {learningDue.length > 0 && (
            <FormSectionCard
              title="Reviews Due"
              actions={
                <span className="text-xs font-semibold text-slate-500 tabular-nums">
                  {learningDue.length} {learningDue.length === 1 ? 'item' : 'items'}
                </span>
              }
            >
              <div className="divide-y divide-slate-100 -mx-2">
                {learningDue.map((review) => (
                  <button
                    key={review.libraryId}
                    type="button"
                    onClick={() => handleOpenReview(review)}
                    className="w-full px-3 py-3 rounded-xl hover:bg-slate-50 transition-colors flex items-start gap-3 text-left group cursor-pointer"
                  >
                    <div className="w-9 h-9 rounded-xl bg-sky-50 border border-sky-100 flex items-center justify-center text-primary shrink-0 group-hover:bg-white transition-colors">
                      <GraduationCap className="w-4 h-4" />
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-sm font-semibold text-primary leading-snug break-words">
                          {review.title}
                        </p>
                        <span
                          className={`shrink-0 px-2 py-0.5 rounded-lg text-xs font-semibold border whitespace-nowrap tabular-nums ${
                            review.isOverdue
                              ? 'bg-rose-50 text-rose-700 border-rose-200'
                              : 'bg-amber-50 text-amber-800 border-amber-200'
                          }`}
                        >
                          {review.isOverdue
                            ? `${review.daysOverdue}d overdue`
                            : 'Due today'}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 tabular-nums">
                        Scheduled: {formatUserDate(review.learningState.nextReviewAt)} · Streak{' '}
                        {review.learningState.streakCount}
                      </p>
                    </div>
                    <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-primary shrink-0 mt-1 transition-colors" />
                  </button>
                ))}
              </div>
            </FormSectionCard>
          )}
        </div>
      )}
    </FormPageContainer>
  );
};

export default NotificationsPage;
