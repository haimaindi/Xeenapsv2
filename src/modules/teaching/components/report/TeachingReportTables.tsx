import React, { useEffect, useState } from 'react';
import { formatTeachingDate, getTeachingStatusClass } from '../../utils/teachingHelpers';
import {
  formatMinutesDuration,
  TeachingReportAggregation,
  TeachingReportIndicatorKey,
} from '../../utils/teachingReportAggregator';

interface TeachingReportTablesProps {
  aggregation: TeachingReportAggregation;
  selectedIndicators: TeachingReportIndicatorKey[];
  showCourseMatrix: boolean;
  showSessionLog: boolean;
  onOpenSession: (sessionId: string) => void;
  dataTour?: string;
}

export const TeachingReportTables: React.FC<TeachingReportTablesProps> = ({
  aggregation,
  selectedIndicators,
  showCourseMatrix,
  showSessionLog,
  onOpenSession,
  dataTour,
}) => {
  const [activeTab, setActiveTab] = useState<'courses' | 'sessions'>(
    showCourseMatrix ? 'courses' : 'sessions'
  );

  useEffect(() => {
    if (activeTab === 'courses' && !showCourseMatrix && showSessionLog) {
      setActiveTab('sessions');
    } else if (activeTab === 'sessions' && !showSessionLog && showCourseMatrix) {
      setActiveTab('courses');
    }
  }, [activeTab, showCourseMatrix, showSessionLog]);

  if (!showCourseMatrix && !showSessionLog) {
    return null;
  }

  const hasInd = (key: TeachingReportIndicatorKey) =>
    selectedIndicators.includes(key);

  return (
    <div
      data-tour={dataTour}
      className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm"
    >
      <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap bg-white p-1 rounded-xl border border-slate-200 gap-1">
          {showCourseMatrix && (
            <button
              type="button"
              onClick={() => setActiveTab('courses')}
              className={`min-h-11 sm:min-h-10 px-4 py-2 rounded-lg text-sm font-semibold transition-colors cursor-pointer ${
                activeTab === 'courses'
                  ? 'bg-primary text-white'
                  : 'text-slate-600 hover:text-primary'
              }`}
            >
              Course Summary ({aggregation.courses.length})
            </button>
          )}
          {showSessionLog && (
            <button
              type="button"
              onClick={() => setActiveTab('sessions')}
              className={`min-h-11 sm:min-h-10 px-4 py-2 rounded-lg text-sm font-semibold transition-colors cursor-pointer ${
                activeTab === 'sessions'
                  ? 'bg-primary text-white'
                  : 'text-slate-600 hover:text-primary'
              }`}
            >
              Session Log ({aggregation.sessions.length})
            </button>
          )}
        </div>

        <span className="text-xs font-normal tabular-nums text-slate-500">
          {selectedIndicators.length} indicator
          {selectedIndicators.length === 1 ? '' : 's'} active
        </span>
      </div>

      {activeTab === 'courses' && showCourseMatrix && (
        <div className="overflow-x-auto">
          {aggregation.courses.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              No course records matched the active filters.
            </div>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-primary">
                  <th className="px-3.5 py-3">No</th>
                  <th className="px-3.5 py-3">Course &amp; Class</th>
                  {hasInd('academicContext') && (
                    <th className="px-3.5 py-3">Term &amp; Institution</th>
                  )}
                  {hasInd('courseClassification') && (
                    <th className="px-3.5 py-3">Level &amp; Role</th>
                  )}
                  {hasInd('credits') && (
                    <th className="px-3.5 py-3 text-right">Credits (T/P/Tot)</th>
                  )}
                  {hasInd('sessions') && (
                    <th className="px-3.5 py-3 text-right">Sessions</th>
                  )}
                  {hasInd('hours') && (
                    <th className="px-3.5 py-3 text-right">Hours (Act / Pln)</th>
                  )}
                  {hasInd('attendance') && (
                    <th className="px-3.5 py-3 text-right">Avg Attendance</th>
                  )}
                  {hasInd('evidence') && (
                    <th className="px-3.5 py-3">SK &amp; Evidence</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {aggregation.courses.map((course, idx) => (
                  <tr key={course.courseKey} className="hover:bg-slate-50 transition-colors">
                    <td className="px-3.5 py-3 align-top font-normal tabular-nums text-slate-500">
                      {idx + 1}
                    </td>

                    <td className="px-3.5 py-3 align-top">
                      <div className="space-y-0.5">
                        <p className="font-bold text-slate-900">
                          {course.courseTitle}
                        </p>
                        <p className="text-xs font-normal text-slate-500">
                          {[course.courseCode, course.classGroup]
                            .filter(Boolean)
                            .join(' · ') || '-'}
                        </p>
                      </div>
                    </td>

                    {hasInd('academicContext') && (
                      <td className="px-3.5 py-3 align-top">
                        <div className="space-y-0.5">
                          <p className="font-normal tabular-nums text-slate-700">
                            {[course.academicYear, course.semester]
                              .filter(Boolean)
                              .join(' · ') || '-'}
                          </p>
                          <p className="text-xs text-slate-500">
                            {[course.institution, course.program]
                              .filter(Boolean)
                              .join(' · ') || '-'}
                          </p>
                        </div>
                      </td>
                    )}

                    {hasInd('courseClassification') && (
                      <td className="px-3.5 py-3 align-top">
                        <div className="space-y-0.5">
                          <p className="font-semibold text-primary">{course.role}</p>
                          <p className="text-xs text-slate-500">
                            {[course.educationLevel, course.courseType]
                              .filter(Boolean)
                              .join(' · ')}
                          </p>
                        </div>
                      </td>
                    )}

                    {hasInd('credits') && (
                      <td className="px-3.5 py-3 align-top text-right font-normal tabular-nums">
                        <span className="text-primary">{course.totalCredits}</span>
                        <span className="block text-xs text-slate-500">
                          {course.theoryCredits}T / {course.practicalCredits}P
                        </span>
                      </td>
                    )}

                    {hasInd('sessions') && (
                      <td className="px-3.5 py-3 align-top text-right font-normal tabular-nums">
                        <span className="text-slate-800">
                          {course.completedSessions}/{course.totalSessions}
                        </span>
                        <span className="block text-xs text-slate-500">
                          {course.realizationPct}%
                        </span>
                      </td>
                    )}

                    {hasInd('hours') && (
                      <td className="px-3.5 py-3 align-top text-right font-normal tabular-nums">
                        <span className="text-slate-800">{course.actualHours}h</span>
                        <span className="block text-xs text-slate-500">
                          Plan: {course.plannedHours}h
                        </span>
                      </td>
                    )}

                    {hasInd('attendance') && (
                      <td className="px-3.5 py-3 align-top text-right font-normal tabular-nums">
                        <span className="text-slate-800">
                          {course.averageAttendancePct}%
                        </span>
                        <span className="block text-xs text-slate-500">
                          {course.attendanceTrackedSessions} tracked
                        </span>
                      </td>
                    )}

                    {hasInd('evidence') && (
                      <td className="px-3.5 py-3 align-top">
                        <div className="space-y-1">
                          <p className="text-xs font-normal text-slate-700 truncate max-w-xs">
                            {course.skReferences.length > 0
                              ? course.skReferences.join(', ')
                              : 'No SK'}
                          </p>
                          <span
                            className={`inline-flex items-center px-2.5 py-0.5 rounded-md border text-xs font-normal tabular-nums ${
                              course.evidenceReadinessPct >= 80
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : course.evidenceReadinessPct >= 40
                                ? 'bg-amber-50 text-amber-800 border-amber-200'
                                : 'bg-rose-50 text-rose-700 border-rose-200'
                            }`}
                          >
                            {course.evidenceChecksCompleted}/{course.evidenceChecksTotal} ({course.evidenceReadinessPct}%)
                          </span>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {activeTab === 'sessions' && showSessionLog && (
        <div className="overflow-x-auto">
          {aggregation.sessions.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              No session records matched the active filters.
            </div>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-primary">
                  <th className="px-3.5 py-3">Date &amp; Mtg</th>
                  <th className="px-3.5 py-3">Course</th>
                  {hasInd('academicContext') && (
                    <th className="px-3.5 py-3">Context</th>
                  )}
                  {hasInd('courseClassification') && (
                    <th className="px-3.5 py-3">Role &amp; Mode</th>
                  )}
                  {hasInd('hours') && (
                    <th className="px-3.5 py-3">Time &amp; Duration</th>
                  )}
                  {hasInd('pedagogy') && (
                    <th className="px-3.5 py-3">Topic &amp; Method</th>
                  )}
                  {hasInd('attendance') && (
                    <th className="px-3.5 py-3 text-right">Attendance</th>
                  )}
                  {hasInd('evidence') && (
                    <th className="px-3.5 py-3">Evidence</th>
                  )}
                  {hasInd('reflection') && (
                    <th className="px-3.5 py-3">Obstacles &amp; Reflection</th>
                  )}
                  <th className="px-3.5 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {aggregation.sessions.map((row) => {
                  const s = row.item;
                  return (
                    <tr
                      key={s.id}
                      onClick={() => onOpenSession(s.id)}
                      className="hover:bg-slate-50 transition-colors cursor-pointer"
                    >
                      <td className="px-3.5 py-3 align-top font-normal tabular-nums whitespace-nowrap">
                        <p className="text-slate-800">
                          {formatTeachingDate(s.teachingDate)}
                        </p>
                        <p className="text-xs text-slate-500">Mtg {s.meetingNo || 1}</p>
                      </td>

                      <td className="px-3.5 py-3 align-top">
                        <p className="font-bold text-slate-900">
                          {s.courseTitle || s.label || 'Untitled Course'}
                        </p>
                        <p className="text-xs font-normal text-slate-500">
                          {[s.courseCode, s.classGroup].filter(Boolean).join(' · ') || '-'}
                        </p>
                      </td>

                      {hasInd('academicContext') && (
                        <td className="px-3.5 py-3 align-top">
                          <p className="font-normal text-slate-700 tabular-nums">
                            {[s.academicYear, s.semester].filter(Boolean).join(' · ') || '-'}
                          </p>
                          <p className="text-xs text-slate-500">
                            {s.institution || '-'}
                          </p>
                        </td>
                      )}

                      {hasInd('courseClassification') && (
                        <td className="px-3.5 py-3 align-top">
                          <p className="font-semibold text-primary">{s.role}</p>
                          <p className="text-xs text-slate-500">{s.mode}</p>
                        </td>
                      )}

                      {hasInd('hours') && (
                        <td className="px-3.5 py-3 align-top font-normal tabular-nums whitespace-nowrap">
                          <p className="text-slate-800">
                            {s.actualStartTime && s.actualEndTime
                              ? `${s.actualStartTime} - ${s.actualEndTime}`
                              : `${s.startTime} - ${s.endTime}`}
                          </p>
                          <p className="text-xs text-slate-500">
                            {formatMinutesDuration(row.actualMinutes)}
                            {!row.hasRecordedActualTime && row.actualMinutes > 0
                              ? ' (plan)'
                              : ''}
                          </p>
                        </td>
                      )}

                      {hasInd('pedagogy') && (
                        <td className="px-3.5 py-3 align-top max-w-xs">
                          <p className="font-medium text-slate-800 line-clamp-2">
                            {s.topic || s.label || '-'}
                          </p>
                          <p className="text-xs text-slate-500">
                            {[s.method, s.assignmentType !== 'None' ? s.assignmentType : '']
                              .filter(Boolean)
                              .join(' · ')}
                          </p>
                        </td>
                      )}

                      {hasInd('attendance') && (
                        <td className="px-3.5 py-3 align-top text-right font-normal tabular-nums whitespace-nowrap">
                          {row.hasAttendanceData ? (
                            <>
                              <p className="text-slate-800">
                                {s.totalStudentsPresent || 0}/{s.plannedStudents || 0}
                              </p>
                              <p className="text-xs text-slate-500">{row.attendanceRatePct}%</p>
                            </>
                          ) : (
                            <span className="text-slate-400">-</span>
                          )}
                        </td>
                      )}

                      {hasInd('evidence') && (
                        <td className="px-3.5 py-3 align-top whitespace-nowrap">
                          <p className="text-xs font-normal text-slate-700">
                            {s.skReference || 'No SK'}
                          </p>
                          <p className="text-xs text-slate-500 font-normal tabular-nums">
                            {row.evidenceCount}/5 items
                          </p>
                        </td>
                      )}

                      {hasInd('reflection') && (
                        <td className="px-3.5 py-3 align-top max-w-xs">
                          <p className="text-xs text-slate-700 line-clamp-2">
                            {row.cleanReflection || row.cleanProblems || '-'}
                          </p>
                        </td>
                      )}

                      <td className="px-3.5 py-3 align-top whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-lg border text-xs font-semibold ${getTeachingStatusClass(
                            s.status
                          )}`}
                        >
                          {s.status}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      )}
    </div>
  );
};

export default TeachingReportTables;
