import {
  LibraryItem,
  LibraryStudyCard,
  ReviewProject,
  ReviewScreeningItem,
  ReviewThemeGroup,
} from '@logic/types';
import { DEMO_LIBRARY_ITEMS } from '@modules/library/useLibraryTourDemo';

export const DEMO_REVIEW_IDS = ['demo-rev-1', 'demo-rev-2', 'demo-rev-3'];

export const isDemoReviewId = (id?: string | null): boolean =>
  Boolean(id && DEMO_REVIEW_IDS.includes(id));

export const DEMO_REVIEW_PROJECT: ReviewProject = {
  id: 'demo-rev-1',
  title: 'Adaptive AI Feedback & Clinical Reasoning in Health Professions Education',
  label: 'Systematic',
  reviewType: 'Systematic',
  centralQuestion:
    'How does structured formative AI feedback impact diagnostic accuracy, metacognitive calibration, and clinical reasoning retention among undergraduate medical and nursing cohorts?',
  topic: 'Clinical Simulation & Health Professions Education',
  inclusionCriteria:
    'Empirical RCTs, quasi-experimental studies, and mixed-methods cohort evaluations (2022–2026) measuring diagnostic reasoning or OSCE performance.',
  exclusionCriteria:
    'Opinion editorials, non-empirical commentaries, secondary reviews, or studies lacking measurable learner outcomes.',
  includeKeywords: ['diagnostic accuracy', 'formative feedback', 'RCT', 'clinical reasoning'],
  excludeKeywords: ['editorial', 'commentary'],
  citationStyle: 'APA 7th Edition',
  status: 'Synthesizing',
  isFavorite: true,
  createdAt: '2026-08-14T08:00:00.000Z',
  updatedAt: '2026-11-28T10:15:00.000Z',
};

export const DEMO_REVIEW_LIST: ReviewProject[] = [
  DEMO_REVIEW_PROJECT,
  {
    id: 'demo-rev-2',
    title: 'Retrieval-Augmented Architectures for Evidence-Grounded Academic Writing',
    label: 'Scoping',
    reviewType: 'Scoping',
    centralQuestion:
      'What provenance verification mechanisms reduce citation hallucination across biomedical and social science research workflows?',
    topic: 'Scholarly Verification & Provenance',
    inclusionCriteria: 'Peer-reviewed systems papers and benchmark evaluations since 2023.',
    exclusionCriteria: 'Unverified preprints without reproducible evaluation metrics.',
    includeKeywords: ['provenance', 'verbatim', 'verification'],
    excludeKeywords: ['opinion'],
    citationStyle: 'Vancouver',
    status: 'Extracting',
    isFavorite: false,
    createdAt: '2026-09-04T09:30:00.000Z',
    updatedAt: '2026-11-22T16:40:00.000Z',
  },
  {
    id: 'demo-rev-3',
    title: 'Dual-Coding Diagrams & Conceptual Transfer in STEM Problem-Based Curricula',
    label: 'Narrative',
    reviewType: 'Narrative',
    centralQuestion:
      'Which visual-verbal scaffolding patterns accelerate conceptual transfer during case-based STEM seminars?',
    topic: 'Cognitive Load & Instructional Design',
    inclusionCriteria: 'Classroom and lab interventions evaluating visual diagrams paired with worked examples.',
    exclusionCriteria: 'Purely theoretical essays without learner assessment.',
    includeKeywords: ['dual coding', 'conceptual transfer'],
    excludeKeywords: ['abstract-only'],
    citationStyle: 'Chicago Manual of Style 17th Edition',
    status: 'Screening',
    isFavorite: false,
    createdAt: '2026-10-12T11:20:00.000Z',
    updatedAt: '2026-11-18T14:05:00.000Z',
  },
];

export const DEMO_REVIEW_ITEMS: ReviewScreeningItem[] = [
  {
    id: 'demo-rev-item-1',
    projectId: 'demo-rev-1',
    libraryItemId: 'demo-lib-1',
    sourceOrigin: 'library',
    pdfEligibility: 'upload_pdf',
    title:
      'Structured Formative Feedback in Objective Structured Clinical Examinations: A Multi-Center Randomized Trial',
    authors: ['Hidayat, R.', 'Chen, L.', 'Santoso, B.'],
    year: '2025',
    journalName: 'Medical Education Quarterly',
    doi: '10.1097/meq.2025.0148',
    abstract:
      'A multi-center RCT (n = 312) evaluated immediate rubric-aligned formative feedback on diagnostic accuracy and clinical reasoning during simulation stations. Intervention cohorts demonstrated a +14.6% transfer gain at 6-week OSCE follow-up.',
    keywords: ['diagnostic accuracy', 'formative feedback', 'RCT', 'clinical reasoning'],
    screeningStatus: 'Include',
    exclusionReason: '',
    isDuplicate: false,
    duplicateOfId: '',
    reviewerNotes: 'Strong multi-center RCT with 6-week delayed retention measure.',
    themeId: 'demo-theme-1',
    customTags: [],
    createdAt: '2026-08-15T09:00:00.000Z',
    updatedAt: '2026-11-26T08:00:00.000Z',
  },
  {
    id: 'demo-rev-item-2',
    projectId: 'demo-rev-1',
    libraryItemId: 'demo-lib-2',
    sourceOrigin: 'library',
    pdfEligibility: 'gdrive_pdf',
    title:
      'Metacognitive Calibration Prompts During AI-Assisted Differential Diagnosis Among Clerkship Students',
    authors: ['Patel, S.', 'Wijaya, A.'],
    year: '2025',
    journalName: 'BMC Medical Education',
    doi: '10.1186/s12909-025-0412',
    abstract:
      'Quasi-experimental crossover study (n = 148) comparing confidence-weighted formative feedback against delayed supervisor debriefs. Learners receiving calibration prompts lowered premature diagnostic closure by 28%.',
    keywords: ['formative feedback', 'clinical reasoning', 'calibration'],
    screeningStatus: 'Include',
    exclusionReason: '',
    isDuplicate: false,
    duplicateOfId: '',
    reviewerNotes: 'Key evidence for metacognitive calibration mechanism.',
    themeId: 'demo-theme-2',
    customTags: [],
    createdAt: '2026-08-16T09:00:00.000Z',
    updatedAt: '2026-11-26T08:30:00.000Z',
  },
  {
    id: 'demo-rev-item-3',
    projectId: 'demo-rev-1',
    libraryItemId: '',
    sourceOrigin: 'import_ris',
    pdfEligibility: 'abstract_only',
    title:
      'Longitudinal Retention of Triage Reasoning After Scaffolded Virtual Patient Simulation',
    authors: ['Nugroho, D.', 'Kowalski, M.'],
    year: '2024',
    journalName: 'Nurse Education Today',
    doi: '10.1016/j.nedt.2024.10621',
    abstract:
      'Pre-post nursing cohort (n = 96) testing iterative formative feedback across acute-care triage cases. Improved diagnostic accuracy persisted across 4-month follow-up assessments.',
    keywords: ['diagnostic accuracy', 'clinical reasoning'],
    screeningStatus: 'Include',
    exclusionReason: '',
    isDuplicate: false,
    duplicateOfId: '',
    reviewerNotes: 'Need to attach full-text PDF if acquired from institutional repo.',
    themeId: 'demo-theme-1',
    customTags: [],
    createdAt: '2026-08-17T09:00:00.000Z',
    updatedAt: '2026-11-26T09:00:00.000Z',
  },
  {
    id: 'demo-rev-item-4',
    projectId: 'demo-rev-1',
    libraryItemId: '',
    sourceOrigin: 'import_bib',
    pdfEligibility: 'abstract_only',
    title:
      'Short-Term Cognitive Overload in Unscaffolded Automated Tutoring Sessions',
    authors: ['Morales, J.'],
    year: '2024',
    journalName: 'Advances in Health Sciences Education',
    doi: '10.1007/s10459-024-1031',
    abstract:
      'Mixed-methods pilot (n = 54) inspecting cognitive strain when feedback timing overlaps active hypothesis generation.',
    keywords: ['formative feedback'],
    screeningStatus: 'Maybe',
    exclusionReason: '',
    isDuplicate: false,
    duplicateOfId: '',
    reviewerNotes: 'Check full methods section before final inclusion vote.',
    themeId: '',
    customTags: [],
    createdAt: '2026-08-18T09:00:00.000Z',
    updatedAt: '2026-11-26T09:15:00.000Z',
  },
  {
    id: 'demo-rev-item-5',
    projectId: 'demo-rev-1',
    libraryItemId: '',
    sourceOrigin: 'import_csv',
    pdfEligibility: 'abstract_only',
    title:
      'Reflections on Generative Tools in Medical Curricula: Invited Editorial Commentary',
    authors: ['Okafor, C.'],
    year: '2023',
    journalName: 'Academic Medicine',
    doi: '10.1097/acm.2023.0089',
    abstract:
      'Editorial perspective discussing policy considerations without empirical learner outcome measurements.',
    keywords: ['editorial', 'commentary'],
    screeningStatus: 'Exclude',
    exclusionReason: 'Non-Empirical / Editorial',
    isDuplicate: false,
    duplicateOfId: '',
    reviewerNotes: '',
    themeId: '',
    customTags: [],
    createdAt: '2026-08-19T09:00:00.000Z',
    updatedAt: '2026-11-26T09:30:00.000Z',
  },
];

export const DEMO_REVIEW_CARDS: LibraryStudyCard[] = [
  {
    id: 'demo-card-1',
    libraryItemId: 'demo-lib-1',
    reviewItemId: '',
    coverageType: 'full_text',
    confidenceLevel: 'high',
    extractionStatus: 'done',
    extractionError: '',
    manualLocked: true,
    researchQuestion:
      'Does structured rubric-aligned formative feedback improve delayed OSCE diagnostic accuracy compared with standard summative scoring?',
    studyDesign: 'Multi-center Randomized Controlled Trial',
    methodology: 'ANCOVA comparing baseline and 6-week follow-up OSCE diagnostic scores',
    sampleScope: 'n = 312 final-year medical students across 3 teaching hospitals',
    contextCountry: 'Indonesia & Singapore',
    variablesOrIntervention: 'Immediate structured formative rubric feedback vs. score-only debrief',
    keyFindings: [
      'Intervention students scored +14.6% higher on delayed diagnostic transfer stations (p < 0.001).',
      'Diagnostic error reduction was strongest for atypical symptom presentations.',
    ],
    limitations: ['Single 6-week follow-up horizon without clinical clerkship tracking.'],
    futureResearch: 'Assess multi-semester diagnostic retention during clinical rotations.',
    qualityAppraisal: 'Low risk of bias; blinded OSCE raters with kappa = 0.86.',
    evidenceQuotes: [
      {
        quote:
          'Learners receiving rubric-anchored formative prompts improved delayed diagnostic accuracy by 14.6 percentage points.',
        pageNumber: 7,
        verified: true,
      },
    ],
    compactSummary:
      'Hidayat et al. (2025) RCT (n=312): structured formative feedback boosted delayed OSCE accuracy by +14.6%.',
    aiProvider: 'gemini',
    aiModel: '',
    extractedAt: '2026-11-27T09:00:00.000Z',
    createdAt: '2026-11-27T09:00:00.000Z',
    updatedAt: '2026-11-27T09:00:00.000Z',
  },
  {
    id: 'demo-card-2',
    libraryItemId: 'demo-lib-2',
    reviewItemId: '',
    coverageType: 'full_text',
    confidenceLevel: 'high',
    extractionStatus: 'done',
    extractionError: '',
    manualLocked: false,
    researchQuestion:
      'Do metacognitive calibration prompts reduce premature diagnostic closure during clerkship case workups?',
    studyDesign: 'Quasi-Experimental Crossover Study',
    methodology: 'Within-subject crossover ANOVA with confidence-accuracy calibration curves',
    sampleScope: 'n = 148 fourth-year clinical clerkship students',
    contextCountry: 'India',
    variablesOrIntervention: 'Structured metacognitive confidence prompts vs. unguided review',
    keyFindings: [
      'Premature diagnostic closure dropped by 28% during high-ambiguity differential diagnosis cases.',
      'Calibration gap narrowed significantly for overconfident intermediate learners.',
    ],
    limitations: ['Non-randomized clerkship rotation blocks.'],
    futureResearch: 'Test adaptive calibration thresholds tailored to prior learner accuracy.',
    qualityAppraisal: 'Moderate rigor; validated diagnostic rubric applied across blocks.',
    evidenceQuotes: [
      {
        quote:
          'Calibration prompts lowered premature closure events by 28% across ambiguous workups.',
        pageNumber: 4,
        verified: true,
      },
    ],
    compactSummary:
      'Patel & Wijaya (2025) crossover (n=148): calibration prompts reduced premature closure by 28%.',
    aiProvider: 'groq',
    aiModel: '',
    extractedAt: '2026-11-27T09:10:00.000Z',
    createdAt: '2026-11-27T09:10:00.000Z',
    updatedAt: '2026-11-27T09:10:00.000Z',
  },
];

export const DEMO_REVIEW_THEMES: ReviewThemeGroup[] = [
  {
    id: 'demo-theme-1',
    projectId: 'demo-rev-1',
    name: 'Diagnostic Retention & OSCE Transfer',
    description: 'Studies measuring delayed diagnostic performance and triage transfer post-feedback.',
    sortOrder: 0,
    reviewItemIds: ['demo-rev-item-1', 'demo-rev-item-3'],
    consensusPoints: [
      'Immediate rubric-aligned formative feedback consistently outperforms delayed score-only feedback on delayed clinical transfer assessments (Hidayat, 2025; Nugroho, 2024).',
    ],
    contradictionPoints: [
      'Retention intervals vary between 6 weeks (Hidayat, 2025) and 4 months (Nugroho, 2024), leaving long-term clinical ward persistence partially untested.',
    ],
    methodologyGaps: [
      'Few multi-center randomized cohorts combine OSCE rubric scoring with downstream bedside diagnostic audits.',
    ],
    blueprintOutline: [
      {
        heading: '3.1 Delayed Transfer Gains in Structured Simulation',
        bulletPoints: [
          'Contrast multi-center RCT OSCE gains (+14.6%) against pre-post nursing triage trajectories.',
          'Highlight role of atypical symptom presentations in driving effect-size separation.',
        ],
        citedItemIds: ['demo-rev-item-1', 'demo-rev-item-3'],
      },
    ],
    synthesisNarrative:
      'Across included full-text and cohort evaluations, structured formative feedback anchored to explicit diagnostic criteria yields durable gains beyond immediate session completion.',
    citedItemIds: ['demo-rev-item-1', 'demo-rev-item-3'],
    isGenerated: true,
    createdAt: '2026-11-27T10:00:00.000Z',
    updatedAt: '2026-11-27T10:00:00.000Z',
  },
  {
    id: 'demo-theme-2',
    projectId: 'demo-rev-1',
    name: 'Metacognitive Calibration & Closure Guardrails',
    description: 'Feedback timing and confidence calibration interventions curbing premature closure.',
    sortOrder: 1,
    reviewItemIds: ['demo-rev-item-2'],
    consensusPoints: [
      'Explicit calibration prompts help clerkship trainees pause before locking initial hypotheses (Patel & Wijaya, 2025).',
    ],
    contradictionPoints: [],
    methodologyGaps: [
      'Crossover rotation schedules limit isolation of carryover effects beyond single clerkship blocks.',
    ],
    blueprintOutline: [],
    synthesisNarrative: '',
    citedItemIds: ['demo-rev-item-2'],
    isGenerated: false,
    createdAt: '2026-11-27T10:05:00.000Z',
    updatedAt: '2026-11-27T10:05:00.000Z',
  },
];

export const DEMO_REVIEW_LIBRARY_MAP = (() => {
  const map = new Map<string, LibraryItem>();
  DEMO_LIBRARY_ITEMS.forEach((lib) => map.set(lib.id, lib));
  return map;
})();
