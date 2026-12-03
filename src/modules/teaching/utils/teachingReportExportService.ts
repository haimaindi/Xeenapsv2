import { PDFDocument, PDFFont, PDFPage, StandardFonts, rgb } from 'pdf-lib';
import * as XLSX from 'xlsx';
import { fetchProfileDefaultsCached } from '@logic/services/ProfileSupabaseService';
import { formatTeachingDate } from './teachingHelpers';
import {
  formatMinutesDuration,
  TEACHING_REPORT_INDICATORS,
  TeachingReportAggregation,
  TeachingReportContextFilters,
  TeachingReportIndicatorKey,
  TeachingReportSectionKey,
} from './teachingReportAggregator';

export interface TeachingReportExportParams {
  aggregation: TeachingReportAggregation;
  selectedSections: TeachingReportSectionKey[];
  selectedIndicators: TeachingReportIndicatorKey[];
  periodLabel: string;
  startDate: string;
  endDate: string;
  contextFilters: TeachingReportContextFilters;
}

const sanitizeFilename = (raw: string): string => {
  return (
    String(raw || 'xeenaps-teaching-report')
      .trim()
      .replace(/[^a-zA-Z0-9_\-\s]/g, '')
      .replace(/\s+/g, '_')
      .slice(0, 64) || 'xeenaps-teaching-report'
  );
};

const sanitizeAsciiForPdf = (text: string): string =>
  String(text || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2022/g, '*')
    .replace(/[^\x20-\x7E\n]/g, ' ')
    .replace(/\s+\n/g, '\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();

const triggerBlobDownload = (blob: Blob, filename: string) => {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 5000);
};

const buildActiveFilterSummary = (
  periodLabel: string,
  startDate: string,
  endDate: string,
  filters: TeachingReportContextFilters
): string => {
  const parts: string[] = [];
  if (startDate || endDate) {
    parts.push(`Period: ${periodLabel} (${startDate || '...'} to ${endDate || '...'})`);
  } else {
    parts.push(`Period: ${periodLabel}`);
  }
  if (filters.institutions.length > 0) {
    parts.push(`Institution: ${filters.institutions.join(', ')}`);
  }
  if (filters.academicYears.length > 0) {
    parts.push(`Academic Year: ${filters.academicYears.join(', ')}`);
  }
  if (filters.semesters.length > 0) {
    parts.push(`Semester: ${filters.semesters.join(', ')}`);
  }
  if (filters.statuses.length > 0) {
    parts.push(`Status: ${filters.statuses.join(', ')}`);
  }
  if (filters.modes.length > 0) {
    parts.push(`Mode: ${filters.modes.join(', ')}`);
  }
  if (filters.roles.length > 0) {
    parts.push(`Role: ${filters.roles.join(', ')}`);
  }
  if (filters.search.trim()) {
    parts.push(`Search: "${filters.search.trim()}"`);
  }
  return parts.join(' | ');
};

const hasInd = (
  selected: TeachingReportIndicatorKey[],
  key: TeachingReportIndicatorKey
): boolean => selected.includes(key);

const hasSec = (
  selected: TeachingReportSectionKey[],
  key: TeachingReportSectionKey
): boolean => selected.includes(key);

export const exportTeachingReportToXlsx = async (
  params: TeachingReportExportParams
): Promise<void> => {
  const {
    aggregation,
    selectedSections,
    selectedIndicators,
    periodLabel,
    startDate,
    endDate,
    contextFilters,
  } = params;

  const profile = await fetchProfileDefaultsCached().catch(() => ({
    fullName: '',
    affiliation: '',
    jobTitle: '',
  }));

  const wb = XLSX.utils.book_new();
  const indLabels = TEACHING_REPORT_INDICATORS.filter((i) =>
    selectedIndicators.includes(i.key)
  )
    .map((i) => i.label)
    .join('; ');

  const includeKpi = hasSec(selectedSections, 'kpi');
  const includeCourses = hasSec(selectedSections, 'courseMatrix');
  const includeSessions = hasSec(selectedSections, 'sessionLog');

  if (includeKpi || (!includeCourses && !includeSessions)) {
    const summaryRows: Array<{ Indicator: string; Value: string | number; Notes: string }> = [
      {
        Indicator: 'Report Title',
        Value: 'Teaching Workload Report',
        Notes: '',
      },
      {
        Indicator: 'Lecturer',
        Value: profile.fullName || '-',
        Notes: [profile.jobTitle, profile.affiliation].filter(Boolean).join(' | '),
      },
      {
        Indicator: 'Filter Scope',
        Value: buildActiveFilterSummary(periodLabel, startDate, endDate, contextFilters),
        Notes: '',
      },
      {
        Indicator: 'Selected Indicators',
        Value: indLabels || 'None',
        Notes: '',
      },
      {
        Indicator: 'Generated At',
        Value: new Date().toISOString(),
        Notes: '',
      },
      {
        Indicator: 'Unique Courses / Classes',
        Value: aggregation.kpis.uniqueCoursesCount,
        Notes: 'Grouped by Academic Year, Semester, Institution, Course, and Class Group',
      },
    ];

    if (hasInd(selectedIndicators, 'credits')) {
      summaryRows.push(
        {
          Indicator: 'Total Teaching Credits',
          Value: aggregation.kpis.totalCredits,
          Notes: 'Counted once per unique course/class',
        },
        {
          Indicator: 'Theory Credits',
          Value: aggregation.kpis.totalTheoryCredits,
          Notes: '',
        },
        {
          Indicator: 'Practical Credits',
          Value: aggregation.kpis.totalPracticalCredits,
          Notes: '',
        }
      );
    }

    if (hasInd(selectedIndicators, 'sessions')) {
      summaryRows.push(
        {
          Indicator: 'Total Scheduled Sessions',
          Value: aggregation.kpis.totalSessions,
          Notes: '',
        },
        {
          Indicator: 'Completed Sessions',
          Value: aggregation.kpis.completedSessions,
          Notes: `Realization Rate: ${aggregation.kpis.realizationPct}%`,
        },
        {
          Indicator: 'Planned Sessions',
          Value: aggregation.kpis.plannedSessions,
          Notes: '',
        },
        {
          Indicator: 'Cancelled Sessions',
          Value: aggregation.kpis.cancelledSessions,
          Notes: '',
        }
      );
    }

    if (hasInd(selectedIndicators, 'hours')) {
      summaryRows.push(
        {
          Indicator: 'Planned Teaching Hours',
          Value: aggregation.kpis.plannedHours,
          Notes: 'Based on scheduled start/end times',
        },
        {
          Indicator: 'Actual Realized Hours',
          Value: aggregation.kpis.actualHours,
          Notes: 'Actual execution times with scheduled fallback for completed sessions',
        }
      );
    }

    if (hasInd(selectedIndicators, 'attendance')) {
      summaryRows.push(
        {
          Indicator: 'Average Student Attendance (%)',
          Value: aggregation.kpis.averageAttendancePct,
          Notes: `Tracked across ${aggregation.kpis.attendanceTrackedSessions} session(s)`,
        },
        {
          Indicator: 'Students Present / Planned',
          Value: `${aggregation.kpis.totalStudentsPresent} / ${aggregation.kpis.totalPlannedStudents}`,
          Notes: '',
        }
      );
    }

    if (hasInd(selectedIndicators, 'evidence')) {
      summaryRows.push(
        {
          Indicator: 'Average Evidence Readiness (%)',
          Value: aggregation.kpis.evidenceReadinessPct,
          Notes: 'SK, Syllabus, Lecture Notes, Attendance List, and Vault/Materials',
        },
        {
          Indicator: 'Courses with SK Reference',
          Value: `${aggregation.kpis.coursesWithSkCount} / ${aggregation.kpis.uniqueCoursesCount}`,
          Notes: '',
        }
      );
    }

    const summarySheet = XLSX.utils.json_to_sheet(summaryRows);
    summarySheet['!cols'] = [{ wch: 32 }, { wch: 42 }, { wch: 52 }];
    XLSX.utils.book_append_sheet(wb, summarySheet, 'Workload Summary');
  }

  if (includeCourses) {
    const courseRows = aggregation.courses.map((c, idx) => {
      const row: Record<string, string | number> = {
        No: idx + 1,
        'Course Code': c.courseCode || '-',
        'Course Title': c.courseTitle,
        Class: c.classGroup || '-',
      };

      if (hasInd(selectedIndicators, 'academicContext')) {
        row['Academic Year'] = c.academicYear || '-';
        row.Semester = c.semester || '-';
        row.Institution = c.institution || '-';
        row.Faculty = c.faculty || '-';
        row['Study Program'] = c.program || '-';
      }

      if (hasInd(selectedIndicators, 'courseClassification')) {
        row['Education Level'] = c.educationLevel || '-';
        row['Course Type'] = c.courseType || '-';
        row.Role = c.role || '-';
      }

      if (hasInd(selectedIndicators, 'credits')) {
        row['Theory Credits'] = c.theoryCredits;
        row['Practical Credits'] = c.practicalCredits;
        row['Total Credits'] = c.totalCredits;
      }

      if (hasInd(selectedIndicators, 'sessions')) {
        row['Completed Sessions'] = c.completedSessions;
        row['Planned Sessions'] = c.plannedSessions;
        row['Cancelled Sessions'] = c.cancelledSessions;
        row['Total Sessions'] = c.totalSessions;
        row['Realization (%)'] = c.realizationPct;
      }

      if (hasInd(selectedIndicators, 'hours')) {
        row['Planned Hours'] = c.plannedHours;
        row['Actual Hours'] = c.actualHours;
      }

      if (hasInd(selectedIndicators, 'attendance')) {
        row['Students Present'] = c.totalStudentsPresent;
        row['Planned Students'] = c.totalPlannedStudents;
        row['Avg Attendance (%)'] = c.averageAttendancePct;
      }

      if (hasInd(selectedIndicators, 'evidence')) {
        row['SK Reference'] = c.skReferences.join('; ') || '-';
        row['Has Syllabus'] = c.hasSyllabus ? 'Yes' : 'No';
        row['Has Lecture Notes'] = c.hasLectureNotes ? 'Yes' : 'No';
        row['Has Attendance List'] = c.hasAttendanceList ? 'Yes' : 'No';
        row['Has Materials'] = c.hasMaterials ? 'Yes' : 'No';
        row['Evidence Readiness (%)'] = c.evidenceReadinessPct;
      }

      return row;
    });

    const courseSheet = XLSX.utils.json_to_sheet(
      courseRows.length > 0 ? courseRows : [{ Info: 'No course data in selected scope' }]
    );
    XLSX.utils.book_append_sheet(wb, courseSheet, 'Course Matrix');
  }

  if (includeSessions) {
    const sessionRows = aggregation.sessions.map((s, idx) => {
      const it = s.item;
      const row: Record<string, string | number> = {
        No: idx + 1,
        Date: it.teachingDate || '-',
        'Meeting No': it.meetingNo || 1,
        'Course Code': it.courseCode || '-',
        'Course Title': it.courseTitle || it.label || '-',
        Class: it.classGroup || '-',
        Mode: it.mode || '-',
        Status: it.status || '-',
      };

      if (hasInd(selectedIndicators, 'academicContext')) {
        row['Academic Year'] = it.academicYear || '-';
        row.Semester = it.semester || '-';
        row.Institution = it.institution || '-';
        row['Venue / Link'] = it.location || '-';
      }

      if (hasInd(selectedIndicators, 'courseClassification')) {
        row.Role = it.role || '-';
        row['Course Type'] = it.courseType || '-';
        row['Education Level'] = it.educationLevel || '-';
      }

      if (hasInd(selectedIndicators, 'credits')) {
        row['Theory Credits'] = it.theoryCredits;
        row['Practical Credits'] = it.practicalCredits;
      }

      if (hasInd(selectedIndicators, 'hours')) {
        row['Planned Schedule'] = `${it.startTime || '--:--'} - ${it.endTime || '--:--'}`;
        row['Actual Time'] =
          it.actualStartTime && it.actualEndTime
            ? `${it.actualStartTime} - ${it.actualEndTime}`
            : '-';
        row['Actual Duration'] = formatMinutesDuration(s.actualMinutes);
      }

      if (hasInd(selectedIndicators, 'pedagogy')) {
        row.Topic = it.topic || '-';
        row.Method = it.method || '-';
        row['Assignment Type'] = it.assignmentType || '-';
        row['Assessment Criteria'] = it.assessmentCriteria || '-';
      }

      if (hasInd(selectedIndicators, 'attendance')) {
        row['Present Students'] = it.totalStudentsPresent || 0;
        row['Planned Students'] = it.plannedStudents || 0;
        row['Attendance (%)'] = s.attendanceRatePct;
      }

      if (hasInd(selectedIndicators, 'evidence')) {
        row['SK Reference'] = it.skReference || '-';
        row['Syllabus Link'] = it.syllabusLink || '-';
        row['Lecture Notes Link'] = it.lectureNotesLink || '-';
        row['Attendance List Link'] = it.attendanceListLink || '-';
        row['Vault Items'] = it.vault_items?.length || 0;
      }

      if (hasInd(selectedIndicators, 'reflection')) {
        row.Obstacles = s.cleanProblems || '-';
        row.Reflection = s.cleanReflection || '-';
      }

      return row;
    });

    const sessionSheet = XLSX.utils.json_to_sheet(
      sessionRows.length > 0 ? sessionRows : [{ Info: 'No session data in selected scope' }]
    );
    XLSX.utils.book_append_sheet(wb, sessionSheet, 'Session Log');
  }

  const outBuffer = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  const blob = new Blob([outBuffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const dateTag = new Date().toISOString().slice(0, 10);
  triggerBlobDownload(blob, `${sanitizeFilename(`Teaching_Workload_Report_${dateTag}`)}.xlsx`);
};

interface PdfColumnDef<T> {
  header: string;
  width: number;
  align?: 'left' | 'right';
  render: (row: T, idx: number) => string;
}

export const exportTeachingReportToPdf = async (
  params: TeachingReportExportParams
): Promise<void> => {
  const {
    aggregation,
    selectedSections,
    selectedIndicators,
    periodLabel,
    startDate,
    endDate,
    contextFilters,
  } = params;

  const profile = await fetchProfileDefaultsCached().catch(() => ({
    fullName: '',
    affiliation: '',
    jobTitle: '',
  }));

  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle('Teaching Workload Report');

  const regularFont = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const boldFont = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const pageWidth = 841.89;
  const pageHeight = 595.28;
  const margin = 36;
  const contentWidth = pageWidth - margin * 2;

  const primaryColor = rgb(0, 0.29, 0.455);
  const darkInk = rgb(0.09, 0.13, 0.2);
  const mutedInk = rgb(0.38, 0.44, 0.52);
  const borderInk = rgb(0.84, 0.88, 0.92);
  const softFill = rgb(0.96, 0.97, 0.99);

  let page: PDFPage = pdfDoc.addPage([pageWidth, pageHeight]);
  let y = pageHeight - margin;

  const drawTopBar = (targetPage: PDFPage) => {
    targetPage.drawRectangle({
      x: 0,
      y: pageHeight - 6,
      width: pageWidth,
      height: 6,
      color: primaryColor,
    });
  };
  drawTopBar(page);

  const ensureSpace = (needed: number) => {
    if (y - needed < margin + 18) {
      page = pdfDoc.addPage([pageWidth, pageHeight]);
      drawTopBar(page);
      y = pageHeight - margin;
    }
  };

  const fitText = (text: string, font: PDFFont, size: number, maxW: number): string => {
    const clean = sanitizeAsciiForPdf(text);
    if (!clean) return '-';
    if (font.widthOfTextAtSize(clean, size) <= maxW) return clean;
    let trimmed = clean;
    while (trimmed.length > 1 && font.widthOfTextAtSize(`${trimmed}...`, size) > maxW) {
      trimmed = trimmed.slice(0, -1);
    }
    return `${trimmed}...`;
  };

  const wrapLines = (text: string, font: PDFFont, size: number, maxW: number): string[] => {
    const clean = sanitizeAsciiForPdf(text);
    if (!clean) return [];
    const words = clean.split(/\s+/).filter(Boolean);
    const lines: string[] = [];
    let current = '';
    for (const w of words) {
      const candidate = current ? `${current} ${w}` : w;
      if (font.widthOfTextAtSize(candidate, size) > maxW && current) {
        lines.push(current);
        current = w;
      } else {
        current = candidate;
      }
    }
    if (current) lines.push(current);
    return lines;
  };

  const drawSectionHeader = (title: string) => {
    ensureSpace(30);
    y -= 6;
    page.drawText(sanitizeAsciiForPdf(title), {
      x: margin,
      y,
      size: 11,
      font: boldFont,
      color: primaryColor,
    });
    y -= 5;
    page.drawLine({
      start: { x: margin, y },
      end: { x: pageWidth - margin, y },
      thickness: 1,
      color: primaryColor,
    });
    y -= 12;
  };

  page.drawText('TEACHING WORKLOAD REPORT', {
    x: margin,
    y,
    size: 16,
    font: boldFont,
    color: primaryColor,
  });
  const dateLabel = `Generated: ${new Date().toISOString().slice(0, 10)}`;
  const dateW = regularFont.widthOfTextAtSize(dateLabel, 8.5);
  page.drawText(dateLabel, {
    x: pageWidth - margin - dateW,
    y: y + 2,
    size: 8.5,
    font: regularFont,
    color: mutedInk,
  });
  y -= 16;

  if (profile.fullName) {
    const lecturerLine = [profile.fullName, profile.jobTitle, profile.affiliation]
      .filter(Boolean)
      .join(' | ');
    page.drawText(fitText(lecturerLine, boldFont, 9.5, contentWidth), {
      x: margin,
      y,
      size: 9.5,
      font: boldFont,
      color: darkInk,
    });
    y -= 13;
  }

  const scopeText = buildActiveFilterSummary(periodLabel, startDate, endDate, contextFilters);
  for (const line of wrapLines(scopeText, regularFont, 8.5, contentWidth)) {
    page.drawText(line, { x: margin, y, size: 8.5, font: regularFont, color: mutedInk });
    y -= 11;
  }

  const activeIndicatorsLabel =
    'Indicators: ' +
    (TEACHING_REPORT_INDICATORS.filter((i) => selectedIndicators.includes(i.key))
      .map((i) => i.label)
      .join(', ') || 'None');
  for (const line of wrapLines(activeIndicatorsLabel, regularFont, 8, contentWidth)) {
    page.drawText(line, { x: margin, y, size: 8, font: regularFont, color: mutedInk });
    y -= 10;
  }

  y -= 4;
  page.drawLine({
    start: { x: margin, y },
    end: { x: pageWidth - margin, y },
    thickness: 1,
    color: borderInk,
  });
  y -= 12;

  if (hasSec(selectedSections, 'kpi')) {
    drawSectionHeader('KPI Summary');
    const kpiItems: Array<{ label: string; value: string; sub: string }> = [
      {
        label: 'Unique Courses',
        value: String(aggregation.kpis.uniqueCoursesCount),
        sub: 'Distinct course & class groups',
      },
    ];

    if (hasInd(selectedIndicators, 'credits')) {
      kpiItems.push({
        label: 'Total Credits',
        value: `${aggregation.kpis.totalCredits}`,
        sub: `T: ${aggregation.kpis.totalTheoryCredits} | P: ${aggregation.kpis.totalPracticalCredits}`,
      });
    }
    if (hasInd(selectedIndicators, 'sessions')) {
      kpiItems.push({
        label: 'Session Realization',
        value: `${aggregation.kpis.completedSessions} / ${aggregation.kpis.totalSessions}`,
        sub: `${aggregation.kpis.realizationPct}% completed`,
      });
    }
    if (hasInd(selectedIndicators, 'hours')) {
      kpiItems.push({
        label: 'Teaching Hours',
        value: `${aggregation.kpis.actualHours} hrs`,
        sub: `Planned: ${aggregation.kpis.plannedHours} hrs`,
      });
    }
    if (hasInd(selectedIndicators, 'attendance')) {
      kpiItems.push({
        label: 'Avg Attendance',
        value: `${aggregation.kpis.averageAttendancePct}%`,
        sub: `${aggregation.kpis.attendanceTrackedSessions} tracked sessions`,
      });
    }
    if (hasInd(selectedIndicators, 'evidence')) {
      kpiItems.push({
        label: 'Evidence Readiness',
        value: `${aggregation.kpis.evidenceReadinessPct}%`,
        sub: `${aggregation.kpis.coursesWithSkCount}/${aggregation.kpis.uniqueCoursesCount} with SK`,
      });
    }

    const colsPerRow = Math.min(4, Math.max(1, kpiItems.length));
    const cardGap = 10;
    const cardW = (contentWidth - cardGap * (colsPerRow - 1)) / colsPerRow;
    const cardH = 44;

    for (let i = 0; i < kpiItems.length; i += colsPerRow) {
      ensureSpace(cardH + 10);
      const slice = kpiItems.slice(i, i + colsPerRow);
      slice.forEach((card, idx) => {
        const cx = margin + idx * (cardW + cardGap);
        page.drawRectangle({
          x: cx,
          y: y - cardH,
          width: cardW,
          height: cardH,
          color: softFill,
          borderColor: borderInk,
          borderWidth: 0.75,
        });
        page.drawText(fitText(card.label, boldFont, 7.5, cardW - 14), {
          x: cx + 7,
          y: y - 12,
          size: 7.5,
          font: boldFont,
          color: mutedInk,
        });
        page.drawText(fitText(card.value, boldFont, 12, cardW - 14), {
          x: cx + 7,
          y: y - 27,
          size: 12,
          font: boldFont,
          color: primaryColor,
        });
        page.drawText(fitText(card.sub, regularFont, 7, cardW - 14), {
          x: cx + 7,
          y: y - 38,
          size: 7,
          font: regularFont,
          color: mutedInk,
        });
      });
      y -= cardH + 10;
    }
  }

  const drawTable = <T,>(
    rows: T[],
    columns: PdfColumnDef<T>[],
    emptyMessage: string
  ) => {
    if (rows.length === 0) {
      ensureSpace(20);
      page.drawText(emptyMessage, {
        x: margin,
        y,
        size: 9,
        font: regularFont,
        color: mutedInk,
      });
      y -= 18;
      return;
    }

    const rawSum = columns.reduce((s, c) => s + c.width, 0) || 1;
    const scaledCols = columns.map((c) => ({
      ...c,
      width: (c.width / rawSum) * contentWidth,
    }));

    const headerH = 20;
    const rowH = 18;

    const drawHeaderRow = () => {
      ensureSpace(headerH + rowH);
      page.drawRectangle({
        x: margin,
        y: y - headerH,
        width: contentWidth,
        height: headerH,
        color: primaryColor,
      });
      let cx = margin;
      for (const col of scaledCols) {
        const label = fitText(col.header, boldFont, 7.5, col.width - 8);
        const textW = boldFont.widthOfTextAtSize(label, 7.5);
        const tx =
          col.align === 'right' ? cx + col.width - 4 - textW : cx + 4;
        page.drawText(label, {
          x: tx,
          y: y - 13,
          size: 7.5,
          font: boldFont,
          color: rgb(1, 1, 1),
        });
        cx += col.width;
      }
      y -= headerH;
    };

    drawHeaderRow();

    rows.forEach((row, idx) => {
      if (y - rowH < margin + 18) {
        page = pdfDoc.addPage([pageWidth, pageHeight]);
        drawTopBar(page);
        y = pageHeight - margin;
        drawHeaderRow();
      }

      if (idx % 2 === 1) {
        page.drawRectangle({
          x: margin,
          y: y - rowH,
          width: contentWidth,
          height: rowH,
          color: softFill,
        });
      }

      page.drawLine({
        start: { x: margin, y: y - rowH },
        end: { x: pageWidth - margin, y: y - rowH },
        thickness: 0.4,
        color: borderInk,
      });

      let cx = margin;
      for (const col of scaledCols) {
        const rawVal = col.render(row, idx);
        const text = fitText(rawVal, regularFont, 7.5, col.width - 8);
        const textW = regularFont.widthOfTextAtSize(text, 7.5);
        const tx =
          col.align === 'right' ? cx + col.width - 4 - textW : cx + 4;
        page.drawText(text, {
          x: tx,
          y: y - 12,
          size: 7.5,
          font: regularFont,
          color: darkInk,
        });
        cx += col.width;
      }
      y -= rowH;
    });

    y -= 12;
  };

  if (hasSec(selectedSections, 'courseMatrix')) {
    drawSectionHeader('Course Workload Summary');

    const courseCols: PdfColumnDef<(typeof aggregation.courses)[number]>[] = [
      { header: 'No', width: 24, render: (_, i) => String(i + 1) },
      {
        header: 'Course',
        width: 170,
        render: (c) =>
          [c.courseCode, c.courseTitle, c.classGroup ? `(${c.classGroup})` : '']
            .filter(Boolean)
            .join(' '),
      },
    ];

    if (hasInd(selectedIndicators, 'academicContext')) {
      courseCols.push({
        header: 'Term / Institution',
        width: 135,
        render: (c) =>
          [c.academicYear, c.semester, c.institution].filter(Boolean).join(' - ') || '-',
      });
    }

    if (hasInd(selectedIndicators, 'courseClassification')) {
      courseCols.push({
        header: 'Level / Role',
        width: 95,
        render: (c) => [c.educationLevel, c.role].filter(Boolean).join(' / ') || '-',
      });
    }

    if (hasInd(selectedIndicators, 'credits')) {
      courseCols.push({
        header: 'Credits (T/P/Tot)',
        width: 82,
        align: 'right',
        render: (c) => `${c.theoryCredits}/${c.practicalCredits}/${c.totalCredits}`,
      });
    }

    if (hasInd(selectedIndicators, 'sessions')) {
      courseCols.push({
        header: 'Sessions',
        width: 62,
        align: 'right',
        render: (c) => `${c.completedSessions}/${c.totalSessions}`,
      });
    }

    if (hasInd(selectedIndicators, 'hours')) {
      courseCols.push({
        header: 'Hours (Act/Pln)',
        width: 78,
        align: 'right',
        render: (c) => `${c.actualHours}/${c.plannedHours}h`,
      });
    }

    if (hasInd(selectedIndicators, 'attendance')) {
      courseCols.push({
        header: 'Attend.',
        width: 55,
        align: 'right',
        render: (c) => `${c.averageAttendancePct}%`,
      });
    }

    if (hasInd(selectedIndicators, 'evidence')) {
      courseCols.push({
        header: 'SK / Evidence',
        width: 95,
        render: (c) =>
          `${c.skReferences[0] || 'No SK'} (${c.evidenceReadinessPct}%)`,
      });
    }

    drawTable(
      aggregation.courses,
      courseCols,
      'No course records matched the current filters.'
    );
  }

  if (hasSec(selectedSections, 'sessionLog')) {
    drawSectionHeader('Session Execution Log');

    const sessionCols: PdfColumnDef<(typeof aggregation.sessions)[number]>[] = [
      { header: 'No', width: 24, render: (_, i) => String(i + 1) },
      {
        header: 'Date',
        width: 68,
        render: (s) => formatTeachingDate(s.item.teachingDate),
      },
      {
        header: 'Course / Session',
        width: 155,
        render: (s) =>
          [
            s.item.courseCode || s.item.courseTitle,
            `Mtg ${s.item.meetingNo}`,
            s.item.classGroup,
          ]
            .filter(Boolean)
            .join(' - '),
      },
      { header: 'Status', width: 64, render: (s) => s.item.status },
    ];

    if (hasInd(selectedIndicators, 'hours')) {
      sessionCols.push({
        header: 'Time / Dur.',
        width: 95,
        render: (s) =>
          `${s.item.actualStartTime || s.item.startTime}-${s.item.actualEndTime || s.item.endTime} (${formatMinutesDuration(s.actualMinutes)})`,
      });
    }

    if (hasInd(selectedIndicators, 'pedagogy')) {
      sessionCols.push({
        header: 'Topic & Method',
        width: 155,
        render: (s) =>
          [s.item.topic || s.item.label, s.item.method].filter(Boolean).join(' | '),
      });
    }

    if (hasInd(selectedIndicators, 'attendance')) {
      sessionCols.push({
        header: 'Attendance',
        width: 72,
        align: 'right',
        render: (s) =>
          s.hasAttendanceData
            ? `${s.item.totalStudentsPresent || 0}/${s.item.plannedStudents || 0} (${s.attendanceRatePct}%)`
            : '-',
      });
    }

    if (hasInd(selectedIndicators, 'evidence')) {
      sessionCols.push({
        header: 'Evidence',
        width: 72,
        render: (s) =>
          `${s.item.skReference ? 'SK' : 'No SK'} (${s.evidenceCount}/5)`,
      });
    }

    if (hasInd(selectedIndicators, 'reflection')) {
      sessionCols.push({
        header: 'Reflection / Notes',
        width: 115,
        render: (s) => s.cleanReflection || s.cleanProblems || '-',
      });
    }

    drawTable(
      aggregation.sessions,
      sessionCols,
      'No session records matched the current filters.'
    );
  }

  const totalPages = pdfDoc.getPageCount();
  const pages = pdfDoc.getPages();
  pages.forEach((p, idx) => {
    const footer = `Page ${idx + 1} of ${totalPages}`;
    const fw = regularFont.widthOfTextAtSize(footer, 8);
    p.drawText(footer, {
      x: pageWidth - margin - fw,
      y: 16,
      size: 8,
      font: regularFont,
      color: mutedInk,
    });
  });

  const pdfBytes = await pdfDoc.save();
  const dateTag = new Date().toISOString().slice(0, 10);
  triggerBlobDownload(
    new Blob([pdfBytes.buffer as ArrayBuffer], { type: 'application/pdf' }),
    `${sanitizeFilename(`Teaching_Workload_Report_${dateTag}`)}.pdf`
  );
};
