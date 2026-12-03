import { callUniversalAi } from './universalAiService';

/**
 * XEENAPS GEMINI AI SERVICE
 * Thin DRY facade over universalAiService.ts for Gemini text, streaming, Live API, and PDF reader queries.
 */

const buildCompactFallbackPrompt = (fullPrompt: string, maxChars: number = 22000): string => {
  const clean = (fullPrompt || '').trim();
  if (clean.length <= maxChars) return clean;
  const headSize = Math.floor(maxChars * 0.42);
  const tailSize = maxChars - headSize - 80;
  return `${clean.slice(0, headSize)}\n\n[...middle document context condensed for provider context limit...]\n\n${clean.slice(
    clean.length - tailSize
  )}`;
};

export const generateGeminiContent = async (
  prompt: string,
  systemInstruction?: string,
  options?: { strictGemini?: boolean }
): Promise<string> => {
  try {
    const response = await callUniversalAi({
      provider: 'gemini',
      allowedProviders: options?.strictGemini ? ['gemini'] : undefined,
      strictOrder: options?.strictGemini ? true : undefined,
      prompt,
      systemInstruction,
    });
    if (!response || !response.trim()) {
      if (options?.strictGemini) {
        throw new Error('AI service did not return a response.');
      }
      return 'Tidak ada tanggapan yang dihasilkan oleh AI.';
    }
    return response;
  } catch (error: any) {
    console.error('[Gemini / Universal AI Service] Generation error:', error);
    if (options?.strictGemini) {
      throw new Error(error?.message || 'AI service is currently unavailable.');
    }
    return `Maaf, terjadi kendala saat menghubungi AI Copilot: ${error?.message || 'Layanan tidak merespons'}`;
  }
};

/**
 * Streaming Gemini text generation routed through the centralized universalAiService
 * (2-Layer Key -> Spreadsheet Model Roster -> Auto-Discovery Roster -> Next Key -> Cross-provider cascade).
 */
export const generateGeminiStream = async (
  prompt: string,
  onChunk: (text: string) => void,
  options?: {
    systemInstruction?: string;
    model?: string;
    signal?: AbortSignal;
  }
): Promise<string> => {
  try {
    return await callUniversalAi({
      provider: 'gemini',
      preferredModels: options?.model?.trim() ? [options.model.trim()] : undefined,
      prompt,
      promptBuilder: (prov) =>
        prov === 'gemini' ? prompt : buildCompactFallbackPrompt(prompt, 22000),
      systemInstruction: options?.systemInstruction,
      signal: options?.signal,
      taskComplexity: 'deep',
      onStreamChunk: onChunk,
    });
  } catch (err: any) {
    console.error('[geminiService] Stream error:', err);
    throw err;
  }
};

/**
 * Connect to Gemini Live API WebSocket on the server
 */
export const connectGeminiLive = (callbacks: {
  onAudio?: (base64Audio: string) => void;
  onText?: (text: string) => void;
  onInterrupted?: () => void;
  onError?: (error: string) => void;
  onOpen?: () => void;
  onClose?: () => void;
}) => {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const wsUrl = `${protocol}//${window.location.host}/api/gemini/live`;
  const ws = new WebSocket(wsUrl);

  ws.onopen = () => {
    callbacks.onOpen?.();
  };

  ws.onmessage = (event) => {
    try {
      const data = JSON.parse(event.data);
      if (data.audio) callbacks.onAudio?.(data.audio);
      if (data.text) callbacks.onText?.(data.text);
      if (data.interrupted) callbacks.onInterrupted?.();
      if (data.error) callbacks.onError?.(data.error);
    } catch (err: any) {
      console.warn('[GeminiLiveClient] JSON parse error:', err);
    }
  };

  ws.onerror = (evt) => {
    callbacks.onError?.('WebSocket connection error');
  };

  ws.onclose = () => {
    callbacks.onClose?.();
  };

  return {
    sendAudio: (base64Pcm16k: string) => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ audio: base64Pcm16k }));
      }
    },
    sendText: (text: string) => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ text }));
      }
    },
    sendVideo: (base64Jpeg: string) => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ video: base64Jpeg, mimeType: 'image/jpeg' }));
      }
    },
    close: () => {
      ws.close();
    },
    readyState: () => ws.readyState,
  };
};

/**
 * Explain a highlighted concept or passage from the PDF (Strict Gemini + Hybrid Context)
 */
export const explainHighlightedConcept = async (
  selectedText: string,
  surroundingContext?: string,
  options?: { preamble?: string; docTitle?: string }
): Promise<string> => {
  const systemInstruction =
    'You are an Academic Research Assistant at Xeenaps PKM. ' +
    'Explain the highlighted scientific concept, term, or passage clearly, concisely, and academically, ' +
    'integrating the surrounding document context and overall research framing when helpful without unnecessary filler. ' +
    'Match the user or passage language naturally and use clean Markdown/LaTeX when appropriate.';

  // Static document preamble goes FIRST to enable implicit prefix caching across repeated queries
  const promptParts: string[] = [];
  if (options?.preamble?.trim()) {
    promptParts.push(options.preamble.trim());
  } else if (options?.docTitle?.trim()) {
    promptParts.push(`DOCUMENT TITLE: "${options.docTitle.trim()}"`);
  }
  if (surroundingContext?.trim()) {
    promptParts.push(`SURROUNDING CONTEXT (Cross-Page Window Around Selection):\n${surroundingContext.trim()}`);
  }
  promptParts.push(
    `HIGHLIGHTED PASSAGE TO EXPLAIN CLEARLY AND COMPREHENSIVELY:\n"${selectedText}"`
  );

  return await generateGeminiContent(promptParts.join('\n\n'), systemInstruction, { strictGemini: true });
};

/**
 * Ask AI general or cross-page question about the document (Strict Gemini + Hybrid 3-Tier Context)
 */
export const askPdfDocumentAi = async (
  question: string,
  pageContext: string,
  docTitle?: string,
  options?: { preamble?: string; conversationHistory?: string }
): Promise<string> => {
  const systemInstruction =
    `You are Xeenaps AI Research Assistant for the document "${docTitle || 'Scientific Document'}". ` +
    'Answer the user question accurately based on the document context provided (including active page, opening abstract, and retrieved cross-page excerpts). ' +
    'Cite specific page numbers [Page X] when referencing evidence across pages, and do not fabricate facts absent from the context. ' +
    'Use clean Markdown and LaTeX formatting when helpful.';

  const promptParts: string[] = [];
  if (options?.preamble?.trim()) {
    promptParts.push(options.preamble.trim());
  }
  promptParts.push(
    `DOCUMENT CONTEXT:\n${pageContext || '(No readable text detected on active page)'}`
  );
  if (options?.conversationHistory?.trim()) {
    promptParts.push(`RECENT CONVERSATION HISTORY:\n${options.conversationHistory.trim()}`);
  }
  promptParts.push(`CURRENT USER QUESTION:\n${question}`);

  return await generateGeminiContent(promptParts.join('\n\n'), systemInstruction, { strictGemini: true });
};

/**
 * Ask custom query grounded directly on a highlighted passage (Strict Gemini + Hybrid Context)
 */
export const askCustomQueryOnHighlight = async (
  question: string,
  highlightedText: string,
  surroundingContext?: string,
  docTitle?: string,
  options?: { preamble?: string }
): Promise<string> => {
  const systemInstruction =
    `You are Xeenaps AI Research Assistant for the document "${docTitle || 'Document'}". ` +
    'The user highlighted a passage and asked a specific question about it. ' +
    'Focus your analysis directly on the highlighted passage while factoring in the surrounding cross-page context and research framing. ' +
    'Use clear academic language with clean Markdown/LaTeX formatting.';

  const promptParts: string[] = [];
  if (options?.preamble?.trim()) {
    promptParts.push(options.preamble.trim());
  }
  if (surroundingContext?.trim()) {
    promptParts.push(`SURROUNDING CONTEXT (Cross-Page Window Around Selection):\n${surroundingContext.trim()}`);
  }
  promptParts.push(`HIGHLIGHTED PASSAGE:\n"${highlightedText}"`);
  promptParts.push(`USER QUESTION ABOUT THIS PASSAGE:\n"${question}"`);

  return await generateGeminiContent(promptParts.join('\n\n'), systemInstruction, { strictGemini: true });
};

export default {
  generateGeminiContent,
  generateGeminiStream,
  connectGeminiLive,
  explainHighlightedConcept,
  askPdfDocumentAi,
  askCustomQueryOnHighlight,
};
