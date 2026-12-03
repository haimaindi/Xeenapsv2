import React, { useState } from 'react';
import { Check, ChevronDown, ChevronUp, SlidersHorizontal } from 'lucide-react';
import {
  ALL_INDICATOR_KEYS,
  ALL_SECTION_KEYS,
  TEACHING_REPORT_INDICATORS,
  TEACHING_REPORT_PRESETS,
  TEACHING_REPORT_SECTIONS,
  TeachingReportIndicatorKey,
  TeachingReportIndicatorPreset,
  TeachingReportSectionKey,
} from '../../utils/teachingReportAggregator';

interface TeachingReportIndicatorSelectorProps {
  selectedSections: TeachingReportSectionKey[];
  selectedIndicators: TeachingReportIndicatorKey[];
  onChangeSections: (next: TeachingReportSectionKey[]) => void;
  onChangeIndicators: (next: TeachingReportIndicatorKey[]) => void;
  forcedExpanded?: boolean;
  dataTour?: string;
}

export const TeachingReportIndicatorSelector: React.FC<
  TeachingReportIndicatorSelectorProps
> = ({
  selectedSections,
  selectedIndicators,
  onChangeSections,
  onChangeIndicators,
  forcedExpanded,
  dataTour,
}) => {
  const [internalExpanded, setInternalExpanded] = useState(true);
  const isExpanded =
    forcedExpanded !== undefined ? forcedExpanded : internalExpanded;

  const toggleSection = (key: TeachingReportSectionKey) => {
    if (selectedSections.includes(key)) {
      onChangeSections(selectedSections.filter((s) => s !== key));
    } else {
      onChangeSections([...selectedSections, key]);
    }
  };

  const toggleIndicator = (key: TeachingReportIndicatorKey) => {
    if (selectedIndicators.includes(key)) {
      onChangeIndicators(selectedIndicators.filter((i) => i !== key));
    } else {
      onChangeIndicators([...selectedIndicators, key]);
    }
  };

  const applyPreset = (preset: TeachingReportIndicatorPreset) => {
    onChangeSections([...preset.sections]);
    onChangeIndicators([...preset.indicators]);
  };

  const handleSelectAll = () => {
    onChangeSections([...ALL_SECTION_KEYS]);
    onChangeIndicators([...ALL_INDICATOR_KEYS]);
  };

  const handleClearIndicators = () => {
    onChangeIndicators([]);
  };

  return (
    <div
      data-tour={dataTour}
      className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm"
    >
      <div className="px-4 py-3 bg-slate-50 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <SlidersHorizontal className="w-4 h-4 text-primary shrink-0" />
          <span className="text-sm font-bold text-primary">
            Analysis &amp; Export Indicators
          </span>
          <span className="text-xs font-normal tabular-nums text-slate-500">
            ({selectedSections.length}/{ALL_SECTION_KEYS.length} sections,{' '}
            {selectedIndicators.length}/{ALL_INDICATOR_KEYS.length} indicators)
          </span>
        </div>

        <div className="w-full sm:w-auto flex flex-wrap items-center justify-end gap-2">
          {TEACHING_REPORT_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => applyPreset(preset)}
              className="inline-flex items-center justify-center min-h-11 sm:min-h-10 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:border-primary text-sm font-semibold text-slate-600 hover:text-primary transition-colors cursor-pointer"
            >
              {preset.label}
            </button>
          ))}

          <div className="flex justify-end w-full sm:w-auto sm:ml-1">
            <button
              type="button"
              onClick={() => setInternalExpanded((prev) => !prev)}
              aria-expanded={isExpanded}
              className={`inline-flex items-center justify-center gap-1.5 min-h-11 sm:min-h-10 px-4 py-2 rounded-full border text-sm font-bold transition-colors cursor-pointer shrink-0 shadow-sm ml-auto ${
                isExpanded
                  ? 'bg-rose-600 hover:bg-rose-700 text-white border-rose-600'
                  : 'bg-primary hover:bg-primary-dark text-white border-primary'
              }`}
            >
              <span>{isExpanded ? 'Collapse' : 'Configure'}</span>
              {isExpanded ? (
                <ChevronUp className="w-4 h-4 shrink-0" />
              ) : (
                <ChevronDown className="w-4 h-4 shrink-0" />
              )}
            </button>
          </div>
        </div>
      </div>

      {isExpanded && (
        <div className="p-4 sm:p-5 space-y-4">
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-bold text-slate-700">
                Report Sections (Display &amp; Export)
              </span>
              <button
                type="button"
                onClick={handleSelectAll}
                className="min-h-10 px-2.5 py-1.5 rounded-lg text-sm font-semibold text-primary hover:bg-slate-50 transition-colors cursor-pointer"
              >
                Select All
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2">
              {TEACHING_REPORT_SECTIONS.map((sec) => {
                const checked = selectedSections.includes(sec.key);
                return (
                  <button
                    key={sec.key}
                    type="button"
                    role="checkbox"
                    aria-checked={checked}
                    onClick={() => toggleSection(sec.key)}
                    className={`flex items-center gap-2.5 min-h-11 px-3.5 py-2 rounded-xl border text-left text-sm font-semibold transition-colors cursor-pointer ${
                      checked
                        ? 'bg-sky-50 border-primary text-primary'
                        : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300'
                    }`}
                  >
                    <span
                      className={`w-4 h-4 rounded flex items-center justify-center border shrink-0 ${
                        checked
                          ? 'bg-primary border-primary text-white'
                          : 'bg-white border-slate-300'
                      }`}
                    >
                      {checked && <Check className="w-3 h-3" />}
                    </span>
                    <span className="truncate">{sec.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2.5 pt-3 border-t border-slate-100">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-bold text-slate-700">
                Data Indicators (Summary, Tables &amp; Download)
              </span>
              <button
                type="button"
                onClick={handleClearIndicators}
                className="min-h-10 px-2.5 py-1.5 rounded-lg text-sm font-semibold text-slate-500 hover:text-primary hover:bg-slate-50 transition-colors cursor-pointer"
              >
                Clear Indicators
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {TEACHING_REPORT_INDICATORS.map((ind) => {
                const checked = selectedIndicators.includes(ind.key);
                return (
                  <button
                    key={ind.key}
                    type="button"
                    role="checkbox"
                    aria-checked={checked}
                    onClick={() => toggleIndicator(ind.key)}
                    className={`flex items-center gap-2.5 min-h-11 px-3.5 py-2 rounded-xl border text-left text-sm transition-colors cursor-pointer ${
                      checked
                        ? 'bg-sky-50 border-primary text-primary font-semibold'
                        : 'bg-white border-slate-200 text-slate-600 font-medium hover:border-slate-300'
                    }`}
                  >
                    <span
                      className={`w-4 h-4 rounded flex items-center justify-center border shrink-0 ${
                        checked
                          ? 'bg-primary border-primary text-white'
                          : 'bg-white border-slate-300'
                      }`}
                    >
                      {checked && <Check className="w-3 h-3" />}
                    </span>
                    <span className="truncate">{ind.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default TeachingReportIndicatorSelector;
