import { ModuleTourDefinition } from '@logic/types';

export interface LibraryTourSectionItem {
  id: string;
  orderLabel: string;
  tourId: string;
  title: string;
  description: string;
  estimatedMinutes: string;
  isAvailable: boolean;
}

const dispatchTourPrepare = async (stepId: string, waitMs = 120): Promise<void> => {
  if (typeof window === 'undefined') return;
  await Promise.resolve();
  window.dispatchEvent(
    new CustomEvent('xeenaps-library-tour-prepare', { detail: { stepId } })
  );
  await new Promise((resolve) => window.setTimeout(resolve, waitMs));
};

const preloadDetailViewAndPrepare = async (stepId: string, waitMs = 180): Promise<void> => {
  try {
    await import('./LibraryDetailView');
  } catch {
    // Ignore preload errors; Suspense fallback handles retry
  }
  await dispatchTourPrepare(stepId, waitMs);
};

const dispatchAddTourPrepare = async (stepId: string, waitMs = 120): Promise<void> => {
  if (typeof window === 'undefined') return;
  await Promise.resolve();
  window.dispatchEvent(
    new CustomEvent('xeenaps-library-add-tour-prepare', { detail: { stepId } })
  );
  await new Promise((resolve) => window.setTimeout(resolve, waitMs));
};

const dispatchPerfTourPrepare = async (stepId: string, waitMs = 130): Promise<void> => {
  if (typeof window === 'undefined') return;
  await Promise.resolve();
  window.dispatchEvent(
    new CustomEvent('xeenaps-library-perf-tour-prepare', { detail: { stepId } })
  );
  await new Promise((resolve) => window.setTimeout(resolve, waitMs));
};

const dispatchNotesTourPrepare = async (stepId: string, waitMs = 130): Promise<void> => {
  if (typeof window === 'undefined') return;
  await Promise.resolve();
  window.dispatchEvent(
    new CustomEvent('xeenaps-library-notes-tour-prepare', { detail: { stepId } })
  );
  await new Promise((resolve) => window.setTimeout(resolve, waitMs));
};

const preloadLearningTabAndPrepare = async (stepId: string, waitMs = 180): Promise<void> => {
  try {
    await Promise.all([
      import('./LibraryDetailView'),
      import('./components/LibraryMindmapTab'),
      import('./components/LibraryVisualTab'),
      import('./components/LibraryVideoTab'),
      import('./components/LibraryAudioTab'),
    ]);
  } catch {
    // Ignore preload errors; Suspense fallback handles retry
  }
  await dispatchTourPrepare(stepId, waitMs);
};

const preloadViewerAndPrepare = async (stepId: string, waitMs = 240): Promise<void> => {
  try {
    await Promise.all([
      import('./LibraryDetailView'),
      import('@modules/viewer/UnifiedDocumentViewer'),
      import('@modules/pdf-reader/InteractivePdfViewer'),
    ]);
  } catch {
    // Ignore preload errors; Suspense fallback handles retry
  }
  await dispatchTourPrepare(stepId, waitMs);
};

export const LIBRARY_TOUR_SECTIONS: LibraryTourSectionItem[] = [
  {
    id: 'general',
    orderLabel: '01',
    tourId: 'library-general',
    title: 'General Workspace & Navigation',
    description:
      'Search, RIS/BibTeX import, type & status filters, sorting, multi-select Quick Access Bar, opening items, and the Detail View header.',
    estimatedMinutes: '2–3 min',
    isAvailable: true,
  },
  {
    id: 'add-collection',
    orderLabel: '02',
    tourId: 'library-add',
    title: 'Add Collection & Auto-Extraction',
    description:
      'Add papers via DOI, PMID, arXiv, public URL, or file upload with AI metadata enrichment, text validation, and duplicate checks.',
    estimatedMinutes: '2 min',
    isAvailable: true,
  },
  {
    id: 'active-learning',
    orderLabel: '03',
    tourId: 'library-learning',
    title: 'Active Learning Studio (Detail Tabs)',
    description:
      'Explore Overview, AI Explanation, Pre-test/Post-test, Mind Map, Image Dual Coding, Whiteboard Video, Audio Podcast, and References.',
    estimatedMinutes: '2–3 min',
    isAvailable: true,
  },
  {
    id: 'performance',
    orderLabel: '04',
    tourId: 'library-performance',
    title: 'Performance & Active Recall Arena',
    description:
      'Track Mastery XP, Bloom’s Ladder, weak sections, spaced repetition, Quiz, Flashcard, Brain Dump, and Feynman.',
    estimatedMinutes: '2 min',
    isAvailable: true,
  },
  {
    id: 'viewer',
    orderLabel: '05',
    tourId: 'library-viewer',
    title: 'Document Viewer & Annotations',
    description:
      'Read PDF and Office documents in-app with highlights, inline notes, AI contextual translation, and proof jumps.',
    estimatedMinutes: '1–2 min',
    isAvailable: true,
  },
  {
    id: 'notes',
    orderLabel: '06',
    tourId: 'library-notes',
    title: 'Connected Notes & Citations',
    description:
      'Create linked notebook entries directly from a library collection with verified quotes and citation anchors.',
    estimatedMinutes: '1 min',
    isAvailable: true,
  },
  {
    id: 'consultation',
    orderLabel: '07',
    tourId: 'library-consultation',
    title: 'AI Document Consultation',
    description:
      'Ask document-grounded questions, pin verbatim quotes, and verify AI answers directly inside the source PDF.',
    estimatedMinutes: '1–2 min',
    isAvailable: true,
  },
  {
    id: 'question-bank',
    orderLabel: '08',
    tourId: 'library-question-bank',
    title: 'Question Bank & CBT Focus Mode',
    description:
      'Generate practice questions from document content, organize into sets, run CBT mode, and export.',
    estimatedMinutes: '1–2 min',
    isAvailable: true,
  },
  {
    id: 'connections',
    orderLabel: '09',
    tourId: 'library-connections',
    title: 'Organize & Distribute Across Modules',
    description:
      'Link collections to Folders, Literature Review screening, Research Tracer citations, and Teaching sessions.',
    estimatedMinutes: '1–2 min',
    isAvailable: true,
  },
];

export const LIBRARY_GENERAL_TOUR: ModuleTourDefinition = {
  tourId: 'library-general',
  title: 'Library: General Workspace',
  subtitle:
    'A complete interactive walkthrough of the main Library workspace and Detail View header—covering search, RIS/BibTeX import, type & status filters, sorting, multi-select Quick Access Bar, and every header action.',
  estimatedMinutes: '2–3 min',
  steps: [
    {
      id: 'library-welcome',
      title: 'Welcome to Your Xeenaps Library',
      description:
        'Your Library is the command center for research literature, tasks, and personal documents. This walkthrough demonstrates every core workflow—from main list controls to the Detail View header—using safe demo data without altering your real library.',
      placement: 'center',
      onBeforeStep: () => dispatchTourPrepare('library-welcome', 80),
    },
    {
      id: 'library-search',
      targetSelector: '[data-tour="library-search"]',
      title: 'Smart Metadata Search',
      description:
        'Search across title, authors, publisher, category, topic, or keywords, then press Enter to filter immediately. Watch how Xeenaps narrows the list in real time and exposes the clear button.',
      placement: 'bottom',
      onBeforeStep: () => dispatchTourPrepare('library-search', 80),
    },
    {
      id: 'library-import-btn',
      targetSelector: '[data-tour="library-import-btn"]',
      title: 'Bulk Citation Import (.bib / .ris)',
      description:
        'Click Import to batch-import BibTeX or RIS citation files from reference managers (Zotero, Mendeley, Scopus, Google Scholar) without consuming AI credits.',
      placement: 'bottom',
      onBeforeStep: () => dispatchTourPrepare('library-import-btn', 90),
    },
    {
      id: 'library-import-modal',
      targetSelector: '[data-tour="library-import-modal"]',
      title: 'Import Preview & Duplicate Detection',
      description:
        'Inside the Import dialog, Xeenaps automatically parses every entry, flags items already in your Library, lets you assign Type, Category, Topic, Labels, and Target Folder, and imports selected entries in one batch.',
      placement: 'right',
      onBeforeStep: () => dispatchTourPrepare('library-import-modal', 140),
    },
    {
      id: 'library-add-btn',
      targetSelector: '[data-tour="library-add-btn"]',
      title: 'Add Collection (Single Source Ingestion)',
      description:
        'Click Add Collection to add an individual paper, book, or document via DOI, PMID, arXiv, public URL, or direct file upload with automated AI metadata extraction.',
      placement: 'bottom',
      onBeforeStep: () => dispatchTourPrepare('library-add-btn', 100),
    },
    {
      id: 'library-type-filters',
      targetSelector: '[data-tour="library-type-filters"]',
      title: 'Collection Type Filters',
      description:
        'Filter instantaneously across All, Literature, Task, Personal, and Other so you can separate academic papers from checklists, personal notes, or miscellaneous files.',
      placement: 'bottom',
      onBeforeStep: () => dispatchTourPrepare('library-type-filters', 80),
    },
    {
      id: 'library-status-filters',
      targetSelector: '[data-tour="library-status-filters"]',
      title: 'Favorite & Bookmark Quick Filters',
      description:
        'Toggle Favorite (star) or Bookmark to isolate starred top-priority references and your active reading queue—combinable with search and type filters.',
      placement: 'bottom',
      onBeforeStep: () => dispatchTourPrepare('library-status-filters', 80),
    },
    {
      id: 'library-sort',
      targetSelector: '[data-tour="library-sort"]',
      title: 'Multi-Column Sorting',
      description:
        'Click any column header on desktop—or tap Sort on mobile—to cycle ascending and descending order across Title, Authors, Publisher, Year, Category, Topic, Sub Topic, or Created Date.',
      placement: 'bottom',
      onBeforeStep: () => dispatchTourPrepare('library-sort', 80),
    },
    {
      id: 'library-multi-select',
      targetSelector: '[data-tour="library-list"]',
      title: 'Multi-Select Checkboxes',
      description:
        'Check one or more rows (or use Select All) to stage multiple collections at once. Selecting at least one item automatically reveals the floating Quick Access Bar below.',
      placement: 'top',
      onBeforeStep: () => dispatchTourPrepare('library-multi-select', 100),
    },
    {
      id: 'library-quick-access',
      targetSelector: '[data-tour="library-quick-access"]',
      title: 'Quick Access Bar (Bulk Actions)',
      description:
        'From left to right, run bulk actions on all selected items: Delete permanently, Add to Folder, toggle Bookmark, or toggle Favorite—updating optimistically in one click.',
      placement: 'top',
      onBeforeStep: () => dispatchTourPrepare('library-quick-access', 130),
    },
    {
      id: 'library-open-detail',
      targetSelector: '[data-tour="library-first-item"]',
      title: 'Open Collection to Detail View',
      description:
        'Click any row or card to launch its full Detail View workspace. Let’s open this demo paper now to explore every control inside the Detail View header.',
      placement: 'bottom',
      onBeforeStep: () => preloadDetailViewAndPrepare('library-open-detail', 120),
    },
    {
      id: 'library-detail-header',
      targetSelector: '[data-tour="library-detail-nav"]',
      title: 'Detail View Header & Navigation Bar',
      description:
        'Inside Detail View, the sticky navigation bar provides Back navigation, 7 workspace tabs (Overview, Explanation, Mind Map, Image, Video, Audio, Relevant References), and quick action buttons on the right.',
      placement: 'bottom',
      onBeforeStep: () => preloadDetailViewAndPrepare('library-detail-header', 200),
    },
    {
      id: 'library-detail-cite',
      targetSelector: '[data-tour="library-detail-cite"]',
      title: 'Cite Button (Instant Citation Formatter)',
      description:
        'Click the yellow Cite button (or Cite inside Action on compact screens) to generate formatted in-text citations and bibliography entries for this item immediately.',
      placement: 'bottom',
      onBeforeStep: () => preloadDetailViewAndPrepare('library-detail-cite', 130),
    },
    {
      id: 'library-detail-cite-modal',
      targetSelector: '[data-tour="library-cite-modal"]',
      title: 'Live CSL 1.0.2 Citation Generator',
      description:
        'Switch between Harvard, APA, IEEE, Chicago, and other citation styles or languages, then copy parenthetical, narrative, or full bibliography text with one click.',
      placement: 'right',
      onBeforeStep: () => preloadDetailViewAndPrepare('library-detail-cite-modal', 150),
    },
    {
      id: 'library-detail-open-viewer',
      targetSelector: '[data-tour="library-detail-open-viewer"]',
      title: 'Open Source Link or Built-in Viewer',
      description:
        'Click the Eye icon (Open) to choose Source (opens the original URL or Drive file in a new tab) or Viewer (launches Xeenaps’ in-app PDF & Office reader with annotations).',
      placement: 'bottom',
      onBeforeStep: () => preloadDetailViewAndPrepare('library-detail-open-viewer', 130),
    },
    {
      id: 'library-detail-download',
      targetSelector: '[data-tour="library-detail-download"]',
      title: 'Download Original File',
      description:
        'When an item has an attached document, click Download Original File to save the clean, properly named source file directly to your device.',
      placement: 'bottom',
      onBeforeStep: () => preloadDetailViewAndPrepare('library-detail-download', 130),
    },
    {
      id: 'library-detail-bookmark-favorite',
      targetSelector: '[data-tour="library-detail-bookmark-favorite"]',
      title: 'Bookmark & Favorite in Detail Header',
      description:
        'Toggle Bookmark or Favorite directly from the Detail View header—changes sync immediately back to your Library list and filters.',
      placement: 'bottom',
      onBeforeStep: () => preloadDetailViewAndPrepare('library-detail-bookmark-favorite', 130),
    },
    {
      id: 'library-detail-more-menu',
      targetSelector: '[data-tour="library-detail-more-dropdown"]',
      title: 'Three-Dots Menu (Workspace Extensions)',
      description:
        'Open the Three-Dots menu to Edit metadata, jump to linked Notes, launch AI Consultation or Question Bank, or link this collection to Folders, Literature Review, Research Tracer, Teaching, or Delete.',
      placement: 'left',
      onBeforeStep: () => preloadDetailViewAndPrepare('library-detail-more-menu', 140),
    },
  ],
};

export const LIBRARY_ADD_TOUR: ModuleTourDefinition = {
  tourId: 'library-add',
  title: 'Library: Add Collection & Auto-Extraction',
  subtitle:
    'Learn how Xeenaps ingests papers and documents from links, identifiers, or file uploads—validating extracted text, checking duplicates, filling metadata with AI, and enriching related sources.',
  estimatedMinutes: '2 min',
  steps: [
    {
      id: 'library-add-welcome',
      title: 'Welcome to Add Collection',
      description:
        'Use this workspace (/add) to add individual journal articles, books, notes, or checklists into your Library. Everything in this tour runs inside a safe sandbox without modifying your real collection.',
      placement: 'center',
      onBeforeStep: () => dispatchAddTourPrepare('library-add-welcome', 80),
    },
    {
      id: 'library-add-mode-toggle',
      targetSelector: '[data-tour="library-form-mode"]',
      title: 'Switch Between FILE & LINK Mode',
      description:
        'Choose FILE to upload PDF, DOCX, PPTX, TXT, or Markdown documents directly from your device, or switch to LINK to ingest from URLs, Google Drive, DOI, PMID, or arXiv IDs.',
      placement: 'bottom',
      onBeforeStep: () => dispatchAddTourPrepare('library-add-mode-toggle', 90),
    },
    {
      id: 'library-add-link-source',
      targetSelector: '[data-tour="library-form-source"]',
      title: 'Link, DOI, PMID & arXiv Ingestion',
      description:
        'Paste a URL, Google Drive share link, DOI (10.xxxx), PMID, or arXiv ID. Xeenaps validates whether the source can be extracted, checks for existing duplicates in your Library, and reveals the green Analyze button.',
      placement: 'bottom',
      onBeforeStep: () => dispatchAddTourPrepare('library-add-link-source', 100),
    },
    {
      id: 'library-add-file-source',
      targetSelector: '[data-tour="library-form-source"]',
      title: 'Drag & Drop Upload + Quota Validation',
      description:
        'In FILE mode, drop files or click to attach up to 25 MB (checked against your cloud storage quota). Supported files trigger local text extraction—click Analyze File whenever you want to extract metadata.',
      placement: 'bottom',
      onBeforeStep: () => dispatchAddTourPrepare('library-add-file-source', 100),
    },
    {
      id: 'library-add-ai-loader',
      targetSelector: '[data-tour="library-form-loader"]',
      title: 'Extraction, Duplicate Check & AI Auto-Fill',
      description:
        'While analyzing, Xeenaps checks duplicates across identifiers and filenames, reads document content locally or via secure bypass, and runs AI metadata extraction (Title, Authors, Publisher, Topic, Abstract).',
      placement: 'right',
      onBeforeStep: () => dispatchAddTourPrepare('library-add-ai-loader', 140),
    },
    {
      id: 'library-add-validation-modal',
      targetSelector: '[data-tour="library-form-validation-modal"]',
      title: 'Content Review Validation Modal',
      description:
        'Inspect the raw extracted full text before committing it. Edit any OCR typos directly, click Reject Extraction to discard corrupted text, or click Save Content to attach the clean manuscript text.',
      placement: 'right',
      onBeforeStep: () => dispatchAddTourPrepare('library-add-validation-modal', 140),
    },
    {
      id: 'library-add-metadata',
      targetSelector: '[data-tour="library-form-metadata"]',
      title: 'Structured Bibliographic Metadata',
      description:
        'Review or refine Type, Category, Topic, Sub Topic, Title, Authors, Publication details, scholarly Identifiers (DOI, ISBN, ISSN, PMID, arXiv), Keywords, and thematic Labels populated by AI.',
      placement: 'bottom',
      onBeforeStep: () => dispatchAddTourPrepare('library-add-metadata', 120),
    },
    {
      id: 'library-add-content-editors',
      targetSelector: '[data-tour="library-form-content-editors"]',
      title: 'Abstract & Extracted Full-Text Editors',
      description:
        'Polish the Abstract summary on the left or fine-tune Extracted Text on the right (with live character and word counts). Clean extracted text powers AI Explanation, Mind Map, Consultation, and Pre-test.',
      placement: 'top',
      onBeforeStep: () => dispatchAddTourPrepare('library-add-content-editors', 110),
    },
    {
      id: 'library-add-register',
      targetSelector: '[data-tour="library-form-submit"]',
      title: 'Register Item & Background Auto-Discovery',
      description:
        'Click Register Item to save metadata, upload attached files and text shards to cloud storage, enrich search keyqueries, and automatically discover Supporting References, YouTube videos, and concept images.',
      placement: 'top',
      onBeforeStep: () => dispatchAddTourPrepare('library-add-register', 110),
    },
  ],
};

export const LIBRARY_LEARNING_TOUR: ModuleTourDefinition = {
  tourId: 'library-learning',
  title: 'Library: Active Learning Studio',
  subtitle:
    'Discover how to actively study and master a single collection across all 7 Detail View tabs—from Baseline Pre-test and deep Explanation modules to Mind Map, Visuals, Whiteboard Video, Audio Podcast, and References.',
  estimatedMinutes: '2–3 min',
  steps: [
    {
      id: 'library-learning-welcome',
      title: 'Active Learning Inside Detail View',
      description:
        'Every document in Xeenaps turns into an interactive study studio. Let’s walk through all 7 learning tabs and self-assessment prompts using this demo paper.',
      placement: 'center',
      onBeforeStep: () => preloadLearningTabAndPrepare('library-learning-welcome', 160),
    },
    {
      id: 'library-learning-pretest',
      targetSelector: '[data-tour="library-first-open-modal"]',
      title: 'First-Open Baseline Diagnostic Pre-test',
      description:
        'The first time you open a paper with extracted text, Xeenaps offers a calibrated diagnostic Pre-test in your chosen language so you can benchmark prior understanding before diving in.',
      placement: 'right',
      onBeforeStep: () => preloadLearningTabAndPrepare('library-learning-pretest', 180),
    },
    {
      id: 'library-learning-overview',
      targetSelector: '[data-tour="library-detail-content"]',
      title: 'Overview Tab: Metadata, Content & Abstract',
      description:
        'Review classification badges, citation identifiers, Keywords/Labels, Abstract (with instant multi-language translation), and click Extracted Content to inspect or update the underlying document text.',
      placement: 'bottom',
      onBeforeStep: () => preloadLearningTabAndPrepare('library-learning-overview', 180),
    },
    {
      id: 'library-learning-explanation-insights',
      targetSelector: '[data-tour="library-explanation-insights"]',
      title: 'Explanation Tab: Digest, Summary & Evaluation',
      description:
        'Read the Quick Triage card, IMRAD Executive Summary, Critical Evaluation, and Terminology Decoder. Every section includes instant AI Translation and inline rich-text Editing controls.',
      placement: 'bottom',
      onBeforeStep: () => preloadLearningTabAndPrepare('library-learning-explanation-insights', 200),
    },
    {
      id: 'library-learning-explanation-modules',
      targetSelector: '[data-tour="library-explanation-modules"]',
      title: 'Learning Path, Chapters & Topic Explanations',
      description:
        'Track explored vs mastered concepts with the Mastery Wheel, expand chapters and subtopics, generate deep topic explanations on demand, and refine content in your preferred study language.',
      placement: 'bottom',
      onBeforeStep: () => preloadLearningTabAndPrepare('library-learning-explanation-modules', 200),
    },
    {
      id: 'library-learning-posttest-modal',
      targetSelector: '[data-tour="library-posttest-modal"]',
      title: 'Subchapter Post-Test Verification Modal',
      description:
        'Click Mark Mastered on any explored subtopic to launch its quick Post-Test verification quiz (or confirm directly), turning that capsule green and advancing your overall mastery wheel.',
      placement: 'right',
      onBeforeStep: () => preloadLearningTabAndPrepare('library-learning-posttest-modal', 200),
    },
    {
      id: 'library-learning-mindmap',
      targetSelector: '[data-tour="library-detail-content"]',
      title: 'Mind Map Tab: Interactive Concept Graph',
      description:
        'Visualize the paper’s hierarchy on an interactive canvas—add or edit nodes, translate descriptions, export images or slides, and jump straight to supporting PDF page proofs.',
      placement: 'bottom',
      onBeforeStep: () => preloadLearningTabAndPrepare('library-learning-mindmap', 200),
    },
    {
      id: 'library-learning-visual',
      targetSelector: '[data-tour="library-detail-content"]',
      title: 'Image Tab: Visual Search & AI Infographics',
      description:
        'Pin conceptual diagrams discovered from academic/web visual search—or generate custom AI Concept Infographics, charts, and publication diagrams tailored to the paper.',
      placement: 'bottom',
      onBeforeStep: () => preloadLearningTabAndPrepare('library-learning-visual', 180),
    },
    {
      id: 'library-learning-video',
      targetSelector: '[data-tour="library-detail-content"]',
      title: 'Video Tab: YouTube & AI Whiteboard Studio',
      description:
        'Watch curated YouTube lectures aligned to your paper’s topic or generate synchronized AI Concept Whiteboard Explainer Videos with custom themes and voice narration.',
      placement: 'bottom',
      onBeforeStep: () => preloadLearningTabAndPrepare('library-learning-video', 180),
    },
    {
      id: 'library-learning-audio',
      targetSelector: '[data-tour="library-detail-content"]',
      title: 'Audio Tab: Multi-Speaker Podcast & Transcripts',
      description:
        'Listen to AI-generated 1-speaker deep dives or 2-host academic podcasts with synchronized interactive transcripts—or attach external audio links for hands-free review.',
      placement: 'bottom',
      onBeforeStep: () => preloadLearningTabAndPrepare('library-learning-audio', 180),
    },
    {
      id: 'library-learning-references',
      targetSelector: '[data-tour="library-detail-content"]',
      title: 'Relevant References Tab: Connected Literature',
      description:
        'Explore auto-discovered related papers, add works via DOI, or link items already in your Library—open connected entries inline or send new discoveries directly into Add Collection.',
      placement: 'bottom',
      onBeforeStep: () => preloadLearningTabAndPrepare('library-learning-references', 180),
    },
  ],
};

export const LIBRARY_PERFORMANCE_TOUR: ModuleTourDefinition = {
  tourId: 'library-performance',
  title: 'Library: Performance & Active Recall Arena',
  subtitle:
    'Track your conceptual mastery XP, Bloom’s Ladder readiness, spaced repetition schedule, weak sections, and active recall training sessions.',
  estimatedMinutes: '2 min',
  steps: [
    {
      id: 'library-perf-welcome',
      title: 'Welcome to Performance & Active Recall Arena',
      description:
        'Every document in Xeenaps tracks longitudinal retention using spaced repetition and active retrieval. This demo workspace showcases mastery metrics safely without altering your records.',
      placement: 'center',
      onBeforeStep: () => dispatchPerfTourPrepare('library-perf-welcome', 100),
    },
    {
      id: 'library-perf-hero',
      targetSelector: '[data-tour="library-perf-hero"]',
      title: 'Mastery Gauge, XP Level & Quick Actions',
      description:
        'See composite Mastery %, XP progress, study streak, Pre-test baseline vs best score, and launch Quick Quiz or return straight to the collection workspace.',
      placement: 'bottom',
      onBeforeStep: () => dispatchPerfTourPrepare('library-perf-hero', 120),
    },
    {
      id: 'library-perf-trajectory',
      targetSelector: '[data-tour="library-perf-trajectory"]',
      title: 'Score Trajectory & Spaced Repetition Scheduler',
      description:
        'Monitor how your score improves across recall attempts and set custom spaced-repetition review dates—or mark review cycles complete once mastered.',
      placement: 'bottom',
      onBeforeStep: () => dispatchPerfTourPrepare('library-perf-trajectory', 120),
    },
    {
      id: 'library-perf-weak',
      targetSelector: '[data-tour="library-perf-weak"]',
      title: 'Priority Sections to Revisit',
      description:
        'Concepts needing reinforcement are pinpointed here automatically. Click Open in Viewer or Open Explanation to jump directly to the supporting proof or module.',
      placement: 'top',
      onBeforeStep: () => dispatchPerfTourPrepare('library-perf-weak', 120),
    },
    {
      id: 'library-perf-achievements',
      targetSelector: '[data-tour="library-perf-achievements"]',
      title: 'Milestones & Chapter Mastery Strip',
      description:
        'Track reading depth alongside active recall streaks, Bloom reach, and unlocked proficiency milestones in one visual progress strip.',
      placement: 'top',
      onBeforeStep: () => dispatchPerfTourPrepare('library-perf-achievements', 120),
    },
    {
      id: 'library-perf-history',
      targetSelector: '[data-tour="library-perf-history"]',
      title: 'Session History Filters & Review',
      description:
        'Filter past runs across Pre-test, Quiz, Flashcard, Brain Dump, and Feynman Teach-Back, inspect any recorded feedback key, or click New Session to configure a fresh run.',
      placement: 'top',
      onBeforeStep: () => dispatchPerfTourPrepare('library-perf-history', 130),
    },
    {
      id: 'library-perf-arena-modal',
      targetSelector: '[data-tour="library-perf-arena-modal"]',
      title: 'Active Recall Arena Configuration',
      description:
        'Choose Overall Mastery vs Focused Weak-Spot Drill, select Quiz, Flashcard, Brain Dump, or Feynman mode, set Bloom’s Taxonomy level (C1–C6), depth, and language, then launch.',
      placement: 'right',
      onBeforeStep: () => dispatchPerfTourPrepare('library-perf-arena-modal', 160),
    },
  ],
};

export const LIBRARY_VIEWER_TOUR: ModuleTourDefinition = {
  tourId: 'library-viewer',
  title: 'Library: Document Viewer & Annotations',
  subtitle:
    'Read PDF and Office sources directly inside Xeenaps with multi-color highlights, inline notes, freehand sketching, full-document search, AI Copilot, and annotated exports.',
  estimatedMinutes: '1–2 min',
  steps: [
    {
      id: 'library-viewer-welcome',
      title: 'Built-in PDF & Office Document Viewer',
      description:
        'Open any supported PDF or Office document right inside Xeenaps without leaving your research flow. Let’s explore the reader toolbar, canvas annotations, notes drawer, and AI Copilot.',
      placement: 'center',
      onBeforeStep: () => preloadViewerAndPrepare('library-viewer-welcome', 220),
    },
    {
      id: 'library-viewer-toolbar',
      targetSelector: '[data-tour="library-viewer-toolbar"]',
      title: 'Navigation, Search & Reader Toolbar',
      description:
        'Jump across pages, run full-document search (Ctrl+F), undo or redo annotation steps, zoom smoothly, and toggle Cursor, Area Box, Freehand Ink, Eraser, and Marker Colors.',
      placement: 'bottom',
      onBeforeStep: () => preloadViewerAndPrepare('library-viewer-toolbar', 220),
    },
    {
      id: 'library-viewer-canvas',
      targetSelector: '[data-tour="library-viewer-canvas"]',
      title: 'Interactive Highlights, Boxes & Selection AI',
      description:
        'Drag-select any sentence to highlight, underline, attach notes and media, or invoke Ask AI directly on the passage. Non-destructive annotation layers keep the original PDF crisp.',
      placement: 'bottom',
      onBeforeStep: () => preloadViewerAndPrepare('library-viewer-canvas', 220),
    },
    {
      id: 'library-viewer-notes-panel',
      targetSelector: '[data-tour="library-viewer-notes-panel"]',
      title: 'Annotations & Inline Notes Sidebar',
      description:
        'Search annotations, filter by highlight color, drag cards to reorder, click any highlight to jump to its exact page coordinate, or open rich note & attachment details.',
      placement: 'left',
      onBeforeStep: () => preloadViewerAndPrepare('library-viewer-notes-panel', 220),
    },
    {
      id: 'library-viewer-copilot',
      targetSelector: '[data-tour="library-viewer-notes-panel"]',
      title: 'In-Reader AI Copilot',
      description:
        'Switch to the AI Copilot tab inside the sidebar to ask page-grounded questions, inspect cited page numbers, and save full Q&A transcripts to the document’s Consultation history.',
      placement: 'left',
      onBeforeStep: () => preloadViewerAndPrepare('library-viewer-copilot', 220),
    },
    {
      id: 'library-viewer-export',
      targetSelector: '[data-tour="library-viewer-export-trigger"]',
      title: 'Download Annotated PDF & Markdown Notes',
      description:
        'Open Download Options to export your highlights burned into a portable Annotated PDF, grab the Original PDF, or generate a clean Markdown summary of every note and quote.',
      placement: 'bottom',
      onBeforeStep: () => preloadViewerAndPrepare('library-viewer-export', 220),
    },
  ],
};

export const LIBRARY_NOTES_TOUR: ModuleTourDefinition = {
  tourId: 'library-notes',
  title: 'Library: Connected Notes & Citations',
  subtitle:
    'Write structured research notes directly linked to a Library collection—with pinned synthesis cards, rich blocks, tags, color themes, and multimedia attachments.',
  estimatedMinutes: '1 min',
  steps: [
    {
      id: 'library-notes-welcome',
      title: 'Collection-Connected Notebook',
      description:
        'Access Notes from any collection’s Three-Dots menu to keep literature syntheses, seminar talking points, and verified source attachments cleanly anchored to that paper.',
      placement: 'center',
      onBeforeStep: () => dispatchNotesTourPrepare('library-notes-welcome', 100),
    },
    {
      id: 'library-notes-sidebar',
      targetSelector: '[data-tour="library-notes-sidebar"]',
      title: 'Search, Pin Filter & Sort Controls',
      description:
        'Filter between All Notes and Pinned Priority notes, search across note titles and preview text, and sort by recently updated, created date, or title.',
      placement: 'right',
      onBeforeStep: () => dispatchNotesTourPrepare('library-notes-sidebar', 120),
    },
    {
      id: 'library-notes-cards',
      targetSelector: '[data-tour="library-notes-list"]',
      title: 'Pinned & Linked Note Cards',
      description:
        'Switch between Grid and List layouts, pin essential syntheses to the top section, inspect color-coded tags, or click any card to open the full rich block editor.',
      placement: 'top',
      onBeforeStep: () => dispatchNotesTourPrepare('library-notes-cards', 120),
    },
    {
      id: 'library-notes-new-btn',
      targetSelector: '[data-tour="library-notes-new-btn"]',
      title: 'Create Collection-Locked Note',
      description:
        'Click New Note to launch the block editor automatically bound to the current Library item so every synthesis stays traceable back to its reference.',
      placement: 'bottom',
      onBeforeStep: () => dispatchNotesTourPrepare('library-notes-new-btn', 120),
    },
    {
      id: 'library-notes-editor',
      targetSelector: '[data-tour="library-notes-editor"]',
      title: 'Rich Block Note Editor & Attachments',
      description:
        'Compose structured notes with headings, checklists, toggles, color themes, topic tags, and uploaded files or reference links—plus pin or export directly from the editor.',
      placement: 'bottom',
      onBeforeStep: () => dispatchNotesTourPrepare('library-notes-editor', 160),
    },
  ],
};

export const LIBRARY_CONSULTATION_TOUR: ModuleTourDefinition = {
  tourId: 'library-consultation',
  title: 'Library: AI Document Consultation',
  subtitle:
    'Ask grounded research questions, switch to Verbatim Search, pin exact evidence quotes, and jump directly to verification proofs inside the source PDF.',
  estimatedMinutes: '1–2 min',
  steps: [
    {
      id: 'library-consult-welcome',
      title: 'AI Document Consultation Workspace',
      description:
        'Open Consultation from the Detail View Three-Dots menu to interrogate a source document with AI answers grounded directly in extracted manuscript text.',
      placement: 'center',
      onBeforeStep: () => dispatchTourPrepare('library-consult-welcome', 140),
    },
    {
      id: 'library-consult-composer',
      targetSelector: '[data-tour="library-consult-composer"]',
      title: 'Chat vs Verbatim Search Composer',
      description:
        'Ask open synthesis questions in Chat mode—or toggle Verbatim mode to locate exact quoted sentences inside the paper without paraphrasing.',
      placement: 'top',
      onBeforeStep: () => dispatchTourPrepare('library-consult-composer', 140),
    },
    {
      id: 'library-consult-messages',
      targetSelector: '[data-tour="library-consult-messages"]',
      title: 'Grounded Responses & Quote Actions',
      description:
        'AI replies surface structured takeaways alongside verifiable verbatim passages. Pin key evidence quotes directly from any response or jump to Verify in PDF.',
      placement: 'left',
      onBeforeStep: () => dispatchTourPrepare('library-consult-messages', 140),
    },
    {
      id: 'library-consult-sidebar',
      targetSelector: '[data-tour="library-consult-sidebar"]',
      title: 'Saved Sessions History',
      description:
        'Save conversations with custom titles, favorite priority threads, search past Q&As, or start a fresh inquiry thread while keeping every evidence quote linked.',
      placement: 'right',
      onBeforeStep: () => dispatchTourPrepare('library-consult-sidebar', 140),
    },
    {
      id: 'library-consult-pinned',
      targetSelector: '[data-tour="library-consult-sidebar"]',
      title: 'Pinned Verbatim Quotes Bank',
      description:
        'Switch to the Pinned tab to review every verified passage collected across all consultation sessions for this document in one organized list.',
      placement: 'right',
      onBeforeStep: () => dispatchTourPrepare('library-consult-pinned', 140),
    },
    {
      id: 'library-consult-pinned-modal',
      targetSelector: '[data-tour="library-consult-pinned-modal"]',
      title: 'Quote Inspector & PDF Proof Verification',
      description:
        'Open any pinned quote to verify exact surrounding text, revisit its originating consultation thread, or launch the PDF Viewer straight onto the matching page.',
      placement: 'right',
      onBeforeStep: () => dispatchTourPrepare('library-consult-pinned-modal', 150),
    },
  ],
};

export const LIBRARY_QUESTION_BANK_TOUR: ModuleTourDefinition = {
  tourId: 'library-question-bank',
  title: 'Library: Question Bank & CBT Focus Mode',
  subtitle:
    'Generate Bloom-aligned 5-option MCQs from document text, review drafts in timed CBT Focus Mode, verify PDF evidence, organize question sets, and export.',
  estimatedMinutes: '1–2 min',
  steps: [
    {
      id: 'library-qb-welcome',
      title: 'Collection-Grounded Question Bank',
      description:
        'Launch Question Bank from Detail View to generate, curate, simulate, and export exam-grade questions derived strictly from a source document.',
      placement: 'center',
      onBeforeStep: () => dispatchTourPrepare('library-qb-welcome', 140),
    },
    {
      id: 'library-qb-drafts',
      targetSelector: '[data-tour="library-qb-drafts"]',
      title: 'Local Memory Draft Staging',
      description:
        'Newly generated AI questions appear safely as local drafts first—test them via Resume Simulation, inspect Details or Verify PDF, and selectively save only the best items.',
      placement: 'bottom',
      onBeforeStep: () => dispatchTourPrepare('library-qb-drafts', 140),
    },
    {
      id: 'library-qb-toolbar',
      targetSelector: '[data-tour="library-qb-toolbar"]',
      title: 'Search, Bloom’s Filters (C1–C6) & Row Actions',
      description:
        'Filter saved questions by Bloom’s cognitive level (C1 Remember through C6 Create), verify PDF evidence, launch targeted simulations, group into sets, or bulk export.',
      placement: 'bottom',
      onBeforeStep: () => dispatchTourPrepare('library-qb-toolbar', 140),
    },
    {
      id: 'library-qb-generate-modal',
      targetSelector: '[data-tour="library-qb-setup-modal"]',
      title: 'AI Question Generator Setup',
      description:
        'Configure targeted Bloom levels, question count, focus topic instructions, custom labels, and output language before generating calibrated MCQs with full distractor rationales.',
      placement: 'right',
      onBeforeStep: () => dispatchTourPrepare('library-qb-generate-modal', 150),
    },
    {
      id: 'library-qb-cbt-mode',
      targetSelector: '[data-tour="library-qb-cbt-mode"]',
      title: 'CBT Focus Simulation Mode',
      description:
        'Run distraction-free timed practice exams with instant answer rationales, question flagging, navigator grid, and one-click PDF proof checks per item.',
      placement: 'bottom',
      onBeforeStep: () => dispatchTourPrepare('library-qb-cbt-mode', 160),
    },
    {
      id: 'library-qb-export-modal',
      targetSelector: '[data-tour="library-qb-export-modal"]',
      title: 'Multi-Format Exam & Worksheet Export',
      description:
        'Export selected or saved question banks into printable PDF Exam Sheets, editable Word (.docx), Excel (.xlsx), or CSV spreadsheets—with optional answer keys and explanations.',
      placement: 'right',
      onBeforeStep: () => dispatchTourPrepare('library-qb-export-modal', 150),
    },
  ],
};

export const LIBRARY_CONNECTIONS_TOUR: ModuleTourDefinition = {
  tourId: 'library-connections',
  title: 'Library: Organize & Distribute Across Modules',
  subtitle:
    'See how a single Library collection plugs seamlessly into Folders, Systematic Literature Reviews, Research Tracer citations, and Teaching sessions.',
  estimatedMinutes: '1–2 min',
  steps: [
    {
      id: 'library-conn-welcome',
      title: 'Cross-Module Distribution Hub',
      description:
        'Your Library feeds every academic workflow in Xeenaps without duplicating files. Let’s walk through every connector available inside the Three-Dots extension menu.',
      placement: 'center',
      onBeforeStep: () => preloadDetailViewAndPrepare('library-conn-welcome', 140),
    },
    {
      id: 'library-conn-menu',
      targetSelector: '[data-tour="library-detail-more-dropdown"]',
      title: 'Extension Menu Connectors',
      description:
        'From the Three-Dots menu, route any collection straight to Add to Folder, Add to Review, Add to Research, or Add to Teaching.',
      placement: 'left',
      onBeforeStep: () => preloadDetailViewAndPrepare('library-conn-menu', 150),
    },
    {
      id: 'library-conn-folder',
      targetSelector: '[data-tour="library-conn-folder-modal"]',
      title: 'Add to Folder (Nested Organization)',
      description:
        'Assign this item to one or multiple nested Library Folders—or quick-create a brand-new folder on the spot to structure coursework and reading lists.',
      placement: 'right',
      onBeforeStep: () => preloadDetailViewAndPrepare('library-conn-folder', 150),
    },
    {
      id: 'library-conn-review',
      targetSelector: '[data-tour="library-conn-review-modal"]',
      title: 'Add to Literature Review (Zero AI Tokens)',
      description:
        'Verify PDF eligibility at a glance and queue this paper directly into any Systematic, Scoping, or Narrative Review screening matrix using zero AI credits.',
      placement: 'right',
      onBeforeStep: () => preloadDetailViewAndPrepare('library-conn-review', 150),
    },
    {
      id: 'library-conn-tracer',
      targetSelector: '[data-tour="library-conn-tracer-modal"]',
      title: 'Attach to Research Tracer Project',
      description:
        'Connect this collection as a live evidence reference inside one or more Research Tracer manuscripts so quotes and audit trails stay synchronized.',
      placement: 'right',
      onBeforeStep: () => preloadDetailViewAndPrepare('library-conn-tracer', 150),
    },
    {
      id: 'library-conn-teaching',
      targetSelector: '[data-tour="library-conn-teaching-modal"]',
      title: 'Link to Teaching Sessions & Slides',
      description:
        'Attach this item as a course Reference or Presentation Slides inside planned Teaching sessions—or quick-create a new class meeting without leaving Detail View.',
      placement: 'right',
      onBeforeStep: () => preloadDetailViewAndPrepare('library-conn-teaching', 150),
    },
  ],
};
