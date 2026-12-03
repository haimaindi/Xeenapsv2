import React, { useState, useEffect, useRef, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  XMarkIcon,
  ArrowUpTrayIcon,
  ArrowPathIcon,
  CheckIcon,
  ExclamationTriangleIcon,
  InformationCircleIcon,
  DocumentTextIcon,
} from '@heroicons/react/24/outline';
import {
  FileFormat,
  LibraryFolder,
  LibraryItem,
  LibraryType,
  SourceType,
} from '@logic/types';
import {
  ParsedCitationCandidate,
  parseBibtexContent,
  parseRisContent,
} from '@logic/utils/reviewCitationFileParser';
import {
  BatchDuplicateCheckResult,
  LIBRARY_CATEGORY_OPTIONS,
  classifyBatchImportDuplicate,
  mapCitationTypeToCategory,
} from '@logic/utils/libraryDuplicateUtils';
import { generateDeterministicCitations } from '@logic/services/csl/cslEngineService';
import { batchUpsertLibraryItemsToSupabase } from '@logic/services/LibrarySupabaseService';
import {
  addItemsToFolder,
  fetchLibraryFoldersPaginated,
} from '@logic/services/LibraryFolderService';
import { showXeenapsToast } from '@logic/utils/toastUtils';
import { FormDropdown, DropdownOption } from '@ui/components/common/FormDropdown';

interface LibraryCitationImportModalProps {
  isOpen: boolean;
  existingItems: LibraryItem[];
  onClose: () => void;
  onImported: (savedItems: LibraryItem[]) => void;
  demoMode?: boolean;
}

interface ImportCandidateRow {
  rowKey: string;
  candidate: ParsedCitationCandidate;
  resolvedCategory: string;
  duplicateCheck: BatchDuplicateCheckResult;
  selected: boolean;
}

const SUPPORTED_EXT_MESSAGE = 'Supported formats: .bib, .bibtex, or .ris';

const DEMO_IMPORT_CANDIDATES: ParsedCitationCandidate[] = [
  {
    title: 'Retrieval-Augmented Generation for Knowledge-Intensive NLP Tasks',
    authors: ['Patrick Lewis', 'Ethan Perez', 'Aleksandra Piktus'],
    year: '2024',
    journalName: 'Advances in Neural Information Processing Systems',
    publisher: 'NeurIPS',
    doi: '10.5555/demo.rag.2024',
    pmid: '',
    arxivId: '2005.11401',
    url: 'https://arxiv.org/abs/2005.11401',
    abstract: 'Combining parametric seq2seq models with dense non-parametric memory.',
    keywords: ['RAG', 'Retrieval', 'NLP'],
    entryType: 'article',
  },
  {
    title: 'Systematic Review of Spaced Repetition and Active Recall in Higher Education',
    authors: ['Dr. Elena Vance', 'Marcus Chen'],
    year: '2025',
    journalName: 'Educational Psychology Review',
    publisher: 'Educational Psychology Review',
    doi: '10.1007/demo.recall.2025',
    pmid: '',
    arxivId: '',
    url: '',
    abstract: 'Meta-analytic evidence on retrieval practice across STEM curricula.',
    keywords: ['Active Recall', 'Spaced Repetition'],
    entryType: 'review',
  },
];

export const LibraryCitationImportModal: React.FC<LibraryCitationImportModalProps> = ({
  isOpen,
  existingItems,
  onClose,
  onImported,
  demoMode = false,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState('');
  const [rawCandidates, setRawCandidates] = useState<ParsedCitationCandidate[]>([]);
  const [selectionMap, setSelectionMap] = useState<Record<string, boolean>>({});
  const [collectionType, setCollectionType] = useState<LibraryType>(LibraryType.LITERATURE);
  const [categoryOverride, setCategoryOverride] = useState<string>('AUTO');
  const [defaultTopic, setDefaultTopic] = useState('');
  const [defaultLabelsInput, setDefaultLabelsInput] = useState('');
  const [targetFolderId, setTargetFolderId] = useState('');
  const [folders, setFolders] = useState<LibraryFolder[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [isImporting, setIsImporting] = useState(false);

  const collectionTypeOptions = useMemo<string[]>(() => Object.values(LibraryType), []);

  const categoryOptions = useMemo<DropdownOption[]>(
    () => [
      { label: 'Auto from Entry Type', value: 'AUTO' },
      ...LIBRARY_CATEGORY_OPTIONS.map((cat) => ({ label: cat, value: cat })),
    ],
    []
  );

  const folderOptions = useMemo<DropdownOption[]>(
    () => [
      { label: 'No Folder', value: '' },
      ...folders.map((folder) => ({ label: folder.name, value: folder.id })),
    ],
    [folders]
  );

  const wasDemoActiveRef = useRef(false);

  useEffect(() => {
    if (!isOpen) {
      if (wasDemoActiveRef.current) {
        wasDemoActiveRef.current = false;
        resetModalState();
        setFolders([]);
      }
      return;
    }

    if (demoMode) {
      wasDemoActiveRef.current = true;
      setFolders([
        { id: 'demo-folder-1', name: 'Core Research Papers', createdAt: '', updatedAt: '' },
        { id: 'demo-folder-2', name: 'Literature Review Queue', createdAt: '', updatedAt: '' },
      ]);
      setFileName('sample_references.bib');
      setRawCandidates(DEMO_IMPORT_CANDIDATES);
      const initialSel: Record<string, boolean> = {};
      const rows = buildRowsWithDuplicates(DEMO_IMPORT_CANDIDATES, existingItems, 'AUTO');
      rows.forEach((row) => {
        initialSel[row.rowKey] = row.selected;
      });
      setSelectionMap(initialSel);
      setCollectionType(LibraryType.LITERATURE);
      setCategoryOverride('AUTO');
      setDefaultTopic('Artificial Intelligence');
      setTargetFolderId('demo-folder-1');
      return;
    }

    if (wasDemoActiveRef.current) {
      wasDemoActiveRef.current = false;
      resetModalState();
    }

    let cancelled = false;
    void fetchLibraryFoldersPaginated({ page: 1, limit: 50, sortKey: 'name', sortDir: 'asc' })
      .then((res) => {
        if (!cancelled) {
          setFolders(res.folders || []);
        }
      })
      .catch(() => {});

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isImporting) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      cancelled = true;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, isImporting, onClose, demoMode]);

  const resetModalState = () => {
    setFileName('');
    setRawCandidates([]);
    setSelectionMap({});
    setCategoryOverride('AUTO');
    setDefaultTopic('');
    setDefaultLabelsInput('');
    setTargetFolderId('');
    setCollectionType(LibraryType.LITERATURE);
  };

  const handleCloseModal = () => {
    if (isImporting || demoMode) return;
    resetModalState();
    onClose();
  };

  const buildRowsWithDuplicates = (
    parsed: ParsedCitationCandidate[],
    existing: LibraryItem[],
    catOverride: string
  ): ImportCandidateRow[] => {
    const seenBatchKeys = {
      titles: new Set<string>(),
      dois: new Set<string>(),
      urls: new Set<string>(),
    };

    return parsed.map((candidate, index) => {
      const rowKey = `${index}_${candidate.doi || candidate.url || candidate.title.slice(0, 32)}`;
      const duplicateCheck = classifyBatchImportDuplicate({
        title: candidate.title,
        doi: candidate.doi,
        url: candidate.url || (candidate.doi ? `https://doi.org/${candidate.doi}` : ''),
        targetFormat: FileFormat.URL,
        existingItems: existing,
        seenBatchKeys,
      });

      const resolvedCategory =
        catOverride && catOverride !== 'AUTO'
          ? catOverride
          : mapCitationTypeToCategory(candidate.entryType);

      return {
        rowKey,
        candidate,
        resolvedCategory,
        duplicateCheck,
        selected: duplicateCheck.status === 'ready',
      };
    });
  };

  const evaluatedRows = useMemo<ImportCandidateRow[]>(() => {
    if (rawCandidates.length === 0) return [];
    const baseRows = buildRowsWithDuplicates(rawCandidates, existingItems, categoryOverride);
    return baseRows.map((row) => ({
      ...row,
      selected:
        row.rowKey in selectionMap
          ? Boolean(selectionMap[row.rowKey])
          : row.duplicateCheck.status === 'ready',
    }));
  }, [rawCandidates, existingItems, categoryOverride, selectionMap]);

  const stats = useMemo(() => {
    let readyCount = 0;
    let dbDuplicateCount = 0;
    let fileDuplicateCount = 0;
    let selectedCount = 0;

    for (const row of evaluatedRows) {
      if (row.duplicateCheck.status === 'ready') readyCount += 1;
      else if (row.duplicateCheck.status === 'already_in_library') dbDuplicateCount += 1;
      else fileDuplicateCount += 1;

      if (row.selected) selectedCount += 1;
    }

    return {
      total: evaluatedRows.length,
      readyCount,
      dbDuplicateCount,
      fileDuplicateCount,
      selectedCount,
    };
  }, [evaluatedRows]);

  const processFile = async (selectedFile: File) => {
    const ext = selectedFile.name.split('.').pop()?.toLowerCase() || '';
    if (!['bib', 'bibtex', 'ris'].includes(ext)) {
      showXeenapsToast('warning', SUPPORTED_EXT_MESSAGE);
      return;
    }

    try {
      const text = await selectedFile.text();
      const parsed = ext === 'ris' ? parseRisContent(text) : parseBibtexContent(text);

      if (parsed.length === 0) {
        showXeenapsToast('warning', 'No valid citation entries were found in the uploaded file.');
        return;
      }

      const initialRows = buildRowsWithDuplicates(parsed, existingItems, categoryOverride);
      const nextSelection: Record<string, boolean> = {};
      initialRows.forEach((row) => {
        nextSelection[row.rowKey] = row.duplicateCheck.status === 'ready';
      });

      setFileName(selectedFile.name);
      setRawCandidates(parsed);
      setSelectionMap(nextSelection);
    } catch {
      showXeenapsToast('error', 'Failed to read citation file.');
    }
  };

  const handleFileInputChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files?.[0];
    e.target.value = '';
    if (picked) {
      await processFile(picked);
    }
  };

  const handleToggleRow = (rowKey: string) => {
    setSelectionMap((prev) => ({
      ...prev,
      [rowKey]: !prev[rowKey],
    }));
  };

  const handleSelectReadyOnly = () => {
    const next: Record<string, boolean> = {};
    evaluatedRows.forEach((row) => {
      next[row.rowKey] = row.duplicateCheck.status === 'ready';
    });
    setSelectionMap(next);
  };

  const handleToggleAll = () => {
    const allSelected = evaluatedRows.length > 0 && evaluatedRows.every((r) => r.selected);
    const next: Record<string, boolean> = {};
    evaluatedRows.forEach((row) => {
      next[row.rowKey] = !allSelected;
    });
    setSelectionMap(next);
  };

  const handleImportSubmit = async () => {
    if (demoMode) {
      showXeenapsToast('info', 'Demo preview: Batch BibTeX/RIS import simulated (no records modified).');
      return;
    }
    const chosenRows = evaluatedRows.filter((row) => row.selected);
    if (chosenRows.length === 0) {
      showXeenapsToast('warning', 'Select at least one citation entry to import.');
      return;
    }

    setIsImporting(true);
    try {
      const now = new Date().toISOString();
      const parsedLabels = defaultLabelsInput
        .split(',')
        .map((l) => l.trim())
        .filter(Boolean);
      const cleanTopic = defaultTopic.trim();

      const itemsToPersist: LibraryItem[] = chosenRows.map((row) => {
        const c = row.candidate;
        const resolvedUrl = (c.url || (c.doi ? `https://doi.org/${c.doi}` : '')).trim();
        const itemId = crypto.randomUUID();

        const baseItem: LibraryItem = {
          id: itemId,
          title: c.title.trim(),
          type: collectionType,
          category: row.resolvedCategory,
          topic: cleanTopic,
          subTopic: '',
          authors: c.authors || [],
          publisher: (c.publisher || c.journalName || '').trim(),
          year: (c.year || '').trim(),
          fullDate: '',
          pubInfo: {
            journal: (c.journalName || '').trim(),
            vol: (c.volume || '').trim(),
            issue: (c.issue || '').trim(),
            pages: (c.pages || '').trim(),
          },
          identifiers: {
            doi: (c.doi || '').trim(),
            issn: (c.issn || '').trim(),
            isbn: (c.isbn || '').trim(),
            pmid: (c.pmid || '').trim(),
            arxiv: (c.arxivId || '').trim(),
            bibcode: '',
          },
          journalName: (c.journalName || '').trim(),
          volume: (c.volume || '').trim(),
          issue: (c.issue || '').trim(),
          pages: (c.pages || '').trim(),
          doi: (c.doi || '').trim(),
          issn: (c.issn || '').trim(),
          isbn: (c.isbn || '').trim(),
          pmid: (c.pmid || '').trim(),
          arxivId: (c.arxivId || '').trim(),
          bibcode: '',
          source: resolvedUrl ? SourceType.LINK : SourceType.NOTE,
          format: FileFormat.URL,
          url: resolvedUrl,
          fileId: '',
          extractedJsonId: '',
          insightJsonId: '',
          explanationJsonId: '',
          mindmapJsonId: '',
          storageNodeUrl: '',
          tags: {
            keywords: Array.isArray(c.keywords) ? c.keywords : [],
            labels: parsedLabels,
          },
          abstract: (c.abstract || '').trim(),
          mainInfo: '',
          summary: '',
          strength: '',
          weakness: '',
          researchMethodology: '',
          unfamiliarTerminology: '',
          quickTipsForYou: '',
          supportingReferences: {
            references: [],
          },
          isFavorite: false,
          isBookmarked: false,
          isFirstOpen: false,
          createdAt: now,
          updatedAt: now,
        };

        try {
          const cited = generateDeterministicCitations(baseItem, 'Harvard', 'English');
          baseItem.inTextHarvard = cited.narrative || cited.parenthetical || '';
          baseItem.bibHarvard = cited.bibliography || '';
        } catch {
          // Leave citation strings empty if CSL metadata is minimal
        }

        return baseItem;
      });

      const { successCount, failedCount, savedItems } = await batchUpsertLibraryItemsToSupabase(
        itemsToPersist,
        25
      );

      if (savedItems.length > 0) {
        if (targetFolderId) {
          await addItemsToFolder(
            targetFolderId,
            savedItems.map((it) => it.id)
          ).catch(() => false);
        }

        if (typeof window !== 'undefined') {
          window.dispatchEvent(
            new CustomEvent('xeenaps-library-batch-updated', { detail: savedItems })
          );
        }

        onImported(savedItems);
        showXeenapsToast(
          failedCount > 0 ? 'warning' : 'success',
          failedCount > 0
            ? `Imported ${successCount} items (${failedCount} failed).`
            : `Successfully imported ${successCount} items to Library.`
        );
        resetModalState();
        onClose();
      } else {
        showXeenapsToast('error', 'Failed to import citations into Library database.');
      }
    } catch {
      showXeenapsToast('error', 'Unexpected error while importing citations.');
    } finally {
      setIsImporting(false);
    }
  };

  if (!isOpen || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 xeenaps-modal-overlay bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4 md:p-6"
      onClick={handleCloseModal}
    >
      <div
        data-tour="library-import-modal"
        className="bg-white rounded-2xl w-full max-w-5xl max-h-full shadow-xl border border-slate-200 flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="library-batch-import-title"
      >
        {/* Header */}
        <div className="px-5 md:px-6 py-4 border-b border-slate-200 flex items-center justify-between shrink-0 bg-white">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-sky-50 border border-sky-100 text-primary flex items-center justify-center shrink-0">
              <DocumentTextIcon className="w-5 h-5" />
            </div>
            <div>
              <h3
                id="library-batch-import-title"
                className="text-base md:text-lg font-bold text-primary tracking-tight"
              >
                Import Citations to Library
              </h3>
              <p className="text-xs text-slate-500">
                Batch import BibTeX (.bib) or RIS (.ris) metadata directly into your Library without AI credits
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleCloseModal}
            disabled={isImporting}
            className="p-1.5 rounded-full text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer disabled:opacity-50"
            aria-label="Close"
          >
            <XMarkIcon className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-5 md:p-6 space-y-5 bg-slate-50/40">
          {/* Upload Dropzone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={async (e) => {
              e.preventDefault();
              setIsDragging(false);
              const dropped = e.dataTransfer.files?.[0];
              if (dropped) await processFile(dropped);
            }}
            className={`p-5 rounded-2xl border-2 border-dashed transition-colors flex flex-col sm:flex-row items-center justify-between gap-4 ${
              isDragging
                ? 'border-primary bg-sky-50/70'
                : 'border-slate-300 bg-white'
            }`}
          >
            <div className="space-y-1 text-center sm:text-left">
              <p className="text-sm font-bold text-primary">
                {fileName ? `Loaded: ${fileName}` : 'Upload BibTeX or RIS Citation File'}
              </p>
              <p className="text-xs text-slate-500">
                {SUPPORTED_EXT_MESSAGE}. Items will be stored as metadata-only records until full text is attached.
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <input
                ref={fileInputRef}
                type="file"
                accept=".bib,.bibtex,.ris"
                onChange={handleFileInputChange}
                className="hidden"
              />
              <button
                type="button"
                disabled={isImporting}
                onClick={() => fileInputRef.current?.click()}
                className="px-4 py-2.5 bg-primary hover:bg-primary-dark text-white rounded-xl text-xs font-bold shadow-sm transition-colors inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <ArrowUpTrayIcon className="w-4 h-4 shrink-0" />
                <span>{fileName ? 'Upload Another File' : 'Upload .bib / .ris File'}</span>
              </button>
            </div>
          </div>

          {/* Bulk Defaults & Preview */}
          {evaluatedRows.length > 0 && (
            <>
              <div className="p-4 bg-white rounded-2xl border border-slate-200 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                  <FormDropdown
                    label="Collection Type"
                    variant="compact"
                    value={collectionType}
                    onChange={(val) => setCollectionType(val as LibraryType)}
                    options={collectionTypeOptions}
                    allowCustom={false}
                    disabled={isImporting}
                    placeholder="Select type..."
                  />

                  <FormDropdown
                    label="Category Mapping"
                    variant="compact"
                    value={categoryOverride}
                    onChange={(val) => setCategoryOverride(val)}
                    options={categoryOptions}
                    allowCustom={false}
                    disabled={isImporting}
                    placeholder="Select category..."
                  />

                  <FormDropdown
                    label="Target Folder (Optional)"
                    variant="compact"
                    value={targetFolderId}
                    onChange={(val) => setTargetFolderId(val)}
                    options={folderOptions}
                    allowCustom={false}
                    disabled={isImporting}
                    placeholder="No Folder"
                  />

                  <div className="space-y-1.5 min-w-0">
                    <label className="block font-semibold text-primary text-xs">
                      Topic Override (Optional)
                    </label>
                    <input
                      type="text"
                      value={defaultTopic}
                      onChange={(e) => setDefaultTopic(e.target.value)}
                      disabled={isImporting}
                      placeholder="Leave empty for blank"
                      className="w-full min-h-11 sm:min-h-10 px-3.5 py-2 bg-slate-50/80 border border-slate-200 rounded-xl text-sm font-normal text-slate-800 placeholder:text-slate-400 placeholder:font-normal outline-none focus:bg-white focus:border-primary focus:ring-2 focus:ring-primary/10 transition-all disabled:opacity-50"
                    />
                  </div>

                  <div className="space-y-1.5 min-w-0">
                    <label className="block font-semibold text-primary text-xs">
                      Labels (Optional)
                    </label>
                    <input
                      type="text"
                      value={defaultLabelsInput}
                      onChange={(e) => setDefaultLabelsInput(e.target.value)}
                      disabled={isImporting}
                      placeholder="Comma-separated"
                      className="w-full min-h-11 sm:min-h-10 px-3.5 py-2 bg-slate-50/80 border border-slate-200 rounded-xl text-sm font-normal text-slate-800 placeholder:text-slate-400 placeholder:font-normal outline-none focus:bg-white focus:border-primary focus:ring-2 focus:ring-primary/10 transition-all disabled:opacity-50"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 text-xs font-semibold">
                      Total: {stats.total}
                    </span>
                    <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-semibold">
                      Ready: {stats.readyCount}
                    </span>
                    {stats.dbDuplicateCount > 0 && (
                      <span className="px-2.5 py-1 rounded-full bg-amber-50 text-amber-700 border border-amber-200 text-xs font-semibold">
                        In Library: {stats.dbDuplicateCount}
                      </span>
                    )}
                    {stats.fileDuplicateCount > 0 && (
                      <span className="px-2.5 py-1 rounded-full bg-rose-50 text-rose-700 border border-rose-200 text-xs font-semibold">
                        Duplicate in File: {stats.fileDuplicateCount}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleSelectReadyOnly}
                      disabled={isImporting}
                      className="px-3 py-1.5 rounded-xl bg-white border border-slate-300 hover:border-primary text-primary text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
                    >
                      Select Ready Only
                    </button>
                    <button
                      type="button"
                      onClick={handleToggleAll}
                      disabled={isImporting}
                      className="px-3 py-1.5 rounded-xl bg-white border border-slate-300 hover:border-primary text-primary text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
                    >
                      {evaluatedRows.every((r) => r.selected) ? 'Deselect All' : 'Select All'}
                    </button>
                  </div>
                </div>
              </div>

              {/* Preview List */}
              <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden divide-y divide-slate-100">
                {evaluatedRows.map((row) => {
                  const { candidate, duplicateCheck, resolvedCategory, selected } = row;
                  const isDbDup = duplicateCheck.status === 'already_in_library';
                  const isFileDup = duplicateCheck.status === 'duplicate_in_file';
                  const hasDiffFormat = Boolean(duplicateCheck.differentFormatItem);

                  return (
                    <div
                      key={row.rowKey}
                      onClick={() => {
                        if (!isImporting) handleToggleRow(row.rowKey);
                      }}
                      className={`p-4 flex items-start gap-3.5 transition-colors cursor-pointer ${
                        selected ? 'bg-sky-50/40 hover:bg-sky-50/70' : 'bg-white hover:bg-slate-50/70'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (!isImporting) handleToggleRow(row.rowKey);
                        }}
                        aria-label={`Select ${candidate.title}`}
                        className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 mt-0.5 transition-colors cursor-pointer ${
                          selected
                            ? 'bg-primary border-primary text-white'
                            : 'bg-white border-slate-300 text-transparent'
                        }`}
                      >
                        <CheckIcon className="w-3.5 h-3.5" />
                      </button>

                      <div className="flex-1 min-w-0 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-xs font-semibold">
                            {resolvedCategory}
                          </span>
                          {candidate.year && (
                            <span className="text-xs font-mono text-slate-500">
                              {candidate.year}
                            </span>
                          )}
                          {isDbDup && (
                            <span className="px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-800 text-xs font-semibold inline-flex items-center gap-1">
                              <ExclamationTriangleIcon className="w-3.5 h-3.5 shrink-0" />
                              <span>
                                Already in Library ({duplicateCheck.reasons.join(', ')})
                              </span>
                            </span>
                          )}
                          {isFileDup && (
                            <span className="px-2 py-0.5 rounded-md bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold inline-flex items-center gap-1">
                              <ExclamationTriangleIcon className="w-3.5 h-3.5 shrink-0" />
                              <span>
                                Duplicate in File ({duplicateCheck.reasons.join(', ')})
                              </span>
                            </span>
                          )}
                          {!isDbDup && !isFileDup && hasDiffFormat && (
                            <span className="px-2 py-0.5 rounded-md bg-sky-50 border border-sky-200 text-sky-700 text-xs font-semibold inline-flex items-center gap-1">
                              <InformationCircleIcon className="w-3.5 h-3.5 shrink-0" />
                              <span>
                                {duplicateCheck.differentFormatItem?.format || 'File'} Version Exists
                              </span>
                            </span>
                          )}
                        </div>

                        <h4 className="text-sm font-bold text-primary leading-snug break-words">
                          {candidate.title}
                        </h4>

                        <p className="text-xs text-slate-600 truncate">
                          {candidate.authors.length > 0
                            ? candidate.authors.join(', ')
                            : 'Unknown Authors'}
                        </p>

                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                          {(candidate.journalName || candidate.publisher) && (
                            <span className="italic truncate max-w-md">
                              {candidate.journalName || candidate.publisher}
                            </span>
                          )}
                          {candidate.doi && <span className="font-mono">DOI: {candidate.doi}</span>}
                          {candidate.keywords.length > 0 && (
                            <span>{candidate.keywords.length} keywords</span>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 md:px-6 py-4 bg-white border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-3 shrink-0">
          <p className="text-xs font-semibold text-slate-600">
            {evaluatedRows.length > 0
              ? `${stats.selectedCount} of ${stats.total} entries selected for Library import`
              : 'Upload a .bib or .ris file to preview and import entries'}
          </p>

          <div className="flex items-center gap-2.5 w-full sm:w-auto justify-end">
            <button
              type="button"
              onClick={handleCloseModal}
              disabled={isImporting}
              className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleImportSubmit}
              disabled={isImporting || stats.selectedCount === 0}
              className="px-5 py-2.5 bg-primary hover:bg-primary-dark text-white rounded-xl text-xs font-bold shadow-sm transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isImporting ? (
                <>
                  <ArrowPathIcon className="w-4 h-4 animate-spin shrink-0" />
                  <span>Importing...</span>
                </>
              ) : (
                <span>Import Selected ({stats.selectedCount})</span>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};

export default LibraryCitationImportModal;
