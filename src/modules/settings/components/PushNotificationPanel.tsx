import React, { useState, useEffect, useCallback } from 'react';
import {
  Bell,
  BellOff,
  CheckCircle2,
  Clock,
  RefreshCw,
  Send,
  AlertCircle,
  Globe,
  Copy,
  Check,
  ShieldCheck,
  ExternalLink,
  X,
} from 'lucide-react';
import {
  PushNotificationStatus,
  fetchPushNotificationStatus,
  isPushSupportedInBrowser,
  subscribeCurrentBrowserForDailyPush,
  updateDailyPushSchedule,
  unsubscribeCurrentBrowserFromPush,
  sendTestPushNotification,
  triggerPushDispatchCheck,
} from '@logic/services/pushNotificationService';
import { showXeenapsToast } from '@logic/utils/toastUtils';

const PUSH_PREF_LOCAL_KEY = 'xeenaps_push_schedule_cache';

interface LocalSchedulePref {
  hour: number;
  minute: number;
  dummyMode: boolean;
}

const getLocalSchedulePref = (): LocalSchedulePref | null => {
  try {
    const raw = localStorage.getItem(PUSH_PREF_LOCAL_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (typeof parsed?.hour === 'number' && typeof parsed?.minute === 'number') {
      return {
        hour: parsed.hour,
        minute: parsed.minute,
        dummyMode: Boolean(parsed.dummyMode),
      };
    }
  } catch (_) {}
  return null;
};

const setLocalSchedulePref = (h: number, m: number, dummyMode: boolean) => {
  try {
    localStorage.setItem(
      PUSH_PREF_LOCAL_KEY,
      JSON.stringify({ hour: h, minute: m, dummyMode })
    );
  } catch (_) {}
};

const COMMON_TIMEZONES = [
  'Asia/Jakarta',
  'Asia/Makassar',
  'Asia/Jayapura',
  'Asia/Singapore',
  'Asia/Tokyo',
  'Europe/London',
  'America/New_York',
  'UTC',
];

const formatTimeOption = (h: number, m: number): string => {
  const paddedH = String(h).padStart(2, '0');
  const paddedM = String(m).padStart(2, '0');
  return `${paddedH}:${paddedM}`;
};

interface TimePickerModalProps {
  isOpen: boolean;
  onClose: () => void;
  hour: number;
  minute: number;
  onApply: (h: number, m: number) => void;
}

const TimePickerModal: React.FC<TimePickerModalProps> = ({
  isOpen,
  onClose,
  hour,
  minute,
  onApply,
}) => {
  const [selectedHour, setSelectedHour] = useState<number>(hour);
  const [selectedMinute, setSelectedMinute] = useState<number>(minute);

  useEffect(() => {
    if (isOpen) {
      setSelectedHour(hour);
      setSelectedMinute(minute);
    }
  }, [isOpen, hour, minute]);

  if (!isOpen) return null;

  const handleApply = () => {
    onApply(selectedHour, selectedMinute);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-sm w-full p-5 space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-sky-900 shrink-0" />
            <div>
              <h3 className="text-sm font-bold text-slate-800">Pilih Waktu Pengiriman</h3>
              <p className="text-xs text-slate-500">Format 24 jam (HH:mm)</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 flex items-center justify-between gap-3">
          <span className="text-xs font-semibold text-slate-600">Waktu Dipilih</span>
          <div className="flex items-center gap-2">
            <span className="text-lg font-extrabold font-mono text-sky-900">
              {formatTimeOption(selectedHour, selectedMinute)}
            </span>
            <input
              type="time"
              step="60"
              value={formatTimeOption(selectedHour, selectedMinute)}
              onChange={(e) => {
                if (!e.target.value) return;
                const [h, m] = e.target.value.split(':').map(Number);
                if (!Number.isNaN(h)) setSelectedHour(Math.min(23, Math.max(0, h)));
                if (!Number.isNaN(m)) setSelectedMinute(Math.min(59, Math.max(0, m)));
              }}
              className="text-xs font-mono font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg px-2 py-1 cursor-pointer"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <p className="text-xs font-bold text-slate-700 mb-1.5 text-center">
              Jam (00 - 23)
            </p>
            <div className="max-h-48 overflow-y-auto space-y-1 p-1 bg-slate-50 border border-slate-200 rounded-xl">
              {Array.from({ length: 24 }, (_, h) => (
                <button
                  key={h}
                  type="button"
                  onClick={() => setSelectedHour(h)}
                  className={`w-full py-1.5 rounded-lg text-xs font-mono font-bold transition cursor-pointer text-center ${
                    selectedHour === h
                      ? 'bg-sky-900 text-white'
                      : 'text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {String(h).padStart(2, '0')}
                </button>
              ))}
            </div>
          </div>

          <div>
            <p className="text-xs font-bold text-slate-700 mb-1.5 text-center">
              Menit (00 - 59)
            </p>
            <div className="max-h-48 overflow-y-auto space-y-1 p-1 bg-slate-50 border border-slate-200 rounded-xl">
              {Array.from({ length: 60 }, (_, m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setSelectedMinute(m)}
                  className={`w-full py-1.5 rounded-lg text-xs font-mono font-bold transition cursor-pointer text-center ${
                    selectedMinute === m
                      ? 'bg-sky-900 text-white'
                      : 'text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {String(m).padStart(2, '0')}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 rounded-xl border border-slate-200 hover:bg-slate-100 text-slate-700 text-xs font-semibold transition cursor-pointer"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={handleApply}
            className="px-4 py-2 rounded-xl bg-sky-900 hover:bg-sky-950 text-white text-xs font-bold transition cursor-pointer"
          >
            Terapkan Waktu
          </button>
        </div>
      </div>
    </div>
  );
};

export const PushNotificationPanel: React.FC = () => {
  const browserSupported = isPushSupportedInBrowser();
  const isIframe = typeof window !== 'undefined' && window.self !== window.top;
  const isPreviewDomain =
    typeof window !== 'undefined' && window.location.hostname.startsWith('ais-dev-');
  const detectedTz =
    typeof Intl !== 'undefined'
      ? Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Jakarta'
      : 'Asia/Jakarta';

  const [status, setStatus] = useState<PushNotificationStatus | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isWorking, setIsWorking] = useState<boolean>(false);
  const [isTesting, setIsTesting] = useState<boolean>(false);
  const [isSimulatingCron, setIsSimulatingCron] = useState<boolean>(false);
  const [lastSimulationInfo, setLastSimulationInfo] = useState<string>('');

  const [enabled, setEnabled] = useState<boolean>(true);
  const initialLocalPref = getLocalSchedulePref();
  const [preferredHour, setPreferredHour] = useState<number>(initialLocalPref?.hour ?? 8);
  const [preferredMinute, setPreferredMinute] = useState<number>(initialLocalPref?.minute ?? 0);
  const [dummyMode, setDummyMode] = useState<boolean>(initialLocalPref?.dummyMode ?? false);
  const [timezone, setTimezone] = useState<string>(detectedTz);
  const [copiedCron, setCopiedCron] = useState<boolean>(false);
  const [isTimeModalOpen, setIsTimeModalOpen] = useState<boolean>(false);

  const loadStatus = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await fetchPushNotificationStatus();
      setStatus(res);
      setEnabled(Boolean(res.enabled));

      const localPref = getLocalSchedulePref();
      const targetHour =
        typeof res.preferredHour === 'number' && Number.isFinite(res.preferredHour)
          ? res.preferredHour
          : localPref?.hour ?? 8;
      const targetMinute =
        typeof res.preferredMinute === 'number' && Number.isFinite(res.preferredMinute)
          ? res.preferredMinute
          : localPref?.minute ?? 0;
      const targetDummy =
        typeof res.dummyMode === 'boolean' ? res.dummyMode : localPref?.dummyMode ?? false;

      const safeH = Math.min(23, Math.max(0, targetHour));
      const safeM = Math.min(59, Math.max(0, targetMinute));

      setPreferredHour(safeH);
      setPreferredMinute(safeM);
      setDummyMode(targetDummy);
      setLocalSchedulePref(safeH, safeM, targetDummy);

      if (res.timezone) setTimezone(res.timezone);
    } catch (err: any) {
      showXeenapsToast('error', err?.message || 'Failed to load push notification status.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const persistSchedule = async (params: {
    nextEnabled: boolean;
    nextHour: number;
    nextMinute: number;
    nextDummyMode: boolean;
    nextTimezone: string;
    resetDispatchLock?: boolean;
    toastMessage?: string;
  }) => {
    setIsWorking(true);
    try {
      setLocalSchedulePref(params.nextHour, params.nextMinute, params.nextDummyMode);
      await updateDailyPushSchedule({
        enabled: params.nextEnabled,
        preferredHour: params.nextHour,
        preferredMinute: params.nextMinute,
        dummyMode: params.nextDummyMode,
        timezone: params.nextTimezone.trim() || detectedTz,
        resetDispatchLock: params.resetDispatchLock,
      });
      showXeenapsToast(
        'success',
        params.toastMessage ||
          `Jadwal disimpan (${formatTimeOption(params.nextHour, params.nextMinute)} ${params.nextTimezone}).`
      );
      await loadStatus();
    } catch (err: any) {
      showXeenapsToast('error', err?.message || 'Gagal menyimpan jadwal notifikasi.');
    } finally {
      setIsWorking(false);
    }
  };

  const handleSubscribe = async () => {
    if (!status?.publicKey) {
      showXeenapsToast('warning', 'VAPID Public Key belum siap. Sinkronkan schema database terlebih dahulu.');
      return;
    }
    setIsWorking(true);
    try {
      setLocalSchedulePref(preferredHour, preferredMinute, dummyMode);
      const res = await subscribeCurrentBrowserForDailyPush({
        publicKey: status.publicKey,
        preferredHour,
        preferredMinute,
        dummyMode,
        timezone,
        enabled,
      });
      if (res.ok) {
        showXeenapsToast('success', res.message || 'Browser berhasil didaftarkan untuk notifikasi harian.');
        await loadStatus();
      } else {
        showXeenapsToast('warning', res.message);
      }
    } catch (err: any) {
      showXeenapsToast('error', err?.message || 'Gagal mendaftarkan browser.');
    } finally {
      setIsWorking(false);
    }
  };

  const handleSaveSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    await persistSchedule({
      nextEnabled: enabled,
      nextHour: preferredHour,
      nextMinute: preferredMinute,
      nextDummyMode: dummyMode,
      nextTimezone: timezone,
      resetDispatchLock: dummyMode,
    });
  };

  const handleApplyTimeFromModal = async (nextH: number, nextM: number) => {
    setPreferredHour(nextH);
    setPreferredMinute(nextM);
    await persistSchedule({
      nextEnabled: enabled,
      nextHour: nextH,
      nextMinute: nextM,
      nextDummyMode: dummyMode,
      nextTimezone: timezone,
      resetDispatchLock: true,
      toastMessage: `Waktu pengiriman diperbarui ke ${formatTimeOption(nextH, nextM)} (${timezone}).`,
    });
  };

  const handleToggleDummyMode = async () => {
    const nextDummy = !dummyMode;
    setDummyMode(nextDummy);
    await persistSchedule({
      nextEnabled: enabled,
      nextHour: preferredHour,
      nextMinute: preferredMinute,
      nextDummyMode: nextDummy,
      nextTimezone: timezone,
      resetDispatchLock: nextDummy,
      toastMessage: nextDummy
        ? 'Dummy Mode ON — siap uji coba jadwal cron dengan pesan tanggal hari ini.'
        : 'Dummy Mode OFF — kembali ke mode jadwal harian normal.',
    });
  };

  const handleUnsubscribe = async () => {
    setIsWorking(true);
    try {
      await unsubscribeCurrentBrowserFromPush();
      showXeenapsToast('info', 'Push notifications unsubscribed on this browser.');
      await loadStatus();
    } catch (err: any) {
      showXeenapsToast('error', err?.message || 'Failed to unsubscribe browser.');
    } finally {
      setIsWorking(false);
    }
  };

  const handleTestPush = async () => {
    setIsTesting(true);
    try {
      const res = await sendTestPushNotification(timezone);
      showXeenapsToast(res.ok ? 'success' : 'warning', res.message);
    } catch (err: any) {
      showXeenapsToast('error', err?.message || 'Test push notification failed.');
    } finally {
      setIsTesting(false);
    }
  };

  const handleSimulateCron = async () => {
    setIsSimulatingCron(true);
    try {
      const res = await triggerPushDispatchCheck();
      if (res.dispatched > 0) {
        const msg = `Jadwal cocok! Terkirim ${res.notificationsSent || res.dispatched} notifikasi ke ${res.dispatched} device.`;
        setLastSimulationInfo(msg);
        showXeenapsToast('success', msg);
        await loadStatus();
      } else {
        const msg =
          res.message ||
          `Belum terkirim (skipped: ${res.skipped}). Pastikan waktu saat ini >= ${formatTimeOption(preferredHour, preferredMinute)} dan status Enabled.`;
        setLastSimulationInfo(msg);
        showXeenapsToast('info', msg);
      }
    } catch (err: any) {
      const errMsg = err?.message || 'Simulasi cron gagal dijalankan.';
      setLastSimulationInfo(errMsg);
      showXeenapsToast('error', errMsg);
    } finally {
      setIsSimulatingCron(false);
    }
  };

  const cronEndpointUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/api/push-dispatch`
      : '/api/push-dispatch';

  const handleCopyCronUrl = async () => {
    try {
      await navigator.clipboard.writeText(cronEndpointUrl);
      setCopiedCron(true);
      setTimeout(() => setCopiedCron(false), 2000);
    } catch {
      showXeenapsToast('info', cronEndpointUrl);
    }
  };

  const timezoneOptions = Array.from(new Set([timezone, detectedTz, ...COMMON_TIMEZONES])).filter(
    Boolean
  );

  return (
    <div className="space-y-6">
      {/* Main Header Card */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <Bell className="w-5 h-5 text-sky-900 shrink-0" />
              <h2 className="text-base font-bold text-slate-800 tracking-tight">
                Daily Push Notification Briefing
              </h2>
              {status?.hasSubscription && status.enabled ? (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                  <ShieldCheck className="w-3.5 h-3.5" /> Active ({status.subscriptionCount} device)
                </span>
              ) : status?.needsSchemaSync ? (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-100 text-amber-800 border border-amber-200">
                  <AlertCircle className="w-3.5 h-3.5" /> Schema Sync Required
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold bg-slate-100 text-slate-600">
                  Not Subscribed
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 leading-relaxed">
              Mengirim notifikasi harian ke Dashboard pada jam pilihan Anda (HH:mm). Jika ada data reminder (Research To-Do, Active Recall Review, atau Teaching hari ini), sistem mengirim 2 notifikasi (Ringkasan Reminder + Pesan Default Spreadsheet sesuai digit tanggal). Jika kosong, tetap mengirim Pesan Default Spreadsheet. Queries Primary DB only — never wakes Neon DB.
            </p>
          </div>

          <button
            type="button"
            onClick={() => void loadStatus()}
            disabled={isLoading || isWorking}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Refresh Status</span>
          </button>
        </div>

        {status?.needsSchemaSync && (
          <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800 flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <span>
              {status.message ||
                'Push notification tables are missing in Primary DB. Open the Database Sync tab and click Sync Database Schema first.'}
            </span>
          </div>
        )}

        {isIframe && (
          <div className="p-3.5 rounded-xl bg-sky-50 border border-sky-200 text-xs text-sky-900 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-sky-600 shrink-0 mt-0.5" />
              <span>
                <strong>Mode Preview Frame:</strong> Browser membatasi pendaftaran Web Push di dalam frame preview. Untuk mendaftarkan browser/HP Anda, silakan buka aplikasi di tab baru atau install PWA.
              </span>
            </div>
            <button
              type="button"
              onClick={() => window.open(window.location.href, '_blank')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-sky-800 hover:bg-sky-900 text-white font-semibold rounded-lg text-xs whitespace-nowrap cursor-pointer shadow-sm shrink-0"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Buka di Tab Baru</span>
            </button>
          </div>
        )}

        {!browserSupported && (
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600 flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
            <span>
              Web Push API / Service Worker is unavailable in this preview frame or browser context. Test push subscription directly on your deployed HTTPS domain or installed PWA.
            </span>
          </div>
        )}

        {/* Schedule Form */}
        <form onSubmit={handleSaveSchedule} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
              <div>
                <p className="text-xs font-bold text-slate-700">Daily Reminder Status</p>
                <p className="text-xs text-slate-500 mt-0.5">Bebas tes &amp; ubah jadwal berkali-kali/hari</p>
              </div>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={enabled}
                  onChange={(e) => setEnabled(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 text-sky-900 accent-sky-900 cursor-pointer"
                />
                <span className="text-xs font-semibold text-sky-900">
                  {enabled ? 'Enabled' : 'Paused'}
                </span>
              </label>
            </div>

            <div>
              <label className="block text-xs font-semibold text-sky-900 mb-1 flex items-center justify-between">
                <span className="flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5" />
                  <span>Jadwal Pengiriman (HH:mm)</span>
                </span>
                <span className="font-mono text-xs text-slate-700 font-bold bg-slate-100 px-1.5 py-0.5 rounded">
                  {formatTimeOption(preferredHour, preferredMinute)}
                </span>
              </label>

              <button
                type="button"
                onClick={() => setIsTimeModalOpen(true)}
                className="w-full flex items-center justify-between px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl hover:border-slate-300 hover:bg-slate-50 transition text-left cursor-pointer group"
              >
                <div className="flex items-center gap-2">
                  <Clock className="w-4 h-4 text-slate-400 group-hover:text-sky-900 transition-colors shrink-0" />
                  <span className="text-sm font-bold font-mono text-slate-800">
                    {formatTimeOption(preferredHour, preferredMinute)}
                  </span>
                  <span className="text-xs text-slate-400 font-medium">
                    (Waktu Lokal)
                  </span>
                </div>
                <span className="text-xs font-semibold text-sky-900 group-hover:underline shrink-0">
                  Pilih Waktu
                </span>
              </button>
            </div>

            <div>
              <label className="block text-xs font-semibold text-sky-900 mb-1 flex items-center gap-1.5">
                <Globe className="w-3.5 h-3.5" />
                <span>Timezone (IANA)</span>
              </label>
              <select
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-medium text-slate-800 outline-none focus:bg-white focus:border-sky-900 transition-all cursor-pointer"
              >
                {timezoneOptions.map((tz) => (
                  <option key={tz} value={tz}>
                    {tz}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Dummy / Test Schedule Mode Toggle */}
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5">
              <div className="flex items-center gap-2">
                <p className="text-xs font-bold text-slate-800">
                  Dummy Mode (Tes Penjadwalan Cron)
                </p>
                <span
                  className={`px-2 py-0.5 rounded-full text-xs font-bold ${
                    dummyMode
                      ? 'bg-amber-100 text-amber-800 border border-amber-200'
                      : 'bg-slate-200 text-slate-600'
                  }`}
                >
                  {dummyMode ? 'ON' : 'OFF'}
                </span>
              </div>
              <p className="text-xs text-slate-500">
                Aktifkan untuk menguji apakah cron-job.org berhasil mengirim pesan Spreadsheet sesuai tanggal hari ini pada jam HH:mm yang Anda pilih (otomatis membuka kunci kirim ulang hari ini setiap kali Anda mengubah waktu).
              </p>
            </div>

            <button
              type="button"
              onClick={() => void handleToggleDummyMode()}
              disabled={isWorking}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer shrink-0 ${
                dummyMode
                  ? 'bg-amber-500 hover:bg-amber-600 text-white'
                  : 'bg-white border border-slate-300 hover:bg-slate-100 text-slate-700'
              }`}
            >
              {dummyMode ? 'Matikan Dummy Mode' : 'Aktifkan Dummy Mode'}
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleSubscribe}
                disabled={isWorking || !browserSupported || Boolean(status?.needsSchemaSync)}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-sky-900 hover:bg-sky-950 text-white rounded-xl text-xs font-bold shadow-sm transition-all disabled:opacity-50 cursor-pointer"
              >
                <Bell className={`w-3.5 h-3.5 ${isWorking ? 'animate-spin' : ''}`} />
                <span>
                  {isWorking
                    ? 'Memproses...'
                    : status?.hasSubscription
                    ? 'Re-Subscribe Browser'
                    : 'Subscribe This Browser'}
                </span>
              </button>

              {status?.hasSubscription && (
                <button
                  type="button"
                  onClick={handleUnsubscribe}
                  disabled={isWorking}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2 bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 rounded-xl text-xs font-semibold transition-all cursor-pointer"
                >
                  <BellOff className="w-3.5 h-3.5" />
                  <span>Unsubscribe</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleTestPush}
                disabled={isTesting || !status?.hasSubscription}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-amber-400 hover:bg-amber-500 text-sky-950 rounded-xl text-xs font-bold shadow-sm transition-all disabled:opacity-50 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{isTesting ? 'Sending...' : 'Send Test Push (Pesan Tanggal Ini)'}</span>
              </button>

              <button
                type="button"
                onClick={() => void handleSimulateCron()}
                disabled={isSimulatingCron || !status?.hasSubscription}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-sm transition-all disabled:opacity-50 cursor-pointer"
              >
                <Clock className={`w-3.5 h-3.5 ${isSimulatingCron ? 'animate-spin' : ''}`} />
                <span>{isSimulatingCron ? 'Checking...' : 'Simulasi Cron Sekarang'}</span>
              </button>
            </div>

            <button
              type="submit"
              disabled={isWorking}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold transition-colors disabled:opacity-50 cursor-pointer"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Save Schedule</span>
            </button>
          </div>

          {lastSimulationInfo && (
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700">
              <strong>Hasil Simulasi Cron:</strong> {lastSimulationInfo}
            </div>
          )}
        </form>
      </div>

      {/* Hourly Scheduler Webhook Info Card */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-3">
        <h3 className="text-sm font-bold text-slate-800">
          External Scheduler Endpoint (cron-job.org / Vercel Compatible)
        </h3>

        {isPreviewDomain && (
          <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="font-bold">
                URL Preview AI Studio (ais-dev-...) Tidak Bisa Dipanggil oleh cron-job.org!
              </p>
              <p className="leading-relaxed">
                Domain <code className="font-mono bg-amber-100 px-1 rounded">ais-dev-...run.app</code> diproteksi oleh login Google. Saat <code className="font-mono bg-amber-100 px-1 rounded">cron-job.org</code> memanggil URL ini, Google mengalihkannya ke halaman cek cookie (<code className="font-mono bg-amber-100 px-1 rounded">/__cookie_check.html</code>) yang tetap berstatus <strong className="font-mono">200 OK</strong> namun tidak pernah menyentuh server Xeenaps. Untuk cron otomatis via <code className="font-mono bg-amber-100 px-1 rounded">cron-job.org</code>, deploy aplikasi ke <strong>Vercel</strong> (domain publik) lalu gunakan URL Vercel tersebut. Untuk mengetes jadwal di sini, klik tombol hijau <strong>Simulasi Cron Sekarang</strong> di atas.
              </p>
            </div>
          </div>
        )}

        <p className="text-xs text-slate-500 leading-relaxed">
          Pasang endpoint ini (pada domain publik / Vercel Anda) di cron-job.org dengan method <strong className="text-slate-700">GET</strong>. Semua notifikasi akan membuka halaman Dashboard saat diklik.
          {status?.hasCronSecret && (
            <>
              {' '}Karena <strong className="text-rose-700">CRON_SECRET aktif</strong> di server, wajib tambahkan <code className="font-mono bg-slate-100 px-1 rounded">?secret=NILAI_CRON_SECRET</code> di akhir URL atau isi header <code className="font-mono bg-slate-100 px-1 rounded">Authorization: Bearer &lt;CRON_SECRET&gt;</code>.
            </>
          )}
        </p>

        <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2">
          <code className="text-xs font-mono text-slate-700 truncate flex-1">{cronEndpointUrl}</code>
          <button
            type="button"
            onClick={handleCopyCronUrl}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-sky-900 hover:bg-slate-100 cursor-pointer shrink-0"
          >
            {copiedCron ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copiedCron ? 'Copied' : 'Copy'}</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
          <span>
            Last Dispatched Slot:{' '}
            <strong className="font-mono text-slate-700">{status?.lastDispatchedDate || 'Ready / Never'}</strong>
          </span>
          <span>
            VAPID Source:{' '}
            <strong className="font-mono text-slate-700">{status?.vapidSource || 'Auto-Managed'}</strong>
          </span>
          <span>
            Cron Secret:{' '}
            <strong className="font-mono text-slate-700">
              {status?.hasCronSecret ? 'Configured' : 'Public GET Enabled'}
            </strong>
          </span>
        </div>
      </div>

      <TimePickerModal
        isOpen={isTimeModalOpen}
        onClose={() => setIsTimeModalOpen(false)}
        hour={preferredHour}
        minute={preferredMinute}
        onApply={(h, m) => void handleApplyTimeFromModal(h, m)}
      />
    </div>
  );
};

export default PushNotificationPanel;
