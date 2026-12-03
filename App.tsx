
import React, { useState, useEffect, useCallback, useRef } from 'react';
// @ts-ignore - Resolving TS error for missing exported members in some environments
import { BrowserRouter as Router, Routes, Route, Navigate, useLocation, useParams } from 'react-router-dom';
import { LibraryItem, TeachingItem, ActivityItem, TracerProject, PublicationItem, VipAdItem } from '@logic/types';
import { fetchLibraryDeltaSyncFromSupabase } from '@logic/services/LibrarySupabaseService';
import { getCachedLibraryList } from '@logic/services/libraryCacheService';
import { fetchTeachingPaginated } from '@logic/services/TeachingService';
import { fetchActivitiesPaginated } from '@logic/services/ActivityService';
import { fetchTracerProjects } from '@logic/services/TracerService';
import { fetchPublicationsPaginated } from '@logic/services/PublicationService';
import { fetchVipAd } from '@logic/services/AdService';
import { executePingHeartbeat } from '@logic/services/PingMonitoringService';
import { AccessMode, checkServerSessionStatus, SessionStatus } from '@logic/services/AccessService';
import { hydrateResearchDbMode } from '@logic/libs/researchDbClient';
import Sidebar from '@ui/components/layout/Sidebar';
import Header from '@ui/components/layout/Header';
import LayoutWrapper from '@ui/components/layout/LayoutWrapper';
import DashboardMain from '@modules/dashboard/DashboardMain';
import ReloadPrompt from '@ui/components/layout/ReloadPrompt';
import PortraitOrientationGuard from '@ui/components/layout/PortraitOrientationGuard';
import VipAdModal from '@ui/components/layout/VipAdModal';
import LoginView from '@modules/auth/LoginView';
import DeveloperRouteGuard from '@modules/auth/DeveloperRouteGuard';
import AccessModeRouteGuard from '@modules/auth/AccessModeRouteGuard';

import { lazyWithRetry } from '@logic/utils/lazyWithRetry';
import {
  preloadCoreModulesOnIdle,
  routeImporters,
} from '@logic/utils/routePreloader';
import RouteErrorBoundary from '@ui/components/common/RouteErrorBoundary';
import { GuidedTourProvider } from '@logic/context/GuidedTourContext';
import GuidedTourOverlay from '@ui/components/common/GuidedTourOverlay';
import TourPromptModal from '@ui/components/common/TourPromptModal';

const LibraryMain = lazyWithRetry(routeImporters.LibraryMain);
const LibraryForm = lazyWithRetry(routeImporters.LibraryForm);
const LibraryEditForm = lazyWithRetry(routeImporters.LibraryEditForm);
const FoldersMain = lazyWithRetry(routeImporters.FoldersMain);
const AllQuestion = lazyWithRetry(routeImporters.AllQuestion);
const QuestionDetailView = lazyWithRetry(routeImporters.QuestionDetailView);
const ApiKeyManagerPage = lazyWithRetry(routeImporters.ApiKeyManagerPage);
const UserProfileView = lazyWithRetry(routeImporters.UserProfileView);
const FindArticle = lazyWithRetry(routeImporters.FindArticle);
const ArchivedArticle = lazyWithRetry(routeImporters.ArchivedArticle);
const ArchivedBook = lazyWithRetry(routeImporters.ArchivedBook);
const NotebookMain = lazyWithRetry(routeImporters.NotebookMain);
const NoteEditorPage = lazyWithRetry(routeImporters.NoteEditorPage);
const AllReview = lazyWithRetry(routeImporters.AllReview);
const ReviewDetail = lazyWithRetry(routeImporters.ReviewDetail);
const ReviewProjectFormPage = lazyWithRetry(routeImporters.ReviewProjectFormPage);
const LibraryPerformancePage = lazyWithRetry(routeImporters.LibraryPerformancePage);
const ActivityMain = lazyWithRetry(routeImporters.ActivityMain);
const TeachingMain = lazyWithRetry(routeImporters.TeachingMain);
const CVMain = lazyWithRetry(routeImporters.CVMain);
const TracerMain = lazyWithRetry(routeImporters.TracerMain);
const TracerDetail = lazyWithRetry(routeImporters.TracerDetail);
const ResearchNoteEditorPage = lazyWithRetry(routeImporters.ResearchNoteEditorPage);
const ResearchReferenceNotesPage = lazyWithRetry(routeImporters.ResearchReferenceNotesPage);
const ResearchQuoteFinderPage = lazyWithRetry(routeImporters.ResearchQuoteFinderPage);
const BrainstormingMain = lazyWithRetry(routeImporters.BrainstormingMain);
const BrainstormingDetail = lazyWithRetry(routeImporters.BrainstormingDetail);
const PublicationMain = lazyWithRetry(routeImporters.PublicationMain);
const CollaborationMain = lazyWithRetry(routeImporters.CollaborationMain);
const ConnectionTestMain = lazyWithRetry(routeImporters.ConnectionTestMain);
const SandboxHubMain = lazyWithRetry(routeImporters.SandboxHubMain);
const ExtractionSandboxMain = lazyWithRetry(routeImporters.ExtractionSandboxMain);
const PdfViewerSandboxMain = lazyWithRetry(routeImporters.PdfViewerSandboxMain);
const AcademicSearchSandboxMain = lazyWithRetry(routeImporters.AcademicSearchSandboxMain);
const YoutubeSearchSandboxMain = lazyWithRetry(routeImporters.YoutubeSearchSandboxMain);
const ImageSearchSandboxMain = lazyWithRetry(routeImporters.ImageSearchSandboxMain);
const ImageGenSandboxMain = lazyWithRetry(routeImporters.ImageGenSandboxMain);
const TranslationSandboxMain = lazyWithRetry(routeImporters.TranslationSandboxMain);
const LoaderSandboxMain = lazyWithRetry(routeImporters.LoaderSandboxMain);
const CapacityPage = lazyWithRetry(routeImporters.CapacityPage);
const NotificationsPage = lazyWithRetry(routeImporters.NotificationsPage);
const AppTourHubPage = lazyWithRetry(routeImporters.AppTourHubPage);

import { BRAND_ASSETS } from '@ui/styles/assets';
import { FormPageContainer } from '@ui/components/common/FormComponents';
import { GlobalAppLoader } from '@ui/components/common/LoadingComponents';
import {
  GlobalStartupLoader,
  ModuleEntranceGate,
  getDnaGateModuleKey,
} from '@ui/components/common/loaders';
import {
  ResearchDetailSkeleton,
  ResearchNoteEditorSkeleton,
  ResearchQuoteFinderSkeleton,
  ResearchReferenceNotesSkeleton,
} from '@modules/research/Tracer/components/ResearchPageSkeletons';

const RouteSuspenseFallback: React.FC = () => {
  const { pathname } = useLocation();
  if (getDnaGateModuleKey(pathname)) {
    return <div aria-hidden="true" className="min-h-96 bg-white" />;
  }
  if (/^\/research\/[^/]+\/quotes\/find\/?$/.test(pathname)) {
    return <ResearchQuoteFinderSkeleton />;
  }
  if (/^\/research\/[^/]+\/references\/[^/]+\/?$/.test(pathname)) {
    return <ResearchReferenceNotesSkeleton />;
  }
  if (/^\/research\/[^/]+\/notes\/(?:new|[^/]+)\/?$/.test(pathname)) {
    return (
      <FormPageContainer className="pb-16">
        <ResearchNoteEditorSkeleton />
      </FormPageContainer>
    );
  }
  if (/^\/research\/(?!literature-review|tracer|brainstorming|publication)[^/]+\/?$/.test(pathname)) {
    return (
      <FormPageContainer className="pb-16">
        <ResearchDetailSkeleton />
      </FormPageContainer>
    );
  }
  return <GlobalAppLoader />;
};

// Global Scroll Reset Component
const ScrollToTop = () => {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
};

const LegacyParamRedirect: React.FC<{ toPrefix: string }> = ({ toPrefix }) => {
  const { id } = useParams<{ id?: string }>();
  const location = useLocation();
  const target = id ? `${toPrefix}/${id}` : toPrefix;
  return <Navigate to={target} state={location.state} replace />;
};

const LegacyWildcardRedirect: React.FC<{ toPrefix: string }> = ({ toPrefix }) => {
  const params = useParams();
  const location = useLocation();
  const rest = params['*'] || '';
  const target = rest ? `${toPrefix}/${rest}` : toPrefix;
  return <Navigate to={target} state={location.state} replace />;
};

interface XeenapsAppProps {
  isStartupComplete: boolean;
  onInitialReady: () => void;
  devUnlocked: boolean;
  accessMode: AccessMode;
}

const XeenapsApp: React.FC<XeenapsAppProps> = ({
  isStartupComplete,
  onInitialReady,
  devUnlocked,
  accessMode,
}) => {
  const { pathname } = useLocation();
  const isDashboardRoute = pathname === '/' || pathname === '/dashboard';

  const [items, setItems] = useState<LibraryItem[]>([]);
  const [teachingItems, setTeachingItems] = useState<TeachingItem[]>([]);
  const [activityItems, setActivityItems] = useState<ActivityItem[]>([]);
  const [tracerProjects, setTracerProjects] = useState<TracerProject[]>([]);
  const [publicationItems, setPublicationItems] = useState<PublicationItem[]>([]);

  const [isLoading, setIsLoading] = useState(true);
  const [isDashboardLoading, setIsDashboardLoading] = useState(false);
  const [isLibraryReady, setIsLibraryReady] = useState(false);
  const [isDashboardReady, setIsDashboardReady] = useState(!isDashboardRoute);
  const [isVipAdReady, setIsVipAdReady] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);

  const dashboardLoadedRef = useRef(false);
  const dashboardFetchingRef = useRef(false);
  const initialReadyReportedRef = useRef(false);

  // VIP ADS STATE
  const [vipAd, setVipAd] = useState<VipAdItem | null>(null);
  const [showAd, setShowAd] = useState(false);

  const loadDashboardData = useCallback(async (showSpinner = true) => {
    if (dashboardFetchingRef.current) return;
    dashboardFetchingRef.current = true;
    if (showSpinner) setIsDashboardLoading(true);

    try {
      const [tRes, aRes, trRes, pRes] = await Promise.all([
        fetchTeachingPaginated(1, 100, "", "", ""),
        fetchActivitiesPaginated(1, 100, "", "", "", "All"),
        fetchTracerProjects(1, 100, ""),
        fetchPublicationsPaginated(1, 100, ""),
      ]);

      setTeachingItems(tRes.items);
      setActivityItems(aRes.items);
      setTracerProjects(trRes.items);
      setPublicationItems(pRes.items);
      dashboardLoadedRef.current = true;
    } catch (e) {
      console.error("Xeenaps Dashboard Synchronization Error", e);
    } finally {
      dashboardFetchingRef.current = false;
      setIsDashboardReady(true);
      if (showSpinner) setIsDashboardLoading(false);
    }
  }, []);

  const loadLibraryData = useCallback(async (options?: { forceFull?: boolean; showSpinner?: boolean }) => {
    let warmLoaded = false;

    if (!options?.forceFull && !options?.showSpinner) {
      try {
        const cached = await getCachedLibraryList();
        if (cached.length > 0) {
          setItems(cached);
          setIsLoading(false);
          warmLoaded = true;
        }
      } catch {
        // Ignore IDB warm-start read error
      }
    }

    if (!warmLoaded && options?.showSpinner !== false) {
      setIsLoading(true);
    }

    try {
      const libData = await fetchLibraryDeltaSyncFromSupabase({
        forceFull: Boolean(options?.forceFull),
      });
      setItems(libData);
    } catch (e) {
      console.error("Xeenaps Data Synchronization Error", e);
    } finally {
      setIsLibraryReady(true);
      setIsLoading(false);
    }
  }, []);

  const handleRefresh = useCallback(async () => {
    await Promise.all([
      loadLibraryData({ showSpinner: true }),
      isDashboardRoute ? loadDashboardData(true) : Promise.resolve(),
    ]);
  }, [isDashboardRoute, loadDashboardData, loadLibraryData]);

  useEffect(() => {
    void hydrateResearchDbMode();
    void loadLibraryData({ showSpinner: true });

    // Passive Client Heartbeat (Keep-Alive per ActiveDatabaseRule.md)
    executePingHeartbeat('CLIENT_HEARTBEAT').catch(err => {
      console.warn('[KeepAlive] Passive client heartbeat warning:', err);
    });

    // Fetch VIP Ad on Mount
    const initAd = async () => {
      try {
        const ad = await fetchVipAd();
        if (ad) {
          setVipAd(ad);
          setShowAd(true);
        }
      } catch (err) {
        console.warn('[VipAd] Initial fetch warning:', err);
      } finally {
        setIsVipAdReady(true);
      }
    };
    void initAd();
  }, [loadLibraryData]);

  useEffect(() => {
    if (isDashboardRoute && !dashboardLoadedRef.current && !dashboardFetchingRef.current) {
      void loadDashboardData(true);
    } else if (!isDashboardRoute) {
      setIsDashboardReady(true);
    }
  }, [isDashboardRoute, loadDashboardData]);

  useEffect(() => {
    if (
      !initialReadyReportedRef.current &&
      isLibraryReady &&
      isDashboardReady &&
      isVipAdReady
    ) {
      initialReadyReportedRef.current = true;
      onInitialReady();
    }
  }, [isLibraryReady, isDashboardReady, isVipAdReady, onInitialReady]);

  useEffect(() => {
    if (!isStartupComplete) return;
    return preloadCoreModulesOnIdle();
  }, [isStartupComplete]);

  // --- GLOBAL OPTIMISTIC SYNC LISTENERS ---
  // These listeners are placed here at the root so they stay active 24/7
  // regardless of which page the user is currently visiting.
  useEffect(() => {
    // 1. Library Listeners
    const handleLibraryUpdate = (e: any) => {
      const item = e.detail as LibraryItem;
      setItems(prev => {
        const index = prev.findIndex(i => i.id === item.id);
        return index > -1 ? prev.map(i => i.id === item.id ? item : i) : [item, ...prev];
      });
    };
    const handleLibraryBatchUpdate = (e: any) => {
      const incoming = Array.isArray(e.detail) ? (e.detail as LibraryItem[]) : [];
      if (incoming.length === 0) return;
      setItems(prev => {
        const incomingMap = new Map(incoming.map(item => [item.id, item]));
        const existingIds = new Set(prev.map(i => i.id));
        const updatedExisting = prev.map(i => incomingMap.get(i.id) || i);
        const brandNew = incoming.filter(i => !existingIds.has(i.id));
        return [...brandNew, ...updatedExisting];
      });
    };
    const handleLibraryDelete = (e: any) => {
      setItems(prev => prev.filter(i => i.id !== e.detail));
    };

    // 2. Teaching Listeners
    const handleTeachingUpdate = (e: any) => {
      const item = e.detail as TeachingItem;
      setTeachingItems(prev => {
        const index = prev.findIndex(i => i.id === item.id);
        return index > -1 ? prev.map(i => i.id === item.id ? item : i) : [item, ...prev];
      });
    };
    const handleTeachingDelete = (e: any) => {
      setTeachingItems(prev => prev.filter(i => i.id !== e.detail));
    };

    // 3. Activity Listeners
    const handleActivityUpdate = (e: any) => {
      const item = e.detail as ActivityItem;
      setActivityItems(prev => {
        const index = prev.findIndex(i => i.id === item.id);
        return index > -1 ? prev.map(i => i.id === item.id ? item : i) : [item, ...prev];
      });
    };
    const handleActivityDelete = (e: any) => {
      setActivityItems(prev => prev.filter(i => i.id !== e.detail));
    };

    // 4. Tracer Listeners
    const handleTracerUpdate = (e: any) => {
      const item = e.detail as TracerProject;
      setTracerProjects(prev => {
        const index = prev.findIndex(i => i.id === item.id);
        return index > -1 ? prev.map(i => i.id === item.id ? item : i) : [item, ...prev];
      });
    };
    const handleTracerDelete = (e: any) => {
      setTracerProjects(prev => prev.filter(i => i.id !== e.detail));
    };

    // 5. Publication Listeners
    const handlePublicationUpdate = (e: any) => {
      const item = e.detail as PublicationItem;
      setPublicationItems(prev => {
        const index = prev.findIndex(i => i.id === item.id);
        return index > -1 ? prev.map(i => i.id === item.id ? item : i) : [item, ...prev];
      });
    };
    const handlePublicationDelete = (e: any) => {
      setPublicationItems(prev => prev.filter(i => i.id !== e.detail));
    };

    // 6. Question Listeners (CASCADE CLEANUP LOGIC)
    const handleQuestionDelete = (e: any) => {
      const deletedId = e.detail;
      // Real-time cleanup of question references in Teaching Sessions
      setTeachingItems(prev => prev.map(session => ({
        ...session,
        questionBankId: Array.isArray(session.questionBankId)
          ? session.questionBankId.filter(q => q.id !== deletedId)
          : []
      })));
    };

    window.addEventListener('xeenaps-library-updated', handleLibraryUpdate);
    window.addEventListener('xeenaps-library-batch-updated', handleLibraryBatchUpdate);
    window.addEventListener('xeenaps-library-deleted', handleLibraryDelete);
    window.addEventListener('xeenaps-teaching-updated', handleTeachingUpdate);
    window.addEventListener('xeenaps-teaching-deleted', handleTeachingDelete);
    window.addEventListener('xeenaps-activity-updated', handleActivityUpdate);
    window.addEventListener('xeenaps-activity-deleted', handleActivityDelete);
    window.addEventListener('xeenaps-tracer-updated', handleTracerUpdate);
    window.addEventListener('xeenaps-tracer-deleted', handleTracerDelete);
    window.addEventListener('xeenaps-publication-updated', handlePublicationUpdate);
    window.addEventListener('xeenaps-publication-deleted', handlePublicationDelete);
    window.addEventListener('xeenaps-question-deleted', handleQuestionDelete);

    return () => {
      window.removeEventListener('xeenaps-library-updated', handleLibraryUpdate);
      window.removeEventListener('xeenaps-library-batch-updated', handleLibraryBatchUpdate);
      window.removeEventListener('xeenaps-library-deleted', handleLibraryDelete);
      window.removeEventListener('xeenaps-teaching-updated', handleTeachingUpdate);
      window.removeEventListener('xeenaps-teaching-deleted', handleTeachingDelete);
      window.removeEventListener('xeenaps-activity-updated', handleActivityUpdate);
      window.removeEventListener('xeenaps-activity-deleted', handleActivityDelete);
      window.removeEventListener('xeenaps-tracer-updated', handleTracerUpdate);
      window.removeEventListener('xeenaps-tracer-deleted', handleTracerDelete);
      window.removeEventListener('xeenaps-publication-updated', handlePublicationUpdate);
      window.removeEventListener('xeenaps-publication-deleted', handlePublicationDelete);
      window.removeEventListener('xeenaps-question-deleted', handleQuestionDelete);
    };
  }, []);

  useEffect(() => {
    const forceCloseSidebar = () => {
      setIsMobileSidebarOpen(false);
    };

    const handleReentry = () => {
      if (document.visibilityState === 'visible') {
        forceCloseSidebar();
      }
    };

    window.addEventListener('visibilitychange', handleReentry);
    window.addEventListener('pageshow', handleReentry);
    window.addEventListener('focus', handleReentry);
    window.addEventListener('blur', forceCloseSidebar); 
    
    return () => {
      window.removeEventListener('visibilitychange', handleReentry);
      window.removeEventListener('pageshow', handleReentry);
      window.removeEventListener('focus', handleReentry);
      window.removeEventListener('blur', forceCloseSidebar);
    };
  }, []);

  return (
    <>
      <ScrollToTop />
      {/* VIP ADS MODAL (appears after GlobalStartupLoader finishes >= 3 loops) */}
      {isStartupComplete && showAd && vipAd && (
        <VipAdModal data={vipAd} onClose={() => setShowAd(false)} />
      )}
      
      <LayoutWrapper
        searchQuery={searchQuery}
        setSearchQuery={setSearchQuery}
        onRefresh={handleRefresh}
        isLoading={isLoading}
        isMobileSidebarOpen={isMobileSidebarOpen}
        setIsMobileSidebarOpen={setIsMobileSidebarOpen}
        devUnlocked={devUnlocked}
        accessMode={accessMode}
      >
        <ModuleEntranceGate>
          <RouteErrorBoundary>
            <React.Suspense fallback={<RouteSuspenseFallback />}>
              <Routes>
            <Route 
              path="/dashboard" 
              element={
                <DashboardMain 
                  libraryItems={items} 
                  teachingItems={teachingItems}
                  activityItems={activityItems}
                  tracerProjects={tracerProjects}
                  publicationItems={publicationItems}
                  isLoading={isLoading || isDashboardLoading}
                  onRefresh={handleRefresh} 
                />
              } 
            />
            
            {/* --- ROOT REDIRECT --- */}
            <Route path="/" element={<Navigate to="/dashboard" replace />} />
            
            {/* --- LIBRARY MAIN MOVED --- */}
            <Route path="/library" element={<LibraryMain items={items} isLoading={isLoading} onRefresh={handleRefresh} globalSearch={searchQuery} isMobileSidebarOpen={isMobileSidebarOpen} />} />
            <Route path="/library/:id/performance" element={<LibraryPerformancePage items={items} />} />
            <Route path="/library/:id/notes" element={<NotebookMain libraryItems={items} isMobileSidebarOpen={isMobileSidebarOpen} />} />
            <Route path="/library/:id/notes/new" element={<NoteEditorPage libraryItems={items} />} />
            <Route path="/library/:id/notes/:noteId" element={<NoteEditorPage libraryItems={items} />} />
            
            <Route path="/folders" element={<FoldersMain onRefresh={handleRefresh} globalSearch={searchQuery} isMobileSidebarOpen={isMobileSidebarOpen} />} />
            <Route path="/folders/:folderId" element={<FoldersMain onRefresh={handleRefresh} globalSearch={searchQuery} isMobileSidebarOpen={isMobileSidebarOpen} />} />
            <Route path="/favorite" element={<Navigate to="/library?favorite=1" replace />} />
            <Route path="/bookmark" element={<Navigate to="/library?bookmark=1" replace />} />
            
            <Route path="/notebook" element={<NotebookMain libraryItems={items} isMobileSidebarOpen={isMobileSidebarOpen} />} />
            <Route path="/notebook/new" element={<NoteEditorPage libraryItems={items} />} />
            <Route path="/notebook/:noteId" element={<NoteEditorPage libraryItems={items} />} />
            <Route path="/find-article" element={<FindArticle />} />
            <Route path="/find-literature" element={<Navigate to="/find-article" replace />} />
            <Route path="/archived-articles" element={<ArchivedArticle />} />
            <Route path="/archived-books" element={<ArchivedBook />} />

            {/* Standalone Brainstorming, Research (Tracer), Publication & Literature Review */}
            <Route
              path="/brainstorming"
              element={
                <AccessModeRouteGuard moduleKey="brainstorming" accessMode={accessMode}>
                  <BrainstormingMain />
                </AccessModeRouteGuard>
              }
            />
            <Route
              path="/brainstorming/new"
              element={
                <AccessModeRouteGuard moduleKey="brainstorming" accessMode={accessMode}>
                  <BrainstormingDetail libraryItems={items} />
                </AccessModeRouteGuard>
              }
            />
            <Route
              path="/brainstorming/:id"
              element={
                <AccessModeRouteGuard moduleKey="brainstorming" accessMode={accessMode}>
                  <BrainstormingDetail libraryItems={items} />
                </AccessModeRouteGuard>
              }
            />

            <Route
              path="/research"
              element={
                <AccessModeRouteGuard moduleKey="research" accessMode={accessMode}>
                  <TracerMain />
                </AccessModeRouteGuard>
              }
            />
            <Route
              path="/research/new"
              element={
                <AccessModeRouteGuard moduleKey="research" accessMode={accessMode}>
                  <TracerDetail libraryItems={items} />
                </AccessModeRouteGuard>
              }
            />
            <Route
              path="/research/literature-review"
              element={
                <AccessModeRouteGuard moduleKey="literature-review" accessMode={accessMode}>
                  <AllReview />
                </AccessModeRouteGuard>
              }
            />
            <Route
              path="/research/literature-review/new"
              element={
                <AccessModeRouteGuard moduleKey="literature-review" accessMode={accessMode}>
                  <ReviewProjectFormPage />
                </AccessModeRouteGuard>
              }
            />
            <Route
              path="/research/literature-review/:id/edit"
              element={
                <AccessModeRouteGuard moduleKey="literature-review" accessMode={accessMode}>
                  <ReviewProjectFormPage />
                </AccessModeRouteGuard>
              }
            />
            <Route
              path="/research/literature-review/:id"
              element={
                <AccessModeRouteGuard moduleKey="literature-review" accessMode={accessMode}>
                  <ReviewDetail libraryItems={items} isMobileSidebarOpen={isMobileSidebarOpen} />
                </AccessModeRouteGuard>
              }
            />
            <Route path="/research/tracer" element={<Navigate to="/research" replace />} />
            <Route path="/research/tracer/:id" element={<LegacyParamRedirect toPrefix="/research" />} />
            <Route path="/research/brainstorming" element={<Navigate to="/brainstorming" replace />} />
            <Route path="/research/brainstorming/:id" element={<LegacyParamRedirect toPrefix="/brainstorming" />} />
            <Route path="/research/publication/*" element={<LegacyWildcardRedirect toPrefix="/publication" />} />
            <Route
              path="/research/:id/notes/new"
              element={
                <AccessModeRouteGuard moduleKey="research" accessMode={accessMode}>
                  <ResearchNoteEditorPage />
                </AccessModeRouteGuard>
              }
            />
            <Route
              path="/research/:id/notes/:noteId"
              element={
                <AccessModeRouteGuard moduleKey="research" accessMode={accessMode}>
                  <ResearchNoteEditorPage />
                </AccessModeRouteGuard>
              }
            />
            <Route
              path="/research/:id/references/:refId"
              element={
                <AccessModeRouteGuard moduleKey="research" accessMode={accessMode}>
                  <ResearchReferenceNotesPage libraryItems={items} />
                </AccessModeRouteGuard>
              }
            />
            <Route
              path="/research/:id/quotes/find"
              element={
                <AccessModeRouteGuard moduleKey="research" accessMode={accessMode}>
                  <ResearchQuoteFinderPage libraryItems={items} />
                </AccessModeRouteGuard>
              }
            />
            <Route
              path="/research/:id"
              element={
                <AccessModeRouteGuard moduleKey="research" accessMode={accessMode}>
                  <TracerDetail libraryItems={items} />
                </AccessModeRouteGuard>
              }
            />

            <Route
              path="/publication/*"
              element={
                <AccessModeRouteGuard moduleKey="publication" accessMode={accessMode}>
                  <PublicationMain />
                </AccessModeRouteGuard>
              }
            />
            
            <Route
              path="/questions"
              element={
                <AccessModeRouteGuard moduleKey="question-bank" accessMode={accessMode}>
                  <AllQuestion items={items} />
                </AccessModeRouteGuard>
              }
            />
            <Route
              path="/questions/:questionId"
              element={
                <AccessModeRouteGuard moduleKey="question-bank" accessMode={accessMode}>
                  <QuestionDetailView libraryItems={items} />
                </AccessModeRouteGuard>
              }
            />
            
            <Route
              path="/activities/*"
              element={
                <AccessModeRouteGuard moduleKey="activities" accessMode={accessMode}>
                  <ActivityMain />
                </AccessModeRouteGuard>
              }
            />

            <Route
              path="/teaching/*"
              element={
                <AccessModeRouteGuard moduleKey="teaching" accessMode={accessMode}>
                  <TeachingMain />
                </AccessModeRouteGuard>
              }
            />

            <Route
              path="/cv-architect/*"
              element={
                <AccessModeRouteGuard moduleKey="cv-architect" accessMode={accessMode}>
                  <CVMain />
                </AccessModeRouteGuard>
              }
            />

            <Route path="/tutorial" element={<Navigate to="/app-tour" replace />} />
            
            <Route path="/collaboration/*" element={<CollaborationMain />} />
            
            <Route path="/capacity" element={<CapacityPage />} />
            <Route path="/notifications" element={<NotificationsPage />} />

            <Route
              path="/connection-test"
              element={
                <DeveloperRouteGuard devUnlocked={devUnlocked} areaLabel="Connection Test">
                  <ConnectionTestMain />
                </DeveloperRouteGuard>
              }
            />
            
            <Route
              path="/sandbox"
              element={
                <DeveloperRouteGuard devUnlocked={devUnlocked} areaLabel="Sandbox Hub">
                  <SandboxHubMain />
                </DeveloperRouteGuard>
              }
            />
            <Route
              path="/sandbox/extraction"
              element={
                <DeveloperRouteGuard devUnlocked={devUnlocked} areaLabel="Extraction Sandbox">
                  <ExtractionSandboxMain />
                </DeveloperRouteGuard>
              }
            />
            <Route
              path="/sandbox/pdf-viewer"
              element={
                <DeveloperRouteGuard devUnlocked={devUnlocked} areaLabel="PDF Viewer Sandbox">
                  <PdfViewerSandboxMain />
                </DeveloperRouteGuard>
              }
            />
            <Route
              path="/sandbox/academic-search"
              element={
                <DeveloperRouteGuard devUnlocked={devUnlocked} areaLabel="Academic Search Sandbox">
                  <AcademicSearchSandboxMain />
                </DeveloperRouteGuard>
              }
            />
            <Route
              path="/sandbox/youtube-search"
              element={
                <DeveloperRouteGuard devUnlocked={devUnlocked} areaLabel="YouTube Search Sandbox">
                  <YoutubeSearchSandboxMain />
                </DeveloperRouteGuard>
              }
            />
            <Route
              path="/sandbox/image-search"
              element={
                <DeveloperRouteGuard devUnlocked={devUnlocked} areaLabel="Image Search Sandbox">
                  <ImageSearchSandboxMain />
                </DeveloperRouteGuard>
              }
            />
            <Route
              path="/sandbox/image-gen"
              element={
                <DeveloperRouteGuard devUnlocked={devUnlocked} areaLabel="Image Generation Sandbox">
                  <ImageGenSandboxMain />
                </DeveloperRouteGuard>
              }
            />
            <Route
              path="/sandbox/translation"
              element={
                <DeveloperRouteGuard devUnlocked={devUnlocked} areaLabel="Translation Sandbox">
                  <TranslationSandboxMain />
                </DeveloperRouteGuard>
              }
            />
            <Route
              path="/sandbox/loaders"
              element={
                <DeveloperRouteGuard devUnlocked={devUnlocked} areaLabel="Loader Sandbox">
                  <LoaderSandboxMain />
                </DeveloperRouteGuard>
              }
            />
            
            <Route path="/add" element={isLoading ? <GlobalAppLoader /> : <LibraryForm onComplete={() => void loadLibraryData({ showSpinner: false })} items={items} />} />
            <Route path="/edit/:id" element={isLoading ? <GlobalAppLoader /> : <LibraryEditForm onComplete={() => void loadLibraryData({ showSpinner: false })} items={items} />} />
            <Route
              path="/setting"
              element={
                <DeveloperRouteGuard devUnlocked={devUnlocked} areaLabel="Developer Settings">
                  <ApiKeyManagerPage initialTab="S3_STORAGE" />
                </DeveloperRouteGuard>
              }
            />
            <Route
              path="/settings/api-keys"
              element={
                <DeveloperRouteGuard devUnlocked={devUnlocked} areaLabel="API Keys Settings">
                  <ApiKeyManagerPage initialTab="SCRAPINGANT" />
                </DeveloperRouteGuard>
              }
            />
            <Route
              path="/settings/database-sync"
              element={
                <DeveloperRouteGuard devUnlocked={devUnlocked} areaLabel="Database Sync Settings">
                  <ApiKeyManagerPage initialTab="DB_SYNC" />
                </DeveloperRouteGuard>
              }
            />
            <Route
              path="/settings/push-notifications"
              element={
                <DeveloperRouteGuard devUnlocked={devUnlocked} areaLabel="Push Notification Settings">
                  <ApiKeyManagerPage initialTab="PUSH_NOTIF" />
                </DeveloperRouteGuard>
              }
            />
            <Route
              path="/settings/capacity"
              element={
                <DeveloperRouteGuard devUnlocked={devUnlocked} areaLabel="Storage Nodes Settings">
                  <ApiKeyManagerPage initialTab="S3_STORAGE" />
                </DeveloperRouteGuard>
              }
            />
            <Route
              path="/settings/access"
              element={
                <DeveloperRouteGuard devUnlocked={devUnlocked} areaLabel="Access Mode Settings">
                  <ApiKeyManagerPage initialTab="USER_ACCESS" />
                </DeveloperRouteGuard>
              }
            />
            <Route path="/settings/storage" element={<Navigate to="/settings/capacity" replace />} />
            <Route path="/profile" element={isLoading ? <GlobalAppLoader /> : <UserProfileView />} />
            <Route path="/app-tour" element={<AppTourHubPage />} />
            
            <Route path="*" element={<Navigate to="/dashboard" replace />} />
            </Routes>
            </React.Suspense>
          </RouteErrorBoundary>
        </ModuleEntranceGate>
      </LayoutWrapper>
    </>
  );
};

const App: React.FC = () => {
  const [isCheckingAuth, setIsCheckingAuth] = useState<boolean>(true);
  const [sessionStatus, setSessionStatus] = useState<SessionStatus>({
    authenticated: false,
    role: null,
    devUnlocked: false,
    devExpiresAt: null,
    accessMode: 'pro',
  });
  const [isAppDataReady, setIsAppDataReady] = useState<boolean>(false);
  const [isStartupComplete, setIsStartupComplete] = useState<boolean>(false);

  const handleInitialDataReady = useCallback(() => {
    setIsAppDataReady(true);
  }, []);

  const handleStartupComplete = useCallback(() => {
    setIsStartupComplete(true);
  }, []);

  useEffect(() => {
    let active = true;
    void checkServerSessionStatus().then((status) => {
      if (!active) return;
      setSessionStatus(status);
      if (status.authenticated) {
        void hydrateResearchDbMode();
      }
      setIsCheckingAuth(false);
    });

    const handleAuthUpdated = (e: Event) => {
      const detail = (e as CustomEvent<SessionStatus>).detail;
      if (detail) {
        setSessionStatus(detail);
      }
    };
    window.addEventListener('xeenaps-auth-updated', handleAuthUpdated);

    return () => {
      active = false;
      window.removeEventListener('xeenaps-auth-updated', handleAuthUpdated);
    };
  }, []);

  useEffect(() => {
    if (!sessionStatus.devUnlocked || !sessionStatus.devExpiresAt) return;
    const msRemaining = Math.max(1000, sessionStatus.devExpiresAt - Date.now() + 500);
    const timer = window.setTimeout(() => {
      void checkServerSessionStatus();
    }, msRemaining);
    return () => window.clearTimeout(timer);
  }, [sessionStatus.devUnlocked, sessionStatus.devExpiresAt]);

  const isAuthenticated = sessionStatus.authenticated;
  const showStartupSplash = (isCheckingAuth || isAuthenticated) && !isStartupComplete;

  return (
    <Router>
      <ReloadPrompt isAuthenticated={isAuthenticated} />
      <PortraitOrientationGuard />
      <GlobalStartupLoader
        isActive={showStartupSplash}
        isAppReady={!isCheckingAuth && isAuthenticated && isAppDataReady}
        minLoops={3}
        onComplete={handleStartupComplete}
      />

      {isCheckingAuth ? null : !isAuthenticated ? (
        <Routes>
          <Route
            path="/login"
            element={
              <LoginView
                onLogin={(status) => {
                  setIsAppDataReady(false);
                  setIsStartupComplete(false);
                  setSessionStatus(status);
                  void hydrateResearchDbMode();
                }}
              />
            }
          />
          <Route path="*" element={<Navigate to="/login" replace />} />
        </Routes>
      ) : (
        <GuidedTourProvider>
          <XeenapsApp
            isStartupComplete={isStartupComplete}
            onInitialReady={handleInitialDataReady}
            devUnlocked={sessionStatus.devUnlocked}
            accessMode={sessionStatus.accessMode}
          />
          {isStartupComplete && <GuidedTourOverlay />}
          {isStartupComplete && <TourPromptModal />}
        </GuidedTourProvider>
      )}
    </Router>
  );
};

export default App;