import { BrainstormingItem } from '@logic/types';

export const isDemoBrainstormingId = (id?: string | null): boolean =>
  Boolean(id && id.startsWith('demo-bs-'));

export const DEMO_BRAINSTORMING_PRIMARY: BrainstormingItem = {
  id: 'demo-bs-1',
  label: 'AI Feedback Metacognition',
  roughIdea:
    'Investigating how structured formative AI feedback prompts foster metacognitive self-regulation among undergraduate STEM learners without triggering passive over-reliance on automated answers.',
  researchGap:
    'Most prior studies measure immediate assignment scores after AI tutoring, leaving longitudinal calibration of student self-monitoring accuracy and help-seeking transfer underexplored.',
  proposedTitle:
    'Scaffolded AI Formative Feedback and Metacognitive Calibration in Undergraduate STEM Problem-Solving: A Sequential Mixed-Methods Study',
  titleProposals: [
    'Scaffolded AI Formative Feedback and Metacognitive Calibration in Undergraduate STEM Problem-Solving: A Sequential Mixed-Methods Study',
    'Balancing Cognitive Offloading and Self-Regulated Learning via Reflective AI Prompt Scaffolding',
    'Evaluating Metacognitive Monitoring Accuracy Under Adaptive vs. Direct-Answer Generative AI Feedback',
  ],
  explorationAngles: [
    'Compare reflective question-based AI prompts against direct worked-example feedback over an 8-week STEM lab sequence.',
    'Track confidence-judgment calibration error (predicted vs. actual quiz accuracy) across weekly problem sets.',
    'Analyze qualitative think-aloud logs for shifts in strategic help-seeking and error-detection habits.',
  ],
  problemStatement:
    'Generative AI tools accelerate task completion in undergraduate STEM courses, yet unguided direct-answer usage frequently undermines students’ ability to diagnose conceptual errors independently. Designing formative AI feedback that scaffolds reflection rather than replacement is critical to preserving durable metacognitive self-regulation.',
  keyVariables: [
    'AI Feedback Scaffolding Mode',
    'Metacognitive Calibration Accuracy',
    'Self-Regulated Learning Strategy',
    'Cognitive Offloading Tendency',
  ],
  investigationQuestions: [
    'How do reflective AI prompts affect students’ confidence-judgment calibration compared to direct-solution feedback?',
    'To what extent does baseline prior knowledge moderate reliance on cognitive offloading during formative tasks?',
    'What help-seeking patterns emerge in post-intervention problem solving when AI assistance is removed?',
  ],
  researchQuestion:
    'How do reflective AI prompts affect students’ confidence-judgment calibration compared to direct-solution feedback?\nTo what extent does baseline prior knowledge moderate reliance on cognitive offloading during formative tasks?\nWhat help-seeking patterns emerge in post-intervention problem solving when AI assistance is removed?',
  methodology:
    'Sequential explanatory mixed-methods quasi-experiment (n = 140 across two intact STEM sections) combining weekly calibration diagnostics, pre/post transfer tests without AI, and purposeful think-aloud interviews.',
  population:
    'Second-year undergraduate engineering and applied physics students enrolled in gateway problem-solving studios.',
  pillars: [
    'Metacognitive Calibration & Self-Monitoring',
    'Reflective AI Scaffolding vs. Direct Answers',
    'Independent Transfer Performance',
  ],
  discussionPillars: [
    {
      pillarHeading: 'Metacognitive Calibration & Self-Monitoring',
      keyPoints: [
        'Examine how confidence-performance alignment shifts when AI delays final answer reveal.',
        'Measure changes in error-detection sensitivity across multi-step quantitative tasks.',
      ],
    },
    {
      pillarHeading: 'Reflective Scaffolding vs. Cognitive Offloading',
      keyPoints: [
        'Contrast Socratic hint loops against full worked solutions in formative cycles.',
        'Document triggers that shift learners from passive copy-paste to iterative self-explanation.',
      ],
    },
    {
      pillarHeading: 'Delayed Retention & Independent Transfer',
      keyPoints: [
        'Assess whether calibration gains endure once AI scaffolding is withdrawn in closed exams.',
        'Link strategy logs to transfer accuracy across novel conceptual problems.',
      ],
    },
  ],
  keywords: [
    'Generative AI',
    'Metacognition',
    'Formative Feedback',
    'Self-Regulated Learning',
    'Cognitive Offloading',
  ],
  proposedAbstract:
    'While generative AI tutors are rapidly adopted in undergraduate STEM education, direct-solution feedback risks encouraging cognitive offloading rather than self-regulated mastery. Addressing the scarcity of longitudinal evidence on metacognitive calibration accuracy, this sequential mixed-methods study investigates how reflective AI feedback prompts influence confidence-accuracy alignment and unaided transfer performance.',
  externalRefs: [],
  internalRefs: [],
  isFavorite: true,
  isUsed: false,
  sessionStatus: 'Exploring',
  targetLanguage: 'en',
  openalexQueries: [
    '("generative AI" OR "LLM") AND ("metacognition" OR "self-regulated learning")',
    '"formative feedback" AND "cognitive offloading" AND "higher education"',
    '"AI tutoring" AND "STEM education" AND calibration',
  ],
  recommendedReferences: [
    {
      paperId: 'https://openalex.org/W439000101',
      title: 'Scaffolded Generative AI Prompts Improve Self-Regulated Monitoring in Introductory Physics',
      authors: ['Elena Vance', 'Marcus Chen', 'Priya Nair'],
      year: 2025,
      venue: 'Computers & Education',
      doi: '10.1016/j.compedu.2025.104912',
      url: 'https://doi.org/10.1016/j.compedu.2025.104912',
      oaUrl: 'https://arxiv.org/abs/2501.04421',
      pdfUrl: 'https://arxiv.org/pdf/2501.04421.pdf',
      abstract:
        'A two-semester field experiment comparing Socratic LLM hint loops with direct solution generation across 210 undergraduates, demonstrating significant gains in judgment-of-learning calibration.',
      citationCount: 48,
      isOpenAccess: true,
      isSelected: true,
      queryUsed: '("generative AI" OR "LLM") AND ("metacognition" OR "self-regulated learning")',
    },
    {
      paperId: 'https://openalex.org/W439000102',
      title: 'Cognitive Offloading Risks in Automated Feedback Loops: A Systematic Synthesis',
      authors: ['Jonas Lindqvist', 'Hannah Al-Mansoor'],
      year: 2024,
      venue: 'British Journal of Educational Technology',
      doi: '10.1111/bjet.13488',
      url: 'https://doi.org/10.1111/bjet.13488',
      oaUrl: 'https://bera-journals.onlinelibrary.wiley.com/doi/full/10.1111/bjet.13488',
      abstract:
        'Synthesizes 34 empirical interventions on automated tutoring and highlights the absence of post-removal transfer assessments.',
      citationCount: 73,
      isOpenAccess: true,
      isSelected: true,
      queryUsed: '"formative feedback" AND "cognitive offloading" AND "higher education"',
    },
    {
      paperId: 'https://openalex.org/W439000103',
      title: 'Measuring Judgment-of-Learning Calibration Error in Adaptive STEM Studios',
      authors: ['David Okafor', 'Sofia Rossi'],
      year: 2023,
      venue: 'Journal of Engineering Education',
      doi: '10.1002/jee.20541',
      url: 'https://doi.org/10.1002/jee.20541',
      abstract:
        'Introduces a multi-week bias and resolution metric for tracking student confidence calibration across scaffolded engineering studio tasks.',
      citationCount: 39,
      isOpenAccess: false,
      isSelected: false,
      queryUsed: '"AI tutoring" AND "STEM education" AND calibration',
    },
  ],
  scratchpadNotes:
    'Note from Vance et al. (2025): delaying answer reveal by one self-explanation step reduced overconfidence bias by 18%. Align our studio rubric with Lindqvist (2024) transfer checklist before clicking Send to Research.',
  linkedResearchId: '',
  fieldTranslations: {
    proposedTitle: {
      original:
        'Scaffolded AI Formative Feedback and Metacognitive Calibration in Undergraduate STEM Problem-Solving: A Sequential Mixed-Methods Study',
      id: 'Umpan Balik Formatif AI Terstruktur dan Kalibrasi Metakognitif dalam Pemecahan Masalah STEM Mahasiswa: Studi Metode Campuran Sekuensial',
    },
  },
  pillarsCount: 3,
  refsTotalCount: 3,
  refsSelectedCount: 2,
  createdAt: '2026-11-18T08:30:00.000Z',
  updatedAt: '2026-11-30T14:20:00.000Z',
};

export const DEMO_BRAINSTORMING_SESSIONS: BrainstormingItem[] = [
  DEMO_BRAINSTORMING_PRIMARY,
  {
    ...DEMO_BRAINSTORMING_PRIMARY,
    id: 'demo-bs-2',
    label: 'Microgrid Battery Degradation',
    proposedTitle:
      'Physics-Informed Dispatch Optimization for Rural Solar Microgrid Lithium Battery Longevity',
    researchGap:
      'Existing rural dispatch heuristics ignore thermal cycling penalties under erratic monsoon cloud transients.',
    sessionStatus: 'Ready for Research',
    isFavorite: false,
    isUsed: true,
    linkedResearchId: 'demo-res-1',
    pillarsCount: 4,
    refsTotalCount: 9,
    refsSelectedCount: 5,
    createdAt: '2026-11-12T09:15:00.000Z',
    updatedAt: '2026-11-27T11:05:00.000Z',
  },
  {
    ...DEMO_BRAINSTORMING_PRIMARY,
    id: 'demo-bs-3',
    label: 'Clinical Handover NLP',
    proposedTitle:
      'Structured Summary Verification in Emergency Nursing Shift Handovers Using Lightweight NLP',
    roughIdea:
      'Exploring concise omission-detection alerts during rapid triage shift changes without adding charting fatigue.',
    researchGap: '',
    sessionStatus: 'Raw Idea',
    isFavorite: false,
    isUsed: false,
    linkedResearchId: '',
    pillarsCount: 0,
    refsTotalCount: 0,
    refsSelectedCount: 0,
    createdAt: '2026-11-29T07:45:00.000Z',
    updatedAt: '2026-11-29T07:45:00.000Z',
  },
];
