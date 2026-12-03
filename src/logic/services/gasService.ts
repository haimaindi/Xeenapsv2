import { uploadFileToS3Node } from './s3StorageService';
import { fetchLibraryFileText, saveLibraryExtractedText, deleteLibraryItemFiles } from './unifiedStorageService';
import { callUniversalAi } from './universalAiService';
import { extractFromPublicUrl } from './urlDocumentService';
import { resolveAcademicUrl, resolveDoi, resolvePmid } from './academicResolverService';
import { generateDeterministicCitations } from './csl/cslEngineService';

/**
 * ============================================================================
 * LEGACY ARCHIVE REFERENCE FILE (DO NOT ADD NEW PRODUCTION CODE HERE)
 * ============================================================================
 * 
 * This file is intentionally retained as a historical reference schema to inspect
 * previous Google Apps Script (GAS) and Google Drive payload structures.
 * 
 * ALL ACTIVE MODERN STORAGE OPERATIONS USE:
 * - src/logic/services/unifiedStorageService.ts
 * - src/logic/services/s3StorageService.ts
 * 
 * Please consult /GUIDANCE/StorageServiceMigrationGuide.md for full details.
 * ============================================================================
 */

export interface LibraryAssetDeletePayload {
  fileId?: string;
  extractedJsonId?: string;
  insightJsonId?: string;
  storageNodeUrl?: string;
  extraAssetKeys?: Array<string | undefined>;
}

export const deleteLibraryItem = async (
  _id: string,
  assets?: LibraryAssetDeletePayload
): Promise<boolean> => {
  try {
    if (!assets) return true;
    return await deleteLibraryItemFiles(
      assets.fileId,
      assets.extractedJsonId,
      assets.storageNodeUrl,
      [assets.insightJsonId, ...(assets.extraAssetKeys || [])]
    );
  } catch {
    return true; // Soft fallback so DB delete can still proceed cleanly
  }
};

export const callAiProxy = async (...args: any[]): Promise<any> => {
  try {
    const knownProviders = ['gemini', 'groq', 'openrouter', 'glm', 'zai', 'zhipu'];
    const hasProviderFirst = typeof args[0] === 'string' && knownProviders.includes(args[0].toLowerCase());
    
    const provider = hasProviderFirst ? args[0] : undefined;
    const prompt = hasProviderFirst ? args[1] : (typeof args[0] === 'string' ? args[0] : args[1]);
    const systemInstruction = hasProviderFirst ? args[2] : (typeof args[1] === 'string' ? args[1] : undefined);
    const signal = args.find((a: any) => a instanceof AbortSignal);
    const isJsonMode = args.includes('json') || args.some((a: any) => a?.jsonMode === true || a === 'json');

    if (typeof prompt === 'string' && prompt.trim()) {
      const response = await callUniversalAi({
        provider,
        prompt,
        systemInstruction,
        jsonMode: isJsonMode,
        signal,
      });
      return response || '';
    }
    return '';
  } catch (err) {
    console.error('[callAiProxy] Execution error:', err);
    return '';
  }
};

export const fetchFileContent = async (...args: any[]): Promise<any> => {
  const fileId = typeof args[0] === 'string' ? args[0] : '';
  const nodeUrl = typeof args[1] === 'string' ? args[1] : undefined;
  const signal = args[2] instanceof AbortSignal ? args[2] : undefined;
  return await fetchLibraryFileText(fileId, nodeUrl, signal);
};

export const saveExtractedContentToDrive = async (...args: any[]): Promise<any> => {
  const content =
    typeof args[0] === 'string'
      ? args[0]
      : typeof args[1] === 'string'
        ? args[1]
        : JSON.stringify(args[0] || {});

  const result = await saveLibraryExtractedText(content);
  return {
    fileId: result.fileId,
    webViewLink: result.url,
    nodeUrl: result.storageNodeUrl,
    status: result.status,
  };
};

export const createEmptyInsightFile = async (...args: any[]): Promise<any> => {
  const fileId = `insight_${Date.now()}`;
  return { fileId, url: '' };
};

export const processLibraryFileInCloud = async (...args: any[]): Promise<any> => {
  return { status: 'processed' };
};

export const uploadAndStoreFile = async (...args: any[]): Promise<any> => {
  try {
    const targetFile = args[0] instanceof File ? args[0] : null;
    if (targetFile) {
      const s3Result = await uploadFileToS3Node(targetFile);
      return {
        id: s3Result.fileId,
        fileId: s3Result.fileId,
        url: s3Result.publicOrPresignedUrl,
      };
    }
    return { id: `stored_${Date.now()}`, fileId: `stored_${Date.now()}` };
  } catch {
    return { id: `stored_${Date.now()}`, fileId: `stored_${Date.now()}` };
  }
};

export const extractFromUrl = async (url: string, signal?: AbortSignal): Promise<any> => {
  return await extractFromPublicUrl(url, signal);
};

export const callIdentifierSearch = async (query?: string, signal?: AbortSignal): Promise<any> => {
  if (!query || !query.trim()) return null;
  const cleanQuery = query.trim();

  try {
    const academicRes = (await resolveAcademicUrl(cleanQuery, signal)) || 
      (cleanQuery.startsWith('10.') ? await resolveDoi(cleanQuery, signal) : null) ||
      (/^\d+$/.test(cleanQuery) ? await resolvePmid(cleanQuery, signal) : null);

    if (academicRes && academicRes.status === 'success') {
      return {
        title: academicRes.title || '',
        authors: academicRes.authors ? academicRes.authors.split(', ') : [],
        publisher: academicRes.journal || '',
        journalName: academicRes.journal || '',
        year: academicRes.year || '',
        doi: academicRes.doi || '',
        pmid: academicRes.pmid || '',
        arxivId: academicRes.arxivId || '',
        abstract: academicRes.abstract || '',
        url: academicRes.pdfUrl || (academicRes.doi ? `https://doi.org/${academicRes.doi}` : '')
      };
    }
  } catch (err) {
    console.warn('[callIdentifierSearch] Failed to resolve identifier:', err);
  }
  return null;
};

export const generateCitations = async (
  item: any,
  style: string = 'Harvard',
  language: string = 'English'
): Promise<{ parenthetical: string; narrative: string; bibliography: string }> => {
  return generateDeterministicCitations(item, style, language);
};

export const generateInsight = async (...args: any[]): Promise<any> => {
  return {};
};

export const translateInsightSection = async (...args: any[]): Promise<any> => {
  const text = args[0] || '';
  return text;
};

export const saveInsightContentToDrive = async (...args: any[]): Promise<any> => {
  return true;
};
