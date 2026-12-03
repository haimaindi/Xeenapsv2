import React, { useState } from 'react';
import { CompactDropdown } from '@ui/components/common/FormComponents';
import { SmartSearchBox } from '@ui/components/common/SearchComponents';
import {
  TeachingReportContextFilters,
  TeachingReportFilterOptions,
  TeachingReportPeriodPreset,
} from '../../utils/teachingReportAggregator';

interface TeachingReportFiltersProps {
  periodPreset: TeachingReportPeriodPreset;
  startDate: string;
  endDate: string;
  onSelectPreset: (preset: TeachingReportPeriodPreset) => void;
  onChangeDateRange: (start: string, end: string) => void;
  contextFilters: TeachingReportContextFilters;
  filterOptions: TeachingReportFilterOptions;
  onUpdateContextFilters: (next: TeachingReportContextFilters) => void;
  onResetAll: () => void;
  totalLoadedCount: number;
  filteredCount: number;
  dataTour?: string;
}

const PERIOD_PRESETS: { id: TeachingReportPeriodPreset; label: string }[] = [
  { id: 'this_month', label: 'This Month' },
  { id: 'last_6_months', label: 'Last 6 Months' },
  { id: 'this_year', label: 'This Year' },
  { id: 'all_time', label: 'All Time' },
];

const SEARCH_PHRASES = [
  'Search Course Title or Code...',
  'Search SK Reference...',
  'Search Institution or Program...',
  'Search Topic or Venue...',
];

export const TeachingReportFilters: React.FC<TeachingReportFiltersProps> = ({
  periodPreset,
  startDate,
  endDate,
  onSelectPreset,
  onChangeDateRange,
  contextFilters,
  filterOptions,
  onUpdateContextFilters,
  onResetAll,
  totalLoadedCount,
  filteredCount,
  dataTour,
}) => {
  const [searchInput, setSearchInput] = useState(contextFilters.search);
  const [showAdvanced, setShowAdvanced] = useState(false);

  const toggleArrayValue = (
    key: Exclude<keyof TeachingReportContextFilters, 'search'>,
    val: string,
    mode: 'add' | 'remove'
  ) => {
    const current = contextFilters[key];
    const next =
      mode === 'add'
        ? current.includes(val)
          ? current
          : [...current, val]
        : current.filter((v) => v !== val);
    onUpdateContextFilters({ ...contextFilters, [key]: next });
  };

  const activeFilterCount =
    contextFilters.institutions.length +
    contextFilters.academicYears.length +
    contextFilters.semesters.length +
    contextFilters.courses.length +
    contextFilters.statuses.length +
    contextFilters.modes.length +
    contextFilters.roles.length +
    contextFilters.educationLevels.length +
    contextFilters.courseTypes.length +
    (contextFilters.search.trim() ? 1 : 0);

  return (
    <div
      data-tour={dataTour}
      className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4 shadow-sm"
    >
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {PERIOD_PRESETS.map((preset) => {
            const active = periodPreset === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => onSelectPreset(preset.id)}
                className={`inline-flex items-center justify-center min-h-11 sm:min-h-10 px-3.5 py-2 rounded-xl text-sm font-semibold border transition-colors cursor-pointer ${
                  active
                    ? 'bg-primary text-white border-primary shadow-sm'
                    : 'bg-slate-50 text-slate-600 border-slate-200 hover:border-primary hover:text-primary'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
          {periodPreset === 'custom' && (
            <span className="inline-flex items-center px-3 py-1 rounded-lg bg-sky-50 text-primary border border-sky-200 text-xs font-semibold">
              Custom Range
            </span>
          )}
        </div>

        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
          <input
            type="date"
            aria-label="Start Date"
            value={startDate}
            onChange={(e) => onChangeDateRange(e.target.value, endDate)}
            className="flex-1 sm:flex-none min-w-0 min-h-11 px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50/80 text-base font-normal tabular-nums text-slate-800 focus:outline-none focus:bg-white focus:border-primary focus:ring-2 focus:ring-primary/10 transition-colors"
          />
          <span className="text-sm text-slate-400 shrink-0">to</span>
          <input
            type="date"
            aria-label="End Date"
            value={endDate}
            onChange={(e) => onChangeDateRange(startDate, e.target.value)}
            className="flex-1 sm:flex-none min-w-0 min-h-11 px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50/80 text-base font-normal tabular-nums text-slate-800 focus:outline-none focus:bg-white focus:border-primary focus:ring-2 focus:ring-primary/10 transition-colors"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-3 items-start">
        <div className="lg:col-span-4">
          <SmartSearchBox
            value={searchInput}
            onChange={(val) => {
              setSearchInput(val);
              if (val === '') {
                onUpdateContextFilters({ ...contextFilters, search: '' });
              }
            }}
            onSearch={() =>
              onUpdateContextFilters({ ...contextFilters, search: searchInput })
            }
            phrases={SEARCH_PHRASES}
            className="w-full max-w-none"
          />
        </div>

        <div className="lg:col-span-2">
          <CompactDropdown
            isMulti
            showSearch
            value=""
            onChange={() => {}}
            options={filterOptions.academicYears}
            multiValues={contextFilters.academicYears}
            onAddMulti={(val) => toggleArrayValue('academicYears', val, 'add')}
            onRemoveMulti={(val) => toggleArrayValue('academicYears', val, 'remove')}
            placeholder={
              contextFilters.academicYears.length > 0
                ? `Year (${contextFilters.academicYears.length})`
                : 'Academic Year'
            }
          />
        </div>

        <div className="lg:col-span-2">
          <CompactDropdown
            isMulti
            value=""
            onChange={() => {}}
            options={filterOptions.semesters}
            multiValues={contextFilters.semesters}
            onAddMulti={(val) => toggleArrayValue('semesters', val, 'add')}
            onRemoveMulti={(val) => toggleArrayValue('semesters', val, 'remove')}
            placeholder={
              contextFilters.semesters.length > 0
                ? `Semester (${contextFilters.semesters.length})`
                : 'Semester'
            }
          />
        </div>

        <div className="lg:col-span-2">
          <CompactDropdown
            isMulti
            value=""
            onChange={() => {}}
            options={filterOptions.statuses}
            multiValues={contextFilters.statuses}
            onAddMulti={(val) => toggleArrayValue('statuses', val, 'add')}
            onRemoveMulti={(val) => toggleArrayValue('statuses', val, 'remove')}
            placeholder={
              contextFilters.statuses.length > 0
                ? `Status (${contextFilters.statuses.length})`
                : 'Status'
            }
          />
        </div>

        <div className="lg:col-span-2 flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowAdvanced((prev) => !prev)}
            className="flex-1 min-h-11 sm:min-h-10 px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-primary text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap"
          >
            {showAdvanced ? 'Less Filters' : 'More Filters'}
          </button>
          {activeFilterCount > 0 && (
            <button
              type="button"
              onClick={() => {
                setSearchInput('');
                onResetAll();
              }}
              className="min-h-11 sm:min-h-10 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 text-sm font-semibold transition-colors cursor-pointer shrink-0"
            >
              Reset
            </button>
          )}
        </div>
      </div>

      {showAdvanced && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 pt-3 border-t border-slate-100">
          <CompactDropdown
            label="Course / Class"
            isMulti
            showSearch
            value=""
            onChange={() => {}}
            options={filterOptions.courses}
            multiValues={contextFilters.courses}
            onAddMulti={(val) => toggleArrayValue('courses', val, 'add')}
            onRemoveMulti={(val) => toggleArrayValue('courses', val, 'remove')}
            placeholder={
              contextFilters.courses.length > 0
                ? `${contextFilters.courses.length} selected`
                : 'All Courses'
            }
          />

          <CompactDropdown
            label="Institution"
            isMulti
            showSearch
            value=""
            onChange={() => {}}
            options={filterOptions.institutions}
            multiValues={contextFilters.institutions}
            onAddMulti={(val) => toggleArrayValue('institutions', val, 'add')}
            onRemoveMulti={(val) => toggleArrayValue('institutions', val, 'remove')}
            placeholder={
              contextFilters.institutions.length > 0
                ? `${contextFilters.institutions.length} selected`
                : 'All Institutions'
            }
          />

          <CompactDropdown
            label="Delivery Mode"
            isMulti
            value=""
            onChange={() => {}}
            options={filterOptions.modes}
            multiValues={contextFilters.modes}
            onAddMulti={(val) => toggleArrayValue('modes', val, 'add')}
            onRemoveMulti={(val) => toggleArrayValue('modes', val, 'remove')}
            placeholder={
              contextFilters.modes.length > 0
                ? `${contextFilters.modes.length} selected`
                : 'All Modes'
            }
          />

          <CompactDropdown
            label="Teaching Role"
            isMulti
            value=""
            onChange={() => {}}
            options={filterOptions.roles}
            multiValues={contextFilters.roles}
            onAddMulti={(val) => toggleArrayValue('roles', val, 'add')}
            onRemoveMulti={(val) => toggleArrayValue('roles', val, 'remove')}
            placeholder={
              contextFilters.roles.length > 0
                ? `${contextFilters.roles.length} selected`
                : 'All Roles'
            }
          />

          <CompactDropdown
            label="Education Level"
            isMulti
            value=""
            onChange={() => {}}
            options={filterOptions.educationLevels}
            multiValues={contextFilters.educationLevels}
            onAddMulti={(val) => toggleArrayValue('educationLevels', val, 'add')}
            onRemoveMulti={(val) => toggleArrayValue('educationLevels', val, 'remove')}
            placeholder={
              contextFilters.educationLevels.length > 0
                ? `${contextFilters.educationLevels.length} selected`
                : 'All Levels'
            }
          />

          <CompactDropdown
            label="Course Type"
            isMulti
            value=""
            onChange={() => {}}
            options={filterOptions.courseTypes}
            multiValues={contextFilters.courseTypes}
            onAddMulti={(val) => toggleArrayValue('courseTypes', val, 'add')}
            onRemoveMulti={(val) => toggleArrayValue('courseTypes', val, 'remove')}
            placeholder={
              contextFilters.courseTypes.length > 0
                ? `${contextFilters.courseTypes.length} selected`
                : 'All Course Types'
            }
          />
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs text-slate-500">
        <span className="font-normal tabular-nums">
          Matched {filteredCount} of {totalLoadedCount} sessions
        </span>
        {activeFilterCount > 0 && (
          <span className="font-semibold text-primary tabular-nums">
            {activeFilterCount} active filter{activeFilterCount === 1 ? '' : 's'}
          </span>
        )}
      </div>
    </div>
  );
};

export default TeachingReportFilters;
