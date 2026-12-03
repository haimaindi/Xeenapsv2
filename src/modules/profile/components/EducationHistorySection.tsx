import React, { useState } from 'react';
import {
  AcademicCapIcon,
  PencilSquareIcon,
  PlusIcon,
  TrashIcon,
} from '@heroicons/react/24/outline';
import { EducationEntry } from '@logic/types';
import { createSafeResearchId } from '@logic/services/TracerService';
import {
  deleteEducationFromSupabase,
  upsertEducationToSupabase,
} from '@logic/services/ProfileSupabaseService';
import { showXeenapsDeleteConfirm, showXeenapsToast } from '@logic/utils';
import {
  FormDropdown,
  FormField,
  FormInput,
  FormSectionCard,
} from '@ui/components/common/FormComponents';
import { StandardButton } from '@ui/components/common/ButtonComponents';

export interface EducationTourDemoState {
  isActive: boolean;
  entries: EducationEntry[];
  editingEntry: EducationEntry | null;
  isSaving?: boolean;
  highlightAddButton?: boolean;
  highlightSaveButton?: boolean;
}

interface EducationHistorySectionProps {
  entries: EducationEntry[];
  onChange: (next: EducationEntry[]) => void;
  tourDemo?: EducationTourDemoState;
}

const EDUCATION_LEVEL_OPTIONS = [
  'Bachelor (S1)',
  'Master (S2)',
  'Doctoral (S3)',
  'Postdoctoral',
  'Professional / Specialist',
  'Diploma / Vocational',
];

const EDUCATION_STATUS_OPTIONS = [
  'Graduated',
  'Ongoing',
  'Candidate',
  'Completed',
];

const createEmptyEducation = (): EducationEntry => ({
  id: createSafeResearchId(),
  level: 'Master (S2)',
  institution: '',
  major: '',
  degree: '',
  startYear: '',
  endYear: '',
  status: 'Graduated',
});

export const EducationHistorySection: React.FC<EducationHistorySectionProps> = ({
  entries,
  onChange,
  tourDemo,
}) => {
  const [editingEntry, setEditingEntry] = useState<EducationEntry | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const isDemo = Boolean(tourDemo?.isActive);
  const displayEntries = isDemo && tourDemo ? tourDemo.entries : entries;
  const displayEditingEntry = isDemo && tourDemo ? tourDemo.editingEntry : editingEntry;
  const displayIsSaving = isDemo && tourDemo ? Boolean(tourDemo.isSaving) : isSaving;

  const handleOpenAdd = () => {
    setEditingEntry(createEmptyEducation());
  };

  const handleOpenEdit = (entry: EducationEntry) => {
    setEditingEntry({
      ...entry,
      status: entry.status || (entry.endYear === 'Present' ? 'Ongoing' : 'Graduated'),
    });
  };

  const handleSaveEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingEntry) return;

    if (!editingEntry.institution.trim() || !editingEntry.level.trim()) {
      showXeenapsToast('warning', 'Please enter at least Education Level and Institution.');
      return;
    }

    setIsSaving(true);
    try {
      const payload: EducationEntry = {
        ...editingEntry,
        level: editingEntry.level.trim(),
        institution: editingEntry.institution.trim(),
        major: editingEntry.major.trim(),
        degree: editingEntry.degree.trim(),
        startYear: editingEntry.startYear.trim(),
        endYear: editingEntry.endYear.trim(),
        status: (editingEntry.status || '').trim(),
      };

      const ok = await upsertEducationToSupabase(payload);
      if (!ok) {
        showXeenapsToast('error', 'Failed to save education entry.');
        return;
      }

      const exists = entries.some((item) => item.id === payload.id);
      const next = exists
        ? entries.map((item) => (item.id === payload.id ? payload : item))
        : [payload, ...entries];

      onChange(next);
      setEditingEntry(null);
      showXeenapsToast('success', 'Education history updated.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteEntry = async (entry: EducationEntry) => {
    const confirmed = await showXeenapsDeleteConfirm(1);
    if (!confirmed) return;

    const ok = await deleteEducationFromSupabase(entry.id);
    if (!ok) {
      showXeenapsToast('error', 'Failed to delete education entry.');
      return;
    }
    onChange(entries.filter((item) => item.id !== entry.id));
    if (editingEntry?.id === entry.id) {
      setEditingEntry(null);
    }
    showXeenapsToast('success', 'Education entry removed.');
  };

  return (
    <div data-tour="profile-education-section" className="xeenaps-tour-target">
      <FormSectionCard
        title="Education History"
        actions={
          <StandardButton
            variant="primary"
            onClick={handleOpenAdd}
            icon={<PlusIcon className="w-4 h-4" />}
            data-tour="profile-education-add"
            className={`w-full sm:w-auto shrink-0 xeenaps-tour-target ${
              tourDemo?.highlightAddButton ? 'ring-4 ring-secondary scale-95' : ''
            }`}
          >
            Add Education
          </StandardButton>
        }
      >
        {displayEditingEntry && (
          <form
            onSubmit={(e) => {
              if (isDemo) {
                e.preventDefault();
                return;
              }
              void handleSaveEntry(e);
            }}
            className="rounded-xl border border-sky-200 bg-sky-50/40 p-4 sm:p-5 space-y-4"
          >
            <h4 className="text-base font-bold text-primary leading-snug">
              {displayEntries.some((x) => x.id === displayEditingEntry.id)
                ? 'Edit Education Entry'
                : 'New Education Entry'}
            </h4>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <FormField label="Level / Program" required>
                <FormDropdown
                  value={displayEditingEntry.level}
                  onChange={(val) =>
                    !isDemo &&
                    setEditingEntry((prev) => (prev ? { ...prev, level: val } : prev))
                  }
                  options={EDUCATION_LEVEL_OPTIONS}
                  placeholder="Select or type level"
                  allowCustom
                />
              </FormField>

              <FormField label="Degree / Title">
                <FormInput
                  surface="inset"
                  type="text"
                  value={displayEditingEntry.degree}
                  onChange={(e) =>
                    !isDemo &&
                    setEditingEntry((prev) => (prev ? { ...prev, degree: e.target.value } : prev))
                  }
                  placeholder="e.g. M.Sc., Ph.D., S.Kom."
                />
              </FormField>

              <FormField label="Institution" required>
                <FormInput
                  surface="inset"
                  type="text"
                  value={displayEditingEntry.institution}
                  onChange={(e) =>
                    !isDemo &&
                    setEditingEntry((prev) =>
                      prev ? { ...prev, institution: e.target.value } : prev
                    )
                  }
                  placeholder="e.g. Universitas Indonesia"
                />
              </FormField>

              <FormField label="Field of Study / Major">
                <FormInput
                  surface="inset"
                  type="text"
                  value={displayEditingEntry.major}
                  onChange={(e) =>
                    !isDemo &&
                    setEditingEntry((prev) => (prev ? { ...prev, major: e.target.value } : prev))
                  }
                  placeholder="e.g. Computer Science, Public Health"
                />
              </FormField>

              <div className="sm:col-span-2 grid grid-cols-1 sm:grid-cols-3 gap-4 min-w-0">
                <FormField label="Start Year">
                  <FormInput
                    surface="inset"
                    type="text"
                    inputMode="numeric"
                    value={displayEditingEntry.startYear}
                    onChange={(e) =>
                      !isDemo &&
                      setEditingEntry((prev) =>
                        prev ? { ...prev, startYear: e.target.value } : prev
                      )
                    }
                    placeholder="e.g. 2018"
                  />
                </FormField>

                <FormField label="Graduation / End Year">
                  <FormInput
                    surface="inset"
                    type="text"
                    value={displayEditingEntry.endYear}
                    onChange={(e) =>
                      !isDemo &&
                      setEditingEntry((prev) =>
                        prev ? { ...prev, endYear: e.target.value } : prev
                      )
                    }
                    placeholder="e.g. 2022 or Present"
                  />
                </FormField>

                <FormField label="Status">
                  <FormDropdown
                    value={displayEditingEntry.status || 'Graduated'}
                    onChange={(val) =>
                      !isDemo &&
                      setEditingEntry((prev) => (prev ? { ...prev, status: val } : prev))
                    }
                    options={EDUCATION_STATUS_OPTIONS}
                    placeholder="Select status"
                    allowCustom
                  />
                </FormField>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:flex sm:items-center sm:justify-end gap-2.5 pt-2">
              <StandardButton
                variant="secondary"
                onClick={() => !isDemo && setEditingEntry(null)}
              >
                Cancel
              </StandardButton>
              <StandardButton
                type="submit"
                variant="primary"
                disabled={displayIsSaving}
                className={tourDemo?.highlightSaveButton ? 'ring-4 ring-secondary scale-95' : ''}
              >
                {displayIsSaving ? 'Saving...' : 'Save Education'}
              </StandardButton>
            </div>
          </form>
        )}

        {displayEntries.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-6 text-center space-y-2">
            <AcademicCapIcon className="w-8 h-8 text-slate-400 mx-auto" />
            <p className="text-sm font-semibold text-slate-700">
              No education history recorded yet
            </p>
            <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
              Click Add Education to document your academic degrees for profile and CV generation.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {displayEntries.map((entry) => (
            <div
              key={entry.id}
              className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3"
            >
              <div className="space-y-1.5 min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="px-2.5 py-0.5 rounded-md bg-white border border-slate-200 text-primary text-xs font-bold">
                    {entry.level}
                  </span>
                  {entry.degree && (
                    <span className="px-2.5 py-0.5 rounded-md bg-sky-50 border border-sky-200 text-sky-800 text-xs font-semibold">
                      {entry.degree}
                    </span>
                  )}
                  {entry.status && (
                    <span className="px-2.5 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-semibold">
                      {entry.status}
                    </span>
                  )}
                </div>

                <h4
                  title={entry.institution}
                  className="text-base font-bold text-primary break-words leading-snug"
                >
                  {entry.institution}
                </h4>

                <p className="text-sm text-slate-600 break-words leading-relaxed">
                  {entry.major || 'General Studies'}
                  {(entry.startYear || entry.endYear) && (
                    <span className="font-mono text-slate-500">
                      {' · '}
                      {entry.startYear || '?'} – {entry.endYear || 'Present'}
                    </span>
                  )}
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto">
                <StandardButton
                  variant="outline"
                  onClick={() => handleOpenEdit(entry)}
                  icon={<PencilSquareIcon className="w-4 h-4" />}
                  className="flex-1 sm:flex-none px-3.5"
                >
                  Edit
                </StandardButton>
                <StandardButton
                  variant="danger"
                  onClick={() => void handleDeleteEntry(entry)}
                  icon={<TrashIcon className="w-4 h-4" />}
                  className="flex-1 sm:flex-none px-3.5"
                >
                  Delete
                </StandardButton>
              </div>
            </div>
          ))}
        </div>
      )}
      </FormSectionCard>
    </div>
  );
};

export default EducationHistorySection;
