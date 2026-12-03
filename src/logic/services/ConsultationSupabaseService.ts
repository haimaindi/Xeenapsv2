import { getSupabase } from '../libs/supabaseClient';
import {
  ConsultationMessage,
  ConsultationSession,
  ConsultationContextSource,
  VerbatimEvidenceQuote,
} from '@logic/types';
import { getUserTimezone } from '@logic/utils';
import { isValidS3AssetKey } from './unifiedStorageService';
import { parseStorageNodeCell } from './s3StorageService';

/**
 * XEENAPS CONSULTATION SUPABASE SERVICE
 * Unified session registry for Library Consultation Dashboard and PDF AI Copilot.
 * Compliant with AGENTS.md, DatabaseRule.md, and ActiveDatabaseRule.md,
 * with localStorage cache fallback when Supabase/table sync is pending.
 */

const LOCAL_CACHE_PREFIX = 'xeenaps_consultation_sessions_v2_';
const CONSULTATION_LIST_COLUMNS_BASE =
  'id,library_id,title,source_context,message_count,last_message_preview,session_json_id,storage_node_url,is_favorite,created_at,updated_at';
const CONSULTATION_LIST_COLUMNS = `${CONSULTATION_LIST_COLUMNS_BASE},pinned_quotes`;

const safeReadLocalSessions = (libraryId: string): ConsultationSession[] => {
  try {
    if (typeof window === 'undefined' || !libraryId) return [];
    const raw = localStorage.getItem(`${LOCAL_CACHE_PREFIX}${libraryId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

const safeWriteLocalSessions = (libraryId: string, sessions: ConsultationSession[]): void => {
  try {
    if (typeof window === 'undefined' || !libraryId) return;
    localStorage.setItem(`${LOCAL_CACHE_PREFIX}${libraryId}`, JSON.stringify(sessions));
  } catch {
    // Ignore storage quota errors gracefully
  }
};

export const normalizeVerbatimQuotes = (raw: any): VerbatimEvidenceQuote[] => {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((q) => q && typeof q === 'object' && typeof q.quote === 'string' && q.quote.trim())
    .map((q, idx) => ({
      id: String(q.id || `vq_${idx}_${Date.now()}`),
      quote: String(q.quote).trim(),
      pageNumber:
        typeof q.pageNumber === 'number' && Number.isFinite(q.pageNumber)
          ? Math.round(q.pageNumber)
          : null,
      verified: typeof q.verified === 'boolean' ? q.verified : true,
      relevanceReason: q.relevanceReason ? String(q.relevanceReason) : undefined,
      sourceQuery: q.sourceQuery ? String(q.sourceQuery) : undefined,
      createdAt: q.createdAt ? String(q.createdAt) : undefined,
    }));
};

export const normalizeConsultationMessages = (raw: any): ConsultationMessage[] => {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((m) => m && typeof m.text === 'string')
    .map((m, idx) => ({
      id: String(m.id || `msg_${idx}_${Date.now()}`),
      sender: m.sender === 'user' ? 'user' : 'ai',
      text: String(m.text),
      timestamp: String(m.timestamp || ''),
      pageNumber: typeof m.pageNumber === 'number' ? m.pageNumber : undefined,
      mode: m.mode === 'verbatim' ? 'verbatim' : m.mode === 'chat' ? 'chat' : undefined,
      verbatimQuotes: Array.isArray(m.verbatimQuotes)
        ? normalizeVerbatimQuotes(m.verbatimQuotes)
        : undefined,
    }));
};

export const normalizeConsultationSessionRow = (row: any): ConsultationSession => {
  const sourceCtx: ConsultationContextSource =
    row.source_context === 'pdf_copilot' || row.sourceContext === 'pdf_copilot'
      ? 'pdf_copilot'
      : 'consultation';

  const messages = normalizeConsultationMessages(row.messages_json ?? row.messagesJson);
  const rawPinned = row.pinned_quotes ?? row.pinnedQuotes;
  const pinnedQuotes = rawPinned !== undefined && rawPinned !== null
    ? normalizeVerbatimQuotes(rawPinned)
    : undefined;

  const rawStorageNodeUrl = String(row.storage_node_url ?? row.storageNodeUrl ?? '');
  const parsedMeta = parseStorageNodeCell(rawStorageNodeUrl);
  const rawSize = row.session_size_bytes ?? row.sessionSizeBytes;
  const effectiveSize =
    typeof rawSize === 'number' && Number.isFinite(rawSize) && rawSize >= 0
      ? Math.trunc(rawSize)
      : parsedMeta.sizeBytes;

  return {
    id: String(row.id),
    libraryId: String(row.library_id || row.libraryId || ''),
    title: String(row.title || 'New Consultation'),
    sourceContext: sourceCtx,
    messageCount: Number(row.message_count ?? row.messageCount ?? messages.length ?? 0),
    lastMessagePreview: String(row.last_message_preview ?? row.lastMessagePreview ?? ''),
    sessionJsonId: String(row.session_json_id ?? row.sessionJsonId ?? ''),
    nodeId: parsedMeta.nodeId,
    storageNodeUrl: rawStorageNodeUrl,
    sessionSizeBytes: effectiveSize,
    messagesJson: messages,
    pinnedQuotes,
    isFavorite: Boolean(row.is_favorite ?? row.isFavorite ?? false),
    createdAt: String(row.created_at || row.createdAt || new Date().toISOString()),
    updatedAt: String(row.updated_at || row.updatedAt || row.created_at || new Date().toISOString()),
  };
};

const sortSessions = (list: ConsultationSession[]): ConsultationSession[] => {
  return [...list].sort((a, b) => {
    if (a.isFavorite !== b.isFavorite) return a.isFavorite ? -1 : 1;
    return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
  });
};

export const fetchConsultationSessionsFromSupabase = async (
  libraryId: string,
  search: string = ''
): Promise<{ items: ConsultationSession[]; fromDatabase: boolean }> => {
  const cached = safeReadLocalSessions(libraryId);
  const client = getSupabase();

  if (!client || !libraryId) {
    const filtered = search.trim()
      ? cached.filter(
          (s) =>
            s.title.toLowerCase().includes(search.toLowerCase()) ||
            s.lastMessagePreview.toLowerCase().includes(search.toLowerCase())
        )
      : cached;
    return { items: sortSessions(filtered), fromDatabase: false };
  }

  try {
    const buildQuery = (cols: string) => {
      let query = client
        .from('consultations')
        .select(cols)
        .eq('library_id', libraryId)
        .order('is_favorite', { ascending: false })
        .order('updated_at', { ascending: false });

      const cleanSearch = search.trim();
      if (cleanSearch) {
        query = query.ilike('search_all', `%${cleanSearch.toLowerCase()}%`);
      }
      return query;
    };

    const cleanSearch = search.trim();
    let { data, error } = await buildQuery(CONSULTATION_LIST_COLUMNS);

    if (error && /pinned_quotes/i.test(error.message || '')) {
      const legacyRes = await buildQuery(CONSULTATION_LIST_COLUMNS_BASE);
      data = legacyRes.data as any;
      error = legacyRes.error;
    }

    if (error) {
      console.warn('[ConsultationSupabaseService] Supabase fetch failed, using local cache:', error.message);
      const filtered = cleanSearch
        ? cached.filter(
            (s) =>
              s.title.toLowerCase().includes(cleanSearch.toLowerCase()) ||
              s.lastMessagePreview.toLowerCase().includes(cleanSearch.toLowerCase())
          )
        : cached;
      return { items: sortSessions(filtered), fromDatabase: false };
    }

    const cachedById = new Map(cached.map((s) => [s.id, s]));
    const normalized = sortSessions(
      (data || []).map((row: any) => {
        const mapped = normalizeConsultationSessionRow(row);
        if ((!mapped.pinnedQuotes || mapped.pinnedQuotes.length === 0) && row.pinned_quotes === undefined) {
          const cachedMatch = cachedById.get(mapped.id);
          if (cachedMatch?.pinnedQuotes?.length) {
            mapped.pinnedQuotes = cachedMatch.pinnedQuotes;
          }
        }
        return mapped;
      })
    );
    if (!cleanSearch) {
      safeWriteLocalSessions(libraryId, normalized);
    }
    return { items: normalized, fromDatabase: true };
  } catch (err) {
    console.warn('[ConsultationSupabaseService] Fetch fallback:', err);
    return { items: sortSessions(cached), fromDatabase: false };
  }
};

export const upsertConsultationSessionToSupabase = async (
  session: ConsultationSession
): Promise<{ success: boolean; savedToDb: boolean }> => {
  if (!session.libraryId || !session.id) {
    return { success: false, savedToDb: false };
  }

  // Always update local cache immediately for optimistic resilience
  const currentLocal = safeReadLocalSessions(session.libraryId);
  const existingIdx = currentLocal.findIndex((s) => s.id === session.id);
  const updatedLocal =
    existingIdx >= 0
      ? currentLocal.map((s) => (s.id === session.id ? session : s))
      : [session, ...currentLocal];
  safeWriteLocalSessions(session.libraryId, sortSessions(updatedLocal));

  const client = getSupabase();
  if (!client) {
    return { success: true, savedToDb: false };
  }

  const nowIso = new Date().toISOString();
  const tz = getUserTimezone();
  const hasS3Shard = isValidS3AssetKey(session.sessionJsonId);
  const basePayload = {
    id: session.id,
    library_id: session.libraryId,
    title: session.title,
    source_context: session.sourceContext,
    message_count: session.messageCount,
    last_message_preview: session.lastMessagePreview,
    session_json_id: session.sessionJsonId || '',
    storage_node_url: session.storageNodeUrl || '',
    messages_json: hasS3Shard ? [] : (session.messagesJson || []),
    is_favorite: Boolean(session.isFavorite),
    created_datetime: session.createdAt || nowIso,
    updated_datetime: nowIso,
    updated_at: nowIso,
    created_by: 'admin-01',
    updated_by: 'admin-01',
    created_timezone: tz,
    updated_timezone: tz,
  };
  const payload = {
    ...basePayload,
    pinned_quotes: Array.isArray(session.pinnedQuotes) ? session.pinnedQuotes : [],
  };

  try {
    let { error } = await client.from('consultations').upsert(payload, { onConflict: 'id' });
    if (error && /pinned_quotes/i.test(error.message || '')) {
      const legacyRes = await client.from('consultations').upsert(basePayload, { onConflict: 'id' });
      error = legacyRes.error;
    }
    if (error) {
      console.warn('[ConsultationSupabaseService] Upsert deferred to local cache:', error.message);
      return { success: true, savedToDb: false };
    }
    return { success: true, savedToDb: true };
  } catch (err) {
    console.warn('[ConsultationSupabaseService] Upsert exception:', err);
    return { success: true, savedToDb: false };
  }
};

export const updateConsultationPinnedQuotesInSupabase = async (
  sessionId: string,
  libraryId: string,
  pinnedQuotes: VerbatimEvidenceQuote[]
): Promise<{ success: boolean; savedToDb: boolean }> => {
  if (!sessionId || !libraryId) {
    return { success: false, savedToDb: false };
  }

  const normalized = normalizeVerbatimQuotes(pinnedQuotes);
  const nowIso = new Date().toISOString();

  // Update local cache optimistically without touching Tigris S3
  const currentLocal = safeReadLocalSessions(libraryId);
  if (currentLocal.some((s) => s.id === sessionId)) {
    const updatedLocal = currentLocal.map((s) =>
      s.id === sessionId ? { ...s, pinnedQuotes: normalized, updatedAt: nowIso } : s
    );
    safeWriteLocalSessions(libraryId, sortSessions(updatedLocal));
  }

  const client = getSupabase();
  if (!client) {
    return { success: true, savedToDb: false };
  }

  const tz = getUserTimezone();
  try {
    const { error } = await client
      .from('consultations')
      .update({
        pinned_quotes: normalized,
        updated_datetime: nowIso,
        updated_at: nowIso,
        updated_by: 'admin-01',
        updated_timezone: tz,
      })
      .eq('id', sessionId);

    if (error) {
      console.warn('[ConsultationSupabaseService] Pinned quotes patch deferred to local cache:', error.message);
      return { success: true, savedToDb: false };
    }
    return { success: true, savedToDb: true };
  } catch (err) {
    console.warn('[ConsultationSupabaseService] Pinned quotes patch exception:', err);
    return { success: true, savedToDb: false };
  }
};

export const deleteConsultationSessionFromSupabase = async (
  id: string,
  libraryId: string
): Promise<{ success: boolean; deletedFromDb: boolean }> => {
  if (libraryId) {
    const filtered = safeReadLocalSessions(libraryId).filter((s) => s.id !== id);
    safeWriteLocalSessions(libraryId, filtered);
  }

  const client = getSupabase();
  if (!client) {
    return { success: true, deletedFromDb: false };
  }

  try {
    const { error } = await client.from('consultations').delete().eq('id', id);
    if (error) {
      console.warn('[ConsultationSupabaseService] Delete error:', error.message);
      return { success: true, deletedFromDb: false };
    }
    return { success: true, deletedFromDb: true };
  } catch {
    return { success: true, deletedFromDb: false };
  }
};

/**
 * Fallback reader for legacy consultations stored inline in `messages_json` without an S3 shard.
 */
export const fetchConsultationMessagesFallbackFromSupabase = async (
  sessionId: string
): Promise<ConsultationMessage[]> => {
  const client = getSupabase();
  if (!client || !sessionId) return [];
  try {
    const { data, error } = await client
      .from('consultations')
      .select('messages_json')
      .eq('id', sessionId)
      .maybeSingle();

    if (error || !data) return [];
    return normalizeConsultationMessages((data as any).messages_json);
  } catch {
    return [];
  }
};