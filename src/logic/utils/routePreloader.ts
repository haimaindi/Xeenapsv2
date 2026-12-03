type ModuleImporter<T = unknown> = () => Promise<T>;

const cachedImports = new WeakMap<ModuleImporter<any>, Promise<any>>();

const memoizeImporter = <T>(importer: ModuleImporter<T>): ModuleImporter<T> => {
  return () => {
    const existing = cachedImports.get(importer);
    if (existing) {
      return existing as Promise<T>;
    }
    const promise = importer().catch((err) => {
      cachedImports.delete(importer);
      throw err;
    });
    cachedImports.set(importer, promise);
    return promise;
  };
};

export const routeImporters = {
  LibraryMain: memoizeImporter(() => import('@modules/library/LibraryMain')),
  LibraryForm: memoizeImporter(() => import('@modules/library/LibraryForm')),
  LibraryEditForm: memoizeImporter(() => import('@modules/library/LibraryEditForm')),
  LibraryPerformancePage: memoizeImporter(() => import('@modules/library/LibraryPerformancePage')),
  FoldersMain: memoizeImporter(() => import('@modules/library/FoldersMain')),
  AllQuestion: memoizeImporter(() => import('@modules/question-bank/AllQuestion')),
  QuestionDetailView: memoizeImporter(() => import('@modules/question-bank/QuestionDetailView')),
  ApiKeyManagerPage: memoizeImporter(() => import('@modules/settings/ApiKeyManagerPage')),
  UserProfileView: memoizeImporter(() => import('@modules/profile/UserProfileView')),
  FindArticle: memoizeImporter(() => import('@modules/research/Literature/FindArticle')),
  ArchivedArticle: memoizeImporter(() => import('@modules/research/Literature/ArchivedArticle')),
  ArchivedBook: memoizeImporter(() => import('@modules/research/Literature/ArchivedBook')),
  NotebookMain: memoizeImporter(() => import('@modules/notebook/NotebookMain')),
  NoteEditorPage: memoizeImporter(() => import('@modules/notebook/NoteEditorPage')),
  AllReview: memoizeImporter(() => import('@modules/research/LiteratureReview/AllReview')),
  ReviewDetail: memoizeImporter(() => import('@modules/research/LiteratureReview/ReviewDetail')),
  ReviewProjectFormPage: memoizeImporter(() => import('@modules/research/LiteratureReview/ReviewProjectFormPage')),
  ActivityMain: memoizeImporter(() => import('@modules/activities/ActivityMain')),
  ActivityDetailPage: memoizeImporter(() => import('@modules/activities/ActivityDetailPage')),
  TeachingMain: memoizeImporter(() => import('@modules/teaching/TeachingMain')),
  TeachingDetail: memoizeImporter(() => import('@modules/teaching/TeachingDetail')),
  TeachingReportPage: memoizeImporter(() => import('@modules/teaching/TeachingReportPage')),
  TeachingVault: memoizeImporter(() => import('@modules/teaching/TeachingVault')),
  AttachedQuestion: memoizeImporter(() => import('@modules/teaching/AttachedQuestion')),
  CVMain: memoizeImporter(() => import('@modules/cv/CVMain')),
  TracerMain: memoizeImporter(() => import('@modules/research/Tracer/TracerMain')),
  TracerDetail: memoizeImporter(() => import('@modules/research/Tracer/TracerDetail')),
  ResearchNoteEditorPage: memoizeImporter(() => import('@modules/research/Tracer/ResearchNoteEditorPage')),
  ResearchReferenceNotesPage: memoizeImporter(() => import('@modules/research/Tracer/ResearchReferenceNotesPage')),
  ResearchQuoteFinderPage: memoizeImporter(() => import('@modules/research/Tracer/ResearchQuoteFinderPage')),
  BrainstormingMain: memoizeImporter(() => import('@modules/brainstorming/BrainstormingMain')),
  BrainstormingDetail: memoizeImporter(() => import('@modules/brainstorming/BrainstormingDetail')),
  PublicationMain: memoizeImporter(() => import('@modules/publication/PublicationMain')),
  PublicationDetailPage: memoizeImporter(() => import('@modules/publication/PublicationDetailPage')),
  TutorialMain: memoizeImporter(() => import('@modules/tutorial/TutorialMain')),
  CollaborationMain: memoizeImporter(() => import('@modules/collaboration/CollaborationMain')),
  ConnectionTestMain: memoizeImporter(() => import('@modules/connection-test/ConnectionTestMain')),
  SandboxHubMain: memoizeImporter(() => import('@modules/sandbox/SandboxHubMain')),
  ExtractionSandboxMain: memoizeImporter(() => import('@modules/sandbox/ExtractionSandboxMain')),
  PdfViewerSandboxMain: memoizeImporter(() => import('@modules/sandbox/PdfViewerSandboxMain')),
  AcademicSearchSandboxMain: memoizeImporter(() => import('@modules/sandbox/AcademicSearchSandboxMain')),
  YoutubeSearchSandboxMain: memoizeImporter(() => import('@modules/sandbox/YoutubeSearchSandboxMain')),
  ImageSearchSandboxMain: memoizeImporter(() => import('@modules/sandbox/ImageSearchSandboxMain')),
  ImageGenSandboxMain: memoizeImporter(() => import('@modules/sandbox/ImageGenSandboxMain')),
  TranslationSandboxMain: memoizeImporter(() => import('@modules/sandbox/TranslationSandboxMain')),
  LoaderSandboxMain: memoizeImporter(() => import('@modules/sandbox/LoaderSandboxMain')),
  CapacityPage: memoizeImporter(() => import('@modules/capacity/CapacityPage')),
  NotificationsPage: memoizeImporter(() => import('@modules/notifications/NotificationsPage')),
  AppTourHubPage: memoizeImporter(() => import('@modules/app-tour/AppTourHubPage')),
};

const safePreload = (importer: ModuleImporter<any>) => {
  try {
    void importer().catch(() => {});
  } catch {
    // Ignore speculative preload failures
  }
};

export const preloadRouteModule = (pathname: string): void => {
  const normalized = pathname.split('?')[0].replace(/\/+$/, '') || '/';

  if (normalized === '/library' || normalized === '/favorite' || normalized === '/bookmark') {
    safePreload(routeImporters.LibraryMain);
    return;
  }
  if (normalized.startsWith('/library/') && normalized.includes('/notes')) {
    safePreload(routeImporters.NotebookMain);
    safePreload(routeImporters.NoteEditorPage);
    return;
  }
  if (normalized.startsWith('/library/') && normalized.endsWith('/performance')) {
    safePreload(routeImporters.LibraryPerformancePage);
    return;
  }
  if (normalized === '/folders' || normalized.startsWith('/folders/')) {
    safePreload(routeImporters.FoldersMain);
    return;
  }
  if (normalized === '/collaboration' || normalized.startsWith('/collaboration/')) {
    safePreload(routeImporters.CollaborationMain);
    return;
  }
  if (normalized === '/find-article' || normalized === '/find-literature') {
    safePreload(routeImporters.FindArticle);
    return;
  }
  if (normalized === '/archived-articles') {
    safePreload(routeImporters.ArchivedArticle);
    return;
  }
  if (normalized === '/archived-books') {
    safePreload(routeImporters.ArchivedBook);
    return;
  }
  if (normalized === '/research/literature-review') {
    safePreload(routeImporters.AllReview);
    return;
  }
  if (normalized.startsWith('/research/literature-review/')) {
    safePreload(routeImporters.ReviewDetail);
    safePreload(routeImporters.ReviewProjectFormPage);
    return;
  }
  if (normalized === '/brainstorming' || normalized === '/research/brainstorming') {
    safePreload(routeImporters.BrainstormingMain);
    safePreload(routeImporters.BrainstormingDetail);
    return;
  }
  if (normalized.startsWith('/brainstorming/') || normalized.startsWith('/research/brainstorming/')) {
    safePreload(routeImporters.BrainstormingDetail);
    return;
  }
  if (normalized === '/research' || normalized === '/research/tracer') {
    safePreload(routeImporters.TracerMain);
    safePreload(routeImporters.TracerDetail);
    return;
  }
  if (normalized.startsWith('/research/')) {
    safePreload(routeImporters.TracerDetail);
    safePreload(routeImporters.ResearchNoteEditorPage);
    safePreload(routeImporters.ResearchReferenceNotesPage);
    safePreload(routeImporters.ResearchQuoteFinderPage);
    return;
  }
  if (normalized === '/publication' || normalized === '/research/publication') {
    safePreload(routeImporters.PublicationMain);
    safePreload(routeImporters.PublicationDetailPage);
    return;
  }
  if (normalized.startsWith('/publication/') || normalized.startsWith('/research/publication/')) {
    safePreload(routeImporters.PublicationMain);
    safePreload(routeImporters.PublicationDetailPage);
    return;
  }
  if (normalized === '/activities') {
    safePreload(routeImporters.ActivityMain);
    safePreload(routeImporters.ActivityDetailPage);
    return;
  }
  if (normalized.startsWith('/activities/')) {
    safePreload(routeImporters.ActivityMain);
    safePreload(routeImporters.ActivityDetailPage);
    return;
  }
  if (normalized === '/questions') {
    safePreload(routeImporters.AllQuestion);
    safePreload(routeImporters.QuestionDetailView);
    return;
  }
  if (normalized.startsWith('/questions/')) {
    safePreload(routeImporters.QuestionDetailView);
    return;
  }
  if (normalized === '/notebook') {
    safePreload(routeImporters.NotebookMain);
    safePreload(routeImporters.NoteEditorPage);
    return;
  }
  if (normalized.startsWith('/notebook/')) {
    safePreload(routeImporters.NoteEditorPage);
    return;
  }
  if (normalized === '/teaching' || normalized.startsWith('/teaching/')) {
    safePreload(routeImporters.TeachingMain);
    safePreload(routeImporters.TeachingDetail);
    safePreload(routeImporters.TeachingReportPage);
    safePreload(routeImporters.TeachingVault);
    safePreload(routeImporters.AttachedQuestion);
    return;
  }
  if (normalized === '/cv-architect' || normalized.startsWith('/cv-architect/')) {
    safePreload(routeImporters.CVMain);
    return;
  }
  if (normalized === '/tutorial' || normalized === '/app-tour') {
    safePreload(routeImporters.AppTourHubPage);
    return;
  }
  if (normalized === '/capacity') {
    safePreload(routeImporters.CapacityPage);
    return;
  }
  if (normalized === '/notifications') {
    safePreload(routeImporters.NotificationsPage);
    return;
  }
  if (normalized === '/profile') {
    safePreload(routeImporters.UserProfileView);
    return;
  }
  if (normalized === '/setting' || normalized.startsWith('/settings/')) {
    safePreload(routeImporters.ApiKeyManagerPage);
    return;
  }
  if (normalized === '/sandbox') {
    safePreload(routeImporters.SandboxHubMain);
    return;
  }
  if (normalized === '/connection-test') {
    safePreload(routeImporters.ConnectionTestMain);
    return;
  }
  if (normalized === '/sandbox/extraction') {
    safePreload(routeImporters.ExtractionSandboxMain);
    return;
  }
  if (normalized === '/sandbox/pdf-viewer') {
    safePreload(routeImporters.PdfViewerSandboxMain);
    return;
  }
  if (normalized === '/sandbox/academic-search') {
    safePreload(routeImporters.AcademicSearchSandboxMain);
    return;
  }
  if (normalized === '/sandbox/youtube-search') {
    safePreload(routeImporters.YoutubeSearchSandboxMain);
    return;
  }
  if (normalized === '/sandbox/image-search') {
    safePreload(routeImporters.ImageSearchSandboxMain);
    return;
  }
  if (normalized === '/sandbox/image-gen') {
    safePreload(routeImporters.ImageGenSandboxMain);
    return;
  }
  if (normalized === '/sandbox/translation') {
    safePreload(routeImporters.TranslationSandboxMain);
    return;
  }
  if (normalized === '/sandbox/loaders') {
    safePreload(routeImporters.LoaderSandboxMain);
  }
};

let idlePreloadScheduled = false;

export const preloadCoreModulesOnIdle = (): (() => void) => {
  if (typeof window === 'undefined' || idlePreloadScheduled) {
    return () => {};
  }
  idlePreloadScheduled = true;

  const batches: ModuleImporter<any>[][] = [
    [
      routeImporters.LibraryMain,
      routeImporters.FoldersMain,
      routeImporters.CollaborationMain,
      routeImporters.FindArticle,
    ],
    [
      routeImporters.BrainstormingMain,
      routeImporters.TracerMain,
      routeImporters.PublicationMain,
      routeImporters.ActivityMain,
    ],
    [
      routeImporters.AllQuestion,
      routeImporters.NotebookMain,
      routeImporters.AllReview,
      routeImporters.TeachingMain,
    ],
    [
      routeImporters.PublicationDetailPage,
      routeImporters.ActivityDetailPage,
      routeImporters.CVMain,
      routeImporters.CapacityPage,
      routeImporters.NotificationsPage,
    ],
  ];

  const timerIds: number[] = [];
  const win = window as Window & {
    requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
    cancelIdleCallback?: (id: number) => void;
  };
  const idleIds: number[] = [];

  const runBatch = (idx: number) => {
    if (idx >= batches.length) return;
    const batch = batches[idx];
    for (const loader of batch) {
      safePreload(loader);
    }
    const timerId = window.setTimeout(() => scheduleBatch(idx + 1), 160);
    timerIds.push(timerId);
  };

  const scheduleBatch = (idx: number) => {
    if (idx >= batches.length) return;
    if (typeof win.requestIdleCallback === 'function') {
      const idleId = win.requestIdleCallback(() => runBatch(idx), { timeout: 900 });
      idleIds.push(idleId);
    } else {
      const timerId = window.setTimeout(() => runBatch(idx), 120);
      timerIds.push(timerId);
    }
  };

  const initialTimer = window.setTimeout(() => scheduleBatch(0), 80);
  timerIds.push(initialTimer);

  return () => {
    timerIds.forEach((id) => window.clearTimeout(id));
    if (typeof win.cancelIdleCallback === 'function') {
      idleIds.forEach((id) => win.cancelIdleCallback?.(id));
    }
  };
};
