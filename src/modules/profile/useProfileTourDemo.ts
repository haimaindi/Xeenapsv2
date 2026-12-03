import { useEffect, useRef, useState } from 'react';
import { CareerEntry, EducationEntry, UserProfile } from '@logic/types';
import { useGuidedTour } from '@logic/context/GuidedTourContext';
import { showXeenapsToast } from '@logic/utils';
import { EducationTourDemoState } from './components/EducationHistorySection';
import { CareerTourDemoState } from './components/CareerHistorySection';

const DEMO_AVATAR_DATA_URL =
  'https://lh3.googleusercontent.com/d/1hwAHX0oyEjk_5igeGrMXwpjsgn2kZjZ0';

const createBlankDemoProfile = (): UserProfile => ({
  fullName: '',
  photoUrl: '',
  photoFileId: '',
  photoNodeUrl: '',
  birthDate: '',
  address: '',
  email: '',
  phone: '',
  sintaId: '',
  scopusId: '',
  wosId: '',
  googleScholarId: '',
  jobTitle: '',
  affiliation: '',
  uniqueAppId: 'XNP-DEMO-01',
  socialMedia: '',
});

const DEMO_PROFILE_FULL: UserProfile = {
  fullName: 'Prof. Dr. Elena Vance, M.Sc., Ph.D.',
  photoUrl: DEMO_AVATAR_DATA_URL,
  photoFileId: '',
  photoNodeUrl: '',
  birthDate: '1988-05-14',
  address: 'Depok, West Java',
  email: 'elena.vance@university.ac.id',
  phone: '+62 812-3456-7890',
  sintaId: '6048291',
  scopusId: '57209481200',
  wosId: 'AAB-4821-2023',
  googleScholarId: 'XYz948AbC12J',
  jobTitle: 'Associate Professor',
  affiliation: 'Universitas Indonesia',
  uniqueAppId: 'XNP-DEMO-01',
  socialMedia: 'linkedin.com/in/elenavance',
};

const DEMO_EDUCATION_SAMPLE: EducationEntry = {
  id: 'demo-edu-1',
  level: 'Doctoral (S3)',
  degree: 'Ph.D.',
  institution: 'Universitas Indonesia',
  major: 'Computer Science',
  startYear: '2019',
  endYear: '2023',
  status: 'Graduated',
};

const DEMO_CAREER_SAMPLE: CareerEntry = {
  id: 'demo-career-1',
  position: 'Associate Professor',
  company: 'Faculty of Computer Science, Universitas Indonesia',
  type: 'Academic / Faculty',
  location: 'Depok, Indonesia',
  startDate: '2023-08',
  endDate: 'Present',
  description:
    'Leading applied AI research, supervising graduate theses, and teaching machine learning courses.',
};

export interface ProfileTourDemoSnapshot {
  isActive: boolean;
  profile: UserProfile;
  photoUrl: string;
  isDirty: boolean;
  isSaving: boolean;
  isUploadingPhoto: boolean;
  highlightUploadBtn: boolean;
  highlightSaveBtn: boolean;
  educationDemo: EducationTourDemoState;
  careerDemo: CareerTourDemoState;
}

export const useProfileTourDemo = (): ProfileTourDemoSnapshot => {
  const { activeTour, currentStepIndex, stepVersion } = useGuidedTour();
  const isActive = activeTour?.tourId === 'profile';
  const activeStepId = isActive
    ? activeTour?.steps[currentStepIndex]?.id || null
    : null;

  const [demoProfile, setDemoProfile] = useState<UserProfile>(createBlankDemoProfile);
  const [demoPhotoUrl, setDemoPhotoUrl] = useState<string>('');
  const [demoDirty, setDemoDirty] = useState<boolean>(false);
  const [demoSaving, setDemoSaving] = useState<boolean>(false);
  const [demoUploadingPhoto, setDemoUploadingPhoto] = useState<boolean>(false);
  const [highlightUploadBtn, setHighlightUploadBtn] = useState<boolean>(false);
  const [highlightSaveBtn, setHighlightSaveBtn] = useState<boolean>(false);

  const [demoEduList, setDemoEduList] = useState<EducationEntry[]>([]);
  const [demoEduEditing, setDemoEduEditing] = useState<EducationEntry | null>(null);
  const [demoEduSaving, setDemoEduSaving] = useState<boolean>(false);
  const [demoEduHighlightAdd, setDemoEduHighlightAdd] = useState<boolean>(false);
  const [demoEduHighlightSave, setDemoEduHighlightSave] = useState<boolean>(false);

  const [demoCareerList, setDemoCareerList] = useState<CareerEntry[]>([]);
  const [demoCareerEditing, setDemoCareerEditing] = useState<CareerEntry | null>(null);
  const [demoCareerSaving, setDemoCareerSaving] = useState<boolean>(false);
  const [demoCareerHighlightAdd, setDemoCareerHighlightAdd] = useState<boolean>(false);
  const [demoCareerHighlightSave, setDemoCareerHighlightSave] = useState<boolean>(false);

  const runIdRef = useRef<number>(0);

  useEffect(() => {
    const runId = ++runIdRef.current;
    const isCancelled = () => runIdRef.current !== runId;

    const pause = (ms: number) =>
      new Promise<boolean>((resolve) => {
        window.setTimeout(() => resolve(!isCancelled()), ms);
      });

    const animateText = async (
      text: string,
      onChunk: (partial: string) => void,
      totalMs: number
    ): Promise<boolean> => {
      const steps = Math.min(Math.max(text.length, 1), 16);
      const stepDelay = Math.max(18, Math.round(totalMs / steps));
      for (let i = 1; i <= steps; i += 1) {
        if (isCancelled()) return false;
        const end = Math.ceil((i / steps) * text.length);
        onChunk(text.slice(0, end));
        const ok = await pause(stepDelay);
        if (!ok) return false;
      }
      return true;
    };

    const resetButtonStates = () => {
      setDemoSaving(false);
      setDemoUploadingPhoto(false);
      setHighlightUploadBtn(false);
      setHighlightSaveBtn(false);
      setDemoEduSaving(false);
      setDemoEduHighlightAdd(false);
      setDemoEduHighlightSave(false);
      setDemoCareerSaving(false);
      setDemoCareerHighlightAdd(false);
      setDemoCareerHighlightSave(false);
    };

    if (!isActive || !activeStepId) {
      resetButtonStates();
      setDemoProfile(createBlankDemoProfile());
      setDemoPhotoUrl('');
      setDemoDirty(false);
      setDemoEduList([]);
      setDemoEduEditing(null);
      setDemoCareerList([]);
      setDemoCareerEditing(null);
      return;
    }

    const runStepAnimation = async () => {
      resetButtonStates();

      if (activeStepId === 'profile-welcome') {
        setDemoProfile(createBlankDemoProfile());
        setDemoPhotoUrl('');
        setDemoDirty(false);
        setDemoEduList([]);
        setDemoEduEditing(null);
        setDemoCareerList([]);
        setDemoCareerEditing(null);
        return;
      }

      if (activeStepId === 'profile-photo') {
        setDemoProfile(createBlankDemoProfile());
        setDemoPhotoUrl('');
        setDemoDirty(false);
        setDemoEduList([]);
        setDemoEduEditing(null);
        setDemoCareerList([]);
        setDemoCareerEditing(null);

        if (!(await pause(350))) return;
        setHighlightUploadBtn(true);
        if (!(await pause(380))) return;
        setHighlightUploadBtn(false);
        setDemoUploadingPhoto(true);
        if (!(await pause(650))) return;
        setDemoUploadingPhoto(false);
        setDemoPhotoUrl(DEMO_AVATAR_DATA_URL);
        setDemoDirty(true);
        return;
      }

      if (activeStepId === 'profile-name') {
        setDemoProfile({ ...createBlankDemoProfile(), photoUrl: DEMO_AVATAR_DATA_URL });
        setDemoPhotoUrl(DEMO_AVATAR_DATA_URL);
        setDemoDirty(true);
        setDemoEduList([]);
        setDemoEduEditing(null);
        setDemoCareerList([]);
        setDemoCareerEditing(null);

        if (!(await pause(280))) return;
        await animateText(
          DEMO_PROFILE_FULL.fullName,
          (partial) =>
            setDemoProfile((prev) => ({ ...prev, fullName: partial })),
          460
        );
        return;
      }

      if (activeStepId === 'profile-identity') {
        setDemoProfile({
          ...createBlankDemoProfile(),
          photoUrl: DEMO_AVATAR_DATA_URL,
          fullName: DEMO_PROFILE_FULL.fullName,
        });
        setDemoPhotoUrl(DEMO_AVATAR_DATA_URL);
        setDemoDirty(true);
        setDemoEduList([]);
        setDemoEduEditing(null);
        setDemoCareerList([]);
        setDemoCareerEditing(null);

        if (!(await pause(300))) return;
        setDemoProfile((prev) => ({ ...prev, birthDate: DEMO_PROFILE_FULL.birthDate }));
        if (!(await pause(220))) return;

        const fields: Array<keyof UserProfile> = [
          'jobTitle',
          'affiliation',
          'email',
          'phone',
          'socialMedia',
          'address',
        ];

        for (const field of fields) {
          const ok = await animateText(
            DEMO_PROFILE_FULL[field],
            (partial) =>
              setDemoProfile((prev) => ({ ...prev, [field]: partial })),
            240
          );
          if (!ok) return;
        }
        return;
      }

      if (activeStepId === 'profile-academic-ids') {
        setDemoProfile({
          ...DEMO_PROFILE_FULL,
          sintaId: '',
          scopusId: '',
          wosId: '',
          googleScholarId: '',
        });
        setDemoPhotoUrl(DEMO_AVATAR_DATA_URL);
        setDemoDirty(true);
        setDemoEduList([]);
        setDemoEduEditing(null);
        setDemoCareerList([]);
        setDemoCareerEditing(null);

        if (!(await pause(300))) return;
        const idFields: Array<keyof UserProfile> = [
          'sintaId',
          'scopusId',
          'wosId',
          'googleScholarId',
        ];
        for (const field of idFields) {
          const ok = await animateText(
            DEMO_PROFILE_FULL[field],
            (partial) =>
              setDemoProfile((prev) => ({ ...prev, [field]: partial })),
            260
          );
          if (!ok) return;
        }
        return;
      }

      if (activeStepId === 'profile-header') {
        setDemoProfile({ ...DEMO_PROFILE_FULL });
        setDemoPhotoUrl(DEMO_AVATAR_DATA_URL);
        setDemoDirty(true);
        setDemoEduList([]);
        setDemoEduEditing(null);
        setDemoCareerList([]);
        setDemoCareerEditing(null);

        if (!(await pause(800))) return;
        setHighlightSaveBtn(true);
        if (!(await pause(450))) return;
        setHighlightSaveBtn(false);
        setDemoSaving(true);
        if (!(await pause(750))) return;
        setDemoSaving(false);
        setDemoDirty(false);
        showXeenapsToast(
          'info',
          'Demo preview: Profile save simulated (real data untouched).'
        );
        return;
      }

      if (activeStepId === 'profile-education') {
        setDemoProfile({ ...DEMO_PROFILE_FULL });
        setDemoPhotoUrl(DEMO_AVATAR_DATA_URL);
        setDemoDirty(false);
        setDemoEduList([]);
        setDemoEduEditing(null);
        setDemoCareerList([]);
        setDemoCareerEditing(null);

        if (!(await pause(350))) return;
        setDemoEduHighlightAdd(true);
        if (!(await pause(380))) return;
        setDemoEduHighlightAdd(false);

        setDemoEduEditing({
          id: DEMO_EDUCATION_SAMPLE.id,
          level: 'Master (S2)',
          degree: '',
          institution: '',
          major: '',
          startYear: '',
          endYear: '',
          status: 'Graduated',
        });

        if (!(await pause(300))) return;
        setDemoEduEditing((prev) =>
          prev ? { ...prev, level: DEMO_EDUCATION_SAMPLE.level } : prev
        );
        if (!(await pause(180))) return;

        const eduTextFields: Array<keyof EducationEntry> = [
          'degree',
          'institution',
          'major',
          'startYear',
          'endYear',
        ];
        for (const field of eduTextFields) {
          const val = String(DEMO_EDUCATION_SAMPLE[field] || '');
          const ok = await animateText(
            val,
            (partial) =>
              setDemoEduEditing((prev) =>
                prev ? { ...prev, [field]: partial } : prev
              ),
            230
          );
          if (!ok) return;
        }

        setDemoEduEditing((prev) =>
          prev ? { ...prev, status: DEMO_EDUCATION_SAMPLE.status } : prev
        );
        if (!(await pause(300))) return;
        setDemoEduHighlightSave(true);
        if (!(await pause(420))) return;
        setDemoEduHighlightSave(false);
        setDemoEduSaving(true);
        if (!(await pause(650))) return;
        setDemoEduSaving(false);
        setDemoEduList([DEMO_EDUCATION_SAMPLE]);
        setDemoEduEditing(null);
        showXeenapsToast(
          'info',
          'Demo preview: Education entry simulated (not saved to database).'
        );
        return;
      }

      if (activeStepId === 'profile-career') {
        setDemoProfile({ ...DEMO_PROFILE_FULL });
        setDemoPhotoUrl(DEMO_AVATAR_DATA_URL);
        setDemoDirty(false);
        setDemoEduList([DEMO_EDUCATION_SAMPLE]);
        setDemoEduEditing(null);
        setDemoCareerList([]);
        setDemoCareerEditing(null);

        if (!(await pause(350))) return;
        setDemoCareerHighlightAdd(true);
        if (!(await pause(380))) return;
        setDemoCareerHighlightAdd(false);

        setDemoCareerEditing({
          id: DEMO_CAREER_SAMPLE.id,
          position: '',
          company: '',
          type: 'Academic / Faculty',
          location: '',
          startDate: '',
          endDate: '',
          description: '',
        });

        if (!(await pause(300))) return;
        const careerFields: Array<keyof CareerEntry> = [
          'position',
          'company',
          'location',
          'startDate',
          'endDate',
          'description',
        ];
        for (const field of careerFields) {
          const val = String(DEMO_CAREER_SAMPLE[field] || '');
          const ok = await animateText(
            val,
            (partial) =>
              setDemoCareerEditing((prev) =>
                prev ? { ...prev, [field]: partial } : prev
              ),
            field === 'description' ? 380 : 230
          );
          if (!ok) return;
        }

        if (!(await pause(300))) return;
        setDemoCareerHighlightSave(true);
        if (!(await pause(420))) return;
        setDemoCareerHighlightSave(false);
        setDemoCareerSaving(true);
        if (!(await pause(650))) return;
        setDemoCareerSaving(false);
        setDemoCareerList([DEMO_CAREER_SAMPLE]);
        setDemoCareerEditing(null);
        showXeenapsToast(
          'info',
          'Demo preview: Career entry simulated (not saved to database).'
        );
      }
    };

    void runStepAnimation();

    return () => {
      runIdRef.current += 1;
    };
  }, [isActive, activeStepId, stepVersion]);

  return {
    isActive,
    profile: demoProfile,
    photoUrl: demoPhotoUrl,
    isDirty: demoDirty,
    isSaving: demoSaving,
    isUploadingPhoto: demoUploadingPhoto,
    highlightUploadBtn,
    highlightSaveBtn,
    educationDemo: {
      isActive,
      entries: demoEduList,
      editingEntry: demoEduEditing,
      isSaving: demoEduSaving,
      highlightAddButton: demoEduHighlightAdd,
      highlightSaveButton: demoEduHighlightSave,
    },
    careerDemo: {
      isActive,
      entries: demoCareerList,
      editingEntry: demoCareerEditing,
      isSaving: demoCareerSaving,
      highlightAddButton: demoCareerHighlightAdd,
      highlightSaveButton: demoCareerHighlightSave,
    },
  };
};
