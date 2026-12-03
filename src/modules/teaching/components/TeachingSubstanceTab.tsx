import React, { useRef, useState } from 'react';
import {
  BookOpen,
  ClipboardList,
  ExternalLink,
  FolderOpen,
  Link2,
  Play,
  Plus,
  Presentation,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  CourseType,
  EducationLevel,
  ExternalLinkItem,
  TeachingItem,
  TeachingRole,
  TeachingSlideAttachment,
} from '@logic/types';
import {
  createSafeTeachingId,
  resolveTeachingFileUrl,
} from '@logic/services/TeachingService';
import { showXeenapsToast } from '@logic/utils';
import { FormAutoTextarea, FormDropdown, FormField } from '@ui/components/common/FormComponents';
import FileThumbnailPreview from '@ui/components/common/FileThumbnailPreview';
import { TeachingRichTextarea } from './TeachingRichTextarea';
import { TeachingPreviewTarget } from './TeachingFilePreviewModal';
import {
  getHostDisplayLabel,
  isSafeHttpUrl,
  normalizeTeachingUrl,
  COURSE_TYPE_OPTIONS,
  EDUCATION_LEVEL_OPTIONS,
  TEACHING_METHOD_OPTIONS,
  TEACHING_ROLE_OPTIONS,
  formatFileSizeLabel,
} from '../utils/teachingHelpers';
import {
  isStagedTeachingSlide,
  revokeStagedTeachingPreviewUrl,
  stageTeachingSlideFilesLocally,
} from '../utils/teachingVaultStaging';

export type TeachingResourcePickerMode = 'library' | 'slides' | 'questions';

interface TeachingSubstanceTabProps {
  formState: TeachingItem;
  onUpdateField: <K extends keyof TeachingItem>(field: K, value: TeachingItem[K]) => void;
  onOpenResourcePicker: (mode: TeachingResourcePickerMode) => void;
  onOpenLibraryItem: (libraryId: string) => void;
  onOpenQuestionsWorkspace: () => void;
  onRemovedSlideFile?: (slide: TeachingSlideAttachment) => void;
  onPreviewFile?: (preview: TeachingPreviewTarget) => void;
  hasAttemptedSubmit: boolean;
  disabled?: boolean;
}

const inputBaseClass =
  'w-full min-w-0 min-h-11 px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50/80 text-base font-normal text-slate-800 placeholder:text-slate-400 placeholder:font-normal focus:outline-none focus:bg-white focus:border-primary focus:ring-2 focus:ring-primary/10 transition-colors disabled:opacity-50';

const insetInputClass =
  'w-full min-w-0 min-h-11 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-base font-normal text-slate-800 placeholder:text-slate-400 placeholder:font-normal focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/10 transition-colors disabled:opacity-50';

export const TeachingSubstanceTab: React.FC<TeachingSubstanceTabProps> = ({
  formState,
  onUpdateField,
  onOpenResourcePicker,
  onOpenLibraryItem,
  onOpenQuestionsWorkspace,
  onRemovedSlideFile,
  onPreviewFile,
  hasAttemptedSubmit,
  disabled = false,
}) => {
  const [slideComposerMode, setSlideComposerMode] = useState<'CLOSED' | 'LINK' | 'FILE'>('CLOSED');
  const [slideLinkTitle, setSlideLinkTitle] = useState('');
  const [slideLinkUrl, setSlideLinkUrl] = useState('');
  const [slideLinkError, setSlideLinkError] = useState('');
  const [isSlideDragging, setIsSlideDragging] = useState(false);
  const [resolvingSlideId, setResolvingSlideId] = useState<string | null>(null);

  const [showExternalForm, setShowExternalForm] = useState(false);
  const [extLabel, setExtLabel] = useState('');
  const [extUrl, setExtUrl] = useState('');
  const [extError, setExtError] = useState('');

  const slideInputRef = useRef<HTMLInputElement>(null);

  const [theoryDraft, setTheoryDraft] = useState<string>(() =>
    String(formState.theoryCredits ?? 0)
  );
  const [practicalDraft, setPracticalDraft] = useState<string>(() =>
    String(formState.practicalCredits ?? 0)
  );

  React.useEffect(() => {
    const incoming = formState.theoryCredits ?? 0;
    if (parseFloat(theoryDraft) !== incoming && !(theoryDraft === '' && incoming === 0)) {
      setTheoryDraft(String(incoming));
    }
  }, [formState.theoryCredits]);

  React.useEffect(() => {
    const incoming = formState.practicalCredits ?? 0;
    if (parseFloat(practicalDraft) !== incoming && !(practicalDraft === '' && incoming === 0)) {
      setPracticalDraft(String(incoming));
    }
  }, [formState.practicalCredits]);

  const courseCodeInvalid = hasAttemptedSubmit && !formState.courseCode.trim();
  const courseTitleInvalid = hasAttemptedSubmit && !formState.courseTitle.trim();
  const topicInvalid = hasAttemptedSubmit && !formState.topic.trim();

  const handleRemoveLibraryRef = (id: string) => {
    onUpdateField(
      'referenceLinks',
      formState.referenceLinks.filter((ref) => ref.id !== id)
    );
  };

  const handleRemoveSlide = (slide: TeachingSlideAttachment) => {
    if (isStagedTeachingSlide(slide)) {
      revokeStagedTeachingPreviewUrl(slide._previewUrl);
    } else if (slide.fileId) {
      onRemovedSlideFile?.(slide);
    }
    onUpdateField(
      'presentationId',
      formState.presentationId.filter((s) => s.id !== slide.id)
    );
  };

  const handleOpenSlide = async (slide: TeachingSlideAttachment) => {
    if (slide.url && isSafeHttpUrl(normalizeTeachingUrl(slide.url))) {
      const normalized = normalizeTeachingUrl(slide.url);
      onPreviewFile?.({
        id: slide.id,
        url: normalized,
        label: slide.title || 'Presentation Slides',
        mimeType: slide.mimeType,
        isLink: true,
      });
      return;
    }

    if (slide._previewUrl) {
      onPreviewFile?.({
        id: slide.id,
        url: slide._previewUrl,
        label: slide.title || 'Presentation Slides',
        mimeType: slide.mimeType,
      });
      return;
    }

    if (slide.fileId) {
      setResolvingSlideId(slide.id);
      let url: string | null = null;
      try {
        url = await resolveTeachingFileUrl(slide.fileId, slide.nodeUrl, slide.nodeId);
      } finally {
        setResolvingSlideId(null);
      }

      if (!url) {
        showXeenapsToast('error', 'Unable to open slide file from storage.');
        return;
      }

      onPreviewFile?.({
        id: slide.id,
        url,
        label: slide.title || 'Presentation Slides',
        mimeType: slide.mimeType,
      });
      return;
    }

    showXeenapsToast('info', 'No preview available for this presentation.');
  };

  const handleAddSlideLink = (e: React.FormEvent) => {
    e.preventDefault();
    const normalized = normalizeTeachingUrl(slideLinkUrl);
    if (!isSafeHttpUrl(normalized)) {
      setSlideLinkError('Please enter a valid URL starting with https:// or http://');
      return;
    }

    const nextSlide: TeachingSlideAttachment = {
      id: createSafeTeachingId(),
      title: slideLinkTitle.trim() || getHostDisplayLabel(normalized),
      url: normalized,
    };

    onUpdateField('presentationId', [...formState.presentationId, nextSlide]);
    setSlideLinkTitle('');
    setSlideLinkUrl('');
    setSlideLinkError('');
    setSlideComposerMode('CLOSED');
    showXeenapsToast('success', 'Slide link attached.');
  };

  const processStagedSlideFiles = async (files: FileList | File[]) => {
    const stagedSlides = await stageTeachingSlideFilesLocally(files);
    if (!stagedSlides || stagedSlides.length === 0) return;

    onUpdateField('presentationId', [...formState.presentationId, ...stagedSlides]);
    setSlideComposerMode('CLOSED');
    showXeenapsToast(
      'info',
      `${stagedSlides.length} slide file${stagedSlides.length > 1 ? 's' : ''} staged. Click Save to upload.`
    );
  };

  const handleSlideFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && files.length > 0) {
      const copied = Array.from(files);
      e.target.value = '';
      await processStagedSlideFiles(copied);
    } else {
      e.target.value = '';
    }
  };

  const handleSlideDrop = async (e: React.DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsSlideDragging(false);
    if (disabled) return;
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      await processStagedSlideFiles(e.dataTransfer.files);
    }
  };

  const handleRemoveQuestion = (id: string) => {
    onUpdateField(
      'questionBankId',
      formState.questionBankId.filter((q) => q.id !== id)
    );
  };

  const handleAddExternalLink = (e: React.FormEvent) => {
    e.preventDefault();
    const normalized = normalizeTeachingUrl(extUrl);
    if (!isSafeHttpUrl(normalized)) {
      setExtError('Please enter a valid URL starting with https:// or http://');
      return;
    }

    const nextItem: ExternalLinkItem = {
      label: extLabel.trim() || getHostDisplayLabel(normalized),
      url: normalized,
    };
    onUpdateField('attachmentLink', [...formState.attachmentLink, nextItem]);
    setExtLabel('');
    setExtUrl('');
    setExtError('');
    setShowExternalForm(false);
    showXeenapsToast('success', 'External link attached.');
  };

  const handleRemoveExternalLink = (idx: number) => {
    onUpdateField(
      'attachmentLink',
      formState.attachmentLink.filter((_, i) => i !== idx)
    );
  };

  const stagedSlidesCount = formState.presentationId.filter(isStagedTeachingSlide).length;

  return (
    <div className="space-y-6">
      {/* Section 1: Course Identity & Classification */}
      <div data-tour="teaching-substance-course" className="space-y-4">
        <h3 className="text-lg font-bold text-primary leading-snug border-b border-slate-100 pb-2.5">
          Course Identity &amp; Classification
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
          <FormField
            label="Course Code"
            required
            error={courseCodeInvalid ? 'Course Code is required.' : false}
            className="md:col-span-4 min-w-0"
          >
            <input
              type="text"
              value={formState.courseCode}
              onChange={(e) => onUpdateField('courseCode', e.target.value)}
              placeholder="e.g. MED-304"
              disabled={disabled}
              className={inputBaseClass}
            />
          </FormField>

          <FormField
            label="Course Title"
            required
            error={courseTitleInvalid ? 'Course Title is required.' : false}
            className="md:col-span-8 min-w-0"
          >
            <input
              type="text"
              value={formState.courseTitle}
              onChange={(e) => onUpdateField('courseTitle', e.target.value)}
              placeholder="e.g. Clinical Research Methodology"
              disabled={disabled}
              className={inputBaseClass}
            />
          </FormField>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <FormField label="Theory Credits" className="min-w-0">
            <input
              type="number"
              min={0}
              step="any"
              value={theoryDraft}
              onChange={(e) => {
                const raw = e.target.value;
                setTheoryDraft(raw);
                if (raw === '') {
                  onUpdateField('theoryCredits', 0);
                  return;
                }
                const parsed = parseFloat(raw);
                if (Number.isFinite(parsed)) {
                  onUpdateField('theoryCredits', Math.max(0, parsed));
                }
              }}
              onBlur={() => setTheoryDraft(String(formState.theoryCredits ?? 0))}
              placeholder="e.g. 2"
              disabled={disabled}
              className={`${inputBaseClass} tabular-nums`}
            />
          </FormField>

          <FormField label="Practical Credits" className="min-w-0">
            <input
              type="number"
              min={0}
              step="any"
              value={practicalDraft}
              onChange={(e) => {
                const raw = e.target.value;
                setPracticalDraft(raw);
                if (raw === '') {
                  onUpdateField('practicalCredits', 0);
                  return;
                }
                const parsed = parseFloat(raw);
                if (Number.isFinite(parsed)) {
                  onUpdateField('practicalCredits', Math.max(0, parsed));
                }
              }}
              onBlur={() => setPracticalDraft(String(formState.practicalCredits ?? 0))}
              placeholder="e.g. 1"
              disabled={disabled}
              className={`${inputBaseClass} tabular-nums`}
            />
          </FormField>

          <FormField label="Course Type" className="min-w-0">
            <FormDropdown
              value={formState.courseType}
              onChange={(val) => onUpdateField('courseType', val as CourseType)}
              options={COURSE_TYPE_OPTIONS}
              placeholder="Select or type course type"
              allowCustom
              disabled={disabled}
            />
          </FormField>

          <FormField label="Education Level" className="min-w-0">
            <FormDropdown
              value={formState.educationLevel}
              onChange={(val) =>
                onUpdateField('educationLevel', val as EducationLevel)
              }
              options={EDUCATION_LEVEL_OPTIONS}
              placeholder="Select or type education level"
              allowCustom
              disabled={disabled}
            />
          </FormField>
        </div>
      </div>

      {/* Section 2: Lesson Substance & Pedagogy */}
      <div
        data-tour="teaching-substance-pedagogy"
        className="bg-slate-50/50 p-4 sm:p-5 rounded-2xl border border-slate-200/70 space-y-4"
      >
        <h3 className="text-lg font-bold text-primary leading-snug">
          Lesson Substance &amp; Pedagogy
        </h3>

        <FormField
          label="Planned Topic"
          required
          error={topicInvalid ? 'Planned Topic is required.' : false}
        >
          <FormAutoTextarea
            value={formState.topic}
            onChange={(val) => onUpdateField('topic', val)}
            placeholder="Describe the core topic or sub-topic planned for this meeting..."
            disabled={disabled}
          />
        </FormField>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <FormField label="Teaching Method" className="min-w-0">
            <FormDropdown
              value={formState.method}
              onChange={(val) => onUpdateField('method', val)}
              options={TEACHING_METHOD_OPTIONS}
              placeholder="Select or type teaching method"
              allowCustom
              disabled={disabled}
            />
          </FormField>

          <FormField label="Lecturer Assigned Role" className="min-w-0">
            <FormDropdown
              value={formState.role}
              onChange={(val) => onUpdateField('role', val as TeachingRole)}
              options={TEACHING_ROLE_OPTIONS}
              placeholder="Select assigned role"
              allowCustom={false}
              disabled={disabled}
            />
          </FormField>
        </div>

        <FormField label="Learning Outcomes">
          <TeachingRichTextarea
            value={formState.learningOutcomes}
            onChange={(val) => onUpdateField('learningOutcomes', val)}
            placeholder="Outline intended competencies and student learning outcomes for this session..."
            disabled={disabled}
          />
        </FormField>
      </div>

      {/* Section 3: Resource Attachments (4 Groups) */}
      <div data-tour="teaching-substance-resources" className="space-y-4">
        <div className="border-b border-slate-100 pb-2.5 space-y-0.5">
          <h3 className="text-lg font-bold text-primary leading-snug">
            Resource Attachments
          </h3>
          <p className="text-xs text-slate-500">
            Organize teaching materials into Library references, Presentation slides, Question Bank items, and External links.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Group 1: Library */}
          <div className="bg-slate-50/50 border border-slate-200 rounded-2xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-primary shrink-0" />
                <span className="text-base font-bold text-primary">
                  Library ({formState.referenceLinks.length})
                </span>
              </div>
              <button
                type="button"
                onClick={() => onOpenResourcePicker('library')}
                disabled={disabled}
                className="inline-flex items-center justify-center gap-2 min-h-11 sm:min-h-10 px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:border-primary text-primary text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50"
              >
                <Plus className="w-4 h-4 shrink-0" />
                <span>Attach from Library</span>
              </button>
            </div>

            {formState.referenceLinks.length === 0 ? (
              <p className="text-xs text-slate-500 py-2">
                No reading references attached from Library.
              </p>
            ) : (
              <div className="space-y-2">
                {formState.referenceLinks.map((ref) => (
                  <div
                    key={ref.id}
                    className="p-3 rounded-xl bg-white border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                  >
                    <span className="text-sm font-semibold text-slate-800 truncate flex-1">
                      {ref.title}
                    </span>
                    <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto">
                      <button
                        type="button"
                        onClick={() => onOpenLibraryItem(ref.id)}
                        disabled={disabled}
                        className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 min-h-11 sm:min-h-10 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:border-primary text-primary text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50"
                      >
                        <FolderOpen className="w-4 h-4 shrink-0" />
                        <span>Open</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveLibraryRef(ref.id)}
                        disabled={disabled}
                        className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 min-h-11 sm:min-h-10 px-3.5 py-2 rounded-xl border border-rose-200 bg-white text-rose-600 hover:bg-rose-50 text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50"
                      >
                        <Trash2 className="w-4 h-4 shrink-0" />
                        <span>Remove</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Group 2: Slides */}
          <div
            data-tour="teaching-substance-slides"
            className="bg-slate-50/50 border border-slate-200 rounded-2xl p-4 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <Presentation className="w-4 h-4 text-primary shrink-0" />
                <span className="text-base font-bold text-primary">
                  Slides ({formState.presentationId.length})
                </span>
                {stagedSlidesCount > 0 && (
                  <span className="px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200 text-xs font-semibold tabular-nums">
                    {stagedSlidesCount} pending upload
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={() => onOpenResourcePicker('slides')}
                  disabled={disabled}
                  className="inline-flex items-center justify-center gap-1.5 min-h-11 sm:min-h-10 px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:border-primary text-primary text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50"
                >
                  <Presentation className="w-4 h-4 shrink-0" />
                  <span>Select Presentation</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setSlideComposerMode(slideComposerMode === 'LINK' ? 'CLOSED' : 'LINK')
                  }
                  disabled={disabled}
                  className={`inline-flex items-center justify-center gap-1.5 min-h-11 sm:min-h-10 px-3.5 py-2 rounded-xl border text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50 ${
                    slideComposerMode === 'LINK'
                      ? 'bg-primary text-white border-primary'
                      : 'bg-white border-slate-200 hover:border-primary text-primary'
                  }`}
                >
                  <Link2 className="w-4 h-4 shrink-0" />
                  <span>Slide Link</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setSlideComposerMode(slideComposerMode === 'FILE' ? 'CLOSED' : 'FILE')
                  }
                  disabled={disabled}
                  className={`inline-flex items-center justify-center gap-1.5 min-h-11 sm:min-h-10 px-3.5 py-2 rounded-xl border text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50 ${
                    slideComposerMode === 'FILE'
                      ? 'bg-primary text-white border-primary'
                      : 'bg-white border-slate-200 hover:border-primary text-primary'
                  }`}
                >
                  <Upload className="w-4 h-4 shrink-0" />
                  <span>Upload Slide</span>
                </button>
              </div>
            </div>

            {slideComposerMode === 'LINK' && (
              <form
                onSubmit={handleAddSlideLink}
                className="bg-white border border-slate-200 rounded-xl p-3.5 space-y-3"
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    value={slideLinkTitle}
                    onChange={(e) => setSlideLinkTitle(e.target.value)}
                    placeholder="e.g. Week 04 Slide Deck"
                    className={insetInputClass}
                  />
                  <input
                    type="text"
                    value={slideLinkUrl}
                    onChange={(e) => {
                      setSlideLinkUrl(e.target.value);
                      setSlideLinkError('');
                    }}
                    placeholder="e.g. https://docs.google.com/presentation/..."
                    className={insetInputClass}
                  />
                </div>
                {slideLinkError && (
                  <p className="text-xs font-medium text-rose-600">{slideLinkError}</p>
                )}
                <div className="grid grid-cols-2 sm:flex sm:items-center sm:justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setSlideComposerMode('CLOSED')}
                    className="min-h-11 sm:min-h-10 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-sm font-semibold transition-colors cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="min-h-11 sm:min-h-10 px-4 py-2 rounded-xl bg-primary hover:bg-primary-dark text-white text-sm font-bold transition-colors cursor-pointer"
                  >
                    Save Slide Link
                  </button>
                </div>
              </form>
            )}

            {slideComposerMode === 'FILE' && (
              <div className="space-y-2.5">
                <label
                  onDragEnter={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    if (!disabled) setIsSlideDragging(true);
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    if (!disabled && !isSlideDragging) setIsSlideDragging(true);
                  }}
                  onDragLeave={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    if (e.currentTarget.contains(e.relatedTarget as Node)) return;
                    setIsSlideDragging(false);
                  }}
                  onDrop={handleSlideDrop}
                  className={`flex flex-col items-center justify-center w-full px-4 py-6 border-2 border-dashed rounded-xl cursor-pointer transition-colors ${
                    isSlideDragging
                      ? 'bg-sky-50 border-primary'
                      : 'bg-white border-slate-200 hover:border-primary/50'
                  } ${disabled ? 'opacity-60 pointer-events-none' : ''}`}
                >
                  <Upload className="w-5 h-5 text-primary mb-1.5" />
                  <span className="text-sm font-bold text-primary text-center">
                    Drop slide files here or click to Upload Slide
                  </span>
                  <span className="text-xs text-slate-500 text-center mt-0.5">
                    PDF, PPT, PPTX, or slide images up to 25 MB · Thumbnail generated immediately, uploaded on Save
                  </span>
                  <input
                    ref={slideInputRef}
                    type="file"
                    multiple
                    accept=".pdf,.ppt,.pptx,.png,.jpg,.jpeg,.webp,application/pdf,application/vnd.ms-powerpoint,application/vnd.openxmlformats-officedocument.presentationml.presentation,image/*"
                    onChange={(e) => void handleSlideFileChange(e)}
                    disabled={disabled}
                    className="hidden"
                  />
                </label>
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => setSlideComposerMode('CLOSED')}
                    className="min-h-11 sm:min-h-10 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-sm font-semibold transition-colors cursor-pointer"
                  >
                    Close
                  </button>
                </div>
              </div>
            )}

            {formState.presentationId.length === 0 ? (
              <p className="text-xs text-slate-500 py-2">
                No presentation slides attached yet.
              </p>
            ) : (
              <div className="space-y-2">
                {formState.presentationId.map((slide) => {
                  const isResolving = resolvingSlideId === slide.id;
                  const isStaged = isStagedTeachingSlide(slide);
                  const canOpen = Boolean(slide.url || slide.fileId || slide._previewUrl);
                  return (
                    <div
                      key={slide.id}
                      className="p-3 rounded-xl bg-white border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        {slide.url && !slide.fileId && !slide._stagedFile && !slide._previewUrl ? (
                          <div className="w-12 h-12 rounded-lg border border-sky-200 bg-sky-50 text-primary flex flex-col items-center justify-center shrink-0">
                            <Link2 className="w-4 h-4" />
                            <span className="text-xs font-semibold leading-none mt-0.5">
                              Link
                            </span>
                          </div>
                        ) : (
                          <FileThumbnailPreview
                            file={slide._stagedFile}
                            previewUrl={slide._previewUrl || null}
                            resolveRemoteUrl={
                              !slide._stagedFile && !slide._previewUrl && slide.fileId
                                ? () =>
                                    resolveTeachingFileUrl(
                                      slide.fileId,
                                      slide.nodeUrl,
                                      slide.nodeId
                                    )
                                : null
                            }
                            label={slide.title}
                            mimeType={slide.mimeType}
                            isStaged={isStaged}
                            variant="compact"
                          />
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-semibold text-slate-800 break-words">
                            {slide.title}
                          </p>
                          <div className="flex flex-wrap items-center gap-2 mt-0.5">
                            {typeof slide.sizeBytes === 'number' && slide.sizeBytes > 0 && (
                              <span className="text-xs text-slate-500 tabular-nums">
                                {formatFileSizeLabel(slide.sizeBytes)}
                              </span>
                            )}
                            {isStaged && (
                              <span className="text-xs font-medium text-amber-700">
                                Ready to upload (saves with Save)
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto">
                        {canOpen && (
                          <button
                            type="button"
                            onClick={() => void handleOpenSlide(slide)}
                            disabled={disabled || isResolving}
                            className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 min-h-11 sm:min-h-10 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:border-primary text-primary text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50"
                          >
                            <ExternalLink className="w-4 h-4 shrink-0" />
                            <span>{isResolving ? 'Opening...' : 'Open'}</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleRemoveSlide(slide)}
                          disabled={disabled}
                          className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 min-h-11 sm:min-h-10 px-3.5 py-2 rounded-xl border border-rose-200 bg-white text-rose-600 hover:bg-rose-50 text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50"
                        >
                          <Trash2 className="w-4 h-4 shrink-0" />
                          <span>Remove</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Group 3: Questions */}
          <div className="bg-slate-50/50 border border-slate-200 rounded-2xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ClipboardList className="w-4 h-4 text-primary shrink-0" />
                <span className="text-base font-bold text-primary">
                  Questions ({formState.questionBankId.length})
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                {formState.questionBankId.length > 0 && (
                  <button
                    type="button"
                    onClick={onOpenQuestionsWorkspace}
                    disabled={disabled}
                    className="inline-flex items-center justify-center gap-1.5 min-h-11 sm:min-h-10 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:border-primary text-primary text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <Play className="w-4 h-4 shrink-0" />
                    <span>Practice / Manage</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onOpenResourcePicker('questions')}
                  disabled={disabled}
                  className="inline-flex items-center justify-center gap-1.5 min-h-11 sm:min-h-10 px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:border-primary text-primary text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50"
                >
                  <Plus className="w-4 h-4 shrink-0" />
                  <span>Attach Questions</span>
                </button>
              </div>
            </div>

            {formState.questionBankId.length === 0 ? (
              <p className="text-xs text-slate-500 py-2">
                No quizzes or question bank items attached.
              </p>
            ) : (
              <div className="space-y-2">
                {formState.questionBankId.map((q) => (
                  <div
                    key={q.id}
                    className="p-3 rounded-xl bg-white border border-slate-200 flex flex-col sm:flex-row sm:items-start justify-between gap-2.5"
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <p className="text-sm font-bold text-primary truncate">{q.label}</p>
                      {q.questionText && (
                        <p className="text-xs text-slate-600 line-clamp-2">{q.questionText}</p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveQuestion(q.id)}
                      disabled={disabled}
                      className="inline-flex items-center justify-center gap-1.5 min-h-11 sm:min-h-10 px-3.5 py-2 rounded-xl border border-rose-200 bg-white text-rose-600 hover:bg-rose-50 text-sm font-semibold transition-colors cursor-pointer shrink-0 w-full sm:w-auto disabled:opacity-50"
                    >
                      <Trash2 className="w-4 h-4 shrink-0" />
                      <span>Remove</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Group 4: External */}
          <div className="bg-slate-50/50 border border-slate-200 rounded-2xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Link2 className="w-4 h-4 text-primary shrink-0" />
                <span className="text-base font-bold text-primary">
                  External ({formState.attachmentLink.length})
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowExternalForm(!showExternalForm);
                  setExtError('');
                }}
                disabled={disabled}
                className="inline-flex items-center justify-center gap-1.5 min-h-11 sm:min-h-10 px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:border-primary text-primary text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50"
              >
                <Plus className="w-4 h-4 shrink-0" />
                <span>{showExternalForm ? 'Close' : 'Add External Link'}</span>
              </button>
            </div>

            {showExternalForm && (
              <form
                onSubmit={handleAddExternalLink}
                className="bg-white border border-slate-200 rounded-xl p-3.5 space-y-3"
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    value={extLabel}
                    onChange={(e) => setExtLabel(e.target.value)}
                    placeholder="e.g. STROBE Cohort Checklist"
                    className={insetInputClass}
                  />
                  <input
                    type="text"
                    value={extUrl}
                    onChange={(e) => {
                      setExtUrl(e.target.value);
                      setExtError('');
                    }}
                    placeholder="e.g. https://..."
                    className={insetInputClass}
                  />
                </div>
                {extError && <p className="text-xs font-medium text-rose-600">{extError}</p>}
                <div className="grid grid-cols-2 sm:flex sm:items-center sm:justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowExternalForm(false)}
                    className="min-h-11 sm:min-h-10 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-sm font-semibold transition-colors cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="min-h-11 sm:min-h-10 px-4 py-2 rounded-xl bg-primary hover:bg-primary-dark text-white text-sm font-bold transition-colors cursor-pointer"
                  >
                    Save Link
                  </button>
                </div>
              </form>
            )}

            {formState.attachmentLink.length === 0 ? (
              <p className="text-xs text-slate-500 py-2">
                No supporting external links attached.
              </p>
            ) : (
              <div className="space-y-2">
                {formState.attachmentLink.map((ext, idx) => {
                  const safeUrl = isSafeHttpUrl(normalizeTeachingUrl(ext.url))
                    ? normalizeTeachingUrl(ext.url)
                    : '';
                  return (
                    <div
                      key={`${ext.url}-${idx}`}
                      className="p-3 rounded-xl bg-white border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-slate-800 truncate">
                          {ext.label}
                        </p>
                        {safeUrl && (
                          <p className="text-xs text-slate-500 truncate">{safeUrl}</p>
                        )}
                      </div>
                      <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto">
                        {safeUrl && (
                          <a
                            href={safeUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 min-h-11 sm:min-h-10 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:border-primary text-primary text-sm font-semibold transition-colors"
                          >
                            <ExternalLink className="w-4 h-4 shrink-0" />
                            <span>Open Link</span>
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => handleRemoveExternalLink(idx)}
                          disabled={disabled}
                          className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 min-h-11 sm:min-h-10 px-3.5 py-2 rounded-xl border border-rose-200 bg-white text-rose-600 hover:bg-rose-50 text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50"
                        >
                          <Trash2 className="w-4 h-4 shrink-0" />
                          <span>Remove</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default TeachingSubstanceTab;
