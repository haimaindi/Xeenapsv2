import {
  AssignmentType,
  CourseType,
  EducationLevel,
  SessionMode,
  SessionStatus,
  TeachingItem,
  TeachingRole,
  TeachingSlideAttachment,
  TeachingVaultItem,
} from '@logic/types';
import { getLocalDateStr } from './utils/teachingHelpers';

export const DEMO_TEACHING_IDS = [
  'demo-teach-1',
  'demo-teach-2',
  'demo-teach-3',
  'demo-teach-4',
];

export const isDemoTeachingId = (id?: string | null): boolean =>
  Boolean(id && DEMO_TEACHING_IDS.includes(id));

const getRelativeIsoDate = (offsetDays: number): string => {
  const now = new Date();
  now.setDate(now.getDate() + offsetDays);
  return getLocalDateStr(now);
};

const createTeachingPreviewThumb = (
  title: string,
  badge: string,
  accent: string
): string => {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="220" viewBox="0 0 320 220">
    <rect width="320" height="220" rx="14" fill="#F8FAFC"/>
    <rect x="14" y="14" width="292" height="192" rx="10" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="2"/>
    <rect x="28" y="28" width="64" height="24" rx="6" fill="${accent}"/>
    <text x="60" y="44" font-family="system-ui, sans-serif" font-size="11" font-weight="700" fill="#FFFFFF" text-anchor="middle">${badge}</text>
    <rect x="28" y="68" width="210" height="12" rx="4" fill="#004A74" opacity="0.88"/>
    <rect x="28" y="90" width="256" height="8" rx="4" fill="#94A3B8" opacity="0.65"/>
    <rect x="28" y="106" width="232" height="8" rx="4" fill="#CBD5E1"/>
    <rect x="28" y="122" width="194" height="8" rx="4" fill="#CBD5E1"/>
    <rect x="28" y="156" width="264" height="32" rx="8" fill="#F1F5F9"/>
    <text x="160" y="176" font-family="system-ui, sans-serif" font-size="11" font-weight="600" fill="#334155" text-anchor="middle">${title}</text>
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
};

export const DEMO_TEACHING_SLIDES_PRIMARY: TeachingSlideAttachment[] = [
  {
    id: 'demo-teach-slide-1',
    title: 'Week_04_Study_Design_&_Bias_Slides.pdf',
    mimeType: 'application/pdf',
    sizeBytes: 2_840_000,
    _previewUrl: createTeachingPreviewThumb('Week 04 Lecture Deck', 'PDF', '#004A74'),
  },
  {
    id: 'demo-teach-slide-2',
    title: 'Interactive Cohort Design Board',
    url: 'https://docs.google.com/presentation/d/demo-clinical-methodology',
  },
];

export const DEMO_TEACHING_VAULT_PRIMARY: TeachingVaultItem[] = [
  {
    id: 'demo-teach-vault-1',
    type: 'LINK',
    label: 'Class Session Recording & Live Attendance Log',
    url: 'https://meet.example.edu/recordings/med-304-week-04',
    createdAt: '2026-03-10T10:30:00.000Z',
  },
  {
    id: 'demo-teach-vault-2',
    type: 'FILE',
    label: 'Dean_Teaching_Decree_SK_2026.pdf',
    mimeType: 'application/pdf',
    sizeBytes: 1_240_000,
    createdAt: '2026-03-10T10:35:00.000Z',
    _previewUrl: createTeachingPreviewThumb('Faculty SK Decree', 'PDF', '#0284C7'),
  },
  {
    id: 'demo-teach-vault-3',
    type: 'FILE',
    label: 'Lecture_Hall_Session_Photo.png',
    mimeType: 'image/png',
    sizeBytes: 1_960_000,
    createdAt: '2026-03-10T10:40:00.000Z',
    _previewUrl: createTeachingPreviewThumb('Room B-302 Evidence Photo', 'IMG', '#059669'),
  },
];

const todayDate = getRelativeIsoDate(0);
const threeDaysLater = getRelativeIsoDate(3);
const twelveDaysAgo = getRelativeIsoDate(-12);
const fortyDaysAgo = getRelativeIsoDate(-40);

export const DEMO_TEACHING_PRIMARY: TeachingItem = {
  id: 'demo-teach-1',
  label: 'Week 04 Lecture — Observational Cohort Designs',
  teachingDate: todayDate,
  startTime: '08:00',
  endTime: '10:00',
  institution: 'Universitas Indonesia',
  faculty: 'Faculty of Medicine',
  program: 'Biomedical Sciences',
  academicYear: '2025/2026',
  semester: 'Even',
  classGroup: 'Class A',
  meetingNo: 4,
  mode: SessionMode.HYBRID,
  plannedStudents: 48,
  location: 'Room B-302 & Google Meet',
  eventColor: '#004A74',
  skReference: 'SK-FK-2026/0142',
  courseCode: 'MED-304',
  courseTitle: 'Clinical Research Methodology',
  theoryCredits: 2,
  practicalCredits: 1,
  courseType: CourseType.WAJIB_PRODI,
  educationLevel: EducationLevel.S1,
  topic: 'Cohort Design, Selection Bias Control, and Confounding Adjustment',
  method: 'Case-Based Learning',
  role: TeachingRole.TEAM_TEACHING,
  learningOutcomes:
    '<p>Students can distinguish prospective vs retrospective cohort architectures and propose stratification or propensity-score strategies to mitigate selection bias.</p><ul><li>Evaluate hazard ratios across clinical study protocols</li><li>Audit inclusion/exclusion rules for confounding factors</li></ul>',
  referenceLinks: [
    {
      id: 'demo-lib-1',
      title: 'Federated Clinical Evidence Synthesis in Resource-Constrained Clinics',
    },
  ],
  presentationId: DEMO_TEACHING_SLIDES_PRIMARY,
  questionBankId: [
    {
      id: 'demo-qb-1',
      label: 'C4 · Analyze',
      questionText:
        'Identify the primary threat to internal validity when differential loss to follow-up exceeds 18% between exposed and unexposed clinical arms.',
    },
  ],
  attachmentLink: [
    {
      label: 'STROBE Cohort Checklist Guidelines',
      url: 'https://www.strobe-statement.org/checklists/',
    },
  ],
  syllabusLink: 'https://academic.example.edu/syllabus/med-304',
  lectureNotesLink: 'https://notes.example.edu/med-304/week-04',
  actualStartTime: '08:05',
  actualEndTime: '10:00',
  teachingDuration: '1 hr 55 min',
  totalStudentsPresent: 45,
  attendancePercentage: 94,
  attendanceListLink: 'https://attendance.example.edu/med-304/mtg-4',
  assignmentType: AssignmentType.GROUP_PROJECT,
  assessmentCriteria:
    'Rubric evaluates bias identification clarity (40%), confounder control plan (35%), and sample power reasoning (25%).',
  problems:
    '<p>Hybrid microphone feedback in Room B-302 delayed the breakout briefing by 5 minutes before switching to the secondary wireless channel.</p>',
  reflection:
    '<p>Pre-upload annotated clinical trial tables 24 hours earlier so hybrid students can inspect raw inclusion criteria simultaneously during live discussion.</p>',
  vaultJsonId: '',
  vault_items: DEMO_TEACHING_VAULT_PRIMARY,
  storageNodeUrl: '',
  status: SessionStatus.COMPLETED,
  createdAt: '2026-02-01T07:00:00.000Z',
  updatedAt: '2026-03-10T11:00:00.000Z',
};

export const DEMO_TEACHING_LIST: TeachingItem[] = [
  DEMO_TEACHING_PRIMARY,
  {
    ...DEMO_TEACHING_PRIMARY,
    id: 'demo-teach-2',
    label: 'Week 05 Seminar — Diagnostic Accuracy & ROC Curves',
    teachingDate: threeDaysLater,
    startTime: '13:00',
    endTime: '15:00',
    meetingNo: 5,
    mode: SessionMode.OFFLINE,
    plannedStudents: 48,
    location: 'Seminar Hall A-201',
    eventColor: '#0284C7',
    topic: 'Sensitivity, Specificity, Likelihood Ratios, and AUC Threshold Selection',
    method: 'Workshop / Practicum',
    actualStartTime: '',
    actualEndTime: '',
    teachingDuration: '',
    totalStudentsPresent: 0,
    attendancePercentage: 0,
    attendanceListLink: '',
    problems: '',
    reflection: '',
    vault_items: [],
    status: SessionStatus.PLANNED,
  },
  {
    ...DEMO_TEACHING_PRIMARY,
    id: 'demo-teach-3',
    label: 'Week 02 Practicum — Survival Analysis Lab',
    teachingDate: twelveDaysAgo,
    startTime: '09:00',
    endTime: '11:30',
    classGroup: 'Class B',
    meetingNo: 2,
    mode: SessionMode.ONLINE,
    plannedStudents: 36,
    location: 'Zoom Doctoral Studio 2',
    eventColor: '#059669',
    skReference: 'SK-FK-2026/0189',
    courseCode: 'BIO-702',
    courseTitle: 'Applied Biostatistics for Translational Medicine',
    theoryCredits: 1,
    practicalCredits: 2,
    courseType: CourseType.WAJIB_INSTUTIUSI,
    educationLevel: EducationLevel.S2,
    topic: 'Kaplan-Meier Curves, Log-Rank Hypothesis Testing, and Cox Assumptions',
    method: 'Problem-Based Learning',
    role: TeachingRole.COORDINATOR,
    actualStartTime: '09:00',
    actualEndTime: '11:30',
    teachingDuration: '2 hr 30 min',
    totalStudentsPresent: 35,
    attendancePercentage: 97,
    vault_items: DEMO_TEACHING_VAULT_PRIMARY.slice(0, 2),
    status: SessionStatus.COMPLETED,
  },
  {
    ...DEMO_TEACHING_PRIMARY,
    id: 'demo-teach-4',
    label: 'Week 01 Orientation — Ethics & IRB Submission',
    teachingDate: fortyDaysAgo,
    startTime: '10:00',
    endTime: '12:00',
    classGroup: 'Class A',
    meetingNo: 1,
    mode: SessionMode.OFFLINE,
    plannedStudents: 48,
    location: 'Room B-302',
    eventColor: '#7C3AED',
    topic: 'Helsinki Declaration Principles, Informed Consent & IRB Dossier Structure',
    method: 'Interactive Lecture',
    role: TeachingRole.MANDIRI,
    actualStartTime: '10:00',
    actualEndTime: '12:00',
    teachingDuration: '2 hr 0 min',
    totalStudentsPresent: 44,
    attendancePercentage: 92,
    vault_items: DEMO_TEACHING_VAULT_PRIMARY.slice(0, 1),
    status: SessionStatus.COMPLETED,
  },
];
