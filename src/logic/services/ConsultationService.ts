import {
  ConsultationContextSource,
  ConsultationMessage,
  ConsultationSession,
  LibraryItem,
  VerbatimEvidenceQuote,
} from '@logic/types';
import {
  buildDocumentTextHybridContext,
  DocumentContextSourceResult,
} from '@logic/utils/documentAiContextUtils';
import { generateGeminiStream } from './geminiService';
import { fetchLibraryFileText, isValidS3AssetKey } from './unifiedStorageService';
import { searchVerbatimQuotesForCollection } from './verbatimQuoteService';
import {
  getCachedS3Shard,
  setCachedS3Shard,
  deleteCachedS3Shard,
} from './libraryCacheService';
import {
  ensureStorageNodesHydrated,
  uploadFileToS3Node,
  readTextFileFromS3,
  deleteFileFromS3Node,
  resolveS3ConfigForFile,
  encodeStorageNodeCell,
  parseStorageNodeCell,
  getActiveS3Config,
  resolveNodeIdForConfig,
} from './s3StorageService';
import {
  fetchConsultationSessionsFromSupabase,
  upsertConsultationSessionToSupabase,
  updateConsultationPinnedQuotesInSupabase,
  deleteConsultationSessionFromSupabase,
  fetchConsultationMessagesFallbackFromSupabase,
  normalizeConsultationMessages,
  normalizeVerbatimQuotes,
} from './ConsultationSupabaseService';

/**
 * XEENAPS UNIFIED CONSULTATION SERVICE
 * Powers both Library Consultation Dashboard and PDF Reader AI Copilot
 * with a shared Hybrid 3-Tier Context Engine, Tigris S3 sharding, and Supabase persistence.
 */

export const createSafeConsultationUuid = (): string => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
};

export const generateSessionTitleFromQuestion = (firstQuestion: string): string => {
  const cleaned = String(firstQuestion || '')
    .replace(/[#*_`>\[\]]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return 'New Consultation';
  if (cleaned.length <= 160) return cleaned;
  const sliced = cleaned.slice(0, 160);
  const lastSpace = sliced.lastIndexOf(' ');
  return (lastSpace >= 80 ? sliced.slice(0, lastSpace) : sliced).trim() + '...';
};

export const fetchCollectionConsultationSessions = async (
  libraryId: string,
  search: string = ''
): Promise<{ items: ConsultationSession[]; fromDatabase: boolean }> => {
  return await fetchConsultationSessionsFromSupabase(libraryId, search);
};

export const loadCollectionConsultContextSource = async (
  item: LibraryItem,
  signal?: AbortSignal
): Promise<DocumentContextSourceResult> => {
  let fullText = '';
  if (item.extractedJsonId) {
    try {
      const res = await fetchLibraryFileText(
        item.extractedJsonId,
        item.storageNodeUrl,
        signal
      );
      fullText = (res.fullText || res.content || '').trim();
    } catch (err: any) {
      if (err?.name === 'AbortError' || signal?.aborted) {
        throw err;
      }
      console.warn('[ConsultationService] Could not fetch extracted shard, falling back to metadata/abstract:', err);
    }
  }

  const hybrid = buildDocumentTextHybridContext(item, fullText, '', []);
  return {
    fullText,
    contextMode: fullText ? 'extracted_full' : 'metadata_only',
    metadataBlock: hybrid.documentContext,
  };
};

export const streamCollectionConsultationReply = async (params: {
  item: LibraryItem;
  fullText: string;
  question: string;
  history: ConsultationMessage[];
  onChunk: (partialOrDelta: string, accumulated: string) => void;
  signal?: AbortSignal;
}): Promise<{ text: string; strategy: 'full_document' | 'hybrid_bm25' | 'metadata_only'; contextMode: 'extracted_full' | 'metadata_only' }> => {
  const { item, fullText, question, history, onChunk, signal } = params;

  const hybrid = buildDocumentTextHybridContext(
    item,
    fullText,
    question,
    history.map((m) => ({ sender: m.sender, text: m.text }))
  );

  const scopeNote =
    hybrid.contextMode === 'extracted_full'
      ? 'Base your answers accurately on the extracted document content, retrieved excerpts, and metadata provided. Cite sections or page markers like [Page X] if present in the text.'
      : 'Full document text is not available for this collection item; ground your answers carefully in the provided Title, Metadata, Abstract, and Summary without fabricating missing pages or statistics. Clearly distinguish when a question asks beyond the available abstract/metadata.';

  const systemInstruction =
    `You are Xeenaps Academic Research Consultant for "${item.title || 'Research Collection'}". ` +
    `${scopeNote} ` +
    'Provide thorough, clear, well-structured academic responses using clean Markdown and LaTeX ($...$ / $$...$$) where appropriate. ' +
    'Match the user query language naturally.';

  const promptParts: string[] = [];
  if (hybrid.preamble.trim()) {
    promptParts.push(hybrid.preamble.trim());
  }
  promptParts.push(`DOCUMENT CONTEXT:\n${hybrid.documentContext}`);
  if (hybrid.conversationHistory.trim()) {
    promptParts.push(`RECENT CONVERSATION HISTORY:\n${hybrid.conversationHistory.trim()}`);
  }
  promptParts.push(`CURRENT USER QUESTION:\n${question.trim()}`);

  let accumulated = '';
  const finalText = await generateGeminiStream(
    promptParts.join('\n\n'),
    (delta) => {
      accumulated += delta;
      onChunk(delta, accumulated);
    },
    {
      systemInstruction,
      signal,
    }
  );

  return {
    text: (finalText || accumulated).trim(),
    strategy: hybrid.strategy,
    contextMode: hybrid.contextMode,
  };
};

export const runCollectionVerbatimSearch = async (params: {
  item: LibraryItem;
  fullText: string;
  query: string;
  signal?: AbortSignal;
}): Promise<{
  text: string;
  verbatimQuotes: VerbatimEvidenceQuote[];
  contextMode: 'extracted_full' | 'metadata_only';
}> => {
  const { item, fullText, query, signal } = params;
  const result = await searchVerbatimQuotesForCollection({
    item,
    fullText,
    query,
    signal,
  });

  const count = result.quotes.length;
  const text =
    count > 0
      ? `Found **${count} verified verbatim ${count === 1 ? 'quote' : 'quotes'}** matching your request. Review each passage below, verify directly in the viewer, or pin key evidence to keep in this session.`
      : 'No exact verbatim passages matching your request were found in the available text for this collection.';

  return {
    text,
    verbatimQuotes: result.quotes,
    contextMode: result.contextMode,
  };
};

export const streamPdfCopilotReply = async (params: {
  title: string;
  preamble: string;
  documentContext: string;
  conversationHistory: string;
  question: string;
  onChunk: (delta: string, accumulated: string) => void;
  signal?: AbortSignal;
}): Promise<string> => {
  const { title, preamble, documentContext, conversationHistory, question, onChunk, signal } = params;

  const systemInstruction =
    `You are Xeenaps AI Research Assistant for the document "${title || 'Scientific Document'}". ` +
    'Answer the user question accurately based on the document context provided (including active page, opening abstract, and retrieved cross-page excerpts). ' +
    'Cite specific page numbers [Page X] when referencing evidence across pages, and do not fabricate facts absent from the context. ' +
    'Use clean Markdown and LaTeX formatting when helpful.';

  const promptParts: string[] = [];
  if (preamble.trim()) {
    promptParts.push(preamble.trim());
  }
  promptParts.push(
    `DOCUMENT CONTEXT:\n${documentContext || '(No readable text detected on active page)'}`
  );
  if (conversationHistory.trim()) {
    promptParts.push(`RECENT CONVERSATION HISTORY:\n${conversationHistory.trim()}`);
  }
  promptParts.push(`CURRENT USER QUESTION:\n${question.trim()}`);

  let accumulated = '';
  const finalText = await generateGeminiStream(
    promptParts.join('\n\n'),
    (delta) => {
      accumulated += delta;
      onChunk(delta, accumulated);
    },
    {
      systemInstruction,
      signal,
    }
  );

  return (finalText || accumulated).trim();
};

export interface LoadedConsultationSessionPayload {
  messages: ConsultationMessage[];
  pinnedQuotes: VerbatimEvidenceQuote[];
}

export const loadConsultationSessionPayload = async (
  session: ConsultationSession
): Promise<LoadedConsultationSessionPayload> => {
  const hasAuthoritativePinned = Array.isArray(session.pinnedQuotes);
  const basePinned = normalizeVerbatimQuotes(session.pinnedQuotes);

  if (Array.isArray(session.messagesJson) && session.messagesJson.length > 0) {
    return {
      messages: normalizeConsultationMessages(session.messagesJson),
      pinnedQuotes: basePinned,
    };
  }

  if (isValidS3AssetKey(session.sessionJsonId)) {
    const cached = await getCachedS3Shard<any>(session.sessionJsonId);
    if (Array.isArray(cached) && cached.length > 0) {
      return {
        messages: normalizeConsultationMessages(cached),
        pinnedQuotes: basePinned,
      };
    }
    if (cached && Array.isArray(cached?.messages) && cached.messages.length > 0) {
      const shardPinned = normalizeVerbatimQuotes(cached.pinnedQuotes);
      return {
        messages: normalizeConsultationMessages(cached.messages),
        pinnedQuotes: hasAuthoritativePinned ? basePinned : shardPinned,
      };
    }

    try {
      await ensureStorageNodesHydrated().catch(() => {});
      const cfg = resolveS3ConfigForFile({
        nodeId: session.nodeId,
        nodeUrl: session.storageNodeUrl || session.sessionJsonId,
      });
      let s3Res = await readTextFileFromS3(session.sessionJsonId, cfg);
      if (!s3Res.success && session.storageNodeUrl) {
        s3Res = await readTextFileFromS3(session.sessionJsonId, undefined);
      }
      if (s3Res.success && s3Res.content) {
        const parsed = JSON.parse(s3Res.content);
        const rawMessages = Array.isArray(parsed?.messages)
          ? parsed.messages
          : Array.isArray(parsed)
            ? parsed
            : [];
        const extracted = normalizeConsultationMessages(rawMessages);
        const shardPinned = normalizeVerbatimQuotes(parsed?.pinnedQuotes);
        const resolvedPinned = hasAuthoritativePinned ? basePinned : shardPinned;
        if (extracted.length > 0) {
          await setCachedS3Shard(session.sessionJsonId, 'consultation', {
            messages: extracted,
            pinnedQuotes: resolvedPinned,
          });
        }
        return {
          messages: extracted,
          pinnedQuotes: resolvedPinned,
        };
      }
    } catch (err) {
      console.warn('[ConsultationService] Failed to read session shard from S3:', err);
    }
  }

  // Fallback for legacy inline sessions that did not use S3 sharding
  if (session.id) {
    const fallbackMsgs = await fetchConsultationMessagesFallbackFromSupabase(session.id);
    return {
      messages: fallbackMsgs,
      pinnedQuotes: basePinned,
    };
  }

  return { messages: [], pinnedQuotes: basePinned };
};

export const loadConsultationSessionTranscript = async (
  session: ConsultationSession
): Promise<ConsultationMessage[]> => {
  const payload = await loadConsultationSessionPayload(session);
  return payload.messages;
};

export const saveConsultationSession = async (params: {
  libraryId: string;
  messages: ConsultationMessage[];
  sourceContext: ConsultationContextSource;
  existingSession?: ConsultationSession | null;
  customTitle?: string;
  pinnedQuotes?: VerbatimEvidenceQuote[];
}): Promise<{ session: ConsultationSession; savedToDb: boolean }> => {
  const { libraryId, messages, sourceContext, existingSession, customTitle, pinnedQuotes } = params;
  const cleanMessages = messages.filter((m) => m.id !== 'welcome');
  const resolvedPinned = Array.isArray(pinnedQuotes)
    ? normalizeVerbatimQuotes(pinnedQuotes)
    : normalizeVerbatimQuotes(existingSession?.pinnedQuotes);
  const firstUserMsg = cleanMessages.find((m) => m.sender === 'user')?.text || '';
  const derivedTitle =
    (customTitle && customTitle.trim()) ||
    existingSession?.title ||
    generateSessionTitleFromQuestion(firstUserMsg);

  const lastMessage = cleanMessages[cleanMessages.length - 1];
  const lastPreview = lastMessage
    ? lastMessage.text.replace(/\s+/g, ' ').trim().slice(0, 140)
    : '';

  const nowIso = new Date().toISOString();
  const sessionId = existingSession?.id || createSafeConsultationUuid();

  let sessionJsonId = existingSession?.sessionJsonId || '';
  let storageNodeUrl = existingSession?.storageNodeUrl || '';
  let sessionSizeBytes = existingSession?.sessionSizeBytes;

  // Upload transcript shard to active Tigris S3 node (graceful if unconfigured)
  try {
    await ensureStorageNodesHydrated().catch(() => {});
    const payloadJson = JSON.stringify(
      {
        id: sessionId,
        libraryId,
        title: derivedTitle,
        sourceContext,
        updatedAt: nowIso,
        messages: cleanMessages,
        pinnedQuotes: resolvedPinned,
      },
      null,
      2
    );
    const blob = new Blob([payloadJson], { type: 'application/json;charset=utf-8' });
    const file = new File([blob], `consultation_${sessionId}.json`, { type: 'application/json' });
    await ensureStorageNodesHydrated().catch(() => {});
    const activeConfig = getActiveS3Config();
    const uploadRes = await uploadFileToS3Node(file, activeConfig);
    if (uploadRes.status === 'success' && isValidS3AssetKey(uploadRes.fileId)) {
      await setCachedS3Shard(uploadRes.fileId, 'consultation', {
        messages: cleanMessages,
        pinnedQuotes: resolvedPinned,
      });
      const sizeBytes = uploadRes.sizeBytes ?? file.size;
      const nodeId = uploadRes.nodeId || (activeConfig ? resolveNodeIdForConfig(activeConfig) : undefined);

      sessionJsonId = uploadRes.fileId;
      sessionSizeBytes = sizeBytes;
      storageNodeUrl = encodeStorageNodeCell({
        url: uploadRes.storageNodeUrl,
        nodeId,
        sizeBytes,
      });
    }
  } catch (err) {
    console.warn('[ConsultationService] S3 transcript upload skipped, persisting via Supabase JSONB:', err);
  }

  const sessionObj: ConsultationSession = {
    id: sessionId,
    libraryId,
    title: derivedTitle,
    sourceContext: existingSession?.sourceContext || sourceContext,
    messageCount: cleanMessages.length,
    lastMessagePreview: lastPreview,
    sessionJsonId,
    nodeId: parseStorageNodeCell(storageNodeUrl).nodeId,
    storageNodeUrl,
    sessionSizeBytes,
    messagesJson: cleanMessages,
    pinnedQuotes: resolvedPinned,
    isFavorite: existingSession?.isFavorite ?? false,
    createdAt: existingSession?.createdAt || nowIso,
    updatedAt: nowIso,
  };

  const upsertRes = await upsertConsultationSessionToSupabase(sessionObj);
  if (!upsertRes.success && sessionJsonId && isValidS3AssetKey(sessionJsonId) && sessionJsonId !== existingSession?.sessionJsonId) {
    const newlyCreatedMeta = parseStorageNodeCell(storageNodeUrl);
    const rollbackCfg = resolveS3ConfigForFile({
      nodeId: newlyCreatedMeta.nodeId,
      nodeUrl: newlyCreatedMeta.url || sessionJsonId,
    });
    await deleteFileFromS3Node(
      sessionJsonId,
      rollbackCfg,
      newlyCreatedMeta.sizeBytes,
      newlyCreatedMeta.nodeId
    ).catch(() => false);
    void deleteCachedS3Shard(sessionJsonId);
  } else if (
    upsertRes.success &&
    existingSession?.sessionJsonId &&
    isValidS3AssetKey(existingSession.sessionJsonId) &&
    existingSession.sessionJsonId !== sessionJsonId
  ) {
    const oldMeta = parseStorageNodeCell(existingSession.storageNodeUrl);
    const effectiveOldNodeId = existingSession.nodeId || oldMeta.nodeId;
    const oldCfg = resolveS3ConfigForFile({
      nodeId: effectiveOldNodeId,
      nodeUrl: oldMeta.url || existingSession.sessionJsonId,
    });
    await deleteCachedS3Shard(existingSession.sessionJsonId).catch(() => {});
    await deleteFileFromS3Node(
      existingSession.sessionJsonId,
      oldCfg,
      existingSession.sessionSizeBytes ?? oldMeta.sizeBytes,
      effectiveOldNodeId
    ).catch(() => false);
  }

  return {
    session: sessionObj,
    savedToDb: upsertRes.savedToDb,
  };
};

export const renameConsultationSession = async (
  session: ConsultationSession,
  newTitle: string
): Promise<{ session: ConsultationSession; savedToDb: boolean }> => {
  const cleanTitle = newTitle.trim() || session.title;
  const updated: ConsultationSession = {
    ...session,
    title: cleanTitle,
    updatedAt: new Date().toISOString(),
  };
  const res = await upsertConsultationSessionToSupabase(updated);
  return { session: updated, savedToDb: res.savedToDb };
};

export const toggleConsultationSessionFavorite = async (
  session: ConsultationSession
): Promise<{ session: ConsultationSession; savedToDb: boolean }> => {
  const updated: ConsultationSession = {
    ...session,
    isFavorite: !session.isFavorite,
    updatedAt: new Date().toISOString(),
  };
  const res = await upsertConsultationSessionToSupabase(updated);
  return { session: updated, savedToDb: res.savedToDb };
};

export const syncConsultationSessionPinnedQuotes = async (
  session: ConsultationSession,
  pinnedQuotes: VerbatimEvidenceQuote[]
): Promise<{ session: ConsultationSession; savedToDb: boolean }> => {
  const normalized = normalizeVerbatimQuotes(pinnedQuotes);
  const nowIso = new Date().toISOString();

  // Keep local IndexedDB transcript cache aligned without hitting Tigris S3
  if (isValidS3AssetKey(session.sessionJsonId)) {
    try {
      const cached = await getCachedS3Shard<any>(session.sessionJsonId);
      if (cached && Array.isArray(cached?.messages)) {
        await setCachedS3Shard(session.sessionJsonId, 'consultation', {
          messages: cached.messages,
          pinnedQuotes: normalized,
        });
      }
    } catch {
      // Non-blocking cache update
    }
  }

  const res = await updateConsultationPinnedQuotesInSupabase(
    session.id,
    session.libraryId,
    normalized
  );

  return {
    session: {
      ...session,
      pinnedQuotes: normalized,
      updatedAt: nowIso,
    },
    savedToDb: res.savedToDb,
  };
};

export const deleteConsultationSession = async (
  session: ConsultationSession
): Promise<boolean> => {
  if (session.sessionJsonId) {
    try {
      await ensureStorageNodesHydrated().catch(() => {});
      await deleteCachedS3Shard(session.sessionJsonId);
      const meta = parseStorageNodeCell(session.storageNodeUrl);
      const effectiveNodeId = session.nodeId || meta.nodeId;
      const effectiveSize = session.sessionSizeBytes ?? meta.sizeBytes;
      const cfg = resolveS3ConfigForFile({
        nodeId: effectiveNodeId,
        nodeUrl: meta.url || session.sessionJsonId,
      });
      await deleteFileFromS3Node(session.sessionJsonId, cfg, effectiveSize, effectiveNodeId);
    } catch {
      // Non-blocking S3 cleanup
    }
  }
  const res = await deleteConsultationSessionFromSupabase(session.id, session.libraryId);
  return res.success;
};
