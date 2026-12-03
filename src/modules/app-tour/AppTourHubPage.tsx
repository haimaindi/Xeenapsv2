import React, { useEffect, useMemo, useState } from 'react';
// @ts-ignore
import { useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Award,
  BookOpen,
  BookOpenCheck,
  BookUp,
  BrainCog,
  CheckCircle2,
  ClipboardCheck,
  Compass,
  FileUser,
  FlaskConical,
  Folder,
  GraduationCap,
  LayoutGrid,
  NotebookPen,
  Play,
  RotateCcw,
  Search,
  UserRound,
} from 'lucide-react';
import { TOUR_MODULES_CATALOG } from '@logic/constants/tourCatalog';
import { useGuidedTour } from '@logic/context/GuidedTourContext';
import { TourModuleCatalogItem } from '@logic/types';
import ModuleTourHubModal from '@ui/components/common/ModuleTourHubModal';
import { StandardButton } from '@ui/components/common/ButtonComponents';

const renderModuleIcon = (hubId: string) => {
  switch (hubId) {
    case 'workspace-overview':
      return <Compass className="w-5 h-5" />;
    case 'dashboard':
      return <LayoutGrid className="w-5 h-5" />;
    case 'profile':
      return <UserRound className="w-5 h-5" />;
    case 'library':
      return <BookOpen className="w-5 h-5" />;
    case 'folders':
      return <Folder className="w-5 h-5" />;
    case 'find-literature':
      return <Search className="w-5 h-5" />;
    case 'notebook':
      return <NotebookPen className="w-5 h-5" />;
    case 'question-bank':
      return <ClipboardCheck className="w-5 h-5" />;
    case 'brainstorming':
      return <BrainCog className="w-5 h-5" />;
    case 'research':
      return <FlaskConical className="w-5 h-5" />;
    case 'publication':
      return <BookUp className="w-5 h-5" />;
    case 'activities':
      return <Award className="w-5 h-5" />;
    case 'teaching':
      return <GraduationCap className="w-5 h-5" />;
    case 'literature-review':
      return <BookOpenCheck className="w-5 h-5" />;
    case 'cv-architect':
      return <FileUser className="w-5 h-5" />;
    default:
      return <BookOpen className="w-5 h-5" />;
  }
};

export const AppTourHubPage: React.FC = () => {
  const navigate = useNavigate();
  const {
    isTourCompleted,
    resetTour,
    startTour,
    reopenHubRequest,
    clearReopenHubRequest,
  } = useGuidedTour();

  const [activeHubId, setActiveHubId] = useState<string | null>(null);

  // Reopen the corresponding module's section list modal when returning from a finished section tour
  useEffect(() => {
    if (!reopenHubRequest?.hubId) return;
    const matched = TOUR_MODULES_CATALOG.find(
      (mod) => mod.hubId === reopenHubRequest.hubId
    );
    if (matched && matched.sections.length > 1) {
      setActiveHubId(matched.hubId);
    }
    clearReopenHubRequest();
  }, [reopenHubRequest, clearReopenHubRequest]);

  const progressSummary = useMemo(() => {
    let totalSections = 0;
    let completedSections = 0;
    for (const mod of TOUR_MODULES_CATALOG) {
      for (const sec of mod.sections) {
        if (!sec.isAvailable) continue;
        totalSections += 1;
        if (isTourCompleted(sec.tourId)) {
          completedSections += 1;
        }
      }
    }
    return { totalSections, completedSections };
  }, [isTourCompleted]);

  const handlePrimaryModuleAction = (mod: TourModuleCatalogItem) => {
    if (mod.sections.length === 1 && mod.sections[0]?.isAvailable) {
      const onlySection = mod.sections[0];
      if (onlySection.targetRoute === '/app-tour') {
        void startTour(onlySection.tourId, { returnRoute: '/app-tour' });
        return;
      }
      navigate(onlySection.targetRoute, {
        state: {
          startTourId: onlySection.tourId,
          tourReturnRoute: '/app-tour',
        },
      });
      return;
    }
    setActiveHubId(mod.hubId);
  };

  const handleResetModuleProgress = (mod: TourModuleCatalogItem) => {
    for (const sec of mod.sections) {
      resetTour(sec.tourId);
    }
  };

  return (
    <div className="w-full max-w-5xl mx-auto py-3 pb-16 space-y-4">
      <ModuleTourHubModal
        hubId={activeHubId || ''}
        isOpen={Boolean(activeHubId)}
        onClose={() => setActiveHubId(null)}
      />

      {/* Top Page Header (matched to NotebookMain.tsx heading style, no subheading) */}
      <div className="flex flex-wrap md:flex-nowrap items-center justify-between gap-2.5 shrink-0">
        <div className="order-1 flex items-center gap-2 sm:gap-3 min-w-0 flex-1 md:flex-initial">
          <div className="min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              <h1 className="text-lg font-extrabold text-primary tracking-tight truncate">
                App Tour
              </h1>
            </div>
          </div>
        </div>

        <span className="order-2 md:ml-auto text-xs font-medium text-slate-500 tabular-nums shrink-0">
          {progressSummary.completedSections} / {progressSummary.totalSections} Completed
        </span>
      </div>

      {/* Simple Scannable Module Tour List */}
      <div className="bg-white border border-slate-200 rounded-2xl shadow-sm divide-y divide-slate-100 overflow-hidden">
        {TOUR_MODULES_CATALOG.map((mod) => {
          const availableSections = mod.sections.filter((s) => s.isAvailable);
          const completedInModule = availableSections.filter((s) =>
            isTourCompleted(s.tourId)
          ).length;
          const totalInModule = availableSections.length;
          const isModuleComplete =
            totalInModule > 0 && completedInModule === totalInModule;

          return (
            <div
              key={mod.hubId}
              className="px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 transition-colors"
            >
              <div className="flex items-center gap-3.5 min-w-0 flex-1">
                <div className="w-10 h-10 rounded-xl bg-sky-50 border border-sky-100 text-primary flex items-center justify-center shrink-0">
                  {renderModuleIcon(mod.hubId)}
                </div>

                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex items-center gap-2 min-w-0">
                    <h2 className="text-base font-bold text-primary leading-snug truncate">
                      {mod.title}
                    </h2>
                    {isModuleComplete && (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 shrink-0">
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        <span>Done</span>
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 tabular-nums">
                    <span>
                      {totalInModule} {totalInModule === 1 ? 'section' : 'sections'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{mod.estimatedMinutes}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {completedInModule}/{totalInModule} completed
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 shrink-0">
                {completedInModule > 0 && (
                  <button
                    type="button"
                    onClick={() => handleResetModuleProgress(mod)}
                    title={`Reset ${mod.title} tour progress`}
                    aria-label={`Reset ${mod.title} tour progress`}
                    className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl text-slate-400 hover:text-primary hover:bg-slate-100 transition-colors shrink-0 cursor-pointer"
                  >
                    <RotateCcw className="w-4 h-4" />
                  </button>
                )}

                {mod.hubId !== 'workspace-overview' && (
                  <button
                    type="button"
                    onClick={() => navigate(mod.moduleRoute)}
                    className="min-h-11 px-3.5 py-2 text-sm font-semibold text-slate-600 hover:text-primary hover:bg-slate-100 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Open Page
                  </button>
                )}

                <StandardButton
                  variant={isModuleComplete ? 'outline' : 'primary'}
                  onClick={() => handlePrimaryModuleAction(mod)}
                  icon={
                    mod.sections.length === 1 ? (
                      <Play className="w-4 h-4 shrink-0" />
                    ) : (
                      <ArrowRight className="w-4 h-4 shrink-0" />
                    )
                  }
                  className="shrink-0"
                >
                  {mod.sections.length === 1
                    ? isModuleComplete
                      ? 'Replay'
                      : 'Start Tour'
                    : 'Sections'}
                </StandardButton>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default AppTourHubPage;
