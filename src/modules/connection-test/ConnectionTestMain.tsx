import React, { useState, useEffect, useCallback } from 'react';
import { 
  Database, 
  HardDrive, 
  RefreshCw, 
  CheckCircle2, 
  XCircle, 
  AlertCircle, 
  Play, 
  Sliders, 
  Copy, 
  Check, 
  Activity, 
  Server, 
  Wifi, 
  ChevronDown, 
  ChevronUp,
  Plus,
  Trash2,
  Edit3,
  UploadCloud,
  FileText,
  ExternalLink,
  Info,
  ShieldCheck,
  Layers,
  Sparkles,
  Eye,
  Save
} from 'lucide-react';
import { UI_TOKENS } from '@ui/styles/tokens';
import { 
  runAllConnectionTests, 
  testSupabaseDatabase, 
  testLocalStorageDatabase, 
  testGasApiDatabase, 
  testS3StorageNode, 
  testSupabaseStorage, 
  fetchConnectionTestCrudItems,
  createConnectionTestCrudItem,
  updateConnectionTestCrudItem,
  deleteConnectionTestCrudItem,
  ConnectionTestCrudItem,
  ConnectionTestResult
} from '@logic/services/connectionTestService';
import { 
  uploadFileToS3Node, 
  deleteFileFromS3Node, 
  getS3FileUrl, 
  getActiveS3Config, 
  S3NodeConfig,
  StorageUploadResult,
  readTextFileFromS3,
  updateTextFileInS3
} from '@logic/services/s3StorageService';
import Swal from 'sweetalert2';
import { XEENAPS_SWAL_CONFIG } from '@logic/utils/swalUtils';
import { 
  executePingHeartbeat, 
  getLatestPingStatus 
} from '@logic/services/PingMonitoringService';
import { PingMonitoringItem } from '@logic/types';

export const ConnectionTestMain: React.FC = () => {
  const [activeTab, setActiveTab] = useState<'all' | 'database' | 'storage'>('all');
  const [results, setResults] = useState<ConnectionTestResult[]>([]);
  const [isTestingAll, setIsTestingAll] = useState<boolean>(false);
  const [testingTargetId, setTestingTargetId] = useState<string | null>(null);
  const [copiedReport, setCopiedReport] = useState<boolean>(false);

  // Custom live sandbox testing state
  const [showSandbox, setShowSandbox] = useState<boolean>(false);
  const [sandboxType, setSandboxType] = useState<'s3' | 'gas'>('s3');
  
  // Custom S3 credentials
  const [customS3, setCustomS3] = useState<S3NodeConfig>({
    endpoint: '',
    bucket: '',
    region: 'us-east-1',
    accessKeyId: '',
    secretAccessKey: ''
  });
  const [customGasUrl, setCustomGasUrl] = useState<string>('');
  const [sandboxResult, setSandboxResult] = useState<ConnectionTestResult | null>(null);
  const [isSandboxTesting, setIsSandboxTesting] = useState<boolean>(false);

  // Expandable details per card
  const [expandedCardIds, setExpandedCardIds] = useState<Record<string, boolean>>({});

  /* ====================================================================
   * DATABASE KEEP-ALIVE & PING MONITORING STATE (ping_monitoring)
   * ==================================================================== */
  const [pingData, setPingData] = useState<PingMonitoringItem | null>(null);
  const [isPingLoading, setIsPingLoading] = useState<boolean>(false);
  const [isSendingPing, setIsSendingPing] = useState<boolean>(false);
  const [showCronGuide, setShowCronGuide] = useState<boolean>(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  /* ====================================================================
   * DATABASE MANUAL CRUD TEST STATE
   * ==================================================================== */
  const [dbItems, setDbItems] = useState<ConnectionTestCrudItem[]>([]);
  const [dbSource, setDbSource] = useState<'SUPABASE' | 'LOCAL_FALLBACK'>('LOCAL_FALLBACK');
  const [isDbLoading, setIsDbLoading] = useState<boolean>(false);
  const [newTitle, setNewTitle] = useState<string>('');
  const [newNotes, setNewNotes] = useState<string>('');
  const [editingItem, setEditingItem] = useState<ConnectionTestCrudItem | null>(null);
  const [editTitle, setEditTitle] = useState<string>('');
  const [editNotes, setEditNotes] = useState<string>('');
  const [dbActionLatency, setDbActionLatency] = useState<number | null>(null);

  /* ====================================================================
   * CLOUD STORAGE (TIGRIS S3 DIRECT) MANUAL CRUD TEST STATE
   * ==================================================================== */
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [storageResult, setStorageResult] = useState<StorageUploadResult | null>(null);
  const [isUploading, setIsUploading] = useState<boolean>(false);
  const [uploadProgress, setUploadProgress] = useState<number>(0);
  const [storageLatency, setStorageLatency] = useState<number | null>(null);
  const [isDeletingFile, setIsDeletingFile] = useState<boolean>(false);

  // Extended Storage CRUD state
  const [storageFileContent, setStorageFileContent] = useState<string | null>(null);
  const [isReadingContent, setIsReadingContent] = useState<boolean>(false);
  const [isEditingContent, setIsEditingContent] = useState<boolean>(false);
  const [editedContentText, setEditedContentText] = useState<string>('');
  const [isUpdatingContent, setIsUpdatingContent] = useState<boolean>(false);
  const [crudStage, setCrudStage] = useState<{
    created: boolean;
    read: boolean;
    updated: boolean;
    deleted: boolean;
  }>({
    created: false,
    read: false,
    updated: false,
    deleted: false,
  });

  const activeS3Config = getActiveS3Config();

  const loadPingData = useCallback(async () => {
    setIsPingLoading(true);
    try {
      const data = await getLatestPingStatus();
      setPingData(data);
    } catch (e) {
      console.warn('Failed to load ping status:', e);
    } finally {
      setIsPingLoading(false);
    }
  }, []);

  const loadDbCrudItems = useCallback(async () => {
    setIsDbLoading(true);
    const start = Date.now();
    try {
      const res = await fetchConnectionTestCrudItems();
      setDbItems(res.items);
      setDbSource(res.source);
    } finally {
      setDbActionLatency(Date.now() - start);
      setIsDbLoading(false);
    }
  }, []);

  const executeAllTests = useCallback(async () => {
    setIsTestingAll(true);
    try {
      const res = await runAllConnectionTests();
      setResults(res);
      await Promise.all([loadDbCrudItems(), loadPingData()]);
    } catch (e) {
      console.error('Failed to run connection tests:', e);
    } finally {
      setIsTestingAll(false);
    }
  }, [loadDbCrudItems, loadPingData]);

  useEffect(() => {
    executeAllTests();
  }, [executeAllTests]);

  const handleManualHeartbeat = async () => {
    setIsSendingPing(true);
    try {
      const res = await executePingHeartbeat('MANUAL_TEST_UI', { trigger: 'ConnectionTestMain' });
      await loadPingData();
      if (res.success) {
        Swal.fire({
          ...XEENAPS_SWAL_CONFIG,
          title: 'Heartbeat Sent!',
          text: `Ping recorded successfully in ping_monitoring (${res.responseTimeMs} ms).`,
          icon: 'success',
          timer: 1800,
          showConfirmButton: false,
        });
      } else {
        Swal.fire({
          ...XEENAPS_SWAL_CONFIG,
          title: 'Failed to Send Ping',
          text: res.error?.message || 'Ensure the ping_monitoring table has been created in the Supabase SQL Editor.',
          icon: 'error',
        });
      }
    } finally {
      setIsSendingPing(false);
    }
  };

  const handleCopyText = (text: string, key: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const supabaseUrl = (import.meta as any).env?.VITE_SUPABASE_URL || '';
  const supabaseAnonKey = (import.meta as any).env?.VITE_SUPABASE_ANON_KEY || '';
  const cronEndpoint = supabaseUrl ? `${supabaseUrl.replace(/\/$/, '')}/rest/v1/ping_monitoring?on_conflict=id` : '';
  const cronSamplePayload = JSON.stringify(
    {
      id: 'ping-singleton-01',
      service_name: 'Supabase PostgreSQL Keep-Alive',
      ping_source: 'CRON_JOB_ORG_02AM',
      status: 'ACTIVE',
    },
    null,
    2
  );

  /* ====================================================================
   * HANDLERS: DATABASE CRUD
   * ==================================================================== */
  const handleCreateDbItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) {
      Swal.fire({
        ...XEENAPS_SWAL_CONFIG,
        title: 'Title Required',
        text: 'Please enter a title for the test record.',
        icon: 'warning'
      });
      return;
    }

    setIsDbLoading(true);
    const start = Date.now();
    try {
      const res = await createConnectionTestCrudItem(newTitle.trim(), newNotes.trim());
      setDbActionLatency(Date.now() - start);

      if (res.success) {
        setNewTitle('');
        setNewNotes('');
        await loadDbCrudItems();
        Swal.fire({
          ...XEENAPS_SWAL_CONFIG,
          title: 'Created Successfully (CREATE)',
          text: `New record added (${Date.now() - start} ms).`,
          icon: 'success',
          timer: 1500,
          showConfirmButton: false
        });
      } else {
        Swal.fire({
          ...XEENAPS_SWAL_CONFIG,
          title: 'Failed to Create Record',
          text: res.error || 'An error occurred during the INSERT operation.',
          icon: 'error'
        });
      }
    } finally {
      setIsDbLoading(false);
    }
  };

  const handleUpdateDbItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingItem || !editTitle.trim()) return;

    setIsDbLoading(true);
    const start = Date.now();
    try {
      const res = await updateConnectionTestCrudItem(editingItem.id, editTitle.trim(), editNotes.trim());
      setDbActionLatency(Date.now() - start);

      if (res.success) {
        setEditingItem(null);
        await loadDbCrudItems();
        Swal.fire({
          ...XEENAPS_SWAL_CONFIG,
          title: 'Updated Successfully (UPDATE)',
          text: `Record updated (${Date.now() - start} ms).`,
          icon: 'success',
          timer: 1500,
          showConfirmButton: false
        });
      } else {
        Swal.fire({
          ...XEENAPS_SWAL_CONFIG,
          title: 'Update Failed',
          text: res.error || 'An error occurred during the UPDATE operation.',
          icon: 'error'
        });
      }
    } finally {
      setIsDbLoading(false);
    }
  };

  const handleDeleteDbItem = async (id: string, title: string) => {
    Swal.fire({
      ...XEENAPS_SWAL_CONFIG,
      title: 'Delete Database Record?',
      text: `Are you sure you want to delete record "${title}"?`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Yes, Delete (DELETE)',
      cancelButtonText: 'Cancel'
    }).then(async (result) => {
      if (result.isConfirmed) {
        setIsDbLoading(true);
        const start = Date.now();
        try {
          const res = await deleteConnectionTestCrudItem(id);
          setDbActionLatency(Date.now() - start);

          if (res.success) {
            await loadDbCrudItems();
            Swal.fire({
              ...XEENAPS_SWAL_CONFIG,
              title: 'Deleted Successfully (DELETE)',
              text: `Record deleted (${Date.now() - start} ms).`,
              icon: 'success',
              timer: 1500,
              showConfirmButton: false
            });
          }
        } finally {
          setIsDbLoading(false);
        }
      }
    });
  };

  /* ====================================================================
   * HANDLERS: CLOUD STORAGE (TIGRIS S3 DIRECT) CRUD
   * ==================================================================== */
  const handleGenerateSampleFile = () => {
    const content = `XEENAPS S3 TIGRIS DIRECT STORAGE MANUAL TEST
===================================================
Generated At: ${new Date().toISOString()}
Target Node: Tigris S3 Direct Storage Node
Status: MANUAL_CRUD_VERIFICATION_OK`;

    const blob = new Blob([content], { type: 'text/plain' });
    const file = new File([blob], `xeenaps_tigris_test_${Date.now()}.txt`, { type: 'text/plain' });
    setSelectedFile(file);
  };

  const handleUploadToStorage = async () => {
    if (!selectedFile) {
      Swal.fire({
        ...XEENAPS_SWAL_CONFIG,
        title: 'Select or Generate a File First',
        text: 'Choose a file from your device or click "Generate 1KB Sample File".',
        icon: 'warning'
      });
      return;
    }

    setIsUploading(true);
    setUploadProgress(10);
    const start = Date.now();

    try {
      const res = await uploadFileToS3Node(selectedFile, null, (pct) => setUploadProgress(pct));
      const latency = Date.now() - start;
      setStorageLatency(latency);
      setStorageResult(res);

      if (res.status === 'success' || res.status === 'fallback') {
        setCrudStage({
          created: true,
          read: false,
          updated: false,
          deleted: false,
        });
        setStorageFileContent(null);
        setIsEditingContent(false);
        Swal.fire({
          ...XEENAPS_SWAL_CONFIG,
          title: res.status === 'success' ? 'S3 Upload Succeeded (CREATE)' : 'Local Fallback Upload Mode',
          text: `File uploaded to Storage Node in ${latency} ms.`,
          icon: 'success',
          timer: 1800,
          showConfirmButton: false
        });
      }
    } catch (err: any) {
      Swal.fire({
        ...XEENAPS_SWAL_CONFIG,
        title: 'Upload Failed',
        text: err?.message || 'Failed to upload file to Tigris S3 Node.',
        icon: 'error'
      });
    } finally {
      setIsUploading(false);
    }
  };

  const handleReadStorageContent = async () => {
    if (!storageResult || !storageResult.fileId) return;
    setIsReadingContent(true);
    try {
      const res = await readTextFileFromS3(storageResult.fileId, {
        nodeId: storageResult.nodeId,
        nodeUrl: storageResult.storageNodeUrl,
      });
      if (res.success && res.content !== undefined) {
        setStorageFileContent(res.content);
        setEditedContentText(res.content);
        setStorageLatency(res.latencyMs);
        setCrudStage(prev => ({ ...prev, read: true }));
        Swal.fire({
          ...XEENAPS_SWAL_CONFIG,
          title: 'Content Read Successfully (READ)',
          text: `Object fetched from Tigris S3 (${res.latencyMs} ms).`,
          icon: 'success',
          timer: 1500,
          showConfirmButton: false,
        });
      } else {
        Swal.fire({
          ...XEENAPS_SWAL_CONFIG,
          title: 'Failed to Read File Content',
          text: res.error || 'An error occurred while fetching the file from S3.',
          icon: 'error',
        });
      }
    } finally {
      setIsReadingContent(false);
    }
  };

  const handleUpdateStorageContent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!storageResult || !storageResult.fileId) return;
    setIsUpdatingContent(true);
    try {
      const res = await updateTextFileInS3(
        storageResult.fileId,
        editedContentText,
        {
          nodeId: storageResult.nodeId,
          nodeUrl: storageResult.storageNodeUrl,
        },
        storageResult.sizeBytes
      );
      if (res.success) {
        setStorageFileContent(editedContentText);
        setStorageLatency(res.latencyMs);
        setCrudStage(prev => ({ ...prev, updated: true }));
        setIsEditingContent(false);
        setStorageResult(prev => prev ? {
          ...prev,
          publicOrPresignedUrl: res.url || prev.publicOrPresignedUrl,
          sizeBytes: res.sizeBytes ?? prev.sizeBytes,
          nodeId: res.nodeId || prev.nodeId,
        } : null);
        Swal.fire({
          ...XEENAPS_SWAL_CONFIG,
          title: 'Content Updated Successfully (UPDATE)',
          text: `Object overwritten in Tigris S3 (${res.latencyMs} ms).`,
          icon: 'success',
          timer: 1800,
          showConfirmButton: false,
        });
      } else {
        Swal.fire({
          ...XEENAPS_SWAL_CONFIG,
          title: 'Failed to Update S3 File',
          text: res.error || 'An error occurred while overwriting the S3 object.',
          icon: 'error',
        });
      }
    } finally {
      setIsUpdatingContent(false);
    }
  };

  const handleDeleteStorageFile = async () => {
    if (!storageResult || !storageResult.fileId) return;

    Swal.fire({
      ...XEENAPS_SWAL_CONFIG,
      title: 'Delete File from Cloud Storage?',
      text: `File "${storageResult.fileId}" will be permanently deleted from the S3 Node.`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Yes, Delete Permanently (DELETE)',
      cancelButtonText: 'Cancel'
    }).then(async (result) => {
      if (result.isConfirmed) {
        setIsDeletingFile(true);
        const start = Date.now();
        try {
          const success = await deleteFileFromS3Node(
            storageResult.fileId,
            undefined,
            storageResult.sizeBytes,
            storageResult.nodeId
          );
          const latency = Date.now() - start;
          setStorageLatency(latency);

          if (success) {
            setStorageResult(null);
            setSelectedFile(null);
            setStorageFileContent(null);
            setIsEditingContent(false);
            setCrudStage(prev => ({ ...prev, deleted: true }));
            Swal.fire({
              ...XEENAPS_SWAL_CONFIG,
              title: 'File Deleted (DELETE)',
              text: `File deleted from S3 Cloud Storage (${latency} ms).`,
              icon: 'success',
              timer: 1500,
              showConfirmButton: false
            });
          }
        } finally {
          setIsDeletingFile(false);
        }
      }
    });
  };

  const handleTestSingle = async (id: string) => {
    setTestingTargetId(id);
    try {
      let singleRes: ConnectionTestResult;
      if (id === 'db-supabase') {
        singleRes = await testSupabaseDatabase();
      } else if (id === 'db-local') {
        singleRes = await testLocalStorageDatabase();
      } else if (id === 'db-gas') {
        singleRes = await testGasApiDatabase();
      } else if (id === 'storage-s3-primary') {
        singleRes = await testS3StorageNode();
      } else if (id === 'storage-supabase') {
        singleRes = await testSupabaseStorage();
      } else {
        return;
      }

      setResults(prev => prev.map(item => item.id === id ? singleRes : item));
    } finally {
      setTestingTargetId(null);
    }
  };

  const handleRunSandboxTest = async () => {
    setIsSandboxTesting(true);
    setSandboxResult(null);

    try {
      if (sandboxType === 's3') {
        if (!customS3.endpoint || !customS3.bucket) {
          Swal.fire({
            ...XEENAPS_SWAL_CONFIG,
            title: 'Incomplete Form',
            text: 'Please enter the Endpoint and Bucket Name for custom S3 testing.',
            icon: 'warning'
          });
          setIsSandboxTesting(false);
          return;
        }
        const res = await testS3StorageNode(customS3);
        setSandboxResult(res);
      } else {
        if (!customGasUrl) {
          Swal.fire({
            ...XEENAPS_SWAL_CONFIG,
            title: 'URL Required',
            text: 'Please enter the Google Apps Script Web App URL.',
            icon: 'warning'
          });
          setIsSandboxTesting(false);
          return;
        }
        const res = await testGasApiDatabase(customGasUrl);
        setSandboxResult(res);
      }
    } finally {
      setIsSandboxTesting(false);
    }
  };

  const toggleCardExpand = (id: string) => {
    setExpandedCardIds(prev => ({ ...prev, [id]: !prev[id] }));
  };

  const handleCopyReport = () => {
    if (results.length === 0) return;

    const lines = [
      `=== XEENAPS CONNECTION DIAGNOSTIC REPORT ===`,
      `Waktu Pengujian: ${new Date().toLocaleString('id-ID')}`,
      ``,
      ...results.map(r => {
        return `[${r.category.toUpperCase()}] ${r.name} (${r.provider})
Status: ${r.status.toUpperCase()} | Respons: ${r.responseTimeMs} ms
Pesan: ${r.details.message}
Read: ${r.details.canRead ? 'OK' : 'FAIL'} | Write: ${r.details.canWrite ? 'OK' : 'FAIL'}
--------------------------------------------------`;
      })
    ];

    navigator.clipboard.writeText(lines.join('\n'));
    setCopiedReport(true);
    setTimeout(() => setCopiedReport(false), 2000);
  };

  const filteredResults = results.filter(item => {
    if (activeTab === 'all') return true;
    return item.category === activeTab;
  });

  const totalCount = results.length;
  const successCount = results.filter(r => r.status === 'success').length;
  const errorCount = results.filter(r => r.status === 'error').length;
  const avgLatency = Math.round(
    results.filter(r => r.status === 'success').reduce((acc, curr) => acc + curr.responseTimeMs, 0) /
      (successCount || 1)
  );

  return (
    <div className="space-y-6 pb-12">
      {/* Page Header */}
      <div className="bg-white rounded-3xl border border-slate-100 shadow-sm p-5 md:p-7 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="p-2.5 rounded-2xl bg-sky-50 text-primary border border-sky-100">
              <Activity className="w-6 h-6" />
            </div>
            <div>
              <h1 className={UI_TOKENS.typography.h1}>Connection Test & Manual CRUD Engine</h1>
              <p className={UI_TOKENS.typography.body}>
                Uji koneksi otomatis dan lakukan verifikasi CRUD manual (Create, Read, Update, Delete) secara langsung ke Database Supabase PostgreSQL dan Cloud Storage Tigris S3.
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleCopyReport}
            className={UI_TOKENS.button.outline}
            disabled={results.length === 0}
            title="Salin hasil diagnosa ke clipboard"
          >
            {copiedReport ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4 text-slate-500" />}
            <span>{copiedReport ? 'Tersalin' : 'Salin Laporan'}</span>
          </button>

          <button
            type="button"
            onClick={executeAllTests}
            disabled={isTestingAll}
            className={UI_TOKENS.button.primary}
          >
            <RefreshCw className={`w-4 h-4 ${isTestingAll ? 'animate-spin' : ''}`} />
            <span>{isTestingAll ? 'Menguji...' : 'Uji Semua Koneksi'}</span>
          </button>
        </div>
      </div>

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5 md:gap-4">
        <div className={UI_TOKENS.card.base}>
          <div className="flex items-center justify-between">
            <span className={UI_TOKENS.typography.subtitle}>Total Services</span>
            <Server className="w-4 h-4 text-slate-400" />
          </div>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span className="text-2xl lg:text-3xl font-black text-primary">{totalCount}</span>
            <span className="text-xs text-slate-400 font-medium">Layanan</span>
          </div>
        </div>

        <div className={UI_TOKENS.card.base}>
          <div className="flex items-center justify-between">
            <span className={UI_TOKENS.typography.subtitle}>Aktif / Terhubung</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span className="text-2xl lg:text-3xl font-black text-emerald-600">{successCount}</span>
            <span className="text-xs text-emerald-700 font-medium">Normal</span>
          </div>
        </div>

        <div className={UI_TOKENS.card.base}>
          <div className="flex items-center justify-between">
            <span className={UI_TOKENS.typography.subtitle}>Gagal / Error</span>
            <XCircle className="w-4 h-4 text-rose-500" />
          </div>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span className="text-2xl lg:text-3xl font-black text-rose-600">{errorCount}</span>
            <span className="text-xs text-rose-700 font-medium">Terputus</span>
          </div>
        </div>

        <div className={UI_TOKENS.card.base}>
          <div className="flex items-center justify-between">
            <span className={UI_TOKENS.typography.subtitle}>Rata-Rata Latensi</span>
            <Wifi className="w-4 h-4 text-sky-500" />
          </div>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span className="text-2xl lg:text-3xl font-black text-sky-700">{avgLatency}</span>
            <span className="text-xs text-sky-800 font-medium">ms</span>
          </div>
        </div>
      </div>

      {/* ====================================================================
       * SECTION: DATABASE KEEP-ALIVE & PING MONITORING (Anti Auto-Pause)
       * ==================================================================== */}
      <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-5 md:p-7 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-2xl bg-emerald-50 text-emerald-700 border border-emerald-100">
              <Activity className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className={UI_TOKENS.typography.h2}>Database Keep-Alive & Ping Monitoring</h2>
                <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                  Anti Auto-Pause
                </span>
              </div>
              <p className={UI_TOKENS.typography.body}>
                Mekanisme single-row keep-alive (<code className="px-1.5 py-0.5 bg-slate-100 rounded text-xs font-mono text-primary">ping_monitoring</code>) untuk mencegah hibernasi Supabase Free Tier secara permanen.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleManualHeartbeat}
              disabled={isSendingPing}
              className={UI_TOKENS.button.primary}
            >
              <Play className={`w-3.5 h-3.5 ${isSendingPing ? 'animate-spin' : ''}`} />
              <span>{isSendingPing ? 'Mengirim Ping...' : 'Kirim Heartbeat Ping'}</span>
            </button>
            <button
              type="button"
              onClick={loadPingData}
              disabled={isPingLoading}
              className={UI_TOKENS.button.ghost}
              title="Refresh Status Ping"
            >
              <RefreshCw className={`w-4 h-4 ${isPingLoading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Status Indicators Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="bg-slate-50/80 p-3.5 rounded-2xl border border-slate-100">
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">Status Database</span>
            <div className="mt-1 flex items-center gap-2">
              <span className={`w-2.5 h-2.5 rounded-full ${pingData ? 'bg-emerald-500 animate-pulse' : 'bg-amber-400'}`} />
              <span className="text-sm font-black text-slate-800">
                {pingData?.status || (isPingLoading ? 'Memeriksa...' : 'Belum Ada Record')}
              </span>
            </div>
          </div>

          <div className="bg-slate-50/80 p-3.5 rounded-2xl border border-slate-100">
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">Sumber Ping Terakhir</span>
            <span className="text-sm font-black text-primary truncate block mt-1">
              {pingData?.ping_source || '-'}
            </span>
          </div>

          <div className="bg-slate-50/80 p-3.5 rounded-2xl border border-slate-100">
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">Waktu Terakhir Ping</span>
            <span className="text-xs font-bold text-slate-700 block mt-1">
              {pingData?.last_ping_at 
                ? new Date(pingData.last_ping_at).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'medium' }) 
                : '-'}
            </span>
            {pingData?.last_ping_timezone && (
              <span className="text-[10px] text-slate-400 font-medium block mt-0.5">
                Zona: {pingData.last_ping_timezone}
              </span>
            )}
          </div>

          <div className="bg-slate-50/80 p-3.5 rounded-2xl border border-slate-100">
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">Latensi Eksekusi</span>
            <span className="text-sm font-black text-emerald-600 block mt-1">
              {pingData?.response_time_ms !== undefined ? `${pingData.response_time_ms} ms` : '-'}
            </span>
          </div>
        </div>

        {/* Cron-Job.org External Setup Guide Drawer Toggle */}
        <div className="pt-2 border-t border-slate-100 flex flex-col gap-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <span className="text-xs text-slate-500 font-medium">
              Ingin database tetap aktif 24/7 otomatis tanpa buka web? Pasang penjadwal gratis di <strong>Cron-Job.org</strong> (Solusi 2).
            </span>
            <button
              type="button"
              onClick={() => setShowCronGuide(!showCronGuide)}
              className={UI_TOKENS.button.outline}
            >
              <span>{showCronGuide ? 'Tutup Panduan Cron-Job.org' : 'Lihat Parameter Setup Cron-Job.org'}</span>
              {showCronGuide ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>
          </div>

          {showCronGuide && (
            <div className="bg-slate-50/90 rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-4 text-xs">
              <div className="flex items-center gap-2 text-slate-800 font-bold">
                <Info className="w-4 h-4 text-primary shrink-0" />
                <span>Langkah Pengaturan di Cron-Job.org (100% Gratis & Bebas Auto-Pause):</span>
              </div>

              <div className="space-y-3">
                <div className="bg-white p-3 rounded-xl border border-slate-200 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-700">1. URL Target (Method: POST)</span>
                    <button
                      type="button"
                      onClick={() => handleCopyText(cronEndpoint, 'url')}
                      className="text-primary hover:text-primary-dark font-bold flex items-center gap-1"
                    >
                      {copiedKey === 'url' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedKey === 'url' ? 'Tersalin' : 'Salin URL'}</span>
                    </button>
                  </div>
                  <code className="font-mono text-[11px] text-slate-800 break-all block bg-slate-50 p-2 rounded">
                    {cronEndpoint || 'VITE_SUPABASE_URL belum terpasang di .env'}
                  </code>
                </div>

                <div className="bg-white p-3 rounded-xl border border-slate-200 space-y-1.5">
                  <span className="font-bold text-slate-700 block">2. HTTP Headers Wajib (Tab Headers di Cron-Job.org)</span>
                  <div className="space-y-1 font-mono text-[11px]">
                    <div className="flex items-center justify-between bg-slate-50 p-1.5 rounded">
                      <span className="text-slate-600">Prefer: resolution=merge-duplicates</span>
                      <button
                        type="button"
                        onClick={() => handleCopyText('resolution=merge-duplicates', 'h_prefer')}
                        className="text-primary hover:underline font-bold"
                      >
                        {copiedKey === 'h_prefer' ? 'Tersalin' : 'Salin'}
                      </button>
                    </div>
                    <div className="flex items-center justify-between bg-slate-50 p-1.5 rounded">
                      <span className="text-slate-600 truncate">apikey: {supabaseAnonKey || '[ANON_KEY]'}</span>
                      <button
                        type="button"
                        onClick={() => handleCopyText(supabaseAnonKey, 'h_api')}
                        className="text-primary hover:underline font-bold"
                      >
                        {copiedKey === 'h_api' ? 'Tersalin' : 'Salin Key'}
                      </button>
                    </div>
                    <div className="flex items-center justify-between bg-slate-50 p-1.5 rounded">
                      <span className="text-slate-600 truncate">Authorization: Bearer {supabaseAnonKey ? `${supabaseAnonKey.slice(0, 15)}...` : '[ANON_KEY]'}</span>
                      <button
                        type="button"
                        onClick={() => handleCopyText(`Bearer ${supabaseAnonKey}`, 'h_auth')}
                        className="text-primary hover:underline font-bold"
                      >
                        {copiedKey === 'h_auth' ? 'Tersalin' : 'Salin Bearer'}
                      </button>
                    </div>
                    <div className="flex items-center justify-between bg-slate-50 p-1.5 rounded">
                      <span className="text-slate-600">Content-Type: application/json</span>
                      <button
                        type="button"
                        onClick={() => handleCopyText('application/json', 'h_ct')}
                        className="text-primary hover:underline font-bold"
                      >
                        {copiedKey === 'h_ct' ? 'Tersalin' : 'Salin'}
                      </button>
                    </div>
                  </div>
                </div>

                <div className="bg-white p-3 rounded-xl border border-slate-200 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-700">3. Request Body (JSON Raw)</span>
                    <button
                      type="button"
                      onClick={() => handleCopyText(cronSamplePayload, 'body')}
                      className="text-primary hover:text-primary-dark font-bold flex items-center gap-1"
                    >
                      {copiedKey === 'body' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedKey === 'body' ? 'Tersalin' : 'Salin JSON Body'}</span>
                    </button>
                  </div>
                  <pre className="font-mono text-[11px] text-slate-800 bg-slate-50 p-2.5 rounded overflow-x-auto">
                    {cronSamplePayload}
                  </pre>
                </div>

                <div className="bg-emerald-50/70 p-3 rounded-xl border border-emerald-100 text-emerald-900 font-medium">
                  <strong>Jadwal Rekomendasi:</strong> Atur waktu eksekusi setiap hari pada pukul <strong>02:00 (Asia/Jakarta)</strong>. Proyek Anda akan tetap aktif selamanya tanpa konsumsi penyimpanan tambahan (~1 KB single-row).
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ====================================================================
       * SECTION 1: DATABASE MANUAL CRUD TEST PANEL (connection_test_items)
       * ==================================================================== */}
      <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-5 md:p-7 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-2xl bg-sky-50 text-primary border border-sky-100">
              <Database className="w-5 h-5" />
            </div>
            <div>
              <h2 className={UI_TOKENS.typography.h2}>Uji Manual CRUD Database</h2>
              <p className={UI_TOKENS.typography.body}>
                Tabel Target: <code className="px-2 py-0.5 bg-slate-100 rounded-md font-mono text-xs text-primary">connection_test_items</code>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 self-start sm:self-auto">
            <span className={`px-3 py-1 rounded-full text-xs font-bold border ${
              dbSource === 'SUPABASE' 
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200' 
                : 'bg-amber-50 text-amber-700 border-amber-200'
            }`}>
              {dbSource === 'SUPABASE' ? 'Supabase PostgreSQL DB Live' : 'Local Storage Fallback Mode'}
            </span>
            <button
              type="button"
              onClick={loadDbCrudItems}
              disabled={isDbLoading}
              className={UI_TOKENS.button.ghost}
              title="Refresh Data dari Database"
            >
              <RefreshCw className={`w-4 h-4 ${isDbLoading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Form Create Record */}
        <form onSubmit={handleCreateDbItem} className="bg-slate-50/70 p-4 lg:p-5 rounded-2xl border border-slate-100 space-y-3">
          <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
            <Plus className="w-4 h-4 text-primary" />
            <span>Tambah Record Baru (Uji INSERT / CREATE)</span>
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Judul Uji (Title)</label>
              <input
                type="text"
                placeholder="Contoh: Tes Koneksi Query Postgres #1"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                className={UI_TOKENS.input.base}
                required
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Catatan Tambahan (Notes)</label>
              <input
                type="text"
                placeholder="Catatan opsional..."
                value={newNotes}
                onChange={(e) => setNewNotes(e.target.value)}
                className={UI_TOKENS.input.base}
              />
            </div>
          </div>
          <div className="flex items-center justify-between pt-1">
            {dbActionLatency !== null && (
              <span className="text-xs text-slate-500 font-medium">
                Respons Terakhir: <strong className="text-primary">{dbActionLatency} ms</strong>
              </span>
            )}
            <button
              type="submit"
              disabled={isDbLoading}
              className={`${UI_TOKENS.button.primary} ml-auto`}
            >
              <Plus className="w-4 h-4" />
              <span>{isDbLoading ? 'Memproses...' : 'Tambah Record (CREATE)'}</span>
            </button>
          </div>
        </form>

        {/* Modal Inline Edit for UPDATE */}
        {editingItem && (
          <form onSubmit={handleUpdateDbItem} className="bg-amber-50/80 p-4 lg:p-5 rounded-2xl border border-amber-200 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold text-amber-900 uppercase tracking-wider flex items-center gap-1.5">
                <Edit3 className="w-4 h-4 text-amber-700" />
                <span>Edit Record ID: {editingItem.id} (Uji UPDATE)</span>
              </h3>
              <button
                type="button"
                onClick={() => setEditingItem(null)}
                className="text-xs text-slate-500 hover:text-slate-800 font-bold"
              >
                Batal
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-amber-900 mb-1">Judul Baru</label>
                <input
                  type="text"
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className={UI_TOKENS.input.base}
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-amber-900 mb-1">Catatan Baru</label>
                <input
                  type="text"
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  className={UI_TOKENS.input.base}
                />
              </div>
            </div>
            <div className="flex justify-end">
              <button type="submit" disabled={isDbLoading} className={UI_TOKENS.button.primary}>
                <Check className="w-4 h-4" />
                <span>Simpan Perubahan (UPDATE)</span>
              </button>
            </div>
          </form>
        )}

        {/* Data Table READ */}
        <div className="overflow-x-auto rounded-2xl border border-slate-100">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-600 font-bold border-b border-slate-100 uppercase tracking-wider">
              <tr>
                <th className="p-3">Judul Test</th>
                <th className="p-3">Kategori</th>
                <th className="p-3">Catatan</th>
                <th className="p-3">Waktu Dibuat / Updated</th>
                <th className="p-3 text-right">Aksi CRUD</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {dbItems.length === 0 ? (
                <tr>
                  <td colSpan={5} className="p-6 text-center text-slate-400 font-medium">
                    Belum ada data di tabel <code className="font-mono text-xs">connection_test_items</code>. Tambahkan record di atas untuk mulai menguji.
                  </td>
                </tr>
              ) : (
                dbItems.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50/50 transition-colors">
                    <td className="p-3 font-bold text-slate-800">{item.test_title}</td>
                    <td className="p-3">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-50 text-primary border border-sky-100">
                        {item.test_category}
                      </span>
                    </td>
                    <td className="p-3 text-slate-600">{item.notes || '-'}</td>
                    <td className="p-3 text-slate-400">
                      {item.updated_at ? new Date(item.updated_at).toLocaleString('id-ID') : '-'}
                    </td>
                    <td className="p-3 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingItem(item);
                            setEditTitle(item.test_title);
                            setEditNotes(item.notes || '');
                          }}
                          className={UI_TOKENS.button.ghost}
                          title="Edit (UPDATE)"
                        >
                          <Edit3 className="w-3.5 h-3.5 text-amber-600" />
                          <span className="hidden sm:inline">Edit</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleDeleteDbItem(item.id, item.test_title)}
                          className={UI_TOKENS.button.ghost}
                          title="Hapus (DELETE)"
                        >
                          <Trash2 className="w-3.5 h-3.5 text-rose-600" />
                          <span className="hidden sm:inline text-rose-600">Hapus</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* ====================================================================
       * SECTION 2: CLOUD STORAGE (TIGRIS S3 DIRECT) MANUAL CRUD TEST PANEL
       * ==================================================================== */}
      <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-5 md:p-7 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-2xl bg-emerald-50 text-emerald-700 border border-emerald-100">
              <HardDrive className="w-5 h-5" />
            </div>
            <div>
              <h2 className={UI_TOKENS.typography.h2}>Uji Manual CRUD Cloud Storage (Tigris S3 Direct)</h2>
              <p className={UI_TOKENS.typography.body}>
                Uji langsung pengunggahan (CREATE), pembacaan (READ), dan penghapusan (DELETE) file pada Node Tigris S3.
              </p>
            </div>
          </div>

          <span className={`px-3 py-1 rounded-full text-xs font-bold border self-start sm:self-auto ${
            activeS3Config 
              ? 'bg-emerald-50 text-emerald-700 border-emerald-200' 
              : 'bg-amber-50 text-amber-700 border-amber-200'
          }`}>
            {activeS3Config ? `S3 Active: ${activeS3Config.bucket}` : 'S3 Mode Fallback Local'}
          </span>
        </div>

        {/* File Picker & Upload Controls */}
        <div className="bg-slate-50/70 p-5 rounded-2xl border border-slate-100 space-y-4">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                <UploadCloud className="w-4 h-4 text-emerald-600" />
                <span>Pilih atau Buat Sampel File (Uji CREATE / UPLOAD)</span>
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Anda dapat memilih file dari lokal atau mengklik tombol generator file cepat.
              </p>
            </div>

            <button
              type="button"
              onClick={handleGenerateSampleFile}
              className={UI_TOKENS.button.outline}
            >
              <FileText className="w-4 h-4 text-emerald-600" />
              <span>Buat Sample File 1KB</span>
            </button>
          </div>

          <div className="flex flex-col md:flex-row items-stretch md:items-center gap-3">
            <input
              type="file"
              onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
              className="file:mr-4 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-bold file:bg-primary file:text-white hover:file:bg-primary-dark text-xs text-slate-600 flex-1 border border-slate-200 rounded-xl p-1 bg-white"
            />

            <button
              type="button"
              onClick={handleUploadToStorage}
              disabled={isUploading || !selectedFile}
              className={UI_TOKENS.button.primary}
            >
              <UploadCloud className={`w-4 h-4 ${isUploading ? 'animate-bounce' : ''}`} />
              <span>{isUploading ? `Mengunggah (${uploadProgress}%)...` : 'Upload ke S3 Node (CREATE)'}</span>
            </button>
          </div>

          {selectedFile && (
            <div className="bg-white p-3 rounded-xl border border-slate-100 flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-700 truncate">File Terpilih: {selectedFile.name}</span>
              <span className="text-slate-400 font-medium">({Math.round(selectedFile.size / 1024)} KB)</span>
            </div>
          )}
        </div>

        {/* Uploaded Storage Item Result Card */}
        {storageResult && (
          <div className="bg-emerald-50/60 border border-emerald-200 rounded-2xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-emerald-200/60 pb-3">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                <span className="font-bold text-sm text-emerald-950">
                  File Berhasil Terunggah di S3 Storage!
                </span>
              </div>
              {storageLatency && (
                <span className="text-xs font-bold px-2.5 py-1 bg-white rounded-lg text-emerald-800 shadow-xs">
                  Latensi Terakhir: {storageLatency} ms
                </span>
              )}
            </div>

            {/* 4-Step CRUD Lifecycle Status Badges */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <div className="bg-white p-2.5 rounded-xl border border-emerald-200 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <div>
                  <span className="text-[10px] text-slate-400 block font-bold uppercase tracking-wider">Langkah 1</span>
                  <span className="text-xs font-bold text-emerald-700">CREATE: OK</span>
                </div>
              </div>

              <div className="bg-white p-2.5 rounded-xl border border-emerald-200 flex items-center gap-2">
                {crudStage.read ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-amber-500 shrink-0" />
                )}
                <div>
                  <span className="text-[10px] text-slate-400 block font-bold uppercase tracking-wider">Langkah 2</span>
                  <span className={`text-xs font-bold ${crudStage.read ? 'text-emerald-700' : 'text-slate-600'}`}>
                    READ: {crudStage.read ? 'OK' : 'Siap Diuji'}
                  </span>
                </div>
              </div>

              <div className="bg-white p-2.5 rounded-xl border border-emerald-200 flex items-center gap-2">
                {crudStage.updated ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-amber-500 shrink-0" />
                )}
                <div>
                  <span className="text-[10px] text-slate-400 block font-bold uppercase tracking-wider">Langkah 3</span>
                  <span className={`text-xs font-bold ${crudStage.updated ? 'text-emerald-700' : 'text-slate-600'}`}>
                    UPDATE: {crudStage.updated ? 'OK' : 'Siap Diuji'}
                  </span>
                </div>
              </div>

              <div className="bg-white p-2.5 rounded-xl border border-emerald-200 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-slate-400 shrink-0" />
                <div>
                  <span className="text-[10px] text-slate-400 block font-bold uppercase tracking-wider">Langkah 4</span>
                  <span className="text-xs font-bold text-slate-600">DELETE: Siap</span>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              <div className="bg-white p-3 rounded-xl border border-emerald-100">
                <span className="text-slate-400 font-medium block">S3 Key / File ID</span>
                <span className="font-mono text-slate-800 font-semibold block mt-0.5 truncate">{storageResult.fileId}</span>
              </div>

              <div className="bg-white p-3 rounded-xl border border-emerald-100">
                <span className="text-slate-400 font-medium block">Provider Engine</span>
                <span className="font-bold text-emerald-700 block mt-0.5">{storageResult.provider}</span>
              </div>

              <div className="bg-white p-3 rounded-xl border border-emerald-100 col-span-1 md:col-span-2">
                <span className="text-slate-400 font-medium block">Presigned / Public Access URL (Uji READ di Tab Baru)</span>
                <a
                  href={storageResult.publicOrPresignedUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-mono text-[11px] text-sky-700 hover:underline flex items-center gap-1 mt-0.5 break-all"
                >
                  <ExternalLink className="w-3.5 h-3.5 shrink-0 text-sky-600" />
                  <span>{storageResult.publicOrPresignedUrl}</span>
                </a>
                <span className="text-[10px] text-slate-400 mt-1 block">
                  *URL dilengkapi otentikasi SigV4 Presigned GET berdurasi 1 jam, dapat diakses langsung tanpa error 403 pada Private Bucket.
                </span>
              </div>
            </div>

            {/* In-App Editor for UPDATE */}
            {isEditingContent && (
              <form onSubmit={handleUpdateStorageContent} className="bg-white p-4 rounded-xl border border-emerald-200 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-emerald-950 flex items-center gap-1.5">
                    <Edit3 className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Edit Konten File S3 (Uji UPDATE)</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setIsEditingContent(false)}
                    className="text-xs text-slate-400 hover:text-slate-600 font-medium"
                  >
                    Batal
                  </button>
                </div>
                <textarea
                  rows={5}
                  value={editedContentText}
                  onChange={(e) => setEditedContentText(e.target.value)}
                  className="w-full text-xs font-mono p-3 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 text-slate-800"
                  placeholder="Ketik isi baru untuk file S3..."
                  required
                />
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="submit"
                    disabled={isUpdatingContent}
                    className={UI_TOKENS.button.primary}
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{isUpdatingContent ? 'Menyimpan...' : 'Simpan Perubahan ke S3 (UPDATE)'}</span>
                  </button>
                </div>
              </form>
            )}

            {/* In-App Content Viewer for READ */}
            {storageFileContent !== null && !isEditingContent && (
              <div className="bg-white p-4 rounded-xl border border-emerald-200 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-emerald-950 flex items-center gap-1.5">
                    <Eye className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Isi Konten File dari Tigris S3 (Hasil READ Langsung):</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setStorageFileContent(null)}
                    className="text-xs text-slate-400 hover:text-slate-600"
                  >
                    Tutup Preview
                  </button>
                </div>
                <pre className="font-mono text-xs text-slate-800 bg-slate-50 p-3 rounded-lg border border-slate-100 whitespace-pre-wrap max-h-48 overflow-y-auto">
                  {storageFileContent}
                </pre>
              </div>
            )}

            {/* Storage CRUD Actions Toolbar */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 pt-2 border-t border-emerald-200/50">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleReadStorageContent}
                  disabled={isReadingContent}
                  className={UI_TOKENS.button.outline}
                  title="Baca isi teks file langsung dari S3 (READ)"
                >
                  <Eye className={`w-3.5 h-3.5 text-emerald-600 ${isReadingContent ? 'animate-spin' : ''}`} />
                  <span>{isReadingContent ? 'Membaca S3...' : 'Baca Konten File (READ)'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (storageFileContent === null) {
                      handleReadStorageContent().then(() => setIsEditingContent(true));
                    } else {
                      setIsEditingContent(!isEditingContent);
                    }
                  }}
                  className={UI_TOKENS.button.outline}
                  title="Edit dan timpa isi file di S3 (UPDATE)"
                >
                  <Edit3 className="w-3.5 h-3.5 text-amber-600" />
                  <span>Edit Konten (UPDATE)</span>
                </button>
              </div>

              <button
                type="button"
                onClick={handleDeleteStorageFile}
                disabled={isDeletingFile}
                className={UI_TOKENS.button.danger}
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{isDeletingFile ? 'Menghapus...' : 'Hapus File ini (DELETE)'}</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Category Tabs & Selector Header */}
      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-2 flex flex-col sm:flex-row items-center justify-between gap-3">
        {/* Tab Filters */}
        <div className="flex items-center gap-1.5 w-full sm:w-auto overflow-x-auto p-1">
          <button
            type="button"
            onClick={() => setActiveTab('all')}
            className={`px-4 py-2 rounded-xl font-bold text-xs transition-all ${
              activeTab === 'all'
                ? 'bg-primary text-white shadow-sm'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            Semua Service ({results.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('database')}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl font-bold text-xs transition-all ${
              activeTab === 'database'
                ? 'bg-primary text-white shadow-sm'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Database className="w-3.5 h-3.5" />
            <span>Database ({results.filter(r => r.category === 'database').length})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('storage')}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl font-bold text-xs transition-all ${
              activeTab === 'storage'
                ? 'bg-primary text-white shadow-sm'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <HardDrive className="w-3.5 h-3.5" />
            <span>Storage ({results.filter(r => r.category === 'storage').length})</span>
          </button>
        </div>

        {/* Live Custom Sandbox Toggle Button */}
        <button
          type="button"
          onClick={() => setShowSandbox(!showSandbox)}
          className={UI_TOKENS.button.ghost}
        >
          <Sliders className="w-4 h-4 text-primary" />
          <span>{showSandbox ? 'Sembunyikan Sandbox Kustom' : 'Uji Credential Kustom (Sandbox)'}</span>
        </button>
      </div>

      {/* Custom Live Credential Tester Sandbox Drawer */}
      {showSandbox && (
        <div className="bg-slate-50/80 rounded-3xl border border-slate-200 p-5 md:p-6 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-200 pb-3">
            <div className="flex items-center gap-2">
              <Sliders className="w-5 h-5 text-primary" />
              <h3 className={UI_TOKENS.typography.h3}>Live Credential Tester (Sandbox)</h3>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setSandboxType('s3')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                  sandboxType === 's3' ? 'bg-primary text-white' : 'bg-white text-slate-600 border border-slate-200'
                }`}
              >
                Custom S3 Storage
              </button>
              <button
                type="button"
                onClick={() => setSandboxType('gas')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                  sandboxType === 'gas' ? 'bg-primary text-white' : 'bg-white text-slate-600 border border-slate-200'
                }`}
              >
                Custom GAS API
              </button>
            </div>
          </div>

          {sandboxType === 's3' ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">S3 Endpoint URL</label>
                <input
                  type="text"
                  placeholder="https://fly.storage.tigris.dev atau https://t3.storage.dev"
                  value={customS3.endpoint}
                  onChange={(e) => setCustomS3({ ...customS3, endpoint: e.target.value })}
                  className={UI_TOKENS.input.base}
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Bucket Name</label>
                <input
                  type="text"
                  placeholder="my-xeenaps-bucket"
                  value={customS3.bucket}
                  onChange={(e) => setCustomS3({ ...customS3, bucket: e.target.value })}
                  className={UI_TOKENS.input.base}
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Region</label>
                <input
                  type="text"
                  placeholder="auto"
                  value={customS3.region}
                  onChange={(e) => setCustomS3({ ...customS3, region: e.target.value })}
                  className={UI_TOKENS.input.base}
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Access Key ID</label>
                <input
                  type="text"
                  placeholder="tid_..."
                  value={customS3.accessKeyId}
                  onChange={(e) => setCustomS3({ ...customS3, accessKeyId: e.target.value })}
                  className={UI_TOKENS.input.base}
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Secret Access Key</label>
                <input
                  type="password"
                  placeholder="tse_..."
                  value={customS3.secretAccessKey}
                  onChange={(e) => setCustomS3({ ...customS3, secretAccessKey: e.target.value })}
                  className={UI_TOKENS.input.base}
                />
              </div>
            </div>
          ) : (
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Google Apps Script Web App URL</label>
              <input
                type="text"
                placeholder="https://script.google.com/macros/s/.../exec"
                value={customGasUrl}
                onChange={(e) => setCustomGasUrl(e.target.value)}
                className={UI_TOKENS.input.base}
              />
            </div>
          )}

          <div className="flex items-center justify-between pt-2">
            <span className="text-xs text-slate-500">
              Pengujian ini berjalan langsung di browser tanpa menyimpan kredensial ke sistem.
            </span>
            <button
              type="button"
              onClick={handleRunSandboxTest}
              disabled={isSandboxTesting}
              className={UI_TOKENS.button.primary}
            >
              <Play className={`w-3.5 h-3.5 ${isSandboxTesting ? 'animate-spin' : ''}`} />
              <span>{isSandboxTesting ? 'Pengujian Berjalan...' : 'Uji Kredensial Ini'}</span>
            </button>
          </div>

          {/* Sandbox Test Result Feedback */}
          {sandboxResult && (
            <div className={`p-4 rounded-2xl border ${
              sandboxResult.status === 'success' 
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900' 
                : sandboxResult.status === 'error'
                ? 'bg-rose-50 border-rose-200 text-rose-900'
                : 'bg-slate-100 border-slate-200 text-slate-800'
            }`}>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  {sandboxResult.status === 'success' ? (
                    <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                  ) : (
                    <XCircle className="w-5 h-5 text-rose-600" />
                  )}
                  <span className="font-bold text-sm">
                    Hasil Pengujian Sandbox: {sandboxResult.status.toUpperCase()}
                  </span>
                </div>
                <span className="text-xs font-semibold px-2.5 py-1 bg-white/80 rounded-lg">
                  {sandboxResult.responseTimeMs} ms
                </span>
              </div>
              <p className="mt-2 text-xs font-medium">{sandboxResult.details.message}</p>
            </div>
          )}
        </div>
      )}

      {/* Main Connection Test Results Grid */}
      <div className="space-y-4">
        {filteredResults.length === 0 ? (
          <div className="bg-white rounded-3xl border border-slate-100 p-8 text-center space-y-3">
            <Activity className="w-10 h-10 text-slate-300 mx-auto" />
            <h3 className={UI_TOKENS.typography.h3}>Belum Ada Data Pengujian</h3>
            <p className={UI_TOKENS.typography.body}>
              Klik tombol &ldquo;Uji Semua Koneksi&rdquo; di atas untuk memulai diagnostik real-time.
            </p>
          </div>
        ) : (
          filteredResults.map((item) => {
            const isTargetTesting = testingTargetId === item.id || isTestingAll;
            const isExpanded = !!expandedCardIds[item.id];

            return (
              <div
                key={item.id}
                className="bg-white rounded-3xl border border-slate-100 shadow-sm overflow-hidden transition-all hover:border-slate-200"
              >
                <div className="p-5 md:p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
                  {/* Left: Icon & Provider Info */}
                  <div className="flex items-start gap-3.5">
                    <div className={`p-3 rounded-2xl shrink-0 ${
                      item.category === 'database' 
                        ? 'bg-sky-50 text-primary border border-sky-100' 
                        : 'bg-emerald-50 text-emerald-700 border border-emerald-100'
                    }`}>
                      {item.category === 'database' ? (
                        <Database className="w-6 h-6" />
                      ) : (
                        <HardDrive className="w-6 h-6" />
                      )}
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className={UI_TOKENS.typography.h3}>{item.name}</h3>
                        <span className={`capitalize text-xs font-semibold px-2 py-0.5 rounded-full ${
                          item.category === 'database' ? UI_TOKENS.badge.primary : UI_TOKENS.badge.success
                        }`}>
                          {item.category}
                        </span>
                      </div>
                      <p className="text-xs font-medium text-slate-500">{item.provider}</p>
                      <p className="text-xs text-slate-600 mt-1">{item.details.message}</p>
                    </div>
                  </div>

                  {/* Right: Status Indicator & Action Buttons */}
                  <div className="flex items-center justify-between md:justify-end gap-3 shrink-0 pt-3 md:pt-0 border-t md:border-t-0 border-slate-100">
                    {/* Status Badge */}
                    <div>
                      {isTargetTesting ? (
                        <span className={UI_TOKENS.badge.neutral}>
                          <RefreshCw className="w-3.5 h-3.5 animate-spin text-primary" />
                          <span>Menguji...</span>
                        </span>
                      ) : item.status === 'success' ? (
                        <span className={UI_TOKENS.badge.success}>
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                          <span>Terhubung</span>
                        </span>
                      ) : item.status === 'unconfigured' ? (
                        <span className={UI_TOKENS.badge.secondary}>
                          <AlertCircle className="w-3.5 h-3.5 text-amber-600" />
                          <span>Belum Diisi</span>
                        </span>
                      ) : (
                        <span className={UI_TOKENS.badge.danger}>
                          <XCircle className="w-3.5 h-3.5 text-rose-600" />
                          <span>Gagal / Off</span>
                        </span>
                      )}
                    </div>

                    {/* Response Latency */}
                    <div className="text-right">
                      <span className="text-xs font-bold text-slate-700 block">
                        {item.responseTimeMs > 0 ? `${item.responseTimeMs} ms` : '-'}
                      </span>
                      <span className="text-[10px] text-slate-400 font-medium">Latensi</span>
                    </div>

                    {/* Action buttons */}
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleTestSingle(item.id)}
                        disabled={isTargetTesting}
                        className={UI_TOKENS.button.icon}
                        title="Uji Koneksi Ini Lagi"
                      >
                        <RefreshCw className={`w-4 h-4 ${isTargetTesting ? 'animate-spin' : ''}`} />
                      </button>

                      <button
                        type="button"
                        onClick={() => toggleCardExpand(item.id)}
                        className={UI_TOKENS.button.icon}
                        title="Detail Diagnostik"
                      >
                        {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                </div>

                {/* Collapsible Detail Drawer */}
                {isExpanded && (
                  <div className="bg-slate-50/70 border-t border-slate-100 p-5 space-y-3">
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
                      <div className="bg-white p-3 rounded-xl border border-slate-100">
                        <span className="text-slate-400 font-medium block">Akses Baca (Read)</span>
                        <span className={`font-bold mt-0.5 block ${item.details.canRead ? 'text-emerald-600' : 'text-slate-400'}`}>
                          {item.details.canRead ? 'Dizinkan (OK)' : 'Tidak Tersedia'}
                        </span>
                      </div>

                      <div className="bg-white p-3 rounded-xl border border-slate-100">
                        <span className="text-slate-400 font-medium block">Akses Tulis (Write)</span>
                        <span className={`font-bold mt-0.5 block ${item.details.canWrite ? 'text-emerald-600' : 'text-slate-400'}`}>
                          {item.details.canWrite ? 'Dizinkan (OK)' : 'Tidak Tersedia'}
                        </span>
                      </div>

                      {item.details.endpoint && (
                        <div className="bg-white p-3 rounded-xl border border-slate-100 col-span-2">
                          <span className="text-slate-400 font-medium block">Target Endpoint</span>
                          <span className="font-mono text-[11px] text-slate-700 truncate block mt-0.5">
                            {item.details.endpoint}
                          </span>
                        </div>
                      )}

                      {item.details.tablesFound && item.details.tablesFound.length > 0 && (
                        <div className="bg-white p-3 rounded-xl border border-slate-100 col-span-2">
                          <span className="text-slate-400 font-medium block">Tabel Terdeteksi</span>
                          <span className="font-bold text-slate-700 mt-0.5 block">
                            {item.details.tablesFound.join(', ')}
                          </span>
                        </div>
                      )}

                      {item.details.bucketsFound && item.details.bucketsFound.length > 0 && (
                        <div className="bg-white p-3 rounded-xl border border-slate-100 col-span-2">
                          <span className="text-slate-400 font-medium block">Bucket Terdeteksi</span>
                          <span className="font-bold text-slate-700 mt-0.5 block">
                            {item.details.bucketsFound.join(', ')}
                          </span>
                        </div>
                      )}
                    </div>

                    {item.details.rawError && (
                      <div className="bg-rose-50 border border-rose-100 rounded-2xl p-3.5 text-xs text-rose-800 space-y-1">
                        <span className="font-bold block">Detail Error / Pesan Sistem:</span>
                        <pre className="font-mono text-[11px] whitespace-pre-wrap break-all opacity-90">
                          {item.details.rawError}
                        </pre>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};

export default ConnectionTestMain;
