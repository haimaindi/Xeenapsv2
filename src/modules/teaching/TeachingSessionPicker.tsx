import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AssignmentType,
  CourseType,
  EducationLevel,
  LibraryItem,
  SessionMode,
  SessionStatus,
  TeachingItem,
  TeachingRole,
  TeachingSlideAttachment,
} from '@logic/types';
import {
  createSafeTeachingId,
  fetchTeachingPaginatedLookahead,
  saveTeachingItem,
} from '@logic/services/TeachingService';
import { getCurrentDeviceDate, showXeenapsToast } from '@logic/utils';
import {
  formatTeachingDate,
  isLibraryPresentationCandidate,
} from './utils/teachingHelpers';
import { DEMO_TEACHING_SESSIONS, isDemoLibraryId } from '@modules/library/libraryDemoFixtures';

interface TeachingSessionPickerProps {
  isOpen?: boolean;
  item: LibraryItem;
  onClose: () => void;
}

type AttachmentTarget = 'library' | 'slides';
const PAGE_LIMIT = 25;

const inferSlideMimeType = (format?: string): string | undefined => {
  const fmt = (format || '').trim().toUpperCase();
  if (fmt === 'PPT') return 'application/vnd.ms-powerpoint';
  if (fmt === 'PPTX') {
    return 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
  }
  return undefined;
};

export const TeachingSessionPicker: React.FC<TeachingSessionPickerProps> = ({
  isOpen = true,
  item,
  onClose,
}) => {
  const isDemoMode = isDemoLibraryId(item?.id);
  const isSlideCandidate = useMemo(() => isLibraryPresentationCandidate(item), [item]);

  const [activeTarget, setActiveTarget] = useState<AttachmentTarget>('library');
  const [sessions, setSessions] = useState<TeachingItem[]>([]);
  const [libraryMap, setLibraryMap] = useState<Record<string, boolean>>({});
  const [slidesMap, setSlidesMap] = useState<Record<string, boolean>>({});
  const [initialLibraryMap, setInitialLibraryMap] = useState<Record<string, boolean>>({});
  const [initialSlidesMap, setInitialSlidesMap] = useState<Record<string, boolean>>({});

  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const [isCreating, setIsCreating] = useState(false);
  const [newLabel, setNewLabel] = useState('');
  const [newCourseTitle, setNewCourseTitle] = useState('');
  const [isCreatingSubmit, setIsCreatingSubmit] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      setSearchQuery('');
      setDebouncedSearch('');
      setIsCreating(false);
      setNewLabel('');
      setNewCourseTitle('');
      return;
    }
    setActiveTarget('library');
  }, [isOpen, item.id]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchQuery.trim());
    }, 220);
    return () => window.clearTimeout(timer);
  }, [searchQuery]);

  const loadSessionsPage = useCallback(
    async (targetPage: number, append: boolean) => {
      if (isDemoMode) {
        const q = debouncedSearch.toLowerCase();
        const filtered = DEMO_TEACHING_SESSIONS.filter(
          (s) =>
            !q ||
            (s.courseTitle || '').toLowerCase().includes(q) ||
            (s.label || '').toLowerCase().includes(q)
        );
        const initLib: Record<string, boolean> = {};
        const initSlides: Record<string, boolean> = {};
        for (const s of filtered) {
          initLib[s.id] = (s.referenceLinks || []).some((r) => r.id === item.id);
          initSlides[s.id] = (s.presentationId || []).some((p) => p.id === item.id);
        }
        setSessions(filtered);
        setInitialLibraryMap(initLib);
        setInitialSlidesMap(initSlides);
        setLibraryMap(initLib);
        setSlidesMap(initSlides);
        setHasMore(false);
        setPage(1);
        setIsLoading(false);
        setIsLoadingMore(false);
        return;
      }

      if (append) setIsLoadingMore(true);
      else setIsLoading(true);

      try {
        const res = await fetchTeachingPaginatedLookahead(
          targetPage,
          PAGE_LIMIT,
          debouncedSearch
        );
        const incoming = res.items || [];

        setSessions((prev) => {
          if (!append) return incoming;
          const seen = new Set(prev.map((s) => s.id));
          const merged = [...prev];
          for (const s of incoming) {
            if (!seen.has(s.id)) merged.push(s);
          }
          return merged;
        });

        setInitialLibraryMap((prev) => {
          const next = append ? { ...prev } : {};
          for (const s of incoming) {
            if (!(s.id in next)) {
              next[s.id] = (s.referenceLinks || []).some((r) => r.id === item.id);
            }
          }
          return next;
        });

        setInitialSlidesMap((prev) => {
          const next = append ? { ...prev } : {};
          for (const s of incoming) {
            if (!(s.id in next)) {
              next[s.id] = (s.presentationId || []).some((p) => p.id === item.id);
            }
          }
          return next;
        });

        setLibraryMap((prev) => {
          const next = append ? { ...prev } : {};
          for (const s of incoming) {
            if (!(s.id in next)) {
              next[s.id] = (s.referenceLinks || []).some((r) => r.id === item.id);
            }
          }
          return next;
        });

        setSlidesMap((prev) => {
          const next = append ? { ...prev } : {};
          for (const s of incoming) {
            if (!(s.id in next)) {
              next[s.id] = (s.presentationId || []).some((p) => p.id === item.id);
            }
          }
          return next;
        });

        setHasMore(Boolean(res.hasMore));
        setPage(targetPage);
      } finally {
        setIsLoading(false);
        setIsLoadingMore(false);
      }
    },
    [debouncedSearch, item.id, isDemoMode]
  );

  useEffect(() => {
    if (!isOpen) return;
    void loadSessionsPage(1, false);
  }, [isOpen, debouncedSearch, loadSessionsPage]);

  const toggleSession = (sessionId: string) => {
    if (activeTarget === 'slides' && isSlideCandidate) {
      setSlidesMap((prev) => ({ ...prev, [sessionId]: !prev[sessionId] }));
    } else {
      setLibraryMap((prev) => ({ ...prev, [sessionId]: !prev[sessionId] }));
    }
  };

  const handleQuickCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isDemoMode) return;
    const labelClean = newLabel.trim();
    const courseClean = newCourseTitle.trim();
    if ((!labelClean && !courseClean) || isCreatingSubmit) return;

    setIsCreatingSubmit(true);
    try {
      const nowIso = new Date().toISOString();
      const yearNow = new Date().getFullYear();
      const created: TeachingItem = {
        id: createSafeTeachingId(),
        label: labelClean || courseClean,
        teachingDate: getCurrentDeviceDate(),
        startTime: '08:00',
        endTime: '10:00',
        institution: '',
        faculty: '',
        program: '',
        academicYear: `${yearNow}/${yearNow + 1}`,
        semester: 'Odd',
        classGroup: '',
        meetingNo: 1,
        mode: SessionMode.OFFLINE,
        plannedStudents: 0,
        location: '',
        eventColor: '#004A74',
        skReference: '',
        courseCode: 'NEW',
        courseTitle: courseClean || labelClean,
        theoryCredits: 2,
        practicalCredits: 0,
        courseType: CourseType.WAJIB_PRODI,
        educationLevel: EducationLevel.S1,
        topic: labelClean || courseClean,
        method: 'Lecture',
        role: TeachingRole.MANDIRI,
        learningOutcomes: '',
        referenceLinks: [],
        presentationId: [],
        questionBankId: [],
        attachmentLink: [],
        syllabusLink: '',
        lectureNotesLink: '',
        actualStartTime: '',
        actualEndTime: '',
        teachingDuration: '',
        totalStudentsPresent: 0,
        attendancePercentage: 0,
        attendanceListLink: '',
        assignmentType: AssignmentType.NONE,
        assessmentCriteria: '',
        problems: '',
        reflection: '',
        vaultJsonId: '',
        vault_items: [],
        storageNodeUrl: '',
        status: SessionStatus.PLANNED,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      const ok = await saveTeachingItem(created);
      if (!ok) {
        showXeenapsToast('error', 'Failed to create teaching session.');
        return;
      }

      setSessions((prev) => [created, ...prev]);
      setInitialLibraryMap((prev) => ({ ...prev, [created.id]: false }));
      setInitialSlidesMap((prev) => ({ ...prev, [created.id]: false }));
      setLibraryMap((prev) => ({
        ...prev,
        [created.id]: activeTarget === 'library',
      }));
      setSlidesMap((prev) => ({
        ...prev,
        [created.id]: activeTarget === 'slides' && isSlideCandidate,
      }));
      setNewLabel('');
      setNewCourseTitle('');
      setIsCreating(false);
      showXeenapsToast('success', 'Teaching session created.');
    } finally {
      setIsCreatingSubmit(false);
    }
  };

  const handleSave = async () => {
    if (isDemoMode) {
      onClose();
      return;
    }
    if (isSaving) return;

    const changedSessions = sessions.filter((s) => {
      const libChanged = Boolean(libraryMap[s.id]) !== Boolean(initialLibraryMap[s.id]);
      const slideChanged =
        isSlideCandidate &&
        Boolean(slidesMap[s.id]) !== Boolean(initialSlidesMap[s.id]);
      return libChanged || slideChanged;
    });

    if (changedSessions.length === 0) {
      onClose();
      return;
    }

    setIsSaving(true);
    try {
      const slideEntry: TeachingSlideAttachment = {
        id: item.id,
        title: item.title || 'Presentation Slides',
        url: item.url || undefined,
        fileId: item.fileId || undefined,
        nodeUrl: item.storageNodeUrl || undefined,
        mimeType: inferSlideMimeType(item.format),
      };

      const updates = await Promise.all(
        changedSessions.map(async (session) => {
          const wantLibrary = Boolean(libraryMap[session.id]);
          const existingRefs = Array.isArray(session.referenceLinks)
            ? session.referenceLinks
            : [];
          const nextRefs = wantLibrary
            ? existingRefs.some((r) => r.id === item.id)
              ? existingRefs
              : [...existingRefs, { id: item.id, title: item.title || 'Untitled Collection' }]
            : existingRefs.filter((r) => r.id !== item.id);

          const wantSlide = isSlideCandidate && Boolean(slidesMap[session.id]);
          const existingSlides = Array.isArray(session.presentationId)
            ? session.presentationId
            : [];
          const nextSlides = isSlideCandidate
            ? wantSlide
              ? existingSlides.some((p) => p.id === item.id)
                ? existingSlides
                : [...existingSlides, slideEntry]
              : existingSlides.filter((p) => p.id !== item.id)
            : existingSlides;

          const updatedSession: TeachingItem = {
            ...session,
            referenceLinks: nextRefs,
            presentationId: nextSlides,
            updatedAt: new Date().toISOString(),
          };
          return saveTeachingItem(updatedSession);
        })
      );

      if (updates.every(Boolean)) {
        showXeenapsToast('success', 'Teaching attachments updated.');
        onClose();
      } else {
        showXeenapsToast('error', 'Failed to update one or more teaching sessions.');
      }
    } finally {
      setIsSaving(false);
    }
  };

  if (!isOpen || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        data-tour="library-conn-teaching-modal"
        className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden flex flex-col xeenaps-modal-fit"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-primary">
              Attach to Teaching Session
            </h3>
            <p className="text-xs text-slate-500 truncate">
              {item.title || 'Untitled Collection'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-11 sm:min-h-10 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-sm font-semibold transition-colors cursor-pointer shrink-0"
          >
            Close
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4 overflow-y-auto flex-1 min-h-0">
          {isSlideCandidate && (
            <div className="space-y-1.5">
              <span className="text-sm font-semibold text-primary block">
                Attachment Section
              </span>
              <div className="grid grid-cols-2 gap-1.5 bg-slate-100 p-1 rounded-xl border border-slate-200/80">
                <button
                  type="button"
                  onClick={() => setActiveTarget('library')}
                  className={`min-h-11 sm:min-h-10 px-3 py-2 rounded-lg text-sm font-semibold transition-colors cursor-pointer ${
                    activeTarget === 'library'
                      ? 'bg-primary text-white'
                      : 'text-slate-600 hover:text-primary'
                  }`}
                >
                  Library Attachment
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTarget('slides')}
                  className={`min-h-11 sm:min-h-10 px-3 py-2 rounded-lg text-sm font-semibold transition-colors cursor-pointer ${
                    activeTarget === 'slides'
                      ? 'bg-primary text-white'
                      : 'text-slate-600 hover:text-primary'
                  }`}
                >
                  Presentation Slide
                </button>
              </div>
            </div>
          )}

          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search teaching sessions..."
            className="w-full min-h-11 px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 text-base font-normal text-slate-800 placeholder:text-slate-400 placeholder:font-normal focus:outline-none focus:bg-white focus:border-primary focus:ring-2 focus:ring-primary/10 transition-colors"
          />

          {isCreating ? (
            <form
              onSubmit={(e) => void handleQuickCreate(e)}
              className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2.5"
            >
              <input
                type="text"
                value={newLabel}
                onChange={(e) => setNewLabel(e.target.value)}
                placeholder="e.g. Week 01 Lecture"
                className="w-full min-h-11 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-base font-normal text-slate-800 placeholder:text-slate-400 placeholder:font-normal focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/10"
                autoFocus
              />
              <input
                type="text"
                value={newCourseTitle}
                onChange={(e) => setNewCourseTitle(e.target.value)}
                placeholder="Course title (optional)"
                className="w-full min-h-11 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-base font-normal text-slate-800 placeholder:text-slate-400 placeholder:font-normal focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/10"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setIsCreating(false);
                    setNewLabel('');
                    setNewCourseTitle('');
                  }}
                  className="min-h-11 sm:min-h-10 px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-slate-700 text-sm font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isCreatingSubmit || (!newLabel.trim() && !newCourseTitle.trim())}
                  className="min-h-11 sm:min-h-10 px-4 py-2 rounded-xl bg-primary hover:bg-primary-dark text-white text-sm font-bold transition-colors cursor-pointer disabled:opacity-50"
                >
                  {isCreatingSubmit ? 'Creating...' : 'Create'}
                </button>
              </div>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => setIsCreating(true)}
              className="w-full min-h-11 px-3.5 py-2 rounded-xl border border-dashed border-slate-300 text-sm font-semibold text-primary hover:bg-slate-50 transition-colors cursor-pointer text-left"
            >
              New Teaching Session
            </button>
          )}

          <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 border border-slate-100 rounded-2xl">
            {isLoading ? (
              <div className="p-6 text-center text-xs text-slate-400 font-medium">
                Loading sessions...
              </div>
            ) : sessions.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400 font-medium">
                No teaching sessions found. Create one above.
              </div>
            ) : (
              <>
                {sessions.map((session) => {
                  const isLibChecked = Boolean(libraryMap[session.id]);
                  const isSlideChecked = Boolean(slidesMap[session.id]);
                  const checked =
                    activeTarget === 'slides' && isSlideCandidate
                      ? isSlideChecked
                      : isLibChecked;

                  const meta = [
                    session.label,
                    formatTeachingDate(session.teachingDate),
                    session.classGroup,
                  ]
                    .filter(Boolean)
                    .join(' · ');

                  return (
                    <button
                      key={session.id}
                      type="button"
                      onClick={() => toggleSession(session.id)}
                      className={`w-full flex items-center justify-between gap-3 px-4 py-3 text-left transition-colors cursor-pointer ${
                        checked ? 'bg-sky-50/60' : 'bg-white hover:bg-slate-50'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-bold text-primary truncate">
                          {session.courseTitle || session.label || 'Untitled Session'}
                        </p>
                        {meta && (
                          <p className="text-xs text-slate-400 truncate mt-0.5">{meta}</p>
                        )}
                        {isSlideCandidate && (isLibChecked || isSlideChecked) && (
                          <p className="text-xs text-slate-500 mt-0.5">
                            {[isLibChecked ? 'Library' : '', isSlideChecked ? 'Slide' : '']
                              .filter(Boolean)
                              .join(' · ')}
                          </p>
                        )}
                      </div>

                      <span
                        className={`px-2.5 py-1 rounded-lg text-xs font-semibold shrink-0 transition-colors ${
                          checked
                            ? 'bg-primary text-white'
                            : 'bg-slate-100 text-primary'
                        }`}
                      >
                        {checked ? 'Selected' : 'Select'}
                      </span>
                    </button>
                  );
                })}

                {hasMore && (
                  <div className="p-2.5 bg-slate-50/70 text-center">
                    <button
                      type="button"
                      disabled={isLoadingMore}
                      onClick={() => void loadSessionsPage(page + 1, true)}
                      className="px-3.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-primary transition-colors disabled:opacity-50 cursor-pointer"
                    >
                      {isLoadingMore ? 'Loading...' : 'Load More Sessions'}
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-100 bg-slate-50/70 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="min-h-11 sm:min-h-10 px-4 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 text-sm font-semibold hover:bg-slate-50 transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={isSaving || isLoading}
            className="min-h-11 sm:min-h-10 px-4 py-2 rounded-xl bg-primary hover:bg-primary-dark text-white text-sm font-bold transition-colors cursor-pointer disabled:opacity-50"
          >
            {isSaving ? 'Saving...' : 'Save'}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};

export default TeachingSessionPicker;
