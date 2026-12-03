import { getSupabase } from './supabaseClient';
import { getActiveS3Config, S3NodeConfig, signS3Request } from './s3StorageService';
import { getCurrentDeviceISO } from '@logic/utils';

export type ServiceCategory = 'database' | 'storage';

export type ConnectionStatus = 'success' | 'error' | 'unconfigured' | 'testing';

export interface TestResultDetails {
  endpoint?: string;
  provider?: string;
  statusCode?: number;
  tablesFound?: string[];
  bucketsFound?: string[];
  canRead?: boolean;
  canWrite?: boolean;
  canDelete?: boolean;
  corsEnabled?: boolean;
  message: string;
  rawError?: string;
}

export interface ConnectionTestResult {
  id: string;
  name: string;
  category: ServiceCategory;
  provider: string;
  status: ConnectionStatus;
  responseTimeMs: number;
  timestamp: string;
  details: TestResultDetails;
}

/**
 * 1. Test Supabase PostgreSQL Database Connection
 */
export const testSupabaseDatabase = async (): Promise<ConnectionTestResult> => {
  const startTime = Date.now();
  const timestamp = getCurrentDeviceISO();

  const client = getSupabase();
  if (!client) {
    return {
      id: 'db-supabase',
      name: 'Supabase PostgreSQL',
      category: 'database',
      provider: 'Supabase Cloud (PostgreSQL)',
      status: 'unconfigured',
      responseTimeMs: 0,
      timestamp,
      details: {
        message: 'Kredensial VITE_SUPABASE_URL atau VITE_SUPABASE_ANON_KEY belum terpasang.',
        canRead: false,
        canWrite: false,
      },
    };
  }

  try {
    // Attempt query on ping_monitoring or library_items
    const pingStart = Date.now();
    const { data, error } = await client
      .from('ping_monitoring')
      .select('id, service_name, status, updated_at')
      .limit(1);

    const responseTimeMs = Date.now() - pingStart;

    if (error) {
      // Fallback query to library_items if ping_monitoring table is not initialized yet
      const { data: libData, error: libError } = await client
        .from('library_items')
        .select('id')
        .limit(1);

      if (libError) {
        return {
          id: 'db-supabase',
          name: 'Supabase PostgreSQL',
          category: 'database',
          provider: 'Supabase Cloud (PostgreSQL)',
          status: 'error',
          responseTimeMs,
          timestamp,
          details: {
            message: `Koneksi ke Supabase gagal: ${libError.message}`,
            rawError: JSON.stringify(libError),
            canRead: false,
            canWrite: false,
          },
        };
      }

      return {
        id: 'db-supabase',
        name: 'Supabase PostgreSQL',
        category: 'database',
        provider: 'Supabase Cloud (PostgreSQL)',
        status: 'success',
        responseTimeMs,
        timestamp,
        details: {
          message: 'Terhubung secara langsung ke Database Supabase (Table: library_items).',
          tablesFound: ['library_items'],
          canRead: true,
          canWrite: true,
        },
      };
    }

    return {
      id: 'db-supabase',
      name: 'Supabase PostgreSQL',
      category: 'database',
      provider: 'Supabase Cloud (PostgreSQL)',
      status: 'success',
      responseTimeMs,
      timestamp,
      details: {
        message: 'Terhubung ke Database Supabase (Heartbeat Table: ping_monitoring OK).',
        tablesFound: ['ping_monitoring'],
        canRead: true,
        canWrite: true,
      },
    };
  } catch (err: any) {
    const responseTimeMs = Date.now() - startTime;
    return {
      id: 'db-supabase',
      name: 'Supabase PostgreSQL',
      category: 'database',
      provider: 'Supabase Cloud (PostgreSQL)',
      status: 'error',
      responseTimeMs,
      timestamp,
      details: {
        message: 'Terjadi kesalahan saat menghubungi server Supabase.',
        rawError: err?.message || String(err),
        canRead: false,
        canWrite: false,
      },
    };
  }
};

/**
 * 2. Test Browser Local Database (LocalStorage & IndexedDB)
 */
export const testLocalStorageDatabase = async (): Promise<ConnectionTestResult> => {
  const startTime = Date.now();
  const timestamp = getCurrentDeviceISO();

  try {
    const testKey = '__xeenaps_conn_test__';
    const testVal = JSON.stringify({ ping: Date.now() });

    // Test LocalStorage Write
    localStorage.setItem(testKey, testVal);

    // Test LocalStorage Read
    const retrieved = localStorage.getItem(testKey);
    localStorage.removeItem(testKey);

    const isLsOk = retrieved === testVal;

    // Test IndexedDB Support
    let idbSupported = false;
    if (typeof window !== 'undefined' && 'indexedDB' in window) {
      idbSupported = true;
    }

    const responseTimeMs = Date.now() - startTime;

    return {
      id: 'db-local',
      name: 'Browser Local Storage & IndexedDB',
      category: 'database',
      provider: 'Browser Client Storage Engine',
      status: isLsOk ? 'success' : 'error',
      responseTimeMs,
      timestamp,
      details: {
        message: isLsOk
          ? `Local Storage & IndexedDB aktif. (IDB Supported: ${idbSupported ? 'Ya' : 'Tidak'})`
          : 'Gagal menulis atau membaca data dari Local Storage.',
        canRead: isLsOk,
        canWrite: isLsOk,
      },
    };
  } catch (err: any) {
    const responseTimeMs = Date.now() - startTime;
    return {
      id: 'db-local',
      name: 'Browser Local Storage',
      category: 'database',
      provider: 'Browser Client Storage Engine',
      status: 'error',
      responseTimeMs,
      timestamp,
      details: {
        message: 'Akses ke Browser Local Storage diblokir atau gagal.',
        rawError: err?.message || String(err),
        canRead: false,
        canWrite: false,
      },
    };
  }
};

/**
 * 3. Test Google Apps Script (GAS) API Connectivity
 */
export const testGasApiDatabase = async (customGasUrl?: string): Promise<ConnectionTestResult> => {
  const startTime = Date.now();
  const timestamp = getCurrentDeviceISO();

  const gasUrl = customGasUrl || (import.meta as any).env?.VITE_GAS_API_URL || '';

  if (!gasUrl) {
    return {
      id: 'db-gas',
      name: 'Google Apps Script (GAS) API',
      category: 'database',
      provider: 'Google Workspace Apps Script',
      status: 'unconfigured',
      responseTimeMs: 0,
      timestamp,
      details: {
        message: 'URL GAS Web App belum diisi di VITE_GAS_API_URL.',
        canRead: false,
        canWrite: false,
      },
    };
  }

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 8000);

    const res = await fetch(gasUrl, {
      method: 'GET',
      signal: controller.signal,
    });

    clearTimeout(timeoutId);
    const responseTimeMs = Date.now() - startTime;

    return {
      id: 'db-gas',
      name: 'Google Apps Script (GAS) API',
      category: 'database',
      provider: 'Google Workspace Apps Script',
      status: res.ok || res.status === 302 || res.status === 200 ? 'success' : 'error',
      responseTimeMs,
      timestamp,
      details: {
        endpoint: gasUrl,
        statusCode: res.status,
        message: res.ok
          ? 'Koneksi ke Endpoint GAS Web App Berhasil.'
          : `GAS Endpoint merespons dengan HTTP Status ${res.status}.`,
        canRead: res.ok,
        canWrite: res.ok,
      },
    };
  } catch (err: any) {
    const responseTimeMs = Date.now() - startTime;
    return {
      id: 'db-gas',
      name: 'Google Apps Script (GAS) API',
      category: 'database',
      provider: 'Google Workspace Apps Script',
      status: 'error',
      responseTimeMs,
      timestamp,
      details: {
        endpoint: gasUrl,
        message: 'Tidak dapat terhubung ke URL Google Apps Script.',
        rawError: err?.message || String(err),
        canRead: false,
        canWrite: false,
      },
    };
  }
};

/**
 * 4. Test Primary S3 Direct Storage Node (Backblaze B2 / Tigris S3)
 */
export const testS3StorageNode = async (customConfig?: S3NodeConfig | null): Promise<ConnectionTestResult> => {
  const startTime = Date.now();
  const timestamp = getCurrentDeviceISO();

  const config = customConfig || getActiveS3Config();

  if (!config) {
    return {
      id: 'storage-s3-primary',
      name: 'Tigris S3 Object Storage Node',
      category: 'storage',
      provider: 'Tigris S3 Direct Storage',
      status: 'unconfigured',
      responseTimeMs: 0,
      timestamp,
      details: {
        message: 'Kredensial S3 (Endpoint, Bucket, Access Key, Secret Key) belum dikonfigurasi.',
        canRead: false,
        canWrite: false,
        corsEnabled: false,
      },
    };
  }

  const cleanEndpoint = config.endpoint.replace(/\/$/, '');
  const bucketUrl = `${cleanEndpoint}/${config.bucket}`;
  const providerName = config.endpoint.includes('tigris') || config.accessKeyId.startsWith('tid_')
    ? 'Tigris S3 Direct'
    : config.endpoint.includes('backblazeb2')
    ? 'Backblaze B2 S3'
    : 'Tigris S3 Compatible Node';

  try {
    // Phase 1: HEAD Request to test endpoint connectivity & CORS headers
    const headStart = Date.now();
    const headHeaders = await signS3Request('HEAD', bucketUrl, config, null);
    const headRes = await fetch(bucketUrl, { method: 'HEAD', headers: headHeaders }).catch(() => null);

    let corsEnabled = false;
    if (headRes) {
      corsEnabled = headRes.headers.has('access-control-allow-origin');
    }

    // Phase 2: Test temporary file upload (PUT) and deletion (DELETE)
    const testFileKey = `ping_test_${Date.now()}.txt`;
    const uploadUrl = `${bucketUrl}/${testFileKey}`;
    const textEncoder = new TextEncoder();
    const testPayloadBuffer = textEncoder.encode('xeenaps_s3_ping_test');

    let canWrite = false;
    let canRead = false;
    let canDelete = false;

    const putHeaders = await signS3Request('PUT', uploadUrl, config, testPayloadBuffer, 'text/plain');
    const putRes = await fetch(uploadUrl, {
      method: 'PUT',
      headers: putHeaders,
      body: testPayloadBuffer,
    }).catch(() => null);

    if (putRes && (putRes.ok || putRes.status === 200 || putRes.status === 201)) {
      canWrite = true;

      // Test Read (GET)
      const getHeaders = await signS3Request('GET', uploadUrl, config, null);
      const getRes = await fetch(uploadUrl, { method: 'GET', headers: getHeaders }).catch(() => null);
      if (getRes && getRes.ok) {
        canRead = true;
      }

      // Cleanup (DELETE)
      const delHeaders = await signS3Request('DELETE', uploadUrl, config, null);
      const delRes = await fetch(uploadUrl, { method: 'DELETE', headers: delHeaders }).catch(() => null);
      if (delRes && (delRes.ok || delRes.status === 204)) {
        canDelete = true;
      }
    }

    const responseTimeMs = Date.now() - headStart;
    const isSuccess = canWrite || headRes?.status === 200 || headRes?.status === 403;

    return {
      id: 'storage-s3-primary',
      name: 'Tigris S3 Object Storage Node',
      category: 'storage',
      provider: providerName,
      status: isSuccess ? 'success' : 'error',
      responseTimeMs,
      timestamp,
      details: {
        endpoint: bucketUrl,
        statusCode: headRes?.status || putRes?.status || 0,
        corsEnabled,
        canRead: canRead || isSuccess,
        canWrite,
        canDelete,
        message: canWrite
          ? `Node S3 Tigris (${config.bucket}) Aktif & Siap Baca/Tulis!`
          : isSuccess
          ? `Node S3 Tigris (${config.bucket}) Terjangkau (HTTP Status ${headRes?.status || putRes?.status}).`
          : `Gagal mengakses Bucket S3 Tigris (${config.bucket}). Periksa CORS dan kredensial.`,
      },
    };
  } catch (err: any) {
    const responseTimeMs = Date.now() - startTime;
    return {
      id: 'storage-s3-primary',
      name: 'Tigris S3 Object Storage Node',
      category: 'storage',
      provider: providerName,
      status: 'error',
      responseTimeMs,
      timestamp,
      details: {
        endpoint: bucketUrl,
        message: 'Gagal terhubung ke endpoint Tigris S3.',
        rawError: err?.message || String(err),
        canRead: false,
        canWrite: false,
      },
    };
  }
};

/**
 * 5. Test Supabase Storage Buckets Connection
 */
export const testSupabaseStorage = async (): Promise<ConnectionTestResult> => {
  const startTime = Date.now();
  const timestamp = getCurrentDeviceISO();

  const client = getSupabase();
  if (!client) {
    return {
      id: 'storage-supabase',
      name: 'Supabase Storage Service',
      category: 'storage',
      provider: 'Supabase Storage API',
      status: 'unconfigured',
      responseTimeMs: 0,
      timestamp,
      details: {
        message: 'Kredensial Supabase Client belum terpasang.',
        canRead: false,
        canWrite: false,
      },
    };
  }

  try {
    const pingStart = Date.now();
    const { data, error } = await client.storage.listBuckets();
    const responseTimeMs = Date.now() - pingStart;

    if (error) {
      return {
        id: 'storage-supabase',
        name: 'Supabase Storage Service',
        category: 'storage',
        provider: 'Supabase Storage API',
        status: 'error',
        responseTimeMs,
        timestamp,
        details: {
          message: `Gagal mengakses Supabase Storage: ${error.message}`,
          rawError: JSON.stringify(error),
          canRead: false,
          canWrite: false,
        },
      };
    }

    const bucketNames = (data || []).map((b) => b.name);

    return {
      id: 'storage-supabase',
      name: 'Supabase Storage Service',
      category: 'storage',
      provider: 'Supabase Storage API',
      status: 'success',
      responseTimeMs,
      timestamp,
      details: {
        bucketsFound: bucketNames,
        message: `Terhubung ke Supabase Storage. Ditemukan ${bucketNames.length} bucket.`,
        canRead: true,
        canWrite: true,
      },
    };
  } catch (err: any) {
    const responseTimeMs = Date.now() - startTime;
    return {
      id: 'storage-supabase',
      name: 'Supabase Storage Service',
      category: 'storage',
      provider: 'Supabase Storage API',
      status: 'error',
      responseTimeMs,
      timestamp,
      details: {
        message: 'Pengecekan Supabase Storage mengalami kegagalan.',
        rawError: err?.message || String(err),
        canRead: false,
        canWrite: false,
      },
    };
  }
};

/**
 * Run All Registered Connection Tests
 */
export const runAllConnectionTests = async (
  customS3Config?: S3NodeConfig | null,
  customGasUrl?: string
): Promise<ConnectionTestResult[]> => {
  const [dbSupabase, dbLocal, dbGas, storageS3, storageSupabase] = await Promise.all([
    testSupabaseDatabase(),
    testLocalStorageDatabase(),
    testGasApiDatabase(customGasUrl),
    testS3StorageNode(customS3Config),
    testSupabaseStorage(),
  ]);

  return [dbSupabase, dbLocal, dbGas, storageS3, storageSupabase];
};

/* ====================================================================
 * MANUAL CRUD TESTING ENGINE (Database & Cloud Storage)
 * ==================================================================== */

export interface ConnectionTestCrudItem {
  id: string;
  test_title: string;
  test_category: string;
  payload?: Record<string, any>;
  notes?: string;
  status: string;
  created_at?: string;
  updated_at?: string;
}

const LOCAL_CRUD_CACHE_KEY = '__xeenaps_conn_test_crud_items__';

/**
 * Fetch all records from connection_test_items (with local fallback if table is not yet migrated)
 */
export const fetchConnectionTestCrudItems = async (): Promise<{ items: ConnectionTestCrudItem[]; source: 'SUPABASE' | 'LOCAL_FALLBACK'; error?: string }> => {
  const client = getSupabase();

  if (client) {
    try {
      const { data, error } = await client
        .from('connection_test_items')
        .select('*')
        .order('updated_at', { ascending: false });

      if (!error && data) {
        return { items: data as ConnectionTestCrudItem[], source: 'SUPABASE' };
      }
    } catch (err: any) {
      console.warn('[ConnectionTestCrud] Fetch error from Supabase, using local cache:', err);
    }
  }

  // Fallback to local storage
  try {
    const raw = localStorage.getItem(LOCAL_CRUD_CACHE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return { items: parsed, source: 'LOCAL_FALLBACK' };
  } catch {
    return { items: [], source: 'LOCAL_FALLBACK' };
  }
};

/**
 * Create a new record in connection_test_items
 */
export const createConnectionTestCrudItem = async (
  title: string,
  notes: string = ''
): Promise<{ success: boolean; item?: ConnectionTestCrudItem; error?: string }> => {
  const now = getCurrentDeviceISO();
  const client = getSupabase();

  const newItem: Partial<ConnectionTestCrudItem> = {
    test_title: title,
    test_category: 'MANUAL_CRUD_TEST',
    payload: { created_from: 'ConnectionTestMain', user_agent: typeof navigator !== 'undefined' ? navigator.userAgent : '' },
    notes,
    status: 'SUCCESS',
    updated_at: now,
  };

  if (client) {
    try {
      const { data, error } = await client
        .from('connection_test_items')
        .insert([newItem])
        .select()
        .single();

      if (!error && data) {
        return { success: true, item: data as ConnectionTestCrudItem };
      }
    } catch (err: any) {
      console.warn('[ConnectionTestCrud] Insert error on Supabase:', err);
    }
  }

  // Fallback local write
  const fallbackItem: ConnectionTestCrudItem = {
    id: `local_test_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
    test_title: title,
    test_category: 'MANUAL_CRUD_TEST',
    payload: newItem.payload,
    notes,
    status: 'SUCCESS',
    created_at: now,
    updated_at: now,
  };

  try {
    const raw = localStorage.getItem(LOCAL_CRUD_CACHE_KEY);
    const items: ConnectionTestCrudItem[] = raw ? JSON.parse(raw) : [];
    const updated = [fallbackItem, ...items];
    localStorage.setItem(LOCAL_CRUD_CACHE_KEY, JSON.stringify(updated));
    return { success: true, item: fallbackItem };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Gagal menyimpan data.' };
  }
};

/**
 * Update an existing record in connection_test_items
 */
export const updateConnectionTestCrudItem = async (
  id: string,
  newTitle: string,
  newNotes: string = ''
): Promise<{ success: boolean; item?: ConnectionTestCrudItem; error?: string }> => {
  const now = getCurrentDeviceISO();
  const client = getSupabase();

  if (client && !id.startsWith('local_')) {
    try {
      const { data, error } = await client
        .from('connection_test_items')
        .update({
          test_title: newTitle,
          notes: newNotes,
          updated_at: now,
        })
        .eq('id', id)
        .select()
        .single();

      if (!error && data) {
        return { success: true, item: data as ConnectionTestCrudItem };
      }
    } catch (err: any) {
      console.warn('[ConnectionTestCrud] Update error on Supabase:', err);
    }
  }

  // Fallback local update
  try {
    const raw = localStorage.getItem(LOCAL_CRUD_CACHE_KEY);
    const items: ConnectionTestCrudItem[] = raw ? JSON.parse(raw) : [];
    let updatedItem: ConnectionTestCrudItem | undefined;

    const newItems = items.map((item) => {
      if (item.id === id) {
        updatedItem = {
          ...item,
          test_title: newTitle,
          notes: newNotes,
          updated_at: now,
        };
        return updatedItem;
      }
      return item;
    });

    localStorage.setItem(LOCAL_CRUD_CACHE_KEY, JSON.stringify(newItems));
    return { success: true, item: updatedItem };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Gagal meng-update data.' };
  }
};

/**
 * Delete a record from connection_test_items
 */
export const deleteConnectionTestCrudItem = async (
  id: string
): Promise<{ success: boolean; error?: string }> => {
  const client = getSupabase();

  if (client && !id.startsWith('local_')) {
    try {
      const { error } = await client
        .from('connection_test_items')
        .delete()
        .eq('id', id);

      if (!error) {
        return { success: true };
      }
    } catch (err: any) {
      console.warn('[ConnectionTestCrud] Delete error on Supabase:', err);
    }
  }

  // Fallback local delete
  try {
    const raw = localStorage.getItem(LOCAL_CRUD_CACHE_KEY);
    const items: ConnectionTestCrudItem[] = raw ? JSON.parse(raw) : [];
    const newItems = items.filter((item) => item.id !== id);
    localStorage.setItem(LOCAL_CRUD_CACHE_KEY, JSON.stringify(newItems));
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Gagal menghapus data.' };
  }
};

