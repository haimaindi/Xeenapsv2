import { ModuleTourDefinition } from '@logic/types';

export const WORKSPACE_OVERVIEW_TOUR_ID = 'workspace-overview';
export const WORKSPACE_OVERVIEW_TOUR_IDS = [WORKSPACE_OVERVIEW_TOUR_ID];

type TourUiAction =
  | 'open-mobile-sidebar'
  | 'close-mobile-sidebar'
  | 'expand-desktop-sidebar'
  | 'open-profile-menu'
  | 'close-profile-menu'
  | 'reset-all';

const dispatchTourUiControl = async (
  action: TourUiAction,
  waitMs = 0
): Promise<void> => {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('xeenaps-tour-ui-control', { detail: { action } })
    );
  }
  if (waitMs > 0) {
    await new Promise((resolve) => window.setTimeout(resolve, waitMs));
  }
};

const isMobileViewport = (): boolean => {
  if (typeof window === 'undefined') return false;
  return window.innerWidth < 1024;
};

export const WORKSPACE_OVERVIEW_TOUR: ModuleTourDefinition = {
  tourId: WORKSPACE_OVERVIEW_TOUR_ID,
  title: 'Workspace & Navigation Guide',
  subtitle:
    'Learn the core Xeenaps application shell, sidebar & mobile navigation, sticky utility header, storage capacity meter, and account profile shortcuts.',
  estimatedMinutes: '2 min',
  steps: [
    {
      id: 'overview-welcome',
      title: 'Welcome to Xeenaps',
      description:
        'Xeenaps unites literature discovery, active study, systematic reviews, research execution, teaching, and CV generation inside one smart personal learning platform. Let us tour the core workspace and every navigation control.',
      placement: 'center',
      onBeforeStep: async () => {
        await dispatchTourUiControl('reset-all', 40);
      },
    },
    {
      id: 'overview-sidebar-rail',
      targetSelector: '[data-tour="app-sidebar"]',
      title: 'Primary Sidebar Navigation',
      description:
        'This navigation rail connects every module in Xeenaps. On desktop you can collapse or expand it anytime via its edge arrow toggle; on mobile or tablet, tap the floating Xeenaps emblem in the bottom-right corner to slide it open.',
      placement: 'right',
      onBeforeStep: async () => {
        await dispatchTourUiControl('close-profile-menu');
        if (isMobileViewport()) {
          await dispatchTourUiControl('open-mobile-sidebar', 420);
        } else {
          await dispatchTourUiControl('expand-desktop-sidebar', 220);
        }
      },
    },
    {
      id: 'overview-sidebar-core',
      targetSelector: '[data-tour="sidebar-nav-core"]',
      title: 'Core Discovery & Library Links',
      description:
        'Navigate between Dashboard, Featured community highlights, your personal Library, zero-duplication Folders, and multi-source Find Literature search.',
      placement: 'right',
      onBeforeStep: async () => {
        await dispatchTourUiControl('close-profile-menu');
        if (isMobileViewport()) {
          await dispatchTourUiControl('open-mobile-sidebar', 260);
        } else {
          await dispatchTourUiControl('expand-desktop-sidebar', 100);
        }
      },
    },
    {
      id: 'overview-sidebar-workflow',
      targetSelector: '[data-tour="sidebar-nav-workflow"]',
      title: 'Research, Teaching & Career Modules',
      description:
        'Move effortlessly across Literature Review, Brainstorming, Research, Publication, Teaching, Question Bank, Activities, Notebook, and CV Generator. Items tagged Upgrade can still be clicked anytime to preview the module or start its Tour.',
      placement: 'right',
      onBeforeStep: async () => {
        await dispatchTourUiControl('close-profile-menu');
        if (isMobileViewport()) {
          await dispatchTourUiControl('open-mobile-sidebar', 260);
        } else {
          await dispatchTourUiControl('expand-desktop-sidebar', 100);
        }
      },
    },
    {
      id: 'overview-sidebar-footer',
      targetSelector: '[data-tour="sidebar-nav-footer"]',
      title: 'Explore Maindi Ecosystem',
      description:
        'At the base of the sidebar, Explore Maindi opens companion tools and resources directly in your browser.',
      placement: 'right',
      onBeforeStep: async () => {
        await dispatchTourUiControl('close-profile-menu');
        if (isMobileViewport()) {
          await dispatchTourUiControl('open-mobile-sidebar', 260);
        } else {
          await dispatchTourUiControl('expand-desktop-sidebar', 100);
        }
      },
    },
    {
      id: 'overview-header-bar',
      targetSelector: '[data-tour="header-bar"]',
      title: 'Sticky Workspace Header',
      description:
        'The top bar stays pinned across every screen so your greeting, storage health indicator, and account menu remain one tap away.',
      placement: 'bottom',
      onBeforeStep: async () => {
        await dispatchTourUiControl('close-profile-menu');
        if (isMobileViewport()) {
          await dispatchTourUiControl('close-mobile-sidebar', 380);
        }
      },
    },
    {
      id: 'overview-header-capacity',
      targetSelector: '[data-tour="header-capacity"]',
      title: 'Live Storage Capacity Meter',
      description:
        'Monitor remaining workspace storage percentage across desktop and mobile viewports—green signals healthy room, yellow indicates low headroom, and red highlights critical space. Click it anytime to open Capacity.',
      placement: 'bottom',
      onBeforeStep: async () => {
        await dispatchTourUiControl('close-profile-menu');
        await dispatchTourUiControl('close-mobile-sidebar', 80);
      },
    },
    {
      id: 'overview-profile-menu',
      targetSelector: '[data-tour="header-profile-menu"]',
      title: 'Account Menu, Notifications & Tours',
      description:
        'Your avatar displays a red bell badge when notifications need attention and a red warning triangle if storage hits critical thresholds. Open this dropdown for Profile, Notification, App Tour, Capacity, Reload, and Logout. To dive into any specific module next, explore the guides listed right here in App Tour!',
      placement: 'left',
      onBeforeStep: async () => {
        await dispatchTourUiControl('close-mobile-sidebar');
        await dispatchTourUiControl('open-profile-menu', 180);
      },
    },
  ],
};
