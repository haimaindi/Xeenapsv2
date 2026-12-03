import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  getTigrisStorageQuota,
  fetchRegisteredStorageNodes,
  saveStorageNodeToSupabase,
  deleteStorageNodeFromSupabase,
  updateNodeQuotaLimitInService,
  setActiveStorageNode,
  getActiveStorageNodeId,
  getPrimaryS3Config,
  signS3Request,
  StorageQuotaInfo,
  RegisteredStorageNode,
  S3NodeConfig,
} from '@logic/services/s3StorageService';
import {
  buildQuotaInfoFromLedger,
  DEFAULT_STORAGE_THRESHOLDS,
  formatDecimalBytes,
  getCachedStorageThresholds,
  STORAGE_LOCK_BYTES,
  StorageThresholdConfig,
} from '@logic/services/storageQuotaService';
import {
  AccessMode,
  devResetUserPassword,
  getCurrentSessionStatus,
  getPasswordStatus,
  SessionStatus,
  setServerAccessMode,
  setServerStorageThresholds,
} from '@logic/services/AccessService';
import { getAccessModeLabel } from '@logic/utils/accessModeUtils';
import {
  fetchScrapingAntKeys,
  saveScrapingAntKey,
  deleteScrapingAntKey,
  setActiveScrapingAntKey,
  checkScrapingAntUsage,
} from '@logic/services/scrapingAntService';
import {
  fetchProviderKeys,
  saveProviderKey,
  deleteProviderKey,
  toggleProviderKeyActive,
  testProviderKeyConnection,
} from '@logic/services/aiKeyRosterService';
import {
  getGeminiImageModel,
  saveGeminiImageModel,
  fetchModelConfigFromSpreadsheetUrl,
  getAiModelByKey,
  getAiModelListByKey,
  DEFAULT_GEMINI_IMAGE_MODEL,
} from '@logic/services/aiModelConfigService';
import { AppApiKeyItem, ScrapingAntUsageInfo } from '@logic/types/types';
import { showXeenapsToast } from '@logic/utils/toastUtils';
import { Key, KeyRound, Globe, RefreshCw, Trash2, Check, ExternalLink, ShieldCheck, Database, Wand2, Sparkles, Image as ImageIcon, Server, Bell, RotateCcw } from 'lucide-react';
import DatabaseSyncPanel from './components/DatabaseSyncPanel';
import PushNotificationPanel from './components/PushNotificationPanel';

export type ApiManagerTab =
  | 'SCRAPINGANT'
  | 'S3_STORAGE'
  | 'AI_IMAGE'
  | 'DB_SYNC'
  | 'PUSH_NOTIF'
  | 'USER_ACCESS';

export interface ApiKeyManagerPageProps {
  initialTab?: ApiManagerTab;
}

export const ApiKeyManagerPage: React.FC<ApiKeyManagerPageProps> = ({ initialTab = 'SCRAPINGANT' }) => {
  // Navigation Tab State
  const [activeTab, setActiveTab] = useState<ApiManagerTab>(initialTab);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  // ==========================================
  // S3 STORAGE STATES
  // ==========================================
  const [quotaInfo, setQuotaInfo] = useState<StorageQuotaInfo | null>(null);
  const [isLoadingQuota, setIsLoadingQuota] = useState<boolean>(false);
  const [registeredNodes, setRegisteredNodes] = useState<RegisteredStorageNode[]>([]);
  const [activeNodeId, setActiveNodeId] = useState<string>(getActiveStorageNodeId());
  const [isLoadingNodes, setIsLoadingNodes] = useState<boolean>(false);
  const [nodeQuotas, setNodeQuotas] = useState<Record<string, StorageQuotaInfo>>({});
  const [loadingNodeQuotaId, setLoadingNodeQuotaId] = useState<string | null>(null);
  const [nodeLimitGbInputs, setNodeLimitGbInputs] = useState<Record<string, string>>({
    'node-01': '4.5',
  });
  const [savingLimitNodeId, setSavingLimitNodeId] = useState<string | null>(null);

  // ==========================================
  // DEVELOPER USER ACCESS / PASSWORD RESET STATES
  // ==========================================
  const [userPassStatus, setUserPassStatus] = useState<{
    hasCustomPassword: boolean;
    isUsingEnvDefault: boolean;
    envConfigured: boolean;
    accessMode?: AccessMode;
  } | null>(null);
  const [isLoadingUserPassStatus, setIsLoadingUserPassStatus] = useState<boolean>(false);
  const [resetPasswordInput, setResetPasswordInput] = useState<string>('');
  const [confirmResetPasswordInput, setConfirmResetPasswordInput] = useState<string>('');
  const [isResettingUserPass, setIsResettingUserPass] = useState<boolean>(false);
  const [activeAccessMode, setActiveAccessMode] = useState<AccessMode>(
    () => getCurrentSessionStatus().accessMode || 'pro'
  );
  const [isSavingAccessMode, setIsSavingAccessMode] = useState<boolean>(false);

  const [storageThresholds, setStorageThresholds] = useState<StorageThresholdConfig>(
    () => getCachedStorageThresholds()
  );
  const [redThresholdInput, setRedThresholdInput] = useState<string>(() =>
    String(getCachedStorageThresholds().redMaxRemainingPct)
  );
  const [yellowThresholdInput, setYellowThresholdInput] = useState<string>(() =>
    String(getCachedStorageThresholds().yellowMaxRemainingPct)
  );
  const [isSavingThresholds, setIsSavingThresholds] = useState<boolean>(false);

  // Modal Add S3 Node State
  const [isAddNodeModalOpen, setIsAddNodeModalOpen] = useState<boolean>(false);
  const [isTestingPing, setIsTestingPing] = useState<boolean>(false);
  const [isSavingNode, setIsSavingNode] = useState<boolean>(false);
  const [nodeIdInput, setNodeIdInput] = useState<string>('node-02');
  const [labelInput, setLabelInput] = useState<string>('Tigris Node 2 - Sekunder');
  const [providerInput, setProviderInput] = useState<'TIGRIS_S3' | 'B2_S3'>('TIGRIS_S3');
  const [endpointInput, setEndpointInput] = useState<string>('https://t3.storage.dev');
  const [bucketInput, setBucketInput] = useState<string>('');
  const [regionInput, setRegionInput] = useState<string>('auto');
  const [accessKeyInput, setAccessKeyInput] = useState<string>('');
  const [secretKeyInput, setSecretKeyInput] = useState<string>('');
  const [quotaLimitGbInput, setQuotaLimitGbInput] = useState<string>('4.5');
  const [notesInput, setNotesInput] = useState<string>('');

  const primaryConfig = getPrimaryS3Config();

  // ==========================================
  // SCRAPINGANT API KEYS STATES
  // ==========================================
  const [scrapingAntKeys, setScrapingAntKeys] = useState<AppApiKeyItem[]>([]);
  const [isLoadingScrapingKeys, setIsLoadingScrapingKeys] = useState<boolean>(false);
  const [keyUsageMap, setKeyUsageMap] = useState<Record<string, ScrapingAntUsageInfo>>({});
  const [loadingUsageKeyId, setLoadingUsageKeyId] = useState<string | null>(null);

  // Modal Add ScrapingAnt Key State
  const [isAddKeyModalOpen, setIsAddKeyModalOpen] = useState<boolean>(false);
  const [isTestingKey, setIsTestingKey] = useState<boolean>(false);
  const [isSavingKey, setIsSavingKey] = useState<boolean>(false);
  const [testedUsageResult, setTestedUsageResult] = useState<ScrapingAntUsageInfo | null>(null);
  const [keyInput, setKeyInput] = useState<string>('');
  const [keyLabelInput, setKeyLabelInput] = useState<string>('Akun ScrapingAnt Utama');
  const [keyNotesInput, setKeyNotesInput] = useState<string>('Free tier 10,000 credits');
  const [keyIsActiveInput, setKeyIsActiveInput] = useState<boolean>(true);

  // ==========================================
  // AI ROSTER & PROVIDER API KEYS STATES (GEMINI, GLM, GROQ, OPENROUTER)
  // ==========================================
  const [selectedAiProvider, setSelectedAiProvider] = useState<'gemini' | 'cerebras' | 'glm' | 'groq' | 'openrouter'>('gemini');
  const [modalAiProvider, setModalAiProvider] = useState<'gemini' | 'cerebras' | 'glm' | 'groq' | 'openrouter'>('gemini');
  const [aiProviderKeys, setAiProviderKeys] = useState<Record<'gemini' | 'cerebras' | 'glm' | 'groq' | 'openrouter', AppApiKeyItem[]>>({
    gemini: [],
    cerebras: [],
    glm: [],
    groq: [],
    openrouter: [],
  });
  const [activeSpreadsheetModels, setActiveSpreadsheetModels] = useState<{
    gemini: string;
    cerebras: string;
    glm: string;
    groq: string;
    openrouter: string;
  }>({
    gemini: 'gemini-flash-latest',
    cerebras: 'llama3.3-70b',
    glm: 'glm-4.7-flash',
    groq: 'openai/gpt-oss-20b',
    openrouter: 'openrouter/free',
  });
  const [activeSpreadsheetRosters, setActiveSpreadsheetRosters] = useState<{
    gemini: string[];
    cerebras: string[];
    glm: string[];
    groq: string[];
    openrouter: string[];
  }>({
    gemini: ['gemini-flash-latest'],
    cerebras: ['llama3.3-70b'],
    glm: ['glm-4.7-flash'],
    groq: ['openai/gpt-oss-20b'],
    openrouter: ['openrouter/free'],
  });
  const [geminiKeys, setGeminiKeys] = useState<AppApiKeyItem[]>([]);
  const [isLoadingGeminiKeys, setIsLoadingGeminiKeys] = useState<boolean>(false);
  const [isAddGeminiModalOpen, setIsAddGeminiModalOpen] = useState<boolean>(false);
  const [isTestingGeminiKey, setIsTestingGeminiKey] = useState<boolean>(false);
  const [isSavingGeminiKey, setIsSavingGeminiKey] = useState<boolean>(false);
  const [testedGeminiResult, setTestedGeminiResult] = useState<{ valid: boolean; message: string } | null>(null);
  const [geminiKeyInput, setGeminiKeyInput] = useState<string>('');
  const [geminiLabelInput, setGeminiLabelInput] = useState<string>('Akun Gemini AI Utama');
  const [geminiNotesInput, setGeminiNotesInput] = useState<string>('BYOK Gemini API Key');
  const [geminiIsActiveInput, setGeminiIsActiveInput] = useState<boolean>(true);

  // Spreadsheet AI Model State
  const CANONICAL_SPREADSHEET_URL = 'https://docs.google.com/spreadsheets/d/1x5buMkwYLLm4ijyf77lTfBD-Jtka66mBfSgT6qrQshw/edit?gid=0#gid=0';
  const [activeGeminiModel, setActiveGeminiModel] = useState<string>(DEFAULT_GEMINI_IMAGE_MODEL);
  const [spreadsheetUrlInput, setSpreadsheetUrlInput] = useState<string>(CANONICAL_SPREADSHEET_URL);
  const [isSyncingSpreadsheet, setIsSyncingSpreadsheet] = useState<boolean>(false);

  const refreshSpreadsheetModels = async (sheetUrl?: string) => {
    try {
      const config = await fetchModelConfigFromSpreadsheetUrl(sheetUrl || CANONICAL_SPREADSHEET_URL);
      const geminiRoster = await getAiModelListByKey('Gemini', ['gemini-flash-latest']);
      const glmRoster = await getAiModelListByKey('Zhipu', ['glm-4.7-flash']);
      const groqRoster = await getAiModelListByKey('Groq', ['openai/gpt-oss-20b']);
      const openRouterRoster = await getAiModelListByKey('OpenRouter', ['openrouter/free']);
      const cerebrasRoster = await getAiModelListByKey('Cerebras', ['llama3.3-70b']);
      const imageModel = (await getAiModelByKey('GeminiImage')) || DEFAULT_GEMINI_IMAGE_MODEL;

      setActiveSpreadsheetRosters({
        gemini: geminiRoster,
        glm: glmRoster,
        groq: groqRoster,
        openrouter: openRouterRoster,
        cerebras: cerebrasRoster,
      });
      setActiveSpreadsheetModels({
        gemini: geminiRoster[0] || 'gemini-flash-latest',
        glm: glmRoster[0] || 'glm-4.7-flash',
        groq: groqRoster[0] || 'openai/gpt-oss-20b',
        openrouter: openRouterRoster[0] || 'openrouter/free',
        cerebras: cerebrasRoster[0] || 'llama3.3-70b',
      });
      setActiveGeminiModel(imageModel);
      return config;
    } catch (e) {
      console.warn('Failed to refresh models from spreadsheet:', e);
    }
  };

  useEffect(() => {
    refreshSpreadsheetModels();
  }, []);

  const handleSyncSpreadsheetModel = async () => {
    setIsSyncingSpreadsheet(true);
    try {
      await refreshSpreadsheetModels(spreadsheetUrlInput);
      showXeenapsToast('success', 'Models synchronized from Google Spreadsheet!');
    } catch {
      showXeenapsToast('error', 'Failed to load configuration from Spreadsheet');
    } finally {
      setIsSyncingSpreadsheet(false);
    }
  };

  // ==========================================
  // DATA LOADERS
  // ==========================================
  const formatBytesToGbInput = (bytes?: number): string => {
    const val = (bytes && bytes > 0 ? bytes : STORAGE_LOCK_BYTES) / 1_000_000_000;
    return val.toFixed(2).replace(/\.?0+$/, '') || '4.5';
  };

  const loadQuota = async (force: boolean = false) => {
    setIsLoadingQuota(true);
    try {
      const data = await getTigrisStorageQuota(getPrimaryS3Config(), force);
      setQuotaInfo(data);
      setNodeLimitGbInputs((prev) => ({
        ...prev,
        'node-01': formatBytesToGbInput(data.limitBytes),
      }));
    } catch {
      showXeenapsToast('error', 'Failed to load Tigris quota status');
    } finally {
      setIsLoadingQuota(false);
    }
  };

  const loadNodes = async () => {
    setIsLoadingNodes(true);
    try {
      const nodes = await fetchRegisteredStorageNodes();
      setRegisteredNodes(nodes);
      const currentActive = nodes.find((n) => n.isActive)?.nodeId || getActiveStorageNodeId();
      setActiveNodeId(currentActive);

      const ledgerQuotas: Record<string, StorageQuotaInfo> = {};
      const nextLimits: Record<string, string> = {};
      for (const node of nodes) {
        nextLimits[node.nodeId] = formatBytesToGbInput(node.quotaLimitBytes);
        if (node.usedBytes !== undefined || node.objectCount !== undefined) {
          ledgerQuotas[node.nodeId] = buildQuotaInfoFromLedger({
            nodeId: node.nodeId,
            label: node.label,
            usedBytes: node.usedBytes || 0,
            limitBytes: node.quotaLimitBytes,
            fileCount: node.objectCount || 0,
            isLocked: node.isLocked,
            lastChecked: node.lastCalibratedAt
              ? Date.parse(node.lastCalibratedAt) || Date.now()
              : Date.now(),
          });
        }
      }
      setNodeLimitGbInputs((prev) => ({ ...prev, ...nextLimits }));
      if (Object.keys(ledgerQuotas).length > 0) {
        setNodeQuotas((prev) => ({ ...ledgerQuotas, ...prev }));
        if (ledgerQuotas['node-01']) {
          setQuotaInfo((prev) => prev || ledgerQuotas['node-01']);
        }
      }
    } catch {
      showXeenapsToast('warning', 'Failed to load storage node list');
    } finally {
      setIsLoadingNodes(false);
    }
  };

  const loadScrapingAntKeys = async () => {
    setIsLoadingScrapingKeys(true);
    try {
      const keys = await fetchScrapingAntKeys('admin-01');
      setScrapingAntKeys(keys);

      // Automatically audit active key usage if exists
      const active = keys.find((k) => k.is_active) || keys[0];
      if (active && active.key_value) {
        checkSingleKeyUsage(active.id, active.key_value);
      }
    } catch {
      showXeenapsToast('warning', 'Failed to load ScrapingAnt API key list');
    } finally {
      setIsLoadingScrapingKeys(false);
    }
  };

  const loadAiKeys = async () => {
    setIsLoadingGeminiKeys(true);
    try {
      const [geminiList, glmList, groqList, openRouterList, cerebrasList] = await Promise.all([
        fetchProviderKeys('gemini', 'admin-01'),
        fetchProviderKeys('glm', 'admin-01'),
        fetchProviderKeys('groq', 'admin-01'),
        fetchProviderKeys('openrouter', 'admin-01'),
        fetchProviderKeys('cerebras', 'admin-01'),
      ]);

      setGeminiKeys(geminiList);
      setAiProviderKeys({
        gemini: geminiList,
        glm: glmList,
        groq: groqList,
        openrouter: openRouterList,
        cerebras: cerebrasList,
      });
    } catch {
      showXeenapsToast('warning', 'Failed to load AI roster API keys');
    } finally {
      setIsLoadingGeminiKeys(false);
    }
  };

  const loadGeminiKeys = loadAiKeys;

  const loadUserPasswordStatus = async () => {
    setIsLoadingUserPassStatus(true);
    try {
      const status = await getPasswordStatus();
      setUserPassStatus(status);
      if (status?.accessMode) {
        setActiveAccessMode(status.accessMode);
      }
      if (status?.storageThresholds) {
        setStorageThresholds(status.storageThresholds);
        setRedThresholdInput(String(status.storageThresholds.redMaxRemainingPct));
        setYellowThresholdInput(String(status.storageThresholds.yellowMaxRemainingPct));
      }
    } finally {
      setIsLoadingUserPassStatus(false);
    }
  };

  useEffect(() => {
    loadQuota(false);
    loadNodes();
    loadScrapingAntKeys();
    loadAiKeys();
    void loadUserPasswordStatus();

    const handleStorageUpdate = () => {
      setActiveNodeId(getActiveStorageNodeId());
    };
    const handleAuthUpdate = (e: Event) => {
      const detail = (e as CustomEvent<SessionStatus>).detail;
      if (detail?.accessMode) {
        setActiveAccessMode(detail.accessMode);
      }
      if (detail?.storageThresholds) {
        setStorageThresholds(detail.storageThresholds);
      }
    };
    window.addEventListener('xeenaps-storage-quota-updated', handleStorageUpdate);
    window.addEventListener('xeenaps-auth-updated', handleAuthUpdate);
    return () => {
      window.removeEventListener('xeenaps-storage-quota-updated', handleStorageUpdate);
      window.removeEventListener('xeenaps-auth-updated', handleAuthUpdate);
    };
  }, []);

  // ==========================================
  // SCRAPINGANT HANDLERS
  // ==========================================
  const checkSingleKeyUsage = async (keyId: string, keyValue: string) => {
    setLoadingUsageKeyId(keyId);
    try {
      const usage = await checkScrapingAntUsage(keyValue);
      setKeyUsageMap((prev) => ({ ...prev, [keyId]: usage }));
      return usage;
    } catch (err: any) {
      console.warn('ScrapingAnt usage check warning:', err);
    } finally {
      setLoadingUsageKeyId(null);
    }
  };

  const handleTestKeyBeforeSave = async () => {
    if (!keyInput.trim()) {
      showXeenapsToast('warning', 'Please enter a ScrapingAnt API Key first');
      return;
    }

    setIsTestingKey(true);
    setTestedUsageResult(null);
    try {
      const usage = await checkScrapingAntUsage(keyInput.trim());
      setTestedUsageResult(usage);
      showXeenapsToast(
        'success',
        `Connection Valid! Plan: ${usage.plan_name} (${usage.remained_credits} / ${usage.plan_total_credits} credits remaining)`
      );
    } catch (err: any) {
      showXeenapsToast('error', err?.message || 'ScrapingAnt API Key validation failed');
    } finally {
      setIsTestingKey(false);
    }
  };

  const handleSaveScrapingKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!keyInput.trim() || !keyLabelInput.trim()) {
      showXeenapsToast('warning', 'API Key and Label are required');
      return;
    }

    setIsSavingKey(true);
    try {
      const res = await saveScrapingAntKey(
        {
          key_value: keyInput.trim(),
          label: keyLabelInput.trim(),
          notes: keyNotesInput.trim(),
          is_active: keyIsActiveInput,
        },
        'admin-01'
      );

      if (res.success) {
        showXeenapsToast('success', 'ScrapingAnt API Key saved to Supabase');
        setIsAddKeyModalOpen(false);
        setKeyInput('');
        setTestedUsageResult(null);
        await loadScrapingAntKeys();
      } else {
        showXeenapsToast('error', res.error || 'Failed to save key to Supabase');
      }
    } catch {
      showXeenapsToast('error', 'An error occurred while saving the key');
    } finally {
      setIsSavingKey(false);
    }
  };

  const handleSetActiveKey = async (id: string, label: string) => {
    const success = await setActiveScrapingAntKey(id, 'admin-01');
    if (success) {
      showXeenapsToast('success', `Active ScrapingAnt key switched to "${label}"`);
      await loadScrapingAntKeys();
    } else {
      showXeenapsToast('error', 'Failed to switch active key');
    }
  };

  const handleDeleteScrapingKey = async (id: string, label: string) => {
    const confirmed = window.confirm(`Are you sure you want to delete the key "${label}"?`);
    if (!confirmed) return;

    const ok = await deleteScrapingAntKey(id, 'admin-01');
    if (ok) {
      showXeenapsToast('success', `Key "${label}" deleted successfully`);
      await loadScrapingAntKeys();
    } else {
      showXeenapsToast('error', 'Failed to delete key from database');
    }
  };

  // ==========================================
  // AI ROSTER KEY HANDLERS
  // ==========================================
  const handleTestGeminiKeyBeforeSave = async () => {
    if (!geminiKeyInput.trim()) {
      showXeenapsToast('warning', `Please enter the ${modalAiProvider.toUpperCase()} API Key first`);
      return;
    }

    setIsTestingGeminiKey(true);
    setTestedGeminiResult(null);
    try {
      const activeModel = activeSpreadsheetModels[modalAiProvider];
      const res = await testProviderKeyConnection(modalAiProvider, geminiKeyInput.trim(), activeModel);
      setTestedGeminiResult(res);
      if (res.valid) {
        showXeenapsToast('success', res.message);
      } else {
        showXeenapsToast('error', res.message);
      }
    } catch (err: any) {
      showXeenapsToast('error', err?.message || `API Key validation failed`);
    } finally {
      setIsTestingGeminiKey(false);
    }
  };

  const handleSaveGeminiKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!geminiKeyInput.trim() || !geminiLabelInput.trim()) {
      showXeenapsToast('warning', 'API Key and Label are required');
      return;
    }

    setIsSavingGeminiKey(true);
    try {
      const res = await saveProviderKey(
        modalAiProvider,
        {
          key_value: geminiKeyInput.trim(),
          label: geminiLabelInput.trim(),
          notes: geminiNotesInput.trim(),
          is_active: geminiIsActiveInput,
        },
        'admin-01'
      );

      if (res.success) {
        showXeenapsToast('success', `${modalAiProvider.toUpperCase()} API Key saved to Supabase Roster`);
        setIsAddGeminiModalOpen(false);
        setGeminiKeyInput('');
        setTestedGeminiResult(null);
        await loadAiKeys();
      } else {
        showXeenapsToast('error', res.error || 'Failed to save key to Supabase');
      }
    } catch {
      showXeenapsToast('error', 'An error occurred while saving the key');
    } finally {
      setIsSavingGeminiKey(false);
    }
  };

  const handleToggleKeyActive = async (provider: 'gemini' | 'cerebras' | 'glm' | 'groq' | 'openrouter', id: string, currentActive: boolean, label: string) => {
    const success = await toggleProviderKeyActive(provider, id, !currentActive, 'admin-01');
    if (success) {
      showXeenapsToast('success', `Key "${label}" status updated: ${!currentActive ? 'Active in Roster' : 'Disabled'}`);
      await loadAiKeys();
    } else {
      showXeenapsToast('error', 'Failed to update key status');
    }
  };

  const handleSetActiveGeminiKey = async (id: string, label: string) => {
    await handleToggleKeyActive('gemini', id, false, label);
  };

  const handleDeleteGeminiKey = async (id: string, label: string, provider: 'gemini' | 'cerebras' | 'glm' | 'groq' | 'openrouter' = 'gemini') => {
    const confirmed = window.confirm(`Are you sure you want to delete the key "${label}" (${provider.toUpperCase()})?`);
    if (!confirmed) return;

    const ok = await deleteProviderKey(provider, id, 'admin-01');
    if (ok) {
      showXeenapsToast('success', `Key "${label}" deleted successfully`);
      await loadAiKeys();
    } else {
      showXeenapsToast('error', 'Failed to delete key from database');
    }
  };

  const handleDeleteAiKey = (provider: 'gemini' | 'cerebras' | 'glm' | 'groq' | 'openrouter', id: string, label: string) => {
    return handleDeleteGeminiKey(id, label, provider);
  };

  const handleTestExistingKey = async (provider: 'gemini' | 'cerebras' | 'glm' | 'groq' | 'openrouter', keyValue: string, label: string) => {
    try {
      const activeModel = activeSpreadsheetModels[provider];
      showXeenapsToast('info', `Testing connection for key "${label}"...`);
      const res = await testProviderKeyConnection(provider, keyValue, activeModel);
      console.log(`[ApiKeyManagerPage] Test result for ${provider} ("${label}"):`, res);
      if (res.valid) {
        showXeenapsToast('success', res.message);
      } else {
        showXeenapsToast('error', res.message);
      }
    } catch (e: any) {
      console.error(`[ApiKeyManagerPage] Test exception for ${provider}:`, e);
      showXeenapsToast('error', e?.message || 'Connection test failed');
    }
  };

  // ==========================================
  // S3 STORAGE HANDLERS
  // ==========================================
  const handleRefreshQuota = () => {
    loadQuota(true);
    showXeenapsToast('info', 'Checking physical quota directly on Tigris S3 server');
  };

  const handleSetActiveNode = (nodeId: string) => {
    void setActiveStorageNode(nodeId);
    setActiveNodeId(nodeId);
    showXeenapsToast('success', `Active node switched to ${nodeId}`);
  };

  const handleCheckSpecificNodeQuota = async (node: RegisteredStorageNode) => {
    setLoadingNodeQuotaId(node.nodeId);
    try {
      const config: S3NodeConfig = {
        endpoint: node.endpoint,
        bucket: node.bucket,
        region: node.region || 'auto',
        accessKeyId: node.accessKeyId,
        secretAccessKey: node.secretAccessKey,
      };
      const info = await getTigrisStorageQuota(config, true);
      setNodeQuotas((prev) => ({ ...prev, [node.nodeId]: info }));
      if (node.nodeId === 'node-01') {
        setQuotaInfo(info);
      }
      showXeenapsToast('success', `${node.label} quota: ${info.usedFormatted} used (${info.remainingFormatted} remaining)`);
    } catch {
      showXeenapsToast('error', `Failed to check quota for ${node.label}`);
    } finally {
      setLoadingNodeQuotaId(null);
    }
  };

  const handleSaveNodeLimit = async (nodeId: string) => {
    const rawVal = String(nodeLimitGbInputs[nodeId] ?? '').trim();
    const gb = parseFloat(rawVal);
    if (!Number.isFinite(gb) || gb < 0.01) {
      showXeenapsToast('warning', 'Batas kapasitas minimal 0.01 GB');
      return;
    }

    const limitBytes = Math.round(gb * 1_000_000_000);
    setSavingLimitNodeId(nodeId);
    try {
      const res = await updateNodeQuotaLimitInService(nodeId, limitBytes);
      if (res.success && res.quotaInfo) {
        setNodeQuotas((prev) => ({ ...prev, [nodeId]: res.quotaInfo! }));
        if (nodeId === 'node-01') {
          setQuotaInfo(res.quotaInfo);
        }
        await loadNodes();
        showXeenapsToast(
          'success',
          `Batas atas ${nodeId} diperbarui menjadi ${res.quotaInfo.limitFormatted}`
        );
      } else {
        showXeenapsToast('error', res.error || `Gagal memperbarui batas atas ${nodeId}`);
      }
    } finally {
      setSavingLimitNodeId(null);
    }
  };

  const handleDevResetUserPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanNew = resetPasswordInput.trim();
    const cleanConfirm = confirmResetPasswordInput.trim();
    if (cleanNew.length < 4) {
      showXeenapsToast('warning', 'Password baru user minimal 4 karakter.');
      return;
    }
    if (cleanNew !== cleanConfirm) {
      showXeenapsToast('warning', 'Konfirmasi password baru tidak cocok.');
      return;
    }

    setIsResettingUserPass(true);
    try {
      const res = await devResetUserPassword({ newPassword: cleanNew });
      if (res.ok) {
        setResetPasswordInput('');
        setConfirmResetPasswordInput('');
        await loadUserPasswordStatus();
        showXeenapsToast('success', res.message || 'Password user berhasil direset.');
      } else {
        showXeenapsToast('error', res.message || 'Gagal mereset password user.');
      }
    } finally {
      setIsResettingUserPass(false);
    }
  };

  const handleRestoreEnvDefaultPassword = async () => {
    const confirmed = window.confirm(
      'Hapus password ubahan dari database sehingga aplikasi kembali menggunakan password default dari .env?'
    );
    if (!confirmed) return;

    setIsResettingUserPass(true);
    try {
      const res = await devResetUserPassword({ resetToEnvDefault: true });
      if (res.ok) {
        setResetPasswordInput('');
        setConfirmResetPasswordInput('');
        await loadUserPasswordStatus();
        showXeenapsToast('success', res.message || 'Password dikembalikan ke default .env.');
      } else {
        showXeenapsToast('error', res.message || 'Gagal mengembalikan password default.');
      }
    } finally {
      setIsResettingUserPass(false);
    }
  };

  const handleSelectAccessMode = async (mode: AccessMode) => {
    if (isSavingAccessMode || mode === activeAccessMode) return;
    setIsSavingAccessMode(true);
    try {
      const res = await setServerAccessMode(mode);
      if (res.ok && res.accessMode) {
        setActiveAccessMode(res.accessMode);
        showXeenapsToast(
          'success',
          `Access mode changed to ${getAccessModeLabel(res.accessMode)}.`
        );
      } else {
        showXeenapsToast('error', res.message || 'Failed to update access mode.');
      }
    } finally {
      setIsSavingAccessMode(false);
    }
  };

  const handleSaveStorageThresholds = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedRed = Number(redThresholdInput);
    const parsedYellow = Number(yellowThresholdInput);
    if (
      !Number.isFinite(parsedRed) ||
      !Number.isFinite(parsedYellow) ||
      parsedRed < 1 ||
      parsedRed > 80 ||
      parsedYellow <= parsedRed ||
      parsedYellow > 95
    ) {
      showXeenapsToast(
        'warning',
        'Batas Merah harus antara 1–80% dan batas Kuning harus lebih besar dari Merah (maks 95%).'
      );
      return;
    }

    setIsSavingThresholds(true);
    try {
      const res = await setServerStorageThresholds({
        redMaxRemainingPct: Math.round(parsedRed * 10) / 10,
        yellowMaxRemainingPct: Math.round(parsedYellow * 10) / 10,
      });
      if (res.ok && res.thresholds) {
        setStorageThresholds(res.thresholds);
        setRedThresholdInput(String(res.thresholds.redMaxRemainingPct));
        setYellowThresholdInput(String(res.thresholds.yellowMaxRemainingPct));
        showXeenapsToast('success', res.message);
      } else {
        showXeenapsToast('error', res.message);
      }
    } finally {
      setIsSavingThresholds(false);
    }
  };

  const handleResetDefaultThresholds = async () => {
    if (isSavingThresholds) return;
    setIsSavingThresholds(true);
    try {
      const res = await setServerStorageThresholds(DEFAULT_STORAGE_THRESHOLDS);
      if (res.ok && res.thresholds) {
        setStorageThresholds(res.thresholds);
        setRedThresholdInput(String(res.thresholds.redMaxRemainingPct));
        setYellowThresholdInput(String(res.thresholds.yellowMaxRemainingPct));
        showXeenapsToast('success', 'Kriteria indikator dikembalikan ke default (Merah ≤ 10%, Kuning < 30%).');
      } else {
        showXeenapsToast('error', res.message);
      }
    } finally {
      setIsSavingThresholds(false);
    }
  };

  const handleDeleteNode = async (nodeId: string) => {
    if (nodeId === 'node-01') {
      showXeenapsToast('error', 'Primary environment node cannot be deleted');
      return;
    }
    const confirmed = window.confirm(`Are you sure you want to delete storage node ${nodeId}?`);
    if (!confirmed) return;

    const ok = await deleteStorageNodeFromSupabase(nodeId);
    if (ok) {
      showXeenapsToast('success', `Node ${nodeId} deleted successfully`);
      loadNodes();
    } else {
      showXeenapsToast('error', `Failed to delete node ${nodeId}`);
    }
  };

  const handleTestNewNodeConnection = async () => {
    if (!endpointInput || !bucketInput || !accessKeyInput || !secretKeyInput) {
      showXeenapsToast('warning', 'Please fill in endpoint, bucket, access key, and secret key');
      return;
    }

    setIsTestingPing(true);
    try {
      const testConfig: S3NodeConfig = {
        endpoint: endpointInput.trim().replace(/\/$/, ''),
        bucket: bucketInput.trim(),
        region: regionInput.trim() || 'auto',
        accessKeyId: accessKeyInput.trim(),
        secretAccessKey: secretKeyInput.trim(),
      };

      const testUrl = `${testConfig.endpoint}/${testConfig.bucket}?list-type=2`;
      const headers = await signS3Request('GET', testUrl, testConfig, null);
      const res = await fetch(testUrl, { method: 'GET', headers });

      if (res.ok) {
        showXeenapsToast('success', 'S3 connection test succeeded! Bucket is accessible.');
      } else {
        showXeenapsToast('error', `Connection test failed (HTTP ${res.status}). Check bucket or credentials.`);
      }
    } catch (err: any) {
      showXeenapsToast('error', `Connection failed: ${err?.message || 'Network error'}`);
    } finally {
      setIsTestingPing(false);
    }
  };

  const handleSaveNewNode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nodeIdInput || !labelInput || !endpointInput || !bucketInput || !accessKeyInput || !secretKeyInput) {
      showXeenapsToast('warning', 'All required fields must be filled');
      return;
    }

    const parsedLimitGb = parseFloat(quotaLimitGbInput);
    const quotaLimitBytes =
      Number.isFinite(parsedLimitGb) && parsedLimitGb >= 0.01
        ? Math.round(parsedLimitGb * 1_000_000_000)
        : STORAGE_LOCK_BYTES;

    setIsSavingNode(true);
    try {
      const res = await saveStorageNodeToSupabase({
        nodeId: nodeIdInput.trim(),
        label: labelInput.trim(),
        provider: providerInput,
        endpoint: endpointInput.trim(),
        bucket: bucketInput.trim(),
        region: regionInput.trim(),
        accessKeyId: accessKeyInput.trim(),
        secretAccessKey: secretKeyInput.trim(),
        quotaLimitBytes,
        notes: notesInput.trim(),
      });

      if (res.success) {
        showXeenapsToast('success', 'New storage node saved with AES-256 encryption');
        setIsAddNodeModalOpen(false);
        setBucketInput('');
        setAccessKeyInput('');
        setSecretKeyInput('');
        setQuotaLimitGbInput('4.5');
        setNotesInput('');
        loadNodes();
      } else {
        showXeenapsToast('error', res.error || 'Failed to save node to Supabase');
      }
    } catch {
      showXeenapsToast('error', 'An error occurred while saving the node');
    } finally {
      setIsSavingNode(false);
    }
  };

  return (
    <div className="w-full max-w-5xl mx-auto p-4 md:p-6 space-y-6">
      {/* Header Halaman */}
      <div className="border-b border-slate-200 pb-4">
        <h1 className="text-xl md:text-2xl font-bold text-slate-800">
          Pusat Integrasi Kunci API & Penyimpanan
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Kelola Kunci API Web Scraper (ScrapingAnt) untuk ekstraksi web anti-bot, serta konfigurasi multi-node storage sharding S3 Tigris.
        </p>
      </div>

      {/* Tab Navigation */}
      <div className="flex items-center gap-2 border-b border-slate-200 overflow-x-auto">
        <button
          type="button"
          onClick={() => setActiveTab('SCRAPINGANT')}
          className={`inline-flex items-center gap-2 px-4 py-2.5 text-xs md:text-sm font-semibold border-b-2 transition whitespace-nowrap shrink-0 cursor-pointer ${
            activeTab === 'SCRAPINGANT'
              ? 'border-sky-700 text-sky-700 bg-sky-50/50'
              : 'border-transparent text-slate-500 hover:text-slate-800 hover:border-slate-300'
          }`}
        >
          <Globe className="w-4 h-4" />
          Kunci API ScrapingAnt (Web Extractor)
          {scrapingAntKeys.length > 0 && (
            <span className="bg-sky-100 text-sky-800 text-xs px-2 py-0.5 rounded-full font-bold">
              {scrapingAntKeys.length}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('S3_STORAGE')}
          className={`inline-flex items-center gap-2 px-4 py-2.5 text-xs md:text-sm font-semibold border-b-2 transition whitespace-nowrap shrink-0 cursor-pointer ${
            activeTab === 'S3_STORAGE'
              ? 'border-sky-700 text-sky-700 bg-sky-50/50'
              : 'border-transparent text-slate-500 hover:text-slate-800 hover:border-slate-300'
          }`}
        >
          <Database className="w-4 h-4" />
          Node Penyimpanan S3 & Kuota Tigris
          {registeredNodes.length > 0 && (
            <span className="bg-slate-100 text-slate-700 text-xs px-2 py-0.5 rounded-full font-bold">
              {registeredNodes.length}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('AI_IMAGE')}
          className={`inline-flex items-center gap-2 px-4 py-2.5 text-xs md:text-sm font-semibold border-b-2 transition whitespace-nowrap shrink-0 cursor-pointer ${
            activeTab === 'AI_IMAGE'
              ? 'border-sky-700 text-sky-700 bg-sky-50/50'
              : 'border-transparent text-slate-500 hover:text-slate-800 hover:border-slate-300'
          }`}
        >
          <Wand2 className="w-4 h-4" />
          Generasi Gambar AI & Kunci Gemini
          <span className="bg-emerald-100 text-emerald-800 text-xs px-2 py-0.5 rounded-full font-bold">
            Gratis
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('DB_SYNC')}
          className={`inline-flex items-center gap-2 px-4 py-2.5 text-xs md:text-sm font-semibold border-b-2 transition whitespace-nowrap shrink-0 cursor-pointer ${
            activeTab === 'DB_SYNC'
              ? 'border-sky-700 text-sky-700 bg-sky-50/50'
              : 'border-transparent text-slate-500 hover:text-slate-800 hover:border-slate-300'
          }`}
        >
          <Server className="w-4 h-4" />
          Database Sync
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('PUSH_NOTIF')}
          className={`inline-flex items-center gap-2 px-4 py-2.5 text-xs md:text-sm font-semibold border-b-2 transition whitespace-nowrap shrink-0 cursor-pointer ${
            activeTab === 'PUSH_NOTIF'
              ? 'border-sky-700 text-sky-700 bg-sky-50/50'
              : 'border-transparent text-slate-500 hover:text-slate-800 hover:border-slate-300'
          }`}
        >
          <Bell className="w-4 h-4" />
          Push Notification
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('USER_ACCESS')}
          className={`inline-flex items-center gap-2 px-4 py-2.5 text-xs md:text-sm font-semibold border-b-2 transition whitespace-nowrap shrink-0 cursor-pointer ${
            activeTab === 'USER_ACCESS'
              ? 'border-sky-700 text-sky-700 bg-sky-50/50'
              : 'border-transparent text-slate-500 hover:text-slate-800 hover:border-slate-300'
          }`}
        >
          <KeyRound className="w-4 h-4" />
          Access Mode & User Access
          <span className="bg-sky-100 text-sky-800 text-xs px-2 py-0.5 rounded-full font-semibold">
            {getAccessModeLabel(activeAccessMode)}
          </span>
        </button>
      </div>

      {/* ========================================================================= */}
      {/* TAB 1: SCRAPINGANT API KEYS                                               */}
      {/* ========================================================================= */}
      {activeTab === 'SCRAPINGANT' && (
        <div className="space-y-6">
          {/* Info Banner */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-base font-bold text-slate-800">
                    ScrapingAnt Web Extraction Engine
                  </span>
                  <span className="bg-emerald-100 text-emerald-800 text-xs font-semibold px-2 py-0.5 rounded-full flex items-center gap-1">
                    <ShieldCheck className="w-3 h-3" /> Anti-Bot & JS Renderer
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-1">
                  Digunakan untuk mengekstrak isi teks penuh dari artikel web publik, melewati proteksi Cloudflare/CAPTCHA, dan merender Single Page Application (SPA).
                </p>
              </div>

              <div className="flex items-center gap-2">
                <a
                  href="https://scrapingant.com"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium rounded-lg transition"
                >
                  Buka Dashboard ScrapingAnt <ExternalLink className="w-3 h-3" />
                </a>
                <button
                  type="button"
                  onClick={() => setIsAddKeyModalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-sky-700 hover:bg-sky-800 text-white text-xs font-medium rounded-lg transition shadow-sm cursor-pointer"
                >
                  <Key className="w-3.5 h-3.5" /> + Tambah API Key
                </button>
              </div>
            </div>

            {/* List of ScrapingAnt Keys */}
            {isLoadingScrapingKeys ? (
              <div className="text-center py-8 text-xs text-slate-500">
                Memuat daftar kunci API dari Supabase...
              </div>
            ) : scrapingAntKeys.length === 0 ? (
              <div className="text-center py-10 bg-slate-50 rounded-xl border border-dashed border-slate-300 p-6 space-y-3">
                <Globe className="w-8 h-8 text-slate-400 mx-auto" />
                <h3 className="text-sm font-bold text-slate-700">
                  Belum Ada API Key ScrapingAnt yang Terdaftar
                </h3>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  Dapatkan API Key gratis (10.000 credits/bulan) dari <a href="https://scrapingant.com" target="_blank" rel="noreferrer" className="text-sky-700 underline font-medium">scrapingant.com</a>, lalu masukkan kunci di sini untuk mengaktifkan ekstraksi artikel web anti-bot.
                </p>
                <button
                  type="button"
                  onClick={() => setIsAddKeyModalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-sky-700 hover:bg-sky-800 text-white text-xs font-medium rounded-lg transition cursor-pointer"
                >
                  + Daftarkan API Key Sekarang
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {scrapingAntKeys.map((keyItem) => {
                  const usage = keyUsageMap[keyItem.id];
                  const isLoadingUsage = loadingUsageKeyId === keyItem.id;
                  const maskedKey = keyItem.key_value
                    ? `${keyItem.key_value.slice(0, 6)}••••••••••••${keyItem.key_value.slice(-4)}`
                    : '••••••••••••••••';

                  return (
                    <div
                      key={keyItem.id}
                      className={`rounded-xl border p-4 space-y-3 transition ${
                        keyItem.is_active
                          ? 'border-sky-500 bg-sky-50/30 ring-1 ring-sky-400'
                          : 'border-slate-200 bg-slate-50/50 hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-bold text-slate-800">{keyItem.label}</span>
                            {keyItem.is_active && (
                              <span className="bg-sky-600 text-white text-xs font-semibold px-2 py-0.5 rounded-full flex items-center gap-1">
                                <Check className="w-3 h-3" /> Kunci Aktif
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-500 font-mono mt-0.5">{maskedKey}</p>
                        </div>

                        {!keyItem.is_active && (
                          <button
                            type="button"
                            onClick={() => handleSetActiveKey(keyItem.id, keyItem.label)}
                            className="text-xs bg-white border border-slate-300 hover:border-sky-500 text-slate-700 hover:text-sky-700 px-2.5 py-1 rounded-full transition cursor-pointer font-medium"
                          >
                            Jadikan Kunci Aktif
                          </button>
                        )}
                      </div>

                      {/* Quota & Credits Breakdown */}
                      {usage ? (
                        <div className="space-y-1.5 bg-white p-3 rounded-lg border border-slate-100">
                          <div className="flex items-center justify-between text-xs">
                            <span className="text-slate-600 font-medium">
                              Plan: <strong className="text-slate-800">{usage.plan_name}</strong>
                            </span>
                            <span className="text-emerald-700 font-bold">
                              {usage.remained_credits.toLocaleString()} / {usage.plan_total_credits.toLocaleString()} Credits
                            </span>
                          </div>

                          <div className="w-full bg-slate-100 rounded-full h-2 overflow-hidden border border-slate-200">
                            <div
                              className={`h-full transition-all duration-300 ${
                                (usage.percentage || 0) >= 90
                                  ? 'bg-rose-500'
                                  : (usage.percentage || 0) >= 75
                                  ? 'bg-amber-500'
                                  : 'bg-emerald-500'
                              }`}
                              style={{ width: `${Math.min(100, usage.percentage || 0)}%` }}
                            />
                          </div>

                          <div className="flex items-center justify-between text-[0.6875rem] text-slate-400">
                            <span>Pemakaian: {usage.percentage}%</span>
                            {usage.end_date && (
                              <span>Reset: {new Date(usage.end_date).toLocaleDateString()}</span>
                            )}
                          </div>
                        </div>
                      ) : (
                        <div className="bg-white p-2.5 rounded-lg border border-slate-100 flex items-center justify-between">
                          <span className="text-xs text-slate-500">Status kuota belum diperiksa</span>
                          <button
                            type="button"
                            onClick={() => checkSingleKeyUsage(keyItem.id, keyItem.key_value)}
                            disabled={isLoadingUsage}
                            className="inline-flex items-center gap-1 text-xs text-sky-700 hover:text-sky-800 font-medium hover:underline cursor-pointer"
                          >
                            <RefreshCw className={`w-3 h-3 ${isLoadingUsage ? 'animate-spin' : ''}`} />
                            {isLoadingUsage ? 'Memeriksa...' : 'Cek Sisa Kredit'}
                          </button>
                        </div>
                      )}

                      {keyItem.notes && (
                        <p className="text-xs text-slate-500 italic">
                          Catatan: {keyItem.notes}
                        </p>
                      )}

                      <div className="flex items-center justify-between pt-1 border-t border-slate-100/80">
                        <button
                          type="button"
                          onClick={() => checkSingleKeyUsage(keyItem.id, keyItem.key_value)}
                          disabled={isLoadingUsage}
                          className="inline-flex items-center gap-1 text-xs text-slate-600 hover:text-sky-700 font-medium cursor-pointer"
                        >
                          <RefreshCw className={`w-3 h-3 ${isLoadingUsage ? 'animate-spin' : ''}`} />
                          Audit Ulang Kredit
                        </button>

                        <button
                          type="button"
                          onClick={() => handleDeleteScrapingKey(keyItem.id, keyItem.label)}
                          className="inline-flex items-center gap-1 text-xs text-rose-600 hover:text-rose-800 font-medium hover:underline cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" /> Hapus
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 2: S3 STORAGE MULTI-NODE & TIGRIS                                     */}
      {/* ========================================================================= */}
      {activeTab === 'S3_STORAGE' && (
        <div className="space-y-6">
          {/* Kartu Status Kuota Node #1 (Primary) */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-base font-bold text-slate-800">
                    Node #1 (Tigris Primary .ENV)
                  </span>
                  <span className="bg-emerald-100 text-emerald-800 text-xs font-semibold px-2 py-0.5 rounded-full">
                    Primary
                  </span>
                  {activeNodeId === 'node-01' && (
                    <span className="bg-sky-100 text-sky-800 text-xs font-semibold px-2 py-0.5 rounded-full">
                      Target Upload Aktif
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500 mt-0.5 font-mono">
                  {primaryConfig ? `${primaryConfig.endpoint}/${primaryConfig.bucket}` : 'Kredensial .env belum lengkap'}
                </p>
              </div>

              <button
                type="button"
                onClick={handleRefreshQuota}
                disabled={isLoadingQuota}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium rounded-lg transition disabled:opacity-50 cursor-pointer"
              >
                {isLoadingQuota ? 'Memindai Server...' : 'Periksa Sisa Kuota Fisik'}
              </button>
            </div>

            {/* Progress Bar Kuota */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-600">
                  Kapasitas Terpakai: <strong className="text-slate-800">{quotaInfo?.usedFormatted || '0 B'}</strong>
                </span>
                <span className="font-medium text-slate-600">
                  Batas Aman Node:{' '}
                  <strong className="text-slate-800">
                    {quotaInfo?.limitFormatted || formatDecimalBytes(STORAGE_LOCK_BYTES)}
                  </strong>
                </span>
              </div>

              {/* Visual Progress Bar */}
              <div className="w-full bg-slate-100 rounded-full h-3 overflow-hidden border border-slate-200">
                <div
                  className={`h-full transition-all duration-500 ${
                    quotaInfo?.isFull
                      ? 'bg-rose-500'
                      : quotaInfo?.isNearLimit
                      ? 'bg-amber-500'
                      : 'bg-emerald-500'
                  }`}
                  style={{ width: `${Math.min(100, quotaInfo?.percentage || 0)}%` }}
                />
              </div>

              <div className="flex items-center justify-between text-xs text-slate-500 pt-1">
                <span>
                  Tersisa:{' '}
                  <strong className="text-emerald-700 font-semibold">
                    {quotaInfo?.remainingFormatted || formatDecimalBytes(STORAGE_LOCK_BYTES)}
                  </strong>
                </span>
                <span>
                  Total File Fisik: <strong className="text-slate-700">{quotaInfo?.fileCount || 0} Berkas</strong>
                </span>
                <span>
                  Persentase: <strong className="text-slate-700">{quotaInfo?.percentage || 0}%</strong>
                </span>
              </div>
            </div>

            {/* Pengaturan Limit Atas Node #1 (GB) */}
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="text-xs font-bold text-slate-800">
                  Pengaturan Limit Maksimal Node #1 (GB)
                </p>
                <p className="text-[0.6875rem] text-slate-500">
                  Atur batas atas kapasitas penyimpanan untuk Node #1.
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <input
                  type="number"
                  step="0.1"
                  min="0.1"
                  value={nodeLimitGbInputs['node-01'] ?? '4.5'}
                  onChange={(e) =>
                    setNodeLimitGbInputs((prev) => ({
                      ...prev,
                      'node-01': e.target.value,
                    }))
                  }
                  className="w-24 text-xs px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-semibold text-slate-800 focus:outline-none focus:border-sky-500"
                />
                <span className="text-xs font-semibold text-slate-500">GB</span>
                <button
                  type="button"
                  disabled={savingLimitNodeId === 'node-01'}
                  onClick={() => void handleSaveNodeLimit('node-01')}
                  className="px-3 py-1.5 bg-sky-700 hover:bg-sky-800 text-white text-xs font-semibold rounded-lg transition disabled:opacity-50 cursor-pointer"
                >
                  {savingLimitNodeId === 'node-01' ? 'Menyimpan...' : 'Simpan Limit'}
                </button>
              </div>
            </div>

            {/* Status Alert jika mendekati penuh */}
            {quotaInfo?.isNearLimit && !quotaInfo?.isFull && (
              <div className="bg-amber-50 border border-amber-200 text-amber-800 text-xs rounded-lg p-3">
                Peringatan: Kapasitas Node #1 sudah mencapai ambang peringatan dari batas {quotaInfo.limitFormatted}. Disarankan menyiapkan Node Ekspansi atau menaikkan limit node.
              </div>
            )}

            {quotaInfo?.isFull && (
              <div className="bg-rose-50 border border-rose-200 text-rose-800 text-xs rounded-lg p-3">
                Perhatian: Kapasitas Node #1 telah mencapai batas maksimal ({quotaInfo.limitFormatted}). Gunakan Node Ekspansi atau tingkatkan limit untuk mencegah kegagalan simpan.
              </div>
            )}
          </div>

          {/* Kriteria Warna Indikator Kapasitas Storage (Hijau / Kuning / Merah) */}
          <form
            onSubmit={handleSaveStorageThresholds}
            className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-4"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-base font-bold text-slate-800">
                  Kriteria Warna Indikator Storage (Hijau / Kuning / Merah)
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Tentukan ambang batas <strong>sisa kapasitas (%)</strong> keseluruhan untuk menentukan warna progress bar header, warning icon, dan grafik Capacity.
                </p>
              </div>
              <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 shrink-0">
                Aktif: Merah ≤ {storageThresholds.redMaxRemainingPct}% · Kuning &lt; {storageThresholds.yellowMaxRemainingPct}%
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="rounded-xl border border-rose-200 bg-rose-50/40 p-3.5 space-y-2">
                <div className="flex items-center gap-2">
                  <span className="w-3 h-3 rounded-full bg-rose-500 shrink-0" />
                  <label className="text-xs font-bold text-rose-800">
                    Kriteria Merah / Kritis (Sisa ≤ % ini)
                  </label>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    step="0.5"
                    min="1"
                    max="80"
                    value={redThresholdInput}
                    onChange={(e) => setRedThresholdInput(e.target.value)}
                    className="w-24 text-sm px-2.5 py-1.5 border border-rose-200 rounded-lg bg-white font-semibold text-slate-800 focus:outline-none focus:border-rose-500"
                  />
                  <span className="text-xs font-semibold text-slate-600">% sisa storage (Default: 10%)</span>
                </div>
              </div>

              <div className="rounded-xl border border-amber-200 bg-amber-50/40 p-3.5 space-y-2">
                <div className="flex items-center gap-2">
                  <span className="w-3 h-3 rounded-full bg-amber-500 shrink-0" />
                  <label className="text-xs font-bold text-amber-800">
                    Kriteria Kuning / Peringatan (Sisa &lt; % ini)
                  </label>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    step="0.5"
                    min="2"
                    max="95"
                    value={yellowThresholdInput}
                    onChange={(e) => setYellowThresholdInput(e.target.value)}
                    className="w-24 text-sm px-2.5 py-1.5 border border-amber-200 rounded-lg bg-white font-semibold text-slate-800 focus:outline-none focus:border-amber-500"
                  />
                  <span className="text-xs font-semibold text-slate-600">% sisa storage (Default: 30%)</span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs">
              <span className="font-semibold text-slate-600 mr-1">Simulasi Zona:</span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 font-semibold">
                <span className="w-2 h-2 rounded-full bg-emerald-600" />
                Hijau: ≥ {Number(yellowThresholdInput) || storageThresholds.yellowMaxRemainingPct}% sisa
              </span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-100 text-amber-800 font-semibold">
                <span className="w-2 h-2 rounded-full bg-amber-600" />
                Kuning: &gt;{Number(redThresholdInput) || storageThresholds.redMaxRemainingPct}% – &lt;{Number(yellowThresholdInput) || storageThresholds.yellowMaxRemainingPct}% sisa
              </span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-rose-100 text-rose-800 font-semibold">
                <span className="w-2 h-2 rounded-full bg-rose-600" />
                Merah: ≤ {Number(redThresholdInput) || storageThresholds.redMaxRemainingPct}% sisa
              </span>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                disabled={isSavingThresholds}
                onClick={() => void handleResetDefaultThresholds()}
                className="px-3.5 py-1.5 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-lg transition disabled:opacity-50 cursor-pointer"
              >
                Reset Default (10% / 30%)
              </button>
              <button
                type="submit"
                disabled={isSavingThresholds}
                className="px-4 py-1.5 bg-sky-700 hover:bg-sky-800 text-white text-xs font-semibold rounded-lg transition shadow-sm disabled:opacity-50 cursor-pointer"
              >
                {isSavingThresholds ? 'Menyimpan...' : 'Simpan Kriteria Warna'}
              </button>
            </div>
          </form>

          {/* Daftar Multi-Node & Node Ekspansi (#2, #3, dst.) */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-base font-bold text-slate-800">
                  Roster Storage Node (Smart Multi-Node Auto-Failover)
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Upload memprioritaskan node <strong>Aktif</strong> terlebih dahulu. Jika mencapai batas limit (GB) yang Anda atur atau ruang tidak mencukupi, sistem otomatis berpindah berurutan ke node berikutnya yang masih memiliki ruang. File lama tetap terbaca dari node asalnya.
                </p>
              </div>

              <button
                type="button"
                onClick={() => setIsAddNodeModalOpen(true)}
                className="inline-flex items-center justify-center px-3.5 py-1.5 bg-sky-700 hover:bg-sky-800 text-white text-xs font-medium rounded-lg transition shadow-sm cursor-pointer"
              >
                + Tambah Storage Node Ekspansi
              </button>
            </div>

            {/* Daftar Kartu Node */}
            {isLoadingNodes ? (
              <div className="text-center py-8 text-xs text-slate-500">
                Memuat daftar storage node...
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {registeredNodes.map((node) => {
                  const isCurrentActive = activeNodeId === node.nodeId;
                  const isPrimary = node.nodeId === 'node-01';

                  return (
                    <div
                      key={node.nodeId}
                      className={`rounded-xl border p-4 space-y-3 transition ${
                        isCurrentActive
                          ? 'border-sky-500 bg-sky-50/30 ring-1 ring-sky-400'
                          : 'border-slate-200 bg-slate-50/50 hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-bold text-slate-800">{node.label}</span>
                            <span className="text-xs font-mono bg-slate-200 text-slate-700 px-1.5 py-0.5 rounded">
                              {node.nodeId}
                            </span>
                          </div>
                          <p className="text-xs text-slate-500 mt-0.5">{node.provider}</p>
                        </div>

                        <div className="flex items-center gap-1.5">
                          {isCurrentActive ? (
                            <span className="text-xs bg-sky-600 text-white font-semibold px-2 py-0.5 rounded-full">
                              Aktif
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleSetActiveNode(node.nodeId)}
                              className="text-xs bg-white border border-slate-300 hover:border-sky-500 text-slate-700 hover:text-sky-700 px-2 py-0.5 rounded-full transition cursor-pointer"
                            >
                              Pilih Node Ini
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="text-xs space-y-1 bg-white p-2.5 rounded-lg border border-slate-100 font-mono text-slate-600">
                        <div>
                          <span className="text-slate-400">Endpoint: </span>
                          {node.endpoint}
                        </div>
                        <div>
                          <span className="text-slate-400">Bucket: </span>
                          <strong className="text-slate-700">{node.bucket}</strong>
                        </div>
                        <div>
                          <span className="text-slate-400">Batas Kuota: </span>
                          <strong className="text-slate-700">
                            {nodeQuotas[node.nodeId]?.limitFormatted ||
                              formatDecimalBytes(node.quotaLimitBytes)}
                          </strong>
                        </div>
                      </div>

                      {/* Pengaturan Limit Maksimal Per Node */}
                      <div className="bg-white p-2.5 rounded-lg border border-slate-100 flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-600">
                          Set Limit (GB):
                        </span>
                        <div className="flex items-center gap-1.5">
                          <input
                            type="number"
                            step="0.1"
                            min="0.1"
                            value={
                              nodeLimitGbInputs[node.nodeId] ??
                              formatBytesToGbInput(node.quotaLimitBytes)
                            }
                            onChange={(e) =>
                              setNodeLimitGbInputs((prev) => ({
                                ...prev,
                                [node.nodeId]: e.target.value,
                              }))
                            }
                            className="w-20 text-xs px-2 py-1 border border-slate-300 rounded-md font-semibold text-slate-800 focus:outline-none focus:border-sky-500"
                          />
                          <button
                            type="button"
                            disabled={savingLimitNodeId === node.nodeId}
                            onClick={() => void handleSaveNodeLimit(node.nodeId)}
                            className="px-2.5 py-1 bg-sky-700 hover:bg-sky-800 text-white text-xs font-semibold rounded-md transition disabled:opacity-50 cursor-pointer"
                          >
                            {savingLimitNodeId === node.nodeId ? '...' : 'Simpan'}
                          </button>
                        </div>
                      </div>

                      {/* Indikator Kuota Spesifik Node */}
                      {nodeQuotas[node.nodeId] ? (
                        <div className="space-y-1.5 bg-white p-2.5 rounded-lg border border-slate-100">
                          <div className="flex items-center justify-between text-xs">
                            <span className="text-slate-600">
                              Terpakai: <strong className="text-slate-800">{nodeQuotas[node.nodeId].usedFormatted}</strong>
                            </span>
                            <span className="text-slate-600">
                              Sisa: <strong className="text-emerald-700">{nodeQuotas[node.nodeId].remainingFormatted}</strong>
                            </span>
                          </div>
                          <div className="w-full bg-slate-100 rounded-full h-2 overflow-hidden border border-slate-200">
                            <div
                              className={`h-full transition-all duration-300 ${
                                nodeQuotas[node.nodeId].isFull
                                  ? 'bg-rose-500'
                                  : nodeQuotas[node.nodeId].isNearLimit
                                  ? 'bg-amber-500'
                                  : 'bg-emerald-500'
                              }`}
                              style={{ width: `${Math.min(100, nodeQuotas[node.nodeId].percentage)}%` }}
                            />
                          </div>
                          <div className="flex items-center justify-between text-[0.6875rem] text-slate-400">
                            <span>{nodeQuotas[node.nodeId].fileCount} Berkas</span>
                            <span>{nodeQuotas[node.nodeId].percentage}% Terpakai</span>
                          </div>
                        </div>
                      ) : (
                        <div className="pt-1">
                          <button
                            type="button"
                            onClick={() => handleCheckSpecificNodeQuota(node)}
                            disabled={loadingNodeQuotaId === node.nodeId}
                            className="text-xs text-sky-700 hover:text-sky-800 font-medium hover:underline cursor-pointer"
                          >
                            {loadingNodeQuotaId === node.nodeId ? 'Memindai Server...' : 'Audit Kuota Fisik Node Ini'}
                          </button>
                        </div>
                      )}

                      {node.notes && (
                        <p className="text-xs text-slate-500 italic">
                          Catatan: {node.notes}
                        </p>
                      )}

                      {!isPrimary && (
                        <div className="flex items-center justify-end pt-1">
                          <button
                            type="button"
                            onClick={() => handleDeleteNode(node.nodeId)}
                            className="text-xs text-rose-600 hover:text-rose-800 font-medium hover:underline cursor-pointer"
                          >
                            Hapus Node
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 3: GENERASI GAMBAR AI & KUNCI GEMINI IMAGEN                            */}
      {/* ========================================================================= */}
      {activeTab === 'AI_IMAGE' && (
        <div className="space-y-6">
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-base font-bold text-slate-800">
                    Engine Generasi Gambar AI & Multi-Fallback
                  </span>
                  <span className="bg-emerald-100 text-emerald-800 text-xs font-semibold px-2 py-0.5 rounded-full flex items-center gap-1">
                    <ShieldCheck className="w-3 h-3" /> Imagen 3 + FLUX.1 Unlimited
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-1">
                  Sistem generasi gambar AI otomatis menggunakan server-side Gemini AI serta sistem auto-fallback Pollinations FLUX.1 gratis tanpa batas.
                </p>
              </div>

              <Link
                to="/sandbox/image-gen"
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-sky-700 hover:bg-sky-800 text-white text-xs font-medium rounded-lg transition shadow-sm cursor-pointer"
              >
                <Wand2 className="w-3.5 h-3.5" /> Buka Sandbox Generasi Gambar
              </Link>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
              {/* Card Engine #1: Gemini Imagen */}
              <div className="rounded-xl border border-sky-500 bg-sky-50/30 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4 text-amber-500" /> Engine Utama: Google Gemini
                  </span>
                  <span className="bg-sky-600 text-white text-[0.625rem] font-bold px-2 py-0.5 rounded-full">
                    BYOK Active
                  </span>
                </div>
                <p className="text-xs text-slate-600">
                  Menghasilkan gambar ilmiah, diagram vektor, dan ilustrasi akademis menggunakan model <code className="font-mono text-slate-800 bg-white px-1.5 py-0.5 rounded border border-slate-200 font-bold">{activeGeminiModel}</code> (Kolom A: <code className="font-mono text-sky-700 font-bold">GeminiImage</code>).
                </p>
                <div className="bg-white p-2.5 rounded-lg border border-slate-200 text-xs text-slate-700 space-y-1">
                  <div className="flex items-center justify-between">
                    <span>Model Aktif:</span>
                    <strong className="text-sky-800 font-mono">{activeGeminiModel}</strong>
                  </div>
                  <div className="flex items-center justify-between">
                    <span>Kunci Roster Utama:</span>
                    <strong className="text-emerald-700">
                      {geminiKeys.find(k => k.is_active)?.label || 'Bawaan Environment (.env)'}
                    </strong>
                  </div>
                  <div className="flex items-center justify-between text-[0.6875rem] text-slate-500">
                    <span>Total Kunci Roster:</span>
                    <span>{geminiKeys.length} Kunci Terdaftar</span>
                  </div>
                </div>
              </div>

              {/* Card Engine #2: Pollinations FLUX.1 */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
                    <ImageIcon className="w-4 h-4 text-sky-700" /> Engine Cadangan: Pollinations FLUX.1
                  </span>
                  <span className="bg-emerald-100 text-emerald-800 text-[0.625rem] font-bold px-2 py-0.5 rounded-full">
                    Unlimited Free
                  </span>
                </div>
                <p className="text-xs text-slate-600">
                  Mesin cadangan otomatis tanpa batas kuota harian (*Zero Friction REST Endpoint*). Aktif seketika bila Imagen 3 mengalami rate limit atau kendala jaringan.
                </p>
                <div className="bg-white p-2.5 rounded-lg border border-slate-200 text-xs text-slate-700 space-y-1">
                  <div className="flex items-center justify-between">
                    <span>Status Koneksi REST:</span>
                    <strong className="text-emerald-700">Ready 24/7</strong>
                  </div>
                  <div className="flex items-center justify-between text-[0.6875rem] text-slate-500">
                    <span>API Key Required:</span>
                    <span>Tidak Perlu (Free Unlimited)</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Sub-Card: Spreadsheet AI Model Sync */}
            <div className="mt-4 pt-4 border-t border-slate-100 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                    <Globe className="w-3.5 h-3.5 text-sky-700" /> Konfigurasi Nama Model AI dari Google Spreadsheet
                  </h3>
                  <p className="text-[0.6875rem] text-slate-500">
                    Sistem membaca Kolom A (<code className="font-mono font-bold">GeminiImage</code>) dan mengambil nama model dari Kolom B.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={spreadsheetUrlInput}
                    onChange={(e) => setSpreadsheetUrlInput(e.target.value)}
                    placeholder="URL Google Sheet / CSV Publik"
                    className="text-xs px-3 py-1.5 rounded-lg border border-slate-200 w-64 focus:outline-none focus:border-sky-500"
                  />
                  <button
                    type="button"
                    onClick={handleSyncSpreadsheetModel}
                    disabled={isSyncingSpreadsheet}
                    className="inline-flex items-center gap-1 px-3 py-1.5 bg-slate-800 hover:bg-slate-900 text-white text-xs font-semibold rounded-lg transition disabled:opacity-50 cursor-pointer"
                  >
                    <RefreshCw className={`w-3 h-3 ${isSyncingSpreadsheet ? 'animate-spin' : ''}`} />
                    Sync
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Roster Kunci API Multi-Provider (BYOK - Supabase) */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-base font-bold text-slate-800">
                  Roster Kunci API AI (Multi-Key Rotation)
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Daftar Kunci API pribadi di Supabase (<code className="font-mono bg-slate-100 px-1 py-0.5 rounded">app_api_keys</code>). Kunci aktif digilir otomatis (roster) dan beralih otomatis jika terkena rate limit (429).
                </p>
              </div>

              <button
                type="button"
                onClick={() => {
                  setModalAiProvider(selectedAiProvider);
                  setGeminiLabelInput(`Kunci ${selectedAiProvider.toUpperCase()} Utama`);
                  setIsAddGeminiModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-sky-700 hover:bg-sky-800 text-white text-xs font-medium rounded-lg transition shadow-sm cursor-pointer"
              >
                <Key className="w-3.5 h-3.5" /> + Tambah Kunci {selectedAiProvider.toUpperCase()}
              </button>
            </div>

            {/* Provider Selector Tabs */}
            <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 pb-2">
              {(['gemini', 'cerebras', 'glm', 'groq', 'openrouter'] as const).map((prov) => {
                const count = (aiProviderKeys[prov] || []).length;
                const provLabels: Record<string, string> = {
                  gemini: 'Google Gemini',
                  cerebras: 'Cerebras Inference (LPU)',
                  glm: 'Zhipu / GLM (Z.AI)',
                  groq: 'Groq Cloud (LPU)',
                  openrouter: 'OpenRouter',
                };
                return (
                  <button
                    key={prov}
                    type="button"
                    onClick={() => setSelectedAiProvider(prov)}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition flex items-center gap-1.5 ${
                      selectedAiProvider === prov
                        ? 'bg-sky-700 text-white shadow-sm'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    <span>{provLabels[prov]}</span>
                    <span className={`text-[0.625rem] px-1.5 py-0.2 rounded-full font-bold ${
                      selectedAiProvider === prov ? 'bg-sky-800 text-white' : 'bg-slate-200 text-slate-700'
                    }`}>
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Spreadsheet Model Info Bar */}
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs text-slate-700 flex flex-col gap-2">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-slate-800">Model Aktif (Spreadsheet Kolom B):</span>
                  {(activeSpreadsheetRosters[selectedAiProvider] || []).length > 0 ? (
                    (activeSpreadsheetRosters[selectedAiProvider] || []).map((modelName, idx) => (
                      <code
                        key={`${selectedAiProvider}-${modelName}-${idx}`}
                        className={`font-mono px-2 py-0.5 rounded border text-xs ${
                          idx === 0
                            ? 'bg-white border-sky-300 font-bold text-sky-800'
                            : 'bg-slate-100 border-slate-300 font-medium text-slate-700'
                        }`}
                      >
                        {`#${idx + 1} ${modelName}`}
                      </code>
                    ))
                  ) : (
                    <code className="font-mono bg-white px-2 py-0.5 rounded border border-slate-300 font-bold text-sky-800">
                      {activeSpreadsheetModels[selectedAiProvider] || '(Belum disetel di Kolom B)'}
                    </code>
                  )}
                </div>
                <span className="text-xs text-slate-500 shrink-0">
                  Single Source of Truth: Google Spreadsheet
                </span>
              </div>
            </div>

            {isLoadingGeminiKeys ? (
              <div className="text-center py-8 text-xs text-slate-500">
                Memuat Roster Kunci API {selectedAiProvider.toUpperCase()} dari Supabase...
              </div>
            ) : (aiProviderKeys[selectedAiProvider] || []).length === 0 ? (
              <div className="text-center py-8 bg-slate-50 rounded-xl border border-dashed border-slate-300 p-5 space-y-2">
                <Key className="w-6 h-6 text-slate-400 mx-auto" />
                <h3 className="text-xs font-bold text-slate-700">
                  Belum Ada Kunci {selectedAiProvider.toUpperCase()} di Roster Supabase
                </h3>
                <p className="text-xs text-slate-500 max-w-sm mx-auto">
                  Belum ada Kunci API terdaftar di database untuk provider ini. Silakan daftarkan satu atau lebih kunci pribadi Anda di sini untuk rotasi otomatis dan failover.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setModalAiProvider(selectedAiProvider);
                    setGeminiLabelInput(`Kunci ${selectedAiProvider.toUpperCase()} Utama`);
                    setIsAddGeminiModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-sky-700 hover:bg-sky-800 text-white text-xs font-medium rounded-lg transition cursor-pointer"
                >
                  + Daftarkan Kunci {selectedAiProvider.toUpperCase()} Baru
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {(aiProviderKeys[selectedAiProvider] || []).map((keyItem) => {
                  const maskedKey = keyItem.key_value
                    ? `${keyItem.key_value.slice(0, 6)}••••••••••••${keyItem.key_value.slice(-4)}`
                    : '••••••••••••••••';

                  return (
                    <div
                      key={keyItem.id}
                      className={`rounded-xl border p-4 space-y-3 transition ${
                        keyItem.is_active
                          ? 'border-sky-500 bg-sky-50/30 ring-1 ring-sky-400'
                          : 'border-slate-200 bg-slate-50/50 hover:bg-slate-50 opacity-80'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-bold text-slate-800">{keyItem.label}</span>
                            {keyItem.is_active ? (
                              <span className="bg-emerald-600 text-white text-[0.6875rem] font-semibold px-2 py-0.5 rounded-full flex items-center gap-1">
                                <Check className="w-3 h-3" /> Kunci Roster Aktif
                              </span>
                            ) : (
                              <span className="bg-slate-200 text-slate-600 text-[0.6875rem] font-medium px-2 py-0.5 rounded-full">
                                Nonaktif (Dilewati Roster)
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-500 font-mono mt-0.5">{maskedKey}</p>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleToggleKeyActive(selectedAiProvider, keyItem.id, keyItem.is_active ?? true, keyItem.label)}
                          className={`text-xs px-2.5 py-1 rounded-full transition cursor-pointer font-medium border ${
                            keyItem.is_active
                              ? 'bg-white border-slate-300 text-slate-600 hover:bg-slate-100'
                              : 'bg-sky-600 border-sky-600 text-white hover:bg-sky-700'
                          }`}
                        >
                          {keyItem.is_active ? 'Nonaktifkan' : 'Aktifkan di Roster'}
                        </button>
                      </div>

                      {keyItem.notes && (
                        <p className="text-xs text-slate-500 italic">
                          Catatan: {keyItem.notes}
                        </p>
                      )}

                      <div className="flex items-center justify-between pt-1 border-t border-slate-100/80">
                        <span className="text-[0.6875rem] text-slate-400 font-mono">
                          Provider: {selectedAiProvider}
                        </span>

                        <div className="flex items-center gap-3">
                          <button
                            type="button"
                            onClick={() => handleTestExistingKey(selectedAiProvider, keyItem.key_value, keyItem.label)}
                            className="inline-flex items-center gap-1 text-xs text-sky-700 hover:text-sky-900 font-medium hover:underline cursor-pointer"
                          >
                            <RefreshCw className="w-3 h-3" /> Uji Koneksi
                          </button>

                          <button
                            type="button"
                            onClick={() => handleDeleteAiKey(selectedAiProvider, keyItem.id, keyItem.label)}
                            className="inline-flex items-center gap-1 text-xs text-rose-600 hover:text-rose-800 font-medium hover:underline cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" /> Hapus
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 4: ONE-CLICK DATABASE SCHEMA SYNC                                     */}
      {/* ========================================================================= */}
      {activeTab === 'DB_SYNC' && <DatabaseSyncPanel />}

      {/* ========================================================================= */}
      {/* TAB 5: DAILY PUSH NOTIFICATION BRIEFING                                   */}
      {/* ========================================================================= */}
      {activeTab === 'PUSH_NOTIF' && <PushNotificationPanel />}

      {/* ========================================================================= */}
      {/* TAB 6: DEVELOPER ACCESS MODE & USER PASSWORD RESET                        */}
      {/* ========================================================================= */}
      {activeTab === 'USER_ACCESS' && (
        <div className="space-y-6">
          {/* Access Mode Tier Configuration */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-base font-bold text-slate-800">
                    Access Mode Configuration
                  </span>
                  <span className="bg-sky-100 text-sky-800 text-xs font-semibold px-2.5 py-0.5 rounded-full">
                    Active: {getAccessModeLabel(activeAccessMode)}
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-1">
                  Atur paket modul yang aktif pada aplikasi ini. Modul yang tidak termasuk dalam paket tetap dapat dibuka untuk melihat Guided Tour dan tombol Upgrade, sementara Profile dan App Tour selalu terbuka untuk semua mode.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void loadUserPasswordStatus()}
                disabled={isLoadingUserPassStatus || isSavingAccessMode}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium rounded-lg transition cursor-pointer shrink-0"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${
                    isLoadingUserPassStatus || isSavingAccessMode ? 'animate-spin' : ''
                  }`}
                />
                Refresh Status
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {(
                [
                  {
                    mode: 'basic' as AccessMode,
                    title: 'Basic',
                    subtitle: 'Fondasi literasi & catatan',
                    modules: [
                      'Dashboard',
                      'Featured',
                      'Library',
                      'Folders',
                      'Find Literature',
                      'Notebook',
                    ],
                  },
                  {
                    mode: 'plus' as AccessMode,
                    title: 'Plus',
                    subtitle: 'Semua fitur Basic ditambah riset',
                    modules: [
                      'Semua akses Basic',
                      'Literature Review',
                      'Brainstorming',
                      'Research',
                      'Publication',
                    ],
                  },
                  {
                    mode: 'pro' as AccessMode,
                    title: 'Pro',
                    subtitle: 'Akses penuh seluruh ekosistem',
                    modules: [
                      'Semua akses Plus',
                      'Teaching',
                      'Question Bank',
                      'Activities',
                      'CV Generator',
                    ],
                  },
                ]
              ).map((tier) => {
                const isSelected = activeAccessMode === tier.mode;
                return (
                  <div
                    key={tier.mode}
                    className={`rounded-xl border p-4 flex flex-col justify-between gap-4 transition ${
                      isSelected
                        ? 'border-sky-600 bg-sky-50/40 ring-1 ring-sky-500'
                        : 'border-slate-200 bg-slate-50/50 hover:bg-white'
                    }`}
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h3 className="text-sm font-bold text-slate-800">
                            {tier.title}
                          </h3>
                          <p className="text-xs text-slate-500 mt-0.5">
                            {tier.subtitle}
                          </p>
                        </div>
                        {isSelected && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 text-emerald-800 px-2 py-0.5 text-xs font-semibold shrink-0">
                            <Check className="w-3 h-3" />
                            Aktif
                          </span>
                        )}
                      </div>

                      <ul className="space-y-1.5 text-xs text-slate-600">
                        {tier.modules.map((modName) => (
                          <li key={modName} className="flex items-center gap-1.5">
                            <Check className="w-3.5 h-3.5 text-sky-700 shrink-0" />
                            <span>{modName}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <button
                      type="button"
                      disabled={isSelected || isSavingAccessMode}
                      onClick={() => void handleSelectAccessMode(tier.mode)}
                      className={`w-full min-h-10 px-3 py-2 rounded-lg text-xs font-semibold transition ${
                        isSelected
                          ? 'bg-emerald-600 text-white cursor-default'
                          : 'bg-sky-700 hover:bg-sky-800 text-white cursor-pointer disabled:opacity-50'
                      }`}
                    >
                      {isSelected
                        ? 'Mode Aktif'
                        : isSavingAccessMode
                        ? 'Menyimpan...'
                        : `Aktifkan ${tier.title}`}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-base font-bold text-slate-800">
                    Manajemen Akses & Reset Password User
                  </span>
                  <span className="bg-sky-100 text-sky-800 text-xs font-semibold px-2 py-0.5 rounded-full">
                    Developer Control
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-1">
                  Reset password user ketika pengguna lupa password ubahannya, atau kembalikan ke password default bawaan server (.env).
                </p>
              </div>
              <button
                type="button"
                onClick={() => void loadUserPasswordStatus()}
                disabled={isLoadingUserPassStatus}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium rounded-lg transition cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isLoadingUserPassStatus ? 'animate-spin' : ''}`} />
                Refresh Status
              </button>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1">
                <p className="text-xs font-bold text-slate-700">Status Password User Saat Ini</p>
                <p className="text-xs text-slate-500">
                  {userPassStatus?.hasCustomPassword
                    ? 'User sudah menggunakan password ubahan/reset di database. Password default (.env) sedang nonaktif untuk login user.'
                    : 'Belum ada password ubahan di database. User login menggunakan password default dari .env.'}
                </p>
              </div>
              <span
                className={`shrink-0 px-3 py-1 rounded-full text-xs font-bold ${
                  userPassStatus?.hasCustomPassword
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-amber-100 text-amber-800'
                }`}
              >
                {userPassStatus?.hasCustomPassword ? 'Custom / Reset DB Active' : 'Default .ENV Active'}
              </span>
            </div>

            <form onSubmit={handleDevResetUserPassword} className="space-y-4 max-w-md">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Password Baru untuk User *
                </label>
                <input
                  type="password"
                  value={resetPasswordInput}
                  onChange={(e) => setResetPasswordInput(e.target.value)}
                  placeholder="Masukkan password pengganti (min. 4 karakter)..."
                  required
                  className="w-full text-sm px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-sky-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Konfirmasi Password Baru *
                </label>
                <input
                  type="password"
                  value={confirmResetPasswordInput}
                  onChange={(e) => setConfirmResetPasswordInput(e.target.value)}
                  placeholder="Ulangi password pengganti..."
                  required
                  className="w-full text-sm px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-sky-500"
                />
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="submit"
                  disabled={isResettingUserPass}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-sky-700 hover:bg-sky-800 text-white text-xs font-semibold rounded-lg transition shadow-sm disabled:opacity-50 cursor-pointer"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  {isResettingUserPass ? 'Menyimpan...' : 'Set / Reset Password User'}
                </button>

                {userPassStatus?.hasCustomPassword && (
                  <button
                    type="button"
                    disabled={isResettingUserPass}
                    onClick={() => void handleRestoreEnvDefaultPassword()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-lg transition disabled:opacity-50 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Kembalikan ke Default .ENV
                  </button>
                )}
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 1: TAMBAH SCRAPINGANT API KEY                                       */}
      {/* ========================================================================= */}
      {isAddKeyModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl max-w-lg w-full max-h-modal overflow-y-auto p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-800">
                  Tambah API Key ScrapingAnt Baru
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Kunci API akan disimpan di database Supabase tabel <code className="font-mono bg-slate-100 px-1 py-0.5 rounded">app_api_keys</code>.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsAddKeyModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 text-lg leading-none cursor-pointer"
              >
                &times;
              </button>
            </div>

            <form onSubmit={handleSaveScrapingKey} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  API Key ScrapingAnt *
                </label>
                <input
                  type="text"
                  value={keyInput}
                  onChange={(e) => {
                    setKeyInput(e.target.value);
                    setTestedUsageResult(null);
                  }}
                  placeholder="e.g. 5a1b2c3d4e5f6g7h8i9j..."
                  required
                  className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-sky-500 font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Label / Nama Akun *
                </label>
                <input
                  type="text"
                  value={keyLabelInput}
                  onChange={(e) => setKeyLabelInput(e.target.value)}
                  placeholder="e.g. ScrapingAnt Free Tier (Email 1)"
                  required
                  className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-sky-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Catatan Tambahan (Opsional)
                </label>
                <input
                  type="text"
                  value={keyNotesInput}
                  onChange={(e) => setKeyNotesInput(e.target.value)}
                  placeholder="e.g. Kuota 10.000 credits reset tanggal 1 setiap bulan"
                  className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-sky-500"
                />
              </div>

              <div className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  id="keyIsActiveCheckbox"
                  checked={keyIsActiveInput}
                  onChange={(e) => setKeyIsActiveInput(e.target.checked)}
                  className="rounded border-slate-300 text-sky-600 focus:ring-sky-500"
                />
                <label htmlFor="keyIsActiveCheckbox" className="text-xs text-slate-700 font-medium">
                  Jadikan sebagai API Key Aktif untuk Ekstraksi Web
                </label>
              </div>

              {/* Status Uji Validasi */}
              {testedUsageResult && (
                <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-3 text-xs space-y-1 text-emerald-800">
                  <div className="font-bold flex items-center gap-1">
                    <Check className="w-3.5 h-3.5" /> Kunci Valid dan Terhubung!
                  </div>
                  <div>Plan: <strong>{testedUsageResult.plan_name}</strong></div>
                  <div>
                    Sisa Kredit: <strong>{testedUsageResult.remained_credits.toLocaleString()}</strong> dari {testedUsageResult.plan_total_credits.toLocaleString()} credits
                  </div>
                </div>
              )}

              <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={handleTestKeyBeforeSave}
                  disabled={isTestingKey || isSavingKey}
                  className="inline-flex items-center gap-1.5 text-xs px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium rounded-lg transition disabled:opacity-50 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isTestingKey ? 'animate-spin' : ''}`} />
                  {isTestingKey ? 'Menguji API...' : 'Uji Validasi Kunci'}
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsAddKeyModalOpen(false)}
                    className="text-xs px-3 py-2 bg-white border border-slate-300 text-slate-700 font-medium rounded-lg hover:bg-slate-50 transition cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={isSavingKey}
                    className="text-xs px-4 py-2 bg-sky-700 hover:bg-sky-800 text-white font-medium rounded-lg transition shadow-sm disabled:opacity-50 cursor-pointer"
                  >
                    {isSavingKey ? 'Menyimpan...' : 'Simpan Kunci ke Supabase'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 2: TAMBAH S3 STORAGE NODE                                           */}
      {/* ========================================================================= */}
      {isAddNodeModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl max-w-lg w-full max-h-modal overflow-y-auto p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-800">
                  Tambah Node Penyimpanan S3 Baru
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Kredensial S3 akan dienkripsi client-side menggunakan AES-256-GCM sebelum disimpan.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsAddNodeModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 text-lg leading-none cursor-pointer"
              >
                &times;
              </button>
            </div>

            <form onSubmit={handleSaveNewNode} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    ID Node *
                  </label>
                  <input
                    type="text"
                    value={nodeIdInput}
                    onChange={(e) => setNodeIdInput(e.target.value)}
                    placeholder="e.g. node-02"
                    required
                    className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-sky-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Provider
                  </label>
                  <select
                    value={providerInput}
                    onChange={(e) => setProviderInput(e.target.value as any)}
                    className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-sky-500 bg-white"
                  >
                    <option value="TIGRIS_S3">Tigris S3 (5 GB Free)</option>
                    <option value="B2_S3">Backblaze B2 (10 GB Free)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Label Tampilan Node *
                </label>
                <input
                  type="text"
                  value={labelInput}
                  onChange={(e) => setLabelInput(e.target.value)}
                  placeholder="e.g. Tigris Akun Kedua"
                  required
                  className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-sky-500"
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Endpoint S3 *
                  </label>
                  <input
                    type="text"
                    value={endpointInput}
                    onChange={(e) => setEndpointInput(e.target.value)}
                    placeholder="https://t3.storage.dev"
                    required
                    className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-sky-500 font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Region
                  </label>
                  <input
                    type="text"
                    value={regionInput}
                    onChange={(e) => setRegionInput(e.target.value)}
                    placeholder="auto"
                    className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-sky-500 font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nama Bucket S3 (Private) *
                </label>
                <input
                  type="text"
                  value={bucketInput}
                  onChange={(e) => setBucketInput(e.target.value)}
                  placeholder="nama-bucket-anda"
                  required
                  className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-sky-500 font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Access Key ID *
                </label>
                <input
                  type="text"
                  value={accessKeyInput}
                  onChange={(e) => setAccessKeyInput(e.target.value)}
                  placeholder="tid_..."
                  required
                  className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-sky-500 font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Secret Access Key *
                </label>
                <input
                  type="password"
                  value={secretKeyInput}
                  onChange={(e) => setSecretKeyInput(e.target.value)}
                  placeholder="tsec_..."
                  required
                  className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-sky-500 font-mono"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Batas Maksimal Kuota (GB) *
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min="0.1"
                    value={quotaLimitGbInput}
                    onChange={(e) => setQuotaLimitGbInput(e.target.value)}
                    placeholder="4.5"
                    required
                    className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-sky-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Catatan Tambahan (Opsional)
                  </label>
                  <input
                    type="text"
                    value={notesInput}
                    onChange={(e) => setNotesInput(e.target.value)}
                    placeholder="Akun Tigris cadangan email kedua"
                    className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-sky-500"
                  />
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={handleTestNewNodeConnection}
                  disabled={isTestingPing || isSavingNode}
                  className="text-xs px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium rounded-lg transition disabled:opacity-50 cursor-pointer"
                >
                  {isTestingPing ? 'Menguji...' : 'Uji Validasi Koneksi S3'}
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsAddNodeModalOpen(false)}
                    className="text-xs px-3 py-2 bg-white border border-slate-300 text-slate-700 font-medium rounded-lg hover:bg-slate-50 transition cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={isSavingNode}
                    className="text-xs px-4 py-2 bg-sky-700 hover:bg-sky-800 text-white font-medium rounded-lg transition shadow-sm disabled:opacity-50 cursor-pointer"
                  >
                    {isSavingNode ? 'Menyimpan...' : 'Simpan Node (Terenkripsi AES-256)'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* ========================================================================= */}
      {/* MODAL 3: TAMBAH KUNCI API AI (GEMINI, GROQ, OPENROUTER)                   */}
      {/* ========================================================================= */}
      {isAddGeminiModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl max-w-lg w-full max-h-modal overflow-y-auto p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-800">
                  Tambah Kunci API {modalAiProvider.toUpperCase()} ke Roster
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Kunci API akan disimpan di database Supabase tabel <code className="font-mono bg-slate-100 px-1 py-0.5 rounded">app_api_keys</code> (provider: <code className="font-mono text-slate-700">{modalAiProvider}</code>).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsAddGeminiModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 text-lg leading-none cursor-pointer"
              >
                &times;
              </button>
            </div>

            <form onSubmit={handleSaveGeminiKey} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Penyedia AI (Provider) *
                </label>
                <select
                  value={modalAiProvider}
                  onChange={(e) => {
                    const nextProv = e.target.value as 'gemini' | 'cerebras' | 'glm' | 'groq' | 'openrouter';
                    setModalAiProvider(nextProv);
                    setGeminiLabelInput(`Kunci ${nextProv.toUpperCase()} Utama`);
                    setTestedGeminiResult(null);
                  }}
                  className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-sky-500 bg-white"
                >
                  <option value="gemini">Google Gemini (Free 15 RPM / BYOK)</option>
                  <option value="cerebras">Cerebras Inference (1M Free Tokens/Day)</option>
                  <option value="glm">Zhipu / GLM (Z.AI - Free 200K / Concurrency = 1)</option>
                  <option value="groq">Groq Cloud (LPU - Free Open Source)</option>
                  <option value="openrouter">OpenRouter (Free Multi-Model)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  API Key {modalAiProvider.toUpperCase()} *
                </label>
                <input
                  type="text"
                  value={geminiKeyInput}
                  onChange={(e) => {
                    setGeminiKeyInput(e.target.value);
                    setTestedGeminiResult(null);
                  }}
                  placeholder={
                    modalAiProvider === 'gemini'
                      ? 'AIzaSy...'
                      : modalAiProvider === 'glm'
                      ? 'Z.AI / BigModel API Key...'
                      : modalAiProvider === 'groq'
                      ? 'gsk_...'
                      : 'sk-or-v1-...'
                  }
                  required
                  className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-sky-500 font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Label / Nama Kunci *
                </label>
                <input
                  type="text"
                  value={geminiLabelInput}
                  onChange={(e) => setGeminiLabelInput(e.target.value)}
                  placeholder={`e.g. Kunci ${modalAiProvider.toUpperCase()} Utama (Akun 1)`}
                  required
                  className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-sky-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Catatan Tambahan (Opsional)
                </label>
                <input
                  type="text"
                  value={geminiNotesInput}
                  onChange={(e) => setGeminiNotesInput(e.target.value)}
                  placeholder={`e.g. Digunakan untuk roster rotasi ${modalAiProvider.toUpperCase()}`}
                  className="w-full text-xs px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-sky-500"
                />
              </div>

              <div className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  id="geminiIsActiveCheckbox"
                  checked={geminiIsActiveInput}
                  onChange={(e) => setGeminiIsActiveInput(e.target.checked)}
                  className="rounded border-slate-300 text-sky-600 focus:ring-sky-500"
                />
                <label htmlFor="geminiIsActiveCheckbox" className="text-xs text-slate-700 font-medium">
                  Jadikan sebagai Kunci {modalAiProvider.toUpperCase()} Aktif di Roster
                </label>
              </div>

              {/* Status Uji Validasi */}
              {testedGeminiResult && (
                <div className={`border rounded-lg p-3 text-xs space-y-1 ${
                  testedGeminiResult.valid 
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800' 
                    : 'bg-rose-50 border-rose-200 text-rose-800'
                }`}>
                  <div className="font-bold flex items-center gap-1">
                    {testedGeminiResult.valid ? <Check className="w-3.5 h-3.5" /> : null}
                    {testedGeminiResult.message}
                  </div>
                </div>
              )}

              <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={handleTestGeminiKeyBeforeSave}
                  disabled={isTestingGeminiKey || isSavingGeminiKey}
                  className="inline-flex items-center gap-1.5 text-xs px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium rounded-lg transition disabled:opacity-50 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isTestingGeminiKey ? 'animate-spin' : ''}`} />
                  {isTestingGeminiKey ? 'Menguji API...' : 'Uji Validasi Kunci'}
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsAddGeminiModalOpen(false)}
                    className="text-xs px-3 py-2 bg-white border border-slate-300 text-slate-700 font-medium rounded-lg hover:bg-slate-50 transition cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={isSavingGeminiKey}
                    className="text-xs px-4 py-2 bg-sky-700 hover:bg-sky-800 text-white font-medium rounded-lg transition shadow-sm disabled:opacity-50 cursor-pointer"
                  >
                    {isSavingGeminiKey ? 'Menyimpan...' : 'Simpan Kunci ke Supabase'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default ApiKeyManagerPage;
