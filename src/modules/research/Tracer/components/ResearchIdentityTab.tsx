import React, { useState } from 'react';
import { TracerProject } from '@logic/types';
import {
  FormAutoTextarea,
  FormContentArea,
  FormDropdown,
  FormField,
} from '@ui/components/common/FormComponents';
import { RESEARCH_CATEGORY_OPTIONS } from '../utils/researchHelpers';

interface ResearchIdentityTabProps {
  project: TracerProject;
  isBusy: boolean;
  hasAttemptedSubmit: boolean;
  onUpdateField: <K extends keyof TracerProject>(
    field: K,
    value: TracerProject[K]
  ) => void;
}

export const ResearchIdentityTab: React.FC<ResearchIdentityTabProps> = ({
  project,
  isBusy,
  hasAttemptedSubmit,
  onUpdateField,
}) => {
  const [authorDraft, setAuthorDraft] = useState('');
  const [keywordDraft, setKeywordDraft] = useState('');

  const handleAddAuthor = () => {
    const clean = authorDraft.trim();
    if (!clean) return;
    const existing = project.authors || [];
    if (existing.some((a) => a.toLowerCase() === clean.toLowerCase())) {
      setAuthorDraft('');
      return;
    }
    onUpdateField('authors', [...existing, clean]);
    setAuthorDraft('');
  };

  const handleRemoveAuthor = (idx: number) => {
    onUpdateField(
      'authors',
      (project.authors || []).filter((_, i) => i !== idx)
    );
  };

  const handleAddKeyword = () => {
    const clean = keywordDraft.trim();
    if (!clean) return;
    const existing = project.keywords || [];
    if (existing.some((k) => k.toLowerCase() === clean.toLowerCase())) {
      setKeywordDraft('');
      return;
    }
    onUpdateField('keywords', [...existing, clean]);
    setKeywordDraft('');
  };

  const handleRemoveKeyword = (idx: number) => {
    onUpdateField(
      'keywords',
      (project.keywords || []).filter((_, i) => i !== idx)
    );
  };

  const progressVal = Math.max(
    0,
    Math.min(100, Math.round(Number(project.progress || 0)))
  );

  return (
    <div className="space-y-5">
      <FormContentArea>
        {/* Section 1: Identity & Milestone Progress */}
        <div
          data-tour="research-identity-section"
          className="bg-slate-50/50 border border-slate-200/80 rounded-2xl p-4 sm:p-5 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/70 pb-2.5">
            <h3 className="text-lg font-bold text-primary">
              Project Identity &amp; Milestone Progress
            </h3>
            <span className="text-sm text-slate-500">
              Progress is milestone-based and independent of your To Do tasks.
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <FormField label="Research Label">
              <input
                type="text"
                value={project.label}
                onChange={(e) => onUpdateField('label', e.target.value)}
                placeholder="e.g. THESIS-2026, HIBAH-01"
                disabled={isBusy}
                className="w-full min-h-11 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-base font-mono font-normal text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-primary disabled:opacity-50"
              />
            </FormField>

            <FormField label="Category">
              <FormDropdown
                value={project.category || 'Research'}
                onChange={(val) => onUpdateField('category', val)}
                options={RESEARCH_CATEGORY_OPTIONS}
                placeholder="Select or type category..."
                allowCustom={true}
                disabled={isBusy}
              />
            </FormField>

            <FormField label="Progress (%)" className="sm:col-span-2 lg:col-span-1">
              <div className="min-h-11 flex items-center gap-2.5 bg-white border border-slate-200 rounded-xl px-3 py-2">
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={progressVal}
                  disabled={isBusy}
                  onChange={(e) =>
                    onUpdateField('progress', Number(e.target.value))
                  }
                  className="flex-1 accent-primary cursor-pointer"
                  aria-label="Research milestone progress percentage"
                />
                <div className="flex items-center gap-1 shrink-0">
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={progressVal}
                    disabled={isBusy}
                    onChange={(e) => {
                      const num = Number(e.target.value);
                      onUpdateField(
                        'progress',
                        Number.isFinite(num)
                          ? Math.max(0, Math.min(100, Math.round(num)))
                          : 0
                      );
                    }}
                    className="w-14 text-right font-mono tabular-nums text-sm font-bold text-primary border border-slate-200 rounded-lg px-1.5 py-1 focus:outline-none focus:border-primary"
                  />
                  <span className="text-xs font-mono font-bold text-slate-500">
                    %
                  </span>
                </div>
              </div>
            </FormField>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-4 items-start">
            <FormField label="Research Start Date" className="lg:col-span-3">
              <input
                type="date"
                value={project.startDate || ''}
                onChange={(e) => onUpdateField('startDate', e.target.value)}
                disabled={isBusy}
                className="w-full min-h-11 px-3 py-2.5 rounded-xl border border-slate-200 bg-white text-base font-mono font-normal text-slate-800 focus:outline-none focus:border-primary disabled:opacity-50"
              />
            </FormField>

            <FormField label="Target End Date" className="lg:col-span-3">
              <input
                type="date"
                value={project.estEndDate || ''}
                onChange={(e) => onUpdateField('estEndDate', e.target.value)}
                disabled={isBusy}
                className="w-full min-h-11 px-3 py-2.5 rounded-xl border border-slate-200 bg-white text-base font-mono font-normal text-slate-800 focus:outline-none focus:border-primary disabled:opacity-50"
              />
            </FormField>

            <FormField
              label="Author Team"
              className="sm:col-span-2 lg:col-span-6"
            >
              <div className="space-y-2">
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={authorDraft}
                    onChange={(e) => setAuthorDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddAuthor();
                      }
                    }}
                    placeholder="Add researcher or co-author name..."
                    disabled={isBusy}
                    className="flex-1 min-w-0 min-h-11 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-base font-normal text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-primary disabled:opacity-50"
                  />
                  <button
                    type="button"
                    onClick={handleAddAuthor}
                    disabled={isBusy || !authorDraft.trim()}
                    className="min-h-11 px-4 py-2.5 rounded-xl bg-white border border-slate-200 hover:border-primary text-primary text-sm font-bold transition-colors cursor-pointer disabled:opacity-50 shrink-0"
                  >
                    Add
                  </button>
                </div>

                {(project.authors || []).length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {(project.authors || []).map((author, idx) => (
                      <span
                        key={`${author}-${idx}`}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-primary"
                      >
                        <span>{author}</span>
                        <button
                          type="button"
                          onClick={() => handleRemoveAuthor(idx)}
                          disabled={isBusy}
                          className="text-slate-400 hover:text-rose-600 font-bold cursor-pointer"
                          aria-label={`Remove ${author}`}
                        >
                          ×
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </FormField>
          </div>
        </div>

        {/* Section 2: Scientific Framework & Substance */}
        <div
          data-tour="research-framework-section"
          className="bg-slate-50/50 border border-slate-200/80 rounded-2xl p-4 sm:p-5 space-y-4"
        >
          <h3 className="text-lg font-bold text-primary border-b border-slate-200/70 pb-2">
            Research Framework &amp; Substance
          </h3>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <FormField
              label="Full Research Title"
              required
              error={
                hasAttemptedSubmit && !project.title.trim()
                  ? 'Research title is required.'
                  : false
              }
              className="lg:col-span-8"
            >
              <FormAutoTextarea
                value={project.title}
                onChange={(val) => onUpdateField('title', val)}
                placeholder="Enter complete working or formal research title..."
                disabled={isBusy}
              />
            </FormField>

            <FormField
              label="Research Topic / Domain"
              className="lg:col-span-4"
            >
              <input
                type="text"
                value={project.topic}
                onChange={(e) => onUpdateField('topic', e.target.value)}
                placeholder="e.g. Clinical Informatics, Public Health"
                disabled={isBusy}
                className="w-full min-h-11 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-base font-normal text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-primary disabled:opacity-50"
              />
            </FormField>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <FormField label="Problem Justification">
              <FormAutoTextarea
                value={project.problemStatement}
                onChange={(val) => onUpdateField('problemStatement', val)}
                placeholder="Describe the core problem, urgency, and empirical rationale..."
                disabled={isBusy}
              />
            </FormField>

            <FormField label="White Space / Research Gap">
              <FormAutoTextarea
                value={project.researchGap}
                onChange={(val) => onUpdateField('researchGap', val)}
                placeholder="Specify what previous literature has missed or left unresolved..."
                disabled={isBusy}
              />
            </FormField>

            <FormField label="Investigation Question">
              <FormAutoTextarea
                value={project.researchQuestion}
                onChange={(val) => onUpdateField('researchQuestion', val)}
                placeholder="State primary research questions or testable hypotheses..."
                disabled={isBusy}
              />
            </FormField>

            <FormField label="Approach / Methodology">
              <FormAutoTextarea
                value={project.methodology}
                onChange={(val) => onUpdateField('methodology', val)}
                placeholder="Outline study design, data collection, instruments, and analytical plan..."
                disabled={isBusy}
              />
            </FormField>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <FormField label="Targeted Population / Sample">
              <FormAutoTextarea
                value={project.population}
                onChange={(val) => onUpdateField('population', val)}
                placeholder="Describe target cohort, sample size, inclusion criteria, or dataset scope..."
                disabled={isBusy}
              />
            </FormField>

            <FormField label="Strategic Keywords">
              <div className="space-y-2.5">
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={keywordDraft}
                    onChange={(e) => setKeywordDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddKeyword();
                      }
                    }}
                    placeholder="Type keyword and press Add..."
                    disabled={isBusy}
                    className="flex-1 min-w-0 min-h-11 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-base font-normal text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-primary disabled:opacity-50"
                  />
                  <button
                    type="button"
                    onClick={handleAddKeyword}
                    disabled={isBusy || !keywordDraft.trim()}
                    className="min-h-11 px-4 py-2.5 rounded-xl bg-white border border-slate-200 hover:border-primary text-primary text-sm font-bold transition-colors cursor-pointer disabled:opacity-50 shrink-0"
                  >
                    Add
                  </button>
                </div>

                {(project.keywords || []).length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {(project.keywords || []).map((kw, idx) => (
                      <span
                        key={`${kw}-${idx}`}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-primary"
                      >
                        <span>{kw}</span>
                        <button
                          type="button"
                          onClick={() => handleRemoveKeyword(idx)}
                          disabled={isBusy}
                          className="text-slate-400 hover:text-rose-600 font-bold cursor-pointer"
                          aria-label={`Remove ${kw}`}
                        >
                          ×
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </FormField>
          </div>
        </div>
      </FormContentArea>
    </div>
  );
};

export default ResearchIdentityTab;
