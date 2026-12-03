import { useEffect, useMemo, useRef, useState } from 'react';
import { FileFormat, LibraryItem, LibraryType, SourceType } from '@logic/types';
import { useGuidedTour } from '@logic/context/GuidedTourContext';
import { showXeenapsToast } from '@logic/utils';

type SortConfig = { key: keyof LibraryItem | 'none'; direction: 'asc' | 'desc' | null };
export type QuickActionHighlightKey = 'delete' | 'folder' | 'bookmark' | 'favorite' | null;

export const DEMO_LIBRARY_ITEMS: LibraryItem[] = [
  {
    id: 'demo-lib-1',
    title: 'Attention Is All You Need: Transformer Architectures in Academic Retrieval',
    type: LibraryType.LITERATURE,
    category: 'Original Research',
    topic: 'Artificial Intelligence',
    subTopic: 'Neural Retrieval',
    authors: ['Ashish Vaswani', 'Noam Shazeer', 'Niki Parmar'],
    publisher: 'NeurIPS Proceedings',
    year: '2024',
    fullDate: '2024-11-12',
    pubInfo: { journal: 'Advances in Neural Information Processing Systems', vol: '37', pages: '5998-6008' },
    identifiers: { doi: '10.5555/demo.transformer.2024' },
    source: SourceType.FILE,
    format: FileFormat.PDF,
    url: 'https://arxiv.org/abs/1706.03762',
    fileId: 'demo_transformer_2024.pdf',
    tags: { keywords: ['Transformer', 'Attention', 'NLP'], labels: ['Core Architecture'] },
    abstract:
      'We propose a new simple network architecture, the Transformer, based solely on attention mechanisms, dispensing with recurrence and convolutions entirely.',
    mainInfo: 'Self-attention enables parallelizable sequence modeling across long academic texts.',
    summary:
      '<p><strong>Executive Summary:</strong> This paper introduces the Transformer architecture, replacing recurrent layers with multi-head self-attention for faster training and stronger long-range dependency capture.</p>',
    strength: 'Eliminates sequential recurrence bottlenecks while improving translation and retrieval benchmarks.',
    weakness: 'Quadratic memory complexity with respect to very long input sequence lengths.',
    researchMethodology: 'Comparative empirical evaluation on WMT 2014 English-to-German and English-to-French benchmarks.',
    unfamiliarTerminology: 'Scaled Dot-Product Attention, Multi-Head Attention, Positional Encoding',
    quickTipsForYou: 'Focus on Section 3.2 to understand how Q, K, and V projections interact.',
    extractedJsonId: 'demo_extracted_transformer',
    _detailHydrated: true,
    _explanationHydrated: true,
    _mindmapHydrated: true,
    _supportingHydrated: true,
    isFirstOpen: false,
    createdAt: '2026-11-28T09:30:00.000Z',
    updatedAt: '2026-11-28T09:30:00.000Z',
    isFavorite: true,
    isBookmarked: true,
    explanationInsight: {
      isEmpiricalStudy: true,
      generatedAt: '2026-11-28T10:00:00.000Z',
      targetLanguage: 'en',
      triage: {
        coreTakeaway:
          'Multi-head self-attention replaces sequential recurrence, enabling parallel sequence encoding and direct global token-to-token dependency modeling.',
        labels: [
          { text: 'Foundational Architecture', bgColor: '#004A74' },
          { text: 'Empirical Benchmark', bgColor: '#047857' },
        ],
        mainLimitation:
          'Self-attention memory scales quadratically with token length when handling ultra-long full-book documents.',
        relevanceNote:
          'Core reference for modern dense retrieval, citation reranking, and scholarly question-answering pipelines.',
      },
      imrad: {
        introduction:
          '<p>Recurrent neural architectures compute hidden states sequentially along time steps, restricting batch parallelization and degrading long-range gradient flow.</p>',
        methods:
          '<p>Constructed a 6-layer encoder-decoder stack combining Scaled Dot-Product Attention, 8 parallel attention heads, sinusoidal positional encodings, and residual layer normalization.</p>',
        results:
          '<p>Achieved 28.4 BLEU on WMT 2014 English-to-German and 41.8 BLEU on English-to-French while cutting training FLOPs by an order of magnitude.</p>',
        discussion:
          '<p>Constant path length between any two positions makes attention directly applicable to structured academic synthesis and multimodal retrieval.</p>',
      },
      criticalAppraisal: {
        strengths: [
          'Constant O(1) sequential operations enable massive GPU parallelization across training corpora.',
          'Interpretable multi-head attention weights reveal syntactic and cross-document alignments.',
        ],
        weaknesses: [
          'Lacks inductive bias for strict local ordering without injected positional encodings.',
        ],
        limitations: [
          'O(n^2) memory footprint restricts raw context windows without sparse or chunked attention.',
        ],
      },
      terminologyDecoder: [
        {
          term: 'Scaled Dot-Product Attention',
          plainMeaning: 'Similarity weighting scaled by square root of head dimension to stabilize softmax gradients.',
          contextInPaper: 'Core equation computing Query-Key compatibility over Value vectors.',
        },
        {
          term: 'Positional Encoding',
          plainMeaning: 'Deterministic sine/cosine signals added to token embeddings to preserve word order.',
          contextInPaper: 'Replaces recurrent time indexing inside encoder and decoder inputs.',
        },
      ],
      learningModules: [
        {
          moduleNumber: 1,
          title: 'Foundations of Self-Attention',
          plainIdea: 'Understand how Query, Key, and Value projections map every token against the entire sequence simultaneously.',
          content: '',
          coreTakeaways: [
            'Scaling by 1/sqrt(d_k) keeps dot-product variance near 1 before softmax.',
            'Multi-head projection attends to syntactic and semantic subspaces concurrently.',
          ],
          subsections: [
            {
              heading: '1.1 Scaled Dot-Product & Q-K-V Mechanism',
              outlineHint: 'Derive why dot products grow with embedding dimension d_k.',
              narrative:
                '<p>Each input embedding is linearly projected into Query (Q), Key (K), and Value (V) vectors. Dividing dot products by <strong>sqrt(d_k)</strong> prevents extreme logits from pushing the softmax function into vanishing-gradient saturation regions.</p>',
              isExplained: true,
              isMastered: false,
              postTest: [
                {
                  question: 'Why does the Transformer divide Q*K^T by sqrt(d_k) before applying softmax?',
                  options: [
                    'To double sequence length',
                    'To prevent large dot products from saturating softmax gradients',
                    'To remove positional encodings cleanly',
                  ],
                  correctIndex: 1,
                  explanation: 'Scaling counteracts growing dot-product variance as head dimension d_k increases.',
                },
                {
                  question: 'Which three learned projections are created per attention head?',
                  options: [
                    'Hidden, Cell, Gate',
                    'Query, Key, Value',
                    'Encoder, Filter, Pool',
                  ],
                  correctIndex: 1,
                  explanation: 'Attention maps a Query and set of Key-Value pairs to a weighted Value output.',
                },
              ],
            },
            {
              heading: '1.2 Sinusoidal Positional Encodings',
              outlineHint: 'Compare fixed trigonometric signals with learned position embeddings.',
              narrative: '',
              isExplained: false,
              isMastered: false,
            },
          ],
        },
        {
          moduleNumber: 2,
          title: 'Encoder-Decoder Stack & Benchmark Impact',
          plainIdea: 'Examine cross-attention bridging, masking, and translation efficiency.',
          content: '',
          subsections: [
            {
              heading: '2.1 Masked Decoder Self-Attention',
              outlineHint: 'Prevent future token leakage during autoregressive decoding.',
              narrative: '',
              isExplained: false,
              isMastered: false,
            },
          ],
        },
      ],
    },
    mindmap_data: {
      title: 'Attention Is All You Need',
      edgeType: 'smoothstep',
      generatedAt: '2026-11-28T10:05:00.000Z',
      nodes: [
        {
          id: 'root',
          label: 'Transformer Architecture',
          category: 'Core Concept',
          color: 'primary',
          position: { x: 260, y: 40 },
          depth: 0,
          isRoot: true,
          description: 'Sequence modeling built solely on parallel attention layers.',
          pageNumber: 1,
          sourceQuote: 'The Transformer relies entirely on self-attention to compute representations.',
        },
        {
          id: 'n-attn',
          label: 'Multi-Head Self-Attention',
          category: 'Mechanism',
          color: 'sky',
          position: { x: 40, y: 210 },
          depth: 1,
          description: 'Parallel Q/K/V subspaces capturing distinct relational patterns.',
          pageNumber: 4,
          sourceQuote: 'Multi-head attention allows joint attendance to different representation subspaces.',
        },
        {
          id: 'n-pos',
          label: 'Positional Encoding',
          category: 'Ordering',
          color: 'emerald',
          position: { x: 300, y: 210 },
          depth: 1,
          description: 'Sinusoidal signals injecting token order without recurrence.',
          pageNumber: 6,
        },
        {
          id: 'n-eval',
          label: 'WMT 2014 Benchmarks',
          category: 'Results',
          color: 'amber',
          position: { x: 540, y: 210 },
          depth: 1,
          description: '28.4 BLEU EN-DE with major training cost reduction.',
          pageNumber: 8,
        },
      ],
      edges: [
        { id: 'e1', source: 'root', target: 'n-attn', label: 'Core Engine' },
        { id: 'e2', source: 'root', target: 'n-pos', label: 'Order Signal' },
        { id: 'e3', source: 'root', target: 'n-eval', label: 'Validated On' },
      ],
    },
    mindmapData: {
      title: 'Attention Is All You Need',
      edgeType: 'smoothstep',
      generatedAt: '2026-11-28T10:05:00.000Z',
      nodes: [
        {
          id: 'root',
          label: 'Transformer Architecture',
          category: 'Core Concept',
          color: 'primary',
          position: { x: 260, y: 40 },
          depth: 0,
          isRoot: true,
          description: 'Sequence modeling built solely on parallel attention layers.',
          pageNumber: 1,
          sourceQuote: 'The Transformer relies entirely on self-attention to compute representations.',
        },
        {
          id: 'n-attn',
          label: 'Multi-Head Self-Attention',
          category: 'Mechanism',
          color: 'sky',
          position: { x: 40, y: 210 },
          depth: 1,
          description: 'Parallel Q/K/V subspaces capturing distinct relational patterns.',
          pageNumber: 4,
          sourceQuote: 'Multi-head attention allows joint attendance to different representation subspaces.',
        },
        {
          id: 'n-pos',
          label: 'Positional Encoding',
          category: 'Ordering',
          color: 'emerald',
          position: { x: 300, y: 210 },
          depth: 1,
          description: 'Sinusoidal signals injecting token order without recurrence.',
          pageNumber: 6,
        },
        {
          id: 'n-eval',
          label: 'WMT 2014 Benchmarks',
          category: 'Results',
          color: 'amber',
          position: { x: 540, y: 210 },
          depth: 1,
          description: '28.4 BLEU EN-DE with major training cost reduction.',
          pageNumber: 8,
        },
      ],
      edges: [
        { id: 'e1', source: 'root', target: 'n-attn', label: 'Core Engine' },
        { id: 'e2', source: 'root', target: 'n-pos', label: 'Order Signal' },
        { id: 'e3', source: 'root', target: 'n-eval', label: 'Validated On' },
      ],
    },
    supportingReferences: {
      references: [
        'Devlin, J. et al. (2019). BERT: Pre-training of Deep Bidirectional Transformers. NAACL.',
        'Bahdanau, D. et al. (2015). Neural Machine Translation by Jointly Learning to Align and Translate. ICLR.',
      ],
      abstractTranslations: {
        id: 'Kami mengusulkan arsitektur jaringan sederhana bernama Transformer yang sepenuhnya berbasis mekanisme perhatian diri (self-attention), menggantikan rekurensi dan konvolusi.',
      },
      queries: {
        imageQuery: 'transformer self attention architecture diagram',
        youtubeQuery: 'transformer attention mechanism visual explanation',
        literatureQuery: 'transformer self attention neural retrieval',
      },
      images: [
        {
          id: 'demo-img-1',
          url: '/assets/aistudio/image_2169315a.png',
          thumbnailUrl: '/assets/aistudio/image_2169315a.png',
          title: 'Multi-Head Self-Attention Conceptual Diagram',
          sourceTitle: 'Xeenaps Visual Concept Studio',
          provider: 'ai-infographic',
          isPinned: true,
          fileId: 'local_demo_img_1',
        },
        {
          id: 'demo-img-2',
          url: '/assets/aistudio/image_4098a6e0.png',
          thumbnailUrl: '/assets/aistudio/image_4098a6e0.png',
          title: 'Encoder-Decoder Parallel Attention Flow',
          sourceTitle: 'Curated Diagram Preview',
          provider: 'web',
          isPinned: true,
          fileId: 'local_demo_img_2',
        },
      ],
      videos: [
        {
          videoId: 'demoYTvid01',
          title: 'Visualizing Self-Attention & Transformer Heads Step by Step',
          channelTitle: 'Deep Learning Illustrated',
          durationFormatted: '14:22',
          embedUrl: 'https://www.youtube.com/embed/demoYTvid01',
        },
        {
          videoId: 'demoYTvid02',
          title: 'Why Scaled Dot-Product Attention Replaced RNNs',
          channelTitle: 'AI Architecture Lab',
          durationFormatted: '09:45',
          embedUrl: 'https://www.youtube.com/embed/demoYTvid02',
        },
      ],
      conceptVideos: [
        {
          id: 'demo-concept-vid-1',
          title: 'Whiteboard Explainer: Q-K-V Attention Projection',
          topicFocus: 'Scaled Dot-Product Attention',
          language: 'en',
          theme: 'blueprint-navy',
          engineVersion: 'whiteboard-v2',
          totalDurationSec: 45,
          audioFileId: 'local_demo_concept_audio_1',
          ttsProvider: 'webspeech',
          createdAt: '2026-11-28T10:15:00.000Z',
          scenes: [
            {
              id: 'scene-1',
              title: 'Why Self-Attention Matters',
              layout: 'title-hook',
              narration: 'Self-attention lets every token directly attend to any other position in constant steps.',
              durationSec: 15,
              startSec: 0,
              endSec: 15,
              headline: 'Direct Global Token Interactions',
              subtitle: 'Constant O(1) path length vs sequential recurrence',
            },
          ],
        },
      ],
      audios: [
        {
          id: 'demo-audio-1',
          title: 'Two-Host Podcast: Inside the Transformer Revolution',
          url: '',
          fileId: 'local_demo_audio_1',
          sourceType: 'generated',
          ttsProvider: 'webspeech',
          speakerCount: 2,
          language: 'English',
          style: 'Conversational Academic Podcast',
          durationSeconds: 185,
          scriptTitle: 'Breaking Down Multi-Head Self-Attention',
          scriptTurns: [
            {
              speaker: 'Host A',
              text: 'Welcome back! Today we unpack how Transformers eliminated sequential bottlenecks in neural sequence modeling.',
              startSec: 0,
              endSec: 8,
            },
            {
              speaker: 'Host B',
              text: 'Right—instead of passing a single hidden state step by step, every word directly queries every other word in parallel.',
              startSec: 8,
              endSec: 17,
            },
          ],
          createdAt: '2026-11-28T10:20:00.000Z',
        },
      ],
      structuredReferences: [
        {
          paperId: 'demo-ref-1',
          title: 'Systematic Review of Spaced Repetition and Active Recall in Higher Education',
          authors: [{ name: 'Dr. Elena Vance' }, { name: 'Marcus Chen' }],
          year: 2025,
          venue: 'Educational Psychology Review',
          doi: '10.1007/demo.recall.2025',
          url: 'https://doi.org/10.1007/demo.recall.2025',
          citationCount: 142,
          libraryItemId: 'demo-lib-2',
          abstract: 'Connected to your existing Library item for instant in-app switching.',
        },
        {
          paperId: 'demo-ref-2',
          title: 'BERT: Pre-training of Deep Bidirectional Transformers for Language Understanding',
          authors: [{ name: 'Jacob Devlin' }, { name: 'Ming-Wei Chang' }, { name: 'Kenton Lee' }],
          year: 2019,
          venue: 'NAACL-HLT',
          doi: '10.18653/v1/N19-1423',
          url: 'https://doi.org/10.18653/v1/N19-1423',
          citationCount: 89410,
          abstract: 'Bidirectional encoder pre-training built directly on Transformer self-attention blocks.',
        },
      ],
    },
  },
  {
    id: 'demo-lib-2',
    title: 'Systematic Review of Spaced Repetition and Active Recall in Higher Education',
    type: LibraryType.LITERATURE,
    category: 'Systematic Review',
    topic: 'Cognitive Science',
    subTopic: 'Memory Retention',
    authors: ['Dr. Elena Vance', 'Marcus Chen'],
    publisher: 'Educational Psychology Review',
    year: '2025',
    fullDate: '2025-03-18',
    pubInfo: { journal: 'Educational Psychology Review', vol: '38', issue: '2' },
    identifiers: { doi: '10.1007/demo.recall.2025' },
    source: SourceType.FILE,
    format: FileFormat.PDF,
    url: '',
    fileId: '',
    tags: { keywords: ['Active Recall', 'Spaced Repetition'], labels: [] },
    abstract: 'Meta-analytic evidence on retrieval practice across STEM curricula.',
    mainInfo: '',
    _detailHydrated: true,
    isFirstOpen: false,
    createdAt: '2026-11-25T14:15:00.000Z',
    updatedAt: '2026-11-25T14:15:00.000Z',
    isFavorite: true,
    isBookmarked: false,
  },
  {
    id: 'demo-lib-3',
    title: 'Research Methodology Milestone Checklist & Ethics Protocol Draft',
    type: LibraryType.TASK,
    category: 'Checklist',
    topic: 'Research Governance',
    subTopic: 'IRB Submission',
    authors: ['Faculty Research Committee'],
    publisher: 'Universitas Indonesia',
    year: '2026',
    fullDate: '2026-01-10',
    pubInfo: {},
    identifiers: {},
    source: SourceType.FILE,
    format: FileFormat.DOCX,
    url: '',
    fileId: '',
    tags: { keywords: ['Ethics', 'Protocol'], labels: [] },
    abstract: 'Internal checklist for preparing graduate research ethics clearance.',
    mainInfo: '',
    _detailHydrated: true,
    isFirstOpen: false,
    createdAt: '2026-11-20T08:45:00.000Z',
    updatedAt: '2026-11-20T08:45:00.000Z',
    isFavorite: false,
    isBookmarked: true,
  },
  {
    id: 'demo-lib-4',
    title: 'Dual Coding Lecture Notes: Visual Synthesis for Literature Mapping',
    type: LibraryType.PERSONAL,
    category: 'Lecture Note',
    topic: 'Knowledge Management',
    subTopic: 'Visual Thinking',
    authors: ['Prof. Adrian Kusuma'],
    publisher: 'Personal Teaching Archive',
    year: '2023',
    fullDate: '2023-09-04',
    pubInfo: {},
    identifiers: {},
    source: SourceType.FILE,
    format: FileFormat.PDF,
    url: '',
    fileId: '',
    tags: { keywords: ['Dual Coding', 'Mindmap'], labels: [] },
    abstract: 'Personal synthesis notes on combining visual diagrams with structured prose.',
    mainInfo: '',
    _detailHydrated: true,
    isFirstOpen: false,
    createdAt: '2026-11-15T11:10:00.000Z',
    updatedAt: '2026-11-15T11:10:00.000Z',
    isFavorite: false,
    isBookmarked: false,
  },
  {
    id: 'demo-lib-5',
    title: 'Academic Grant Budget & Hardware Specification Template',
    type: LibraryType.OTHER,
    category: 'Template',
    topic: 'Grant Administration',
    subTopic: 'Budgeting',
    authors: ['Office of Sponsored Programs'],
    publisher: 'University Portal',
    year: '2025',
    fullDate: '2025-08-22',
    pubInfo: {},
    identifiers: {},
    source: SourceType.LINK,
    format: FileFormat.XLSX,
    url: '',
    fileId: '',
    tags: { keywords: ['Grant', 'Template'], labels: [] },
    abstract: 'Standardized workbook template for annual research grant applications.',
    mainInfo: '',
    _detailHydrated: true,
    isFirstOpen: false,
    createdAt: '2026-11-10T16:20:00.000Z',
    updatedAt: '2026-11-10T16:20:00.000Z',
    isFavorite: false,
    isBookmarked: false,
  },
];

const DETAIL_VIEW_STEP_IDS = new Set([
  'library-detail-header',
  'library-detail-cite',
  'library-detail-cite-modal',
  'library-detail-open-viewer',
  'library-detail-download',
  'library-detail-bookmark-favorite',
  'library-detail-more-menu',
  'library-learning-welcome',
  'library-learning-pretest',
  'library-learning-overview',
  'library-learning-explanation-insights',
  'library-learning-explanation-modules',
  'library-learning-posttest-modal',
  'library-learning-mindmap',
  'library-learning-visual',
  'library-learning-video',
  'library-learning-audio',
  'library-learning-references',
  // Section 05: Document Viewer
  'library-viewer-welcome',
  'library-viewer-toolbar',
  'library-viewer-canvas',
  'library-viewer-notes-panel',
  'library-viewer-copilot',
  'library-viewer-export',
  // Section 07: Consultation
  'library-consult-welcome',
  'library-consult-composer',
  'library-consult-messages',
  'library-consult-sidebar',
  'library-consult-pinned',
  'library-consult-pinned-modal',
  // Section 08: Question Bank
  'library-qb-welcome',
  'library-qb-drafts',
  'library-qb-toolbar',
  'library-qb-generate-modal',
  'library-qb-cbt-mode',
  'library-qb-export-modal',
  // Section 09: Connections
  'library-conn-welcome',
  'library-conn-menu',
  'library-conn-folder',
  'library-conn-review',
  'library-conn-tracer',
  'library-conn-teaching',
]);

export interface LibraryTourDemoSnapshot {
  isActive: boolean;
  activeStepId: string | null;
  items: LibraryItem[];
  localSearch: string;
  activeFilter: 'All' | LibraryType;
  onlyFavorite: boolean;
  onlyBookmarked: boolean;
  sortConfig: SortConfig;
  selectedIds: string[];
  highlightImportBtn: boolean;
  highlightAddBtn: boolean;
  highlightFirstItem: boolean;
  highlightQuickAction: QuickActionHighlightKey;
  showDemoImportModal: boolean;
  showMobileSortMenu: boolean;
  demoDetailItem: LibraryItem | null;
}

export const useLibraryTourDemo = (): LibraryTourDemoSnapshot => {
  const { activeTour, currentStepIndex, stepVersion } = useGuidedTour();
  const isActive =
    activeTour?.tourId === 'library-general' ||
    activeTour?.tourId === 'library-learning' ||
    activeTour?.tourId === 'library-viewer' ||
    activeTour?.tourId === 'library-consultation' ||
    activeTour?.tourId === 'library-question-bank' ||
    activeTour?.tourId === 'library-connections';
  const activeStepId = isActive
    ? activeTour?.steps[currentStepIndex]?.id || null
    : null;

  const [demoItems, setDemoItems] = useState<LibraryItem[]>(() => [...DEMO_LIBRARY_ITEMS]);
  const [localSearch, setLocalSearch] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [activeFilter, setActiveFilter] = useState<'All' | LibraryType>('All');
  const [onlyFavorite, setOnlyFavorite] = useState(false);
  const [onlyBookmarked, setOnlyBookmarked] = useState(false);
  const [sortConfig, setSortConfig] = useState<SortConfig>({
    key: 'createdAt',
    direction: 'desc',
  });
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [highlightImportBtn, setHighlightImportBtn] = useState(false);
  const [highlightAddBtn, setHighlightAddBtn] = useState(false);
  const [highlightFirstItem, setHighlightFirstItem] = useState(false);
  const [highlightQuickAction, setHighlightQuickAction] = useState<QuickActionHighlightKey>(null);
  const [showDemoImportModal, setShowDemoImportModal] = useState(false);
  const [showMobileSortMenu, setShowMobileSortMenu] = useState(false);
  const [demoDetailItem, setDemoDetailItem] = useState<LibraryItem | null>(null);

  const runIdRef = useRef(0);

  // Synchronously prepare portals/selections during onBeforeStep before target measurement
  useEffect(() => {
    const handlePrepare = (e: Event) => {
      const customEvent = e as CustomEvent<{ stepId?: string }>;
      const nextStepId = customEvent.detail?.stepId;
      if (!nextStepId) return;

      if (nextStepId === 'library-import-modal') {
        setShowDemoImportModal(true);
        setDemoDetailItem(null);
        setSelectedIds([]);
        return;
      }

      setShowDemoImportModal(false);

      if (nextStepId === 'library-quick-access') {
        setDemoDetailItem(null);
        setSelectedIds([DEMO_LIBRARY_ITEMS[0].id, DEMO_LIBRARY_ITEMS[1].id]);
        return;
      }

      if (DETAIL_VIEW_STEP_IDS.has(nextStepId)) {
        setSelectedIds([]);
        setDemoDetailItem(DEMO_LIBRARY_ITEMS[0]);
        return;
      }

      setDemoDetailItem(null);
      if (nextStepId !== 'library-multi-select') {
        setSelectedIds([]);
      }
    };

    window.addEventListener('xeenaps-library-tour-prepare', handlePrepare);
    return () => window.removeEventListener('xeenaps-library-tour-prepare', handlePrepare);
  }, []);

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
      const steps = Math.min(Math.max(text.length, 1), 14);
      const stepDelay = Math.max(22, Math.round(totalMs / steps));
      for (let i = 1; i <= steps; i += 1) {
        if (isCancelled()) return false;
        const end = Math.ceil((i / steps) * text.length);
        onChunk(text.slice(0, end));
        const ok = await pause(stepDelay);
        if (!ok) return false;
      }
      return true;
    };

    const resetVisualState = () => {
      setDemoItems([...DEMO_LIBRARY_ITEMS]);
      setLocalSearch('');
      setAppliedSearch('');
      setActiveFilter('All');
      setOnlyFavorite(false);
      setOnlyBookmarked(false);
      setSortConfig({ key: 'createdAt', direction: 'desc' });
      setHighlightImportBtn(false);
      setHighlightAddBtn(false);
      setHighlightFirstItem(false);
      setHighlightQuickAction(null);
      setShowMobileSortMenu(false);
    };

    if (!isActive || !activeStepId) {
      resetVisualState();
      setSelectedIds([]);
      setShowDemoImportModal(false);
      setDemoDetailItem(null);
      return;
    }

    const runStepAnimation = async () => {
      resetVisualState();

      if (activeStepId === 'library-import-modal') {
        setShowDemoImportModal(true);
        setDemoDetailItem(null);
        setSelectedIds([]);
        return;
      }

      setShowDemoImportModal(false);

      if (DETAIL_VIEW_STEP_IDS.has(activeStepId)) {
        setSelectedIds([]);
        setDemoDetailItem(DEMO_LIBRARY_ITEMS[0]);
        return;
      }

      setDemoDetailItem(null);

      if (activeStepId === 'library-welcome') {
        setSelectedIds([]);
        return;
      }

      if (activeStepId === 'library-search') {
        setSelectedIds([]);
        if (!(await pause(280))) return;
        const ok = await animateText('Transformer', setLocalSearch, 460);
        if (!ok) return;
        if (!(await pause(180))) return;
        setAppliedSearch('Transformer');
        return;
      }

      if (activeStepId === 'library-import-btn') {
        setSelectedIds([]);
        if (!(await pause(260))) return;
        setHighlightImportBtn(true);
        if (!(await pause(650))) return;
        setHighlightImportBtn(false);
        if (!(await pause(260))) return;
        setHighlightImportBtn(true);
        return;
      }

      if (activeStepId === 'library-add-btn') {
        setSelectedIds([]);
        if (!(await pause(260))) return;
        setHighlightAddBtn(true);
        if (!(await pause(650))) return;
        setHighlightAddBtn(false);
        if (!(await pause(260))) return;
        setHighlightAddBtn(true);
        return;
      }

      if (activeStepId === 'library-type-filters') {
        setSelectedIds([]);
        const cycle: Array<'All' | LibraryType> = [
          LibraryType.LITERATURE,
          LibraryType.TASK,
          LibraryType.PERSONAL,
          LibraryType.OTHER,
          'All',
        ];
        for (const nextFilter of cycle) {
          if (!(await pause(480))) return;
          setActiveFilter(nextFilter);
        }
        return;
      }

      if (activeStepId === 'library-status-filters') {
        setSelectedIds([]);
        if (!(await pause(320))) return;
        setOnlyFavorite(true);
        if (!(await pause(650))) return;
        setOnlyFavorite(false);
        setOnlyBookmarked(true);
        if (!(await pause(650))) return;
        setOnlyFavorite(true);
        if (!(await pause(650))) return;
        setOnlyFavorite(false);
        setOnlyBookmarked(false);
        return;
      }

      if (activeStepId === 'library-sort') {
        setSelectedIds([]);
        if (!(await pause(280))) return;
        setShowMobileSortMenu(true);
        setSortConfig({ key: 'year', direction: 'asc' });
        if (!(await pause(620))) return;
        setSortConfig({ key: 'year', direction: 'desc' });
        if (!(await pause(620))) return;
        setSortConfig({ key: 'title', direction: 'asc' });
        if (!(await pause(520))) return;
        setShowMobileSortMenu(false);
        return;
      }

      if (activeStepId === 'library-multi-select') {
        setSelectedIds([]);
        if (!(await pause(300))) return;
        setSelectedIds([DEMO_LIBRARY_ITEMS[0].id]);
        if (!(await pause(380))) return;
        setSelectedIds([DEMO_LIBRARY_ITEMS[0].id, DEMO_LIBRARY_ITEMS[1].id]);
        return;
      }

      if (activeStepId === 'library-quick-access') {
        setSelectedIds([DEMO_LIBRARY_ITEMS[0].id, DEMO_LIBRARY_ITEMS[1].id]);
        if (!(await pause(320))) return;
        setHighlightQuickAction('delete');
        if (!(await pause(560))) return;
        setHighlightQuickAction('folder');
        if (!(await pause(560))) return;
        setHighlightQuickAction('bookmark');
        setDemoItems((prev) =>
          prev.map((item, idx) =>
            idx < 2 ? { ...item, isBookmarked: true } : item
          )
        );
        if (!(await pause(560))) return;
        setHighlightQuickAction('favorite');
        setDemoItems((prev) =>
          prev.map((item, idx) =>
            idx < 2 ? { ...item, isFavorite: true } : item
          )
        );
        if (!(await pause(520))) return;
        setHighlightQuickAction(null);
        showXeenapsToast(
          'info',
          'Demo preview: Bulk Delete, Folder, Bookmark & Favorite simulated.'
        );
        return;
      }

      if (activeStepId === 'library-open-detail') {
        setSelectedIds([]);
        if (!(await pause(280))) return;
        setHighlightFirstItem(true);
        if (!(await pause(350))) return;
        showXeenapsToast(
          'info',
          'Demo preview: Opening the first collection into Detail View on the next step.'
        );
      }
    };

    void runStepAnimation();

    return () => {
      runIdRef.current += 1;
    };
  }, [isActive, activeStepId, stepVersion]);

  const filteredAndSortedItems = useMemo(() => {
    if (!isActive) return [];
    const q = appliedSearch.trim().toLowerCase();

    const filtered = demoItems.filter((item) => {
      if (activeFilter !== 'All' && item.type !== activeFilter) return false;
      if (onlyFavorite && !item.isFavorite) return false;
      if (onlyBookmarked && !item.isBookmarked) return false;
      if (!q) return true;

      const haystack = [
        item.title,
        item.category,
        item.topic,
        item.subTopic,
        item.publisher,
        item.year,
        ...(item.authors || []),
        ...(item.tags?.keywords || []),
      ]
        .join(' ')
        .toLowerCase();

      return haystack.includes(q);
    });

    const sortKey = sortConfig.key === 'none' ? 'createdAt' : sortConfig.key;
    const sortDir = sortConfig.direction || 'desc';

    return [...filtered].sort((a, b) => {
      const valA = Array.isArray(a[sortKey])
        ? (a[sortKey] as string[]).join(', ')
        : String(a[sortKey] || '');
      const valB = Array.isArray(b[sortKey])
        ? (b[sortKey] as string[]).join(', ')
        : String(b[sortKey] || '');
      const cmp = valA.localeCompare(valB, undefined, { numeric: true, sensitivity: 'base' });
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }, [isActive, demoItems, appliedSearch, activeFilter, onlyFavorite, onlyBookmarked, sortConfig]);

  return {
    isActive,
    activeStepId,
    items: filteredAndSortedItems,
    localSearch,
    activeFilter,
    onlyFavorite,
    onlyBookmarked,
    sortConfig,
    selectedIds,
    highlightImportBtn,
    highlightAddBtn,
    highlightFirstItem,
    highlightQuickAction,
    showDemoImportModal,
    showMobileSortMenu,
    demoDetailItem,
  };
};
