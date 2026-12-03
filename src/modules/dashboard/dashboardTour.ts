import { ModuleTourDefinition } from '@logic/types';

export const DASHBOARD_TOUR_ID = 'dashboard';
export const DASHBOARD_TOUR_IDS = [DASHBOARD_TOUR_ID];

export const DASHBOARD_MODULE_TOUR: ModuleTourDefinition = {
  tourId: DASHBOARD_TOUR_ID,
  title: 'Dashboard Overview',
  subtitle:
    'Master your daily academic command center: quick actions, live KPI cards, review & research queues, knowledge analytics, and publication pipeline.',
  estimatedMinutes: '2–3 min',
  steps: [
    {
      id: 'dashboard-welcome',
      title: 'Welcome to Your Academic Dashboard',
      description:
        'Dashboard unifies every study, research, teaching, and publication workflow into one live daily cockpit so you always know what matters next.',
      placement: 'center',
    },
    {
      id: 'dashboard-quick-actions',
      targetSelector: '[data-tour="dashboard-quick-actions"]',
      title: 'One-Click Quick Actions',
      description:
        'Jump straight into Add Collection, Find Literature, New Note, New Research, or New Teaching directly from this action bar (or inside the Quick Actions menu on mobile).',
      placement: 'bottom',
    },
    {
      id: 'dashboard-kpi-grid',
      targetSelector: '[data-tour="dashboard-kpi-grid"]',
      title: 'Live Academic KPI Cards',
      description:
        'Track real-time counts across Library Collections, Reviews Due, Research Pipeline, and Publications. Click any KPI card to open that module immediately.',
      placement: 'bottom',
    },
    {
      id: 'dashboard-action-queue',
      targetSelector: '[data-tour="dashboard-action-queue"]',
      title: 'Reviews Due & Priority Agenda Queue',
      description:
        'Review spaced-repetition recall reminders alongside upcoming teaching sessions and urgent research to-dos sorted by deadline.',
      placement: 'top',
    },
    {
      id: 'dashboard-analytics',
      targetSelector: '[data-tour="dashboard-analytics"]',
      title: 'Library Growth & Knowledge Distribution',
      description:
        'Inspect cumulative or monthly collection growth trends and see which categories or topics dominate your personal research library.',
      placement: 'top',
    },
    {
      id: 'dashboard-pipeline',
      targetSelector: '[data-tour="dashboard-pipeline"]',
      title: 'Publication Pipeline & Recent Activity',
      description:
        'Monitor manuscript stages across your publication pipeline and jump right back into recently opened collections or academic portfolio activities.',
      placement: 'top',
    },
  ],
};
