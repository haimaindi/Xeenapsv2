import React, { useState, useEffect, useCallback, useMemo } from 'react';
// @ts-ignore
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { Save, RotateCcw } from 'lucide-react';
import { ReviewProject, ReviewProjectStatus, ReviewProjectType } from '@logic/types';
import { CITATION_STYLE_OPTIONS } from '@logic/services/csl/cslDefinitions';
import { getReviewProjectById, saveReviewProject } from '@logic/services/ReviewService';
import { useGuidedTour } from '@logic/context/GuidedTourContext';
import { useRouteTourStarter } from '@logic/hooks/useRouteTourStarter';
import { useUnsavedChangesGuard } from '@logic/hooks/useUnsavedChangesGuard';
import { showXeenapsToast } from '@logic/utils/toastUtils';
import {
  FormPageContainer,
  FormStickyHeader,
  FormContentArea,
  FormField,
  FormDropdown,
  FormInput,
  FormTextarea,
} from '@ui/components/common/FormComponents';
import { StandardButton } from '@ui/components/common/ButtonComponents';
import ModuleTourHubModal from '@ui/components/common/ModuleTourHubModal';
import TourTriggerButton from '@ui/components/common/TourTriggerButton';
import {
  DEMO_REVIEW_PROJECT,
  isDemoReviewId,
} from './literatureReviewDemoFixtures';
import { REVIEW_PROTOCOL_TOUR_IDS } from './useLiteratureReviewTourDemo';

const REVIEW_TYPES = [
  { value: 'Systematic', label: 'Systematic Review' },
  { value: 'Scoping', label: 'Scoping Review' },
  { value: 'Narrative', label: 'Narrative Review' },
];

const PROJECT_STATUSES = [
  { value: 'Screening', label: 'Screening' },
  { value: 'Extracting', label: 'Extracting' },
  { value: 'Synthesizing', label: 'Synthesizing' },
  { value: 'Completed', label: 'Completed' },
];

const CITATION_OPTIONS = CITATION_STYLE_OPTIONS.map((style) => ({
  value: style,
  label: style,
}));

interface FormSnapshot {
  title: string;
  reviewType: ReviewProjectType;
  status: ReviewProjectStatus;
  topic: string;
  centralQuestion: string;
  inclusionCriteria: string;
  exclusionCriteria: string;
  includeKeywords: string[];
  excludeKeywords: string[];
  citationStyle: string;
}

const DEFAULT_SNAPSHOT: FormSnapshot = {
  title: '',
  reviewType: 'Systematic',
  status: 'Screening',
  topic: '',
  centralQuestion: '',
  inclusionCriteria: '',
  exclusionCriteria: '',
  includeKeywords: [],
  excludeKeywords: [],
  citationStyle: 'APA 7th Edition',
};

const toSignature = (snap: FormSnapshot): string => JSON.stringify(snap);

export const ReviewProjectFormPage: React.FC = () => {
  const { id } = useParams<{ id?: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const isEditing = Boolean(id);
  const isDemoMode = isDemoReviewId(id);

  const { reopenHubRequest, clearReopenHubRequest } = useGuidedTour();
  useRouteTourStarter(REVIEW_PROTOCOL_TOUR_IDS);
  const [isTourHubOpen, setIsTourHubOpen] = useState(false);

  useEffect(() => {
    if (
      reopenHubRequest?.hubId === 'literature-review' &&
      (!reopenHubRequest.returnRoute ||
        reopenHubRequest.returnRoute === location.pathname)
    ) {
      setIsTourHubOpen(true);
      clearReopenHubRequest();
    }
  }, [reopenHubRequest, location.pathname, clearReopenHubRequest]);

  const [isLoading, setIsLoading] = useState(isEditing && !isDemoMode);
  const [isSaving, setIsSaving] = useState(false);

  const [form, setForm] = useState<FormSnapshot>(() =>
    isDemoMode
      ? {
          title: DEMO_REVIEW_PROJECT.title,
          reviewType: DEMO_REVIEW_PROJECT.reviewType,
          status: DEMO_REVIEW_PROJECT.status,
          topic: DEMO_REVIEW_PROJECT.topic || '',
          centralQuestion: DEMO_REVIEW_PROJECT.centralQuestion || '',
          inclusionCriteria: DEMO_REVIEW_PROJECT.inclusionCriteria || '',
          exclusionCriteria: DEMO_REVIEW_PROJECT.exclusionCriteria || '',
          includeKeywords: DEMO_REVIEW_PROJECT.includeKeywords || [],
          excludeKeywords: DEMO_REVIEW_PROJECT.excludeKeywords || [],
          citationStyle: DEMO_REVIEW_PROJECT.citationStyle || 'APA 7th Edition',
        }
      : DEFAULT_SNAPSHOT
  );
  const [baseline, setBaseline] = useState<FormSnapshot>(form);
  const [initialProject, setInitialProject] = useState<ReviewProject | null>(
    isDemoMode ? DEMO_REVIEW_PROJECT : null
  );

  const loadProject = useCallback(async () => {
    if (!id || isDemoMode) return;
    setIsLoading(true);
    try {
      const proj = await getReviewProjectById(id);
      if (proj) {
        const normalizedStyle =
          !proj.citationStyle || proj.citationStyle.toLowerCase() === 'apa'
            ? 'APA 7th Edition'
            : proj.citationStyle;
        const snap: FormSnapshot = {
          title: proj.title || '',
          reviewType: proj.reviewType || 'Systematic',
          status: proj.status || 'Screening',
          topic: proj.topic || '',
          centralQuestion: proj.centralQuestion || '',
          inclusionCriteria: proj.inclusionCriteria || '',
          exclusionCriteria: proj.exclusionCriteria || '',
          includeKeywords: proj.includeKeywords || [],
          excludeKeywords: proj.excludeKeywords || [],
          citationStyle: normalizedStyle,
        };
        setInitialProject(proj);
        setForm(snap);
        setBaseline(snap);
      } else {
        showXeenapsToast('error', 'Review project not found.');
        navigate('/research/literature-review');
      }
    } catch (err: any) {
      showXeenapsToast('error', err?.message || 'Failed to load review project.');
    } finally {
      setIsLoading(false);
    }
  }, [id, isDemoMode, navigate]);

  useEffect(() => {
    if (isEditing && !isDemoMode) {
      void loadProject();
    }
  }, [isEditing, isDemoMode, loadProject]);

  const isDirty = useMemo(() => {
    if (isLoading || isDemoMode) return false;
    return toSignature(form) !== toSignature(baseline);
  }, [form, baseline, isLoading, isDemoMode]);

  const saveProjectInternal = useCallback(async (): Promise<boolean> => {
    if (isDemoMode) {
      showXeenapsToast('info', 'Demo preview: Sample protocol stays untouched during the tour.');
      return true;
    }
    if (!form.title.trim()) {
      showXeenapsToast('warning', 'Review project title is required.');
      return false;
    }

    setIsSaving(true);
    try {
      const nowIso = new Date().toISOString();
      const projectId = id || crypto.randomUUID();
      const payload: ReviewProject = {
        id: projectId,
        title: form.title.trim(),
        label: form.reviewType,
        reviewType: form.reviewType,
        status: form.status,
        topic: form.topic.trim(),
        centralQuestion: form.centralQuestion.trim(),
        inclusionCriteria: form.inclusionCriteria.trim(),
        exclusionCriteria: form.exclusionCriteria.trim(),
        includeKeywords: form.includeKeywords,
        excludeKeywords: form.excludeKeywords,
        citationStyle: form.citationStyle,
        reviewJsonId: initialProject?.reviewJsonId || '',
        corpusJsonId: initialProject?.corpusJsonId || '',
        storageNodeUrl: initialProject?.storageNodeUrl || '',
        isFavorite: initialProject?.isFavorite || false,
        createdAt: initialProject?.createdAt || nowIso,
        updatedAt: nowIso,
      };

      const ok = await saveReviewProject(payload);
      if (!ok) {
        showXeenapsToast('error', 'Failed to save review project.');
        return false;
      }

      const savedSnap: FormSnapshot = {
        ...form,
        title: payload.title,
        topic: payload.topic || '',
        centralQuestion: payload.centralQuestion,
        inclusionCriteria: payload.inclusionCriteria || '',
        exclusionCriteria: payload.exclusionCriteria || '',
      };
      setBaseline(savedSnap);
      setForm(savedSnap);
      setInitialProject(payload);

      showXeenapsToast(
        'success',
        isEditing ? 'Review protocol updated successfully.' : 'Review project created successfully.'
      );
      return true;
    } finally {
      setIsSaving(false);
    }
  }, [isDemoMode, form, id, initialProject, isEditing]);

  const handleDiscard = useCallback(() => {
    setForm(baseline);
  }, [baseline]);

  const { confirmLeaveIfDirty } = useUnsavedChangesGuard({
    isDirty,
    title: 'Unsaved Review Protocol',
    message: 'You have unsaved changes in this review protocol. Save them before leaving?',
    onSave: saveProjectInternal,
    onDiscard: handleDiscard,
  });

  const handleBack = async () => {
    if (!(await confirmLeaveIfDirty())) return;
    navigate(isEditing ? `/research/literature-review/${id}` : '/research/literature-review');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await saveProjectInternal();
    if (!ok) return;
    if (!isEditing) {
      const savedId = initialProject?.id || id;
      navigate(savedId ? `/research/literature-review/${savedId}` : '/research/literature-review');
    } else {
      navigate(`/research/literature-review/${id}`);
    }
  };

  if (isLoading) {
    return (
      <FormPageContainer>
        <FormStickyHeader
          title="Loading Review Protocol..."
          onBack={() => navigate('/research/literature-review')}
        />
        <FormContentArea>
          <div className="h-48 animate-pulse rounded-xl bg-slate-100" />
        </FormContentArea>
      </FormPageContainer>
    );
  }

  return (
    <FormPageContainer>
      <ModuleTourHubModal
        hubId="literature-review"
        isOpen={isTourHubOpen}
        onClose={() => setIsTourHubOpen(false)}
      />

      <FormStickyHeader
        title={isEditing ? 'Edit Review Protocol' : 'Create Literature Review'}
        onBack={() => void handleBack()}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <TourTriggerButton
              tourId="review-protocol"
              onClick={() => setIsTourHubOpen(true)}
            />
            {isDirty && (
              <>
                <StandardButton
                  variant="secondary"
                  size="compact"
                  disabled={isSaving}
                  onClick={handleDiscard}
                  icon={<RotateCcw className="w-4 h-4 shrink-0" />}
                >
                  Discard
                </StandardButton>
                <StandardButton
                  variant="primary"
                  size="compact"
                  disabled={isSaving}
                  onClick={() => void handleSubmit({ preventDefault: () => {} } as React.FormEvent)}
                  icon={<Save className="w-4 h-4 shrink-0" />}
                >
                  {isSaving ? 'Saving...' : isEditing ? 'Save Changes' : 'Create Project'}
                </StandardButton>
              </>
            )}
          </div>
        }
      />

      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-5">
        <FormContentArea>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div
              data-tour="review-form-identity"
              className="md:col-span-2 grid grid-cols-1 md:grid-cols-2 gap-5"
            >
              <FormField label="Project Title" required className="md:col-span-2">
                <FormInput
                  type="text"
                  required
                  value={form.title}
                  onChange={(e) => setForm((prev) => ({ ...prev, title: e.target.value }))}
                  placeholder="e.g., Formative AI Assessment in Medical Education"
                />
              </FormField>

              <FormField label="Review Methodology" required>
                <FormDropdown
                  value={form.reviewType}
                  onChange={(val) =>
                    setForm((prev) => ({
                      ...prev,
                      reviewType: (val as ReviewProjectType) || 'Systematic',
                    }))
                  }
                  options={REVIEW_TYPES}
                  allowCustom={false}
                  isMulti={false}
                  placeholder="Select review type"
                />
              </FormField>

              <FormField label="Citation Style" required>
                <FormDropdown
                  value={form.citationStyle}
                  onChange={(val) =>
                    setForm((prev) => ({
                      ...prev,
                      citationStyle: String(val || 'APA 7th Edition'),
                    }))
                  }
                  options={CITATION_OPTIONS}
                  allowCustom={false}
                  isMulti={false}
                  placeholder="Select citation style"
                />
              </FormField>

              <FormField label="Research Topic">
                <FormInput
                  type="text"
                  value={form.topic}
                  onChange={(e) => setForm((prev) => ({ ...prev, topic: e.target.value }))}
                  placeholder="e.g., Clinical Simulation & Medical Ethics"
                />
              </FormField>

              <FormField label="Workflow Stage" required>
                <FormDropdown
                  value={form.status}
                  onChange={(val) =>
                    setForm((prev) => ({
                      ...prev,
                      status: (val as ReviewProjectStatus) || 'Screening',
                    }))
                  }
                  options={PROJECT_STATUSES}
                  allowCustom={false}
                  isMulti={false}
                  placeholder="Select status"
                />
              </FormField>
            </div>

            <div data-tour="review-form-question" className="md:col-span-2">
              <FormField label="Central Research Question (PICO / PEO)">
                <FormTextarea
                  rows={2}
                  value={form.centralQuestion}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, centralQuestion: e.target.value }))
                  }
                  placeholder="State the main research question guiding inclusion and synthesis..."
                  className="min-h-20"
                />
              </FormField>
            </div>

            <div
              data-tour="review-form-criteria"
              className="md:col-span-2 grid grid-cols-1 md:grid-cols-2 gap-5"
            >
              <FormField label="Inclusion Criteria">
                <FormTextarea
                  rows={3}
                  value={form.inclusionCriteria}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, inclusionCriteria: e.target.value }))
                  }
                  placeholder="Population, intervention, study designs, timeframe, language..."
                />
              </FormField>

              <FormField label="Exclusion Criteria">
                <FormTextarea
                  rows={3}
                  value={form.exclusionCriteria}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, exclusionCriteria: e.target.value }))
                  }
                  placeholder="Editorials, wrong population, non-empirical studies, grey literature..."
                />
              </FormField>
            </div>

            <div
              data-tour="review-form-keywords"
              className="md:col-span-2 grid grid-cols-1 md:grid-cols-2 gap-5"
            >
              <FormField label="Include Highlighter Keywords">
                <FormDropdown
                  value=""
                  onChange={() => {}}
                  multiValues={form.includeKeywords}
                  onAddMulti={(kw) =>
                    setForm((prev) => ({
                      ...prev,
                      includeKeywords: prev.includeKeywords.includes(kw)
                        ? prev.includeKeywords
                        : [...prev.includeKeywords, kw],
                    }))
                  }
                  onRemoveMulti={(kw) =>
                    setForm((prev) => ({
                      ...prev,
                      includeKeywords: prev.includeKeywords.filter((item) => item !== kw),
                    }))
                  }
                  options={[]}
                  allowCustom={true}
                  isMulti={true}
                  placeholder="Type keyword and press Enter..."
                />
              </FormField>

              <FormField label="Exclude Highlighter Keywords">
                <FormDropdown
                  value=""
                  onChange={() => {}}
                  multiValues={form.excludeKeywords}
                  onAddMulti={(kw) =>
                    setForm((prev) => ({
                      ...prev,
                      excludeKeywords: prev.excludeKeywords.includes(kw)
                        ? prev.excludeKeywords
                        : [...prev.excludeKeywords, kw],
                    }))
                  }
                  onRemoveMulti={(kw) =>
                    setForm((prev) => ({
                      ...prev,
                      excludeKeywords: prev.excludeKeywords.filter((item) => item !== kw),
                    }))
                  }
                  options={[]}
                  allowCustom={true}
                  isMulti={true}
                  placeholder="Type keyword and press Enter..."
                />
              </FormField>
            </div>
          </div>

          <div
            data-tour="review-form-actions"
            className="pt-4 border-t border-slate-100 flex flex-wrap items-center justify-end gap-2.5"
          >
            <StandardButton
              variant="secondary"
              size="md"
              onClick={() => void handleBack()}
            >
              Cancel
            </StandardButton>
            <StandardButton
              type="submit"
              variant="primary"
              size="md"
              disabled={isSaving}
              icon={<Save className="w-4 h-4 shrink-0" />}
            >
              {isSaving ? 'Saving...' : isEditing ? 'Save Changes' : 'Create Review Project'}
            </StandardButton>
          </div>
        </FormContentArea>
      </form>
    </FormPageContainer>
  );
};

export default ReviewProjectFormPage;
