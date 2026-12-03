import React from 'react';
import { SessionMode, TeachingItem } from '@logic/types';
import { FormDropdown, FormField } from '@ui/components/common/FormComponents';
import {
  COLOR_IDENTITY_SWATCHES,
  SEMESTER_OPTIONS,
  SESSION_MODE_OPTIONS,
} from '../utils/teachingHelpers';

interface TeachingScheduleTabProps {
  formState: TeachingItem;
  onUpdateField: <K extends keyof TeachingItem>(field: K, value: TeachingItem[K]) => void;
  hasAttemptedSubmit: boolean;
  disabled?: boolean;
}

const inputBaseClass =
  'w-full min-w-0 min-h-11 px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50/80 text-base font-normal text-slate-800 placeholder:text-slate-400 placeholder:font-normal focus:outline-none focus:bg-white focus:border-primary focus:ring-2 focus:ring-primary/10 transition-colors disabled:opacity-50';

const insetInputClass =
  'w-full min-w-0 min-h-11 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-base font-normal text-slate-800 placeholder:text-slate-400 placeholder:font-normal focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/10 transition-colors disabled:opacity-50';

export const TeachingScheduleTab: React.FC<TeachingScheduleTabProps> = ({
  formState,
  onUpdateField,
  hasAttemptedSubmit,
  disabled = false,
}) => {
  const labelInvalid = hasAttemptedSubmit && !formState.label.trim();
  const dateInvalid = hasAttemptedSubmit && !formState.teachingDate.trim();
  const startTimeInvalid = hasAttemptedSubmit && !formState.startTime.trim();
  const endTimeInvalid =
    hasAttemptedSubmit &&
    (!formState.endTime.trim() ||
      (Boolean(formState.startTime) && formState.endTime < formState.startTime));

  return (
    <div className="space-y-6">
      {/* Section 1: Session Identity & Time Plan */}
      <div data-tour="teaching-schedule-identity" className="space-y-4">
        <h3 className="text-lg font-bold text-primary leading-snug border-b border-slate-100 pb-2.5">
          Session Identity &amp; Time Plan
        </h3>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          <FormField
            label="Session Label"
            required
            error={labelInvalid ? 'Session Label is required.' : false}
            className="lg:col-span-6 min-w-0"
          >
            <input
              type="text"
              value={formState.label}
              onChange={(e) => onUpdateField('label', e.target.value)}
              placeholder="e.g. Week 04 Lecture, Midterm Review Session"
              disabled={disabled}
              className={inputBaseClass}
            />
          </FormField>

          <FormField
            label="Session Date"
            required
            error={dateInvalid ? 'Session Date is required.' : false}
            className="lg:col-span-2 min-w-0"
          >
            <input
              type="date"
              value={formState.teachingDate}
              onChange={(e) => onUpdateField('teachingDate', e.target.value)}
              disabled={disabled}
              className={`${inputBaseClass} tabular-nums`}
            />
          </FormField>

          <FormField
            label="Start Time"
            required
            error={startTimeInvalid ? 'Start Time is required.' : false}
            className="lg:col-span-2 min-w-0"
          >
            <input
              type="time"
              value={formState.startTime}
              onChange={(e) => onUpdateField('startTime', e.target.value)}
              disabled={disabled}
              className={`${inputBaseClass} tabular-nums`}
            />
          </FormField>

          <FormField
            label="End Time"
            required
            error={
              endTimeInvalid
                ? 'End Time must be at or after Start Time.'
                : false
            }
            className="lg:col-span-2 min-w-0"
          >
            <input
              type="time"
              value={formState.endTime}
              onChange={(e) => onUpdateField('endTime', e.target.value)}
              disabled={disabled}
              className={`${inputBaseClass} tabular-nums`}
            />
          </FormField>
        </div>

        <FormField label="Color Identity">
          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            {COLOR_IDENTITY_SWATCHES.map((swatch) => {
              const isSelected =
                (formState.eventColor || '#004A74').toUpperCase() ===
                swatch.value.toUpperCase();
              return (
                <button
                  key={swatch.value}
                  type="button"
                  onClick={() => onUpdateField('eventColor', swatch.value)}
                  disabled={disabled}
                  className={`inline-flex items-center justify-center gap-2 min-h-11 sm:min-h-10 px-3.5 py-2 rounded-xl border text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50 ${
                    isSelected
                      ? 'bg-primary text-white border-primary shadow-sm'
                      : 'bg-white text-slate-700 border-slate-200 hover:border-primary'
                  }`}
                >
                  <span
                    className={`w-2.5 h-2.5 rounded-full shrink-0 ${swatch.dotClass} ${
                      isSelected ? 'ring-2 ring-white' : ''
                    }`}
                  />
                  <span>{swatch.label}</span>
                </button>
              );
            })}
          </div>
        </FormField>
      </div>

      {/* Section 2: Institutional & Academic Context */}
      <div
        data-tour="teaching-schedule-context"
        className="bg-slate-50/50 p-4 sm:p-5 rounded-2xl border border-slate-200/70 space-y-4"
      >
        <h3 className="text-lg font-bold text-primary leading-snug">
          Institution &amp; Academic Context
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <FormField label="Institution" className="min-w-0">
            <input
              type="text"
              value={formState.institution}
              onChange={(e) => onUpdateField('institution', e.target.value)}
              placeholder="e.g. Universitas Indonesia"
              disabled={disabled}
              className={insetInputClass}
            />
          </FormField>

          <FormField label="Faculty" className="min-w-0">
            <input
              type="text"
              value={formState.faculty}
              onChange={(e) => onUpdateField('faculty', e.target.value)}
              placeholder="e.g. Faculty of Medicine"
              disabled={disabled}
              className={insetInputClass}
            />
          </FormField>

          <FormField label="Study Program" className="min-w-0">
            <input
              type="text"
              value={formState.program}
              onChange={(e) => onUpdateField('program', e.target.value)}
              placeholder="e.g. Biomedical Engineering"
              disabled={disabled}
              className={insetInputClass}
            />
          </FormField>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <FormField label="Academic Year" className="min-w-0">
            <input
              type="text"
              value={formState.academicYear}
              onChange={(e) => onUpdateField('academicYear', e.target.value)}
              placeholder="e.g. 2026/2027"
              disabled={disabled}
              className={`${insetInputClass} tabular-nums`}
            />
          </FormField>

          <FormField label="Semester" className="min-w-0">
            <FormDropdown
              value={formState.semester}
              onChange={(val) => onUpdateField('semester', val)}
              options={SEMESTER_OPTIONS}
              placeholder="Select semester"
              allowCustom
              disabled={disabled}
            />
          </FormField>

          <FormField label="Class Group" className="min-w-0">
            <input
              type="text"
              value={formState.classGroup}
              onChange={(e) => onUpdateField('classGroup', e.target.value)}
              placeholder="e.g. Class A, Regular B"
              disabled={disabled}
              className={insetInputClass}
            />
          </FormField>

          <FormField label="Meeting Number" className="min-w-0">
            <input
              type="number"
              min={1}
              value={formState.meetingNo || ''}
              onChange={(e) =>
                onUpdateField(
                  'meetingNo',
                  Math.max(1, parseInt(e.target.value, 10) || 1)
                )
              }
              placeholder="e.g. 1"
              disabled={disabled}
              className={`${insetInputClass} tabular-nums`}
            />
          </FormField>
        </div>
      </div>

      {/* Section 3: Delivery & Capacity */}
      <div data-tour="teaching-schedule-delivery" className="space-y-4">
        <h3 className="text-lg font-bold text-primary leading-snug border-b border-slate-100 pb-2.5">
          Delivery Mode &amp; Venue
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
          <FormField label="Session Mode" className="md:col-span-3 min-w-0">
            <FormDropdown
              value={formState.mode}
              onChange={(val) => onUpdateField('mode', val as SessionMode)}
              options={SESSION_MODE_OPTIONS}
              placeholder="Select mode"
              allowCustom={false}
              disabled={disabled}
            />
          </FormField>

          <FormField label="Planned Students" className="md:col-span-3 min-w-0">
            <input
              type="number"
              min={0}
              value={formState.plannedStudents ?? 0}
              onChange={(e) =>
                onUpdateField(
                  'plannedStudents',
                  Math.max(0, parseInt(e.target.value, 10) || 0)
                )
              }
              placeholder="e.g. 40"
              disabled={disabled}
              className={`${inputBaseClass} tabular-nums`}
            />
          </FormField>

          <FormField
            label="Location / Venue / Meeting Link"
            className="md:col-span-6 min-w-0"
          >
            <input
              type="text"
              value={formState.location}
              onChange={(e) => onUpdateField('location', e.target.value)}
              placeholder="e.g. Room B-302 or https://meet.google.com/..."
              disabled={disabled}
              className={inputBaseClass}
            />
          </FormField>
        </div>
      </div>
    </div>
  );
};

export default TeachingScheduleTab;
