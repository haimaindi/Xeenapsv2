import {
  CourseType,
  EducationLevel,
  SessionMode,
  SessionStatus,
  TeachingItem,
  TeachingRole,
} from '@logic/types';
import {
  calculateAttendancePercentage,
  getLocalDateStr,
  stripTeachingHtml,
  timeToMinutes,
} from './teachingHelpers';

export type TeachingReportPeriodPreset =
  | 'this_month'
  | 'last_6_months'
  | 'this_year'
  | 'all_time'
  | 'custom';

export type TeachingReportSectionKey =
  | 'kpi'
  | 'charts'
  | 'courseMatrix'
  | 'sessionLog';

export type TeachingReportIndicatorKey =
  | 'credits'
  | 'sessions'
  | 'hours'
  | 'attendance'
  | 'academicContext'
  | 'courseClassification'
  | 'pedagogy'
  | 'evidence'
  | 'reflection';

export interface TeachingReportSectionMeta {
  key: TeachingReportSectionKey;
  label: string;
}

export interface TeachingReportIndicatorMeta {
  key: TeachingReportIndicatorKey;
  label: string;
}

export const TEACHING_REPORT_SECTIONS: TeachingReportSectionMeta[] = [
  { key: 'kpi', label: 'KPI Summary' },
  { key: 'charts', label: 'Visual Analytics' },
  { key: 'courseMatrix', label: 'Course Workload Summary' },
  { key: 'sessionLog', label: 'Session Execution Log' },
];

export const TEACHING_REPORT_INDICATORS: TeachingReportIndicatorMeta[] = [
  { key: 'credits', label: 'Credits (Theory / Practical / Total)' },
  { key: 'sessions', label: 'Session Realization' },
  { key: 'hours', label: 'Teaching Hours (Planned vs. Actual)' },
  { key: 'attendance', label: 'Student Attendance & Rate' },
  { key: 'academicContext', label: 'Institution, Program & Term' },
  { key: 'courseClassification', label: 'Role, Course Type & Level' },
  { key: 'pedagogy', label: 'Topic, Method & Assessment' },
  { key: 'evidence', label: 'SK Reference & Evidence' },
  { key: 'reflection', label: 'Obstacles & Reflection' },
];

export const ALL_SECTION_KEYS: TeachingReportSectionKey[] =
  TEACHING_REPORT_SECTIONS.map((s) => s.key);

export const ALL_INDICATOR_KEYS: TeachingReportIndicatorKey[] =
  TEACHING_REPORT_INDICATORS.map((i) => i.key);

export interface TeachingReportIndicatorPreset {
  id: string;
  label: string;
  sections: TeachingReportSectionKey[];
  indicators: TeachingReportIndicatorKey[];
}

export const TEACHING_REPORT_PRESETS: TeachingReportIndicatorPreset[] = [
  {
    id: 'full',
    label: 'Full Audit',
    sections: ALL_SECTION_KEYS,
    indicators: ALL_INDICATOR_KEYS,
  },
  {
    id: 'workload',
    label: 'Workload & Credits',
    sections: ['kpi', 'charts', 'courseMatrix'],
    indicators: ['credits', 'sessions', 'hours', 'academicContext', 'courseClassification'],
  },
  {
    id: 'attendance',
    label: 'Attendance & Delivery',
    sections: ['kpi', 'charts', 'courseMatrix', 'sessionLog'],
    indicators: ['sessions', 'hours', 'attendance', 'pedagogy'],
  },
  {
    id: 'compliance',
    label: 'Compliance & Evidence',
    sections: ['kpi', 'courseMatrix', 'sessionLog'],
    indicators: ['credits', 'sessions', 'academicContext', 'evidence', 'reflection'],
  },
];

export interface TeachingReportContextFilters {
  search: string;
  institutions: string[];
  academicYears: string[];
  semesters: string[];
  courses: string[];
  statuses: string[];
  modes: string[];
  roles: string[];
  educationLevels: string[];
  courseTypes: string[];
}

export const EMPTY_REPORT_CONTEXT_FILTERS: TeachingReportContextFilters = {
  search: '',
  institutions: [],
  academicYears: [],
  semesters: [],
  courses: [],
  statuses: [],
  modes: [],
  roles: [],
  educationLevels: [],
  courseTypes: [],
};

export interface TeachingReportFilterOptions {
  institutions: string[];
  academicYears: string[];
  semesters: string[];
  courses: { label: string; value: string }[];
  statuses: string[];
  modes: string[];
  roles: string[];
  educationLevels: string[];
  courseTypes: string[];
}

export interface CourseWorkloadSummary {
  courseKey: string;
  academicYear: string;
  semester: string;
  institution: string;
  faculty: string;
  program: string;
  courseCode: string;
  courseTitle: string;
  classGroup: string;
  educationLevel: EducationLevel | string;
  courseType: CourseType | string;
  role: TeachingRole | string;
  theoryCredits: number;
  practicalCredits: number;
  totalCredits: number;
  totalSessions: number;
  completedSessions: number;
  plannedSessions: number;
  cancelledSessions: number;
  otherSessions: number;
  realizationPct: number;
  plannedMinutes: number;
  actualMinutes: number;
  plannedHours: number;
  actualHours: number;
  attendanceTrackedSessions: number;
  totalPlannedStudents: number;
  totalStudentsPresent: number;
  averageAttendancePct: number;
  skReferences: string[];
  hasSk: boolean;
  hasSyllabus: boolean;
  hasLectureNotes: boolean;
  hasAttendanceList: boolean;
  hasMaterials: boolean;
  evidenceChecksCompleted: number;
  evidenceChecksTotal: number;
  evidenceReadinessPct: number;
  vaultAttachmentCount: number;
}

export interface SessionLogRow {
  item: TeachingItem;
  courseKey: string;
  plannedMinutes: number;
  actualMinutes: number;
  hasRecordedActualTime: boolean;
  attendanceRatePct: number;
  hasAttendanceData: boolean;
  evidenceFlags: {
    sk: boolean;
    syllabus: boolean;
    notes: boolean;
    attendance: boolean;
    materials: boolean;
  };
  evidenceCount: number;
  cleanProblems: string;
  cleanReflection: string;
}

export interface TeachingMonthlyTrendPoint {
  monthKey: string;
  label: string;
  sessionCount: number;
  completedCount: number;
  plannedHours: number;
  actualHours: number;
}

export interface TeachingReportKpiSummary {
  uniqueCoursesCount: number;
  totalCredits: number;
  totalTheoryCredits: number;
  totalPracticalCredits: number;
  totalSessions: number;
  completedSessions: number;
  plannedSessions: number;
  cancelledSessions: number;
  otherSessions: number;
  realizationPct: number;
  plannedHours: number;
  actualHours: number;
  averageAttendancePct: number;
  attendanceTrackedSessions: number;
  totalStudentsPresent: number;
  totalPlannedStudents: number;
  evidenceReadinessPct: number;
  coursesWithSkCount: number;
}

export interface TeachingReportAggregation {
  kpis: TeachingReportKpiSummary;
  courses: CourseWorkloadSummary[];
  sessions: SessionLogRow[];
  statusCounts: Record<string, number>;
  modeCounts: Record<string, number>;
  monthlyTrend: TeachingMonthlyTrendPoint[];
}

const norm = (val?: string): string =>
  String(val || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');

export const resolvePeriodPresetRange = (
  preset: TeachingReportPeriodPreset,
  referenceDate: Date = new Date()
): { startDate: string; endDate: string } => {
  const year = referenceDate.getFullYear();
  const month = referenceDate.getMonth();

  switch (preset) {
    case 'this_month': {
      const start = getLocalDateStr(new Date(year, month, 1));
      const end = getLocalDateStr(new Date(year, month + 1, 0));
      return { startDate: start, endDate: end };
    }
    case 'last_6_months': {
      const start = getLocalDateStr(new Date(year, month - 5, 1));
      const end = getLocalDateStr(new Date(year, month + 1, 0));
      return { startDate: start, endDate: end };
    }
    case 'this_year': {
      return { startDate: `${year}-01-01`, endDate: `${year}-12-31` };
    }
    case 'all_time':
    default:
      return { startDate: '', endDate: '' };
  }
};

export const buildCourseGroupKey = (item: TeachingItem): string => {
  const courseIdentifier =
    item.courseCode?.trim() || item.courseTitle?.trim() || item.label?.trim() || item.id;
  return [
    item.academicYear,
    item.semester,
    item.institution,
    courseIdentifier,
    item.classGroup,
  ]
    .map(norm)
    .join('||');
};

export const getCourseDisplayLabel = (item: TeachingItem): string => {
  const code = item.courseCode?.trim();
  const title = item.courseTitle?.trim() || item.label?.trim() || 'Untitled Course';
  const group = item.classGroup?.trim();
  const base = code ? `${code} - ${title}` : title;
  return group ? `${base} (${group})` : base;
};

export const getPlannedSessionMinutes = (item: TeachingItem): number => {
  const s = timeToMinutes(item.startTime);
  const e = timeToMinutes(item.endTime);
  return e > s ? e - s : 0;
};

export const getActualSessionMinutes = (
  item: TeachingItem
): { minutes: number; hasRecordedActualTime: boolean } => {
  const hasActualTimes = Boolean(item.actualStartTime?.trim() && item.actualEndTime?.trim());
  if (hasActualTimes) {
    const s = timeToMinutes(item.actualStartTime);
    const e = timeToMinutes(item.actualEndTime);
    if (e > s) {
      return { minutes: e - s, hasRecordedActualTime: true };
    }
  }

  if (
    item.status === SessionStatus.COMPLETED ||
    item.status === SessionStatus.SUBSTITUTED
  ) {
    return { minutes: getPlannedSessionMinutes(item), hasRecordedActualTime: false };
  }

  return { minutes: 0, hasRecordedActualTime: false };
};

export const minutesToHoursRounded = (minutes: number): number => {
  if (!minutes || minutes <= 0) return 0;
  return Math.round((minutes / 60) * 100) / 100;
};

export const formatMinutesDuration = (minutes: number): string => {
  if (!minutes || minutes <= 0) return '0m';
  const hrs = Math.floor(minutes / 60);
  const mins = Math.round(minutes % 60);
  if (hrs > 0 && mins > 0) return `${hrs}h ${mins}m`;
  if (hrs > 0) return `${hrs}h`;
  return `${mins}m`;
};

export const extractReportFilterOptions = (
  items: TeachingItem[]
): TeachingReportFilterOptions => {
  const instSet = new Set<string>();
  const yearSet = new Set<string>();
  const semSet = new Set<string>();
  const courseMap = new Map<string, string>();
  const statusSet = new Set<string>();
  const modeSet = new Set<string>();
  const roleSet = new Set<string>();
  const levelSet = new Set<string>();
  const typeSet = new Set<string>();

  for (const item of items) {
    if (item.institution?.trim()) instSet.add(item.institution.trim());
    if (item.academicYear?.trim()) yearSet.add(item.academicYear.trim());
    if (item.semester?.trim()) semSet.add(item.semester.trim());

    const cKey = buildCourseGroupKey(item);
    if (!courseMap.has(cKey)) {
      courseMap.set(cKey, getCourseDisplayLabel(item));
    }

    if (item.status) statusSet.add(item.status);
    if (item.mode) modeSet.add(item.mode);
    if (item.role) roleSet.add(item.role);
    if (item.educationLevel) levelSet.add(item.educationLevel);
    if (item.courseType) typeSet.add(item.courseType);
  }

  const sortAlpha = (set: Set<string>) =>
    Array.from(set).sort((a, b) => a.localeCompare(b));

  const courses = Array.from(courseMap.entries())
    .map(([value, label]) => ({ value, label }))
    .sort((a, b) => a.label.localeCompare(b.label));

  return {
    institutions: sortAlpha(instSet),
    academicYears: Array.from(yearSet).sort((a, b) => b.localeCompare(a)),
    semesters: sortAlpha(semSet),
    courses,
    statuses: sortAlpha(statusSet),
    modes: sortAlpha(modeSet),
    roles: sortAlpha(roleSet),
    educationLevels: sortAlpha(levelSet),
    courseTypes: sortAlpha(typeSet),
  };
};

export const filterTeachingItemsForReport = (
  items: TeachingItem[],
  filters: TeachingReportContextFilters
): TeachingItem[] => {
  const q = filters.search.trim().toLowerCase();

  return items.filter((item) => {
    if (
      filters.institutions.length > 0 &&
      !filters.institutions.includes(item.institution?.trim() || '')
    ) {
      return false;
    }
    if (
      filters.academicYears.length > 0 &&
      !filters.academicYears.includes(item.academicYear?.trim() || '')
    ) {
      return false;
    }
    if (
      filters.semesters.length > 0 &&
      !filters.semesters.includes(item.semester?.trim() || '')
    ) {
      return false;
    }
    if (
      filters.courses.length > 0 &&
      !filters.courses.includes(buildCourseGroupKey(item))
    ) {
      return false;
    }
    if (filters.statuses.length > 0 && !filters.statuses.includes(item.status)) {
      return false;
    }
    if (filters.modes.length > 0 && !filters.modes.includes(item.mode)) {
      return false;
    }
    if (filters.roles.length > 0 && !filters.roles.includes(item.role)) {
      return false;
    }
    if (
      filters.educationLevels.length > 0 &&
      !filters.educationLevels.includes(item.educationLevel)
    ) {
      return false;
    }
    if (
      filters.courseTypes.length > 0 &&
      !filters.courseTypes.includes(item.courseType)
    ) {
      return false;
    }

    if (q) {
      const searchable = [
        item.label,
        item.courseCode,
        item.courseTitle,
        item.topic,
        item.institution,
        item.faculty,
        item.program,
        item.classGroup,
        item.skReference,
        item.location,
        item.method,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();

      if (!searchable.includes(q)) return false;
    }

    return true;
  });
};

const formatMonthLabel = (monthKey: string): string => {
  if (!/^\d{4}-\d{2}$/.test(monthKey)) return monthKey;
  const [y, m] = monthKey.split('-').map(Number);
  const dt = new Date(y, m - 1, 1);
  if (Number.isNaN(dt.getTime())) return monthKey;
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    year: 'numeric',
  }).format(dt);
};

export const aggregateTeachingReport = (
  filteredItems: TeachingItem[]
): TeachingReportAggregation => {
  const courseGroups = new Map<string, TeachingItem[]>();
  const statusCounts: Record<string, number> = {
    [SessionStatus.COMPLETED]: 0,
    [SessionStatus.PLANNED]: 0,
    [SessionStatus.RESCHEDULED]: 0,
    [SessionStatus.CANCELLED]: 0,
    [SessionStatus.SUBSTITUTED]: 0,
  };
  const modeCounts: Record<string, number> = {
    [SessionMode.OFFLINE]: 0,
    [SessionMode.ONLINE]: 0,
    [SessionMode.HYBRID]: 0,
  };
  const monthBuckets = new Map<
    string,
    { sessionCount: number; completedCount: number; plannedMinutes: number; actualMinutes: number }
  >();

  const sessionRows: SessionLogRow[] = [];

  for (const item of filteredItems) {
    const courseKey = buildCourseGroupKey(item);
    const list = courseGroups.get(courseKey);
    if (list) list.push(item);
    else courseGroups.set(courseKey, [item]);

    const statusKey = item.status || SessionStatus.PLANNED;
    statusCounts[statusKey] = (statusCounts[statusKey] || 0) + 1;

    const modeKey = item.mode || SessionMode.OFFLINE;
    modeCounts[modeKey] = (modeCounts[modeKey] || 0) + 1;

    const plannedMinutes = getPlannedSessionMinutes(item);
    const { minutes: actualMinutes, hasRecordedActualTime } = getActualSessionMinutes(item);

    const monthKey = /^\d{4}-\d{2}/.test(item.teachingDate || '')
      ? item.teachingDate.slice(0, 7)
      : '';
    if (monthKey) {
      const prev = monthBuckets.get(monthKey) || {
        sessionCount: 0,
        completedCount: 0,
        plannedMinutes: 0,
        actualMinutes: 0,
      };
      prev.sessionCount += 1;
      if (item.status === SessionStatus.COMPLETED) {
        prev.completedCount += 1;
      }
      prev.plannedMinutes += plannedMinutes;
      prev.actualMinutes += actualMinutes;
      monthBuckets.set(monthKey, prev);
    }

    const plannedStudents = Number(item.plannedStudents || 0);
    const presentStudents = Number(item.totalStudentsPresent || 0);
    const hasAttendanceData = plannedStudents > 0 || presentStudents > 0;
    const attendanceRatePct =
      plannedStudents > 0
        ? calculateAttendancePercentage(presentStudents, plannedStudents)
        : Number(item.attendancePercentage || 0);

    const evidenceFlags = {
      sk: Boolean(item.skReference?.trim()),
      syllabus: Boolean(item.syllabusLink?.trim()),
      notes: Boolean(item.lectureNotesLink?.trim()),
      attendance: Boolean(item.attendanceListLink?.trim()),
      materials:
        (item.vault_items?.length || 0) > 0 ||
        (item.attachmentLink?.length || 0) > 0 ||
        (item.presentationId?.length || 0) > 0,
    };
    const evidenceCount = Object.values(evidenceFlags).filter(Boolean).length;

    sessionRows.push({
      item,
      courseKey,
      plannedMinutes,
      actualMinutes,
      hasRecordedActualTime,
      attendanceRatePct,
      hasAttendanceData,
      evidenceFlags,
      evidenceCount,
      cleanProblems: stripTeachingHtml(item.problems),
      cleanReflection: stripTeachingHtml(item.reflection),
    });
  }

  const courses: CourseWorkloadSummary[] = [];

  for (const [courseKey, groupItems] of courseGroups.entries()) {
    const primary = groupItems[0];
    const theoryCredits = Math.max(
      ...groupItems.map((g) => Number(g.theoryCredits || 0)),
      0
    );
    const practicalCredits = Math.max(
      ...groupItems.map((g) => Number(g.practicalCredits || 0)),
      0
    );
    const totalCredits = Math.round((theoryCredits + practicalCredits) * 100) / 100;

    let completedSessions = 0;
    let plannedSessions = 0;
    let cancelledSessions = 0;
    let otherSessions = 0;
    let plannedMinutes = 0;
    let actualMinutes = 0;

    let attendanceTrackedSessions = 0;
    let totalPlannedStudents = 0;
    let totalStudentsPresent = 0;
    let rateSumFallback = 0;
    let rateCountFallback = 0;

    const skSet = new Set<string>();
    let hasSyllabus = false;
    let hasLectureNotes = false;
    let hasAttendanceList = false;
    let hasMaterials = false;
    let vaultAttachmentCount = 0;

    for (const s of groupItems) {
      if (s.status === SessionStatus.COMPLETED) completedSessions += 1;
      else if (s.status === SessionStatus.PLANNED) plannedSessions += 1;
      else if (s.status === SessionStatus.CANCELLED) cancelledSessions += 1;
      else otherSessions += 1;

      plannedMinutes += getPlannedSessionMinutes(s);
      actualMinutes += getActualSessionMinutes(s).minutes;

      const pStudents = Number(s.plannedStudents || 0);
      const aStudents = Number(s.totalStudentsPresent || 0);
      if (pStudents > 0 || aStudents > 0) {
        attendanceTrackedSessions += 1;
        totalPlannedStudents += pStudents;
        totalStudentsPresent += aStudents;
        if (pStudents === 0 && Number(s.attendancePercentage || 0) > 0) {
          rateSumFallback += Number(s.attendancePercentage || 0);
          rateCountFallback += 1;
        }
      }

      if (s.skReference?.trim()) skSet.add(s.skReference.trim());
      if (s.syllabusLink?.trim()) hasSyllabus = true;
      if (s.lectureNotesLink?.trim()) hasLectureNotes = true;
      if (s.attendanceListLink?.trim()) hasAttendanceList = true;
      const itemMaterialsCount =
        (s.vault_items?.length || 0) +
        (s.attachmentLink?.length || 0) +
        (s.presentationId?.length || 0);
      if (itemMaterialsCount > 0) {
        hasMaterials = true;
        vaultAttachmentCount += itemMaterialsCount;
      }
    }

    const totalSessions = groupItems.length;
    const realizationPct =
      totalSessions > 0
        ? Math.round((completedSessions / totalSessions) * 1000) / 10
        : 0;

    const averageAttendancePct =
      totalPlannedStudents > 0
        ? Math.min(
            100,
            Math.round((totalStudentsPresent / totalPlannedStudents) * 1000) / 10
          )
        : rateCountFallback > 0
        ? Math.round((rateSumFallback / rateCountFallback) * 10) / 10
        : 0;

    const hasSk = skSet.size > 0;
    const evidenceChecks = [
      hasSk,
      hasSyllabus,
      hasLectureNotes,
      hasAttendanceList,
      hasMaterials,
    ];
    const evidenceChecksCompleted = evidenceChecks.filter(Boolean).length;
    const evidenceChecksTotal = evidenceChecks.length;
    const evidenceReadinessPct = Math.round(
      (evidenceChecksCompleted / evidenceChecksTotal) * 100
    );

    const bestString = (picker: (i: TeachingItem) => string | undefined): string => {
      for (const g of groupItems) {
        const val = picker(g)?.trim();
        if (val) return val;
      }
      return '';
    };

    courses.push({
      courseKey,
      academicYear: bestString((g) => g.academicYear),
      semester: bestString((g) => g.semester),
      institution: bestString((g) => g.institution),
      faculty: bestString((g) => g.faculty),
      program: bestString((g) => g.program),
      courseCode: bestString((g) => g.courseCode),
      courseTitle:
        bestString((g) => g.courseTitle) || bestString((g) => g.label) || 'Untitled Course',
      classGroup: bestString((g) => g.classGroup),
      educationLevel: primary.educationLevel,
      courseType: primary.courseType,
      role: primary.role,
      theoryCredits,
      practicalCredits,
      totalCredits,
      totalSessions,
      completedSessions,
      plannedSessions,
      cancelledSessions,
      otherSessions,
      realizationPct,
      plannedMinutes,
      actualMinutes,
      plannedHours: minutesToHoursRounded(plannedMinutes),
      actualHours: minutesToHoursRounded(actualMinutes),
      attendanceTrackedSessions,
      totalPlannedStudents,
      totalStudentsPresent,
      averageAttendancePct,
      skReferences: Array.from(skSet),
      hasSk,
      hasSyllabus,
      hasLectureNotes,
      hasAttendanceList,
      hasMaterials,
      evidenceChecksCompleted,
      evidenceChecksTotal,
      evidenceReadinessPct,
      vaultAttachmentCount,
    });
  }

  courses.sort((a, b) => {
    const yearCmp = (b.academicYear || '').localeCompare(a.academicYear || '');
    if (yearCmp !== 0) return yearCmp;
    const titleCmp = (a.courseTitle || '').localeCompare(b.courseTitle || '');
    if (titleCmp !== 0) return titleCmp;
    return (a.classGroup || '').localeCompare(b.classGroup || '');
  });

  const totalTheoryCredits =
    Math.round(courses.reduce((sum, c) => sum + c.theoryCredits, 0) * 100) / 100;
  const totalPracticalCredits =
    Math.round(courses.reduce((sum, c) => sum + c.practicalCredits, 0) * 100) / 100;
  const totalCredits =
    Math.round((totalTheoryCredits + totalPracticalCredits) * 100) / 100;

  const totalSessions = sessionRows.length;
  const completedSessions = statusCounts[SessionStatus.COMPLETED] || 0;
  const plannedSessions = statusCounts[SessionStatus.PLANNED] || 0;
  const cancelledSessions = statusCounts[SessionStatus.CANCELLED] || 0;
  const otherSessions =
    totalSessions - completedSessions - plannedSessions - cancelledSessions;

  const totalPlannedMinutes = sessionRows.reduce((s, r) => s + r.plannedMinutes, 0);
  const totalActualMinutes = sessionRows.reduce((s, r) => s + r.actualMinutes, 0);

  const trackedRows = sessionRows.filter((r) => r.hasAttendanceData);
  const totalPlannedStudents = trackedRows.reduce(
    (s, r) => s + Number(r.item.plannedStudents || 0),
    0
  );
  const totalStudentsPresent = trackedRows.reduce(
    (s, r) => s + Number(r.item.totalStudentsPresent || 0),
    0
  );
  const averageAttendancePct =
    totalPlannedStudents > 0
      ? Math.min(
          100,
          Math.round((totalStudentsPresent / totalPlannedStudents) * 1000) / 10
        )
      : trackedRows.length > 0
      ? Math.round(
          (trackedRows.reduce((s, r) => s + r.attendanceRatePct, 0) /
            trackedRows.length) *
            10
        ) / 10
      : 0;

  const evidenceReadinessPct =
    courses.length > 0
      ? Math.round(
          courses.reduce((s, c) => s + c.evidenceReadinessPct, 0) / courses.length
        )
      : 0;

  const coursesWithSkCount = courses.filter((c) => c.hasSk).length;

  const monthlyTrend: TeachingMonthlyTrendPoint[] = Array.from(
    monthBuckets.entries()
  )
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([monthKey, val]) => ({
      monthKey,
      label: formatMonthLabel(monthKey),
      sessionCount: val.sessionCount,
      completedCount: val.completedCount,
      plannedHours: minutesToHoursRounded(val.plannedMinutes),
      actualHours: minutesToHoursRounded(val.actualMinutes),
    }));

  return {
    kpis: {
      uniqueCoursesCount: courses.length,
      totalCredits,
      totalTheoryCredits,
      totalPracticalCredits,
      totalSessions,
      completedSessions,
      plannedSessions,
      cancelledSessions,
      otherSessions,
      realizationPct:
        totalSessions > 0
          ? Math.round((completedSessions / totalSessions) * 1000) / 10
          : 0,
      plannedHours: minutesToHoursRounded(totalPlannedMinutes),
      actualHours: minutesToHoursRounded(totalActualMinutes),
      averageAttendancePct,
      attendanceTrackedSessions: trackedRows.length,
      totalStudentsPresent,
      totalPlannedStudents,
      evidenceReadinessPct,
      coursesWithSkCount,
    },
    courses,
    sessions: sessionRows,
    statusCounts,
    modeCounts,
    monthlyTrend,
  };
};
