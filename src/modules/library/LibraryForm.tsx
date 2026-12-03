import React, { useState, useMemo, useEffect, useRef } from 'react';
// @ts-ignore
import { useNavigate, useLocation } from 'react-router-dom';
import Swal from 'sweetalert2';
import { SourceType, FileFormat, LibraryItem, LibraryType, ExtractionResult, SupportingData } from '@logic/types';
import { extractFromPublicUrl } from '@logic/services/urlDocumentService';
import { detectAcademicUrl, resolveAcademicUrl, resolveDoi, resolvePmid, doesResolvedMetadataMatchDocument } from '@logic/services/academicResolverService';
import { deleteLibraryItemFiles, processLibraryItemStorage } from '@logic/services/unifiedStorageService';
import { checkMultiNodeUploadCapacity, ensureStorageNodesHydrated } from '@logic/services/s3StorageService';
import { saveLibraryItemWithShard, fetchLibraryItemByIdFromSupabase } from '@logic/services/LibrarySupabaseService';
import { extractMetadataWithAI, enrichMetadataFromFormFields } from '@logic/services/AddCollectionService';
import { extractTextFromFile } from '@logic/services/localExtractorService';
import { getSupportingReferencesStructuredFrontend } from '@logic/services/LiteratureService';
import { searchYouTubeVideos, synthesizePedagogicalQuery } from '@logic/services/youtubeSearchService';
import { searchImages, synthesizeVisualQuery, extractCoreTopicWords } from '@logic/services/imageSearchService';
import { useAsyncWorkflow } from '@logic/hooks/useAsyncWorkflow';
import { 
  CheckIcon, 
  LinkIcon, 
  DocumentIcon, 
  CloudArrowUpIcon, 
  ArrowPathIcon, 
  SparklesIcon, 
  FingerPrintIcon, 
  XMarkIcon, 
  EyeIcon, 
  TrashIcon, 
  CheckCircleIcon 
} from '@heroicons/react/24/outline';
import { 
  CheckCircleIcon as CheckCircleSolidIcon 
} from '@heroicons/react/24/solid';
import { FileText, ShieldAlert } from 'lucide-react';
import { showXeenapsAlert, XEENAPS_SWAL_CONFIG } from '@logic/utils/swalUtils';
import { showXeenapsToast } from '@logic/utils/toastUtils';
import { sanitizeAndDeduplicateKeyqueries } from '@logic/utils/keyqueriesUtils';
import {
  LibraryDuplicateMatch,
  extractFileExtension,
  extractGoogleDriveFileId,
  findLibraryDuplicates,
  resolveFileFormatFromExtension,
} from '@logic/utils/libraryDuplicateUtils';
import { 
  FormPageContainer, 
  FormStickyHeader, 
  FormContentArea, 
  FormField, 
  FormDropdown,
  FormAutoTextarea
} from '@ui/components/common/FormComponents';
import LibraryAbstractEditor from './components/LibraryAbstractEditor';
import LibraryAnalysisLoaderModal from './components/LibraryAnalysisLoaderModal';
import {
  isSameArticleAsLibraryItem,
  formatReferenceCitationText,
} from './utils/libraryReferenceMapper';
import { useGuidedTour } from '@logic/context/GuidedTourContext';
import TourTriggerButton from '@ui/components/common/TourTriggerButton';
import { useLibraryAddTourDemo } from './useLibraryAddTourDemo';

interface LibraryFormProps {
  onComplete: () => void;
  items: LibraryItem[];
}

const EMPTY_LIBRARY_ITEMS: LibraryItem[] = [];

const LibraryForm: React.FC<LibraryFormProps> = ({ onComplete, items = EMPTY_LIBRARY_ITEMS }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const { startTour } = useGuidedTour();
  const addTourDemo = useLibraryAddTourDemo();
  const tourAutoStartHandledRef = useRef(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isPreparingUpload, setIsPreparingUpload] = useState(false);
  const [extractionStage, setExtractionStage] = useState<'IDLE' | 'READING' | 'BYPASS' | 'AI_ANALYSIS' | 'FETCHING_ID'>('IDLE');
  const [file, setFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const sourceReferenceMetaRef = useRef<{
    sourceLibraryItemId: string;
    doi?: string;
    paperId?: string;
    title?: string;
  } | null>(null);
  
  // Validation Modal State
  const [showValidationModal, setShowValidationModal] = useState(false);
  const [tempExtractedText, setTempExtractedText] = useState('');
  const [extractionProgress, setExtractionProgress] = useState(0);
  const dirtySearchQueriesRef = useRef<{ literature: boolean; youtube: boolean; image: boolean }>({
    literature: false,
    youtube: false,
    image: false,
  });
  const acknowledgedEarlyLinkRef = useRef<string>('');

  // Initialize the workflow hook with 300s timeout to allow full Groq -> OpenRouter -> Gemini cascade
  const workflow = useAsyncWorkflow(300000);

  const CATEGORY_OPTIONS = [
    "Algorithm", "Blog Post", "Book", "Book Chapter", "Business Report", "Case Report", "Case Series", 
    "Checklist", "Checklist Model", "Clinical Guideline", "Conference Paper", "Course Module", "Dataset", 
    "Dissertation", "Exam Bank", "Form", "Framework", "Guideline (Non-Clinical)", "Idea Draft", "Image", 
    "Infographic", "Journal Entry", "Lecture Note", "Magazine Article", "Manual", "Meeting Note", "Memo", 
    "Meta-analysis", "Mindmap", "Model", "Newspaper Article", "Original Research", "Podcast", "Policy Brief", 
    "Preprint", "Presentation Slide", "Proceedings", "Project Document", "Proposal", "Protocol", "Rapid Review", 
    "Reflection", "Review Article", "Scoping Review", "Standard Operating Procedure (SOP)", "Study Guide", 
    "Syllabus", "Summary", "Systematic Review", "Teaching Material", "Technical Report", "Template", "Thesis", 
    "Toolkit", "Video", "Web Article", "Webpage Snapshot", "White Paper", "Working Paper", "Other"
  ];
  
  const [formData, setFormData] = useState({
    addMethod: 'FILE' as 'LINK' | 'FILE', 
    type: LibraryType.LITERATURE, 
    category: '',
    topic: '',
    subTopic: '',
    title: '',
    authors: [] as string[],
    publisher: '',
    journalName: '',
    volume: '',
    issue: '',
    pages: '',
    year: '',
    fullDate: '',
    doi: '',
    issn: '',
    isbn: '',
    pmid: '',
    arxivId: '',
    bibcode: '',
    abstract: '',
    mainInfo: '', 
    keywords: [] as string[],
    labels: [] as string[],
    keyqueries: [] as string[],
    url: '',
    fileId: '',
    imageView: '',
    youtubeId: '',
    chunks: [] as string[],
    extractedText: '', // This will only be filled if user accepts in modal
    supportingReferences: undefined as SupportingData | undefined,
    detectedLinkFormat: undefined as FileFormat | undefined
  });

  // Auto-start guided tour when routed from LibraryTourHubModal or AppTourHubPage
  useEffect(() => {
    const state = location.state as any;
    if (state?.startTourId === 'library-add' && !tourAutoStartHandledRef.current) {
      tourAutoStartHandledRef.current = true;
      const tourReturnRoute = state.tourReturnRoute;
      const tourReopenHubId = state.tourReopenHubId;
      navigate('/add', { replace: true, state: {} });
      void startTour('library-add', {
        ...(tourReturnRoute ? { returnRoute: tourReturnRoute } : {}),
        ...(tourReopenHubId ? { reopenHubId: tourReopenHubId } : {}),
      });
    }
  }, [location.state, navigate, startTour]);

  // Handle Prefilled Reference or DOI from External Redirect (e.g., Relevant References / FindArticle)
  useEffect(() => {
    const state = location.state as any;
    const prefilledRef = state?.prefilledReference;
    const prefilledDoi = state?.prefilledDoi;

    if (prefilledRef) {
      const cleanDoi = String(prefilledRef.doi || '')
        .replace(/^https?:\/\/doi\.org\//i, '')
        .trim();
      const targetUrl = String(
        prefilledRef.pdfUrl ||
          prefilledRef.oaUrl ||
          (cleanDoi ? `https://doi.org/${cleanDoi}` : prefilledRef.url || '')
      ).trim();
      const authorNames = Array.isArray(prefilledRef.authors)
        ? prefilledRef.authors
            .map((a: any) => (typeof a === 'string' ? a : a?.name))
            .filter(Boolean)
        : [];
      const venueStr = String(prefilledRef.venue || '').trim();
      const yearStr = prefilledRef.year ? String(prefilledRef.year).trim() : '';

      setFormData(prev => ({
        ...prev,
        addMethod: 'LINK',
        type: LibraryType.LITERATURE,
        url: targetUrl,
        doi: cleanDoi,
        title: String(prefilledRef.title || '').trim(),
        authors: authorNames,
        year: yearStr,
        journalName: venueStr,
        publisher: venueStr,
        abstract: String(prefilledRef.abstract || '').trim(),
      }));

      if (prefilledRef.sourceLibraryItemId) {
        sourceReferenceMetaRef.current = {
          sourceLibraryItemId: String(prefilledRef.sourceLibraryItemId),
          doi: cleanDoi,
          paperId: prefilledRef.paperId ? String(prefilledRef.paperId) : '',
          title: String(prefilledRef.title || '').trim(),
        };
      }

      window.history.replaceState({}, document.title);
      setTimeout(() => {
        void executePrefilledReferenceAnalysis(prefilledRef);
      }, 50);
      return;
    }

    if (prefilledDoi) {
      setFormData(prev => ({
        ...prev,
        addMethod: 'LINK',
        url: prefilledDoi,
        doi: prefilledDoi
      }));
      // Clear state to prevent re-triggering on manual route changes within session
      window.history.replaceState({}, document.title);
    }
  }, [location.state]);

  const existingValues = useMemo(() => ({
    topics: Array.from(new Set(items.map(i => i.topic).filter(Boolean))),
    subTopics: Array.from(new Set(items.map(i => i.subTopic).filter(Boolean))),
    publishers: Array.from(new Set(items.map(i => i.publisher).filter(Boolean))),
    journalNames: Array.from(new Set(items.map(i => i.journalName).filter(Boolean))),
    allAuthors: Array.from(new Set(items.flatMap(i => i.authors || []).filter(Boolean))),
    allKeywords: Array.from(new Set(items.flatMap(i => i.tags?.keywords || []).filter(Boolean))),
    allLabels: Array.from(new Set(items.flatMap(i => i.tags?.labels || []).filter(Boolean))),
  }), [items]);

  const resetMetadataFields = (keepInput?: boolean) => {
    setFormData(prev => ({
      ...prev,
      category: '',
      topic: '',
      subTopic: '',
      title: '',
      authors: [],
      publisher: '',
      journalName: '',
      volume: '',
      issue: '',
      pages: '',
      year: '',
      fullDate: '',
      // Field Lock: Preserve primary input box values
      doi: '',
      url: keepInput && prev.addMethod === 'LINK' ? prev.url : '',
      issn: '',
      isbn: '',
      pmid: '',
      arxivId: '',
      bibcode: '',
      abstract: '',
      mainInfo: '',
      keywords: [],
      labels: [],
      keyqueries: [],
      imageView: '',
      youtubeId: '',
      extractedText: '',
      chunks: [],
      supportingReferences: undefined,
      detectedLinkFormat: undefined
    }));
    dirtySearchQueriesRef.current = { literature: false, youtube: false, image: false };
    // Fix: Only clear file if NOT keeping input (manual reset)
    if (!keepInput) {
      setFile(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const setMode = (mode: 'FILE' | 'LINK') => {
    if (addTourDemo.isActive) return;
    resetMetadataFields(false);
    setFormData(prev => ({ ...prev, addMethod: mode }));
  };

  const chunkifyText = (text: string): string[] => {
    if (!text) return [];
    const limitTotal = 200000;
    const limitedText = text.substring(0, limitTotal);
    const chunkSize = 20000;
    const chunks: string[] = [];
    for (let i = 0; i < limitedText.length; i += chunkSize) {
      if (chunks.length >= 10) break;
      chunks.push(limitedText.substring(i, i + chunkSize));
    }
    return chunks;
  };

  // Check if URL is considered "Safe" (YouTube, Drive, Docs)
  const isSafeSource = (url: string) => {
    const safePatterns = [
      /youtube\.com/i,
      /youtu\.be/i,
      /drive\.google\.com/i,
      /docs\.google\.com/i
    ];
    return safePatterns.some(pattern => pattern.test(url));
  };

  const isDoiInput = (input: string): boolean => {
    const clean = input.trim();
    return /10\.\d{4,9}\/[-._;()/:A-Za-z0-9]+/i.test(clean) || /doi\.org\/10\.\d{4,9}/i.test(clean);
  };

  const isExtractableUrl = (input: string): boolean => {
    const clean = input.trim().toLowerCase();
    if (!clean) return false;
    if (isDoiInput(clean)) return true;
    if (/^(?:pmid:\s*)?\d{5,9}$/i.test(clean) || /^(?:arxiv:\s*)?\d{4}\.\d{4,5}/i.test(clean)) return true;
    if (clean.includes('drive.google.com') || clean.includes('docs.google.com')) return true;
    if (clean.includes('dropbox.com') || clean.includes('1drv.ms') || clean.includes('onedrive.live.com')) return true;
    if (clean.includes('youtube.com') || clean.includes('youtu.be')) return true;
    if (/\.(pdf|docx|pptx|txt|md)($|\?)/i.test(clean)) return true;
    return false;
  };

  const escapeHtmlText = (raw: string): string =>
    String(raw || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  const promptDuplicateWarning = async (
    matches: LibraryDuplicateMatch[],
    heading: string = 'Possible Duplicate Detected'
  ): Promise<boolean> => {
    const previewList = matches
      .slice(0, 3)
      .map((m) => {
        const title = escapeHtmlText(m.item.title || 'Untitled');
        const fmt = escapeHtmlText(m.item.format || 'URL');
        const reasons = escapeHtmlText(m.reasons.join(' + '));
        return `<li style="margin-bottom:0.375rem;"><strong>${title}</strong> <span style="opacity:0.75;">(${fmt} · Matched by ${reasons})</span></li>`;
      })
      .join('');
    const extraCount = matches.length > 3 ? `<div style="margin-top:0.25rem;opacity:0.75;">+ ${matches.length - 3} more matching item(s)</div>` : '';

    const result = await Swal.fire({
      ...XEENAPS_SWAL_CONFIG,
      icon: 'warning',
      title: heading,
      html: `<div style="text-align:left;font-size:0.875rem;line-height:1.5;">
               <p style="margin-bottom:0.5rem;">A collection item with the same format already exists in your Library:</p>
               <ul style="padding-left:1.125rem;margin:0 0 0.75rem 0;">${previewList}</ul>
               ${extraCount}
               <p style="margin:0;">Do you want to continue anyway or cancel?</p>
             </div>`,
      confirmButtonText: 'Continue',
      showCancelButton: true,
      cancelButtonText: 'Cancel',
    });

    return Boolean(result.isConfirmed);
  };

  const confirmEarlyDuplicateBeforeAnalyze = async (rawInput: string): Promise<boolean> => {
    const cleanInput = rawInput.trim();
    if (!cleanInput || acknowledgedEarlyLinkRef.current === cleanInput) return true;

    const doiMatch = cleanInput.match(/10\.\d{4,9}\/[-._;()/:A-Za-z0-9]+/i);
    const gdriveId = extractGoogleDriveFileId(cleanInput);
    const candidateDoi = doiMatch ? doiMatch[0] : '';

    let matches = findLibraryDuplicates({
      doi: candidateDoi,
      url: cleanInput,
      targetFormat: FileFormat.URL,
      existingItems: items,
    });

    if (matches.length === 0 && gdriveId) {
      matches = findLibraryDuplicates({
        url: cleanInput,
        targetFormat: FileFormat.PDF,
        existingItems: items,
      });
    }

    if (matches.length === 0) return true;

    const shouldContinue = await promptDuplicateWarning(
      matches,
      'This Link / DOI Already Exists'
    );
    if (shouldContinue) {
      acknowledgedEarlyLinkRef.current = cleanInput;
    }
    return shouldContinue;
  };

  // URL input and paste handlers with auto-trigger for DOI
  const handleUrlChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setFormData(prev => ({ ...prev, url: val }));

    const cleanVal = val.trim();
    if (isDoiInput(cleanVal) && extractionStage === 'IDLE' && !isSubmitting) {
      setTimeout(() => {
        void (async () => {
          const ok = await confirmEarlyDuplicateBeforeAnalyze(cleanVal);
          if (ok) {
            startExtractionProcess(cleanVal);
          }
        })();
      }, 150);
    }
  };

  const handleUrlPaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData('text');
    if (pasted && isDoiInput(pasted.trim()) && extractionStage === 'IDLE' && !isSubmitting) {
      e.preventDefault();
      const cleanPasted = pasted.trim();
      setFormData(prev => ({ ...prev, url: cleanPasted }));
      setTimeout(() => {
        void (async () => {
          const ok = await confirmEarlyDuplicateBeforeAnalyze(cleanPasted);
          if (ok) {
            startExtractionProcess(cleanPasted);
          }
        })();
      }, 100);
    }
  };

  // The Manual Trigger Function
  const handleManualAnalysis = async () => {
    const inputVal = formData.url.trim();
    
    if (!inputVal) {
      showXeenapsToast('warning', 'Please enter a valid URL or Identifier first.');
      return;
    }

    const earlyOk = await confirmEarlyDuplicateBeforeAnalyze(inputVal);
    if (!earlyOk) return;

    // Direct extraction for safe sources and academic identifiers
    const isAcademic = detectAcademicUrl(inputVal).type || 
      /^(?:doi:\s*)?10\.\d{4,9}\/[-._;()/:A-Za-z0-9]+/i.test(inputVal) || 
      /^(?:pmid:\s*)?\d{5,9}$/i.test(inputVal) ||
      /^(?:arxiv:\s*)?\d{4}\.\d{4,5}(?:v\d+)?/i.test(inputVal);

    let isRisk = false;
    if (!isAcademic && !isSafeSource(inputVal)) {
      isRisk = true; // General unknown websites
    }

    if (isRisk) {
      const result = await Swal.fire({
        ...XEENAPS_SWAL_CONFIG,
        icon: 'warning',
        title: 'Source Warning',
        html: `Direct Website/Identifier extraction may result in incomplete data due to paywalls or bot protection.<br/><br/>
               The system will attempt to extract content, but you should verify the result in the next step.`,
        confirmButtonText: 'Proceed & Analyze',
        showCancelButton: true,
        cancelButtonText: 'Cancel'
      });

      if (!result.isConfirmed) return;
    } else {
      const result = await Swal.fire({
        ...XEENAPS_SWAL_CONFIG,
        icon: 'question',
        title: 'Analyze Content?',
        text: `Ready to extract metadata and analyze content from this source. Would you like to proceed?`,
        showCancelButton: true,
        confirmButtonText: 'Analyze Now',
        cancelButtonText: 'Cancel'
      });

      if (!result.isConfirmed) return;
    }

    startExtractionProcess(inputVal);
  };

  const startExtractionProcess = (inputValue: string, providerOverride?: string) => {
    resetMetadataFields(true); // Clear old metadata but keep input
    const cleanInput = inputValue.trim();

    workflow.execute(
      async (signal) => {
        // 1. Check if the input is an academic identifier (DOI, PubMed, PMC, arXiv) or academic journal URL
        const academic = detectAcademicUrl(cleanInput);
        const doiMatch = cleanInput.match(/10\.\d{4,9}\/[-._;()/:A-Za-z0-9]+/i);
        const isNumericPmid = /^\d{5,9}$/.test(cleanInput);
        const isArxiv = cleanInput.match(/(?:arxiv:\s*)?(\d{4}\.\d{4,5}(?:v\d+)?)/i);

        if (academic.type || doiMatch || isNumericPmid || isArxiv) {
          setExtractionStage('FETCHING_ID');
          let data: any = null;
          if (academic.type) {
            data = await resolveAcademicUrl(cleanInput, signal);
          } else if (doiMatch) {
            data = await resolveDoi(doiMatch[0], signal);
          } else if (isNumericPmid) {
            data = await resolvePmid(cleanInput, signal);
          } else if (isArxiv && isArxiv[1]) {
            data = await resolveAcademicUrl(`https://arxiv.org/abs/${isArxiv[1]}`, signal);
          }

          if (data && data.status === 'success') {
            // Academic reference: Metadata only, 0% S3 full-text shard
            const identifiers = {
              doi: data.doi || '',
              pmid: data.pmid || '',
              arxivId: data.arxivId || ''
            };
            await runExtractionWorkflow("", [], identifiers, {
              title: data.title || '',
              authors: data.authors ? (Array.isArray(data.authors) ? data.authors : data.authors.split(', ')) : [],
              publisher: data.journal || '',
              journalName: data.journal || '',
              year: data.year || '',
              doi: data.doi || '',
              pmid: data.pmid || '',
              arxivId: data.arxivId || '',
              abstract: data.abstract || '',
              url: data.pdfUrl || (data.doi ? `https://doi.org/${data.doi}` : cleanInput)
            }, signal, providerOverride);
            return;
          } else {
            showXeenapsToast('info', 'Automatic academic metadata was not found. Please fill in the form manually.');
            setFormData(prev => ({
              ...prev,
              url: cleanInput,
              doi: doiMatch ? doiMatch[0] : prev.doi,
              pmid: isNumericPmid ? cleanInput : prev.pmid
            }));
            return;
          }
        }

        // 2. Check if the URL is Google Drive / Docs / Slides / Sheets (Only GDrive supported for cloud extraction)
        const isGoogleDrive = cleanInput.includes('drive.google.com') || cleanInput.includes('docs.google.com');

        if (isGoogleDrive) {
          setExtractionStage('READING');
          const data = await extractFromPublicUrl(cleanInput, signal);
          if (data.status === 'success') {
            const ctLower = String(data.contentType || '').toLowerCase();
            const fnLower = String(data.fileName || '').toLowerCase();
            const detectedCloudFormat: FileFormat | undefined =
              ctLower.includes('pdf') || fnLower.endsWith('.pdf')
                ? FileFormat.PDF
                : ctLower.includes('wordprocessingml') || fnLower.endsWith('.docx')
                  ? FileFormat.DOCX
                  : ctLower.includes('presentationml') || fnLower.endsWith('.pptx')
                    ? FileFormat.PPTX
                    : undefined;
            setFormData(prev => ({
              ...prev,
              detectedLinkFormat: detectedCloudFormat
            }));
            const ids = { 
              doi: data.detectedDoi, 
              isbn: data.detectedIsbn, 
              issn: data.detectedIssn, 
              pmid: data.detectedPmid, 
              arxivId: data.detectedArxiv, 
              imageView: data.imageView 
            };
            await runExtractionWorkflow(data.extractedText, chunkifyText(data.extractedText), ids, { url: cleanInput }, signal, providerOverride);
          } else if (data.status === 'error') {
            throw new Error(data.message || 'Failed to extract document content from Google Drive.');
          }
          return;
        }

        // 3. Check if YouTube link
        const isYouTube = cleanInput.includes('youtube.com') || cleanInput.includes('youtu.be');
        if (isYouTube) {
          setExtractionStage('IDLE');
          setFormData(prev => ({
            ...prev,
            url: cleanInput,
            publisher: 'Youtube',
            category: 'Video',
            youtubeId: cleanInput
          }));
          showXeenapsToast('success', 'YouTube link detected.');
          return;
        }

        // 4. General web URLs (or other cloud storage like OneDrive/Dropbox) -> Pure Citation Link without automatic extraction
        setExtractionStage('IDLE');
        showXeenapsAlert({
          icon: 'info',
          title: 'Reference Link Only',
          text: 'The link is saved as a direct citation reference without automatic text extraction. Please enter the document details manually.'
        });
        setFormData(prev => ({
          ...prev,
          url: cleanInput
        }));
      },
      () => setExtractionStage('IDLE'),
      handleExtractionError
    );
  };

  /**
   * Unified workflow for enrichment
   */
  const runExtractionWorkflow = async (
    extractedText: string, 
    chunks: string[], 
    identifiers: { doi?: string, isbn?: string, issn?: string, pmid?: string, arxivId?: string, imageView?: string } = {},
    initialMetadata: Partial<LibraryItem> = {},
    signal?: AbortSignal,
    providerOverride?: string
  ) => {
    let baseData: Partial<LibraryItem> = { ...formData, ...initialMetadata };
    let validatedIdentifiers = { ...identifiers };
    
    // STEP 1: Search Official Metadata if identifier found and title is missing
    const targetId = identifiers.doi || identifiers.isbn || identifiers.issn || identifiers.pmid || identifiers.arxivId;
    if (!initialMetadata.title && targetId) {
      setExtractionStage('FETCHING_ID');
      try {
        const officialData = await resolveAcademicUrl(targetId, signal) || (targetId.startsWith('10.') ? await resolveDoi(targetId, signal) : null);
        if (officialData && officialData.status === 'success') {
          const isExtractedDocumentMatch = !extractedText || !extractedText.trim()
            ? true
            : doesResolvedMetadataMatchDocument(officialData.title, extractedText);

          if (isExtractedDocumentMatch) {
            const mapped: any = {
              title: officialData.title || '',
              authors: officialData.authors ? (Array.isArray(officialData.authors) ? officialData.authors : officialData.authors.split(', ')) : [],
              publisher: officialData.journal || '',
              journalName: officialData.journal || '',
              year: officialData.year || '',
              doi: officialData.doi || '',
              pmid: officialData.pmid || '',
              arxivId: officialData.arxivId || '',
              abstract: officialData.abstract || ''
            };
            baseData = { ...baseData, ...mapped };
            setFormData(prev => ({ ...prev, ...mapped }));
          } else {
            // Identifier belonged to a cited reference inside the file (e.g. lecture slides), not the file itself
            validatedIdentifiers = { imageView: identifiers.imageView };
          }
        }
      } catch (e) {
        console.warn("Identifier lookup failed:", e);
      }
    }

    if (identifiers.imageView) {
      setFormData(prev => ({ ...prev, imageView: identifiers.imageView }));
      baseData.imageView = identifiers.imageView;
    }

    // STEP 2: Enrich with AI Librarian (extracts metadata + targeted queries + 3 articles + 3 youtube videos + images)
    setExtractionStage('AI_ANALYSIS');

    const aiEnriched = await extractMetadataWithAI(extractedText, baseData, signal, providerOverride);
    
    // YouTube Specific Logic Overrides
    const isYouTube = extractedText.includes("YOUTUBE_METADATA") || (baseData.url && (baseData.url.includes('youtube.com') || baseData.url.includes('youtu.be')));
    if (isYouTube) {
      aiEnriched.publisher = "Youtube";
      aiEnriched.category = "Video";
    }

    // Robust Normalization for Category
    const normalizedCategory = (() => {
      if (!aiEnriched.category) return '';
      const target = aiEnriched.category.trim();
      const exact = CATEGORY_OPTIONS.find(opt => opt.toLowerCase() === target.toLowerCase());
      if (exact) return exact;
      const fuzzy = CATEGORY_OPTIONS.find(opt => target.toLowerCase().includes(opt.toLowerCase()) || opt.toLowerCase().includes(target.toLowerCase()));
      return fuzzy || target;
    })();

    // POPULATE FORM
    dirtySearchQueriesRef.current = { literature: false, youtube: false, image: false };
    setFormData(prev => {
      const finalEnriched = { ...aiEnriched };
      
      // Never overwrite user's primary URL
      delete (finalEnriched as any).url;

      // Decide whether to show review modal or auto-accept
      let shouldReview = false;
      if (prev.addMethod === 'LINK' && extractedText && !isSafeSource(prev.url)) {
        shouldReview = true;
      }
      
      // If we don't review, we auto-accept the text
      const finalExtractedText = shouldReview ? '' : extractedText;

      if (shouldReview) {
        // Trigger Modal
        setTempExtractedText(extractedText);
        setShowValidationModal(true);
      } else {
        // Auto Accept (Safe Source or File)
        if (extractedText) {
          showXeenapsToast('success', 'Content analyzed and auto-filled.');
        }
      }

      return {
        ...prev,
        ...finalEnriched,
        doi: validatedIdentifiers.doi || finalEnriched.doi || prev.doi,
        isbn: validatedIdentifiers.isbn || finalEnriched.isbn || prev.isbn,
        issn: validatedIdentifiers.issn || finalEnriched.issn || prev.issn,
        pmid: validatedIdentifiers.pmid || finalEnriched.pmid || prev.pmid,
        arxivId: validatedIdentifiers.arxivId || finalEnriched.arxivId || prev.arxivId,
        authors: (aiEnriched.authors && aiEnriched.authors.length > 0) ? aiEnriched.authors : prev.authors,
        keywords: ((aiEnriched as any).keywords && (aiEnriched as any).keywords.length > 0) ? (aiEnriched as any).keywords : prev.keywords,
        labels: ((aiEnriched as any).labels && (aiEnriched as any).labels.length > 0) ? (aiEnriched as any).labels : prev.labels,
        keyqueries: ((aiEnriched as any).keyqueries && (aiEnriched as any).keyqueries.length > 0) ? (aiEnriched as any).keyqueries : prev.keyqueries,
        category: normalizedCategory,
        topic: (aiEnriched.topic && aiEnriched.topic !== "") ? aiEnriched.topic : (baseData.topic || prev.topic),
        subTopic: (aiEnriched.subTopic && aiEnriched.subTopic !== "") ? aiEnriched.subTopic : (baseData.subTopic || prev.subTopic),
        publisher: (aiEnriched.publisher && aiEnriched.publisher !== "") ? aiEnriched.publisher : (baseData.publisher || prev.publisher),
        journalName: (aiEnriched.journalName && aiEnriched.journalName !== "") ? aiEnriched.journalName : (baseData.journalName || prev.journalName),
        mainInfo: aiEnriched.mainInfo || prev.mainInfo,
        imageView: aiEnriched.imageView || identifiers.imageView || prev.imageView,
        youtubeId: aiEnriched.youtubeId || prev.youtubeId,
        supportingReferences: aiEnriched.supportingReferences || prev.supportingReferences,
        chunks: chunks,
        extractedText: finalExtractedText || extractedText 
      };
    });
  };

  const handleExtractionError = (err: any) => {
    setExtractionStage('IDLE');
    if (err.message === 'TIMEOUT') {
      showXeenapsAlert({ icon: 'error', title: 'Process Failed', text: 'Timeout (30s).' });
    } else {
      showXeenapsAlert({ icon: 'warning', title: 'Extraction Failed', text: err.message || 'Error occurred.' });
    }
  };

  // Helper to verify if format is locally extractable
  const isExtractable = (targetFile: File): boolean => {
    const ext = extractFileExtension(targetFile.name);
    return ['pdf', 'docx', 'pptx', 'txt', 'md'].includes(ext);
  };

  // Shared file validation & staging for both file picker and drag-and-drop
  const processSelectedFile = async (selectedFile: File) => {
    // 1. Enforce 25 MB safety limit
    const limitBytes = 25 * 1024 * 1024; // 25 MB
    if (selectedFile.size > limitBytes) {
      Swal.fire({
        ...XEENAPS_SWAL_CONFIG,
        icon: 'error',
        title: 'File Too Large',
        text: `Your file size (${(selectedFile.size / (1024 * 1024)).toFixed(2)} MB) exceeds the 25 MB maximum limit. Please use the LINK upload method to attach large file references.`
      });
      return;
    }

    setFile(selectedFile);

    // 2. Real-time Quota Limit Check with immediate spin loader feedback
    setIsPreparingUpload(true);
    let isQuotaExceeded = false;
    try {
      await ensureStorageNodesHydrated().catch(() => {});
      const capacity = await checkMultiNodeUploadCapacity(selectedFile.size);
      if (!capacity.ok && capacity.reason === 'QUOTA_EXCEEDED') {
        isQuotaExceeded = true;
      }
    } catch (err) {
      console.warn("Quota validation bypassed", err);
    } finally {
      setIsPreparingUpload(false);
    }

    if (isQuotaExceeded) {
      setFile(null);
      Swal.fire({
        ...XEENAPS_SWAL_CONFIG,
        icon: 'warning',
        title: 'Storage Full',
        text: 'Your remaining storage quota is insufficient for this file. Please free up space or add a new storage node.'
      });
      return;
    }

    // 3. Extractability popup prompt
    if (isExtractable(selectedFile)) {
      Swal.fire({
        ...XEENAPS_SWAL_CONFIG,
        title: 'Analyze File?',
        text: `Supported format detected for local text extraction (${selectedFile.name.split('.').pop()?.toUpperCase()}). Would you like to start extracting data now?`,
        icon: 'question',
        showCancelButton: true,
        confirmButtonText: 'Analyze File',
        cancelButtonText: 'Not Now'
      }).then((result) => {
        if (result.isConfirmed) {
          setTimeout(() => {
            void executeFileAnalysis(selectedFile);
          }, 100);
        } else {
          showXeenapsToast('info', 'File uploaded. You can run manual analysis later.');
        }
      });
    } else {
      showXeenapsToast('info', 'This file format is classified as Stored Asset-only. Document content cannot be parsed locally.');
    }
  };

  // STAGING FILE: Wait for manual trigger
  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFile = e.target.files?.[0];
    // Reset input immediately so re-uploading the same file triggers onChange cleanly
    e.target.value = '';
    if (selectedFile) {
      await processSelectedFile(selectedFile);
    }
  };

  const handleDragEnter = (e: React.DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (!isFormDisabled) {
      setIsDragging(true);
    }
  };

  const handleDragOver = (e: React.DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (!isFormDisabled && !isDragging) {
      setIsDragging(true);
    }
  };

  const handleDragLeave = (e: React.DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.currentTarget.contains(e.relatedTarget as Node)) return;
    setIsDragging(false);
  };

  const handleDrop = async (e: React.DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    if (isFormDisabled) return;
    const droppedFile = e.dataTransfer.files?.[0];
    if (droppedFile) {
      await processSelectedFile(droppedFile);
    }
  };

  const handleRemoveFile = () => {
    setFile(null);
    setFormData(prev => ({ ...prev, extractedText: '', chunks: [] }));
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
    showXeenapsToast('info', 'Uploaded file removed.');
  };

  const executeFileAnalysis = async (targetFile?: File, providerOverride?: string) => {
    const fileToProcess = targetFile || file;
    if (!fileToProcess) return;

    resetMetadataFields(true);
    setExtractionProgress(0);
    
    workflow.execute(
      async (signal) => {
        setExtractionStage('READING');
        const { extractedText, detectedIdentifiers } = await extractTextFromFile(fileToProcess, (p) => {
          setExtractionProgress(p);
        });
        if (signal.aborted) return;
        if (extractedText) {
          await runExtractionWorkflow(
            extractedText, 
            chunkifyText(extractedText), 
            detectedIdentifiers, 
            {}, 
            signal,
            providerOverride
          );
        } else {
          // If no selectable text was found, proceed with detected identifiers if any
          await runExtractionWorkflow(
            "", 
            [], 
            detectedIdentifiers, 
            {}, 
            signal,
            providerOverride
          );
        }
      },
      () => setExtractionStage('IDLE'),
      handleExtractionError
    );
  };

  const executePrefilledReferenceAnalysis = async (prefRef: any, providerOverride?: string) => {
    if (!prefRef) return;

    workflow.execute(
      async (signal) => {
        const cleanDoi = String(prefRef.doi || '')
          .replace(/^https?:\/\/doi\.org\//i, '')
          .trim();
        let targetUrl = String(
          prefRef.pdfUrl ||
            prefRef.oaUrl ||
            (cleanDoi ? `https://doi.org/${cleanDoi}` : prefRef.url || '')
        ).trim();

        let title = String(prefRef.title || '').trim();
        let authors: string[] = Array.isArray(prefRef.authors)
          ? prefRef.authors.map((a: any) => (typeof a === 'string' ? a : a?.name)).filter(Boolean)
          : [];
        let venue = String(prefRef.venue || '').trim();
        let year = prefRef.year ? String(prefRef.year).trim() : '';
        let abstractText = String(prefRef.abstract || '').trim();
        let resolvedPmid = '';
        let resolvedArxivId = '';

        // Soft academic lookup only to fill missing gaps without failing on publisher anti-bot
        const academic = targetUrl ? detectAcademicUrl(targetUrl) : { type: null };
        if (cleanDoi || academic.type) {
          setExtractionStage('FETCHING_ID');
          try {
            const official = academic.type
              ? await resolveAcademicUrl(targetUrl, signal)
              : await resolveDoi(cleanDoi, signal);
            if (official && official.status === 'success') {
              if (!title && official.title) title = official.title;
              if (authors.length === 0 && official.authors) {
                authors = Array.isArray(official.authors)
                  ? official.authors
                  : String(official.authors).split(', ').filter(Boolean);
              }
              if (!venue && official.journal) venue = official.journal;
              if (!year && official.year) year = String(official.year);
              if (!abstractText && official.abstract) abstractText = official.abstract;
              if (official.pmid) resolvedPmid = official.pmid;
              if (official.arxivId) resolvedArxivId = official.arxivId;
              if (!targetUrl && official.pdfUrl) targetUrl = official.pdfUrl;
            }
          } catch (lookupErr) {
            console.warn('Soft prefilled lookup skipped:', lookupErr);
          }
        }

        const baseMeta: Partial<LibraryItem> = {
          title,
          authors,
          publisher: venue,
          journalName: venue,
          year,
          doi: cleanDoi,
          pmid: resolvedPmid,
          arxivId: resolvedArxivId,
          abstract: abstractText,
          url: targetUrl,
        };

        const aiSnippet = [
          title ? `Title: ${title}` : '',
          authors.length > 0 ? `Authors: ${authors.join(', ')}` : '',
          year ? `Year: ${year}` : '',
          venue ? `Journal: ${venue}` : '',
          cleanDoi ? `DOI: ${cleanDoi}` : '',
          abstractText ? `\nABSTRACT\n${abstractText}` : '',
        ]
          .filter(Boolean)
          .join('\n');

        setExtractionStage('AI_ANALYSIS');

        const aiEnriched = await extractMetadataWithAI(
          aiSnippet,
          baseMeta,
          signal,
          providerOverride
        );

        const normalizedCategory = (() => {
          if (!aiEnriched.category) return '';
          const target = aiEnriched.category.trim();
          const exact = CATEGORY_OPTIONS.find(opt => opt.toLowerCase() === target.toLowerCase());
          if (exact) return exact;
          const fuzzy = CATEGORY_OPTIONS.find(
            opt =>
              target.toLowerCase().includes(opt.toLowerCase()) ||
              opt.toLowerCase().includes(target.toLowerCase())
          );
          return fuzzy || target;
        })();

        dirtySearchQueriesRef.current = { literature: false, youtube: false, image: false };
        setFormData(prev => {
          const finalEnriched = { ...aiEnriched };
          delete (finalEnriched as any).url;
          return {
            ...prev,
            ...finalEnriched,
            title: title || finalEnriched.title || prev.title,
            authors: authors.length > 0 ? authors : (finalEnriched.authors || prev.authors),
            year: year || finalEnriched.year || prev.year,
            doi: cleanDoi || finalEnriched.doi || prev.doi,
            pmid: resolvedPmid || finalEnriched.pmid || prev.pmid,
            arxivId: resolvedArxivId || finalEnriched.arxivId || prev.arxivId,
            publisher: venue || finalEnriched.publisher || prev.publisher,
            journalName: venue || finalEnriched.journalName || prev.journalName,
            abstract: abstractText || finalEnriched.abstract || prev.abstract,
            keywords:
              (aiEnriched as any).keywords && (aiEnriched as any).keywords.length > 0
                ? (aiEnriched as any).keywords
                : prev.keywords,
            labels:
              (aiEnriched as any).labels && (aiEnriched as any).labels.length > 0
                ? (aiEnriched as any).labels
                : prev.labels,
            keyqueries:
              (aiEnriched as any).keyqueries && (aiEnriched as any).keyqueries.length > 0
                ? (aiEnriched as any).keyqueries
                : prev.keyqueries,
            category: normalizedCategory || prev.category,
            topic: aiEnriched.topic || prev.topic,
            subTopic: aiEnriched.subTopic || prev.subTopic,
            mainInfo: aiEnriched.mainInfo || prev.mainInfo,
            imageView: aiEnriched.imageView || prev.imageView,
            youtubeId: aiEnriched.youtubeId || prev.youtubeId,
            supportingReferences: aiEnriched.supportingReferences || prev.supportingReferences,
          };
        });

        showXeenapsToast('success', 'Reference metadata analyzed and enriched.');
      },
      () => setExtractionStage('IDLE'),
      handleExtractionError
    );
  };

  const handleManualFileAnalysis = async () => {
    if (!file) return;

    if (!isExtractable(file)) {
      showXeenapsToast('info', 'This file format is classified as Stored Asset-only. Document content cannot be parsed locally.');
      return;
    }

    const fileExt = file.name.split('.').pop()?.toUpperCase() || 'FILE';
    const result = await Swal.fire({
      ...XEENAPS_SWAL_CONFIG,
      title: 'Analyze File?',
      text: `Supported format detected for local text extraction (${fileExt}). Would you like to start extracting and analyzing content from "${file.name}" now?`,
      icon: 'question',
      showCancelButton: true,
      confirmButtonText: 'Analyze File',
      cancelButtonText: 'Cancel'
    });

    if (result.isConfirmed) {
      setTimeout(() => {
        void executeFileAnalysis(file);
      }, 100);
    }
  };

  const handleSaveExtraction = () => {
    // Freeze screen during synchronization as requested to prevent conflicts
    Swal.fire({
      title: 'Synchronizing...',
      text: 'Integrating extracted data to form...',
      allowOutsideClick: false,
      timer: 800,
      didOpen: () => Swal.showLoading(),
      ...XEENAPS_SWAL_CONFIG
    });

    setFormData(prev => ({ ...prev, extractedText: tempExtractedText }));
    setShowValidationModal(false);
    showXeenapsToast('success', 'Content saved for registration.');
  };

  const handleRejectExtraction = () => {
    // Freeze screen during synchronization as requested to prevent conflicts
    Swal.fire({
      title: 'Discarding...',
      text: 'Cleaning up transient data...',
      allowOutsideClick: false,
      timer: 800,
      didOpen: () => Swal.showLoading(),
      ...XEENAPS_SWAL_CONFIG
    });

    setFormData(prev => ({ ...prev, extractedText: '' }));
    setShowValidationModal(false);
    showXeenapsToast('info', 'Metadata retained, content discarded.');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (addTourDemo.isActive) return;
    if (extractionStage !== 'IDLE' || showValidationModal) {
      showXeenapsToast('warning', 'Please wait until content analysis is finalized and confirmed.');
      return;
    }

    const predictedFormat =
      formData.addMethod === 'LINK'
        ? formData.detectedLinkFormat || FileFormat.URL
        : file
          ? resolveFileFormatFromExtension(extractFileExtension(file.name))
          : FileFormat.OTHER;
    const candidateSubmitUrl =
      formData.addMethod === 'LINK'
        ? formData.url
        : formData.url || (formData.doi ? `https://doi.org/${formData.doi}` : '');

    const duplicateMatches = findLibraryDuplicates({
      title: formData.title,
      doi: formData.doi,
      url: candidateSubmitUrl,
      targetFormat: predictedFormat,
      existingItems: items,
    });

    if (duplicateMatches.length > 0) {
      const confirmedDuplicate = await promptDuplicateWarning(duplicateMatches);
      if (!confirmedDuplicate) return;
    }

    setIsSubmitting(true);

    let workingFormData = { ...formData };
    let finalSupportingReferences = workingFormData.supportingReferences;

    // REGISTER-TIME AI ENRICHMENT: Ensure manual or non-extracted items still receive
    // deduplicated keyqueries, targeted discovery queries, and empty classification gaps.
    const needsRegisterAiEnrich =
      (!workingFormData.keyqueries || workingFormData.keyqueries.length === 0) &&
      !finalSupportingReferences?.queries?.literatureQuery?.trim() &&
      !finalSupportingReferences?.queries?.youtubeQuery?.trim() &&
      !finalSupportingReferences?.queries?.imageQuery?.trim() &&
      Boolean(
        workingFormData.title?.trim() ||
          workingFormData.topic?.trim() ||
          workingFormData.abstract?.trim() ||
          (workingFormData.keywords && workingFormData.keywords.length > 0)
      );

    if (needsRegisterAiEnrich) {
      Swal.fire({
        title: 'Enriching Search Metadata...',
        text: 'Generating hidden search keyqueries and discovery queries...',
        allowOutsideClick: false,
        didOpen: () => Swal.showLoading(),
        ...XEENAPS_SWAL_CONFIG,
      });
      try {
        const aiMeta = await enrichMetadataFromFormFields({
          title: workingFormData.title,
          authors: workingFormData.authors,
          topic: workingFormData.topic,
          subTopic: workingFormData.subTopic,
          category: workingFormData.category,
          publisher: workingFormData.publisher,
          journalName: workingFormData.journalName,
          year: workingFormData.year,
          doi: workingFormData.doi,
          issn: workingFormData.issn,
          isbn: workingFormData.isbn,
          pmid: workingFormData.pmid,
          arxivId: workingFormData.arxivId,
          bibcode: workingFormData.bibcode,
          abstract: workingFormData.abstract,
          keywords: workingFormData.keywords,
          labels: workingFormData.labels,
        });

        const nextKeywords =
          workingFormData.keywords && workingFormData.keywords.length > 0
            ? workingFormData.keywords
            : (aiMeta.keywords as string[]) || [];
        const nextLabels =
          workingFormData.labels && workingFormData.labels.length > 0
            ? workingFormData.labels
            : (aiMeta.labels as string[]) || [];
        const nextKeyqueries =
          aiMeta.keyqueries && aiMeta.keyqueries.length > 0
            ? aiMeta.keyqueries
            : workingFormData.keyqueries || [];

        const nextQueries = {
          literatureQuery:
            finalSupportingReferences?.queries?.literatureQuery?.trim() ||
            aiMeta.literatureQuery ||
            '',
          youtubeQuery:
            finalSupportingReferences?.queries?.youtubeQuery?.trim() ||
            aiMeta.youtubeQuery ||
            '',
          imageQuery:
            finalSupportingReferences?.queries?.imageQuery?.trim() ||
            aiMeta.imageQuery ||
            '',
        };

        finalSupportingReferences = {
          ...(finalSupportingReferences || { references: [] }),
          queries: nextQueries,
        };

        workingFormData = {
          ...workingFormData,
          category: workingFormData.category || aiMeta.category || '',
          topic: workingFormData.topic || aiMeta.topic || '',
          subTopic: workingFormData.subTopic || aiMeta.subTopic || '',
          mainInfo: workingFormData.mainInfo || aiMeta.mainInfo || '',
          keywords: nextKeywords,
          labels: nextLabels,
          keyqueries: nextKeyqueries,
          supportingReferences: finalSupportingReferences,
        };

        setFormData((prev) => ({
          ...prev,
          category: workingFormData.category || prev.category,
          topic: workingFormData.topic || prev.topic,
          subTopic: workingFormData.subTopic || prev.subTopic,
          mainInfo: workingFormData.mainInfo || prev.mainInfo,
          keywords: nextKeywords.length > 0 ? nextKeywords : prev.keywords,
          labels: nextLabels.length > 0 ? nextLabels : prev.labels,
          keyqueries: nextKeyqueries.length > 0 ? nextKeyqueries : prev.keyqueries,
          supportingReferences: finalSupportingReferences,
        }));
      } catch (enrichErr) {
        console.warn('Register-time AI enrichment skipped:', enrichErr);
      }
    }

    // SAFETY NET: Fetch Supporting References, Videos & Images if missing or empty
    const hasRefs = Boolean(
      finalSupportingReferences &&
        ((finalSupportingReferences.structuredReferences &&
          finalSupportingReferences.structuredReferences.length > 0) ||
          (finalSupportingReferences.references &&
            finalSupportingReferences.references.length > 0))
    );
    const hasVideos = Boolean(
      finalSupportingReferences?.videos && finalSupportingReferences.videos.length > 0
    );
    const hasImages = Boolean(
      finalSupportingReferences?.images && finalSupportingReferences.images.length > 0
    );

    const needLitFetch = !hasRefs || dirtySearchQueriesRef.current.literature;
    const needVideoFetch = !hasVideos || dirtySearchQueriesRef.current.youtube;
    const needImageFetch = !hasImages || dirtySearchQueriesRef.current.image;

    if (
      (needLitFetch || needVideoFetch || needImageFetch) &&
      ((workingFormData.keywords && workingFormData.keywords.length > 0) ||
        workingFormData.title ||
        finalSupportingReferences?.queries?.literatureQuery?.trim() ||
        finalSupportingReferences?.queries?.youtubeQuery?.trim() ||
        finalSupportingReferences?.queries?.imageQuery?.trim())
    ) {
      Swal.fire({
        title: 'Finding References...',
        text: 'Securing video, visual, and journal recommendations...',
        allowOutsideClick: false,
        didOpen: () => Swal.showLoading(),
        ...XEENAPS_SWAL_CONFIG,
      });
      try {
        // FIX: Normalize keywords to prevent String Shattering syndrome
        const normalizedKeywords = Array.isArray(workingFormData.keywords)
          ? workingFormData.keywords
          : typeof workingFormData.keywords === 'string'
            ? (workingFormData.keywords as string).split(',').map((k: string) => k.trim()).filter(Boolean)
            : [];

        const topicOrTitle = (workingFormData.topic || '').trim() || workingFormData.title || '';
        const coreFallback = extractCoreTopicWords(topicOrTitle, normalizedKeywords) || topicOrTitle;
        const savedLitQuery = finalSupportingReferences?.queries?.literatureQuery?.trim() || coreFallback;
        const savedYtQuery =
          finalSupportingReferences?.queries?.youtubeQuery?.trim() ||
          synthesizePedagogicalQuery(topicOrTitle, normalizedKeywords);
        const savedImgQuery =
          finalSupportingReferences?.queries?.imageQuery?.trim() ||
          synthesizeVisualQuery(topicOrTitle, normalizedKeywords, 'diagram');

        const selfRefExclude = {
          doi: workingFormData.doi,
          title: workingFormData.title,
        };

        const fetchRefPromise = needLitFetch && savedLitQuery
          ? getSupportingReferencesStructuredFrontend(savedLitQuery, 5, selfRefExclude)
          : Promise.resolve({
              structured: finalSupportingReferences?.structuredReferences || [],
              legacy: finalSupportingReferences?.references || [],
            });

        const fetchVideoPromise = needVideoFetch && savedYtQuery
          ? searchYouTubeVideos({
              query: savedYtQuery,
              synthesizePedagogical: false,
              keywords: normalizedKeywords,
            })
          : Promise.resolve(null);

        const fetchImagePromise = needImageFetch && savedImgQuery
          ? searchImages({
              query: savedImgQuery,
              keywords: normalizedKeywords,
              limit: 6,
              synthesizeVisual: false,
            })
          : Promise.resolve(null);

        const [refResult, videoResult, imageResult] = await Promise.allSettled([
          fetchRefPromise,
          fetchVideoPromise,
          fetchImagePromise,
        ]);

        let newStructuredRefs: any[] = finalSupportingReferences?.structuredReferences || [];
        let newRefs: string[] = finalSupportingReferences?.references || [];

        if (needLitFetch && refResult.status === 'fulfilled' && refResult.value) {
          newStructuredRefs = (refResult.value.structured || []).filter(
            (ref: any) => !isSameArticleAsLibraryItem(selfRefExclude, ref)
          );
          newRefs = newStructuredRefs.map(formatReferenceCitationText);
        }

        let newVideoUrl = finalSupportingReferences?.videoUrl || '';
        let newVideos = finalSupportingReferences?.videos || [];
        if (needVideoFetch && videoResult.status === 'fulfilled' && videoResult.value?.candidates) {
          const allCandidates = videoResult.value.candidates;
          const valid = allCandidates.filter((c) => c.isEmbeddable !== false);
          const selectedPool = valid.length > 0 ? valid : allCandidates;
          newVideos = selectedPool.slice(0, 3).map((c) => ({
            videoId: c.videoId,
            title: c.title,
            channelTitle: c.channelTitle,
            durationFormatted: c.durationFormatted,
            embedUrl: c.embedUrl || `https://www.youtube.com/embed/${c.videoId}`,
          }));
          if (newVideos.length > 0) {
            if (dirtySearchQueriesRef.current.youtube || !newVideoUrl) {
              newVideoUrl = newVideos[0].embedUrl;
            }
          } else if (dirtySearchQueriesRef.current.youtube) {
            newVideoUrl = '';
          }
        }

        let newImages = finalSupportingReferences?.images || [];
        let topImageUrl = workingFormData.imageView || '';
        if (needImageFetch && imageResult.status === 'fulfilled' && imageResult.value?.candidates) {
          newImages = imageResult.value.candidates.slice(0, 4).map((img) => ({
            id: img.id,
            title: img.title,
            url: img.url,
            thumbnailUrl: img.thumbnailUrl || img.url,
            sourceUrl: img.sourceUrl,
            sourceTitle: img.sourceTitle || img.provider,
            provider: img.provider,
            isPinned: false,
          }));
          if (newImages.length > 0) {
            if (dirtySearchQueriesRef.current.image || !topImageUrl) {
              topImageUrl = newImages[0].thumbnailUrl || newImages[0].url;
            }
          }
        }

        finalSupportingReferences = {
          ...finalSupportingReferences,
          structuredReferences: newStructuredRefs,
          references: newRefs,
          videoUrl: newVideoUrl || '',
          videos: newVideos,
          images: newImages,
          queries: {
            literatureQuery: savedLitQuery,
            youtubeQuery: savedYtQuery,
            imageQuery: savedImgQuery,
          },
        };
        const wasYoutubeDirty = dirtySearchQueriesRef.current.youtube;
        dirtySearchQueriesRef.current = { literature: false, youtube: false, image: false };
        workingFormData = {
          ...workingFormData,
          supportingReferences: finalSupportingReferences,
          youtubeId: newVideoUrl || (wasYoutubeDirty ? '' : workingFormData.youtubeId),
          imageView: topImageUrl || workingFormData.imageView,
        };
        setFormData((prev) => ({
          ...prev,
          supportingReferences: finalSupportingReferences,
          youtubeId: newVideoUrl || (wasYoutubeDirty ? '' : prev.youtubeId),
          imageView: topImageUrl || prev.imageView,
        }));
      } catch (e) {
        console.warn('Fallback fetch failed', e);
      }
    }

    Swal.fire({ title: 'Registering Item...', text: 'Larger data may take longer time...', allowOutsideClick: false, didOpen: () => Swal.showLoading(), ...XEENAPS_SWAL_CONFIG });
    try {
      let detectedFormat: FileFormat = FileFormat.OTHER;
      let fileUploadData = undefined;
      if (file) {
        const ext = extractFileExtension(file.name);
        detectedFormat = resolveFileFormatFromExtension(ext);
        fileUploadData = { file };
      }
      const generatedId = crypto.randomUUID();
      const finalId = generatedId;
      const finalUrl = workingFormData.addMethod === 'LINK' ? workingFormData.url : (workingFormData.url || (workingFormData.doi ? `https://doi.org/${workingFormData.doi}` : ''));
      
      const newItem: any = { 
        ...workingFormData, 
        id: finalId, 
        url: finalUrl,
        createdAt: new Date().toISOString(), 
        updatedAt: new Date().toISOString(), 
        source: workingFormData.addMethod === 'LINK' ? SourceType.LINK : SourceType.FILE, 
        format: workingFormData.addMethod === 'LINK' ? (workingFormData.detectedLinkFormat || FileFormat.URL) : detectedFormat, 
        pubInfo: { journal: workingFormData.journalName || "", vol: workingFormData.volume || "", issue: workingFormData.issue || "", pages: workingFormData.pages || "" }, 
        identifiers: { doi: workingFormData.doi || "", issn: workingFormData.issn || "", isbn: workingFormData.isbn || "", pmid: workingFormData.pmid || "", arxiv: workingFormData.arxivId || "", bibcode: workingFormData.bibcode || "" }, 
        tags: (() => {
          const cleanKeyqueries = sanitizeAndDeduplicateKeyqueries(workingFormData.keyqueries, {
            title: workingFormData.title,
            authors: workingFormData.authors,
            year: workingFormData.year,
            topic: workingFormData.topic,
            subTopic: workingFormData.subTopic,
            publisher: workingFormData.publisher,
            journalName: workingFormData.journalName,
            category: workingFormData.category,
            doi: workingFormData.doi,
            issn: workingFormData.issn,
            isbn: workingFormData.isbn,
            pmid: workingFormData.pmid,
            arxivId: workingFormData.arxivId,
            bibcode: workingFormData.bibcode,
            keywords: workingFormData.keywords || [],
            labels: workingFormData.labels || [],
          });
          return {
            keywords: workingFormData.keywords || [],
            labels: workingFormData.labels || [],
            ...(cleanKeyqueries.length > 0 ? { keyqueries: cleanKeyqueries } : {}),
          };
        })(), 
        insightJsonId: '', 
        mainInfo: workingFormData.mainInfo,
        youtubeId: finalSupportingReferences?.videoUrl || workingFormData.youtubeId || '',
        supportingReferences: finalSupportingReferences,
        isFirstOpen: true
      };

      const fieldsToRemove = ['addMethod', 'detectedLinkFormat', 'extractedText', 'chunks', 'journalName', 'volume', 'issue', 'pages', 'doi', 'issn', 'isbn', 'pmid', 'arxivId', 'bibcode', 'keywords', 'labels', 'keyqueries'];
      fieldsToRemove.forEach(f => delete newItem[f]);
      
      let result = { status: 'success' } as any;
      const isYouTube = finalUrl && (finalUrl.includes('youtube.com') || finalUrl.includes('youtu.be'));
      const hasContent = formData.extractedText && formData.extractedText.length > 0 && !isYouTube;
      const hasFile = !!fileUploadData;

      if (hasContent || hasFile) {
        // Multi-Node Sharding Storage (S3 Direct)
        result = await processLibraryItemStorage({
          item: newItem,
          fileUploadData,
          extractedText: formData.extractedText
        });
      }
      
      if (result.status === 'success') { 
        const nextManifest = result.storageManifest || newItem.storageManifest;
        const patchedItem = {
          ...newItem,
          extractedJsonId: result.extractedJsonId || newItem.extractedJsonId,
          insightJsonId: result.insightJsonId || newItem.insightJsonId,
          storageNodeUrl: result.storageNodeUrl || result.nodeUrl || newItem.storageNodeUrl,
          fileId: result.fileId || newItem.fileId,
          ...(nextManifest
            ? { storageManifest: nextManifest, storage_manifest: nextManifest }
            : {}),
          youtubeId: finalSupportingReferences?.videoUrl || newItem.youtubeId || '',
          supportingReferences: finalSupportingReferences
        };

        const saveRes = await saveLibraryItemWithShard(patchedItem, { skipShardUpload: true });
        const dbSuccess = saveRes.success;
        const savedPatchedItem = saveRes.item;

        Swal.close();
        if (dbSuccess) {
          if (sourceReferenceMetaRef.current?.sourceLibraryItemId) {
            try {
              const sourceMeta = sourceReferenceMetaRef.current;
              const sourceItem = await fetchLibraryItemByIdFromSupabase(sourceMeta.sourceLibraryItemId);
              if (sourceItem?.supportingReferences?.structuredReferences) {
                const normDoi = (d?: string) => (d || '').replace(/^https?:\/\/doi\.org\//i, '').trim().toLowerCase();
                const targetDoi = normDoi(sourceMeta.doi || patchedItem.doi);
                const targetTitle = (sourceMeta.title || patchedItem.title || '').trim().toLowerCase();
                const targetPaperId = (sourceMeta.paperId || '').trim();

                let changed = false;
                const nextRefs = sourceItem.supportingReferences.structuredReferences.map((ref) => {
                  if (ref.libraryItemId) return ref;
                  const refDoi = normDoi(ref.doi);
                  const refTitle = (ref.title || '').trim().toLowerCase();
                  const matched =
                    (targetPaperId && ref.paperId === targetPaperId) ||
                    (targetDoi && refDoi && refDoi === targetDoi) ||
                    (targetTitle && refTitle && refTitle === targetTitle);
                  if (matched) {
                    changed = true;
                    return {
                      ...ref,
                      libraryItemId: patchedItem.id,
                      sourceApi: 'Library',
                    };
                  }
                  return ref;
                });

                if (changed) {
                  const updatedSource: LibraryItem = {
                    ...sourceItem,
                    supportingReferences: {
                      ...sourceItem.supportingReferences,
                      structuredReferences: nextRefs,
                    },
                    updatedAt: new Date().toISOString(),
                  };
                  const linkedRes = await saveLibraryItemWithShard(updatedSource, { skipShardUpload: true });
                  if (linkedRes.success) {
                    window.dispatchEvent(new CustomEvent('xeenaps-library-updated', { detail: linkedRes.item }));
                  }
                }
              }
            } catch (linkErr) {
              console.warn('Back-linking newly registered reference failed:', linkErr);
            }
          }
          window.dispatchEvent(new CustomEvent('xeenaps-library-updated', { detail: savedPatchedItem }));
          onComplete(); 
          navigate('/library', { state: { openItem: savedPatchedItem }, replace: true }); 
        } else {
          if (hasContent || hasFile) {
            const assetMetaMap: Record<string, { nodeId?: string; nodeUrl?: string; sizeBytes?: number }> = {};
            const mainSlot = patchedItem.storageManifest?.mainFile;
            if (mainSlot?.key) {
              assetMetaMap[mainSlot.key] = {
                nodeId: mainSlot.nodeId,
                nodeUrl: mainSlot.nodeUrl || patchedItem.storageNodeUrl,
                sizeBytes: mainSlot.sizeBytes,
              };
            }
            const extSlot = patchedItem.storageManifest?.extracted;
            if (extSlot?.key) {
              assetMetaMap[extSlot.key] = {
                nodeId: extSlot.nodeId,
                nodeUrl: extSlot.nodeUrl || patchedItem.storageNodeUrl,
                sizeBytes: extSlot.sizeBytes,
              };
            }
            await deleteLibraryItemFiles(
              result.fileId || undefined,
              result.extractedJsonId || undefined,
              patchedItem.storageNodeUrl,
              undefined,
              assetMetaMap
            ).catch(() => false);
          }
          showXeenapsAlert({ icon: 'error', title: 'Registry Failed', text: 'File saved in cloud, but metadata registry failed.' });
        }
      } else {
        Swal.close();
        showXeenapsAlert({ 
          icon: 'error', 
          title: result.title || 'Save Failed', 
          text: result.message || 'Could not process your request.' 
        });
      }
    } catch (err: any) {
      Swal.close();
      showXeenapsAlert({ 
        icon: 'error', 
        title: 'Connection Error', 
        text: 'Failed to communicate with storage nodes.' 
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDateChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value; 
    if (!val) { setFormData(prev => ({ ...prev, fullDate: '' })); return; }
    const d = new Date(val);
    const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const formatted = `${d.getDate().toString().padStart(2, '0')} ${months[d.getMonth()]} ${d.getFullYear()}`;
    setFormData(prev => ({ ...prev, fullDate: formatted }));
  };

  const getHtmlDateValue = (fullDate: string) => {
    if (!fullDate) return "";
    try {
      const parts = fullDate.split(' ');
      if (parts.length === 3) {
        const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
        const m = months.indexOf(parts[1]);
        if (m === -1) return "";
        const d = new Date(parseInt(parts[2]), m, parseInt(parts[0]));
        const offset = d.getTimezoneOffset();
        const adjustedDate = new Date(d.getTime() - (offset * 60 * 1000));
        return adjustedDate.toISOString().split('T')[0];
      }
    } catch(e) {}
    return "";
  };

  const displayFormData = addTourDemo.isActive ? addTourDemo.formData : formData;
  const displayFile = addTourDemo.isActive ? addTourDemo.file : file;
  const displayExtractionStage = addTourDemo.isActive ? addTourDemo.extractionStage : extractionStage;
  const displayShowValidationModal = addTourDemo.isActive ? addTourDemo.showValidationModal : showValidationModal;
  const displayTempExtractedText = addTourDemo.isActive ? addTourDemo.tempExtractedText : tempExtractedText;

  const isExtracting = displayExtractionStage !== 'IDLE';
  const isFormDisabled = addTourDemo.isActive || isExtracting || isSubmitting || displayShowValidationModal || isPreparingUpload;

  return (
    <FormPageContainer>
      {/* FULL SCREEN VALIDATION OVERLAY */}
      {displayShowValidationModal && (
        <div 
           data-tour="library-form-validation-modal"
           className="fixed top-0 right-0 bottom-0 z-[2000] bg-white flex flex-col animate-in fade-in duration-300 border-l border-gray-100 transition-all duration-500 ease-in-out"
           style={{ left: 'var(--sidebar-offset, 0px)' }}
        >
          {/* Overlay Header */}
          <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between shrink-0 bg-white shadow-sm z-10">
             <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-[#004A74] text-[#FED400] rounded-xl flex items-center justify-center shadow-lg">
                   <FileText className="w-5 h-5" />
                </div>
                <div>
                   <h3 className="text-lg font-black text-[#004A74] uppercase tracking-tight">Content Review</h3>
                   <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest">Verify quality before saving</p>
                </div>
             </div>
             <button onClick={() => { if (!addTourDemo.isActive) setShowValidationModal(false); }} className="p-2 hover:bg-gray-100 text-gray-400 hover:text-red-500 rounded-full transition-all">
                <XMarkIcon className="w-6 h-6" />
             </button>
          </div>

          {/* Overlay Body */}
          <div className="flex-1 overflow-hidden p-6 bg-gray-50/50 flex flex-col gap-4">
             {displayTempExtractedText ? (
               <textarea 
                  className="w-full h-full p-8 bg-white border border-gray-200 rounded-[2rem] text-sm text-[#004A74] font-medium leading-relaxed outline-none focus:ring-4 focus:ring-[#004A74]/5 resize-none custom-scrollbar shadow-sm font-mono"
                  value={displayTempExtractedText}
                  onChange={(e) => { if (!addTourDemo.isActive) setTempExtractedText(e.target.value); }}
                  readOnly={addTourDemo.isActive}
                  placeholder="Extracted text will appear here..."
                  autoFocus={!addTourDemo.isActive}
               />
             ) : (
               <div className="flex-1 flex flex-col items-center justify-center opacity-30">
                  <ShieldAlert size={64} className="text-[#004A74] mb-4" />
                  <p className="text-base font-black text-gray-400 uppercase tracking-widest">No text content retrieved</p>
                  <p className="text-xs text-gray-400 mt-2">Only metadata will be saved.</p>
               </div>
             )}
          </div>

          {/* Overlay Footer */}
          <div className="px-6 py-4 border-t border-gray-100 flex items-center justify-end gap-4 bg-white z-10">
             <button 
               onClick={() => { if (!addTourDemo.isActive) handleRejectExtraction(); }}
               className="px-6 py-3 border-2 border-red-100 text-red-500 rounded-xl font-black uppercase tracking-widest text-[10px] hover:bg-red-50 transition-all flex items-center gap-2"
             >
               <TrashIcon className="w-4 h-4" /> Reject Extraction
             </button>
             <button 
               onClick={() => { if (!addTourDemo.isActive) handleSaveExtraction(); }}
               className="px-8 py-3 bg-[#004A74] text-[#FED400] rounded-xl font-black uppercase tracking-widest text-[10px] shadow-xl hover:scale-105 active:scale-95 transition-all flex items-center gap-2"
             >
               <CheckCircleSolidIcon className="w-4 h-4" /> Save Content
             </button>
          </div>
        </div>
      )}

      <FormStickyHeader
        title="Add Collection"
        onBack={() => {
          if (!addTourDemo.isActive) navigate('/library');
        }}
        rightElement={
          <div className="flex items-center gap-2.5 w-full sm:w-auto justify-end">
            <TourTriggerButton
              tourId="library-add"
              capsuleAlign="left"
              ariaLabel="Start Add Collection guided tour"
            />
            <div
              data-tour="library-form-mode"
              className={`flex bg-slate-100 p-1 rounded-xl gap-1 flex-1 sm:flex-none transition-all ${
                addTourDemo.highlightModeSwitch ? 'ring-2 ring-secondary' : ''
              }`}
            >
              <button
                type="button"
                onClick={() => setMode('FILE')}
                disabled={isFormDisabled}
                className={`flex-1 sm:flex-none flex items-center justify-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  displayFormData.addMethod === 'FILE'
                    ? 'bg-primary text-white shadow-sm'
                    : 'text-slate-500 hover:text-primary'
                }`}
              >
                <DocumentIcon className="w-4 h-4" />
                <span>FILE</span>
              </button>
              <button
                type="button"
                onClick={() => setMode('LINK')}
                disabled={isFormDisabled}
                className={`flex-1 sm:flex-none flex items-center justify-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  displayFormData.addMethod === 'LINK'
                    ? 'bg-primary text-white shadow-sm'
                    : 'text-slate-500 hover:text-primary'
                }`}
              >
                <LinkIcon className="w-4 h-4" />
                <span>LINK</span>
              </button>
            </div>
          </div>
        }
      />

      <FormContentArea>
        <form onSubmit={handleSubmit} className="space-y-4">
          {/* COMPACT SOURCE ATTACHMENT / URL BAR */}
          <div
            data-tour="library-form-source"
            className={`space-y-2 rounded-2xl transition-all ${
              addTourDemo.highlightSourceBox ? 'ring-2 ring-secondary p-1.5' : ''
            }`}
          >
            {displayFormData.addMethod === 'LINK' ? (
              <FormField label="Reference URL / Identifier" required error={!displayFormData.url}>
                <div className="space-y-1.5">
                  <div className="relative group flex items-center">
                    <div className="absolute left-3.5 top-1/2 -translate-y-1/2 flex items-center pointer-events-none">
                      {isExtracting ? (
                        <ArrowPathIcon className="w-4 h-4 text-primary animate-spin" />
                      ) : (
                        <LinkIcon className="w-4 h-4 text-slate-400 group-focus-within:text-primary" />
                      )}
                    </div>
                    <input
                      className={`w-full pl-10 pr-24 py-2.5 bg-slate-50/80 rounded-xl border ${
                        !displayFormData.url ? 'border-rose-300' : 'border-slate-200'
                      } text-base md:text-sm font-medium text-slate-800 placeholder-slate-400 focus:outline-none focus:bg-white focus:border-primary focus:ring-2 focus:ring-primary/10 transition-all`}
                      placeholder="Paste link, Google Drive, DOI (10.xxxx), PMID, or arXiv..."
                      value={displayFormData.url}
                      onChange={handleUrlChange}
                      onPaste={handleUrlPaste}
                      disabled={isFormDisabled}
                    />
                    {displayFormData.url && isExtractableUrl(displayFormData.url) && !isExtracting && (
                      <button
                        type="button"
                        onClick={handleManualAnalysis}
                        disabled={isFormDisabled}
                        className="absolute right-1.5 top-1/2 -translate-y-1/2 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold shadow-sm flex items-center gap-1.5 transition-all cursor-pointer"
                        title="Analyze Now"
                      >
                        <SparklesIcon className="w-3.5 h-3.5" />
                        <span>Analyze</span>
                      </button>
                    )}
                  </div>
                  {displayFormData.url && !isExtractableUrl(displayFormData.url) && (
                    <p className="text-xs font-medium text-rose-500 px-1 flex items-center gap-1.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-rose-500 inline-block shrink-0" />
                      <span>(This item is not extractable)</span>
                    </p>
                  )}
                </div>
              </FormField>
            ) : (
              <FormField label="File Attachment" required error={!displayFile}>
                <div className="w-full space-y-2">
                  <label
                    onDragEnter={handleDragEnter}
                    onDragOver={handleDragOver}
                    onDragLeave={handleDragLeave}
                    onDrop={handleDrop}
                    className={`relative flex items-center justify-center w-full min-h-20 px-4 py-3 border-2 border-dashed rounded-2xl cursor-pointer group transition-all ${
                      isDragging
                        ? 'bg-sky-50 border-primary ring-2 ring-primary/20'
                        : `bg-slate-50/70 hover:bg-slate-50 ${!displayFile ? 'border-rose-300' : 'border-slate-200 hover:border-primary/40'}`
                    } ${isFormDisabled ? 'opacity-70 pointer-events-none' : ''}`}
                  >
                    {isPreparingUpload ? (
                      <div className="flex items-center justify-center gap-2.5 w-full text-center">
                        <ArrowPathIcon className="w-5 h-5 text-primary animate-spin shrink-0" />
                        <p className="text-xs font-bold text-primary">Uploading &amp; Preparing File...</p>
                      </div>
                    ) : isExtracting ? (
                      <div className="flex flex-col sm:flex-row items-center justify-center gap-2 sm:gap-4 w-full text-center">
                        <div className="flex items-center justify-center gap-2.5">
                          <ArrowPathIcon className="w-5 h-5 text-primary animate-spin shrink-0" />
                          <p className="text-xs font-bold text-primary">Processing Content... {extractionProgress}%</p>
                        </div>
                        <div className="w-full max-w-44 sm:w-36 bg-slate-200 h-1.5 rounded-full overflow-hidden">
                          <div className="bg-primary h-full transition-all duration-300" style={{ width: `${extractionProgress}%` }} />
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 text-center w-full">
                        <CloudArrowUpIcon className="w-7 h-7 text-slate-400 group-hover:text-primary shrink-0 transition-colors" />
                        <div className="min-w-0 max-w-full">
                          {displayFile ? (
                            <div className="space-y-0.5">
                              <span className="font-semibold text-sm text-primary block break-words">{displayFile.name}</span>
                              {!isExtractable(displayFile) && (
                                <span className="text-xs font-medium text-rose-500 block">
                                  (This item is not extractable)
                                </span>
                              )}
                            </div>
                          ) : (
                            <div className="flex flex-col sm:flex-row items-center justify-center sm:gap-2">
                              <span className="font-bold text-sm text-primary">Upload File</span>
                              <span className="text-xs text-slate-400">Drop your files here or click to upload</span>
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                    <input ref={fileInputRef} type="file" className="hidden" onChange={handleFileChange} disabled={isFormDisabled} />
                  </label>

                  {displayFile && !isExtracting && !isPreparingUpload && (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          disabled={isFormDisabled}
                          className="px-3 py-1.5 bg-white border border-slate-200 text-primary hover:bg-slate-50 hover:border-primary rounded-xl text-xs font-semibold shadow-sm flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-50"
                        >
                          <CloudArrowUpIcon className="w-4 h-4 shrink-0" />
                          <span>Re-upload File</span>
                        </button>
                        <button
                          type="button"
                          onClick={handleRemoveFile}
                          disabled={isFormDisabled}
                          className="px-3 py-1.5 bg-white border border-rose-200 text-rose-600 hover:bg-rose-50 hover:border-rose-300 rounded-xl text-xs font-semibold shadow-sm flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-50"
                        >
                          <TrashIcon className="w-4 h-4 shrink-0" />
                          <span>Remove File</span>
                        </button>
                      </div>

                      {isExtractable(displayFile) && (
                        <button
                          type="button"
                          onClick={handleManualFileAnalysis}
                          disabled={isFormDisabled}
                          className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-sm flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-50"
                          title="Analyze Now"
                        >
                          <SparklesIcon className="w-4 h-4 shrink-0" />
                          <span>Analyze File</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </FormField>
            )}

            {isExtracting && (
              <div className="flex items-center gap-2 px-1">
                <SparklesIcon className="w-4 h-4 text-primary animate-pulse" />
                <span className="text-xs font-semibold text-primary">
                  {displayExtractionStage === 'FETCHING_ID' ? 'Searching for metadata...' : 
                   displayExtractionStage === 'READING' ? 'Accessing Content...' : 
                   displayExtractionStage === 'AI_ANALYSIS' ? 'Analyzing Content...' : 
                   displayExtractionStage === 'BYPASS' ? 'Bypassing Protection...' : 'Processing...'}
                </span>
              </div>
            )}
          </div>

          <div
            data-tour="library-form-metadata"
            className={`space-y-4 rounded-2xl transition-all ${
              addTourDemo.highlightMetadata ? 'ring-2 ring-secondary p-1.5' : ''
            }`}
          >
            {/* CLASSIFICATION (4 COLUMNS ON DESKTOP) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              <FormField label="Type" required error={!displayFormData.type}>
                <FormDropdown value={displayFormData.type} onChange={(v) => setFormData({...formData, type: v as LibraryType})} options={Object.values(LibraryType)} placeholder="Select type..." disabled={isFormDisabled} allowCustom={false} />
              </FormField>
              <FormField label="Category" required error={!displayFormData.category}>
                <FormDropdown value={displayFormData.category} onChange={(v) => setFormData({...formData, category: v})} options={CATEGORY_OPTIONS} placeholder="Select category..." disabled={isFormDisabled} />
              </FormField>
              <FormField label="Topic">
                <FormDropdown value={displayFormData.topic} onChange={(v) => setFormData({...formData, topic: v})} options={existingValues.topics} placeholder="Scientific topic..." disabled={isFormDisabled} allowCustom={true} />
              </FormField>
              <FormField label="Sub Topic">
                <FormDropdown value={displayFormData.subTopic} onChange={(v) => setFormData({...formData, subTopic: v})} options={existingValues.subTopics} placeholder="Specific area..." disabled={isFormDisabled} allowCustom={true} />
              </FormField>
            </div>

            {/* CORE IDENTITY: TITLE & AUTHOR(S) */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-start">
              <FormField label="Title" className="lg:col-span-7">
                <FormAutoTextarea
                  value={displayFormData.title}
                  onChange={(val) => setFormData({...formData, title: val})}
                  placeholder="Enter title..."
                  disabled={isFormDisabled}
                />
              </FormField>
              <FormField label="Author(s)" className="lg:col-span-5">
                <FormDropdown
                  isMulti
                  allowCustom={true}
                  multiValues={displayFormData.authors}
                  onAddMulti={(v) => setFormData({...formData, authors: [...formData.authors, v]})}
                  onRemoveMulti={(v) => setFormData({...formData, authors: formData.authors.filter(a => a !== v)})}
                  options={existingValues.allAuthors}
                  placeholder="Identify authors..."
                  value=""
                  onChange={() => {}}
                  disabled={isFormDisabled}
                />
              </FormField>
            </div>

            {/* COMPACT PUBLICATION & DATE PANEL */}
            <div className="bg-slate-50/50 p-4 rounded-2xl border border-slate-200/70 space-y-3.5">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                <FormField label="Publisher">
                  <FormDropdown value={displayFormData.publisher} onChange={(v) => setFormData({...formData, publisher: v})} options={existingValues.publishers} placeholder="Publisher name..." disabled={isFormDisabled} allowCustom={true} />
                </FormField>
                <FormField label="Journal">
                  <FormDropdown value={displayFormData.journalName} onChange={(v) => setFormData({...formData, journalName: v})} options={existingValues.journalNames} placeholder="Journal name..." disabled={isFormDisabled} allowCustom={true} />
                </FormField>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                <FormField label="Volume">
                  <input className="w-full px-3.5 py-2.5 bg-white rounded-xl border border-slate-200 text-base md:text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/10 transition-all disabled:opacity-50" placeholder="Volume" value={displayFormData.volume} onChange={(e) => setFormData({...formData, volume: e.target.value})} disabled={isFormDisabled} />
                </FormField>
                <FormField label="Issue">
                  <input className="w-full px-3.5 py-2.5 bg-white rounded-xl border border-slate-200 text-base md:text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/10 transition-all disabled:opacity-50" placeholder="Issue" value={displayFormData.issue} onChange={(e) => setFormData({...formData, issue: e.target.value})} disabled={isFormDisabled} />
                </FormField>
                <FormField label="Pages">
                  <input className="w-full px-3.5 py-2.5 bg-white rounded-xl border border-slate-200 text-base md:text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/10 transition-all disabled:opacity-50" placeholder="Pages" value={displayFormData.pages} onChange={(e) => setFormData({...formData, pages: e.target.value})} disabled={isFormDisabled} />
                </FormField>
                <FormField label="Year">
                  <input type="number" className="w-full px-3.5 py-2.5 bg-white rounded-xl border border-slate-200 text-base md:text-sm font-mono font-semibold text-slate-800 placeholder-slate-400 focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/10 transition-all disabled:opacity-50" placeholder="YYYY" value={displayFormData.year} onChange={(e) => setFormData({...formData, year: e.target.value.substring(0, 4)})} disabled={isFormDisabled} />
                </FormField>
                <FormField label="Date" className="col-span-2 sm:col-span-1">
                  <input type="date" className="w-full px-3.5 py-2.5 bg-white rounded-xl border border-slate-200 text-base md:text-sm font-mono font-semibold text-slate-800 focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/10 transition-all disabled:opacity-50" value={getHtmlDateValue(displayFormData.fullDate)} onChange={handleDateChange} disabled={isFormDisabled} />
                </FormField>
              </div>
            </div>

            {/* IDENTIFIERS (5 COMPACT COLUMNS ON DESKTOP) */}
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
              <FormField label="DOI">
                <input className="w-full px-3.5 py-2.5 bg-slate-50/80 border border-slate-200 rounded-xl text-base md:text-sm font-mono text-slate-800 placeholder-slate-400 focus:outline-none focus:bg-white focus:border-primary focus:ring-2 focus:ring-primary/10 transition-all disabled:opacity-50" placeholder="10.xxxx/..." value={displayFormData.doi} onChange={(e) => setFormData({...formData, doi: e.target.value})} disabled={isFormDisabled} />
              </FormField>
              <FormField label="ISBN">
                <input className="w-full px-3.5 py-2.5 bg-slate-50/80 border border-slate-200 rounded-xl text-base md:text-sm font-mono text-slate-800 placeholder-slate-400 focus:outline-none focus:bg-white focus:border-primary focus:ring-2 focus:ring-primary/10 transition-all disabled:opacity-50" placeholder="ISBN" value={displayFormData.isbn} onChange={(e) => setFormData({...formData, isbn: e.target.value})} disabled={isFormDisabled} />
              </FormField>
              <FormField label="ISSN">
                <input className="w-full px-3.5 py-2.5 bg-slate-50/80 border border-slate-200 rounded-xl text-base md:text-sm font-mono text-slate-800 placeholder-slate-400 focus:outline-none focus:bg-white focus:border-primary focus:ring-2 focus:ring-primary/10 transition-all disabled:opacity-50" placeholder="ISSN" value={displayFormData.issn} onChange={(e) => setFormData({...formData, issn: e.target.value})} disabled={isFormDisabled} />
              </FormField>
              <FormField label="PMID">
                <input className="w-full px-3.5 py-2.5 bg-slate-50/80 border border-slate-200 rounded-xl text-base md:text-sm font-mono text-slate-800 placeholder-slate-400 focus:outline-none focus:bg-white focus:border-primary focus:ring-2 focus:ring-primary/10 transition-all disabled:opacity-50" placeholder="PMID" value={displayFormData.pmid} onChange={(e) => setFormData({...formData, pmid: e.target.value})} disabled={isFormDisabled} />
              </FormField>
              <FormField label="arXiv ID" className="col-span-2 md:col-span-1">
                <input className="w-full px-3.5 py-2.5 bg-slate-50/80 border border-slate-200 rounded-xl text-base md:text-sm font-mono text-slate-800 placeholder-slate-400 focus:outline-none focus:bg-white focus:border-primary focus:ring-2 focus:ring-primary/10 transition-all disabled:opacity-50" placeholder="arXiv ID" value={displayFormData.arxivId} onChange={(e) => setFormData({...formData, arxivId: e.target.value})} disabled={isFormDisabled} />
              </FormField>
            </div>

            {/* KEYWORDS & LABELS */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              <FormField label="Keyword(s)">
                <FormDropdown isMulti allowCustom={true} multiValues={displayFormData.keywords} onAddMulti={(v) => setFormData({...formData, keywords: [...formData.keywords, v]})} onRemoveMulti={(v) => setFormData({...formData, keywords: formData.keywords.filter(k => k !== v)})} options={existingValues.allKeywords} placeholder="Select or type..." value="" onChange={() => {}} disabled={isFormDisabled} />
              </FormField>
              <FormField label="Label(s)">
                <FormDropdown isMulti allowCustom={true} multiValues={displayFormData.labels} onAddMulti={(v) => setFormData({...formData, labels: [...formData.labels, v]})} onRemoveMulti={(v) => setFormData({...formData, labels: formData.labels.filter(l => l !== v)})} options={existingValues.allLabels} placeholder="Thematic labels..." value="" onChange={() => {}} disabled={isFormDisabled} />
              </FormField>
            </div>
          </div>

          {/* SIDE-BY-SIDE CONTENT: ABSTRACT / BRIEF SUMMARY & EXTRACTED TEXT */}
          <div
            data-tour="library-form-content-editors"
            className={`grid grid-cols-1 lg:grid-cols-2 gap-4 items-start rounded-2xl transition-all ${
              addTourDemo.highlightEditors ? 'ring-2 ring-secondary p-1.5' : ''
            }`}
          >
            <FormField label="Abstract / Brief Summary">
              <LibraryAbstractEditor value={displayFormData.abstract} onChange={(val) => setFormData({...formData, abstract: val})} disabled={isFormDisabled} />
            </FormField>

            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <label className="block text-xs font-semibold text-primary">
                  Extracted Text
                </label>
                {displayFormData.extractedText ? (
                  <span className="text-xs font-semibold text-sky-700 bg-sky-50 px-2 py-0.5 rounded-full border border-sky-200">
                    {displayFormData.extractedText.length.toLocaleString()} chars | {displayFormData.extractedText.trim().split(/\s+/).filter(Boolean).length.toLocaleString()} words
                  </span>
                ) : (
                  <span className="text-xs text-slate-400 italic">
                    No text extracted yet
                  </span>
                )}
              </div>
              <textarea
                rows={8}
                value={displayFormData.extractedText || ''}
                onChange={(e) => setFormData({ ...formData, extractedText: e.target.value })}
                placeholder="Extracted text will appear here, or paste manually."
                disabled={isFormDisabled}
                className="w-full h-48 p-3.5 bg-slate-50/80 rounded-xl border border-slate-200 text-xs text-slate-800 font-mono leading-relaxed focus:bg-white focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/10 transition-all resize-y"
              />
            </div>
          </div>

          {/* COMPACT PROPORTIONAL FOOTER ACTIONS */}
          <div
            data-tour="library-form-submit"
            className={`pt-3 border-t border-slate-100 flex flex-col-reverse sm:flex-row sm:justify-end gap-3 rounded-xl transition-all ${
              addTourDemo.highlightSubmit ? 'ring-2 ring-secondary p-1.5' : ''
            }`}
          >
            <button
              type="button"
              onClick={() => {
                if (!addTourDemo.isActive) navigate('/library');
              }}
              disabled={isFormDisabled}
              className="w-full sm:w-auto px-6 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-xl font-bold text-sm transition-all cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isFormDisabled}
              className="w-full sm:w-auto px-8 py-2.5 bg-primary hover:bg-primary-dark text-white rounded-xl font-bold text-sm shadow-sm flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-50"
            >
              {isSubmitting ? 'Registering...' : isExtracting ? 'Analyzing...' : 'Register Item'}
            </button>
          </div>
        </form>
      </FormContentArea>
      <LibraryAnalysisLoaderModal
        isOpen={displayExtractionStage === 'AI_ANALYSIS'}
        onCancel={() => {
          if (addTourDemo.isActive) return;
          workflow.cancel();
          setExtractionStage('IDLE');
          showXeenapsToast('info', 'Analysis cancelled.');
        }}
      />
    </FormPageContainer>
  );
};

export default LibraryForm;
