import React, { useCallback, useEffect, useMemo, useState } from 'react';
// @ts-ignore
import { Route, Routes, useNavigate } from 'react-router-dom';
import {
  ArrowDownTrayIcon,
  DocumentTextIcon,
  EyeIcon,
  PencilSquareIcon,
  PlusIcon,
  TrashIcon,
} from '@heroicons/react/24/outline';
import { CVDocument, CVTemplateType } from '@logic/types';
import {
  deleteCVDocument,
  extractSmartCvIdentity,
  fetchCVList,
  fetchSourceDataForCV,
} from '@logic/services/CVService';
import {
  resolveCVColorTheme,
  resolveCVFontOption,
} from '@logic/services/cvStyleConfig';
import { formatUserDate, showXeenapsDeleteConfirm, showXeenapsToast } from '@logic/utils';
import { lazyWithRetry } from '@logic/utils/lazyWithRetry';
import { useGuidedTour } from '@logic/context/GuidedTourContext';
import { useRouteTourStarter } from '@logic/hooks/useRouteTourStarter';
import { GlobalAppLoader } from '@ui/components/common/LoadingComponents';
import { SmartSearchBox } from '@ui/components/common/SearchComponents';
import { FormDropdown } from '@ui/components/common/FormComponents';
import TourTriggerButton from '@ui/components/common/TourTriggerButton';
import ModuleTourHubModal from '@ui/components/common/ModuleTourHubModal';
import { ALL_CV_TOUR_IDS, useCvDirectoryTourDemo } from './useCvTourDemo';

const CVBuilderPage = lazyWithRetry(() =>
  import('./CVBuilderPage').then((m) => ({ default: m.CVBuilderPage }))
);

const TEMPLATE_FILTER_OPTIONS = [
  'All Templates',
  CVTemplateType.MODERN,
  CVTemplateType.ACADEMIC,
  CVTemplateType.PROFESSIONAL,
];

const CVDirectory: React.FC = () => {
  const navigate = useNavigate();
  const { reopenHubRequest, clearReopenHubRequest } = useGuidedTour();
  useRouteTourStarter(ALL_CV_TOUR_IDS);
  const tourDemo = useCvDirectoryTourDemo();
  const [isTourHubOpen, setIsTourHubOpen] = useState(false);

  const [cvList, setCvList] = useState<CVDocument[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [templateFilter, setTemplateFilter] = useState('All Templates');
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  useEffect(() => {
    if (reopenHubRequest?.hubId === 'cv-architect') {
      setIsTourHubOpen(true);
      clearReopenHubRequest();
    }
  }, [reopenHubRequest, clearReopenHubRequest]);

  const loadCVs = useCallback(async () => {
    setIsLoading(true);
    try {
      const items = await fetchCVList();
      setCvList(items);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCVs();
  }, [loadCVs]);

  const effectiveSearchQuery = tourDemo.isActive ? tourDemo.searchQuery : searchQuery;
  const effectiveTemplateFilter = tourDemo.isActive ? tourDemo.templateFilter : templateFilter;

  const filteredList = useMemo(() => {
    if (tourDemo.isActive) return tourDemo.cvList;
    const q = effectiveSearchQuery.trim().toLowerCase();
    return cvList.filter((item) => {
      if (effectiveTemplateFilter !== 'All Templates' && item.template !== effectiveTemplateFilter) {
        return false;
      }
      if (!q) return true;
      return `${item.title} ${item.template} ${item.aiSummary}`.toLowerCase().includes(q);
    });
  }, [tourDemo.isActive, tourDemo.cvList, cvList, effectiveSearchQuery, effectiveTemplateFilter]);

  const handleDelete = async (cv: CVDocument) => {
    if (tourDemo.isActive) {
      showXeenapsToast('info', 'Tour mode uses read-only demo CV records.');
      return;
    }
    const confirmed = await showXeenapsDeleteConfirm(1);
    if (!confirmed) return;

    const ok = await deleteCVDocument(cv.id);
    if (ok) {
      setCvList((prev) => prev.filter((item) => item.id !== cv.id));
      showXeenapsToast('success', 'CV configuration deleted.');
    } else {
      showXeenapsToast('error', 'Failed to delete CV configuration.');
    }
  };

  const handleQuickDownloadPdf = async (cv: CVDocument) => {
    setDownloadingId(cv.id);
    try {
      const sources = tourDemo.isActive
        ? (await import('./cvDemoFixtures')).DEMO_CV_SOURCE_DATA
        : await fetchSourceDataForCV();
      const identity = extractSmartCvIdentity(sources.profile, sources.resolvedPhotoUrl);

      const eduSet = new Set(cv.selectedEducationIds || []);
      const careerSet = new Set(cv.selectedCareerIds || []);
      const pubSet = new Set(cv.selectedPublicationIds || []);
      const actSet = new Set(cv.selectedActivityIds || []);

      const { exportCVToPdf } = await import('@logic/services/CVPdfExportService');
      await exportCVToPdf({
        documentTitle: cv.title,
        theme: cv.template,
        fontStyle: cv.fontStyle,
        colorTheme: cv.colorTheme,
        identity,
        includePhoto: Boolean(cv.includePhoto),
        professionalStatement: cv.aiSummary || '',
        education: sources.education.filter((e) => eduSet.has(e.id)),
        career: sources.career.filter((c) => careerSet.has(c.id)),
        publications: sources.publications.filter((p) => pubSet.has(p.id)),
        activities: sources.activities.filter((a) => actSet.has(a.id)),
      });
      showXeenapsToast('success', 'CV exported as PDF.');
    } catch (err: any) {
      showXeenapsToast('error', err?.message || 'Failed to export CV PDF.');
    } finally {
      setDownloadingId(null);
    }
  };

  return (
    <div className="w-full max-w-6xl mx-auto py-3 space-y-5">
      <ModuleTourHubModal
        hubId="cv-architect"
        isOpen={isTourHubOpen}
        onClose={() => setIsTourHubOpen(false)}
      />

      {/* Top Page Header (matched to NotebookMain.tsx heading style, no subheading) */}
      <div className="flex flex-wrap md:flex-nowrap items-center justify-between gap-2.5 shrink-0">
        <div className="order-1 flex items-center gap-2 sm:gap-3 min-w-0 flex-1 md:flex-initial">
          <div className="min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              <h1 className="text-lg font-extrabold text-primary tracking-tight truncate">
                CV Generator
              </h1>
              <TourTriggerButton
                tourId="cv-directory"
                onClick={() => setIsTourHubOpen(true)}
                ariaLabel="Open CV Generator guided tours"
              />
            </div>
          </div>
        </div>

        <span className="hidden md:inline md:order-2 md:ml-auto text-xs font-medium text-slate-500 tabular-nums mr-1 shrink-0">
          {filteredList.length} {filteredList.length === 1 ? 'CV' : 'CVs'}
        </span>

        <div className="order-2 md:order-3 flex items-center gap-2 shrink-0">
          <button
            type="button"
            data-tour="cv-dir-new-btn"
            onClick={() => navigate('/cv-architect/new')}
            className="min-h-11 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary hover:bg-primary-dark text-white text-sm font-bold shadow-sm transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <PlusIcon className="w-4 h-4 shrink-0" strokeWidth={2.5} />
            <span>New CV</span>
          </button>
        </div>
      </div>

      {/* Filters */}
      <div
        data-tour="cv-dir-filters"
        className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3"
      >
        <SmartSearchBox
          value={effectiveSearchQuery}
          onChange={(val) => {
            if (!tourDemo.isActive) setSearchQuery(val);
          }}
          placeholder="Search CV title or statement..."
          className="flex-1"
        />
        <div className="w-full sm:w-52 shrink-0">
          <FormDropdown
            options={TEMPLATE_FILTER_OPTIONS}
            value={effectiveTemplateFilter}
            onChange={(val) => {
              if (!tourDemo.isActive) setTemplateFilter(val);
            }}
            placeholder="Filter Template"
          />
        </div>
      </div>

      {/* Content */}
      <div
        data-tour="cv-dir-list"
        className="bg-white border border-slate-200/80 rounded-2xl shadow-sm overflow-hidden"
      >
        {isLoading && !tourDemo.isActive ? (
          <div className="p-6 space-y-3">
            <div className="h-16 rounded-xl skeleton" />
            <div className="h-16 rounded-xl skeleton" />
            <div className="h-16 rounded-xl skeleton" />
          </div>
        ) : filteredList.length === 0 ? (
          <div className="px-6 py-14 text-center space-y-3">
            <DocumentTextIcon className="w-10 h-10 text-slate-300 mx-auto" />
            <div className="space-y-1">
              <h2 className="text-base font-bold text-primary">
                {cvList.length === 0 ? 'No CV Configurations Yet' : 'No Matching CV Configurations'}
              </h2>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                {cvList.length === 0
                  ? 'Create your first tailored CV from your existing Education, Career, Publications, and Activities records.'
                  : 'Try adjusting your search query or template filter.'}
              </p>
            </div>
            {cvList.length === 0 && (
              <button
                type="button"
                onClick={() => navigate('/cv-architect/new')}
                className="min-h-11 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary hover:bg-primary-dark text-white text-xs font-semibold shadow-sm transition-colors cursor-pointer"
              >
                <PlusIcon className="w-4 h-4" />
                <span>Create First CV</span>
              </button>
            )}
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {filteredList.map((cv, idx) => {
              const eduCount = cv.selectedEducationIds?.length || 0;
              const careerCount = cv.selectedCareerIds?.length || 0;
              const pubCount = cv.selectedPublicationIds?.length || 0;
              const actCount = cv.selectedActivityIds?.length || 0;
              const isDownloading = downloadingId === cv.id;
              const palette = resolveCVColorTheme(cv.colorTheme);
              const fontOpt = resolveCVFontOption(cv.fontStyle);

              return (
                <div
                  key={cv.id}
                  className="p-4 md:px-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-slate-50/70 transition-colors"
                >
                  <div className="min-w-0 space-y-1 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className="w-3 h-3 rounded-sm border border-black/10 shrink-0"
                        style={{ backgroundColor: palette.primaryHex }}
                        title={palette.label}
                      />
                      <button
                        type="button"
                        onClick={() => navigate(`/cv-architect/${cv.id}?mode=preview`)}
                        className="text-sm font-bold text-primary hover:underline text-left cursor-pointer"
                      >
                        {cv.title}
                      </button>
                    </div>
                    <p className="text-xs text-slate-500">
                      Template: {cv.template} · {fontOpt.label} · {palette.label} · {eduCount} Education · {careerCount} Career · {pubCount} Publications · {actCount} Activities · Updated {formatUserDate(cv.updatedAt || cv.createdAt)}
                    </p>
                    {cv.aiSummary && (
                      <p className="text-xs text-slate-600 line-clamp-1">
                        {cv.aiSummary}
                      </p>
                    )}
                  </div>

                  <div
                    data-tour={idx === 0 ? 'cv-dir-actions' : undefined}
                    className="flex flex-wrap items-center gap-2 shrink-0"
                  >
                    <button
                      type="button"
                      onClick={() => navigate(`/cv-architect/${cv.id}?mode=preview`)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:border-primary text-primary text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <EyeIcon className="w-3.5 h-3.5 shrink-0" />
                      <span>Preview</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => navigate(`/cv-architect/${cv.id}`)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:border-primary text-slate-700 hover:text-primary text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <PencilSquareIcon className="w-3.5 h-3.5 shrink-0" />
                      <span>Edit</span>
                    </button>

                    <button
                      type="button"
                      disabled={isDownloading}
                      onClick={() => void handleQuickDownloadPdf(cv)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-primary hover:bg-primary-dark text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
                    >
                      <ArrowDownTrayIcon className="w-3.5 h-3.5 shrink-0" />
                      <span>{isDownloading ? 'Exporting...' : 'Download PDF'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleDelete(cv)}
                      aria-label={`Delete ${cv.title}`}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-rose-200 bg-white text-rose-600 hover:bg-rose-50 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <TrashIcon className="w-3.5 h-3.5 shrink-0" />
                      <span>Delete</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

export const CVMain: React.FC = () => {
  return (
    <React.Suspense fallback={<GlobalAppLoader />}>
      <Routes>
        <Route path="/" element={<CVDirectory />} />
        <Route path="/new" element={<CVBuilderPage />} />
        <Route path="/:cvId" element={<CVBuilderPage />} />
      </Routes>
    </React.Suspense>
  );
};

export default CVMain;
