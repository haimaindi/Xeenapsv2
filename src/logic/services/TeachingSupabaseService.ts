import { getSupabase } from '../libs/supabaseClient';
import {
  AssignmentType,
  CourseType,
  EducationLevel,
  ExternalLinkItem,
  SessionMode,
  SessionStatus,
  TeachingItem,
  TeachingRole,
  TeachingSlideAttachment,
  TeachingVaultItem,
} from '@logic/types';
import { getCurrentDeviceDate, getCurrentDeviceISO, getUserTimezone } from '@logic/utils';
import {
  executeResilientSelect,
  extractMissingSupabaseColumnName,
  isSupabaseColumnMismatchError,
} from '../utils/supabaseSelectHelper';
import {
  deleteJsonShard,
  hydrateManyWithConcurrency,
  readJsonShard,
  writeJsonShard,
} from './jsonShardHelper';
import { isValidS3AssetKey } from './unifiedStorageService';

const LOCAL_TEACHING_CACHE_KEY = 'xeenaps_teaching_v1_cache';

export const TEACHING_LIST_COLUMNS = [
  'id',
  'label',
  'teachingDate',
  'startTime',
  'endTime',
  'institution',
  'faculty',
  'program',
  'academicYear',
  'semester',
  'classGroup',
  'meetingNo',
  'mode',
  'plannedStudents',
  'location',
  'eventColor',
  'courseCode',
  'courseTitle',
  'topic',
  'totalStudentsPresent',
  'attendancePercentage',
  'status',
  'vaultJsonId',
  'storageNodeUrl',
  'created_datetime',
  'updated_datetime',
  'created_at',
  'updated_at',
].join(',');

export interface TeachingQueryOptions {
  status?: string;
  mode?: string;
}

const stripHtmlForSearch = (html?: string): string => {
  if (!html) return '';
  return String(html)
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
};

export const buildTeachingSearchAll = (item: Partial<TeachingItem>): string => {
  const vaultText = Array.isArray(item.vault_items)
    ? item.vault_items.map((v) => `${v.label || ''} ${v.url || ''}`).join(' ')
    : '';
  const refText = Array.isArray(item.referenceLinks)
    ? item.referenceLinks.map((r) => r.title || '').join(' ')
    : '';
  const slideText = Array.isArray(item.presentationId)
    ? item.presentationId.map((p) => `${p.title || ''} ${p.url || ''}`).join(' ')
    : '';
  const questionText = Array.isArray(item.questionBankId)
    ? item.questionBankId.map((q) => `${q.label || ''} ${q.questionText || ''}`).join(' ')
    : '';
  const extText = Array.isArray(item.attachmentLink)
    ? item.attachmentLink.map((a) => `${a.label || ''} ${a.url || ''}`).join(' ')
    : '';

  return [
    item.label,
    item.courseCode,
    item.courseTitle,
    item.topic,
    item.institution,
    item.faculty,
    item.program,
    item.academicYear,
    item.semester,
    item.classGroup,
    item.location,
    item.method,
    item.role,
    item.status,
    stripHtmlForSearch(item.learningOutcomes),
    stripHtmlForSearch(item.problems),
    stripHtmlForSearch(item.reflection),
    refText,
    slideText,
    questionText,
    extText,
    vaultText,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
};

const parseJsonArray = (raw: any): any[] => {
  if (Array.isArray(raw)) return raw;
  if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
};

const normalizeVaultItems = (raw: any): TeachingVaultItem[] => {
  return parseJsonArray(raw)
    .filter((v) => v && typeof v === 'object')
    .map((v, idx) => ({
      id: String(v.id || `vault-${idx}-${v.fileId || v.url || v.label || 'item'}`),
      type: v.type === 'FILE' ? 'FILE' : 'LINK',
      fileId: v.fileId ? String(v.fileId) : undefined,
      nodeId: v.nodeId ? String(v.nodeId) : undefined,
      url: v.url ? String(v.url) : undefined,
      label: String(v.label || (v.type === 'FILE' ? 'Attached File' : 'External Link')),
      mimeType: v.mimeType ? String(v.mimeType) : undefined,
      nodeUrl: v.nodeUrl ? String(v.nodeUrl) : undefined,
      sizeBytes: typeof v.sizeBytes === 'number' && Number.isFinite(v.sizeBytes) && v.sizeBytes >= 0 ? Math.trunc(v.sizeBytes) : undefined,
      createdAt: v.createdAt ? String(v.createdAt) : undefined,
    }));
};

const normalizeReferenceLinks = (raw: any): { id: string; title: string }[] => {
  return parseJsonArray(raw)
    .filter((r) => r && typeof r === 'object' && r.id)
    .map((r) => ({
      id: String(r.id),
      title: String(r.title || 'Untitled Library Reference'),
    }));
};

const normalizePresentationItems = (raw: any): TeachingSlideAttachment[] => {
  return parseJsonArray(raw)
    .filter((p) => p && typeof p === 'object' && (p.id || p.title || p.url || p.fileId))
    .map((p, idx) => ({
      id: String(p.id || `slide-${idx}`),
      title: String(p.title || 'Presentation Slides'),
      url: p.url ? String(p.url) : undefined,
      fileId: p.fileId ? String(p.fileId) : undefined,
      nodeId: p.nodeId ? String(p.nodeId) : undefined,
      nodeUrl: p.nodeUrl ? String(p.nodeUrl) : undefined,
      sizeBytes: typeof p.sizeBytes === 'number' && Number.isFinite(p.sizeBytes) && p.sizeBytes >= 0 ? Math.trunc(p.sizeBytes) : undefined,
      mimeType: p.mimeType ? String(p.mimeType) : undefined,
    }));
};

const normalizeQuestionBankItems = (
  raw: any
): { id: string; label: string; questionText: string }[] => {
  return parseJsonArray(raw)
    .filter((q) => q && typeof q === 'object' && q.id)
    .map((q) => ({
      id: String(q.id),
      label: String(q.label || 'Question'),
      questionText: String(q.questionText || ''),
    }));
};

const normalizeExternalLinks = (raw: any): ExternalLinkItem[] => {
  return parseJsonArray(raw)
    .filter((a) => a && typeof a === 'object' && (a.url || a.label))
    .map((a) => ({
      label: String(a.label || 'External Resource'),
      url: String(a.url || ''),
    }));
};

const toSafeInt = (val: any, fallback: number = 0): number => {
  if (val === null || val === undefined || val === '') return fallback;
  const parsed = Number(val);
  return Number.isFinite(parsed) ? Math.max(0, Math.round(parsed)) : fallback;
};

const toSafeFloat = (val: any, fallback: number = 0): number => {
  if (val === null || val === undefined || val === '') return fallback;
  const parsed = Number(val);
  return Number.isFinite(parsed) ? Math.max(0, parsed) : fallback;
};

export const computeDurationString = (startTime?: string, endTime?: string): string => {
  if (!startTime || !endTime) return '';
  const sParts = startTime.split(':').map(Number);
  const eParts = endTime.split(':').map(Number);
  if (sParts.length < 2 || eParts.length < 2) return '';
  const startMins = sParts[0] * 60 + sParts[1];
  const endMins = eParts[0] * 60 + eParts[1];
  if (!Number.isFinite(startMins) || !Number.isFinite(endMins) || endMins <= startMins) {
    return '';
  }
  const diff = endMins - startMins;
  const hrs = Math.floor(diff / 60);
  const mins = diff % 60;
  if (hrs > 0 && mins > 0) return `${hrs}h ${mins}m`;
  if (hrs > 0) return `${hrs}h`;
  return `${mins}m`;
};

export const computeAttendanceRate = (present?: number, planned?: number): number => {
  const p = Number(present || 0);
  const target = Number(planned || 0);
  if (!Number.isFinite(p) || !Number.isFinite(target) || target <= 0 || p <= 0) return 0;
  return Math.min(100, Math.round((p / target) * 1000) / 10);
};

export const normalizeTeachingRow = (row: any): TeachingItem => {
  const nowIso = getCurrentDeviceISO();
  const today = getCurrentDeviceDate();
  const yearNow = new Date().getFullYear();

  const plannedStudents = toSafeInt(row.plannedStudents ?? row.planned_students, 0);
  const totalStudentsPresent = toSafeInt(
    row.totalStudentsPresent ?? row.total_students_present,
    0
  );
  const actualStartTime = String(row.actualStartTime ?? row.actual_start_time ?? '');
  const actualEndTime = String(row.actualEndTime ?? row.actual_end_time ?? '');
  const computedDuration = computeDurationString(actualStartTime, actualEndTime);
  const teachingDuration =
    computedDuration || String(row.teachingDuration ?? row.teaching_duration ?? '');

  const rawPct = row.attendancePercentage ?? row.attendance_percentage;
  const attendancePercentage =
    plannedStudents > 0
      ? computeAttendanceRate(totalStudentsPresent, plannedStudents)
      : toSafeFloat(rawPct, 0);

  return {
    id: String(row.id || ''),
    label: String(row.label || ''),
    teachingDate: String(row.teachingDate || row.teaching_date || row.date || today),
    startTime: String(row.startTime || row.start_time || '08:00'),
    endTime: String(row.endTime || row.end_time || '10:00'),
    institution: String(row.institution || ''),
    faculty: String(row.faculty || ''),
    program: String(row.program || row.study_program || ''),
    academicYear: String(
      row.academicYear || row.academic_year || `${yearNow}/${yearNow + 1}`
    ),
    semester: String(row.semester || 'Odd'),
    classGroup: String(row.classGroup || row.class_group || ''),
    meetingNo: toSafeInt(row.meetingNo ?? row.meeting_number, 1),
    mode: (row.mode || SessionMode.OFFLINE) as SessionMode,
    plannedStudents,
    location: String(row.location || row.location_venue || ''),
    eventColor: String(row.eventColor || row.event_color || '#004A74'),
    skReference: String(row.skReference || row.sk_reference || ''),

    courseCode: String(row.courseCode || row.course_code || ''),
    courseTitle: String(row.courseTitle || row.course_title || ''),
    theoryCredits: toSafeFloat(row.theoryCredits ?? row.theory_credits, 2),
    practicalCredits: toSafeFloat(row.practicalCredits ?? row.practical_credits, 0),
    courseType: (row.courseType || row.course_type || CourseType.WAJIB_PRODI) as CourseType,
    educationLevel: (row.educationLevel ||
      row.education_level ||
      EducationLevel.S1) as EducationLevel,
    topic: String(row.topic || row.planned_topic || ''),
    method: String(row.method || row.teaching_method || 'Lecture'),
    role: (row.role || row.lecturer_assigned_role || TeachingRole.MANDIRI) as TeachingRole,
    learningOutcomes: String(row.learningOutcomes || row.learning_outcomes || ''),
    referenceLinks: normalizeReferenceLinks(row.referenceLinks ?? row.reference_links),
    presentationId: normalizePresentationItems(row.presentationId ?? row.presentation_id),
    questionBankId: normalizeQuestionBankItems(row.questionBankId ?? row.question_bank_id),
    attachmentLink: normalizeExternalLinks(row.attachmentLink ?? row.attachment_link),
    syllabusLink: String(row.syllabusLink || row.syllabus_link || ''),
    lectureNotesLink: String(row.lectureNotesLink || row.lecture_notes_link || ''),

    actualStartTime,
    actualEndTime,
    teachingDuration,
    totalStudentsPresent,
    attendancePercentage,
    attendanceListLink: String(row.attendanceListLink || row.attendance_list_link || ''),
    assignmentType: (row.assignmentType ||
      row.assignment_type ||
      AssignmentType.NONE) as AssignmentType,
    assessmentCriteria: String(row.assessmentCriteria || row.assessment_criteria || ''),
    problems: String(row.problems || row.obstacles_problems || ''),
    reflection: String(row.reflection || row.lecturer_self_reflection || ''),

    status: (row.status || SessionStatus.PLANNED) as SessionStatus,
    vaultJsonId: String(row.vaultJsonId || row.vault_json_id || ''),
    vault_items: normalizeVaultItems(row.vault_items),
    storageNodeUrl: String(row.storageNodeUrl || row.storage_node_url || ''),
    createdAt: String(row.createdAt || row.created_at || row.created_datetime || nowIso),
    updatedAt: String(
      row.updatedAt || row.updated_at || row.updated_datetime || row.created_at || nowIso
    ),
  };
};

const safeReadLocalTeaching = (): TeachingItem[] => {
  try {
    if (typeof window === 'undefined') return [];
    const raw = localStorage.getItem(LOCAL_TEACHING_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(normalizeTeachingRow) : [];
  } catch {
    return [];
  }
};

const safeWriteLocalTeaching = (items: TeachingItem[]): void => {
  try {
    if (typeof window === 'undefined') return;
    localStorage.setItem(LOCAL_TEACHING_CACHE_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage quota issues
  }
};

const mergeSlimTeachingWithCache = (
  slimItems: TeachingItem[],
  cachedExisting: TeachingItem[]
): TeachingItem[] => {
  if (!cachedExisting.length) return slimItems;
  const byId = new Map(cachedExisting.map((item) => [item.id, item]));
  return slimItems.map((slim) => {
    const prev = byId.get(slim.id);
    if (!prev || (prev.updatedAt && slim.updatedAt && prev.updatedAt !== slim.updatedAt)) {
      return slim;
    }
    return {
      ...prev,
      ...slim,
      skReference: prev.skReference,
      theoryCredits: prev.theoryCredits,
      practicalCredits: prev.practicalCredits,
      courseType: prev.courseType,
      educationLevel: prev.educationLevel,
      method: prev.method,
      role: prev.role,
      learningOutcomes: prev.learningOutcomes,
      referenceLinks: prev.referenceLinks,
      presentationId: prev.presentationId,
      questionBankId: prev.questionBankId,
      attachmentLink: prev.attachmentLink,
      syllabusLink: prev.syllabusLink,
      lectureNotesLink: prev.lectureNotesLink,
      actualStartTime: prev.actualStartTime,
      actualEndTime: prev.actualEndTime,
      teachingDuration: prev.teachingDuration,
      attendanceListLink: prev.attendanceListLink,
      assignmentType: prev.assignmentType,
      assessmentCriteria: prev.assessmentCriteria,
      problems: prev.problems,
      reflection: prev.reflection,
      vaultJsonId: prev.vaultJsonId,
      vault_items: prev.vault_items,
      storageNodeUrl: prev.storageNodeUrl,
    };
  });
};

const sortTeachingLocal = (list: TeachingItem[]): TeachingItem[] => {
  return [...list].sort((a, b) => {
    const dateCmp = (b.teachingDate || '').localeCompare(a.teachingDate || '');
    if (dateCmp !== 0) return dateCmp;
    const timeCmp = (b.startTime || '').localeCompare(a.startTime || '');
    if (timeCmp !== 0) return timeCmp;
    return (b.updatedAt || '').localeCompare(a.updatedAt || '');
  });
};

const filterTeachingLocal = (
  list: TeachingItem[],
  search: string,
  startDate?: string,
  endDate?: string,
  options?: TeachingQueryOptions
): TeachingItem[] => {
  let out = list;

  if (options?.status && options.status !== 'All') {
    out = out.filter((item) => item.status === options.status);
  }
  if (options?.mode && options.mode !== 'All') {
    out = out.filter((item) => item.mode === options.mode);
  }
  if (startDate) {
    out = out.filter((item) => (item.teachingDate || '') >= startDate);
  }
  if (endDate) {
    out = out.filter((item) => (item.teachingDate || '') <= endDate);
  }

  const q = search.trim().toLowerCase();
  if (q) {
    out = out.filter((item) => buildTeachingSearchAll(item).includes(q));
  }

  return out;
};

export const fetchTeachingPaginatedFromSupabase = async (
  page: number = 1,
  limit: number = 100,
  search: string = '',
  startDate?: string,
  endDate?: string,
  signal?: AbortSignal,
  options?: TeachingQueryOptions
): Promise<{ items: TeachingItem[]; totalCount: number }> => {
  const cachedAll = safeReadLocalTeaching();
  const client = getSupabase();

  if (!client) {
    const filtered = sortTeachingLocal(
      filterTeachingLocal(cachedAll, search, startDate, endDate, options)
    );
    const from = (page - 1) * limit;
    return {
      items: filtered.slice(from, from + limit),
      totalCount: filtered.length,
    };
  }

  try {
    const from = (page - 1) * limit;
    const to = from + limit - 1;
    const cleanSearch = search.trim();

    const { data, count, error } = await executeResilientSelect(
      TEACHING_LIST_COLUMNS,
      async (activeColumns) => {
        let query = client.from('teaching_items').select(activeColumns, { count: 'exact' });

        if (options?.status && options.status !== 'All') {
          query = query.eq('status', options.status);
        }
        if (options?.mode && options.mode !== 'All') {
          query = query.eq('mode', options.mode);
        }

        if (cleanSearch) {
          query = query.ilike('search_all', `%${cleanSearch.toLowerCase()}%`);
        }

        if (startDate) {
          query = query.gte('teachingDate', startDate);
        }
        if (endDate) {
          query = query.lte('teachingDate', endDate);
        }

        query = query
          .order('teachingDate', { ascending: false })
          .order('startTime', { ascending: false })
          .range(from, to);

        if (signal) {
          query = query.abortSignal(signal);
        }

        return await query;
      }
    );

    if (error) {
      if (error.code !== 'PGRST205' && !error.message?.includes('schema cache')) {
        console.warn('[TeachingSupabaseService] Fetch failed, using local cache:', error.message);
      }
      const filtered = sortTeachingLocal(
        filterTeachingLocal(cachedAll, search, startDate, endDate, options)
      );
      return {
        items: filtered.slice(from, from + limit),
        totalCount: filtered.length,
      };
    }

    const normalized = (data || []).map(normalizeTeachingRow);

    if (
      page === 1 &&
      !cleanSearch &&
      !startDate &&
      !endDate &&
      (!options?.status || options.status === 'All') &&
      (!options?.mode || options.mode === 'All')
    ) {
      safeWriteLocalTeaching(mergeSlimTeachingWithCache(normalized, cachedAll));
    }

    return {
      items: normalized,
      totalCount: count ?? normalized.length,
    };
  } catch (err) {
    console.warn('[TeachingSupabaseService] Unexpected fetch error, using local cache:', err);
    const filtered = sortTeachingLocal(
      filterTeachingLocal(cachedAll, search, startDate, endDate, options)
    );
    const from = (page - 1) * limit;
    return {
      items: filtered.slice(from, from + limit),
      totalCount: filtered.length,
    };
  }
};

export const fetchTeachingPaginatedLookahead = async (
  page: number = 1,
  limit: number = 25,
  search: string = '',
  startDate?: string,
  endDate?: string,
  signal?: AbortSignal,
  options?: TeachingQueryOptions
): Promise<{ items: TeachingItem[]; hasMore: boolean }> => {
  const cachedAll = safeReadLocalTeaching();
  const safePage = Math.max(1, page);
  const safeLimit = Math.max(1, limit);
  const from = (safePage - 1) * safeLimit;
  const to = from + safeLimit; // Fetch limit + 1 rows (e.g. 26) without COUNT(*)

  const client = getSupabase();
  if (!client) {
    const filtered = sortTeachingLocal(
      filterTeachingLocal(cachedAll, search, startDate, endDate, options)
    );
    const slice = filtered.slice(from, to + 1);
    const hasMore = slice.length > safeLimit;
    return {
      items: hasMore ? slice.slice(0, safeLimit) : slice,
      hasMore,
    };
  }

  try {
    const cleanSearch = search.trim();
    const { data, error } = await executeResilientSelect(
      TEACHING_LIST_COLUMNS,
      async (activeColumns) => {
        let query = client.from('teaching_items').select(activeColumns);

        if (options?.status && options.status !== 'All') {
          query = query.eq('status', options.status);
        }
        if (options?.mode && options.mode !== 'All') {
          query = query.eq('mode', options.mode);
        }

        if (cleanSearch) {
          const safeTerm = cleanSearch.replace(/[%_,()]/g, ' ').replace(/\s+/g, ' ').trim();
          if (safeTerm) {
            const tokens = safeTerm.split(' ').filter(Boolean).slice(0, 6);
            for (const token of tokens) {
              query = query.ilike('search_all', `%${token.toLowerCase()}%`);
            }
          }
        }

        if (startDate) {
          query = query.gte('teachingDate', startDate);
        }
        if (endDate) {
          query = query.lte('teachingDate', endDate);
        }

        query = query
          .order('teachingDate', { ascending: false })
          .order('startTime', { ascending: false })
          .order('id', { ascending: true })
          .range(from, to);

        if (signal) {
          query = query.abortSignal(signal);
        }

        return await query;
      }
    );

    if (error) {
      const filtered = sortTeachingLocal(
        filterTeachingLocal(cachedAll, search, startDate, endDate, options)
      );
      const slice = filtered.slice(from, to + 1);
      const hasMore = slice.length > safeLimit;
      return {
        items: hasMore ? slice.slice(0, safeLimit) : slice,
        hasMore,
      };
    }

    const rawRows = data || [];
    const hasMore = rawRows.length > safeLimit;
    const sliced = hasMore ? rawRows.slice(0, safeLimit) : rawRows;
    return {
      items: sliced.map(normalizeTeachingRow),
      hasMore,
    };
  } catch {
    const filtered = sortTeachingLocal(
      filterTeachingLocal(cachedAll, search, startDate, endDate, options)
    );
    const slice = filtered.slice(from, to + 1);
    const hasMore = slice.length > safeLimit;
    return {
      items: hasMore ? slice.slice(0, safeLimit) : slice,
      hasMore,
    };
  }
};

interface TeachingS3ShardPayload {
  version: number;
  id: string;
  updatedAt: string;
  learningOutcomes: string;
  referenceLinks: { id: string; title: string }[];
  presentationId: TeachingSlideAttachment[];
  questionBankId: { id: string; label: string; questionText: string }[];
  attachmentLink: ExternalLinkItem[];
  assessmentCriteria: string;
  problems: string;
  reflection: string;
  vault_items: TeachingVaultItem[];
}

const hasHeavyTeachingContent = (item: TeachingItem): boolean =>
  Boolean(
    item.learningOutcomes?.trim() ||
      item.assessmentCriteria?.trim() ||
      item.problems?.trim() ||
      item.reflection?.trim() ||
      (item.referenceLinks && item.referenceLinks.length > 0) ||
      (item.presentationId && item.presentationId.length > 0) ||
      (item.questionBankId && item.questionBankId.length > 0) ||
      (item.attachmentLink && item.attachmentLink.length > 0) ||
      (item.vault_items && item.vault_items.length > 0)
  );

const buildTeachingSearchIndex = (item: TeachingItem): string => {
  const parts = [
    stripHtmlForSearch(item.learningOutcomes),
    stripHtmlForSearch(item.problems),
    stripHtmlForSearch(item.reflection),
    stripHtmlForSearch(item.assessmentCriteria),
    ...(item.referenceLinks || []).map((r) => r.title || ''),
    ...(item.presentationId || []).map((p) => `${p.title || ''} ${p.url || ''}`),
    ...(item.questionBankId || []).map((q) => `${q.label || ''} ${q.questionText || ''}`),
    ...(item.attachmentLink || []).map((a) => `${a.label || ''} ${a.url || ''}`),
    ...(item.vault_items || []).map((v) => `${v.label || ''} ${v.url || ''}`),
  ];
  return parts.filter(Boolean).join(' ').replace(/\s+/g, ' ').trim().slice(0, 700);
};

const hydrateTeachingFromS3 = async (item: TeachingItem): Promise<TeachingItem> => {
  if (!isValidS3AssetKey(item.vaultJsonId)) return item;
  if (hasHeavyTeachingContent(item)) return item;

  const shard = await readJsonShard<TeachingS3ShardPayload>({
    jsonId: item.vaultJsonId,
    nodeUrl: item.storageNodeUrl,
    kind: 'teaching',
  });
  if (!shard || typeof shard !== 'object') return item;

  return {
    ...item,
    learningOutcomes: shard.learningOutcomes ?? item.learningOutcomes,
    referenceLinks:
      Array.isArray(shard.referenceLinks) && shard.referenceLinks.length > 0
        ? normalizeReferenceLinks(shard.referenceLinks)
        : item.referenceLinks,
    presentationId:
      Array.isArray(shard.presentationId) && shard.presentationId.length > 0
        ? normalizePresentationItems(shard.presentationId)
        : item.presentationId,
    questionBankId:
      Array.isArray(shard.questionBankId) && shard.questionBankId.length > 0
        ? normalizeQuestionBankItems(shard.questionBankId)
        : item.questionBankId,
    attachmentLink:
      Array.isArray(shard.attachmentLink) && shard.attachmentLink.length > 0
        ? normalizeExternalLinks(shard.attachmentLink)
        : item.attachmentLink,
    assessmentCriteria: shard.assessmentCriteria ?? item.assessmentCriteria,
    problems: shard.problems ?? item.problems,
    reflection: shard.reflection ?? item.reflection,
    vault_items:
      Array.isArray(shard.vault_items) && shard.vault_items.length > 0
        ? normalizeVaultItems(shard.vault_items)
        : item.vault_items,
  };
};

export const fetchAllTeachingForReportFromSupabase = async (
  startDate?: string,
  endDate?: string,
  signal?: AbortSignal
): Promise<TeachingItem[]> => {
  const cachedAll = safeReadLocalTeaching();
  const client = getSupabase();

  if (!client) {
    return sortTeachingLocal(
      filterTeachingLocal(cachedAll, '', startDate, endDate)
    );
  }

  const PAGE_SIZE = 500;
  const collected: TeachingItem[] = [];
  let pageIndex = 0;

  try {
    while (true) {
      if (signal?.aborted) break;

      const from = pageIndex * PAGE_SIZE;
      const to = from + PAGE_SIZE - 1;

      let query = client.from('teaching_items').select('*');

      if (startDate) {
        query = query.gte('teachingDate', startDate);
      }
      if (endDate) {
        query = query.lte('teachingDate', endDate);
      }

      query = query
        .order('teachingDate', { ascending: false })
        .order('startTime', { ascending: false })
        .order('id', { ascending: true })
        .range(from, to);

      if (signal) {
        query = query.abortSignal(signal);
      }

      const { data, error } = await query;

      if (error) {
        if (collected.length > 0) break;
        return sortTeachingLocal(
          filterTeachingLocal(cachedAll, '', startDate, endDate)
        );
      }

      const rows = data || [];
      for (const row of rows) {
        collected.push(normalizeTeachingRow(row));
      }

      if (rows.length < PAGE_SIZE) {
        break;
      }

      pageIndex += 1;
    }

    const hydrated = await hydrateManyWithConcurrency(collected, hydrateTeachingFromS3, 5);
    return sortTeachingLocal(hydrated);
  } catch {
    if (collected.length > 0) {
      return sortTeachingLocal(collected);
    }
    return sortTeachingLocal(
      filterTeachingLocal(cachedAll, '', startDate, endDate)
    );
  }
};

export const fetchTeachingByIdFromSupabase = async (
  id: string
): Promise<TeachingItem | null> => {
  if (!id) return null;

  const localHit = safeReadLocalTeaching().find((t) => t.id === id) || null;
  const client = getSupabase();
  if (!client) return localHit;

  try {
    const { data, error } = await client
      .from('teaching_items')
      .select('*')
      .eq('id', id)
      .maybeSingle();

    if (error || !data) return localHit;
    const fullItem = await hydrateTeachingFromS3(normalizeTeachingRow(data));
    const currentLocal = safeReadLocalTeaching();
    const nextLocal = currentLocal.some((t) => t.id === fullItem.id)
      ? currentLocal.map((t) => (t.id === fullItem.id ? fullItem : t))
      : [fullItem, ...currentLocal];
    safeWriteLocalTeaching(sortTeachingLocal(nextLocal));
    return fullItem;
  } catch {
    return localHit;
  }
};

export const upsertTeachingToSupabase = async (
  item: Partial<TeachingItem>
): Promise<boolean> => {
  if (!item?.id) return false;

  const normalized = normalizeTeachingRow(item);
  const nowIso = getCurrentDeviceISO();
  const tz = getUserTimezone();

  const itemToCache: TeachingItem = {
    ...normalized,
    createdAt: normalized.createdAt || nowIso,
    updatedAt: nowIso,
  };

  const client = getSupabase();

  let previousKey = itemToCache.vaultJsonId || '';
  let previousNodeUrl = itemToCache.storageNodeUrl || '';
  if (client && !previousKey) {
    try {
      const { data: existingRow } = await client
        .from('teaching_items')
        .select('vaultJsonId,storageNodeUrl')
        .eq('id', itemToCache.id)
        .maybeSingle();
      if (existingRow) {
        previousKey = String((existingRow as any).vaultJsonId || '');
        previousNodeUrl = String((existingRow as any).storageNodeUrl || '');
      }
    } catch {
      // Non-fatal pre-migration lookup
    }
  }

  let vaultJsonId = previousKey;
  let storageNodeUrl = previousNodeUrl;
  let shardedToS3 = false;

  if (client && hasHeavyTeachingContent(itemToCache)) {
    const shardRes = await writeJsonShard<TeachingS3ShardPayload>({
      kind: 'teaching',
      prefix: 'teaching',
      id: itemToCache.id,
      payload: {
        version: 1,
        id: itemToCache.id,
        updatedAt: nowIso,
        learningOutcomes: itemToCache.learningOutcomes || '',
        referenceLinks: Array.isArray(itemToCache.referenceLinks) ? itemToCache.referenceLinks : [],
        presentationId: Array.isArray(itemToCache.presentationId) ? itemToCache.presentationId : [],
        questionBankId: Array.isArray(itemToCache.questionBankId) ? itemToCache.questionBankId : [],
        attachmentLink: Array.isArray(itemToCache.attachmentLink) ? itemToCache.attachmentLink : [],
        assessmentCriteria: itemToCache.assessmentCriteria || '',
        problems: itemToCache.problems || '',
        reflection: itemToCache.reflection || '',
        vault_items: Array.isArray(itemToCache.vault_items) ? itemToCache.vault_items : [],
      },
      previousKey,
      previousNodeUrl,
    });
    if (shardRes.sharded && isValidS3AssetKey(shardRes.jsonId)) {
      vaultJsonId = shardRes.jsonId;
      storageNodeUrl = shardRes.nodeUrl;
      shardedToS3 = true;
      itemToCache.vaultJsonId = vaultJsonId;
      itemToCache.storageNodeUrl = storageNodeUrl;
    }
  } else if (client && isValidS3AssetKey(previousKey)) {
    await deleteJsonShard(previousKey, previousNodeUrl);
    vaultJsonId = '';
    storageNodeUrl = '';
    itemToCache.vaultJsonId = '';
    itemToCache.storageNodeUrl = '';
  }

  const currentLocal = safeReadLocalTeaching();
  const existsIdx = currentLocal.findIndex((t) => t.id === itemToCache.id);
  const nextLocal =
    existsIdx >= 0
      ? currentLocal.map((t) => (t.id === itemToCache.id ? itemToCache : t))
      : [itemToCache, ...currentLocal];
  safeWriteLocalTeaching(sortTeachingLocal(nextLocal));

  if (!client) return true;

  const payload: Record<string, any> = {
    id: itemToCache.id,
    label: itemToCache.label.trim(),
    teachingDate: itemToCache.teachingDate || '',
    startTime: itemToCache.startTime || '',
    endTime: itemToCache.endTime || '',
    institution: itemToCache.institution.trim(),
    faculty: itemToCache.faculty.trim(),
    program: itemToCache.program.trim(),
    academicYear: itemToCache.academicYear.trim(),
    semester: itemToCache.semester.trim(),
    classGroup: itemToCache.classGroup.trim(),
    meetingNo: toSafeInt(itemToCache.meetingNo, 1),
    mode: itemToCache.mode || SessionMode.OFFLINE,
    plannedStudents: toSafeInt(itemToCache.plannedStudents, 0),
    location: itemToCache.location.trim(),
    eventColor: itemToCache.eventColor || '#004A74',
    skReference: itemToCache.skReference || '',
    courseCode: itemToCache.courseCode.trim(),
    courseTitle: itemToCache.courseTitle.trim(),
    theoryCredits: toSafeFloat(itemToCache.theoryCredits, 2),
    practicalCredits: toSafeFloat(itemToCache.practicalCredits, 0),
    courseType: itemToCache.courseType || CourseType.WAJIB_PRODI,
    educationLevel: itemToCache.educationLevel || EducationLevel.S1,
    topic: itemToCache.topic.trim(),
    method: itemToCache.method.trim() || 'Lecture',
    role: itemToCache.role || TeachingRole.MANDIRI,
    learningOutcomes: shardedToS3 ? '' : (itemToCache.learningOutcomes || ''),
    referenceLinks: shardedToS3 ? [] : (Array.isArray(itemToCache.referenceLinks) ? itemToCache.referenceLinks : []),
    presentationId: shardedToS3 ? [] : (Array.isArray(itemToCache.presentationId) ? itemToCache.presentationId : []),
    questionBankId: shardedToS3 ? [] : (Array.isArray(itemToCache.questionBankId) ? itemToCache.questionBankId : []),
    attachmentLink: shardedToS3 ? [] : (Array.isArray(itemToCache.attachmentLink) ? itemToCache.attachmentLink : []),
    syllabusLink: itemToCache.syllabusLink || '',
    lectureNotesLink: itemToCache.lectureNotesLink || '',
    actualStartTime: itemToCache.actualStartTime || '',
    actualEndTime: itemToCache.actualEndTime || '',
    teachingDuration: itemToCache.teachingDuration || '',
    totalStudentsPresent: toSafeInt(itemToCache.totalStudentsPresent, 0),
    attendancePercentage: toSafeFloat(itemToCache.attendancePercentage, 0),
    attendanceListLink: itemToCache.attendanceListLink || '',
    assignmentType: itemToCache.assignmentType || AssignmentType.NONE,
    assessmentCriteria: shardedToS3 ? '' : (itemToCache.assessmentCriteria || ''),
    problems: shardedToS3 ? '' : (itemToCache.problems || ''),
    reflection: shardedToS3 ? '' : (itemToCache.reflection || ''),
    status: itemToCache.status || SessionStatus.PLANNED,
    vaultJsonId: vaultJsonId || '',
    vault_items: shardedToS3 ? [] : (Array.isArray(itemToCache.vault_items) ? itemToCache.vault_items : []),
    storageNodeUrl: storageNodeUrl || '',
    search_index: buildTeachingSearchIndex(itemToCache),
    search_all: buildTeachingSearchAll(itemToCache),
    created_datetime: itemToCache.createdAt || nowIso,
    updated_datetime: nowIso,
    updated_at: nowIso,
    created_by: 'admin-01',
    updated_by: 'admin-01',
    created_timezone: tz,
    updated_timezone: tz,
  };

  try {
    let activePayload = { ...payload };
    let { error } = await client
      .from('teaching_items')
      .upsert(activePayload, { onConflict: 'id' });

    for (let attempt = 0; error && isSupabaseColumnMismatchError(error) && attempt < 6; attempt++) {
      const missingCol = extractMissingSupabaseColumnName(error);
      if (!missingCol || missingCol === 'id') break;
      const matchingKey = Object.keys(activePayload).find(
        (k) => k.toLowerCase() === missingCol.toLowerCase()
      );
      if (!matchingKey) break;
      delete activePayload[matchingKey];
      const retry = await client.from('teaching_items').upsert(activePayload, { onConflict: 'id' });
      error = retry.error;
    }

    if (error) {
      console.warn('[TeachingSupabaseService] Upsert deferred to local cache:', error.message);
      return true;
    }
    return true;
  } catch (err) {
    console.warn('[TeachingSupabaseService] Upsert exception:', err);
    return true;
  }
};

export const deleteTeachingFromSupabase = async (id: string): Promise<boolean> => {
  if (!id) return false;

  const filteredLocal = safeReadLocalTeaching().filter((t) => t.id !== id);
  safeWriteLocalTeaching(filteredLocal);

  const client = getSupabase();
  if (!client) return true;

  try {
    const { data: existing } = await client
      .from('teaching_items')
      .select('vaultJsonId,storageNodeUrl')
      .eq('id', id)
      .maybeSingle();
    if (existing) {
      await deleteJsonShard(
        String((existing as any).vaultJsonId || ''),
        String((existing as any).storageNodeUrl || '')
      );
    }
  } catch {
    // Non-blocking S3 shard cleanup
  }

  try {
    const { error } = await client.from('teaching_items').delete().eq('id', id);
    if (error) {
      console.error('[TeachingSupabaseService] Delete error:', error.message);
      return false;
    }
    return true;
  } catch {
    return false;
  }
};
