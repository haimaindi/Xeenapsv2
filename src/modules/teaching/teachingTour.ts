import { ModuleTourDefinition, TourSectionCatalogItem } from '@logic/types';

const dispatchTeachingTourPrepare = async (
  stepId: string,
  targetTab?: 'schedule' | 'substance' | 'report',
  waitMs = 170
): Promise<void> => {
  if (typeof window === 'undefined') return;
  await Promise.resolve();
  window.dispatchEvent(
    new CustomEvent('xeenaps-teaching-tour-prepare', {
      detail: { stepId, targetTab },
    })
  );
  await new Promise((resolve) => window.setTimeout(resolve, waitMs));
};

export const TEACHING_TOUR_SECTIONS: TourSectionCatalogItem[] = [
  {
    id: 'teaching-directory',
    orderLabel: '01',
    tourId: 'teaching-directory',
    title: 'Calendar Planner, Table View & Session Filters',
    description:
      'Switch seamlessly between monthly Calendar planning cards and paginated Table rows, filter by date ranges or realization status, and jump into Reports.',
    estimatedMinutes: '2–3 min',
    targetRoute: '/teaching',
    isAvailable: true,
  },
  {
    id: 'teaching-schedule-tab',
    orderLabel: '02',
    tourId: 'teaching-schedule-tab',
    title: 'Tab 1 — Schedule, Institutional Context & Delivery Venue',
    description:
      'Configure session labels, clean date and time plans, color identity badges, university/program context, class group, meeting number, mode, and venue.',
    estimatedMinutes: '2–3 min',
    targetRoute: '/teaching/demo-teach-1',
    isAvailable: true,
  },
  {
    id: 'teaching-substance-tab',
    orderLabel: '03',
    tourId: 'teaching-substance-tab',
    title: 'Tab 2 — Course Credits, Pedagogy & 4-Group Resource Attachments',
    description:
      'Enter SK/credits, topic, method, and outcomes; then attach Library references, staged slide thumbnails or links, Question Bank quizzes, and external URLs.',
    estimatedMinutes: '3–4 min',
    targetRoute: '/teaching/demo-teach-1',
    isAvailable: true,
  },
  {
    id: 'teaching-report-tab',
    orderLabel: '04',
    tourId: 'teaching-report-tab',
    title: 'Tab 3 — Execution Time, Attendance Rate & Reflection',
    description:
      'Record actual teaching start/end times, student attendance totals, assignment rubrics, classroom obstacles, and lecturer reflection notes.',
    estimatedMinutes: '2 min',
    targetRoute: '/teaching/demo-teach-1',
    isAvailable: true,
  },
  {
    id: 'teaching-documentation-vault',
    orderLabel: '05',
    tourId: 'teaching-documentation-vault',
    title: 'Documentation Folder — Instant Staged Thumbnails & Links',
    description:
      'Upload SK decrees, lecture photos, or recording URLs with immediate Grid/List thumbnail previews before storage upload is committed on Save.',
    estimatedMinutes: '2 min',
    targetRoute: '/teaching/demo-teach-1/vault',
    isAvailable: true,
  },
  {
    id: 'teaching-workload-report',
    orderLabel: '06',
    tourId: 'teaching-workload-report',
    title: 'Teaching Workload Report, Indicators & Excel/PDF Audit Export',
    description:
      'Audit teaching credits, session realization, hours, attendance, and evidence readiness using presets, configurable KPI/chart/table sections, and exports.',
    estimatedMinutes: '3 min',
    targetRoute: '/teaching/report',
    isAvailable: true,
  },
];

export const TEACHING_DIRECTORY_TOUR: ModuleTourDefinition = {
  tourId: 'teaching-directory',
  title: 'Teaching: Calendar Planner & Session Registry',
  subtitle:
    'Navigate monthly class schedules, daily meeting drawers, status filters, and workload reports using safe offline demo records.',
  estimatedMinutes: '2–3 min',
  steps: [
    {
      id: 'teach-dir-welcome',
      title: 'Welcome to the Teaching Workspace',
      description:
        'Teaching unifies lecture scheduling, course substance, staged slide and documentation uploads, and institutional workload auditing in one place. All actions previewed during this tour use isolated demo records.',
      placement: 'center',
      onBeforeStep: () => dispatchTeachingTourPrepare('teach-dir-welcome'),
    },
    {
      id: 'teach-dir-views',
      targetSelector: '[data-tour="teaching-top-actions"]',
      title: 'Calendar / Table Switcher, Report & Add Session',
      description:
        'Toggle between the interactive monthly Calendar grid and Table view, open the aggregated Teaching Workload Report, or click Add Session to create a new class meeting.',
      placement: 'bottom',
      onBeforeStep: () => dispatchTeachingTourPrepare('teach-dir-views'),
    },
    {
      id: 'teach-dir-filters',
      targetSelector: '[data-tour="teaching-filter-bar"]',
      title: 'Multi-Field Search, Status & Date Range Filters',
      description:
        'Filter sessions by Course Title, Topic, Session Label, or Institution; narrow down by Realization Status (Planned, Completed, Rescheduled); or apply custom start/end date filters.',
      placement: 'bottom',
      onBeforeStep: () => dispatchTeachingTourPrepare('teach-dir-filters'),
    },
    {
      id: 'teach-dir-calendar',
      targetSelector: '[data-tour="teaching-calendar-grid"]',
      title: 'Monthly Planner Grid & Color-Coded Session Dots',
      description:
        'Use Previous, Today, and Next to browse months. Colored dots highlight each session’s color identity; clicking any day opens the detailed schedule list right below.',
      placement: 'top',
      onBeforeStep: () => dispatchTeachingTourPrepare('teach-dir-calendar'),
    },
    {
      id: 'teach-dir-daily',
      targetSelector: '[data-tour="teaching-daily-panel"]',
      title: 'Selected Day Session Agenda & Quick Actions',
      description:
        'Inspect meetings for the active date sorted chronologically by start time, add a pre-dated session for that exact day, open the 3-tab editor, or remove cancelled meetings.',
      placement: 'top',
      onBeforeStep: () => dispatchTeachingTourPrepare('teach-dir-daily'),
    },
  ],
};

export const TEACHING_SCHEDULE_TAB_TOUR: ModuleTourDefinition = {
  tourId: 'teaching-schedule-tab',
  title: 'Teaching Workspace: Tab 1 — Schedule & Academic Context',
  subtitle:
    'Set session timing, color identity, university and study program context, class group, meeting sequence, and venue details.',
  estimatedMinutes: '2–3 min',
  steps: [
    {
      id: 'teach-sch-header',
      targetSelector: '[data-tour="teaching-detail-header"]',
      title: 'Status Selector, Documentation Folder & Save Guard',
      description:
        'Track lifecycle realization status (Planned through Completed), jump into the session Documentation Folder, or click Save Changes—which also uploads any staged slide or vault files atomically.',
      placement: 'bottom',
      onBeforeStep: () => dispatchTeachingTourPrepare('teach-sch-header', 'schedule'),
    },
    {
      id: 'teach-sch-tabs',
      targetSelector: '[data-tour="teaching-detail-tabs"]',
      title: 'Three-Stage Lifecycle Workflow Tabs',
      description:
        'Every class session progresses cleanly across three tabs: 1. Schedule (when and where), 2. Substance (curriculum, slides, and materials), and 3. Report (realization, attendance, and reflection).',
      placement: 'bottom',
      onBeforeStep: () => dispatchTeachingTourPrepare('teach-sch-tabs', 'schedule'),
    },
    {
      id: 'teach-sch-timing',
      targetSelector: '[data-tour="teaching-schedule-identity"]',
      title: 'Session Label, Date/Time Plan & Color Identity',
      description:
        'Define the required Session Label, Date, Start Time, and End Time, then pick a Color Identity swatch to distinguish parallel courses at a glance on the Calendar grid.',
      placement: 'bottom',
      onBeforeStep: () => dispatchTeachingTourPrepare('teach-sch-timing', 'schedule'),
    },
    {
      id: 'teach-sch-context',
      targetSelector: '[data-tour="teaching-schedule-context"]',
      title: 'Institution, Academic Term & Class Group Metadata',
      description:
        'Auto-populated from Profile or entered per course: Institution, Faculty, Study Program, Academic Year, Semester, Class Group, and Meeting Number power institutional workload filtering.',
      placement: 'top',
      onBeforeStep: () => dispatchTeachingTourPrepare('teach-sch-context', 'schedule'),
    },
    {
      id: 'teach-sch-delivery',
      targetSelector: '[data-tour="teaching-schedule-delivery"]',
      title: 'Delivery Mode, Planned Headcount & Venue',
      description:
        'Choose Offline, Online, or Hybrid delivery, record Planned Students (used automatically as the denominator for attendance rate), and store the physical room or video meeting link.',
      placement: 'top',
      onBeforeStep: () => dispatchTeachingTourPrepare('teach-sch-delivery', 'schedule'),
    },
  ],
};

export const TEACHING_SUBSTANCE_TAB_TOUR: ModuleTourDefinition = {
  tourId: 'teaching-substance-tab',
  title: 'Teaching Workspace: Tab 2 — Substance & Attached Resources',
  subtitle:
    'Manage course credits, lesson pedagogy, Library readings, staged slide thumbnails, Question Bank items, and external links.',
  estimatedMinutes: '3–4 min',
  steps: [
    {
      id: 'teach-sub-credits',
      targetSelector: '[data-tour="teaching-substance-course"]',
      title: 'Course Code, Title, Credits & Classification',
      description:
        'Specify Course Code, Course Title, Theory Credits, Practical Credits, Course Type, and Education Level so workload totals and accreditation matrices aggregate accurately.',
      placement: 'bottom',
      onBeforeStep: () => dispatchTeachingTourPrepare('teach-sub-credits', 'substance'),
    },
    {
      id: 'teach-sub-pedagogy',
      targetSelector: '[data-tour="teaching-substance-pedagogy"]',
      title: 'Planned Topic, Method, Role & Learning Outcomes',
      description:
        'Document the Planned Topic, Teaching Method, Lecturer Assigned Role (Mandiri, Koordinator, or Tim Pengajar), and rich-text Learning Outcomes.',
      placement: 'bottom',
      onBeforeStep: () => dispatchTeachingTourPrepare('teach-sub-pedagogy', 'substance'),
    },
    {
      id: 'teach-sub-resources',
      targetSelector: '[data-tour="teaching-substance-resources"]',
      title: 'Four Integrated Resource Attachment Groups',
      description:
        'Connect course materials cleanly without duplication: attach existing Library works, link Question Bank items for live CBT practice, or add curated external URLs.',
      placement: 'top',
      onBeforeStep: () => dispatchTeachingTourPrepare('teach-sub-resources', 'substance'),
    },
    {
      id: 'teach-sub-slides',
      targetSelector: '[data-tour="teaching-substance-slides"]',
      title: 'Slides — Select Presentation, Slide Link or Staged Upload',
      description:
        'Pick existing PPT/PPTX collections from Library, attach a slide deck link, or stage a PDF/PPT file via Upload Slide. Staged slides show immediate thumbnails and stay local until you click Save Changes.',
      placement: 'top',
      onBeforeStep: () => dispatchTeachingTourPrepare('teach-sub-slides', 'substance'),
    },
  ],
};

export const TEACHING_REPORT_TAB_TOUR: ModuleTourDefinition = {
  tourId: 'teaching-report-tab',
  title: 'Teaching Workspace: Tab 3 — Execution Report & Reflection',
  subtitle:
    'Capture actual class duration, live student attendance percentage, assignment rubrics, obstacles, and lecturer reflection.',
  estimatedMinutes: '2 min',
  steps: [
    {
      id: 'teach-rep-tab-execution',
      targetSelector: '[data-tour="teaching-report-execution"]',
      title: 'Actual Execution Time & Automatic Duration',
      description:
        'Log Actual Start Time and Actual End Time when class concludes. Xeenaps automatically calculates Actual Duration without manual math and guards against invalid time ranges.',
      placement: 'bottom',
      onBeforeStep: () => dispatchTeachingTourPrepare('teach-rep-tab-execution', 'report'),
    },
    {
      id: 'teach-rep-tab-attendance',
      targetSelector: '[data-tour="teaching-report-attendance"]',
      title: 'Attendance Count, Percentage & Presensi Link',
      description:
        'Enter Actual Student Attendance to compute Attendance Percentage against your Planned Students count, and attach your presensi sheet URL for instant audit opening.',
      placement: 'bottom',
      onBeforeStep: () => dispatchTeachingTourPrepare('teach-rep-tab-attendance', 'report'),
    },
    {
      id: 'teach-rep-tab-reflection',
      targetSelector: '[data-tour="teaching-report-reflection"]',
      title: 'Assignment Plan, Rubrics, Obstacles & Self Reflection',
      description:
        'Specify Assignment Plan and Assessment Criteria, then log any technical or pedagogical Obstacles and Lecturer Self Reflection notes for continuous improvement.',
      placement: 'top',
      onBeforeStep: () => dispatchTeachingTourPrepare('teach-rep-tab-reflection', 'report'),
    },
  ],
};

export const TEACHING_DOCUMENTATION_VAULT_TOUR: ModuleTourDefinition = {
  tourId: 'teaching-documentation-vault',
  title: 'Teaching Documentation Folder: Staged Evidence & Links',
  subtitle:
    'Stage faculty decrees (SK), class photos, and recording links with instant Grid/List thumbnails and explicit Save commit.',
  estimatedMinutes: '2 min',
  steps: [
    {
      id: 'teach-vault-welcome',
      targetSelector: '[data-tour="teaching-vault-header"]',
      title: 'Session Documentation Header & Save Control',
      description:
        'Documentation stores proof-of-teaching files and external URLs for each class session. Staged uploads remain local until you save, preventing wasted storage on discarded edits.',
      placement: 'bottom',
      onBeforeStep: () => dispatchTeachingTourPrepare('teach-vault-welcome'),
    },
    {
      id: 'teach-vault-toolbar',
      targetSelector: '[data-tour="teaching-vault-toolbar"]',
      title: 'Upload File, Attach Link & Grid / List View',
      description:
        'Click Upload File to drop documents or photos for instant thumbnail preview, use Attach Link for class recordings or presensi pages, and toggle Grid vs List layout.',
      placement: 'bottom',
      onBeforeStep: () => dispatchTeachingTourPrepare('teach-vault-toolbar'),
    },
    {
      id: 'teach-vault-items',
      targetSelector: '[data-tour="teaching-vault-content"]',
      title: 'Crisp Thumbnails, Preview Modal & Safe Cleanup',
      description:
        'Click any file card or row to preview PDFs and images full-screen, download originals, or remove items cleanly.',
      placement: 'top',
      onBeforeStep: () => dispatchTeachingTourPrepare('teach-vault-items'),
    },
  ],
};

export const TEACHING_WORKLOAD_REPORT_TOUR: ModuleTourDefinition = {
  tourId: 'teaching-workload-report',
  title: 'Teaching Workload Report & Institutional Audit',
  subtitle:
    'Filter courses and semesters, customize indicators and report sections, inspect charts/tables, and export Excel or PDF audits.',
  estimatedMinutes: '3 min',
  steps: [
    {
      id: 'teach-rep-welcome',
      title: 'Institutional Teaching Workload Analytics',
      description:
        'The Workload Report aggregates every scheduled and completed class session into BKD/workload metrics—combining credits, teaching hours, attendance averages, and SK evidence readiness.',
      placement: 'center',
      onBeforeStep: () => dispatchTeachingTourPrepare('teach-rep-welcome'),
    },
    {
      id: 'teach-rep-filters',
      targetSelector: '[data-tour="teaching-report-filters"]',
      title: 'Period Presets & Multi-Axis Context Filters',
      description:
        'Switch quickly between This Month, Last 6 Months, This Year, All Time, or custom dates, then refine with multi-select Academic Year, Semester, Status, Course, Role, and Mode filters.',
      placement: 'bottom',
      onBeforeStep: () => dispatchTeachingTourPrepare('teach-rep-filters'),
    },
    {
      id: 'teach-rep-indicators',
      targetSelector: '[data-tour="teaching-report-indicators"]',
      title: 'Report Presets, Expand/Collapse Capsule & Custom Indicators',
      description:
        'Apply presets (Full Audit, Workload & Credits, Attendance & Delivery, Compliance & Evidence), select specific sections/indicators, and use the Collapse/Configure capsule to tuck panels away.',
      placement: 'bottom',
      onBeforeStep: () => dispatchTeachingTourPrepare('teach-rep-indicators'),
    },
    {
      id: 'teach-rep-kpis',
      targetSelector: '[data-tour="teaching-report-kpis"]',
      title: 'Live KPI Summary Cards',
      description:
        'Summary cards adapt dynamically to your chosen indicators—highlighting Unique Courses, Total Theory/Practical Credits, Session Realization, Teaching Hours, Attendance, and SK Readiness.',
      placement: 'bottom',
      onBeforeStep: () => dispatchTeachingTourPrepare('teach-rep-kpis'),
    },
    {
      id: 'teach-rep-charts',
      targetSelector: '[data-tour="teaching-report-charts"]',
      title: 'Interactive Workload Charts',
      description:
        'Visualize Credits & Sessions by Course, Monthly Teaching Hours trends, Session Status breakdown, and Delivery Mode distribution across your filtered dataset.',
      placement: 'top',
      onBeforeStep: () => dispatchTeachingTourPrepare('teach-rep-charts'),
    },
    {
      id: 'teach-rep-tables',
      targetSelector: '[data-tour="teaching-report-tables"]',
      title: 'Course Workload Matrix & Clickable Session Log',
      description:
        'Inspect grouped metrics per course or switch to Session Log for individual class realization details—click any session row to jump directly into its workspace.',
      placement: 'top',
      onBeforeStep: () => dispatchTeachingTourPrepare('teach-rep-tables'),
    },
    {
      id: 'teach-rep-exports',
      targetSelector: '[data-tour="teaching-report-exports"]',
      title: 'One-Click Excel (.xlsx) & PDF Report Export',
      description:
        'Download formatted .xlsx workbooks or audit-ready .pdf summaries containing only the active filters, sections, and indicators you configured.',
      placement: 'bottom',
      onBeforeStep: () => dispatchTeachingTourPrepare('teach-rep-exports'),
    },
  ],
};
