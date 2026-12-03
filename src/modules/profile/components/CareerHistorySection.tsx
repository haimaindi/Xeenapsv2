import React, { useState } from 'react';
import {
  BriefcaseIcon,
  PencilSquareIcon,
  PlusIcon,
  TrashIcon,
} from '@heroicons/react/24/outline';
import { CareerEntry } from '@logic/types';
import { createSafeResearchId } from '@logic/services/TracerService';
import {
  deleteCareerFromSupabase,
  upsertCareerToSupabase,
} from '@logic/services/ProfileSupabaseService';
import { showXeenapsDeleteConfirm, showXeenapsToast } from '@logic/utils';
import {
  FormDropdown,
  FormField,
  FormInput,
  FormSectionCard,
  FormTextarea,
} from '@ui/components/common/FormComponents';
import { StandardButton } from '@ui/components/common/ButtonComponents';

export interface CareerTourDemoState {
  isActive: boolean;
  entries: CareerEntry[];
  editingEntry: CareerEntry | null;
  isSaving?: boolean;
  highlightAddButton?: boolean;
  highlightSaveButton?: boolean;
}

interface CareerHistorySectionProps {
  entries: CareerEntry[];
  onChange: (next: CareerEntry[]) => void;
  tourDemo?: CareerTourDemoState;
}

const CAREER_TYPE_OPTIONS = [
  'Academic / Faculty',
  'Research Fellow',
  'Full-time',
  'Part-time',
  'Visiting / Adjunct',
  'Leadership / Structural',
  'Consultancy',
];

const createEmptyCareer = (): CareerEntry => ({
  id: createSafeResearchId(),
  company: '',
  position: '',
  type: 'Academic / Faculty',
  startDate: '',
  endDate: '',
  location: '',
  description: '',
});

export const CareerHistorySection: React.FC<CareerHistorySectionProps> = ({
  entries,
  onChange,
  tourDemo,
}) => {
  const [editingEntry, setEditingEntry] = useState<CareerEntry | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const isDemo = Boolean(tourDemo?.isActive);
  const displayEntries = isDemo && tourDemo ? tourDemo.entries : entries;
  const displayEditingEntry = isDemo && tourDemo ? tourDemo.editingEntry : editingEntry;
  const displayIsSaving = isDemo && tourDemo ? Boolean(tourDemo.isSaving) : isSaving;

  const handleOpenAdd = () => {
    setEditingEntry(createEmptyCareer());
  };

  const handleOpenEdit = (entry: CareerEntry) => {
    setEditingEntry({ ...entry });
  };

  const handleSaveEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingEntry) return;

    if (!editingEntry.position.trim() || !editingEntry.company.trim()) {
      showXeenapsToast('warning', 'Please enter both Position / Role and Institution / Organization.');
      return;
    }

    setIsSaving(true);
    try {
      const payload: CareerEntry = {
        ...editingEntry,
        position: editingEntry.position.trim(),
        company: editingEntry.company.trim(),
        type: editingEntry.type.trim(),
        startDate: editingEntry.startDate.trim(),
        endDate: editingEntry.endDate.trim(),
        location: editingEntry.location.trim(),
        description: editingEntry.description.trim(),
      };

      const ok = await upsertCareerToSupabase(payload);
      if (!ok) {
        showXeenapsToast('error', 'Failed to save career entry.');
        return;
      }

      const exists = entries.some((item) => item.id === payload.id);
      const next = exists
        ? entries.map((item) => (item.id === payload.id ? payload : item))
        : [payload, ...entries];

      onChange(next);
      setEditingEntry(null);
      showXeenapsToast('success', 'Career journey updated.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteEntry = async (entry: CareerEntry) => {
    const confirmed = await showXeenapsDeleteConfirm(1);
    if (!confirmed) return;

    const ok = await deleteCareerFromSupabase(entry.id);
    if (!ok) {
      showXeenapsToast('error', 'Failed to delete career entry.');
      return;
    }
    onChange(entries.filter((item) => item.id !== entry.id));
    if (editingEntry?.id === entry.id) {
      setEditingEntry(null);
    }
    showXeenapsToast('success', 'Career entry removed.');
  };

  return (
    <div data-tour="profile-career-section" className="xeenaps-tour-target">
      <FormSectionCard
        title="Career Journey"
        actions={
          <StandardButton
            variant="primary"
            onClick={handleOpenAdd}
            icon={<PlusIcon className="w-4 h-4" />}
            data-tour="profile-career-add"
            className={`w-full sm:w-auto shrink-0 xeenaps-tour-target ${
              tourDemo?.highlightAddButton ? 'ring-4 ring-secondary scale-95' : ''
            }`}
          >
            Add Career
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
                ? 'Edit Career Entry'
                : 'New Career Entry'}
            </h4>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <FormField label="Position / Role" required>
                <FormInput
                  surface="inset"
                  type="text"
                  value={displayEditingEntry.position}
                  onChange={(e) =>
                    !isDemo &&
                    setEditingEntry((prev) => (prev ? { ...prev, position: e.target.value } : prev))
                  }
                  placeholder="e.g. Associate Professor, Senior Researcher"
                />
              </FormField>

              <FormField label="Institution / Organization" required>
                <FormInput
                  surface="inset"
                  type="text"
                  value={displayEditingEntry.company}
                  onChange={(e) =>
                    !isDemo &&
                    setEditingEntry((prev) => (prev ? { ...prev, company: e.target.value } : prev))
                  }
                  placeholder="e.g. Faculty of Engineering, Universitas Indonesia"
                />
              </FormField>

              <FormField label="Appointment Type">
                <FormDropdown
                  value={displayEditingEntry.type}
                  onChange={(val) =>
                    !isDemo &&
                    setEditingEntry((prev) => (prev ? { ...prev, type: val } : prev))
                  }
                  options={CAREER_TYPE_OPTIONS}
                  placeholder="Select or type role type"
                  allowCustom
                />
              </FormField>

              <FormField label="Location">
                <FormInput
                  surface="inset"
                  type="text"
                  value={displayEditingEntry.location}
                  onChange={(e) =>
                    !isDemo &&
                    setEditingEntry((prev) => (prev ? { ...prev, location: e.target.value } : prev))
                  }
                  placeholder="e.g. Jakarta, Indonesia"
                />
              </FormField>

              <FormField label="Start Date / Year">
                <FormInput
                  surface="inset"
                  type="text"
                  value={displayEditingEntry.startDate}
                  onChange={(e) =>
                    !isDemo &&
                    setEditingEntry((prev) =>
                      prev ? { ...prev, startDate: e.target.value } : prev
                    )
                  }
                  placeholder="e.g. 2020-01 or 2020"
                />
              </FormField>

              <FormField label="End Date / Year">
                <FormInput
                  surface="inset"
                  type="text"
                  value={displayEditingEntry.endDate}
                  onChange={(e) =>
                    !isDemo &&
                    setEditingEntry((prev) => (prev ? { ...prev, endDate: e.target.value } : prev))
                  }
                  placeholder="e.g. 2024-06 or Present"
                />
              </FormField>
            </div>

            <FormField label="Key Responsibilities / Summary">
              <FormTextarea
                surface="inset"
                rows={3}
                value={displayEditingEntry.description}
                onChange={(e) =>
                  !isDemo &&
                  setEditingEntry((prev) =>
                    prev ? { ...prev, description: e.target.value } : prev
                  )
                }
                placeholder="Brief summary of responsibilities, research leadership, or teaching focus..."
              />
            </FormField>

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
                {displayIsSaving ? 'Saving...' : 'Save Career'}
              </StandardButton>
            </div>
          </form>
        )}

        {displayEntries.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-6 text-center space-y-2">
            <BriefcaseIcon className="w-8 h-8 text-slate-400 mx-auto" />
            <p className="text-sm font-semibold text-slate-700">
              No career journey entries recorded yet
            </p>
            <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
              Click Add Career to track your academic roles, research positions, and institutional appointments.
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
                  {entry.type && (
                    <span className="px-2.5 py-0.5 rounded-md bg-white border border-slate-200 text-primary text-xs font-semibold">
                      {entry.type}
                    </span>
                  )}
                  {(entry.startDate || entry.endDate) && (
                    <span className="px-2.5 py-0.5 rounded-md bg-slate-100 text-slate-600 font-mono text-xs font-semibold">
                      {entry.startDate || '?'} – {entry.endDate || 'Present'}
                    </span>
                  )}
                </div>

                <h4
                  title={entry.position}
                  className="text-base font-bold text-primary break-words leading-snug"
                >
                  {entry.position}
                </h4>

                <p
                  title={entry.company}
                  className="text-sm font-medium text-slate-700 break-words leading-snug"
                >
                  {entry.company}
                  {entry.location ? ` · ${entry.location}` : ''}
                </p>

                {entry.description && (
                  <p className="text-sm text-slate-600 leading-relaxed pt-1 break-words max-w-prose">
                    {entry.description}
                  </p>
                )}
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

export default CareerHistorySection;
