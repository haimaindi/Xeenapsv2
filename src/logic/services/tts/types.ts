import { AudioScriptTurn } from '../../types/types';

export type TtsProviderId = 'gemini' | 'edge' | 'piper' | 'webspeech';

export interface TtsFallbackConfirmationChoice {
  recommendedProvider: 'piper' | 'webspeech';
  reason: string;
}

export interface TtsSynthesisRequest {
  turns: AudioScriptTurn[];
  speakerCount: number;
  language: string;
  style: string;
  allowEdgeFallback?: boolean;
  signal?: AbortSignal;
  onConfirmFallback?: (choice: TtsFallbackConfirmationChoice) => Promise<boolean>;
}

export interface TtsSynthesisResult {
  provider: TtsProviderId;
  audioBlob?: Blob;
  mimeType?: string;
  modelUsed?: string;
  turns: AudioScriptTurn[];
}

export interface TtsProvider {
  id: TtsProviderId;
  label: string;
  synthesize(request: TtsSynthesisRequest): Promise<TtsSynthesisResult>;
}
