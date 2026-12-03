import {
  TourModuleCatalogItem,
  TourSectionCatalogItem,
  TourStartOptions,
} from '@logic/types';
import { WORKSPACE_OVERVIEW_TOUR } from '@modules/dashboard/workspaceOverviewTour';
import { DASHBOARD_MODULE_TOUR } from '@modules/dashboard/dashboardTour';
import { PROFILE_MODULE_TOUR } from '@modules/profile/profileTour';
import { LIBRARY_TOUR_SECTIONS } from '@modules/library/libraryTour';
import { FOLDER_TOUR_SECTIONS } from '@modules/library/folderTour';
import { FIND_LITERATURE_TOUR_SECTIONS } from '@modules/research/Literature/findLiteratureTour';
import { NOTEBOOK_TOUR_SECTIONS } from '@modules/notebook/notebookTour';
import { QUESTION_BANK_TOUR_SECTIONS } from '@modules/question-bank/questionBankTour';
import { BRAINSTORMING_TOUR_SECTIONS } from '@modules/brainstorming/brainstormingTour';
import { RESEARCH_TOUR_SECTIONS } from '@modules/research/Tracer/researchTour';
import { PUBLICATION_TOUR_SECTIONS } from '@modules/publication/publicationTour';
import { ACTIVITIES_TOUR_SECTIONS } from '@modules/activities/activitiesTour';
import { TEACHING_TOUR_SECTIONS } from '@modules/teaching/teachingTour';
import { LITERATURE_REVIEW_TOUR_SECTIONS } from '@modules/research/LiteratureReview/literatureReviewTour';
import { CV_TOUR_SECTIONS } from '@modules/cv/cvTour';

const resolveLibrarySectionRoute = (tourId: string): string => {
  if (tourId === 'library-add') return '/add';
  if (tourId === 'library-performance') return '/library/demo-lib-1/performance';
  if (tourId === 'library-notes') return '/library/demo-lib-1/notes';
  return '/library';
};

export const TOUR_MODULES_CATALOG: TourModuleCatalogItem[] = [
  {
    hubId: 'workspace-overview',
    title: 'Workspace & Navigation',
    subtitle:
      'Main application overview covering primary sidebar navigation, mobile drawer toggle, header storage indicator, and account profile shortcuts.',
    moduleRoute: '/app-tour',
    estimatedMinutes: WORKSPACE_OVERVIEW_TOUR.estimatedMinutes,
    sections: [
      {
        id: 'workspace-overview-main',
        orderLabel: '01',
        tourId: WORKSPACE_OVERVIEW_TOUR.tourId,
        title: WORKSPACE_OVERVIEW_TOUR.title,
        description: WORKSPACE_OVERVIEW_TOUR.subtitle,
        estimatedMinutes: WORKSPACE_OVERVIEW_TOUR.estimatedMinutes,
        targetRoute: '/app-tour',
        isAvailable: true,
      },
    ],
  },
  {
    hubId: 'dashboard',
    title: 'Dashboard',
    subtitle:
      'Quick actions, live academic KPI cards, reviews due & agenda action queue, knowledge analytics, and publication pipeline.',
    moduleRoute: '/dashboard',
    estimatedMinutes: DASHBOARD_MODULE_TOUR.estimatedMinutes,
    sections: [
      {
        id: 'dashboard-main',
        orderLabel: '01',
        tourId: DASHBOARD_MODULE_TOUR.tourId,
        title: DASHBOARD_MODULE_TOUR.title,
        description: DASHBOARD_MODULE_TOUR.subtitle,
        estimatedMinutes: DASHBOARD_MODULE_TOUR.estimatedMinutes,
        targetRoute: '/dashboard',
        isAvailable: true,
      },
    ],
  },
  {
    hubId: 'profile',
    title: 'Profile',
    subtitle:
      'Academic identity, photo staging, smart save guards, researcher IDs, education history, and career entries.',
    moduleRoute: '/profile',
    estimatedMinutes: PROFILE_MODULE_TOUR.estimatedMinutes,
    sections: [
      {
        id: 'profile-main',
        orderLabel: '01',
        tourId: PROFILE_MODULE_TOUR.tourId,
        title: PROFILE_MODULE_TOUR.title,
        description: PROFILE_MODULE_TOUR.subtitle,
        estimatedMinutes: PROFILE_MODULE_TOUR.estimatedMinutes,
        targetRoute: '/profile',
        isAvailable: true,
      },
    ],
  },
  {
    hubId: 'library',
    title: 'Library',
    subtitle:
      'Workspace navigation, smart ingestion, 7-tab active study studio, performance mastery, document viewer, notes, consultation, question bank, and cross-module links.',
    moduleRoute: '/library',
    estimatedMinutes: '14–16 min total',
    sections: LIBRARY_TOUR_SECTIONS.map(
      (section): TourSectionCatalogItem => ({
        ...section,
        targetRoute: resolveLibrarySectionRoute(section.tourId),
      })
    ),
  },
  {
    hubId: 'folders',
    title: 'Folders',
    subtitle:
      'Virtual folders, Grid and List layouts, nested subfolders, library pickers, and zero-duplication batch curation.',
    moduleRoute: '/folders',
    estimatedMinutes: '3–4 min total',
    sections: FOLDER_TOUR_SECTIONS,
  },
  {
    hubId: 'find-literature',
    title: 'Find Literature',
    subtitle:
      'Standard Boolean search alongside PICO, PEO, and SPIDER frameworks, PDF intake guidance, and Saved Literature triage.',
    moduleRoute: '/find-article',
    estimatedMinutes: '3–4 min total',
    sections: FIND_LITERATURE_TOUR_SECTIONS,
  },
  {
    hubId: 'notebook',
    title: 'Notebook',
    subtitle:
      'Unified workspace for Standalone memos and Library-linked notes, custom themes, #tags, rich editor canvas, and attachments.',
    moduleRoute: '/notebook',
    estimatedMinutes: '3–4 min total',
    sections: NOTEBOOK_TOUR_SECTIONS,
  },
  {
    hubId: 'question-bank',
    title: 'Question Bank',
    subtitle:
      'Bloom-calibrated AI question generation, Unsaved Draft review, Question Groups, CBT Focus Mode, verbatim PDF evidence, and inline editing.',
    moduleRoute: '/questions',
    estimatedMinutes: '5–6 min total',
    sections: QUESTION_BANK_TOUR_SECTIONS,
  },
  {
    hubId: 'brainstorming',
    title: 'Brainstorming',
    subtitle:
      'Ideation directory, User-Owned Observed Gap guardrail, AI concept & discussion pillar synthesis, OpenAlex literature validation, and promotion to Research.',
    moduleRoute: '/brainstorming',
    estimatedMinutes: '7 min total',
    sections: BRAINSTORMING_TOUR_SECTIONS,
  },
  {
    hubId: 'research',
    title: 'Research',
    subtitle:
      'Study directory, 6-tab workspace, staged documentation thumbnails, 14-day agenda heatmap, rich notes, dedicated reference notes, single-paper verbatim finder, and FX finance ledger.',
    moduleRoute: '/research',
    estimatedMinutes: '18 min total',
    sections: RESEARCH_TOUR_SECTIONS,
  },
  {
    hubId: 'publication',
    title: 'Publication',
    subtitle:
      'Scholarly output directory, 5-axis filtering, APA/Vancouver citation generator, Crossref DOI metadata import, and staged LoA/manuscript documentation thumbnails.',
    moduleRoute: '/publication',
    estimatedMinutes: '6 min total',
    sections: PUBLICATION_TOUR_SECTIONS,
  },
  {
    hubId: 'activities',
    title: 'Activities',
    subtitle:
      'Academic portfolio & event registry, summary metrics, Grid/Table switcher, natural aspect-ratio certificate thumbnail previews, and staged documentation storage.',
    moduleRoute: '/activities',
    estimatedMinutes: '6 min total',
    sections: ACTIVITIES_TOUR_SECTIONS,
  },
  {
    hubId: 'teaching',
    title: 'Teaching',
    subtitle:
      'Monthly calendar & table planner, 3-tab Schedule/Substance/Report editor, staged slide & documentation thumbnails, and BKD/workload analytics export.',
    moduleRoute: '/teaching',
    estimatedMinutes: '14–16 min total',
    sections: TEACHING_TOUR_SECTIONS,
  },
  {
    hubId: 'literature-review',
    title: 'Literature Review',
    subtitle:
      'Protocol configuration, PRISMA screening workspace, structured Study Cards & Matrix extraction, auto routing, thematic synthesis blueprints, and CSL citation exports.',
    moduleRoute: '/research/literature-review',
    estimatedMinutes: '13–17 min total',
    sections: LITERATURE_REVIEW_TOUR_SECTIONS,
  },
  {
    hubId: 'cv-architect',
    title: 'CV Generator',
    subtitle:
      'Modern, Academic, and Professional A4 CV layouts with customizable typography, color palettes, synced profile data, and exact-parity PDF export.',
    moduleRoute: '/cv-architect',
    estimatedMinutes: '5–7 min total',
    sections: CV_TOUR_SECTIONS,
  },
];

export const getTourModuleByHubId = (
  hubId: string
): TourModuleCatalogItem | null => {
  return TOUR_MODULES_CATALOG.find((mod) => mod.hubId === hubId) || null;
};

export const getDefaultHubOptionsForTour = (
  tourId: string
): TourStartOptions | undefined => {
  for (const mod of TOUR_MODULES_CATALOG) {
    if (mod.sections.some((sec) => sec.tourId === tourId)) {
      if (mod.sections.length > 1) {
        return {
          returnRoute: mod.moduleRoute,
          reopenHubId: mod.hubId,
        };
      }
      return undefined;
    }
  }
  return undefined;
};
