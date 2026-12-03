import {
  ResearchExternalPublication,
  ResearchVaultItem,
  TracerFinanceAttachment,
  TracerFinanceItem,
  TracerLog,
  TracerLogAttachment,
  TracerProject,
  TracerReference,
  TracerSavedQuote,
  TracerStatus,
  TracerTodo,
} from '@logic/types';
import { getCurrentDeviceISO, getUserTimezone } from '@logic/utils';
import { executeResilientSelect } from '../utils/supabaseSelectHelper';
import { getSupabase } from './supabaseClient';
import {
  deleteJsonShard,
  hydrateManyWithConcurrency,
  readJsonShard,
  writeJsonShard,
} from './jsonShardHelper';
import { isValidS3AssetKey } from './unifiedStorageService';

export const TRACER_LIST_COLUMNS = [
  'id',
  'title',
  'label',
  'topic',
  'category',
  'authors',
  'startDate',
  'estEndDate',
  'status',
  'progress',
  'linkedPublicationIds',
  'externalPubsCount',
  'vaultJsonId',
  'storageNodeUrl',
  'createdAt',
  'updatedAt',
  'created_at',
  'updated_at',
].join(',');

export interface ResearchProjectQueryFilters {
  status?: string;
  category?: string;
}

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

const parseStringArray = (raw: any): string[] => {
  if (Array.isArray(raw)) {
    return raw.map((item) => String(item || '').trim()).filter(Boolean);
  }
  if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.map((item) => String(item || '').trim()).filter(Boolean);
      }
    } catch {
      return raw
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean);
    }
  }
  return [];
};

const normalizeVaultList = (
  raw: any,
  prefix = 'res-vault'
): ResearchVaultItem[] => {
  return parseJsonArray(raw)
    .filter((v) => v && typeof v === 'object')
    .map((v, idx) => ({
      id: String(v.id || `${prefix}-${idx}-${v.fileId || v.url || v.label || 'item'}`),
      type: v.type === 'FILE' ? 'FILE' : 'LINK',
      label: String(v.label || (v.type === 'FILE' ? 'Attached File' : 'External Link')),
      url: v.url ? String(v.url) : undefined,
      fileId: v.fileId ? String(v.fileId) : undefined,
      nodeId: v.nodeId ? String(v.nodeId) : undefined,
      nodeUrl: v.nodeUrl ? String(v.nodeUrl) : undefined,
      sizeBytes: typeof v.sizeBytes === 'number' && Number.isFinite(v.sizeBytes) && v.sizeBytes >= 0 ? Math.trunc(v.sizeBytes) : undefined,
      mimeType: v.mimeType ? String(v.mimeType) : undefined,
      createdAt: v.createdAt ? String(v.createdAt) : undefined,
    }));
};

const normalizeExternalPublications = (raw: any): ResearchExternalPublication[] => {
  return parseJsonArray(raw)
    .filter((item) => item && typeof item === 'object' && String(item.url || item.title || '').trim())
    .map((item, idx) => ({
      id: String(item.id || `ext-pub-${idx}`),
      title: String(item.title || 'External Publication').trim(),
      url: String(item.url || '').trim(),
      type: item.type ? String(item.type).trim() : 'Journal',
      year: item.year ? String(item.year).trim() : '',
      note: item.note ? String(item.note).trim() : '',
      createdAt: item.createdAt ? String(item.createdAt) : undefined,
    }));
};

const normalizeSavedQuotes = (raw: any): TracerSavedQuote[] => {
  return parseJsonArray(raw)
    .filter((q) => q && typeof q === 'object')
    .map((q, idx) => ({
      id: String(q.id || `quote-${idx}`),
      originalText: String(q.originalText || ''),
      enhancedText: String(q.enhancedText || ''),
      lang: String(q.lang || 'English'),
      pageNumber:
        typeof q.pageNumber === 'number' && Number.isFinite(q.pageNumber)
          ? Math.round(q.pageNumber)
          : null,
      verified: typeof q.verified === 'boolean' ? q.verified : undefined,
      sourceQuery: q.sourceQuery ? String(q.sourceQuery) : undefined,
      paraphraseStyle: q.paraphraseStyle ? String(q.paraphraseStyle) : undefined,
      paraphrasePrompt: q.paraphrasePrompt ? String(q.paraphrasePrompt) : undefined,
      paraphraseProvider: q.paraphraseProvider ? String(q.paraphraseProvider) : undefined,
      createdAt: String(q.createdAt || getCurrentDeviceISO()),
    }));
};

export const normalizeTracerProjectRow = (row: any): TracerProject => {
  const nowIso = getCurrentDeviceISO();
  const progressRaw = Number(row?.progress ?? 0);
  const progress = Number.isFinite(progressRaw)
    ? Math.max(0, Math.min(100, Math.round(progressRaw)))
    : 0;

  const externalPublications = normalizeExternalPublications(row?.externalPublications);
  const externalPubsCount =
    Number.isFinite(Number(row?.externalPubsCount ?? row?.external_pubs_count)) &&
    (row?.externalPubsCount !== undefined || row?.external_pubs_count !== undefined)
      ? Number(row?.externalPubsCount ?? row?.external_pubs_count)
      : externalPublications.length;

  return {
    id: String(row?.id || ''),
    title: String(row?.title || ''),
    label: String(row?.label || ''),
    topic: String(row?.topic || ''),
    problemStatement: String(row?.problemStatement || ''),
    researchGap: String(row?.researchGap || ''),
    researchQuestion: String(row?.researchQuestion || ''),
    methodology: String(row?.methodology || ''),
    population: String(row?.population || ''),
    keywords: parseStringArray(row?.keywords),
    category: String(row?.category || 'Research'),
    authors: parseStringArray(row?.authors),
    startDate: String(row?.startDate || ''),
    estEndDate: String(row?.estEndDate || ''),
    status: (row?.status || TracerStatus.IN_PROGRESS) as TracerStatus,
    progress,
    linkedPublicationIds: parseStringArray(row?.linkedPublicationIds),
    externalPublications,
    externalPubsCount,
    vault_items: normalizeVaultList(row?.vault_items, 'res-doc'),
    vaultJsonId: String(row?.vaultJsonId ?? row?.vault_json_id ?? ''),
    storageNodeUrl: String(row?.storageNodeUrl ?? row?.storage_node_url ?? ''),
    createdAt: String(row?.createdAt || row?.created_at || nowIso),
    updatedAt: String(row?.updatedAt || row?.updated_at || row?.createdAt || nowIso),
  };
};

export const normalizeTracerTodoRow = (row: any): TracerTodo => {
  const nowIso = getCurrentDeviceISO();
  return {
    id: String(row?.id || ''),
    projectId: String(row?.projectId || ''),
    title: String(row?.title || ''),
    description: String(row?.description || ''),
    startDate: String(row?.startDate || ''),
    deadline: String(row?.deadline || ''),
    linkLabel: String(row?.linkLabel || ''),
    linkUrl: String(row?.linkUrl || ''),
    isDone: Boolean(row?.isDone),
    completedDate: String(row?.completedDate || ''),
    completionRemarks: String(row?.completionRemarks || ''),
    createdAt: String(row?.createdAt || row?.created_at || nowIso),
    updatedAt: String(row?.updatedAt || row?.updated_at || row?.createdAt || nowIso),
  };
};

export const normalizeTracerLogRow = (row: any): TracerLog => {
  const nowIso = getCurrentDeviceISO();
  return {
    id: String(row?.id || ''),
    projectId: String(row?.projectId || ''),
    date: String(row?.date || row?.createdAt || nowIso),
    title: String(row?.title || ''),
    logJsonId: String(row?.logJsonId || ''),
    storageNodeUrl: String(row?.storageNodeUrl || ''),
    description: String(row?.description || ''),
    vault_items: normalizeVaultList(row?.vault_items, 'note-att') as TracerLogAttachment[],
    createdAt: String(row?.createdAt || row?.created_at || nowIso),
    updatedAt: String(row?.updatedAt || row?.updated_at || row?.createdAt || nowIso),
  };
};

export const normalizeTracerReferenceRow = (row: any): TracerReference => {
  const nowIso = getCurrentDeviceISO();
  return {
    id: String(row?.id || ''),
    projectId: String(row?.projectId || ''),
    collectionId: String(row?.collectionId || ''),
    contentJsonId: String(row?.contentJsonId || ''),
    storageNodeUrl: String(row?.storageNodeUrl || ''),
    quotes: normalizeSavedQuotes(row?.quotes),
    note: String(row?.note || ''),
    createdAt: String(row?.createdAt || row?.created_at || nowIso),
    updatedAt: String(row?.updatedAt || row?.updated_at || row?.createdAt || nowIso),
  };
};

export const normalizeTracerFinanceRow = (row: any): TracerFinanceItem => {
  const nowIso = getCurrentDeviceISO();
  const creditNum = Number(row?.credit ?? 0);
  const debitNum = Number(row?.debit ?? 0);
  const balanceNum = Number(row?.balance ?? 0);
  const exchangeRateRaw =
    row?.exchangeRate !== null && row?.exchangeRate !== undefined && row?.exchangeRate !== ''
      ? Number(row.exchangeRate)
      : null;

  return {
    id: String(row?.id || ''),
    projectId: String(row?.projectId || ''),
    date: String(row?.date || nowIso),
    currency: String(row?.currency || 'IDR').toUpperCase(),
    category: String(row?.category || ''),
    exchangeRate: Number.isFinite(exchangeRateRaw as number) ? exchangeRateRaw : null,
    reportingCurrency: row?.reportingCurrency ? String(row.reportingCurrency).toUpperCase() : '',
    credit: Number.isFinite(creditNum) ? creditNum : 0,
    debit: Number.isFinite(debitNum) ? debitNum : 0,
    balance: Number.isFinite(balanceNum) ? balanceNum : 0,
    description: String(row?.description || ''),
    attachmentsJsonId: String(row?.attachmentsJsonId || ''),
    storageNodeUrl: String(row?.storageNodeUrl || ''),
    attachments: normalizeVaultList(row?.attachments, 'fin-att') as TracerFinanceAttachment[],
    createdAt: String(row?.createdAt || row?.created_at || nowIso),
    updatedAt: String(row?.updatedAt || row?.updated_at || row?.createdAt || nowIso),
  };
};

const isMissingTableNotice = (error: any): boolean =>
  error?.code === 'PGRST205' || Boolean(error?.message?.includes('schema cache'));

// --- PENDING TODOS FOR HEADER NOTIFICATIONS ---

export const fetchAllPendingTodosFromSupabase = async (): Promise<TracerTodo[]> => {
  const client = getSupabase();
  if (!client) return [];

  try {
    const { data, error } = await client
      .from('tracer_todos')
      .select('*')
      .eq('isDone', false);

    if (error) {
      if (!isMissingTableNotice(error)) {
        console.warn('fetchAllPendingTodosFromSupabase notice:', error.message);
      }
      return [];
    }
    return (data || []).map(normalizeTracerTodoRow);
  } catch {
    return [];
  }
};

// --- RESEARCH PROJECTS ---

export const fetchTracerProjectsFromSupabase = async (
  page: number = 1,
  limit: number = 100,
  search: string = ''
): Promise<{ items: TracerProject[]; totalCount: number }> => {
  const client = getSupabase();
  if (!client) return { items: [], totalCount: 0 };

  try {
    const from = (page - 1) * limit;
    const to = from + limit - 1;
    const { data, count, error } = await executeResilientSelect(
      TRACER_LIST_COLUMNS,
      async (activeColumns) => {
        let query = client.from('tracer_projects').select(activeColumns, { count: 'exact' });
        if (search.trim()) {
          const term = search.replace(/[,%()]/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
          if (term) {
            const tokens = term.split(' ').filter(Boolean).slice(0, 6);
            for (const token of tokens) {
              query = query.ilike('search_all', `%${token}%`);
            }
          }
        }
        return await query.range(from, to).order('createdAt', { ascending: false });
      }
    );
    if (error) {
      if (!isMissingTableNotice(error)) {
        console.warn('Supabase tracer_projects query notice:', error.message);
      }
      return { items: [], totalCount: 0 };
    }
    return {
      items: (data || []).map(normalizeTracerProjectRow),
      totalCount: count || 0,
    };
  } catch (err) {
    console.error('fetchTracerProjectsFromSupabase error:', err);
    return { items: [], totalCount: 0 };
  }
};

export const fetchTracerProjectsLookaheadFromSupabase = async (
  page: number = 1,
  limit: number = 24,
  search: string = '',
  filters?: ResearchProjectQueryFilters,
  sortKey: string = 'createdAt',
  sortDir: string = 'desc',
  signal?: AbortSignal
): Promise<{ items: TracerProject[]; hasMore: boolean }> => {
  const client = getSupabase();
  if (!client) return { items: [], hasMore: false };

  try {
    const from = (page - 1) * limit;
    const to = from + limit; // Fetch +1 for lookahead
    const ascending = sortDir === 'asc';

    const { data, error } = await executeResilientSelect(
      TRACER_LIST_COLUMNS,
      async (activeColumns) => {
        let query = client.from('tracer_projects').select(activeColumns);

        if (search.trim()) {
          const term = search.replace(/[,%()]/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
          if (term) {
            const tokens = term.split(' ').filter(Boolean).slice(0, 6);
            for (const token of tokens) {
              query = query.ilike('search_all', `%${token}%`);
            }
          }
        }

        if (filters?.status && filters.status !== 'All') {
          query = query.eq('status', filters.status);
        }
        if (filters?.category && filters.category !== 'All') {
          query = query.eq('category', filters.category);
        }

        query = query.order(sortKey, { ascending }).range(from, to);

        if (signal) {
          query = query.abortSignal(signal);
        }

        return await query;
      }
    );
    if (error) {
      if (!isMissingTableNotice(error)) {
        console.warn('fetchTracerProjectsLookaheadFromSupabase notice:', error.message);
      }
      return { items: [], hasMore: false };
    }

    const rows = (data || []).map(normalizeTracerProjectRow);
    const hasMore = rows.length > limit;
    return {
      items: hasMore ? rows.slice(0, limit) : rows,
      hasMore,
    };
  } catch (err) {
    if ((err as any)?.name !== 'AbortError') {
      console.error('fetchTracerProjectsLookaheadFromSupabase error:', err);
    }
    return { items: [], hasMore: false };
  }
};

interface TracerProjectShardPayload {
  version: number;
  id: string;
  updatedAt: string;
  problemStatement?: string;
  researchGap?: string;
  researchQuestion?: string;
  methodology?: string;
  population?: string;
  externalPublications?: ResearchExternalPublication[];
  vault_items?: ResearchVaultItem[];
}

const buildTracerProjectSearchIndex = (project: TracerProject): string => {
  const extText = (project.externalPublications || [])
    .map((p) => `${p.title || ''} ${p.note || ''}`.trim())
    .join(' ');
  const vaultText = (project.vault_items || [])
    .map((v) => `${v.label || ''} ${v.url || ''}`.trim())
    .join(' ');
  return [
    project.problemStatement,
    project.researchGap,
    project.researchQuestion,
    project.methodology,
    project.population,
    extText,
    vaultText,
  ]
    .filter(Boolean)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 700);
};

const hasHeavyTracerProjectContent = (project: TracerProject): boolean =>
  Boolean(
    project.problemStatement?.trim() ||
      project.researchGap?.trim() ||
      project.researchQuestion?.trim() ||
      project.methodology?.trim() ||
      project.population?.trim() ||
      (project.externalPublications && project.externalPublications.length > 0) ||
      (project.vault_items && project.vault_items.length > 0)
  );

export const fetchTracerProjectByIdFromSupabase = async (
  id: string
): Promise<TracerProject | null> => {
  const client = getSupabase();
  if (!client || !id) return null;

  try {
    const { data, error } = await client
      .from('tracer_projects')
      .select('*')
      .eq('id', id)
      .maybeSingle();

    if (error || !data) return null;
    const item = normalizeTracerProjectRow(data);

    if (isValidS3AssetKey(item.vaultJsonId)) {
      const shard = await readJsonShard<TracerProjectShardPayload>({
        jsonId: item.vaultJsonId,
        nodeUrl: item.storageNodeUrl,
        kind: 'tracer_project',
      });
      if (shard && typeof shard === 'object') {
        const extPubs = shard.externalPublications
          ? normalizeExternalPublications(shard.externalPublications)
          : item.externalPublications || [];
        return {
          ...item,
          problemStatement: shard.problemStatement ?? item.problemStatement,
          researchGap: shard.researchGap ?? item.researchGap,
          researchQuestion: shard.researchQuestion ?? item.researchQuestion,
          methodology: shard.methodology ?? item.methodology,
          population: shard.population ?? item.population,
          externalPublications: extPubs,
          externalPubsCount: extPubs.length || item.externalPubsCount,
          vault_items: shard.vault_items
            ? normalizeVaultList(shard.vault_items, 'res-doc')
            : item.vault_items,
        };
      }
    }

    return item;
  } catch {
    return null;
  }
};

export const upsertTracerProjectToSupabase = async (
  project: TracerProject
): Promise<boolean> => {
  const client = getSupabase();
  if (!client) return false;

  try {
    const nowIso = getCurrentDeviceISO();
    const tz = getUserTimezone();
    const extPubs = Array.isArray(project.externalPublications) ? project.externalPublications : [];
    const vaultItems = Array.isArray(project.vault_items) ? project.vault_items : [];

    let previousKey = project.vaultJsonId || '';
    let previousNodeUrl = project.storageNodeUrl || '';
    if (!previousKey) {
      try {
        const { data: existingRow } = await client
          .from('tracer_projects')
          .select('vaultJsonId,storageNodeUrl')
          .eq('id', project.id)
          .maybeSingle();
        if (existingRow) {
          previousKey = String((existingRow as any).vaultJsonId || '');
          previousNodeUrl = String((existingRow as any).storageNodeUrl || '');
        }
      } catch {
        // Non-fatal fallback
      }
    }

    let jsonId = previousKey;
    let storageNodeUrl = previousNodeUrl;
    let shardedToS3 = false;

    if (hasHeavyTracerProjectContent(project)) {
      const shardPayload: TracerProjectShardPayload = {
        version: 1,
        id: project.id,
        updatedAt: nowIso,
        problemStatement: project.problemStatement || '',
        researchGap: project.researchGap || '',
        researchQuestion: project.researchQuestion || '',
        methodology: project.methodology || '',
        population: project.population || '',
        externalPublications: extPubs,
        vault_items: vaultItems,
      };
      const res = await writeJsonShard({
        kind: 'tracer_project',
        prefix: 'tracer_proj',
        id: project.id,
        payload: shardPayload,
        previousKey,
        previousNodeUrl,
      });
      if (res.sharded && isValidS3AssetKey(res.jsonId)) {
        jsonId = res.jsonId;
        storageNodeUrl = res.nodeUrl;
        shardedToS3 = true;
      }
    } else if (isValidS3AssetKey(previousKey)) {
      await deleteJsonShard(previousKey, previousNodeUrl);
      jsonId = '';
      storageNodeUrl = '';
    }

    const payload = {
      id: project.id,
      title: project.title || '',
      label: project.label || '',
      topic: project.topic || '',
      problemStatement: shardedToS3 ? '' : project.problemStatement || '',
      researchGap: shardedToS3 ? '' : project.researchGap || '',
      researchQuestion: shardedToS3 ? '' : project.researchQuestion || '',
      methodology: shardedToS3 ? '' : project.methodology || '',
      population: shardedToS3 ? '' : project.population || '',
      keywords: Array.isArray(project.keywords) ? project.keywords : [],
      category: project.category || 'Research',
      authors: Array.isArray(project.authors) ? project.authors : [],
      startDate: project.startDate || '',
      estEndDate: project.estEndDate || '',
      status: project.status || TracerStatus.IN_PROGRESS,
      progress: Math.max(0, Math.min(100, Math.round(Number(project.progress || 0)))),
      linkedPublicationIds: Array.isArray(project.linkedPublicationIds)
        ? project.linkedPublicationIds
        : [],
      externalPublications: shardedToS3 ? [] : extPubs,
      externalPubsCount: extPubs.length,
      vault_items: shardedToS3 ? [] : vaultItems,
      vaultJsonId: jsonId || '',
      storageNodeUrl: storageNodeUrl || '',
      search_index: buildTracerProjectSearchIndex(project),
      createdAt: project.createdAt || nowIso,
      updatedAt: nowIso,
      created_datetime: project.createdAt || nowIso,
      updated_datetime: nowIso,
      updated_at: nowIso,
      created_timezone: tz,
      updated_timezone: tz,
    };

    const { error } = await client.from('tracer_projects').upsert(payload, { onConflict: 'id' });
    if (error) {
      console.error('upsertTracerProjectToSupabase error:', error);
      return false;
    }
    return true;
  } catch (err) {
    console.error('upsertTracerProjectToSupabase exception:', err);
    return false;
  }
};

export const deleteTracerProjectFromSupabase = async (id: string): Promise<boolean> => {
  const client = getSupabase();
  if (!client || !id) return false;

  try {
    try {
      const [{ data: proj }, { data: logs }, { data: refs }, { data: fins }] = await Promise.all([
        client.from('tracer_projects').select('vaultJsonId,storageNodeUrl').eq('id', id).maybeSingle(),
        client.from('tracer_logs').select('logJsonId,storageNodeUrl').eq('projectId', id),
        client.from('tracer_references').select('contentJsonId,storageNodeUrl').eq('projectId', id),
        client.from('tracer_finance').select('attachmentsJsonId,storageNodeUrl').eq('projectId', id),
      ]);

      const cleanupTasks: Promise<void>[] = [];
      if (proj) {
        cleanupTasks.push(
          deleteJsonShard((proj as any).vaultJsonId, (proj as any).storageNodeUrl)
        );
      }
      for (const l of logs || []) {
        cleanupTasks.push(deleteJsonShard((l as any).logJsonId, (l as any).storageNodeUrl));
      }
      for (const r of refs || []) {
        cleanupTasks.push(deleteJsonShard((r as any).contentJsonId, (r as any).storageNodeUrl));
      }
      for (const f of fins || []) {
        cleanupTasks.push(deleteJsonShard((f as any).attachmentsJsonId, (f as any).storageNodeUrl));
      }
      await Promise.allSettled(cleanupTasks);
    } catch {
      // Non-blocking S3 cascade cleanup
    }

    const { error } = await client.from('tracer_projects').delete().eq('id', id);
    return !error;
  } catch {
    return false;
  }
};

// --- TODOS ---

export const fetchProjectTodosFromSupabase = async (
  projectId: string
): Promise<TracerTodo[]> => {
  const client = getSupabase();
  if (!client || !projectId) return [];

  try {
    const { data, error } = await client
      .from('tracer_todos')
      .select('*')
      .eq('projectId', projectId)
      .order('deadline', { ascending: true })
      .order('createdAt', { ascending: false });

    if (error) {
      if (!isMissingTableNotice(error)) {
        console.warn('fetchProjectTodosFromSupabase notice:', error.message);
      }
      return [];
    }
    return (data || []).map(normalizeTracerTodoRow);
  } catch {
    return [];
  }
};

export const upsertProjectTodoToSupabase = async (todo: TracerTodo): Promise<boolean> => {
  const client = getSupabase();
  if (!client) return false;

  try {
    const nowIso = getCurrentDeviceISO();
    const tz = getUserTimezone();
    const payload = {
      id: todo.id,
      projectId: todo.projectId,
      title: todo.title || '',
      description: todo.description || '',
      startDate: todo.startDate || '',
      deadline: todo.deadline || '',
      linkLabel: todo.linkLabel || '',
      linkUrl: todo.linkUrl || '',
      isDone: Boolean(todo.isDone),
      completedDate: todo.completedDate || '',
      completionRemarks: todo.completionRemarks || '',
      createdAt: todo.createdAt || nowIso,
      updatedAt: nowIso,
      created_datetime: todo.createdAt || nowIso,
      updated_datetime: nowIso,
      updated_at: nowIso,
      created_timezone: tz,
      updated_timezone: tz,
    };

    const { error } = await client.from('tracer_todos').upsert(payload, { onConflict: 'id' });
    return !error;
  } catch {
    return false;
  }
};

export const deleteProjectTodoFromSupabase = async (id: string): Promise<boolean> => {
  const client = getSupabase();
  if (!client || !id) return false;
  try {
    const { error } = await client.from('tracer_todos').delete().eq('id', id);
    return !error;
  } catch {
    return false;
  }
};

// --- NOTES (tracer_logs) ---

interface TracerLogShardPayload {
  version: number;
  id: string;
  description: string;
  vault_items: TracerLogAttachment[];
}

const hydrateTracerLog = async (rowItem: TracerLog): Promise<TracerLog> => {
  if (!isValidS3AssetKey(rowItem.logJsonId)) return rowItem;
  const shard = await readJsonShard<TracerLogShardPayload>({
    jsonId: rowItem.logJsonId,
    nodeUrl: rowItem.storageNodeUrl,
    kind: 'tracer_log',
  });
  if (!shard || typeof shard !== 'object') return rowItem;
  return {
    ...rowItem,
    description: shard.description ?? rowItem.description,
    vault_items: shard.vault_items
      ? (normalizeVaultList(shard.vault_items, 'note-att') as TracerLogAttachment[])
      : rowItem.vault_items,
  };
};

export const fetchProjectNotesFromSupabase = async (
  projectId: string
): Promise<TracerLog[]> => {
  const client = getSupabase();
  if (!client || !projectId) return [];

  try {
    const { data, error } = await client
      .from('tracer_logs')
      .select('*')
      .eq('projectId', projectId)
      .order('date', { ascending: false })
      .order('createdAt', { ascending: false });

    if (error) {
      if (!isMissingTableNotice(error)) {
        console.warn('fetchProjectNotesFromSupabase notice:', error.message);
      }
      return [];
    }
    const baseItems = (data || []).map(normalizeTracerLogRow);
    return await hydrateManyWithConcurrency(baseItems, hydrateTracerLog, 5);
  } catch {
    return [];
  }
};

export const upsertProjectNoteToSupabase = async (note: TracerLog): Promise<boolean> => {
  const client = getSupabase();
  if (!client) return false;

  try {
    const nowIso = getCurrentDeviceISO();
    const tz = getUserTimezone();
    const vaultItems = Array.isArray(note.vault_items) ? note.vault_items : [];
    const desc = note.description || '';

    let previousKey = note.logJsonId || '';
    let previousNodeUrl = note.storageNodeUrl || '';
    if (!previousKey) {
      try {
        const { data: existing } = await client
          .from('tracer_logs')
          .select('logJsonId,storageNodeUrl')
          .eq('id', note.id)
          .maybeSingle();
        if (existing) {
          previousKey = String((existing as any).logJsonId || '');
          previousNodeUrl = String((existing as any).storageNodeUrl || '');
        }
      } catch {
        // Non-fatal
      }
    }

    let logJsonId = previousKey;
    let storageNodeUrl = previousNodeUrl;
    let shardedToS3 = false;

    if (desc.trim() !== '' || vaultItems.length > 0) {
      const res = await writeJsonShard<TracerLogShardPayload>({
        kind: 'tracer_log',
        prefix: 'tracer_log',
        id: note.id,
        payload: {
          version: 1,
          id: note.id,
          description: desc,
          vault_items: vaultItems,
        },
        previousKey,
        previousNodeUrl,
      });
      if (res.sharded && isValidS3AssetKey(res.jsonId)) {
        logJsonId = res.jsonId;
        storageNodeUrl = res.nodeUrl;
        shardedToS3 = true;
      }
    } else if (isValidS3AssetKey(previousKey)) {
      await deleteJsonShard(previousKey, previousNodeUrl);
      logJsonId = '';
      storageNodeUrl = '';
    }

    const payload = {
      id: note.id,
      projectId: note.projectId,
      date: note.date || nowIso,
      title: note.title || '',
      logJsonId: logJsonId || '',
      storageNodeUrl: storageNodeUrl || '',
      description: shardedToS3 ? '' : desc,
      vault_items: shardedToS3 ? [] : vaultItems,
      createdAt: note.createdAt || nowIso,
      updatedAt: nowIso,
      created_datetime: note.createdAt || nowIso,
      updated_datetime: nowIso,
      updated_at: nowIso,
      created_timezone: tz,
      updated_timezone: tz,
    };

    const { error } = await client.from('tracer_logs').upsert(payload, { onConflict: 'id' });
    return !error;
  } catch {
    return false;
  }
};

export const deleteProjectNoteFromSupabase = async (id: string): Promise<boolean> => {
  const client = getSupabase();
  if (!client || !id) return false;
  try {
    try {
      const { data: existing } = await client
        .from('tracer_logs')
        .select('logJsonId,storageNodeUrl')
        .eq('id', id)
        .maybeSingle();
      if (existing) {
        await deleteJsonShard(
          String((existing as any).logJsonId || ''),
          String((existing as any).storageNodeUrl || '')
        );
      }
    } catch {
      // Non-blocking cleanup
    }

    const { error } = await client.from('tracer_logs').delete().eq('id', id);
    return !error;
  } catch {
    return false;
  }
};

// --- REFERENCES (tracer_references) ---

interface TracerReferenceShardPayload {
  version: number;
  id: string;
  quotes: TracerSavedQuote[];
  note: string;
}

const hydrateTracerReference = async (ref: TracerReference): Promise<TracerReference> => {
  if (!isValidS3AssetKey(ref.contentJsonId)) return ref;
  const shard = await readJsonShard<TracerReferenceShardPayload>({
    jsonId: ref.contentJsonId,
    nodeUrl: ref.storageNodeUrl,
    kind: 'tracer_reference',
  });
  if (!shard || typeof shard !== 'object') return ref;
  return {
    ...ref,
    quotes: shard.quotes ? normalizeSavedQuotes(shard.quotes) : ref.quotes,
    note: shard.note ?? ref.note,
  };
};

export const fetchProjectReferencesFromSupabase = async (
  projectId: string
): Promise<TracerReference[]> => {
  const client = getSupabase();
  if (!client || !projectId) return [];

  try {
    const { data, error } = await client
      .from('tracer_references')
      .select('*')
      .eq('projectId', projectId)
      .order('createdAt', { ascending: false });

    if (error) {
      if (!isMissingTableNotice(error)) {
        console.warn('fetchProjectReferencesFromSupabase notice:', error.message);
      }
      return [];
    }
    const baseItems = (data || []).map(normalizeTracerReferenceRow);
    return await hydrateManyWithConcurrency(baseItems, hydrateTracerReference, 5);
  } catch {
    return [];
  }
};

export const fetchReferenceProjectsForCollectionFromSupabase = async (
  collectionId: string
): Promise<TracerReference[]> => {
  const client = getSupabase();
  if (!client || !collectionId) return [];

  try {
    const { data, error } = await client
      .from('tracer_references')
      .select('*')
      .eq('collectionId', collectionId);

    if (error) return [];
    const baseItems = (data || []).map(normalizeTracerReferenceRow);
    return await hydrateManyWithConcurrency(baseItems, hydrateTracerReference, 5);
  } catch {
    return [];
  }
};

export const upsertProjectReferenceToSupabase = async (
  ref: TracerReference
): Promise<boolean> => {
  const client = getSupabase();
  if (!client) return false;

  try {
    const nowIso = getCurrentDeviceISO();
    const tz = getUserTimezone();
    const quotes = Array.isArray(ref.quotes) ? ref.quotes : [];
    const note = ref.note || '';

    let previousKey = ref.contentJsonId || '';
    let previousNodeUrl = ref.storageNodeUrl || '';
    if (!previousKey) {
      try {
        const { data: existing } = await client
          .from('tracer_references')
          .select('contentJsonId,storageNodeUrl')
          .eq('id', ref.id)
          .maybeSingle();
        if (existing) {
          previousKey = String((existing as any).contentJsonId || '');
          previousNodeUrl = String((existing as any).storageNodeUrl || '');
        }
      } catch {
        // Non-fatal
      }
    }

    let contentJsonId = previousKey;
    let storageNodeUrl = previousNodeUrl;
    let shardedToS3 = false;

    if (quotes.length > 0 || note.trim() !== '') {
      const res = await writeJsonShard<TracerReferenceShardPayload>({
        kind: 'tracer_reference',
        prefix: 'tracer_ref',
        id: ref.id,
        payload: {
          version: 1,
          id: ref.id,
          quotes,
          note,
        },
        previousKey,
        previousNodeUrl,
      });
      if (res.sharded && isValidS3AssetKey(res.jsonId)) {
        contentJsonId = res.jsonId;
        storageNodeUrl = res.nodeUrl;
        shardedToS3 = true;
      }
    } else if (isValidS3AssetKey(previousKey)) {
      await deleteJsonShard(previousKey, previousNodeUrl);
      contentJsonId = '';
      storageNodeUrl = '';
    }

    const payload = {
      id: ref.id,
      projectId: ref.projectId,
      collectionId: ref.collectionId,
      contentJsonId: contentJsonId || '',
      storageNodeUrl: storageNodeUrl || '',
      quotes: shardedToS3 ? [] : quotes,
      note: shardedToS3 ? '' : note,
      createdAt: ref.createdAt || nowIso,
      updatedAt: nowIso,
      created_datetime: ref.createdAt || nowIso,
      updated_datetime: nowIso,
      updated_at: nowIso,
      created_timezone: tz,
      updated_timezone: tz,
    };

    const { error } = await client
      .from('tracer_references')
      .upsert(payload, { onConflict: 'id' });
    return !error;
  } catch {
    return false;
  }
};

export const deleteProjectReferenceFromSupabase = async (id: string): Promise<boolean> => {
  const client = getSupabase();
  if (!client || !id) return false;
  try {
    try {
      const { data: existing } = await client
        .from('tracer_references')
        .select('contentJsonId,storageNodeUrl')
        .eq('id', id)
        .maybeSingle();
      if (existing) {
        await deleteJsonShard(
          String((existing as any).contentJsonId || ''),
          String((existing as any).storageNodeUrl || '')
        );
      }
    } catch {
      // Non-blocking cleanup
    }

    const { error } = await client.from('tracer_references').delete().eq('id', id);
    return !error;
  } catch {
    return false;
  }
};

// --- FINANCE (tracer_finance) ---

interface TracerFinanceShardPayload {
  version: number;
  id: string;
  attachments: TracerFinanceAttachment[];
}

const hydrateTracerFinance = async (
  item: TracerFinanceItem
): Promise<TracerFinanceItem> => {
  if (!isValidS3AssetKey(item.attachmentsJsonId)) return item;
  const shard = await readJsonShard<TracerFinanceShardPayload>({
    jsonId: item.attachmentsJsonId,
    nodeUrl: item.storageNodeUrl,
    kind: 'tracer_finance',
  });
  if (!shard || typeof shard !== 'object') return item;
  return {
    ...item,
    attachments: shard.attachments
      ? (normalizeVaultList(shard.attachments, 'fin-att') as TracerFinanceAttachment[])
      : item.attachments,
  };
};

export const fetchProjectFinanceFromSupabase = async (
  projectId: string
): Promise<TracerFinanceItem[]> => {
  const client = getSupabase();
  if (!client || !projectId) return [];

  try {
    const { data, error } = await client
      .from('tracer_finance')
      .select('*')
      .eq('projectId', projectId)
      .order('date', { ascending: true })
      .order('createdAt', { ascending: true });

    if (error) {
      if (!isMissingTableNotice(error)) {
        console.warn('fetchProjectFinanceFromSupabase notice:', error.message);
      }
      return [];
    }
    const baseItems = (data || []).map(normalizeTracerFinanceRow);
    return await hydrateManyWithConcurrency(baseItems, hydrateTracerFinance, 5);
  } catch {
    return [];
  }
};

export const upsertProjectFinanceToSupabase = async (
  item: TracerFinanceItem
): Promise<boolean> => {
  const client = getSupabase();
  if (!client) return false;

  try {
    const nowIso = getCurrentDeviceISO();
    const tz = getUserTimezone();
    const attachments = Array.isArray(item.attachments) ? item.attachments : [];

    let previousKey = item.attachmentsJsonId || '';
    let previousNodeUrl = item.storageNodeUrl || '';
    if (!previousKey) {
      try {
        const { data: existing } = await client
          .from('tracer_finance')
          .select('attachmentsJsonId,storageNodeUrl')
          .eq('id', item.id)
          .maybeSingle();
        if (existing) {
          previousKey = String((existing as any).attachmentsJsonId || '');
          previousNodeUrl = String((existing as any).storageNodeUrl || '');
        }
      } catch {
        // Non-fatal
      }
    }

    let attachmentsJsonId = previousKey;
    let storageNodeUrl = previousNodeUrl;
    let shardedToS3 = false;

    if (attachments.length > 0) {
      const res = await writeJsonShard<TracerFinanceShardPayload>({
        kind: 'tracer_finance',
        prefix: 'tracer_fin',
        id: item.id,
        payload: {
          version: 1,
          id: item.id,
          attachments,
        },
        previousKey,
        previousNodeUrl,
      });
      if (res.sharded && isValidS3AssetKey(res.jsonId)) {
        attachmentsJsonId = res.jsonId;
        storageNodeUrl = res.nodeUrl;
        shardedToS3 = true;
      }
    } else if (isValidS3AssetKey(previousKey)) {
      await deleteJsonShard(previousKey, previousNodeUrl);
      attachmentsJsonId = '';
      storageNodeUrl = '';
    }

    const payload = {
      id: item.id,
      projectId: item.projectId,
      date: item.date || nowIso,
      currency: (item.currency || 'IDR').toUpperCase(),
      category: item.category || '',
      exchangeRate:
        item.exchangeRate !== null && item.exchangeRate !== undefined && Number.isFinite(Number(item.exchangeRate))
          ? Number(item.exchangeRate)
          : null,
      reportingCurrency: item.reportingCurrency ? item.reportingCurrency.toUpperCase() : '',
      credit: Number(item.credit || 0),
      debit: Number(item.debit || 0),
      balance: Number(item.balance || 0),
      description: item.description || '',
      attachmentsJsonId: attachmentsJsonId || '',
      storageNodeUrl: storageNodeUrl || '',
      attachments: shardedToS3 ? [] : attachments,
      createdAt: item.createdAt || nowIso,
      updatedAt: nowIso,
      created_datetime: item.createdAt || nowIso,
      updated_datetime: nowIso,
      updated_at: nowIso,
      created_timezone: tz,
      updated_timezone: tz,
    };

    const { error } = await client.from('tracer_finance').upsert(payload, { onConflict: 'id' });
    return !error;
  } catch {
    return false;
  }
};

export const deleteProjectFinanceFromSupabase = async (id: string): Promise<boolean> => {
  const client = getSupabase();
  if (!client || !id) return false;
  try {
    try {
      const { data: existing } = await client
        .from('tracer_finance')
        .select('attachmentsJsonId,storageNodeUrl')
        .eq('id', id)
        .maybeSingle();
      if (existing) {
        await deleteJsonShard(
          String((existing as any).attachmentsJsonId || ''),
          String((existing as any).storageNodeUrl || '')
        );
      }
    } catch {
      // Non-blocking cleanup
    }

    const { error } = await client.from('tracer_finance').delete().eq('id', id);
    return !error;
  } catch {
    return false;
  }
};
