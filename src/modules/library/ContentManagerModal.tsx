import React, { useState, useEffect, useRef } from 'react';
import { FileFormat, LibraryItem, SourceType } from '@logic/types';
import {
  fetchLibraryFileText,
  saveLibraryExtractedText,
  deleteLibraryExtractedFile,
  processLibraryItemStorage,
  isValidS3AssetKey,
} from '@logic/services/unifiedStorageService';
import {
  checkMultiNodeUploadCapacity,
  ensureStorageNodesHydrated,
} from '@logic/services/s3StorageService';
import { extractTextFromFile, scanForIdentifiers } from '@logic/services/localExtractorService';
import { extractFromPublicUrl } from '@logic/services/urlDocumentService';
import {
  detectAcademicUrl,
  resolveAcademicUrl,
  resolveDoi,
  doesResolvedMetadataMatchDocument,
} from '@logic/services/academicResolverService';
import {
  extractMetadataWithAI,
  enrichMetadataFromFormFields,
} from '@logic/services/AddCollectionService';
import {
  patchLibraryItemMetadataInSupabase,
  saveLibraryItemWithShard,
} from '@logic/services/LibrarySupabaseService';
import {
  normalizeStorageManifest,
  removeManifestSlot,
  resolveManifestAsset,
  upsertManifestSlot,
} from '@logic/services/storageManifestService';
import {
  extractFileExtension,
  resolveFileFormatFromExtension,
} from '@logic/utils/libraryDuplicateUtils';
import { sanitizeAndDeduplicateKeyqueries } from '@logic/utils/keyqueriesUtils';
import {
  XMarkIcon,
  ArrowPathIcon,
  DocumentTextIcon,
  TrashIcon,
  CheckIcon,
  ArrowUpTrayIcon,
  PaperClipIcon,
  LinkIcon,
  SparklesIcon,
} from '@heroicons/react/24/outline';
import { showXeenapsToast } from '@logic/utils/toastUtils';
import { showXeenapsDeleteConfirm } from '@logic/utils/confirmUtils';
import MetadataComparisonConfirmModal, {
  ExtractedMetadataSnapshot,
} from './components/MetadataComparisonConfirmModal';

interface ContentManagerModalProps {
  item: LibraryItem;
  onClose: () => void;
  onSuccess: (updatedItem: LibraryItem) => void;
}

interface PendingLinkMeta {
  url: string;
  detectedFormat?: FileFormat;
}

const MAX_UPLOAD_SIZE_BYTES = 25 * 1024 * 1024;

const mergeTagsWithDeduplicatedKeyqueries = (
  baseItem: Partial<LibraryItem> & { journalName?: string; keywords?: string[]; labels?: string[] },
  keywords: string[],
  labels: string[],
  rawKeyqueries?: string[]
) => {
  const cleanKeyqueries = sanitizeAndDeduplicateKeyqueries(rawKeyqueries, {
    title: baseItem.title,
    authors: Array.isArray(baseItem.authors) ? baseItem.authors : [],
    year: baseItem.year ? String(baseItem.year) : '',
    topic: baseItem.topic,
    subTopic: baseItem.subTopic,
    publisher: baseItem.publisher,
    journalName: baseItem.journalName || baseItem.pubInfo?.journal,
    category: baseItem.category,
    doi: baseItem.doi || baseItem.identifiers?.doi,
    issn: baseItem.issn || baseItem.identifiers?.issn,
    isbn: baseItem.isbn || baseItem.identifiers?.isbn,
    pmid: baseItem.pmid || baseItem.identifiers?.pmid,
    arxivId: baseItem.arxivId || baseItem.identifiers?.arxiv,
    bibcode: baseItem.bibcode || baseItem.identifiers?.bibcode,
    keywords,
    labels,
  });

  return {
    keywords,
    labels,
    ...(cleanKeyqueries.length > 0 ? { keyqueries: cleanKeyqueries } : {}),
  };
};

const ContentManagerModal: React.FC<ContentManagerModalProps> = ({ item, onClose, onSuccess }) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const analysisAbortRef = useRef<AbortController | null>(null);

  const [content, setContent] = useState('');
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [linkInput, setLinkInput] = useState('');
  const [pendingLinkMeta, setPendingLinkMeta] = useState<PendingLinkMeta | null>(null);

  const [isLoading, setIsLoading] = useState(true);
  const [isExtractingFile, setIsExtractingFile] = useState(false);
  const [isAnalyzingAi, setIsAnalyzingAi] = useState(false);
  const [analysisStatus, setAnalysisStatus] = useState('');
  const [extractProgress, setExtractProgress] = useState(0);
  const [isSaving, setIsSaving] = useState(false);

  const [pendingExtractedMeta, setPendingExtractedMeta] =
    useState<ExtractedMetadataSnapshot | null>(null);
  const [isConfirmModalOpen, setIsConfirmModalOpen] = useState(false);

  useEffect(() => {
    return () => {
      analysisAbortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    let isMounted = true;
    const loadContent = async () => {
      setIsLoading(true);
      if (item.extractedJsonId) {
        try {
          const extractedAsset = resolveManifestAsset(item, 'extracted');
          const data = await fetchLibraryFileText(
            extractedAsset.key || item.extractedJsonId,
            extractedAsset.nodeUrl || item.storageNodeUrl
          );
          if (!isMounted) return;
          setContent(data?.fullText || data?.content || '');
        } catch {
          if (isMounted) {
            showXeenapsToast('error', 'Failed to load extracted content.');
          }
        }
      } else if (isMounted) {
        setContent('');
      }
      if (isMounted) {
        setIsLoading(false);
      }
    };
    loadContent();
    return () => {
      isMounted = false;
    };
  }, [item.id, item.extractedJsonId, item.storageNodeUrl]);

  const runFullMetadataAnalysis = async (
    extractedText: string,
    detectedIdentifiers: {
      doi?: string;
      isbn?: string;
      issn?: string;
      pmid?: string;
      arxivId?: string;
      imageView?: string;
    } = {},
    initialSeed: Partial<LibraryItem> = {}
  ): Promise<ExtractedMetadataSnapshot | null> => {
    const cleanText = (extractedText || '').trim();
    const targetId =
      detectedIdentifiers.doi ||
      detectedIdentifiers.isbn ||
      detectedIdentifiers.issn ||
      detectedIdentifiers.pmid ||
      detectedIdentifiers.arxivId;

    if (!cleanText && !targetId && !initialSeed.title) {
      return null;
    }

    analysisAbortRef.current?.abort();
    const controller = new AbortController();
    analysisAbortRef.current = controller;

    setIsAnalyzingAi(true);
    setAnalysisStatus('Analyzing document metadata with AI...');

    try {
      let baseData: Partial<LibraryItem> & Record<string, any> = { ...initialSeed };
      let validatedIds = { ...detectedIdentifiers };

      if (!baseData.title && targetId) {
        setAnalysisStatus('Resolving official academic identifiers...');
        try {
          const officialData =
            (await resolveAcademicUrl(targetId, controller.signal)) ||
            (targetId.startsWith('10.') ? await resolveDoi(targetId, controller.signal) : null);
          if (officialData && officialData.status === 'success') {
            const matchesDoc = !cleanText
              ? true
              : doesResolvedMetadataMatchDocument(officialData.title, cleanText);
            if (matchesDoc) {
              baseData = {
                ...baseData,
                title: officialData.title || baseData.title || '',
                authors: officialData.authors
                  ? Array.isArray(officialData.authors)
                    ? officialData.authors
                    : officialData.authors.split(', ')
                  : [],
                publisher: officialData.journal || '',
                journalName: officialData.journal || '',
                year: officialData.year || '',
                doi: officialData.doi || '',
                pmid: officialData.pmid || '',
                arxivId: officialData.arxivId || '',
                abstract: officialData.abstract || '',
              };
            } else {
              validatedIds = { imageView: detectedIdentifiers.imageView };
            }
          }
        } catch (idErr) {
          console.warn('ContentManager identifier lookup skipped:', idErr);
        }
      }

      if (validatedIds.imageView) {
        baseData.imageView = validatedIds.imageView;
      }

      setAnalysisStatus('Extracting full metadata, keyqueries & recommendations...');
      // Pass fresh baseData (NOT existing item) so AI extracts clean candidate values for comparison
      const aiResult = await extractMetadataWithAI(cleanText, baseData, controller.signal);

      const snapshot: ExtractedMetadataSnapshot = {
        ...aiResult,
        doi: validatedIds.doi || (aiResult as any).doi || baseData.doi || '',
        isbn: validatedIds.isbn || (aiResult as any).isbn || '',
        issn: validatedIds.issn || (aiResult as any).issn || '',
        pmid: validatedIds.pmid || (aiResult as any).pmid || baseData.pmid || '',
        arxivId: validatedIds.arxivId || (aiResult as any).arxivId || baseData.arxivId || '',
        imageView: aiResult.imageView || validatedIds.imageView || '',
      };

      setPendingExtractedMeta(snapshot);
      return snapshot;
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        console.warn('ContentManager AI metadata extraction warning:', err);
        showXeenapsToast(
          'warning',
          'Text extracted, but AI metadata refresh could not complete. You can still save the content.'
        );
      }
      return null;
    } finally {
      setIsAnalyzingAi(false);
      setAnalysisStatus('');
    }
  };

  const handleSelectFileToExtract = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files?.[0];
    e.target.value = '';
    if (!picked) return;

    if (picked.size > MAX_UPLOAD_SIZE_BYTES) {
      showXeenapsToast('error', 'Maximum file size is 25 MB.');
      return;
    }

    setIsExtractingFile(true);
    setExtractProgress(0);
    setPendingExtractedMeta(null);
    setPendingLinkMeta(null);

    try {
      await ensureStorageNodesHydrated().catch(() => {});
      const capacity = await checkMultiNodeUploadCapacity(picked.size);
      if (!capacity.ok && capacity.reason === 'QUOTA_EXCEEDED') {
        showXeenapsToast(
          'error',
          capacity.message || 'Cloud storage quota is full across all nodes. Please free space or attach another storage node.'
        );
        return;
      }

      const extraction = await extractTextFromFile(picked, (progress) => {
        setExtractProgress(progress);
      });

      const extractedText = (extraction.extractedText || extraction.text || '').trim();
      setPendingFile(picked);
      setIsExtractingFile(false);
      setExtractProgress(0);

      if (extractedText) {
        setContent(extractedText);
        const snapshot = await runFullMetadataAnalysis(
          extractedText,
          extraction.detectedIdentifiers || {}
        );
        if (snapshot) {
          showXeenapsToast(
            'success',
            `Analyzed ${picked.name}. Click Save Content to review & apply updates.`
          );
        } else {
          showXeenapsToast(
            'success',
            `Extracted text from ${picked.name}. Review and click Save Content to attach.`
          );
        }
      } else {
        showXeenapsToast(
          'warning',
          'File attached, but no readable text was detected (e.g. scanned PDF). You can paste text manually below before saving.'
        );
      }
    } catch {
      showXeenapsToast('error', 'Failed to extract document text.');
    } finally {
      setIsExtractingFile(false);
      setExtractProgress(0);
    }
  };

  const handleExtractFromLink = async () => {
    const cleanInput = linkInput.trim();
    if (!cleanInput || isExtractingFile || isAnalyzingAi || isSaving) return;

    setIsExtractingFile(true);
    setExtractProgress(15);
    setPendingExtractedMeta(null);
    setPendingFile(null);

    try {
      const academicCheck = detectAcademicUrl(cleanInput);
      if (academicCheck.type) {
        setExtractProgress(50);
        const academicRes = await resolveAcademicUrl(cleanInput);
        if (academicRes && academicRes.status === 'success') {
          const textBody = [
            academicRes.title ? `Title: ${academicRes.title}` : '',
            academicRes.authors ? `Authors: ${academicRes.authors}` : '',
            academicRes.journal ? `Journal: ${academicRes.journal}` : '',
            academicRes.year ? `Year: ${academicRes.year}` : '',
            academicRes.doi ? `DOI: ${academicRes.doi}` : '',
            academicRes.abstract ? `\nABSTRACT\n${academicRes.abstract}` : '',
          ]
            .filter(Boolean)
            .join('\n');

          setContent(textBody);
          const resolvedUrl =
            academicRes.pdfUrl ||
            (academicRes.doi ? `https://doi.org/${academicRes.doi}` : cleanInput);
          setPendingLinkMeta({
            url: resolvedUrl,
            detectedFormat: academicRes.pdfUrl ? FileFormat.PDF : FileFormat.URL,
          });
          setIsExtractingFile(false);
          setExtractProgress(0);

          await runFullMetadataAnalysis(
            textBody,
            {
              doi: academicRes.doi,
              pmid: academicRes.pmid,
              arxivId: academicRes.arxivId,
            },
            {
              title: academicRes.title,
              authors: academicRes.authors
                ? Array.isArray(academicRes.authors)
                  ? academicRes.authors
                  : academicRes.authors.split(', ')
                : [],
              publisher: academicRes.journal,
              journalName: academicRes.journal,
              year: academicRes.year,
              doi: academicRes.doi,
              pmid: academicRes.pmid,
              arxivId: academicRes.arxivId,
              abstract: academicRes.abstract,
              url: resolvedUrl,
            }
          );
          showXeenapsToast('success', 'Academic link analyzed. Click Save Content to review & save.');
          return;
        }
      }

      const data = await extractFromPublicUrl(cleanInput, undefined, (pct) => {
        setExtractProgress(pct);
      });
      if (data.status === 'success') {
        const extractedText = (data.extractedText || '').trim();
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

        setPendingLinkMeta({
          url: cleanInput,
          detectedFormat: detectedCloudFormat,
        });

        setIsExtractingFile(false);
        setExtractProgress(0);

        if (extractedText) {
          setContent(extractedText);
          await runFullMetadataAnalysis(extractedText, {
            doi: data.detectedDoi,
            isbn: data.detectedIsbn,
            issn: data.detectedIssn,
            pmid: data.detectedPmid,
            arxivId: data.detectedArxiv,
            imageView: data.imageView,
          });
          showXeenapsToast('success', 'Public link analyzed. Click Save Content to review & save.');
        } else {
          showXeenapsToast(
            'warning',
            'No readable text detected from that link. You can paste content manually below.'
          );
        }
      } else {
        showXeenapsToast('error', data.message || 'Failed to extract content from this link.');
      }
    } catch {
      showXeenapsToast('error', 'Failed to extract content from this link.');
    } finally {
      setIsExtractingFile(false);
      setExtractProgress(0);
    }
  };

  const hasMeaningfulExistingMetadata = (target: LibraryItem): boolean => {
    const hasTitle =
      Boolean(target.title?.trim()) &&
      target.title.trim().toLowerCase() !== 'untitled' &&
      target.title.trim().toLowerCase() !== 'new entry';
    const hasAuthors = Array.isArray(target.authors) && target.authors.length > 0;
    const hasAbstract = Boolean(target.abstract?.trim());
    const hasKeywords = Boolean(target.tags?.keywords && target.tags.keywords.length > 0);
    const hasTopic = Boolean(target.topic?.trim());
    return hasTitle || hasAuthors || hasAbstract || hasKeywords || hasTopic;
  };

  const commitSaveWithStrategy = async (
    strategy: 'keep_existing' | 'replace_latest',
    snapshot: ExtractedMetadataSnapshot | null
  ) => {
    if (!content.trim()) {
      showXeenapsToast('warning', 'Content cannot be empty. Use Clear Source to remove.');
      return;
    }

    setIsConfirmModalOpen(false);
    setIsSaving(true);

    try {
      const previousExtracted = resolveManifestAsset(item, 'extracted');
      const previousMainFile = resolveManifestAsset(item, 'mainFile');
      const previousExtractedId = previousExtracted.key || item.extractedJsonId;
      const previousFileId = previousMainFile.key || item.fileId;

      let nextExtractedJsonId = item.extractedJsonId || '';
      let nextFileId = item.fileId || '';
      let nextStorageNodeUrl = item.storageNodeUrl || '';
      let nextManifest = normalizeStorageManifest(item.storageManifest || item.storage_manifest);
      let nextFormat = item.format;
      let nextSource = item.source;
      let nextUrl = item.url || '';

      let newUploadedExtractedId = '';
      let newUploadedExtractedMeta:
        | { nodeUrl?: string; sizeBytes?: number; nodeId?: string }
        | undefined;
      let newUploadedFileId = '';
      let newUploadedFileMeta:
        | { nodeUrl?: string; sizeBytes?: number; nodeId?: string }
        | undefined;

      // 1. Upload file + extracted text OR extracted text JSON only
      if (pendingFile) {
        const storageRes = await processLibraryItemStorage({
          item: {
            ...item,
            fileId: '',
            extractedJsonId: '',
          },
          fileUploadData: { file: pendingFile },
          extractedText: content,
        });

        if (storageRes.status !== 'success' || !storageRes.extractedJsonId) {
          showXeenapsToast('error', storageRes?.message || 'Failed to upload file to Cloud Storage.');
          return;
        }

        nextStorageNodeUrl = storageRes.storageNodeUrl || storageRes.nodeUrl || nextStorageNodeUrl;
        nextFileId = storageRes.fileId || nextFileId;
        nextExtractedJsonId = storageRes.extractedJsonId;
        const ext = extractFileExtension(pendingFile.name);
        nextFormat = resolveFileFormatFromExtension(ext);
        nextSource = SourceType.FILE;
        nextUrl = item.url || storageRes.url || '';

        if (storageRes.storageManifest?.mainFile) {
          nextManifest = upsertManifestSlot(nextManifest, 'mainFile', storageRes.storageManifest.mainFile);
        }
        if (storageRes.storageManifest?.extracted) {
          nextManifest = upsertManifestSlot(nextManifest, 'extracted', storageRes.storageManifest.extracted);
        }

        newUploadedExtractedId = storageRes.extractedJsonId;
        newUploadedExtractedMeta = {
          nodeUrl: storageRes.storageManifest?.extracted?.nodeUrl || nextStorageNodeUrl,
          sizeBytes: storageRes.storageManifest?.extracted?.sizeBytes,
          nodeId: storageRes.storageManifest?.extracted?.nodeId || storageRes.nodeId,
        };
        if (storageRes.fileId) {
          newUploadedFileId = storageRes.fileId;
          newUploadedFileMeta = {
            nodeUrl: storageRes.storageManifest?.mainFile?.nodeUrl || nextStorageNodeUrl,
            sizeBytes: storageRes.storageManifest?.mainFile?.sizeBytes,
            nodeId: storageRes.storageManifest?.mainFile?.nodeId || storageRes.nodeId,
          };
        }
      } else {
        const result = await saveLibraryExtractedText(content);
        if (!result || result.status !== 'success' || !result.fileId) {
          showXeenapsToast('error', result?.message || 'Failed to save file to Cloud Storage.');
          return;
        }

        nextStorageNodeUrl = nextStorageNodeUrl || result.storageNodeUrl || '';
        nextExtractedJsonId = result.fileId;
        nextManifest = upsertManifestSlot(nextManifest, 'extracted', {
          key: result.fileId,
          nodeId: result.nodeId,
          nodeUrl: result.storageNodeUrl || nextStorageNodeUrl,
          sizeBytes: result.sizeBytes,
        });

        if (pendingLinkMeta) {
          if (pendingLinkMeta.url) nextUrl = pendingLinkMeta.url;
          if (pendingLinkMeta.detectedFormat) nextFormat = pendingLinkMeta.detectedFormat;
          if (!nextFileId) nextSource = SourceType.LINK;
        }

        newUploadedExtractedId = result.fileId;
        newUploadedExtractedMeta = {
          nodeUrl: result.storageNodeUrl,
          sizeBytes: result.sizeBytes,
          nodeId: result.nodeId,
        };
      }

      // 2. Build merged LibraryItem according to user's confirmation strategy
      const now = new Date().toISOString();
      let updatedItem: LibraryItem = {
        ...item,
        fileId: nextFileId,
        extractedJsonId: nextExtractedJsonId,
        storageNodeUrl: nextStorageNodeUrl,
        storageManifest: nextManifest,
        storage_manifest: nextManifest,
        format: nextFormat,
        source: nextSource,
        url: nextUrl,
        updatedAt: now,
      };

      let supportingDirty = false;

      if (snapshot) {
        const replace = strategy === 'replace_latest';
        const existingKeywords = item.tags?.keywords || [];
        const existingLabels = item.tags?.labels || [];
        const snapshotKeywords = Array.isArray(snapshot.keywords) ? snapshot.keywords : [];
        const snapshotLabels = Array.isArray(snapshot.labels) ? snapshot.labels : [];

        const nextKeywords = replace
          ? (snapshotKeywords.length > 0 ? snapshotKeywords : existingKeywords)
          : (existingKeywords.length > 0 ? existingKeywords : snapshotKeywords);
        const nextLabels = replace
          ? (snapshotLabels.length > 0 ? snapshotLabels : existingLabels)
          : (existingLabels.length > 0 ? existingLabels : snapshotLabels);

        const nextTitle = replace
          ? (snapshot.title?.trim() || item.title)
          : (item.title?.trim() || snapshot.title || '');
        const nextAuthors = replace
          ? (snapshot.authors && snapshot.authors.length > 0 ? snapshot.authors : item.authors)
          : (item.authors && item.authors.length > 0 ? item.authors : (snapshot.authors || []));
        const nextCategory = replace
          ? (snapshot.category?.trim() || item.category)
          : (item.category?.trim() || snapshot.category || '');
        const nextTopic = replace
          ? (snapshot.topic?.trim() || item.topic)
          : (item.topic?.trim() || snapshot.topic || '');
        const nextSubTopic = replace
          ? (snapshot.subTopic?.trim() || item.subTopic)
          : (item.subTopic?.trim() || snapshot.subTopic || '');
        const nextYear = replace
          ? (snapshot.year?.trim() || item.year)
          : (item.year?.trim() || snapshot.year || '');
        const nextPublisher = replace
          ? (snapshot.publisher?.trim() || item.publisher)
          : (item.publisher?.trim() || snapshot.publisher || '');
        const nextJournal = replace
          ? (snapshot.journalName?.trim() || item.journalName || item.pubInfo?.journal || '')
          : (item.journalName?.trim() || item.pubInfo?.journal || snapshot.journalName || '');
        const nextAbstract = replace
          ? (snapshot.abstract?.trim() || item.abstract)
          : (item.abstract?.trim() || snapshot.abstract || '');
        const nextDoi = replace
          ? (snapshot.doi?.trim() || item.doi || item.identifiers?.doi || '')
          : (item.doi?.trim() || item.identifiers?.doi || snapshot.doi || '');
        const nextPmid = replace
          ? (snapshot.pmid?.trim() || item.pmid || item.identifiers?.pmid || '')
          : (item.pmid?.trim() || item.identifiers?.pmid || snapshot.pmid || '');
        const nextArxiv = replace
          ? (snapshot.arxivId?.trim() || item.arxivId || item.identifiers?.arxiv || '')
          : (item.arxivId?.trim() || item.identifiers?.arxiv || snapshot.arxivId || '');
        const nextIssn = replace
          ? (snapshot.issn?.trim() || item.issn || item.identifiers?.issn || '')
          : (item.issn?.trim() || item.identifiers?.issn || snapshot.issn || '');
        const nextIsbn = replace
          ? (snapshot.isbn?.trim() || item.isbn || item.identifiers?.isbn || '')
          : (item.isbn?.trim() || item.identifiers?.isbn || snapshot.isbn || '');

        const nextMainInfo = snapshot.mainInfo?.trim() || item.mainInfo || '';
        const mergedTags = mergeTagsWithDeduplicatedKeyqueries(
          {
            title: nextTitle,
            authors: nextAuthors,
            year: nextYear,
            topic: nextTopic,
            subTopic: nextSubTopic,
            publisher: nextPublisher,
            journalName: nextJournal,
            category: nextCategory,
            doi: nextDoi,
            issn: nextIssn,
            isbn: nextIsbn,
            pmid: nextPmid,
            arxivId: nextArxiv,
          },
          nextKeywords,
          nextLabels,
          snapshot.keyqueries
        );

        const existingHasRefs = Boolean(
          (item.supportingReferences?.structuredReferences &&
            item.supportingReferences.structuredReferences.length > 0) ||
            (item.supportingReferences?.references &&
              item.supportingReferences.references.length > 0)
        );

        let nextSupporting = item.supportingReferences;
        let nextYoutubeId = item.youtubeId;
        let nextImageView = item.imageView;

        if (snapshot.supportingReferences && (replace || !existingHasRefs)) {
          nextSupporting = {
            ...(item.supportingReferences || { references: [] }),
            ...snapshot.supportingReferences,
            abstractTranslations: item.supportingReferences?.abstractTranslations,
            audios: item.supportingReferences?.audios,
            conceptVideos: item.supportingReferences?.conceptVideos,
          };
          supportingDirty = true;
          if (snapshot.youtubeId && (replace || !item.youtubeId)) {
            nextYoutubeId = snapshot.youtubeId;
          }
          if (snapshot.imageView && (replace || !item.imageView)) {
            nextImageView = snapshot.imageView;
          }
        } else if (
          snapshot.literatureQuery ||
          snapshot.youtubeQuery ||
          snapshot.imageQuery
        ) {
          nextSupporting = {
            ...(item.supportingReferences || { references: [] }),
            queries: {
              literatureQuery:
                snapshot.literatureQuery || item.supportingReferences?.queries?.literatureQuery,
              youtubeQuery:
                snapshot.youtubeQuery || item.supportingReferences?.queries?.youtubeQuery,
              imageQuery:
                snapshot.imageQuery || item.supportingReferences?.queries?.imageQuery,
            },
          };
        }

        updatedItem = {
          ...updatedItem,
          title: nextTitle,
          authors: nextAuthors,
          category: nextCategory,
          topic: nextTopic,
          subTopic: nextSubTopic,
          year: nextYear,
          publisher: nextPublisher,
          journalName: nextJournal,
          pubInfo: {
            ...(item.pubInfo || { journal: '', vol: '', issue: '', pages: '' }),
            journal: nextJournal,
            vol: replace ? (snapshot.volume || item.pubInfo?.vol || '') : (item.pubInfo?.vol || snapshot.volume || ''),
            issue: replace ? (snapshot.issue || item.pubInfo?.issue || '') : (item.pubInfo?.issue || snapshot.issue || ''),
            pages: replace ? (snapshot.pages || item.pubInfo?.pages || '') : (item.pubInfo?.pages || snapshot.pages || ''),
          },
          identifiers: {
            ...(item.identifiers || {}),
            doi: nextDoi,
            pmid: nextPmid,
            arxiv: nextArxiv,
            issn: nextIssn,
            isbn: nextIsbn,
          },
          doi: nextDoi,
          pmid: nextPmid,
          arxivId: nextArxiv,
          issn: nextIssn,
          isbn: nextIsbn,
          abstract: nextAbstract,
          mainInfo: nextMainInfo,
          tags: mergedTags,
          supportingReferences: nextSupporting,
          youtubeId: nextYoutubeId,
          imageView: nextImageView,
        };
      }

      // 3. Persist cleanly to Supabase (+ supporting shard if updated)
      let dbSuccess = false;
      if (snapshot) {
        const saveRes = await saveLibraryItemWithShard(updatedItem, {
          skipShardUpload: !supportingDirty,
          ...(supportingDirty ? { dirtyShards: ['supporting'] } : {}),
        });
        dbSuccess = saveRes.success;
        if (saveRes.success) {
          updatedItem = saveRes.item;
        }
      } else {
        dbSuccess = await patchLibraryItemMetadataInSupabase(item.id, {
          extractedjsonid: nextExtractedJsonId,
          ...(pendingFile ? { fileid: nextFileId } : {}),
          storagenodeurl: nextStorageNodeUrl,
          storage_manifest: nextManifest,
          format: nextFormat,
          source: nextSource,
          ...(nextUrl ? { url: nextUrl } : {}),
        });
      }

      if (dbSuccess) {
        if (isValidS3AssetKey(previousExtractedId) && previousExtractedId !== nextExtractedJsonId) {
          await deleteLibraryExtractedFile(
            previousExtractedId,
            previousExtracted.nodeUrl || item.storageNodeUrl,
            previousExtracted.sizeBytes,
            previousExtracted.nodeId
          ).catch(() => false);
        }
        if (
          pendingFile &&
          isValidS3AssetKey(previousFileId) &&
          previousFileId !== nextFileId
        ) {
          await deleteLibraryExtractedFile(
            previousFileId,
            previousMainFile.nodeUrl || item.storageNodeUrl,
            previousMainFile.sizeBytes,
            previousMainFile.nodeId
          ).catch(() => false);
        }
        window.dispatchEvent(new CustomEvent('xeenaps-library-updated', { detail: updatedItem }));
        showXeenapsToast(
          'success',
          pendingFile
            ? 'Document file and metadata updated successfully.'
            : 'Extracted content updated successfully.'
        );
        onSuccess(updatedItem);
        onClose();
      } else {
        // Rollback newly uploaded S3 objects on DB failure
        if (isValidS3AssetKey(newUploadedExtractedId)) {
          await deleteLibraryExtractedFile(
            newUploadedExtractedId,
            newUploadedExtractedMeta?.nodeUrl,
            newUploadedExtractedMeta?.sizeBytes,
            newUploadedExtractedMeta?.nodeId
          ).catch(() => false);
        }
        if (isValidS3AssetKey(newUploadedFileId)) {
          await deleteLibraryExtractedFile(
            newUploadedFileId,
            newUploadedFileMeta?.nodeUrl,
            newUploadedFileMeta?.sizeBytes,
            newUploadedFileMeta?.nodeId
          ).catch(() => false);
        }
        showXeenapsToast('error', 'Failed to update registry database.');
      }
    } catch {
      showXeenapsToast('error', 'Connection interrupted.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleSave = async () => {
    const trimmedContent = content.trim();
    if (!trimmedContent) {
      showXeenapsToast('warning', 'Content cannot be empty. Use Clear Source to remove.');
      return;
    }

    let snapshot = pendingExtractedMeta;

    // If user pasted raw text manually without running file/link extraction on an unenriched item,
    // automatically run AI analysis before prompting/saving so metadata & keyqueries stay complete.
    if (
      !snapshot &&
      (!item.extractedJsonId || !(item.tags?.keyqueries && item.tags.keyqueries.length > 0)) &&
      trimmedContent.length >= 60
    ) {
      const ids = scanForIdentifiers(trimmedContent, { headerOnly: true });
      snapshot = await runFullMetadataAnalysis(trimmedContent, ids);
      if (!snapshot && trimmedContent.length >= 20) {
        try {
          snapshot = await enrichMetadataFromFormFields(item);
        } catch {
          snapshot = null;
        }
      }
    }

    if (snapshot && hasMeaningfulExistingMetadata(item)) {
      setPendingExtractedMeta(snapshot);
      setIsConfirmModalOpen(true);
      return;
    }

    await commitSaveWithStrategy('replace_latest', snapshot);
  };

  const handleClear = async () => {
    const confirmed = await showXeenapsDeleteConfirm(1);
    if (!confirmed) return;

    setIsSaving(true);
    try {
      const previousExtracted = resolveManifestAsset(item, 'extracted');
      if (item.extractedJsonId) {
        await deleteLibraryExtractedFile(
          previousExtracted.key || item.extractedJsonId,
          previousExtracted.nodeUrl || item.storageNodeUrl,
          previousExtracted.sizeBytes,
          previousExtracted.nodeId
        );
      }

      const nextManifest = removeManifestSlot(
        item.storageManifest || item.storage_manifest,
        'extracted'
      );

      const updatedItem: LibraryItem = {
        ...item,
        extractedJsonId: '',
        storageManifest: nextManifest,
        storage_manifest: nextManifest,
        updatedAt: new Date().toISOString(),
      };

      const dbSuccess = await patchLibraryItemMetadataInSupabase(item.id, {
        extractedjsonid: '',
        storage_manifest: nextManifest,
      });

      if (dbSuccess) {
        showXeenapsToast('success', 'Extracted content cleared.');
        onSuccess(updatedItem);
        onClose();
      } else {
        showXeenapsToast('error', 'Failed to update registry database.');
      }
    } catch {
      showXeenapsToast('error', 'Clear operation failed.');
    } finally {
      setIsSaving(false);
    }
  };

  const isBusy = isSaving || isExtractingFile || isAnalyzingAi;

  return (
    <div
      className="fixed inset-0 xeenaps-modal-overlay bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4 md:p-6"
      onClick={() => {
        if (!isBusy) onClose();
      }}
    >
      <div
        className="bg-white rounded-2xl w-full max-w-5xl shadow-xl overflow-hidden flex flex-col xeenaps-modal-tall border border-slate-200 relative"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="extracted-content-modal-title"
      >
        {/* HEADER */}
        <div className="px-5 py-4 md:px-6 border-b border-slate-100 flex items-center justify-between shrink-0 bg-white">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 bg-sky-50 border border-sky-100 text-primary rounded-xl flex items-center justify-center shrink-0">
              <DocumentTextIcon className="w-5 h-5" />
            </div>
            <h3
              id="extracted-content-modal-title"
              className="text-base md:text-lg font-bold text-primary tracking-tight"
            >
              Extracted Content
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isBusy}
            className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-full transition-colors cursor-pointer disabled:opacity-50"
            aria-label="Close"
          >
            <XMarkIcon className="w-5 h-5" />
          </button>
        </div>

        {/* FILE UPLOAD & PUBLIC LINK EXTRACTION BAR */}
        <div className="px-5 py-3 md:px-6 bg-slate-50 border-b border-slate-200 space-y-2.5 shrink-0">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.docx,.doc,.pptx,.ppt,.txt,.md"
                onChange={handleSelectFileToExtract}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isBusy || isLoading}
                className="px-3.5 py-2 bg-white border border-slate-300 hover:border-primary text-primary hover:bg-slate-50 rounded-xl text-xs font-bold transition-colors inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0 shadow-sm"
              >
                {isExtractingFile ? (
                  <>
                    <ArrowPathIcon className="w-4 h-4 animate-spin shrink-0" />
                    <span>Extracting {extractProgress}%...</span>
                  </>
                ) : (
                  <>
                    <ArrowUpTrayIcon className="w-4 h-4 shrink-0" />
                    <span>Upload Document (PDF / DOCX / PPTX / TXT)</span>
                  </>
                )}
              </button>

              {pendingFile && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-sky-50 border border-sky-200 text-xs font-semibold text-primary max-w-xs truncate">
                  <PaperClipIcon className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{pendingFile.name}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setPendingFile(null);
                      setPendingExtractedMeta(null);
                    }}
                    disabled={isBusy}
                    className="p-0.5 rounded-full hover:bg-sky-100 text-slate-500 hover:text-primary cursor-pointer"
                    aria-label="Remove attached file"
                  >
                    <XMarkIcon className="w-3.5 h-3.5" />
                  </button>
                </span>
              )}

              {isAnalyzingAi && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-50 border border-amber-200 text-xs font-semibold text-amber-800">
                  <SparklesIcon className="w-3.5 h-3.5 animate-pulse shrink-0" />
                  <span>{analysisStatus || 'Analyzing metadata...'}</span>
                </span>
              )}

              {!isAnalyzingAi && pendingExtractedMeta && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-700">
                  <CheckIcon className="w-3.5 h-3.5 shrink-0" />
                  <span>AI Metadata Ready (Review on Save)</span>
                </span>
              )}
            </div>

            <p className="text-xs text-slate-500 shrink-0">
              Max 25 MB · Extracts text &amp; refreshes metadata
            </p>
          </div>

          {/* Public Link / DOI Extraction Bar */}
          <div className="flex items-center gap-2">
            <div className="relative flex-1 min-w-0">
              <LinkIcon className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={linkInput}
                onChange={(e) => setLinkInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void handleExtractFromLink();
                  }
                }}
                disabled={isBusy || isLoading}
                placeholder="Or paste Google Drive / Docs / Slides / DOI / PMID link to extract & analyze..."
                className="w-full pl-9 pr-3 py-2 bg-white border border-slate-200 rounded-xl text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:border-primary transition-colors disabled:opacity-50"
              />
            </div>
            <button
              type="button"
              onClick={() => void handleExtractFromLink()}
              disabled={!linkInput.trim() || isBusy || isLoading}
              className="px-3.5 py-2 bg-white border border-slate-300 hover:border-primary text-primary hover:bg-slate-50 rounded-xl text-xs font-bold transition-colors disabled:opacity-50 cursor-pointer shrink-0 shadow-sm"
            >
              Analyze Link
            </button>
          </div>
        </div>

        {/* EDITOR AREA */}
        <div className="flex-1 min-h-0 relative bg-slate-50/60">
          {isLoading ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center gap-2.5 text-primary">
              <ArrowPathIcon className="w-7 h-7 animate-spin" />
              <p className="text-xs font-semibold text-slate-600">
                Loading Extracted Content...
              </p>
            </div>
          ) : (
            <textarea
              className="w-full h-full p-5 md:p-6 bg-transparent border-none outline-none text-xs md:text-sm font-mono font-medium text-slate-800 resize-none leading-relaxed focus:bg-white transition-colors"
              placeholder="No extracted content available yet. Upload a document or analyze a public link above, or paste raw text here..."
              value={content}
              onChange={(e) => setContent(e.target.value)}
              disabled={isBusy}
              spellCheck={false}
            />
          )}
        </div>

        {/* FOOTER ACTIONS */}
        <div className="px-5 py-4 md:px-6 bg-white border-t border-slate-100 flex flex-col-reverse md:flex-row items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 w-full md:w-auto justify-center md:justify-start">
            <span className="text-xs font-semibold text-sky-700 bg-sky-50 px-2.5 py-1 rounded-full border border-sky-200 inline-flex items-center gap-1.5">
              <DocumentTextIcon className="w-3.5 h-3.5 shrink-0" />
              <span>{content.length.toLocaleString()} chars</span>
            </span>
          </div>

          <div className="flex items-center gap-2.5 w-full md:w-auto justify-end">
            {item.extractedJsonId && (
              <button
                type="button"
                onClick={handleClear}
                disabled={isBusy || isLoading}
                className="flex-1 md:flex-none justify-center px-4 py-2.5 bg-white border border-rose-200 text-rose-600 rounded-xl text-xs font-bold hover:bg-rose-50 hover:border-rose-300 transition-colors disabled:opacity-50 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <TrashIcon className="w-4 h-4 shrink-0" />
                <span>Clear Source</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleSave()}
              disabled={isBusy || isLoading}
              className="flex-1 md:flex-none justify-center px-6 py-2.5 bg-primary hover:bg-primary-dark text-white rounded-xl text-xs font-bold shadow-sm transition-colors disabled:opacity-50 inline-flex items-center gap-1.5 cursor-pointer"
            >
              {isSaving ? (
                <>
                  <ArrowPathIcon className="w-4 h-4 animate-spin shrink-0" />
                  <span>Saving...</span>
                </>
              ) : isAnalyzingAi ? (
                <>
                  <ArrowPathIcon className="w-4 h-4 animate-spin shrink-0" />
                  <span>Analyzing...</span>
                </>
              ) : (
                <>
                  <CheckIcon className="w-4 h-4 shrink-0" />
                  <span>Save Content</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      <MetadataComparisonConfirmModal
        isOpen={isConfirmModalOpen}
        existingItem={item}
        extractedMetadata={pendingExtractedMeta}
        onKeepExisting={() => void commitSaveWithStrategy('keep_existing', pendingExtractedMeta)}
        onReplaceWithLatest={() => void commitSaveWithStrategy('replace_latest', pendingExtractedMeta)}
        onCancel={() => setIsConfirmModalOpen(false)}
      />
    </div>
  );
};

export default ContentManagerModal;
