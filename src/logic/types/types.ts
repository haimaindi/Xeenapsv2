

import { MindmapExportData } from './mindmapTypes';
export type { MindmapExportData } from './mindmapTypes';

export enum SourceType {
  LINK = 'LINK',
  FILE = 'FILE',
  NOTE = 'NOTE',
  BOOK = 'BOOK',
  VIDEO = 'VIDEO'
}

export enum FileFormat {
  PDF = 'PDF',
  DOCX = 'DOCX',
  MD = 'MD',
  MP4 = 'MP4',
  URL = 'URL',
  EPUB = 'EPUB',
  PPTX = 'PPTX',
  TXT = 'TXT',
  XLSX = 'XLSX',
  CSV = 'CSV',
  DOC = 'DOC',
  XLS = 'XLS',
  PPT = 'PPT',
  IMAGE = 'IMAGE',
  AUDIO = 'AUDIO',
  VIDEO = 'VIDEO',
  ARCHIVE = 'ARCHIVE',
  HTML = 'HTML',
  JSON = 'JSON',
  RTF = 'RTF',
  OTHER = 'OTHER'
}

export enum LibraryType {
  LITERATURE = 'Literature',
  TASK = 'Task',
  PERSONAL = 'Personal',
  OTHER = 'Other'
}

export enum BloomsLevel {
  C1_REMEMBER = 'C1 Remember',
  C2_UNDERSTAND = 'C2 Understand',
  C3_APPLY = 'C3 Apply',
  C4_ANALYZE = 'C4 Analyze',
  C5_EVALUATE = 'C5 Evaluate',
  C6_CREATE = 'C6 Create'
}

export interface QuestionOption {
  key: string; // e.g., 'A', 'B', 'C', 'D', 'E'
  text: string;
}

export interface QuestionItem {
  id: string;
  collectionId: string;
  collectionTitle?: string;
  bloomLevel: BloomsLevel;
  customLabel: string;
  questionText: string;
  options: QuestionOption[];
  correctAnswer: string; // The key (A-E)
  reasoningCorrect: string;
  reasoningDistractors: Record<string, string>; // Key (A-E) -> Reason why it's wrong
  verbatimReference: string; // Mandatory sentence from source text
  evidencePage?: number;
  sourceSection?: string;
  language: string;
  createdAt: string;
  updatedAt?: string;
}

export type QuestionBloomSelectionMode = 'specific' | 'all' | 'random';

export interface QuestionGenerationConfig {
  mode: QuestionBloomSelectionMode;
  selectedLevels: BloomsLevel[];
  count: number;
  language: string;
  customPrompt: string;
  customLabel?: string;
}

export interface QuestionFolder extends Partial<BaseAuditFields> {
  id: string;
  name: string;
  description?: string;
  color: string;
  isPinned: boolean;
  questionCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface PubInfo {
  journal?: string;
  vol?: string;
  issue?: string;
  pages?: string;
}

export interface Identifiers {
  doi?: string;
  issn?: string;
  isbn?: string;
  pmid?: string;
  arxiv?: string;
  bibcode?: string;
}

export interface TagsData {
  keywords: string[];
  labels: string[];
  keyqueries?: string[];
}

export interface GalleryImageItem {
  id: string;
  url: string;
  thumbnailUrl?: string;
  title: string;
  sourceUrl?: string;
  sourceTitle?: string;
  width?: number;
  height?: number;
  provider?: string;
  isPinned?: boolean;
  fileId?: string;
  nodeId?: string;
  storageNodeUrl?: string;
  sizeBytes?: number;
}

export type ConceptImageEngineMode =
  | 'auto'
  | 'diagram'
  | 'infographic'
  | 'chart'
  | 'illustration';
export type ConceptImageTheme = 'academic-light' | 'blueprint-navy' | 'slate-dark';
export type ConceptImageStyle = 'publication' | 'sketch';

export interface ConceptInfographicItem {
  label: string;
  detail: string;
  accent?: 'sky' | 'emerald' | 'amber' | 'violet' | 'rose';
}

export interface ConceptInfographicSpec {
  layout: 'pillars' | 'steps' | 'comparison' | 'equation' | 'table';
  badge?: string;
  headline: string;
  subtitle?: string;
  items: ConceptInfographicItem[];
  leftTitle?: string;
  leftPoints?: string[];
  rightTitle?: string;
  rightPoints?: string[];
  formula?: string;
  formulaParts?: Array<{ symbol: string; meaning: string }>;
  tableHeaders?: string[];
  tableRows?: string[][];
  footerNote?: string;
}

export interface ConceptChartSpec {
  chartType: 'bar' | 'line' | 'radar' | 'doughnut';
  title: string;
  subtitle?: string;
  unit?: string;
  labels: string[];
  datasets: Array<{
    label: string;
    values: number[];
  }>;
}

export interface ConceptImageSpec {
  engine: 'diagram' | 'infographic' | 'chart' | 'illustration';
  title: string;
  caption: string;
  theme: ConceptImageTheme;
  style?: ConceptImageStyle;
  sourceProvider?: 'wikimedia' | 'ai-svg';
  mermaidCode?: string;
  svgCode?: string;
  infographic?: ConceptInfographicSpec;
  chart?: ConceptChartSpec;
}

export type ConceptVideoTheme = 'chalkboard-dark' | 'academic-light' | 'blueprint-navy';

export type ConceptVideoSceneLayout =
  | 'title-hook'
  | 'concept-cards'
  | 'process-flow'
  | 'formula-focus'
  | 'comparison'
  | 'chart-insight'
  | 'illustration-board'
  | 'summary-takeaway';

export interface ConceptVideoBeat {
  id: string;
  narration: string;
  focusTarget:
    | 'headline'
    | 'cards'
    | 'steps'
    | 'formula'
    | 'comparison'
    | 'chart'
    | 'illustration'
    | 'takeaways';
  focusIndex?: number;
  startSec?: number;
  endSec?: number;
}

export interface ConceptVideoScene {
  id: string;
  title: string;
  layout: ConceptVideoSceneLayout;
  narration: string;
  durationSec: number;
  startSec: number;
  endSec: number;
  badge?: string;
  headline: string;
  subtitle?: string;
  beats?: ConceptVideoBeat[];
  cards?: Array<{
    title: string;
    detail: string;
    accent?: 'sky' | 'emerald' | 'amber' | 'violet' | 'rose';
  }>;
  steps?: Array<{
    label: string;
    detail: string;
  }>;
  formula?: {
    expression: string;
    explanation: string;
    parts?: Array<{ symbol: string; meaning: string }>;
  };
  comparison?: {
    leftTitle: string;
    leftPoints: string[];
    rightTitle: string;
    rightPoints: string[];
  };
  chart?: {
    chartType: 'bar' | 'line';
    title: string;
    unit?: string;
    labels: string[];
    values: number[];
  };
  illustration?: {
    title?: string;
    svgCode: string;
    sourceProvider?: 'wikimedia' | 'ai-svg';
    layerLabels?: string[];
  };
  takeaways?: string[];
  highlightTerms?: string[];
}

export interface ConceptVideoItem {
  id: string;
  title: string;
  topicFocus?: string;
  language: string;
  theme: ConceptVideoTheme;
  engineVersion?: 'whiteboard-v2' | 'canvas-v1';
  scenes: ConceptVideoScene[];
  totalDurationSec: number;
  audioUrl?: string;
  audioFileId?: string;
  audioNodeId?: string;
  audioStorageNodeUrl?: string;
  audioSizeBytes?: number;
  audioMimeType?: string;
  ttsProvider?: 'gemini' | 'edge' | 'piper' | 'webspeech' | 'silent';
  createdAt: string;
}

export interface RecommendedVideoData {
  videoId: string;
  title: string;
  channelTitle: string;
  durationFormatted?: string;
  embedUrl: string;
}

export interface ExplanationPostTestQuestion {
  question: string;
  options: string[];
  correctIndex: number;
  explanation?: string;
}

export interface ExplanationSubsectionTranslation {
  heading: string;
  outlineHint?: string;
  narrative: string;
  postTest?: ExplanationPostTestQuestion[];
}

export interface ExplanationLearningSubsection {
  heading: string;
  outlineHint?: string;
  narrative: string;
  isExplained?: boolean;
  isMastered?: boolean;
  explainedAt?: string;
  postTest?: ExplanationPostTestQuestion[];
  translations?: Record<string, ExplanationSubsectionTranslation>;
}

export interface ExplanationModuleTranslation {
  title: string;
  plainIdea?: string;
  content: string;
  coreTakeaways?: string[];
}

export interface ExplanationLearningModule {
  moduleNumber: number;
  title: string;
  levelBadge?: string;
  plainIdea?: string;
  sourceAnchorKeywords?: string[];
  isOutlinedOnly?: boolean;
  isMastered?: boolean;
  content: string;
  subsections?: ExplanationLearningSubsection[];
  coreTakeaways?: string[];
  deepDiveContent?: string;
  deepDiveGeneratedAt?: string;
  translations?: Record<string, ExplanationModuleTranslation>;
}

export interface ExplanationTriageLabel {
  text: string;
  bgColor?: string;
}

export interface ExplanationTriage {
  coreTakeaway: string;
  labels?: ExplanationTriageLabel[];
  studyType?: string;
  methodologyLabel?: string;
  sampleOrScope?: string;
  mainLimitation: string;
  relevanceNote: string;
}

export interface ExplanationTermItem {
  term: string;
  plainMeaning: string;
  contextInPaper: string;
}

export interface ExplanationExecutiveTranslation {
  imrad?: {
    introduction: string;
    methods: string;
    results: string;
    discussion: string;
  };
  coreSynthesis?: {
    background: string;
    coreArguments: string;
    conclusion: string;
  };
  rawExecutiveSummary?: string;
}

export interface ExplanationSectionTranslations {
  triage?: Record<string, ExplanationTriage>;
  executiveSummary?: Record<string, ExplanationExecutiveTranslation>;
  criticalEvaluation?: Record<string, {
    strengths: string[];
    weaknesses: string[];
    limitations: string[];
  }>;
  terminology?: Record<string, ExplanationTermItem[]>;
}

export interface ExplanationInsightData {
  isEmpiricalStudy: boolean;
  generatedAt: string;
  providerUsed?: string;
  targetLanguage?: string;
  triage?: ExplanationTriage;
  terminologyDecoder?: ExplanationTermItem[];
  imrad?: {
    introduction: string;
    methods: string;
    results: string;
    discussion: string;
  };
  coreSynthesis?: {
    background: string;
    coreArguments: string;
    conclusion: string;
  };
  criticalAppraisal: {
    strengths: string[];
    weaknesses: string[];
    limitations: string[];
  };
  learningModules?: ExplanationLearningModule[];
  rawExecutiveSummary?: string;
  sectionTranslations?: ExplanationSectionTranslations;
  // Backward compatibility fields
  scaffolding?: {
    level1Foundation: string;
    level2Mechanism: string;
    level3Synthesis: string;
  };
  chunking?: Array<{
    title: string;
    keyConcept: string;
    takeaway: string;
  }>;
  streamlining?: {
    actionableTakeaways: string[];
  };
}

export interface AudioScriptTurn {
  speaker: string;
  text: string;
  voiceName?: string;
  startSec?: number;
  endSec?: number;
}

export interface AudioTrackItem {
  id: string;
  title: string;
  url: string;
  fileId?: string;
  nodeId?: string;
  storageNodeUrl?: string;
  sizeBytes?: number;
  mimeType?: string;
  sourceType: 'link' | 'generated';
  ttsProvider: 'gemini' | 'edge' | 'piper' | 'webspeech' | 'external';
  speakerCount?: number;
  language?: string;
  style?: string;
  customInstructions?: string;
  seriesId?: string;
  partNumber?: number;
  totalParts?: number;
  durationSeconds?: number;
  scriptTitle?: string;
  scriptTurns?: AudioScriptTurn[];
  createdAt: string;
}

export interface SupportingData {
  references: string[];
  structuredReferences?: LiteratureArticle[];
  videoUrl?: string;
  videos?: RecommendedVideoData[];
  conceptVideos?: ConceptVideoItem[];
  audioUrl?: string;
  audios?: AudioTrackItem[];
  audioAssetKeys?: string[];
  imageUrl?: string;
  images?: GalleryImageItem[];
  mindmapHierarchy?: any;
  explanationInsight?: ExplanationInsightData;
  abstractTranslations?: Record<string, string>;
  queries?: {
    literatureQuery?: string;
    youtubeQuery?: string;
    imageQuery?: string;
    mindmapQuery?: string;
  };
  _sharded?: boolean;
  translatedLanguages?: string[];
  structuredReferenceCount?: number;
  _supportingSharded?: boolean;
}

export interface BaseAuditFields {
  created_datetime?: string;
  updated_datetime?: string;
  created_at?: string;
  created_by?: string;
  created_timezone?: string;
  updated_at?: string;
  updated_by?: string;
  updated_timezone?: string;
}

export interface PingMonitoringItem {
  id: string; // 'ping-singleton-01'
  service_name: string;
  ping_source: string;
  status: 'ACTIVE' | 'WARNING' | 'ERROR';
  response_time_ms: number;
  last_ping_at: string;
  last_ping_timezone: string;
  metadata?: Record<string, any>;
  created_at?: string;
  updated_at?: string;
}

export interface LibraryItem extends Partial<BaseAuditFields> {
  id: string;
  title: string;
  type: LibraryType;
  category: string;
  topic: string;
  subTopic: string;
  authors: string[]; 
  publisher: string;
  year: string;
  fullDate?: string;
  pubInfo: PubInfo;
  identifiers: Identifiers;
  journalName?: string;
  volume?: string;
  issue?: string;
  pages?: string;
  doi?: string;
  issn?: string;
  isbn?: string;
  pmid?: string;
  arxivId?: string;
  bibcode?: string;
  source: SourceType;
  format: FileFormat;
  url?: string;
  fileId?: string;
  imageView?: string;
  youtubeId?: string;
  tags: TagsData;
  abstract?: string;
  mainInfo?: string; 
  summary?: string;
  strength?: string;
  weakness?: string;
  researchMethodology?: string;
  unfamiliarTerminology?: string;
  quickTipsForYou?: string;
  explanationInsight?: ExplanationInsightData;
  supportingReferences?: SupportingData; 
  inTextHarvard?: string;
  bibHarvard?: string;
  extractedJsonId?: string;
  insightJsonId?: string;
  explanationJsonId?: string;
  mindmapJsonId?: string;
  supportingJsonId?: string;
  storageNodeUrl?: string;
  storageManifest?: LibraryStorageManifest;
  storage_manifest?: LibraryStorageManifest;
  mindmap_data?: MindmapExportData | null;
  mindmapData?: MindmapExportData | null;
  isFavorite?: boolean;
  isBookmarked?: boolean;
  isFirstOpen?: boolean;
  _shardHydrated?: boolean;
  _detailHydrated?: boolean;
  _explanationHydrated?: boolean;
  _mindmapHydrated?: boolean;
  _supportingHydrated?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface StorageAssetManifestEntry {
  key: string;
  nodeId?: string;
  nodeUrl?: string;
  sizeBytes?: number;
}

export interface LibraryStorageManifest {
  mainFile?: StorageAssetManifestEntry;
  extracted?: StorageAssetManifestEntry;
  explanation?: StorageAssetManifestEntry;
  mindmap?: StorageAssetManifestEntry;
  supporting?: StorageAssetManifestEntry;
  detailLegacy?: StorageAssetManifestEntry;
}

/**
 * CONTRACT: Formal Database Row Schema for 'library_items' table
 * Source of truth bridging TypeScript frontend entity and Supabase PostgreSQL.
 * Compliant with AGENTS.md, DatabaseRule.md, and ActiveDatabaseRule.md.
 */
export interface LibraryItemDbRow {
  id: string;
  title: string;
  type: string;
  category: string;
  topic?: string;
  subtopic?: string;
  subTopic?: string;
  authors?: string[];
  publisher?: string;
  year?: string;
  fulldate?: string;
  fullDate?: string;
  pubinfo?: any;
  pubInfo?: any;
  identifiers?: any;
  journalname?: string;
  volume?: string;
  issue?: string;
  pages?: string;
  doi?: string;
  issn?: string;
  isbn?: string;
  pmid?: string;
  arxivid?: string;
  bibcode?: string;
  mindmap_data?: any;
  mindmapdata?: any;
  source: string;
  format: string;
  url?: string;
  fileid?: string;
  fileId?: string;
  imageview?: string;
  youtubeid?: string;
  extractedjsonid?: string;
  extractedJsonId?: string;
  insightjsonid?: string;
  insightJsonId?: string;
  explanation_json_id?: string;
  mindmap_json_id?: string;
  supporting_json_id?: string;
  storagenodeurl?: string;
  storageNodeUrl?: string;
  storage_manifest?: any;
  storageManifest?: any;
  tags?: any;
  abstract?: string;
  maininfo?: string;
  mainInfo?: string;
  summary?: string;
  strength?: string;
  weakness?: string;
  researchmethodology?: string;
  researchMethodology?: string;
  unfamiliarterminology?: string;
  unfamiliarTerminology?: string;
  quicktipsforyou?: string;
  quickTipsForYou?: string;
  intextharvard?: string;
  inTextHarvard?: string;
  bibharvard?: string;
  bibHarvard?: string;
  supportingreferences?: any;
  supportingReferences?: any;
  isfavorite?: boolean;
  isFavorite?: boolean;
  isbookmarked?: boolean;
  isBookmarked?: boolean;
  is_first_open?: boolean;
  isFirstOpen?: boolean;
  is_deleted?: boolean;
  search_all?: string;

  // 8 Mandatory Audit Trail Columns
  created_datetime?: string;
  updated_datetime?: string;
  created_at?: string;
  created_by?: string;
  created_timezone?: string;
  updated_at?: string;
  updated_by?: string;
  updated_timezone?: string;
}

export interface LibraryFolder extends Partial<BaseAuditFields> {
  id: string;
  name: string;
  description?: string;
  parentId?: string | null;
  color?: string;
  isPinned?: boolean;
  itemCount?: number;
  subfolderCount?: number;
  createdAt: string;
  updatedAt: string;
}

// --- NOTEBOOK MODULE TYPES ---

export type NoteColorTheme = 'default' | 'sky' | 'amber' | 'emerald' | 'rose' | 'slate';

export interface NoteAttachment {
  id?: string;
  type: 'LINK' | 'FILE' | 'IMAGE' | 'VIDEO';
  label: string;
  url?: string;
  fileId?: string;
  nodeId?: string;
  nodeUrl?: string;
  sizeBytes?: number;
  mimeType?: string;
}

export interface NoteItem {
  id: string;
  collectionId: string; // Opsional: relasi ke library (kosong = note independen)
  collectionTitle?: string;
  label: string;
  previewText?: string;
  tags?: string[];
  noteColor?: NoteColorTheme;
  attachmentsCount?: number;
  noteJsonId: string; // ID file shard JSON di Tigris S3
  storageNodeUrl: string;
  searchIndex?: string;
  contentJson?: NoteContent | null;
  isFavorite: boolean;
  isUsed: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface NoteContent {
  description: string; // Isi teks catatan (HTML Notion-style)
  attachments: NoteAttachment[];
}

// --- LITERATURE & SYSTEMATIC REVIEW MODULE TYPES ---

export type ReviewProjectType = 'Systematic' | 'Scoping' | 'Narrative';
export type ReviewProjectStatus = 'Screening' | 'Extracting' | 'Synthesizing' | 'Completed';
export type ReviewScreeningStatus = 'Undecided' | 'Include' | 'Exclude' | 'Maybe';
export type ReviewSourceOrigin = 'library' | 'import_ris' | 'import_bib' | 'import_csv' | 'find_article';
export type ReviewPdfEligibility = 'upload_pdf' | 'gdrive_pdf' | 'abstract_only';
export type StudyCardCoverageType = 'full_text' | 'abstract_only';
export type StudyCardConfidenceLevel = 'high' | 'medium' | 'low';
export type StudyCardExtractionStatus = 'pending' | 'processing' | 'done' | 'failed';

export interface ReviewEvidenceQuote {
  quote: string;
  pageNumber?: number | null;
  verified: boolean;
}

export interface ReviewProject extends Partial<BaseAuditFields> {
  id: string;
  title: string;
  label?: string;
  reviewType: ReviewProjectType;
  centralQuestion: string;
  topic?: string;
  inclusionCriteria?: string;
  exclusionCriteria?: string;
  includeKeywords: string[];
  excludeKeywords: string[];
  citationStyle: string;
  status: ReviewProjectStatus;
  reviewJsonId?: string;
  corpusJsonId?: string;
  storageNodeUrl?: string;
  isFavorite: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ReviewScreeningItem extends Partial<BaseAuditFields> {
  id: string;
  projectId: string;
  libraryItemId?: string;
  sourceOrigin: ReviewSourceOrigin;
  pdfEligibility: ReviewPdfEligibility;
  title: string;
  authors: string[];
  year: string;
  journalName?: string;
  doi?: string;
  pmid?: string;
  arxivId?: string;
  url?: string;
  abstract?: string;
  keywords: string[];
  screeningStatus: ReviewScreeningStatus;
  exclusionReason?: string;
  isDuplicate: boolean;
  duplicateOfId?: string;
  reviewerNotes?: string;
  themeId?: string;
  customTags: string[];
  createdAt: string;
  updatedAt: string;
}

export interface LibraryStudyCard extends Partial<BaseAuditFields> {
  id: string;
  libraryItemId?: string;
  reviewItemId?: string;
  coverageType: StudyCardCoverageType;
  confidenceLevel: StudyCardConfidenceLevel;
  extractionStatus: StudyCardExtractionStatus;
  extractionError?: string;
  manualLocked: boolean;
  researchQuestion: string | null;
  studyDesign: string | null;
  methodology: string | null;
  sampleScope: string | null;
  contextCountry: string | null;
  variablesOrIntervention: string | null;
  keyFindings: string[];
  limitations: string[];
  futureResearch: string | null;
  qualityAppraisal: string | null;
  evidenceQuotes: ReviewEvidenceQuote[];
  compactSummary: string;
  aiProvider?: string;
  aiModel?: string;
  extractedAt?: string;
  cardJsonId?: string;
  storageNodeUrl?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ReviewBlueprintSectionPoint {
  heading: string;
  bulletPoints: string[];
  citedItemIds: string[];
}

export interface ReviewThemeGroup extends Partial<BaseAuditFields> {
  id: string;
  projectId: string;
  name: string;
  description?: string;
  sortOrder: number;
  reviewItemIds: string[];
  consensusPoints: string[];
  contradictionPoints: string[];
  methodologyGaps: string[];
  blueprintOutline: ReviewBlueprintSectionPoint[];
  synthesisNarrative: string;
  citedItemIds: string[];
  isGenerated: boolean;
  themeJsonId?: string;
  storageNodeUrl?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ReviewPrismaStats {
  totalIdentified: number;
  duplicatesFlagged: number;
  screenedCount: number;
  undecidedCount: number;
  maybeCount: number;
  excludedCount: number;
  includedCount: number;
  fullTextReadyCount: number;
  abstractOnlyCount: number;
  exclusionBreakdown: Array<{ reason: string; count: number }>;
}

// Legacy Review types retained for backward-compatible imports
export interface ReviewMatrixRow {
  collectionId: string;
  title: string;
  answer: string;
}

export interface ReviewContent {
  matrix: ReviewMatrixRow[];
  finalSynthesis: string;
}

export interface ReviewItem {
  id: string;
  label: string;
  centralQuestion: string;
  reviewJsonId: string;
  storageNodeUrl: string;
  isFavorite: boolean;
  createdAt: string;
  updatedAt: string;
}

// --- ACTIVITIES TYPES ---

export enum ActivityType {
  SEMINAR = 'Seminar',
  WORKSHOP = 'Workshop',
  CONFERENCE = 'Conference',
  AWARDEE_SCHOLARSHIP = 'Awardee / Scholarship',
  COMMITTEE = 'Committee',
  TRAINING = 'Training',
  AWARD = 'Award',
  CERTIFICATION = 'Certification',
  PROJECT = 'Project',
  OTHER = 'Other'
}

export enum ActivityLevel {
  LOCAL = 'Local',
  REGIONAL = 'Regional',
  NATIONAL = 'National',
  INTERNATIONAL = 'International',
  INSTITUTIONAL = 'Institutional'
}

export enum ActivityRole {
  PARTICIPANT = 'Participant',
  SPEAKER = 'Speaker',
  MODERATOR = 'Moderator',
  COMMITTEE = 'Committee',
  AWARDEE = 'Awardee'
}

export interface ActivityVaultItem {
  id?: string;
  type: 'FILE' | 'LINK';
  fileId?: string;
  url?: string;
  label: string;
  mimeType?: string;
  nodeId?: string;
  nodeUrl?: string;
  sizeBytes?: number;
  createdAt?: string;
  _stagedFile?: File;
  _previewUrl?: string;
}

export interface ActivityItem {
  id: string;
  type: ActivityType;
  eventName: string;
  organizer: string;
  location: string;
  level: ActivityLevel;
  startDate: string;
  endDate: string;
  role: ActivityRole;
  description: string;
  notes: string;
  certificateNumber: string;
  credit: string;
  link: string;
  isFavorite: boolean;
  vaultJsonId: string;
  vault_items?: ActivityVaultItem[];
  vaultCount?: number;
  storageNodeUrl: string;
  certificateFileId?: string;
  certificateNodeUrl?: string;
  certificateFileName?: string;
  certificateMimeType?: string;
  createdAt: string;
  updatedAt: string;
}

// --- TEACHING MODULE TYPES ---

export enum TeachingRole {
  MANDIRI = 'Independent',
  TEAM_TEACHING = 'Team Teaching',
  COORDINATOR = 'Coordinator'
}

export enum SessionMode {
  OFFLINE = 'Offline',
  ONLINE = 'Online',
  HYBRID = 'Hybrid'
}

export enum EducationLevel {
  DIPLOMA = 'Diploma',
  S1 = 'Bachelor',
  S2 = 'Master',
  S3 = 'Doctoral',
  PROFESI = 'Professional'
}

export enum CourseType {
  WAJIB_PRODI = 'Major Course',
  WAJIB_NASIONAL = 'National Course',
  WAJIB_INSTUTIUSI = 'Institutional Course',
  PILIHAN = 'Elective Course'
}

export enum AssignmentType {
  QUIZ = 'Quiz',
  INDIVIDUAL_TASK = 'Individual Task',
  GROUP_PROJECT = 'Group Project',
  NONE = 'None'
}

export enum SessionStatus {
  PLANNED = 'Planned',
  COMPLETED = 'Completed',
  CANCELLED = 'Cancelled',
  RESCHEDULED = 'Rescheduled',
  SUBSTITUTED = 'Substituted'
}

export interface TeachingVaultItem {
  id?: string;
  type: 'FILE' | 'LINK';
  fileId?: string;
  url?: string;
  label: string;
  mimeType?: string;
  nodeId?: string;
  nodeUrl?: string;
  sizeBytes?: number;
  createdAt?: string;
  _stagedFile?: File;
  _previewUrl?: string;
}

export interface ExternalLinkItem {
  label: string;
  url: string;
}

export interface TeachingSlideAttachment {
  id: string;
  title: string;
  url?: string;
  fileId?: string;
  nodeId?: string;
  nodeUrl?: string;
  sizeBytes?: number;
  mimeType?: string;
  _stagedFile?: File;
  _previewUrl?: string;
}

export interface TeachingItem {
  // Logic Identity
  id: string;
  label: string; 
  
  // Phase 1: Planning (Schedule)
  teachingDate: string;
  startTime: string;
  endTime: string;
  institution: string;
  faculty: string;
  program: string;
  academicYear: string;
  semester: string;
  classGroup: string;
  meetingNo: number;
  mode: SessionMode;
  plannedStudents: number;
  location: string;
  eventColor?: string;
  skReference?: string;

  // Phase 2: Preparing (Substance)
  courseTitle: string;
  courseCode: string;
  learningOutcomes: string;
  method: string;
  theoryCredits: number;
  practicalCredits: number;
  courseType: CourseType;
  educationLevel: EducationLevel;
  topic: string;
  role: TeachingRole;
  referenceLinks: { id: string; title: string }[]; // Updated
  presentationId: TeachingSlideAttachment[]; // Updated
  questionBankId: { id: string; label: string; questionText: string }[]; // Updated
  attachmentLink: ExternalLinkItem[]; // Manual Links
  syllabusLink?: string;
  lectureNotesLink?: string;

  // Phase 3: Reporting
  actualStartTime?: string;
  actualEndTime?: string;
  teachingDuration?: string; // Computed
  totalStudentsPresent?: number;
  attendancePercentage?: number; // Computed
  attendanceListLink?: string;
  problems?: string;
  reflection?: string;
  assignmentType: AssignmentType;
  assessmentCriteria: string;

  // System
  vaultJsonId: string; // Deprecated
  vault_items?: TeachingVaultItem[]; // New Direct Registry
  storageNodeUrl: string;
  status: SessionStatus;
  createdAt: string;
  updatedAt: string;
}

// --- TRACER MODULE TYPES ---

export enum TracerStatus {
  IN_PROGRESS = 'In Progress',
  COMPLETED = 'Completed',
  ON_HOLD = 'On Hold',
  CANCELLED = 'Cancelled'
}

export interface ResearchExternalPublication {
  id: string;
  title: string;
  url: string;
  type?: string;
  year?: string;
  note?: string;
  createdAt?: string;
}

export interface ResearchVaultItem {
  id?: string;
  type: 'FILE' | 'LINK';
  label: string;
  url?: string;
  fileId?: string;
  nodeId?: string;
  nodeUrl?: string;
  sizeBytes?: number;
  mimeType?: string;
  createdAt?: string;
  _stagedFile?: File;
  _previewUrl?: string;
}

export interface TracerProject {
  id: string;
  title: string;
  label: string;
  topic: string;
  problemStatement: string;
  researchGap: string;
  researchQuestion: string;
  methodology: string;
  population: string;
  keywords: string[];
  category: string;
  authors: string[];
  startDate: string;
  estEndDate: string;
  status: TracerStatus;
  progress: number; // 0 - 100
  linkedPublicationIds?: string[];
  externalPublications?: ResearchExternalPublication[];
  externalPubsCount?: number;
  vault_items?: ResearchVaultItem[];
  vaultJsonId?: string;
  storageNodeUrl?: string;
  createdAt: string;
  updatedAt: string;
}

export interface TracerLogAttachment {
  id?: string;
  type: 'FILE' | 'LINK';
  label: string;
  url?: string;
  fileId?: string;
  nodeId?: string;
  nodeUrl?: string;
  sizeBytes?: number;
  mimeType?: string;
  createdAt?: string;
  _stagedFile?: File;
  _previewUrl?: string;
}

export interface TracerLogContent {
  description: string;
  attachments: TracerLogAttachment[];
}

export interface TracerLog {
  id: string;
  projectId: string;
  date: string;
  title: string;
  logJsonId: string; // Sharding ID
  storageNodeUrl: string;
  description?: string; // New Direct
  vault_items?: TracerLogAttachment[]; // New Direct
  createdAt: string;
  updatedAt: string;
}

export interface TracerTodo {
  id: string;
  projectId: string;
  title: string;
  description: string;
  startDate: string;
  deadline: string;
  linkLabel: string;
  linkUrl: string;
  isDone: boolean;
  completedDate: string;
  completionRemarks: string;
  createdAt: string;
  updatedAt: string;
}

export interface TracerSavedQuote {
  id: string;
  originalText: string;
  enhancedText: string;
  lang: string;
  pageNumber?: number | null;
  verified?: boolean;
  sourceQuery?: string;
  paraphraseStyle?: string;
  paraphrasePrompt?: string;
  paraphraseProvider?: string;
  createdAt: string;
}

export interface TracerReferenceContent {
  quotes: TracerSavedQuote[];
}

export interface TracerReference {
  id: string;
  projectId: string;
  collectionId: string; // Links to LibraryItem
  contentJsonId: string; // Sharding ID for quotes
  storageNodeUrl: string; // Sharding node URL
  quotes?: TracerSavedQuote[]; // New Direct
  note?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface TracerQuote {
  originalText: string;
  contextFound: string;
  enhancedText: string;
  citation: string;
}

// --- NEW TRACER FINANCE TYPES ---

export interface TracerFinanceAttachment {
  id?: string;
  type: 'FILE' | 'LINK';
  label: string;
  url?: string;
  fileId?: string;
  nodeId?: string;
  nodeUrl?: string;
  sizeBytes?: number;
  mimeType?: string;
  createdAt?: string;
  _stagedFile?: File;
  _previewUrl?: string;
}

export interface TracerFinanceContent {
  attachments: TracerFinanceAttachment[];
}

export interface TracerFinanceItem {
  id: string;
  projectId: string;
  date: string; // ISO String
  currency?: string; // Single currency per transaction (e.g. 'IDR', 'USD', 'EUR')
  category?: string;
  exchangeRate?: number | null; // Optional manual rate at transaction time
  reportingCurrency?: string;
  credit: number;
  debit: number;
  balance: number;
  description: string;
  attachmentsJsonId: string;
  storageNodeUrl: string;
  attachments?: TracerFinanceAttachment[]; // New Direct
  createdAt: string;
  updatedAt: string;
}

// --- BRAINSTORMING TYPES ---

export type BrainstormingStatus =
  | 'Raw Idea'
  | 'Exploring'
  | 'Ready for Research'
  | 'Archived';

export interface BrainstormingPillar {
  pillarHeading: string;
  keyPoints: string[];
}

export interface BrainstormingRecommendedRef {
  paperId: string;
  title: string;
  authors: string[];
  year: number;
  venue: string;
  doi: string;
  url: string;
  oaUrl?: string;
  pdfUrl?: string;
  abstract?: string;
  citationCount?: number;
  isOpenAccess?: boolean;
  isSelected: boolean;
  queryUsed?: string;
}

export interface BrainstormingItem {
  id: string;
  label: string;
  roughIdea: string;
  proposedTitle: string;
  problemStatement: string;
  researchGap: string; // User-owned Observed Gap / White Space (never auto-filled by AI)
  researchQuestion: string;
  methodology: string;
  population: string;
  keywords: string[];
  pillars: string[];
  proposedAbstract: string;
  externalRefs: string[]; // Legacy persistent results
  internalRefs: string[]; // Persistent IDs from Internal Library
  sessionStatus?: BrainstormingStatus;
  targetLanguage?: string;
  explorationAngles?: string[];
  titleProposals?: string[];
  keyVariables?: string[];
  investigationQuestions?: string[];
  discussionPillars?: BrainstormingPillar[];
  openalexQueries?: string[];
  recommendedReferences?: BrainstormingRecommendedRef[];
  scratchpadNotes?: string;
  linkedResearchId?: string;
  fieldTranslations?: Record<string, Record<string, string>>;
  brainstormingJsonId?: string;
  storageNodeUrl?: string;
  pillarsCount?: number;
  refsTotalCount?: number;
  refsSelectedCount?: number;
  isFavorite: boolean;
  isUsed: boolean;
  createdAt: string;
  updatedAt: string;
}

// --- PUBLICATION TYPES ---

export enum PublicationStatus {
  DRAFT = 'Draft',
  SUBMITTED = 'Submitted',
  UNDER_REVIEW = 'Under Review',
  REVISION = 'Revision',
  ACCEPTED = 'Accepted',
  PUBLISHED = 'Published',
  REJECTED = 'Rejected'
}

export type PublicationAuthorRole =
  | 'First Author'
  | 'Corresponding Author'
  | 'Co-Author';

export interface PublicationAuthor {
  name: string;
  order: number;
  role: PublicationAuthorRole;
}

export interface PublicationVaultItem {
  id?: string;
  type: 'FILE' | 'LINK';
  fileId?: string;
  url?: string;
  label: string;
  mimeType?: string;
  nodeId?: string;
  nodeUrl?: string;
  sizeBytes?: number;
  createdAt?: string;
  _stagedFile?: File;
  _previewUrl?: string;
}

export interface PublicationItem {
  id: string;
  title: string;
  authors: string[];
  authorList?: PublicationAuthor[];
  type: string; // Journal, Book, Book Chapter, Conference Proceeding, Intellectual Property / HKI, Other
  status: PublicationStatus;
  publisherName: string;
  researchDomain: string;
  affiliation: string;
  indexing: string;
  quartile: string;
  doi: string;
  issn_isbn: string;
  volume: string;
  issue: string;
  pages: string;
  year: string;
  submissionDate: string;
  acceptanceDate: string;
  publicationDate: string;
  brainstormingId?: string;
  libraryId?: string;
  manuscriptLink: string;
  abstract: string;
  keywords: string[];
  remarks: string;
  isFavorite: boolean;
  vaultJsonId?: string;
  vault_items?: PublicationVaultItem[];
  storageNodeUrl?: string;
  createdAt: string;
  updatedAt: string;
}

// --- LITERATURE SEARCH TYPES ---

export interface LiteratureArticle {
  paperId: string;
  libraryItemId?: string;
  title: string;
  authors: { name: string }[];
  year: number;
  doi: string;
  isbn?: string;
  url: string;
  venue: string;
  citationCount: number;
  abstract: string;
  isOpenAccess?: boolean;
  pdfUrl?: string;
  oaUrl?: string;
  oaStatus?: string;
  sourceApi?: string;
}

export type AcademicSearchField = 'all' | 'title' | 'abstract' | 'title_abstract' | 'author';

export type AcademicArticleType = 
  | 'all'
  | 'meta-analysis'
  | 'systematic-review'
  | 'rct'
  | 'review'
  | 'article'
  | 'book'
  | 'dissertation';

export interface PicoQueryCriteria {
  population?: string;
  intervention?: string;
  comparison?: string;
  outcome?: string;
}

export interface SpiderQueryCriteria {
  sample?: string;
  phenomenon?: string;
  design?: string;
  evaluation?: string;
  researchType?: string;
}

export interface PeoQueryCriteria {
  population?: string;
  exposure?: string;
  outcome?: string;
}

export interface AcademicSearchParams {
  query: string;
  yearStart?: number;
  yearEnd?: number;
  page?: number;
  limit?: number;
  openAccessOnly?: boolean;
  sortBy?: 'relevance' | 'publication_date' | 'cited_by_count';
  searchField?: AcademicSearchField;
  articleTypes?: AcademicArticleType[];
  searchMode?: 'standard' | 'pico' | 'spider' | 'peo';
  pico?: PicoQueryCriteria;
  spider?: SpiderQueryCriteria;
  peo?: PeoQueryCriteria;
}

export interface ArchivedArticleItem {
  id: string;
  title: string;
  citationHarvard: string;
  doi: string;
  url: string;
  info: string;
  label: string;
  isFavorite: boolean;
  createdAt: string;
}

export interface ArchivedBookItem {
  id: string;
  title: string;
  citationHarvard: string;
  isbn: string;
  url: string;
  info: string;
  label: string;
  isFavorite: boolean;
  createdAt: string;
}

// --- PROFILE TYPES ---

export interface UserProfile {
  fullName: string;
  photoUrl: string;
  photoFileId: string;
  photoNodeUrl: string;
  birthDate: string;
  address: string;
  email: string;
  phone: string;
  sintaId: string;
  scopusId: string;
  wosId: string;
  googleScholarId: string;
  jobTitle: string;
  affiliation: string;
  uniqueAppId: string;
  socialMedia: string;
}

export interface EducationEntry {
  id: string;
  level: string; // Flexible string (Dropdown + manual)
  institution: string;
  major: string;
  degree: string;
  startYear: string;
  endYear: string;
  status?: string;
}

export interface CareerEntry {
  id: string;
  company: string;
  position: string;
  type: string;
  startDate: string;
  endDate: string;
  location: string;
  description: string;
}

// --- CV ARCHITECT TYPES ---

export enum CVTemplateType {
  MODERN = 'Modern',
  ACADEMIC = 'Academic',
  PROFESSIONAL = 'Professional'
}

export type CVFontStyle =
  | 'modern-sans'
  | 'classic-serif'
  | 'editorial-pairing'
  | 'executive-pairing';

export type CVColorThemeId =
  | 'slate-navy'
  | 'xeenaps-ocean'
  | 'academic-charcoal'
  | 'emerald-forest'
  | 'burgundy-scholar'
  | 'royal-indigo';

export interface CVDocument {
  id: string;
  title: string;
  template: CVTemplateType;
  fontStyle?: CVFontStyle;
  colorTheme?: CVColorThemeId;
  fileId: string;
  storageNodeUrl: string;
  selectedEducationIds: string[];
  selectedCareerIds: string[];
  selectedPublicationIds: string[];
  selectedActivityIds: string[];
  includePhoto: boolean;
  aiSummary: string;
  createdAt: string;
  updatedAt: string;
}

// --- CONSULTATION MODULE TYPES ---

export type ConsultationContextSource = 'consultation' | 'pdf_copilot';

export interface VerbatimEvidenceQuote {
  id: string;
  quote: string;
  pageNumber?: number | null;
  verified: boolean;
  relevanceReason?: string;
  sourceQuery?: string;
  createdAt?: string;
}

export interface ConsultationMessage {
  id: string;
  sender: 'user' | 'ai';
  text: string;
  timestamp: string;
  pageNumber?: number;
  mode?: 'chat' | 'verbatim';
  verbatimQuotes?: VerbatimEvidenceQuote[];
}

export interface ConsultationSession {
  id: string;
  libraryId: string;
  title: string;
  sourceContext: ConsultationContextSource;
  messageCount: number;
  lastMessagePreview: string;
  sessionJsonId?: string;
  nodeId?: string;
  storageNodeUrl?: string;
  sessionSizeBytes?: number;
  messagesJson?: ConsultationMessage[];
  pinnedQuotes?: VerbatimEvidenceQuote[];
  isFavorite: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ConsultationItem {
  id: string;
  collectionId: string;
  question: string;
  answerJsonId: string;
  nodeUrl: string;
  isFavorite: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ConsultationAnswerContent {
  answer: string;
  reasoning?: string;
}

// --- COLLABORATION MODULE TYPES ---

export interface CollaborationItem {
  id: string; // derived from No
  status: string;
  category: string;
  collaboratorName: string;
  startDate: string;
  duration: string;
  endDate: string;
  title: string;
  campaign: string;
  keyword: string;
  images: string[];
  ctaButtonString: string;
  ctaLink: string;
}

// --- TUTORIAL MODULE TYPES ---
export interface TutorialItem {
  id: string;
  category: string;
  title: string;
  link: string;
}

// --- VIP ADS TYPES ---
export interface VipAdItem {
  id: string;
  status: string;
  category: string;
  title: string;
  campaign: string;
  keyword: string;
  images: string[];
  imageUrl: string;
  ctaButtonString: string;
  ctaLink: string;
}

export interface GASResponse<T> {
  status: 'success' | 'error';
  data?: T;
  message?: string;
}

export interface ExtractionResult extends Partial<LibraryItem> {
  fullText?: string;
  chunks?: string[];
  aiSnippet?: string;
}

export interface AppApiKeyItem extends Partial<BaseAuditFields> {
  id: string;
  provider: 'scrapingant' | 'scrapingbee' | 'gemini' | 'groq' | 'openrouter' | 'glm' | 'huggingface' | 'pollinations' | 'zai' | 'zhipu' | 'cerebras';
  key_value: string;
  label: string;
  is_active: boolean;
  notes?: string;
  quota_cache?: {
    plan_name?: string;
    plan_total_credits?: number;
    remained_credits?: number;
    end_date?: string;
    last_checked?: string;
  };
}

export type ImageAspectRatios = '1:1' | '16:9' | '4:3' | '3:2' | '9:16';
export type ImageStylePreset = 'academic' | 'diagram' | 'realistic' | 'illustration' | 'cyberpunk' | '3d-render';

export interface ImageGenerationParams {
  prompt: string;
  aspectRatio?: ImageAspectRatios;
  style?: ImageStylePreset;
  provider?: 'gemini' | 'gemini-hq' | 'zai' | 'huggingface' | 'pollinations' | 'horde' | 'auto';
  apiKey?: string;
  seed?: number;
  width?: number;
  height?: number;
  saveToS3?: boolean;
}

export interface GeneratedImageResult {
  status: 'success' | 'error';
  id: string;
  imageUrl: string;
  thumbnailUrl?: string;
  prompt: string;
  provider: string;
  aspectRatio: string;
  style?: string;
  width?: number;
  height?: number;
  fileId?: string;
  nodeId?: string;
  s3NodeUrl?: string;
  sizeBytes?: number;
  latencyMs?: number;
  message?: string;
}

export interface ScrapingAntUsageInfo {
  plan_name: string;
  start_date?: string;
  end_date?: string;
  plan_total_credits: number;
  remained_credits: number;
  used_credits?: number;
  percentage?: number;
}

export interface ScrapingAntScrapeResult {
  status: 'success' | 'error';
  html?: string;
  text: string;
  extractedText: string;
  creditsCost?: number;
  latencyMs?: number;
  pageTitle?: string;
  detectedIdentifiers?: {
    doi?: string;
    isbn?: string;
    issn?: string;
    pmid?: string;
    arxivId?: string;
  };
  wordCount?: number;
  message?: string;
}

export type ViewState = 'LIBRARY' | 'ADD_ITEM' | 'SETTINGS' | 'AI_CHAT' | 'BRAINSTORMING';