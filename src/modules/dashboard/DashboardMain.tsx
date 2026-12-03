import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
// @ts-ignore
import { useNavigate } from 'react-router-dom';
import {
  ChevronDown,
  FileSearch,
  Microscope,
  NotebookPen,
  Plus,
  School,
} from 'lucide-react';
import {
  ActivityItem,
  DueReviewItem,
  LibraryItem,
  LibraryType,
  PublicationItem,
  TeachingItem,
  TracerProject,
  TracerTodo,
} from '@logic/types';
import { fetchNotifications } from '@logic/services/NotificationService';
import { formatUserDate } from '@logic/utils';
import { useSmartDropdownPosition } from '@logic/hooks';
import { useRouteTourStarter } from '@logic/hooks/useRouteTourStarter';
import { useViewport } from '@logic/hooks/useViewport';
import { StandardButton } from '@ui/components/common/ButtonComponents';
import { UI_TOKENS } from '@ui/styles/tokens';
import TourTriggerButton from '@ui/components/common/TourTriggerButton';
import { WORKSPACE_OVERVIEW_TOUR_ID } from './workspaceOverviewTour';
import { DASHBOARD_TOUR_ID } from './dashboardTour';
import {
  buildPublicationPipelineStats,
  getTracerStats,
  getUpcomingTeachingSessions,
  sortUrgentTodos,
} from './utils/dashboardAggregator';
import { DashboardKpiGrid } from './components/DashboardKpiGrid';
import { DashboardActionQueue } from './components/DashboardActionQueue';
import { DashboardAnalyticsSection } from './components/DashboardAnalyticsSection';
import { DashboardPipelineSection } from './components/DashboardPipelineSection';

interface DashboardMainProps {
  libraryItems: LibraryItem[];
  teachingItems: TeachingItem[];
  activityItems: ActivityItem[];
  tracerProjects: TracerProject[];
  publicationItems: PublicationItem[];
  isLoading?: boolean;
  onRefresh: () => Promise<void>;
}

const DashboardMain: React.FC<DashboardMainProps> = ({
  libraryItems,
  teachingItems,
  activityItems,
  tracerProjects,
  publicationItems,
  isLoading = false,
}) => {
  const navigate = useNavigate();
  const { isMobile } = useViewport();
  const dashboardRouteTourIds = useMemo(
    () => [DASHBOARD_TOUR_ID, WORKSPACE_OVERVIEW_TOUR_ID],
    []
  );
  useRouteTourStarter(dashboardRouteTourIds);

  const [dueReviews, setDueReviews] = useState<DueReviewItem[]>([]);
  const [urgentTodos, setUrgentTodos] = useState<TracerTodo[]>([]);
  const [isLoadingNotifs, setIsLoadingNotifs] = useState<boolean>(true);
  const [isQuickActionsOpen, setIsQuickActionsOpen] = useState<boolean>(false);
  const quickActionsRef = useRef<HTMLDivElement>(null);
  const quickActionsMenuRef = useRef<HTMLDivElement>(null);

  const quickActionsPos = useSmartDropdownPosition({
    isOpen: isQuickActionsOpen,
    containerRef: quickActionsRef,
    menuRef: quickActionsMenuRef,
    preferredAlignX: 'right',
    preferredAlignY: 'bottom',
    estimatedWidthRem: 14,
    estimatedHeightRem: 15.5,
  });

  useEffect(() => {
    if (!isQuickActionsOpen) return;
    const handleOutsideClick = (event: MouseEvent) => {
      if (
        quickActionsRef.current &&
        !quickActionsRef.current.contains(event.target as Node)
      ) {
        setIsQuickActionsOpen(false);
      }
    };
    const handleEsc = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsQuickActionsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [isQuickActionsOpen]);

  const loadNotifications = useCallback(async () => {
    try {
      const data = await fetchNotifications();
      setDueReviews((data.learningDue || []).slice(0, 6));
      setUrgentTodos(sortUrgentTodos(data.todos || [], 5));
    } finally {
      setIsLoadingNotifs(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const run = async () => {
      try {
        const data = await fetchNotifications();
        if (!active) return;
        setDueReviews((data.learningDue || []).slice(0, 6));
        setUrgentTodos(sortUrgentTodos(data.todos || [], 5));
      } finally {
        if (active) setIsLoadingNotifs(false);
      }
    };
    void run();

    const handleRefresh = () => {
      void loadNotifications();
    };
    window.addEventListener('xeenaps-learning-updated', handleRefresh);
    window.addEventListener('xeenaps-notif-refresh', handleRefresh);

    return () => {
      active = false;
      window.removeEventListener('xeenaps-learning-updated', handleRefresh);
      window.removeEventListener('xeenaps-notif-refresh', handleRefresh);
    };
  }, [loadNotifications]);

  const literatureCount = useMemo(
    () => libraryItems.filter((item) => item.type === LibraryType.LITERATURE).length,
    [libraryItems]
  );

  const favoriteLibraryCount = useMemo(
    () => libraryItems.filter((item) => Boolean(item.isFavorite)).length,
    [libraryItems]
  );

  const overdueReviewCount = useMemo(
    () => dueReviews.filter((r) => r.isOverdue).length,
    [dueReviews]
  );

  const tracerStats = useMemo(
    () => getTracerStats(tracerProjects),
    [tracerProjects]
  );

  const publicationStats = useMemo(
    () => buildPublicationPipelineStats(publicationItems),
    [publicationItems]
  );

  const upcomingTeaching = useMemo(
    () => getUpcomingTeachingSessions(teachingItems, 5),
    [teachingItems]
  );

  const todayLabel = useMemo(() => formatUserDate(new Date()), []);

  const quickActions = useMemo(
    () => [
      {
        id: 'add-collection',
        label: 'Add Collection',
        route: '/add',
        icon: Plus,
        isPrimary: true,
      },
      {
        id: 'find-literature',
        label: 'Find Literature',
        route: '/find-article',
        icon: FileSearch,
        isPrimary: false,
      },
      {
        id: 'new-note',
        label: 'New Note',
        route: '/notebook/new',
        icon: NotebookPen,
        isPrimary: false,
      },
      {
        id: 'new-research',
        label: 'New Research',
        route: '/research/new',
        icon: Microscope,
        isPrimary: false,
      },
      {
        id: 'new-teaching',
        label: 'New Teaching',
        route: '/teaching/new',
        icon: School,
        isPrimary: false,
      },
    ],
    []
  );

  return (
    <div className="flex flex-col space-y-5 pb-24 lg:pb-10">
      {/* Top Bar & Quick Actions */}
      <section
        className={`flex ${
          isMobile ? 'flex-nowrap' : 'flex-wrap lg:flex-nowrap'
        } items-center justify-between gap-2.5 sm:gap-3 pb-3 border-b border-slate-100`}
      >
        <div className="flex flex-col sm:flex-row sm:items-center gap-0.5 sm:gap-2.5 min-w-0">
          <div className="flex items-center gap-2 min-w-0">
            <h1 className="text-xl sm:text-2xl font-extrabold text-primary tracking-tight truncate">
              Dashboard
            </h1>
            <TourTriggerButton
              tourId={DASHBOARD_TOUR_ID}
              ariaLabel="Start Dashboard overview tour"
            />
          </div>
          <span className="text-xs font-medium text-slate-400 tabular-nums whitespace-nowrap shrink-0">
            {todayLabel}
          </span>
        </div>

        {isMobile ? (
          <div ref={quickActionsRef} data-tour="dashboard-quick-actions" className="relative shrink-0">
            <button
              type="button"
              onClick={() => setIsQuickActionsOpen((prev) => !prev)}
              aria-haspopup="menu"
              aria-expanded={isQuickActionsOpen}
              className="min-h-11 inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-primary hover:bg-primary-dark text-white text-sm font-bold shadow-sm active:scale-95 transition-all cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span>Quick Actions</span>
              <ChevronDown
                className={`w-4 h-4 shrink-0 transition-transform ${
                  isQuickActionsOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {isQuickActionsOpen && (
              <div
                ref={quickActionsMenuRef}
                role="menu"
                aria-label="Dashboard quick actions"
                className={`absolute ${quickActionsPos.horizontalClass} ${quickActionsPos.verticalClass} z-40 w-56 bg-white rounded-2xl shadow-2xl border border-slate-100 overflow-x-hidden p-1.5 space-y-0.5 ${UI_TOKENS.dropdown.scrollFit}`}
              >
                {quickActions.map((action) => {
                  const Icon = action.icon;
                  return (
                    <button
                      key={action.id}
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setIsQuickActionsOpen(false);
                        navigate(action.route);
                      }}
                      className="group w-full min-h-11 px-3.5 py-2 rounded-xl text-left text-sm font-semibold text-slate-700 hover:bg-primary hover:text-white flex items-center gap-2.5 transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <Icon className="w-4 h-4 text-primary group-hover:text-white shrink-0 transition-colors" />
                      <span className="truncate">{action.label}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          <div data-tour="dashboard-quick-actions" className="flex flex-wrap items-center gap-2">
            {quickActions.map((action) => {
              const Icon = action.icon;
              return (
                <StandardButton
                  key={action.id}
                  variant={action.isPrimary ? 'primary' : 'outline'}
                  onClick={() => navigate(action.route)}
                  icon={<Icon className="w-4 h-4 shrink-0" />}
                >
                  {action.label}
                </StandardButton>
              );
            })}
          </div>
        )}
      </section>

      {/* Row 1: KPI Overview */}
      <div data-tour="dashboard-kpi-grid">
        <DashboardKpiGrid
          isLoading={isLoading}
          totalLibraryCount={libraryItems.length}
          literatureCount={literatureCount}
          favoriteLibraryCount={favoriteLibraryCount}
          dueReviewCount={dueReviews.length}
          overdueReviewCount={overdueReviewCount}
          tracerStats={tracerStats}
          urgentTodoCount={urgentTodos.length}
          totalPublications={publicationStats.total}
          publishedCount={publicationStats.publishedCount}
          upcomingTeachingCount={upcomingTeaching.length}
          onOpenLibrary={() => navigate('/library')}
          onFocusReviews={() => navigate('/library')}
          onOpenResearch={() => navigate('/research')}
          onOpenPublications={() => navigate('/publication')}
        />
      </div>

      {/* Row 2: Priority Action Queue (Reviews Due + Teaching & Research To-Dos) */}
      <div data-tour="dashboard-action-queue">
        <DashboardActionQueue
        isLoadingReviews={isLoadingNotifs}
        isLoadingSchedule={isLoading}
        dueReviews={dueReviews}
        libraryItems={libraryItems}
        upcomingTeaching={upcomingTeaching}
        urgentTodos={urgentTodos}
        onOpenReview={(rev, matchedLib) =>
          navigate(`/library/${rev.libraryId}/performance`, {
            state: {
              item: matchedLib,
              returnPath: '/dashboard',
              originSource: 'dashboard',
            },
          })
        }
        onOpenTeaching={(session) =>
          navigate(`/teaching/${session.id}`, { state: { activeTab: 'schedule' } })
        }
        onOpenTodo={(todo) =>
          navigate(`/research/${todo.projectId}`, { state: { activeTab: 'todo' } })
        }
        onViewAllLibrary={() => navigate('/library')}
        onViewAllTeaching={() => navigate('/teaching')}
        onViewAllResearch={() => navigate('/research')}
      />
      </div>

      {/* Row 3: Knowledge Analytics (Library Growth + Category/Topic Distribution) */}
      <div data-tour="dashboard-analytics">
        <DashboardAnalyticsSection
          isLoading={isLoading}
          libraryItems={libraryItems}
          onOpenAddCollection={() => navigate('/add')}
        />
      </div>

      {/* Row 4: Publication Pipeline & Recent Workspace */}
      <div data-tour="dashboard-pipeline">
        <DashboardPipelineSection
          isLoading={isLoading}
          publicationStats={publicationStats}
          libraryItems={libraryItems}
          activityItems={activityItems}
          onOpenPublications={() => navigate('/publication')}
          onOpenPublicationDetail={(pub) =>
            navigate(`/publication/${pub.id}`, { state: { publication: pub } })
          }
          onOpenLibrary={() => navigate('/library')}
          onOpenLibraryItem={(item) =>
            navigate('/library', { state: { openItem: item } })
          }
          onOpenActivities={() => navigate('/activities')}
          onOpenActivityDetail={(act) =>
            navigate(`/activities/${act.id}`, { state: { activity: act } })
          }
        />
      </div>
    </div>
  );
};

export default DashboardMain;
