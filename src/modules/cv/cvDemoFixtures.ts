import {
  ActivityItem,
  ActivityLevel,
  ActivityRole,
  ActivityType,
  CVDocument,
  CVTemplateType,
  CareerEntry,
  EducationEntry,
  PublicationItem,
  PublicationStatus,
  UserProfile,
} from '@logic/types';
import { CVSourceData } from '@logic/services/CVService';

// Clean inline SVG portrait placeholder encoded as PNG-compatible SVG data URL for safe offline preview and canvas rendering
const DEMO_PORTRAIT_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="320" viewBox="0 0 320 320">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#DCE4ED"/>
      <stop offset="100%" stop-color="#B9C7D8"/>
    </linearGradient>
  </defs>
  <rect width="320" height="320" fill="url(#bg)"/>
  <circle cx="160" cy="118" r="54" fill="#3B4958"/>
  <path d="M62 296 C62 226, 108 190, 160 190 C212 190, 258 226, 258 296 Z" fill="#28333E"/>
  <path d="M132 194 L160 236 L188 194 Z" fill="#FFFFFF"/>
</svg>`;

const DEMO_PHOTO_DATA_URL = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(DEMO_PORTRAIT_SVG)}`;

export const DEMO_CV_IDS = ['demo-cv-1', 'demo-cv-2', 'demo-cv-3'] as const;

export const isDemoCvId = (id?: string | null): boolean => {
  if (!id) return false;
  return (DEMO_CV_IDS as readonly string[]).includes(id);
};

export const DEMO_CV_PROFILE: UserProfile = {
  fullName: 'Dr. Elena Rostova, M.Sc.',
  photoUrl: DEMO_PHOTO_DATA_URL,
  photoFileId: '',
  photoNodeUrl: '',
  birthDate: '',
  address: '420 University Boulevard, Zurich 8006, Switzerland',
  email: 'elena.rostova@eth-research.org',
  phone: '+41 44 555 0194',
  sintaId: '6142890',
  scopusId: '57204198201',
  wosId: 'AAX-4910-2021',
  googleScholarId: 'eRostova92',
  jobTitle: 'Senior Research Fellow & Lecturer',
  affiliation: 'Institute for Computational Learning Systems',
  uniqueAppId: 'DEMO-PROFILE',
  socialMedia: 'https://orcid.org/0000-0002-1825-0097',
};

export const DEMO_CV_EDUCATION: EducationEntry[] = [
  {
    id: 'demo-edu-1',
    level: 'Doctoral (Ph.D.)',
    institution: 'Swiss Federal Institute of Technology (ETH Zurich)',
    major: 'Computational Cognitive Science & Applied AI',
    degree: 'Doctor of Philosophy (Ph.D.)',
    startYear: '2018',
    endYear: '2022',
    status: 'Graduated (Summa Cum Laude)',
  },
  {
    id: 'demo-edu-2',
    level: 'Master (M.Sc.)',
    institution: 'University of Amsterdam',
    major: 'Information Systems & Educational Technology',
    degree: 'Master of Science (M.Sc.)',
    startYear: '2016',
    endYear: '2018',
    status: 'Graduated with Distinction',
  },
  {
    id: 'demo-edu-3',
    level: 'Bachelor (B.Sc.)',
    institution: 'Delft University of Technology',
    major: 'Computer Science & Engineering',
    degree: 'Bachelor of Science (B.Sc.)',
    startYear: '2012',
    endYear: '2016',
    status: 'Graduated',
  },
];

export const DEMO_CV_CAREER: CareerEntry[] = [
  {
    id: 'demo-car-1',
    company: 'Institute for Computational Learning Systems',
    position: 'Senior Research Fellow & Lecturer',
    type: 'Full-time Academic',
    startDate: '2023',
    endDate: 'Present',
    location: 'Zurich, Switzerland',
    description:
      'Lead grant-funded research on adaptive evidence synthesis and human-centered AI literacy. Supervise doctoral candidates and teach graduate seminars in quantitative research methods.',
  },
  {
    id: 'demo-car-2',
    company: 'European Digital Pedagogy Lab',
    position: 'Postdoctoral Researcher',
    type: 'Fellowship',
    startDate: '2022',
    endDate: '2023',
    location: 'Amsterdam, Netherlands',
    description:
      'Designed multi-institutional randomized evaluations of scaffolded literature review workflows across 14 partner universities.',
  },
  {
    id: 'demo-car-3',
    company: 'ETH Cognitive Informatics Group',
    position: 'Graduate Teaching & Research Assistant',
    type: 'Academic Appointment',
    startDate: '2018',
    endDate: '2022',
    location: 'Zurich, Switzerland',
    description:
      'Built open-source corpus indexing pipelines and facilitated undergraduate laboratory sections in statistical modeling and experimental design.',
  },
];

export const DEMO_CV_PUBLICATIONS: PublicationItem[] = [
  {
    id: 'demo-pub-1',
    title: 'Scaffolded Evidence Synthesis Workflows for Interdisciplinary Doctoral Researchers',
    authors: ['Elena Rostova', 'Marcus Vance', 'Sora Takahashi'],
    type: 'Journal Article',
    status: PublicationStatus.PUBLISHED,
    publisherName: 'Computers & Education',
    researchDomain: 'Educational Technology',
    affiliation: 'Institute for Computational Learning Systems',
    indexing: 'Scopus Q1',
    quartile: 'Q1',
    doi: '10.1016/j.compedu.2025.104912',
    issn_isbn: '0360-1315',
    volume: '214',
    issue: '3',
    pages: '112-129',
    year: '2025',
    submissionDate: '2024-09-12',
    acceptanceDate: '2025-01-18',
    publicationDate: '2025-03-01',
    manuscriptLink: '',
    abstract: '',
    keywords: ['Evidence Synthesis', 'Doctoral Training', 'AI Literacy'],
    remarks: '',
    isFavorite: true,
    createdAt: '2025-03-01T09:00:00.000Z',
    updatedAt: '2025-03-01T09:00:00.000Z',
  },
  {
    id: 'demo-pub-2',
    title: 'Calibrated Verbatim Grounding in Academic Literature Screening Systems',
    authors: ['Elena Rostova', 'Lukas Meyer'],
    type: 'Conference Proceeding',
    status: PublicationStatus.PUBLISHED,
    publisherName: 'ACM CHI Conference on Human Factors in Computing Systems',
    researchDomain: 'Human-Computer Interaction',
    affiliation: 'ETH Zurich',
    indexing: 'Scopus',
    quartile: 'Core A*',
    doi: '10.1145/3613904.3642198',
    issn_isbn: '',
    volume: '',
    issue: '',
    pages: '1-14',
    year: '2024',
    submissionDate: '2023-09-14',
    acceptanceDate: '2024-01-20',
    publicationDate: '2024-05-11',
    manuscriptLink: '',
    abstract: '',
    keywords: ['PRISMA Screening', 'Verbatim Grounding'],
    remarks: '',
    isFavorite: false,
    createdAt: '2024-05-11T09:00:00.000Z',
    updatedAt: '2024-05-11T09:00:00.000Z',
  },
  {
    id: 'demo-pub-3',
    title: 'Dual-Coding Diagrams and Spaced Retrieval Practice in Graduate STEM Seminars',
    authors: ['Sora Takahashi', 'Elena Rostova'],
    type: 'Journal Article',
    status: PublicationStatus.PUBLISHED,
    publisherName: 'Journal of Learning Analytics',
    researchDomain: 'Learning Sciences',
    affiliation: 'University of Amsterdam',
    indexing: 'Web of Science',
    quartile: 'Q1',
    doi: '10.18608/jla.2023.7941',
    issn_isbn: '1929-7750',
    volume: '10',
    issue: '2',
    pages: '45-64',
    year: '2023',
    submissionDate: '2022-11-03',
    acceptanceDate: '2023-04-02',
    publicationDate: '2023-07-15',
    manuscriptLink: '',
    abstract: '',
    keywords: ['Dual Coding', 'Spaced Retrieval'],
    remarks: '',
    isFavorite: false,
    createdAt: '2023-07-15T09:00:00.000Z',
    updatedAt: '2023-07-15T09:00:00.000Z',
  },
];

export const DEMO_CV_ACTIVITIES: ActivityItem[] = [
  {
    id: 'demo-act-1',
    type: ActivityType.CONFERENCE,
    eventName: 'International Symposium on AI in Higher Education',
    organizer: 'European Learning Consortium',
    location: 'Vienna, Austria',
    level: ActivityLevel.INTERNATIONAL,
    startDate: '2025-06-18',
    endDate: '2025-06-20',
    role: ActivityRole.SPEAKER,
    description: 'Delivered invited keynote on reproducible literature synthesis and open research toolchains.',
    notes: '',
    certificateNumber: 'ELC-2025-088',
    credit: '12 SKP',
    link: '',
    isFavorite: true,
    vaultJsonId: '',
    storageNodeUrl: '',
    createdAt: '2025-06-20T09:00:00.000Z',
    updatedAt: '2025-06-20T09:00:00.000Z',
  },
  {
    id: 'demo-act-2',
    type: ActivityType.WORKSHOP,
    eventName: 'Horizon Europe Grant Writing & Research Impact Intensive',
    organizer: 'Swiss National Science Foundation',
    location: 'Bern, Switzerland',
    level: ActivityLevel.NATIONAL,
    startDate: '2024-10-08',
    endDate: '2024-10-09',
    role: ActivityRole.PARTICIPANT,
    description: 'Completed advanced consortium budgeting, ethical compliance, and open-science dissemination modules.',
    notes: '',
    certificateNumber: 'SNSF-2024-419',
    credit: '',
    link: '',
    isFavorite: false,
    vaultJsonId: '',
    storageNodeUrl: '',
    createdAt: '2024-10-09T09:00:00.000Z',
    updatedAt: '2024-10-09T09:00:00.000Z',
  },
  {
    id: 'demo-act-3',
    type: ActivityType.AWARDEE_SCHOLARSHIP,
    eventName: 'Early Career Research Excellence Award',
    organizer: 'Alpine Informatics Society',
    location: 'Zurich, Switzerland',
    level: ActivityLevel.INTERNATIONAL,
    startDate: '2023-11-15',
    endDate: '2023-11-15',
    role: ActivityRole.AWARDEE,
    description: 'Recognized for pioneering verifiable citation extraction workflows in computational pedagogy.',
    notes: '',
    certificateNumber: 'AIS-2023-012',
    credit: '',
    link: '',
    isFavorite: false,
    vaultJsonId: '',
    storageNodeUrl: '',
    createdAt: '2023-11-15T09:00:00.000Z',
    updatedAt: '2023-11-15T09:00:00.000Z',
  },
];

export const DEMO_CV_SOURCE_DATA: CVSourceData = {
  profile: DEMO_CV_PROFILE,
  resolvedPhotoUrl: DEMO_PHOTO_DATA_URL,
  education: DEMO_CV_EDUCATION,
  career: DEMO_CV_CAREER,
  publications: DEMO_CV_PUBLICATIONS,
  activities: DEMO_CV_ACTIVITIES,
};

export const DEMO_CV_PRIMARY: CVDocument = {
  id: 'demo-cv-1',
  title: 'Academic Tenure & Grant Application CV 2026',
  template: CVTemplateType.MODERN,
  fontStyle: 'modern-sans',
  colorTheme: 'slate-navy',
  fileId: '',
  storageNodeUrl: '',
  selectedEducationIds: DEMO_CV_EDUCATION.map((e) => e.id),
  selectedCareerIds: DEMO_CV_CAREER.map((c) => c.id),
  selectedPublicationIds: DEMO_CV_PUBLICATIONS.map((p) => p.id),
  selectedActivityIds: DEMO_CV_ACTIVITIES.map((a) => a.id),
  includePhoto: true,
  aiSummary:
    'Senior Research Fellow and Lecturer specializing in computational learning systems, reproducible evidence synthesis, and human-centered AI literacy. Over seven years of interdisciplinary research leadership across Swiss and Dutch universities, with peer-reviewed outputs in Q1 journals and international symposium keynotes.',
  createdAt: '2026-01-14T08:30:00.000Z',
  updatedAt: '2026-02-20T14:15:00.000Z',
};

export const DEMO_CV_LIST: CVDocument[] = [
  DEMO_CV_PRIMARY,
  {
    id: 'demo-cv-2',
    title: 'Journal Editorial Board & Peer-Review Dossier',
    template: CVTemplateType.ACADEMIC,
    fontStyle: 'modern-sans',
    colorTheme: 'academic-charcoal',
    fileId: '',
    storageNodeUrl: '',
    selectedEducationIds: ['demo-edu-1', 'demo-edu-2'],
    selectedCareerIds: ['demo-car-1', 'demo-car-2'],
    selectedPublicationIds: DEMO_CV_PUBLICATIONS.map((p) => p.id),
    selectedActivityIds: ['demo-act-1', 'demo-act-3'],
    includePhoto: false,
    aiSummary:
      'Computational learning scientist focused on transparent systematic reviews, verbatim provenance, and instructional analytics across higher education.',
    createdAt: '2025-11-05T10:00:00.000Z',
    updatedAt: '2026-01-28T11:45:00.000Z',
  },
  {
    id: 'demo-cv-3',
    title: 'Institutional Accreditation & Ministry Portfolio',
    template: CVTemplateType.PROFESSIONAL,
    fontStyle: 'classic-serif',
    colorTheme: 'xeenaps-ocean',
    fileId: '',
    storageNodeUrl: '',
    selectedEducationIds: DEMO_CV_EDUCATION.map((e) => e.id),
    selectedCareerIds: DEMO_CV_CAREER.map((c) => c.id),
    selectedPublicationIds: ['demo-pub-1', 'demo-pub-2'],
    selectedActivityIds: DEMO_CV_ACTIVITIES.map((a) => a.id),
    includePhoto: true,
    aiSummary:
      'Formal academic dossier structured for institutional accreditation, national science foundation reviews, and university faculty evaluation.',
    createdAt: '2025-09-19T09:15:00.000Z',
    updatedAt: '2025-12-12T16:20:00.000Z',
  },
];
