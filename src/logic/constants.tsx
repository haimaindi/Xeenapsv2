
import React from 'react';
import { 
  BookOpenIcon, 
  LinkIcon, 
  DocumentTextIcon, 
  VideoCameraIcon, 
  PencilIcon 
} from '@heroicons/react/24/outline';
import { SourceType } from '@logic/types';

export const COLORS = {
  PRIMARY: '#004A74',
  SECONDARY: '#FED400',
  BACKGROUND: '#FFFFFF',
};

export const SOURCE_ICONS: Record<SourceType, React.ReactNode> = {
  [SourceType.LINK]: <LinkIcon className="w-5 h-5" />,
  [SourceType.FILE]: <DocumentTextIcon className="w-5 h-5" />,
  [SourceType.NOTE]: <PencilIcon className="w-5 h-5" />,
  [SourceType.BOOK]: <BookOpenIcon className="w-5 h-5" />,
  [SourceType.VIDEO]: <VideoCameraIcon className="w-5 h-5" />,
};

/**
 * S3 Storage Environment Configuration Getter
 * Primary: Tigris S3 Compatible Node (fly.io / t3.storage.dev)
 * Fallback: Generic S3 / Backblaze B2 Multi-Node Storage
 */
export const getS3EnvironmentConfig = () => {
  try {
    const metaEnv = (import.meta as any).env || {};
    const procEnv = (typeof process !== 'undefined' ? process.env : {}) || {};

    return {
      endpoint: 
        metaEnv.TIGRIS_STORAGE_ENDPOINT || 
        metaEnv.VITE_TIGRIS_STORAGE_ENDPOINT || 
        procEnv.TIGRIS_STORAGE_ENDPOINT || 
        metaEnv.VITE_S3_ENDPOINT || 
        procEnv.VITE_S3_ENDPOINT || 
        'https://t3.storage.dev',
      region: 
        metaEnv.TIGRIS_STORAGE_REGION || 
        metaEnv.VITE_TIGRIS_STORAGE_REGION || 
        procEnv.TIGRIS_STORAGE_REGION || 
        'auto',
      bucket: 
        metaEnv.TIGRIS_STORAGE_BUCKET || 
        metaEnv.VITE_TIGRIS_STORAGE_BUCKET || 
        procEnv.TIGRIS_STORAGE_BUCKET || 
        metaEnv.VITE_S3_BUCKET || 
        procEnv.VITE_S3_BUCKET || 
        '',
      accessKeyId: 
        metaEnv.TIGRIS_STORAGE_ACCESS_KEY_ID || 
        metaEnv.VITE_TIGRIS_STORAGE_ACCESS_KEY_ID || 
        procEnv.TIGRIS_STORAGE_ACCESS_KEY_ID || 
        metaEnv.VITE_S3_ACCESS_KEY_ID || 
        procEnv.VITE_S3_ACCESS_KEY_ID || 
        '',
      secretAccessKey: 
        metaEnv.TIGRIS_STORAGE_SECRET_ACCESS_KEY || 
        metaEnv.VITE_TIGRIS_STORAGE_SECRET_ACCESS_KEY || 
        procEnv.TIGRIS_STORAGE_SECRET_ACCESS_KEY || 
        metaEnv.VITE_S3_SECRET_ACCESS_KEY || 
        procEnv.VITE_S3_SECRET_ACCESS_KEY || 
        '',
    };
  } catch (e) {
    return {
      endpoint: 'https://t3.storage.dev',
      region: 'auto',
      bucket: '',
      accessKeyId: '',
      secretAccessKey: '',
    };
  }
};

export interface AiProviderOption {
  id: 'Groq' | 'GEMINI' | 'GLM' | 'OpenRouter';
  name: string;
  description: string;
  badge: string;
}

export const AI_PROVIDER_OPTIONS: AiProviderOption[] = [
  {
    id: 'Groq',
    name: 'Groq (Llama 3.3)',
    description: 'Super-fast response, dense reasoning, minimal latency.',
    badge: 'Recommended',
  },
  {
    id: 'GEMINI',
    name: 'Google Gemini',
    description: 'Long document context, comprehensive academic analysis.',
    badge: 'Deep Context',
  },
  {
    id: 'GLM',
    name: 'Z.AI GLM-4.7-Flash',
    description: '200K context window, queued serial processing (Concurrency = 1).',
    badge: 'Free 200K',
  },
  {
    id: 'OpenRouter',
    name: 'OpenRouter',
    description: 'Flexible multi-model support across architectures.',
    badge: 'Flexible',
  },
];

export interface SupportedLanguageOption {
  code: string;
  name: string;
  subtitle: string;
  badge?: string;
}

export const SUPPORTED_LANGUAGES: SupportedLanguageOption[] = [
  { code: 'en', name: 'English', subtitle: 'Academic English (Default)', badge: 'Default' },
  { code: 'id', name: 'Indonesia', subtitle: 'Bahasa Indonesia Ilmiah', badge: 'Primary' },
  { code: 'ja', name: 'Japan', subtitle: '日本語 (Japanese)' },
  { code: 'es', name: 'Spain', subtitle: 'Español (Spanish)' },
  { code: 'zh', name: 'Mandarin', subtitle: '中文 (Mandarin)' },
  { code: 'pt', name: 'Portugal', subtitle: 'Português (Portuguese)' },
  { code: 'nl', name: 'Netherland', subtitle: 'Nederlands (Dutch)' },
  { code: 'de', name: 'Germany', subtitle: 'Deutsch (German)' },
  { code: 'fr', name: 'France', subtitle: 'Français (French)' },
];
