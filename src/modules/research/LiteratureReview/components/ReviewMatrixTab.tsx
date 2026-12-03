import React, { useMemo, useRef, useState } from 'react';
import {
  Sparkles,
  RotateCcw,
  Lock,
  ShieldCheck,
  Search,
  Edit3,
  Paperclip,
  Loader2,
} from 'lucide-react';
import {
  LibraryItem,
  LibraryStudyCard,
  ReviewProject,
  ReviewScreeningItem,
} from '@logic/types';
import { runPacedStudyCardQueue } from '@logic/services/ReviewService';
import { showXeenapsToast } from '@logic/utils/toastUtils';
import { CompactDropdown, FormInput } from '@ui/components/common/FormComponents';
import { StandardButton } from '@ui/components/common/ButtonComponents';
import { FullscreenGameLoader } from '@ui/components/common/loaders';
import { useGameLoaderState } from '@logic/hooks/useGameLoaderState';
import ReviewStudyCardModal from './ReviewStudyCardModal';

interface ReviewMatrixTabProps {
  project: ReviewProject;
  includedItems: ReviewScreeningItem[];
  libraryMap: Map<string, LibraryItem>;
  cardByItemId: Map<string, LibraryStudyCard>;
  isDemoMode?: boolean;
  onCardUpdated: (card: LibraryStudyCard) => void;
  onOpenAttachPdf: (item: ReviewScreeningItem) => void;
}

const MATRIX_PAGE_SIZE = 25;

export const ReviewMatrixTab: React.FC<ReviewMatrixTabProps> = ({
  project,
  includedItems,
  libraryMap,
  cardByItemId,
  isDemoMode = false,
  onCardUpdated,
  onOpenAttachPdf,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [page, setPage] = useState(1);

  const [isBatchExtracting, setIsBatchExtracting] = useState(false);
  const [extractingItemId, setExtractingItemId] = useState<string | null>(null);
  const [queueErrors, setQueueErrors] = useState<string[]>([]);
  const abortControllerRef = useRef<AbortController | null>(null);

  const [editingItem, setEditingItem] = useState<ReviewScreeningItem | null>(null);
  const gameLoader = useGameLoaderState('flappy');

  const stats = useMemo(() => {
    let ready = 0;
    let pending = 0;
    let failed = 0;
    let locked = 0;
    let abstractOnly = 0;

    for (const item of includedItems) {
      if (item.pdfEligibility === 'abstract_only') abstractOnly++;
      const c = cardByItemId.get(item.id);
      if (!c) {
        pending++;
      } else {
        if (c.manualLocked) locked++;
        if (c.extractionStatus === 'done') ready++;
        else if (c.extractionStatus === 'failed') failed++;
        else pending++;
      }
    }
    return { ready, pending, failed, locked, abstractOnly };
  }, [includedItems, cardByItemId]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return includedItems.filter((item) => {
      const c = cardByItemId.get(item.id);
      if (statusFilter === 'Ready' && c?.extractionStatus !== 'done') return false;
      if (statusFilter === 'Pending' && c && c.extractionStatus === 'done') return false;
      if (statusFilter === 'Failed' && c?.extractionStatus !== 'failed') return false;
      if (statusFilter === 'Locked' && !c?.manualLocked) return false;
      if (!q) return true;
      const hay = `${item.title} ${(item.authors || []).join(' ')} ${c?.studyDesign || ''} ${c?.methodology || ''} ${c?.contextCountry || ''} ${(c?.keyFindings || []).join(' ')}`.toLowerCase();
      return hay.includes(q);
    });
  }, [includedItems, cardByItemId, searchQuery, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredItems.length / MATRIX_PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedItems = useMemo(() => {
    const start = (safePage - 1) * MATRIX_PAGE_SIZE;
    return filteredItems.slice(start, start + MATRIX_PAGE_SIZE);
  }, [filteredItems, safePage]);

  const handleStartBatchQueue = async () => {
    if (isDemoMode) {
      showXeenapsToast('info', 'Demo preview: AI extraction runs live in your own review projects.');
      return;
    }

    const targetItems = includedItems.filter((item) => {
      const c = cardByItemId.get(item.id);
      if (!c) return true;
      if (c.manualLocked) return false;
      return c.extractionStatus !== 'done';
    });

    if (targetItems.length === 0) {
      showXeenapsToast('info', 'No pending items require extraction.');
      return;
    }

    const controller = new AbortController();
    abortControllerRef.current = controller;
    setIsBatchExtracting(true);
    setQueueErrors([]);
    gameLoader.startLoader(`Preparing ${targetItems.length} study item(s)...`);

    let succeededCount = 0;
    try {
      const res = await runPacedStudyCardQueue({
        project,
        targetItems,
        libraryMap,
        existingCardByItemId: cardByItemId,
        forceOverwriteLocked: false,
        delayMs: 3500,
        persistToDb: false,
        signal: controller.signal,
        onItemProgress: (p) => {
          gameLoader.updateStatus(`${p.completed} / ${p.total}: ${p.currentTitle}`);
          if (p.card) {
            onCardUpdated(p.card);
          }
          if (p.errorMessage) {
            setQueueErrors((prev) => [...prev, `${p.currentTitle}: ${p.errorMessage}`]);
          }
        },
      });
      succeededCount = res.succeeded;

      if (res.cancelled) {
        gameLoader.cancelLoader();
        showXeenapsToast(
          'info',
          `Extraction paused. ${res.succeeded} card(s) staged locally—click Save Changes to persist.`
        );
      } else {
        gameLoader.markComplete();
        showXeenapsToast(
          res.failed > 0 ? 'warning' : 'success',
          `Extracted ${res.succeeded} card(s)${res.failed > 0 ? `, ${res.failed} failed` : ''}. Click Save Changes to persist.`
        );
      }
    } finally {
      setIsBatchExtracting(false);
      abortControllerRef.current = null;
      if (succeededCount === 0 && controller.signal.aborted) {
        gameLoader.cancelLoader();
      }
    }
  };

  const handleCancelBatchQueue = () => {
    abortControllerRef.current?.abort();
    gameLoader.cancelLoader();
  };

  const handleSingleExtract = async (item: ReviewScreeningItem) => {
    if (isDemoMode) {
      showXeenapsToast('info', 'Demo preview: Single-item extraction runs live on real projects.');
      return;
    }
    const c = cardByItemId.get(item.id);
    if (c?.manualLocked) {
      showXeenapsToast(
        'warning',
        'This Study Card is manually locked. Open Inspect & Edit to modify it.'
      );
      return;
    }

    const singleMap = new Map(cardByItemId);
    if (c) {
      singleMap.set(item.id, { ...c, extractionStatus: 'pending' });
    }

    setExtractingItemId(item.id);
    const controller = new AbortController();
    abortControllerRef.current = controller;
    try {
      const res = await runPacedStudyCardQueue({
        project,
        targetItems: [item],
        libraryMap,
        existingCardByItemId: singleMap,
        forceOverwriteLocked: false,
        delayMs: 0,
        persistToDb: false,
        signal: controller.signal,
        onItemProgress: (p) => {
          if (p.card) onCardUpdated(p.card);
        },
      });
      if (res.failed > 0) {
        showXeenapsToast('error', `Extraction failed for "${item.title}".`);
      } else if (res.succeeded > 0) {
        showXeenapsToast('success', 'Study Card extracted locally. Click Save Changes to persist.');
      }
    } finally {
      setExtractingItemId(null);
      abortControllerRef.current = null;
    }
  };

  const anyBusy = isBatchExtracting || Boolean(extractingItemId);

  return (
    <div className="space-y-4">
      <FullscreenGameLoader
        isOpen={gameLoader.isLoaderOpen}
        mode="literature-review"
        isProcessComplete={gameLoader.isProcessComplete}
        statusMessage={gameLoader.statusMessage}
        initialGame={gameLoader.preferredGame}
        onGameChange={gameLoader.setPreferredGame}
        onClose={gameLoader.closeLoader}
        onCancel={handleCancelBatchQueue}
        completeTitle="Study Card Extraction Complete!"
        completeMessage="All queued study cards have been staged into your workspace. Close this overlay and click Save Changes whenever ready."
      />

      {/* Study Card Readiness & Batch Extraction Header (No AI Provider Picker) */}
      <div
        data-tour="review-matrix-header"
        className="p-4 md:p-5 rounded-2xl bg-white border border-slate-200 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <h3 className="text-base font-bold text-primary">
              Structured Study Cards &amp; Characteristics Matrix
            </h3>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-normal text-slate-600">
              <span>
                Included:{' '}
                <span className="font-mono font-normal tabular-nums text-primary">
                  {includedItems.length}
                </span>
              </span>
              <span>
                Extracted Ready:{' '}
                <span className="font-mono font-normal tabular-nums text-emerald-700">
                  {stats.ready}
                </span>
              </span>
              <span>
                Pending:{' '}
                <span className="font-mono font-normal tabular-nums text-amber-700">
                  {stats.pending}
                </span>
              </span>
              <span>
                Failed:{' '}
                <span className="font-mono font-normal tabular-nums text-rose-600">
                  {stats.failed}
                </span>
              </span>
              <span>
                Manual Locked:{' '}
                <span className="font-mono font-normal tabular-nums text-primary">
                  {stats.locked}
                </span>
              </span>
              <span>
                Abstract-Only:{' '}
                <span className="font-mono font-normal tabular-nums text-slate-700">
                  {stats.abstractOnly}
                </span>
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <StandardButton
              variant="primary"
              size="md"
              disabled={anyBusy || stats.pending + stats.failed === 0}
              onClick={() => void handleStartBatchQueue()}
              icon={<Sparkles className="w-4 h-4 shrink-0" />}
            >
              {stats.ready > 0 && stats.pending + stats.failed > 0
                ? `Resume Extraction (${stats.pending + stats.failed})`
                : `Extract Study Cards (${stats.pending + stats.failed})`}
            </StandardButton>
          </div>
        </div>

        {queueErrors.length > 0 && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 space-y-1">
            <div className="font-semibold">Some items failed during extraction:</div>
            {queueErrors.slice(0, 3).map((err, i) => (
              <div key={i} className="truncate">
                - {err}
              </div>
            ))}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-8 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <FormInput
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setPage(1);
              }}
              placeholder="Search matrix by title, design, methodology, sample, findings..."
              className="pl-10"
            />
          </div>
          <div className="md:col-span-4">
            <CompactDropdown
              value={statusFilter}
              onChange={(v) => {
                setStatusFilter(String(v || 'All'));
                setPage(1);
              }}
              options={[
                { value: 'All', label: 'Show: All Included' },
                { value: 'Ready', label: 'Show: Extracted Ready' },
                { value: 'Pending', label: 'Show: Pending Extraction' },
                { value: 'Failed', label: 'Show: Failed' },
                { value: 'Locked', label: 'Show: Manual Locked' },
              ]}
              allowCustom={false}
              isMulti={false}
              placeholder="Filter matrix"
            />
          </div>
        </div>
      </div>

      {/* Study Characteristics Matrix Table */}
      {includedItems.length === 0 ? (
        <div className="p-10 rounded-2xl bg-white border border-slate-200 text-center space-y-2">
          <p className="text-base font-bold text-primary">No Included Studies Yet</p>
          <p className="text-sm text-slate-500">
            Mark records as Include inside the Screening &amp; PRISMA tab first before extracting Study Cards.
          </p>
        </div>
      ) : (
        <div
          data-tour="review-matrix-table"
          className="rounded-2xl bg-white border border-slate-200 overflow-hidden shadow-sm"
        >
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-primary">
                  <th className="px-4 py-3">Study &amp; Source</th>
                  <th className="px-4 py-3">Coverage</th>
                  <th className="px-4 py-3">Design &amp; Sample</th>
                  <th className="px-4 py-3">Key Findings</th>
                  <th className="px-4 py-3">Evidence</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {pagedItems.map((item) => {
                  const card = cardByItemId.get(item.id);
                  const verifiedCount = (card?.evidenceQuotes || []).filter(
                    (q) => q.verified
                  ).length;
                  const totalQuotes = (card?.evidenceQuotes || []).length;
                  const isThisRowExtracting = extractingItemId === item.id;

                  return (
                    <tr key={item.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="px-4 py-3.5 align-top max-w-xs">
                        <div className="text-sm font-bold text-primary line-clamp-2">
                          {item.title}
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5 truncate">
                          {(item.authors || []).slice(0, 2).join(', ') || 'Unknown'} ·{' '}
                          <span className="font-mono font-normal tabular-nums">
                            {item.year || 'n.d.'}
                          </span>
                        </div>
                      </td>

                      <td className="px-4 py-3.5 align-top whitespace-nowrap">
                        <div className="space-y-1.5">
                          {item.pdfEligibility === 'upload_pdf' ||
                          item.pdfEligibility === 'gdrive_pdf' ? (
                            <span className="inline-block px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 font-medium">
                              Full-Text PDF
                            </span>
                          ) : (
                            <div className="space-y-1.5">
                              <span className="inline-block px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200 font-medium">
                                Abstract-Only
                              </span>
                              <div>
                                <button
                                  type="button"
                                  onClick={() => onOpenAttachPdf(item)}
                                  className="min-h-10 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-primary hover:bg-slate-50 text-xs font-semibold cursor-pointer"
                                >
                                  <Paperclip className="w-3.5 h-3.5 shrink-0" />
                                  <span>Attach PDF</span>
                                </button>
                              </div>
                            </div>
                          )}
                          {card?.manualLocked && (
                            <div>
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-sky-50 text-primary border border-sky-200 font-medium">
                                <Lock className="w-3 h-3 shrink-0" />
                                <span>Locked</span>
                              </span>
                            </div>
                          )}
                        </div>
                      </td>

                      <td className="px-4 py-3.5 align-top max-w-xs text-slate-700">
                        {card?.extractionStatus === 'done' ? (
                          <div className="space-y-1">
                            <div>
                              <span className="font-semibold text-primary">Design:</span>{' '}
                              {card.studyDesign || 'Not reported'}
                            </div>
                            <div>
                              <span className="font-semibold text-primary">Sample:</span>{' '}
                              {card.sampleScope || 'Not reported'}
                            </div>
                            {card.contextCountry && (
                              <div className="text-slate-500">
                                Context: {card.contextCountry}
                              </div>
                            )}
                          </div>
                        ) : card?.extractionStatus === 'failed' ? (
                          <span className="text-rose-600 font-medium">
                            Failed: {card.extractionError || 'Retry extraction'}
                          </span>
                        ) : (
                          <span className="text-slate-400 italic">Pending extraction</span>
                        )}
                      </td>

                      <td className="px-4 py-3.5 align-top max-w-sm text-slate-700">
                        {card?.keyFindings && card.keyFindings.length > 0 ? (
                          <ul className="space-y-1 list-disc pl-4">
                            {card.keyFindings.slice(0, 2).map((f, idx) => (
                              <li key={idx} className="line-clamp-2">
                                {f}
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <span className="text-slate-400">-</span>
                        )}
                      </td>

                      <td className="px-4 py-3.5 align-top whitespace-nowrap">
                        {totalQuotes > 0 ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 font-medium tabular-nums">
                            <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                            <span>
                              {verifiedCount}/{totalQuotes} Verified
                            </span>
                          </span>
                        ) : (
                          <span className="text-slate-400">No quotes</span>
                        )}
                      </td>

                      <td className="px-4 py-3.5 align-top text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <StandardButton
                            variant="primary"
                            size="compact"
                            onClick={() => setEditingItem(item)}
                            icon={<Edit3 className="w-4 h-4 shrink-0" />}
                          >
                            Inspect &amp; Edit
                          </StandardButton>
                          {!card?.manualLocked && (
                            <StandardButton
                              variant="secondary"
                              size="compact"
                              disabled={anyBusy}
                              onClick={() => void handleSingleExtract(item)}
                              icon={
                                isThisRowExtracting ? (
                                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                                ) : (
                                  <RotateCcw className="w-4 h-4 shrink-0" />
                                )
                              }
                            >
                              {isThisRowExtracting ? 'Extracting...' : 'Extract'}
                            </StandardButton>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {totalPages > 1 && (
            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-normal tabular-nums text-slate-500">
                Page {safePage} of {totalPages} ({filteredItems.length} studies)
              </span>
              <div className="flex items-center gap-2">
                <StandardButton
                  variant="outline"
                  size="compact"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  Prev
                </StandardButton>
                <StandardButton
                  variant="outline"
                  size="compact"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                >
                  Next
                </StandardButton>
              </div>
            </div>
          )}
        </div>
      )}

      <ReviewStudyCardModal
        isOpen={Boolean(editingItem)}
        reviewItem={editingItem}
        card={editingItem ? cardByItemId.get(editingItem.id) || null : null}
        onClose={() => setEditingItem(null)}
        onSaved={(updated) => onCardUpdated(updated)}
      />
    </div>
  );
};

export default ReviewMatrixTab;
