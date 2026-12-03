import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import * as pdfjsLib from 'pdfjs-dist';
// @ts-ignore
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import 'pdfjs-dist/web/pdf_viewer.css';
import { DocumentViewerLoader } from '@ui/components/common/loaders';
import {
  ChevronLeft,
  ChevronRight,
  ZoomIn,
  ZoomOut,
  Underline,
  StickyNote,
  Trash2,
  Copy,
  Search,
  X,
  MessageSquare,
  BookOpen,
  Download,
  RotateCcw,
  Square,
  PenTool,
  Eraser,
  Camera,
  Save,
  MousePointer,
  Sparkles,
  Link as LinkIcon,
  Image as ImageIcon,
  Video as VideoIcon,
  FileText,
  Send,
  ExternalLink,
  Plus,
  Bot,
  User,
  Bold,
  Italic,
  List,
  Quote,
  Undo2,
  Redo2,
  ChevronUp,
  ChevronDown,
  GripVertical,
  Edit3,
  Check,
  FolderOpen,
  AlertCircle,
  History,
  Bookmark,
  StopCircle
} from 'lucide-react';
import Swal from 'sweetalert2';
import { XEENAPS_SWAL_CONFIG } from '@logic/utils/swalUtils';
import { showXeenapsToast } from '@logic/utils/toastUtils';
import { promptUnsavedConsultationAction, showXeenapsDeleteConfirm } from '@logic/utils/confirmUtils';
import { useViewport } from '@logic/hooks/useViewport';
import { usePinchZoom } from '@logic/hooks/usePinchZoom';
import { MobileViewerTopBar } from '@modules/viewer/components/MobileViewerTopBar';
import { MobileViewerBottomBar } from '@modules/viewer/components/MobileViewerBottomBar';
import {
  PdfAnnotation,
  NormalizedRect,
  NormalizedPoint,
  AnnotationType,
  AnnotationAttachment,
  ConsultationSession,
  ConsultationMessage
} from '@logic/types';
import {
  fetchAnnotationsForLibrary,
  syncAnnotationsBatchWithDetails,
  createSafeUuid
} from '@logic/services/annotationSupabaseService';
import {
  explainHighlightedConcept,
  askPdfDocumentAi,
  askCustomQueryOnHighlight
} from '@logic/services/geminiService';
import {
  fetchCollectionConsultationSessions,
  saveConsultationSession,
  loadConsultationSessionTranscript,
  deleteConsultationSession,
  streamPdfCopilotReply
} from '@logic/services/ConsultationService';
import { formatUserSafeAiError } from '@logic/utils/aiErrorUtils';
import { AcademicRichText } from '@ui/components/common/AcademicRichText';
import {
  getAnnotationCommentItems,
  getAnnotationMediaItems,
  getContrastTextColor,
  htmlToReadableLines,
  exportAnnotationsMarkdownFile,
  downloadOriginalPdfFile,
  downloadAnnotatedPdfFile
} from './utils/pdfExportUtils';
import {
  IndexedPdfPage,
  ensureAllPagesIndexed,
  extractCrossPageSurroundingWindow,
  buildCopilotHybridContext
} from './utils/pdfAiContextUtils';
import {
  DEMO_CONSULTATION_SESSIONS,
  DEMO_PDF_ANNOTATIONS,
  DEMO_PDF_COPILOT_MESSAGES,
  isDemoLibraryId,
} from '@modules/library/libraryDemoFixtures';

// Ensure worker is configured for Vite & AI Studio / Vercel
if (typeof window !== 'undefined' && !pdfjsLib.GlobalWorkerOptions.workerSrc) {
  pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
}

interface InteractivePdfViewerProps {
  source: File | string | ArrayBuffer;
  title?: string;
  libraryId?: string;
  initialPage?: number;
  targetQuote?: string;
  targetTopic?: string;
  onClose?: () => void;
  onAnnotationChange?: (annotations: PdfAnnotation[]) => void;
}

const PRESET_COLORS = [
  { name: 'Yellow', hex: '#FED400', borderHex: '#D97706' },
  { name: 'Green', hex: '#10B981', borderHex: '#059669' },
  { name: 'Blue', hex: '#0284C7', borderHex: '#0369A1' },
  { name: 'Pink', hex: '#EC4899', borderHex: '#DB2777' },
  { name: 'Purple', hex: '#8B5CF6', borderHex: '#7C3AED' }
];

const DEFAULT_HIGHLIGHT_COLOR = PRESET_COLORS[0].hex;

const resolveHighlightColor = (candidate?: string | null): string => {
  const trimmed = String(candidate || '').trim();
  return /^#[0-9a-fA-F]{6}$/.test(trimmed) ? trimmed : DEFAULT_HIGHLIGHT_COLOR;
};

/**
 * Merge fragmented/overlapping PDF.js text-layer rects into clean, flat per-line highlight bars
 * with zero horizontal double-painting (e.g. hyphen spans) and zero vertical overlap between lines.
 */
const mergeHighlightRects = (rects: NormalizedRect[]): NormalizedRect[] => {
  const valid = (rects || [])
    .filter(
      (r) =>
        Number.isFinite(r.x) &&
        Number.isFinite(r.y) &&
        Number.isFinite(r.width) &&
        Number.isFinite(r.height) &&
        r.width > 0.0005 &&
        r.height > 0.0005
    )
    .map((r) => ({ ...r }));

  if (valid.length <= 1) return valid;

  // Group fragments by visual horizontal line band
  valid.sort((a, b) => a.y - b.y || a.x - b.x);
  interface LineBand {
    top: number;
    bottom: number;
    items: NormalizedRect[];
  }
  const bands: LineBand[] = [];

  for (const r of valid) {
    const rBottom = r.y + r.height;
    const rCenterY = r.y + r.height / 2;
    let matchedBand: LineBand | null = null;

    for (const band of bands) {
      const bandHeight = band.bottom - band.top;
      const bandCenterY = (band.top + band.bottom) / 2;
      const overlapY = Math.min(rBottom, band.bottom) - Math.max(r.y, band.top);
      const minH = Math.min(r.height, bandHeight);
      if (
        (overlapY > 0 && overlapY >= 0.45 * minH) ||
        Math.abs(rCenterY - bandCenterY) <= 0.35 * minH
      ) {
        matchedBand = band;
        break;
      }
    }

    if (matchedBand) {
      matchedBand.items.push(r);
      matchedBand.top = Math.min(matchedBand.top, r.y);
      matchedBand.bottom = Math.max(matchedBand.bottom, rBottom);
    } else {
      bands.push({ top: r.y, bottom: rBottom, items: [r] });
    }
  }

  // Within each line band, merge overlapping or contiguous word fragments (keeping wide column gaps separate)
  const merged: NormalizedRect[] = [];
  for (const band of bands) {
    const sortedX = [...band.items].sort((a, b) => a.x - b.x);
    let current = {
      x: sortedX[0].x,
      y: sortedX[0].y,
      width: sortedX[0].width,
      height: sortedX[0].height,
    };

    for (let i = 1; i < sortedX.length; i++) {
      const next = sortedX[i];
      const curRight = current.x + current.width;
      const nextRight = next.x + next.width;

      if (next.x <= curRight + 0.015) {
        const minX = Math.min(current.x, next.x);
        const maxRight = Math.max(curRight, nextRight);
        const minY = Math.min(current.y, next.y);
        const maxBottom = Math.max(current.y + current.height, next.y + next.height);
        current = {
          x: minX,
          y: minY,
          width: maxRight - minX,
          height: maxBottom - minY,
        };
      } else {
        merged.push(current);
        current = { ...next };
      }
    }
    merged.push(current);
  }

  // Eliminate any remaining vertical overlap between stacked lines that overlap horizontally
  merged.sort((a, b) => a.y - b.y || a.x - b.x);
  for (let i = 0; i < merged.length; i++) {
    for (let j = i + 1; j < merged.length; j++) {
      const a = merged[i];
      const b = merged[j];
      const aRight = a.x + a.width;
      const bRight = b.x + b.width;
      const horizOverlap = a.x < bRight - 0.001 && aRight > b.x + 0.001;
      if (!horizOverlap) continue;

      const aBottom = a.y + a.height;
      const bBottom = b.y + b.height;
      if (aBottom > b.y) {
        if (bBottom <= aBottom) {
          // b is vertically inside a: keep non-overlapping bottom clamp
          a.height = Math.max(0.002, b.y - a.y);
        } else {
          const midY = (aBottom + b.y) / 2;
          a.height = Math.max(0.002, midY - a.y);
          b.y = midY;
          b.height = Math.max(0.002, bBottom - midY);
        }
      }
    }
  }

  return merged;
};

const STROKE_WIDTH_OPTIONS = [
  { label: 'Thin', value: 1.5, previewClass: 'h-0.5' },
  { label: 'Medium', value: 3, previewClass: 'h-1' },
  { label: 'Thick', value: 5, previewClass: 'h-1.5' },
  { label: 'Extra', value: 8, previewClass: 'h-2' }
];

type ToolMode = 'select' | 'area' | 'draw' | 'eraser';
type ResizeHandle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

interface ChatMessage {
  id: string;
  sender: 'user' | 'ai';
  text: string;
  timestamp: string;
  pageNumber?: number;
}

interface ModalLevel2State {
  mode: 'add' | 'edit' | 'view';
  itemType: 'comment' | 'link' | 'image' | 'video';
  attachmentId?: string;
}

interface PdfSearchMatch {
  pageNumber: number;
  matchIndexOnPage: number;
}

interface SearchHighlightOccurrence {
  occurrenceIndex: number;
  rects: NormalizedRect[];
}

// Helper to extract YouTube video ID
const getYoutubeEmbedUrl = (url: string): string | null => {
  if (!url) return null;
  const clean = url.trim();
  const match = clean.match(/(?:youtu\.be\/|youtube\.com\/(?:embed\/|v\/|watch\?v=|watch\?.+&v=))([\w-]{11})/);
  return match ? `https://www.youtube.com/embed/${match[1]}` : null;
};

// Helper to check if URL is an actual image (strictly non-video)
const isImageUrl = (url: string): boolean => {
  if (!url) return false;
  const clean = url.trim().toLowerCase();
  if (clean.includes('youtube.com') || clean.includes('youtu.be') || /\.(mp4|webm|ogg|mov|mkv)($|\?)/i.test(clean)) {
    return false;
  }
  return (
    /\.(jpeg|jpg|gif|png|webp|svg|bmp|ico)($|\?)/i.test(clean) ||
    clean.startsWith('data:image/') ||
    clean.startsWith('blob:') ||
    clean.includes('images.unsplash.com') ||
    clean.includes('imgur.com')
  );
};

// Helper to check if URL is an actual video (YouTube or MP4/WebM/OGG, strictly non-image)
const isVideoUrl = (url: string): boolean => {
  if (!url) return false;
  const clean = url.trim();
  if (getYoutubeEmbedUrl(clean) !== null) return true;
  return /\.(mp4|webm|ogg|mov)($|\?)/i.test(clean);
};

const normalizeForPdfMatch = (text: string): string => {
  return String(text || '')
    .replace(/\u00AD/g, '')
    .replace(/(\p{L})-\s+(\p{L})/gu, '$1$2')
    .toLowerCase()
    .replace(/[\s\u00A0]+/g, ' ')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
};

const normalizeSearchQueryText = (text: string): string => {
  return String(text || '')
    .toLowerCase()
    .replace(/[\s\u00A0]+/g, ' ')
    .trim();
};

const scorePageTextMatch = (pageNorm: string, normQuote: string, normTopic: string): number => {
  if (!pageNorm) return 0;
  if (normQuote.length >= 12 && pageNorm.includes(normQuote)) {
    return 1000;
  }

  let bestScore = 0;
  const quoteWords = normQuote.split(' ').filter((w) => w.length >= 3);
  if (quoteWords.length >= 3) {
    for (const winSize of [5, 4, 3]) {
      if (quoteWords.length >= winSize) {
        let hits = 0;
        const totalWindows = quoteWords.length - winSize + 1;
        for (let i = 0; i < totalWindows; i++) {
          const phrase = quoteWords.slice(i, i + winSize).join(' ');
          if (pageNorm.includes(phrase)) hits++;
        }
        if (hits > 0) {
          bestScore = Math.max(bestScore, 200 + (hits / totalWindows) * 300);
        }
      }
    }
    const wordHits = quoteWords.filter((w) => pageNorm.includes(w)).length;
    bestScore = Math.max(bestScore, (wordHits / quoteWords.length) * 100);
  }

  const topicWords = normTopic.split(' ').filter((w) => w.length >= 3);
  if (topicWords.length > 0) {
    if (normTopic.length >= 8 && pageNorm.includes(normTopic)) {
      bestScore = Math.max(bestScore, 150);
    } else {
      const topicHits = topicWords.filter((w) => pageNorm.includes(w)).length;
      bestScore = Math.max(bestScore, (topicHits / topicWords.length) * 80);
    }
  }

  return bestScore;
};

const resolveBestMatchingPage = async (
  doc: any,
  hintPage?: number,
  targetQuote?: string,
  targetTopic?: string
): Promise<number> => {
  const totalPages = Math.max(1, doc?.numPages || 1);
  const clampedHint = Math.min(Math.max(1, Math.round(hintPage || 1)), totalPages);
  const normQuote = normalizeForPdfMatch(targetQuote || '');
  const normTopic = normalizeForPdfMatch(targetTopic || '');

  if (!normQuote && !normTopic) {
    return clampedHint;
  }

  let bestPage = clampedHint;
  let bestScore = 0;

  try {
    const hintPdfPage = await doc.getPage(clampedHint);
    const hintContent = await hintPdfPage.getTextContent();
    const hintNorm = normalizeForPdfMatch(hintContent.items.map((it: any) => it.str || '').join(' '));
    bestScore = scorePageTextMatch(hintNorm, normQuote, normTopic);
    if (bestScore >= 1000) {
      return clampedHint;
    }

    for (let p = 1; p <= totalPages; p++) {
      if (p === clampedHint) continue;
      const pdfPage = await doc.getPage(p);
      const content = await pdfPage.getTextContent();
      const pageNorm = normalizeForPdfMatch(content.items.map((it: any) => it.str || '').join(' '));
      const score = scorePageTextMatch(pageNorm, normQuote, normTopic);
      if (score >= 1000) {
        return p;
      }
      if (score > bestScore + 15) {
        bestScore = score;
        bestPage = p;
      }
    }
  } catch {
    return clampedHint;
  }

  return bestScore >= 40 ? bestPage : clampedHint;
};

export const InteractivePdfViewer: React.FC<InteractivePdfViewerProps> = ({
  source,
  title = 'PDF Document',
  libraryId = 'sandbox-default',
  initialPage,
  targetQuote,
  targetTopic,
  onClose,
  onAnnotationChange
}) => {
  const { isCompact } = useViewport();

  // Document State
  const [pdfDoc, setPdfDoc] = useState<any>(null);
  const [numPages, setNumPages] = useState<number>(0);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [jumpPageInput, setJumpPageInput] = useState<string>('1');
  const fitScaleRef = useRef<number>(isCompact ? 0.65 : 1.2);
  const [scale, setScale] = useState<number>(() => (isCompact ? 0.65 : 1.2));
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Full-Document Acrobat-Style Search State
  const [isSearchOpen, setIsSearchOpen] = useState<boolean>(false);
  const [pdfSearchQuery, setPdfSearchQuery] = useState<string>('');
  const [searchMatches, setSearchMatches] = useState<PdfSearchMatch[]>([]);
  const [activeSearchIndex, setActiveSearchIndex] = useState<number>(-1);
  const [isSearchingDoc, setIsSearchingDoc] = useState<boolean>(false);
  const [searchHighlightState, setSearchHighlightState] = useState<{
    pageNumber: number;
    query: string;
    occurrences: SearchHighlightOccurrence[];
  }>({ pageNumber: 0, query: '', occurrences: [] });
  const [renderedPageInfo, setRenderedPageInfo] = useState<{
    pageNumber: number;
    scale: number;
    version: number;
  } | null>(null);
  const pageTextCacheRef = useRef<Map<number, string>>(new Map());
  const indexedPageCacheRef = useRef<Map<number, IndexedPdfPage>>(new Map());
  const searchInputRef = useRef<HTMLInputElement>(null);
  const lastScrolledSearchKeyRef = useRef<string>('');

  // Tool & Annotations State
  const [activeTool, setActiveTool] = useState<ToolMode>('select');
  const [activeColor, setActiveColor] = useState<string>('#FED400');
  const [activeStrokeWidth, setActiveStrokeWidth] = useState<number>(3);
  const [showStrokeMenu, setShowStrokeMenu] = useState<boolean>(false);
  const [showColorMenu, setShowColorMenu] = useState<boolean>(false);
  const [showSelectionColorMenu, setShowSelectionColorMenu] = useState<boolean>(false);
  const [strokeMenuPos, setStrokeMenuPos] = useState<{ top: string; left: string } | null>(null);
  const [colorMenuPos, setColorMenuPos] = useState<{ top: string; left: string } | null>(null);
  const [annotations, setAnnotations] = useState<PdfAnnotation[]>([]);
  const [selectedAnnotation, setSelectedAnnotation] = useState<PdfAnnotation | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(!isCompact);
  const [sidebarTab, setSidebarTab] = useState<'annotations' | 'ai'>('annotations');
  const [searchFilter, setSearchFilter] = useState<string>('');
  const [colorFilter, setColorFilter] = useState<string | null>(null);
  const [isDirty, setIsDirty] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState<boolean>(false);

  // Mind Map / External Deep-Link Reference Highlight State
  const [resolvedTargetPage, setResolvedTargetPage] = useState<number | null>(null);
  const [activeReferenceHighlight, setActiveReferenceHighlight] = useState<{
    pageNumber: number;
    label: string;
    quote: string;
    rects: NormalizedRect[];
  } | null>(null);
  const hasScrolledToRefHighlightRef = useRef<boolean>(false);
  const referenceBannerDismissedRef = useRef<boolean>(false);

  // Undo & Redo History State
  const [history, setHistory] = useState<PdfAnnotation[][]>([]);
  const [historyIndex, setHistoryIndex] = useState<number>(-1);

  // Floating Selection Toolbar State
  const [selectionBox, setSelectionBox] = useState<{
    visible: boolean;
    x: number;
    y: number;
    text: string;
    rects: NormalizedRect[];
  } | null>(null);

  // Area Box Drag/Resize State
  const [isDrawingArea, setIsDrawingArea] = useState<boolean>(false);
  const [areaStartPoint, setAreaStartPoint] = useState<{ x: number; y: number } | null>(null);
  const [currentAreaRect, setCurrentAreaRect] = useState<NormalizedRect | null>(null);
  const [activeResizeHandle, setActiveResizeHandle] = useState<{
    handle: ResizeHandle;
    initialRect: NormalizedRect;
    startX: number;
    startY: number;
  } | null>(null);
  const [activeDragBox, setActiveDragBox] = useState<{
    initialRect: NormalizedRect;
    startX: number;
    startY: number;
  } | null>(null);

  // Freehand Draw State
  const [isDrawingInk, setIsDrawingInk] = useState<boolean>(false);
  const [currentInkPoints, setCurrentInkPoints] = useState<NormalizedPoint[]>([]);

  // Export Menu State
  const [showExportMenu, setShowExportMenu] = useState<boolean>(false);
  const [exportMenuPos, setExportMenuPos] = useState<{ top: string; left: string } | null>(null);
  const [isExportingPdf, setIsExportingPdf] = useState<boolean>(false);

  // 2-Layer Hierarchical Modal States for Annotation Notes & Attachments
  const [overviewModalAnnotation, setOverviewModalAnnotation] = useState<PdfAnnotation | null>(null);
  const [showAddDropup, setShowAddDropup] = useState<boolean>(false);

  // Drag-Drop State
  const [draggedAnnotId, setDraggedAnnotId] = useState<string | null>(null);
  const [dragOverAnnotId, setDragOverAnnotId] = useState<string | null>(null);
  const [draggedAttId, setDraggedAttId] = useState<string | null>(null);
  const [dragOverAttId, setDragOverAttId] = useState<string | null>(null);

  // Modal Level 2 State
  const [level2Modal, setLevel2Modal] = useState<ModalLevel2State | null>(null);
  const [inputCommentText, setInputCommentText] = useState<string>('');
  const [inputAttachmentUrl, setInputAttachmentUrl] = useState<string>('');
  const [inputAttachmentTitle, setInputAttachmentTitle] = useState<string>('');

  // Ask AI Modal State
  const [aiModalVisible, setAiModalVisible] = useState<boolean>(false);
  const [aiModalText, setAiModalText] = useState<string>('');
  const [aiModalCanExplain, setAiModalCanExplain] = useState<boolean>(true);
  const [aiModalContextLabel, setAiModalContextLabel] = useState<string>('');
  const [aiModalAnnotationId, setAiModalAnnotationId] = useState<string | null>(null);
  const [aiModalPageNumber, setAiModalPageNumber] = useState<number>(1);
  const [aiModalRects, setAiModalRects] = useState<NormalizedRect[] | null>(null);
  const [aiModalCustomQuestion, setAiModalCustomQuestion] = useState<string>('');
  const [aiModalResponse, setAiModalResponse] = useState<string>('');
  const [aiModalLoading, setAiModalLoading] = useState<boolean>(false);
  const [aiModalCopied, setAiModalCopied] = useState<boolean>(false);

  // Sidebar AI Copilot Chat State (Starts as Unsaved Draft; syncs with Shared Consultation History)
  const createWelcomeChatMessage = useCallback(
    (): ChatMessage => ({
      id: 'welcome',
      sender: 'ai',
      text: 'Hello! I am Xeenaps AI Research Copilot for this document. Ask about key concepts, methodology, formulas, or request a summary of the current page and anything about this document.',
      timestamp: new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })
    }),
    []
  );
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>(() => [
    {
      id: 'welcome',
      sender: 'ai',
      text: 'Hello! I am Xeenaps AI Research Copilot for this document. Ask about key concepts, methodology, formulas, or request a summary of the current page and anything about this document.',
      timestamp: new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })
    }
  ]);
  const [chatInput, setChatInput] = useState<string>('');
  const [chatLoading, setChatLoading] = useState<boolean>(false);
  const [copilotActiveSession, setCopilotActiveSession] = useState<ConsultationSession | null>(null);
  const [copilotSavedCount, setCopilotSavedCount] = useState<number>(0);
  const [copilotSavedSessions, setCopilotSavedSessions] = useState<ConsultationSession[]>([]);
  const [copilotShowHistory, setCopilotShowHistory] = useState<boolean>(false);
  const [copilotSaving, setCopilotSaving] = useState<boolean>(false);
  const copilotAbortRef = useRef<AbortController | null>(null);

  const nonWelcomeCopilotMessages = useMemo(
    () => chatMessages.filter((m) => m.id !== 'welcome'),
    [chatMessages]
  );

  const isCopilotDirty = useMemo(() => {
    if (nonWelcomeCopilotMessages.length === 0) return false;
    if (!copilotActiveSession) return true;
    return nonWelcomeCopilotMessages.length !== copilotSavedCount;
  }, [nonWelcomeCopilotMessages.length, copilotActiveSession, copilotSavedCount]);

  useEffect(() => {
    let cancelled = false;
    if (!libraryId) return;
    if (isDemoLibraryId(libraryId)) {
      setCopilotSavedSessions(DEMO_CONSULTATION_SESSIONS);
      setChatMessages(
        DEMO_PDF_COPILOT_MESSAGES.map((m) => ({
          id: m.id,
          sender: m.sender,
          text: m.text,
          timestamp: '10:15 AM',
          pageNumber: m.pageNumber,
        }))
      );
      return;
    }
    fetchCollectionConsultationSessions(libraryId).then((res) => {
      if (!cancelled) {
        setCopilotSavedSessions(res.items);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [libraryId]);

  // Listen to Library Viewer tour step preparation
  useEffect(() => {
    if (!isDemoLibraryId(libraryId)) return;

    const handleViewerTourPrepare = (e: Event) => {
      const customEvent = e as CustomEvent<{ stepId?: string }>;
      const stepId = customEvent.detail?.stepId;
      if (!stepId || !stepId.startsWith('library-viewer-')) return;

      setShowStrokeMenu(false);
      setShowColorMenu(false);
      setShowExportMenu(false);

      if (stepId === 'library-viewer-notes-panel') {
        setSidebarTab('annotations');
        setSidebarOpen(true);
      } else if (stepId === 'library-viewer-copilot') {
        setSidebarTab('ai');
        setSidebarOpen(true);
      } else {
        setSidebarOpen(false);
      }
    };

    window.addEventListener('xeenaps-library-tour-prepare', handleViewerTourPrepare);
    return () => {
      window.removeEventListener('xeenaps-library-tour-prepare', handleViewerTourPrepare);
    };
  }, [libraryId]);

  useEffect(() => {
    return () => {
      copilotAbortRef.current?.abort();
    };
  }, []);

  // Refs
  const viewportScrollRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const textLayerRef = useRef<HTMLDivElement>(null);
  const renderTaskRef = useRef<any>(null);
  const renderSequenceRef = useRef<number>(0);
  const chatBottomRef = useRef<HTMLDivElement>(null);
  const contentEditableRef = useRef<HTMLDivElement>(null);
  const selectionPopoverRef = useRef<HTMLDivElement>(null);
  const selectionColorMenuRef = useRef<HTMLDivElement>(null);
  const strokeMenuRef = useRef<HTMLDivElement>(null);
  const strokeButtonRef = useRef<HTMLButtonElement>(null);
  const strokeMenuPortalRef = useRef<HTMLDivElement>(null);
  const colorMenuRef = useRef<HTMLDivElement>(null);
  const colorButtonRef = useRef<HTMLButtonElement>(null);
  const colorMenuPortalRef = useRef<HTMLDivElement>(null);
  const exportMenuRef = useRef<HTMLDivElement>(null);
  const exportButtonRef = useRef<HTMLButtonElement>(null);
  const exportMenuPortalRef = useRef<HTMLDivElement>(null);
  const addDropupRef = useRef<HTMLDivElement>(null);
  const aiQuestionTextareaRef = useRef<HTMLTextAreaElement>(null);
  const annotationsRef = useRef<PdfAnnotation[]>(annotations);
  const textSelectionStartedRef = useRef<boolean>(false);

  const handlePinchStart = useCallback(() => {
    setIsDrawingArea(false);
    setAreaStartPoint(null);
    setCurrentAreaRect(null);
    setIsDrawingInk(false);
    setCurrentInkPoints([]);
    setSelectionBox(null);
    setShowSelectionColorMenu(false);
    window.getSelection()?.removeAllRanges();
  }, []);

  const { isPinchingRef, justPinchedUntilRef } = usePinchZoom({
    viewportRef: viewportScrollRef,
    contentRef: containerRef,
    currentScale: scale,
    minScale: 0.4,
    maxScale: 2.5,
    onCommitScale: setScale,
    onPinchStart: handlePinchStart,
    enabled: !loading,
  });

  useEffect(() => {
    annotationsRef.current = annotations;
  }, [annotations]);

  // Auto-resize Custom Question textarea vertically using rem units
  useEffect(() => {
    const el = aiQuestionTextareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    const baseFont =
      typeof window !== 'undefined'
        ? parseFloat(getComputedStyle(document.documentElement).fontSize) || 16
        : 16;
    const minHeight = 3.25 * baseFont;
    const maxHeight = 10 * baseFont;
    const clampedHeight = Math.min(maxHeight, Math.max(minHeight, el.scrollHeight));
    el.style.height = `${clampedHeight / baseFont}rem`;
  }, [aiModalCustomQuestion, aiModalVisible]);

  // Initialize and synchronize ContentEditable WYSIWYG editor
  useEffect(() => {
    if (level2Modal && level2Modal.itemType === 'comment' && level2Modal.mode !== 'view') {
      const timer = setTimeout(() => {
        if (contentEditableRef.current) {
          let initial = inputCommentText || '';
          if (!initial.includes('<')) {
            initial = initial
              .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
              .replace(/\*(.*?)\*/g, '<em>$1</em>')
              .replace(/\n/g, '<br>');
          }
          contentEditableRef.current.innerHTML = initial;
        }
      }, 50);
      return () => clearTimeout(timer);
    }
  }, [level2Modal?.itemType, level2Modal?.mode]);

  // Sync Dirty Flag (Annotations OR Unsaved Copilot Draft) with Global Navigation & Browser Reload Guards
  const isAnyDirty = isDirty || isCopilotDirty;

  useEffect(() => {
    (window as any).xeenapsIsDirty = isAnyDirty;

    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!isAnyDirty) return;
      e.preventDefault();
      e.returnValue = '';
    };

    if (isAnyDirty) {
      window.addEventListener('beforeunload', handleBeforeUnload);
    }

    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      (window as any).xeenapsIsDirty = false;
    };
  }, [isAnyDirty]);

  // Light Dismiss: Close Popovers & Dropdowns on Outside Click
  useEffect(() => {
    const handleGlobalPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;

      if (
        showStrokeMenu &&
        strokeMenuRef.current &&
        !strokeMenuRef.current.contains(target) &&
        (!strokeMenuPortalRef.current || !strokeMenuPortalRef.current.contains(target))
      ) {
        setShowStrokeMenu(false);
      }
      if (
        showColorMenu &&
        colorMenuRef.current &&
        !colorMenuRef.current.contains(target) &&
        (!colorMenuPortalRef.current || !colorMenuPortalRef.current.contains(target))
      ) {
        setShowColorMenu(false);
      }
      if (
        showExportMenu &&
        exportMenuRef.current &&
        !exportMenuRef.current.contains(target) &&
        (!exportMenuPortalRef.current || !exportMenuPortalRef.current.contains(target))
      ) {
        setShowExportMenu(false);
      }
      if (
        showSelectionColorMenu &&
        selectionColorMenuRef.current &&
        !selectionColorMenuRef.current.contains(target)
      ) {
        setShowSelectionColorMenu(false);
      }
      if (showAddDropup && addDropupRef.current && !addDropupRef.current.contains(target)) {
        setShowAddDropup(false);
      }
      if (selectionBox?.visible && selectionPopoverRef.current && !selectionPopoverRef.current.contains(target)) {
        setSelectionBox(null);
        setShowSelectionColorMenu(false);
      }
    };

    document.addEventListener('pointerdown', handleGlobalPointerDown);
    return () => document.removeEventListener('pointerdown', handleGlobalPointerDown);
  }, [showStrokeMenu, showColorMenu, showExportMenu, showSelectionColorMenu, showAddDropup, selectionBox?.visible]);

  const handleExecFormat = (command: string, value: string = '') => {
    if (contentEditableRef.current) {
      contentEditableRef.current.focus();
      document.execCommand(command, false, value);
      setInputCommentText(contentEditableRef.current.innerHTML);
    }
  };

  // Push new state to undo/redo history
  const commitAnnotationsChange = useCallback(
    (newAnnotations: PdfAnnotation[]) => {
      setHistory((prev) => {
        const nextHistory = prev.slice(0, historyIndex + 1);
        nextHistory.push(newAnnotations);
        if (nextHistory.length > 50) nextHistory.shift();
        return nextHistory;
      });
      setHistoryIndex((prev) => Math.min(prev + 1, 49));
      setAnnotations(newAnnotations);
      setIsDirty(true);
      if (onAnnotationChange) onAnnotationChange(newAnnotations);
    },
    [historyIndex, onAnnotationChange]
  );

  // Undo Handler
  const handleUndo = useCallback(() => {
    if (historyIndex > 0) {
      const targetIndex = historyIndex - 1;
      const target = history[targetIndex];
      setHistoryIndex(targetIndex);
      setAnnotations(target);
      setIsDirty(true);
      if (onAnnotationChange) onAnnotationChange(target);
      if (selectedAnnotation && !target.some((a) => a.id === selectedAnnotation.id)) {
        setSelectedAnnotation(null);
      }
      if (overviewModalAnnotation && !target.some((a) => a.id === overviewModalAnnotation.id)) {
        setOverviewModalAnnotation(null);
        setLevel2Modal(null);
      }
    }
  }, [historyIndex, history, selectedAnnotation, overviewModalAnnotation, onAnnotationChange]);

  // Redo Handler
  const handleRedo = useCallback(() => {
    if (historyIndex < history.length - 1) {
      const targetIndex = historyIndex + 1;
      const target = history[targetIndex];
      setHistoryIndex(targetIndex);
      setAnnotations(target);
      setIsDirty(true);
      if (onAnnotationChange) onAnnotationChange(target);
    }
  }, [historyIndex, history, onAnnotationChange]);

  // Explicit Save Handler
  const handleSaveAll = useCallback(async () => {
    if (isSaving) return;
    if (isDemoLibraryId(libraryId)) {
      setIsDirty(false);
      showXeenapsToast('info', 'Demo preview: Annotations are simulated locally during the tour.');
      return;
    }
    setIsSaving(true);
    try {
      const result = await syncAnnotationsBatchWithDetails(annotations, libraryId);
      setAnnotations(result.annotations);
      if (onAnnotationChange) onAnnotationChange(result.annotations);

      if (result.success) {
        setIsDirty(false);
        showXeenapsToast('success', 'All notes and annotations saved.');
      } else if (result.schemaOutOfSync) {
        setIsDirty(false);
        showXeenapsToast(
          'warning',
          'Saved locally. Run Sync Database Schema in Setting > Database Sync to create/update database tables.'
        );
      } else {
        setIsDirty(false);
        showXeenapsToast('warning', 'Saved locally; database sync deferred.');
      }
    } catch {
      showXeenapsToast('error', 'Failed to sync changes to server.');
    } finally {
      setIsSaving(false);
    }
  }, [annotations, libraryId, isSaving, onAnnotationChange]);

  // Shared AI Copilot Session Save Handler
  const handleCopilotSaveSession = useCallback(async (): Promise<boolean> => {
    if (isDemoLibraryId(libraryId)) {
      showXeenapsToast('info', 'Demo preview: Copilot transcript previewed in tour sandbox.');
      return true;
    }
    const cleanMessages: ConsultationMessage[] = chatMessages
      .filter((m) => m.id !== 'welcome')
      .map((m) => ({
        id: m.id,
        sender: m.sender,
        text: m.text,
        timestamp: m.timestamp,
        pageNumber: m.pageNumber,
      }));

    if (cleanMessages.length === 0 || copilotSaving) return false;
    setCopilotSaving(true);
    try {
      const { session, savedToDb } = await saveConsultationSession({
        libraryId,
        messages: cleanMessages,
        sourceContext: copilotActiveSession?.sourceContext || 'pdf_copilot',
        existingSession: copilotActiveSession,
      });

      setCopilotActiveSession(session);
      setCopilotSavedCount(cleanMessages.length);
      setCopilotSavedSessions((prev) => {
        const exists = prev.some((s) => s.id === session.id);
        return exists ? prev.map((s) => (s.id === session.id ? session : s)) : [session, ...prev];
      });
      showXeenapsToast(
        savedToDb ? 'success' : 'warning',
        savedToDb
          ? 'AI Copilot session saved to Consultation history.'
          : 'Saved locally; run Database Sync in Settings to sync table.'
      );
      return true;
    } catch {
      showXeenapsToast('error', 'Failed to save AI Copilot session.');
      return false;
    } finally {
      setCopilotSaving(false);
    }
  }, [chatMessages, copilotSaving, libraryId, copilotActiveSession]);

  // Safe Close with Unsaved Annotations / Copilot Draft Confirmation
  const handleSafeClose = useCallback(async () => {
    if (isDemoLibraryId(libraryId)) {
      setIsDirty(false);
      if (onClose) onClose();
      return;
    }
    if (!isDirty && !isCopilotDirty) {
      if (onClose) onClose();
      return;
    }

    const warningMessage =
      isDirty && isCopilotDirty
        ? 'You have unsaved PDF annotations and an unsaved AI Copilot chat session. Save both or discard before closing?'
        : isCopilotDirty
        ? 'You have an unsaved AI Copilot chat session. Save to Consultation history or discard before closing?'
        : 'You have unsaved notes or annotations. Would you like to save before closing?';

    const res = await Swal.fire({
      ...XEENAPS_SWAL_CONFIG,
      title: 'Unsaved Changes',
      text: warningMessage,
      icon: 'warning',
      showCancelButton: true,
      showDenyButton: true,
      confirmButtonText: 'Save & Close',
      denyButtonText: 'Discard',
      cancelButtonText: 'Cancel'
    });

    if (res.isConfirmed) {
      if (isDirty) await handleSaveAll();
      if (isCopilotDirty) await handleCopilotSaveSession();
      if (onClose) onClose();
    } else if (res.isDenied) {
      setIsDirty(false);
      copilotAbortRef.current?.abort();
      if (onClose) onClose();
    }
  }, [isDirty, isCopilotDirty, onClose, handleSaveAll, handleCopilotSaveSession]);

  // Jump to specific page
  const handleJumpToPage = useCallback(
    (targetPage: number) => {
      if (targetPage >= 1 && targetPage <= numPages) {
        lastScrolledSearchKeyRef.current = '';
        setCurrentPage(targetPage);
        setJumpPageInput(String(targetPage));
        setSelectionBox(null);
        setShowSelectionColorMenu(false);
        setShowStrokeMenu(false);
        setShowColorMenu(false);
        setSelectedAnnotation(null);
      }
    },
    [numPages]
  );

  // Full-Document PDF Search Execution
  const executePdfSearch = useCallback(
    async (rawQuery: string) => {
      const needle = normalizeSearchQueryText(rawQuery);
      if (!needle || !pdfDoc) {
        lastScrolledSearchKeyRef.current = '';
        setSearchMatches([]);
        setActiveSearchIndex(-1);
        setSearchHighlightState({ pageNumber: 0, query: '', occurrences: [] });
        return;
      }

      setIsSearchingDoc(true);
      try {
        const total = Math.max(1, pdfDoc.numPages || numPages || 1);
        const matches: PdfSearchMatch[] = [];

        for (let p = 1; p <= total; p++) {
          let pageText = pageTextCacheRef.current.get(p);
          if (pageText === undefined) {
            const pdfPage = await pdfDoc.getPage(p);
            const content = await pdfPage.getTextContent();
            pageText = normalizeSearchQueryText(content.items.map((it: any) => it.str || '').join(' '));
            pageTextCacheRef.current.set(p, pageText);
          }

          let searchPos = 0;
          let countOnPage = 0;
          while (searchPos <= pageText.length - needle.length) {
            const foundIdx = pageText.indexOf(needle, searchPos);
            if (foundIdx === -1) break;
            matches.push({ pageNumber: p, matchIndexOnPage: countOnPage });
            countOnPage++;
            searchPos = foundIdx + Math.max(1, needle.length);
          }
        }

        lastScrolledSearchKeyRef.current = '';
        setSearchMatches(matches);

        if (matches.length > 0) {
          let targetIdx = matches.findIndex((m) => m.pageNumber >= currentPage);
          if (targetIdx === -1) targetIdx = 0;
          setActiveSearchIndex(targetIdx);
          const match = matches[targetIdx];
          if (match.pageNumber !== currentPage) {
            handleJumpToPage(match.pageNumber);
          }
        } else {
          setActiveSearchIndex(-1);
        }
      } catch (err) {
        console.warn('[PDF Search] Error scanning document:', err);
      } finally {
        setIsSearchingDoc(false);
      }
    },
    [pdfDoc, numPages, currentPage, handleJumpToPage]
  );

  const handleNavigateSearchMatch = useCallback(
    (direction: 'next' | 'prev') => {
      if (searchMatches.length === 0) return;
      const nextIdx =
        direction === 'next'
          ? (activeSearchIndex + 1) % searchMatches.length
          : (activeSearchIndex - 1 + searchMatches.length) % searchMatches.length;
      lastScrolledSearchKeyRef.current = '';
      setActiveSearchIndex(nextIdx);
      const target = searchMatches[nextIdx];
      if (target && target.pageNumber !== currentPage) {
        handleJumpToPage(target.pageNumber);
      }
    },
    [searchMatches, activeSearchIndex, currentPage, handleJumpToPage]
  );

  // Debounced live search when query changes
  useEffect(() => {
    if (!isSearchOpen) return;
    const needle = normalizeSearchQueryText(pdfSearchQuery);
    if (!needle) {
      lastScrolledSearchKeyRef.current = '';
      setSearchMatches([]);
      setActiveSearchIndex(-1);
      setSearchHighlightState({ pageNumber: 0, query: '', occurrences: [] });
      return;
    }
    const timer = setTimeout(() => {
      executePdfSearch(pdfSearchQuery);
    }, 220);
    return () => clearTimeout(timer);
  }, [pdfSearchQuery, isSearchOpen]);

  // Global Keyboard Shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const targetEl = e.target as HTMLElement | null;
      const isEditable =
        targetEl instanceof HTMLInputElement ||
        targetEl instanceof HTMLTextAreaElement ||
        targetEl instanceof HTMLSelectElement ||
        Boolean(targetEl?.isContentEditable);

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setIsSearchOpen(true);
        setTimeout(() => searchInputRef.current?.focus(), 40);
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleSaveAll();
        return;
      }

      if (e.key === 'Escape') {
        if (level2Modal) {
          setLevel2Modal(null);
          return;
        }
        if (aiModalVisible) {
          setAiModalVisible(false);
          return;
        }
        if (showAddDropup) {
          setShowAddDropup(false);
          return;
        }
        if (overviewModalAnnotation) {
          setOverviewModalAnnotation(null);
          return;
        }
        if (showStrokeMenu || showColorMenu || showExportMenu) {
          setShowStrokeMenu(false);
          setShowColorMenu(false);
          setShowExportMenu(false);
          return;
        }
        if (showSelectionColorMenu) {
          setShowSelectionColorMenu(false);
          return;
        }
        if (selectionBox?.visible) {
          window.getSelection()?.removeAllRanges();
          setSelectionBox(null);
          return;
        }
        if (isSearchOpen) {
          setIsSearchOpen(false);
          setSearchMatches([]);
          setActiveSearchIndex(-1);
          setSearchHighlightState({ pageNumber: 0, query: '', occurrences: [] });
          return;
        }
        handleSafeClose();
        return;
      }

      if (isEditable) return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) {
          handleRedo();
        } else {
          handleUndo();
        }
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
        return;
      }

      const hasBlockingModal =
        Boolean(level2Modal) ||
        aiModalVisible ||
        Boolean(overviewModalAnnotation) ||
        copilotShowHistory ||
        Boolean(document.querySelector('.swal2-container'));

      if (!hasBlockingModal && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (e.key === 'ArrowRight') {
          e.preventDefault();
          if (!loading && currentPage < numPages) {
            handleJumpToPage(currentPage + 1);
            viewportScrollRef.current?.scrollTo({ top: 0, behavior: 'auto' });
          }
          return;
        }
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          if (!loading && currentPage > 1) {
            handleJumpToPage(currentPage - 1);
            viewportScrollRef.current?.scrollTo({ top: 0, behavior: 'auto' });
          }
          return;
        }
        if (e.key === 'ArrowDown' && viewportScrollRef.current) {
          e.preventDefault();
          viewportScrollRef.current.scrollBy({
            top: 110,
            behavior: e.repeat ? 'auto' : 'smooth',
          });
          return;
        }
        if (e.key === 'ArrowUp' && viewportScrollRef.current) {
          e.preventDefault();
          viewportScrollRef.current.scrollBy({
            top: -110,
            behavior: e.repeat ? 'auto' : 'smooth',
          });
          return;
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    handleUndo,
    handleRedo,
    handleSaveAll,
    handleSafeClose,
    handleJumpToPage,
    currentPage,
    numPages,
    loading,
    level2Modal,
    aiModalVisible,
    showAddDropup,
    overviewModalAnnotation,
    copilotShowHistory,
    showStrokeMenu,
    showColorMenu,
    showExportMenu,
    selectionBox?.visible,
    isSearchOpen
  ]);

  // Smart mobile gating: lock pointer precision tools on compact touch viewports
  useEffect(() => {
    if (isCompact) {
      setActiveTool('select');
      setShowStrokeMenu(false);
      setShowColorMenu(false);
      setShowExportMenu(false);
      setScale((prev) => (prev > 1.0 ? fitScaleRef.current || 0.7 : prev));
    }
  }, [isCompact]);

  // Load annotations on mount or libraryId change
  useEffect(() => {
    let isMounted = true;
    if (isDemoLibraryId(libraryId)) {
      setAnnotations(DEMO_PDF_ANNOTATIONS);
      setHistory([DEMO_PDF_ANNOTATIONS]);
      setHistoryIndex(0);
      if (onAnnotationChange) onAnnotationChange(DEMO_PDF_ANNOTATIONS);
      setIsDirty(false);
      return;
    }
    const loadAnnotations = async () => {
      try {
        const data = await fetchAnnotationsForLibrary(libraryId);
        if (isMounted) {
          setAnnotations(data);
          setHistory([data]);
          setHistoryIndex(0);
          if (onAnnotationChange) onAnnotationChange(data);
          setIsDirty(false);
        }
      } catch (err) {
        console.warn('Failed to load annotations:', err);
      }
    };
    loadAnnotations();
    return () => {
      isMounted = false;
    };
  }, [libraryId]);

  // Load PDF Document (only when `source` changes; never re-download on deep-link page/quote updates)
  useEffect(() => {
    let isMounted = true;
    hasScrolledToRefHighlightRef.current = false;
    referenceBannerDismissedRef.current = false;
    setActiveReferenceHighlight(null);
    setResolvedTargetPage(null);
    setPdfDoc(null);
    pageTextCacheRef.current.clear();
    indexedPageCacheRef.current.clear();

    const finalizeLoadedDoc = async (doc: any) => {
      if (!isMounted) return;
      if (isCompact) {
        try {
          const firstPage = await doc.getPage(1);
          const baseViewport = firstPage.getViewport({ scale: 1 });
          const availWidth = Math.max(260, (viewportScrollRef.current?.clientWidth || window.innerWidth) - 24);
          const computedFit = Math.max(0.45, Math.min(1.0, +(availWidth / baseViewport.width).toFixed(2)));
          fitScaleRef.current = computedFit;
          setScale(computedFit);
        } catch {
          fitScaleRef.current = 0.65;
          setScale(0.65);
        }
      } else {
        fitScaleRef.current = 1.2;
      }
      if (!isMounted) return;
      setPdfDoc(doc);
      setNumPages(doc.numPages);
      setLoading(false);

      // Gentle background indexing for instant cross-page AI context & BM25 retrieval
      void ensureAllPagesIndexed(doc, indexedPageCacheRef.current, () => !isMounted);
    };

    const loadDocument = async () => {
      setLoading(true);
      setErrorMessage(null);

      try {
        let loadingTask: any = null;

        if (source instanceof File) {
          const arrayBuffer = await source.arrayBuffer();
          loadingTask = pdfjsLib.getDocument({ data: arrayBuffer });
        } else if (source instanceof ArrayBuffer) {
          loadingTask = pdfjsLib.getDocument({ data: source.slice(0) });
        } else if (typeof source === 'string') {
          try {
            loadingTask = pdfjsLib.getDocument({
              url: source,
              withCredentials: false
            });
            const doc = await loadingTask.promise;
            await finalizeLoadedDoc(doc);
            return;
          } catch (urlErr) {
            console.warn('[PDF Viewer] Direct URL streaming failed, trying ArrayBuffer fetch:', urlErr);
            const res = await fetch(source);
            if (!res.ok) throw new Error(`HTTP ${res.status}: Failed to load PDF file`);
            const buffer = await res.arrayBuffer();
            loadingTask = pdfjsLib.getDocument({ data: buffer });
          }
        }

        if (loadingTask) {
          const doc = await loadingTask.promise;
          await finalizeLoadedDoc(doc);
        }
      } catch (err: any) {
        console.error('[PDF Viewer] Failed to load PDF:', err);
        if (isMounted) {
          setErrorMessage(err?.message || 'Failed to load PDF document. Please verify the file or URL.');
          setLoading(false);
        }
      }
    };

    loadDocument();
    return () => {
      isMounted = false;
    };
  }, [source]);

  // Resolve exact deep-link target page & reset highlight scroll state without reloading the PDF
  useEffect(() => {
    if (!pdfDoc) return;
    let cancelled = false;
    hasScrolledToRefHighlightRef.current = false;
    referenceBannerDismissedRef.current = false;
    setActiveReferenceHighlight(null);

    const resolveTarget = async () => {
      const targetStartPage =
        initialPage || targetQuote || targetTopic
          ? await resolveBestMatchingPage(pdfDoc, initialPage, targetQuote, targetTopic)
          : 1;

      if (cancelled) return;
      setResolvedTargetPage(targetStartPage);
      setCurrentPage(targetStartPage);
      setJumpPageInput(String(targetStartPage));
    };

    void resolveTarget();
    return () => {
      cancelled = true;
    };
  }, [pdfDoc, initialPage, targetQuote, targetTopic]);

  // Deterministic Viewport Centering onto Highlighted Rects
  const scrollViewportToRects = useCallback(
    (rects: NormalizedRect[], behavior: ScrollBehavior = 'smooth'): boolean => {
      const scrollEl = viewportScrollRef.current;
      const containerEl = containerRef.current;
      if (!scrollEl || !containerEl || !rects || rects.length === 0) return false;

      const scrollRect = scrollEl.getBoundingClientRect();
      const containerRect = containerEl.getBoundingClientRect();
      if (containerRect.width <= 0 || containerRect.height <= 0 || scrollRect.width <= 0 || scrollRect.height <= 0) {
        return false;
      }

      const minX = Math.min(...rects.map((r) => r.x));
      const maxX = Math.max(...rects.map((r) => r.x + r.width));
      const minY = Math.min(...rects.map((r) => r.y));
      const maxY = Math.max(...rects.map((r) => r.y + r.height));

      const centerXRatio = (minX + maxX) / 2;
      const centerYRatio = (minY + maxY) / 2;

      const containerLeftInScroll = containerRect.left - scrollRect.left + scrollEl.scrollLeft;
      const containerTopInScroll = containerRect.top - scrollRect.top + scrollEl.scrollTop;

      const targetCenterX = containerLeftInScroll + centerXRatio * containerRect.width;
      const targetCenterY = containerTopInScroll + centerYRatio * containerRect.height;

      const maxScrollLeft = Math.max(0, scrollEl.scrollWidth - scrollEl.clientWidth);
      const maxScrollTop = Math.max(0, scrollEl.scrollHeight - scrollEl.clientHeight);

      const nextLeft = Math.min(maxScrollLeft, Math.max(0, targetCenterX - scrollEl.clientWidth / 2));
      const nextTop = Math.min(maxScrollTop, Math.max(0, targetCenterY - scrollEl.clientHeight / 2));

      scrollEl.scrollTo({
        left: nextLeft,
        top: nextTop,
        behavior
      });
      return true;
    },
    []
  );

  // Render Current Page Canvas, Official TextLayer, and Reference Highlight
  const renderCurrentPage = useCallback(async () => {
    if (!pdfDoc || !canvasRef.current || !textLayerRef.current) return;

    if (renderTaskRef.current) {
      renderTaskRef.current.cancel();
    }

    const renderSeq = ++renderSequenceRef.current;
    try {
      const page = await pdfDoc.getPage(currentPage);
      if (renderSeq !== renderSequenceRef.current) return;
      const viewport = page.getViewport({ scale });
      const canvas = canvasRef.current;
      const context = canvas.getContext('2d');
      if (!context) return;

      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.floor(viewport.width * dpr);
      canvas.height = Math.floor(viewport.height * dpr);
      canvas.style.width = `${viewport.width}px`;
      canvas.style.height = `${viewport.height}px`;

      context.save();
      context.scale(dpr, dpr);

      renderTaskRef.current = page.render({ canvasContext: context, viewport });
      await renderTaskRef.current.promise;
      context.restore();
      if (renderSeq !== renderSequenceRef.current) return;

      const textLayerDiv = textLayerRef.current;
      textLayerDiv.innerHTML = '';
      textLayerDiv.style.width = `${viewport.width}px`;
      textLayerDiv.style.height = `${viewport.height}px`;
      textLayerDiv.style.setProperty('--total-scale-factor', String(viewport.scale));

      const textContent = await page.getTextContent();
      if (renderSeq !== renderSequenceRef.current) return;
      if (!pageTextCacheRef.current.has(currentPage)) {
        pageTextCacheRef.current.set(
          currentPage,
          normalizeSearchQueryText(textContent.items.map((it: any) => it.str || '').join(' '))
        );
      }

      const TextLayerClass = (pdfjsLib as any).TextLayer;
      if (TextLayerClass) {
        const textLayer = new TextLayerClass({
          textContentSource: textContent,
          container: textLayerDiv,
          viewport
        });
        await textLayer.render();
      }

      // Wait one animation frame so canvas + textLayer layout dimensions settle cleanly
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      if (renderSeq !== renderSequenceRef.current) return;

      // Highlight referenced citation quote/topic on target page
      const expectedTargetPage = resolvedTargetPage || initialPage;
      if (
        !referenceBannerDismissedRef.current &&
        expectedTargetPage &&
        currentPage === expectedTargetPage &&
        (targetQuote || targetTopic) &&
        containerRef.current
      ) {
        const spans = Array.from(textLayerDiv.querySelectorAll('span')) as HTMLElement[];
        const spanMeta: Array<{ el: HTMLElement; norm: string; start: number; end: number }> = [];
        let joinedNorm = '';
        let prevEndedWithHyphen = false;

        for (const el of spans) {
          const rawStr = el.textContent || '';
          const norm = normalizeForPdfMatch(rawStr);
          if (!norm) continue;
          const trimmedRaw = rawStr.trim();
          const startsLower = /^[a-z]/.test(trimmedRaw);
          if (joinedNorm.length > 0 && !(prevEndedWithHyphen && startsLower)) {
            joinedNorm += ' ';
          }
          const actualStart = joinedNorm.length;
          joinedNorm += norm;
          spanMeta.push({ el, norm, start: actualStart, end: joinedNorm.length });
          prevEndedWithHyphen = /\p{L}-$/u.test(trimmedRaw);
        }

        const normQuote = normalizeForPdfMatch(targetQuote || '');
        const normTopic = normalizeForPdfMatch(targetTopic || '');
        let matchedSpans: HTMLElement[] = [];

        const findSpanIndexesForSubstring = (needle: string): number[] => {
          if (!needle || needle.length < 4) return [];
          const idx = joinedNorm.indexOf(needle);
          if (idx === -1) return [];
          const endIdx = idx + needle.length;
          const idxs: number[] = [];
          for (let i = 0; i < spanMeta.length; i++) {
            if (spanMeta[i].end > idx && spanMeta[i].start < endIdx) {
              idxs.push(i);
            }
          }
          return idxs;
        };

        const findSpansForSubstring = (needle: string): HTMLElement[] =>
          findSpanIndexesForSubstring(needle).map((i) => spanMeta[i].el);

        if (normQuote) {
          matchedSpans = findSpansForSubstring(normQuote);

          // Start/end anchor recovery for long verbatim passages with minor line-wrap variance
          if (matchedSpans.length === 0) {
            const qWords = normQuote.split(' ').filter((w) => w.length >= 2);
            if (qWords.length >= 6) {
              const anchorSize = Math.min(5, Math.floor(qWords.length / 2));
              const headAnchor = qWords.slice(0, anchorSize).join(' ');
              const tailAnchor = qWords.slice(qWords.length - anchorSize).join(' ');
              const headIdxs = findSpanIndexesForSubstring(headAnchor);
              const tailIdxs = findSpanIndexesForSubstring(tailAnchor);
              if (headIdxs.length > 0 && tailIdxs.length > 0) {
                const startSpanIdx = headIdxs[0];
                const endSpanIdx = tailIdxs[tailIdxs.length - 1];
                if (endSpanIdx >= startSpanIdx && endSpanIdx - startSpanIdx <= 120) {
                  matchedSpans = spanMeta
                    .slice(startSpanIdx, endSpanIdx + 1)
                    .map((s) => s.el);
                }
              }
            }
          }

          if (matchedSpans.length === 0) {
            const qWords = normQuote.split(' ').filter((w) => w.length >= 3);
            for (const winLen of [6, 5, 4, 3, 2]) {
              if (qWords.length >= winLen && matchedSpans.length === 0) {
                for (let i = 0; i <= qWords.length - winLen; i++) {
                  const sub = qWords.slice(i, i + winLen).join(' ');
                  const found = findSpansForSubstring(sub);
                  if (found.length > 0) {
                    matchedSpans = found;
                    break;
                  }
                }
              }
            }
          }
        }

        if (matchedSpans.length === 0 && normTopic) {
          matchedSpans = findSpansForSubstring(normTopic);
          if (matchedSpans.length === 0) {
            const tWords = normTopic.split(' ').filter((w) => w.length >= 4);
            if (tWords.length > 0) {
              matchedSpans = spanMeta
                .filter((s) => tWords.some((w) => s.norm.includes(w)))
                .slice(0, 6)
                .map((s) => s.el);
            }
          }
        }

        const containerRect = containerRef.current.getBoundingClientRect();
        const rects: NormalizedRect[] = matchedSpans
          .map((el) => el.getBoundingClientRect())
          .filter((r) => r.width > 1 && r.height > 1 && containerRect.width > 0 && containerRect.height > 0)
          .map((r) => ({
            x: Math.max(0, (r.left - containerRect.left) / containerRect.width),
            y: Math.max(0, (r.top - containerRect.top) / containerRect.height),
            width: Math.min(1, r.width / containerRect.width),
            height: Math.min(1, r.height / containerRect.height)
          }));

        setActiveReferenceHighlight({
          pageNumber: currentPage,
          label: targetTopic || 'Referenced Passage',
          quote: targetQuote || targetTopic || '',
          rects
        });
      }

      setRenderedPageInfo((prev) => ({
        pageNumber: currentPage,
        scale,
        version: (prev?.version || 0) + 1
      }));
    } catch (err: any) {
      if (err?.name !== 'RenderingCancelledException') {
        console.error('[PDF Viewer] Page render error:', err);
      }
    }
  }, [pdfDoc, currentPage, scale, resolvedTargetPage, initialPage, targetQuote, targetTopic]);

  useEffect(() => {
    renderCurrentPage();
  }, [renderCurrentPage]);

  // Automatically center viewport on Mind Map referenced passage as soon as page & rects settle
  useEffect(() => {
    if (
      loading ||
      !activeReferenceHighlight ||
      activeReferenceHighlight.rects.length === 0 ||
      !renderedPageInfo ||
      renderedPageInfo.pageNumber !== activeReferenceHighlight.pageNumber ||
      currentPage !== activeReferenceHighlight.pageNumber ||
      hasScrolledToRefHighlightRef.current
    ) {
      return;
    }

    let raf1 = 0;
    let raf2 = 0;
    raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        if (scrollViewportToRects(activeReferenceHighlight.rects, 'auto')) {
          hasScrolledToRefHighlightRef.current = true;
        }
      });
    });

    return () => {
      if (raf1) cancelAnimationFrame(raf1);
      if (raf2) cancelAnimationFrame(raf2);
    };
  }, [loading, activeReferenceHighlight, renderedPageInfo, currentPage, scrollViewportToRects]);

  // Extract Search Highlights cleanly from currently rendered TextLayer (decoupled from canvas re-render)
  useEffect(() => {
    const textLayerDiv = textLayerRef.current;
    const containerEl = containerRef.current;
    const needle = normalizeSearchQueryText(pdfSearchQuery);

    if (!isSearchOpen || !needle || !textLayerDiv || !containerEl) {
      setSearchHighlightState({ pageNumber: 0, query: '', occurrences: [] });
      return;
    }

    if (!renderedPageInfo || renderedPageInfo.pageNumber !== currentPage) {
      return;
    }

    const spans = Array.from(textLayerDiv.querySelectorAll('span')) as HTMLElement[];
    const spanMeta: Array<{ el: HTMLElement; start: number; end: number }> = [];
    let joined = '';

    for (const el of spans) {
      const clean = normalizeSearchQueryText(el.textContent || '');
      if (!clean) continue;
      if (joined.length > 0) joined += ' ';
      const start = joined.length;
      joined += clean;
      spanMeta.push({ el, start, end: joined.length });
    }

    const containerRect = containerEl.getBoundingClientRect();
    if (containerRect.width <= 0 || containerRect.height <= 0) {
      setSearchHighlightState({ pageNumber: currentPage, query: needle, occurrences: [] });
      return;
    }

    const occurrences: SearchHighlightOccurrence[] = [];
    let pos = 0;
    let occIdx = 0;

    while (pos <= joined.length - needle.length) {
      const foundIdx = joined.indexOf(needle, pos);
      if (foundIdx === -1) break;
      const endIdx = foundIdx + needle.length;
      const matchedEls = spanMeta
        .filter((s) => s.end > foundIdx && s.start < endIdx)
        .map((s) => s.el);

      const rects: NormalizedRect[] = matchedEls
        .map((el) => el.getBoundingClientRect())
        .filter((r) => r.width > 1 && r.height > 1)
        .map((r) => ({
          x: Math.max(0, (r.left - containerRect.left) / containerRect.width),
          y: Math.max(0, (r.top - containerRect.top) / containerRect.height),
          width: Math.min(1, r.width / containerRect.width),
          height: Math.min(1, r.height / containerRect.height)
        }));

      occurrences.push({ occurrenceIndex: occIdx, rects });
      occIdx++;
      pos = foundIdx + Math.max(1, needle.length);
    }

    setSearchHighlightState({ pageNumber: currentPage, query: needle, occurrences });
  }, [renderedPageInfo, currentPage, isSearchOpen, pdfSearchQuery]);

  // Deterministically scroll viewport to active search match on current page (including Prev/Next navigation)
  useEffect(() => {
    const activeMatch = activeSearchIndex >= 0 ? searchMatches[activeSearchIndex] : null;
    const needle = normalizeSearchQueryText(pdfSearchQuery);
    if (
      !isSearchOpen ||
      !needle ||
      !activeMatch ||
      activeMatch.pageNumber !== currentPage ||
      searchHighlightState.pageNumber !== currentPage ||
      searchHighlightState.query !== needle ||
      searchHighlightState.occurrences.length === 0
    ) {
      return;
    }

    const targetOcc =
      searchHighlightState.occurrences[activeMatch.matchIndexOnPage] ||
      searchHighlightState.occurrences[
        Math.min(activeMatch.matchIndexOnPage, searchHighlightState.occurrences.length - 1)
      ];
    if (!targetOcc || targetOcc.rects.length === 0) return;

    const scrollKey = `${currentPage}_${activeSearchIndex}_${activeMatch.matchIndexOnPage}_${needle}`;
    if (lastScrolledSearchKeyRef.current === scrollKey) return;

    let raf1 = 0;
    let raf2 = 0;
    raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        if (scrollViewportToRects(targetOcc.rects, 'smooth')) {
          lastScrolledSearchKeyRef.current = scrollKey;
        }
      });
    });

    return () => {
      if (raf1) cancelAnimationFrame(raf1);
      if (raf2) cancelAnimationFrame(raf2);
    };
  }, [isSearchOpen, pdfSearchQuery, activeSearchIndex, searchMatches, currentPage, searchHighlightState, scrollViewportToRects]);

  // Convert client mouse/touch event to normalized (0..1) page coordinates
  const getNormalizedPointFromEvent = (e: React.PointerEvent | MouseEvent | TouchEvent): { x: number; y: number } => {
    const container = containerRef.current;
    if (!container) return { x: 0, y: 0 };
    const rect = container.getBoundingClientRect();

    let clientX = 0;
    let clientY = 0;

    if ('clientX' in e) {
      clientX = e.clientX;
      clientY = e.clientY;
    } else if ('touches' in e && (e as any).touches.length > 0) {
      clientX = (e as any).touches[0].clientX;
      clientY = (e as any).touches[0].clientY;
    }

    const x = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
    return { x, y };
  };

  // Text Selection Event with Smart Word-Boundary Snapping
  const handleMouseUpTextSelection = useCallback((e?: React.MouseEvent | MouseEvent) => {
    if (isPinchingRef.current || Date.now() < justPinchedUntilRef.current) return;
    if (activeTool !== 'select') return;
    if (e?.target && selectionPopoverRef.current && selectionPopoverRef.current.contains(e.target as Node)) {
      return;
    }

    const selection = window.getSelection();
    if (!selection || selection.isCollapsed || selection.rangeCount === 0) {
      setSelectionBox(null);
      return;
    }

    const range = selection.getRangeAt(0);
    const container = containerRef.current;
    if (!container || !container.contains(range.commonAncestorContainer)) {
      setSelectionBox(null);
      return;
    }

    try {
      if (range.endContainer.nodeType === Node.TEXT_NODE) {
        const text = range.endContainer.textContent || '';
        let end = range.endOffset;
        while (end < text.length && /[a-zA-Z0-9\-]/.test(text[end])) {
          end++;
        }
        if (end > range.endOffset) {
          range.setEnd(range.endContainer, end);
        }
      }
      if (range.startContainer.nodeType === Node.TEXT_NODE) {
        const text = range.startContainer.textContent || '';
        let start = range.startOffset;
        while (start > 0 && /[a-zA-Z0-9\-]/.test(text[start - 1])) {
          start--;
        }
        if (start < range.startOffset && (range.startContainer !== range.endContainer || start <= range.endOffset)) {
          range.setStart(range.startContainer, start);
        }
      }
    } catch (snapErr) {
      console.warn('[PDF Viewer] Selection snap error:', snapErr);
    }

    const selectedText = selection.toString().trim();
    if (!selectedText) {
      setSelectionBox(null);
      return;
    }

    const containerRect = container.getBoundingClientRect();
    if (containerRect.width <= 0 || containerRect.height <= 0) return;

    const rawClientRects = Array.from(range.getClientRects()).filter(
      (r) => r.width >= 1 && r.height >= 1 && r.height < containerRect.height * 0.35
    );
    const boundingRect = range.getBoundingClientRect();
    const clientRects =
      rawClientRects.length > 0
        ? rawClientRects
        : boundingRect.width >= 1 && boundingRect.height >= 1
        ? [boundingRect]
        : [];
    if (clientRects.length === 0) return;

    const rawNormalizedRects: NormalizedRect[] = clientRects.map((r) => ({
      x: Math.max(0, (r.left - containerRect.left) / containerRect.width),
      y: Math.max(0, (r.top - containerRect.top) / containerRect.height),
      width: Math.min(1, r.width / containerRect.width),
      height: Math.min(1, r.height / containerRect.height)
    }));
    const normalizedRects = mergeHighlightRects(rawNormalizedRects);

    const firstRect = clientRects[0];
    const lastRect = clientRects[clientRects.length - 1];
    const rawCenterX = firstRect.left - containerRect.left + firstRect.width / 2;
    const halfW = Math.min(120, containerRect.width / 2);
    const clampedX = Math.max(halfW, Math.min(containerRect.width - halfW, rawCenterX));
    const topSpace = firstRect.top - containerRect.top;
    const posY =
      topSpace >= 58
        ? topSpace - 52
        : Math.min(Math.max(10, lastRect.bottom - containerRect.top + 8), Math.max(10, containerRect.height - 52));

    setShowSelectionColorMenu(false);
    setSelectionBox({
      visible: true,
      x: clampedX,
      y: posY,
      text: selectedText,
      rects: normalizedRects
    });
  }, [activeTool]);

  useEffect(() => {
    const handleWindowMouseUp = (e: MouseEvent) => {
      if (!textSelectionStartedRef.current) return;
      textSelectionStartedRef.current = false;
      handleMouseUpTextSelection(e);
    };
    window.addEventListener('mouseup', handleWindowMouseUp);
    return () => window.removeEventListener('mouseup', handleWindowMouseUp);
  }, [handleMouseUpTextSelection]);

  // Add Text Annotation
  const handleCreateTextAnnotation = (
    type: AnnotationType = 'highlight',
    color: string = activeColor,
    commentText: string = '',
    attachmentsList: AnnotationAttachment[] = []
  ): PdfAnnotation | null => {
    if (!selectionBox) return null;

    const resolvedColor = resolveHighlightColor(color || activeColor);
    const newAnnotation: PdfAnnotation = {
      id: createSafeUuid(),
      libraryId,
      pageNumber: currentPage,
      type,
      color: resolvedColor,
      rects: selectionBox.rects,
      selectedText: selectionBox.text,
      comment: commentText,
      attachments: attachmentsList,
      tags: [],
      createdAt: new Date().toISOString()
    };

    const updated = [...annotationsRef.current, newAnnotation];
    commitAnnotationsChange(updated);

    window.getSelection()?.removeAllRanges();
    setSelectionBox(null);
    return newAnnotation;
  };

  // Pointer Down
  const handlePointerDown = (e: React.PointerEvent) => {
    if (e.pointerType === 'touch' && isPinchingRef.current) return;
    if (activeTool === 'area') {
      const pt = getNormalizedPointFromEvent(e);
      setIsDrawingArea(true);
      setAreaStartPoint(pt);
      setCurrentAreaRect({ x: pt.x, y: pt.y, width: 0.005, height: 0.005 });
      setSelectedAnnotation(null);
    } else if (activeTool === 'draw') {
      const pt = getNormalizedPointFromEvent(e);
      setIsDrawingInk(true);
      setCurrentInkPoints([pt]);
      setSelectedAnnotation(null);
    }
  };

  // Pointer Move
  const handlePointerMove = (e: React.PointerEvent) => {
    if (e.pointerType === 'touch' && isPinchingRef.current) return;
    if (activeTool === 'area' && isDrawingArea && areaStartPoint) {
      const pt = getNormalizedPointFromEvent(e);
      const x = Math.min(areaStartPoint.x, pt.x);
      const y = Math.min(areaStartPoint.y, pt.y);
      const width = Math.max(0.01, Math.abs(pt.x - areaStartPoint.x));
      const height = Math.max(0.01, Math.abs(pt.y - areaStartPoint.y));
      setCurrentAreaRect({ x, y, width, height });
    } else if (activeTool === 'draw' && isDrawingInk) {
      const pt = getNormalizedPointFromEvent(e);
      setCurrentInkPoints((prev) => [...prev, pt]);
    } else if (activeResizeHandle && selectedAnnotation && selectedAnnotation.rects[0]) {
      const pt = getNormalizedPointFromEvent(e);
      const { handle, initialRect, startX, startY } = activeResizeHandle;
      const dx = pt.x - startX;
      const dy = pt.y - startY;

      let newX = initialRect.x;
      let newY = initialRect.y;
      let newW = initialRect.width;
      let newH = initialRect.height;

      if (handle.includes('w')) {
        const potentialW = initialRect.width - dx;
        if (potentialW > 0.02) {
          newX = initialRect.x + dx;
          newW = potentialW;
        }
      }
      if (handle.includes('e')) {
        newW = Math.max(0.02, initialRect.width + dx);
      }
      if (handle.includes('n')) {
        const potentialH = initialRect.height - dy;
        if (potentialH > 0.02) {
          newY = initialRect.y + dy;
          newH = potentialH;
        }
      }
      if (handle.includes('s')) {
        newH = Math.max(0.02, initialRect.height + dy);
      }

      const updatedRect: NormalizedRect = {
        x: Math.max(0, Math.min(0.98, newX)),
        y: Math.max(0, Math.min(0.98, newY)),
        width: Math.min(1 - newX, newW),
        height: Math.min(1 - newY, newH)
      };

      const updated = annotations.map((a) =>
        a.id === selectedAnnotation.id ? { ...a, rects: [updatedRect] } : a
      );
      setAnnotations(updated);
      setSelectedAnnotation((prev) => (prev ? { ...prev, rects: [updatedRect] } : null));
      setIsDirty(true);
    } else if (activeDragBox && selectedAnnotation && selectedAnnotation.rects[0]) {
      const pt = getNormalizedPointFromEvent(e);
      const { initialRect, startX, startY } = activeDragBox;
      const dx = pt.x - startX;
      const dy = pt.y - startY;

      const newX = Math.max(0, Math.min(1 - initialRect.width, initialRect.x + dx));
      const newY = Math.max(0, Math.min(1 - initialRect.height, initialRect.y + dy));

      const updatedRect: NormalizedRect = {
        ...initialRect,
        x: newX,
        y: newY
      };

      const updated = annotations.map((a) =>
        a.id === selectedAnnotation.id ? { ...a, rects: [updatedRect] } : a
      );
      setAnnotations(updated);
      setSelectedAnnotation((prev) => (prev ? { ...prev, rects: [updatedRect] } : null));
      setIsDirty(true);
    }
  };

  // Pointer Up
  const handlePointerUp = () => {
    if (activeTool === 'area' && isDrawingArea && currentAreaRect) {
      setIsDrawingArea(false);
      setAreaStartPoint(null);

      if (currentAreaRect.width > 0.02 && currentAreaRect.height > 0.02) {
        const newAnnotation: PdfAnnotation = {
          id: createSafeUuid(),
          libraryId,
          pageNumber: currentPage,
          type: 'area',
          color: activeColor,
          rects: [currentAreaRect],
          comment: '',
          attachments: [],
          createdAt: new Date().toISOString()
        };

        const updated = [...annotations, newAnnotation];
        commitAnnotationsChange(updated);
        setSelectedAnnotation(newAnnotation);
      }
      setCurrentAreaRect(null);
    } else if (activeTool === 'draw' && isDrawingInk) {
      setIsDrawingInk(false);
      if (currentInkPoints.length > 1) {
        const newAnnotation: PdfAnnotation = {
          id: createSafeUuid(),
          libraryId,
          pageNumber: currentPage,
          type: 'draw',
          color: activeColor,
          rects: [],
          points: currentInkPoints,
          strokeWidth: activeStrokeWidth,
          createdAt: new Date().toISOString()
        };

        const updated = [...annotations, newAnnotation];
        commitAnnotationsChange(updated);
        setSelectedAnnotation(newAnnotation);
      }
      setCurrentInkPoints([]);
    }

    if (activeResizeHandle || activeDragBox) {
      setActiveResizeHandle(null);
      setActiveDragBox(null);
      commitAnnotationsChange(annotationsRef.current);
    }
  };

  // Snapshot Area Box to Clipboard
  const handleSnapshotArea = async (annot: PdfAnnotation) => {
    const canvas = canvasRef.current;
    if (!canvas || !annot.rects[0]) return;

    try {
      const rect = annot.rects[0];
      const sx = rect.x * canvas.width;
      const sy = rect.y * canvas.height;
      const sw = rect.width * canvas.width;
      const sh = rect.height * canvas.height;

      const tempCanvas = document.createElement('canvas');
      tempCanvas.width = sw;
      tempCanvas.height = sh;
      const ctx = tempCanvas.getContext('2d');
      if (!ctx) return;

      ctx.drawImage(canvas, sx, sy, sw, sh, 0, 0, sw, sh);

      tempCanvas.toBlob(async (blob) => {
        if (!blob) return;
        try {
          // @ts-ignore
          await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
          showXeenapsToast('success', 'Area snapshot copied to clipboard.');
        } catch {
          const url = URL.createObjectURL(blob);
          const link = document.createElement('a');
          link.href = url;
          link.download = `snapshot_page_${annot.pageNumber}.png`;
          link.click();
          URL.revokeObjectURL(url);
          showXeenapsToast('info', 'Area snapshot downloaded as PNG.');
        }
      }, 'image/png');
    } catch (err) {
      console.error('Failed to snapshot area:', err);
    }
  };

  // Delete Entire Annotation
  const handleDeleteAnnotation = (id: string) => {
    const updated = annotations.filter((a) => a.id !== id);
    commitAnnotationsChange(updated);
    if (selectedAnnotation?.id === id) {
      setSelectedAnnotation(null);
    }
    if (overviewModalAnnotation?.id === id) {
      setOverviewModalAnnotation(null);
      setLevel2Modal(null);
    }
  };

  // Explicit Go To navigation to annotation position in PDF
  const handleGoToAnnotation = (annot: PdfAnnotation) => {
    if (annot.pageNumber !== currentPage) {
      handleJumpToPage(annot.pageNumber);
    }
    setSelectedAnnotation(annot);

    setTimeout(() => {
      if (containerRef.current) {
        let targetRatioY = 0;
        let targetRatioX = 0;

        if (annot.rects && annot.rects.length > 0) {
          targetRatioY = annot.rects[0].y;
          targetRatioX = annot.rects[0].x;
        } else if (annot.points && annot.points.length > 0) {
          targetRatioY = annot.points[0].y;
          targetRatioX = annot.points[0].x;
        }

        const container = containerRef.current;
        const parent = container.parentElement;
        if (parent) {
          const targetY = targetRatioY * container.offsetHeight;
          const targetX = targetRatioX * container.offsetWidth;
          parent.scrollTo({
            top: Math.max(0, targetY - parent.clientHeight / 3),
            left: Math.max(0, targetX - parent.clientWidth / 3),
            behavior: 'smooth'
          });
        }
      }
    }, 100);
  };

  // Drag and Drop for Annotations List (Sidebar)
  const handleDragStartAnnot = (e: React.DragEvent, id: string) => {
    setDraggedAnnotId(id);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', id);
  };

  const handleDragOverAnnot = (e: React.DragEvent, id: string) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (dragOverAnnotId !== id) {
      setDragOverAnnotId(id);
    }
  };

  const handleDropAnnot = (e: React.DragEvent, targetId: string) => {
    e.preventDefault();
    if (!draggedAnnotId || draggedAnnotId === targetId) {
      setDraggedAnnotId(null);
      setDragOverAnnotId(null);
      return;
    }

    const currentList = [...annotations];
    const sourceIndex = currentList.findIndex((a) => a.id === draggedAnnotId);
    const targetIndex = currentList.findIndex((a) => a.id === targetId);

    if (sourceIndex !== -1 && targetIndex !== -1) {
      const [movedItem] = currentList.splice(sourceIndex, 1);
      currentList.splice(targetIndex, 0, movedItem);
      commitAnnotationsChange(currentList);
    }

    setDraggedAnnotId(null);
    setDragOverAnnotId(null);
  };

  const handleDragEndAnnot = () => {
    setDraggedAnnotId(null);
    setDragOverAnnotId(null);
  };

  // Drag and Drop for Attachments in Modal Level 1
  const handleDragStartAtt = (e: React.DragEvent, id: string) => {
    setDraggedAttId(id);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', id);
  };

  const handleDragOverAtt = (e: React.DragEvent, id: string) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (dragOverAttId !== id) {
      setDragOverAttId(id);
    }
  };

  const handleDropAtt = (e: React.DragEvent, targetId: string) => {
    e.preventDefault();
    if (!overviewModalAnnotation || !overviewModalAnnotation.attachments || !draggedAttId || draggedAttId === targetId) {
      setDraggedAttId(null);
      setDragOverAttId(null);
      return;
    }

    const attList = [...overviewModalAnnotation.attachments];
    const sourceIndex = attList.findIndex((a) => a.id === draggedAttId);
    const targetIndex = attList.findIndex((a) => a.id === targetId);

    if (sourceIndex !== -1 && targetIndex !== -1) {
      const [movedItem] = attList.splice(sourceIndex, 1);
      attList.splice(targetIndex, 0, movedItem);

      const updatedAnnot = { ...overviewModalAnnotation, attachments: attList };
      const updatedAnnotations = annotations.map((a) => (a.id === updatedAnnot.id ? updatedAnnot : a));
      commitAnnotationsChange(updatedAnnotations);
      setOverviewModalAnnotation(updatedAnnot);
    }

    setDraggedAttId(null);
    setDragOverAttId(null);
  };

  const handleDragEndAtt = () => {
    setDraggedAttId(null);
    setDragOverAttId(null);
  };

  // Open Overview Modal (Level 1)
  const handleOpenOverviewModal = (annot: PdfAnnotation) => {
    setOverviewModalAnnotation(annot);
    setShowAddDropup(false);
    setLevel2Modal(null);
    if (annot.pageNumber !== currentPage) {
      handleJumpToPage(annot.pageNumber);
    }
  };

  // Modal Level 2 Operations
  const handleOpenLevel2Add = (itemType: 'comment' | 'link' | 'image' | 'video') => {
    setShowAddDropup(false);
    setInputCommentText('');
    setInputAttachmentUrl('');
    setInputAttachmentTitle('');
    setLevel2Modal({ mode: 'add', itemType });
  };

  const handleOpenLevel2ViewOrEdit = (itemType: 'comment' | 'link' | 'image' | 'video', attachmentId?: string) => {
    if (itemType === 'comment') {
      if (attachmentId && overviewModalAnnotation?.attachments) {
        const att = overviewModalAnnotation.attachments.find((a) => a.id === attachmentId);
        if (att) {
          setInputCommentText(att.content || '');
          setInputAttachmentTitle(att.title || '');
          setInputAttachmentUrl('');
          setLevel2Modal({ mode: 'view', itemType, attachmentId });
          return;
        }
      }
      setInputCommentText(overviewModalAnnotation?.comment || '');
      setInputAttachmentTitle('');
      setInputAttachmentUrl('');
      setLevel2Modal({ mode: 'view', itemType });
    } else if (attachmentId && overviewModalAnnotation?.attachments) {
      const att = overviewModalAnnotation.attachments.find((a) => a.id === attachmentId);
      if (att) {
        setInputAttachmentUrl(att.url || '');
        setInputAttachmentTitle(att.title || '');
        setLevel2Modal({ mode: 'view', itemType, attachmentId });
      }
    }
  };

  const handleSaveLevel2 = () => {
    if (!overviewModalAnnotation || !level2Modal) return;

    const updatedAnnot: PdfAnnotation = { ...overviewModalAnnotation };
    const currentAttachments = [...(updatedAnnot.attachments || [])];

    if (level2Modal.itemType === 'comment') {
      const finalHtml = contentEditableRef.current ? contentEditableRef.current.innerHTML : inputCommentText;
      if (!finalHtml.trim() || finalHtml.trim() === '<br>') return;

      if (level2Modal.mode === 'add') {
        const legacyComment = (updatedAnnot.comment || '').trim();
        if (
          legacyComment &&
          !currentAttachments.some((a) => a.type === 'comment' && (a.content || '').trim() === legacyComment)
        ) {
          currentAttachments.push({
            id: `att_legacy_${Date.now()}_${Math.random().toString(36).substring(2, 5)}`,
            type: 'comment',
            content: legacyComment
          });
        }
        updatedAnnot.comment = '';

        const newAtt: AnnotationAttachment = {
          id: `att_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
          type: 'comment',
          content: finalHtml.trim(),
          title: inputAttachmentTitle.trim() || undefined
        };
        currentAttachments.push(newAtt);
      } else if (level2Modal.attachmentId) {
        const idx = currentAttachments.findIndex((a) => a.id === level2Modal.attachmentId);
        if (idx !== -1) {
          currentAttachments[idx] = {
            ...currentAttachments[idx],
            content: finalHtml.trim(),
            title: inputAttachmentTitle.trim() || undefined
          };
        }
      } else {
        updatedAnnot.comment = finalHtml.trim();
      }
      updatedAnnot.attachments = currentAttachments;
    } else if (['link', 'image', 'video'].includes(level2Modal.itemType)) {
      if (!inputAttachmentUrl.trim()) return;

      if (level2Modal.mode === 'add') {
        const newAtt: AnnotationAttachment = {
          id: `att_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
          type: level2Modal.itemType as 'link' | 'image' | 'video',
          url: inputAttachmentUrl.trim(),
          title: inputAttachmentTitle.trim() || undefined
        };
        currentAttachments.push(newAtt);
      } else if (level2Modal.attachmentId) {
        const idx = currentAttachments.findIndex((a) => a.id === level2Modal.attachmentId);
        if (idx !== -1) {
          currentAttachments[idx] = {
            ...currentAttachments[idx],
            url: inputAttachmentUrl.trim(),
            title: inputAttachmentTitle.trim() || undefined
          };
        }
      }
      updatedAnnot.attachments = currentAttachments;
    }

    updatedAnnot.color = resolveHighlightColor(updatedAnnot.color || activeColor);

    const updatedList = annotationsRef.current.map((a) => (a.id === updatedAnnot.id ? updatedAnnot : a));
    commitAnnotationsChange(updatedList);
    setOverviewModalAnnotation(updatedAnnot);
    setLevel2Modal(null);
  };

  const handleDeleteSubItem = () => {
    if (!overviewModalAnnotation || !level2Modal) return;

    const updatedAnnot: PdfAnnotation = { ...overviewModalAnnotation };

    if (level2Modal.attachmentId && updatedAnnot.attachments) {
      updatedAnnot.attachments = updatedAnnot.attachments.filter((a) => a.id !== level2Modal.attachmentId);
    } else if (level2Modal.itemType === 'comment') {
      updatedAnnot.comment = '';
    }

    const updatedList = annotations.map((a) => (a.id === updatedAnnot.id ? updatedAnnot : a));
    commitAnnotationsChange(updatedList);
    setOverviewModalAnnotation(updatedAnnot);
    setLevel2Modal(null);
  };

  // Execute Ask AI (Hybrid 3-Tier Context: Static Preamble + Cross-Page ±2,500 Window / BM25 Retrieval)
  const handleExecuteAskAi = async (mode: 'explain' | 'custom') => {
    setAiModalLoading(true);
    setAiModalResponse('');
    setAiModalCopied(false);

    try {
      const targetPage = aiModalPageNumber || overviewModalAnnotation?.pageNumber || currentPage;
      let response = '';

      if (mode === 'explain' && aiModalCanExplain && aiModalText.trim()) {
        const ctx = await extractCrossPageSurroundingWindow(
          pdfDoc,
          indexedPageCacheRef.current,
          targetPage,
          aiModalText,
          title
        );
        response = await explainHighlightedConcept(aiModalText, ctx.surroundingContext, {
          preamble: ctx.preamble,
          docTitle: title,
        });
      } else if (mode === 'custom' && aiModalCustomQuestion.trim()) {
        const question = aiModalCustomQuestion.trim();
        if (aiModalText.trim()) {
          const ctx = await extractCrossPageSurroundingWindow(
            pdfDoc,
            indexedPageCacheRef.current,
            targetPage,
            aiModalText,
            title
          );
          response = await askCustomQueryOnHighlight(
            question,
            aiModalText,
            ctx.surroundingContext,
            title,
            { preamble: ctx.preamble }
          );
        } else {
          const hybrid = await buildCopilotHybridContext(
            pdfDoc,
            indexedPageCacheRef.current,
            targetPage,
            question,
            title
          );
          response = await askPdfDocumentAi(question, hybrid.documentContext, title, {
            preamble: hybrid.preamble,
          });
        }
      }

      setAiModalResponse(response);
    } catch (err: any) {
      setAiModalResponse(formatUserSafeAiError(err, 'Unable to process AI request right now. Please try again.'));
    } finally {
      setAiModalLoading(false);
    }
  };

  // Pin AI response cleanly onto the active highlight/annotation note without creating misplaced overlay boxes
  const handlePinAiResponseAsNote = () => {
    if (!aiModalResponse) return;

    const targetAnnotId = aiModalAnnotationId || overviewModalAnnotation?.id || null;
    const existingAnnot = targetAnnotId
      ? annotationsRef.current.find((a) => a.id === targetAnnotId)
      : undefined;

    if (existingAnnot) {
      const newAttachment: AnnotationAttachment = {
        id: createSafeUuid(),
        type: 'comment',
        content: aiModalResponse,
        title: aiModalCustomQuestion.trim()
          ? `AI Note: ${aiModalCustomQuestion.trim().slice(0, 48)}`
          : 'AI Explanation',
      };

      const updatedAnnot: PdfAnnotation = {
        ...existingAnnot,
        color: resolveHighlightColor(existingAnnot.color || activeColor),
        attachments: [...(existingAnnot.attachments || []), newAttachment],
      };

      const updatedList = annotationsRef.current.map((a) =>
        a.id === existingAnnot.id ? updatedAnnot : a
      );
      commitAnnotationsChange(updatedList);
      setSelectedAnnotation(updatedAnnot);
      if (overviewModalAnnotation?.id === existingAnnot.id) {
        setOverviewModalAnnotation(updatedAnnot);
      }

      setAiModalVisible(false);
      window.getSelection()?.removeAllRanges();
      setSelectionBox(null);
      showXeenapsToast('success', 'AI explanation saved to highlight note.');
      return;
    }

    const capturedRects =
      aiModalRects && aiModalRects.length > 0
        ? aiModalRects
        : selectionBox?.rects && selectionBox.rects.length > 0
        ? selectionBox.rects
        : [{ x: 0.89, y: 0.04, width: 0.045, height: 0.028 }];

    const hasPassageRects =
      (aiModalRects && aiModalRects.length > 0) ||
      Boolean(selectionBox?.rects && selectionBox.rects.length > 0);

    const newAnnotation: PdfAnnotation = {
      id: createSafeUuid(),
      libraryId,
      pageNumber: aiModalPageNumber || currentPage,
      type: hasPassageRects ? 'highlight' : 'note',
      color: resolveHighlightColor(activeColor),
      rects: capturedRects,
      selectedText: aiModalCanExplain && aiModalText ? aiModalText : '',
      comment: aiModalResponse,
      attachments: [],
      tags: [],
      createdAt: new Date().toISOString(),
    };

    const updated = [...annotationsRef.current, newAnnotation];
    commitAnnotationsChange(updated);
    setSelectedAnnotation(newAnnotation);

    setAiModalVisible(false);
    window.getSelection()?.removeAllRanges();
    setSelectionBox(null);
    showXeenapsToast('success', 'Explanation pinned as note.');
  };

  const confirmCopilotUnsavedBeforeSwitch = useCallback(async (): Promise<boolean> => {
    if (chatLoading) {
      copilotAbortRef.current?.abort();
      setChatLoading(false);
    }
    if (!isCopilotDirty) return true;

    const decision = await promptUnsavedConsultationAction(
      'You have an unsaved AI Copilot chat draft or new turns. Save to Consultation history or discard?'
    );
    if (decision === 'cancel') return false;
    if (decision === 'save') {
      return await handleCopilotSaveSession();
    }
    return true;
  }, [chatLoading, isCopilotDirty, handleCopilotSaveSession]);

  const handleCopilotNewChat = async () => {
    if (nonWelcomeCopilotMessages.length === 0 && !copilotActiveSession) {
      setCopilotShowHistory(false);
      return;
    }
    const ok = await confirmCopilotUnsavedBeforeSwitch();
    if (!ok) return;
    setCopilotActiveSession(null);
    setCopilotSavedCount(0);
    setChatMessages([createWelcomeChatMessage()]);
    setCopilotShowHistory(false);
  };

  const handleCopilotDiscardDraft = async () => {
    if (!isCopilotDirty) return;
    if (copilotActiveSession) {
      const restored = await loadConsultationSessionTranscript(copilotActiveSession);
      setChatMessages(restored.length > 0 ? restored : [createWelcomeChatMessage()]);
      setCopilotSavedCount(restored.length);
      showXeenapsToast('info', 'Unsaved AI Copilot turns discarded.');
    } else {
      setChatMessages([createWelcomeChatMessage()]);
      setCopilotSavedCount(0);
      showXeenapsToast('info', 'AI Copilot draft discarded.');
    }
  };

  const handleCopilotLoadSession = async (session: ConsultationSession) => {
    if (copilotActiveSession?.id === session.id && !isCopilotDirty) {
      setCopilotShowHistory(false);
      return;
    }
    const ok = await confirmCopilotUnsavedBeforeSwitch();
    if (!ok) return;
    const loaded = await loadConsultationSessionTranscript(session);
    setCopilotActiveSession(session);
    setCopilotSavedCount(loaded.length);
    setChatMessages(loaded.length > 0 ? loaded : [createWelcomeChatMessage()]);
    setCopilotShowHistory(false);
  };

  const handleCopilotDeleteSession = async (session: ConsultationSession) => {
    const confirmed = await showXeenapsDeleteConfirm(1);
    if (!confirmed) return;
    const ok = await deleteConsultationSession(session);
    if (ok) {
      setCopilotSavedSessions((prev) => prev.filter((s) => s.id !== session.id));
      if (copilotActiveSession?.id === session.id) {
        setCopilotActiveSession(null);
        setCopilotSavedCount(0);
        setChatMessages([createWelcomeChatMessage()]);
      }
      showXeenapsToast('success', 'Consultation session deleted.');
    }
  };

  // Send message in Sidebar AI Copilot Chat (Streaming + Hybrid 3-Tier Context + Sliding Conversation History)
  const handleSendChatMessage = async () => {
    if (!chatInput.trim() || chatLoading) return;

    const promptText = chatInput.trim();
    const priorHistory = chatMessages
      .filter((m) => m.id !== 'welcome')
      .map((m) => ({ sender: m.sender, text: m.text }));

    const nowTime = new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
    const userMsg: ChatMessage = {
      id: `msg_${Date.now()}`,
      sender: 'user',
      text: promptText,
      timestamp: nowTime,
      pageNumber: currentPage
    };
    const aiMsgId = `ai_${Date.now() + 1}`;
    const aiPlaceholder: ChatMessage = {
      id: aiMsgId,
      sender: 'ai',
      text: '',
      timestamp: nowTime,
      pageNumber: currentPage
    };

    setChatMessages((prev) => [...prev, userMsg, aiPlaceholder]);
    setChatInput('');
    setChatLoading(true);

    const controller = new AbortController();
    copilotAbortRef.current = controller;

    try {
      const hybrid = await buildCopilotHybridContext(
        pdfDoc,
        indexedPageCacheRef.current,
        currentPage,
        promptText,
        title,
        priorHistory
      );

      const finalReply = await streamPdfCopilotReply({
        title,
        preamble: hybrid.preamble,
        documentContext: hybrid.documentContext,
        conversationHistory: hybrid.conversationHistory,
        question: promptText,
        signal: controller.signal,
        onChunk: (_delta, accumulated) => {
          setChatMessages((prev) =>
            prev.map((m) => (m.id === aiMsgId ? { ...m, text: accumulated } : m))
          );
        }
      });

      setChatMessages((prev) =>
        prev.map((m) =>
          m.id === aiMsgId
            ? {
                ...m,
                text: finalReply || 'Unable to generate a response for this page.',
                timestamp: new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })
              }
            : m
        )
      );
      setTimeout(() => chatBottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 100);
    } catch (err: any) {
      if (err?.name === 'AbortError' || controller.signal.aborted) {
        setChatMessages((prev) =>
          prev.map((m) =>
            m.id === aiMsgId
              ? {
                  ...m,
                  text: m.text ? `${m.text}\n\n*(Generation stopped)*` : '*(Generation stopped)*'
                }
              : m
          )
        );
      } else {
        const errText = formatUserSafeAiError(err, 'Unable to reach AI Copilot right now. Please try again.');
        setChatMessages((prev) =>
          prev.map((m) => (m.id === aiMsgId ? { ...m, text: errText } : m))
        );
      }
    } finally {
      setChatLoading(false);
      copilotAbortRef.current = null;
    }
  };

  // Current page annotations
  const currentPageAnnotations = annotations.filter((a) => a.pageNumber === currentPage);

  // Filtered sidebar annotations
  const filteredAnnotations = annotations.filter((a) => {
    if (colorFilter && a.color !== colorFilter) return false;
    if (searchFilter.trim()) {
      const q = searchFilter.toLowerCase();
      const matchText = (a.selectedText || '').toLowerCase().includes(q);
      const commentItems = getAnnotationCommentItems(a);
      const matchComment = commentItems.some((c) => c.content.toLowerCase().includes(q) || (c.title || '').toLowerCase().includes(q));
      if (!matchText && !matchComment) return false;
    }
    return true;
  });

  // Export Handlers (Markdown, Original PDF, Annotated PDF)
  const handleExportMarkdown = () => {
    setShowExportMenu(false);
    if (annotations.length === 0) {
      showXeenapsToast('info', 'No annotations available to export.');
      return;
    }
    exportAnnotationsMarkdownFile(annotations, title);
    showXeenapsToast('success', 'Markdown notes exported.');
  };

  const handleDownloadOriginalPdf = async () => {
    setShowExportMenu(false);
    if (isExportingPdf) return;
    setIsExportingPdf(true);
    try {
      await downloadOriginalPdfFile(source, title);
      showXeenapsToast('success', 'Original PDF downloaded.');
    } catch (err: any) {
      console.error('Failed to download original PDF:', err);
      showXeenapsToast('error', 'Failed to download original PDF.');
    } finally {
      setIsExportingPdf(false);
    }
  };

  const handleDownloadAnnotatedPdf = async () => {
    setShowExportMenu(false);
    if (annotations.length === 0 || isExportingPdf) return;
    setIsExportingPdf(true);
    try {
      await downloadAnnotatedPdfFile(source, annotations, title);
      showXeenapsToast('success', 'Annotated PDF downloaded.');
    } catch (err: any) {
      console.error('Failed to export annotated PDF:', err);
      showXeenapsToast('error', 'Failed to build annotated PDF.');
    } finally {
      setIsExportingPdf(false);
    }
  };

  const pxToRem = (pxVal: number) => {
    const base =
      typeof window !== 'undefined'
        ? parseFloat(getComputedStyle(document.documentElement).fontSize) || 16
        : 16;
    return `${pxVal / base}rem`;
  };

  const selectTool = (tool: ToolMode) => {
    setActiveTool(tool);
    setSelectedAnnotation(null);
    setSelectionBox(null);
    setShowSelectionColorMenu(false);
    window.getSelection()?.removeAllRanges();
    setShowColorMenu(false);
    setShowExportMenu(false);
    if (tool === 'draw') {
      const nextOpen = activeTool === 'draw' ? !showStrokeMenu : true;
      if (nextOpen && strokeButtonRef.current) {
        const rect = strokeButtonRef.current.getBoundingClientRect();
        setStrokeMenuPos({
          top: pxToRem(rect.bottom + 6),
          left: pxToRem(Math.max(8, Math.min(window.innerWidth - 184, rect.left)))
        });
      }
      setShowStrokeMenu(nextOpen);
    } else {
      setShowStrokeMenu(false);
    }
  };

  const toggleColorDropdown = () => {
    const nextOpen = !showColorMenu;
    if (nextOpen && colorButtonRef.current) {
      const rect = colorButtonRef.current.getBoundingClientRect();
      setColorMenuPos({
        top: pxToRem(rect.bottom + 6),
        left: pxToRem(Math.max(8, Math.min(window.innerWidth - 168, rect.right - 160)))
      });
    }
    setShowColorMenu(nextOpen);
    setShowStrokeMenu(false);
    setShowExportMenu(false);
  };

  const toggleExportDropdown = () => {
    const nextOpen = !showExportMenu;
    if (nextOpen && exportButtonRef.current) {
      const rect = exportButtonRef.current.getBoundingClientRect();
      setExportMenuPos({
        top: pxToRem(rect.bottom + 6),
        left: pxToRem(Math.max(8, Math.min(window.innerWidth - 224, rect.right - 216)))
      });
    }
    setShowExportMenu(nextOpen);
    setShowStrokeMenu(false);
    setShowColorMenu(false);
  };

  const activeStrokeOption = STROKE_WIDTH_OPTIONS.find((o) => o.value === activeStrokeWidth) || STROKE_WIDTH_OPTIONS[1];
  const activeSearchMatch = activeSearchIndex >= 0 ? searchMatches[activeSearchIndex] : null;
  const searchHighlightOccurrences =
    searchHighlightState.pageNumber === currentPage ? searchHighlightState.occurrences : [];

  const getLevel2TypeLabel = (itemType: ModalLevel2State['itemType']) => {
    if (itemType === 'comment') return 'Text Note';
    if (itemType === 'link') return 'Link';
    if (itemType === 'image') return 'Image';
    return 'Video';
  };

  const getAnnotationTypeLabel = (type: AnnotationType) => {
    if (type === 'draw') return 'Freehand';
    if (type === 'area') return 'Area';
    if (type === 'underline') return 'Underline';
    if (type === 'note') return 'Note';
    return 'Highlight';
  };

  return (
    <div className="w-full h-full bg-neutral-950 text-neutral-100 flex flex-col select-none overflow-hidden font-sans relative">
      {/* 1. ADAPTIVE HEADER: ADOBE ACROBAT MOBILE TOP BAR VS TABLET/DESKTOP CONSOLE */}
      {isCompact ? (
        <div data-tour="library-viewer-toolbar" className="shrink-0 z-30">
          <MobileViewerTopBar
            title={title}
            fileTypeLabel="PDF"
            readerModeNotice="Sketch, area box, and eraser tools are desktop-only. Scroll pages smoothly or tap text to highlight."
            onClose={handleSafeClose}
            isSearchOpen={isSearchOpen}
            onToggleSearch={() => {
              const next = !isSearchOpen;
              setIsSearchOpen(next);
              if (next) {
                setTimeout(() => searchInputRef.current?.focus(), 40);
              } else {
                setSearchMatches([]);
                setActiveSearchIndex(-1);
                setSearchHighlightState({ pageNumber: 0, query: '', occurrences: [] });
              }
            }}
            searchInputRef={searchInputRef}
            searchQuery={pdfSearchQuery}
            onSearchQueryChange={setPdfSearchQuery}
            onSearchKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                if (e.shiftKey) {
                  handleNavigateSearchMatch('prev');
                } else if (searchMatches.length > 0) {
                  handleNavigateSearchMatch('next');
                } else {
                  executePdfSearch(pdfSearchQuery);
                }
              }
            }}
            searchStatusText={
              isSearchingDoc
                ? 'Searching...'
                : pdfSearchQuery.trim()
                ? searchMatches.length > 0 && activeSearchMatch
                  ? `${activeSearchIndex + 1} / ${searchMatches.length} (Pg ${activeSearchMatch.pageNumber})`
                  : '0 matches'
                : `All ${numPages || 1} pages`
            }
            searchMatchesCount={searchMatches.length}
            isSearching={isSearchingDoc}
            onPrevMatch={() => handleNavigateSearchMatch('prev')}
            onNextMatch={() => handleNavigateSearchMatch('next')}
            onCloseSearch={() => {
              setIsSearchOpen(false);
              setSearchMatches([]);
              setActiveSearchIndex(-1);
              setSearchHighlightState({ pageNumber: 0, query: '', occurrences: [] });
            }}
            searchPlaceholder="Search across all pages..."
            downloadActions={[
              {
                id: 'annotated',
                label: isExportingPdf ? 'Exporting...' : 'Annotated PDF',
                disabled: annotations.length === 0 || isExportingPdf,
                onClick: handleDownloadAnnotatedPdf,
                icon: <Download className="w-3.5 h-3.5 text-blue-400 shrink-0" />,
              },
              {
                id: 'original',
                label: 'Original PDF',
                disabled: isExportingPdf,
                onClick: handleDownloadOriginalPdf,
                icon: <BookOpen className="w-3.5 h-3.5 text-emerald-400 shrink-0" />,
              },
              {
                id: 'markdown',
                label: 'Notes Summary (Markdown)',
                disabled: annotations.length === 0,
                onClick: handleExportMarkdown,
                icon: <FileText className="w-3.5 h-3.5 text-amber-400 shrink-0" />,
              },
            ]}
          />
        </div>
      ) : (
        <header data-tour="library-viewer-toolbar" className="bg-neutral-800 border-b border-neutral-700 shadow-md shrink-0 z-30">
          <div className="flex flex-wrap xl:flex-nowrap items-center justify-between gap-2 px-3 md:px-4 py-1.5">
            {/* Document Title */}
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <div className="w-7 h-7 rounded-lg bg-neutral-900 border border-neutral-700 flex items-center justify-center shrink-0">
                <BookOpen className="w-3.5 h-3.5 text-blue-400" />
              </div>
              <h2 className="text-xs font-semibold truncate text-neutral-100" title={title}>
                {title}
              </h2>
            </div>

            {/* Consolidated Tools & Actions */}
            <div className="flex flex-wrap xl:flex-nowrap items-center gap-1.5 shrink-0 max-w-full">
              {/* Page Prev / Jump / Next */}
              <div className="flex items-center bg-neutral-900 rounded-lg p-0.5 border border-neutral-700 shrink-0">
                <button
                  type="button"
                  onClick={() => handleJumpToPage(currentPage - 1)}
                  disabled={currentPage <= 1 || loading}
                  className="p-1 rounded hover:bg-neutral-700 disabled:opacity-30 text-neutral-200 transition-colors cursor-pointer"
                  title="Previous Page"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <div className="flex items-center px-1 text-xs font-semibold text-neutral-200">
                  <input
                    type="number"
                    min={1}
                    max={numPages || 1}
                    value={jumpPageInput}
                    onChange={(e) => setJumpPageInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        const p = parseInt(jumpPageInput, 10);
                        if (!isNaN(p)) handleJumpToPage(p);
                      }
                    }}
                    className="w-9 text-center bg-neutral-800 border border-neutral-600 rounded text-base md:text-xs font-mono py-0.5 text-neutral-100 focus:outline-none focus:border-blue-500"
                  />
                  <span className="mx-1 text-neutral-500">/</span>
                  <span className="font-mono text-neutral-300">{numPages || 1}</span>
                </div>
                <button
                  type="button"
                  onClick={() => handleJumpToPage(currentPage + 1)}
                  disabled={currentPage >= numPages || loading}
                  className="p-1 rounded hover:bg-neutral-700 disabled:opacity-30 text-neutral-200 transition-colors cursor-pointer"
                  title="Next Page"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Search Toggle */}
              <button
                type="button"
                onClick={() => {
                  const next = !isSearchOpen;
                  setIsSearchOpen(next);
                  if (next) {
                    setTimeout(() => searchInputRef.current?.focus(), 40);
                  } else {
                    setSearchMatches([]);
                    setActiveSearchIndex(-1);
                    setSearchHighlightState({ pageNumber: 0, query: '', occurrences: [] });
                  }
                }}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-xs font-semibold transition-colors shrink-0 cursor-pointer ${
                  isSearchOpen
                    ? 'bg-blue-600 text-white border-blue-500'
                    : 'bg-neutral-900 border-neutral-700 text-neutral-200 hover:bg-neutral-700'
                }`}
                title="Search Document (Ctrl+F)"
              >
                <Search className="w-3.5 h-3.5" />
                <span className="hidden 2xl:inline">Search</span>
              </button>

              {/* Undo / Redo */}
              <div className="flex items-center bg-neutral-900 rounded-lg p-0.5 border border-neutral-700 shrink-0">
                <button
                  type="button"
                  onClick={handleUndo}
                  disabled={historyIndex <= 0}
                  className="p-1 rounded hover:bg-neutral-700 disabled:opacity-30 text-neutral-200 transition-colors cursor-pointer"
                  title="Undo (Ctrl+Z)"
                >
                  <Undo2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={handleRedo}
                  disabled={historyIndex >= history.length - 1}
                  className="p-1 rounded hover:bg-neutral-700 disabled:opacity-30 text-neutral-200 transition-colors cursor-pointer"
                  title="Redo (Ctrl+Y)"
                >
                  <Redo2 className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Zoom Controls */}
              <div className="flex items-center bg-neutral-900 rounded-lg p-0.5 border border-neutral-700 shrink-0">
                <button
                  type="button"
                  onClick={() => setScale((prev) => Math.max(0.45, +(prev - 0.2).toFixed(2)))}
                  disabled={loading}
                  className="p-1 rounded hover:bg-neutral-700 text-neutral-200 cursor-pointer"
                  title="Zoom Out"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <span className="w-10 text-center text-xs font-mono font-semibold text-neutral-200">
                  {Math.round(scale * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() => setScale((prev) => Math.min(2.5, +(prev + 0.2).toFixed(2)))}
                  disabled={loading}
                  className="p-1 rounded hover:bg-neutral-700 text-neutral-200 cursor-pointer"
                  title="Zoom In"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setScale(1.2)}
                  className="p-1 rounded hover:bg-neutral-700 text-neutral-300 cursor-pointer"
                  title="Reset Zoom"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Annotation Tools */}
              <div className="flex items-center bg-neutral-900 rounded-lg p-0.5 border border-neutral-700 gap-0.5 shrink-0">
                <button
                  type="button"
                  onClick={() => selectTool('select')}
                  className={`p-1 rounded text-xs font-semibold transition-colors cursor-pointer ${
                    activeTool === 'select' ? 'bg-blue-600 text-white' : 'text-neutral-300 hover:bg-neutral-700'
                  }`}
                  title="Text Selection Cursor"
                >
                  <MousePointer className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => selectTool('area')}
                  className={`p-1 rounded text-xs font-semibold transition-colors cursor-pointer ${
                    activeTool === 'area' ? 'bg-blue-600 text-white' : 'text-neutral-300 hover:bg-neutral-700'
                  }`}
                  title="Area Box"
                >
                  <Square className="w-3.5 h-3.5" />
                </button>

                {/* Freehand Draw + Thickness Dropdown */}
                <div ref={strokeMenuRef} className="relative">
                  <button
                    ref={strokeButtonRef}
                    type="button"
                    onClick={() => selectTool('draw')}
                    className={`flex items-center gap-0.5 p-1 rounded text-xs font-semibold transition-colors cursor-pointer ${
                      activeTool === 'draw' ? 'bg-blue-600 text-white' : 'text-neutral-300 hover:bg-neutral-700'
                    }`}
                    title={`Freehand Draw (${activeStrokeOption.label})`}
                  >
                    <PenTool className="w-3.5 h-3.5" />
                    <ChevronDown className="w-3 h-3 opacity-80" />
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => selectTool('eraser')}
                  className={`p-1 rounded text-xs font-semibold transition-colors cursor-pointer ${
                    activeTool === 'eraser' ? 'bg-rose-600 text-white' : 'text-neutral-300 hover:bg-neutral-700'
                  }`}
                  title="Eraser"
                >
                  <Eraser className="w-3.5 h-3.5" />
                </button>

                <div className="h-4 border-l border-neutral-700 mx-0.5" />

                {/* Color Dropdown */}
                <div ref={colorMenuRef} className="relative">
                  <button
                    ref={colorButtonRef}
                    type="button"
                    onClick={toggleColorDropdown}
                    className="flex items-center gap-1 p-1 rounded hover:bg-neutral-700 text-neutral-200 transition-colors cursor-pointer"
                    title="Marker Color"
                  >
                    <span
                      className="w-3.5 h-3.5 rounded-full border border-neutral-500"
                      style={{ backgroundColor: activeColor }}
                    />
                    <ChevronDown className="w-3 h-3 text-neutral-400" />
                  </button>
                </div>
              </div>

              {/* Save */}
              <button
                type="button"
                onClick={handleSaveAll}
                disabled={isSaving || !isDirty}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors shrink-0 ${
                  isDirty
                    ? 'bg-blue-600 hover:bg-blue-500 text-white cursor-pointer'
                    : 'bg-neutral-900 text-neutral-400 border border-neutral-700 cursor-default'
                }`}
                title={isDirty ? 'Save changes (Ctrl+S)' : 'All changes saved'}
              >
                <Save className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden xl:inline">
                  {isSaving ? 'Saving...' : isDirty ? 'Save' : 'Saved'}
                </span>
              </button>

              {/* Download / Export Dropdown */}
              <div ref={exportMenuRef} className="relative shrink-0">
                <button
                  ref={exportButtonRef}
                  data-tour="library-viewer-export-trigger"
                  type="button"
                  onClick={toggleExportDropdown}
                  disabled={isExportingPdf}
                  className={`inline-flex items-center gap-1 px-2 py-1 text-xs font-semibold rounded-lg border transition-colors shrink-0 cursor-pointer ${
                    showExportMenu
                      ? 'bg-blue-600 text-white border-blue-500'
                      : 'bg-neutral-900 hover:bg-neutral-700 text-neutral-200 border-neutral-700'
                  }`}
                  title="Download or Export"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span className="hidden 2xl:inline">{isExportingPdf ? 'Exporting...' : 'Download'}</span>
                  <ChevronDown className="w-3 h-3 opacity-80" />
                </button>
              </div>

              {/* Notes & AI Panel */}
              <button
                type="button"
                onClick={() => setSidebarOpen(!sidebarOpen)}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-xs font-semibold transition-colors shrink-0 cursor-pointer ${
                  sidebarOpen
                    ? 'bg-blue-600 text-white border-blue-500'
                    : 'bg-neutral-900 border-neutral-700 text-neutral-200 hover:bg-neutral-700'
                }`}
                title={sidebarOpen ? 'Hide Notes & AI Panel' : 'Open Notes & AI Panel'}
              >
                <MessageSquare className="w-3.5 h-3.5" />
                <span className="hidden lg:inline">Notes</span>
              </button>

              {/* Close */}
              <button
                type="button"
                onClick={handleSafeClose}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-neutral-900 hover:bg-rose-600 hover:text-white text-neutral-200 border border-neutral-700 hover:border-rose-500 text-xs font-semibold transition-colors shrink-0 cursor-pointer"
                title="Close Reader (Esc)"
              >
                <X className="w-3.5 h-3.5" strokeWidth={2.5} />
                <span className="hidden xl:inline">Close</span>
              </button>
            </div>
          </div>

          {/* Full-Document Acrobat-Style Search Bar */}
          {isSearchOpen && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-3 md:px-4 py-1.5 bg-neutral-800 border-t border-neutral-700">
              <div className="flex items-center gap-2 flex-1 min-w-0 max-w-xl">
                <div className="relative flex-1 min-w-0">
                  <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    ref={searchInputRef}
                    type="text"
                    placeholder="Search across all pages..."
                    value={pdfSearchQuery}
                    onChange={(e) => setPdfSearchQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        if (e.shiftKey) {
                          handleNavigateSearchMatch('prev');
                        } else if (searchMatches.length > 0) {
                          handleNavigateSearchMatch('next');
                        } else {
                          executePdfSearch(pdfSearchQuery);
                        }
                      }
                    }}
                    className="w-full pl-9 pr-3 py-1 bg-neutral-900 border border-neutral-700 rounded-lg text-base md:text-xs font-medium text-neutral-100 placeholder-neutral-400 focus:outline-none focus:border-blue-500"
                  />
                </div>

                <span className="text-xs font-mono font-semibold text-neutral-300 shrink-0 px-1">
                  {isSearchingDoc
                    ? 'Searching...'
                    : pdfSearchQuery.trim()
                    ? searchMatches.length > 0 && activeSearchMatch
                      ? `${activeSearchIndex + 1} / ${searchMatches.length} (Pg ${activeSearchMatch.pageNumber})`
                      : '0 matches'
                    : `All ${numPages || 1} pages`}
                </span>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => handleNavigateSearchMatch('prev')}
                  disabled={searchMatches.length === 0 || isSearchingDoc}
                  className="p-1 rounded-lg bg-neutral-900 border border-neutral-700 hover:bg-neutral-700 disabled:opacity-40 text-neutral-200 cursor-pointer"
                  title="Previous Match (Shift+Enter)"
                >
                  <ChevronUp className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => handleNavigateSearchMatch('next')}
                  disabled={searchMatches.length === 0 || isSearchingDoc}
                  className="p-1 rounded-lg bg-neutral-900 border border-neutral-700 hover:bg-neutral-700 disabled:opacity-40 text-neutral-200 cursor-pointer"
                  title="Next Match (Enter)"
                >
                  <ChevronDown className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsSearchOpen(false);
                    setSearchMatches([]);
                    setActiveSearchIndex(-1);
                    setSearchHighlightState({ pageNumber: 0, query: '', occurrences: [] });
                  }}
                  className="p-1 rounded-lg bg-neutral-900 border border-neutral-700 hover:bg-neutral-700 text-neutral-300 cursor-pointer"
                  title="Close Search (Esc)"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}
        </header>
      )}

      {/* Portaled Header Dropdowns (Stroke Width & Marker Color) so single-row overflow never clips */}
      {showStrokeMenu &&
        strokeMenuPos &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={strokeMenuPortalRef}
            onPointerDown={(e) => e.stopPropagation()}
            style={{ top: strokeMenuPos.top, left: strokeMenuPos.left }}
            className="fixed w-44 rounded-xl bg-neutral-900 border border-neutral-700 shadow-2xl p-1.5 space-y-1 xeenaps-pdf-popover"
          >
            <p className="px-2 py-1 text-xs font-semibold text-neutral-300 border-b border-neutral-700">
              Stroke Width
            </p>
            {STROKE_WIDTH_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => {
                  setActiveStrokeWidth(opt.value);
                  setActiveTool('draw');
                  setShowStrokeMenu(false);
                }}
                className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                  activeStrokeWidth === opt.value
                    ? 'bg-blue-600/20 text-blue-300 font-semibold'
                    : 'text-neutral-200 hover:bg-neutral-800'
                }`}
              >
                <span>{opt.label}</span>
                <span className="flex items-center gap-2 w-16 justify-end">
                  <span className={`w-10 rounded-full bg-blue-400 ${opt.previewClass}`} />
                  {activeStrokeWidth === opt.value && <Check className="w-3.5 h-3.5 text-blue-400 shrink-0" />}
                </span>
              </button>
            ))}
          </div>,
          document.body
        )}

      {showColorMenu &&
        colorMenuPos &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={colorMenuPortalRef}
            onPointerDown={(e) => e.stopPropagation()}
            style={{ top: colorMenuPos.top, left: colorMenuPos.left }}
            className="fixed w-40 rounded-xl bg-neutral-900 border border-neutral-700 shadow-2xl p-1.5 space-y-1 xeenaps-pdf-popover"
          >
            <p className="px-2 py-1 text-xs font-semibold text-neutral-300 border-b border-neutral-700">
              Marker Color
            </p>
            {PRESET_COLORS.map((c) => (
              <button
                key={c.name}
                type="button"
                onClick={() => {
                  setActiveColor(c.hex);
                  setShowColorMenu(false);
                }}
                className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                  activeColor === c.hex
                    ? 'bg-blue-600/20 text-blue-300 font-semibold'
                    : 'text-neutral-200 hover:bg-neutral-800'
                }`}
              >
                <span className="flex items-center gap-2">
                  <span className="w-3.5 h-3.5 rounded-full border border-neutral-600" style={{ backgroundColor: c.hex }} />
                  <span>{c.name}</span>
                </span>
                {activeColor === c.hex && <Check className="w-3.5 h-3.5 text-blue-400 shrink-0" />}
              </button>
            ))}
          </div>,
          document.body
        )}

      {showExportMenu &&
        exportMenuPos &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={exportMenuPortalRef}
            onPointerDown={(e) => e.stopPropagation()}
            style={{ top: exportMenuPos.top, left: exportMenuPos.left }}
            className="fixed w-56 rounded-xl bg-neutral-900 border border-neutral-700 shadow-2xl p-1.5 space-y-1 xeenaps-pdf-popover"
          >
            <p className="px-2.5 py-1 text-xs font-semibold text-neutral-300 border-b border-neutral-700">
              Download Options
            </p>
            <button
              type="button"
              onClick={handleDownloadAnnotatedPdf}
              disabled={annotations.length === 0 || isExportingPdf}
              className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium text-neutral-100 hover:bg-neutral-800 disabled:opacity-40 disabled:cursor-not-allowed transition-colors text-left cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-blue-400 shrink-0" />
              <span>Annotated PDF</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadOriginalPdf}
              disabled={isExportingPdf}
              className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium text-neutral-100 hover:bg-neutral-800 disabled:opacity-40 transition-colors text-left cursor-pointer"
            >
              <BookOpen className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span>Original PDF</span>
            </button>
            <button
              type="button"
              onClick={handleExportMarkdown}
              disabled={annotations.length === 0}
              className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium text-neutral-100 hover:bg-neutral-800 disabled:opacity-40 disabled:cursor-not-allowed transition-colors text-left cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span>Notes Summary (Markdown)</span>
            </button>
          </div>,
          document.body
        )}

      {/* 2. MAIN BODY AREA: PDF CANVAS + ANNOTATION LAYERS + SIDEBAR */}
      <div className="flex flex-1 min-h-0 relative overflow-hidden bg-neutral-950">
        {/* PDF Viewport Wrapper (Anchors loading overlay & floating bottom-center capsule above scrollable canvas) */}
        <div className="relative flex-1 min-w-0 flex flex-col overflow-hidden bg-neutral-950">
          {loading && (
            <DocumentViewerLoader
              message="Loading PDF document..."
              className="absolute inset-0 z-20"
            />
          )}

          {errorMessage && (
            <div className="absolute inset-0 z-20 flex items-center justify-center p-4 bg-neutral-950/90">
              <div className="flex flex-col items-center justify-center max-w-md p-5 text-center bg-neutral-900 border border-rose-500/40 rounded-2xl shadow-lg text-rose-300">
                <p className="text-sm font-bold mb-1">Unable to Display PDF</p>
                <p className="text-xs text-rose-400">{errorMessage}</p>
              </div>
            </div>
          )}

          {/* PDF Document Viewport */}
          <div
            ref={viewportScrollRef}
            data-tour="library-viewer-canvas"
            className="flex-1 overflow-auto p-2 sm:p-4 md:p-6 relative select-text bg-neutral-950"
            style={{ touchAction: 'pan-x pan-y' }}
            onMouseUp={handleMouseUpTextSelection}
            onTouchEnd={() => {
              if (isPinchingRef.current || Date.now() < justPinchedUntilRef.current) return;
              setTimeout(() => handleMouseUpTextSelection(), 80);
            }}
          >

            {/* Document Canvas + Coordinate Layering Container */}
            <div
              ref={containerRef}
              onMouseDown={() => {
                if (activeTool === 'select') {
                  textSelectionStartedRef.current = true;
                }
              }}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              className={`mx-auto w-fit relative shadow-2xl border border-neutral-700 bg-white transition-opacity duration-200 ${
                loading ? 'opacity-0' : 'opacity-100'
              } ${
                activeTool === 'area'
                  ? 'cursor-crosshair'
                  : activeTool === 'draw'
                  ? 'xeenaps-cursor-pen'
                  : activeTool === 'eraser'
                  ? 'xeenaps-cursor-eraser'
                  : ''
              }`}
              style={{
                margin: 'auto',
                touchAction:
                  activeTool === 'draw' || activeTool === 'area' || activeResizeHandle || activeDragBox
                    ? 'none'
                    : 'pan-x pan-y'
              }}
            >
              {/* LAYER 1: Canvas */}
              <canvas ref={canvasRef} className="block" />

              {/* LAYER 1B: Uniform Borderless SVG Highlight Ink (blends directly onto Canvas without stacking isolation) */}
              <svg
                className="absolute inset-0 w-full h-full pointer-events-none overflow-hidden"
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
                style={{ mixBlendMode: 'multiply' }}
              >
                {currentPageAnnotations
                  .filter((a) => a.type === 'highlight' && a.rects && a.rects.length > 0)
                  .map((annot) => {
                    const safeColor = resolveHighlightColor(annot.color);
                    const cleanRects = mergeHighlightRects(annot.rects);
                    return (
                      <g key={`hl_ink_${annot.id}`} style={{ opacity: 0.36 }}>
                        {cleanRects.map((rect, rIdx) => (
                          <rect
                            key={`hl_ink_${annot.id}_${rIdx}`}
                            x={rect.x * 100}
                            y={rect.y * 100}
                            width={rect.width * 100}
                            height={rect.height * 100}
                            fill={safeColor}
                            stroke="none"
                          />
                        ))}
                      </g>
                    );
                  })}
              </svg>

              {/* LAYER 2: Text Layer */}
              <div
                ref={textLayerRef}
                className="textLayer absolute inset-0 overflow-hidden leading-none select-text z-10"
                style={{ pointerEvents: activeTool === 'select' ? 'auto' : 'none' }}
              />

              {/* LAYER 3A: SVG Freehand Draw */}
              <svg className="absolute inset-0 w-full h-full pointer-events-none overflow-hidden z-10">
                {currentPageAnnotations
                  .filter((a) => a.type === 'draw' && a.points && a.points.length > 1)
                  .map((annot) => {
                    const pointsStr = (annot.points || [])
                      .map(
                        (p) =>
                          `${p.x * (canvasRef.current?.offsetWidth || 100)},${p.y * (canvasRef.current?.offsetHeight || 100)}`
                      )
                      .join(' ');
                    const strokeW = annot.strokeWidth || 3;
                    const isSelected = selectedAnnotation?.id === annot.id;
                    return (
                      <g
                        key={annot.id}
                        className={`${
                          activeTool === 'draw'
                            ? 'pointer-events-none'
                            : activeTool === 'eraser'
                            ? 'pointer-events-auto xeenaps-cursor-eraser'
                            : 'pointer-events-auto cursor-pointer'
                        }`}
                        onPointerDown={(e) => {
                          if (activeTool === 'draw') return;
                          e.stopPropagation();
                          if (activeTool === 'eraser') {
                            handleDeleteAnnotation(annot.id);
                          } else {
                            setSelectedAnnotation(annot);
                          }
                        }}
                        onClick={(e) => {
                          if (activeTool === 'draw') return;
                          e.stopPropagation();
                          if (activeTool === 'eraser') {
                            handleDeleteAnnotation(annot.id);
                          } else {
                            setSelectedAnnotation(annot);
                          }
                        }}
                        onDoubleClick={(e) => {
                          if (activeTool === 'draw' || activeTool === 'eraser') return;
                          e.stopPropagation();
                          handleOpenOverviewModal(annot);
                        }}
                      >
                        <polyline
                          points={pointsStr}
                          fill="none"
                          stroke="transparent"
                          strokeWidth={Math.max(18, strokeW + 14)}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                        <polyline
                          points={pointsStr}
                          fill="none"
                          stroke={annot.color}
                          strokeWidth={isSelected ? strokeW + 1.5 : strokeW}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          className="hover:opacity-80 transition-opacity"
                        />
                      </g>
                    );
                  })}

                {isDrawingInk && currentInkPoints.length > 1 && (
                  <polyline
                    points={currentInkPoints
                      .map(
                        (p) =>
                          `${p.x * (canvasRef.current?.offsetWidth || 100)},${p.y * (canvasRef.current?.offsetHeight || 100)}`
                      )
                      .join(' ')}
                    fill="none"
                    stroke={activeColor}
                    strokeWidth={activeStrokeWidth}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                )}
              </svg>

              {/* LAYER 3B: Annotation Overlays, Mind Map Spotlight & Search Highlights */}
              <div className="absolute inset-0 pointer-events-none overflow-hidden z-20">
                {currentPageAnnotations.map((annot) => {
                  // FREEHAND DRAW SELECTION BOX & NOTES TOOLBAR
                  if (annot.type === 'draw') {
                    if (
                      selectedAnnotation?.id !== annot.id ||
                      activeTool === 'eraser' ||
                      !annot.points ||
                      annot.points.length < 2
                    ) {
                      return null;
                    }
                    const minX = Math.max(0, Math.min(...annot.points.map((p) => p.x)) - 0.01);
                    const maxX = Math.min(1, Math.max(...annot.points.map((p) => p.x)) + 0.01);
                    const minY = Math.max(0, Math.min(...annot.points.map((p) => p.y)) - 0.01);
                    const maxY = Math.min(1, Math.max(...annot.points.map((p) => p.y)) + 0.01);
                    const placeBelow = minY < 0.08;

                    return (
                      <div
                        key={`draw_sel_${annot.id}`}
                        className="absolute pointer-events-none border border-dashed border-blue-500 rounded-lg"
                        style={{
                          left: `${minX * 100}%`,
                          top: `${minY * 100}%`,
                          width: `${Math.max(0.03, maxX - minX) * 100}%`,
                          height: `${Math.max(0.03, maxY - minY) * 100}%`
                        }}
                      >
                        <div
                          onPointerDown={(e) => e.stopPropagation()}
                          onMouseDown={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                          }}
                          className={`absolute left-0 ${
                            placeBelow ? 'top-full mt-1.5' : '-top-9'
                          } pointer-events-auto flex items-center gap-1 bg-neutral-900 border border-neutral-700 px-2 py-1 rounded-xl shadow-xl text-xs text-neutral-200 whitespace-nowrap z-30`}
                        >
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleOpenOverviewModal(annot);
                            }}
                            className="p-1 hover:text-blue-400 rounded-lg flex items-center gap-1 font-medium cursor-pointer"
                            title="Open Notes & Attachments"
                          >
                            <StickyNote className="w-3.5 h-3.5" />
                            <span>Notes</span>
                          </button>
                          <div className="h-3.5 border-l border-neutral-700 mx-0.5" />
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDeleteAnnotation(annot.id);
                            }}
                            className="p-1 hover:text-rose-400 rounded-lg cursor-pointer"
                            title="Delete Freehand Stroke"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  }

                  // AREA BOX ANNOTATION
                  if (annot.type === 'area' && annot.rects[0]) {
                    const rect = annot.rects[0];
                    const isSelected = selectedAnnotation?.id === annot.id;

                    return (
                      <div
                        key={annot.id}
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          if (activeTool === 'eraser') {
                            handleDeleteAnnotation(annot.id);
                            return;
                          }
                          setSelectedAnnotation(annot);
                          const pt = getNormalizedPointFromEvent(e);
                          setActiveDragBox({
                            initialRect: rect,
                            startX: pt.x,
                            startY: pt.y
                          });
                        }}
                        onDoubleClick={(e) => {
                          e.stopPropagation();
                          if (activeTool !== 'eraser') {
                            handleOpenOverviewModal(annot);
                          }
                        }}
                        className={`absolute pointer-events-auto transition-shadow ${
                          activeTool === 'eraser'
                            ? 'border-2 border-solid xeenaps-cursor-eraser hover:opacity-80'
                            : isSelected
                            ? 'border-2 border-dashed shadow-lg cursor-move'
                            : 'border-2 border-solid cursor-pointer hover:opacity-90'
                        }`}
                        style={{
                          left: `${rect.x * 100}%`,
                          top: `${rect.y * 100}%`,
                          width: `${rect.width * 100}%`,
                          height: `${rect.height * 100}%`,
                          borderColor: annot.color,
                          backgroundColor: `${annot.color}26`
                        }}
                        title="Area box (double-click to open notes)"
                      >
                        {/* Area Box Action Toolbar */}
                        {isSelected && activeTool !== 'eraser' && (
                          <div
                            onPointerDown={(e) => e.stopPropagation()}
                            onMouseDown={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                            }}
                            className="absolute -top-9 left-0 flex items-center gap-1 bg-neutral-900 border border-neutral-700 px-2 py-1 rounded-xl shadow-xl text-xs text-neutral-200 z-30 whitespace-nowrap"
                          >
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleSnapshotArea(annot);
                              }}
                              className="p-1 hover:text-blue-400 rounded-lg flex items-center gap-1 font-medium cursor-pointer"
                              title="Copy snapshot to clipboard"
                            >
                              <Camera className="w-3.5 h-3.5" />
                              <span>Snapshot</span>
                            </button>
                            <div className="h-3.5 border-l border-neutral-700 mx-0.5" />
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleOpenOverviewModal(annot);
                              }}
                              className="p-1 hover:text-blue-400 rounded-lg flex items-center gap-1 font-medium cursor-pointer"
                              title="Open Notes & Attachments"
                            >
                              <StickyNote className="w-3.5 h-3.5" />
                              <span>Notes</span>
                            </button>
                            <div className="h-3.5 border-l border-neutral-700 mx-0.5" />
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDeleteAnnotation(annot.id);
                              }}
                              className="p-1 hover:text-rose-400 rounded-lg cursor-pointer"
                              title="Delete Area Box"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}

                        {/* 8 Resize Handles */}
                        {isSelected && activeTool !== 'eraser' && (
                          <>
                            {(['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'] as ResizeHandle[]).map((h) => {
                              let posClass = '';
                              if (h === 'nw') posClass = '-top-1.5 -left-1.5 cursor-nw-resize';
                              if (h === 'n') posClass = '-top-1.5 left-1/2 -translate-x-1/2 cursor-n-resize';
                              if (h === 'ne') posClass = '-top-1.5 -right-1.5 cursor-ne-resize';
                              if (h === 'e') posClass = 'top-1/2 -translate-y-1/2 -right-1.5 cursor-e-resize';
                              if (h === 'se') posClass = '-bottom-1.5 -right-1.5 cursor-se-resize';
                              if (h === 's') posClass = '-bottom-1.5 left-1/2 -translate-x-1/2 cursor-s-resize';
                              if (h === 'sw') posClass = '-bottom-1.5 -left-1.5 cursor-sw-resize';
                              if (h === 'w') posClass = 'top-1/2 -translate-y-1/2 -left-1.5 cursor-w-resize';

                              return (
                                <div
                                  key={h}
                                  onPointerDown={(e) => {
                                    e.stopPropagation();
                                    const pt = getNormalizedPointFromEvent(e);
                                    setActiveResizeHandle({
                                      handle: h,
                                      initialRect: rect,
                                      startX: pt.x,
                                      startY: pt.y
                                    });
                                  }}
                                  className={`absolute w-3 h-3 bg-neutral-900 border-2 border-blue-500 rounded-sm shadow-sm ${posClass} transition-transform hover:scale-125 z-30`}
                                />
                              );
                            })}
                          </>
                        )}
                      </div>
                    );
                  }

                  // TEXT HIGHLIGHT HITBOXES & UNDERLINE ANNOTATIONS (Zero Borders)
                  const safeColor = resolveHighlightColor(annot.color);
                  const cleanRects = mergeHighlightRects(annot.rects || []);
                  return (
                    <React.Fragment key={annot.id}>
                      {cleanRects.map((rect, rIdx) => (
                        <div
                          key={`${annot.id}_${rIdx}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            if (activeTool === 'eraser') {
                              handleDeleteAnnotation(annot.id);
                              return;
                            }
                            setSelectedAnnotation(annot);
                            handleOpenOverviewModal(annot);
                          }}
                          className={`absolute pointer-events-auto ${
                            activeTool === 'eraser' ? 'xeenaps-cursor-eraser' : 'cursor-pointer'
                          }`}
                          style={{
                            left: `${rect.x * 100}%`,
                            top: `${rect.y * 100}%`,
                            width: `${rect.width * 100}%`,
                            height: `${rect.height * 100}%`,
                            backgroundColor: 'transparent',
                            borderBottom: annot.type === 'underline' ? `0.15625rem solid ${safeColor}` : 'none'
                          }}
                          title="Click to open notes & attachments"
                        />
                      ))}
                    </React.Fragment>
                  );
                })}

                {/* LIVE DRAWING AREA BOX PREVIEW */}
                {isDrawingArea && currentAreaRect && (
                  <div
                    className="absolute pointer-events-none border-2 border-dashed shadow-md"
                    style={{
                      left: `${currentAreaRect.x * 100}%`,
                      top: `${currentAreaRect.y * 100}%`,
                      width: `${currentAreaRect.width * 100}%`,
                      height: `${currentAreaRect.height * 100}%`,
                      borderColor: activeColor,
                      backgroundColor: `${activeColor}20`
                    }}
                  />
                )}

                {/* MIND MAP / REFERENCE CITATION SPOTLIGHT OVERLAY */}
                {activeReferenceHighlight &&
                  activeReferenceHighlight.pageNumber === currentPage &&
                  activeReferenceHighlight.rects.map((rect, idx) => (
                    <div
                      key={`ref_hl_${idx}`}
                      className="absolute pointer-events-none bg-amber-300/40 border-b-2 border-amber-500 ring-1 ring-amber-400/70 rounded-sm"
                      style={{
                        left: `${rect.x * 100}%`,
                        top: `${rect.y * 100}%`,
                        width: `${rect.width * 100}%`,
                        height: `${rect.height * 100}%`
                      }}
                    />
                  ))}

                {/* FULL-DOCUMENT SEARCH RESULT OVERLAYS */}
                {isSearchOpen &&
                  searchHighlightOccurrences.map((occ) => {
                    const isActiveMatch =
                      activeSearchMatch &&
                      activeSearchMatch.pageNumber === currentPage &&
                      activeSearchMatch.matchIndexOnPage === occ.occurrenceIndex;
                    return occ.rects.map((rect, rIdx) => (
                      <div
                        key={`srch_${occ.occurrenceIndex}_${rIdx}`}
                        className={`absolute pointer-events-none rounded-sm ${
                          isActiveMatch
                            ? 'bg-orange-400/50 ring-2 ring-orange-500'
                            : 'bg-amber-300/45'
                        }`}
                        style={{
                          left: `${rect.x * 100}%`,
                          top: `${rect.y * 100}%`,
                          width: `${rect.width * 100}%`,
                          height: `${rect.height * 100}%`
                        }}
                      />
                    ));
                  })}
              </div>

              {/* FLOATING TEXT SELECTION TOOLBAR WITH COLOR DROPDOWN & LIGHT DISMISS */}
              {selectionBox && selectionBox.visible && (
                <div
                  ref={selectionPopoverRef}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                  }}
                  onMouseUp={(e) => e.stopPropagation()}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => e.stopPropagation()}
                  className="absolute z-40 flex items-center gap-1 p-1 rounded-xl bg-neutral-900 border border-neutral-700 shadow-2xl whitespace-nowrap animate-in fade-in zoom-in-95 pointer-events-auto -translate-x-1/2"
                  style={{
                    left: pxToRem(selectionBox.x),
                    top: pxToRem(selectionBox.y)
                  }}
                >
                  {/* Split Highlight Button: Click swatch to highlight now, chevron to switch color */}
                  <div ref={selectionColorMenuRef} className="relative flex items-center">
                    <button
                      type="button"
                      onClick={() => handleCreateTextAnnotation('highlight', activeColor)}
                      className="flex items-center justify-center p-1.5 rounded-l-lg hover:bg-neutral-800 transition-colors cursor-pointer"
                      title="Highlight Text"
                    >
                      <span
                        className="w-4 h-4 rounded-full border border-neutral-500 shrink-0"
                        style={{ backgroundColor: activeColor }}
                      />
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowSelectionColorMenu((prev) => !prev)}
                      className="flex items-center px-1 py-1.5 rounded-r-lg hover:bg-neutral-800 text-neutral-300 transition-colors cursor-pointer"
                      title="Choose Highlight Color"
                    >
                      <ChevronDown className="w-3 h-3 text-neutral-400 shrink-0" />
                    </button>

                    {showSelectionColorMenu && (
                      <div className="absolute top-full left-0 mt-1.5 w-36 rounded-xl bg-neutral-900 border border-neutral-700 shadow-2xl p-1 space-y-0.5 z-50">
                        {PRESET_COLORS.map((c) => (
                          <button
                            key={c.name}
                            type="button"
                            onClick={() => {
                              setActiveColor(c.hex);
                              setShowSelectionColorMenu(false);
                              handleCreateTextAnnotation('highlight', c.hex);
                            }}
                            className={`w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                              activeColor === c.hex
                                ? 'bg-blue-600/20 text-blue-300 font-semibold'
                                : 'text-neutral-200 hover:bg-neutral-800'
                            }`}
                          >
                            <span className="flex items-center gap-2">
                              <span
                                className="w-3.5 h-3.5 rounded-full border border-neutral-600"
                                style={{ backgroundColor: c.hex }}
                              />
                              <span>{c.name}</span>
                            </span>
                            {activeColor === c.hex && <Check className="w-3.5 h-3.5 text-blue-400 shrink-0" />}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="h-4 border-l border-neutral-700 mx-0.5" />

                  <button
                    type="button"
                    onClick={() => handleCreateTextAnnotation('underline', activeColor)}
                    className="p-1.5 rounded-lg hover:bg-neutral-800 text-neutral-300 hover:text-white transition-colors shrink-0 cursor-pointer"
                    title="Underline"
                  >
                    <Underline className="w-3.5 h-3.5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const defaultColor = resolveHighlightColor(activeColor);
                      const newAnnot = handleCreateTextAnnotation('highlight', defaultColor);
                      if (newAnnot) {
                        setSelectedAnnotation(newAnnot);
                        handleOpenOverviewModal(newAnnot);
                      }
                    }}
                    className="p-1.5 rounded-lg hover:bg-neutral-800 text-blue-400 hover:text-blue-300 transition-colors shrink-0 cursor-pointer"
                    title="Highlight with Notes & Attachments"
                  >
                    <StickyNote className="w-3.5 h-3.5" />
                  </button>

                  <div className="h-4 border-l border-neutral-700 mx-0.5" />

                  <button
                    type="button"
                    onClick={() => {
                      setShowSelectionColorMenu(false);
                      const capturedText = selectionBox.text;
                      const capturedRects = selectionBox.rects;
                      const defaultColor = resolveHighlightColor(activeColor);
                      const createdAnnot = handleCreateTextAnnotation('highlight', defaultColor);

                      if (createdAnnot) {
                        setSelectedAnnotation(createdAnnot);
                        setAiModalAnnotationId(createdAnnot.id);
                        setAiModalPageNumber(createdAnnot.pageNumber);
                        setAiModalRects(createdAnnot.rects);
                        setAiModalContextLabel(`Page ${createdAnnot.pageNumber} · Highlighted Passage`);
                      } else {
                        setAiModalAnnotationId(null);
                        setAiModalPageNumber(currentPage);
                        setAiModalRects(capturedRects);
                        setAiModalContextLabel(`Page ${currentPage} · Selected Passage`);
                      }

                      setAiModalText(capturedText);
                      setAiModalCanExplain(true);
                      setAiModalResponse('');
                      setAiModalCustomQuestion('');
                      setAiModalCopied(false);
                      setAiModalLoading(false);
                      setAiModalVisible(true);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                    title="Highlight and Ask AI about selected text"
                  >
                    <Sparkles className="w-3.5 h-3.5 shrink-0" />
                    <span>Ask AI</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      window.getSelection()?.removeAllRanges();
                      setSelectionBox(null);
                      setShowSelectionColorMenu(false);
                    }}
                    className="p-1 rounded-lg hover:bg-neutral-800 text-neutral-400 hover:text-white shrink-0 cursor-pointer"
                    title="Dismiss"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Mobile Direct Canvas Controls: Vertical Compact Bottom-Right Zoom (Zoom In / Fit / Zoom Out) */}
          {isCompact && !loading && (
            <div className="absolute bottom-3 right-3 z-30 flex flex-col items-end gap-2 pointer-events-none">
              <div className="pointer-events-auto inline-flex flex-col items-center gap-2 p-1 rounded-xl bg-neutral-900/90 backdrop-blur-md border border-neutral-700 shadow-xl">
                <button
                  type="button"
                  onClick={() => setScale((prev) => Math.min(2.5, +(prev + 0.15).toFixed(2)))}
                  aria-label="Zoom In"
                  title="Zoom In"
                  className="relative w-9 h-9 rounded-lg inline-flex items-center justify-center text-neutral-100 hover:bg-neutral-800 active:bg-neutral-700 transition-colors cursor-pointer after:content-[''] after:absolute after:-inset-1"
                >
                  <ZoomIn className="w-4 h-4 shrink-0" />
                </button>
                <button
                  type="button"
                  onClick={() => setScale(fitScaleRef.current || 0.65)}
                  aria-label="Fit to screen"
                  title="Fit to Screen"
                  className="relative w-9 h-9 rounded-lg inline-flex items-center justify-center text-neutral-100 hover:bg-neutral-800 active:bg-neutral-700 transition-colors cursor-pointer after:content-[''] after:absolute after:-inset-1"
                >
                  <RotateCcw className="w-4 h-4 shrink-0" />
                </button>
                <button
                  type="button"
                  onClick={() => setScale((prev) => Math.max(0.4, +(prev - 0.15).toFixed(2)))}
                  aria-label="Zoom Out"
                  title="Zoom Out"
                  className="relative w-9 h-9 rounded-lg inline-flex items-center justify-center text-neutral-100 hover:bg-neutral-800 active:bg-neutral-700 transition-colors cursor-pointer after:content-[''] after:absolute after:-inset-1"
                >
                  <ZoomOut className="w-4 h-4 shrink-0" />
                </button>
              </div>

              {activeReferenceHighlight &&
                activeReferenceHighlight.pageNumber === currentPage &&
                activeReferenceHighlight.rects.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      const newAnnot: PdfAnnotation = {
                        id: `annot_ref_${Date.now()}`,
                        libraryId,
                        pageNumber: activeReferenceHighlight.pageNumber,
                        type: 'highlight',
                        color: '#FED400',
                        rects: activeReferenceHighlight.rects,
                        selectedText: activeReferenceHighlight.quote || activeReferenceHighlight.label,
                        comment: `From Mind Map: ${activeReferenceHighlight.label}`,
                        attachments: [],
                        tags: [],
                        createdAt: new Date().toISOString()
                      };
                      commitAnnotationsChange([...annotations, newAnnot]);
                      referenceBannerDismissedRef.current = true;
                      setActiveReferenceHighlight(null);
                      showXeenapsToast('success', 'Referenced passage pinned as PDF highlight.');
                    }}
                    className="pointer-events-auto min-h-11 px-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold shadow-2xl border border-blue-500 whitespace-nowrap transition-colors cursor-pointer"
                  >
                    Save Highlight
                  </button>
                )}
            </div>
          )}

          {/* Desktop/Tablet Floating Bottom-Center Citation Focus Capsule */}
          {!isCompact && !loading && activeReferenceHighlight && activeReferenceHighlight.pageNumber === currentPage && (
            <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-30 max-w-xl w-fit flex items-center gap-2 px-3 py-1.5 rounded-full bg-neutral-800/95 backdrop-blur-md border border-neutral-600 shadow-2xl text-xs text-neutral-100">
              <Sparkles className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span className="font-medium truncate max-w-xs" title={activeReferenceHighlight.label}>
                {activeReferenceHighlight.label}
              </span>
              {activeReferenceHighlight.rects.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const newAnnot: PdfAnnotation = {
                      id: `annot_ref_${Date.now()}`,
                      libraryId,
                      pageNumber: activeReferenceHighlight.pageNumber,
                      type: 'highlight',
                      color: '#FED400',
                      rects: activeReferenceHighlight.rects,
                      selectedText: activeReferenceHighlight.quote || activeReferenceHighlight.label,
                      comment: `From Mind Map: ${activeReferenceHighlight.label}`,
                      attachments: [],
                      tags: [],
                      createdAt: new Date().toISOString()
                    };
                    commitAnnotationsChange([...annotations, newAnnot]);
                    referenceBannerDismissedRef.current = true;
                    setActiveReferenceHighlight(null);
                    showXeenapsToast('success', 'Referenced passage pinned as PDF highlight.');
                  }}
                  className="px-2.5 py-1 rounded-full bg-blue-600 hover:bg-blue-500 text-white font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                >
                  Save Highlight
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  referenceBannerDismissedRef.current = true;
                  setActiveReferenceHighlight(null);
                }}
                className="p-1 rounded-full hover:bg-neutral-700 text-neutral-400 hover:text-white transition-colors shrink-0 cursor-pointer"
                title="Dismiss"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>

        {/* 3. SIDEBAR / MOBILE BOTTOM SHEET WITH TABS: NOTES | AI COPILOT */}
        {isCompact && sidebarOpen && (
          <div
            onClick={() => setSidebarOpen(false)}
            className="absolute inset-0 bg-neutral-950/60 z-20"
          />
        )}
        {sidebarOpen && (
          <aside
            data-tour="library-viewer-notes-panel"
            className={`bg-neutral-900 flex flex-col shrink-0 z-30 text-neutral-100 ${
              isCompact
                ? 'absolute inset-x-0 top-14 bottom-0 rounded-t-2xl border-t border-neutral-700 shadow-2xl'
                : 'border-l border-neutral-700 w-72 sm:w-80 md:w-96'
            }`}
          >
            {isCompact && (
              <div className="w-10 h-1 rounded-full bg-neutral-600 mx-auto mt-2 shrink-0" />
            )}
            {/* Sidebar Tab Switcher */}
            <div className="p-2.5 border-b border-neutral-700 flex items-center justify-between bg-neutral-800/70">
              <div className="flex items-center gap-1 p-1 bg-neutral-900 rounded-xl border border-neutral-700">
                <button
                  type="button"
                  onClick={() => setSidebarTab('annotations')}
                  className={`flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    sidebarTab === 'annotations'
                      ? 'bg-blue-600 text-white shadow-sm'
                      : 'text-neutral-300 hover:text-white'
                  }`}
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  <span>Notes ({annotations.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSidebarTab('ai')}
                  className={`flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    sidebarTab === 'ai'
                      ? 'bg-emerald-600 text-white shadow-sm'
                      : 'text-neutral-300 hover:text-emerald-300'
                  }`}
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>AI Copilot</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => setSidebarOpen(false)}
                className="p-1.5 rounded-lg hover:bg-neutral-700 text-neutral-400 hover:text-white cursor-pointer"
                title="Close Panel"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* TAB 1: ANNOTATIONS LIST */}
            {sidebarTab === 'annotations' && (
              <div className="flex flex-col flex-1 overflow-hidden">
                <div className="p-3 border-b border-neutral-800 space-y-2.5">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      placeholder="Filter notes or quotes..."
                      value={searchFilter}
                      onChange={(e) => setSearchFilter(e.target.value)}
                      className="w-full pl-9 pr-3 py-1.5 bg-neutral-800 border border-neutral-700 rounded-xl text-base md:text-xs text-neutral-100 placeholder-neutral-400 focus:outline-none focus:border-blue-500"
                    />
                  </div>

                  <div className="flex items-center gap-1.5 pt-0.5">
                    <button
                      type="button"
                      onClick={() => setColorFilter(null)}
                      className={`text-xs px-2.5 py-0.5 rounded-lg font-semibold transition-colors cursor-pointer ${
                        colorFilter === null
                          ? 'bg-blue-600 text-white'
                          : 'bg-neutral-800 text-neutral-300 hover:bg-neutral-700'
                      }`}
                    >
                      All
                    </button>
                    {PRESET_COLORS.map((c) => (
                      <button
                        key={c.name}
                        type="button"
                        onClick={() => setColorFilter(colorFilter === c.hex ? null : c.hex)}
                        style={{ backgroundColor: c.hex }}
                        className={`w-4 h-4 rounded-full border border-neutral-600 transition-transform cursor-pointer ${
                          colorFilter === c.hex ? 'scale-110 ring-2 ring-blue-500 ring-offset-1 ring-offset-neutral-900' : 'opacity-75 hover:opacity-100'
                        }`}
                        title={`Filter ${c.name}`}
                      />
                    ))}
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto p-3 space-y-2.5 bg-neutral-950/40">
                  {filteredAnnotations.length === 0 ? (
                    <div className="text-center py-10 text-neutral-400 text-xs px-4">
                      {annotations.length === 0
                        ? 'No annotations yet. Select text, draw a box, or sketch freely on any page.'
                        : 'No annotations match your filter.'}
                    </div>
                  ) : (
                    filteredAnnotations.map((annot) => {
                      const isDragging = draggedAnnotId === annot.id;
                      const isOver = dragOverAnnotId === annot.id && draggedAnnotId !== annot.id;
                      const commentItems = getAnnotationCommentItems(annot);
                      const mediaItems = getAnnotationMediaItems(annot);
                      const totalNotes = commentItems.length;
                      const totalMedia = mediaItems.length;
                      const hasNotesOrMedia = totalNotes > 0 || totalMedia > 0;

                      return (
                        <div
                          key={annot.id}
                          draggable
                          onDragStart={(e) => handleDragStartAnnot(e, annot.id)}
                          onDragOver={(e) => handleDragOverAnnot(e, annot.id)}
                          onDrop={(e) => handleDropAnnot(e, annot.id)}
                          onDragEnd={handleDragEndAnnot}
                          onClick={() => handleOpenOverviewModal(annot)}
                          className={`p-3 rounded-2xl border transition-colors cursor-pointer text-xs space-y-2 ${
                            isDragging ? 'opacity-40 scale-95' : ''
                          } ${isOver ? 'border-t-2 border-t-blue-500 bg-neutral-800' : ''} ${
                            selectedAnnotation?.id === annot.id
                              ? 'bg-neutral-800 border-blue-500 shadow-sm ring-1 ring-blue-500/30'
                              : 'bg-neutral-800 border-neutral-700 hover:border-neutral-500 shadow-sm'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <div
                                className="cursor-grab active:cursor-grabbing text-neutral-400 hover:text-neutral-200 p-0.5 shrink-0"
                                title="Drag to reorder"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <GripVertical className="w-3.5 h-3.5" />
                              </div>
                              <span className="font-bold text-neutral-100 truncate">
                                Page {annot.pageNumber}
                              </span>
                            </div>

                            <span
                              style={{
                                backgroundColor: annot.color,
                                color: getContrastTextColor(annot.color)
                              }}
                              className="text-xs px-2 py-0.5 rounded-md font-bold shrink-0 shadow-sm"
                            >
                              {getAnnotationTypeLabel(annot.type)}
                            </span>
                          </div>

                          {annot.selectedText && (
                            <p className="italic text-neutral-300 border-l-2 pl-2 border-neutral-600 line-clamp-2">
                              "{annot.selectedText}"
                            </p>
                          )}

                          {hasNotesOrMedia && (
                            <div className="flex items-center gap-2.5 text-xs text-neutral-400">
                              {totalNotes > 0 && (
                                <span className="flex items-center gap-1 text-blue-400 font-semibold">
                                  <FileText className="w-3 h-3" /> {totalNotes} Note{totalNotes > 1 ? 's' : ''}
                                </span>
                              )}
                              {totalMedia > 0 && (
                                <span className="flex items-center gap-1 text-emerald-400 font-semibold">
                                  <LinkIcon className="w-3 h-3" /> {totalMedia} Attachment{totalMedia > 1 ? 's' : ''}
                                </span>
                              )}
                            </div>
                          )}

                          <div className="flex flex-wrap items-center justify-end gap-1.5 pt-1 border-t border-neutral-700/70">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleOpenOverviewModal(annot);
                              }}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-neutral-700 hover:bg-neutral-600 text-neutral-100 border border-neutral-600 transition-colors text-xs font-semibold cursor-pointer"
                              title="Open notes and attachments"
                            >
                              <FolderOpen className="w-3 h-3" />
                              <span>Open</span>
                            </button>

                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleGoToAnnotation(annot);
                              }}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-blue-600 hover:bg-blue-500 text-white transition-colors text-xs font-semibold cursor-pointer"
                              title="Jump to annotation in document"
                            >
                              <ExternalLink className="w-3 h-3" />
                              <span>Go</span>
                            </button>

                            {annot.selectedText && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  navigator.clipboard.writeText(annot.selectedText || '');
                                  showXeenapsToast('info', 'Quoted text copied.');
                                }}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-neutral-700 hover:bg-neutral-600 text-neutral-200 border border-neutral-600 transition-colors text-xs font-semibold cursor-pointer"
                                title="Copy Quote"
                              >
                                <Copy className="w-3 h-3" />
                                <span>Copy</span>
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDeleteAnnotation(annot.id);
                              }}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white transition-colors text-xs font-semibold cursor-pointer"
                              title="Delete Annotation"
                            >
                              <Trash2 className="w-3 h-3" />
                              <span>Delete</span>
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}

            {/* TAB 2: AI COPILOT */}
            {sidebarTab === 'ai' && (
              <div className="flex flex-col flex-1 overflow-hidden">
                <div className="p-3 border-b border-neutral-700 bg-neutral-800/80 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <Bot className="w-4 h-4 text-emerald-400 shrink-0" />
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-neutral-100 truncate">
                          {copilotActiveSession ? copilotActiveSession.title : 'AI Research Copilot'}
                        </p>
                        <p className="text-xs text-emerald-400">
                          Page {currentPage} · {isCopilotDirty ? 'Unsaved Draft' : copilotActiveSession ? 'Saved' : 'Draft'}
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Unified Shared Consultation Session Actions */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void handleCopilotNewChat()}
                      disabled={chatLoading || copilotSaving}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-neutral-900 hover:bg-neutral-700 border border-neutral-700 text-neutral-200 text-xs font-semibold transition-colors disabled:opacity-40 cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                      <span>New</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleCopilotSaveSession()}
                      disabled={nonWelcomeCopilotMessages.length === 0 || !isCopilotDirty || chatLoading || copilotSaving}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white text-xs font-semibold transition-colors cursor-pointer"
                    >
                      <Bookmark className="w-3 h-3" />
                      <span>{copilotSaving ? 'Saving...' : 'Save'}</span>
                    </button>

                    {isCopilotDirty && (
                      <button
                        type="button"
                        onClick={() => void handleCopilotDiscardDraft()}
                        disabled={chatLoading || copilotSaving}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-neutral-900 hover:bg-rose-600/20 border border-neutral-700 hover:border-rose-500/40 text-rose-300 text-xs font-semibold transition-colors disabled:opacity-40 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>Discard</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setCopilotShowHistory(true)}
                      className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-xs font-semibold transition-colors ml-auto cursor-pointer ${
                        copilotShowHistory
                          ? 'bg-emerald-600 border-emerald-500 text-white'
                          : 'bg-neutral-900 border-neutral-700 text-neutral-300 hover:bg-neutral-700'
                      }`}
                    >
                      <History className="w-3 h-3" />
                      <span>History ({copilotSavedSessions.length})</span>
                    </button>
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto p-3 space-y-3 bg-neutral-950/50">
                  {chatMessages.map((msg, idx) => {
                    const isStreamingThis = chatLoading && msg.sender === 'ai' && idx === chatMessages.length - 1;
                    return (
                      <div
                        key={msg.id}
                        className={`flex gap-2 text-xs ${msg.sender === 'user' ? 'justify-end' : 'justify-start'}`}
                      >
                        {msg.sender === 'ai' && (
                          <div className="w-6 h-6 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0 mt-0.5">
                            <Bot className="w-3.5 h-3.5" />
                          </div>
                        )}
                        <div
                          className={`p-3 rounded-2xl max-w-xs leading-relaxed ${
                            msg.sender === 'user'
                              ? 'bg-blue-600 text-white font-medium rounded-tr-none'
                              : 'bg-neutral-800 text-neutral-100 border border-neutral-700 rounded-tl-none shadow-sm'
                          }`}
                        >
                          {msg.text ? (
                            <AcademicRichText content={msg.text} variant="dark" className={msg.sender === 'user' ? 'text-white' : ''} />
                          ) : isStreamingThis ? (
                            <div className="flex gap-2 items-center text-xs text-emerald-400">
                              <div className="w-4 h-4 border-2 border-emerald-400 border-t-transparent rounded-full animate-spin" />
                              <span>Analyzing document context...</span>
                            </div>
                          ) : null}
                          <span
                            className={`block text-xs mt-1.5 ${
                              msg.sender === 'user' ? 'text-blue-100' : 'text-neutral-400'
                            }`}
                          >
                            {msg.timestamp}
                          </span>
                        </div>
                        {msg.sender === 'user' && (
                          <div className="w-6 h-6 rounded-full bg-blue-500/20 text-blue-400 flex items-center justify-center shrink-0 mt-0.5">
                            <User className="w-3.5 h-3.5" />
                          </div>
                        )}
                      </div>
                    );
                  })}
                  <div ref={chatBottomRef} />
                </div>

                <div className="p-2.5 border-t border-neutral-700 bg-neutral-900 flex items-center gap-2">
                  <input
                    type="text"
                    placeholder="Ask anything about this PDF..."
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleSendChatMessage();
                    }}
                    className="flex-1 px-3 py-2 bg-neutral-800 border border-neutral-700 rounded-xl text-base md:text-xs text-neutral-100 placeholder-neutral-400 focus:outline-none focus:border-blue-500"
                  />
                  {chatLoading ? (
                    <button
                      type="button"
                      onClick={() => copilotAbortRef.current?.abort()}
                      className="p-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white transition-colors cursor-pointer"
                      title="Stop Generating"
                    >
                      <StopCircle className="w-4 h-4" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleSendChatMessage}
                      disabled={!chatInput.trim()}
                      className="p-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white transition-colors cursor-pointer"
                      title="Send"
                    >
                      <Send className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            )}
          </aside>
        )}
      </div>

      {isCompact && (
        <MobileViewerBottomBar
          mode="paged"
          unitLabel="Page"
          currentUnit={currentPage}
          totalUnits={numPages || 1}
          loading={loading}
          onJumpToUnit={handleJumpToPage}
          annotationsCount={annotations.length}
          sidebarOpen={sidebarOpen}
          sidebarTab={sidebarTab}
          onOpenPanel={(tab) => {
            if (sidebarOpen && sidebarTab === tab) {
              setSidebarOpen(false);
            } else {
              setSidebarTab(tab);
              setSidebarOpen(true);
            }
          }}
        />
      )}

      {/* =====================================================================
          4. MODAL LEVEL 1: NOTES & ATTACHMENTS OVERVIEW (DARK CALM ENTERPRISE)
         ===================================================================== */}
      {overviewModalAnnotation && (() => {
        const legacyComment = (overviewModalAnnotation.comment || '').trim();
        const modalAttachments = overviewModalAnnotation.attachments || [];
        const hasStandaloneLegacyComment =
          legacyComment.length > 0 &&
          !modalAttachments.some((a) => a.type === 'comment' && (a.content || '').trim() === legacyComment);
        const hasAnyItems = hasStandaloneLegacyComment || modalAttachments.length > 0;
        const typeLabel = getAnnotationTypeLabel(overviewModalAnnotation.type);

        return (
          <div
            className="fixed inset-0 z-40 flex items-center justify-center bg-neutral-950/75 backdrop-blur-sm p-3 sm:p-4"
            style={{ display: level2Modal ? 'none' : 'flex' }}
            onClick={() => {
              setOverviewModalAnnotation(null);
              setLevel2Modal(null);
            }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-neutral-900 border border-neutral-700 rounded-2xl w-full max-w-xl shadow-2xl max-h-full flex flex-col overflow-hidden relative text-neutral-100 xeenaps-swal-show"
            >
              {/* Header - Pinned */}
              <div className="px-5 py-4 border-b border-neutral-800 flex items-center justify-between shrink-0 bg-neutral-900">
                <div className="flex items-center gap-2.5 min-w-0">
                  <h3 className="text-base font-bold text-neutral-100 tracking-tight truncate">
                    Notes & Attachments
                  </h3>
                  <span
                    style={{
                      backgroundColor: overviewModalAnnotation.color,
                      color: getContrastTextColor(overviewModalAnnotation.color)
                    }}
                    className="text-xs px-2 py-0.5 rounded-md font-bold shrink-0"
                  >
                    Page {overviewModalAnnotation.pageNumber} · {typeLabel}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setOverviewModalAnnotation(null);
                    setLevel2Modal(null);
                  }}
                  className="p-1.5 rounded-xl text-neutral-400 hover:text-neutral-100 hover:bg-neutral-800 transition-colors cursor-pointer"
                  title="Close"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Scrollable Body */}
              <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-4">
                {overviewModalAnnotation.selectedText && (
                  <div className="p-3.5 bg-neutral-800/80 rounded-xl border border-neutral-700 text-xs italic text-neutral-200 max-h-24 overflow-y-auto flex items-start justify-between gap-2">
                    <span>"{overviewModalAnnotation.selectedText}"</span>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(overviewModalAnnotation.selectedText || '');
                        showXeenapsToast('info', 'Quoted text copied.');
                      }}
                      className="p-1 rounded-lg hover:bg-neutral-700 text-neutral-400 hover:text-neutral-100 shrink-0 cursor-pointer"
                      title="Copy Quote"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                {/* Color Switcher */}
                <div className="flex items-center gap-2.5">
                  <span className="text-xs font-semibold text-neutral-200">Marker Color</span>
                  <div className="flex items-center gap-1.5">
                    {PRESET_COLORS.map((c) => (
                      <button
                        key={c.name}
                        type="button"
                        onClick={() => {
                          const updated = annotations.map((a) =>
                            a.id === overviewModalAnnotation.id ? { ...a, color: c.hex } : a
                          );
                          commitAnnotationsChange(updated);
                          setOverviewModalAnnotation({ ...overviewModalAnnotation, color: c.hex });
                        }}
                        style={{ backgroundColor: c.hex }}
                        className={`w-4 h-4 rounded-full border border-neutral-600 transition-transform cursor-pointer ${
                          overviewModalAnnotation.color === c.hex
                            ? 'scale-110 ring-2 ring-blue-500 ring-offset-2 ring-offset-neutral-900'
                            : 'opacity-80 hover:opacity-100'
                        }`}
                        title={c.name}
                      />
                    ))}
                  </div>
                </div>

                <div className="space-y-2.5">
                  <p className="text-xs font-semibold text-neutral-200">Saved Items</p>

                  {/* Standalone Legacy Comment */}
                  {hasStandaloneLegacyComment && (
                    <div
                      onClick={() => handleOpenLevel2ViewOrEdit('comment')}
                      className="p-3.5 rounded-xl bg-neutral-800/70 border border-neutral-700 hover:border-blue-500/60 hover:bg-neutral-800 cursor-pointer transition-colors space-y-1.5 group"
                    >
                      <div className="flex items-center justify-between">
                        <span className="flex items-center gap-1.5 text-xs font-bold text-neutral-100">
                          <FileText className="w-3.5 h-3.5 text-blue-400" /> Text Note
                        </span>
                        <span className="text-xs text-neutral-400 group-hover:text-blue-400 font-medium transition-colors">
                          View / Edit
                        </span>
                      </div>
                      <div className="text-xs line-clamp-3 text-neutral-200">
                        <AcademicRichText content={legacyComment} variant="dark" />
                      </div>
                    </div>
                  )}

                  {/* Attachments & Notes */}
                  {modalAttachments.map((att) => {
                    const isDragging = draggedAttId === att.id;
                    const isOver = dragOverAttId === att.id && draggedAttId !== att.id;

                    return (
                      <div
                        key={att.id}
                        draggable
                        onDragStart={(e) => handleDragStartAtt(e, att.id)}
                        onDragOver={(e) => handleDragOverAtt(e, att.id)}
                        onDrop={(e) => handleDropAtt(e, att.id)}
                        onDragEnd={handleDragEndAtt}
                        onClick={() => handleOpenLevel2ViewOrEdit(att.type, att.id)}
                        className={`p-3.5 rounded-xl bg-neutral-800/70 border transition-colors cursor-pointer space-y-2 group ${
                          isDragging ? 'opacity-40 scale-95' : ''
                        } ${
                          isOver
                            ? 'border-t-2 border-t-blue-500 bg-neutral-800'
                            : 'border-neutral-700 hover:border-blue-500/60 hover:bg-neutral-800'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <div
                              className="cursor-grab active:cursor-grabbing text-neutral-400 hover:text-neutral-200 p-0.5"
                              title="Drag to reorder"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <GripVertical className="w-3.5 h-3.5" />
                            </div>
                            <span className="flex items-center gap-1.5 text-xs font-bold text-neutral-100 truncate">
                              {att.type === 'comment' && <FileText className="w-3.5 h-3.5 text-blue-400 shrink-0" />}
                              {att.type === 'link' && <LinkIcon className="w-3.5 h-3.5 text-sky-400 shrink-0" />}
                              {att.type === 'image' && <ImageIcon className="w-3.5 h-3.5 text-emerald-400 shrink-0" />}
                              {att.type === 'video' && <VideoIcon className="w-3.5 h-3.5 text-rose-400 shrink-0" />}
                              <span className="shrink-0">{getLevel2TypeLabel(att.type)}</span>
                              {att.title && (
                                <span className="text-neutral-400 font-normal truncate">- {att.title}</span>
                              )}
                            </span>
                          </div>
                          <span className="text-xs text-neutral-400 group-hover:text-blue-400 font-medium transition-colors shrink-0">
                            View / Edit
                          </span>
                        </div>

                        {att.type === 'comment' && att.content && (
                          <div className="text-xs line-clamp-3 text-neutral-200 bg-neutral-900/70 p-2.5 rounded-lg border border-neutral-700/80">
                            <AcademicRichText content={att.content} variant="dark" />
                          </div>
                        )}

                        {att.type === 'image' && att.url && isImageUrl(att.url) && !isVideoUrl(att.url) && (
                          <div className="rounded-xl overflow-hidden border border-neutral-700 bg-neutral-950 max-h-36 flex items-center justify-center">
                            <img
                              src={att.url}
                              alt={att.title || 'Image Thumbnail'}
                              className="w-full max-h-36 object-cover"
                              onError={(e) => {
                                (e.target as HTMLElement).style.display = 'none';
                              }}
                            />
                          </div>
                        )}

                        {att.type === 'video' && att.url && isVideoUrl(att.url) && !isImageUrl(att.url) && (
                          <div className="rounded-xl overflow-hidden border border-neutral-700 bg-neutral-950 aspect-video relative">
                            {getYoutubeEmbedUrl(att.url) ? (
                              <iframe
                                src={getYoutubeEmbedUrl(att.url)!}
                                title={att.title || 'YouTube Video'}
                                className="w-full h-full pointer-events-none"
                              />
                            ) : (
                              <video src={att.url} className="w-full h-full object-cover pointer-events-none" />
                            )}
                          </div>
                        )}

                        {att.url && att.type !== 'comment' && (
                          <p className="text-xs text-neutral-400 truncate">{att.url}</p>
                        )}
                      </div>
                    );
                  })}

                  {!hasAnyItems && (
                    <div className="text-center py-8 text-neutral-400 text-xs border border-dashed border-neutral-700 rounded-xl p-4 bg-neutral-950/50">
                      No notes or attachments yet. Click <strong>Add</strong> below to attach a Text Note, Link, Image, or Video.
                    </div>
                  )}
                </div>
              </div>

              {/* Footer - Pinned */}
              <div className="px-5 py-3.5 shrink-0 border-t border-neutral-800 bg-neutral-950/70 flex flex-wrap items-center justify-between gap-2 relative">
                <button
                  type="button"
                  onClick={() => handleDeleteAnnotation(overviewModalAnnotation.id)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-500 text-white transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete</span>
                </button>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const hasHighlightPassage = Boolean(
                        overviewModalAnnotation.selectedText && overviewModalAnnotation.selectedText.trim()
                      );
                      const noteSummary = getAnnotationCommentItems(overviewModalAnnotation)
                        .map((c) => htmlToReadableLines(c.content).join(' '))
                        .filter(Boolean)
                        .join('\n');

                      setAiModalAnnotationId(overviewModalAnnotation.id);
                      setAiModalPageNumber(overviewModalAnnotation.pageNumber);
                      setAiModalRects(overviewModalAnnotation.rects || null);
                      setAiModalCanExplain(hasHighlightPassage);
                      setAiModalText(
                        hasHighlightPassage
                          ? overviewModalAnnotation.selectedText || ''
                          : noteSummary
                      );
                      setAiModalContextLabel(`Page ${overviewModalAnnotation.pageNumber} · ${typeLabel}`);
                      setAiModalResponse('');
                      setAiModalCustomQuestion('');
                      setAiModalCopied(false);
                      setAiModalLoading(false);
                      setAiModalVisible(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white transition-colors cursor-pointer"
                    title="Ask AI"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Ask AI</span>
                  </button>

                  <div ref={addDropupRef} className="relative">
                    <button
                      type="button"
                      onClick={() => setShowAddDropup(!showAddDropup)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-500 text-white transition-colors cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Add</span>
                      <ChevronUp className={`w-3.5 h-3.5 transition-transform ${showAddDropup ? 'rotate-180' : ''}`} />
                    </button>

                    {showAddDropup && (
                      <div className="absolute bottom-full right-0 mb-2 w-48 rounded-xl bg-neutral-900 border border-neutral-700 shadow-2xl p-1.5 space-y-1 z-50">
                        <button
                          type="button"
                          onClick={() => handleOpenLevel2Add('comment')}
                          className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-left hover:bg-neutral-800 text-neutral-200 transition-colors cursor-pointer"
                        >
                          <FileText className="w-4 h-4 text-blue-400" />
                          <span>Text Note</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOpenLevel2Add('link')}
                          className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-left hover:bg-neutral-800 text-neutral-200 transition-colors cursor-pointer"
                        >
                          <LinkIcon className="w-4 h-4 text-sky-400" />
                          <span>Link</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOpenLevel2Add('image')}
                          className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-left hover:bg-neutral-800 text-neutral-200 transition-colors cursor-pointer"
                        >
                          <ImageIcon className="w-4 h-4 text-emerald-400" />
                          <span>Image</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOpenLevel2Add('video')}
                          className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-left hover:bg-neutral-800 text-neutral-200 transition-colors cursor-pointer"
                        >
                          <VideoIcon className="w-4 h-4 text-rose-400" />
                          <span>Video</span>
                        </button>
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setOverviewModalAnnotation(null);
                      setLevel2Modal(null);
                      setShowAddDropup(false);
                    }}
                    className="px-4 py-2 rounded-xl text-xs font-bold bg-neutral-700 hover:bg-sky-600 text-neutral-100 hover:text-white border border-neutral-600 hover:border-sky-500 transition-colors cursor-pointer"
                  >
                    Done
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* =====================================================================
          5. MODAL LEVEL 2: ADD / VIEW / EDIT ITEM (DARK CALM ENTERPRISE)
         ===================================================================== */}
      {level2Modal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-neutral-950/75 backdrop-blur-sm p-3 sm:p-4"
          onClick={() => setLevel2Modal(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-neutral-900 border border-neutral-700 rounded-2xl w-full max-w-xl shadow-2xl max-h-full flex flex-col min-h-0 overflow-hidden text-neutral-100 xeenaps-swal-show"
          >
            {/* Header Level 2 - Pinned */}
            <div className="flex items-center justify-between shrink-0 px-5 py-4 border-b border-neutral-800 bg-neutral-900">
              <div className="flex items-center gap-2">
                {level2Modal.itemType === 'comment' && <FileText className="w-4 h-4 text-blue-400" />}
                {level2Modal.itemType === 'link' && <LinkIcon className="w-4 h-4 text-sky-400" />}
                {level2Modal.itemType === 'image' && <ImageIcon className="w-4 h-4 text-emerald-400" />}
                {level2Modal.itemType === 'video' && <VideoIcon className="w-4 h-4 text-rose-400" />}
                <h3 className="text-base font-bold text-neutral-100 tracking-tight">
                  {level2Modal.mode === 'add'
                    ? `Add ${getLevel2TypeLabel(level2Modal.itemType)}`
                    : level2Modal.mode === 'edit'
                    ? `Edit ${getLevel2TypeLabel(level2Modal.itemType)}`
                    : `${getLevel2TypeLabel(level2Modal.itemType)} Details`}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setLevel2Modal(null)}
                className="p-1.5 rounded-xl text-neutral-400 hover:text-neutral-100 hover:bg-neutral-800 transition-colors cursor-pointer"
                title="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Body Level 2 */}
            <div className="flex-1 min-h-0 overflow-y-auto px-5 py-4 space-y-3">
              {level2Modal.itemType === 'comment' && (
                <div className="space-y-3">
                  {level2Modal.mode === 'view' ? (
                    <div className="p-4 bg-neutral-800/70 rounded-xl border border-neutral-700 text-xs text-neutral-100 leading-relaxed">
                      <AcademicRichText content={inputCommentText} variant="dark" />
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <button
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            handleExecFormat('bold');
                          }}
                          className="p-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-200 border border-neutral-700 transition-colors cursor-pointer"
                          title="Bold (Ctrl+B)"
                        >
                          <Bold className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            handleExecFormat('italic');
                          }}
                          className="p-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-200 border border-neutral-700 transition-colors cursor-pointer"
                          title="Italic (Ctrl+I)"
                        >
                          <Italic className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            handleExecFormat('underline');
                          }}
                          className="p-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-200 border border-neutral-700 transition-colors cursor-pointer"
                          title="Underline (Ctrl+U)"
                        >
                          <Underline className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            handleExecFormat('insertUnorderedList');
                          }}
                          className="p-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-200 border border-neutral-700 transition-colors cursor-pointer"
                          title="Bullet List"
                        >
                          <List className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            handleExecFormat('formatBlock', 'blockquote');
                          }}
                          className="p-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-200 border border-neutral-700 transition-colors cursor-pointer"
                          title="Blockquote"
                        >
                          <Quote className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className="relative">
                        <div
                          ref={contentEditableRef}
                          contentEditable
                          suppressContentEditableWarning
                          onInput={() => {
                            if (contentEditableRef.current) {
                              setInputCommentText(contentEditableRef.current.innerHTML);
                            }
                          }}
                          onKeyDown={(e) => {
                            if (e.ctrlKey || e.metaKey) {
                              if (e.key === 'b' || e.key === 'B') {
                                e.preventDefault();
                                handleExecFormat('bold');
                              } else if (e.key === 'i' || e.key === 'I') {
                                e.preventDefault();
                                handleExecFormat('italic');
                              } else if (e.key === 'u' || e.key === 'U') {
                                e.preventDefault();
                                handleExecFormat('underline');
                              }
                            }
                          }}
                          className="xeenaps-wysiwyg-editor w-full h-44 max-h-60 overflow-y-auto p-3.5 rounded-xl bg-neutral-800 border border-neutral-700 text-base md:text-sm text-neutral-100 focus:outline-none focus:border-blue-500 transition-colors font-sans leading-relaxed select-text"
                        />
                        {(!inputCommentText || inputCommentText === '<br>' || inputCommentText.trim() === '') && (
                          <div
                            onClick={() => contentEditableRef.current?.focus()}
                            className="absolute top-3.5 left-3.5 text-xs text-neutral-400 pointer-events-none select-none"
                          >
                            Write a note or analysis...
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {['link', 'image', 'video'].includes(level2Modal.itemType) && (
                <div className="space-y-3">
                  {level2Modal.mode === 'view' ? (
                    <div className="space-y-3">
                      {level2Modal.itemType === 'link' && (
                        <div className="p-4 bg-neutral-800/70 rounded-xl border border-neutral-700 space-y-2">
                          <p className="text-xs font-bold text-neutral-100">{inputAttachmentTitle || 'External Link'}</p>
                          <a
                            href={inputAttachmentUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="flex items-center gap-1.5 text-blue-400 hover:underline text-xs break-all"
                          >
                            <LinkIcon className="w-3.5 h-3.5 shrink-0" />
                            <span>{inputAttachmentUrl}</span>
                            <ExternalLink className="w-3.5 h-3.5 shrink-0 ml-auto" />
                          </a>
                        </div>
                      )}

                      {level2Modal.itemType === 'image' && (
                        <div className="space-y-2">
                          {inputAttachmentTitle && (
                            <p className="text-xs font-bold text-neutral-100">{inputAttachmentTitle}</p>
                          )}
                          <div className="rounded-xl overflow-hidden border border-neutral-700 bg-neutral-950 max-h-80 flex items-center justify-center p-2">
                            <img
                              src={inputAttachmentUrl}
                              alt={inputAttachmentTitle || 'Image Attachment'}
                              className="max-h-72 object-contain rounded-lg"
                            />
                          </div>
                        </div>
                      )}

                      {level2Modal.itemType === 'video' && (
                        <div className="space-y-2">
                          {inputAttachmentTitle && (
                            <p className="text-xs font-bold text-neutral-100">{inputAttachmentTitle}</p>
                          )}
                          <div className="rounded-xl overflow-hidden border border-neutral-700 aspect-video bg-neutral-950">
                            {getYoutubeEmbedUrl(inputAttachmentUrl) ? (
                              <iframe
                                src={getYoutubeEmbedUrl(inputAttachmentUrl)!}
                                title={inputAttachmentTitle || 'Video'}
                                className="w-full h-full"
                                allowFullScreen
                              />
                            ) : (
                              <video controls src={inputAttachmentUrl} className="w-full h-full object-contain" />
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <div>
                        <label className="block text-xs font-semibold text-neutral-200 mb-1">
                          {getLevel2TypeLabel(level2Modal.itemType)} URL
                        </label>
                        <input
                          type="text"
                          placeholder="https://..."
                          value={inputAttachmentUrl}
                          onChange={(e) => setInputAttachmentUrl(e.target.value)}
                          className="w-full px-3.5 py-2.5 bg-neutral-800 border border-neutral-700 rounded-xl text-base md:text-sm font-medium text-neutral-100 placeholder-neutral-400 focus:outline-none focus:border-blue-500 transition-colors"
                          autoFocus
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-neutral-200 mb-1">
                          Title / Caption (Optional)
                        </label>
                        <input
                          type="text"
                          placeholder="e.g., Experiment 1 Chart"
                          value={inputAttachmentTitle}
                          onChange={(e) => setInputAttachmentTitle(e.target.value)}
                          className="w-full px-3.5 py-2.5 bg-neutral-800 border border-neutral-700 rounded-xl text-base md:text-sm font-medium text-neutral-100 placeholder-neutral-400 focus:outline-none focus:border-blue-500 transition-colors"
                        />
                      </div>

                      {(() => {
                        const url = inputAttachmentUrl.trim();
                        if (!url || level2Modal.itemType === 'link') return null;

                        if (level2Modal.itemType === 'image') {
                          if (!isImageUrl(url) || isVideoUrl(url)) return null;
                          return (
                            <div className="space-y-1.5 pt-1">
                              <span className="text-xs font-semibold text-neutral-200">Image Preview</span>
                              <div className="rounded-xl overflow-hidden border border-neutral-700 bg-neutral-950 max-h-48 flex items-center justify-center p-1">
                                <img
                                  src={url}
                                  alt="Image Preview"
                                  className="max-h-44 object-contain rounded-lg"
                                  onError={(e) => {
                                    (e.target as HTMLElement).style.display = 'none';
                                  }}
                                />
                              </div>
                            </div>
                          );
                        }

                        if (level2Modal.itemType === 'video') {
                          if (!isVideoUrl(url) || isImageUrl(url)) return null;
                          return (
                            <div className="space-y-1.5 pt-1">
                              <span className="text-xs font-semibold text-neutral-200">Video Preview</span>
                              <div className="rounded-xl overflow-hidden border border-neutral-700 bg-neutral-950 aspect-video">
                                {getYoutubeEmbedUrl(url) ? (
                                  <iframe
                                    src={getYoutubeEmbedUrl(url)!}
                                    title="Video Preview"
                                    className="w-full h-full pointer-events-none"
                                  />
                                ) : (
                                  <video controls src={url} className="w-full h-full object-contain" />
                                )}
                              </div>
                            </div>
                          );
                        }

                        return null;
                      })()}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Footer Level 2 - Pinned */}
            <div className="flex items-center justify-between px-5 py-3.5 shrink-0 border-t border-neutral-800 bg-neutral-950/70">
              {level2Modal.mode === 'view' ? (
                <>
                  <button
                    type="button"
                    onClick={handleDeleteSubItem}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-500 text-white transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete</span>
                  </button>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setLevel2Modal({ ...level2Modal, mode: 'edit' })}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-500 text-white transition-colors cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>Edit</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setLevel2Modal(null)}
                      className="px-4 py-2 rounded-xl text-xs font-bold bg-neutral-700 hover:bg-sky-600 text-neutral-100 hover:text-white border border-neutral-600 hover:border-sky-500 transition-colors cursor-pointer"
                    >
                      Done
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => setLevel2Modal(null)}
                    className="px-4 py-2 rounded-xl text-xs font-bold bg-neutral-800 text-neutral-200 hover:bg-neutral-700 border border-neutral-600 transition-colors cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveLevel2}
                    className="px-5 py-2 rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-500 text-white transition-colors cursor-pointer"
                  >
                    Save
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          6. MODAL: ASK AI RESEARCH EXPLAINER (TWO-PANE RESEARCH WORKSPACE)
         ===================================================================== */}
      {aiModalVisible && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-neutral-950/75 backdrop-blur-sm p-3 sm:p-5"
          onClick={() => setAiModalVisible(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-neutral-900 border border-neutral-700 rounded-2xl w-full max-w-4xl shadow-2xl h-auto max-h-modal md:h-[620px] flex flex-col overflow-hidden text-neutral-100 xeenaps-swal-show"
          >
            {/* Header */}
            <div className="px-5 py-3.5 border-b border-neutral-800 flex items-center justify-between gap-3 shrink-0 bg-neutral-900">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center shrink-0">
                  <Sparkles className="w-4 h-4 text-emerald-400" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-bold text-neutral-100 tracking-tight truncate">
                    AI Research Explainer
                  </h3>
                  {aiModalContextLabel && (
                    <p className="text-xs text-neutral-400 truncate">{aiModalContextLabel}</p>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAiModalVisible(false)}
                className="p-1.5 rounded-xl text-neutral-400 hover:text-neutral-100 hover:bg-neutral-800 transition-colors cursor-pointer shrink-0"
                title="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Split Two-Pane Workspace */}
            <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-12 overflow-hidden">
              {/* Left Pane: Highlighted Passage + Quick Explain + Custom Question */}
              <div className="md:col-span-5 border-b md:border-b-0 md:border-r border-neutral-800 p-4 sm:p-5 flex flex-col gap-3.5 overflow-y-auto bg-neutral-900/70">
                {aiModalCanExplain && aiModalText ? (
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-amber-300">Highlighted Passage</span>
                    </div>
                    <div className="p-3 bg-neutral-800/80 rounded-xl border border-neutral-700 border-l-4 border-l-amber-400 text-xs italic text-neutral-200 max-h-36 overflow-y-auto leading-relaxed">
                      &ldquo;{aiModalText}&rdquo;
                    </div>
                    <button
                      type="button"
                      onClick={() => handleExecuteAskAi('explain')}
                      disabled={aiModalLoading}
                      className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold shadow-sm transition-colors cursor-pointer"
                    >
                      <Sparkles className="w-3.5 h-3.5 shrink-0" />
                      <span>Explain Concept</span>
                    </button>
                  </div>
                ) : (
                  <div className="flex items-start gap-2.5 p-3 rounded-xl bg-neutral-800/70 border border-neutral-700 text-xs text-neutral-300 leading-relaxed">
                    <AlertCircle className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
                    <span>Submit a custom question below to analyze this page or annotation.</span>
                  </div>
                )}

                <div className="space-y-2 flex-1 flex flex-col">
                  <label className="block text-xs font-semibold text-neutral-200">Custom Question</label>
                  <textarea
                    ref={aiQuestionTextareaRef}
                    rows={3}
                    placeholder={
                      aiModalCanExplain
                        ? 'Ask a specific question about this highlighted passage...'
                        : 'Ask a custom question about this page...'
                    }
                    value={aiModalCustomQuestion}
                    onChange={(e) => setAiModalCustomQuestion(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey && aiModalCustomQuestion.trim() && !aiModalLoading) {
                        e.preventDefault();
                        handleExecuteAskAi('custom');
                      }
                    }}
                    className="w-full px-3.5 py-2.5 bg-neutral-800 border border-neutral-700 rounded-xl text-sm font-medium text-neutral-100 placeholder-neutral-400 focus:outline-none focus:border-blue-500 transition-colors resize-none leading-relaxed"
                  />
                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <span className="text-xs text-neutral-500">Press Enter to ask</span>
                    <button
                      type="button"
                      onClick={() => handleExecuteAskAi('custom')}
                      disabled={!aiModalCustomQuestion.trim() || aiModalLoading}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white text-xs font-bold transition-colors cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>Ask</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Right Pane: Primary Full-Height AI Analysis Answer */}
              <div className="md:col-span-7 p-4 sm:p-5 flex flex-col min-h-0 bg-neutral-950/50">
                <div className="flex items-center justify-between pb-2.5 mb-2.5 border-b border-neutral-800/80 shrink-0">
                  <span className="text-xs font-bold text-neutral-200 flex items-center gap-1.5">
                    <Bot className="w-3.5 h-3.5 text-sky-400" />
                    <span>AI Analysis &amp; Explanation</span>
                  </span>

                  {aiModalResponse && !aiModalLoading && (
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(aiModalResponse);
                        setAiModalCopied(true);
                        setTimeout(() => setAiModalCopied(false), 2000);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-neutral-800 hover:bg-neutral-700 border border-neutral-700 text-xs font-medium text-neutral-200 transition-colors cursor-pointer"
                    >
                      {aiModalCopied ? (
                        <>
                          <Check className="w-3 h-3 text-emerald-400" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          <span>Copy</span>
                        </>
                      )}
                    </button>
                  )}
                </div>

                <div className="flex-1 min-h-[200px] overflow-y-auto pr-1 text-sm text-neutral-100 leading-relaxed">
                  {aiModalLoading ? (
                    <div className="h-full flex flex-col items-center justify-center py-10 gap-2.5 text-emerald-400">
                      <div className="w-7 h-7 border-2 border-emerald-400 border-t-transparent rounded-full animate-spin" />
                      <p className="text-xs font-medium">Analyzing scientific context...</p>
                    </div>
                  ) : aiModalResponse ? (
                    <AcademicRichText content={aiModalResponse} variant="dark" className="text-sm leading-relaxed" />
                  ) : (
                    <div className="h-full flex flex-col items-center justify-center py-10 text-center text-neutral-400 text-xs space-y-2">
                      <Sparkles className="w-6 h-6 text-neutral-600" />
                      <p className="max-w-xs leading-relaxed">
                        {aiModalCanExplain
                          ? 'Click Explain Concept or type a custom question on the left to inspect this passage.'
                          : 'Ask a custom question on the left to view the AI explanation here.'}
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Footer */}
            <div className="flex items-center justify-between px-5 py-3.5 shrink-0 border-t border-neutral-800 bg-neutral-950/80">
              <button
                type="button"
                onClick={handlePinAiResponseAsNote}
                disabled={!aiModalResponse || aiModalLoading}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white text-xs font-bold transition-colors cursor-pointer"
                title={
                  aiModalAnnotationId
                    ? 'Save AI explanation directly to this highlight note'
                    : 'Save AI explanation as an annotation note'
                }
              >
                <StickyNote className="w-3.5 h-3.5" />
                <span>{aiModalAnnotationId ? 'Pin to Highlight Note' : 'Pin as Note'}</span>
              </button>

              <button
                type="button"
                onClick={() => setAiModalVisible(false)}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-neutral-800 hover:bg-sky-600 text-neutral-100 hover:text-white border border-neutral-700 hover:border-sky-500 transition-colors cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          7. MODAL: AI COPILOT SESSION HISTORY (DARK CALM ENTERPRISE)
         ===================================================================== */}
      {copilotShowHistory && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-neutral-950/75 backdrop-blur-sm p-3 sm:p-4"
          onClick={() => setCopilotShowHistory(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-neutral-900 border border-neutral-700 rounded-2xl w-full max-w-md shadow-2xl max-h-full flex flex-col overflow-hidden text-neutral-100 xeenaps-swal-show"
          >
            <div className="px-5 py-4 border-b border-neutral-800 flex items-center justify-between shrink-0 bg-neutral-900">
              <h3 className="text-base font-bold text-neutral-100 tracking-tight flex items-center gap-2">
                <History className="w-4 h-4 text-emerald-400" />
                <span>Session History</span>
              </h3>
              <button
                type="button"
                onClick={() => setCopilotShowHistory(false)}
                className="p-1.5 rounded-xl text-neutral-400 hover:text-neutral-100 hover:bg-neutral-800 transition-colors cursor-pointer"
                title="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 min-h-0 max-h-96 overflow-y-auto p-3 space-y-1.5">
              {copilotSavedSessions.length === 0 ? (
                <div className="py-10 text-center text-xs text-neutral-400">
                  No saved sessions yet.
                </div>
              ) : (
                copilotSavedSessions.map((sess) => {
                  const isSelected = copilotActiveSession?.id === sess.id;
                  return (
                    <div
                      key={sess.id}
                      onClick={() => void handleCopilotLoadSession(sess)}
                      className={`flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border cursor-pointer transition-colors ${
                        isSelected
                          ? 'bg-blue-600/20 border-blue-500/50 text-blue-100'
                          : 'bg-neutral-800/60 border-neutral-800 hover:bg-neutral-800 hover:border-neutral-700 text-neutral-200'
                      }`}
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <p className="text-xs font-semibold truncate">{sess.title}</p>
                        <p className="text-xs text-neutral-400 truncate">
                          {sess.sourceContext === 'pdf_copilot' ? 'PDF Reader' : 'Library'} · {sess.messageCount} msgs
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleCopilotDeleteSession(sess);
                        }}
                        className="p-1.5 rounded-lg text-neutral-400 hover:text-rose-400 hover:bg-neutral-700 shrink-0 cursor-pointer"
                        title="Delete Session"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })
              )}
            </div>

            <div className="flex items-center justify-end px-5 py-3.5 shrink-0 border-t border-neutral-800 bg-neutral-950/70">
              <button
                type="button"
                onClick={() => setCopilotShowHistory(false)}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-neutral-700 hover:bg-sky-600 text-neutral-100 hover:text-white border border-neutral-600 hover:border-sky-500 transition-colors cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default InteractivePdfViewer;
