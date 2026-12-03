import React from 'react';
import { ExternalLink } from 'lucide-react';
import { AssignmentType, TeachingItem } from '@logic/types';
import { FormAutoTextarea, FormDropdown, FormField } from '@ui/components/common/FormComponents';
import { TeachingRichTextarea } from './TeachingRichTextarea';
import {
  ASSIGNMENT_TYPE_OPTIONS,
  calculateActualDuration,
  calculateAttendancePercentage,
  isSafeHttpUrl,
  normalizeTeachingUrl,
} from '../utils/teachingHelpers';

interface TeachingReportTabProps {
  formState: TeachingItem;
  onUpdateField: <K extends keyof TeachingItem>(field: K, value: TeachingItem[K]) => void;
  disabled?: boolean;
}

const inputBaseClass =
  'w-full min-w-0 min-h-11 px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50/80 text-base font-normal text-slate-800 placeholder:text-slate-400 placeholder:font-normal focus:outline-none focus:bg-white focus:border-primary focus:ring-2 focus:ring-primary/10 transition-colors disabled:opacity-50';

const insetInputClass =
  'w-full min-w-0 min-h-11 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-base font-normal text-slate-800 placeholder:text-slate-400 placeholder:font-normal focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/10 transition-colors disabled:opacity-50';

export const TeachingReportTab: React.FC<TeachingReportTabProps> = ({
  formState,
  onUpdateField,
  disabled = false,
}) => {
  const computedDuration = calculateActualDuration(
    formState.actualStartTime,
    formState.actualEndTime
  );

  const computedAttendancePct = calculateAttendancePercentage(
    formState.totalStudentsPresent,
    formState.plannedStudents
  );

  const normalizedAttendanceUrl = formState.attendanceListLink
    ? normalizeTeachingUrl(formState.attendanceListLink)
    : '';
  const canOpenAttendanceUrl =
    Boolean(normalizedAttendanceUrl) && isSafeHttpUrl(normalizedAttendanceUrl);

  const actualTimeInvalid =
    Boolean(formState.actualStartTime && formState.actualEndTime) &&
    formState.actualEndTime! < formState.actualStartTime!;

  return (
    <div className="space-y-6">
      {/* Section 1: Execution & Realization */}
      <div data-tour="teaching-report-execution" className="space-y-4">
        <h3 className="text-lg font-bold text-primary leading-snug border-b border-slate-100 pb-2.5">
          Execution &amp; Realization
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-start">
          <FormField label="Actual Start Time" className="min-w-0">
            <input
              type="time"
              value={formState.actualStartTime || ''}
              onChange={(e) => onUpdateField('actualStartTime', e.target.value)}
              disabled={disabled}
              className={`${inputBaseClass} tabular-nums`}
            />
          </FormField>

          <FormField
            label="Actual End Time"
            error={
              actualTimeInvalid
                ? 'Actual End Time cannot be earlier than Actual Start Time.'
                : false
            }
            className="min-w-0"
          >
            <input
              type="time"
              value={formState.actualEndTime || ''}
              onChange={(e) => onUpdateField('actualEndTime', e.target.value)}
              disabled={disabled}
              className={`${inputBaseClass} tabular-nums`}
            />
          </FormField>

          <FormField label="Actual Duration" className="min-w-0">
            <div className="w-full min-h-11 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-100/70 text-base font-normal tabular-nums text-primary flex items-center">
              {computedDuration || 'Not calculated'}
            </div>
          </FormField>
        </div>
      </div>

      {/* Section 2: Attendance Tracking */}
      <div
        data-tour="teaching-report-attendance"
        className="bg-slate-50/50 p-4 sm:p-5 rounded-2xl border border-slate-200/70 space-y-4"
      >
        <h3 className="text-lg font-bold text-primary leading-snug">
          Attendance Tracking
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
          <FormField label="Actual Student Attendance" className="md:col-span-3 min-w-0">
            <input
              type="number"
              min={0}
              value={formState.totalStudentsPresent ?? 0}
              onChange={(e) =>
                onUpdateField(
                  'totalStudentsPresent',
                  Math.max(0, parseInt(e.target.value, 10) || 0)
                )
              }
              placeholder="e.g. 42"
              disabled={disabled}
              className={`${insetInputClass} tabular-nums`}
            />
          </FormField>

          <FormField label="Attendance Percentage" className="md:col-span-3 min-w-0">
            <div className="w-full min-h-11 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-100 text-base font-normal tabular-nums text-primary flex items-center">
              {formState.plannedStudents > 0
                ? `${computedAttendancePct}% (${formState.totalStudentsPresent || 0}/${formState.plannedStudents})`
                : `${computedAttendancePct}% (Set Planned Students)`}
            </div>
          </FormField>

          <FormField label="Attendance List Reference / URL" className="md:col-span-6 min-w-0">
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <input
                type="text"
                value={formState.attendanceListLink || ''}
                onChange={(e) => onUpdateField('attendanceListLink', e.target.value)}
                placeholder="e.g. https://attendance.university.ac.id/sheet"
                disabled={disabled}
                className={`flex-1 ${insetInputClass}`}
              />
              {canOpenAttendanceUrl && (
                <a
                  href={normalizedAttendanceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 min-h-11 px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:border-primary text-primary text-sm font-semibold transition-colors shrink-0"
                >
                  <ExternalLink className="w-4 h-4 shrink-0" />
                  <span>Open Link</span>
                </a>
              )}
            </div>
          </FormField>
        </div>
      </div>

      {/* Section 3: Evaluation & Reflection */}
      <div data-tour="teaching-report-reflection" className="space-y-4">
        <h3 className="text-lg font-bold text-primary leading-snug border-b border-slate-100 pb-2.5">
          Evaluation, Obstacles &amp; Lecturer Reflection
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
          <FormField label="Assignment Plan" className="md:col-span-4 min-w-0">
            <FormDropdown
              value={formState.assignmentType}
              onChange={(val) =>
                onUpdateField('assignmentType', val as AssignmentType)
              }
              options={ASSIGNMENT_TYPE_OPTIONS}
              placeholder="Select assignment plan"
              allowCustom={false}
              disabled={disabled}
            />
          </FormField>

          <FormField label="Assessment Criteria" className="md:col-span-8 min-w-0">
            <FormAutoTextarea
              value={formState.assessmentCriteria}
              onChange={(val) => onUpdateField('assessmentCriteria', val)}
              placeholder="Define rubric, grading weights, or evaluation indicators..."
              disabled={disabled}
            />
          </FormField>
        </div>

        <FormField label="Obstacles &amp; Problems">
          <TeachingRichTextarea
            value={formState.problems || ''}
            onChange={(val) => onUpdateField('problems', val)}
            placeholder="Record technical, operational, or pedagogical obstacles encountered during the session..."
            disabled={disabled}
          />
        </FormField>

        <FormField label="Lecturer Self Reflection">
          <TeachingRichTextarea
            value={formState.reflection || ''}
            onChange={(val) => onUpdateField('reflection', val)}
            placeholder="Document reflection notes and improvements for upcoming meetings..."
            disabled={disabled}
          />
        </FormField>
      </div>
    </div>
  );
};

export default TeachingReportTab;
