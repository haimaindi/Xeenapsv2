import { getAuthHeaders } from './AccessService';
import {
  DbArchitectureMode,
  setCachedResearchDbMode,
} from '../libs/researchDbClient';

/**
 * DATABASE SCHEMA SYNC & DUAL-DB MANAGEMENT SERVICE
 * Client bridge to /api/db-sync, /api/db-config, and /api/db-migrate.
 */

export type DbSyncTarget = 'primary' | 'secondary' | 'all';

export interface DbSyncColumnMissing {
  name: string;
  definition: string;
}

export interface DbSyncTableStatus {
  tableName: string;
  sourceFiles: string[];
  existsInDb: boolean;
  status: 'SYNCED' | 'MISSING_TABLE' | 'NEEDS_MIGRATION';
  rowCount: number;
  expectedColumnsCount: number;
  liveColumnsCount: number;
  missingColumns: DbSyncColumnMissing[];
  extraColumns: string[];
}

export interface DbSyncUnmanagedTable {
  tableName: string;
  rowCount: number;
}

export interface DbSyncCapabilities {
  target?: DbSyncTarget;
  supabaseUrlDetected: boolean;
  projectRef: string;
  envHasAccessToken: boolean;
  envHasDatabaseUrl: boolean;
  canExecute: boolean;
  managedFilesCount: number;
  managedTablesCount: number;
}

export interface DbSyncResponse {
  status: 'success' | 'partial' | 'unconfigured' | 'error';
  mode?: 'management_api' | 'postgres_uri';
  message?: string;
  capabilities: DbSyncCapabilities;
  tables: DbSyncTableStatus[];
  unmanagedTables?: DbSyncUnmanagedTable[];
  logs?: string[];
  warnings?: string[];
  syncedAt?: string;
}

export interface DbSyncCredentials {
  projectRef: string;
  accessToken: string;
  databaseUrl: string;
}

export interface DbArchitectureStatus {
  dbMode: DbArchitectureMode;
  hasNeonUri: boolean;
  envHasNeonUrl: boolean;
  neonHostMasked: string;
  lastMigratedAt: string;
}

export interface NeonConnectionTestResult {
  status: 'success' | 'error';
  latencyMs?: number;
  hostMasked?: string;
  dbBytes?: number;
  tablesCount?: number;
  message: string;
}

export interface MigrationTableResult {
  tableName: string;
  sourceCount: number;
  migratedCount: number;
  targetCount: number;
  verified: boolean;
}

export interface DbMigrationResponse {
  status: 'success' | 'partial' | 'error';
  allVerified?: boolean;
  results?: MigrationTableResult[];
  migratedAt?: string;
  message?: string;
}

const STORAGE_KEY = 'xeenaps_db_sync_prefs';

export const getSavedDbSyncCredentials = (): DbSyncCredentials => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        projectRef: String(parsed?.projectRef || ''),
        accessToken: String(parsed?.accessToken || ''),
        databaseUrl: String(parsed?.databaseUrl || ''),
      };
    }
  } catch {
    // Ignore storage read issues
  }
  return { projectRef: '', accessToken: '', databaseUrl: '' };
};

export const saveDbSyncCredentials = (creds: DbSyncCredentials): void => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(creds));
  } catch {
    // Ignore storage quota issues
  }
};

export const clearSavedDbSyncCredentials = (): void => {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore storage clear issues
  }
};

const getClientSupabaseUrl = (): string => {
  try {
    // @ts-ignore
    return String(import.meta.env?.VITE_SUPABASE_URL || '');
  } catch {
    return '';
  }
};

export const inspectDatabaseSchemaStatus = async (
  creds?: Partial<DbSyncCredentials>,
  target: DbSyncTarget = 'primary'
): Promise<DbSyncResponse> => {
  const res = await fetch('/api/db-sync', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeaders(),
    },
    credentials: 'include',
    body: JSON.stringify({
      action: 'status',
      target,
      supabaseUrl: getClientSupabaseUrl(),
      projectRef: creds?.projectRef || '',
      accessToken: creds?.accessToken || '',
      databaseUrl: creds?.databaseUrl || '',
    }),
  });
  const data = await res.json();
  if (!res.ok && !data?.capabilities) {
    throw new Error(data?.message || `HTTP ${res.status}: Failed to inspect database schema.`);
  }
  return data as DbSyncResponse;
};

export const executeDatabaseSchemaSync = async (
  creds?: Partial<DbSyncCredentials>,
  options?: { pruneExtraColumns?: boolean; dropTables?: string[]; target?: DbSyncTarget }
): Promise<DbSyncResponse> => {
  const res = await fetch('/api/db-sync', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeaders(),
    },
    credentials: 'include',
    body: JSON.stringify({
      action: 'sync',
      target: options?.target || 'primary',
      supabaseUrl: getClientSupabaseUrl(),
      projectRef: creds?.projectRef || '',
      accessToken: creds?.accessToken || '',
      databaseUrl: creds?.databaseUrl || '',
      pruneExtraColumns: Boolean(options?.pruneExtraColumns),
      dropTables: options?.dropTables || [],
    }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.message || `HTTP ${res.status}: Database synchronization failed.`);
  }
  return data as DbSyncResponse;
};

export const fetchDbArchitectureStatus = async (): Promise<DbArchitectureStatus> => {
  const res = await fetch('/api/db-config', {
    method: 'GET',
    headers: getAuthHeaders(),
    credentials: 'include',
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.message || 'Failed to read database architecture config.');
  }
  const mode: DbArchitectureMode = data?.dbMode === 'dual' ? 'dual' : 'single';
  setCachedResearchDbMode(mode);
  return {
    dbMode: mode,
    hasNeonUri: Boolean(data?.hasNeonUri),
    envHasNeonUrl: Boolean(data?.envHasNeonUrl),
    neonHostMasked: String(data?.neonHostMasked || ''),
    lastMigratedAt: String(data?.lastMigratedAt || ''),
  };
};

export const testNeonConnection = async (
  neonUri?: string
): Promise<NeonConnectionTestResult> => {
  const res = await fetch('/api/db-config', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeaders(),
    },
    credentials: 'include',
    body: JSON.stringify({
      action: 'test_neon',
      neonUri: neonUri || '',
    }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.message || 'Failed to test Neon connection.');
  }
  return data as NeonConnectionTestResult;
};

export const saveDbArchitectureConfig = async (params: {
  dbMode: DbArchitectureMode;
  neonUri?: string;
  clearStoredNeon?: boolean;
}): Promise<DbArchitectureStatus> => {
  const res = await fetch('/api/db-config', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeaders(),
    },
    credentials: 'include',
    body: JSON.stringify({
      action: 'save_config',
      dbMode: params.dbMode,
      neonUri: params.neonUri || '',
      clearStoredNeon: Boolean(params.clearStoredNeon),
    }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.message || 'Failed to save database configuration.');
  }
  const mode: DbArchitectureMode = data?.dbMode === 'dual' ? 'dual' : 'single';
  setCachedResearchDbMode(mode);
  return {
    dbMode: mode,
    hasNeonUri: Boolean(data?.hasNeonUri),
    envHasNeonUrl: Boolean(data?.envHasNeonUrl),
    neonHostMasked: String(data?.neonHostMasked || ''),
    lastMigratedAt: String(data?.lastMigratedAt || ''),
  };
};

export const runResearchMigrationToNeon = async (
  neonUri?: string
): Promise<DbMigrationResponse> => {
  const res = await fetch('/api/db-migrate', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeaders(),
    },
    credentials: 'include',
    body: JSON.stringify({
      action: 'migrate',
      neonUri: neonUri || '',
    }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.message || 'Research data migration to Neon failed.');
  }
  return data as DbMigrationResponse;
};

export const cleanupMigratedSupabaseRows = async (
  neonUri?: string
): Promise<DbMigrationResponse> => {
  const res = await fetch('/api/db-migrate', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeaders(),
    },
    credentials: 'include',
    body: JSON.stringify({
      action: 'cleanup_supabase',
      neonUri: neonUri || '',
    }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.message || 'Failed to verify and clean Supabase migrated rows.');
  }
  return data as DbMigrationResponse;
};
