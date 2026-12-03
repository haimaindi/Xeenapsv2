import {
  FileFormat,
  LibraryItem,
  ResearchVaultItem,
  TracerFinanceItem,
  TracerLog,
  TracerProject,
  TracerReference,
  TracerStatus,
  TracerTodo,
  VerbatimEvidenceQuote,
} from '@logic/types';

export const DEMO_RESEARCH_PRIMARY_ID = 'demo-res-1';
export const DEMO_RESEARCH_PRIMARY_REF_ID = 'demo-res-ref-1';

export const isDemoResearchId = (id?: string | null): boolean =>
  Boolean(id && id.startsWith('demo-res-'));

const isoOffsetDays = (offsetDays: number): string => {
  const dt = new Date();
  dt.setDate(dt.getDate() + offsetDays);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

const isoTimestampDaysAgo = (daysAgo: number): string => {
  const dt = new Date(Date.now() - daysAgo * 86400000);
  return dt.toISOString();
};

export const DEMO_RESEARCH_VAULT_ITEMS: ResearchVaultItem[] = [
  {
    id: 'demo-res-vault-1',
    type: 'FILE',
    label: 'IRB-Ethics-Approval-Protocol-v2.pdf',
    mimeType: 'application/pdf',
    sizeBytes: 428190,
    url: 'https://osf.io/example-irb-protocol.pdf',
    createdAt: isoTimestampDaysAgo(14),
  },
  {
    id: 'demo-res-vault-2',
    type: 'LINK',
    label: 'OSF Preregistration Repository',
    url: 'https://osf.io/registries',
    createdAt: isoTimestampDaysAgo(10),
  },
];

export const DEMO_RESEARCH_PRIMARY: TracerProject = {
  id: DEMO_RESEARCH_PRIMARY_ID,
  label: 'THESIS-2026',
  title:
    'Cognitive Load and Digital Reading Comprehension in Mixed-Mode Academic Workflows',
  authors: ['Dr. Nadia Pratama', 'Arief Santoso, M.Sc.'],
  startDate: isoOffsetDays(-24),
  estEndDate: isoOffsetDays(75),
  progress: 65,
  status: TracerStatus.IN_PROGRESS,
  category: 'Dissertation',
  topic: 'Educational Psychology & HCI',
  problemStatement:
    'Graduate researchers increasingly read across fragmented PDF viewers, reference managers, and AI summarizers, leading to split-attention effects and loss of verbatim evidentiary traceability.',
  researchGap:
    'Existing empirical syntheses focus on isolated desktop PDF comprehension and overlook hybrid multi-device workflows that combine instant note-taking with verified quote anchoring.',
  researchQuestion:
    'How does structured verbatim evidence linking reduce extraneous cognitive load during doctoral literature synthesis?',
  methodology:
    'Sequential explanatory mixed-methods study combining NASA-TLX workload scoring across 64 doctoral candidates with think-aloud synthesis protocol coding.',
  population: 'Doctoral researchers across STEM and Social Sciences (n = 64).',
  keywords: [
    'Cognitive Load',
    'Information Overload',
    'Verbatim Grounding',
    'Academic Synthesis',
  ],
  linkedPublicationIds: [],
  externalPublications: [
    {
      id: 'demo-res-extpub-1',
      title:
        'Protocol Preprint: Split-Attention Mitigation in Verbatim Literature Synthesis',
      url: 'https://osf.io/preprints',
      type: 'Preprint',
      year: '2026',
      note: 'Stage 1 Registered Protocol on OSF',
      createdAt: isoTimestampDaysAgo(12),
    },
  ],
  vault_items: DEMO_RESEARCH_VAULT_ITEMS,
  createdAt: isoTimestampDaysAgo(24),
  updatedAt: isoTimestampDaysAgo(1),
};

export const DEMO_RESEARCH_PROJECTS: TracerProject[] = [
  DEMO_RESEARCH_PRIMARY,
  {
    id: 'demo-res-2',
    label: 'HIBAH-02',
    title:
      'Open-Access Multilingual Citation Patterns in Southeast Asian Biomedical Journals',
    authors: ['Dr. Nadia Pratama', 'Siti Rahmawati, Ph.D.'],
    startDate: isoOffsetDays(-60),
    estEndDate: isoOffsetDays(18),
    progress: 85,
    status: TracerStatus.IN_PROGRESS,
    category: 'Grant Research',
    topic: 'Scientometrics',
    problemStatement: 'Tracking bilingual citation equity in OpenAlex metadata.',
    researchGap: 'Under-indexing of non-English empirical trials.',
    researchQuestion: 'How do citation half-lives differ by language?',
    methodology: 'Bibliometric cohort analysis (2018-2025).',
    population: '1,420 peer-reviewed regional biomedical papers.',
    keywords: ['Scientometrics', 'OpenAlex', 'Bilingual Citation'],
    linkedPublicationIds: [],
    externalPublications: [],
    vault_items: [],
    createdAt: isoTimestampDaysAgo(60),
    updatedAt: isoTimestampDaysAgo(4),
  },
  {
    id: 'demo-res-3',
    label: 'PILOT-LAB',
    title:
      'Ergonomic Mobile Annotation Gestures for Touchscreen PDF Verification',
    authors: ['Arief Santoso, M.Sc.'],
    startDate: isoOffsetDays(-90),
    estEndDate: isoOffsetDays(-10),
    progress: 100,
    status: TracerStatus.COMPLETED,
    category: 'Lab Experiment',
    topic: 'Mobile UX',
    problemStatement: 'Zoom precision fatigue on mobile scholarly readers.',
    researchGap: 'Lack of standardized pinch-and-fit benchmark metrics.',
    researchQuestion: 'Does compact vertical zoom reduce mis-taps?',
    methodology: 'Within-subject Fitts law evaluation.',
    population: '28 tablet and mobile reader participants.',
    keywords: ['Touch Ergonomics', 'PDF Reader'],
    linkedPublicationIds: [],
    externalPublications: [],
    vault_items: [],
    createdAt: isoTimestampDaysAgo(90),
    updatedAt: isoTimestampDaysAgo(10),
  },
];

export const DEMO_RESEARCH_TODOS: TracerTodo[] = [
  {
    id: 'demo-todo-1',
    projectId: DEMO_RESEARCH_PRIMARY_ID,
    title: 'Finalize IRB Ethics Amendment v2',
    description: 'Confirm consent phrasing for screen-recording sessions.',
    startDate: isoOffsetDays(-5),
    deadline: isoOffsetDays(-2),
    linkLabel: 'IRB Portal',
    linkUrl: 'https://osf.io',
    isDone: true,
    completedDate: isoOffsetDays(-2),
    completionRemarks: 'Approved with minor wording update.',
    createdAt: isoTimestampDaysAgo(14),
    updatedAt: isoTimestampDaysAgo(2),
  },
  {
    id: 'demo-todo-2',
    projectId: DEMO_RESEARCH_PRIMARY_ID,
    title: 'Calibrate NASA-TLX Post-Task Survey',
    description: 'Validate Indonesian & English bilingual item weights before Cohort A.',
    startDate: isoOffsetDays(-2),
    deadline: isoOffsetDays(1),
    linkLabel: 'Survey Draft',
    linkUrl: 'https://forms.google.com',
    isDone: false,
    completedDate: '',
    completionRemarks: '',
    createdAt: isoTimestampDaysAgo(7),
    updatedAt: isoTimestampDaysAgo(1),
  },
  {
    id: 'demo-todo-3',
    projectId: DEMO_RESEARCH_PRIMARY_ID,
    title: 'Extract Verbatim Coding Benchmarks (Graf & Antoni, 2022)',
    description: 'Pin cognitive load operational definitions for Discussion Section 4.2.',
    startDate: isoOffsetDays(-1),
    deadline: isoOffsetDays(4),
    linkLabel: '',
    linkUrl: '',
    isDone: false,
    completedDate: '',
    completionRemarks: '',
    createdAt: isoTimestampDaysAgo(4),
    updatedAt: isoTimestampDaysAgo(1),
  },
  {
    id: 'demo-todo-4',
    projectId: DEMO_RESEARCH_PRIMARY_ID,
    title: 'Submit Statistical Analysis Pre-Check to Co-Investigator',
    description: 'Send mixed-effects model specification prior to data lock.',
    startDate: isoOffsetDays(-7),
    deadline: isoOffsetDays(-1),
    linkLabel: '',
    linkUrl: '',
    isDone: false,
    completedDate: '',
    completionRemarks: '',
    createdAt: isoTimestampDaysAgo(9),
    updatedAt: isoTimestampDaysAgo(2),
  },
];

export const DEMO_RESEARCH_NOTES: TracerLog[] = [
  {
    id: 'demo-note-1',
    projectId: DEMO_RESEARCH_PRIMARY_ID,
    date: isoTimestampDaysAgo(2),
    title: 'Pilot Session #04 — Split-Attention Observation',
    logJsonId: '',
    storageNodeUrl: '',
    description:
      '<p><strong>Key observation:</strong> Participants who verified verbatim page anchors inline showed significantly fewer context switches back to raw PDF tabs.</p><ul><li>Mean verification latency dropped from 42s to 11s.</li><li>Requires explicit follow-up probe during semi-structured interviews.</li></ul>',
    vault_items: [
      {
        id: 'demo-note-att-1',
        type: 'LINK',
        label: 'Session #04 Coding Matrix',
        url: 'https://osf.io/example-coding-matrix',
        createdAt: isoTimestampDaysAgo(2),
      },
    ],
    createdAt: isoTimestampDaysAgo(2),
    updatedAt: isoTimestampDaysAgo(2),
  },
  {
    id: 'demo-note-2',
    projectId: DEMO_RESEARCH_PRIMARY_ID,
    date: isoTimestampDaysAgo(6),
    title: 'Inclusion Criteria Decision Log',
    logJsonId: '',
    storageNodeUrl: '',
    description:
      '<p>Agreed with supervisory committee to require at least <em>three active manuscript projects</em> per doctoral participant to capture realistic synthesis workload.</p>',
    vault_items: [],
    createdAt: isoTimestampDaysAgo(6),
    updatedAt: isoTimestampDaysAgo(6),
  },
];

export const DEMO_RESEARCH_LIBRARY_ITEMS: LibraryItem[] = [
  {
    id: 'demo-res-lib-1',
    title:
      'Drowning in the flood of information: a meta-analysis on the relation between information overload, behaviour, experience, and health',
    type: 'Journal Article' as any,
    category: 'Empirical Meta-Analysis',
    topic: 'Information Overload & Cognitive Load',
    subTopic: 'Working Memory Constraints',
    authors: ['Benedikt Graf', 'Conny H. Antoni'],
    publisher: 'Work & Stress',
    year: '2022',
    fullDate: '2022-04-12',
    pubInfo: { journal: 'Work & Stress', vol: '37', issue: '2', pages: '148-174' },
    identifiers: { doi: '10.1080/02678373.2022.2121011' },
    source: 'FILE' as any,
    format: FileFormat.PDF,
    url: 'https://doi.org/10.1080/02678373.2022.2121011',
    tags: { keywords: ['Information Overload', 'Cognitive Load', 'Meta-Analysis'], labels: [] },
    abstract:
      'A quantitative meta-analysis examining how chronic information overload impairs working memory capacity, decision accuracy, and researcher well-being across knowledge-intensive tasks.',
    extractedJsonId: 'demo-extracted-1',
    _detailHydrated: true,
    createdAt: isoTimestampDaysAgo(20),
    updatedAt: isoTimestampDaysAgo(20),
  },
  {
    id: 'demo-res-lib-2',
    title:
      'Cognitive Load Theory and Instructional Design for Evidence Synthesis',
    type: 'Journal Article' as any,
    category: 'Conceptual Framework',
    topic: 'Cognitive Psychology',
    subTopic: 'Extraneous Load Reduction',
    authors: ['John Sweller', 'Paul Ayres', 'Slava Kalyuga'],
    publisher: 'Educational Psychology Review',
    year: '2020',
    fullDate: '2020-09-01',
    pubInfo: { journal: 'Educational Psychology Review', vol: '32', pages: '1-24' },
    identifiers: { doi: '10.1007/s10648-020-09530-x' },
    source: 'FILE' as any,
    format: FileFormat.PDF,
    url: 'https://doi.org/10.1007/s10648-020-09530-x',
    tags: { keywords: ['Cognitive Load Theory', 'Split Attention'], labels: [] },
    abstract:
      'Demonstrates how physically integrating evidence excerpts with synthesis workspace cues removes split-attention extraneous cognitive load.',
    extractedJsonId: 'demo-extracted-2',
    _detailHydrated: true,
    createdAt: isoTimestampDaysAgo(18),
    updatedAt: isoTimestampDaysAgo(18),
  },
];

export const DEMO_RESEARCH_REFERENCES: TracerReference[] = [
  {
    id: DEMO_RESEARCH_PRIMARY_REF_ID,
    projectId: DEMO_RESEARCH_PRIMARY_ID,
    collectionId: 'demo-res-lib-1',
    contentJsonId: '',
    storageNodeUrl: '',
    note: 'Core meta-analytic definition linking information presentation density to working-memory capacity limits. Supports our Problem Justification and Discussion Section 4.1.',
    quotes: [
      {
        id: 'demo-quote-1',
        originalText:
          'Information load represents a more specific form of cognitive load based on information presentation. Cognitive load can be understood as the effort required to process information based on a temporary conscious processing of information in working memory, the duration and capacity of which is limited (Kalyuga, 2011; Schnotz & Kurschner, 2007).',
        enhancedText:
          'Beban informasi merupakan bentuk lebih spesifik dari beban kognitif yang didasarkan pada presentasi informasi, sedangkan beban kognitif didefinisikan sebagai upaya pemrosesan sadar sementara dalam memori kerja yang kapasitasnya terbatas (Kalyuga, 2011; Schnotz & Kurschner, 2007).',
        lang: 'Indonesian',
        paraphraseStyle: 'academic_formal',
        paraphraseProvider: 'groq',
        pageNumber: 3,
        verified: true,
        sourceQuery: 'cognitive load definition working memory information presentation',
        createdAt: isoTimestampDaysAgo(5),
      },
      {
        id: 'demo-quote-2',
        originalText:
          'According to cognitive load theory information can no longer be processed above a certain amount or difficulty, because of this limitation (Atkinson & Shiffrin, 1968; Miller, 1956).',
        enhancedText: '',
        lang: 'English',
        pageNumber: 3,
        verified: true,
        sourceQuery: 'information overload detrimental working memory limit',
        createdAt: isoTimestampDaysAgo(3),
      },
    ],
    createdAt: isoTimestampDaysAgo(16),
    updatedAt: isoTimestampDaysAgo(2),
  },
  {
    id: 'demo-res-ref-2',
    projectId: DEMO_RESEARCH_PRIMARY_ID,
    collectionId: 'demo-res-lib-2',
    contentJsonId: '',
    storageNodeUrl: '',
    note: 'Establishes the split-attention effect mechanism when readers cross-check PDFs against external synthesis tables.',
    quotes: [
      {
        id: 'demo-quote-3',
        originalText:
          'Split-attention occurs when learners must mentally integrate multiple disparate sources of information separated in space or time, unnecessarily consuming limited working memory resources.',
        enhancedText:
          'Efek perhatian terpecah muncul ketika pembaca harus mengintegrasikan berbagai sumber informasi secara mental yang terpisah oleh ruang atau waktu, sehingga menguras kapasitas memori kerja secara tidak perlu.',
        lang: 'Indonesian',
        paraphraseStyle: 'academic_concise',
        paraphraseProvider: 'openrouter',
        pageNumber: 7,
        verified: true,
        sourceQuery: 'split-attention disparate sources working memory',
        createdAt: isoTimestampDaysAgo(4),
      },
    ],
    createdAt: isoTimestampDaysAgo(15),
    updatedAt: isoTimestampDaysAgo(3),
  },
];

export const DEMO_VERBATIM_FINDER_RESULTS: VerbatimEvidenceQuote[] = [
  {
    id: 'demo-cand-1',
    quote:
      'High information overload is consistently associated with elevated cognitive fatigue, diminished decision quality, and higher error rates across prolonged knowledge work (Graf & Antoni, 2022).',
    pageNumber: 12,
    relevanceReason:
      'Directly links excessive information overload to cognitive fatigue and error rates in sustained synthesis.',
    verified: true,
    sourceQuery: 'information overload detrimental effects',
  },
  {
    id: 'demo-cand-2',
    quote:
      'Structured retrieval cues and condensed visual anchors buffer workers against overload even when underlying document complexity remains high.',
    pageNumber: 15,
    relevanceReason:
      'Supports our hypothesis that pinned verbatim page anchors mitigate extraneous load.',
    verified: true,
    sourceQuery: 'information overload detrimental effects',
  },
];

export const DEMO_RESEARCH_FINANCE_ITEMS: TracerFinanceItem[] = [
  {
    id: 'demo-fin-1',
    projectId: DEMO_RESEARCH_PRIMARY_ID,
    date: isoOffsetDays(-18),
    currency: 'IDR',
    category: 'Grant',
    exchangeRate: null,
    reportingCurrency: '',
    credit: 25000000,
    debit: 0,
    balance: 25000000,
    description: 'Doctoral Research Hibah Tranche 1 Disbursement',
    attachmentsJsonId: '',
    storageNodeUrl: '',
    attachments: [],
    createdAt: isoTimestampDaysAgo(18),
    updatedAt: isoTimestampDaysAgo(18),
  },
  {
    id: 'demo-fin-2',
    projectId: DEMO_RESEARCH_PRIMARY_ID,
    date: isoOffsetDays(-11),
    currency: 'IDR',
    category: 'Fieldwork',
    exchangeRate: null,
    reportingCurrency: '',
    credit: 0,
    debit: 1450000,
    balance: 23550000,
    description: 'Cohort A Participant Compensation & Consent Printing',
    attachmentsJsonId: '',
    storageNodeUrl: '',
    attachments: [
      {
        id: 'demo-fin-att-1',
        type: 'LINK',
        label: 'Reimbursement Voucher #A-04',
        url: 'https://osf.io/example-voucher',
        createdAt: isoTimestampDaysAgo(11),
      },
    ],
    createdAt: isoTimestampDaysAgo(11),
    updatedAt: isoTimestampDaysAgo(11),
  },
  {
    id: 'demo-fin-3',
    projectId: DEMO_RESEARCH_PRIMARY_ID,
    date: isoOffsetDays(-3),
    currency: 'IDR',
    category: 'Software',
    exchangeRate: 18350,
    reportingCurrency: 'USD',
    credit: 0,
    debit: 1835000,
    balance: 21715000,
    description: 'Statistical Software License & Cloud Transcription (Paid in USD)',
    attachmentsJsonId: '',
    storageNodeUrl: '',
    attachments: [],
    createdAt: isoTimestampDaysAgo(3),
    updatedAt: isoTimestampDaysAgo(3),
  },
  {
    id: 'demo-fin-4',
    projectId: DEMO_RESEARCH_PRIMARY_ID,
    date: isoOffsetDays(-2),
    currency: 'USD',
    category: 'APC / Publication',
    exchangeRate: null,
    reportingCurrency: '',
    credit: 500,
    debit: 0,
    balance: 500,
    description: 'Open-Access Publication Travel & Fee Stipend (USD Account)',
    attachmentsJsonId: '',
    storageNodeUrl: '',
    attachments: [],
    createdAt: isoTimestampDaysAgo(2),
    updatedAt: isoTimestampDaysAgo(2),
  },
];
