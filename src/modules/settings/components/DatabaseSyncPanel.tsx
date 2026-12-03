import React, { useState, useEffect, useCallback } from 'react';
import {
  Database,
  RefreshCw,
  Check,
  AlertCircle,
  ShieldCheck,
  Key,
  Server,
  Trash2,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertTriangle,
  Layers,
  ArrowRightLeft,
  PlugZap,
} from 'lucide-react';
import {
  DbSyncResponse,
  DbSyncCredentials,
  DbSyncTarget,
  DbArchitectureStatus,
  NeonConnectionTestResult,
  DbMigrationResponse,
  getSavedDbSyncCredentials,
  saveDbSyncCredentials,
  clearSavedDbSyncCredentials,
  inspectDatabaseSchemaStatus,
  executeDatabaseSchemaSync,
  fetchDbArchitectureStatus,
  testNeonConnection,
  saveDbArchitectureConfig,
  runResearchMigrationToNeon,
  cleanupMigratedSupabaseRows,
} from '@logic/services/databaseSyncService';
import { DbArchitectureMode } from '@logic/libs/researchDbClient';
import { showXeenapsToast } from '@logic/utils/toastUtils';
import Swal from 'sweetalert2';
import { XEENAPS_SWAL_CONFIG } from '@logic/utils/swalUtils';

export const DatabaseSyncPanel: React.FC = () => {
  const [credentials, setCredentials] = useState<DbSyncCredentials>(() => getSavedDbSyncCredentials());
  const [authMethod, setAuthMethod] = useState<'token' | 'uri'>(() =>
    getSavedDbSyncCredentials().databaseUrl && !getSavedDbSyncCredentials().accessToken ? 'uri' : 'token'
  );
  const [showSecret, setShowSecret] = useState<boolean>(false);
  const [showCredsEditor, setShowCredsEditor] = useState<boolean>(false);

  const [statusData, setStatusData] = useState<DbSyncResponse | null>(null);
  const [isInspecting, setIsInspecting] = useState<boolean>(true);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);

  const [pruneExtraColumns, setPruneExtraColumns] = useState<boolean>(false);
  const [selectedDropTables, setSelectedDropTables] = useState<string[]>([]);
  const [syncTarget, setSyncTarget] = useState<DbSyncTarget>('primary');

  // Dual-DB Architecture & Migration States
  const [archStatus, setArchStatus] = useState<DbArchitectureStatus | null>(null);
  const [selectedDbMode, setSelectedDbMode] = useState<DbArchitectureMode>('single');
  const [neonUriInput, setNeonUriInput] = useState<string>('');
  const [showNeonUri, setShowNeonUri] = useState<boolean>(false);
  const [isTestingNeon, setIsTestingNeon] = useState<boolean>(false);
  const [neonTestResult, setNeonTestResult] = useState<NeonConnectionTestResult | null>(null);
  const [isSavingArch, setIsSavingArch] = useState<boolean>(false);
  const [isMigrating, setIsMigrating] = useState<boolean>(false);
  const [isCleaningSupabase, setIsCleaningSupabase] = useState<boolean>(false);
  const [migrationResult, setMigrationResult] = useState<DbMigrationResponse | null>(null);

  const loadArchitectureStatus = useCallback(async () => {
    try {
      const cfg = await fetchDbArchitectureStatus();
      setArchStatus(cfg);
      setSelectedDbMode(cfg.dbMode);
    } catch {
      // Primary table system_db_config might not exist prior to initial schema sync
    }
  }, []);

  const loadSchemaStatus = useCallback(
    async (credsOverride?: DbSyncCredentials, targetOverride?: DbSyncTarget) => {
      const targetCreds = credsOverride || credentials;
      const effectiveTarget = targetOverride || syncTarget;
      setIsInspecting(true);
      try {
        const res = await inspectDatabaseSchemaStatus(targetCreds, effectiveTarget);
        setStatusData(res);
        if (res.capabilities?.projectRef && !targetCreds.projectRef) {
          setCredentials((prev) => ({
            ...prev,
            projectRef: prev.projectRef || res.capabilities.projectRef,
          }));
        }
        if (!res.capabilities?.canExecute && effectiveTarget === 'primary') {
          setShowCredsEditor(true);
        }
      } catch (err: any) {
        showXeenapsToast('error', err?.message || 'Failed to inspect database schema.');
      } finally {
        setIsInspecting(false);
      }
    },
    [credentials, syncTarget]
  );

  useEffect(() => {
    void loadArchitectureStatus();
    void loadSchemaStatus();
  }, []);

  const handleSaveCredsAndCheck = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned: DbSyncCredentials = {
      projectRef: credentials.projectRef.trim(),
      accessToken: authMethod === 'token' ? credentials.accessToken.trim() : '',
      databaseUrl: authMethod === 'uri' ? credentials.databaseUrl.trim() : '',
    };
    saveDbSyncCredentials(cleaned);
    setCredentials(cleaned);
    showXeenapsToast('success', 'Connection credentials saved locally.');
    await loadSchemaStatus(cleaned);
  };

  const handleClearCredentials = async () => {
    clearSavedDbSyncCredentials();
    const reset: DbSyncCredentials = {
      projectRef: statusData?.capabilities?.projectRef || '',
      accessToken: '',
      databaseUrl: '',
    };
    setCredentials(reset);
    showXeenapsToast('info', 'Saved local credentials cleared.');
    await loadSchemaStatus(reset);
  };

  const handleTestNeon = async () => {
    setIsTestingNeon(true);
    setNeonTestResult(null);
    try {
      const res = await testNeonConnection(neonUriInput.trim());
      setNeonTestResult(res);
      showXeenapsToast(
        res.status === 'success' ? 'success' : 'error',
        res.message
      );
    } catch (err: any) {
      showXeenapsToast('error', err?.message || 'Failed to test Neon connection.');
    } finally {
      setIsTestingNeon(false);
    }
  };

  const handleSaveArchitecture = async () => {
    setIsSavingArch(true);
    try {
      const saved = await saveDbArchitectureConfig({
        dbMode: selectedDbMode,
        neonUri: neonUriInput.trim(),
      });
      setArchStatus(saved);
      setNeonUriInput('');
      showXeenapsToast(
        'success',
        saved.dbMode === 'dual'
          ? 'Dual-DB architecture (Supabase + Neon) activated.'
          : 'Single-DB architecture (Supabase Only) saved.'
      );
    } catch (err: any) {
      showXeenapsToast('error', err?.message || 'Failed to save database architecture.');
    } finally {
      setIsSavingArch(false);
    }
  };

  const handleMigrateToNeon = async () => {
    setIsMigrating(true);
    setMigrationResult(null);
    try {
      const res = await runResearchMigrationToNeon(neonUriInput.trim());
      setMigrationResult(res);
      await loadArchitectureStatus();
      showXeenapsToast(
        res.allVerified ? 'success' : 'warning',
        res.allVerified
          ? 'All Research tables migrated & row-count verified in Neon.'
          : res.message || 'Migration completed with partial verification.'
      );
    } catch (err: any) {
      showXeenapsToast('error', err?.message || 'Migration failed.');
    } finally {
      setIsMigrating(false);
    }
  };

  const handleCleanupSupabase = async () => {
    const confirmRes = await Swal.fire({
      ...XEENAPS_SWAL_CONFIG,
      title: 'Clean Verified Research Rows from Supabase?',
      text: 'This will remove migrated Research rows from DB #1 (Supabase) ONLY for tables whose Neon row count matches verified migration counts. Library, Folders, Teaching, Activities, CV, Questions, and Auth remain untouched.',
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Clean Verified Rows',
      cancelButtonText: 'Cancel',
    });
    if (!confirmRes.isConfirmed) return;

    setIsCleaningSupabase(true);
    try {
      const res = await cleanupMigratedSupabaseRows(neonUriInput.trim());
      showXeenapsToast('success', res.message || 'Verified migrated rows cleaned from Supabase.');
      await loadSchemaStatus();
    } catch (err: any) {
      showXeenapsToast('error', err?.message || 'Cleanup failed.');
    } finally {
      setIsCleaningSupabase(false);
    }
  };

  const handleOneClickSync = async () => {
    if (
      syncTarget === 'primary' &&
      !statusData?.capabilities?.canExecute &&
      !credentials.accessToken &&
      !credentials.databaseUrl
    ) {
      setShowCredsEditor(true);
      showXeenapsToast(
        'warning',
        'Enter a Supabase Access Token or PostgreSQL URI first to run Sync Database Schema.'
      );
      return;
    }

    if (pruneExtraColumns || selectedDropTables.length > 0) {
      const confirmRes = await Swal.fire({
        ...XEENAPS_SWAL_CONFIG,
        title: 'Confirm Schema Destructive Cleanup',
        text: `You opted to ${
          pruneExtraColumns ? 'drop removed columns' : ''
        }${pruneExtraColumns && selectedDropTables.length > 0 ? ' and ' : ''}${
          selectedDropTables.length > 0 ? `drop ${selectedDropTables.length} selected table(s)` : ''
        }. Remaining table rows are preserved.`,
        icon: 'warning',
        showCancelButton: true,
        confirmButtonText: 'Proceed Sync',
        cancelButtonText: 'Cancel',
      });
      if (!confirmRes.isConfirmed) return;
    }

    setIsSyncing(true);
    try {
      const cleanedCreds: Partial<DbSyncCredentials> = {
        projectRef: credentials.projectRef.trim(),
        accessToken: authMethod === 'token' ? credentials.accessToken.trim() : '',
        databaseUrl: authMethod === 'uri' ? credentials.databaseUrl.trim() : '',
      };

      const res = await executeDatabaseSchemaSync(cleanedCreds, {
        pruneExtraColumns,
        dropTables: selectedDropTables,
        target: syncTarget,
      });

      setStatusData(res);
      setSelectedDropTables([]);
      setPruneExtraColumns(false);
      await loadArchitectureStatus();

      if (res.status === 'success') {
        showXeenapsToast('success', 'Database schema synchronized successfully. Existing data preserved.');
      } else if (res.status === 'partial') {
        showXeenapsToast('warning', 'Database synchronized with partial warnings. Review the log below.');
      }
    } catch (err: any) {
      showXeenapsToast('error', err?.message || 'Database synchronization failed.');
    } finally {
      setIsSyncing(false);
    }
  };

  const tables = statusData?.tables || [];
  const unmanagedTables = statusData?.unmanagedTables || [];
  const syncedCount = tables.filter((t) => t.status === 'SYNCED').length;
  const migrationCount = tables.filter((t) => t.status !== 'SYNCED').length;
  const totalExtraCols = tables.reduce((acc, t) => acc + t.extraColumns.length, 0);
  const canExecute = Boolean(
    statusData?.capabilities?.canExecute ||
      (syncTarget === 'secondary' && (archStatus?.hasNeonUri || archStatus?.envHasNeonUrl || neonUriInput.trim())) ||
      (authMethod === 'token' && credentials.accessToken.trim() && credentials.projectRef.trim()) ||
      (authMethod === 'uri' && credentials.databaseUrl.trim())
  );
  const hasAnyNeonConfigured = Boolean(
    archStatus?.hasNeonUri || archStatus?.envHasNeonUrl || neonUriInput.trim()
  );

  return (
    <div className="space-y-6">
      {/* Dual-DB Architecture & Research Data Migration Card */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <Layers className="w-5 h-5 text-primary shrink-0" />
              <h2 className="text-base font-bold text-slate-800 tracking-tight">
                Database Architecture Mode
              </h2>
              <span
                className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                  archStatus?.dbMode === 'dual'
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : 'bg-sky-50 text-primary border-sky-200'
                }`}
              >
                {archStatus?.dbMode === 'dual' ? '2 DB Active (Supabase + Neon)' : '1 DB Active (Supabase Only)'}
              </span>
            </div>
            <p className="text-xs text-slate-500 leading-relaxed">
              Start on 1 DB (Supabase) or activate 2 DBs to offload Research &amp; Literature workspaces to Neon PostgreSQL (zero idle keep-alive pings to Neon).
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => setSelectedDbMode('single')}
            className={`text-left p-4 rounded-xl border transition-all cursor-pointer ${
              selectedDbMode === 'single'
                ? 'border-primary bg-sky-50/60 ring-1 ring-primary'
                : 'border-slate-200 bg-white hover:border-slate-300'
            }`}
          >
            <p className="text-xs font-bold text-slate-800">1 DB — Supabase Only (Default)</p>
            <p className="text-xs text-slate-500 mt-1">
              All Library, Academic, and Research modules operate seamlessly inside a single Supabase database.
            </p>
          </button>

          <button
            type="button"
            onClick={() => setSelectedDbMode('dual')}
            className={`text-left p-4 rounded-xl border transition-all cursor-pointer ${
              selectedDbMode === 'dual'
                ? 'border-primary bg-sky-50/60 ring-1 ring-primary'
                : 'border-slate-200 bg-white hover:border-slate-300'
            }`}
          >
            <p className="text-xs font-bold text-slate-800">2 DB — Supabase + Neon PostgreSQL</p>
            <p className="text-xs text-slate-500 mt-1">
              DB #1 Supabase handles Core &amp; Library; DB #2 Neon stores Research, Literature Review, Brainstorming, Saved Literature &amp; Notebooks.
            </p>
          </button>
        </div>

        {(selectedDbMode === 'dual' || hasAnyNeonConfigured) && (
          <div className="p-4 rounded-xl bg-slate-50/80 border border-slate-200 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <label className="block text-xs font-semibold text-primary">
                  Neon PostgreSQL Connection URI (DB #2 — Encrypted AES-256-GCM at rest)
                </label>
                {archStatus?.neonHostMasked && (
                  <p className="text-xs font-mono text-emerald-700 mt-0.5">
                    Connected Host: {archStatus.neonHostMasked}
                  </p>
                )}
              </div>
              {archStatus?.envHasNeonUrl && !archStatus?.hasNeonUri && (
                <span className="text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full">
                  Env NEON_DATABASE_URL Detected
                </span>
              )}
            </div>

            <div className="relative">
              <input
                type={showNeonUri ? 'text' : 'password'}
                value={neonUriInput}
                onChange={(e) => setNeonUriInput(e.target.value)}
                placeholder={
                  archStatus?.hasNeonUri || archStatus?.envHasNeonUrl
                    ? 'Stored encrypted URI active (enter a new postgresql:// URI to replace)'
                    : 'postgresql://neondb_owner:...@ep-xxx-pooler.region.aws.neon.tech/neondb?sslmode=require'
                }
                className="w-full px-3.5 py-2.5 pr-10 bg-white border border-slate-200 rounded-xl text-base md:text-sm font-mono font-medium text-slate-800 focus:outline-none focus:border-primary"
              />
              <button
                type="button"
                onClick={() => setShowNeonUri(!showNeonUri)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                title={showNeonUri ? 'Hide Neon URI' : 'Show Neon URI'}
              >
                {showNeonUri ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>

            {neonTestResult && (
              <div
                className={`p-3 rounded-lg border text-xs flex items-center justify-between gap-2 flex-wrap ${
                  neonTestResult.status === 'success'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-rose-50 border-rose-200 text-rose-800'
                }`}
              >
                <span className="font-semibold">{neonTestResult.message}</span>
                {neonTestResult.latencyMs !== undefined && (
                  <span className="font-mono">
                    {neonTestResult.latencyMs}ms · {neonTestResult.tablesCount ?? 0} tables
                  </span>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleTestNeon}
                  disabled={isTestingNeon || isSavingArch}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer"
                >
                  <PlugZap className={`w-3.5 h-3.5 ${isTestingNeon ? 'animate-pulse' : ''}`} />
                  <span>{isTestingNeon ? 'Testing Neon...' : 'Test Neon Connection'}</span>
                </button>

                <button
                  type="button"
                  onClick={handleMigrateToNeon}
                  disabled={isMigrating || !hasAnyNeonConfigured}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer"
                >
                  <ArrowRightLeft className={`w-3.5 h-3.5 ${isMigrating ? 'animate-spin' : ''}`} />
                  <span>{isMigrating ? 'Migrating Research DB...' : '1-Click Migrate Research to Neon'}</span>
                </button>
              </div>

              <button
                type="button"
                onClick={handleSaveArchitecture}
                disabled={isSavingArch}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary hover:bg-primary-dark text-white text-xs font-bold transition-colors disabled:opacity-50 cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                <span>{isSavingArch ? 'Saving...' : 'Save Mode & Config'}</span>
              </button>
            </div>

            {migrationResult?.results && migrationResult.results.length > 0 && (
              <div className="bg-white border border-slate-200 rounded-xl p-3 space-y-2.5 mt-2">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <p className="text-xs font-bold text-slate-800">
                    Migration &amp; Row Count Verification
                  </p>
                  {migrationResult.allVerified && (
                    <button
                      type="button"
                      onClick={handleCleanupSupabase}
                      disabled={isCleaningSupabase}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition-colors disabled:opacity-50 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>{isCleaningSupabase ? 'Cleaning...' : 'Clean Verified Supabase Rows'}</span>
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {migrationResult.results.map((r) => (
                    <div
                      key={r.tableName}
                      className={`px-3 py-2 rounded-lg border text-xs font-mono flex items-center justify-between ${
                        r.verified
                          ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900'
                          : 'bg-amber-50 border-amber-200 text-amber-900'
                      }`}
                    >
                      <span className="truncate font-semibold">{r.tableName}</span>
                      <span>
                        {r.sourceCount} → {r.targetCount}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
      {/* Main Header & One-Click Sync Card */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <Database className="w-5 h-5 text-primary shrink-0" />
              <h2 className="text-base font-bold text-slate-800 tracking-tight">
                Database Schema Synchronizer
              </h2>
              {statusData?.capabilities?.canExecute ? (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-semibold">
                  <ShieldCheck className="w-3.5 h-3.5" /> Ready
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200 text-xs font-semibold">
                  <AlertCircle className="w-3.5 h-3.5" /> Credential Required
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 leading-relaxed">
              Automatically synchronize new tables, added columns, indexes, triggers, foreign keys, and row-level policies from project SQL definitions without losing existing rows or manually copying SQL.
            </p>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap shrink-0">
            <select
              value={syncTarget}
              onChange={(e) => {
                const next = e.target.value as DbSyncTarget;
                setSyncTarget(next);
                void loadSchemaStatus(undefined, next);
              }}
              aria-label="Sync Target Database"
              className="px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-semibold text-primary focus:outline-none focus:border-primary cursor-pointer"
            >
              <option value="primary">Target: DB #1 Supabase</option>
              <option value="secondary">Target: DB #2 Neon</option>
              <option value="all">Target: Both DBs</option>
            </select>

            <button
              type="button"
              onClick={() => setShowCredsEditor(!showCredsEditor)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white border border-slate-200 text-primary hover:bg-slate-50 text-xs font-semibold transition-colors cursor-pointer"
            >
              <Key className="w-3.5 h-3.5" />
              <span>{showCredsEditor ? 'Hide Credentials' : 'Connection Setup'}</span>
            </button>

            <button
              type="button"
              onClick={() => loadSchemaStatus()}
              disabled={isInspecting || isSyncing}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isInspecting ? 'animate-spin' : ''}`} />
              <span>{isInspecting ? 'Inspecting...' : 'Check Status'}</span>
            </button>

            <button
              type="button"
              onClick={handleOneClickSync}
              disabled={isSyncing || !canExecute}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-primary hover:bg-primary-dark text-white text-xs font-bold shadow-sm transition-colors disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
              <span>{isSyncing ? 'Syncing Schema...' : 'Sync Database Schema'}</span>
            </button>
          </div>
        </div>

        {/* Summary Metrics Row */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5">
          <div className="p-3.5 rounded-xl bg-slate-50/80 border border-slate-200">
            <p className="text-xs font-semibold text-slate-500">Managed Tables</p>
            <p className="text-lg font-extrabold text-slate-800 font-mono mt-0.5">{tables.length}</p>
          </div>
          <div className="p-3.5 rounded-xl bg-emerald-50/60 border border-emerald-200">
            <p className="text-xs font-semibold text-emerald-700">Synced Tables</p>
            <p className="text-lg font-extrabold text-emerald-800 font-mono mt-0.5">{syncedCount}</p>
          </div>
          <div
            className={`p-3.5 rounded-xl border ${
              migrationCount > 0 ? 'bg-amber-50 border-amber-200' : 'bg-slate-50/80 border-slate-200'
            }`}
          >
            <p className={`text-xs font-semibold ${migrationCount > 0 ? 'text-amber-700' : 'text-slate-500'}`}>
              Pending Updates
            </p>
            <p
              className={`text-lg font-extrabold font-mono mt-0.5 ${
                migrationCount > 0 ? 'text-amber-800' : 'text-slate-800'
              }`}
            >
              {migrationCount}
            </p>
          </div>
          <div className="p-3.5 rounded-xl bg-slate-50/80 border border-slate-200">
            <p className="text-xs font-semibold text-slate-500">SQL Modules</p>
            <p className="text-lg font-extrabold text-slate-800 font-mono mt-0.5">
              {statusData?.capabilities?.managedFilesCount || 0}
            </p>
          </div>
        </div>

        {/* Optional Cleanup Controls (Only shown when deletions exist) */}
        {(totalExtraCols > 0 || unmanagedTables.length > 0) && statusData?.status !== 'unconfigured' && (
          <div className="p-4 rounded-xl bg-amber-50/70 border border-amber-200 space-y-3">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="text-xs font-bold text-amber-900">Removed Schema Items Detected</p>
                <p className="text-xs text-amber-800">
                  Existing data is always preserved by default. Enable cleanup options below only if you want removed columns or obsolete tables dropped during the next sync.
                </p>
              </div>
            </div>

            {totalExtraCols > 0 && (
              <label className="flex items-center gap-2 text-xs font-semibold text-amber-950 cursor-pointer">
                <input
                  type="checkbox"
                  checked={pruneExtraColumns}
                  onChange={(e) => setPruneExtraColumns(e.target.checked)}
                  className="rounded border-amber-400 text-primary focus:ring-primary"
                />
                <span>
                  Drop {totalExtraCols} removed column(s) from managed tables during sync (keeps all other columns and rows intact)
                </span>
              </label>
            )}

            {unmanagedTables.length > 0 && (
              <div className="space-y-2 pt-1 border-t border-amber-200/80">
                <p className="text-xs font-semibold text-amber-900">
                  Select Extra Unmanaged Tables to Drop (Optional):
                </p>
                <div className="flex flex-wrap gap-2">
                  {unmanagedTables.map((tbl) => {
                    const checked = selectedDropTables.includes(tbl.tableName);
                    return (
                      <label
                        key={tbl.tableName}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-mono cursor-pointer transition-colors ${
                          checked
                            ? 'bg-rose-600 text-white border-rose-600'
                            : 'bg-white text-slate-700 border-amber-200 hover:border-amber-400'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setSelectedDropTables((prev) => [...prev, tbl.tableName]);
                            } else {
                              setSelectedDropTables((prev) => prev.filter((name) => name !== tbl.tableName));
                            }
                          }}
                          className="sr-only"
                        />
                        <span>{tbl.tableName}</span>
                        <span className="opacity-75">({tbl.rowCount} rows)</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Connection Credentials Configuration Panel */}
      {showCredsEditor && (
        <form
          onSubmit={handleSaveCredsAndCheck}
          className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h3 className="text-sm font-bold text-slate-800 flex items-center gap-2">
                <Server className="w-4 h-4 text-primary" />
                <span>Database Admin Connection</span>
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Required once if server environment variables (<code className="font-mono">SUPABASE_ACCESS_TOKEN</code> or <code className="font-mono">DATABASE_URL</code>) are not configured.
              </p>
            </div>

            <div className="inline-flex items-center bg-slate-100 p-1 rounded-xl shrink-0">
              <button
                type="button"
                onClick={() => setAuthMethod('token')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  authMethod === 'token' ? 'bg-primary text-white shadow-sm' : 'text-slate-600 hover:text-slate-800'
                }`}
              >
                Access Token
              </button>
              <button
                type="button"
                onClick={() => setAuthMethod('uri')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  authMethod === 'uri' ? 'bg-primary text-white shadow-sm' : 'text-slate-600 hover:text-slate-800'
                }`}
              >
                PostgreSQL URI
              </button>
            </div>
          </div>

          {authMethod === 'token' ? (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-primary mb-1">Supabase Project Ref</label>
                <input
                  type="text"
                  value={credentials.projectRef}
                  onChange={(e) => setCredentials((prev) => ({ ...prev, projectRef: e.target.value }))}
                  placeholder="e.g. abcdefghijklmnopqrst"
                  className="w-full px-3.5 py-2.5 bg-slate-50/80 border border-slate-200 rounded-xl text-base md:text-sm font-mono font-medium text-slate-800 focus:outline-none focus:border-primary"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-primary mb-1">
                  Supabase Personal Access Token
                </label>
                <div className="relative">
                  <input
                    type={showSecret ? 'text' : 'password'}
                    value={credentials.accessToken}
                    onChange={(e) => setCredentials((prev) => ({ ...prev, accessToken: e.target.value }))}
                    placeholder={
                      statusData?.capabilities?.envHasAccessToken
                        ? 'Configured in server environment (enter to override)'
                        : 'sbp_...'
                    }
                    className="w-full px-3.5 py-2.5 pr-10 bg-slate-50/80 border border-slate-200 rounded-xl text-base md:text-sm font-mono font-medium text-slate-800 focus:outline-none focus:border-primary"
                  />
                  <button
                    type="button"
                    onClick={() => setShowSecret(!showSecret)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                    title={showSecret ? 'Hide Token' : 'Show Token'}
                  >
                    {showSecret ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div>
              <label className="block text-xs font-semibold text-primary mb-1">
                PostgreSQL Connection URI
              </label>
              <div className="relative">
                <input
                  type={showSecret ? 'text' : 'password'}
                  value={credentials.databaseUrl}
                  onChange={(e) => setCredentials((prev) => ({ ...prev, databaseUrl: e.target.value }))}
                  placeholder={
                    statusData?.capabilities?.envHasDatabaseUrl
                      ? 'Configured in server environment (enter to override)'
                      : 'postgresql://postgres.[ref]:[password]@aws-0-[region].pooler.supabase.com:5432/postgres'
                  }
                  className="w-full px-3.5 py-2.5 pr-10 bg-slate-50/80 border border-slate-200 rounded-xl text-base md:text-sm font-mono font-medium text-slate-800 focus:outline-none focus:border-primary"
                />
                <button
                  type="button"
                  onClick={() => setShowSecret(!showSecret)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                  title={showSecret ? 'Hide URI' : 'Show URI'}
                >
                  {showSecret ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
          )}

          <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={handleClearCredentials}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear Saved</span>
            </button>

            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary hover:bg-primary-dark text-white text-xs font-bold transition-colors cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              <span>Save & Verify Connection</span>
            </button>
          </div>
        </form>
      )}

      {/* Sync Execution Logs */}
      {statusData?.logs && statusData.logs.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-800 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              <span>Last Synchronization Summary</span>
            </h3>
            {statusData.syncedAt && (
              <span className="text-xs font-mono text-slate-500">
                {new Date(statusData.syncedAt).toLocaleString()}
              </span>
            )}
          </div>
          <div className="bg-slate-50/80 border border-slate-200 rounded-xl p-3 max-h-40 overflow-y-auto space-y-1">
            {statusData.logs.map((line, i) => (
              <p key={i} className="text-xs font-mono text-slate-700">
                {line}
              </p>
            ))}
            {(statusData.warnings || []).map((warn, i) => (
              <p key={`w-${i}`} className="text-xs font-mono text-amber-700">
                Warning: {warn}
              </p>
            ))}
          </div>
        </div>
      )}

      {/* Per-Table Live Status Grid */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-4">
        <div className="border-b border-slate-100 pb-3">
          <h3 className="text-base font-bold text-slate-800 tracking-tight">Table Schema Status</h3>
        </div>

        {isInspecting && tables.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-500">Inspecting database tables...</div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {tables.map((tbl) => {
              const isSynced = tbl.status === 'SYNCED';
              const isMissing = tbl.status === 'MISSING_TABLE';

              return (
                <div
                  key={tbl.tableName}
                  className={`rounded-xl border p-4 space-y-2.5 transition-colors ${
                    isSynced
                      ? 'border-slate-200 bg-slate-50/50'
                      : isMissing
                      ? 'border-rose-200 bg-rose-50/40'
                      : 'border-amber-200 bg-amber-50/40'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-bold font-mono text-slate-800 truncate">{tbl.tableName}</p>
                      <p className="text-xs font-mono text-slate-500 truncate">
                        {tbl.sourceFiles.join(', ')}
                      </p>
                    </div>

                    <span
                      className={`shrink-0 px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                        isSynced
                          ? 'bg-emerald-100 text-emerald-800'
                          : isMissing
                          ? 'bg-rose-100 text-rose-800'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {isSynced ? 'Synced' : isMissing ? 'Missing Table' : 'Pending Update'}
                    </span>
                  </div>

                  <div className="flex items-center justify-between text-xs text-slate-600 bg-white px-3 py-2 rounded-lg border border-slate-100 font-mono">
                    <span>
                      Columns: <strong>{tbl.liveColumnsCount}</strong> / {tbl.expectedColumnsCount}
                    </span>
                    <span>
                      Rows: <strong>{tbl.rowCount.toLocaleString()}</strong>
                    </span>
                  </div>

                  {tbl.missingColumns.length > 0 && (
                    <div className="text-xs text-amber-800 space-y-1">
                      <p className="font-semibold">
                        Columns to Add ({tbl.missingColumns.length}):
                      </p>
                      <p className="font-mono break-words text-amber-700">
                        {tbl.missingColumns.map((c) => c.name).join(', ')}
                      </p>
                    </div>
                  )}

                  {tbl.extraColumns.length > 0 && (
                    <div className="text-xs text-slate-600 space-y-1">
                      <p className="font-semibold">Extra / Removed Columns ({tbl.extraColumns.length}):</p>
                      <p className="font-mono break-words text-slate-500">
                        {tbl.extraColumns.join(', ')}
                      </p>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

export default DatabaseSyncPanel;
