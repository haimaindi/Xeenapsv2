import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { DocumentViewerLoader } from '@ui/components/common/loaders';
import {
  ChevronLeft,
  ChevronRight,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Underline,
  StickyNote,
  Trash2,
  Copy,
  Search,
  X,
  MessageSquare,
  BookOpen,
  Download,
  Save,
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
  ChevronUp,
  ChevronDown,
  GripVertical,
  Edit3,
  Check,
  FolderOpen,
  AlertCircle,
  History,
  Bookmark,
  StopCircle,
  Presentation,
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
  AnnotationAttachment,
  ConsultationSession,
  ConsultationMessage,
} from '@logic/types';
import {
  fetchAnnotationsForLibrary,
  syncAnnotationsBatchWithDetails,
  createSafeUuid,
} from '@logic/services/annotationSupabaseService';
import {
  explainHighlightedConcept,
  askPdfDocumentAi,
  askCustomQueryOnHighlight,
} from '@logic/services/geminiService';
import {
  fetchCollectionConsultationSessions,
  saveConsultationSession,
  loadConsultationSessionTranscript,
  deleteConsultationSession,
  streamPdfCopilotReply,
} from '@logic/services/ConsultationService';
import { formatUserSafeAiError } from '@logic/utils/aiErrorUtils';
import { AcademicRichText } from '@ui/components/common/AcademicRichText';
import {
  getAnnotationCommentItems,
  getAnnotationMediaItems,
  getContrastTextColor,
  htmlToReadableLines,
  exportAnnotationsMarkdownFile,
} from '@modules/pdf-reader/utils/pdfExportUtils';
import {
  ParsedDocxDocument,
  ParsedPptxDeck,
  OfficeChunkItem,
  parseDocxArrayBuffer,
  parsePptxArrayBuffer,
  buildOfficeAiContext,
} from './utils/officeParserUtils';

export interface InteractiveOfficeViewerProps {
  source: File | string | ArrayBuffer;
  kind: 'docx' | 'pptx';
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
  { name: 'Purple', hex: '#8B5CF6', borderHex: '#7C3AED' },
];

const DEFAULT_HIGHLIGHT_COLOR = PRESET_COLORS[0].hex;

const resolveHighlightColor = (candidate?: string | null): string => {
  const trimmed = String(candidate || '').trim();
  return /^#[0-9a-fA-F]{6}$/.test(trimmed) ? trimmed : DEFAULT_HIGHLIGHT_COLOR;
};

const getYoutubeEmbedUrl = (url: string): string | null => {
  if (!url) return null;
  const regExp = /^.*(youtu\.be\/|v\/|u\/\w\/|embed\/|watch\?v=|&v=|shorts\/)([^#&?]*).*/;
  const match = url.match(regExp);
  const videoId = match && match[2].length === 11 ? match[2] : null;
  return videoId ? `https://www.youtube.com/embed/${videoId}?rel=0&modestbranding=1` : null;
};

const isImageUrl = (url: string): boolean => {
  if (!url) return false;
  const lower = url.toLowerCase();
  return (
    lower.includes('image') ||
    /\.(jpg|jpeg|png|gif|webp|svg|bmp|avif)(\?|$)/i.test(lower) ||
    lower.startsWith('data:image/')
  );
};

const isVideoUrl = (url: string): boolean => {
  if (!url) return false;
  return (
    getYoutubeEmbedUrl(url) !== null ||
    /\.(mp4|webm|ogg|mov|avi)(\?|$)/i.test(url.toLowerCase()) ||
    url.toLowerCase().includes('vimeo.com')
  );
};

const sanitizeBaseFileName = (title: string): string => {
  const clean = (title || 'document')
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, '')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '');
  return clean ? clean.slice(0, 80) : 'document';
};

interface OfficeSearchMatch {
  unitNumber: number;
  matchIndexInUnit: number;
}

interface ChatMessage {
  id: string;
  sender: 'user' | 'ai';
  text: string;
  timestamp: string;
  pageNumber?: number;
}

interface ModalLevel2State {
  mode: 'add' | 'view' | 'edit';
  itemType: 'comment' | 'link' | 'image' | 'video';
  attachmentId?: string;
}

const renderHighlightedText = (text: string, query: string): React.ReactNode => {
  const trimmed = query.trim();
  if (!trimmed || trimmed.length < 2 || !text) return text;
  const escaped = trimmed.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(`(${escaped})`, 'gi');
  const parts = text.split(regex);
  if (parts.length <= 1) return text;
  const lowerNeedle = trimmed.toLowerCase();
  return parts.map((part, idx) =>
    part.toLowerCase() === lowerNeedle ? (
      <mark key={idx} data-office-hl="true" className="bg-amber-300 text-slate-950 px-0.5 rounded-sm">
        {part}
      </mark>
    ) : (
      <React.Fragment key={idx}>{part}</React.Fragment>
    )
  );
};

export const InteractiveOfficeViewer: React.FC<InteractiveOfficeViewerProps> = ({
  source,
  kind,
  title = 'Document',
  libraryId = 'sandbox-default',
  initialPage,
  targetQuote,
  targetTopic,
  onClose,
  onAnnotationChange,
}) => {
  const { isCompact } = useViewport();
  const isPptx = kind === 'pptx';

  // Document State
  const [rawBuffer, setRawBuffer] = useState<ArrayBuffer | null>(null);
  const [docxDoc, setDocxDoc] = useState<ParsedDocxDocument | null>(null);
  const [pptxDeck, setPptxDeck] = useState<ParsedPptxDeck | null>(null);
  const [currentUnit, setCurrentUnit] = useState<number>(1);
  const [jumpUnitInput, setJumpUnitInput] = useState<string>('1');
  const [zoom, setZoom] = useState<number>(() => (isCompact ? 0.9 : 1.0));
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Full-Document Search State
  const [isSearchOpen, setIsSearchOpen] = useState<boolean>(false);
  const [docSearchQuery, setDocSearchQuery] = useState<string>('');
  const [searchMatches, setSearchMatches] = useState<OfficeSearchMatch[]>([]);
  const [activeSearchIndex, setActiveSearchIndex] = useState<number>(-1);
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Notes & Annotations State (persisted via library_annotations with empty rects)
  const [activeColor, setActiveColor] = useState<string>(DEFAULT_HIGHLIGHT_COLOR);
  const [showColorMenu, setShowColorMenu] = useState<boolean>(false);
  const [colorMenuPos, setColorMenuPos] = useState<{ top: string; left: string } | null>(null);
  const [annotations, setAnnotations] = useState<PdfAnnotation[]>([]);
  const [selectedAnnotation, setSelectedAnnotation] = useState<PdfAnnotation | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(!isCompact);
  const [sidebarTab, setSidebarTab] = useState<'annotations' | 'ai'>('annotations');
  const [searchFilter, setSearchFilter] = useState<string>('');
  const [colorFilter, setColorFilter] = useState<string | null>(null);
  const [isDirty, setIsDirty] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState<boolean>(false);

  // Reference Capsule State (Deep-link quote highlight)
  const [activeReferenceHighlight, setActiveReferenceHighlight] = useState<{
    unitNumber: number;
    label: string;
    quote: string;
  } | null>(null);

  // Floating Text Selection Popover State
  const [selectionBox, setSelectionBox] = useState<{
    visible: boolean;
    x: number;
    y: number;
    text: string;
  } | null>(null);
  const [showSelectionColorMenu, setShowSelectionColorMenu] = useState<boolean>(false);

  // Export Menu State
  const [showExportMenu, setShowExportMenu] = useState<boolean>(false);
  const [exportMenuPos, setExportMenuPos] = useState<{ top: string; left: string } | null>(null);
  const [isExporting, setIsExporting] = useState<boolean>(false);

  // Notes Overview & Level 2 Modal State
  const [overviewModalAnnotation, setOverviewModalAnnotation] = useState<PdfAnnotation | null>(null);
  const [showAddDropup, setShowAddDropup] = useState<boolean>(false);
  const [draggedAnnotId, setDraggedAnnotId] = useState<string | null>(null);
  const [dragOverAnnotId, setDragOverAnnotId] = useState<string | null>(null);
  const [draggedAttId, setDraggedAttId] = useState<string | null>(null);
  const [dragOverAttId, setDragOverAttId] = useState<string | null>(null);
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
  const [aiModalUnitNumber, setAiModalUnitNumber] = useState<number>(1);
  const [aiModalCustomQuestion, setAiModalCustomQuestion] = useState<string>('');
  const [aiModalResponse, setAiModalResponse] = useState<string>('');
  const [aiModalLoading, setAiModalLoading] = useState<boolean>(false);
  const [aiModalCopied, setAiModalCopied] = useState<boolean>(false);

  // Copilot Chat State
  const createWelcomeChatMessage = useCallback(
    (): ChatMessage => ({
      id: 'welcome',
      sender: 'ai',
      text: `Hello! I am Xeenaps AI Research Copilot for this ${isPptx ? 'presentation deck' : 'Word document'}. Ask about key concepts, arguments, methods, or summarize any section.`,
      timestamp: new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }),
    }),
    [isPptx]
  );

  const [chatMessages, setChatMessages] = useState<ChatMessage[]>(() => [createWelcomeChatMessage()]);
  const [chatInput, setChatInput] = useState<string>('');
  const [chatLoading, setChatLoading] = useState<boolean>(false);
  const [copilotActiveSession, setCopilotActiveSession] = useState<ConsultationSession | null>(null);
  const [copilotSavedCount, setCopilotSavedCount] = useState<number>(0);
  const [copilotSavedSessions, setCopilotSavedSessions] = useState<ConsultationSession[]>([]);
  const [copilotShowHistory, setCopilotShowHistory] = useState<boolean>(false);
  const [copilotSaving, setCopilotSaving] = useState<boolean>(false);
  const copilotAbortRef = useRef<AbortController | null>(null);

  // Refs
  const viewportScrollRef = useRef<HTMLDivElement>(null);
  const stageContainerRef = useRef<HTMLDivElement>(null);
  const docxBodyRef = useRef<HTMLDivElement>(null);
  const chatBottomRef = useRef<HTMLDivElement>(null);
  const contentEditableRef = useRef<HTMLDivElement>(null);
  const selectionPopoverRef = useRef<HTMLDivElement>(null);
  const selectionColorMenuRef = useRef<HTMLDivElement>(null);
  const colorMenuRef = useRef<HTMLDivElement>(null);
  const colorButtonRef = useRef<HTMLButtonElement>(null);
  const colorMenuPortalRef = useRef<HTMLDivElement>(null);
  const exportMenuRef = useRef<HTMLDivElement>(null);
  const exportButtonRef = useRef<HTMLButtonElement>(null);
  const exportMenuPortalRef = useRef<HTMLDivElement>(null);
  const addDropupRef = useRef<HTMLDivElement>(null);
  const aiQuestionTextareaRef = useRef<HTMLTextAreaElement>(null);
  const annotationsRef = useRef<PdfAnnotation[]>(annotations);

  const handlePinchStart = useCallback(() => {
    setSelectionBox(null);
    setShowSelectionColorMenu(false);
    window.getSelection()?.removeAllRanges();
  }, []);

  const { isPinchingRef, justPinchedUntilRef } = usePinchZoom({
    viewportRef: viewportScrollRef,
    contentRef: stageContainerRef,
    currentScale: zoom,
    minScale: 0.65,
    maxScale: 1.8,
    onCommitScale: setZoom,
    onPinchStart: handlePinchStart,
    enabled: !loading,
  });

  useEffect(() => {
    annotationsRef.current = annotations;
  }, [annotations]);

  const totalUnits = useMemo(() => {
    if (isPptx) return Math.max(1, pptxDeck?.totalSlides || 1);
    return Math.max(1, docxDoc?.headings.length || 1);
  }, [isPptx, pptxDeck?.totalSlides, docxDoc?.headings.length]);

  const officeUnits = useMemo<OfficeChunkItem[]>(() => {
    if (isPptx && pptxDeck) {
      return pptxDeck.slides.map((s) => ({
        unitNumber: s.slideNumber,
        label: `Slide ${s.slideNumber}: ${s.title}`,
        text: s.fullText,
      }));
    }
    if (!isPptx && docxDoc) {
      // Chunk plain text into readable ~2500-char segments indexed sequentially
      const paragraphs = docxDoc.paragraphs;
      if (paragraphs.length === 0) {
        return [{ unitNumber: 1, label: 'Section 1', text: docxDoc.plainText }];
      }
      const chunks: OfficeChunkItem[] = [];
      let buffer = '';
      let idx = 1;
      for (const p of paragraphs) {
        if ((buffer + '\n' + p).length > 2400 && buffer.length > 0) {
          chunks.push({ unitNumber: idx, label: `Section ${idx}`, text: buffer.trim() });
          idx++;
          buffer = p;
        } else {
          buffer = buffer ? `${buffer}\n${p}` : p;
        }
      }
      if (buffer.trim()) {
        chunks.push({ unitNumber: idx, label: `Section ${idx}`, text: buffer.trim() });
      }
      return chunks;
    }
    return [];
  }, [isPptx, pptxDeck, docxDoc]);

  const nonWelcomeCopilotMessages = useMemo(
    () => chatMessages.filter((m) => m.id !== 'welcome'),
    [chatMessages]
  );

  const isCopilotDirty = useMemo(() => {
    if (nonWelcomeCopilotMessages.length === 0) return false;
    if (!copilotActiveSession) return true;
    return nonWelcomeCopilotMessages.length !== copilotSavedCount;
  }, [nonWelcomeCopilotMessages.length, copilotActiveSession, copilotSavedCount]);

  // Load consultation history
  useEffect(() => {
    let cancelled = false;
    if (!libraryId) return;
    fetchCollectionConsultationSessions(libraryId).then((res) => {
      if (!cancelled) {
        setCopilotSavedSessions(res.items);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [libraryId]);

  useEffect(() => {
    return () => {
      copilotAbortRef.current?.abort();
    };
  }, []);

  // Load annotations on mount / libraryId change
  useEffect(() => {
    let mounted = true;
    const loadAnnotations = async () => {
      try {
        const data = await fetchAnnotationsForLibrary(libraryId);
        if (mounted) {
          setAnnotations(data);
          if (onAnnotationChange) onAnnotationChange(data);
          setIsDirty(false);
        }
      } catch (err) {
        console.warn('[OfficeViewer] Failed to load notes:', err);
      }
    };
    loadAnnotations();
    return () => {
      mounted = false;
    };
  }, [libraryId]);

  // Parse DOCX or PPTX source ArrayBuffer
  useEffect(() => {
    let cancelled = false;
    let activeRevoke: (() => void) | null = null;

    setLoading(true);
    setErrorMessage(null);
    setDocxDoc(null);
    setPptxDeck(null);
    setActiveReferenceHighlight(null);

    const loadOfficeSource = async () => {
      try {
        let buffer: ArrayBuffer;
        if (source instanceof File) {
          buffer = await source.arrayBuffer();
        } else if (source instanceof ArrayBuffer) {
          buffer = source.slice(0);
        } else if (typeof source === 'string') {
          const res = await fetch(source);
          if (!res.ok) throw new Error(`HTTP ${res.status}: Failed to fetch document.`);
          buffer = await res.arrayBuffer();
        } else {
          throw new Error('Unsupported document source.');
        }

        if (cancelled) return;
        setRawBuffer(buffer);

        if (kind === 'pptx') {
          const deck = await parsePptxArrayBuffer(buffer);
          if (cancelled) {
            deck.revokeUrls();
            return;
          }
          activeRevoke = deck.revokeUrls;
          if (deck.totalSlides === 0) {
            throw new Error('No slides found inside this PowerPoint presentation.');
          }
          setPptxDeck(deck);

          // Resolve starting slide from targetQuote or initialPage
          let startSlide = initialPage && initialPage >= 1 && initialPage <= deck.totalSlides ? initialPage : 1;
          if (targetQuote && targetQuote.trim().length >= 8) {
            const needle = targetQuote.trim().toLowerCase().slice(0, 80);
            const matchedSlide = deck.slides.find((s) => s.fullText.toLowerCase().includes(needle));
            if (matchedSlide) startSlide = matchedSlide.slideNumber;
            setActiveReferenceHighlight({
              unitNumber: startSlide,
              label: targetTopic || 'Referenced Passage',
              quote: targetQuote,
            });
          } else if (targetTopic) {
            setActiveReferenceHighlight({
              unitNumber: startSlide,
              label: targetTopic,
              quote: '',
            });
          }
          setCurrentUnit(startSlide);
          setJumpUnitInput(String(startSlide));
        } else {
          const parsedDoc = await parseDocxArrayBuffer(buffer);
          if (cancelled) return;
          if (!parsedDoc.sanitizedHtml && !parsedDoc.plainText) {
            throw new Error('This Word document appears empty or unreadable.');
          }
          setDocxDoc(parsedDoc);
          setCurrentUnit(1);
          setJumpUnitInput('1');
          if (targetQuote || targetTopic) {
            setActiveReferenceHighlight({
              unitNumber: 1,
              label: targetTopic || 'Referenced Passage',
              quote: targetQuote || '',
            });
          }
        }
      } catch (err: any) {
        if (!cancelled) {
          console.error('[OfficeViewer] Parse error:', err);
          setErrorMessage(err?.message || `Failed to render ${kind.toUpperCase()} document.`);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void loadOfficeSource();

    return () => {
      cancelled = true;
      if (activeRevoke) activeRevoke();
    };
  }, [source, kind, initialPage, targetQuote, targetTopic]);

  // Dirty Navigation & Browser Reload Guard
  const isAnyDirty = isDirty || isCopilotDirty;
  useEffect(() => {
    (window as any).xeenapsIsDirty = isAnyDirty;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!isAnyDirty) return;
      e.preventDefault();
      e.returnValue = '';
    };
    if (isAnyDirty) window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      (window as any).xeenapsIsDirty = false;
    };
  }, [isAnyDirty]);

  // Auto-resize Ask AI question box
  useEffect(() => {
    const el = aiQuestionTextareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    const baseFont =
      typeof window !== 'undefined'
        ? parseFloat(getComputedStyle(document.documentElement).fontSize) || 16
        : 16;
    const clamped = Math.min(10 * baseFont, Math.max(3.25 * baseFont, el.scrollHeight));
    el.style.height = `${clamped / baseFont}rem`;
  }, [aiModalCustomQuestion, aiModalVisible]);

  // Initialize WYSIWYG Comment Editor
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

  // Light dismiss outside click
  useEffect(() => {
    const handleGlobalPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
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
  }, [showColorMenu, showExportMenu, showSelectionColorMenu, showAddDropup, selectionBox?.visible]);

  const commitAnnotationsChange = useCallback(
    (next: PdfAnnotation[]) => {
      setAnnotations(next);
      setIsDirty(true);
      if (onAnnotationChange) onAnnotationChange(next);
    },
    [onAnnotationChange]
  );

  const handleSaveAll = useCallback(async () => {
    if (isSaving) return;
    setIsSaving(true);
    try {
      const result = await syncAnnotationsBatchWithDetails(annotations, libraryId);
      setAnnotations(result.annotations);
      if (onAnnotationChange) onAnnotationChange(result.annotations);
      setIsDirty(false);
      if (result.success) {
        showXeenapsToast('success', 'All notes saved.');
      } else if (result.schemaOutOfSync) {
        showXeenapsToast(
          'warning',
          'Saved locally. Run Sync Database Schema in Setting > Database Sync to sync cloud database.'
        );
      } else {
        showXeenapsToast('warning', 'Saved locally; database sync deferred.');
      }
    } catch {
      showXeenapsToast('error', 'Failed to sync changes to server.');
    } finally {
      setIsSaving(false);
    }
  }, [annotations, libraryId, isSaving, onAnnotationChange]);

  const handleCopilotSaveSession = useCallback(async (): Promise<boolean> => {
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

  const handleSafeClose = useCallback(async () => {
    if (!isDirty && !isCopilotDirty) {
      if (onClose) onClose();
      return;
    }
    const warningMessage =
      isDirty && isCopilotDirty
        ? 'You have unsaved notes and an unsaved AI Copilot chat session. Save both or discard before closing?'
        : isCopilotDirty
        ? 'You have an unsaved AI Copilot chat session. Save to Consultation history or discard before closing?'
        : 'You have unsaved notes. Would you like to save before closing?';

    const res = await Swal.fire({
      ...XEENAPS_SWAL_CONFIG,
      title: 'Unsaved Changes',
      text: warningMessage,
      icon: 'warning',
      showCancelButton: true,
      showDenyButton: true,
      confirmButtonText: 'Save & Close',
      denyButtonText: 'Discard',
      cancelButtonText: 'Cancel',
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

  const handleJumpToUnit = useCallback(
    (unit: number) => {
      if (unit >= 1 && unit <= totalUnits) {
        setCurrentUnit(unit);
        setJumpUnitInput(String(unit));
        setSelectionBox(null);
        setShowSelectionColorMenu(false);
        setShowColorMenu(false);
        if (!isPptx && docxDoc?.headings[unit - 1]) {
          const targetHeadingId = docxDoc.headings[unit - 1].id;
          const el = document.getElementById(targetHeadingId);
          el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        } else if (viewportScrollRef.current) {
          viewportScrollRef.current.scrollTo({ top: 0, behavior: 'smooth' });
        }
      }
    },
    [totalUnits, isPptx, docxDoc]
  );

  // DOCX: Imperative search/quote highlight on pre-sanitized DOM container
  const applyDocxDomHighlight = useCallback((needle: string, targetMatchIdx: number) => {
    const root = docxBodyRef.current;
    if (!root) return 0;

    // Clear previous highlight marks
    root.querySelectorAll('mark[data-office-hl="true"]').forEach((markEl) => {
      const parent = markEl.parentNode;
      if (!parent) return;
      parent.replaceChild(document.createTextNode(markEl.textContent || ''), markEl);
      parent.normalize();
    });

    const cleanNeedle = needle.trim();
    if (!cleanNeedle || cleanNeedle.length < 2) return 0;

    const lowerNeedle = cleanNeedle.toLowerCase();
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const textNodes: Text[] = [];
    let current = walker.nextNode();
    while (current) {
      if ((current.nodeValue || '').toLowerCase().includes(lowerNeedle)) {
        textNodes.push(current as Text);
      }
      current = walker.nextNode();
    }

    let globalIdx = 0;
    let activeMark: HTMLElement | null = null;

    for (const textNode of textNodes) {
      const text = textNode.nodeValue || '';
      const lower = text.toLowerCase();
      let cursor = 0;
      const frag = document.createDocumentFragment();
      while (cursor < text.length) {
        const found = lower.indexOf(lowerNeedle, cursor);
        if (found === -1) {
          frag.appendChild(document.createTextNode(text.slice(cursor)));
          break;
        }
        if (found > cursor) {
          frag.appendChild(document.createTextNode(text.slice(cursor, found)));
        }
        const mark = document.createElement('mark');
        mark.setAttribute('data-office-hl', 'true');
        const isCurrent = globalIdx === targetMatchIdx;
        mark.className = isCurrent
          ? 'bg-amber-400 text-slate-950 px-0.5 rounded-sm ring-2 ring-blue-500'
          : 'bg-yellow-200 text-slate-950 px-0.5 rounded-sm';
        mark.textContent = text.slice(found, found + cleanNeedle.length);
        if (isCurrent) activeMark = mark;
        frag.appendChild(mark);
        globalIdx++;
        cursor = found + cleanNeedle.length;
      }
      textNode.parentNode?.replaceChild(frag, textNode);
    }

    if (activeMark) {
      (activeMark as HTMLElement).scrollIntoView({ behavior: 'smooth', block: 'center' });
    }

    return globalIdx;
  }, []);

  // Apply DOCX initial targetQuote scroll & highlight after DOM renders
  useEffect(() => {
    if (isPptx || !docxDoc || !activeReferenceHighlight?.quote) return;
    const snippet = activeReferenceHighlight.quote.trim().slice(0, 72);
    const timer = setTimeout(() => {
      applyDocxDomHighlight(snippet, 0);
    }, 120);
    return () => clearTimeout(timer);
  }, [isPptx, docxDoc, activeReferenceHighlight?.quote, applyDocxDomHighlight]);

  // Execute live full-document search
  const executeSearch = useCallback(
    (rawQuery: string) => {
      const needle = rawQuery.trim().toLowerCase();
      if (!needle || needle.length < 2) {
        setSearchMatches([]);
        setActiveSearchIndex(-1);
        if (!isPptx) applyDocxDomHighlight('', -1);
        return;
      }

      if (isPptx && pptxDeck) {
        const found: OfficeSearchMatch[] = [];
        for (const slide of pptxDeck.slides) {
          const textLower = slide.fullText.toLowerCase();
          let pos = 0;
          let count = 0;
          while (pos <= textLower.length - needle.length) {
            const idx = textLower.indexOf(needle, pos);
            if (idx === -1) break;
            found.push({ unitNumber: slide.slideNumber, matchIndexInUnit: count });
            count++;
            pos = idx + Math.max(1, needle.length);
          }
        }
        setSearchMatches(found);
        if (found.length > 0) {
          let targetIdx = found.findIndex((m) => m.unitNumber >= currentUnit);
          if (targetIdx === -1) targetIdx = 0;
          setActiveSearchIndex(targetIdx);
          handleJumpToUnit(found[targetIdx].unitNumber);
        } else {
          setActiveSearchIndex(-1);
        }
      } else if (!isPptx && docxDoc) {
        const count = applyDocxDomHighlight(rawQuery.trim(), 0);
        const found: OfficeSearchMatch[] = Array.from({ length: count }, (_, idx) => ({
          unitNumber: 1,
          matchIndexInUnit: idx,
        }));
        setSearchMatches(found);
        setActiveSearchIndex(count > 0 ? 0 : -1);
      }
    },
    [isPptx, pptxDeck, docxDoc, currentUnit, handleJumpToUnit, applyDocxDomHighlight]
  );

  const handleNavigateSearchMatch = useCallback(
    (direction: 'next' | 'prev') => {
      if (searchMatches.length === 0) return;
      const nextIdx =
        direction === 'next'
          ? (activeSearchIndex + 1) % searchMatches.length
          : (activeSearchIndex - 1 + searchMatches.length) % searchMatches.length;
      setActiveSearchIndex(nextIdx);
      const target = searchMatches[nextIdx];
      if (isPptx) {
        if (target && target.unitNumber !== currentUnit) {
          handleJumpToUnit(target.unitNumber);
        }
      } else {
        applyDocxDomHighlight(docSearchQuery.trim(), nextIdx);
      }
    },
    [searchMatches, activeSearchIndex, isPptx, currentUnit, handleJumpToUnit, applyDocxDomHighlight, docSearchQuery]
  );

  useEffect(() => {
    if (!isSearchOpen) return;
    const timer = setTimeout(() => {
      executeSearch(docSearchQuery);
    }, 200);
    return () => clearTimeout(timer);
  }, [docSearchQuery, isSearchOpen]);

  // Global keyboard shortcuts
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
        void handleSaveAll();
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
        if (showColorMenu || showExportMenu) {
          setShowColorMenu(false);
          setShowExportMenu(false);
          return;
        }
        if (selectionBox?.visible) {
          window.getSelection()?.removeAllRanges();
          setSelectionBox(null);
          return;
        }
        if (isSearchOpen) {
          setIsSearchOpen(false);
          setDocSearchQuery('');
          setSearchMatches([]);
          setActiveSearchIndex(-1);
          if (!isPptx) applyDocxDomHighlight('', -1);
          return;
        }
        void handleSafeClose();
        return;
      }

      if (isEditable) return;

      const hasBlockingModal =
        Boolean(level2Modal) ||
        aiModalVisible ||
        Boolean(overviewModalAnnotation) ||
        copilotShowHistory ||
        Boolean(document.querySelector('.swal2-container'));

      if (!hasBlockingModal && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (isPptx && e.key === 'ArrowRight' && currentUnit < totalUnits) {
          e.preventDefault();
          handleJumpToUnit(currentUnit + 1);
          return;
        }
        if (isPptx && e.key === 'ArrowLeft' && currentUnit > 1) {
          e.preventDefault();
          handleJumpToUnit(currentUnit - 1);
          return;
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    handleSaveAll,
    handleSafeClose,
    handleJumpToUnit,
    level2Modal,
    aiModalVisible,
    showAddDropup,
    overviewModalAnnotation,
    showColorMenu,
    showExportMenu,
    selectionBox?.visible,
    isSearchOpen,
    isPptx,
    currentUnit,
    totalUnits,
    copilotShowHistory,
    applyDocxDomHighlight,
  ]);

  // Text selection popover capture
  const handleMouseUpTextSelection = () => {
    if (isPinchingRef.current || Date.now() < justPinchedUntilRef.current) return;
    if (loading || !stageContainerRef.current) return;
    setTimeout(() => {
      const selection = window.getSelection();
      if (!selection || selection.isCollapsed) {
        setSelectionBox(null);
        setShowSelectionColorMenu(false);
        return;
      }
      const selectedText = selection.toString().trim();
      if (!selectedText || selectedText.length < 2) {
        setSelectionBox(null);
        setShowSelectionColorMenu(false);
        return;
      }
      const range = selection.getRangeAt(0);
      if (!stageContainerRef.current?.contains(range.commonAncestorContainer)) {
        setSelectionBox(null);
        return;
      }
      const rect = range.getBoundingClientRect();
      const stageRect = stageContainerRef.current.getBoundingClientRect();
      const x = Math.min(Math.max(120, rect.left + rect.width / 2 - stageRect.left), stageRect.width - 120);
      const y = Math.max(48, rect.top - stageRect.top);
      setSelectionBox({
        visible: true,
        x,
        y,
        text: selectedText,
      });
    }, 10);
  };

  const handleCreateQuoteNote = (colorHex?: string): PdfAnnotation | null => {
    if (!selectionBox || !selectionBox.text) return null;
    const resolvedColor = resolveHighlightColor(colorHex || activeColor);
    const newAnnot: PdfAnnotation = {
      id: createSafeUuid(),
      libraryId,
      pageNumber: isPptx ? currentUnit : 1,
      type: 'highlight',
      color: resolvedColor,
      rects: [],
      selectedText: selectionBox.text,
      comment: '',
      attachments: [],
      tags: [],
      createdAt: new Date().toISOString(),
    };
    const next = [...annotationsRef.current, newAnnot];
    commitAnnotationsChange(next);
    setSelectedAnnotation(newAnnot);
    window.getSelection()?.removeAllRanges();
    setSelectionBox(null);
    setShowSelectionColorMenu(false);
    return newAnnot;
  };

  // Drag-drop reorder Notes
  const handleDropAnnot = (e: React.DragEvent, targetId: string) => {
    e.preventDefault();
    if (!draggedAnnotId || draggedAnnotId === targetId) {
      setDraggedAnnotId(null);
      setDragOverAnnotId(null);
      return;
    }
    const list = [...annotationsRef.current];
    const fromIdx = list.findIndex((a) => a.id === draggedAnnotId);
    const toIdx = list.findIndex((a) => a.id === targetId);
    if (fromIdx !== -1 && toIdx !== -1) {
      const [moved] = list.splice(fromIdx, 1);
      list.splice(toIdx, 0, moved);
      commitAnnotationsChange(list);
    }
    setDraggedAnnotId(null);
    setDragOverAnnotId(null);
  };

  const handleDropAtt = (e: React.DragEvent, targetId: string) => {
    e.preventDefault();
    if (!overviewModalAnnotation || !draggedAttId || draggedAttId === targetId) {
      setDraggedAttId(null);
      setDragOverAttId(null);
      return;
    }
    const list = [...(overviewModalAnnotation.attachments || [])];
    const fromIdx = list.findIndex((a) => a.id === draggedAttId);
    const toIdx = list.findIndex((a) => a.id === targetId);
    if (fromIdx !== -1 && toIdx !== -1) {
      const [moved] = list.splice(fromIdx, 1);
      list.splice(toIdx, 0, moved);
      const updatedAnnot = { ...overviewModalAnnotation, attachments: list };
      commitAnnotationsChange(annotationsRef.current.map((a) => (a.id === updatedAnnot.id ? updatedAnnot : a)));
      setOverviewModalAnnotation(updatedAnnot);
    }
    setDraggedAttId(null);
    setDragOverAttId(null);
  };

  const handleDeleteAnnotation = async (id: string) => {
    const ok = await showXeenapsDeleteConfirm(1);
    if (!ok) return;
    const next = annotationsRef.current.filter((a) => a.id !== id);
    commitAnnotationsChange(next);
    if (selectedAnnotation?.id === id) setSelectedAnnotation(null);
    if (overviewModalAnnotation?.id === id) {
      setOverviewModalAnnotation(null);
      setLevel2Modal(null);
    }
  };

  const handleGoToAnnotation = (annot: PdfAnnotation) => {
    setSelectedAnnotation(annot);
    if (isPptx) {
      handleJumpToUnit(Math.max(1, Math.min(totalUnits, annot.pageNumber || 1)));
    } else if (annot.selectedText) {
      applyDocxDomHighlight(annot.selectedText.slice(0, 72), 0);
    }
  };

  const handleOpenOverviewModal = (annot: PdfAnnotation) => {
    setSelectedAnnotation(annot);
    setOverviewModalAnnotation(annot);
    setShowAddDropup(false);
    setLevel2Modal(null);
  };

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

  const handleExecFormat = (command: string, value: string = '') => {
    if (contentEditableRef.current) {
      contentEditableRef.current.focus();
      document.execCommand(command, false, value);
      setInputCommentText(contentEditableRef.current.innerHTML);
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
            id: `att_legacy_${Date.now()}`,
            type: 'comment',
            content: legacyComment,
          });
        }
        updatedAnnot.comment = '';
        currentAttachments.push({
          id: `att_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
          type: 'comment',
          content: finalHtml.trim(),
          title: inputAttachmentTitle.trim() || undefined,
        });
      } else if (level2Modal.attachmentId) {
        const idx = currentAttachments.findIndex((a) => a.id === level2Modal.attachmentId);
        if (idx !== -1) {
          currentAttachments[idx] = {
            ...currentAttachments[idx],
            content: finalHtml.trim(),
            title: inputAttachmentTitle.trim() || undefined,
          };
        }
      } else {
        updatedAnnot.comment = finalHtml.trim();
      }
      updatedAnnot.attachments = currentAttachments;
    } else {
      if (!inputAttachmentUrl.trim()) return;
      if (level2Modal.mode === 'add') {
        currentAttachments.push({
          id: `att_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
          type: level2Modal.itemType,
          url: inputAttachmentUrl.trim(),
          title: inputAttachmentTitle.trim() || undefined,
        });
      } else if (level2Modal.attachmentId) {
        const idx = currentAttachments.findIndex((a) => a.id === level2Modal.attachmentId);
        if (idx !== -1) {
          currentAttachments[idx] = {
            ...currentAttachments[idx],
            url: inputAttachmentUrl.trim(),
            title: inputAttachmentTitle.trim() || undefined,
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
    commitAnnotationsChange(annotationsRef.current.map((a) => (a.id === updatedAnnot.id ? updatedAnnot : a)));
    setOverviewModalAnnotation(updatedAnnot);
    setLevel2Modal(null);
  };

  // Ask AI execution
  const handleExecuteAskAi = async (mode: 'explain' | 'custom') => {
    setAiModalLoading(true);
    setAiModalResponse('');
    setAiModalCopied(false);
    try {
      const unitNum = aiModalUnitNumber || currentUnit;
      const question = aiModalCustomQuestion.trim();
      const ctx = buildOfficeAiContext(
        officeUnits,
        unitNum,
        question || aiModalText,
        title,
        kind
      );

      let response = '';
      if (mode === 'explain' && aiModalCanExplain && aiModalText.trim()) {
        response = await explainHighlightedConcept(aiModalText, ctx.surroundingContext, {
          preamble: ctx.preamble,
          docTitle: title,
        });
      } else if (mode === 'custom' && question) {
        if (aiModalText.trim()) {
          response = await askCustomQueryOnHighlight(
            question,
            aiModalText,
            ctx.surroundingContext,
            title,
            { preamble: ctx.preamble }
          );
        } else {
          response = await askPdfDocumentAi(question, ctx.documentContext, title, {
            preamble: ctx.preamble,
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
      commitAnnotationsChange(annotationsRef.current.map((a) => (a.id === existingAnnot.id ? updatedAnnot : a)));
      setSelectedAnnotation(updatedAnnot);
      if (overviewModalAnnotation?.id === existingAnnot.id) {
        setOverviewModalAnnotation(updatedAnnot);
      }
      setAiModalVisible(false);
      showXeenapsToast('success', 'AI explanation saved to note.');
      return;
    }

    const newAnnotation: PdfAnnotation = {
      id: createSafeUuid(),
      libraryId,
      pageNumber: aiModalUnitNumber || (isPptx ? currentUnit : 1),
      type: aiModalCanExplain && aiModalText ? 'highlight' : 'note',
      color: resolveHighlightColor(activeColor),
      rects: [],
      selectedText: aiModalCanExplain && aiModalText ? aiModalText : '',
      comment: aiModalResponse,
      attachments: [],
      tags: [],
      createdAt: new Date().toISOString(),
    };
    commitAnnotationsChange([...annotationsRef.current, newAnnotation]);
    setSelectedAnnotation(newAnnotation);
    setAiModalVisible(false);
    showXeenapsToast('success', 'Explanation pinned as note.');
  };

  // Copilot Chat Handlers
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
    if (decision === 'save') return await handleCopilotSaveSession();
    return true;
  }, [chatLoading, isCopilotDirty, handleCopilotSaveSession]);

  const handleCopilotNewChat = async () => {
    if (nonWelcomeCopilotMessages.length === 0 && !copilotActiveSession) {
      setCopilotShowHistory(false);
      return;
    }
    if (!(await confirmCopilotUnsavedBeforeSwitch())) return;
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
    if (!(await confirmCopilotUnsavedBeforeSwitch())) return;
    const loaded = await loadConsultationSessionTranscript(session);
    setCopilotActiveSession(session);
    setCopilotSavedCount(loaded.length);
    setChatMessages(loaded.length > 0 ? loaded : [createWelcomeChatMessage()]);
    setCopilotShowHistory(false);
  };

  const handleCopilotDeleteSession = async (session: ConsultationSession) => {
    if (!(await showXeenapsDeleteConfirm(1))) return;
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
      pageNumber: currentUnit,
    };
    const aiMsgId = `ai_${Date.now() + 1}`;
    const aiPlaceholder: ChatMessage = {
      id: aiMsgId,
      sender: 'ai',
      text: '',
      timestamp: nowTime,
      pageNumber: currentUnit,
    };

    setChatMessages((prev) => [...prev, userMsg, aiPlaceholder]);
    setChatInput('');
    setChatLoading(true);
    const controller = new AbortController();
    copilotAbortRef.current = controller;

    try {
      const ctx = buildOfficeAiContext(
        officeUnits,
        currentUnit,
        promptText,
        title,
        kind,
        priorHistory
      );

      const finalReply = await streamPdfCopilotReply({
        title,
        preamble: ctx.preamble,
        documentContext: ctx.documentContext,
        conversationHistory: ctx.conversationHistory,
        question: promptText,
        signal: controller.signal,
        onChunk: (_delta, accumulated) => {
          setChatMessages((prev) =>
            prev.map((m) => (m.id === aiMsgId ? { ...m, text: accumulated } : m))
          );
        },
      });

      setChatMessages((prev) =>
        prev.map((m) =>
          m.id === aiMsgId
            ? {
                ...m,
                text: finalReply || 'Unable to generate a response for this section.',
                timestamp: new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }),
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
              ? { ...m, text: m.text ? `${m.text}\n\n*(Generation stopped)*` : '*(Generation stopped)*' }
              : m
          )
        );
      } else {
        setChatMessages((prev) =>
          prev.map((m) =>
            m.id === aiMsgId
              ? { ...m, text: formatUserSafeAiError(err, 'Unable to reach AI Copilot right now.') }
              : m
          )
        );
      }
    } finally {
      if (copilotAbortRef.current === controller) copilotAbortRef.current = null;
      setChatLoading(false);
    }
  };

  // Download Original Office File (or Export Notes Markdown)
  const handleDownloadOriginalFile = async () => {
    setShowExportMenu(false);
    setIsExporting(true);
    try {
      let bytes = rawBuffer;
      if (!bytes) {
        if (source instanceof File) bytes = await source.arrayBuffer();
        else if (source instanceof ArrayBuffer) bytes = source.slice(0);
        else if (typeof source === 'string') {
          const res = await fetch(source);
          if (!res.ok) throw new Error('Failed to fetch original file.');
          bytes = await res.arrayBuffer();
        }
      }
      if (!bytes) throw new Error('Document bytes unavailable.');
      const mime =
        kind === 'pptx'
          ? 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
          : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
      const blob = new Blob([bytes], { type: mime });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${sanitizeBaseFileName(title)}.${kind}`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      showXeenapsToast('success', `Original ${kind.toUpperCase()} downloaded.`);
    } catch (err: any) {
      showXeenapsToast('error', err?.message || `Failed to download ${kind.toUpperCase()} file.`);
    } finally {
      setIsExporting(false);
    }
  };

  const handleExportMarkdown = () => {
    setShowExportMenu(false);
    exportAnnotationsMarkdownFile(annotations, title);
    showXeenapsToast('success', 'Notes exported as Markdown.');
  };

  const toggleColorDropdown = () => {
    if (!showColorMenu && colorButtonRef.current) {
      const rect = colorButtonRef.current.getBoundingClientRect();
      setColorMenuPos({
        top: `${rect.bottom + 8}px`,
        left: `${Math.min(window.innerWidth - 176, Math.max(8, rect.right - 160))}px`,
      });
    }
    setShowExportMenu(false);
    setShowColorMenu((prev) => !prev);
  };

  const toggleExportDropdown = () => {
    if (!showExportMenu && exportButtonRef.current) {
      const rect = exportButtonRef.current.getBoundingClientRect();
      setExportMenuPos({
        top: `${rect.bottom + 8}px`,
        left: `${Math.min(window.innerWidth - 232, Math.max(8, rect.right - 224))}px`,
      });
    }
    setShowColorMenu(false);
    setShowExportMenu((prev) => !prev);
  };

  const filteredAnnotations = useMemo(() => {
    return annotations.filter((a) => {
      const commentsText = getAnnotationCommentItems(a)
        .map((c) => `${c.title || ''} ${htmlToReadableLines(c.content).join(' ')}`)
        .join(' ')
        .toLowerCase();
      const matchesSearch =
        !searchFilter ||
        (a.selectedText || '').toLowerCase().includes(searchFilter.toLowerCase()) ||
        commentsText.includes(searchFilter.toLowerCase());
      const matchesColor = !colorFilter || a.color === colorFilter;
      return matchesSearch && matchesColor;
    });
  }, [annotations, searchFilter, colorFilter]);

  const activeSlide = useMemo(() => {
    if (!isPptx || !pptxDeck) return null;
    return pptxDeck.slides[Math.max(0, Math.min(pptxDeck.slides.length - 1, currentUnit - 1))] || null;
  }, [isPptx, pptxDeck, currentUnit]);

  const activeSearchMatch =
    activeSearchIndex >= 0 && activeSearchIndex < searchMatches.length
      ? searchMatches[activeSearchIndex]
      : null;

  const getLevel2TypeLabel = (type: ModalLevel2State['itemType']) => {
    if (type === 'comment') return 'Text Note';
    if (type === 'link') return 'Link';
    if (type === 'image') return 'Image';
    return 'Video';
  };

  const unitWord = isPptx ? 'Slide' : 'Section';

  return (
    <div className="flex flex-col h-full w-full bg-neutral-950 text-neutral-100 select-none overflow-hidden font-sans relative">
      {/* 1. ADAPTIVE HEADER: MOBILE READER BAR VS TABLET/DESKTOP TOOLBAR */}
      {isCompact ? (
        <MobileViewerTopBar
          title={title}
          fileTypeLabel={kind.toUpperCase()}
          readerModeNotice={
            isPptx
              ? 'Slide reader mode active. Use Prev/Next below to switch slides, take notes, or ask AI.'
              : 'Document reader mode active. Scroll comfortably, jump sections below, or open Notes & AI.'
          }
          onClose={handleSafeClose}
          isSearchOpen={isSearchOpen}
          onToggleSearch={() => {
            setIsSearchOpen((prev) => !prev);
            setTimeout(() => searchInputRef.current?.focus(), 40);
          }}
          searchInputRef={searchInputRef}
          searchQuery={docSearchQuery}
          onSearchQueryChange={setDocSearchQuery}
          onSearchKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              if (e.shiftKey) handleNavigateSearchMatch('prev');
              else if (searchMatches.length > 0) handleNavigateSearchMatch('next');
              else executeSearch(docSearchQuery);
            }
          }}
          searchStatusText={
            docSearchQuery.trim().length >= 2
              ? searchMatches.length > 0 && activeSearchMatch
                ? isPptx
                  ? `${activeSearchIndex + 1} / ${searchMatches.length} (Slide ${activeSearchMatch.unitNumber})`
                  : `${activeSearchIndex + 1} / ${searchMatches.length}`
                : '0 matches'
              : isPptx
              ? `All ${totalUnits} slides`
              : `${docxDoc?.wordCount || 0} words`
          }
          searchMatchesCount={searchMatches.length}
          onPrevMatch={() => handleNavigateSearchMatch('prev')}
          onNextMatch={() => handleNavigateSearchMatch('next')}
          onCloseSearch={() => {
            setIsSearchOpen(false);
            setDocSearchQuery('');
            setSearchMatches([]);
            setActiveSearchIndex(-1);
            if (!isPptx) applyDocxDomHighlight('', -1);
          }}
          searchPlaceholder={
            isPptx ? 'Search across all slides and speaker notes...' : 'Search across document...'
          }
          downloadActions={[
            {
              id: 'original',
              label: isExporting ? 'Preparing...' : `Original ${kind.toUpperCase()}`,
              disabled: isExporting,
              onClick: handleDownloadOriginalFile,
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
      ) : (
        <header className="shrink-0 bg-neutral-800 border-b border-neutral-700 shadow-lg z-30">
          <div className="flex flex-wrap xl:flex-nowrap items-center justify-between gap-2 px-3 md:px-4 py-1.5">
            {/* LEFT: Document Identity */}
            <div className="flex items-center gap-2 min-w-0 flex-1 max-w-xs">
              <div className="w-7 h-7 rounded-lg bg-neutral-900 border border-neutral-700 flex items-center justify-center text-sky-400 shrink-0">
                {isPptx ? <Presentation className="w-4 h-4" /> : <FileText className="w-4 h-4" />}
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-neutral-100 truncate" title={title}>
                  {title}
                </p>
                <p className="text-2xs font-semibold text-neutral-400">
                  {kind.toUpperCase()} Viewer
                </p>
              </div>
            </div>

            {/* CENTER: Navigation (Slides or Headings) + Search + Zoom */}
            <div className="flex flex-wrap xl:flex-nowrap items-center gap-1.5 shrink-0">
              {isPptx ? (
                <div className="flex items-center gap-1 bg-neutral-900 border border-neutral-700 rounded-lg px-1.5 py-1">
                  <button
                    type="button"
                    onClick={() => handleJumpToUnit(currentUnit - 1)}
                    disabled={loading || currentUnit <= 1}
                    className="p-0.5 rounded hover:bg-neutral-700 disabled:opacity-40 text-neutral-200 cursor-pointer"
                    title="Previous Slide"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const parsed = parseInt(jumpUnitInput, 10);
                      if (!isNaN(parsed)) handleJumpToUnit(parsed);
                    }}
                    className="flex items-center gap-1 text-xs font-semibold"
                  >
                    <input
                      type="text"
                      value={jumpUnitInput}
                      onChange={(e) => setJumpUnitInput(e.target.value)}
                      onBlur={() => {
                        const parsed = parseInt(jumpUnitInput, 10);
                        if (!isNaN(parsed)) handleJumpToUnit(parsed);
                        else setJumpUnitInput(String(currentUnit));
                      }}
                      className="w-9 text-center bg-neutral-800 border border-neutral-700 rounded py-0.5 text-base md:text-xs text-neutral-100 focus:outline-none focus:border-blue-500"
                      aria-label="Slide number"
                    />
                    <span className="text-neutral-400">/ {totalUnits}</span>
                  </form>
                  <button
                    type="button"
                    onClick={() => handleJumpToUnit(currentUnit + 1)}
                    disabled={loading || currentUnit >= totalUnits}
                    className="p-0.5 rounded hover:bg-neutral-700 disabled:opacity-40 text-neutral-200 cursor-pointer"
                    title="Next Slide"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                docxDoc &&
                docxDoc.headings.length > 0 && (
                  <select
                    value={currentUnit}
                    onChange={(e) => handleJumpToUnit(Number(e.target.value))}
                    className="max-w-48 px-2.5 py-1 bg-neutral-900 border border-neutral-700 rounded-lg text-xs font-semibold text-neutral-200 focus:outline-none focus:border-blue-500 cursor-pointer"
                    title="Jump to Section"
                  >
                    {docxDoc.headings.map((h, i) => (
                      <option key={h.id} value={i + 1}>
                        {`${'— '.repeat(Math.max(0, h.level - 1))}${h.text}`}
                      </option>
                    ))}
                  </select>
                )
              )}

              {/* Search Toggle */}
              <button
                type="button"
                onClick={() => {
                  setIsSearchOpen((prev) => !prev);
                  setTimeout(() => searchInputRef.current?.focus(), 40);
                }}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                  isSearchOpen
                    ? 'bg-blue-600 text-white border-blue-500'
                    : 'bg-neutral-900 hover:bg-neutral-700 text-neutral-200 border-neutral-700'
                }`}
                title="Search Document (Ctrl+F)"
              >
                <Search className="w-3.5 h-3.5" />
                <span className="hidden lg:inline">Search</span>
              </button>

              {/* Zoom Controls */}
              <div className="flex items-center gap-1 bg-neutral-900 border border-neutral-700 rounded-lg px-1.5 py-1">
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.max(0.7, Number((z - 0.1).toFixed(2))))}
                  className="p-0.5 rounded hover:bg-neutral-700 text-neutral-200 cursor-pointer"
                  title="Zoom Out"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <span className="text-xs font-mono font-semibold text-neutral-200 w-11 text-center">
                  {Math.round(zoom * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.min(1.8, Number((z + 0.1).toFixed(2))))}
                  className="p-0.5 rounded hover:bg-neutral-700 text-neutral-200 cursor-pointer"
                  title="Zoom In"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* RIGHT: Note Color, Add General Note, Save, Download, Notes/AI Sidebar, Close */}
            <div className="flex flex-wrap xl:flex-nowrap items-center gap-1.5 shrink-0">
              <div ref={colorMenuRef} className="relative shrink-0">
                <button
                  ref={colorButtonRef}
                  type="button"
                  onClick={toggleColorDropdown}
                  className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-neutral-900 hover:bg-neutral-700 border border-neutral-700 text-xs font-semibold text-neutral-200 cursor-pointer"
                  title="Note Color"
                >
                  <span
                    className="w-3.5 h-3.5 rounded-full border border-neutral-500"
                    style={{ backgroundColor: activeColor }}
                  />
                  <ChevronDown className="w-3 h-3 text-neutral-400" />
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  const newNote: PdfAnnotation = {
                    id: createSafeUuid(),
                    libraryId,
                    pageNumber: isPptx ? currentUnit : 1,
                    type: 'note',
                    color: resolveHighlightColor(activeColor),
                    rects: [],
                    selectedText: '',
                    comment: '',
                    attachments: [],
                    tags: [],
                    createdAt: new Date().toISOString(),
                  };
                  commitAnnotationsChange([...annotationsRef.current, newNote]);
                  handleOpenOverviewModal(newNote);
                }}
                disabled={loading}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-neutral-900 hover:bg-neutral-700 border border-neutral-700 text-xs font-semibold text-neutral-200 disabled:opacity-40 cursor-pointer"
                title={`Add ${unitWord} Note`}
              >
                <StickyNote className="w-3.5 h-3.5 text-amber-400" />
                <span className="hidden lg:inline">Add Note</span>
              </button>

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

              {/* Download Menu (Original DOCX/PPTX + Markdown Notes; NO Annotated PDF) */}
              <div ref={exportMenuRef} className="relative shrink-0">
                <button
                  ref={exportButtonRef}
                  type="button"
                  onClick={toggleExportDropdown}
                  disabled={isExporting}
                  className={`inline-flex items-center gap-1 px-2 py-1 text-xs font-semibold rounded-lg border transition-colors shrink-0 cursor-pointer ${
                    showExportMenu
                      ? 'bg-blue-600 text-white border-blue-500'
                      : 'bg-neutral-900 hover:bg-neutral-700 text-neutral-200 border-neutral-700'
                  }`}
                  title="Download or Export"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span className="hidden 2xl:inline">{isExporting ? 'Preparing...' : 'Download'}</span>
                  <ChevronDown className="w-3 h-3 opacity-80" />
                </button>
              </div>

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

              <button
                type="button"
                onClick={handleSafeClose}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-neutral-900 hover:bg-rose-600 hover:text-white text-neutral-200 border border-neutral-700 hover:border-rose-500 text-xs font-semibold transition-colors shrink-0 cursor-pointer"
                title="Close Viewer (Esc)"
              >
                <X className="w-3.5 h-3.5" strokeWidth={2.5} />
                <span className="hidden xl:inline">Close</span>
              </button>
            </div>
          </div>

          {/* Search Bar */}
          {isSearchOpen && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-3 md:px-4 py-1.5 bg-neutral-800 border-t border-neutral-700">
              <div className="flex items-center gap-2 flex-1 min-w-0 max-w-xl">
                <div className="relative flex-1 min-w-0">
                  <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    ref={searchInputRef}
                    type="text"
                    placeholder={isPptx ? 'Search across all slides and speaker notes...' : 'Search across document...'}
                    value={docSearchQuery}
                    onChange={(e) => setDocSearchQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        if (e.shiftKey) handleNavigateSearchMatch('prev');
                        else if (searchMatches.length > 0) handleNavigateSearchMatch('next');
                        else executeSearch(docSearchQuery);
                      }
                    }}
                    className="w-full pl-9 pr-3 py-1 bg-neutral-900 border border-neutral-700 rounded-lg text-base md:text-xs font-medium text-neutral-100 placeholder-neutral-400 focus:outline-none focus:border-blue-500"
                  />
                </div>

                <span className="text-xs font-mono font-semibold text-neutral-300 shrink-0 px-1">
                  {docSearchQuery.trim().length >= 2
                    ? searchMatches.length > 0 && activeSearchMatch
                      ? isPptx
                        ? `${activeSearchIndex + 1} / ${searchMatches.length} (Slide ${activeSearchMatch.unitNumber})`
                        : `${activeSearchIndex + 1} / ${searchMatches.length}`
                      : '0 matches'
                    : isPptx
                    ? `All ${totalUnits} slides`
                    : `${docxDoc?.wordCount || 0} words`}
                </span>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => handleNavigateSearchMatch('prev')}
                  disabled={searchMatches.length === 0}
                  className="p-1 rounded-lg bg-neutral-900 border border-neutral-700 hover:bg-neutral-700 disabled:opacity-40 text-neutral-200 cursor-pointer"
                  title="Previous Match (Shift+Enter)"
                >
                  <ChevronUp className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => handleNavigateSearchMatch('next')}
                  disabled={searchMatches.length === 0}
                  className="p-1 rounded-lg bg-neutral-900 border border-neutral-700 hover:bg-neutral-700 disabled:opacity-40 text-neutral-200 cursor-pointer"
                  title="Next Match (Enter)"
                >
                  <ChevronDown className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsSearchOpen(false);
                    setDocSearchQuery('');
                    setSearchMatches([]);
                    setActiveSearchIndex(-1);
                    if (!isPptx) applyDocxDomHighlight('', -1);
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

      {/* Portaled Color & Download Dropdowns */}
      {showColorMenu &&
        colorMenuPos &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={colorMenuPortalRef}
            onPointerDown={(e) => e.stopPropagation()}
            style={{ top: colorMenuPos.top, left: colorMenuPos.left }}
            className="fixed w-40 rounded-xl bg-neutral-900 border border-neutral-700 shadow-2xl p-1.5 space-y-1 z-50"
          >
            <p className="px-2 py-1 text-xs font-semibold text-neutral-300 border-b border-neutral-700">
              Note Color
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
            className="fixed w-56 rounded-xl bg-neutral-900 border border-neutral-700 shadow-2xl p-1.5 space-y-1 z-50"
          >
            <p className="px-2.5 py-1 text-xs font-semibold text-neutral-300 border-b border-neutral-700">
              Download Options
            </p>
            <button
              type="button"
              onClick={handleDownloadOriginalFile}
              disabled={isExporting}
              className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium text-neutral-100 hover:bg-neutral-800 disabled:opacity-40 transition-colors text-left cursor-pointer"
            >
              <BookOpen className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span>Original {kind.toUpperCase()}</span>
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

      {/* 2. MAIN WORKSPACE */}
      <div className="flex flex-1 min-h-0 relative overflow-hidden bg-neutral-950">
        {/* Document Stage Wrapper */}
        <div className="relative flex-1 min-w-0 flex flex-col overflow-hidden bg-neutral-950">
          {loading && (
            <DocumentViewerLoader
              message={`Loading ${kind.toUpperCase()} document...`}
              className="absolute inset-0 z-20"
            />
          )}

          {errorMessage && (
            <div className="absolute inset-0 z-20 flex items-center justify-center p-4 bg-neutral-950/90">
              <div className="flex flex-col items-center justify-center max-w-md p-5 text-center bg-neutral-900 border border-rose-500/40 rounded-2xl shadow-lg text-rose-300">
                <p className="text-sm font-bold mb-1">Unable to Display Document</p>
                <p className="text-xs text-rose-400">{errorMessage}</p>
              </div>
            </div>
          )}

          {/* Scrollable Content Viewport */}
          <div
            ref={viewportScrollRef}
            onMouseUp={handleMouseUpTextSelection}
            onTouchEnd={() => {
              if (isPinchingRef.current || Date.now() < justPinchedUntilRef.current) return;
              handleMouseUpTextSelection();
            }}
            style={{ touchAction: 'pan-x pan-y' }}
            className="flex-1 overflow-auto p-2.5 sm:p-6 md:p-8 select-text bg-neutral-950"
          >
            <div
              ref={stageContainerRef}
              className="mx-auto relative w-full h-fit flex flex-col items-center"
              style={{
                maxWidth: isPptx ? `${Math.round(58 * zoom)}rem` : `${Math.round(52 * zoom)}rem`,
                fontSize: `${Math.round(100 * zoom)}%`,
              }}
            >
              {/* WORD (.DOCX) PAPER RENDERER */}
              {!loading && !errorMessage && !isPptx && docxDoc && (
                <article className="w-full bg-white text-slate-900 rounded-xl shadow-2xl border border-neutral-700 px-4 sm:px-10 md:px-14 py-6 sm:py-12">
                  <div
                    ref={docxBodyRef}
                    className="space-y-4 text-[0.95em] leading-relaxed text-slate-800 break-words [&_h1]:text-2xl [&_h1]:font-bold [&_h1]:text-slate-950 [&_h1]:pt-4 [&_h1]:pb-1 [&_h2]:text-xl [&_h2]:font-bold [&_h2]:text-slate-900 [&_h2]:pt-3 [&_h3]:text-lg [&_h3]:font-semibold [&_h3]:text-slate-900 [&_h4]:text-base [&_h4]:font-semibold [&_p]:leading-relaxed [&_ul]:list-disc [&_ul]:pl-6 [&_ul]:space-y-1 [&_ol]:list-decimal [&_ol]:pl-6 [&_ol]:space-y-1 [&_blockquote]:border-l-4 [&_blockquote]:border-sky-500 [&_blockquote]:pl-4 [&_blockquote]:italic [&_blockquote]:text-slate-600 [&_table]:w-full [&_table]:border-collapse [&_table]:my-4 [&_th]:border [&_th]:border-slate-300 [&_th]:bg-slate-100 [&_th]:px-3 [&_th]:py-2 [&_th]:text-left [&_th]:font-semibold [&_td]:border [&_td]:border-slate-300 [&_td]:px-3 [&_td]:py-2 [&_a]:text-sky-700 [&_a]:underline [&_img]:max-w-full [&_img]:h-auto [&_img]:rounded-lg [&_img]:my-3"
                    dangerouslySetInnerHTML={{ __html: docxDoc.sanitizedHtml }}
                  />
                </article>
              )}

              {/* POWERPOINT (.PPTX) SLIDE DECK RENDERER */}
              {!loading && !errorMessage && isPptx && activeSlide && (
                <div className="w-full space-y-4">
                  {/* Slide Card */}
                  <div className="w-full bg-white text-slate-900 rounded-2xl shadow-2xl border border-neutral-700 overflow-hidden flex flex-col">
                    <div className="px-6 sm:px-8 py-4 bg-gradient-to-r from-[#004A74] to-[#00649b] text-white flex items-center justify-between gap-3">
                      <h2 className="text-base sm:text-xl font-bold leading-snug break-words">
                        {renderHighlightedText(activeSlide.title, docSearchQuery)}
                      </h2>
                      <span className="text-xs font-mono font-bold bg-white/15 px-2.5 py-1 rounded-lg shrink-0">
                        Slide {activeSlide.slideNumber} / {totalUnits}
                      </span>
                    </div>

                    <div className="p-6 sm:p-8 space-y-5 min-h-[22rem]">
                      {activeSlide.paragraphs.length > 0 && (
                        <ul className="space-y-2.5 text-[0.95em] leading-relaxed text-slate-800">
                          {activeSlide.paragraphs.map((p, idx) => (
                            <li key={idx} className="flex items-start gap-2.5">
                              <span className="w-1.5 h-1.5 rounded-full bg-[#004A74] mt-2.5 shrink-0" />
                              <span className="break-words">{renderHighlightedText(p, docSearchQuery)}</span>
                            </li>
                          ))}
                        </ul>
                      )}

                      {activeSlide.tables.map((tbl, tIdx) => (
                        <div key={tIdx} className="overflow-x-auto rounded-xl border border-slate-200">
                          <table className="w-full border-collapse text-xs sm:text-sm">
                            <tbody>
                              {tbl.rows.map((row, rIdx) => (
                                <tr key={rIdx} className={rIdx === 0 ? 'bg-slate-100 font-semibold' : 'border-t border-slate-200'}>
                                  {row.map((cell, cIdx) => (
                                    <td key={cIdx} className="px-3 py-2 border-r last:border-r-0 border-slate-200 text-slate-800">
                                      {renderHighlightedText(cell, docSearchQuery)}
                                    </td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      ))}

                      {activeSlide.images.length > 0 && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                          {activeSlide.images.map((img, iIdx) => (
                            <div
                              key={iIdx}
                              className="rounded-xl overflow-hidden border border-slate-200 bg-slate-50 flex items-center justify-center p-2"
                            >
                              <img
                                src={img.src}
                                alt={img.alt}
                                className="max-h-72 w-auto object-contain rounded-lg"
                              />
                            </div>
                          ))}
                        </div>
                      )}

                      {activeSlide.paragraphs.length === 0 &&
                        activeSlide.tables.length === 0 &&
                        activeSlide.images.length === 0 && (
                          <div className="py-16 text-center text-xs text-slate-400">
                            This slide contains visual layout shapes with no extractable text.
                          </div>
                        )}
                    </div>
                  </div>

                  {/* Speaker Notes Card */}
                  {activeSlide.notes && (
                    <div className="w-full bg-neutral-900 border border-neutral-700 rounded-xl p-4 space-y-1.5">
                      <p className="text-xs font-bold text-amber-400 uppercase tracking-wider">
                        Speaker Notes
                      </p>
                      <p className="text-xs sm:text-sm text-neutral-200 leading-relaxed whitespace-pre-line">
                        {renderHighlightedText(activeSlide.notes, docSearchQuery)}
                      </p>
                    </div>
                  )}

                  {/* Quick Slide Strip Navigation */}
                  {pptxDeck && pptxDeck.slides.length > 1 && (
                    <div className="w-full flex items-center gap-2 overflow-x-auto pb-2 pt-1 no-scrollbar">
                      {pptxDeck.slides.map((s) => {
                        const isActive = s.slideNumber === currentUnit;
                        return (
                          <button
                            key={s.slideNumber}
                            type="button"
                            onClick={() => handleJumpToUnit(s.slideNumber)}
                            className={`px-3 py-2 rounded-xl border text-left transition-all shrink-0 max-w-[13rem] cursor-pointer ${
                              isActive
                                ? 'bg-blue-600 border-blue-500 text-white shadow-md'
                                : 'bg-neutral-900 border-neutral-700 text-neutral-300 hover:bg-neutral-800'
                            }`}
                          >
                            <p className="text-[11px] font-mono font-bold opacity-80">Slide {s.slideNumber}</p>
                            <p className="text-xs font-semibold truncate">{s.title}</p>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* Floating Selection Action Popover */}
              {selectionBox?.visible && (
                <div
                  ref={selectionPopoverRef}
                  onPointerDown={(e) => e.stopPropagation()}
                  onMouseDown={(e) => e.stopPropagation()}
                  style={{
                    left: `${selectionBox.x}px`,
                    top: `${selectionBox.y}px`,
                    transform: 'translate(-50%, -115%)',
                  }}
                  className="absolute z-40 flex items-center gap-1 px-2 py-1.5 rounded-xl bg-neutral-900/95 backdrop-blur-md border border-neutral-700 shadow-2xl"
                >
                  <div ref={selectionColorMenuRef} className="relative">
                    <button
                      type="button"
                      onClick={() => setShowSelectionColorMenu((p) => !p)}
                      className="flex items-center gap-1 p-1.5 rounded-lg hover:bg-neutral-800 cursor-pointer"
                      title="Color"
                    >
                      <span
                        className="w-3.5 h-3.5 rounded-full border border-neutral-500"
                        style={{ backgroundColor: activeColor }}
                      />
                      <ChevronDown className="w-3 h-3 text-neutral-400" />
                    </button>
                    {showSelectionColorMenu && (
                      <div className="absolute left-0 bottom-full mb-1.5 w-36 rounded-xl bg-neutral-900 border border-neutral-700 shadow-2xl p-1 space-y-0.5 z-50">
                        {PRESET_COLORS.map((c) => (
                          <button
                            key={c.name}
                            type="button"
                            onClick={() => {
                              setActiveColor(c.hex);
                              setShowSelectionColorMenu(false);
                            }}
                            className="w-full flex items-center gap-2 px-2 py-1 rounded-lg text-xs text-neutral-200 hover:bg-neutral-800 cursor-pointer"
                          >
                            <span className="w-3 h-3 rounded-full" style={{ backgroundColor: c.hex }} />
                            <span>{c.name}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      const created = handleCreateQuoteNote(activeColor);
                      if (created) handleOpenOverviewModal(created);
                    }}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-neutral-800 text-blue-400 text-xs font-semibold cursor-pointer whitespace-nowrap"
                    title="Save Quote as Note"
                  >
                    <StickyNote className="w-3.5 h-3.5" />
                    <span>Save Note</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const capturedText = selectionBox.text;
                      const created = handleCreateQuoteNote(activeColor);
                      if (created) {
                        setAiModalAnnotationId(created.id);
                        setAiModalUnitNumber(created.pageNumber);
                        setAiModalContextLabel(`${unitWord} ${created.pageNumber} · Selected Quote`);
                      } else {
                        setAiModalAnnotationId(null);
                        setAiModalUnitNumber(currentUnit);
                        setAiModalContextLabel(`${unitWord} ${currentUnit} · Selected Passage`);
                      }
                      setAiModalText(capturedText);
                      setAiModalCanExplain(true);
                      setAiModalResponse('');
                      setAiModalCustomQuestion('');
                      setAiModalCopied(false);
                      setAiModalLoading(false);
                      setAiModalVisible(true);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
                    title="Ask AI about selected text"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Ask AI</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(selectionBox.text);
                      window.getSelection()?.removeAllRanges();
                      setSelectionBox(null);
                      showXeenapsToast('info', 'Text copied.');
                    }}
                    className="p-1.5 rounded-lg hover:bg-neutral-800 text-neutral-300 hover:text-white cursor-pointer"
                    title="Copy"
                  >
                    <Copy className="w-3.5 h-3.5" />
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
                  onClick={() => setZoom((z) => Math.min(1.8, Number((z + 0.1).toFixed(2))))}
                  aria-label="Zoom In"
                  title="Zoom In"
                  className="relative w-9 h-9 rounded-lg inline-flex items-center justify-center text-neutral-100 hover:bg-neutral-800 active:bg-neutral-700 transition-colors cursor-pointer after:content-[''] after:absolute after:-inset-1"
                >
                  <ZoomIn className="w-4 h-4 shrink-0" />
                </button>
                <button
                  type="button"
                  onClick={() => setZoom(0.95)}
                  aria-label="Fit to screen"
                  title="Fit to Screen"
                  className="relative w-9 h-9 rounded-lg inline-flex items-center justify-center text-neutral-100 hover:bg-neutral-800 active:bg-neutral-700 transition-colors cursor-pointer after:content-[''] after:absolute after:-inset-1"
                >
                  <RotateCcw className="w-4 h-4 shrink-0" />
                </button>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.max(0.65, Number((z - 0.1).toFixed(2))))}
                  aria-label="Zoom Out"
                  title="Zoom Out"
                  className="relative w-9 h-9 rounded-lg inline-flex items-center justify-center text-neutral-100 hover:bg-neutral-800 active:bg-neutral-700 transition-colors cursor-pointer after:content-[''] after:absolute after:-inset-1"
                >
                  <ZoomOut className="w-4 h-4 shrink-0" />
                </button>
              </div>

              {activeReferenceHighlight && activeReferenceHighlight.quote && (
                <button
                  type="button"
                  onClick={() => {
                    const newAnnot: PdfAnnotation = {
                      id: createSafeUuid(),
                      libraryId,
                      pageNumber: activeReferenceHighlight.unitNumber,
                      type: 'highlight',
                      color: '#FED400',
                      rects: [],
                      selectedText: activeReferenceHighlight.quote,
                      comment: `Reference: ${activeReferenceHighlight.label}`,
                      attachments: [],
                      tags: [],
                      createdAt: new Date().toISOString(),
                    };
                    commitAnnotationsChange([...annotationsRef.current, newAnnot]);
                    setActiveReferenceHighlight(null);
                    showXeenapsToast('success', 'Referenced passage pinned as note.');
                  }}
                  className="pointer-events-auto min-h-11 px-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold shadow-2xl border border-blue-500 whitespace-nowrap transition-colors cursor-pointer"
                >
                  Save Note
                </button>
              )}
            </div>
          )}

          {/* Desktop/Tablet Floating Bottom-Center Reference Capsule */}
          {!isCompact && !loading && activeReferenceHighlight && (
            <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-30 max-w-xl w-fit flex items-center gap-2 px-3 py-1.5 rounded-full bg-neutral-800/95 backdrop-blur-md border border-neutral-600 shadow-2xl text-xs text-neutral-100">
              <Sparkles className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span className="font-medium truncate max-w-xs" title={activeReferenceHighlight.label}>
                {activeReferenceHighlight.label}
              </span>
              {activeReferenceHighlight.quote && (
                <button
                  type="button"
                  onClick={() => {
                    const newAnnot: PdfAnnotation = {
                      id: createSafeUuid(),
                      libraryId,
                      pageNumber: activeReferenceHighlight.unitNumber,
                      type: 'highlight',
                      color: '#FED400',
                      rects: [],
                      selectedText: activeReferenceHighlight.quote,
                      comment: `Reference: ${activeReferenceHighlight.label}`,
                      attachments: [],
                      tags: [],
                      createdAt: new Date().toISOString(),
                    };
                    commitAnnotationsChange([...annotationsRef.current, newAnnot]);
                    setActiveReferenceHighlight(null);
                    showXeenapsToast('success', 'Referenced passage pinned as note.');
                  }}
                  className="px-2.5 py-1 rounded-full bg-blue-600 hover:bg-blue-500 text-white font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                >
                  Save Note
                </button>
              )}
              <button
                type="button"
                onClick={() => setActiveReferenceHighlight(null)}
                className="p-1 rounded-full hover:bg-neutral-700 text-neutral-400 hover:text-white transition-colors shrink-0 cursor-pointer"
                title="Dismiss"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>

        {/* 3. RIGHT SIDEBAR / MOBILE BOTTOM SHEET: NOTES | AI COPILOT */}
        {isCompact && sidebarOpen && (
          <div
            onClick={() => setSidebarOpen(false)}
            className="absolute inset-0 bg-neutral-950/60 z-20"
          />
        )}
        {sidebarOpen && (
          <aside
            className={`bg-neutral-900 flex flex-col shrink-0 z-30 text-neutral-100 ${
              isCompact
                ? 'absolute inset-x-0 top-14 bottom-0 rounded-t-2xl border-t border-neutral-700 shadow-2xl'
                : 'border-l border-neutral-700 w-72 sm:w-80 md:w-96'
            }`}
          >
            {isCompact && (
              <div className="w-10 h-1 rounded-full bg-neutral-600 mx-auto mt-2 shrink-0" />
            )}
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

            {/* NOTES TAB */}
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
                          colorFilter === c.hex
                            ? 'scale-110 ring-2 ring-blue-500 ring-offset-1 ring-offset-neutral-900'
                            : 'opacity-75 hover:opacity-100'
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
                        ? 'No notes yet. Select text in the document or click Add Note to create research notes.'
                        : 'No notes match your filter.'}
                    </div>
                  ) : (
                    filteredAnnotations.map((annot) => {
                      const isDragging = draggedAnnotId === annot.id;
                      const isOver = dragOverAnnotId === annot.id && draggedAnnotId !== annot.id;
                      const commentItems = getAnnotationCommentItems(annot);
                      const mediaItems = getAnnotationMediaItems(annot);
                      const hasNotesOrMedia = commentItems.length > 0 || mediaItems.length > 0;

                      return (
                        <div
                          key={annot.id}
                          draggable
                          onDragStart={(e) => {
                            setDraggedAnnotId(annot.id);
                            e.dataTransfer.effectAllowed = 'move';
                          }}
                          onDragOver={(e) => {
                            e.preventDefault();
                            if (draggedAnnotId && draggedAnnotId !== annot.id) setDragOverAnnotId(annot.id);
                          }}
                          onDrop={(e) => handleDropAnnot(e, annot.id)}
                          onDragEnd={() => {
                            setDraggedAnnotId(null);
                            setDragOverAnnotId(null);
                          }}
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
                                {isPptx ? `Slide ${annot.pageNumber}` : `Note`}
                              </span>
                            </div>
                            <span
                              style={{
                                backgroundColor: annot.color,
                                color: getContrastTextColor(annot.color),
                              }}
                              className="text-xs px-2 py-0.5 rounded-md font-bold shrink-0 shadow-sm"
                            >
                              {annot.selectedText ? 'Quote Note' : 'Note'}
                            </span>
                          </div>

                          {annot.selectedText && (
                            <p className="italic text-neutral-300 border-l-2 pl-2 border-neutral-600 line-clamp-2">
                              "{annot.selectedText}"
                            </p>
                          )}

                          {hasNotesOrMedia && (
                            <div className="flex items-center gap-2.5 text-xs text-neutral-400">
                              {commentItems.length > 0 && (
                                <span className="flex items-center gap-1 text-blue-400 font-semibold">
                                  <FileText className="w-3 h-3" /> {commentItems.length} Note
                                  {commentItems.length > 1 ? 's' : ''}
                                </span>
                              )}
                              {mediaItems.length > 0 && (
                                <span className="flex items-center gap-1 text-emerald-400 font-semibold">
                                  <LinkIcon className="w-3 h-3" /> {mediaItems.length} Attachment
                                  {mediaItems.length > 1 ? 's' : ''}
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
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-neutral-700 hover:bg-neutral-600 text-neutral-100 border border-neutral-600 text-xs font-semibold cursor-pointer"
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
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold cursor-pointer"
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
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-neutral-700 hover:bg-neutral-600 text-neutral-200 border border-neutral-600 text-xs font-semibold cursor-pointer"
                              >
                                <Copy className="w-3 h-3" />
                                <span>Copy</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleDeleteAnnotation(annot.id);
                              }}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold cursor-pointer"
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

            {/* AI COPILOT TAB */}
            {sidebarTab === 'ai' && (
              <div className="flex flex-col flex-1 overflow-hidden">
                <div className="p-3 border-b border-neutral-700 bg-neutral-800/80 space-y-2.5">
                  <div className="flex items-center gap-2 min-w-0">
                    <Bot className="w-4 h-4 text-emerald-400 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-neutral-100 truncate">
                        {copilotActiveSession ? copilotActiveSession.title : 'AI Research Copilot'}
                      </p>
                      <p className="text-xs text-emerald-400">
                        {isPptx ? `Slide ${currentUnit}` : `DOCX`} ·{' '}
                        {isCopilotDirty ? 'Unsaved Draft' : copilotActiveSession ? 'Saved' : 'Draft'}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void handleCopilotNewChat()}
                      disabled={chatLoading || copilotSaving}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-neutral-900 hover:bg-neutral-700 border border-neutral-700 text-neutral-200 text-xs font-semibold disabled:opacity-40 cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                      <span>New</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleCopilotSaveSession()}
                      disabled={nonWelcomeCopilotMessages.length === 0 || !isCopilotDirty || chatLoading || copilotSaving}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white text-xs font-semibold cursor-pointer"
                    >
                      <Bookmark className="w-3 h-3" />
                      <span>{copilotSaving ? 'Saving...' : 'Save'}</span>
                    </button>
                    {isCopilotDirty && (
                      <button
                        type="button"
                        onClick={() => void handleCopilotDiscardDraft()}
                        disabled={chatLoading || copilotSaving}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-neutral-900 hover:bg-rose-600/20 border border-neutral-700 hover:border-rose-500/40 text-rose-300 text-xs font-semibold disabled:opacity-40 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>Discard</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setCopilotShowHistory(true)}
                      className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-xs font-semibold ml-auto cursor-pointer ${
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
                          <span className={`block text-xs mt-1.5 ${msg.sender === 'user' ? 'text-blue-100' : 'text-neutral-400'}`}>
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
                    placeholder={`Ask anything about this ${isPptx ? 'presentation' : 'document'}...`}
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') void handleSendChatMessage();
                    }}
                    className="flex-1 px-3 py-2 bg-neutral-800 border border-neutral-700 rounded-xl text-base md:text-xs text-neutral-100 placeholder-neutral-400 focus:outline-none focus:border-blue-500"
                  />
                  {chatLoading ? (
                    <button
                      type="button"
                      onClick={() => copilotAbortRef.current?.abort()}
                      className="p-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white cursor-pointer"
                      title="Stop Generating"
                    >
                      <StopCircle className="w-4 h-4" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleSendChatMessage()}
                      disabled={!chatInput.trim()}
                      className="p-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white cursor-pointer"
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
          mode={isPptx ? 'paged' : 'docx'}
          unitLabel="Slide"
          currentUnit={currentUnit}
          totalUnits={totalUnits}
          loading={loading}
          onJumpToUnit={handleJumpToUnit}
          docxHeadings={docxDoc?.headings || []}
          docxWordCount={docxDoc?.wordCount || 0}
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

      {/* 4. MODAL LEVEL 1: NOTES & ATTACHMENTS OVERVIEW */}
      {overviewModalAnnotation &&
        (() => {
          const legacyComment = (overviewModalAnnotation.comment || '').trim();
          const modalAttachments = overviewModalAnnotation.attachments || [];
          const hasStandaloneLegacyComment =
            legacyComment.length > 0 &&
            !modalAttachments.some((a) => a.type === 'comment' && (a.content || '').trim() === legacyComment);
          const hasAnyItems = hasStandaloneLegacyComment || modalAttachments.length > 0;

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
                className="bg-neutral-900 border border-neutral-700 rounded-2xl w-full max-w-xl shadow-2xl max-h-full flex flex-col overflow-hidden relative text-neutral-100"
              >
                <div className="px-5 py-4 border-b border-neutral-800 flex items-center justify-between shrink-0 bg-neutral-900">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <h3 className="text-base font-bold text-neutral-100 tracking-tight truncate">
                      Notes & Attachments
                    </h3>
                    <span
                      style={{
                        backgroundColor: overviewModalAnnotation.color,
                        color: getContrastTextColor(overviewModalAnnotation.color),
                      }}
                      className="text-xs px-2 py-0.5 rounded-md font-bold shrink-0"
                    >
                      {isPptx ? `Slide ${overviewModalAnnotation.pageNumber}` : 'Document Note'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setOverviewModalAnnotation(null);
                      setLevel2Modal(null);
                    }}
                    className="p-1.5 rounded-xl text-neutral-400 hover:text-neutral-100 hover:bg-neutral-800 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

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
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}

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
                          className={`w-4 h-4 rounded-full border border-neutral-600 cursor-pointer ${
                            overviewModalAnnotation.color === c.hex
                              ? 'scale-110 ring-2 ring-blue-500 ring-offset-2 ring-offset-neutral-900'
                              : 'opacity-80 hover:opacity-100'
                          }`}
                        />
                      ))}
                    </div>
                  </div>

                  <div className="space-y-2.5">
                    <p className="text-xs font-semibold text-neutral-200">Saved Items</p>

                    {hasStandaloneLegacyComment && (
                      <div
                        onClick={() => handleOpenLevel2ViewOrEdit('comment')}
                        className="p-3.5 rounded-xl bg-neutral-800/70 border border-neutral-700 hover:border-blue-500/60 hover:bg-neutral-800 cursor-pointer space-y-1.5"
                      >
                        <div className="flex items-center justify-between">
                          <span className="flex items-center gap-1.5 text-xs font-bold text-neutral-100">
                            <FileText className="w-3.5 h-3.5 text-blue-400" /> Text Note
                          </span>
                          <span className="text-xs text-neutral-400 font-medium">View / Edit</span>
                        </div>
                        <div className="text-xs line-clamp-3 text-neutral-200">
                          <AcademicRichText content={legacyComment} variant="dark" />
                        </div>
                      </div>
                    )}

                    {modalAttachments.map((att) => {
                      const isDragging = draggedAttId === att.id;
                      const isOver = dragOverAttId === att.id && draggedAttId !== att.id;
                      return (
                        <div
                          key={att.id}
                          draggable
                          onDragStart={(e) => {
                            setDraggedAttId(att.id);
                            e.dataTransfer.effectAllowed = 'move';
                          }}
                          onDragOver={(e) => {
                            e.preventDefault();
                            if (draggedAttId && draggedAttId !== att.id) setDragOverAttId(att.id);
                          }}
                          onDrop={(e) => handleDropAtt(e, att.id)}
                          onDragEnd={() => {
                            setDraggedAttId(null);
                            setDragOverAttId(null);
                          }}
                          onClick={() => handleOpenLevel2ViewOrEdit(att.type, att.id)}
                          className={`p-3.5 rounded-xl bg-neutral-800/70 border cursor-pointer space-y-2 ${
                            isDragging ? 'opacity-40 scale-95' : ''
                          } ${
                            isOver
                              ? 'border-t-2 border-t-blue-500 bg-neutral-800'
                              : 'border-neutral-700 hover:border-blue-500/60 hover:bg-neutral-800'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1.5">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <GripVertical className="w-3.5 h-3.5 text-neutral-400 shrink-0" />
                              <span className="flex items-center gap-1.5 text-xs font-bold text-neutral-100 truncate">
                                {att.type === 'comment' && <FileText className="w-3.5 h-3.5 text-blue-400 shrink-0" />}
                                {att.type === 'link' && <LinkIcon className="w-3.5 h-3.5 text-sky-400 shrink-0" />}
                                {att.type === 'image' && <ImageIcon className="w-3.5 h-3.5 text-emerald-400 shrink-0" />}
                                {att.type === 'video' && <VideoIcon className="w-3.5 h-3.5 text-rose-400 shrink-0" />}
                                <span>{getLevel2TypeLabel(att.type)}</span>
                                {att.title && <span className="text-neutral-400 font-normal truncate">- {att.title}</span>}
                              </span>
                            </div>
                            <span className="text-xs text-neutral-400 font-medium shrink-0">View / Edit</span>
                          </div>

                          {att.type === 'comment' && att.content && (
                            <div className="text-xs line-clamp-3 text-neutral-200 bg-neutral-900/70 p-2.5 rounded-lg border border-neutral-700/80">
                              <AcademicRichText content={att.content} variant="dark" />
                            </div>
                          )}

                          {att.type === 'image' && att.url && isImageUrl(att.url) && !isVideoUrl(att.url) && (
                            <div className="rounded-xl overflow-hidden border border-neutral-700 bg-neutral-950 max-h-36 flex items-center justify-center">
                              <img src={att.url} alt={att.title || 'Attachment'} className="w-full max-h-36 object-cover" />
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

                <div className="px-5 py-3.5 shrink-0 border-t border-neutral-800 bg-neutral-950/70 flex flex-wrap items-center justify-between gap-2 relative">
                  <button
                    type="button"
                    onClick={() => void handleDeleteAnnotation(overviewModalAnnotation.id)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-500 text-white cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete</span>
                  </button>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const hasQuote = Boolean(overviewModalAnnotation.selectedText?.trim());
                        const noteSummary = getAnnotationCommentItems(overviewModalAnnotation)
                          .map((c) => htmlToReadableLines(c.content).join(' '))
                          .filter(Boolean)
                          .join('\n');
                        setAiModalAnnotationId(overviewModalAnnotation.id);
                        setAiModalUnitNumber(overviewModalAnnotation.pageNumber || 1);
                        setAiModalCanExplain(hasQuote);
                        setAiModalText(hasQuote ? overviewModalAnnotation.selectedText || '' : noteSummary);
                        setAiModalContextLabel(`${isPptx ? `Slide ${overviewModalAnnotation.pageNumber}` : 'Document'} · Note`);
                        setAiModalResponse('');
                        setAiModalCustomQuestion('');
                        setAiModalCopied(false);
                        setAiModalLoading(false);
                        setAiModalVisible(true);
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Ask AI</span>
                    </button>

                    <div ref={addDropupRef} className="relative">
                      <button
                        type="button"
                        onClick={() => setShowAddDropup(!showAddDropup)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-500 text-white cursor-pointer"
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
                            className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-left hover:bg-neutral-800 text-neutral-200 cursor-pointer"
                          >
                            <FileText className="w-4 h-4 text-blue-400" />
                            <span>Text Note</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleOpenLevel2Add('link')}
                            className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-left hover:bg-neutral-800 text-neutral-200 cursor-pointer"
                          >
                            <LinkIcon className="w-4 h-4 text-sky-400" />
                            <span>Link</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleOpenLevel2Add('image')}
                            className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-left hover:bg-neutral-800 text-neutral-200 cursor-pointer"
                          >
                            <ImageIcon className="w-4 h-4 text-emerald-400" />
                            <span>Image</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleOpenLevel2Add('video')}
                            className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-left hover:bg-neutral-800 text-neutral-200 cursor-pointer"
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
                      className="px-4 py-2 rounded-xl text-xs font-bold bg-neutral-700 hover:bg-sky-600 text-neutral-100 border border-neutral-600 cursor-pointer"
                    >
                      Done
                    </button>
                  </div>
                </div>
              </div>
            </div>
          );
        })()}

      {/* 5. MODAL LEVEL 2: ADD / VIEW / EDIT ITEM */}
      {level2Modal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-neutral-950/75 backdrop-blur-sm p-3 sm:p-4"
          onClick={() => setLevel2Modal(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-neutral-900 border border-neutral-700 rounded-2xl w-full max-w-xl shadow-2xl max-h-full flex flex-col min-h-0 overflow-hidden text-neutral-100"
          >
            <div className="flex items-center justify-between shrink-0 px-5 py-4 border-b border-neutral-800 bg-neutral-900">
              <h3 className="text-base font-bold text-neutral-100 tracking-tight">
                {level2Modal.mode === 'add'
                  ? `Add ${getLevel2TypeLabel(level2Modal.itemType)}`
                  : level2Modal.mode === 'edit'
                  ? `Edit ${getLevel2TypeLabel(level2Modal.itemType)}`
                  : `${getLevel2TypeLabel(level2Modal.itemType)} Details`}
              </h3>
              <button
                type="button"
                onClick={() => setLevel2Modal(null)}
                className="p-1.5 rounded-xl text-neutral-400 hover:text-neutral-100 hover:bg-neutral-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto px-5 py-4 space-y-3">
              {level2Modal.itemType === 'comment' ? (
                level2Modal.mode === 'view' ? (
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
                        className="p-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 border border-neutral-700 cursor-pointer"
                        title="Bold"
                      >
                        <Bold className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          handleExecFormat('italic');
                        }}
                        className="p-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 border border-neutral-700 cursor-pointer"
                        title="Italic"
                      >
                        <Italic className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          handleExecFormat('underline');
                        }}
                        className="p-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 border border-neutral-700 cursor-pointer"
                        title="Underline"
                      >
                        <Underline className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          handleExecFormat('insertUnorderedList');
                        }}
                        className="p-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 border border-neutral-700 cursor-pointer"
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
                        className="p-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 border border-neutral-700 cursor-pointer"
                        title="Blockquote"
                      >
                        <Quote className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div
                      ref={contentEditableRef}
                      contentEditable
                      onInput={() => {
                        if (contentEditableRef.current) {
                          setInputCommentText(contentEditableRef.current.innerHTML);
                        }
                      }}
                      className="min-h-36 max-h-64 overflow-y-auto p-3.5 bg-neutral-800 border border-neutral-700 rounded-xl text-xs text-neutral-100 focus:outline-none focus:border-blue-500 leading-relaxed"
                    />
                  </div>
                )
              ) : (
                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-semibold text-neutral-300 mb-1">
                      Title (Optional)
                    </label>
                    <input
                      type="text"
                      disabled={level2Modal.mode === 'view'}
                      value={inputAttachmentTitle}
                      onChange={(e) => setInputAttachmentTitle(e.target.value)}
                      placeholder="Label for this attachment"
                      className="w-full px-3 py-2 bg-neutral-800 border border-neutral-700 rounded-xl text-xs text-neutral-100 focus:outline-none focus:border-blue-500 disabled:opacity-70"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-neutral-300 mb-1">
                      URL
                    </label>
                    <input
                      type="url"
                      disabled={level2Modal.mode === 'view'}
                      value={inputAttachmentUrl}
                      onChange={(e) => setInputAttachmentUrl(e.target.value)}
                      placeholder="https://..."
                      className="w-full px-3 py-2 bg-neutral-800 border border-neutral-700 rounded-xl text-xs text-neutral-100 focus:outline-none focus:border-blue-500 disabled:opacity-70"
                    />
                  </div>
                </div>
              )}
            </div>

            <div className="px-5 py-3.5 border-t border-neutral-800 bg-neutral-950/70 flex items-center justify-between gap-2 shrink-0">
              {level2Modal.mode === 'view' ? (
                <>
                  <button
                    type="button"
                    onClick={handleDeleteSubItem}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-500 text-white cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete</span>
                  </button>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setLevel2Modal({ ...level2Modal, mode: 'edit' })}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-500 text-white cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>Edit</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setLevel2Modal(null)}
                      className="px-4 py-2 rounded-xl text-xs font-bold bg-neutral-700 hover:bg-sky-600 text-neutral-100 border border-neutral-600 cursor-pointer"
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
                    className="px-4 py-2 rounded-xl text-xs font-bold bg-neutral-800 text-neutral-200 hover:bg-neutral-700 border border-neutral-600 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveLevel2}
                    className="px-5 py-2 rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-500 text-white cursor-pointer"
                  >
                    Save
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 6. MODAL: ASK AI RESEARCH EXPLAINER */}
      {aiModalVisible && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-neutral-950/75 backdrop-blur-sm p-3 sm:p-5"
          onClick={() => setAiModalVisible(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-neutral-900 border border-neutral-700 rounded-2xl w-full max-w-4xl shadow-2xl h-auto max-h-modal md:h-[620px] flex flex-col overflow-hidden text-neutral-100"
          >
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
                className="p-1.5 rounded-xl text-neutral-400 hover:text-neutral-100 hover:bg-neutral-800 cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-12 overflow-hidden">
              <div className="md:col-span-5 border-b md:border-b-0 md:border-r border-neutral-800 p-4 sm:p-5 flex flex-col gap-3.5 overflow-y-auto bg-neutral-900/70">
                {aiModalCanExplain && aiModalText ? (
                  <div className="space-y-2.5">
                    <span className="text-xs font-semibold text-amber-300">Selected Passage</span>
                    <div className="p-3 bg-neutral-800/80 rounded-xl border border-neutral-700 border-l-4 border-l-amber-400 text-xs italic text-neutral-200 max-h-36 overflow-y-auto leading-relaxed">
                      &ldquo;{aiModalText}&rdquo;
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleExecuteAskAi('explain')}
                      disabled={aiModalLoading}
                      className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold shadow-sm cursor-pointer"
                    >
                      <Sparkles className="w-3.5 h-3.5 shrink-0" />
                      <span>Explain Concept</span>
                    </button>
                  </div>
                ) : (
                  <div className="flex items-start gap-2.5 p-3 rounded-xl bg-neutral-800/70 border border-neutral-700 text-xs text-neutral-300 leading-relaxed">
                    <AlertCircle className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
                    <span>Submit a custom question below to analyze this section or note.</span>
                  </div>
                )}

                <div className="space-y-2 flex-1 flex flex-col">
                  <label className="block text-xs font-semibold text-neutral-200">Custom Question</label>
                  <textarea
                    ref={aiQuestionTextareaRef}
                    rows={3}
                    placeholder="Ask a specific question about this passage..."
                    value={aiModalCustomQuestion}
                    onChange={(e) => setAiModalCustomQuestion(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey && aiModalCustomQuestion.trim() && !aiModalLoading) {
                        e.preventDefault();
                        void handleExecuteAskAi('custom');
                      }
                    }}
                    className="w-full px-3.5 py-2.5 bg-neutral-800 border border-neutral-700 rounded-xl text-sm font-medium text-neutral-100 placeholder-neutral-400 focus:outline-none focus:border-blue-500 resize-none leading-relaxed"
                  />
                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <span className="text-xs text-neutral-500">Press Enter to ask</span>
                    <button
                      type="button"
                      onClick={() => void handleExecuteAskAi('custom')}
                      disabled={!aiModalCustomQuestion.trim() || aiModalLoading}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white text-xs font-bold cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>Ask</span>
                    </button>
                  </div>
                </div>
              </div>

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
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-neutral-800 hover:bg-neutral-700 border border-neutral-700 text-xs font-medium text-neutral-200 cursor-pointer"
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
                      <p className="text-xs font-medium">Analyzing document context...</p>
                    </div>
                  ) : aiModalResponse ? (
                    <AcademicRichText content={aiModalResponse} variant="dark" className="text-sm leading-relaxed" />
                  ) : (
                    <div className="h-full flex flex-col items-center justify-center py-10 text-center text-neutral-400 text-xs space-y-2">
                      <Sparkles className="w-6 h-6 text-neutral-600" />
                      <p className="max-w-xs leading-relaxed">
                        Click Explain Concept or submit a custom question on the left to view the AI explanation here.
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between px-5 py-3.5 shrink-0 border-t border-neutral-800 bg-neutral-950/80">
              <button
                type="button"
                onClick={handlePinAiResponseAsNote}
                disabled={!aiModalResponse || aiModalLoading}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white text-xs font-bold cursor-pointer"
              >
                <StickyNote className="w-3.5 h-3.5" />
                <span>{aiModalAnnotationId ? 'Pin to Note' : 'Pin as Note'}</span>
              </button>

              <button
                type="button"
                onClick={() => setAiModalVisible(false)}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-neutral-800 hover:bg-sky-600 text-neutral-100 border border-neutral-700 cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 7. MODAL: AI COPILOT SESSION HISTORY */}
      {copilotShowHistory && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-neutral-950/75 backdrop-blur-sm p-3 sm:p-4"
          onClick={() => setCopilotShowHistory(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-neutral-900 border border-neutral-700 rounded-2xl w-full max-w-md shadow-2xl max-h-full flex flex-col overflow-hidden text-neutral-100"
          >
            <div className="px-5 py-4 border-b border-neutral-800 flex items-center justify-between shrink-0 bg-neutral-900">
              <h3 className="text-base font-bold text-neutral-100 tracking-tight flex items-center gap-2">
                <History className="w-4 h-4 text-emerald-400" />
                <span>Session History</span>
              </h3>
              <button
                type="button"
                onClick={() => setCopilotShowHistory(false)}
                className="p-1.5 rounded-xl text-neutral-400 hover:text-neutral-100 hover:bg-neutral-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 min-h-0 max-h-96 overflow-y-auto p-3 space-y-1.5">
              {copilotSavedSessions.length === 0 ? (
                <div className="py-10 text-center text-xs text-neutral-400">No saved sessions yet.</div>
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
                          {sess.sourceContext === 'pdf_copilot' ? 'Viewer' : 'Library'} · {sess.messageCount} msgs
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleCopilotDeleteSession(sess);
                        }}
                        className="p-1.5 rounded-lg text-neutral-400 hover:text-rose-400 hover:bg-neutral-700 shrink-0 cursor-pointer"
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
                className="px-4 py-2 rounded-xl text-xs font-bold bg-neutral-700 hover:bg-sky-600 text-neutral-100 border border-neutral-600 cursor-pointer"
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

export default InteractiveOfficeViewer;
