
/**
 * Library Detail View Module Component
 * Xeenaps Modern Architecture
 */
import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
// @ts-ignore
import { useNavigate, useLocation } from 'react-router-dom';
import { LibraryItem, PubInfo, Identifiers, SupportingData, GalleryImageItem, LiteratureArticle, RecommendedVideoData, AudioTrackItem, ConceptVideoItem, ExplanationInsightData, LibraryLearningState, WeakSectionPointer, SourceType } from '@logic/types';
import { 
  XMarkIcon, 
  ChevronLeftIcon,
  ChevronDownIcon,
  EyeIcon,
  ArrowDownTrayIcon,
  BookmarkIcon,
  StarIcon,
  EllipsisVerticalIcon,
  PresentationChartBarIcon,
  ClipboardDocumentListIcon,
  ChatBubbleBottomCenterTextIcon,
  AcademicCapIcon,
  LinkIcon,
  VideoCameraIcon,
  PhotoIcon,
  DocumentDuplicateIcon,
  SparklesIcon,
  ClipboardDocumentCheckIcon,
  ExclamationTriangleIcon,
  HashtagIcon,
  TagIcon,
  BeakerIcon,
  ClockIcon,
  ArrowPathIcon,
  PencilIcon,
  TrashIcon,
  CheckIcon,
  LanguageIcon,
  ChatBubbleLeftRightIcon
} from '@heroicons/react/24/outline';
import { 
  BookmarkIcon as BookmarkSolid, 
  StarIcon as StarSolid
} from '@heroicons/react/24/solid';
import { 
  StickyNote, 
  Microscope, 
  BookOpenCheck, 
  Recycle, 
  Trash, 
  FolderPlus,
  MonitorPlay,
  ListTodo,
  NotebookPen,
  School,
  FileCode,
  Image as LucideImage,
  Pin,
  Maximize2,
  Plus,
  Trash2,
  Quote,
  Save
} from 'lucide-react';
import Swal from 'sweetalert2';
import { XEENAPS_SWAL_CONFIG } from '@logic/utils/swalUtils';
import { showXeenapsToast } from '@logic/utils/toastUtils';
import { formatUserSafeAiError } from '@logic/utils/aiErrorUtils';
import { showXeenapsDeleteConfirm } from '@logic/utils/confirmUtils';
// Fix: Removed non-existent saveLibraryItem and imported Supabase services
import {
  generateCoreExplanationInsights,
  generateLearningOutline,
  generateSubchapterExplanation,
  generateChapterFullExplanation,
} from '@logic/services/explanationInsightService';
import {
  translateExplanationTriage,
  translateExplanationExecutiveSummary,
  translateExplanationCriticalAppraisal,
  translateExplanationTerminology,
  translateExplanationChapter,
  translateExplanationSubchapter,
} from '@logic/services/explanationTranslationService';
import { translateAbstractText } from '@logic/services/abstractTranslationService';
import { SUPPORTED_LANGUAGES } from '@logic/constants';
import {
  saveLibraryItemWithShard,
  patchLibraryItemMetadataInSupabase,
  deleteLibraryItemCompletely,
  fetchLibraryItemByIdFromSupabase,
} from '@logic/services/LibrarySupabaseService';
import {
  isValidS3AssetKey,
  fetchExplanationShard,
  fetchMindmapShard,
  hydrateLibraryItemFromStorage,
  hydrateLibrarySupportingFromStorage,
} from '@logic/services/unifiedStorageService';
import { searchTopRelevantVideo, searchYouTubeVideos } from '@logic/services/youtubeSearchService';
import { searchImages, synthesizeVisualQuery, ImageCandidate } from '@logic/services/imageSearchService';
import { searchAcademicPapers } from '@logic/services/academicSearchService';
import { isSameArticleAsLibraryItem, formatReferenceCitationText } from './utils/libraryReferenceMapper';
import { FormDropdown } from '@ui/components/common/FormComponents';
import { UI_TOKENS } from '@ui/styles/tokens';
import { useSmartDropdownPosition } from '@logic/hooks';
import {
  AccessMode,
  getCurrentSessionStatus,
  SessionStatus,
} from '@logic/services/AccessService';
import { hasModuleAccess } from '@logic/utils/accessModeUtils';
import Header from '@ui/components/layout/Header';
import RelatedQuestion from '@modules/question-bank/RelatedQuestion';
import ConsultationGallery from '@modules/consultation/ConsultationGallery';
import TracerProjectPicker from '@modules/research/Tracer/TracerProjectPicker';
import TeachingSessionPicker from '@modules/teaching/TeachingSessionPicker';
import ContentManagerModal from './ContentManagerModal';
import AddToFolderModal from './components/AddToFolderModal';
import AddToReviewModal from './components/AddToReviewModal';
import LibraryOverviewTab from './components/LibraryOverviewTab';
import LibraryExplanationTab from './components/LibraryExplanationTab';
import LibraryReferencesTab from './components/LibraryReferencesTab';
import {
  MindmapTabSkeleton,
  VisualTabSkeleton,
  VideoTabSkeleton,
  AudioTabSkeleton,
  ReferencesTabSkeleton,
} from './components/LibraryDetailSkeletons';
import { DocumentViewerLoader } from '@ui/components/common/loaders';
import CitationModal from './components/CitationModal';
import { FirstOpenPretestModal } from './components/learning';
import { loadCollectionLearningOverview, markLibraryFirstOpenSeen } from '@logic/services/LibraryLearningService';
import { MindmapExportData, MindmapCustomNodeData } from '@logic/types/mindmapTypes';
import { resolveManifestAsset } from '@logic/services/storageManifestService';
import {
  getS3FileUrl,
  ensureStorageNodesHydrated,
  resolveDocumentSourceForViewer,
  resolvePresignedAssetUrl,
  resolveS3ConfigForFile,
} from '@logic/services/s3StorageService';
import { isItemViewerSupported, ViewerKind } from '@logic/utils/viewerSourceUtils';
import { isDemoLibraryId } from './libraryDemoFixtures';
import { createDemoPdfArrayBuffer } from './utils/demoPdfGenerator';

const LibraryVisualTab = React.lazy(() => import('./components/LibraryVisualTab'));
const LibraryVideoTab = React.lazy(() => import('./components/LibraryVideoTab'));
const LibraryAudioTab = React.lazy(() => import('./components/LibraryAudioTab'));
const LibraryMindmapTab = React.lazy(() => import('./components/LibraryMindmapTab'));
const UnifiedDocumentViewer = React.lazy(() => import('@modules/viewer/UnifiedDocumentViewer'));

const EMPTY_GALLERY_IMAGES: GalleryImageItem[] = [];
const EMPTY_VIDEOS: RecommendedVideoData[] = [];
const EMPTY_CONCEPT_VIDEOS: ConceptVideoItem[] = [];
const EMPTY_AUDIOS: AudioTrackItem[] = [];
const EMPTY_KEYWORDS: string[] = [];
const EMPTY_ABSTRACT_TRANSLATIONS: Record<string, string> = {};
const EMPTY_STRUCTURED_REFERENCES: LiteratureArticle[] = [];
const EMPTY_LEGACY_REFERENCES: string[] = [];

type ExplanationSnapshot = {
  summary: string;
  strength: string;
  weakness: string;
  researchMethodology: string;
  unfamiliarTerminology: string;
  quickTipsForYou: string;
  explanationInsight?: ExplanationInsightData;
  supportingExplanationInsight?: ExplanationInsightData;
  explanationJsonId?: string;
  _explanationHydrated?: boolean;
};

const extractExplanationSnapshot = (target: LibraryItem): ExplanationSnapshot => ({
  summary: target.summary || '',
  strength: target.strength || '',
  weakness: target.weakness || '',
  researchMethodology: target.researchMethodology || '',
  unfamiliarTerminology: target.unfamiliarTerminology || '',
  quickTipsForYou: target.quickTipsForYou || '',
  explanationInsight: target.explanationInsight,
  supportingExplanationInsight: target.supportingReferences?.explanationInsight,
  explanationJsonId: target.explanationJsonId,
  _explanationHydrated: target._explanationHydrated,
});

const buildExplanationSignature = (target: LibraryItem): string => {
  const insight = target.explanationInsight || target.supportingReferences?.explanationInsight || null;
  return JSON.stringify({
    summary: target.summary || '',
    strength: target.strength || '',
    weakness: target.weakness || '',
    researchMethodology: target.researchMethodology || '',
    unfamiliarTerminology: target.unfamiliarTerminology || '',
    quickTipsForYou: target.quickTipsForYou || '',
    explanationInsight: insight,
  });
};

interface LibraryDetailViewProps {
  item: LibraryItem;
  onClose: () => void;
  isLoading?: boolean;
  isMobileSidebarOpen?: boolean;
  onRefresh?: () => Promise<void>;
  onUpdateOptimistic?: (updatedItem: LibraryItem) => void;
  onDeleteOptimistic?: (id: string) => void;
  isLocalOverlay?: boolean;
  autoOpenPerformance?: boolean;
  tourDemoState?: {
    isActive: boolean;
    activeStepId: string | null;
  };
}

/**
 * Tooltip Component for Premium Hover Effect
 */
const MiniTooltip: React.FC<{ text: string }> = ({ text }) => (
  <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 px-3 py-1.5 bg-[#004A74] text-white text-[9px] font-black uppercase tracking-widest rounded-lg shadow-xl opacity-0 group-hover:opacity-100 pointer-events-none transition-all duration-300 translate-y-1 group-hover:translate-y-0 whitespace-nowrap z-[100]">
    {text}
    <div className="absolute top-full left-1/2 -translate-x-1/2 border-4 border-transparent border-t-[#004A74]"></div>
  </div>
);



/**
 * Image Selector / Finder Modal Component for Dual Coding Integration
 */
const ImageSelectorModal: React.FC<{
  item: LibraryItem;
  keywords: string[];
  pinnedImages: GalleryImageItem[];
  onTogglePin: (candidate: ImageCandidate) => void;
  onClose: () => void;
}> = ({ item, keywords, pinnedImages, onTogglePin, onClose }) => {
  const [query, setQuery] = useState(() => synthesizeVisualQuery(item.title, keywords, 'diagram'));
  const [source, setSource] = useState<'all' | 'wikimedia' | 'ddg'>('all');
  const [candidates, setCandidates] = useState<ImageCandidate[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [previewImg, setPreviewImg] = useState<ImageCandidate | null>(null);

  const performSearch = async (targetQuery?: string) => {
    const q = (targetQuery !== undefined ? targetQuery : query).trim();
    if (!q) return;
    setIsSearching(true);
    try {
      const res = await searchImages({
        query: q,
        keywords,
        source,
        limit: 20
      });
      setCandidates(res.candidates);
      if (res.candidates.length === 0) {
        showXeenapsToast('info', 'No images found for this query.');
      }
    } catch {
      showXeenapsToast('error', 'Failed to load visuals.');
    } finally {
      setIsSearching(false);
    }
  };

  useEffect(() => {
    performSearch();
  }, []);

  return (
    <div className="fixed inset-0 xeenaps-modal-overlay flex items-end sm:items-center justify-center p-2 sm:p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-300">
      <div className="bg-white rounded-2xl sm:rounded-3xl w-full max-w-4xl shadow-2xl relative border border-slate-200 flex flex-col max-h-modal overflow-hidden">
        {/* Header */}
        <div className="px-4 sm:px-6 py-4 bg-primary text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-secondary text-primary flex items-center justify-center shadow-sm shrink-0">
              <LucideImage className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="font-bold text-base text-white truncate">Visual & Diagram Finder</h3>
              <p className="text-xs font-medium text-secondary truncate">Dual Coding Theory Visual Library</p>
            </div>
          </div>
          <button 
            type="button"
            onClick={onClose} 
            className="min-h-11 min-w-11 inline-flex items-center justify-center text-white/80 hover:text-white hover:bg-white/10 rounded-xl transition-colors cursor-pointer shrink-0"
            aria-label="Close"
          >
            <XMarkIcon className="w-5 h-5" />
          </button>
        </div>

        {/* Search Controls */}
        <div className="p-4 sm:p-5 border-b border-slate-200 bg-slate-50/70 space-y-3 shrink-0">
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') performSearch(); }}
              placeholder="Cari diagram, bagan, ilustrasi ilmiah..."
              className="flex-1 min-w-0 min-h-11 px-3.5 py-2 bg-white border border-slate-200 rounded-xl text-base font-normal text-primary placeholder:text-slate-400 outline-none focus:border-primary"
            />
            <button
              type="button"
              onClick={() => performSearch()}
              disabled={isSearching}
              className="min-h-11 px-5 py-2 bg-primary text-white text-sm font-bold rounded-xl shadow-sm hover:bg-primary-dark transition-colors inline-flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer shrink-0"
            >
              {isSearching ? <ArrowPathIcon className="w-4 h-4 animate-spin shrink-0" /> : <SparklesIcon className="w-4 h-4 shrink-0" />}
              <span>{isSearching ? 'Mencari...' : 'Cari'}</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-1 bg-white p-1 rounded-xl border border-slate-200">
              <button
                type="button"
                onClick={() => { setSource('all'); }}
                className={`min-h-10 px-3 py-1.5 rounded-lg text-sm font-semibold transition-colors cursor-pointer ${
                  source === 'all' ? 'bg-primary text-white shadow-sm' : 'text-slate-600 hover:text-primary'
                }`}
              >
                Semua
              </button>
              <button
                type="button"
                onClick={() => { setSource('wikimedia'); }}
                className={`min-h-10 px-3 py-1.5 rounded-lg text-sm font-semibold transition-colors cursor-pointer ${
                  source === 'wikimedia' ? 'bg-primary text-white shadow-sm' : 'text-slate-600 hover:text-primary'
                }`}
              >
                Wikimedia
              </button>
              <button
                type="button"
                onClick={() => { setSource('ddg'); }}
                className={`min-h-10 px-3 py-1.5 rounded-lg text-sm font-semibold transition-colors cursor-pointer ${
                  source === 'ddg' ? 'bg-primary text-white shadow-sm' : 'text-slate-600 hover:text-primary'
                }`}
              >
                Web Images
              </button>
            </div>
            <span className="text-xs font-semibold text-slate-500">
              Ter-pin: <strong className="text-primary">{pinnedImages.length}</strong> gambar
            </span>
          </div>
        </div>

        {/* Results Gallery */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 custom-scrollbar">
          {isSearching ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
              {[...Array(8)].map((_, i) => (
                <div key={i} className="aspect-video bg-slate-100 rounded-2xl animate-pulse" />
              ))}
            </div>
          ) : candidates.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
              {candidates.map((c) => {
                const isPinned = pinnedImages.some(img => img.id === c.id || img.url === c.url);
                return (
                  <div
                    key={c.id}
                    className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm flex flex-col group hover:shadow-md transition-all"
                  >
                    <div 
                      className="aspect-video bg-slate-100 relative overflow-hidden cursor-pointer flex items-center justify-center"
                      onClick={() => setPreviewImg(c)}
                    >
                      <img
                        src={c.thumbnailUrl || c.url}
                        alt={c.title}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                        loading="lazy"
                      />
                      {isPinned && (
                        <div className="absolute top-1.5 right-1.5 px-2 py-0.5 bg-secondary text-primary text-xs font-bold rounded-md shadow-sm flex items-center gap-1">
                          <Pin className="w-3 h-3 fill-current" />
                          <span>Pinned</span>
                        </div>
                      )}
                    </div>
                    <div className="p-3 flex-1 flex flex-col justify-between space-y-2.5">
                      <p className="text-xs font-semibold text-primary line-clamp-2 leading-snug" title={c.title}>
                        {c.title}
                      </p>
                      <button
                        type="button"
                        onClick={() => onTogglePin(c)}
                        className={`w-full min-h-10 py-2 px-3 rounded-xl text-sm font-semibold transition-colors flex items-center justify-center cursor-pointer shadow-sm ${
                          isPinned
                            ? 'bg-secondary text-primary hover:bg-secondary-dark'
                            : 'bg-primary text-white hover:bg-primary-dark'
                        }`}
                      >
                        <span>{isPinned ? 'Terpasang (Pinned)' : 'Pin ke Library'}</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="py-16 text-center space-y-2">
              <LucideImage className="w-10 h-10 text-slate-300 mx-auto" />
              <p className="text-sm font-semibold text-slate-500">Tidak ada gambar yang ditemukan. Coba ketikkan kata kunci lain.</p>
            </div>
          )}
        </div>

        {/* Modal Lightbox Preview if selected */}
        {previewImg && (
          <div className="absolute inset-0 z-50 bg-slate-950/90 flex flex-col p-4 animate-in fade-in">
            <div className="flex justify-between items-center gap-3 text-white pb-3">
              <span className="text-sm font-bold truncate flex-1">{previewImg.title}</span>
              <button 
                type="button"
                onClick={() => setPreviewImg(null)}
                className="min-h-11 min-w-11 inline-flex items-center justify-center bg-white/15 hover:bg-white/25 text-white rounded-xl cursor-pointer shrink-0"
                aria-label="Close preview"
              >
                <XMarkIcon className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 flex items-center justify-center overflow-hidden">
              <img src={previewImg.url} alt={previewImg.title} className="max-h-full max-w-full object-contain rounded-xl" />
            </div>
          </div>
        )}

        {/* Footer */}
        <div className="p-4 bg-slate-50 border-t border-slate-200 flex justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="min-h-11 px-5 py-2 bg-primary text-white text-sm font-bold rounded-xl hover:bg-primary-dark transition-colors cursor-pointer"
          >
            Selesai
          </button>
        </div>
      </div>
    </div>
  );
};

/**
 * Helper to safely format dates from ISO or raw strings.
 */
const formatDate = (dateStr: any) => {
  if (!dateStr || dateStr === 'N/A' || dateStr === 'Unknown') return null;
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) {
      if (/^\d{4}$/.test(String(dateStr).trim())) return dateStr;
      return null;
    }
    const day = d.getDate().toString().padStart(2, '0');
    const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const month = months[d.getMonth()];
    const year = d.getFullYear();
    if (String(dateStr).includes('T00:00:00') || String(dateStr).length < 10) return year.toString();
    return `${day} ${month} ${year}`;
  } catch (e) {
    return null;
  }
};

/**
 * Helper to format creation/update time in "DD Mmm YYYY hh:mm"
 */
const formatTimeMeta = (dateStr: string) => {
  if (!dateStr) return "-";
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return "-";
    const day = d.getDate().toString().padStart(2, '0');
    const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const month = months[d.getMonth()];
    const year = d.getFullYear();
    const hours = d.getHours().toString().padStart(2, '0');
    const minutes = d.getMinutes().toString().padStart(2, '0');
    return `${day} ${month} ${year} ${hours}:${minutes}`;
  } catch {
    return "-";
  }
};

/**
 * Helper to parse dynamic JSON fields
 */
const parseJsonField = (field: any, defaultValue: any = {}) => {
  if (!field) return defaultValue;
  if (typeof field === 'object' && !Array.isArray(field)) return field;
  try {
    const parsed = typeof field === 'string' ? JSON.parse(field) : field;
    return parsed || defaultValue;
  } catch (e) {
    return defaultValue;
  }
};

/**
 * Enhanced List Component with Primary Circle and Yellow Text
 * MODIFIED: Supports Narrative HTML blocks without numeric markers if complex tags are detected.
 */
const ElegantList: React.FC<{ text?: any; className?: string; isLoading?: boolean }> = ({ text, className = "", isLoading }) => {
  if (isLoading) {
    return (
      <div className="space-y-3">
        {[...Array(3)].map((_, i) => (
          <div key={i} className="flex gap-3 items-center">
            <div className="w-6 h-6 rounded-full skeleton shrink-0" />
            <div className="h-4 w-full skeleton rounded-lg" />
          </div>
        ))}
      </div>
    );
  }

  if (text === null || text === undefined || text === 'N/A') return null;
  
  // NARRATIVE DETECTION: If text is standard paragraphs without newline/bullet list structure
  const isNarrative = typeof text === 'string' && !text.includes('\n') && !text.includes('•') && (text.includes('<span') || text.includes('<b') || text.length > 500);

  if (isNarrative) {
    return (
      <div 
        className={`text-sm leading-relaxed text-[#004A74] font-medium ${className}`} 
        dangerouslySetInnerHTML={{ __html: text }} 
      />
    );
  }

  let items: string[] = [];
  if (Array.isArray(text)) {
    items = text.map(i => String(i).trim()).filter(Boolean);
  } else if (typeof text === 'string') {
    const trimmedText = text.trim();
    if (trimmedText === '') return null;
    items = trimmedText.split(/\n|(?=\d+\.)|(?=•)/)
      .map(i => i.replace(/^\d+\.\s*|•\s*/, '').trim())
      .filter(Boolean);
  } else {
    const strVal = String(text).trim();
    if (strVal === '') return null;
    items = [strVal];
  }

  if (items.length === 0) return null;

  if (items.length === 1 && typeof text === 'string' && !text.match(/\n|(?=\d+\.)|(?=•)/)) {
    return (
      <div className={`text-sm leading-relaxed text-[#004A74] font-medium ${className}`} dangerouslySetInnerHTML={{ __html: text }} />
    );
  }

  return (
    <ol className={`space-y-3 list-none ${className}`}>
      {items.map((item, idx) => (
        <li key={idx} className="flex gap-3 items-start group">
          <span className="flex-shrink-0 w-6 h-6 rounded-full bg-[#004A74] text-[#FED400] text-[10px] font-black flex items-center justify-center shadow-sm">
            {idx + 1}
          </span>
          <span className="text-sm text-[#004A74]/90 leading-relaxed font-semibold" dangerouslySetInnerHTML={{ __html: item }} />
        </li>
      ))}
    </ol>
  );
};

 /**
 * SelectionPopover component - Interactive Floating Highlighter & Style Customizer
 */
interface SelectionState {
  sectionName: string;
  text: string;
  range: Range;
  clientX: number;
  clientY: number;
}

const SelectionPopover: React.FC<{
  state: SelectionState;
  onClose: () => void;
  onApply: (
    hlColor: string,
    txtColor: string,
    bold: boolean,
    italic: boolean,
    underline: boolean,
    note: string
  ) => void;
}> = ({ state, onClose, onApply }) => {
  const [highlightColor, setHighlightColor] = useState('#FED400');
  const [textColor, setTextColor] = useState('#004A74');
  const [isBold, setIsBold] = useState(false);
  const [isItalic, setIsItalic] = useState(false);
  const [isUnderline, setIsUnderline] = useState(false);
  const [noteText, setNoteText] = useState('');
  
  // Custom states for the horizontal choice tabs (Highlight, Text Color, TextFormat, Input)
  const [activeTab, setActiveTab] = useState<'highlight' | 'textColor' | 'format' | 'note' | null>(null);

  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.style.height = `${Math.min(textareaRef.current.scrollHeight, 120)}px`;
    }
  }, [noteText, activeTab]);

  const colors = [
    { name: 'Kuning', value: '#FED400' },
    { name: 'Hijau', value: '#86EFAC' },
    { name: 'Biru', value: '#93C5FD' },
    { name: 'Merah', value: '#FCA5A5' },
    { name: 'Oranye', value: '#FDBA74' },
    { name: 'Bening', value: 'transparent' },
  ];

  const textColors = [
    { name: 'Gelap', value: '#004A74' },
    { name: 'Merah', value: '#EF4444' },
    { name: 'Hijau', value: '#10B981' },
    { name: 'Hitam', value: '#000000' },
    { name: 'Putih', value: '#FFFFFF' },
  ];

  return (
    <div 
      className="fixed z-[10005] bg-white rounded-3xl border border-gray-150 shadow-2xl p-4 w-80 animate-in fade-in duration-150 zoom-in-95 pointer-events-auto font-sans"
      style={window.innerWidth < 768 ? {
        left: '50%',
        transform: 'translateX(-50%)',
        bottom: '24px',
        top: 'auto'
      } : {
        left: `${Math.max(16, Math.min(window.innerWidth - 336, state.clientX - 160))}px`,
        top: `${Math.max(16, Math.min(window.innerHeight - 340, state.clientY - 120))}px`
      }}
      onMouseDown={(e) => e.stopPropagation()}
      onMouseUp={(e) => e.stopPropagation()}
    >
      <div className="flex items-center justify-between mb-3 pb-1.5 border-b border-gray-50">
        <span className="text-[9px] font-black uppercase text-[#004A74]/50 tracking-wider">Format Selection</span>
        <button 
          onClick={onClose} 
          className="text-gray-400 hover:text-gray-600 rounded-full hover:bg-gray-50 p-1 transition-all cursor-pointer"
        >
          <XMarkIcon className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Sleek Horizontal Choice Tabs */}
      <div className="flex items-center gap-1.5 bg-gray-50 p-1.5 rounded-2xl mb-3">
        <button
          type="button"
          onClick={() => setActiveTab(activeTab === 'highlight' ? null : 'highlight')}
          className={`flex-1 py-1 px-0.5 rounded-xl text-[9px] font-black uppercase tracking-wider transition-all flex flex-col items-center justify-center gap-1 min-h-[42px] cursor-pointer ${
            activeTab === 'highlight' ? 'bg-[#004A74] text-[#FED400] shadow-sm' : 'hover:bg-white text-gray-500 hover:text-[#004A74]'
          }`}
        >
          <span className="w-3 h-3 rounded-full border border-gray-300 shadow-sm animate-in zoom-in duration-100" style={{ backgroundColor: highlightColor === 'transparent' ? '#E5E7EB' : highlightColor }} />
          Highlight
        </button>

        <button
          type="button"
          onClick={() => setActiveTab(activeTab === 'textColor' ? null : 'textColor')}
          className={`flex-1 py-1 px-0.5 rounded-xl text-[9px] font-black uppercase tracking-wider transition-all flex flex-col items-center justify-center gap-1 min-h-[42px] cursor-pointer ${
            activeTab === 'textColor' ? 'bg-[#004A74] text-[#FED400] shadow-sm' : 'hover:bg-white text-gray-500 hover:text-[#004A74]'
          }`}
        >
          <span className="w-3 h-3 rounded-full border border-gray-300 shadow-sm animate-in zoom-in duration-100" style={{ backgroundColor: textColor }} />
          TextColor
        </button>

        <button
          type="button"
          onClick={() => setActiveTab(activeTab === 'format' ? null : 'format')}
          className={`flex-1 py-1 px-0.5 rounded-xl text-[9px] font-black uppercase tracking-wider transition-all flex flex-col items-center justify-center gap-1 min-h-[42px] cursor-pointer ${
            activeTab === 'format' ? 'bg-[#004A74] text-[#FED400] shadow-sm' : 'hover:bg-white text-gray-500 hover:text-[#004A74]'
          }`}
        >
          <span className="text-[10px] font-bold leading-none select-none">B/I/U</span>
          TextFormat
        </button>

        <button
          type="button"
          onClick={() => setActiveTab(activeTab === 'note' ? null : 'note')}
          className={`flex-1 py-1 px-0.5 rounded-xl text-[9px] font-black uppercase tracking-wider transition-all flex flex-col items-center justify-center gap-1 min-h-[42px] cursor-pointer ${
            activeTab === 'note' ? 'bg-[#004A74] text-[#FED400] shadow-sm' : 'hover:bg-white text-gray-500 hover:text-[#004A74]'
          }`}
        >
          <StickyNote className="w-3.5 h-3.5 shrink-0" />
          Input
        </button>
      </div>

      <div className="space-y-3">
        {/* Dynamic Inner Panels relative to selected tabs */}
        {activeTab === 'highlight' && (
          <div className="animate-in slide-in-from-top-1 duration-150 p-2.5 bg-gray-50/70 border border-gray-100 rounded-2xl">
            <label className="text-[8px] font-black uppercase text-gray-400 tracking-wider block mb-1.5">Pilih Warna Highlight:</label>
            <div className="flex items-center gap-2 flex-wrap">
              {colors.map(c => (
                <button
                  key={c.name}
                  type="button"
                  onClick={() => setHighlightColor(c.value)}
                  className={`w-6 h-6 rounded-full border transition-all cursor-pointer ${
                    highlightColor === c.value ? 'border-[#004A74] scale-110 ring-2 ring-[#004A74]/20' : 'border-gray-300 hover:scale-105'
                  }`}
                  style={{ backgroundColor: c.value === 'transparent' ? '#F3F4F6' : c.value }}
                  title={c.name}
                />
              ))}
              <div className="relative w-6 h-6 rounded-full border border-gray-300 overflow-hidden shrink-0 cursor-pointer flex items-center justify-center bg-gray-50 hover:scale-105 transition-all">
                <input 
                  type="color" 
                  value={highlightColor.startsWith('#') ? highlightColor : '#FED400'} 
                  onChange={(e) => setHighlightColor(e.target.value)} 
                  className="absolute inset-0 opacity-0 w-full h-full cursor-pointer"
                  title="Warna Kustom"
                />
                <span className="text-[9px] font-black text-gray-400">#</span>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'textColor' && (
          <div className="animate-in slide-in-from-top-1 duration-150 p-2.5 bg-gray-50/70 border border-gray-100 rounded-2xl">
            <label className="text-[8px] font-black uppercase text-gray-400 tracking-wider block mb-1.5">Pilih Warna Teks:</label>
            <div className="flex items-center gap-2 flex-wrap">
              {textColors.map(c => (
                <button
                  key={c.name}
                  type="button"
                  onClick={() => setTextColor(c.value)}
                  className={`w-6 h-6 rounded-full border transition-all cursor-pointer ${
                    textColor === c.value ? 'border-[#004A74] scale-110 ring-2 ring-[#004A74]/20' : 'border-gray-300 hover:scale-105'
                  }`}
                  style={{ backgroundColor: c.value }}
                  title={c.name}
                />
              ))}
              <div className="relative w-6 h-6 rounded-full border border-gray-300 overflow-hidden shrink-0 cursor-pointer flex items-center justify-center bg-gray-50 hover:scale-105 transition-all">
                <input 
                  type="color" 
                  value={textColor.startsWith('#') ? textColor : '#004A74'} 
                  onChange={(e) => setTextColor(e.target.value)} 
                  className="absolute inset-0 opacity-0 w-full h-full cursor-pointer"
                  title="Teks Kustom"
                />
                <span className="text-[9px] font-black text-gray-400">T</span>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'format' && (
          <div className="animate-in slide-in-from-top-1 duration-150 p-2.5 bg-gray-50/70 border border-gray-100 rounded-2xl">
            <label className="text-[8px] font-black uppercase text-gray-400 tracking-wider block mb-1.5">Format Gaya Font:</label>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setIsBold(!isBold)}
                className={`w-9 h-9 rounded-xl font-black text-xs transition-all cursor-pointer ${
                  isBold ? 'bg-[#004A74] text-[#FED400]' : 'bg-white text-gray-500 hover:bg-gray-100 border border-gray-200'
                }`}
                title="Sangat Tebal (Bold)"
              >
                B
              </button>
              <button
                type="button"
                onClick={() => setIsItalic(!isItalic)}
                className={`w-9 h-9 rounded-xl font-black italic text-xs transition-all cursor-pointer ${
                  isItalic ? 'bg-[#004A74] text-[#FED400]' : 'bg-white text-gray-500 hover:bg-gray-100 border border-gray-200'
                }`}
                title="Miring (Italic)"
              >
                I
              </button>
              <button
                type="button"
                onClick={() => setIsUnderline(!isUnderline)}
                className={`w-9 h-9 rounded-xl font-black underline text-xs transition-all cursor-pointer ${
                  isUnderline ? 'bg-[#004A74] text-[#FED400]' : 'bg-white text-gray-500 hover:bg-gray-100 border border-[#FED400]'
                }`}
                title="Garis Bawah (Underline)"
              >
                U
              </button>
            </div>
          </div>
        )}

        {activeTab === 'note' && (
          <div className="animate-in slide-in-from-top-1 duration-150 p-2.5 bg-gray-50/70 border border-gray-100 rounded-2xl">
            <label className="text-[8px] font-black uppercase text-gray-400 tracking-wider block mb-1.5">Tulis Catatan (Expandable):</label>
            <div className="relative font-sans">
              <textarea
                ref={textareaRef}
                value={noteText}
                onChange={(e) => setNoteText(e.target.value)}
                placeholder="Tulis catatan lengkap di sini..."
                className="w-full pl-7 pr-3 py-2 bg-white border border-gray-200 rounded-xl text-xs font-semibold focus:border-[#004A74] text-[#004A74] outline-none resize-none transition-all duration-150 min-h-[60px]"
                rows={2}
                onKeyDown={(e) => e.stopPropagation()}
              />
              <StickyNote className="absolute left-2 top-3 w-3.5 h-3.5 text-gray-400" />
            </div>
          </div>
        )}

        <div className="pt-2 flex justify-end gap-1.5 border-t border-gray-100">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-1.5 rounded-xl bg-gray-100 hover:bg-gray-200 text-[10px] font-bold text-gray-600 transition-all cursor-pointer"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={() => onApply(highlightColor, textColor, isBold, isItalic, isUnderline, noteText)}
            className="px-4.5 py-1.5 rounded-xl bg-[#004A74] text-[#FED400] text-[10px] font-black uppercase tracking-wider hover:scale-105 active:scale-95 transition-all cursor-pointer"
          >
            Terapkan
          </button>
        </div>
      </div>
    </div>
  );
};

const LibraryDetailView: React.FC<LibraryDetailViewProps> = ({ item, onClose, isLoading, isMobileSidebarOpen, onRefresh, onUpdateOptimistic, onDeleteOptimistic, isLocalOverlay, autoOpenPerformance, tourDemoState }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const isTourDemoActive = Boolean(tourDemoState?.isActive);
  const [accessMode, setAccessMode] = useState<AccessMode>(
    () => getCurrentSessionStatus().accessMode || 'pro'
  );

  useEffect(() => {
    const handleAuthUpdated = (e: Event) => {
      const detail = (e as CustomEvent<SessionStatus>).detail;
      if (detail?.accessMode) {
        setAccessMode(detail.accessMode);
      }
    };
    window.addEventListener('xeenaps-auth-updated', handleAuthUpdated);
    return () => {
      window.removeEventListener('xeenaps-auth-updated', handleAuthUpdated);
    };
  }, []);

  const canAccessQuestionBank = hasModuleAccess('question-bank', accessMode);
  const canAccessReview = hasModuleAccess('literature-review', accessMode);
  const canAccessResearch = hasModuleAccess('research', accessMode);
  const canAccessTeaching = hasModuleAccess('teaching', accessMode);

  const [isXlViewport, setIsXlViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1280 : true
  );
  const [demoHighlightTarget, setDemoHighlightTarget] = useState<
    'cite' | 'eye' | 'download' | 'bookmark-favorite' | null
  >(null);
  const [isMenuOpen, setIsMenuOpen] = useState(
    () => Boolean(tourDemoState?.isActive && tourDemoState.activeStepId === 'library-detail-more-menu')
  );
  const [showCiteModal, setShowCiteModal] = useState(
    () => Boolean(tourDemoState?.isActive && tourDemoState.activeStepId === 'library-detail-cite-modal')
  );
  const [showFirstOpenModal, setShowFirstOpenModal] = useState(
    () => Boolean(tourDemoState?.isActive && tourDemoState.activeStepId === 'library-learning-pretest')
  );
  const [isMarkingFirstOpen, setIsMarkingFirstOpen] = useState(false);
  const [learningState, setLearningState] = useState<LibraryLearningState | null>(null);
  const [isLoadingLearningOverview, setIsLoadingLearningOverview] = useState(false);
  const [focusedWeakSection, setFocusedWeakSection] = useState<
    (WeakSectionPointer & { nonce?: number }) | null
  >(null);
  const firstOpenTriggeredIdsRef = useRef<Set<string>>(new Set());
  const [isAddToFolderOpen, setIsAddToFolderOpen] = useState(false);
  const [showQuestions, setShowQuestions] = useState(false); 
  const [showConsultations, setShowConsultations] = useState(false); 
  const [showPdfViewer, setShowPdfViewer] = useState(false);
  const [pdfViewerKind, setPdfViewerKind] = useState<ViewerKind>('pdf');
  const [pdfViewerSource, setPdfViewerSource] = useState<string | ArrayBuffer | null>(null);
  const [pdfViewerTarget, setPdfViewerTarget] = useState<{
    initialPage?: number;
    targetQuote?: string;
    targetTopic?: string;
  } | null>(null);
  const demoPdfBufferRef = useRef<ArrayBuffer | null>(null);
  const wasTourDemoActiveRef = useRef(isTourDemoActive);
  const getDemoPdfBuffer = useCallback((): ArrayBuffer => {
    if (!demoPdfBufferRef.current) {
      demoPdfBufferRef.current = createDemoPdfArrayBuffer();
    }
    return demoPdfBufferRef.current;
  }, []);
  const [isEyeMenuOpen, setIsEyeMenuOpen] = useState(
    () => Boolean(
      tourDemoState?.isActive &&
      tourDemoState.activeStepId === 'library-detail-open-viewer' &&
      (typeof window === 'undefined' || window.innerWidth >= 1280)
    )
  );
  const [isTabMenuOpen, setIsTabMenuOpen] = useState(false);
  const [isActionMenuOpen, setIsActionMenuOpen] = useState(
    () => Boolean(
      tourDemoState?.isActive &&
      typeof window !== 'undefined' &&
      window.innerWidth < 1280 &&
      (tourDemoState.activeStepId === 'library-detail-cite' ||
        tourDemoState.activeStepId === 'library-detail-open-viewer' ||
        tourDemoState.activeStepId === 'library-detail-download' ||
        tourDemoState.activeStepId === 'library-detail-bookmark-favorite')
    )
  );
  const eyeMenuRef = useRef<HTMLDivElement>(null); 
  const tabMenuRef = useRef<HTMLDivElement>(null);
  const actionMenuRef = useRef<HTMLDivElement>(null);
  const eyeDropdownRef = useRef<HTMLDivElement>(null);
  const tabDropdownRef = useRef<HTMLDivElement>(null);
  const actionDropdownRef = useRef<HTMLDivElement>(null);
  const moreDropdownRef = useRef<HTMLDivElement>(null);

  // Selection & Annotations state
  const [selectionState, setSelectionState] = useState<SelectionState | null>(null);
  const [hoveredNote, setHoveredNote] = useState<{ text: string; x: number; y: number } | null>(null);

  const handleTextSelection = (sectionName: string) => {
    const selection = window.getSelection();
    if (!selection || selection.isCollapsed || selection.rangeCount === 0) {
      return;
    }
    const text = selection.toString().trim();
    if (text.length === 0) {
      return;
    }

    const range = selection.getRangeAt(0);
    const container = document.getElementById(`section-container-${sectionName}`);
    if (container && container.contains(range.commonAncestorContainer)) {
      const rect = range.getBoundingClientRect();
      setSelectionState({
        sectionName,
        text,
        range,
        clientX: rect.left + rect.width / 2,
        clientY: rect.top - 12
      });
    }
  };

  const getSectionHtml = (sectionName: string, container: HTMLElement) => {
    if (sectionName === 'summary') {
      return container.innerHTML;
    }
    const itemSpans = Array.from(container.querySelectorAll('.leading-relaxed.font-semibold'));
    if (itemSpans.length > 0) {
      return itemSpans.map(s => s.innerHTML).join('\n');
    }
    return container.innerHTML;
  };

  const handleApplyHighlight = async (
    hlColor: string,
    txtColor: string,
    bold: boolean,
    italic: boolean,
    underline: boolean,
    note: string
  ) => {
    if (!selectionState) return;

    const { range, sectionName } = selectionState;
    const span = document.createElement('span');
    span.className = 'xeenaps-highlight relative cursor-pointer border-b border-dashed border-[#004A74] shadow-sm transition-all duration-200';
    
    let styles = [];
    if (hlColor && hlColor !== 'transparent') styles.push(`background-color: ${hlColor} !important`);
    if (txtColor) styles.push(`color: ${txtColor} !important`);
    if (bold) styles.push(`font-weight: bold !important`);
    if (italic) styles.push(`font-style: italic !important`);
    if (underline) styles.push(`text-decoration: underline !important`);
    
    span.style.cssText = styles.join('; ');
    
    if (note.trim()) {
      span.setAttribute('data-note', note.trim());
    }

    try {
      const contents = range.extractContents();
      span.appendChild(contents);
      range.insertNode(span);
      
      window.getSelection()?.removeAllRanges();
      setSelectionState(null);

      const container = document.getElementById(`section-container-${sectionName}`);
      if (container) {
        const newHtml = getSectionHtml(sectionName, container);
        await handleSaveSection(sectionName, newHtml);
      }
    } catch (error) {
      console.error('Failed to apply selection:', error);
      showXeenapsToast('error', 'Failed to format selected text.');
    }
  };

  const handleSaveSection = async (sectionName: string, newHtml: string) => {
    const previousItem = await ensureHydratedBase(currentItemRef.current);
    const updatedItem: LibraryItem = {
      ...previousItem,
      [sectionName]: newHtml,
      _explanationHydrated: true,
      updatedAt: new Date().toISOString()
    };

    stageExplanationDraft(updatedItem);
    showXeenapsToast('info', 'Highlight staged. Click Save Changes to sync.');
  };

  const handleContainerMouseOver = (e: React.MouseEvent) => {
    const target = (e.target as HTMLElement).closest('.xeenaps-highlight');
    if (target) {
      const note = target.getAttribute('data-note');
      if (note) {
        const rect = target.getBoundingClientRect();
        setHoveredNote({
          text: note,
          x: rect.left + rect.width / 2,
          y: rect.top - 8
        });
      }
    }
  };

  const handleContainerMouseOut = (e: React.MouseEvent) => {
    const target = (e.target as HTMLElement).closest('.xeenaps-highlight');
    if (target) {
      setHoveredNote(null);
    }
  };

  const handleContainerClick = (e: React.MouseEvent) => {
    const target = (e.target as HTMLElement).closest('.xeenaps-highlight');
    if (target) {
      e.stopPropagation();
      setSelectionState(null);

      const note = target.getAttribute('data-note');
      const sectionElement = target.closest('[id^="section-container-"]');
      const sectionName = sectionElement ? sectionElement.id.replace('section-container-', '') : '';

      Swal.fire({
        ...XEENAPS_SWAL_CONFIG,
        title: "Highlight Options",
        html: `
          <div class="space-y-4">
            ${note ? `
              <div class="text-left font-sans">
                <span class="text-[9px] font-black uppercase text-gray-400 tracking-widest block mb-1">Saved Note:</span>
                <div class="p-3 border-l-4 border-[#004A74] bg-[#004A74]/5 rounded-r-xl text-[#004A74] text-xs font-semibold leading-relaxed">${note}</div>
              </div>
            ` : '<p class="text-xs text-gray-500 font-semibold text-center">This text is highlighted without a note.</p>'}
            <p class="text-[10px] font-bold text-gray-400 text-center">Choose an action for this highlight:</p>
          </div>
        `,
        icon: "info",
        showCancelButton: true,
        showDenyButton: true,
        confirmButtonText: "Close",
        denyButtonText: "Remove Highlight",
        cancelButtonText: "Edit Note",
        confirmButtonColor: "#004A74",
        denyButtonColor: "#EF4444",
      }).then(async (result) => {
        if (result.isDenied) {
          const parent = target.parentNode;
          if (parent) {
            while (target.firstChild) {
              parent.insertBefore(target.firstChild, target);
            }
            parent.removeChild(target);
          }
          showXeenapsToast('success', 'Highlight removed!');
          
          if (sectionElement) {
            const newHtml = getSectionHtml(sectionName, sectionElement as HTMLElement);
            await handleSaveSection(sectionName, newHtml);
          }
        } else if (result.dismiss === Swal.DismissReason.cancel) {
          Swal.fire({
            ...XEENAPS_SWAL_CONFIG,
            title: "Edit Highlight Note",
            input: 'textarea',
            inputValue: note || '',
            inputPlaceholder: 'Write your note here...',
            inputAttributes: {
              'aria-label': 'Write your note here',
              'class': 'rounded-xl p-3 text-xs font-semibold'
            },
            showCancelButton: true,
            confirmButtonText: "Save",
            cancelButtonText: "Cancel",
            confirmButtonColor: "#004A74"
          }).then(async (noteResult) => {
            if (noteResult.isConfirmed) {
              const newNote = noteResult.value;
              if (newNote && newNote.trim()) {
                target.setAttribute('data-note', newNote.trim());
              } else {
                target.removeAttribute('data-note');
              }
              showXeenapsToast('success', 'Note updated!');
              if (sectionElement) {
                const newHtml = getSectionHtml(sectionName, sectionElement as HTMLElement);
                await handleSaveSection(sectionName, newHtml);
              }
            }
          });
        }
      });
    }
  };

  const [isTracerPickerOpen, setIsTracerPickerOpen] = useState(false);
  const [isTeachingPickerOpen, setIsTeachingPickerOpen] = useState(false);
  const [isReviewPickerOpen, setIsReviewPickerOpen] = useState(false);
  const [isContentManagerOpen, setIsContentManagerOpen] = useState(false);
  const [isDownloadingOriginal, setIsDownloadingOriginal] = useState(false);
  const [dummySearch, setDummySearch] = useState('');
  
  const menuRef = useRef<HTMLDivElement>(null);

  const tabMenuPosition = useSmartDropdownPosition({
    isOpen: isTabMenuOpen,
    containerRef: tabMenuRef,
    menuRef: tabDropdownRef,
    preferredAlignX: 'left',
    preferredAlignY: 'bottom',
    estimatedWidthRem: 14,
    estimatedHeightRem: 16,
  });

  const eyeMenuPosition = useSmartDropdownPosition({
    isOpen: isEyeMenuOpen,
    containerRef: eyeMenuRef,
    menuRef: eyeDropdownRef,
    preferredAlignX: 'right',
    preferredAlignY: 'bottom',
    estimatedWidthRem: 10,
    estimatedHeightRem: 8,
  });

  const actionMenuPosition = useSmartDropdownPosition({
    isOpen: isActionMenuOpen,
    containerRef: actionMenuRef,
    menuRef: actionDropdownRef,
    preferredAlignX: 'right',
    preferredAlignY: 'bottom',
    estimatedWidthRem: 15,
    estimatedHeightRem: 18,
  });

  const moreMenuPosition = useSmartDropdownPosition({
    isOpen: isMenuOpen,
    containerRef: menuRef,
    menuRef: moreDropdownRef,
    preferredAlignX: 'right',
    preferredAlignY: 'bottom',
    estimatedWidthRem: 12,
    estimatedHeightRem: 14,
  });

  useEffect(() => {
    const handleResize = () => setIsXlViewport(window.innerWidth >= 1280);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const resolveDemoDetailTab = (
    stepId?: string | null
  ): 'overview' | 'explanation' | 'visual' | 'video' | 'audio' | 'mindmap' | 'references' => {
    if (
      stepId === 'library-learning-explanation-insights' ||
      stepId === 'library-learning-explanation-modules' ||
      stepId === 'library-learning-posttest-modal'
    ) {
      return 'explanation';
    }
    if (stepId === 'library-learning-mindmap') return 'mindmap';
    if (stepId === 'library-learning-visual') return 'visual';
    if (stepId === 'library-learning-video') return 'video';
    if (stepId === 'library-learning-audio') return 'audio';
    if (stepId === 'library-learning-references') return 'references';
    return 'overview';
  };

  const applyTourStepState = useCallback(
    (stepId?: string | null, xlOverride?: boolean) => {
      const xlNow = typeof xlOverride === 'boolean' ? xlOverride : isXlViewport;
      const compactActionStep =
        stepId === 'library-detail-cite' ||
        stepId === 'library-detail-open-viewer' ||
        stepId === 'library-detail-download' ||
        stepId === 'library-detail-bookmark-favorite';

      const isViewerStep = Boolean(stepId?.startsWith('library-viewer-'));
      const isConsultStep = Boolean(stepId?.startsWith('library-consult-'));
      const isQbStep = Boolean(stepId?.startsWith('library-qb-'));
      const isConnStep = Boolean(stepId?.startsWith('library-conn-'));

      setIsTabMenuOpen(false);
      setShowCiteModal(stepId === 'library-detail-cite-modal');
      setShowFirstOpenModal(stepId === 'library-learning-pretest');
      setIsMenuOpen(
        stepId === 'library-detail-more-menu' || stepId === 'library-conn-menu'
      );
      setIsEyeMenuOpen(xlNow && stepId === 'library-detail-open-viewer');
      setIsActionMenuOpen(!xlNow && compactActionStep);
      setActiveDetailTab(resolveDemoDetailTab(stepId));

      if (isViewerStep) {
        setShowPdfViewer(true);
        setPdfViewerKind('pdf');
        setPdfViewerTarget(null);
        setPdfViewerSource(getDemoPdfBuffer());
        setShowConsultations(false);
        setShowQuestions(false);
      } else if (isConsultStep) {
        setShowConsultations(true);
        setShowPdfViewer(false);
        setPdfViewerTarget(null);
        setShowQuestions(false);
      } else if (isQbStep) {
        setShowQuestions(true);
        setShowPdfViewer(false);
        setPdfViewerTarget(null);
        setShowConsultations(false);
      } else {
        setShowPdfViewer(false);
        setPdfViewerTarget(null);
        setShowConsultations(false);
        setShowQuestions(false);
      }

      setIsAddToFolderOpen(isConnStep && stepId === 'library-conn-folder');
      setIsReviewPickerOpen(isConnStep && stepId === 'library-conn-review');
      setIsTracerPickerOpen(isConnStep && stepId === 'library-conn-tracer');
      setIsTeachingPickerOpen(isConnStep && stepId === 'library-conn-teaching');

      if (contentScrollRef.current && stepId !== 'library-learning-explanation-modules') {
        contentScrollRef.current.scrollTop = 0;
      }
    },
    [getDemoPdfBuffer, isXlViewport]
  );

  useEffect(() => {
    if (!isTourDemoActive) return;

    const handlePrepare = (e: Event) => {
      const customEvent = e as CustomEvent<{ stepId?: string }>;
      const nextStepId = customEvent.detail?.stepId;
      if (!nextStepId) return;
      const xlNow = typeof window !== 'undefined' ? window.innerWidth >= 1280 : isXlViewport;
      applyTourStepState(nextStepId, xlNow);
    };

    window.addEventListener('xeenaps-library-tour-prepare', handlePrepare);
    return () => window.removeEventListener('xeenaps-library-tour-prepare', handlePrepare);
  }, [applyTourStepState, isTourDemoActive, isXlViewport]);

  useEffect(() => {
    if (!isTourDemoActive) {
      if (wasTourDemoActiveRef.current) {
        setDemoHighlightTarget(null);
        setShowFirstOpenModal(false);
        setShowCiteModal(false);
        setIsMenuOpen(false);
        setIsEyeMenuOpen(false);
        setIsActionMenuOpen(false);
        setShowPdfViewer(false);
        setPdfViewerTarget(null);
        setShowConsultations(false);
        setShowQuestions(false);
        setIsAddToFolderOpen(false);
        setIsReviewPickerOpen(false);
        setIsTracerPickerOpen(false);
        setIsTeachingPickerOpen(false);
      }
      wasTourDemoActiveRef.current = false;
      return;
    }

    wasTourDemoActiveRef.current = true;
    const stepId = tourDemoState?.activeStepId || null;
    applyTourStepState(stepId, isXlViewport);

    let cancelled = false;
    const timers: number[] = [];
    const scheduleTimer = (ms: number, fn: () => void) => {
      const id = window.setTimeout(() => {
        if (!cancelled) fn();
      }, ms);
      timers.push(id);
    };

    setDemoHighlightTarget(null);
    setIsBookmarked(!!item.isBookmarked);
    setIsFavorite(!!item.isFavorite);

    if (stepId === 'library-detail-cite') {
      scheduleTimer(220, () => setDemoHighlightTarget('cite'));
    } else if (stepId === 'library-detail-open-viewer') {
      scheduleTimer(220, () => setDemoHighlightTarget('eye'));
    } else if (stepId === 'library-detail-download') {
      scheduleTimer(220, () => setDemoHighlightTarget('download'));
    } else if (stepId === 'library-detail-bookmark-favorite') {
      scheduleTimer(220, () => setDemoHighlightTarget('bookmark-favorite'));
      scheduleTimer(450, () => {
        setIsBookmarked(false);
        setIsFavorite(false);
      });
      scheduleTimer(900, () => {
        setIsBookmarked(true);
        setIsFavorite(true);
      });
    }

    return () => {
      cancelled = true;
      timers.forEach((id) => window.clearTimeout(id));
    };
  }, [isTourDemoActive, tourDemoState?.activeStepId, isXlViewport, item.isBookmarked, item.isFavorite]);

  useEffect(() => {
    if (isTourDemoActive) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (isMenuOpen && menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setIsMenuOpen(false);
      }
      if (isEyeMenuOpen && eyeMenuRef.current && !eyeMenuRef.current.contains(event.target as Node)) {
        setIsEyeMenuOpen(false);
      }
      if (isTabMenuOpen && tabMenuRef.current && !tabMenuRef.current.contains(event.target as Node)) {
        setIsTabMenuOpen(false);
      }
      if (isActionMenuOpen && actionMenuRef.current && !actionMenuRef.current.contains(event.target as Node)) {
        setIsActionMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isMenuOpen, isEyeMenuOpen, isTabMenuOpen, isActionMenuOpen, isTourDemoActive]);

  const [isBookmarked, setIsBookmarked] = useState(!!item.isBookmarked);
  const [isFavorite, setIsFavorite] = useState(!!item.isFavorite);
  const [isSyncing, setIsSyncing] = useState(false);
  const [isGeneratingInsights, setIsGeneratingInsights] = useState(false);
  const [isGeneratingOutline, setIsGeneratingOutline] = useState(false);
  const [isFetchingStoredInsights, setIsFetchingStoredInsights] = useState(false);
  const [isHydratingDetail, setIsHydratingDetail] = useState<boolean>(() => !item._detailHydrated);
  const [isHydratingSupporting, setIsHydratingSupporting] = useState(false);
  const [detailSettledIds, setDetailSettledIds] = useState<Record<string, boolean>>({});
  const [supportingSettledIds, setSupportingSettledIds] = useState<Record<string, boolean>>({});
  const [lazyDiscoveryDone, setLazyDiscoveryDone] = useState<
    Record<string, { visual?: boolean; video?: boolean; references?: boolean }>
  >({});
  const lazyInFlightRef = useRef<
    Record<string, { visual?: boolean; video?: boolean; references?: boolean }>
  >({});
  const isMountedRef = useRef(true);
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);
  const [isLoadingMindmap, setIsLoadingMindmap] = useState(false);
  const [isSearchingVideo, setIsSearchingVideo] = useState(false);
  const [isImageSearchModalOpen, setIsImageSearchModalOpen] = useState(false);
  const [activeLightboxImage, setActiveLightboxImage] = useState<GalleryImageItem | null>(null);
  const [activeDetailTab, setActiveDetailTab] = useState<'overview' | 'explanation' | 'visual' | 'video' | 'audio' | 'mindmap' | 'references'>('overview');

  // New state for section-specific translation, view languages, edit mode, & abstract translation
  const [translatingSection, setTranslatingSection] = useState<string | null>(null);
  const [openTranslationMenu, setOpenTranslationMenu] = useState<string | null>(null);
  const [sectionViewLanguages, setSectionViewLanguages] = useState<Record<string, string>>({});
  const [editingExplanationSection, setEditingExplanationSection] = useState<string | null>(null);
  const [loadingSubchapterKey, setLoadingSubchapterKey] = useState<string | null>(null);
  const [loadingChapterIndex, setLoadingChapterIndex] = useState<number | null>(null);
  const [explanationGenerationOutcome, setExplanationGenerationOutcome] = useState<{
    nonce: number;
    status: 'success' | 'error' | 'cancelled';
  } | null>(null);
  const [activeAbstractLanguage, setActiveAbstractLanguage] = useState<string>('original');
  const [isTranslatingAbstract, setIsTranslatingAbstract] = useState<boolean>(false);
  const [translatingAbstractLabel, setTranslatingAbstractLabel] = useState<string>('');
  const [isMindmapDirty, setIsMindmapDirty] = useState<boolean>(false);
  const [isQuestionDraftDirty, setIsQuestionDraftDirty] = useState<boolean>(false);
  const [isExplanationDirty, setIsExplanationDirty] = useState<boolean>(false);
  const [isSavingExplanation, setIsSavingExplanation] = useState<boolean>(false);
  const [explanationDiscardNonce, setExplanationDiscardNonce] = useState<number>(0);
  const mindmapSaveHandlerRef = useRef<(() => Promise<boolean>) | null>(null);
  const questionDraftSaveHandlerRef = useRef<(() => Promise<boolean>) | null>(null);
  const questionDraftDiscardHandlerRef = useRef<(() => void) | null>(null);
  const handleRegisterMindmapSaveHandler = useCallback((fn: (() => Promise<boolean>) | null) => {
    mindmapSaveHandlerRef.current = fn;
  }, []);
  const handleRegisterQuestionDraftSaveHandler = useCallback((fn: (() => Promise<boolean>) | null) => {
    questionDraftSaveHandlerRef.current = fn;
  }, []);
  const handleRegisterQuestionDraftDiscardHandler = useCallback((fn: (() => void) | null) => {
    questionDraftDiscardHandlerRef.current = fn;
  }, []);

  const [currentItem, setCurrentItem] = useState(item);
  const [itemHistoryStack, setItemHistoryStack] = useState<
    Array<{
      item: LibraryItem;
      returnTab: 'overview' | 'explanation' | 'visual' | 'video' | 'audio' | 'mindmap' | 'references';
    }>
  >([]);
  const contentScrollRef = useRef<HTMLDivElement>(null);
  const currentItemRef = useRef(currentItem);
  const isExplanationDirtyRef = useRef<boolean>(false);
  const isSavingExplanationRef = useRef<boolean>(false);
  const explanationBaselineRef = useRef<{
    itemId: string;
    signature: string;
    snapshot: ExplanationSnapshot;
  } | null>({
    itemId: item.id,
    signature: buildExplanationSignature(item),
    snapshot: extractExplanationSnapshot(item),
  });
  const detailHydrationPromiseRef = useRef<Promise<LibraryItem> | null>(null);
  const latestQueriesOverrideRef = useRef<
    Record<string, Partial<Record<'literatureQuery' | 'youtubeQuery' | 'imageQuery', string>>>
  >({});
  const supportingWriteChainRef = useRef<Promise<void>>(Promise.resolve());
  useEffect(() => {
    currentItemRef.current = currentItem;
  }, [currentItem]);

  const syncExplanationBaseline = useCallback((target: LibraryItem) => {
    explanationBaselineRef.current = {
      itemId: target.id,
      signature: buildExplanationSignature(target),
      snapshot: extractExplanationSnapshot(target),
    };
    isExplanationDirtyRef.current = false;
    setIsExplanationDirty(false);
  }, []);

  const stageExplanationDraft = useCallback((nextItem: LibraryItem) => {
    const baseline = explanationBaselineRef.current;
    if (!baseline || baseline.itemId !== nextItem.id) {
      const baseSource =
        currentItemRef.current.id === nextItem.id ? currentItemRef.current : nextItem;
      explanationBaselineRef.current = {
        itemId: nextItem.id,
        signature: buildExplanationSignature(baseSource),
        snapshot: extractExplanationSnapshot(baseSource),
      };
    }
    const activeBaseline = explanationBaselineRef.current!;
    const isDirty = buildExplanationSignature(nextItem) !== activeBaseline.signature;
    currentItemRef.current = nextItem;
    setCurrentItem(nextItem);
    isExplanationDirtyRef.current = isDirty;
    setIsExplanationDirty(isDirty);
  }, []);

  const mergeLatestQueryOverrides = useCallback((targetItem: LibraryItem): LibraryItem => {
    const overrides = latestQueriesOverrideRef.current[targetItem.id];
    if (!overrides) return targetItem;
    return {
      ...targetItem,
      supportingReferences: {
        ...(targetItem.supportingReferences || { references: [] }),
        queries: {
          ...(targetItem.supportingReferences?.queries || {}),
          ...overrides,
        },
      },
    };
  }, []);

  const ensureHydratedBase = useCallback(async (snapshot: LibraryItem): Promise<LibraryItem> => {
    if (snapshot._detailHydrated) return mergeLatestQueryOverrides(snapshot);
    if (detailHydrationPromiseRef.current) {
      try {
        const resolved = await detailHydrationPromiseRef.current;
        if (resolved.id === snapshot.id) {
          const baseSupporting =
            snapshot.supportingReferences && !snapshot.supportingReferences._sharded
              ? snapshot.supportingReferences
              : resolved.supportingReferences;
          return mergeLatestQueryOverrides({
            ...resolved,
            ...snapshot,
            abstract: snapshot.abstract || resolved.abstract || '',
            mainInfo: snapshot.mainInfo || resolved.mainInfo || '',
            supportingReferences: baseSupporting,
            _detailHydrated: resolved._detailHydrated ?? snapshot._detailHydrated,
            _supportingHydrated: resolved._supportingHydrated ?? snapshot._supportingHydrated,
          });
        }
      } catch {
        // fallback to snapshot
      }
    }
    return mergeLatestQueryOverrides(snapshot);
  }, [mergeLatestQueryOverrides]);

  const ensureSupportingHydrated = useCallback(async (snapshot: LibraryItem): Promise<LibraryItem> => {
    const base = await ensureHydratedBase(snapshot);
    if (base._supportingHydrated) return base;
    if (
      !isValidS3AssetKey(base.supportingJsonId) &&
      !isValidS3AssetKey(base.insightJsonId)
    ) {
      return { ...base, _supportingHydrated: true };
    }
    const hydrated = await hydrateLibrarySupportingFromStorage(base);
    const curRefs = base.supportingReferences || { references: [] };
    const hydRefs = hydrated.supportingReferences || { references: [] };
    return {
      ...hydrated,
      ...base,
      supportingReferences: {
        ...hydRefs,
        ...curRefs,
        audios: curRefs.audios
          ? curRefs.audios.map((a, idx) => {
              if (Array.isArray(a.scriptTurns) && a.scriptTurns.length > 0) return a;
              const match = hydRefs.audios?.find((ha, hIdx) => (ha.id && ha.id === a.id) || hIdx === idx);
              return match?.scriptTurns ? { ...a, scriptTurns: match.scriptTurns } : a;
            })
          : hydRefs.audios,
        structuredReferences:
          (curRefs.structuredReferences && curRefs.structuredReferences.length > 0)
            ? curRefs.structuredReferences
            : hydRefs.structuredReferences,
        abstractTranslations:
          (curRefs.abstractTranslations || hydRefs.abstractTranslations)
            ? {
                ...(hydRefs.abstractTranslations || {}),
                ...(curRefs.abstractTranslations || {}),
              }
            : undefined,
      },
      _supportingHydrated: hydrated._supportingHydrated,
    };
  }, [ensureHydratedBase]);

  // MOUNT-TIME STATE MEMORY (FROZEN METADATA)
  // Menyimpan data navigasi saat komponen pertama kali dipasang untuk mengatasi amnesia state setelah sanitasi.
  const initialLocationStateRef = useRef(location.state);
  const wasOpenedViaExternalRef = useRef(!!(location.state as any)?.openItem);
  const aiAbortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      if (aiAbortControllerRef.current) {
        aiAbortControllerRef.current.abort();
      }
      (window as any).xeenapsIsDirty = false;
      (window as any).xeenapsConfirmLeaveIfDirty = null;
    };
  }, []);

  useEffect(() => {
    setActiveAbstractLanguage('original');
    setSectionViewLanguages({});
    setEditingExplanationSection(null);
    setIsMindmapDirty(false);
    setIsQuestionDraftDirty(false);
    setPdfViewerTarget(null);
  }, [currentItem.id]);

  const confirmLeaveMindmapIfDirty = useCallback(async (): Promise<boolean> => {
    if (!isMindmapDirty) return true;
    const res = await Swal.fire({
      ...XEENAPS_SWAL_CONFIG,
      icon: 'question',
      title: 'Unsaved Mind Map Changes',
      text: 'You have unsaved modifications on the Mind Map. Do you want to save before leaving?',
      showCancelButton: true,
      showDenyButton: true,
      confirmButtonText: 'Save & Continue',
      denyButtonText: 'Discard Changes',
      cancelButtonText: 'Cancel',
    });

    if (res.isConfirmed) {
      if (mindmapSaveHandlerRef.current) {
        const saved = await mindmapSaveHandlerRef.current();
        if (!saved) return false;
      }
      setIsMindmapDirty(false);
      return true;
    }

    if (res.isDenied) {
      setIsMindmapDirty(false);
      return true;
    }

    return false;
  }, [isMindmapDirty]);

  const confirmLeaveQuestionDraftsIfDirty = useCallback(async (): Promise<boolean> => {
    if (!isQuestionDraftDirty) return true;
    const res = await Swal.fire({
      ...XEENAPS_SWAL_CONFIG,
      icon: 'question',
      title: 'Unsaved Generated Questions',
      text: 'You have unsaved AI-generated questions in local memory. Do you want to save before leaving?',
      showCancelButton: true,
      showDenyButton: true,
      confirmButtonText: 'Save & Continue',
      denyButtonText: 'Discard Drafts',
      cancelButtonText: 'Cancel',
    });

    if (res.isConfirmed) {
      if (questionDraftSaveHandlerRef.current) {
        const saved = await questionDraftSaveHandlerRef.current();
        if (!saved) return false;
      }
      setIsQuestionDraftDirty(false);
      return true;
    }

    if (res.isDenied) {
      questionDraftDiscardHandlerRef.current?.();
      setIsQuestionDraftDirty(false);
      return true;
    }

    return false;
  }, [isQuestionDraftDirty]);

  const showActiveEditWarning = useCallback(() => {
    const activeEl = document.querySelector('[data-active-edit-panel="true"]');
    if (activeEl) {
      activeEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    if (!Swal.isVisible()) {
      void Swal.fire({
        ...XEENAPS_SWAL_CONFIG,
        icon: 'warning',
        title: 'Active Edit Mode',
        text: 'Please click Save or Cancel inside the active edit section before performing other actions or leaving.',
        confirmButtonText: 'Continue Editing',
      });
    }
  }, []);

  const handleSaveExplanationChanges = useCallback(async (): Promise<boolean> => {
    if (editingExplanationSection) {
      showActiveEditWarning();
      return false;
    }
    if (isSavingExplanationRef.current) {
      return false;
    }
    if (!isExplanationDirtyRef.current) {
      return true;
    }

    isSavingExplanationRef.current = true;
    setIsSavingExplanation(true);
    try {
      const base = await ensureHydratedBase(currentItemRef.current);
      const draft = currentItemRef.current;
      const resolvedInsight =
        draft.explanationInsight || draft.supportingReferences?.explanationInsight;
      const itemToSave: LibraryItem = {
        ...base,
        summary: draft.summary,
        strength: draft.strength,
        weakness: draft.weakness,
        researchMethodology: draft.researchMethodology,
        unfamiliarTerminology: draft.unfamiliarTerminology,
        quickTipsForYou: draft.quickTipsForYou,
        ...(resolvedInsight ? { explanationInsight: resolvedInsight } : {}),
        supportingReferences: {
          ...(base.supportingReferences || { references: [] }),
          ...(resolvedInsight ? { explanationInsight: resolvedInsight } : {}),
        },
        _explanationHydrated: true,
        updatedAt: new Date().toISOString(),
      };

      const res = await saveLibraryItemWithShard(itemToSave, { dirtyShards: ['explanation'] });
      if (!res.success) {
        showXeenapsToast('error', 'Failed to save explanation changes.');
        return false;
      }

      currentItemRef.current = res.item;
      setCurrentItem(res.item);
      syncExplanationBaseline(res.item);
      onUpdateOptimistic?.(res.item);
      window.dispatchEvent(new CustomEvent('xeenaps-library-updated', { detail: res.item }));
      showXeenapsToast('success', 'Explanation changes saved!');
      return true;
    } catch {
      showXeenapsToast('error', 'A system error occurred while saving explanation changes.');
      return false;
    } finally {
      isSavingExplanationRef.current = false;
      setIsSavingExplanation(false);
    }
  }, [
    editingExplanationSection,
    ensureHydratedBase,
    onUpdateOptimistic,
    showActiveEditWarning,
    syncExplanationBaseline,
  ]);

  const handleDiscardExplanationChanges = useCallback(() => {
    const baseline = explanationBaselineRef.current;
    const current = currentItemRef.current;
    if (baseline && baseline.itemId === current.id) {
      const snap = baseline.snapshot;
      const nextSupporting: SupportingData = {
        ...(current.supportingReferences || { references: [] }),
      };
      if (snap.supportingExplanationInsight !== undefined) {
        nextSupporting.explanationInsight = snap.supportingExplanationInsight;
      } else {
        delete nextSupporting.explanationInsight;
      }
      const reverted: LibraryItem = {
        ...current,
        summary: snap.summary,
        strength: snap.strength,
        weakness: snap.weakness,
        researchMethodology: snap.researchMethodology,
        unfamiliarTerminology: snap.unfamiliarTerminology,
        quickTipsForYou: snap.quickTipsForYou,
        explanationInsight: snap.explanationInsight,
        supportingReferences: nextSupporting,
        ...(snap.explanationJsonId !== undefined ? { explanationJsonId: snap.explanationJsonId } : {}),
        ...(snap._explanationHydrated !== undefined
          ? { _explanationHydrated: snap._explanationHydrated }
          : {}),
      };
      currentItemRef.current = reverted;
      setCurrentItem(reverted);
    }
    setEditingExplanationSection(null);
    setSelectionState(null);
    setOpenTranslationMenu(null);
    setSectionViewLanguages({});
    isExplanationDirtyRef.current = false;
    setIsExplanationDirty(false);
    setExplanationDiscardNonce((n) => n + 1);
    showXeenapsToast('info', 'Unsaved explanation changes discarded.');
  }, []);

  const confirmLeaveExplanationIfDirty = useCallback(async (): Promise<boolean> => {
    if (editingExplanationSection) {
      showActiveEditWarning();
      return false;
    }
    if (!isExplanationDirtyRef.current) return true;

    const res = await Swal.fire({
      ...XEENAPS_SWAL_CONFIG,
      icon: 'question',
      title: 'Unsaved Explanation Changes',
      text: 'You have unsaved modifications in the Explanation tab. Do you want to save before leaving?',
      showCancelButton: true,
      showDenyButton: true,
      confirmButtonText: 'Save & Continue',
      denyButtonText: 'Discard Changes',
      cancelButtonText: 'Cancel',
    });

    if (res.isConfirmed) {
      return await handleSaveExplanationChanges();
    }

    if (res.isDenied) {
      handleDiscardExplanationChanges();
      return true;
    }

    return false;
  }, [
    editingExplanationSection,
    handleDiscardExplanationChanges,
    handleSaveExplanationChanges,
    showActiveEditWarning,
  ]);

  const confirmLeaveAllIfDirty = useCallback(async (): Promise<boolean> => {
    if (editingExplanationSection) {
      showActiveEditWarning();
      return false;
    }
    if (!(await confirmLeaveMindmapIfDirty())) {
      return false;
    }
    if (!(await confirmLeaveExplanationIfDirty())) {
      return false;
    }
    if (!(await confirmLeaveQuestionDraftsIfDirty())) {
      return false;
    }
    return true;
  }, [
    confirmLeaveExplanationIfDirty,
    confirmLeaveMindmapIfDirty,
    confirmLeaveQuestionDraftsIfDirty,
    editingExplanationSection,
    showActiveEditWarning,
  ]);

  const popRevertStateRef = useRef<{ ignoreNext: boolean; timer: number | null }>({
    ignoreNext: false,
    timer: null,
  });

  useEffect(() => {
    const hasPending =
      isMindmapDirty ||
      isExplanationDirty ||
      isQuestionDraftDirty ||
      Boolean(editingExplanationSection);
    (window as any).xeenapsIsDirty = hasPending;
    (window as any).xeenapsConfirmLeaveIfDirty = hasPending
      ? confirmLeaveAllIfDirty
      : null;

    if (!hasPending) return;

    const lockedIdx: number | null =
      typeof window.history.state?.idx === 'number' ? window.history.state.idx : null;
    const lockedHref = window.location.href;
    const lockedHistoryState = window.history.state;

    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
      return '';
    };

    const handlePopStateCapture = (e: PopStateEvent) => {
      if (popRevertStateRef.current.ignoreNext) {
        popRevertStateRef.current.ignoreNext = false;
        if (popRevertStateRef.current.timer !== null) {
          window.clearTimeout(popRevertStateRef.current.timer);
          popRevertStateRef.current.timer = null;
        }
        e.stopImmediatePropagation();
        return;
      }

      if (!(window as any).xeenapsIsDirty) return;

      e.stopImmediatePropagation();

      const nextIdx: number | null =
        typeof window.history.state?.idx === 'number' ? window.history.state.idx : null;
      const targetHref = window.location.href;
      const delta =
        lockedIdx !== null && nextIdx !== null ? nextIdx - lockedIdx : 0;

      if (delta !== 0) {
        popRevertStateRef.current.ignoreNext = true;
        if (popRevertStateRef.current.timer !== null) {
          window.clearTimeout(popRevertStateRef.current.timer);
        }
        popRevertStateRef.current.timer = window.setTimeout(() => {
          popRevertStateRef.current.ignoreNext = false;
          popRevertStateRef.current.timer = null;
        }, 500);
        window.history.go(-delta);
      } else if (window.location.href !== lockedHref) {
        window.history.replaceState(lockedHistoryState, '', lockedHref);
      }

      void confirmLeaveAllIfDirty().then((ok) => {
        if (!ok) return;
        (window as any).xeenapsIsDirty = false;
        if (delta !== 0) {
          window.history.go(delta);
        } else if (targetHref !== lockedHref) {
          const hashIdx = targetHref.indexOf('#');
          const nextRoute = hashIdx >= 0 ? targetHref.slice(hashIdx + 1) : '/';
          navigate(nextRoute || '/');
        }
      });
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    window.addEventListener('popstate', handlePopStateCapture, true);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      window.removeEventListener('popstate', handlePopStateCapture, true);
      if (popRevertStateRef.current.timer !== null) {
        window.clearTimeout(popRevertStateRef.current.timer);
        popRevertStateRef.current.timer = null;
      }
    };
  }, [
    confirmLeaveAllIfDirty,
    editingExplanationSection,
    isExplanationDirty,
    isMindmapDirty,
    isQuestionDraftDirty,
    navigate,
  ]);

  useEffect(() => {
    if (!editingExplanationSection) return;
    const handleCaptureClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (target.closest('[data-active-edit-panel="true"]')) return;
      if (target.closest('.swal2-container')) return;
      if (target.closest('.xeenaps-toast-stack')) return;
      const interactive = target.closest('a, button, input, select, textarea, label, [role="button"], [tabindex]');
      if (!interactive) return;
      e.preventDefault();
      e.stopPropagation();
      showActiveEditWarning();
    };
    document.addEventListener('click', handleCaptureClick, true);
    return () => document.removeEventListener('click', handleCaptureClick, true);
  }, [editingExplanationSection, showActiveEditWarning]);

  useEffect(() => {
    const incomingState = (location.state as any) || {};
    setItemHistoryStack([]);
    setCurrentItem(item);
    currentItemRef.current = item;
    syncExplanationBaseline(item);
    setExplanationDiscardNonce(0);
    setIsHydratingDetail(!item._detailHydrated);
    setIsHydratingSupporting(false);
    setShowQuestions(Boolean(incomingState?.openQuestions && item.extractedJsonId));
    if (incomingState?.openDetailTab === 'explanation' && item.extractedJsonId) {
      setActiveDetailTab('explanation');
      if (incomingState?.focusWeakSection) {
        setFocusedWeakSection({
          ...incomingState.focusWeakSection,
          nonce: Date.now(),
        });
      }
    } else if (!isTourDemoActive) {
      setActiveDetailTab('overview');
    }
  }, [item.id, syncExplanationBaseline]);

  useEffect(() => {
    if (!currentItem.extractedJsonId && (activeDetailTab === 'explanation' || activeDetailTab === 'mindmap')) {
      setActiveDetailTab('overview');
    }
  }, [currentItem.extractedJsonId, activeDetailTab]);



  const refreshLearningOverview = useCallback(async (targetId: string) => {
    if (!targetId) return;
    setIsLoadingLearningOverview(true);
    try {
      const { state } = await loadCollectionLearningOverview(targetId);
      if (currentItemRef.current.id === targetId) {
        setLearningState(state);
      }
    } finally {
      if (currentItemRef.current.id === targetId) {
        setIsLoadingLearningOverview(false);
      }
    }
  }, []);

  useEffect(() => {
    setLearningState(null);
    if (isTourDemoActive || isDemoLibraryId(currentItem.id)) return;
    void refreshLearningOverview(currentItem.id);

    const handleLearningUpdated = (e: any) => {
      if (!e?.detail || e.detail === currentItem.id) {
        void refreshLearningOverview(currentItem.id);
      }
    };
    window.addEventListener('xeenaps-learning-updated', handleLearningUpdated);
    return () => {
      window.removeEventListener('xeenaps-learning-updated', handleLearningUpdated);
    };
  }, [currentItem.id, refreshLearningOverview, isTourDemoActive]);

  const navigateToPerformancePage = useCallback(
    async (autoStartLang?: string) => {
      if (isTourDemoActive) return;
      if (!currentItemRef.current?.extractedJsonId) {
        showXeenapsToast('warning', 'Extract document text first to unlock Performance & Pre-test.');
        return;
      }
      if (!(await confirmLeaveAllIfDirty())) {
        return;
      }

      const targetItem = currentItemRef.current;
      const isLibraryListRoute =
        location.pathname === '/library' ||
        location.pathname === '/favorite' ||
        location.pathname === '/bookmark';
      const originSource =
        isLocalOverlay || !isLibraryListRoute ? 'external_detail' : 'library_detail';

      const baseInitialState =
        initialLocationStateRef.current && typeof initialLocationStateRef.current === 'object'
          ? (initialLocationStateRef.current as Record<string, any>)
          : {};
      const currentState =
        location.state && typeof location.state === 'object'
          ? (location.state as Record<string, any>)
          : {};
      const {
        openDetailTab: _ignoredTab,
        focusWeakSection: _ignoredWeak,
        ...cleanReturnState
      } = isLocalOverlay ? currentState : { ...baseInitialState, ...currentState };

      navigate(`/library/${targetItem.id}/performance`, {
        state: {
          item: targetItem,
          returnPath: `${location.pathname}${location.search}`,
          returnState: cleanReturnState,
          originSource,
          ...(autoStartLang ? { autoStartPretestLang: autoStartLang } : {}),
        },
      });
    },
    [
      confirmLeaveAllIfDirty,
      isLocalOverlay,
      location.pathname,
      location.search,
      location.state,
      navigate,
    ]
  );

  const navigateToNotesPage = useCallback(async () => {
    if (isTourDemoActive) return;
    if (!(await confirmLeaveAllIfDirty())) {
      return;
    }

    const targetItem = currentItemRef.current;
    const isLibraryListRoute =
      location.pathname === '/library' ||
      location.pathname === '/favorite' ||
      location.pathname === '/bookmark';
    const originSource =
      isLocalOverlay || !isLibraryListRoute ? 'external_detail' : 'library_detail';

    const baseInitialState =
      initialLocationStateRef.current && typeof initialLocationStateRef.current === 'object'
        ? (initialLocationStateRef.current as Record<string, any>)
        : {};
    const currentState =
      location.state && typeof location.state === 'object'
        ? (location.state as Record<string, any>)
        : {};
    const {
      openDetailTab: _ignoredTab,
      focusWeakSection: _ignoredWeak,
      ...cleanReturnState
    } = isLocalOverlay ? currentState : { ...baseInitialState, ...currentState };

    navigate(`/library/${targetItem.id}/notes`, {
      state: {
        item: targetItem,
        returnPath: `${location.pathname}${location.search}`,
        returnState: cleanReturnState,
        originSource,
      },
    });
  }, [
    confirmLeaveAllIfDirty,
    isLocalOverlay,
    location.pathname,
    location.search,
    location.state,
    navigate,
  ]);

  useEffect(() => {
    if (autoOpenPerformance && currentItem.id) {
      void navigateToPerformancePage();
    }
  }, [autoOpenPerformance, currentItem.id, navigateToPerformancePage]);

  useEffect(() => {
    if (
      !isTourDemoActive &&
      !isDemoLibraryId(currentItem.id) &&
      !isHydratingDetail &&
      !isLoadingLearningOverview &&
      currentItem.isFirstOpen === true &&
      Boolean(currentItem.extractedJsonId) &&
      !learningState?.pretestSessionId &&
      !autoOpenPerformance &&
      !firstOpenTriggeredIdsRef.current.has(currentItem.id)
    ) {
      firstOpenTriggeredIdsRef.current.add(currentItem.id);
      setShowFirstOpenModal(true);
    }
  }, [
    autoOpenPerformance,
    currentItem.id,
    currentItem.isFirstOpen,
    currentItem.extractedJsonId,
    isHydratingDetail,
    isLoadingLearningOverview,
    isTourDemoActive,
    learningState?.pretestSessionId,
  ]);

  const handleMarkFirstOpenDone = useCallback(async () => {
    const targetId = currentItem.id;
    firstOpenTriggeredIdsRef.current.add(targetId);
    const updatedItem: LibraryItem = { ...currentItemRef.current, isFirstOpen: false };
    setCurrentItem(updatedItem);
    onUpdateOptimistic?.(updatedItem);
    await markLibraryFirstOpenSeen(targetId);
  }, [currentItem.id, onUpdateOptimistic]);

  const handleSkipFirstOpenPretest = useCallback(async () => {
    if (isTourDemoActive) return;
    setIsMarkingFirstOpen(true);
    try {
      await handleMarkFirstOpenDone();
      setShowFirstOpenModal(false);
    } finally {
      setIsMarkingFirstOpen(false);
    }
  }, [handleMarkFirstOpenDone, isTourDemoActive]);

  const handleStartFirstOpenPretest = useCallback(
    async (language: string) => {
      setIsMarkingFirstOpen(true);
      try {
        await handleMarkFirstOpenDone();
        setShowFirstOpenModal(false);
        await navigateToPerformancePage(language);
      } finally {
        setIsMarkingFirstOpen(false);
      }
    },
    [handleMarkFirstOpenDone, navigateToPerformancePage]
  );

  useEffect(() => {
    setIsBookmarked(!!currentItem.isBookmarked);
    setIsFavorite(!!currentItem.isFavorite);
  }, [currentItem.id, currentItem.isBookmarked, currentItem.isFavorite]);

  // 1. Hydrate full Supabase detail row (Overview, Media, Relevant References) + smart cache
  useEffect(() => {
    let cancelled = false;
    const targetId = currentItem.id;
    if (!targetId || currentItem._detailHydrated || isTourDemoActive || isDemoLibraryId(targetId)) {
      setIsHydratingDetail(false);
      return;
    }

    setIsHydratingDetail(true);
    const hydrationPromise = (async (): Promise<LibraryItem> => {
      try {
        const fetched = await fetchLibraryItemByIdFromSupabase(targetId, {
          knownItem: currentItemRef.current,
        });
        let hydrated = fetched || currentItemRef.current;
        if (hydrated && !hydrated._detailHydrated && isValidS3AssetKey(hydrated.insightJsonId)) {
          hydrated = await hydrateLibraryItemFromStorage(hydrated);
        }
        if (!cancelled && hydrated) {
          setCurrentItem((prev) => {
            if (prev.id !== targetId) return prev;
            const overrides = latestQueriesOverrideRef.current[targetId];
            const merged: LibraryItem = {
              ...hydrated,
              isBookmarked: prev.isBookmarked,
              isFavorite: prev.isFavorite,
              explanationInsight: prev.explanationInsight || hydrated.explanationInsight,
              mindmap_data: prev.mindmap_data || hydrated.mindmap_data || null,
              mindmapData: prev.mindmapData || hydrated.mindmapData || null,
              ...(overrides
                ? {
                    supportingReferences: {
                      ...(hydrated.supportingReferences || { references: [] }),
                      queries: {
                        ...(hydrated.supportingReferences?.queries || {}),
                        ...overrides,
                      },
                    },
                  }
                : {}),
              _detailHydrated: true,
              _explanationHydrated: prev._explanationHydrated || hydrated._explanationHydrated,
              _mindmapHydrated: prev._mindmapHydrated || hydrated._mindmapHydrated,
              _supportingHydrated: prev._supportingHydrated || hydrated._supportingHydrated,
            };
            currentItemRef.current = merged;
            if (!isExplanationDirtyRef.current) {
              explanationBaselineRef.current = {
                itemId: merged.id,
                signature: buildExplanationSignature(merged),
                snapshot: extractExplanationSnapshot(merged),
              };
            }
            return merged;
          });
        }
        return hydrated || currentItemRef.current;
      } finally {
        if (!cancelled) {
          setIsHydratingDetail(false);
          setDetailSettledIds((prev) => (prev[targetId] ? prev : { ...prev, [targetId]: true }));
        }
      }
    })();

    detailHydrationPromiseRef.current = hydrationPromise;

    return () => {
      cancelled = true;
    };
  }, [currentItem.id, currentItem._detailHydrated]);

  // 2. Lazy-load Explanation shard (`explanationJsonId` or legacy `insightJsonId`) only when Explanation tab is opened
  useEffect(() => {
    let cancelled = false;
    const targetId = currentItem.id;
    const hasExplanationPointer =
      isValidS3AssetKey(currentItem.explanationJsonId) ||
      isValidS3AssetKey(currentItem.insightJsonId);

    if (
      isTourDemoActive ||
      isDemoLibraryId(targetId) ||
      activeDetailTab !== 'explanation' ||
      currentItem._explanationHydrated ||
      !hasExplanationPointer
    ) {
      if (activeDetailTab !== 'explanation') {
        setIsFetchingStoredInsights(false);
      }
      return;
    }

    const loadExplanation = async () => {
      setIsFetchingStoredInsights(true);
      try {
        const expManifest = resolveManifestAsset(currentItem, 'explanation');
        const legacyManifest = resolveManifestAsset(currentItem, 'detailLegacy');
        const expShard = await fetchExplanationShard(
          expManifest.key || currentItem.explanationJsonId,
          expManifest.nodeUrl || legacyManifest.nodeUrl || currentItem.storageNodeUrl,
          legacyManifest.key || currentItem.insightJsonId
        );
        if (!cancelled && expShard) {
          setCurrentItem((prev) => {
            if (prev.id !== targetId) return prev;
            const nextInsight =
              prev.explanationInsight ||
              expShard.explanationInsight ||
              prev.supportingReferences?.explanationInsight;
            const updated: LibraryItem = {
              ...prev,
              summary: prev.summary || expShard.summary || '',
              strength: prev.strength || expShard.strength || '',
              weakness: prev.weakness || expShard.weakness || '',
              researchMethodology:
                prev.researchMethodology || expShard.researchMethodology || '',
              unfamiliarTerminology:
                prev.unfamiliarTerminology || expShard.unfamiliarTerminology || '',
              quickTipsForYou: prev.quickTipsForYou || expShard.quickTipsForYou || '',
              ...(nextInsight ? { explanationInsight: nextInsight } : {}),
              supportingReferences: {
                ...(prev.supportingReferences || { references: [] }),
                ...(nextInsight ? { explanationInsight: nextInsight } : {}),
              },
              _explanationHydrated: true,
            };
            currentItemRef.current = updated;
            if (!isExplanationDirtyRef.current) {
              explanationBaselineRef.current = {
                itemId: updated.id,
                signature: buildExplanationSignature(updated),
                snapshot: extractExplanationSnapshot(updated),
              };
            }
            return updated;
          });
        } else if (!cancelled) {
          setCurrentItem((prev) => {
            if (prev.id !== targetId) return prev;
            const updated: LibraryItem = { ...prev, _explanationHydrated: true };
            currentItemRef.current = updated;
            if (!isExplanationDirtyRef.current) {
              explanationBaselineRef.current = {
                itemId: updated.id,
                signature: buildExplanationSignature(updated),
                snapshot: extractExplanationSnapshot(updated),
              };
            }
            return updated;
          });
        }
      } finally {
        if (!cancelled) {
          setIsFetchingStoredInsights(false);
        }
      }
    };

    void loadExplanation();
    return () => {
      cancelled = true;
    };
  }, [
    currentItem.id,
    activeDetailTab,
    currentItem.explanationJsonId,
    currentItem.insightJsonId,
    currentItem.storageNodeUrl,
    currentItem._explanationHydrated,
  ]);

  // 3. Lazy-load Mind Map shard (`mindmapJsonId` or legacy `insightJsonId`) strictly when Mind Map tab is opened
  useEffect(() => {
    let cancelled = false;
    const targetId = currentItem.id;
    const hasMindmapPointer =
      isValidS3AssetKey(currentItem.mindmapJsonId) ||
      isValidS3AssetKey(currentItem.insightJsonId);
    const hasLoadedMindmap = Boolean(currentItem.mindmap_data || currentItem.mindmapData);

    if (
      isTourDemoActive ||
      isDemoLibraryId(targetId) ||
      activeDetailTab !== 'mindmap' ||
      currentItem._mindmapHydrated ||
      hasLoadedMindmap ||
      !hasMindmapPointer
    ) {
      if (activeDetailTab !== 'mindmap') {
        setIsLoadingMindmap(false);
      }
      return;
    }

    const loadMindmap = async () => {
      setIsLoadingMindmap(true);
      try {
        const mindmapManifest = resolveManifestAsset(currentItem, 'mindmap');
        const legacyManifest = resolveManifestAsset(currentItem, 'detailLegacy');
        const mapData = await fetchMindmapShard(
          mindmapManifest.key || currentItem.mindmapJsonId,
          mindmapManifest.nodeUrl || legacyManifest.nodeUrl || currentItem.storageNodeUrl,
          legacyManifest.key || currentItem.insightJsonId
        );
        if (!cancelled) {
          setCurrentItem((prev) => {
            if (prev.id !== targetId) return prev;
            const resolved = mapData || prev.mindmap_data || prev.mindmapData || null;
            const updated: LibraryItem = {
              ...prev,
              mindmap_data: resolved,
              mindmapData: resolved,
              _mindmapHydrated: true,
            };
            currentItemRef.current = updated;
            return updated;
          });
        }
      } finally {
        if (!cancelled) {
          setIsLoadingMindmap(false);
        }
      }
    };

    void loadMindmap();
    return () => {
      cancelled = true;
    };
  }, [
    currentItem.id,
    activeDetailTab,
    currentItem.mindmapJsonId,
    currentItem.insightJsonId,
    currentItem.storageNodeUrl,
    currentItem._mindmapHydrated,
  ]);

  // 4. Lazy-load heavy Supporting shard (`supportingJsonId` or legacy `insightJsonId`)
  //    when Audio / References tab opens, or on Overview when saved abstract translations exist
  useEffect(() => {
    let cancelled = false;
    const targetId = currentItem.id;
    const hasSupportingPointer =
      isValidS3AssetKey(currentItem.supportingJsonId) ||
      isValidS3AssetKey(currentItem.insightJsonId);
    const hasSavedTranslationFlag =
      Array.isArray(currentItem.supportingReferences?.translatedLanguages) &&
      currentItem.supportingReferences.translatedLanguages.length > 0;
    const needsOnOverview =
      activeDetailTab === 'overview' &&
      Boolean(
        hasSavedTranslationFlag ||
          (isValidS3AssetKey(currentItem.supportingJsonId) &&
            !currentItem.supportingReferences?._supportingSharded)
      );

    if (
      isTourDemoActive ||
      isDemoLibraryId(targetId) ||
      !currentItem._detailHydrated ||
      currentItem._supportingHydrated ||
      !hasSupportingPointer ||
      (activeDetailTab !== 'audio' &&
        activeDetailTab !== 'references' &&
        !needsOnOverview)
    ) {
      if (activeDetailTab !== 'audio' && activeDetailTab !== 'references') {
        setIsHydratingSupporting(false);
      }
      return;
    }

    const loadSupporting = async () => {
      setIsHydratingSupporting(true);
      try {
        const hydrated = await hydrateLibrarySupportingFromStorage(currentItemRef.current);
        if (!cancelled && hydrated && hydrated._supportingHydrated) {
          setCurrentItem((prev) => {
            if (prev.id !== targetId) return prev;
            const prevRefs = prev.supportingReferences || { references: [] };
            const hydRefs = hydrated.supportingReferences || { references: [] };
            const mergedAudios = Array.isArray(prevRefs.audios)
              ? prevRefs.audios.map((a, idx) => {
                  if (Array.isArray(a.scriptTurns) && a.scriptTurns.length > 0) return a;
                  const match = hydRefs.audios?.find((ha, hIdx) => (ha.id && ha.id === a.id) || hIdx === idx);
                  return match?.scriptTurns ? { ...a, scriptTurns: match.scriptTurns } : a;
                })
              : hydRefs.audios;
            const mergedStructured =
              Array.isArray(prevRefs.structuredReferences) && prevRefs.structuredReferences.length > 0
                ? prevRefs.structuredReferences
                : hydRefs.structuredReferences;
            const mergedTranslations =
              prevRefs.abstractTranslations || hydRefs.abstractTranslations
                ? {
                    ...(hydRefs.abstractTranslations || {}),
                    ...(prevRefs.abstractTranslations || {}),
                  }
                : undefined;
            const updated: LibraryItem = {
              ...prev,
              supportingReferences: {
                ...prevRefs,
                ...(mergedAudios ? { audios: mergedAudios } : {}),
                ...(mergedStructured ? { structuredReferences: mergedStructured } : {}),
                ...(mergedTranslations && Object.keys(mergedTranslations).length > 0
                  ? { abstractTranslations: mergedTranslations }
                  : {}),
              },
              _supportingHydrated: true,
            };
            currentItemRef.current = updated;
            return updated;
          });
        }
      } finally {
        if (!cancelled) {
          setIsHydratingSupporting(false);
          setSupportingSettledIds((prev) => (prev[targetId] ? prev : { ...prev, [targetId]: true }));
        }
      }
    };

    void loadSupporting();
    return () => {
      cancelled = true;
    };
  }, [
    currentItem.id,
    activeDetailTab,
    currentItem._detailHydrated,
    currentItem._supportingHydrated,
    currentItem.supportingJsonId,
    currentItem.insightJsonId,
    currentItem.storageNodeUrl,
    currentItem.supportingReferences?.translatedLanguages,
    currentItem.supportingReferences?._supportingSharded,
  ]);

  const pubInfo: PubInfo = useMemo(() => parseJsonField(currentItem.pubInfo), [currentItem.pubInfo]);
  const identifiers: Identifiers = useMemo(() => parseJsonField(currentItem.identifiers), [currentItem.identifiers]);
  const tags = useMemo(() => parseJsonField(currentItem.tags, { keywords: [], labels: [] }), [currentItem.tags]);
  const supportingData: SupportingData = useMemo(() => parseJsonField(currentItem.supportingReferences, { references: [], videoUrl: null, images: [], videos: [], structuredReferences: [] }), [currentItem.supportingReferences]);

  const hasSupportingPointer =
    isValidS3AssetKey(currentItem.supportingJsonId) ||
    isValidS3AssetKey(currentItem.insightJsonId);

  const isDetailHydrationPending =
    (!currentItem._detailHydrated && !detailSettledIds[currentItem.id]) || isHydratingDetail;

  const isSupportingHydrationPending =
    isDetailHydrationPending ||
    isHydratingSupporting ||
    (hasSupportingPointer &&
      !currentItem._supportingHydrated &&
      !supportingSettledIds[currentItem.id]);

  const rawTopic = (currentItem.topic || '').trim();
  const cleanTopic = rawTopic.toLowerCase() === 'undefined' ? '' : rawTopic;
  const lazyQueryTerm = cleanTopic || (currentItem.title || '').trim();

  const hasVisualData = Array.isArray(supportingData.images) && supportingData.images.length > 0;
  const hasVideoData = Array.isArray(supportingData.videos) && supportingData.videos.length > 0;
  const hasReferencesData =
    (Array.isArray(supportingData.structuredReferences) &&
      supportingData.structuredReferences.length > 0) ||
    (Array.isArray(supportingData.references) && supportingData.references.length > 0);

  const shouldShowVisualSkeleton =
    isDetailHydrationPending ||
    (!hasVisualData && Boolean(lazyQueryTerm) && !lazyDiscoveryDone[currentItem.id]?.visual);

  const shouldShowVideoSkeleton =
    isDetailHydrationPending ||
    (!hasVideoData && Boolean(lazyQueryTerm) && !lazyDiscoveryDone[currentItem.id]?.video);

  const shouldShowReferencesSkeleton =
    isSupportingHydrationPending ||
    (!hasReferencesData && Boolean(lazyQueryTerm) && !lazyDiscoveryDone[currentItem.id]?.references);

  const markLazyTabDone = useCallback(
    (targetId: string, tab: 'visual' | 'video' | 'references') => {
      if (!isMountedRef.current) return;
      setLazyDiscoveryDone((prev) => {
        if (prev[targetId]?.[tab]) return prev;
        return {
          ...prev,
          [targetId]: {
            ...(prev[targetId] || {}),
            [tab]: true,
          },
        };
      });
    },
    []
  );

  useEffect(() => {
    const targetId = currentItem.id;
    if (!targetId || isTourDemoActive || isDemoLibraryId(targetId)) return;

    if (!lazyInFlightRef.current[targetId]) {
      lazyInFlightRef.current[targetId] = {};
    }

    if (activeDetailTab === 'visual') {
      if (isDetailHydrationPending) return;
      if (hasVisualData || !lazyQueryTerm) {
        markLazyTabDone(targetId, 'visual');
        return;
      }
      if (lazyDiscoveryDone[targetId]?.visual || lazyInFlightRef.current[targetId].visual) {
        return;
      }

      lazyInFlightRef.current[targetId].visual = true;
      const keywordsSnapshot = tags.keywords || [];
      const fallbackTitle = currentItemRef.current.title;
      void (async () => {
        try {
          const res = await searchImages({
            query: synthesizeVisualQuery(lazyQueryTerm, keywordsSnapshot, 'diagram'),
            keywords: keywordsSnapshot,
            source: 'all',
            limit: 12,
          });
          if (res.candidates.length > 0 && isMountedRef.current && currentItemRef.current.id === targetId) {
            const galleryItems = res.candidates.map((c) => ({
              id: c.id,
              url: c.url,
              thumbnailUrl: c.thumbnailUrl || c.url,
              title: c.title || fallbackTitle,
              sourceUrl: c.sourceUrl,
              sourceTitle: c.sourceTitle,
              width: c.width,
              height: c.height,
              provider: c.provider || 'web',
            }));
            const writePromise = handleUpdateGalleryImages(galleryItems);
            markLazyTabDone(targetId, 'visual');
            await writePromise;
          }
        } catch {
          // Ignore background lazy fetch error
        } finally {
          if (lazyInFlightRef.current[targetId]) {
            lazyInFlightRef.current[targetId].visual = false;
          }
          if (currentItemRef.current.id === targetId) {
            markLazyTabDone(targetId, 'visual');
          }
        }
      })();
      return;
    }

    if (activeDetailTab === 'video') {
      if (isDetailHydrationPending) return;
      if (hasVideoData || !lazyQueryTerm) {
        markLazyTabDone(targetId, 'video');
        return;
      }
      if (lazyDiscoveryDone[targetId]?.video || lazyInFlightRef.current[targetId].video) {
        return;
      }

      lazyInFlightRef.current[targetId].video = true;
      const keywordsSnapshot = tags.keywords || [];
      void (async () => {
        try {
          const res = await searchYouTubeVideos({
            query: lazyQueryTerm,
            keywords: keywordsSnapshot,
            synthesizePedagogical: false,
          });
          const embeddable = res.candidates.filter((c) => c.isEmbeddable !== false);
          const pool = embeddable.length > 0 ? embeddable : res.candidates;
          if (pool.length > 0 && isMountedRef.current && currentItemRef.current.id === targetId) {
            const recommendedVideos = pool.slice(0, 5).map((v) => ({
              videoId: v.videoId,
              title: v.title,
              embedUrl: v.embedUrl,
              thumbnailUrl: v.thumbnailUrl,
              duration: (v as any).duration || '',
              channelTitle: v.channelTitle,
            }));
            const writePromise = handleUpdateVideoRecommendation(
              currentItemRef.current.youtubeId || recommendedVideos[0]?.embedUrl || '',
              recommendedVideos
            );
            markLazyTabDone(targetId, 'video');
            await writePromise;
          }
        } catch {
          // Ignore background lazy fetch error
        } finally {
          if (lazyInFlightRef.current[targetId]) {
            lazyInFlightRef.current[targetId].video = false;
          }
          if (currentItemRef.current.id === targetId) {
            markLazyTabDone(targetId, 'video');
          }
        }
      })();
      return;
    }

    if (activeDetailTab === 'references') {
      if (isSupportingHydrationPending) return;
      if (hasReferencesData || !lazyQueryTerm) {
        markLazyTabDone(targetId, 'references');
        return;
      }
      if (lazyDiscoveryDone[targetId]?.references || lazyInFlightRef.current[targetId].references) {
        return;
      }

      lazyInFlightRef.current[targetId].references = true;
      void (async () => {
        try {
          const res = await searchAcademicPapers({
            query: lazyQueryTerm,
            page: 1,
            limit: 10,
            searchField: 'all',
            sortBy: 'relevance',
          });
          if (!isMountedRef.current || currentItemRef.current.id !== targetId) return;
          const fresh = res.items.filter((c) => !isSameArticleAsLibraryItem(currentItemRef.current, c));
          if (fresh.length > 0) {
            const legacyStrs = fresh.map(formatReferenceCitationText);
            const writePromise = handleUpdateReferences(fresh, legacyStrs);
            markLazyTabDone(targetId, 'references');
            await writePromise;
          }
        } catch {
          // Ignore background lazy fetch error
        } finally {
          if (lazyInFlightRef.current[targetId]) {
            lazyInFlightRef.current[targetId].references = false;
          }
          if (currentItemRef.current.id === targetId) {
            markLazyTabDone(targetId, 'references');
          }
        }
      })();
    }
  }, [
    activeDetailTab,
    currentItem.id,
    isDetailHydrationPending,
    isSupportingHydrationPending,
    hasVisualData,
    hasVideoData,
    hasReferencesData,
    lazyQueryTerm,
    lazyDiscoveryDone,
    tags.keywords,
    markLazyTabDone,
  ]);

  const handleUpdateSearchQuery = useCallback(
    async (queryKey: 'literatureQuery' | 'youtubeQuery' | 'imageQuery', rawQuery: string) => {
      const cleanQuery = (rawQuery || '').trim();
      if (!cleanQuery) return;

      const snapshot = currentItemRef.current;
      const targetId = snapshot.id;
      const prevSaved = snapshot.supportingReferences?.queries?.[queryKey]?.trim() || '';
      if (prevSaved === cleanQuery) return;

      latestQueriesOverrideRef.current[targetId] = {
        ...(latestQueriesOverrideRef.current[targetId] || {}),
        [queryKey]: cleanQuery,
      };

      const optimisticItem: LibraryItem = {
        ...snapshot,
        supportingReferences: {
          ...(snapshot.supportingReferences || supportingData),
          queries: {
            ...(snapshot.supportingReferences?.queries || supportingData.queries || {}),
            ...latestQueriesOverrideRef.current[targetId],
          },
        },
        updatedAt: new Date().toISOString(),
      };

      currentItemRef.current = optimisticItem;
      setCurrentItem(optimisticItem);
      if (onUpdateOptimistic) onUpdateOptimistic(optimisticItem);

      supportingWriteChainRef.current = supportingWriteChainRef.current
        .catch(() => {})
        .then(async () => {
          const latestSnapshot =
            currentItemRef.current.id === targetId ? currentItemRef.current : optimisticItem;
          const hydratedBase = await ensureHydratedBase(latestSnapshot);
          const itemToSave: LibraryItem = {
            ...hydratedBase,
            supportingReferences: {
              ...(hydratedBase.supportingReferences || { references: [] }),
              queries: {
                ...(hydratedBase.supportingReferences?.queries || {}),
                ...(latestQueriesOverrideRef.current[targetId] || {}),
              },
            },
            updatedAt: new Date().toISOString(),
          };
          const res = await saveLibraryItemWithShard(itemToSave, { skipShardUpload: true });
          if (res.success && currentItemRef.current.id === targetId) {
            const finalMerged = mergeLatestQueryOverrides(res.item);
            // Preserve newer local supportingReferences mutations if another tab edit happened concurrently
            const currentSupporting = currentItemRef.current.supportingReferences;
            const finalItem: LibraryItem = {
              ...finalMerged,
              supportingReferences: {
                ...(finalMerged.supportingReferences || { references: [] }),
                images: currentSupporting?.images ?? finalMerged.supportingReferences?.images,
                videos: currentSupporting?.videos ?? finalMerged.supportingReferences?.videos,
                conceptVideos:
                  currentSupporting?.conceptVideos ??
                  finalMerged.supportingReferences?.conceptVideos,
                videoUrl:
                  currentSupporting?.videoUrl !== undefined
                    ? currentSupporting.videoUrl
                    : finalMerged.supportingReferences?.videoUrl,
                structuredReferences:
                  currentSupporting?.structuredReferences ??
                  finalMerged.supportingReferences?.structuredReferences,
                references:
                  currentSupporting?.references ??
                  finalMerged.supportingReferences?.references ??
                  [],
                queries: {
                  ...(finalMerged.supportingReferences?.queries || {}),
                  ...(latestQueriesOverrideRef.current[targetId] || {}),
                },
              },
            };
            currentItemRef.current = finalItem;
            setCurrentItem(finalItem);
            if (onUpdateOptimistic) onUpdateOptimistic(finalItem);
          }
        });

      await supportingWriteChainRef.current;
    },
    [ensureHydratedBase, mergeLatestQueryOverrides, onUpdateOptimistic, supportingData]
  );

  const handleUpdateGalleryImages = async (newImages: GalleryImageItem[]) => {
    const targetId = currentItemRef.current.id;
    const optimisticBase = mergeLatestQueryOverrides(currentItemRef.current);
    const optimisticItem: LibraryItem = {
      ...optimisticBase,
      supportingReferences: {
        ...(optimisticBase.supportingReferences || supportingData),
        images: newImages,
      },
      updatedAt: new Date().toISOString(),
    };
    setCurrentItem(optimisticItem);
    currentItemRef.current = optimisticItem;
    if (onUpdateOptimistic) onUpdateOptimistic(optimisticItem);

    supportingWriteChainRef.current = supportingWriteChainRef.current
      .catch(() => {})
      .then(async () => {
        const previousItem = await ensureHydratedBase(currentItemRef.current);
        const updatedRef = {
          ...(previousItem.supportingReferences || supportingData),
          images: newImages,
          queries: {
            ...(previousItem.supportingReferences?.queries || supportingData.queries || {}),
            ...(latestQueriesOverrideRef.current[targetId] || {}),
          },
        };
        const updatedItem = {
          ...previousItem,
          supportingReferences: updatedRef,
          updatedAt: new Date().toISOString(),
        };
        try {
          const res = await saveLibraryItemWithShard(updatedItem, { skipShardUpload: true });
          if (!res.success) {
            throw new Error('DB sync failed');
          }
          const finalItem = mergeLatestQueryOverrides(res.item);
          setCurrentItem(finalItem);
          currentItemRef.current = finalItem;
          if (onUpdateOptimistic) onUpdateOptimistic(finalItem);
        } catch {
          setCurrentItem(previousItem);
          currentItemRef.current = previousItem;
          if (onUpdateOptimistic) onUpdateOptimistic(previousItem);
          showXeenapsToast('error', 'Failed to save visual gallery updates.');
        }
      });

    await supportingWriteChainRef.current;
  };

  const handleUpdateVideoRecommendation = async (newActiveUrl: string, candidateVideos?: RecommendedVideoData[]) => {
    const targetId = currentItemRef.current.id;
    const optimisticBase = mergeLatestQueryOverrides(currentItemRef.current);
    const optimisticRef = {
      ...(optimisticBase.supportingReferences || supportingData),
      videoUrl: newActiveUrl,
      videos: candidateVideos !== undefined ? candidateVideos : (optimisticBase.supportingReferences || supportingData).videos,
    };
    const optimisticItem: LibraryItem = {
      ...optimisticBase,
      youtubeId: newActiveUrl,
      supportingReferences: optimisticRef,
      updatedAt: new Date().toISOString(),
    };
    setCurrentItem(optimisticItem);
    currentItemRef.current = optimisticItem;
    if (onUpdateOptimistic) onUpdateOptimistic(optimisticItem);

    supportingWriteChainRef.current = supportingWriteChainRef.current
      .catch(() => {})
      .then(async () => {
        const previousItem = await ensureHydratedBase(currentItemRef.current);
        const baseRef = previousItem.supportingReferences || supportingData;
        const updatedRef = {
          ...baseRef,
          videoUrl: newActiveUrl,
          videos: candidateVideos !== undefined ? candidateVideos : baseRef.videos,
          queries: {
            ...(baseRef.queries || {}),
            ...(latestQueriesOverrideRef.current[targetId] || {}),
          },
        };
        const updatedItem = {
          ...previousItem,
          youtubeId: newActiveUrl,
          supportingReferences: updatedRef,
          updatedAt: new Date().toISOString(),
        };
        try {
          const res = await saveLibraryItemWithShard(updatedItem, { skipShardUpload: true });
          if (!res.success) {
            throw new Error('DB sync failed');
          }
          const finalItem = mergeLatestQueryOverrides(res.item);
          setCurrentItem(finalItem);
          currentItemRef.current = finalItem;
          if (onUpdateOptimistic) onUpdateOptimistic(finalItem);
        } catch {
          setCurrentItem(previousItem);
          currentItemRef.current = previousItem;
          if (onUpdateOptimistic) onUpdateOptimistic(previousItem);
          showXeenapsToast('error', 'Failed to save video updates.');
        }
      });

    await supportingWriteChainRef.current;
  };

  const handleUpdateAudios = async (newAudios: AudioTrackItem[], activeAudioUrl?: string) => {
    const previousItem = await ensureSupportingHydrated(currentItemRef.current);
    const baseRef = previousItem.supportingReferences || supportingData;
    const updatedRef = {
      ...baseRef,
      audios: newAudios,
      audioUrl: activeAudioUrl !== undefined ? activeAudioUrl : baseRef.audioUrl,
    };
    const updatedItem = {
      ...previousItem,
      supportingReferences: updatedRef,
      updatedAt: new Date().toISOString(),
    };
    setCurrentItem(updatedItem);
    currentItemRef.current = updatedItem;
    if (onUpdateOptimistic) onUpdateOptimistic(updatedItem);
    try {
      const res = await saveLibraryItemWithShard(updatedItem, { dirtyShards: ['supporting'] });
      if (!res.success) {
        throw new Error('Failed to persist audio track to database.');
      }
      setCurrentItem(res.item);
      currentItemRef.current = res.item;
      if (onUpdateOptimistic) onUpdateOptimistic(res.item);
    } catch (err) {
      setCurrentItem(previousItem);
      currentItemRef.current = previousItem;
      if (onUpdateOptimistic) onUpdateOptimistic(previousItem);
      showXeenapsToast('error', 'Failed to save audio updates.');
      throw err;
    }
  };

  const handleUpdateConceptVideos = async (newConceptVideos: ConceptVideoItem[]) => {
    const previousItem = await ensureHydratedBase(currentItemRef.current);
    const baseRef = previousItem.supportingReferences || supportingData;
    const updatedRef = {
      ...baseRef,
      conceptVideos: newConceptVideos,
    };
    const updatedItem = {
      ...previousItem,
      supportingReferences: updatedRef,
      updatedAt: new Date().toISOString(),
    };
    setCurrentItem(updatedItem);
    currentItemRef.current = updatedItem;
    if (onUpdateOptimistic) onUpdateOptimistic(updatedItem);
    try {
      const res = await saveLibraryItemWithShard(updatedItem, { skipShardUpload: true });
      if (!res.success) {
        throw new Error('Failed to persist explainer video to database.');
      }
      setCurrentItem(res.item);
      currentItemRef.current = res.item;
      if (onUpdateOptimistic) onUpdateOptimistic(res.item);
    } catch (err) {
      setCurrentItem(previousItem);
      currentItemRef.current = previousItem;
      if (onUpdateOptimistic) onUpdateOptimistic(previousItem);
      showXeenapsToast('error', 'Failed to save explainer video updates.');
      throw err;
    }
  };

  const handleUpdateReferences = async (newStructured: LiteratureArticle[], newLegacyStrings: string[]) => {
    const targetId = currentItemRef.current.id;
    const optimisticBase = mergeLatestQueryOverrides(currentItemRef.current);
    const optimisticItem: LibraryItem = {
      ...optimisticBase,
      supportingReferences: {
        ...(optimisticBase.supportingReferences || supportingData),
        structuredReferences: newStructured,
        references: newLegacyStrings,
      },
      updatedAt: new Date().toISOString(),
    };
    setCurrentItem(optimisticItem);
    currentItemRef.current = optimisticItem;
    if (onUpdateOptimistic) onUpdateOptimistic(optimisticItem);

    supportingWriteChainRef.current = supportingWriteChainRef.current
      .catch(() => {})
      .then(async () => {
        const previousItem = await ensureSupportingHydrated(currentItemRef.current);
        const baseRef = previousItem.supportingReferences || supportingData;
        const updatedRef = {
          ...baseRef,
          structuredReferences: newStructured,
          references: newLegacyStrings,
          queries: {
            ...(baseRef.queries || {}),
            ...(latestQueriesOverrideRef.current[targetId] || {}),
          },
        };
        const updatedItem = {
          ...previousItem,
          supportingReferences: updatedRef,
          updatedAt: new Date().toISOString(),
        };
        try {
          const res = await saveLibraryItemWithShard(updatedItem, { dirtyShards: ['supporting'] });
          if (!res.success) {
            throw new Error('DB sync failed');
          }
          const finalItem = mergeLatestQueryOverrides(res.item);
          setCurrentItem(finalItem);
          currentItemRef.current = finalItem;
          if (onUpdateOptimistic) onUpdateOptimistic(finalItem);
        } catch {
          setCurrentItem(previousItem);
          currentItemRef.current = previousItem;
          if (onUpdateOptimistic) onUpdateOptimistic(previousItem);
          showXeenapsToast('error', 'Failed to save reference updates.');
        }
      });

    await supportingWriteChainRef.current;
  };

  const handleOpenLinkedLibraryItem = async (libraryItemId: string, fallbackUrl?: string) => {
    if (!(await confirmLeaveAllIfDirty())) {
      return;
    }

    if (libraryItemId === currentItem.id) {
      setActiveDetailTab('overview');
      contentScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    const targetItem = await fetchLibraryItemByIdFromSupabase(libraryItemId);
    if (targetItem) {
      setItemHistoryStack((prev) => [
        ...prev,
        { item: currentItemRef.current, returnTab: activeDetailTab },
      ]);
      currentItemRef.current = targetItem;
      setCurrentItem(targetItem);
      syncExplanationBaseline(targetItem);
      setExplanationDiscardNonce(0);
      setActiveDetailTab('overview');
      contentScrollRef.current?.scrollTo({ top: 0 });
      return;
    }

    if (fallbackUrl) {
      window.open(fallbackUrl, '_blank', 'noopener,noreferrer');
      return;
    }

    showXeenapsToast('warning', 'Linked library item could not be found.');
  };

  const handleUpdateMindmap = async (newMindmap: MindmapExportData): Promise<boolean> => {
    const previousItem = await ensureHydratedBase(currentItemRef.current);
    const updatedItem = {
      ...previousItem,
      mindmap_data: newMindmap,
      mindmapData: newMindmap,
      _mindmapHydrated: true,
      updatedAt: new Date().toISOString(),
    };
    setCurrentItem(updatedItem);
    currentItemRef.current = updatedItem;
    if (onUpdateOptimistic) onUpdateOptimistic(updatedItem);
    try {
      const res = await saveLibraryItemWithShard(updatedItem, { dirtyShards: ['mindmap'] });
      if (!res.success) {
        throw new Error('DB sync failed');
      }
      setCurrentItem(res.item);
      currentItemRef.current = res.item;
      if (onUpdateOptimistic) onUpdateOptimistic(res.item);
      return true;
    } catch {
      setCurrentItem(previousItem);
      currentItemRef.current = previousItem;
      if (onUpdateOptimistic) onUpdateOptimistic(previousItem);
      showXeenapsToast('error', 'Failed to save Mind Map updates.');
      return false;
    }
  };
  
  const displayDate = formatDate(currentItem.fullDate || currentItem.year);
  const authorsText = Array.isArray(currentItem.authors) ? currentItem.authors.join(', ') : (currentItem.authors || 'Unknown');

  const LANG_OPTIONS = [
    { label: "English", code: "en" },
    { label: "Indonesian", code: "id" },
    { label: "Portuguese", code: "pt" },
    { label: "Spanish", code: "es" },
    { label: "German", code: "de" },
    { label: "French", code: "fr" },
    { label: "Dutch", code: "nl" },
    { label: "Mandarin", code: "zh" },
    { label: "Japanese", code: "ja" },
    { label: "Vietnamese", code: "vi" },
    { label: "Thai", code: "th" },
    { label: "Hindi", code: "hi" },
    { label: "Turkish", code: "tr" },
    { label: "Russian", code: "ru" },
    { label: "Arabic", code: "ar" }
  ];

  const handleOpenLink = (url: string | null) => {
    if (url) window.open(url, '_blank', 'noopener,noreferrer');
  };

  const handleCopy = (e: React.MouseEvent, text: string) => {
    e.stopPropagation();
    navigator.clipboard.writeText(text);
    showXeenapsToast('success', 'Reference Copied!');
  };

  const handleAutoSearchVideo = async () => {
    if (isSearchingVideo) return;
    setIsSearchingVideo(true);
    showXeenapsToast('info', 'Searching relevant video...');
    const previousItem = currentItemRef.current;

    try {
      const video = await searchTopRelevantVideo({
        title: previousItem.title,
        keywords: tags.keywords || []
      });

      if (video && video.embedUrl) {
        const hydratedPrev = await ensureHydratedBase(previousItem);
        const updatedRef = { ...(hydratedPrev.supportingReferences || supportingData), videoUrl: video.embedUrl };
        const updatedItem = {
          ...hydratedPrev,
          youtubeId: video.embedUrl,
          supportingReferences: updatedRef,
          updatedAt: new Date().toISOString(),
        };
        showXeenapsToast('info', 'Saving video recommendation...');
        setCurrentItem(updatedItem);
        currentItemRef.current = updatedItem;
        if (onUpdateOptimistic) onUpdateOptimistic(updatedItem);

        const res = await saveLibraryItemWithShard(updatedItem, { skipShardUpload: true });
        if (!res.success) {
          setCurrentItem(previousItem);
          currentItemRef.current = previousItem;
          if (onUpdateOptimistic) onUpdateOptimistic(previousItem);
          showXeenapsToast('error', 'Failed to save video recommendation to database.');
          return;
        }
        setCurrentItem(res.item);
        currentItemRef.current = res.item;
        if (onUpdateOptimistic) onUpdateOptimistic(res.item);
        showXeenapsToast('success', `Found: ${video.title.substring(0, 35)}...`);
      } else {
        showXeenapsToast('info', 'No relevant video found');
      }
    } catch (err) {
      setCurrentItem(previousItem);
      currentItemRef.current = previousItem;
      if (onUpdateOptimistic) onUpdateOptimistic(previousItem);
      showXeenapsToast('error', 'Failed to search video');
    } finally {
      setIsSearchingVideo(false);
    }
  };

  const handleReplaceVideo = async () => {
    const swalRes = await Swal.fire({
      ...XEENAPS_SWAL_CONFIG,
      title: "Replace Video",
      text: "Paste a YouTube URL to replace the current recommendation",
      input: "url",
      inputPlaceholder: "https://www.youtube.com/watch?v=...",
      showCancelButton: true,
      confirmButtonText: "Replace",
    });

    if (swalRes.isConfirmed && swalRes.value) {
      const url = swalRes.value as string;
      const match = url.match(/(?:youtube\.com\/(?:[^\/]+\/.+\/|(?:v|e(?:mbed)?)\/|.*[?&]v=)|youtu\.be\/)([^"&?\/\s]{11})/i);
      if (match && match[1]) {
        const videoId = match[1];
        const embedUrl = `https://www.youtube.com/embed/${videoId}`;
        const previousItem = await ensureHydratedBase(currentItemRef.current);
        const updatedRef = { ...(previousItem.supportingReferences || supportingData), videoUrl: embedUrl };
        const updatedItem = {
          ...previousItem,
          youtubeId: embedUrl,
          supportingReferences: updatedRef,
          updatedAt: new Date().toISOString(),
        };
        
        showXeenapsToast('info', 'Updating video...');
        setCurrentItem(updatedItem);
        currentItemRef.current = updatedItem;
        if (onUpdateOptimistic) onUpdateOptimistic(updatedItem);

        try {
          const res = await saveLibraryItemWithShard(updatedItem, { skipShardUpload: true });
          if (!res.success) throw new Error('DB sync failed');
          setCurrentItem(res.item);
          currentItemRef.current = res.item;
          if (onUpdateOptimistic) onUpdateOptimistic(res.item);
          showXeenapsToast('success', 'Video Replaced');
        } catch (e) {
          showXeenapsToast('error', 'Failed to save video');
          setCurrentItem(previousItem);
          currentItemRef.current = previousItem;
          if (onUpdateOptimistic) onUpdateOptimistic(previousItem);
        }
      } else {
        showXeenapsToast('error', 'Invalid YouTube URL');
      }
    }
  };

  const handleDeleteVideo = async () => {
    const swalRes = await Swal.fire({
      ...XEENAPS_SWAL_CONFIG,
      title: "Remove Video?",
      text: "Are you sure you want to remove the video recommendation?",
      icon: "warning",
      showCancelButton: true,
      confirmButtonText: "Remove",
    });
    
    if (swalRes.isConfirmed) {
      const previousItem = await ensureHydratedBase(currentItemRef.current);
      const updatedRef = { ...(previousItem.supportingReferences || supportingData), videoUrl: "" };
      const updatedItem = {
        ...previousItem,
        youtubeId: "",
        supportingReferences: updatedRef,
        updatedAt: new Date().toISOString(),
      };

      showXeenapsToast('info', 'Removing video...');
      setCurrentItem(updatedItem);
      currentItemRef.current = updatedItem;
      if (onUpdateOptimistic) onUpdateOptimistic(updatedItem);

      try {
        const res = await saveLibraryItemWithShard(updatedItem, { skipShardUpload: true });
        if (!res.success) throw new Error('DB sync failed');
        setCurrentItem(res.item);
        currentItemRef.current = res.item;
        if (onUpdateOptimistic) onUpdateOptimistic(res.item);
        showXeenapsToast('success', 'Video Removed');
      } catch (e) {
        showXeenapsToast('error', 'Failed to save');
        setCurrentItem(previousItem);
        currentItemRef.current = previousItem;
        if (onUpdateOptimistic) onUpdateOptimistic(previousItem);
      }
    }
  };

  const handleTogglePinGalleryImage = async (candidate: ImageCandidate | GalleryImageItem) => {
    const previousItem = await ensureHydratedBase(currentItemRef.current);
    const baseRef = previousItem.supportingReferences || supportingData;
    const currentImages = baseRef.images || [];
    const exists = currentImages.some(img => img.id === candidate.id || img.url === candidate.url);

    let updatedImages: GalleryImageItem[];
    if (exists) {
      updatedImages = currentImages.filter(img => img.id !== candidate.id && img.url !== candidate.url);
    } else {
      const newImage: GalleryImageItem = {
        id: candidate.id || `img-${Date.now()}`,
        url: candidate.url,
        thumbnailUrl: candidate.thumbnailUrl || candidate.url,
        title: candidate.title || previousItem.title,
        sourceUrl: candidate.sourceUrl,
        sourceTitle: candidate.sourceTitle,
        width: candidate.width,
        height: candidate.height,
        provider: candidate.provider,
        isPinned: true
      };
      updatedImages = [...currentImages, newImage];
    }

    const updatedRef = { ...baseRef, images: updatedImages };
    const updatedItem = {
      ...previousItem,
      supportingReferences: updatedRef,
      updatedAt: new Date().toISOString(),
    };

    setCurrentItem(updatedItem);
    currentItemRef.current = updatedItem;
    if (onUpdateOptimistic) onUpdateOptimistic(updatedItem);

    try {
      const res = await saveLibraryItemWithShard(updatedItem, { skipShardUpload: true });
      if (!res.success) throw new Error('DB sync failed');
      setCurrentItem(res.item);
      currentItemRef.current = res.item;
      if (onUpdateOptimistic) onUpdateOptimistic(res.item);
      showXeenapsToast('success', exists ? 'Image unpinned.' : 'Image pinned to Library!');
    } catch {
      setCurrentItem(previousItem);
      currentItemRef.current = previousItem;
      if (onUpdateOptimistic) onUpdateOptimistic(previousItem);
      showXeenapsToast('error', 'Failed to save image update.');
    }
  };

  const handleManualAddImage = async () => {
    const { value: formValues } = await Swal.fire({
      ...XEENAPS_SWAL_CONFIG,
      title: 'Add Visual / Image Manually',
      html: `
        <div class="space-y-3 text-left">
          <div>
            <label class="text-[10px] font-bold text-gray-500 uppercase">Image URL (Direct Image Link)</label>
            <input id="swal-img-url" class="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs mt-1" placeholder="https://..." />
          </div>
          <div>
            <label class="text-[10px] font-bold text-gray-500 uppercase">Title / Visual Caption</label>
            <input id="swal-img-title" class="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs mt-1" placeholder="Flowchart / model architecture..." />
          </div>
        </div>
      `,
      focusConfirm: false,
      showCancelButton: true,
      confirmButtonText: 'Save Visual',
      preConfirm: () => {
        const url = (document.getElementById('swal-img-url') as HTMLInputElement)?.value?.trim();
        const title = (document.getElementById('swal-img-title') as HTMLInputElement)?.value?.trim();
        if (!url) {
          Swal.showValidationMessage('Image URL is required');
          return false;
        }
        return { url, title: title || currentItem.title };
      }
    });

    if (formValues) {
      const previousItem = await ensureHydratedBase(currentItemRef.current);
      const baseRef = previousItem.supportingReferences || supportingData;
      const currentImages = baseRef.images || [];
      const newImg: GalleryImageItem = {
        id: `custom-${Date.now()}`,
        url: formValues.url,
        thumbnailUrl: formValues.url,
        title: formValues.title,
        provider: 'custom',
        isPinned: true
      };
      const updatedRef = { ...baseRef, images: [...currentImages, newImg] };
      const updatedItem = { ...previousItem, supportingReferences: updatedRef, updatedAt: new Date().toISOString() };

      setCurrentItem(updatedItem);
      currentItemRef.current = updatedItem;
      if (onUpdateOptimistic) onUpdateOptimistic(updatedItem);

      try {
        const res = await saveLibraryItemWithShard(updatedItem, { skipShardUpload: true });
        if (!res.success) throw new Error('DB sync failed');
        setCurrentItem(res.item);
        currentItemRef.current = res.item;
        if (onUpdateOptimistic) onUpdateOptimistic(res.item);
        showXeenapsToast('success', 'Visual added successfully!');
      } catch {
        setCurrentItem(previousItem);
        currentItemRef.current = previousItem;
        if (onUpdateOptimistic) onUpdateOptimistic(previousItem);
        showXeenapsToast('error', 'Failed to save visual.');
      }
    }
  };

  const handleDeleteGalleryImage = async (imageId: string) => {
    const isConfirmed = await showXeenapsDeleteConfirm(1);
    if (isConfirmed) {
      const previousItem = await ensureHydratedBase(currentItemRef.current);
      const baseRef = previousItem.supportingReferences || supportingData;
      const currentImages = baseRef.images || [];
      const updatedImages = currentImages.filter(img => img.id !== imageId);
      const updatedRef = { ...baseRef, images: updatedImages };
      const updatedItem = { ...previousItem, supportingReferences: updatedRef, updatedAt: new Date().toISOString() };

      setCurrentItem(updatedItem);
      currentItemRef.current = updatedItem;
      if (onUpdateOptimistic) onUpdateOptimistic(updatedItem);

      try {
        const res = await saveLibraryItemWithShard(updatedItem, { skipShardUpload: true });
        if (!res.success) throw new Error('DB sync failed');
        setCurrentItem(res.item);
        currentItemRef.current = res.item;
        if (onUpdateOptimistic) onUpdateOptimistic(res.item);
        showXeenapsToast('success', 'Image removed from gallery.');
      } catch {
        setCurrentItem(previousItem);
        currentItemRef.current = previousItem;
        if (onUpdateOptimistic) onUpdateOptimistic(previousItem);
        showXeenapsToast('error', 'Failed to update gallery.');
      }
    }
  };

  const handleToggleAction = async (property: 'isBookmarked' | 'isFavorite') => {
    if (isTourDemoActive) return;
    const previousItem = currentItemRef.current;
    const newValue = property === 'isBookmarked' ? !isBookmarked : !isFavorite;
    const dbField = property === 'isBookmarked' ? 'isbookmarked' : 'isfavorite';
    
    if (property === 'isBookmarked') setIsBookmarked(newValue);
    else setIsFavorite(newValue);
    
    const updatedItem = { ...previousItem, [property]: newValue, updatedAt: new Date().toISOString() };
    setCurrentItem(updatedItem);
    currentItemRef.current = updatedItem;
    
    if (onUpdateOptimistic) {
      onUpdateOptimistic(updatedItem);
    }

    try {
      const saved = await patchLibraryItemMetadataInSupabase(updatedItem.id, { [dbField]: newValue });
      if (!saved) {
        throw new Error('DB sync failed');
      }
    } catch (e) {
      if (property === 'isBookmarked') setIsBookmarked(!newValue);
      else setIsFavorite(!newValue);
      setCurrentItem(previousItem);
      currentItemRef.current = previousItem;
      if (onUpdateOptimistic) onUpdateOptimistic(previousItem);
      showXeenapsToast('error', 'Failed to sync with server');
    }
  };

  const stageInsightTransform = async (
    transform: (latestInsight: NonNullable<LibraryItem['explanationInsight']>) => NonNullable<LibraryItem['explanationInsight']>
  ) => {
    const prev = await ensureHydratedBase(currentItemRef.current);
    const latestInsight = prev.explanationInsight || prev.supportingReferences?.explanationInsight;
    if (!latestInsight) return;

    const nextInsight = transform(latestInsight);
    const updatedSupporting = {
      ...(prev.supportingReferences || { references: [] }),
      explanationInsight: nextInsight,
    };
    const nextItem: LibraryItem = {
      ...prev,
      explanationInsight: nextInsight,
      supportingReferences: updatedSupporting,
      _explanationHydrated: true,
      updatedAt: new Date().toISOString(),
    };

    stageExplanationDraft(nextItem);
  };

  const handleCancelAiGeneration = useCallback(() => {
    const activeController = aiAbortControllerRef.current;
    aiAbortControllerRef.current = null;
    if (activeController) {
      activeController.abort('USER_CANCEL');
    }
    setExplanationGenerationOutcome((prev) => ({ nonce: (prev?.nonce || 0) + 1, status: 'cancelled' }));
    setIsGeneratingInsights(false);
    setIsGeneratingOutline(false);
    setLoadingSubchapterKey(null);
    setLoadingChapterIndex(null);
    showXeenapsToast('info', 'Process cancelled.');
  }, []);

  const handleGenerateInsights = async (provider?: string, language?: string) => {
    if (isGeneratingInsights || isGeneratingOutline || isFetchingStoredInsights) return;

    if (aiAbortControllerRef.current) {
      aiAbortControllerRef.current.abort('REPLACED');
    }
    const controller = new AbortController();
    aiAbortControllerRef.current = controller;
    const timeoutId = setTimeout(() => {
      controller.abort('TIMEOUT');
    }, 600000);

    setIsGeneratingInsights(true);
    showXeenapsToast('info', 'Analyzing source material...');

    try {
      const latestItem = await ensureHydratedBase(currentItemRef.current);
      const existingInsight = latestItem.explanationInsight || latestItem.supportingReferences?.explanationInsight;
      const data = await generateCoreExplanationInsights(latestItem, provider, language, controller.signal);
      if (controller.signal.aborted || aiAbortControllerRef.current !== controller) {
        return;
      }
      if (data) {
        // Preserve existing Deep Learning Outline chapters & sub-topics (Stage 1B) when regenerating Core Insights (Stage 1A)
        const preservedModules =
          existingInsight?.learningModules && existingInsight.learningModules.length > 0
            ? existingInsight.learningModules
            : data.insight.learningModules;
        const mergedInsight: ExplanationInsightData = {
          ...data.insight,
          learningModules: preservedModules,
        };
        const updatedSupportingReferences = {
          ...(latestItem.supportingReferences || { references: [] }),
          explanationInsight: mergedInsight
        };
        const updated: LibraryItem = {
          ...latestItem,
          researchMethodology: data.researchMethodology,
          summary: data.summary,
          strength: data.strength,
          weakness: data.weakness,
          unfamiliarTerminology: data.unfamiliarTerminology || latestItem.unfamiliarTerminology,
          explanationInsight: mergedInsight,
          supportingReferences: updatedSupportingReferences,
          _explanationHydrated: true,
          updatedAt: new Date().toISOString()
        };
        if (controller.signal.aborted || aiAbortControllerRef.current !== controller) {
          return;
        }
        setSectionViewLanguages((prev) => {
          const next = { ...prev };
          delete next.triage;
          delete next.executiveSummary;
          delete next.criticalEvaluation;
          delete next.terminology;
          return next;
        });
        setEditingExplanationSection(null);
        stageExplanationDraft(updated);
        if (!controller.signal.aborted) {
          setExplanationGenerationOutcome((prev) => ({ nonce: (prev?.nonce || 0) + 1, status: 'success' }));
          showXeenapsToast('success', 'Cognitive analysis generated! Click Save Changes to sync.');
        }
      } else if (!controller.signal.aborted) {
        setExplanationGenerationOutcome((prev) => ({ nonce: (prev?.nonce || 0) + 1, status: 'error' }));
        showXeenapsToast('error', 'Failed to process cognitive analysis.');
      }
    } catch (e: any) {
      if (
        e === 'USER_CANCEL' ||
        e === 'REPLACED' ||
        ((controller.signal.aborted || e?.name === 'AbortError') && controller.signal.reason !== 'TIMEOUT')
      ) {
        setExplanationGenerationOutcome((prev) => ({ nonce: (prev?.nonce || 0) + 1, status: 'cancelled' }));
        return;
      }
      setExplanationGenerationOutcome((prev) => ({ nonce: (prev?.nonce || 0) + 1, status: 'error' }));
      showXeenapsToast('error', formatUserSafeAiError(e, 'Connection error occurred during analysis.'));
    } finally {
      clearTimeout(timeoutId);
      if (aiAbortControllerRef.current === controller) {
        aiAbortControllerRef.current = null;
        setIsGeneratingInsights(false);
      }
    }
  };

  const handleGenerateOutline = async (provider?: string, language?: string) => {
    if (isGeneratingInsights || isGeneratingOutline || isFetchingStoredInsights) return;

    if (aiAbortControllerRef.current) {
      aiAbortControllerRef.current.abort('REPLACED');
    }
    const controller = new AbortController();
    aiAbortControllerRef.current = controller;
    const timeoutId = setTimeout(() => {
      controller.abort('TIMEOUT');
    }, 600000);

    setIsGeneratingOutline(true);
    showXeenapsToast('info', 'Structuring Deep Learning chapter & sub-topic outline...');

    try {
      const latestItem = await ensureHydratedBase(currentItemRef.current);
      const existingInsight = latestItem.explanationInsight || latestItem.supportingReferences?.explanationInsight;
      const modules = await generateLearningOutline(latestItem, existingInsight, provider, language, controller.signal);

      if (controller.signal.aborted || aiAbortControllerRef.current !== controller) {
        return;
      }

      if (modules && modules.length > 0) {
        const baseInsight: ExplanationInsightData = existingInsight || {
          isEmpiricalStudy: false,
          generatedAt: new Date().toISOString(),
          providerUsed: 'gemini',
          criticalAppraisal: { strengths: [], weaknesses: [], limitations: [] },
        };
        const mergedInsight: ExplanationInsightData = {
          ...baseInsight,
          learningModules: modules,
        };
        const updatedSupportingReferences = {
          ...(latestItem.supportingReferences || { references: [] }),
          explanationInsight: mergedInsight,
        };
        const updated: LibraryItem = {
          ...latestItem,
          explanationInsight: mergedInsight,
          supportingReferences: updatedSupportingReferences,
          _explanationHydrated: true,
          updatedAt: new Date().toISOString(),
        };

        setSectionViewLanguages((prev) => {
          const next: Record<string, string> = {};
          for (const [k, v] of Object.entries(prev)) {
            if (!k.startsWith('chapter-') && !k.startsWith('subchapter-')) {
              next[k] = v;
            }
          }
          return next;
        });
        if (
          editingExplanationSection &&
          (editingExplanationSection.startsWith('chapter-') || editingExplanationSection.startsWith('subchapter-'))
        ) {
          setEditingExplanationSection(null);
        }
        stageExplanationDraft(updated);
        if (!controller.signal.aborted) {
          setExplanationGenerationOutcome((prev) => ({ nonce: (prev?.nonce || 0) + 1, status: 'success' }));
          showXeenapsToast('success', 'Learning outline created! Click Save Changes to sync.');
        }
      } else if (!controller.signal.aborted) {
        setExplanationGenerationOutcome((prev) => ({ nonce: (prev?.nonce || 0) + 1, status: 'error' }));
      }
    } catch (e: any) {
      if (
        e === 'USER_CANCEL' ||
        e === 'REPLACED' ||
        ((controller.signal.aborted || e?.name === 'AbortError') && controller.signal.reason !== 'TIMEOUT')
      ) {
        setExplanationGenerationOutcome((prev) => ({ nonce: (prev?.nonce || 0) + 1, status: 'cancelled' }));
        return;
      }
      setExplanationGenerationOutcome((prev) => ({ nonce: (prev?.nonce || 0) + 1, status: 'error' }));
      showXeenapsToast('error', formatUserSafeAiError(e, 'Failed to generate learning outline.'));
    } finally {
      clearTimeout(timeoutId);
      if (aiAbortControllerRef.current === controller) {
        aiAbortControllerRef.current = null;
        setIsGeneratingOutline(false);
      }
    }
  };

  const handleExplainSubchapter = async (
    chapterIndex: number,
    subchapterIndex: number,
    provider?: string,
    language?: string
  ) => {
    const latestItem = currentItemRef.current;
    const insight = latestItem.explanationInsight || latestItem.supportingReferences?.explanationInsight;
    const modules = insight?.learningModules;
    const targetModule = modules?.[chapterIndex];
    const targetSub = targetModule?.subsections?.[subchapterIndex];
    if (!targetModule || !targetSub) return;

    const subKey = `${chapterIndex}-${subchapterIndex}`;
    if (aiAbortControllerRef.current) {
      aiAbortControllerRef.current.abort('REPLACED');
    }
    const controller = new AbortController();
    aiAbortControllerRef.current = controller;
    const timeoutId = setTimeout(() => {
      controller.abort('TIMEOUT');
    }, 600000);

    setLoadingSubchapterKey(subKey);
    const activeProv = provider || localStorage.getItem('xeenaps_preferred_ai_provider') || insight?.providerUsed || 'GEMINI';
    const activeLang = language || localStorage.getItem('xeenaps_preferred_explanation_language') || insight?.targetLanguage || 'en';
    showXeenapsToast('info', `Generating explanation for "${targetSub.heading}"...`);

    try {
      const { narrative, postTest } = await generateSubchapterExplanation({
        item: latestItem,
        chapterNumber: targetModule.moduleNumber || chapterIndex + 1,
        chapterTitle: targetModule.title,
        plainIdea: targetModule.plainIdea,
        sourceAnchorKeywords: targetModule.sourceAnchorKeywords,
        subchapterHeading: targetSub.heading,
        outlineHint: targetSub.outlineHint,
        siblingHeadings: targetModule.subsections?.map((s) => s.heading),
        insight,
        provider: activeProv,
        language: activeLang,
        signal: controller.signal,
      });

      if (controller.signal.aborted || aiAbortControllerRef.current !== controller) {
        return;
      }

      if (narrative) {
        await stageInsightTransform((latestInsight) => {
          const mods = [...(latestInsight.learningModules || [])];
          const mod = mods[chapterIndex];
          if (!mod || !mod.subsections) return latestInsight;
          const subs = [...mod.subsections];
          subs[subchapterIndex] = {
            ...subs[subchapterIndex],
            narrative,
            postTest,
            isExplained: true,
            explainedAt: new Date().toISOString(),
            translations: undefined,
          };
          const allExplained = subs.every((s) => Boolean(s.narrative && s.narrative.trim().length > 20));
          mods[chapterIndex] = {
            ...mod,
            subsections: subs,
            isOutlinedOnly: !allExplained,
          };
          return {
            ...latestInsight,
            learningModules: mods,
          };
        });
        if (!controller.signal.aborted) {
          setSectionViewLanguages((prev) => ({
            ...prev,
            [`subchapter-${chapterIndex}-${subchapterIndex}`]: 'original',
          }));
          setExplanationGenerationOutcome((prev) => ({ nonce: (prev?.nonce || 0) + 1, status: 'success' }));
          showXeenapsToast('success', `"${targetSub.heading}" unlocked! Click Save Changes to sync.`);
        }
      } else if (!controller.signal.aborted) {
        setExplanationGenerationOutcome((prev) => ({ nonce: (prev?.nonce || 0) + 1, status: 'error' }));
      }
    } catch (err: any) {
      if (
        err === 'USER_CANCEL' ||
        err === 'REPLACED' ||
        ((controller.signal.aborted || err?.name === 'AbortError') && controller.signal.reason !== 'TIMEOUT')
      ) {
        setExplanationGenerationOutcome((prev) => ({ nonce: (prev?.nonce || 0) + 1, status: 'cancelled' }));
        return;
      }
      setExplanationGenerationOutcome((prev) => ({ nonce: (prev?.nonce || 0) + 1, status: 'error' }));
      showXeenapsToast('error', formatUserSafeAiError(err, 'Failed to generate sub-chapter explanation.'));
    } finally {
      clearTimeout(timeoutId);
      if (aiAbortControllerRef.current === controller) {
        aiAbortControllerRef.current = null;
        setLoadingSubchapterKey((prev) => (prev === subKey ? null : prev));
      }
    }
  };

  const handleExplainChapter = async (
    chapterIndex: number,
    provider?: string,
    language?: string
  ) => {
    const latestItem = currentItemRef.current;
    const insight = latestItem.explanationInsight || latestItem.supportingReferences?.explanationInsight;
    const modules = insight?.learningModules;
    const targetModule = modules?.[chapterIndex];
    if (!targetModule) return;

    if (aiAbortControllerRef.current) {
      aiAbortControllerRef.current.abort('REPLACED');
    }
    const controller = new AbortController();
    aiAbortControllerRef.current = controller;
    const timeoutId = setTimeout(() => {
      controller.abort('TIMEOUT');
    }, 600000);

    setLoadingChapterIndex(chapterIndex);
    const activeProv = provider || localStorage.getItem('xeenaps_preferred_ai_provider') || insight?.providerUsed || 'GEMINI';
    const activeLang = language || localStorage.getItem('xeenaps_preferred_explanation_language') || insight?.targetLanguage || 'en';
    showXeenapsToast('info', `Explaining full chapter "${targetModule.title}"...`);

    try {
      const result = await generateChapterFullExplanation({
        item: latestItem,
        chapterNumber: targetModule.moduleNumber || chapterIndex + 1,
        chapterTitle: targetModule.title,
        plainIdea: targetModule.plainIdea,
        subsections: targetModule.subsections?.map((s) => ({
          heading: s.heading,
          outlineHint: s.outlineHint,
        })),
        sourceAnchorKeywords: targetModule.sourceAnchorKeywords,
        insight,
        provider: activeProv,
        language: activeLang,
        signal: controller.signal,
      });

      if (controller.signal.aborted || aiAbortControllerRef.current !== controller) {
        return;
      }

      if (result) {
        await stageInsightTransform((latestInsight) => {
          const mods = [...(latestInsight.learningModules || [])];
          const mod = mods[chapterIndex];
          if (!mod) return latestInsight;

          let updatedSubs = mod.subsections ? [...mod.subsections] : undefined;
          if (updatedSubs && updatedSubs.length > 0 && result.subsections?.length) {
            updatedSubs = updatedSubs.map((sub, sIdx) => {
              const matched =
                result.subsections.find(
                  (resSub) =>
                    resSub.heading &&
                    (resSub.heading.toLowerCase().includes(sub.heading.toLowerCase()) ||
                      sub.heading.toLowerCase().includes(resSub.heading.toLowerCase()))
                ) || result.subsections[sIdx];

              if (matched && matched.narrative) {
                return {
                  ...sub,
                  narrative: matched.narrative,
                  postTest: matched.postTest?.length ? matched.postTest : sub.postTest,
                  isExplained: true,
                  explainedAt: new Date().toISOString(),
                  translations: undefined,
                };
              }
              return sub;
            });
          }

          const hasContent = Boolean(result.chapterContent || mod.content);
          const allExplained = updatedSubs
            ? updatedSubs.every((s) => Boolean(s.narrative && s.narrative.trim().length > 20))
            : Boolean(hasContent);

          mods[chapterIndex] = {
            ...mod,
            content: result.chapterContent || mod.content,
            subsections: updatedSubs,
            isOutlinedOnly: !allExplained,
          };

          return {
            ...latestInsight,
            learningModules: mods,
          };
        });

        if (!controller.signal.aborted) {
          setExplanationGenerationOutcome((prev) => ({ nonce: (prev?.nonce || 0) + 1, status: 'success' }));
          showXeenapsToast('success', `Chapter "${targetModule.title}" explained! Click Save Changes to sync.`);
        }
      } else if (!controller.signal.aborted) {
        setExplanationGenerationOutcome((prev) => ({ nonce: (prev?.nonce || 0) + 1, status: 'error' }));
      }
    } catch (err: any) {
      if (
        err === 'USER_CANCEL' ||
        err === 'REPLACED' ||
        ((controller.signal.aborted || err?.name === 'AbortError') && controller.signal.reason !== 'TIMEOUT')
      ) {
        setExplanationGenerationOutcome((prev) => ({ nonce: (prev?.nonce || 0) + 1, status: 'cancelled' }));
        return;
      }
      setExplanationGenerationOutcome((prev) => ({ nonce: (prev?.nonce || 0) + 1, status: 'error' }));
      showXeenapsToast('error', formatUserSafeAiError(err, 'Failed to explain full chapter.'));
    } finally {
      clearTimeout(timeoutId);
      if (aiAbortControllerRef.current === controller) {
        aiAbortControllerRef.current = null;
        setLoadingChapterIndex(null);
      }
    }
  };

  const handleToggleSubchapterMastery = async (
    chapterIndex: number,
    subchapterIndex: number,
    forceMastered?: boolean
  ) => {
    try {
      await stageInsightTransform((latestInsight) => {
        const mods = [...(latestInsight.learningModules || [])];
        const mod = mods[chapterIndex];
        if (!mod || !mod.subsections || !mod.subsections[subchapterIndex]) return latestInsight;

        const subs = [...mod.subsections];
        const nextMastered =
          forceMastered !== undefined ? forceMastered : !subs[subchapterIndex].isMastered;
        subs[subchapterIndex] = {
          ...subs[subchapterIndex],
          isMastered: nextMastered,
        };
        const allMastered = subs.every((s) => Boolean(s.isMastered));
        mods[chapterIndex] = {
          ...mod,
          subsections: subs,
          isMastered: allMastered,
        };
        return {
          ...latestInsight,
          learningModules: mods,
        };
      });
    } catch {
      showXeenapsToast('error', 'Failed to stage progress.');
    }
  };

  const stageUpdatedInsightState = async (nextItem: LibraryItem) => {
    const previousItem = await ensureHydratedBase(currentItemRef.current);
    const itemToStage: LibraryItem = {
      ...previousItem,
      ...nextItem,
      _explanationHydrated: true,
    };
    stageExplanationDraft(itemToStage);
  };

  const handleSelectSectionLanguage = (sectionName: string, langCode: string) => {
    if (editingExplanationSection) {
      showActiveEditWarning();
      return;
    }
    const insight = currentItemRef.current.explanationInsight || currentItemRef.current.supportingReferences?.explanationInsight;
    setSectionViewLanguages((prev) => {
      const next = { ...prev, [sectionName]: langCode };
      if (sectionName.startsWith('chapter-') && insight?.learningModules) {
        const chIdx = Number(sectionName.replace('chapter-', ''));
        const targetMod = insight.learningModules[chIdx];
        if (!Number.isNaN(chIdx) && targetMod?.subsections) {
          targetMod.subsections.forEach((sub, sIdx) => {
            if (langCode === 'original' || sub.translations?.[langCode]) {
              next[`subchapter-${chIdx}-${sIdx}`] = langCode;
            }
          });
        }
      }
      return next;
    });
  };

  const handleTranslateSection = async (sectionName: string, langCode: string) => {
    if (editingExplanationSection) {
      showActiveEditWarning();
      return;
    }
    if (translatingSection) return;

    const latestItem = currentItemRef.current;
    const insight = latestItem.explanationInsight || latestItem.supportingReferences?.explanationInsight;
    const langOption = SUPPORTED_LANGUAGES.find((l) => l.code === langCode);
    const langLabel = langOption?.name || langCode;

    // Check if saved translation already exists for this section + language
    let hasExistingTranslation = false;
    if (sectionName === 'triage') {
      hasExistingTranslation = Boolean(insight?.sectionTranslations?.triage?.[langCode]);
    } else if (sectionName === 'executiveSummary') {
      hasExistingTranslation = Boolean(insight?.sectionTranslations?.executiveSummary?.[langCode]);
    } else if (sectionName === 'criticalEvaluation') {
      hasExistingTranslation = Boolean(insight?.sectionTranslations?.criticalEvaluation?.[langCode]);
    } else if (sectionName === 'terminology') {
      hasExistingTranslation = Boolean(insight?.sectionTranslations?.terminology?.[langCode]);
    } else if (sectionName.startsWith('chapter-') && insight?.learningModules) {
      const chIdx = Number(sectionName.replace('chapter-', ''));
      hasExistingTranslation = Boolean(insight.learningModules[chIdx]?.translations?.[langCode]);
    } else if (sectionName.startsWith('subchapter-') && insight?.learningModules) {
      const [chStr, subStr] = sectionName.replace('subchapter-', '').split('-');
      const chIdx = Number(chStr);
      const subIdx = Number(subStr);
      hasExistingTranslation = Boolean(insight.learningModules[chIdx]?.subsections?.[subIdx]?.translations?.[langCode]);
    }

    setOpenTranslationMenu(null);

    if (hasExistingTranslation) {
      const confirmation = await Swal.fire({
        ...XEENAPS_SWAL_CONFIG,
        icon: 'question',
        title: 'Overwrite Existing Translation?',
        text: `A saved translation for ${langLabel} already exists. Re-translating from Original will replace the previous version.`,
        showCancelButton: true,
        confirmButtonText: 'Overwrite & Translate',
        cancelButtonText: 'Cancel',
      });
      if (!confirmation.isConfirmed) {
        return;
      }
    }

    setTranslatingSection(sectionName);
    showXeenapsToast('info', `Translating to ${langLabel}...`);

    try {
      let nextItem: LibraryItem | null = null;
      const viewLanguageUpdates: Record<string, string> = {};

      if (sectionName === 'triage' && insight?.triage) {
        const translatedTriage = await translateExplanationTriage(insight.triage, langCode);
        const nextInsight: ExplanationInsightData = {
          ...insight,
          sectionTranslations: {
            ...(insight.sectionTranslations || {}),
            triage: {
              ...(insight.sectionTranslations?.triage || {}),
              [langCode]: translatedTriage,
            },
          },
        };
        nextItem = {
          ...latestItem,
          explanationInsight: nextInsight,
          supportingReferences: {
            ...(latestItem.supportingReferences || { references: [] }),
            explanationInsight: nextInsight,
          },
          updatedAt: new Date().toISOString(),
        };
        viewLanguageUpdates.triage = langCode;
      } else if (sectionName === 'executiveSummary' && (insight?.imrad || insight?.coreSynthesis || latestItem.summary)) {
        const res = await translateExplanationExecutiveSummary(insight, latestItem.summary, langCode);
        const baseInsight: ExplanationInsightData = insight || {
          isEmpiricalStudy: false,
          generatedAt: new Date().toISOString(),
          criticalAppraisal: { strengths: [], weaknesses: [], limitations: [] },
        };
        const nextInsight: ExplanationInsightData = {
          ...baseInsight,
          sectionTranslations: {
            ...(baseInsight.sectionTranslations || {}),
            executiveSummary: {
              ...(baseInsight.sectionTranslations?.executiveSummary || {}),
              [langCode]: {
                ...(res.imrad ? { imrad: res.imrad } : {}),
                ...(res.coreSynthesis ? { coreSynthesis: res.coreSynthesis } : {}),
                rawExecutiveSummary: res.rawExecutiveSummary,
              },
            },
          },
        };
        nextItem = {
          ...latestItem,
          explanationInsight: nextInsight,
          supportingReferences: {
            ...(latestItem.supportingReferences || { references: [] }),
            explanationInsight: nextInsight,
          },
          updatedAt: new Date().toISOString(),
        };
        viewLanguageUpdates.executiveSummary = langCode;
      } else if (sectionName === 'criticalEvaluation' && insight?.criticalAppraisal) {
        const translatedAppraisal = await translateExplanationCriticalAppraisal(insight.criticalAppraisal, langCode);
        const nextInsight: ExplanationInsightData = {
          ...insight,
          sectionTranslations: {
            ...(insight.sectionTranslations || {}),
            criticalEvaluation: {
              ...(insight.sectionTranslations?.criticalEvaluation || {}),
              [langCode]: translatedAppraisal,
            },
          },
        };
        nextItem = {
          ...latestItem,
          explanationInsight: nextInsight,
          supportingReferences: {
            ...(latestItem.supportingReferences || { references: [] }),
            explanationInsight: nextInsight,
          },
          updatedAt: new Date().toISOString(),
        };
        viewLanguageUpdates.criticalEvaluation = langCode;
      } else if (sectionName === 'terminology' && insight?.terminologyDecoder?.length) {
        const translatedTerms = await translateExplanationTerminology(insight.terminologyDecoder, langCode);
        const nextInsight: ExplanationInsightData = {
          ...insight,
          sectionTranslations: {
            ...(insight.sectionTranslations || {}),
            terminology: {
              ...(insight.sectionTranslations?.terminology || {}),
              [langCode]: translatedTerms,
            },
          },
        };
        nextItem = {
          ...latestItem,
          explanationInsight: nextInsight,
          supportingReferences: {
            ...(latestItem.supportingReferences || { references: [] }),
            explanationInsight: nextInsight,
          },
          updatedAt: new Date().toISOString(),
        };
        viewLanguageUpdates.terminology = langCode;
      } else if (sectionName.startsWith('chapter-') && insight?.learningModules) {
        const chIdx = Number(sectionName.replace('chapter-', ''));
        const targetMod = insight.learningModules[chIdx];
        if (!Number.isNaN(chIdx) && targetMod) {
          const translatedMod = await translateExplanationChapter(targetMod, langCode);
          const mergedSubsections = targetMod.subsections?.map((origSub, sIdx) => {
            const trSub = translatedMod.subsections?.[sIdx];
            if (!trSub) return origSub;
            viewLanguageUpdates[`subchapter-${chIdx}-${sIdx}`] = langCode;
            return {
              ...origSub,
              translations: {
                ...(origSub.translations || {}),
                [langCode]: {
                  heading: trSub.heading,
                  outlineHint: trSub.outlineHint,
                  narrative: trSub.narrative,
                  ...(trSub.postTest ? { postTest: trSub.postTest } : {}),
                },
              },
            };
          });
          const nextMods = [...insight.learningModules];
          nextMods[chIdx] = {
            ...targetMod,
            subsections: mergedSubsections,
            translations: {
              ...(targetMod.translations || {}),
              [langCode]: {
                title: translatedMod.title,
                plainIdea: translatedMod.plainIdea,
                content: translatedMod.content,
                coreTakeaways: translatedMod.coreTakeaways,
              },
            },
          };
          const nextInsight: ExplanationInsightData = { ...insight, learningModules: nextMods };
          nextItem = {
            ...latestItem,
            explanationInsight: nextInsight,
            supportingReferences: {
              ...(latestItem.supportingReferences || { references: [] }),
              explanationInsight: nextInsight,
            },
            updatedAt: new Date().toISOString(),
          };
          viewLanguageUpdates[`chapter-${chIdx}`] = langCode;
        }
      } else if (sectionName.startsWith('subchapter-') && insight?.learningModules) {
        const parts = sectionName.replace('subchapter-', '').split('-');
        const chIdx = Number(parts[0]);
        const subIdx = Number(parts[1]);
        const targetMod = insight.learningModules[chIdx];
        const targetSub = targetMod?.subsections?.[subIdx];
        if (!Number.isNaN(chIdx) && !Number.isNaN(subIdx) && targetMod && targetSub) {
          const translatedSub = await translateExplanationSubchapter(targetSub, langCode);
          const nextSubs = [...(targetMod.subsections || [])];
          nextSubs[subIdx] = {
            ...targetSub,
            translations: {
              ...(targetSub.translations || {}),
              [langCode]: {
                heading: translatedSub.heading,
                outlineHint: translatedSub.outlineHint,
                narrative: translatedSub.narrative,
                ...(translatedSub.postTest ? { postTest: translatedSub.postTest } : {}),
              },
            },
          };
          const nextMods = [...insight.learningModules];
          nextMods[chIdx] = { ...targetMod, subsections: nextSubs };
          const nextInsight: ExplanationInsightData = { ...insight, learningModules: nextMods };
          nextItem = {
            ...latestItem,
            explanationInsight: nextInsight,
            supportingReferences: {
              ...(latestItem.supportingReferences || { references: [] }),
              explanationInsight: nextInsight,
            },
            updatedAt: new Date().toISOString(),
          };
          viewLanguageUpdates[sectionName] = langCode;
        }
      }

      if (nextItem) {
        await stageUpdatedInsightState(nextItem);
        setSectionViewLanguages((prev) => ({
          ...prev,
          ...viewLanguageUpdates,
        }));
        showXeenapsToast('success', `Translated to ${langLabel}! Click Save Changes to sync.`);
      } else {
        showXeenapsToast('warning', 'No content available to translate in this section.');
      }
    } catch (e: any) {
      if (e?.message !== 'Daily quota exhausted' && e?.message !== 'Kuota harian abis') {
        showXeenapsToast('error', formatUserSafeAiError(e, 'Translation failed'));
      }
    } finally {
      setTranslatingSection(null);
    }
  };

  const handleSaveEditedExplanationSection = async (sectionName: string, payload: any) => {
    const latestItem = currentItemRef.current;
    const baseInsight: ExplanationInsightData =
      latestItem.explanationInsight ||
      latestItem.supportingReferences?.explanationInsight || {
        isEmpiricalStudy: false,
        generatedAt: new Date().toISOString(),
        criticalAppraisal: { strengths: [], weaknesses: [], limitations: [] },
      };

    let nextItem: LibraryItem | null = null;

    if (sectionName === 'triage' && payload) {
      const nextInsight: ExplanationInsightData = {
        ...baseInsight,
        triage: payload,
        sectionTranslations: {
          ...(baseInsight.sectionTranslations || {}),
          triage: {},
        },
      };
      nextItem = {
        ...latestItem,
        explanationInsight: nextInsight,
        supportingReferences: {
          ...(latestItem.supportingReferences || { references: [] }),
          explanationInsight: nextInsight,
        },
        updatedAt: new Date().toISOString(),
      };
    } else if (sectionName === 'executiveSummary' && payload) {
      const nextInsight: ExplanationInsightData = {
        ...baseInsight,
        ...(payload.imrad ? { imrad: payload.imrad } : {}),
        ...(payload.coreSynthesis ? { coreSynthesis: payload.coreSynthesis } : {}),
        ...(payload.rawExecutiveSummary !== undefined ? { rawExecutiveSummary: payload.rawExecutiveSummary } : {}),
        sectionTranslations: {
          ...(baseInsight.sectionTranslations || {}),
          executiveSummary: {},
        },
      };
      nextItem = {
        ...latestItem,
        summary: payload.rawExecutiveSummary !== undefined ? payload.rawExecutiveSummary : latestItem.summary,
        researchMethodology: payload.imrad?.methods || payload.coreSynthesis?.coreArguments || latestItem.researchMethodology,
        explanationInsight: nextInsight,
        supportingReferences: {
          ...(latestItem.supportingReferences || { references: [] }),
          explanationInsight: nextInsight,
        },
        updatedAt: new Date().toISOString(),
      };
    } else if (sectionName === 'criticalEvaluation' && payload) {
      const nextInsight: ExplanationInsightData = {
        ...baseInsight,
        criticalAppraisal: payload,
        sectionTranslations: {
          ...(baseInsight.sectionTranslations || {}),
          criticalEvaluation: {},
        },
      };
      nextItem = {
        ...latestItem,
        strength: Array.isArray(payload.strengths) ? payload.strengths.join('\n• ') : latestItem.strength,
        weakness: Array.isArray(payload.weaknesses) ? payload.weaknesses.join('\n• ') : latestItem.weakness,
        explanationInsight: nextInsight,
        supportingReferences: {
          ...(latestItem.supportingReferences || { references: [] }),
          explanationInsight: nextInsight,
        },
        updatedAt: new Date().toISOString(),
      };
    } else if (sectionName === 'terminology' && Array.isArray(payload)) {
      const nextInsight: ExplanationInsightData = {
        ...baseInsight,
        terminologyDecoder: payload,
        sectionTranslations: {
          ...(baseInsight.sectionTranslations || {}),
          terminology: {},
        },
      };
      nextItem = {
        ...latestItem,
        unfamiliarTerminology: payload.map((t: any) => `${t.term}: ${t.plainMeaning}`).join('\n'),
        explanationInsight: nextInsight,
        supportingReferences: {
          ...(latestItem.supportingReferences || { references: [] }),
          explanationInsight: nextInsight,
        },
        updatedAt: new Date().toISOString(),
      };
    } else if (sectionName.startsWith('chapter-') && baseInsight.learningModules && payload) {
      const chIdx = Number(sectionName.replace('chapter-', ''));
      const targetMod = baseInsight.learningModules[chIdx];
      if (!Number.isNaN(chIdx) && targetMod) {
        const nextMods = [...baseInsight.learningModules];
        nextMods[chIdx] = {
          ...targetMod,
          title: payload.title ?? targetMod.title,
          plainIdea: payload.plainIdea !== undefined ? payload.plainIdea : targetMod.plainIdea,
          content: payload.content !== undefined ? payload.content : targetMod.content,
          coreTakeaways: payload.coreTakeaways !== undefined ? payload.coreTakeaways : targetMod.coreTakeaways,
          translations: {},
        };
        const nextInsight: ExplanationInsightData = {
          ...baseInsight,
          learningModules: nextMods,
        };
        nextItem = {
          ...latestItem,
          explanationInsight: nextInsight,
          supportingReferences: {
            ...(latestItem.supportingReferences || { references: [] }),
            explanationInsight: nextInsight,
          },
          updatedAt: new Date().toISOString(),
        };
      }
    } else if (sectionName.startsWith('subchapter-') && baseInsight.learningModules && payload) {
      const [chStr, subStr] = sectionName.replace('subchapter-', '').split('-');
      const chIdx = Number(chStr);
      const subIdx = Number(subStr);
      const targetMod = baseInsight.learningModules[chIdx];
      const targetSub = targetMod?.subsections?.[subIdx];
      if (!Number.isNaN(chIdx) && !Number.isNaN(subIdx) && targetMod && targetSub) {
        const nextSubs = [...(targetMod.subsections || [])];
        nextSubs[subIdx] = {
          ...targetSub,
          heading: payload.heading ?? targetSub.heading,
          outlineHint: payload.outlineHint !== undefined ? payload.outlineHint : targetSub.outlineHint,
          narrative: payload.narrative !== undefined ? payload.narrative : targetSub.narrative,
          translations: {},
        };
        const nextMods = [...baseInsight.learningModules];
        nextMods[chIdx] = {
          ...targetMod,
          subsections: nextSubs,
        };
        const nextInsight: ExplanationInsightData = {
          ...baseInsight,
          learningModules: nextMods,
        };
        nextItem = {
          ...latestItem,
          explanationInsight: nextInsight,
          supportingReferences: {
            ...(latestItem.supportingReferences || { references: [] }),
            explanationInsight: nextInsight,
          },
          updatedAt: new Date().toISOString(),
        };
      }
    }

    if (nextItem) {
      await stageUpdatedInsightState(nextItem);
      setSectionViewLanguages((prev) => ({
        ...prev,
        [sectionName]: 'original',
      }));
      setEditingExplanationSection(null);
      showXeenapsToast('info', 'Section updated. Click Save Changes to sync.');
    }
  };

  const handleTranslateAbstract = async (languageCode: string) => {
    if (isTranslatingAbstract) return;

    const originalAbstract = currentItem.abstract || '';
    if (!originalAbstract.replace(/<[^>]+>/g, '').trim()) {
      showXeenapsToast('warning', 'Original abstract is empty.');
      return;
    }

    const langOption = SUPPORTED_LANGUAGES.find((l) => l.code === languageCode);
    const langLabel = langOption?.name || languageCode;
    const existingTranslations = supportingData.abstractTranslations || {};

    if (existingTranslations[languageCode]) {
      const confirmation = await Swal.fire({
        ...XEENAPS_SWAL_CONFIG,
        icon: 'question',
        title: 'Overwrite Existing Translation?',
        text: `A saved translation for ${langLabel} already exists. Re-translating from the Original abstract will overwrite the previous version.`,
        showCancelButton: true,
        confirmButtonText: 'Overwrite & Translate',
        cancelButtonText: 'Cancel',
      });
      if (!confirmation.isConfirmed) {
        return;
      }
    }

    setIsTranslatingAbstract(true);
    setTranslatingAbstractLabel(langLabel);

    try {
      const translatedHtml = await translateAbstractText({
        originalAbstract,
        targetLanguageCode: languageCode,
      });

      const baseItem = await ensureSupportingHydrated(currentItemRef.current);
      const baseSupport = baseItem.supportingReferences || supportingData;
      const updatedTranslations = {
        ...(baseSupport.abstractTranslations || existingTranslations),
        [languageCode]: translatedHtml,
      };
      const updatedSupporting: SupportingData = {
        ...baseSupport,
        abstractTranslations: updatedTranslations,
      };

      const updatedItem: LibraryItem = {
        ...baseItem,
        supportingReferences: updatedSupporting,
        updatedAt: new Date().toISOString(),
      };

      const res = await saveLibraryItemWithShard(updatedItem, { dirtyShards: ['supporting'] });
      if (res.success) {
        setCurrentItem(res.item);
        currentItemRef.current = res.item;
        if (onUpdateOptimistic) onUpdateOptimistic(res.item);
        setActiveAbstractLanguage(languageCode);
        showXeenapsToast('success', `Abstract translated to ${langLabel}.`);
      } else {
        showXeenapsToast('error', 'Failed to save translated abstract.');
      }
    } catch (err: any) {
      if (err?.message !== 'Daily quota exhausted' && err?.message !== 'Kuota harian abis') {
        showXeenapsToast('error', formatUserSafeAiError(err, 'Failed to translate abstract.'));
      }
    } finally {
      setIsTranslatingAbstract(false);
      setTranslatingAbstractLabel('');
    }
  };

  const isViewerSupported = useMemo(() => {
    return isItemViewerSupported(currentItem);
  }, [currentItem]);

  const handleViewCollection = async () => {
    if (isTourDemoActive) return;
    let targetUrl = '';
    const fileId = (currentItem.fileId || '').trim();
    const isInvalidLocalId =
      fileId.startsWith('local_') || fileId.startsWith('err_') || fileId.startsWith('stored_');

    if (fileId && !isInvalidLocalId) {
      if (fileId.startsWith('http://') || fileId.startsWith('https://')) {
        targetUrl = fileId;
      } else if (fileId.includes('.') || fileId.startsWith('xeenaps_')) {
        await ensureStorageNodesHydrated().catch(() => {});
        const mainAsset = resolveManifestAsset(currentItem, 'mainFile');
        const targetNodeUrl = mainAsset.nodeUrl || currentItem.storageNodeUrl;
        try {
          targetUrl = await resolvePresignedAssetUrl(fileId, targetNodeUrl, 3600);
        } catch {
          targetUrl = '';
        }
        if (!targetUrl) {
          const cfg = resolveS3ConfigForFile({
            nodeId: mainAsset.nodeId,
            nodeUrl: targetNodeUrl || fileId,
          });
          targetUrl = getS3FileUrl(fileId, cfg) || currentItem.url || '';
        }
      } else {
        targetUrl = `https://drive.google.com/file/d/${fileId}/view`;
      }
    } else if (currentItem.url) {
      targetUrl = currentItem.url;
    }

    if (targetUrl) {
      window.open(targetUrl, '_blank', 'noopener,noreferrer');
    } else {
      showXeenapsToast('warning', 'Original document link is unavailable.');
    }
  };

  const extractGoogleDriveId = (urlOrId?: string): string | null => {
    if (!urlOrId || typeof urlOrId !== 'string') return null;
    const str = urlOrId.trim();
    if (!str) return null;
    const match = str.match(
      /(?:drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?id=|uc\?export=download&id=)|docs\.google\.com\/[^/]+\/d\/)([a-zA-Z0-9_-]{20,})/i
    );
    if (match && match[1]) return match[1];
    if (/^[a-zA-Z0-9_-]{25,45}$/.test(str) && !str.includes('.')) {
      return str;
    }
    return null;
  };

  const isUploadedFile = useMemo(() => {
    const fileId = (currentItem.fileId || '').trim();
    if (!fileId || fileId.startsWith('local_') || fileId.startsWith('err_') || fileId.startsWith('stored_')) {
      return currentItem.source === SourceType.FILE && Boolean(currentItem.url);
    }
    return (
      currentItem.source === SourceType.FILE ||
      fileId.includes('.') ||
      fileId.startsWith('xeenaps_')
    );
  }, [currentItem.fileId, currentItem.source, currentItem.url]);

  const googleDriveId = useMemo(() => {
    if (isUploadedFile) return null;
    return extractGoogleDriveId(currentItem.url) || extractGoogleDriveId(currentItem.fileId);
  }, [isUploadedFile, currentItem.url, currentItem.fileId]);

  const canDownloadOriginal = isUploadedFile || Boolean(googleDriveId);

  const resolveOriginalFileExtension = (item: LibraryItem): string => {
    const fileId = (item.fileId || '').trim().toLowerCase();
    const url = (item.url || '').trim().toLowerCase();
    const fmt = (item.format || '').trim().toUpperCase();

    const fileIdMatch = fileId.match(/\.([a-z0-9]{1,16})(?:[?#]|$)/i);
    if (fileIdMatch && fileIdMatch[1]) return fileIdMatch[1];

    const urlMatch = url.match(/\.([a-z0-9]{1,16})(?:[?#]|$)/i);
    if (urlMatch && urlMatch[1]) return urlMatch[1];

    const fmtExtMap: Record<string, string> = {
      PDF: 'pdf',
      DOCX: 'docx',
      DOC: 'doc',
      PPTX: 'pptx',
      PPT: 'ppt',
      XLSX: 'xlsx',
      XLS: 'xls',
      TXT: 'txt',
      MD: 'md',
      CSV: 'csv',
      EPUB: 'epub',
      MP4: 'mp4',
      HTML: 'html',
      JSON: 'json',
      RTF: 'rtf',
      IMAGE: 'png',
      AUDIO: 'mp3',
      VIDEO: 'mp4',
      ARCHIVE: 'zip',
    };

    if (fmtExtMap[fmt]) return fmtExtMap[fmt];
    if (fmt && fmt !== 'URL' && fmt !== 'OTHER' && /^[A-Z0-9]{1,16}$/.test(fmt)) {
      return fmt.toLowerCase();
    }

    return 'bin';
  };

  const sanitizeDownloadFilename = (title: string): string => {
    const cleaned = (title || 'Document').replace(/[\\/:*?"<>|\r\n\t]+/g, ' ').trim();
    const singleSpaced = cleaned.replace(/\s+/g, ' ');
    return singleSpaced.slice(0, 180) || 'Document';
  };

  const handleDownloadOriginalFile = async () => {
    if (isTourDemoActive || isDownloadingOriginal) return;
    setIsDownloadingOriginal(true);

    try {
      const fileId = (currentItem.fileId || '').trim();
      const isInvalidLocalId =
        fileId.startsWith('local_') || fileId.startsWith('err_') || fileId.startsWith('stored_');
      const ext = resolveOriginalFileExtension(currentItem);
      const filename = `Xeenaps - ${sanitizeDownloadFilename(currentItem.title)}.${ext}`;

      // Case 1: Uploaded file
      if (fileId && !isInvalidLocalId) {
        let downloadUrl = '';
        if (fileId.startsWith('http://') || fileId.startsWith('https://')) {
          downloadUrl = fileId;
        } else if (fileId.includes('.') || fileId.startsWith('xeenaps_')) {
          await ensureStorageNodesHydrated().catch(() => {});
          const mainAsset = resolveManifestAsset(currentItem, 'mainFile');
          const targetNodeUrl = mainAsset.nodeUrl || currentItem.storageNodeUrl;
          try {
            downloadUrl = await resolvePresignedAssetUrl(fileId, targetNodeUrl, 3600);
          } catch {
            downloadUrl = '';
          }
          if (!downloadUrl) {
            const cfg = resolveS3ConfigForFile({
              nodeId: mainAsset.nodeId,
              nodeUrl: targetNodeUrl || fileId,
            });
            downloadUrl = getS3FileUrl(fileId, cfg) || currentItem.url || '';
          }
        } else {
          downloadUrl = `https://drive.google.com/uc?export=download&id=${fileId}&confirm=t`;
        }

        if (!downloadUrl) {
          throw new Error('Download URL could not be resolved.');
        }

        try {
          const res = await fetch(downloadUrl);
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const blob = await res.blob();
          const blobUrl = URL.createObjectURL(blob);
          const link = document.createElement('a');
          link.href = blobUrl;
          link.download = filename;
          link.style.display = 'none';
          document.body.appendChild(link);
          link.click();
          document.body.removeChild(link);
          setTimeout(() => URL.revokeObjectURL(blobUrl), 10000);
          showXeenapsToast('success', 'File downloaded successfully.');
          return;
        } catch {
          const fallbackLink = document.createElement('a');
          fallbackLink.href = downloadUrl;
          fallbackLink.download = filename;
          fallbackLink.target = '_blank';
          fallbackLink.rel = 'noopener noreferrer';
          fallbackLink.style.display = 'none';
          document.body.appendChild(fallbackLink);
          fallbackLink.click();
          document.body.removeChild(fallbackLink);
          showXeenapsToast('info', 'Download started.');
          return;
        }
      }

      // Case 2: Google Drive link
      const gDriveId = googleDriveId || extractGoogleDriveId(currentItem.url);
      if (gDriveId) {
        const gDriveDownloadUrl = `https://drive.google.com/uc?export=download&id=${gDriveId}&confirm=t`;
        try {
          const res = await fetch(gDriveDownloadUrl);
          const contentType = res.headers.get('content-type') || '';
          if (res.ok && !contentType.includes('text/html')) {
            const blob = await res.blob();
            const blobUrl = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = blobUrl;
            link.download = filename;
            link.style.display = 'none';
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            setTimeout(() => URL.revokeObjectURL(blobUrl), 10000);
            showXeenapsToast('success', 'File downloaded successfully.');
            return;
          }
        } catch {
          // Fallback to anchor
        }

        const fallbackLink = document.createElement('a');
        fallbackLink.href = gDriveDownloadUrl;
        fallbackLink.download = filename;
        fallbackLink.target = '_blank';
        fallbackLink.rel = 'noopener noreferrer';
        fallbackLink.style.display = 'none';
        document.body.appendChild(fallbackLink);
        fallbackLink.click();
        document.body.removeChild(fallbackLink);
        showXeenapsToast('info', 'Download started from Google Drive.');
        return;
      }

      showXeenapsToast('warning', 'Direct download is not available for this item.');
    } catch (e: any) {
      console.error('Download original file error:', e);
      showXeenapsToast('error', 'Failed to download original file.');
    } finally {
      setIsDownloadingOriginal(false);
    }
  };

  const resolveViewerSource = async (): Promise<{
    kind: ViewerKind;
    source: string | ArrayBuffer;
  } | null> => {
    if (!isViewerSupported) {
      showXeenapsToast(
        'info',
        'Viewer is available for PDF, DOCX, PPTX, Google Docs, Google Slides, and supported Google Drive documents.'
      );
      return null;
    }

    showXeenapsToast('info', 'Preparing Viewer...');
    await ensureStorageNodesHydrated().catch(() => {});

    const mainAsset = resolveManifestAsset(currentItem, 'mainFile');
    const resolved = await resolveDocumentSourceForViewer({
      fileId: mainAsset.key || currentItem.fileId,
      storageNodeUrl: mainAsset.nodeUrl || currentItem.storageNodeUrl,
      nodeId: mainAsset.nodeId,
      url: currentItem.url,
      format: currentItem.format,
    });

    if (!resolved.ok || !resolved.source || !resolved.kind) {
      if (resolved.unsupported) {
        showXeenapsToast('info', resolved.errorMessage || 'Document format is not supported in Viewer.');
        return null;
      }
      showXeenapsToast('error', resolved.errorMessage || 'Document source could not be loaded.');
      return null;
    }

    return {
      kind: resolved.kind,
      source: resolved.source,
    };
  };

  const handleOpenPdfViewer = async () => {
    if (isTourDemoActive) return;
    setIsEyeMenuOpen(false);
    const resolved = await resolveViewerSource();
    if (!resolved) return;
    setPdfViewerTarget(null);
    setPdfViewerKind(resolved.kind);
    setPdfViewerSource(resolved.source);
    setShowPdfViewer(true);
  };

  const handleOpenPdfViewerFromMindmap = async (nodeData: MindmapCustomNodeData) => {
    const resolved = await resolveViewerSource();
    if (!resolved) return;
    setPdfViewerTarget({
      initialPage: nodeData.pageNumber || (nodeData.depth ? nodeData.depth + 1 : 1),
      targetQuote: nodeData.sourceQuote,
      targetTopic: nodeData.label,
    });
    setPdfViewerKind(resolved.kind);
    setPdfViewerSource(resolved.source);
    setShowPdfViewer(true);
  };

  const handleOpenPdfViewerFromQuestion = async (
    quote: string,
    pageHint?: number,
    topic?: string
  ) => {
    const resolved = await resolveViewerSource();
    if (!resolved) return;
    setPdfViewerTarget({
      initialPage: pageHint || 1,
      targetQuote: quote || undefined,
      targetTopic: topic || undefined,
    });
    setPdfViewerKind(resolved.kind);
    setPdfViewerSource(resolved.source);
    setShowPdfViewer(true);
  };

  const handleUpdate = async () => {
    if (isTourDemoActive) return;
    setIsMenuOpen(false);
    if (!(await confirmLeaveAllIfDirty())) {
      return;
    }
    navigate(`/edit/${currentItem.id}`);
  };

  const handleDelete = async () => {
    if (isTourDemoActive) return;
    setIsMenuOpen(false);
    if (!(await confirmLeaveAllIfDirty())) {
      return;
    }
    const confirmed = await showXeenapsDeleteConfirm(1);
    if (confirmed) {
      const targetItem = currentItemRef.current;

      if (onDeleteOptimistic) {
        onDeleteOptimistic(targetItem.id);
      }
      onClose();
      navigate('/library');
      showXeenapsToast('info', 'Deleting collection and storage files...');

      try {
        const dbDeleted = await deleteLibraryItemCompletely(targetItem.id, targetItem);
        if (!dbDeleted) {
          throw new Error('Failed to delete record from database.');
        }

        showXeenapsToast('success', 'Collection deleted permanently.');
        window.dispatchEvent(new CustomEvent('xeenaps-library-deleted', { detail: targetItem.id }));
      } catch (e) {
        showXeenapsToast('error', 'Critical Error: Deletion failed on server');
        if (onRefresh) await onRefresh();
      }
    }
  };

  // SMART DETERMINISTIC BACK LOGIC
  const handleBack = async () => {
    if (isTourDemoActive) return;
    if (!(await confirmLeaveAllIfDirty())) {
      return;
    }
    // 0. If navigated internally via a linked Library reference, return to previous item & tab
    if (itemHistoryStack.length > 0) {
      const previousEntry = itemHistoryStack[itemHistoryStack.length - 1];
      setItemHistoryStack((prev) => prev.slice(0, -1));
      currentItemRef.current = previousEntry.item;
      setCurrentItem(previousEntry.item);
      syncExplanationBaseline(previousEntry.item);
      setExplanationDiscardNonce(0);
      setActiveDetailTab(previousEntry.returnTab);
      contentScrollRef.current?.scrollTo({ top: 0 });
      return;
    }
    // 1. Overlay lokal (misal dari Matrix) -> Tutup tanpa history
    if (isLocalOverlay) {
      onClose();
      return;
    }

    // Menggunakan rujukan state yang dibekukan saat mount (Initial State)
    const frozenState = initialLocationStateRef.current as any;

    // 2. Modul-specific return logic (Prioritas 1)
    if (frozenState?.returnToTracerProject) {
      navigate(`/research/${frozenState.returnToTracerProject}`, { 
        state: { reopenReference: frozenState.returnToRef }, 
        replace: true 
      });
      return;
    } 
    
    if (frozenState?.returnToTeaching) {
      navigate(`/teaching/${frozenState.returnToTeaching}`, { 
        state: { 
           activeTab: frozenState.activeTab || 'substance',
           item: frozenState.teachingItem // Pass back full teaching object for hydration
        }, 
        replace: true 
      });
      return;
    } 
    
    if (frozenState?.returnToAttachedQuestion) {
      navigate(`/teaching/${frozenState.returnToAttachedQuestion}/questions`, { 
        state: { item: frozenState.teachingItem }, 
        replace: true 
      });
      return;
    } 
    
    if (frozenState?.returnToQuestion) {
      navigate('/questions', { state: { reopenQuestion: frozenState.returnToQuestion }, replace: true });
      return;
    }

    if (frozenState?.returnToAudit) {
      const audit = frozenState.returnToAudit;
      if (audit.roughIdea !== undefined) {
        navigate(`/brainstorming/${audit.id}`, { state: { item: audit }, replace: true });
      } else if (audit.projectName !== undefined) {
        navigate(`/research/work/${audit.id}`, { replace: true });
      } else {
        onClose();
      }
      return;
    }

    // 3. Generic Referrer
    if (frozenState?.fromPath) {
      navigate(frozenState.fromPath, { replace: true, state: frozenState.fromState });
      return;
    }

    // 4. Base Logic: Jika URL tidak berubah (Overlay mode), cukup onClose() 
    // agar tidak melempar user keluar rute secara tidak sengaja (History stack trap).
    onClose();
  };

  const hasViewLink = !!(currentItem.fileId || currentItem.url);
  const hasContent = !!currentItem.extractedJsonId;
  const isAnyLoading = isGeneratingInsights || isFetchingStoredInsights;

  // New Subcomponent for Section Header with Translation and Highlighting Button
  const SectionHeader: React.FC<{ 
    label: string; 
    icon: React.ReactNode; 
    sectionName: string;
    hasContent: boolean;
  }> = ({ label, icon, sectionName, hasContent }) => (
    <div className="flex items-center justify-between mb-2">
      <h3 className="text-[9px] font-black uppercase tracking-widest text-gray-400 flex items-center gap-2">
        {icon} {label}
      </h3>
      {hasContent && !isAnyLoading && (
        <div className="flex items-center gap-1.5 relative z-[1002]">
          <div className="relative group">
            <button 
              onClick={() => setOpenTranslationMenu(openTranslationMenu === sectionName ? null : sectionName)}
              className="p-1.5 text-[#004A74] bg-white border border-gray-100 rounded-lg shadow-sm hover:scale-110 transition-all cursor-pointer"
            >
              <LanguageIcon className="w-3.5 h-3.5 stroke-[2.5]" />
            </button>
            <MiniTooltip text="Translate Section" />
            {openTranslationMenu === sectionName && (
              <div className="absolute right-0 mt-2 w-48 bg-white rounded-2xl shadow-2xl border border-gray-100 p-1 z-[110] animate-in fade-in zoom-in-95 font-sans">
                <div className="p-2 border-b border-gray-50 mb-1">
                   <p className="text-[8px] font-black text-gray-400 uppercase tracking-widest">Select Language</p>
                </div>
                <div className={`max-h-60 overflow-y-auto custom-scrollbar ${UI_TOKENS.dropdown.scrollFit}`}>
                  {LANG_OPTIONS.map((lang) => (
                    <button 
                      key={lang.code}
                      onClick={() => handleTranslateSection(sectionName, lang.code)}
                      className="w-full text-left px-3 py-2 text-[10px] font-bold text-[#004A74] hover:bg-gray-50 rounded-lg transition-all flex items-center justify-between"
                    >
                      {lang.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );

  return (
    <div 
      className={`fixed top-0 right-0 bottom-0 z-[1000] bg-white flex flex-col will-change-transform overflow-hidden transition-all border-l border-gray-100 ${
        isMobileSidebarOpen ? 'blur-[15px] opacity-40 pointer-events-none scale-[0.98]' : ''
      } ${
        isTourDemoActive || wasOpenedViaExternalRef.current 
          ? 'animate-in fade-in duration-150' 
          : 'animate-in fade-in zoom-in-95 slide-in-from-bottom-10 duration-500 ease-[cubic-bezier(0.4,0,0.2,1)]'
      }`}
      style={{ 
        left: 'var(--sidebar-offset, 0px)',
        transformStyle: 'preserve-3d',
        backfaceVisibility: 'hidden',
        WebkitBackfaceVisibility: 'hidden'
      }}
    >
      {showCiteModal && (
        <CitationModal
          item={currentItem}
          onClose={() => {
            if (!isTourDemoActive) setShowCiteModal(false);
          }}
        />
      )}
      <FirstOpenPretestModal
        isOpen={showFirstOpenModal}
        item={currentItem}
        defaultLanguage={learningState?.preferredLanguage || 'en'}
        isProcessing={isMarkingFirstOpen}
        onStartPretest={handleStartFirstOpenPretest}
        onSkip={handleSkipFirstOpenPretest}
      />
      {isTracerPickerOpen && (
        <TracerProjectPicker 
          item={currentItem} 
          onClose={() => {
            if (!isTourDemoActive) setIsTracerPickerOpen(false);
          }} 
        />
      )}
      {isTeachingPickerOpen && (
        <TeachingSessionPicker 
          item={currentItem} 
          onClose={() => {
            if (!isTourDemoActive) setIsTeachingPickerOpen(false);
          }} 
        />
      )}
      <AddToFolderModal
        isOpen={isAddToFolderOpen}
        itemIds={[currentItem.id]}
        mode="manage"
        itemTitle={currentItem.title}
        onClose={() => {
          if (!isTourDemoActive) setIsAddToFolderOpen(false);
        }}
      />
      <AddToReviewModal
        isOpen={isReviewPickerOpen}
        item={currentItem}
        onClose={() => {
          if (!isTourDemoActive) setIsReviewPickerOpen(false);
        }}
      />
      
      {/* INTEGRATION: Content Manager Modal */}
      {isContentManagerOpen && (
        <ContentManagerModal 
          item={currentItem} 
          onClose={() => setIsContentManagerOpen(false)} 
          onSuccess={(updatedItem) => {
            // Update local state to reflect changes instantly (e.g. enabling Insight button)
            currentItemRef.current = updatedItem;
            setCurrentItem(updatedItem);
            if (!isExplanationDirtyRef.current) {
              syncExplanationBaseline(updatedItem);
            }
            // Notify parent if callback exists
            if (onUpdateOptimistic) onUpdateOptimistic(updatedItem);
          }} 
        />
      )}

      {/* 1. STICKY TOP AREA: MAINTAIN APP HEADER */}
      <div className="sticky top-0 z-[90] bg-white/95 backdrop-blur-xl border-b border-gray-100">
        <div className="px-4 md:px-8">
           <Header 
            searchQuery={dummySearch} 
            setSearchQuery={setDummySearch} 
            onRefresh={onRefresh}
           />
        </div>

        {/* 2. DETAIL NAVIGATION BAR */}
        {(!showQuestions && !showConsultations) && (() => {
          const detailTabs: Array<{
            id: 'overview' | 'explanation' | 'mindmap' | 'visual' | 'video' | 'audio' | 'references';
            label: string;
          }> = [
            { id: 'overview', label: 'Overview' },
            { id: 'explanation', label: 'Explanation' },
            { id: 'mindmap', label: 'Mind Map' },
            { id: 'visual', label: 'Image' },
            { id: 'video', label: 'Video' },
            { id: 'audio', label: 'Audio' },
            { id: 'references', label: 'Relevant References' },
          ];

          const handleSelectDetailTab = async (
            tabId: 'overview' | 'explanation' | 'mindmap' | 'visual' | 'video' | 'audio' | 'references'
          ) => {
            if (isTourDemoActive) return;
            const isTabDisabled =
              !hasContent && (tabId === 'explanation' || tabId === 'mindmap');
            if (isTabDisabled) return;
            if (editingExplanationSection) {
              showActiveEditWarning();
              return;
            }
            if (activeDetailTab === 'mindmap' && tabId !== 'mindmap') {
              const ok = await confirmLeaveMindmapIfDirty();
              if (!ok) return;
            }
            if (activeDetailTab === 'explanation' && tabId !== 'explanation') {
              const ok = await confirmLeaveExplanationIfDirty();
              if (!ok) return;
            }
            if (
              tabId === 'explanation' &&
              !currentItem._explanationHydrated &&
              (isValidS3AssetKey(currentItem.explanationJsonId) ||
                isValidS3AssetKey(currentItem.insightJsonId))
            ) {
              setIsFetchingStoredInsights(true);
            }
            if (
              tabId === 'mindmap' &&
              !currentItem._mindmapHydrated &&
              !(currentItem.mindmap_data || currentItem.mindmapData) &&
              (isValidS3AssetKey(currentItem.mindmapJsonId) ||
                isValidS3AssetKey(currentItem.insightJsonId))
            ) {
              setIsLoadingMindmap(true);
            }
            if (
              (tabId === 'audio' || tabId === 'references') &&
              currentItem._detailHydrated &&
              !currentItem._supportingHydrated &&
              (isValidS3AssetKey(currentItem.supportingJsonId) ||
                isValidS3AssetKey(currentItem.insightJsonId))
            ) {
              setIsHydratingSupporting(true);
            }
            setActiveDetailTab(tabId);
            setIsTabMenuOpen(false);
          };

          const performanceScoreText =
            learningState?.latestScore !== null && learningState?.latestScore !== undefined
              ? `${learningState.latestScore}%`
              : (learningState?.bestScore !== null && learningState?.bestScore !== undefined
                ? `${learningState.bestScore}%`
                : (learningState?.pretestScore !== null && learningState?.pretestScore !== undefined
                  ? `${learningState.pretestScore}%`
                  : '0%'));

          const showSaveReveal =
            activeDetailTab === 'explanation' &&
            isExplanationDirty &&
            !editingExplanationSection;

          const activeTabLabel =
            detailTabs.find((tab) => tab.id === activeDetailTab)?.label || 'Overview';

          return (
          <nav
            data-tour="library-detail-nav"
            className="px-3 sm:px-4 md:px-8 py-2.5 flex flex-wrap sm:flex-nowrap items-center justify-between border-t border-slate-100 gap-2"
          >
            <button 
              type="button"
              onClick={handleBack} 
              className="order-1 min-h-11 inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-primary hover:bg-slate-100 transition-colors text-sm font-semibold shrink-0 cursor-pointer"
            >
              <ChevronLeftIcon className="w-4 h-4 shrink-0" strokeWidth={2.5} />
              <span>Back</span>
            </button>

            {/* NARROW VIEWPORT (< xl): TAB DROPDOWN WITH FULL LABEL READABILITY */}
            <div className="xl:hidden order-3 sm:order-2 w-full sm:w-auto sm:flex-1 sm:max-w-xs min-w-0 relative" ref={tabMenuRef}>
              <button
                type="button"
                onClick={() => {
                  if (isTourDemoActive) return;
                  setIsTabMenuOpen((prev) => !prev);
                  setIsActionMenuOpen(false);
                  setIsMenuOpen(false);
                }}
                className="w-full min-h-11 inline-flex items-center justify-between gap-2 px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-primary rounded-xl text-sm font-semibold transition-colors cursor-pointer"
              >
                <span className="truncate">{activeTabLabel}</span>
                <ChevronDownIcon className={`w-4 h-4 shrink-0 transition-transform ${isTabMenuOpen ? 'rotate-180' : ''}`} />
              </button>
              {isTabMenuOpen && (
                <div
                  ref={tabDropdownRef}
                  className={`absolute ${tabMenuPosition.horizontalClass} ${tabMenuPosition.verticalClass} w-full sm:w-56 bg-white rounded-2xl shadow-2xl border border-slate-100 p-1.5 z-50 animate-in fade-in zoom-in-95 ${UI_TOKENS.dropdown.scrollFit}`}
                >
                  {detailTabs.map((tab) => {
                    const isActive = activeDetailTab === tab.id;
                    const isTabDisabled =
                      !hasContent && (tab.id === 'explanation' || tab.id === 'mindmap');
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        disabled={isTabDisabled}
                        title={isTabDisabled ? 'Extract document text first to unlock this tab' : undefined}
                        onClick={() => void handleSelectDetailTab(tab.id)}
                        className={`w-full min-h-11 flex items-center justify-between px-3.5 py-2 text-sm font-semibold rounded-xl transition-colors text-left whitespace-nowrap ${
                          isTabDisabled
                            ? 'text-slate-400 opacity-50 cursor-not-allowed'
                            : isActive
                              ? 'bg-primary text-white cursor-pointer'
                              : 'text-slate-600 hover:bg-primary hover:text-white cursor-pointer'
                        }`}
                      >
                        <span>{tab.label}</span>
                        {isActive && <CheckIcon className="w-4 h-4 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* TAB NAVIGATION (DESKTOP): Overview | Explanation | Mind Map | Image | Video | Audio | Relevant References */}
            <div className="hidden xl:flex xl:order-2 flex-1 min-w-0 max-w-3xl mx-3 overflow-x-auto no-scrollbar touch-pan-x items-center justify-start gap-1 p-1 bg-slate-100 rounded-xl scroll-smooth">
              {detailTabs.map((tab) => {
                const isActive = activeDetailTab === tab.id;
                const isTabDisabled =
                  !hasContent && (tab.id === 'explanation' || tab.id === 'mindmap');
                return (
                  <button
                    key={tab.id}
                    type="button"
                    disabled={isTabDisabled}
                    title={
                      isTabDisabled
                        ? 'Extract document text first to unlock this tab'
                        : undefined
                    }
                    onClick={() => void handleSelectDetailTab(tab.id)}
                    className={`shrink-0 min-h-10 px-3.5 py-1.5 rounded-lg text-sm font-semibold whitespace-nowrap transition-colors ${
                      isTabDisabled
                        ? 'text-slate-400 opacity-50 cursor-not-allowed'
                        : isActive
                          ? 'bg-primary text-white shadow-sm cursor-pointer'
                          : 'text-slate-600 hover:text-primary hover:bg-white/80 hover:underline underline-offset-4 cursor-pointer'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <div className="order-2 sm:order-3 flex items-center gap-1.5 md:gap-2 shrink-0">
              {/* DESKTOP INLINE ACTION BUTTONS */}
              <div className="hidden xl:flex items-center gap-2 shrink-0">
                <div className="relative group" data-tour={isXlViewport ? 'library-detail-cite' : undefined}>
                  <button
                    type="button"
                    onClick={() => {
                      if (!isTourDemoActive) setShowCiteModal(true);
                    }}
                    className={`min-h-10 min-w-10 p-2 bg-secondary text-primary rounded-xl shadow-sm hover:bg-secondary-dark active:scale-95 transition-all cursor-pointer flex items-center justify-center ${
                      demoHighlightTarget === 'cite' ? 'ring-2 ring-primary scale-105' : ''
                    }`}
                    aria-label="Cite"
                  >
                    <Quote className="w-4 h-4" />
                  </button>
                  <MiniTooltip text="Cite" />
                </div>

                <div className="flex items-center">
                  <button
                    type="button"
                    disabled={!hasContent}
                    title={!hasContent ? 'Extract document text first to unlock Performance & Pre-test' : undefined}
                    onClick={() => {
                      if (!hasContent) return;
                      void navigateToPerformancePage();
                    }}
                    className={`min-h-10 inline-flex items-center gap-1.5 px-3.5 py-2 bg-primary text-white text-sm font-bold rounded-xl shadow-sm transition-colors ${
                      hasContent
                        ? 'hover:bg-primary-dark active:scale-95 cursor-pointer'
                        : 'opacity-50 cursor-not-allowed'
                    }`}
                  >
                    <span>Performance</span>
                    <span className="text-secondary font-black tabular-nums tracking-tight">
                      {performanceScoreText}
                    </span>
                  </button>

                  <div
                    className={`transition-all duration-300 ease-out flex items-center ${
                      showSaveReveal
                        ? 'max-w-12 opacity-100 translate-x-0 ml-1.5 md:ml-2 overflow-visible pointer-events-auto'
                        : 'max-w-0 opacity-0 translate-x-3 ml-0 overflow-hidden pointer-events-none'
                    }`}
                    aria-hidden={!showSaveReveal}
                  >
                    <div className="relative group">
                      <button
                        type="button"
                        onClick={() => void handleSaveExplanationChanges()}
                        disabled={isSavingExplanation}
                        tabIndex={showSaveReveal ? 0 : -1}
                        title={isSavingExplanation ? 'Saving...' : 'Save Changes'}
                        aria-label="Save Explanation Changes"
                        className="min-h-10 min-w-10 p-2 bg-primary hover:bg-primary-dark text-white rounded-xl shadow-sm transition-colors outline-none cursor-pointer disabled:opacity-60 flex items-center justify-center"
                      >
                        {isSavingExplanation ? (
                          <ArrowPathIcon className="w-4 h-4 animate-spin shrink-0" />
                        ) : (
                          <Save className="w-4 h-4 shrink-0" />
                        )}
                      </button>
                      <MiniTooltip text={isSavingExplanation ? 'Saving...' : 'Save'} />
                    </div>
                  </div>
                </div>
                
                {hasViewLink && (
                  <div
                    className="relative group"
                    ref={eyeMenuRef}
                    data-tour={
                      isXlViewport && !(isViewerSupported && isEyeMenuOpen)
                        ? 'library-detail-open-viewer'
                        : undefined
                    }
                  >
                    <button 
                      type="button"
                      onClick={() => {
                        if (isTourDemoActive) return;
                        if (isViewerSupported) {
                          setIsEyeMenuOpen(!isEyeMenuOpen);
                        } else {
                          handleViewCollection();
                        }
                      }}
                      className={`min-h-10 min-w-10 p-2 text-cyan-600 hover:bg-cyan-50 rounded-xl transition-colors outline-none cursor-pointer flex items-center justify-center ${
                        demoHighlightTarget === 'eye' ? 'ring-2 ring-secondary bg-cyan-50 scale-105' : ''
                      }`}
                      aria-label="Open"
                    >
                      <EyeIcon className="w-5 h-5 stroke-2" />
                    </button>
                    <MiniTooltip text="Open" />

                    {isViewerSupported && isEyeMenuOpen && (
                      <div
                        ref={eyeDropdownRef}
                        data-tour={isXlViewport ? 'library-detail-open-viewer' : undefined}
                        className={`absolute ${eyeMenuPosition.horizontalClass} ${eyeMenuPosition.verticalClass} w-max bg-white rounded-2xl shadow-2xl border border-slate-100 p-1.5 z-50 animate-in fade-in zoom-in-95 ${UI_TOKENS.dropdown.scrollFit}`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            if (isTourDemoActive) return;
                            setIsEyeMenuOpen(false);
                            handleViewCollection();
                          }}
                          className="w-full min-h-11 flex items-center px-3.5 py-2 text-sm font-semibold text-slate-600 hover:bg-primary hover:text-white rounded-xl transition-colors text-left cursor-pointer whitespace-nowrap"
                        >
                          <span>Source</span>
                        </button>

                        <button
                          type="button"
                          onClick={handleOpenPdfViewer}
                          className="w-full min-h-11 flex items-center px-3.5 py-2 text-sm font-semibold text-slate-600 hover:bg-primary hover:text-white rounded-xl transition-colors text-left cursor-pointer whitespace-nowrap"
                        >
                          <span>Viewer</span>
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {canDownloadOriginal && (
                  <div className="relative group" data-tour={isXlViewport ? 'library-detail-download' : undefined}>
                    <button 
                      type="button"
                      onClick={() => void handleDownloadOriginalFile()}
                      disabled={isDownloadingOriginal}
                      className={`min-h-10 min-w-10 p-2 text-primary hover:bg-primary/5 rounded-xl transition-colors outline-none cursor-pointer disabled:opacity-60 flex items-center justify-center ${
                        demoHighlightTarget === 'download' ? 'ring-2 ring-secondary bg-sky-50 scale-105' : ''
                      }`}
                      aria-label="Download Original File"
                    >
                      {isDownloadingOriginal ? (
                        <ArrowPathIcon className="w-5 h-5 animate-spin shrink-0" />
                      ) : (
                        <ArrowDownTrayIcon className="w-5 h-5 stroke-2" />
                      )}
                    </button>
                    <MiniTooltip text={isDownloadingOriginal ? "Downloading..." : "Download Original File"} />
                  </div>
                )}

                <div
                  data-tour={isXlViewport ? 'library-detail-bookmark-favorite' : undefined}
                  className="flex items-center gap-2 shrink-0"
                >
                  <div className="relative group">
                    <button 
                      type="button"
                      onClick={() => handleToggleAction('isBookmarked')}
                      className={`min-h-10 min-w-10 p-2 text-primary hover:bg-primary/5 rounded-xl transition-colors outline-none flex items-center justify-center cursor-pointer ${
                        demoHighlightTarget === 'bookmark-favorite' ? 'ring-2 ring-secondary bg-sky-50' : ''
                      }`}
                      aria-label={isBookmarked ? "Unbookmark" : "Bookmark"}
                    >
                      {isBookmarked ? <BookmarkSolid className="w-5 h-5 text-primary" /> : <BookmarkIcon className="w-5 h-5 stroke-2" />}
                    </button>
                    <MiniTooltip text={isBookmarked ? "Unbookmark" : "Bookmark"} />
                  </div>

                  <div className="relative group">
                    <button 
                      type="button"
                      onClick={() => handleToggleAction('isFavorite')}
                      className={`min-h-10 min-w-10 p-2 text-secondary hover:bg-secondary/10 rounded-xl transition-colors outline-none flex items-center justify-center cursor-pointer ${
                        demoHighlightTarget === 'bookmark-favorite' ? 'ring-2 ring-secondary bg-amber-50' : ''
                      }`}
                      aria-label={isFavorite ? "Remove from Favorites" : "Add to Favorites"}
                    >
                      {isFavorite ? <StarSolid className="w-5 h-5 text-secondary" /> : <StarIcon className="w-5 h-5 stroke-2" />}
                    </button>
                    <MiniTooltip text={isFavorite ? "Remove from Favorites" : "Add to Favorites"} />
                  </div>
                </div>
              </div>

              {/* NARROW VIEWPORT (< xl): SAVE + ACTION DROPDOWN */}
              <div className="flex xl:hidden items-center gap-1.5 shrink-0">
                {/* Save button reveal if explanation has unsaved edits */}
                {showSaveReveal && (
                  <button
                    type="button"
                    onClick={() => void handleSaveExplanationChanges()}
                    disabled={isSavingExplanation}
                    title={isSavingExplanation ? 'Saving...' : 'Save Changes'}
                    aria-label="Save Explanation Changes"
                    className="min-h-11 min-w-11 p-2.5 bg-primary hover:bg-primary-dark text-white rounded-xl shadow-sm transition-colors outline-none cursor-pointer disabled:opacity-60 flex items-center justify-center"
                  >
                    {isSavingExplanation ? (
                      <ArrowPathIcon className="w-4 h-4 animate-spin shrink-0" />
                    ) : (
                      <Save className="w-4 h-4 shrink-0" />
                    )}
                  </button>
                )}

                {/* Dropdown 2: Action Dropdown (Cite to Bookmark/Favorite) */}
                <div className="relative" ref={actionMenuRef}>
                  <button
                    type="button"
                    onClick={() => {
                      if (isTourDemoActive) return;
                      setIsActionMenuOpen((prev) => !prev);
                      setIsTabMenuOpen(false);
                      setIsMenuOpen(false);
                    }}
                    className="min-h-11 inline-flex items-center gap-1.5 px-3.5 py-2 bg-primary hover:bg-primary-dark text-white rounded-xl text-sm font-semibold shadow-sm transition-colors cursor-pointer"
                  >
                    <span>Action</span>
                    <ChevronDownIcon className={`w-4 h-4 shrink-0 transition-transform ${isActionMenuOpen ? 'rotate-180' : ''}`} />
                  </button>
                  {isActionMenuOpen && (
                    <div
                      ref={actionDropdownRef}
                      className={`absolute ${actionMenuPosition.horizontalClass} ${actionMenuPosition.verticalClass} w-60 bg-white rounded-2xl shadow-2xl border border-slate-100 p-1.5 z-50 animate-in fade-in zoom-in-95 ${UI_TOKENS.dropdown.scrollFit}`}
                    >
                      <button
                        type="button"
                        data-tour={!isXlViewport ? 'library-detail-cite' : undefined}
                        onClick={() => {
                          if (isTourDemoActive) return;
                          setIsActionMenuOpen(false);
                          setShowCiteModal(true);
                        }}
                        className={`group w-full min-h-11 flex items-center gap-2.5 px-3.5 py-2 text-sm font-semibold text-slate-600 hover:bg-primary hover:text-white rounded-xl transition-colors whitespace-nowrap cursor-pointer ${
                          demoHighlightTarget === 'cite' ? 'ring-2 ring-secondary bg-amber-50' : ''
                        }`}
                      >
                        <Quote className="w-4 h-4 shrink-0 text-primary group-hover:text-white" />
                        <span>Cite</span>
                      </button>

                      <button
                        type="button"
                        disabled={!hasContent}
                        title={!hasContent ? 'Extract document text first to unlock Performance & Pre-test' : undefined}
                        onClick={() => {
                          if (isTourDemoActive || !hasContent) return;
                          setIsActionMenuOpen(false);
                          void navigateToPerformancePage();
                        }}
                        className={`w-full min-h-11 flex items-center justify-between gap-2.5 px-3.5 py-2 text-sm font-semibold text-slate-600 rounded-xl transition-colors whitespace-nowrap ${
                          hasContent ? 'hover:bg-primary hover:text-white cursor-pointer' : 'opacity-50 cursor-not-allowed bg-slate-50'
                        }`}
                      >
                        <span className="inline-flex items-center gap-2.5">
                          <PresentationChartBarIcon className="w-4 h-4 shrink-0" />
                          <span>Performance</span>
                        </span>
                        <span className="text-secondary font-black tabular-nums">{performanceScoreText}</span>
                      </button>

                      {hasViewLink && (
                        isViewerSupported ? (
                          <div
                            data-tour={!isXlViewport ? 'library-detail-open-viewer' : undefined}
                            className={`rounded-xl ${demoHighlightTarget === 'eye' ? 'ring-2 ring-secondary bg-cyan-50/70' : ''}`}
                          >
                            <button
                              type="button"
                              onClick={() => {
                                if (isTourDemoActive) return;
                                setIsActionMenuOpen(false);
                                handleViewCollection();
                              }}
                              className="group w-full min-h-11 flex items-center gap-2.5 px-3.5 py-2 text-sm font-semibold text-slate-600 hover:bg-primary hover:text-white rounded-xl transition-colors whitespace-nowrap cursor-pointer"
                            >
                              <EyeIcon className="w-4 h-4 shrink-0 text-cyan-600 group-hover:text-white" />
                              <span>Source</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                if (isTourDemoActive) return;
                                setIsActionMenuOpen(false);
                                handleOpenPdfViewer();
                              }}
                              className="group w-full min-h-11 flex items-center gap-2.5 px-3.5 py-2 text-sm font-semibold text-slate-600 hover:bg-primary hover:text-white rounded-xl transition-colors whitespace-nowrap cursor-pointer"
                            >
                              <EyeIcon className="w-4 h-4 shrink-0 text-cyan-600 group-hover:text-white" />
                              <span>Viewer</span>
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            data-tour={!isXlViewport ? 'library-detail-open-viewer' : undefined}
                            onClick={() => {
                              if (isTourDemoActive) return;
                              setIsActionMenuOpen(false);
                              handleViewCollection();
                            }}
                            className={`group w-full min-h-11 flex items-center gap-2.5 px-3.5 py-2 text-sm font-semibold text-slate-600 hover:bg-primary hover:text-white rounded-xl transition-colors whitespace-nowrap cursor-pointer ${
                              demoHighlightTarget === 'eye' ? 'ring-2 ring-secondary bg-cyan-50' : ''
                            }`}
                          >
                            <EyeIcon className="w-4 h-4 shrink-0 text-cyan-600 group-hover:text-white" />
                            <span>Open</span>
                          </button>
                        )
                      )}

                      {canDownloadOriginal && (
                        <button
                          type="button"
                          data-tour={!isXlViewport ? 'library-detail-download' : undefined}
                          onClick={() => {
                            if (isTourDemoActive) return;
                            setIsActionMenuOpen(false);
                            void handleDownloadOriginalFile();
                          }}
                          disabled={isDownloadingOriginal}
                          className={`w-full min-h-11 flex items-center gap-2.5 px-3.5 py-2 text-sm font-semibold text-slate-600 hover:bg-primary hover:text-white rounded-xl transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60 ${
                            demoHighlightTarget === 'download' ? 'ring-2 ring-secondary bg-sky-50' : ''
                          }`}
                        >
                          {isDownloadingOriginal ? (
                            <ArrowPathIcon className="w-4 h-4 animate-spin shrink-0" />
                          ) : (
                            <ArrowDownTrayIcon className="w-4 h-4 shrink-0" />
                          )}
                          <span>{isDownloadingOriginal ? 'Downloading...' : 'Download Original File'}</span>
                        </button>
                      )}

                      <div className="h-px bg-slate-100 my-1 mx-1.5" />

                      <div
                        data-tour={!isXlViewport ? 'library-detail-bookmark-favorite' : undefined}
                        className={`rounded-xl ${demoHighlightTarget === 'bookmark-favorite' ? 'ring-2 ring-secondary bg-sky-50' : ''}`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            if (isTourDemoActive) return;
                            void handleToggleAction('isBookmarked');
                            setIsActionMenuOpen(false);
                          }}
                          className="group w-full min-h-11 flex items-center gap-2.5 px-3.5 py-2 text-sm font-semibold text-slate-600 hover:bg-primary hover:text-white rounded-xl transition-colors whitespace-nowrap cursor-pointer"
                        >
                          {isBookmarked ? (
                            <BookmarkSolid className="w-4 h-4 shrink-0 text-primary group-hover:text-white" />
                          ) : (
                            <BookmarkIcon className="w-4 h-4 shrink-0" />
                          )}
                          <span>{isBookmarked ? 'Unbookmark' : 'Bookmark'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            if (isTourDemoActive) return;
                            void handleToggleAction('isFavorite');
                            setIsActionMenuOpen(false);
                          }}
                          className="group w-full min-h-11 flex items-center gap-2.5 px-3.5 py-2 text-sm font-semibold text-slate-600 hover:bg-primary hover:text-white rounded-xl transition-colors whitespace-nowrap cursor-pointer"
                        >
                          {isFavorite ? (
                            <StarSolid className="w-4 h-4 shrink-0 text-secondary" />
                          ) : (
                            <StarIcon className="w-4 h-4 shrink-0" />
                          )}
                          <span>{isFavorite ? 'Remove from Favorites' : 'Add to Favorites'}</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
              
              {/* Dropdown 3: Existing 3-Dots Menu */}
              <div className="relative" ref={menuRef}>
                <button
                  type="button"
                  onClick={() => {
                    if (isTourDemoActive) return;
                    setIsMenuOpen(!isMenuOpen);
                    setIsTabMenuOpen(false);
                    setIsActionMenuOpen(false);
                  }}
                  className="min-h-11 min-w-11 p-2.5 text-primary hover:bg-slate-100 rounded-xl transition-colors cursor-pointer flex items-center justify-center"
                  aria-label="More options"
                >
                  <EllipsisVerticalIcon className="w-5 h-5 stroke-2" />
                </button>
                {isMenuOpen && (
                  <div
                    ref={moreDropdownRef}
                    data-tour="library-detail-more-dropdown"
                    className={`absolute ${moreMenuPosition.horizontalClass} ${moreMenuPosition.verticalClass} w-max bg-white rounded-2xl shadow-2xl border border-slate-100 p-1.5 z-50 animate-in fade-in zoom-in-95 ${UI_TOKENS.dropdown.scrollFit}`}
                  >
                    <button type="button" onClick={() => void handleUpdate()} className="w-full min-h-11 flex items-center gap-2.5 px-3.5 py-2 text-sm font-semibold text-slate-600 hover:bg-primary hover:text-white rounded-xl transition-colors whitespace-nowrap cursor-pointer">
                      <PencilIcon className="w-4 h-4 shrink-0" /> Edit
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        if (isTourDemoActive) return;
                        setIsMenuOpen(false);
                        void navigateToNotesPage();
                      }}
                      className="w-full min-h-11 flex items-center gap-2.5 px-3.5 py-2 text-sm font-semibold text-slate-600 hover:bg-primary hover:text-white rounded-xl transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <NotebookPen className="w-4 h-4 shrink-0" /> Notes
                    </button>

                    <button 
                      type="button"
                      onClick={async () => {
                        if (isTourDemoActive || !hasContent) return;
                        setIsMenuOpen(false);
                        if (await confirmLeaveAllIfDirty()) setShowConsultations(true);
                      }} 
                      disabled={!hasContent}
                      title={!hasContent ? 'Extract document text first to use AI Consultation' : undefined}
                      className={`w-full min-h-11 flex items-center gap-2.5 px-3.5 py-2 text-sm font-semibold text-slate-600 rounded-xl transition-colors whitespace-nowrap ${hasContent ? 'hover:bg-primary hover:text-white cursor-pointer' : 'opacity-50 cursor-not-allowed bg-slate-50'}`}
                    >
                      <ChatBubbleLeftRightIcon className="w-4 h-4 shrink-0" /> Consultation
                    </button>

                    <button 
                      type="button"
                      onClick={async () => {
                        if (isTourDemoActive || !hasContent) return;
                        setIsMenuOpen(false);
                        if (!(await confirmLeaveAllIfDirty())) return;
                        if (!canAccessQuestionBank) {
                          navigate('/questions');
                          return;
                        }
                        setShowQuestions(true);
                      }} 
                      disabled={!hasContent}
                      title={!hasContent ? 'Extract document text first to use Question Bank' : undefined}
                      className={`group w-full min-h-11 flex items-center justify-between gap-3 px-3.5 py-2 text-sm font-semibold text-slate-600 rounded-xl transition-colors whitespace-nowrap ${
                        hasContent
                          ? `hover:bg-primary hover:text-white cursor-pointer ${!canAccessQuestionBank ? 'opacity-80' : ''}`
                          : 'opacity-50 cursor-not-allowed bg-slate-50'
                      }`}
                    >
                      <span className="inline-flex items-center gap-2.5">
                        <ListTodo className="w-4 h-4 shrink-0" />
                        <span>Question Bank</span>
                      </span>
                      {!canAccessQuestionBank && (
                        <span className="ml-auto shrink-0 rounded-md bg-amber-50 border border-amber-200 px-1.5 py-0.5 text-[0.6875rem] font-semibold leading-none text-amber-800 group-hover:bg-white/20 group-hover:text-white group-hover:border-white/30">
                          Upgrade
                        </span>
                      )}
                    </button>

                    <button 
                      type="button"
                      onClick={() => {
                        if (isTourDemoActive) return;
                        setIsAddToFolderOpen(true);
                        setIsMenuOpen(false);
                      }} 
                      className="w-full min-h-11 flex items-center gap-2.5 px-3.5 py-2 text-sm font-semibold text-slate-600 hover:bg-primary hover:text-white rounded-xl transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <FolderPlus className="w-4 h-4 shrink-0" /> Add to Folder
                    </button>

                    <button 
                      type="button"
                      onClick={async () => {
                        if (isTourDemoActive) return;
                        setIsMenuOpen(false);
                        if (!canAccessReview) {
                          if (await confirmLeaveAllIfDirty()) {
                            navigate('/research/literature-review');
                          }
                          return;
                        }
                        setIsReviewPickerOpen(true);
                      }} 
                      className={`group w-full min-h-11 flex items-center justify-between gap-3 px-3.5 py-2 text-sm font-semibold text-slate-600 hover:bg-primary hover:text-white rounded-xl transition-colors whitespace-nowrap cursor-pointer ${!canAccessReview ? 'opacity-80' : ''}`}
                    >
                      <span className="inline-flex items-center gap-2.5">
                        <BookOpenCheck className="w-4 h-4 shrink-0" />
                        <span>Add to Review</span>
                      </span>
                      {!canAccessReview && (
                        <span className="ml-auto shrink-0 rounded-md bg-amber-50 border border-amber-200 px-1.5 py-0.5 text-[0.6875rem] font-semibold leading-none text-amber-800 group-hover:bg-white/20 group-hover:text-white group-hover:border-white/30">
                          Upgrade
                        </span>
                      )}
                    </button>

                    <button 
                      type="button"
                      onClick={async () => {
                        if (isTourDemoActive) return;
                        setIsMenuOpen(false);
                        if (!canAccessResearch) {
                          if (await confirmLeaveAllIfDirty()) {
                            navigate('/research');
                          }
                          return;
                        }
                        setIsTracerPickerOpen(true);
                      }} 
                      className={`group w-full min-h-11 flex items-center justify-between gap-3 px-3.5 py-2 text-sm font-semibold text-slate-600 hover:bg-primary hover:text-white rounded-xl transition-colors whitespace-nowrap cursor-pointer ${!canAccessResearch ? 'opacity-80' : ''}`}
                    >
                      <span className="inline-flex items-center gap-2.5">
                        <Microscope className="w-4 h-4 shrink-0" />
                        <span>Add to Research</span>
                      </span>
                      {!canAccessResearch && (
                        <span className="ml-auto shrink-0 rounded-md bg-amber-50 border border-amber-200 px-1.5 py-0.5 text-[0.6875rem] font-semibold leading-none text-amber-800 group-hover:bg-white/20 group-hover:text-white group-hover:border-white/30">
                          Upgrade
                        </span>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={async () => {
                        if (isTourDemoActive) return;
                        setIsMenuOpen(false);
                        if (!canAccessTeaching) {
                          if (await confirmLeaveAllIfDirty()) {
                            navigate('/teaching');
                          }
                          return;
                        }
                        setIsTeachingPickerOpen(true);
                      }}
                      className={`group w-full min-h-11 flex items-center justify-between gap-3 px-3.5 py-2 text-sm font-semibold text-slate-600 hover:bg-primary hover:text-white rounded-xl transition-colors whitespace-nowrap cursor-pointer ${!canAccessTeaching ? 'opacity-80' : ''}`}
                    >
                      <span className="inline-flex items-center gap-2.5">
                        <School className="w-4 h-4 shrink-0" />
                        <span>Add to Teaching</span>
                      </span>
                      {!canAccessTeaching && (
                        <span className="ml-auto shrink-0 rounded-md bg-amber-50 border border-amber-200 px-1.5 py-0.5 text-[0.6875rem] font-semibold leading-none text-amber-800 group-hover:bg-white/20 group-hover:text-white group-hover:border-white/30">
                          Upgrade
                        </span>
                      )}
                    </button>

                    <div className="h-px bg-slate-100 my-1 mx-1.5" />

                    <button type="button" onClick={() => void handleDelete()} className="w-full min-h-11 flex items-center gap-2.5 px-3.5 py-2 text-sm font-semibold text-rose-600 hover:bg-primary hover:text-white rounded-xl transition-colors whitespace-nowrap cursor-pointer">
                      <TrashIcon className="w-4 h-4 shrink-0" /> Delete
                    </button>
                  </div>
                )}
              </div>
            </div>
          </nav>
          );
        })()}
      </div>

      {/* 3. CONTENT AREA */}
      <div className="flex-1 overflow-hidden flex flex-col bg-white relative">
        {showQuestions ? (
          <RelatedQuestion 
            collection={currentItem}
            onBack={() => {
              if (isTourDemoActive) return;
              setIsQuestionDraftDirty(false);
              setShowQuestions(false);
            }}
            onDirtyChange={setIsQuestionDraftDirty}
            onRegisterSaveDraftsHandler={handleRegisterQuestionDraftSaveHandler}
            onRegisterDiscardDraftsHandler={handleRegisterQuestionDraftDiscardHandler}
            onVerifyEvidencePdf={handleOpenPdfViewerFromQuestion}
          />
        ) : showConsultations ? (
          <ConsultationGallery 
            collection={currentItem}
            onBack={() => {
              if (isTourDemoActive) return;
              setShowConsultations(false);
            }}
            onVerifyEvidencePdf={handleOpenPdfViewerFromQuestion}
          />
        ) : (
          <div ref={contentScrollRef} className="flex-1 overflow-y-auto custom-scrollbar">
            <div data-tour="library-detail-content" className="max-w-6xl mx-auto px-4 md:px-8 py-6">
              {activeDetailTab === 'overview' && (
                <LibraryOverviewTab
                  key={`overview-${currentItem.id}`}
                  currentItem={currentItem}
                  pubInfo={pubInfo}
                  identifiers={identifiers}
                  tags={tags}
                  displayDate={displayDate}
                  authorsText={authorsText}
                  formatTimeMeta={formatTimeMeta}
                  isLoading={Boolean(isLoading || (!currentItem._detailHydrated && isHydratingDetail))}
                  isSyncing={isSyncing}
                  onOpenContentManager={() => {
                    if (!isTourDemoActive) setIsContentManagerOpen(true);
                  }}
                  activeAbstractLanguage={activeAbstractLanguage}
                  onSelectAbstractLanguage={setActiveAbstractLanguage}
                  isTranslatingAbstract={isTranslatingAbstract}
                  translatingTargetLabel={translatingAbstractLabel}
                  onTranslateAbstract={(langCode) => {
                    if (!isTourDemoActive) void handleTranslateAbstract(langCode);
                  }}
                />
              )}

              {activeDetailTab === 'explanation' && (
                <LibraryExplanationTab
                  key={`explanation-${currentItem.id}-${explanationDiscardNonce}`}
                  currentItem={currentItem}
                  isGeneratingInsights={isGeneratingInsights}
                  isGeneratingOutline={isGeneratingOutline}
                  isFetchingStoredInsights={Boolean(
                    isFetchingStoredInsights ||
                      (!currentItem._detailHydrated &&
                        isHydratingDetail &&
                        (isValidS3AssetKey(currentItem.explanationJsonId) ||
                          isValidS3AssetKey(currentItem.insightJsonId)))
                  )}
                  translatingSection={translatingSection}
                  openTranslationMenu={openTranslationMenu}
                  setOpenTranslationMenu={setOpenTranslationMenu}
                  sectionViewLanguages={sectionViewLanguages}
                  onSelectSectionLanguage={handleSelectSectionLanguage}
                  editingSection={editingExplanationSection}
                  setEditingSection={setEditingExplanationSection}
                  onSaveEditedSection={handleSaveEditedExplanationSection}
                  onWarnActiveEdit={showActiveEditWarning}
                  handleGenerateInsights={handleGenerateInsights}
                  handleGenerateOutline={handleGenerateOutline}
                  handleTranslateSection={handleTranslateSection}
                  handleTextSelection={handleTextSelection}
                  handleContainerMouseOver={handleContainerMouseOver}
                  handleContainerMouseOut={handleContainerMouseOut}
                  handleContainerClick={handleContainerClick}
                  onOpenContentManager={() => setIsContentManagerOpen(true)}
                  handleExplainSubchapter={handleExplainSubchapter}
                  handleExplainChapter={handleExplainChapter}
                  handleToggleSubchapterMastery={handleToggleSubchapterMastery}
                  loadingSubchapterKey={loadingSubchapterKey}
                  loadingChapterIndex={loadingChapterIndex}
                  aiGenerationOutcome={explanationGenerationOutcome}
                  onCancelAiGeneration={handleCancelAiGeneration}
                  focusedWeakSection={focusedWeakSection}
                  onClearFocusedWeakSection={() => setFocusedWeakSection(null)}
                  tourDemoStepId={isTourDemoActive ? tourDemoState?.activeStepId : null}
                />
              )}

              {activeDetailTab === 'visual' && (
                <React.Suspense fallback={<VisualTabSkeleton />}>
                  {shouldShowVisualSkeleton ? (
                    <VisualTabSkeleton />
                  ) : (
                    <LibraryVisualTab
                      key={`visual-${currentItem.id}`}
                      item={currentItem}
                      pinnedImages={supportingData.images || EMPTY_GALLERY_IMAGES}
                      keywords={tags.keywords || EMPTY_KEYWORDS}
                      onUpdateImages={handleUpdateGalleryImages}
                      onUpdateSearchQuery={(q) => handleUpdateSearchQuery('imageQuery', q)}
                    />
                  )}
                </React.Suspense>
              )}

              {activeDetailTab === 'video' && (
                <React.Suspense fallback={<VideoTabSkeleton />}>
                  {shouldShowVideoSkeleton ? (
                    <VideoTabSkeleton />
                  ) : (
                    <LibraryVideoTab
                      key={`video-${currentItem.id}`}
                      item={currentItem}
                      activeVideoUrl={currentItem.youtubeId || supportingData.videoUrl}
                      savedVideos={supportingData.videos || EMPTY_VIDEOS}
                      conceptVideos={supportingData.conceptVideos || EMPTY_CONCEPT_VIDEOS}
                      keywords={tags.keywords || EMPTY_KEYWORDS}
                      onUpdateVideo={handleUpdateVideoRecommendation}
                      onUpdateConceptVideos={handleUpdateConceptVideos}
                      onUpdateSearchQuery={(q) => handleUpdateSearchQuery('youtubeQuery', q)}
                    />
                  )}
                </React.Suspense>
              )}

              {activeDetailTab === 'audio' && (
                <React.Suspense fallback={<AudioTabSkeleton />}>
                  {(!currentItem._detailHydrated && isHydratingDetail) || isHydratingSupporting ? (
                    <AudioTabSkeleton />
                  ) : (
                    <LibraryAudioTab
                      key={`audio-${currentItem.id}`}
                      item={currentItem}
                      savedAudios={supportingData.audios || EMPTY_AUDIOS}
                      onUpdateAudios={handleUpdateAudios}
                    />
                  )}
                </React.Suspense>
              )}

              {activeDetailTab === 'mindmap' && (
                <React.Suspense fallback={<MindmapTabSkeleton />}>
                  <LibraryMindmapTab
                    key={`mindmap-${currentItem.id}`}
                    item={currentItem}
                    isPdfAvailable={Boolean(isViewerSupported && hasViewLink)}
                    isLoadingMindmap={Boolean(
                      isLoadingMindmap ||
                        (!currentItem._detailHydrated &&
                          isHydratingDetail &&
                          (isValidS3AssetKey(currentItem.mindmapJsonId) ||
                            isValidS3AssetKey(currentItem.insightJsonId)))
                    )}
                    onUpdateMindmap={handleUpdateMindmap}
                    onOpenContentManager={() => setIsContentManagerOpen(true)}
                    onDirtyChange={setIsMindmapDirty}
                    onRegisterSaveHandler={handleRegisterMindmapSaveHandler}
                    onOpenPdfReader={handleOpenPdfViewerFromMindmap}
                  />
                </React.Suspense>
              )}

              {activeDetailTab === 'references' && (
                shouldShowReferencesSkeleton ? (
                  <ReferencesTabSkeleton />
                ) : (
                  <LibraryReferencesTab
                    key={`references-${currentItem.id}`}
                    item={currentItem}
                    structuredReferences={supportingData.structuredReferences || EMPTY_STRUCTURED_REFERENCES}
                    legacyStringReferences={supportingData.references || EMPTY_LEGACY_REFERENCES}
                    keywords={tags.keywords || EMPTY_KEYWORDS}
                    onUpdateReferences={handleUpdateReferences}
                    onOpenLibraryItem={handleOpenLinkedLibraryItem}
                    onUpdateSearchQuery={(q) => handleUpdateSearchQuery('literatureQuery', q)}
                  />
                )
              )}
            </div>
          </div>
        )}
      </div>
      {showPdfViewer && typeof document !== 'undefined' && createPortal(
        <div className="fixed inset-0 xeenaps-pdf-overlay overflow-hidden">
          <React.Suspense fallback={<DocumentViewerLoader className="w-full h-full" />}>
            <UnifiedDocumentViewer
              kind={pdfViewerKind}
              source={pdfViewerSource || currentItem.url || ''}
              title={currentItem.title}
              libraryId={currentItem.id}
              initialPage={pdfViewerTarget?.initialPage}
              targetQuote={pdfViewerTarget?.targetQuote}
              targetTopic={pdfViewerTarget?.targetTopic}
              onClose={() => {
                if (isTourDemoActive) return;
                setShowPdfViewer(false);
                setPdfViewerTarget(null);
              }}
            />
          </React.Suspense>
        </div>,
        document.body
      )}
      {hoveredNote && (
        <div 
          className="fixed pointer-events-none bg-[#004A74] text-[#FED400] text-xs font-bold px-3 py-1.5 rounded-xl shadow-xl z-[9999] max-w-sm break-words -translate-x-1/2 -translate-y-full flex items-center gap-1.5 font-sans animate-in fade-in duration-100"
          style={{ left: hoveredNote.x, top: hoveredNote.y }}
        >
          <StickyNote className="w-3.5 h-3.5" />
          <span>{hoveredNote.text}</span>
        </div>
      )}
      {selectionState && (
        <SelectionPopover
          state={selectionState}
          onClose={() => {
            window.getSelection()?.removeAllRanges();
            setSelectionState(null);
          }}
          onApply={handleApplyHighlight}
        />
      )}
      <style>{`
        .custom-scrollbar::-webkit-scrollbar { width: 4px; }
        .custom-scrollbar::-webkit-scrollbar-track { background: transparent; }
        .custom-scrollbar::-webkit-scrollbar-thumb { background: rgba(0, 74, 116, 0.1); border-radius: 10px; }
        .custom-scrollbar::-webkit-scrollbar-thumb:hover { background: rgba(0, 74, 116, 0.2); }
      `}</style>
    </div>
  );
};

export default LibraryDetailView;
