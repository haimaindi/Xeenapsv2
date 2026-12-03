import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
// @ts-ignore
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowUturnLeftIcon,
  DocumentCheckIcon,
  EyeIcon,
  WrenchScrewdriverIcon,
} from '@heroicons/react/24/outline';
import {
  CVColorThemeId,
  CVDocument,
  CVFontStyle,
  CVTemplateType,
} from '@logic/types';
import {
  CVSourceData,
  extractSmartCvIdentity,
  fetchCVById,
  fetchSourceDataForCV,
  matchesYearRange,
  saveCVDocument,
} from '@logic/services/CVService';
import {
  getTemplateDefaultStyle,
  normalizeCVColorTheme,
  normalizeCVFontStyle,
} from '@logic/services/cvStyleConfig';
import { draftProfessionalStatementWithAi } from '@logic/services/CVAiService';
import { showXeenapsToast } from '@logic/utils';
import { useGuidedTour } from '@logic/context/GuidedTourContext';
import { useRouteTourStarter } from '@logic/hooks/useRouteTourStarter';
import { useUnsavedChangesGuard } from '@logic/hooks/useUnsavedChangesGuard';
import TourTriggerButton from '@ui/components/common/TourTriggerButton';
import ModuleTourHubModal from '@ui/components/common/ModuleTourHubModal';
import {
  FormContentArea,
  FormPageContainer,
  FormStickyHeader,
} from '@ui/components/common/FormComponents';
import { CVIdentityPanel } from './components/CVIdentityPanel';
import { CVSectionSelector } from './components/CVSectionSelector';
import { CVStatementEditor } from './components/CVStatementEditor';
import { CVDocumentPreview } from './components/CVDocumentPreview';
import { isDemoCvId } from './cvDemoFixtures';
import { ALL_CV_TOUR_IDS, useCvBuilderTourDemo } from './useCvTourDemo';

interface CVConfigSnapshot {
  title: string;
  template: CVTemplateType;
  fontStyle: CVFontStyle;
  colorTheme: CVColorThemeId;
  includePhoto: boolean;
  aiSummary: string;
  selectedEducationIds: string[];
  selectedCareerIds: string[];
  selectedPublicationIds: string[];
  selectedActivityIds: string[];
}

const computeCvSignature = (snap: CVConfigSnapshot): string =>
  JSON.stringify({
    title: snap.title,
    template: snap.template,
    fontStyle: snap.fontStyle,
    colorTheme: snap.colorTheme,
    includePhoto: Boolean(snap.includePhoto),
    aiSummary: snap.aiSummary,
    selectedEducationIds: [...snap.selectedEducationIds],
    selectedCareerIds: [...snap.selectedCareerIds],
    selectedPublicationIds: [...snap.selectedPublicationIds],
    selectedActivityIds: [...snap.selectedActivityIds],
  });

export const CVBuilderPage: React.FC = () => {
  const { cvId } = useParams<{ cvId?: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const isNew = !cvId || cvId === 'new';
  const isDemoRoute = isDemoCvId(cvId);

  const { reopenHubRequest, clearReopenHubRequest } = useGuidedTour();
  useRouteTourStarter(ALL_CV_TOUR_IDS);
  const tourDemo = useCvBuilderTourDemo();
  const [isTourHubOpen, setIsTourHubOpen] = useState(false);

  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isDraftingAi, setIsDraftingAi] = useState(false);
  const aiAbortRef = useRef<AbortController | null>(null);

  const [viewMode, setViewMode] = useState<'edit' | 'preview'>(
    searchParams.get('mode') === 'preview' ? 'preview' : 'edit'
  );

  const [sourceData, setSourceData] = useState<CVSourceData>({
    profile: null,
    resolvedPhotoUrl: '',
    education: [],
    career: [],
    publications: [],
    activities: [],
  });

  const [existingRecord, setExistingRecord] = useState<CVDocument | null>(null);

  const initialDefaults = getTemplateDefaultStyle(CVTemplateType.MODERN);
  const [documentTitle, setDocumentTitle] = useState('');
  const [titleError, setTitleError] = useState<string | undefined>(undefined);
  const [cvTheme, setCvTheme] = useState<CVTemplateType>(CVTemplateType.MODERN);
  const [fontStyle, setFontStyle] = useState<CVFontStyle>(initialDefaults.fontStyle);
  const [colorTheme, setColorTheme] = useState<CVColorThemeId>(initialDefaults.colorTheme);
  const [includePhoto, setIncludePhoto] = useState<boolean>(false);

  const [selectedEducationIds, setSelectedEducationIds] = useState<string[]>([]);
  const [selectedCareerIds, setSelectedCareerIds] = useState<string[]>([]);
  const [selectedPublicationIds, setSelectedPublicationIds] = useState<string[]>([]);
  const [selectedActivityIds, setSelectedActivityIds] = useState<string[]>([]);

  const [baselineSnapshot, setBaselineSnapshot] = useState<CVConfigSnapshot>({
    title: '',
    template: CVTemplateType.MODERN,
    fontStyle: initialDefaults.fontStyle,
    colorTheme: initialDefaults.colorTheme,
    includePhoto: false,
    aiSummary: '',
    selectedEducationIds: [],
    selectedCareerIds: [],
    selectedPublicationIds: [],
    selectedActivityIds: [],
  });

  const [pubFromYear, setPubFromYear] = useState('');
  const [pubToYear, setPubToYear] = useState('');
  const [actFromYear, setActFromYear] = useState('');
  const [actToYear, setActToYear] = useState('');

  const [professionalStatement, setProfessionalStatement] = useState('');

  useEffect(() => {
    if (reopenHubRequest?.hubId === 'cv-architect') {
      setIsTourHubOpen(true);
      clearReopenHubRequest();
    }
  }, [reopenHubRequest, clearReopenHubRequest]);

  const applySnapshotToState = useCallback((snap: CVConfigSnapshot) => {
    setDocumentTitle(snap.title);
    setCvTheme(snap.template);
    setFontStyle(snap.fontStyle);
    setColorTheme(snap.colorTheme);
    setIncludePhoto(snap.includePhoto);
    setSelectedEducationIds(snap.selectedEducationIds);
    setSelectedCareerIds(snap.selectedCareerIds);
    setSelectedPublicationIds(snap.selectedPublicationIds);
    setSelectedActivityIds(snap.selectedActivityIds);
    setProfessionalStatement(snap.aiSummary);
    setTitleError(undefined);
  }, []);

  useEffect(() => {
    let active = true;
    const load = async () => {
      if (isDemoRoute || tourDemo.isActive) {
        const demo = tourDemo.demoCv;
        const snap: CVConfigSnapshot = {
          title: demo.title,
          template: demo.template,
          fontStyle: normalizeCVFontStyle(demo.fontStyle, demo.template),
          colorTheme: normalizeCVColorTheme(demo.colorTheme, demo.template),
          includePhoto: Boolean(demo.includePhoto),
          aiSummary: demo.aiSummary || '',
          selectedEducationIds: demo.selectedEducationIds || [],
          selectedCareerIds: demo.selectedCareerIds || [],
          selectedPublicationIds: demo.selectedPublicationIds || [],
          selectedActivityIds: demo.selectedActivityIds || [],
        };
        setSourceData(tourDemo.demoSourceData);
        setExistingRecord(demo);
        applySnapshotToState(snap);
        setBaselineSnapshot(snap);
        setIsLoading(false);
        return;
      }

      setIsLoading(true);
      try {
        const [sources, existing] = await Promise.all([
          fetchSourceDataForCV(),
          !isNew && cvId ? fetchCVById(cvId) : Promise.resolve(null),
        ]);

        if (!active) return;
        setSourceData(sources);

        if (existing) {
          const snap: CVConfigSnapshot = {
            title: existing.title,
            template: existing.template,
            fontStyle: normalizeCVFontStyle(existing.fontStyle, existing.template),
            colorTheme: normalizeCVColorTheme(existing.colorTheme, existing.template),
            includePhoto: Boolean(existing.includePhoto),
            aiSummary: existing.aiSummary || '',
            selectedEducationIds: existing.selectedEducationIds || [],
            selectedCareerIds: existing.selectedCareerIds || [],
            selectedPublicationIds: existing.selectedPublicationIds || [],
            selectedActivityIds: existing.selectedActivityIds || [],
          };
          setExistingRecord(existing);
          applySnapshotToState(snap);
          setBaselineSnapshot(snap);
        } else {
          const defaults = getTemplateDefaultStyle(CVTemplateType.MODERN);
          const snap: CVConfigSnapshot = {
            title: `Curriculum Vitae - ${new Date().getFullYear()}`,
            template: CVTemplateType.MODERN,
            fontStyle: defaults.fontStyle,
            colorTheme: defaults.colorTheme,
            includePhoto: Boolean(sources.resolvedPhotoUrl || sources.profile?.photoUrl),
            aiSummary: '',
            selectedEducationIds: sources.education.map((e) => e.id),
            selectedCareerIds: sources.career.map((c) => c.id),
            selectedPublicationIds: sources.publications.map((p) => p.id),
            selectedActivityIds: sources.activities.map((a) => a.id),
          };
          setExistingRecord(null);
          applySnapshotToState(snap);
          setBaselineSnapshot(snap);
        }
      } finally {
        if (active) setIsLoading(false);
      }
    };

    void load();
    return () => {
      active = false;
      aiAbortRef.current?.abort();
    };
  }, [
    cvId,
    isNew,
    isDemoRoute,
    tourDemo.isActive,
    tourDemo.demoCv,
    tourDemo.demoSourceData,
    applySnapshotToState,
  ]);

  useEffect(() => {
    if (isDemoRoute || tourDemo.isActive) return;
    const handleProfileUpdated = (event: Event) => {
      const updated = (event as CustomEvent<any>).detail;
      if (!updated) return;
      setSourceData((prev) => ({
        ...prev,
        profile: { ...(prev.profile || {}), ...updated },
        resolvedPhotoUrl: updated.photoUrl || prev.resolvedPhotoUrl,
      }));
    };
    const handleInstantPhoto = (event: Event) => {
      const nextUrl = String((event as CustomEvent<string>).detail || '').trim();
      setSourceData((prev) => ({
        ...prev,
        resolvedPhotoUrl: nextUrl,
        profile: prev.profile ? { ...prev.profile, photoUrl: nextUrl } : prev.profile,
      }));
    };
    window.addEventListener('xeenaps-profile-updated', handleProfileUpdated);
    window.addEventListener('xeenaps-instant-photo', handleInstantPhoto);
    return () => {
      window.removeEventListener('xeenaps-profile-updated', handleProfileUpdated);
      window.removeEventListener('xeenaps-instant-photo', handleInstantPhoto);
    };
  }, [isDemoRoute, tourDemo.isActive]);

  const effectiveViewMode = tourDemo.isActive ? tourDemo.demoViewMode : viewMode;
  const effectiveTheme = tourDemo.isActive ? tourDemo.demoTemplate : cvTheme;
  const effectiveFontStyle = tourDemo.isActive ? tourDemo.demoFontStyle : fontStyle;
  const effectiveColorTheme = tourDemo.isActive ? tourDemo.demoColorTheme : colorTheme;
  const effectiveSourceData = tourDemo.isActive ? tourDemo.demoSourceData : sourceData;

  const identity = useMemo(
    () => extractSmartCvIdentity(effectiveSourceData.profile, effectiveSourceData.resolvedPhotoUrl),
    [effectiveSourceData.profile, effectiveSourceData.resolvedPhotoUrl]
  );

  const currentSnapshot = useMemo<CVConfigSnapshot>(
    () => ({
      title: documentTitle,
      template: cvTheme,
      fontStyle,
      colorTheme,
      includePhoto,
      aiSummary: professionalStatement,
      selectedEducationIds,
      selectedCareerIds,
      selectedPublicationIds,
      selectedActivityIds,
    }),
    [
      documentTitle,
      cvTheme,
      fontStyle,
      colorTheme,
      includePhoto,
      professionalStatement,
      selectedEducationIds,
      selectedCareerIds,
      selectedPublicationIds,
      selectedActivityIds,
    ]
  );

  const isDirty = useMemo(() => {
    if (isLoading || isDemoRoute || tourDemo.isActive) return false;
    return computeCvSignature(currentSnapshot) !== computeCvSignature(baselineSnapshot);
  }, [isLoading, isDemoRoute, tourDemo.isActive, currentSnapshot, baselineSnapshot]);

  const selectedEducation = useMemo(() => {
    const set = new Set(selectedEducationIds);
    return effectiveSourceData.education.filter((item) => set.has(item.id));
  }, [effectiveSourceData.education, selectedEducationIds]);

  const selectedCareer = useMemo(() => {
    const set = new Set(selectedCareerIds);
    return effectiveSourceData.career.filter((item) => set.has(item.id));
  }, [effectiveSourceData.career, selectedCareerIds]);

  const selectedPublications = useMemo(() => {
    const set = new Set(selectedPublicationIds);
    return effectiveSourceData.publications.filter((item) => set.has(item.id));
  }, [effectiveSourceData.publications, selectedPublicationIds]);

  const selectedActivities = useMemo(() => {
    const set = new Set(selectedActivityIds);
    return effectiveSourceData.activities.filter((item) => set.has(item.id));
  }, [effectiveSourceData.activities, selectedActivityIds]);

  const toggleSelection = (
    id: string,
    setter: React.Dispatch<React.SetStateAction<string[]>>
  ) => {
    setter((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleDraftWithAi = async () => {
    if (tourDemo.isActive || isDemoRoute) {
      showXeenapsToast('info', 'Tour preview mode uses sample statement data.');
      return;
    }
    if (isDraftingAi) return;
    aiAbortRef.current?.abort();
    const controller = new AbortController();
    aiAbortRef.current = controller;

    setIsDraftingAi(true);
    try {
      const draft = await draftProfessionalStatementWithAi({
        documentTitle: documentTitle.trim() || 'Curriculum Vitae',
        cvTheme,
        profile: sourceData.profile,
        selectedEducation,
        selectedCareer,
        selectedPublications,
        selectedActivities,
        signal: controller.signal,
      });
      setProfessionalStatement(draft);
      showXeenapsToast('success', 'Professional Statement drafted from your selected CV records.');
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        showXeenapsToast('error', err?.message || 'Failed to draft Professional Statement.');
      }
    } finally {
      setIsDraftingAi(false);
    }
  };

  const handleSaveCv = useCallback(async (): Promise<boolean> => {
    if (tourDemo.isActive || isDemoRoute) {
      showXeenapsToast('info', 'Tour mode uses read-only demo CV records.');
      return true;
    }

    const cleanTitle = documentTitle.trim();
    if (!cleanTitle) {
      setTitleError('Document Title is required.');
      showXeenapsToast('warning', 'Please enter a Document Title first.');
      setViewMode('edit');
      return false;
    }
    setTitleError(undefined);

    setIsSaving(true);
    try {
      const effectiveIncludePhoto = includePhoto && Boolean(identity.photoUrl);
      const saved = await saveCVDocument({
        id: existingRecord?.id,
        createdAt: existingRecord?.createdAt,
        title: cleanTitle,
        template: cvTheme,
        fontStyle,
        colorTheme,
        selectedEducationIds,
        selectedCareerIds,
        selectedPublicationIds,
        selectedActivityIds,
        includePhoto: effectiveIncludePhoto,
        aiSummary: professionalStatement,
      });

      if (!saved) {
        showXeenapsToast('error', 'Failed to save CV configuration.');
        return false;
      }

      const savedSnap: CVConfigSnapshot = {
        title: saved.title,
        template: saved.template,
        fontStyle: normalizeCVFontStyle(saved.fontStyle, saved.template),
        colorTheme: normalizeCVColorTheme(saved.colorTheme, saved.template),
        includePhoto: Boolean(saved.includePhoto),
        aiSummary: saved.aiSummary || '',
        selectedEducationIds: saved.selectedEducationIds || [],
        selectedCareerIds: saved.selectedCareerIds || [],
        selectedPublicationIds: saved.selectedPublicationIds || [],
        selectedActivityIds: saved.selectedActivityIds || [],
      };

      setExistingRecord(saved);
      applySnapshotToState(savedSnap);
      setBaselineSnapshot(savedSnap);
      showXeenapsToast('success', 'CV configuration saved.');

      if (isNew) {
        navigate(
          `/cv-architect/${saved.id}${effectiveViewMode === 'preview' ? '?mode=preview' : ''}`,
          { replace: true }
        );
      }
      return true;
    } finally {
      setIsSaving(false);
    }
  }, [
    tourDemo.isActive,
    isDemoRoute,
    documentTitle,
    includePhoto,
    identity.photoUrl,
    existingRecord,
    cvTheme,
    fontStyle,
    colorTheme,
    selectedEducationIds,
    selectedCareerIds,
    selectedPublicationIds,
    selectedActivityIds,
    professionalStatement,
    applySnapshotToState,
    isNew,
    navigate,
    effectiveViewMode,
  ]);

  const handleDiscard = useCallback(() => {
    applySnapshotToState(baselineSnapshot);
    showXeenapsToast('info', 'Unsaved CV changes discarded.');
  }, [applySnapshotToState, baselineSnapshot]);

  const { confirmLeaveIfDirty } = useUnsavedChangesGuard({
    isDirty,
    title: 'Unsaved CV Changes',
    message: 'You have unsaved changes in this CV configuration. Save them before leaving?',
    onSave: handleSaveCv,
    onDiscard: handleDiscard,
  });

  const handleBack = async () => {
    if (!(await confirmLeaveIfDirty())) return;
    navigate('/cv-architect');
  };

  if (isLoading) {
    return (
      <FormPageContainer>
        <div className="space-y-4">
          <div className="h-14 rounded-2xl skeleton" />
          <div className="h-64 rounded-2xl skeleton" />
          <div className="h-64 rounded-2xl skeleton" />
        </div>
      </FormPageContainer>
    );
  }

  const showSaveAction = isDirty || (!existingRecord && !isDemoRoute && !tourDemo.isActive);

  return (
    <FormPageContainer>
      <ModuleTourHubModal
        hubId="cv-architect"
        isOpen={isTourHubOpen}
        onClose={() => setIsTourHubOpen(false)}
      />

      <div className="print-hide print:hidden" data-tour="cv-builder-header">
        <FormStickyHeader
          title={isNew && !existingRecord ? 'New Curriculum Vitae' : documentTitle || 'CV Builder'}
          titleExtra={
            <TourTriggerButton
              tourId={effectiveViewMode === 'preview' ? 'cv-preview' : 'cv-builder'}
              onClick={() => setIsTourHubOpen(true)}
              ariaLabel="Open CV Generator guided tours"
            />
          }
          onBack={() => void handleBack()}
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center rounded-xl border border-slate-200 bg-slate-50 p-1">
                <button
                  type="button"
                  onClick={() => setViewMode('edit')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    effectiveViewMode === 'edit'
                      ? 'bg-white text-primary shadow-sm'
                      : 'text-slate-500 hover:text-primary'
                  }`}
                >
                  <WrenchScrewdriverIcon className="w-3.5 h-3.5 shrink-0" />
                  <span>Configure</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('preview')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    effectiveViewMode === 'preview'
                      ? 'bg-white text-primary shadow-sm'
                      : 'text-slate-500 hover:text-primary'
                  }`}
                >
                  <EyeIcon className="w-3.5 h-3.5 shrink-0" />
                  <span>Preview</span>
                </button>
              </div>

              {isDirty && (
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={handleDiscard}
                  className="min-h-11 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:border-rose-300 hover:text-rose-600 text-slate-700 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <ArrowUturnLeftIcon className="w-4 h-4 shrink-0" />
                  <span>Discard</span>
                </button>
              )}

              {showSaveAction && (
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => void handleSaveCv()}
                  className="min-h-11 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary hover:bg-primary-dark text-white text-xs font-semibold shadow-sm transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <DocumentCheckIcon className="w-4 h-4 shrink-0" />
                  <span>{isSaving ? 'Saving...' : 'Save CV'}</span>
                </button>
              )}
            </div>
          }
        />
      </div>

      {effectiveViewMode === 'preview' ? (
        <CVDocumentPreview
          documentTitle={documentTitle || 'Curriculum Vitae'}
          theme={effectiveTheme}
          fontStyle={effectiveFontStyle}
          colorTheme={effectiveColorTheme}
          onThemeChange={setCvTheme}
          onFontStyleChange={setFontStyle}
          onColorThemeChange={setColorTheme}
          identity={identity}
          includePhoto={includePhoto}
          onIncludePhotoChange={setIncludePhoto}
          professionalStatement={professionalStatement}
          education={selectedEducation}
          career={selectedCareer}
          publications={selectedPublications}
          activities={selectedActivities}
          onBackToEditor={() => setViewMode('edit')}
          isDemoMode={tourDemo.isActive || isDemoRoute}
        />
      ) : (
        <div className="space-y-5">
          <FormContentArea>
            <CVIdentityPanel
              documentTitle={documentTitle}
              onDocumentTitleChange={(val) => {
                setDocumentTitle(val);
                if (titleError && val.trim()) setTitleError(undefined);
              }}
              titleError={titleError}
              cvTheme={cvTheme}
              onThemeChange={setCvTheme}
              fontStyle={fontStyle}
              onFontStyleChange={setFontStyle}
              colorTheme={colorTheme}
              onColorThemeChange={setColorTheme}
              includePhoto={includePhoto}
              onIncludePhotoChange={setIncludePhoto}
              identity={identity}
              onNavigateProfile={() => navigate('/profile')}
            />
          </FormContentArea>

          <FormContentArea>
            <div data-tour="cv-builder-sections" className="space-y-4">
              <div className="border-b border-slate-100 pb-3">
                <h3 className="text-base font-bold text-primary">2. Curate Source Sections</h3>
                <p className="text-xs text-slate-500">
                  Choose exactly which Education, Career, Publications, and Activities appear in this CV version.
                </p>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <CVSectionSelector
                  title="Education History"
                  subtitle="Academic degrees & programs"
                  items={effectiveSourceData.education}
                  selectedIds={selectedEducationIds}
                  onToggleId={(id) => toggleSelection(id, setSelectedEducationIds)}
                  onSelectIds={setSelectedEducationIds}
                  onClearIds={() => setSelectedEducationIds([])}
                  getId={(item) => item.id}
                  getPrimaryText={(item) =>
                    [item.level, item.degree, item.major].filter(Boolean).join(' · ') ||
                    'Education Entry'
                  }
                  getSecondaryText={(item) =>
                    [item.institution, item.status].filter(Boolean).join(' · ')
                  }
                  getYearLabel={(item) =>
                    [item.startYear, item.endYear || 'Present'].filter(Boolean).join('–')
                  }
                  emptyMessage="No education history recorded in Profile yet."
                  emptyActionLabel="Manage Profile Education"
                  onEmptyAction={() => navigate('/profile')}
                />

                <CVSectionSelector
                  title="Career & Experience"
                  subtitle="Positions & appointments"
                  items={effectiveSourceData.career}
                  selectedIds={selectedCareerIds}
                  onToggleId={(id) => toggleSelection(id, setSelectedCareerIds)}
                  onSelectIds={setSelectedCareerIds}
                  onClearIds={() => setSelectedCareerIds([])}
                  getId={(item) => item.id}
                  getPrimaryText={(item) => item.position || 'Position'}
                  getSecondaryText={(item) =>
                    [item.company, item.type, item.location].filter(Boolean).join(' · ')
                  }
                  getYearLabel={(item) =>
                    [item.startDate, item.endDate || 'Present'].filter(Boolean).join('–')
                  }
                  emptyMessage="No career entries recorded in Profile yet."
                  emptyActionLabel="Manage Profile Career"
                  onEmptyAction={() => navigate('/profile')}
                />

                <CVSectionSelector
                  title="Publications"
                  subtitle="Filter by year range or keywords"
                  items={effectiveSourceData.publications}
                  selectedIds={selectedPublicationIds}
                  onToggleId={(id) => toggleSelection(id, setSelectedPublicationIds)}
                  onSelectIds={setSelectedPublicationIds}
                  onClearIds={() => setSelectedPublicationIds([])}
                  getId={(item) => item.id}
                  getPrimaryText={(item) => item.title}
                  getSecondaryText={(item) =>
                    [item.type, item.publisherName, item.indexing, item.status]
                      .filter(Boolean)
                      .join(' · ')
                  }
                  getYearLabel={(item) => item.year || ''}
                  showYearRangeFilter
                  fromYear={pubFromYear}
                  toYear={pubToYear}
                  onFromYearChange={setPubFromYear}
                  onToYearChange={setPubToYear}
                  matchesRange={(item, from, to) =>
                    matchesYearRange(item.year || item.publicationDate, from, to)
                  }
                  emptyMessage="No publications added in the Publications module yet."
                  emptyActionLabel="Open Publications"
                  onEmptyAction={() => navigate('/publications')}
                />

                <CVSectionSelector
                  title="Activities"
                  subtitle="Filter by year range or keywords"
                  items={effectiveSourceData.activities}
                  selectedIds={selectedActivityIds}
                  onToggleId={(id) => toggleSelection(id, setSelectedActivityIds)}
                  onSelectIds={setSelectedActivityIds}
                  onClearIds={() => setSelectedActivityIds([])}
                  getId={(item) => item.id}
                  getPrimaryText={(item) => item.eventName}
                  getSecondaryText={(item) =>
                    [item.role, item.type, item.level, item.organizer]
                      .filter(Boolean)
                      .join(' · ')
                  }
                  getYearLabel={(item) =>
                    [item.startDate, item.endDate && item.endDate !== item.startDate ? item.endDate : '']
                      .filter(Boolean)
                      .join('–')
                  }
                  showYearRangeFilter
                  fromYear={actFromYear}
                  toYear={actToYear}
                  onFromYearChange={setActFromYear}
                  onToYearChange={setActToYear}
                  matchesRange={(item, from, to) =>
                    matchesYearRange(item.startDate || item.endDate, from, to)
                  }
                  emptyMessage="No academic or professional activities recorded yet."
                  emptyActionLabel="Open Activities"
                  onEmptyAction={() => navigate('/activities')}
                />
              </div>
            </div>
          </FormContentArea>

          <FormContentArea>
            <div data-tour="cv-builder-statement">
              <CVStatementEditor
                value={professionalStatement}
                onChange={setProfessionalStatement}
                isDrafting={isDraftingAi}
                onDraftWithAi={() => void handleDraftWithAi()}
              />
            </div>

            <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-slate-500">
                Selected summary: {selectedEducationIds.length} Education · {selectedCareerIds.length} Career · {selectedPublicationIds.length} Publications · {selectedActivityIds.length} Activities
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setViewMode('preview')}
                  className="min-h-11 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-200 bg-white hover:border-primary text-primary text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                >
                  <EyeIcon className="w-4 h-4 shrink-0" />
                  <span>Preview CV</span>
                </button>

                {isDirty && (
                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={handleDiscard}
                    className="min-h-11 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:border-rose-300 hover:text-rose-600 text-slate-700 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
                  >
                    <ArrowUturnLeftIcon className="w-4 h-4 shrink-0" />
                    <span>Discard</span>
                  </button>
                )}

                {showSaveAction && (
                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={() => void handleSaveCv()}
                    className="min-h-11 inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-primary hover:bg-primary-dark text-white text-xs font-semibold shadow-sm transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
                  >
                    <DocumentCheckIcon className="w-4 h-4 shrink-0" />
                    <span>{isSaving ? 'Saving...' : 'Save CV'}</span>
                  </button>
                )}
              </div>
            </div>
          </FormContentArea>
        </div>
      )}
    </FormPageContainer>
  );
};
