import React, { useMemo, useState } from 'react';
import { MagnifyingGlassIcon } from '@heroicons/react/24/outline';

interface CVSectionSelectorProps<T> {
  title: string;
  subtitle: string;
  items: T[];
  selectedIds: string[];
  onToggleId: (id: string) => void;
  onSelectIds: (ids: string[]) => void;
  onClearIds: () => void;
  getId: (item: T) => string;
  getPrimaryText: (item: T) => string;
  getSecondaryText: (item: T) => string;
  getYearLabel: (item: T) => string;
  showYearRangeFilter?: boolean;
  fromYear?: string;
  toYear?: string;
  onFromYearChange?: (val: string) => void;
  onToYearChange?: (val: string) => void;
  matchesRange?: (item: T, fromYear: string, toYear: string) => boolean;
  emptyMessage: string;
  emptyActionLabel?: string;
  onEmptyAction?: () => void;
}

export function CVSectionSelector<T>({
  title,
  subtitle,
  items,
  selectedIds,
  onToggleId,
  onSelectIds,
  onClearIds,
  getId,
  getPrimaryText,
  getSecondaryText,
  getYearLabel,
  showYearRangeFilter = false,
  fromYear = '',
  toYear = '',
  onFromYearChange,
  onToYearChange,
  matchesRange,
  emptyMessage,
  emptyActionLabel,
  onEmptyAction,
}: CVSectionSelectorProps<T>) {
  const [filterText, setFilterText] = useState('');
  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);

  const filteredItems = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    return items.filter((item) => {
      if (showYearRangeFilter && matchesRange && (fromYear.trim() || toYear.trim())) {
        if (!matchesRange(item, fromYear, toYear)) {
          return false;
        }
      }
      if (!q) return true;
      const hay = `${getPrimaryText(item)} ${getSecondaryText(item)} ${getYearLabel(item)}`.toLowerCase();
      return hay.includes(q);
    });
  }, [
    items,
    filterText,
    showYearRangeFilter,
    matchesRange,
    fromYear,
    toYear,
    getPrimaryText,
    getSecondaryText,
    getYearLabel,
  ]);

  const handleSelectAllFiltered = () => {
    const next = new Set(selectedIds);
    filteredItems.forEach((item) => next.add(getId(item)));
    onSelectIds(Array.from(next));
  };

  return (
    <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden flex flex-col">
      <div className="px-4 py-3.5 border-b border-slate-100 bg-slate-50/70 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-sm font-bold text-primary">{title}</h4>
            <p className="text-xs text-slate-500">
              {subtitle} · {selectedIds.length} of {items.length} selected
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={filteredItems.length === 0}
              onClick={handleSelectAllFiltered}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:border-primary text-primary text-xs font-semibold transition-colors cursor-pointer disabled:opacity-40"
            >
              Select All
            </button>
            <button
              type="button"
              disabled={selectedIds.length === 0}
              onClick={onClearIds}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:border-rose-300 hover:text-rose-600 text-slate-600 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-40"
            >
              Clear
            </button>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <MagnifyingGlassIcon className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              placeholder={`Filter ${title.toLowerCase()}...`}
              className="w-full pl-9 pr-3 py-1.5 rounded-xl border border-slate-200 bg-white text-base md:text-xs font-medium text-slate-800 placeholder-slate-400 focus:outline-none focus:border-primary"
            />
          </div>

          {showYearRangeFilter && onFromYearChange && onToYearChange && (
            <div className="flex items-center gap-1.5 shrink-0">
              <input
                type="number"
                inputMode="numeric"
                min={1950}
                max={2100}
                value={fromYear}
                onChange={(e) => onFromYearChange(e.target.value)}
                placeholder="From"
                aria-label={`${title} year from`}
                className="w-20 px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-base md:text-xs font-medium text-slate-800 placeholder-slate-400 focus:outline-none focus:border-primary"
              />
              <span className="text-xs text-slate-400">to</span>
              <input
                type="number"
                inputMode="numeric"
                min={1950}
                max={2100}
                value={toYear}
                onChange={(e) => onToYearChange(e.target.value)}
                placeholder="To"
                aria-label={`${title} year to`}
                className="w-20 px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-base md:text-xs font-medium text-slate-800 placeholder-slate-400 focus:outline-none focus:border-primary"
              />
              {(fromYear || toYear) && (
                <button
                  type="button"
                  onClick={() => {
                    onFromYearChange('');
                    onToYearChange('');
                  }}
                  className="px-2 py-1.5 rounded-lg text-xs font-medium text-slate-500 hover:text-primary hover:bg-slate-100 transition-colors cursor-pointer"
                >
                  Reset
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {items.length === 0 ? (
        <div className="p-6 text-center space-y-2">
          <p className="text-xs text-slate-500">{emptyMessage}</p>
          {emptyActionLabel && onEmptyAction && (
            <button
              type="button"
              onClick={onEmptyAction}
              className="px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:border-primary text-primary text-xs font-semibold transition-colors cursor-pointer"
            >
              {emptyActionLabel}
            </button>
          )}
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="p-6 text-center text-xs text-slate-500">
          No entries match the current filter criteria.
        </div>
      ) : (
        <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
          {filteredItems.map((item) => {
            const id = getId(item);
            const checked = selectedSet.has(id);
            const yearLabel = getYearLabel(item);
            const secondary = getSecondaryText(item);

            return (
              <label
                key={id}
                className={`flex items-start gap-3 px-4 py-2.5 cursor-pointer transition-colors ${
                  checked ? 'bg-sky-50/50' : 'hover:bg-slate-50'
                }`}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => onToggleId(id)}
                  className="mt-1 w-4 h-4 rounded border-slate-300 text-primary focus:ring-primary shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-800 leading-snug">
                      {getPrimaryText(item)}
                    </span>
                    {yearLabel && (
                      <span className="text-xs font-mono text-slate-500 shrink-0">
                        {yearLabel}
                      </span>
                    )}
                  </div>
                  {secondary && (
                    <p className="text-xs text-slate-500 truncate mt-0.5">{secondary}</p>
                  )}
                </div>
              </label>
            );
          })}
        </div>
      )}
    </div>
  );
}
