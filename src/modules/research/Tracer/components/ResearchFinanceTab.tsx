import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowPathIcon } from '@heroicons/react/24/outline';
import {
  ResearchVaultItem,
  TracerFinanceAttachment,
  TracerFinanceItem,
} from '@logic/types';
import {
  createSafeResearchId,
  deleteProjectFinanceItem,
  deleteResearchStorageFile,
  saveProjectFinanceItem,
} from '@logic/services/TracerService';
import { showXeenapsDeleteConfirm, showXeenapsToast } from '@logic/utils';
import {
  CompactDropdown,
  FormDropdown,
  FormField,
} from '@ui/components/common/FormComponents';
import { SmartSearchBox } from '@ui/components/common/SearchComponents';
import {
  computeMultiCurrencyLedger,
  FINANCE_CATEGORY_OPTIONS,
  FINANCE_CURRENCY_OPTIONS,
  formatCurrencyAmount,
  formatGroupedDecimalInput,
  formatNumericForInput,
  formatShortDisplayDate,
  getLocalDateIso,
  parseGroupedDecimalInput,
} from '../utils/researchHelpers';
import {
  commitStagedVaultUploads,
  revokeStagedVaultItems,
  rollbackUploadedVaultFiles,
} from '../utils/researchVaultStaging';
import {
  exportFinanceToPdf,
  exportFinanceToXls,
} from '../utils/researchFinanceExport';
import { ResearchDocumentationFolder } from './ResearchDocumentationFolder';

interface ResearchFinanceTabProps {
  projectId: string;
  projectLabel?: string;
  items: TracerFinanceItem[];
  isLoading: boolean;
  onItemsChange: (nextItems: TracerFinanceItem[]) => void;
  isDemoMode?: boolean;
}

type TxTypeFilter = 'all' | 'credit' | 'debit';
type EntryKind = 'credit' | 'debit';

export const ResearchFinanceTab: React.FC<ResearchFinanceTabProps> = ({
  projectId,
  projectLabel = 'research',
  items,
  isLoading,
  onItemsChange,
  isDemoMode = false,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCurrency, setSelectedCurrency] = useState('All');
  const [typeFilter, setTypeFilter] = useState<TxTypeFilter>('all');
  const [dateRange, setDateRange] = useState({ start: '', end: '' });

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<TracerFinanceItem | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [saveStatusText, setSaveStatusText] = useState('Saving...');

  const [draftDate, setDraftDate] = useState('');
  const [draftEntryKind, setDraftEntryKind] = useState<EntryKind>('debit');
  const [draftLedgerCurrency, setDraftLedgerCurrency] = useState('IDR');
  const [draftTxCurrency, setDraftTxCurrency] = useState('IDR');
  const [draftAmount, setDraftAmount] = useState('');
  const [draftCategory, setDraftCategory] = useState('Other');
  const [draftDescription, setDraftDescription] = useState('');
  const [draftExchangeRate, setDraftExchangeRate] = useState('');
  const [draftAttachments, setDraftAttachments] = useState<ResearchVaultItem[]>([]);

  const draftAttachmentsRef = useRef<ResearchVaultItem[]>([]);
  draftAttachmentsRef.current = draftAttachments;
  const removedSavedS3FilesRef = useRef<ResearchVaultItem[]>([]);

  const { ledgerRows, currencySummaries } = useMemo(
    () => computeMultiCurrencyLedger(items),
    [items]
  );

  const activeCurrencies = useMemo(
    () => currencySummaries.map((c) => c.currency),
    [currencySummaries]
  );

  const normalizedLedgerCurrency =
    (draftLedgerCurrency || 'IDR').trim().toUpperCase() || 'IDR';
  const normalizedTxCurrency =
    (draftTxCurrency || normalizedLedgerCurrency).trim().toUpperCase() ||
    normalizedLedgerCurrency;
  const isCrossCurrency = normalizedTxCurrency !== normalizedLedgerCurrency;

  const parsedTxAmount = useMemo(
    () => parseGroupedDecimalInput(draftAmount),
    [draftAmount]
  );
  const parsedRate = useMemo(
    () => parseGroupedDecimalInput(draftExchangeRate),
    [draftExchangeRate]
  );

  const convertedLedgerAmount = useMemo(() => {
    if (!parsedTxAmount || parsedTxAmount <= 0) return null;
    if (!isCrossCurrency) return Math.round(parsedTxAmount * 100) / 100;
    if (!parsedRate || parsedRate <= 0) return null;
    return Math.round(parsedTxAmount * parsedRate * 100) / 100;
  }, [parsedTxAmount, parsedRate, isCrossCurrency]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return [...ledgerRows]
      .reverse()
      .filter((row) => {
        if (selectedCurrency !== 'All' && row.normalizedCurrency !== selectedCurrency) {
          return false;
        }
        if (typeFilter === 'credit' && Number(row.credit) <= 0) return false;
        if (typeFilter === 'debit' && Number(row.debit) <= 0) return false;

        const rowDate = (row.date || row.createdAt).slice(0, 10);
        if (dateRange.start && rowDate < dateRange.start) return false;
        if (dateRange.end && rowDate > dateRange.end) return false;

        if (q) {
          const hay = `${row.description || ''} ${row.category || ''} ${row.normalizedCurrency} ${row.reportingCurrency || ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });
  }, [ledgerRows, selectedCurrency, typeFilter, dateRange, searchQuery]);

  const discardStagedPreviews = useCallback(() => {
    revokeStagedVaultItems(draftAttachmentsRef.current);
    removedSavedS3FilesRef.current = [];
  }, []);

  const handleCloseModal = useCallback(() => {
    if (isSaving) return;
    discardStagedPreviews();
    setIsModalOpen(false);
  }, [isSaving, discardStagedPreviews]);

  useEffect(() => {
    return () => {
      discardStagedPreviews();
    };
  }, [discardStagedPreviews]);

  useEffect(() => {
    if (!isModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleCloseModal();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isModalOpen, handleCloseModal]);

  const handleRemovedS3File = (removedItem: ResearchVaultItem) => {
    if (removedItem.fileId) {
      removedSavedS3FilesRef.current.push(removedItem);
    }
  };

  const openCreateModal = () => {
    discardStagedPreviews();
    const defaultLedger =
      selectedCurrency !== 'All' ? selectedCurrency : activeCurrencies[0] || 'IDR';
    setEditingItem(null);
    setDraftDate(getLocalDateIso(new Date()));
    setDraftEntryKind('debit');
    setDraftLedgerCurrency(defaultLedger);
    setDraftTxCurrency(defaultLedger);
    setDraftAmount('');
    setDraftCategory('Other');
    setDraftDescription('');
    setDraftExchangeRate('');
    setDraftAttachments([]);
    setIsModalOpen(true);
  };

  const openEditModal = (item: TracerFinanceItem) => {
    discardStagedPreviews();
    const isCredit = Number(item.credit || 0) > 0;
    const ledgerCurr = (item.currency || 'IDR').toUpperCase();
    const storedLedgerAmt = Number(isCredit ? item.credit : item.debit) || 0;
    const txCurr =
      item.reportingCurrency && item.reportingCurrency.trim()
        ? item.reportingCurrency.trim().toUpperCase()
        : ledgerCurr;
    const rate =
      item.exchangeRate !== null &&
      item.exchangeRate !== undefined &&
      Number(item.exchangeRate) > 0
        ? Number(item.exchangeRate)
        : null;
    const hasFx = txCurr !== ledgerCurr && rate !== null;

    setEditingItem(item);
    setDraftDate((item.date || item.createdAt).slice(0, 10));
    setDraftEntryKind(isCredit ? 'credit' : 'debit');
    setDraftLedgerCurrency(ledgerCurr);
    setDraftTxCurrency(txCurr);

    if (hasFx && rate) {
      const reconstructedTxAmount = Number((storedLedgerAmt / rate).toFixed(4));
      setDraftAmount(formatNumericForInput(reconstructedTxAmount));
      setDraftExchangeRate(formatNumericForInput(rate));
    } else {
      setDraftAmount(formatNumericForInput(storedLedgerAmt));
      setDraftExchangeRate('');
    }

    setDraftCategory(item.category || 'Other');
    setDraftDescription(item.description || '');
    setDraftAttachments((item.attachments || []) as ResearchVaultItem[]);
    setIsModalOpen(true);
  };

  const handleSaveTransaction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;

    if (!parsedTxAmount || parsedTxAmount <= 0) {
      showXeenapsToast('warning', 'Please enter a valid positive transaction amount.');
      return;
    }
    if (isCrossCurrency && (!parsedRate || parsedRate <= 0)) {
      showXeenapsToast(
        'warning',
        `Enter the exchange rate (1 ${normalizedTxCurrency} = ... ${normalizedLedgerCurrency}) to convert this entry.`
      );
      return;
    }
    if (!draftDescription.trim()) {
      showXeenapsToast('warning', 'Please enter a transaction description.');
      return;
    }

    const finalLedgerAmount = convertedLedgerAmount ?? 0;
    if (!Number.isFinite(finalLedgerAmount) || finalLedgerAmount <= 0) {
      showXeenapsToast('warning', 'Converted ledger amount must be greater than zero.');
      return;
    }

    const nowIso = new Date().toISOString();
    const creditVal = draftEntryKind === 'credit' ? finalLedgerAmount : 0;
    const debitVal = draftEntryKind === 'debit' ? finalLedgerAmount : 0;

    if (isDemoMode) {
      const demoItem: TracerFinanceItem = {
        id: editingItem?.id || createSafeResearchId(),
        projectId,
        date: draftDate || getLocalDateIso(new Date()),
        currency: normalizedLedgerCurrency,
        category: draftCategory.trim() || 'Other',
        exchangeRate: isCrossCurrency ? parsedRate : null,
        reportingCurrency: isCrossCurrency ? normalizedTxCurrency : '',
        credit: creditVal,
        debit: debitVal,
        balance: 0,
        description: draftDescription.trim(),
        attachmentsJsonId: editingItem?.attachmentsJsonId || '',
        storageNodeUrl: editingItem?.storageNodeUrl || '',
        attachments: draftAttachments as TracerFinanceAttachment[],
        createdAt: editingItem?.createdAt || nowIso,
        updatedAt: nowIso,
      };
      onItemsChange(
        editingItem
          ? items.map((it) => (it.id === demoItem.id ? demoItem : it))
          : [...items, demoItem]
      );
      showXeenapsToast('success', 'Demo transaction updated (offline preview).');
      setIsModalOpen(false);
      return;
    }

    setIsSaving(true);
    setSaveStatusText('Preparing transaction...');
    let newlyUploadedFiles: ResearchVaultItem[] = [];

    try {
      const uploadRes = await commitStagedVaultUploads(
        draftAttachments,
        (status) => setSaveStatusText(status)
      );
      if (!uploadRes.ok) {
        return;
      }

      newlyUploadedFiles = uploadRes.newlyUploadedFiles;
      setSaveStatusText('Saving transaction...');

      const nextItem: TracerFinanceItem = {
        id: editingItem?.id || createSafeResearchId(),
        projectId,
        date: draftDate || getLocalDateIso(new Date()),
        currency: normalizedLedgerCurrency,
        category: draftCategory.trim() || 'Other',
        exchangeRate: isCrossCurrency ? parsedRate : null,
        reportingCurrency: isCrossCurrency ? normalizedTxCurrency : '',
        credit: creditVal,
        debit: debitVal,
        balance: 0,
        description: draftDescription.trim(),
        attachmentsJsonId: editingItem?.attachmentsJsonId || '',
        storageNodeUrl: editingItem?.storageNodeUrl || '',
        attachments: uploadRes.committedItems as TracerFinanceAttachment[],
        createdAt: editingItem?.createdAt || nowIso,
        updatedAt: nowIso,
      };

      const ok = await saveProjectFinanceItem(nextItem);
      if (!ok) {
        await rollbackUploadedVaultFiles(newlyUploadedFiles);
        showXeenapsToast('error', 'Failed to save transaction.');
        return;
      }

      if (removedSavedS3FilesRef.current.length > 0) {
        const deletions = removedSavedS3FilesRef.current
          .filter((removed) => Boolean(removed.fileId))
          .map((removed) =>
            deleteResearchStorageFile(
              removed.fileId,
              removed.nodeUrl,
              removed.sizeBytes,
              removed.nodeId
            )
          );
        if (deletions.length > 0) {
          await Promise.allSettled(deletions);
        }
      }
      removedSavedS3FilesRef.current = [];
      setDraftAttachments(uploadRes.committedItems);

      if (editingItem) {
        onItemsChange(items.map((it) => (it.id === nextItem.id ? nextItem : it)));
        showXeenapsToast('success', 'Transaction updated.');
      } else {
        onItemsChange([...items, nextItem]);
        showXeenapsToast('success', 'Transaction recorded.');
      }
      setIsModalOpen(false);
    } finally {
      setIsSaving(false);
      setSaveStatusText('Saving...');
    }
  };

  const handleDeleteTransaction = async (item: TracerFinanceItem) => {
    const confirmed = await showXeenapsDeleteConfirm(1);
    if (!confirmed) return;

    if (isDemoMode) {
      onItemsChange(items.filter((it) => it.id !== item.id));
      if (editingItem?.id === item.id) {
        discardStagedPreviews();
        setIsModalOpen(false);
      }
      showXeenapsToast('success', 'Demo transaction deleted.');
      return;
    }

    const ok = await deleteProjectFinanceItem(
      item.id,
      item.attachments as ResearchVaultItem[]
    );
    if (ok) {
      onItemsChange(items.filter((it) => it.id !== item.id));
      if (editingItem?.id === item.id) {
        discardStagedPreviews();
        setIsModalOpen(false);
      }
      showXeenapsToast('success', 'Transaction deleted.');
    } else {
      showXeenapsToast('error', 'Failed to delete transaction.');
    }
  };

  const handleExportXls = () => {
    if (filteredRows.length === 0) {
      showXeenapsToast('info', 'No transactions to export.');
      return;
    }
    try {
      exportFinanceToXls(projectLabel, currencySummaries, filteredRows);
      showXeenapsToast('success', 'Excel (.xls) ledger exported.');
    } catch {
      showXeenapsToast('error', 'Failed to export XLS ledger.');
    }
  };

  const handleExportPdf = async () => {
    if (filteredRows.length === 0) {
      showXeenapsToast('info', 'No transactions to export.');
      return;
    }
    if (isExportingPdf) return;
    setIsExportingPdf(true);
    try {
      await exportFinanceToPdf(projectLabel, currencySummaries, filteredRows);
      showXeenapsToast('success', 'PDF ledger report exported.');
    } catch {
      showXeenapsToast('error', 'Failed to generate PDF report.');
    } finally {
      setIsExportingPdf(false);
    }
  };

  const hasActiveFilters =
    Boolean(searchQuery) ||
    selectedCurrency !== 'All' ||
    typeFilter !== 'all' ||
    Boolean(dateRange.start) ||
    Boolean(dateRange.end);

  return (
    <div className="space-y-4">
      {/* Per-Currency Balance Summaries */}
      {currencySummaries.length > 0 && (
        <div
          data-tour="research-finance-summary"
          className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4"
        >
          {currencySummaries.map((summary) => {
            const isActiveFilter = selectedCurrency === summary.currency;
            return (
              <div
                key={summary.currency}
                onClick={() =>
                  setSelectedCurrency((prev) =>
                    prev === summary.currency ? 'All' : summary.currency
                  )
                }
                className={`bg-white border rounded-2xl p-4 sm:p-5 shadow-sm transition-colors cursor-pointer space-y-3 ${
                  isActiveFilter
                    ? 'border-primary ring-2 ring-primary/15'
                    : 'border-slate-200/90 hover:border-primary/40'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-base font-bold text-primary font-mono">
                    {summary.currency} Ledger
                  </span>
                  <span className="text-xs text-slate-500 font-medium tabular-nums">
                    {summary.transactionCount}{' '}
                    {summary.transactionCount === 1 ? 'entry' : 'entries'}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100">
                  <div className="min-w-0">
                    <p className="text-xs text-slate-500">Credit</p>
                    <p className="text-sm font-mono tabular-nums font-bold text-emerald-700 mt-0.5 truncate">
                      {formatCurrencyAmount(summary.totalCredit, summary.currency)}
                    </p>
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs text-slate-500">Debit</p>
                    <p className="text-sm font-mono tabular-nums font-bold text-rose-600 mt-0.5 truncate">
                      {formatCurrencyAmount(summary.totalDebit, summary.currency)}
                    </p>
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs text-slate-500">Balance</p>
                    <p
                      className={`text-sm font-mono tabular-nums font-bold mt-0.5 truncate ${
                        summary.netBalance < 0 ? 'text-rose-600' : 'text-primary'
                      }`}
                    >
                      {formatCurrencyAmount(summary.netBalance, summary.currency)}
                    </p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Filter & Actions Bar */}
      <div
        data-tour="research-finance-toolbar"
        className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-sm space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="w-full sm:flex-1 sm:min-w-0">
            <SmartSearchBox
              value={searchQuery}
              onChange={setSearchQuery}
              placeholder="Search transaction description, currency, or category..."
              className="max-w-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportXls}
              className="min-h-11 px-4 py-2 rounded-xl border border-slate-200 bg-white hover:border-primary text-primary text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              Export XLS
            </button>
            <button
              type="button"
              disabled={isExportingPdf}
              onClick={() => void handleExportPdf()}
              className="inline-flex items-center gap-2 min-h-11 px-4 py-2 rounded-xl border border-slate-200 bg-white hover:border-primary text-primary text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {isExportingPdf && <ArrowPathIcon className="w-4 h-4 animate-spin shrink-0" />}
              <span>{isExportingPdf ? 'Exporting PDF...' : 'Export PDF'}</span>
            </button>
            <button
              type="button"
              onClick={openCreateModal}
              className="min-h-11 px-4 py-2 rounded-xl bg-primary hover:bg-primary-dark text-white text-sm font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0 shadow-sm"
            >
              Add Transaction
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
          <div className="w-36">
            <CompactDropdown
              ariaLabel="Filter ledger currency"
              value={selectedCurrency}
              onChange={setSelectedCurrency}
              options={['All', ...activeCurrencies]}
              placeholder="Currency"
              allowCustom={false}
              menuAutoWidth
            />
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'credit', label: 'Credit' },
                { id: 'debit', label: 'Debit' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setTypeFilter(opt.id)}
                className={`min-h-9 px-3 py-1.5 rounded-lg text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  typeFilter === opt.id
                    ? 'bg-white text-primary shadow-sm'
                    : 'text-slate-600 hover:text-primary'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="date"
              value={dateRange.start}
              onChange={(e) => setDateRange((prev) => ({ ...prev, start: e.target.value }))}
              aria-label="Filter start date"
              className="min-h-11 sm:min-h-10 px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-sm font-mono text-slate-700 focus:outline-none focus:border-primary"
            />
            <span className="text-xs text-slate-400">to</span>
            <input
              type="date"
              value={dateRange.end}
              onChange={(e) => setDateRange((prev) => ({ ...prev, end: e.target.value }))}
              aria-label="Filter end date"
              className="min-h-11 sm:min-h-10 px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-sm font-mono text-slate-700 focus:outline-none focus:border-primary"
            />
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setSelectedCurrency('All');
                setTypeFilter('all');
                setDateRange({ start: '', end: '' });
              }}
              className="min-h-11 sm:min-h-10 px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-sm font-semibold text-slate-700 cursor-pointer"
            >
              Reset
            </button>
          )}
        </div>
      </div>

      {/* Ledger Table */}
      <div
        data-tour="research-finance-ledger"
        className="bg-white border border-slate-200/90 rounded-2xl shadow-sm overflow-hidden"
      >
        {isLoading ? (
          <div className="p-6 space-y-3 animate-pulse">
            {[1, 2, 3, 4].map((row) => (
              <div key={row} className="h-12 bg-slate-100 rounded-xl" />
            ))}
          </div>
        ) : filteredRows.length === 0 ? (
          <div className="py-12 px-4 text-center space-y-2.5">
            <p className="text-sm font-bold text-primary">
              {items.length === 0
                ? 'No research transactions recorded yet'
                : 'No transactions match your filters'}
            </p>
            <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
              Record grants, field expenses, reagents, or APC fees in your main ledger currency or convert foreign-currency payments automatically using a manual exchange rate.
            </p>
            {items.length === 0 && (
              <div className="pt-1">
                <button
                  type="button"
                  onClick={openCreateModal}
                  className="min-h-11 px-4 py-2 rounded-xl bg-primary hover:bg-primary-dark text-white text-sm font-bold cursor-pointer"
                >
                  Record First Transaction
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50/90 border-b border-slate-200 text-xs font-bold text-primary">
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-3">Description &amp; Category</th>
                  <th className="py-3 px-3">Ledger</th>
                  <th className="py-3 px-3 text-right">Credit</th>
                  <th className="py-3 px-3 text-right">Debit</th>
                  <th className="py-3 px-3 text-right">Balance</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredRows.map((row) => {
                  const attCount = row.attachments?.length || 0;
                  const rowFxCurrency = (row.reportingCurrency || '').trim().toUpperCase();
                  const hasCrossCurrency =
                    Boolean(row.exchangeRate && Number(row.exchangeRate) > 0) &&
                    Boolean(rowFxCurrency) &&
                    rowFxCurrency !== row.normalizedCurrency;
                  const ledgerAmt = Number(row.credit) > 0 ? Number(row.credit) : Number(row.debit);
                  const origTxAmt =
                    hasCrossCurrency && row.exchangeRate
                      ? Number((ledgerAmt / Number(row.exchangeRate)).toFixed(4))
                      : null;

                  return (
                    <tr
                      key={row.id}
                      onClick={() => openEditModal(row)}
                      className="hover:bg-slate-50/80 transition-colors cursor-pointer"
                    >
                      <td className="py-3.5 px-4 font-mono tabular-nums text-xs text-slate-600 whitespace-nowrap">
                        {formatShortDisplayDate(row.date || row.createdAt)}
                      </td>

                      <td className="py-3.5 px-3 max-w-md">
                        <div className="space-y-0.5">
                          <p className="text-sm font-semibold text-primary leading-snug">
                            {row.description || '-'}
                          </p>
                          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                            <span>{row.category || 'Other'}</span>
                            {attCount > 0 && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>
                                  {attCount} {attCount === 1 ? 'receipt' : 'receipts'}
                                </span>
                              </>
                            )}
                            {hasCrossCurrency && origTxAmt !== null && row.exchangeRate && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-sky-50 border border-sky-200 text-primary font-mono tabular-nums font-medium">
                                  Original: {formatCurrencyAmount(origTxAmt, rowFxCurrency)} · Rate: 1 {rowFxCurrency} ={' '}
                                  {formatNumericForInput(Number(row.exchangeRate))} {row.normalizedCurrency}
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                      </td>

                      <td className="py-3.5 px-3 font-mono text-xs font-bold text-slate-700 whitespace-nowrap">
                        {row.normalizedCurrency}
                      </td>

                      <td className="py-3.5 px-3 text-right font-mono tabular-nums text-xs sm:text-sm font-semibold text-emerald-700 whitespace-nowrap">
                        {row.credit > 0
                          ? formatCurrencyAmount(row.credit, row.normalizedCurrency)
                          : '-'}
                      </td>

                      <td className="py-3.5 px-3 text-right font-mono tabular-nums text-xs sm:text-sm font-semibold text-rose-600 whitespace-nowrap">
                        {row.debit > 0
                          ? formatCurrencyAmount(row.debit, row.normalizedCurrency)
                          : '-'}
                      </td>

                      <td
                        className={`py-3.5 px-3 text-right font-mono tabular-nums text-xs sm:text-sm font-bold whitespace-nowrap ${
                          row.computedBalance < 0 ? 'text-rose-600' : 'text-primary'
                        }`}
                      >
                        {formatCurrencyAmount(row.computedBalance, row.normalizedCurrency)}
                      </td>

                      <td
                        className="py-3.5 px-4 text-right whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => openEditModal(row)}
                            className="min-h-9 px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:border-primary text-primary text-xs font-semibold cursor-pointer"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteTransaction(row)}
                            className="min-h-9 px-3 py-1.5 rounded-xl border border-rose-200 bg-white hover:bg-rose-50 text-rose-600 text-xs font-semibold cursor-pointer"
                          >
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add / Edit Transaction Modal */}
      {isModalOpen && (
        <div
          onClick={handleCloseModal}
          className="fixed inset-0 xeenaps-modal-overlay bg-slate-900/45 backdrop-blur-sm flex items-center justify-center p-4 sm:p-6 overflow-y-auto"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl xeenaps-modal-fit overflow-hidden flex flex-col"
          >
            <div className="shrink-0 px-5 sm:px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
              <h3 className="text-base font-bold text-primary tracking-tight">
                {editingItem ? 'Edit Research Transaction' : 'Add Research Transaction'}
              </h3>
              <button
                type="button"
                disabled={isSaving}
                onClick={handleCloseModal}
                className="min-h-10 px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-semibold cursor-pointer disabled:opacity-50"
              >
                Close
              </button>
            </div>

            <form
              onSubmit={handleSaveTransaction}
              className="flex-1 min-h-0 flex flex-col overflow-hidden"
            >
              <div className="flex-1 min-h-0 overflow-y-auto p-5 sm:p-6 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <FormField label="Transaction Type">
                    <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-xl min-h-11">
                      <button
                        type="button"
                        disabled={isSaving}
                        onClick={() => setDraftEntryKind('credit')}
                        className={`py-2 rounded-lg text-sm font-bold transition-colors cursor-pointer ${
                          draftEntryKind === 'credit'
                            ? 'bg-emerald-600 text-white shadow-sm'
                            : 'text-slate-600 hover:text-primary'
                        }`}
                      >
                        Credit (In)
                      </button>
                      <button
                        type="button"
                        disabled={isSaving}
                        onClick={() => setDraftEntryKind('debit')}
                        className={`py-2 rounded-lg text-sm font-bold transition-colors cursor-pointer ${
                          draftEntryKind === 'debit'
                            ? 'bg-rose-600 text-white shadow-sm'
                            : 'text-slate-600 hover:text-primary'
                        }`}
                      >
                        Debit (Out)
                      </button>
                    </div>
                  </FormField>

                  <FormField label="Transaction Date" required>
                    <input
                      type="date"
                      required
                      value={draftDate}
                      onChange={(e) => setDraftDate(e.target.value)}
                      disabled={isSaving}
                      className="w-full min-h-11 px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50/70 text-base font-mono font-normal text-slate-800 focus:outline-none focus:bg-white focus:border-primary"
                    />
                  </FormField>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <FormField label="Post to Ledger Currency" required>
                    <FormDropdown
                      value={draftLedgerCurrency}
                      onChange={(val) => {
                        const nextLedger = val.toUpperCase();
                        const prevLedger = normalizedLedgerCurrency;
                        setDraftLedgerCurrency(nextLedger);
                        if (normalizedTxCurrency === prevLedger) {
                          setDraftTxCurrency(nextLedger);
                        }
                      }}
                      options={FINANCE_CURRENCY_OPTIONS}
                      placeholder="Select ledger currency"
                      allowCustom={true}
                      disabled={isSaving}
                    />
                  </FormField>

                  <FormField label="Transaction Currency" required>
                    <FormDropdown
                      value={draftTxCurrency}
                      onChange={(val) => setDraftTxCurrency(val.toUpperCase())}
                      options={FINANCE_CURRENCY_OPTIONS}
                      placeholder="Select paid/received currency"
                      allowCustom={true}
                      disabled={isSaving}
                    />
                  </FormField>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <FormField label={`Amount (${normalizedTxCurrency})`} required>
                    <input
                      type="text"
                      inputMode="decimal"
                      required
                      value={draftAmount}
                      onChange={(e) => setDraftAmount(formatGroupedDecimalInput(e.target.value))}
                      placeholder="e.g. 100 or 1.500.000"
                      disabled={isSaving}
                      className="w-full min-h-11 px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50/70 text-base font-mono tabular-nums font-normal text-slate-800 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-primary"
                    />
                  </FormField>

                  <FormField label="Category">
                    <FormDropdown
                      value={draftCategory}
                      onChange={setDraftCategory}
                      options={FINANCE_CATEGORY_OPTIONS}
                      placeholder="Select category"
                      allowCustom={true}
                      disabled={isSaving}
                    />
                  </FormField>
                </div>

                {isCrossCurrency && (
                  <div className="bg-sky-50/50 border border-sky-200 rounded-xl p-4 space-y-3">
                    <div className="space-y-0.5">
                      <p className="text-sm font-bold text-primary">
                        Currency Conversion ({normalizedTxCurrency} to {normalizedLedgerCurrency})
                      </p>
                      <p className="text-xs text-slate-600 leading-relaxed">
                        Enter your manual exchange rate so this {normalizedTxCurrency} transaction automatically updates your {normalizedLedgerCurrency} ledger balance.
                      </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 items-end">
                      <FormField
                        label={`Exchange Rate (1 ${normalizedTxCurrency} = ... ${normalizedLedgerCurrency})`}
                        required
                      >
                        <input
                          type="text"
                          inputMode="decimal"
                          required
                          value={draftExchangeRate}
                          onChange={(e) =>
                            setDraftExchangeRate(formatGroupedDecimalInput(e.target.value))
                          }
                          placeholder="e.g. 18.350"
                          disabled={isSaving}
                          className="w-full min-h-11 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-base font-mono tabular-nums font-normal text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-primary"
                        />
                      </FormField>

                      <div className="min-h-11 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 flex flex-col justify-center">
                        <span className="text-xs text-slate-500">
                          Converted Impact on {normalizedLedgerCurrency} Ledger
                        </span>
                        {convertedLedgerAmount !== null ? (
                          <span
                            className={`text-sm font-mono tabular-nums font-bold ${
                              draftEntryKind === 'credit' ? 'text-emerald-700' : 'text-rose-600'
                            }`}
                          >
                            {draftEntryKind === 'credit' ? '+' : '-'}
                            {formatCurrencyAmount(convertedLedgerAmount, normalizedLedgerCurrency)}
                          </span>
                        ) : (
                          <span className="text-xs text-slate-400">
                            Enter amount and exchange rate above
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                <FormField label="Description" required>
                  <input
                    type="text"
                    required
                    value={draftDescription}
                    onChange={(e) => setDraftDescription(e.target.value)}
                    placeholder="e.g. Lab reagent purchase, APC payment, Travel reimbursement"
                    disabled={isSaving}
                    className="w-full min-h-11 px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50/70 text-base font-normal text-slate-800 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-primary"
                  />
                </FormField>

                <ResearchDocumentationFolder
                  items={draftAttachments}
                  onChange={setDraftAttachments}
                  onRemovedS3File={handleRemovedS3File}
                  disabled={isSaving}
                  title="Receipts & Invoices"
                  emptyMessage="No receipt files or invoice links attached to this transaction."
                />
              </div>

              <div className="shrink-0 px-5 sm:px-6 py-4 border-t border-slate-100 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2">
                {editingItem ? (
                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={() => void handleDeleteTransaction(editingItem)}
                    className="min-h-11 px-4 py-2 rounded-xl border border-rose-200 bg-white hover:bg-rose-50 text-rose-600 text-sm font-bold cursor-pointer disabled:opacity-50"
                  >
                    Delete Transaction
                  </button>
                ) : (
                  <div />
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={handleCloseModal}
                    className="min-h-11 px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-semibold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={
                      isSaving ||
                      !draftDescription.trim() ||
                      !parsedTxAmount ||
                      parsedTxAmount <= 0 ||
                      (isCrossCurrency && (!parsedRate || parsedRate <= 0))
                    }
                    className="inline-flex items-center gap-2 min-h-11 px-5 py-2 rounded-xl bg-primary hover:bg-primary-dark text-white text-sm font-bold cursor-pointer disabled:opacity-50"
                  >
                    {isSaving && <ArrowPathIcon className="w-4 h-4 animate-spin shrink-0" />}
                    <span>
                      {isSaving
                        ? saveStatusText
                        : editingItem
                        ? 'Save Changes'
                        : 'Save Transaction'}
                    </span>
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default ResearchFinanceTab;
