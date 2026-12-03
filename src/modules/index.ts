/**
 * Central Feature Modules Export Index
 * Organized according to Modular Monolith architecture (AGENTS.md)
 */

// Dashboard
export { default as DashboardMain } from './dashboard/DashboardMain';

// Library
export { default as LibraryMain } from './library/LibraryMain';
export { default as FoldersMain } from './library/FoldersMain';
export { default as LibraryDetailView } from './library/LibraryDetailView';
export { default as LibraryForm } from './library/LibraryForm';
export { default as LibraryEditForm } from './library/LibraryEditForm';
export { default as ContentManagerModal } from './library/ContentManagerModal';

// Teaching
export { default as TeachingMain } from './teaching/TeachingMain';
export { default as TeachingDetail } from './teaching/TeachingDetail';
export { default as TeachingVault } from './teaching/TeachingVault';
export { default as AttachedQuestion } from './teaching/AttachedQuestion';

// Research
export { default as BrainstormingMain } from './brainstorming/BrainstormingMain';
export { default as BrainstormingDetail } from './brainstorming/BrainstormingDetail';

// Question Bank
export { default as AllQuestion } from './question-bank/AllQuestion';

// Notebook
export { default as NotebookMain } from './notebook/NotebookMain';

// CV
export { default as CVMain } from './cv/CVMain';

// Activities
export { default as ActivityMain } from './activities/ActivityMain';

// Collaboration
export { default as CollaborationMain } from './collaboration/CollaborationMain';

// Tutorial
export { default as TutorialMain } from './tutorial/TutorialMain';

// Profile
export { default as UserProfileView } from './profile/UserProfileView';

// Settings & Capacity
export { default as ApiKeyManagerPage } from './settings/ApiKeyManagerPage';
export { default as CapacityPage } from './capacity/CapacityPage';

// Sandbox & PDF Reader
export { default as SandboxHubMain } from './sandbox/SandboxHubMain';
export { default as PdfViewerSandboxMain } from './sandbox/PdfViewerSandboxMain';
export { default as InteractivePdfViewer } from './pdf-reader/InteractivePdfViewer';

// Auth
export { default as LoginView } from './auth/LoginView';
export { default as DeveloperRouteGuard } from './auth/DeveloperRouteGuard';
