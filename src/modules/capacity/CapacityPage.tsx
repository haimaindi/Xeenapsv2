import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ArcElement, Chart as ChartJS, Legend, Tooltip } from 'chart.js';
import { Pie } from 'react-chartjs-2';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  RefreshCw,
  SlidersHorizontal,
  Zap,
} from 'lucide-react';
import {
  calibrateAllStorageNodes,
  fetchRegisteredStorageNodes,
} from '@logic/services/s3StorageService';
import {
  AggregateStorageSummary,
  computeAggregateStorageSummary,
} from '@logic/services/storageQuotaService';
import {
  fetchLandingConfig,
  getCachedLandingConfig,
} from '@logic/services/landingConfigService';
import { showXeenapsToast } from '@logic/utils/toastUtils';
import { FormPageContainer, FormSectionCard } from '@ui/components/common/FormComponents';
import { StandardButton } from '@ui/components/common/ButtonComponents';
import { DnaLoader } from '@ui/components/common/loaders';

ChartJS.register(ArcElement, Tooltip, Legend);

export const CapacityPage: React.FC = () => {
  const [summary, setSummary] = useState<AggregateStorageSummary | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isCalibrating, setIsCalibrating] = useState<boolean>(false);
  const [calibrationStatus, setCalibrationStatus] = useState<{
    current: number;
    total: number;
    nodeLabel: string;
  } | null>(null);
  const [addOnUrl, setAddOnUrl] = useState<string>(
    () => getCachedLandingConfig().addOnStorageUrl
  );

  const loadCapacity = useCallback(async () => {
    setIsLoading(true);
    try {
      const [nodes, landingCfg] = await Promise.all([
        fetchRegisteredStorageNodes(),
        fetchLandingConfig().catch(() => null),
      ]);
      setSummary(computeAggregateStorageSummary(nodes));
      if (landingCfg?.addOnStorageUrl) {
        setAddOnUrl(landingCfg.addOnStorageUrl);
      }
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCapacity();
    const handleQuotaUpdate = () => {
      void loadCapacity();
    };
    window.addEventListener('xeenaps-storage-quota-updated', handleQuotaUpdate);
    return () => {
      window.removeEventListener('xeenaps-storage-quota-updated', handleQuotaUpdate);
    };
  }, [loadCapacity]);

  const handleRefreshAddOnInBackground = () => {
    void fetchLandingConfig(true)
      .then((freshConfig) => {
        if (freshConfig?.addOnStorageUrl) {
          setAddOnUrl(freshConfig.addOnStorageUrl);
        }
      })
      .catch(() => {});
  };

  const handleCalibrateStorage = async () => {
    if (isCalibrating) return;
    setIsCalibrating(true);
    setCalibrationStatus(null);
    try {
      const result = await calibrateAllStorageNodes((current, total, nodeLabel) => {
        setCalibrationStatus({ current, total, nodeLabel });
      });
      setSummary(computeAggregateStorageSummary(result.nodes));
      if (result.totalNodes === 0) {
        showXeenapsToast('warning', 'No storage nodes found to calibrate.');
      } else if (result.failedNodes.length === 0) {
        showXeenapsToast(
          'success',
          `Storage calibrated cleanly across ${result.calibratedCount} node(s).`
        );
      } else if (result.calibratedCount > 0) {
        showXeenapsToast(
          'warning',
          `Calibrated ${result.calibratedCount} of ${result.totalNodes} node(s). Unreachable: ${result.failedNodes.join(', ')}.`
        );
      } else {
        showXeenapsToast('error', 'Failed to calibrate storage usage. Please verify node connectivity.');
      }
    } catch {
      showXeenapsToast('error', 'Failed to calibrate storage usage.');
    } finally {
      setIsCalibrating(false);
      setCalibrationStatus(null);
    }
  };

  const remainingPct = summary?.remainingPercentage ?? 100;
  const usedPct = summary?.usedPercentage ?? 0;

  const chartData = useMemo(
    () => ({
      labels: ['Available (%)', 'Used (%)'],
      datasets: [
        {
          data: [remainingPct, usedPct],
          backgroundColor: [
            summary?.statusLevel === 'red'
              ? '#e11d48'
              : summary?.statusLevel === 'yellow'
              ? '#f59e0b'
              : '#10b981',
            '#004A74',
          ],
          borderColor: ['#ffffff', '#ffffff'],
          borderWidth: 2,
          hoverOffset: 4,
        },
      ],
    }),
    [remainingPct, usedPct, summary?.statusLevel]
  );

  const chartOptions = useMemo(
    () => ({
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {
          position: 'bottom' as const,
          labels: {
            usePointStyle: true,
            padding: 16,
            color: '#004a74',
            font: {
              size: 12,
              weight: 600 as const,
            },
          },
        },
        tooltip: {
          callbacks: {
            label: (ctx: any) => {
              const label = ctx.label || '';
              const value = Number(ctx.raw ?? 0);
              return `${label}: ${value.toFixed(1)}%`;
            },
          },
        },
      },
    }),
    []
  );

  return (
    <FormPageContainer className="pb-24 lg:pb-16">
      {isCalibrating && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Calibrating Storage Nodes"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-sm p-4"
        >
          <div className="w-full max-w-sm bg-white rounded-2xl border border-slate-200 shadow-2xl p-6 sm:p-8 flex flex-col items-center text-center gap-4">
            <DnaLoader
              size="md"
              orientation="vertical"
              rungs={10}
              showRungs
              label="Calibrating Storage Nodes"
              subLabel={
                calibrationStatus && calibrationStatus.total > 0
                  ? `Auditing ${calibrationStatus.nodeLabel} (${calibrationStatus.current} of ${calibrationStatus.total})...`
                  : 'Scanning all registered storage buckets...'
              }
            />
          </div>
        </div>
      )}

      {/* Top Page Header (matched to AppTourHubPage style, no icon or subheading) */}
      <div className="flex flex-wrap md:flex-nowrap items-center justify-between gap-2.5 shrink-0">
        <div className="order-1 flex items-center gap-2 sm:gap-3 min-w-0 flex-1 md:flex-initial">
          <div className="min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              <h1 className="text-lg font-extrabold text-primary tracking-tight truncate">
                Storage Capacity
              </h1>
            </div>
          </div>
        </div>

        <StandardButton
          variant="outline"
          size="compact"
          disabled={isLoading || isCalibrating}
          onClick={() => void loadCapacity()}
          icon={<RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />}
          className="order-2 md:ml-auto shrink-0"
        >
          Refresh
        </StandardButton>
      </div>

      <div className="max-w-5xl mx-auto grid grid-cols-1 lg:grid-cols-2 gap-5 items-stretch">
        {/* Storage Capacity Pie Card */}
        <FormSectionCard className="flex flex-col justify-between">
          {isLoading && !summary ? (
            <div className="py-12 flex flex-col items-center justify-center gap-4">
              <div className="w-52 h-52 rounded-full bg-slate-100 animate-pulse" />
              <div className="h-6 w-40 bg-slate-100 rounded-lg animate-pulse" />
            </div>
          ) : (
            <div className="flex flex-col items-center text-center space-y-6 py-2 flex-1 justify-between">
              {/* Simple Total Unused Percentage Pie Chart */}
              <div className="w-60 h-60 sm:w-64 sm:h-64 relative">
                <Pie data={chartData} options={chartOptions} />
              </div>

              {/* Clean Remaining Percentage Summary Only */}
              <div className="space-y-2">
                <div className="text-3xl sm:text-4xl font-black tracking-tight text-primary tabular-nums">
                  {remainingPct.toFixed(1)}%
                </div>
                <p className="text-sm font-semibold text-slate-500">
                  Remaining Available Storage
                </p>

                {(summary?.isWarning || summary?.isCritical) && (
                  <div
                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-xl border text-xs font-bold ${
                      summary.isCritical
                        ? 'bg-rose-50 border-rose-200 text-rose-700'
                        : 'bg-amber-50 border-amber-200 text-amber-800'
                    }`}
                  >
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>
                      {summary.isCritical
                        ? 'Storage almost full'
                        : 'Low remaining storage'}
                    </span>
                  </div>
                )}
              </div>

              {/* Actions: Calibrate Storage & Add-on Storage */}
              <div className="w-full pt-3 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-center gap-2.5">
                <StandardButton
                  variant="outline"
                  disabled={isLoading || isCalibrating}
                  onClick={() => void handleCalibrateStorage()}
                  icon={
                    isCalibrating ? (
                      <RefreshCw className="w-4 h-4 animate-spin" />
                    ) : (
                      <SlidersHorizontal className="w-4 h-4" />
                    )
                  }
                  className="w-full sm:w-auto"
                >
                  {isCalibrating ? 'Calibrating...' : 'Calibrate Storage'}
                </StandardButton>

                <a
                  href={addOnUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={handleRefreshAddOnInBackground}
                  className="inline-flex items-center justify-center gap-2 min-h-11 px-5 py-2.5 rounded-xl bg-primary hover:bg-primary-dark text-white text-sm font-semibold shadow-sm transition-colors w-full sm:w-auto cursor-pointer"
                >
                  <ExternalLink className="w-4 h-4 shrink-0" />
                  <span>Add-on Storage</span>
                </a>
              </div>
            </div>
          )}
        </FormSectionCard>

        {/* AI Throughput & Longer Limit Add-on Offer Card */}
        <div className="bg-gradient-to-br from-sky-50/75 via-white to-amber-50/45 border border-slate-200/90 rounded-2xl p-5 sm:p-6 shadow-sm flex flex-col justify-between gap-6">
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="w-11 h-11 rounded-xl bg-primary text-secondary flex items-center justify-center shadow-sm shrink-0">
                <Zap className="w-5 h-5" />
              </div>
              <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-secondary/30 border border-secondary/60 text-primary text-xs font-bold">
                AI Capacity Boost
              </span>
            </div>

            <div className="space-y-2">
              <h2 className="text-xl font-bold text-primary leading-snug">
                Experiencing Frequent AI Rate Limits?
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                Keep deep document extraction, literature synthesis, academic paraphrasing, and question generation flowing uninterrupted during intensive research sprints—expand your AI headroom whenever you need longer limits.
              </p>
            </div>

            <ul className="space-y-2.5 pt-1">
              <li className="flex items-start gap-2.5 text-sm text-slate-700">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <span>Longer sustained throughput during heavy writing &amp; review sessions</span>
              </li>
              <li className="flex items-start gap-2.5 text-sm text-slate-700">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <span>Reduced cooldown interruptions across all AI-powered workflows</span>
              </li>
              <li className="flex items-start gap-2.5 text-sm text-slate-700">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <span>Fast capacity upgrade tailored to match your research pace</span>
              </li>
            </ul>
          </div>

          <div className="pt-3 border-t border-slate-200/80 flex justify-center sm:justify-start">
            <a
              href={addOnUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={handleRefreshAddOnInBackground}
              className="inline-flex items-center justify-center gap-2 min-h-11 px-5 py-2.5 rounded-xl bg-primary hover:bg-primary-dark text-white text-sm font-semibold shadow-sm transition-colors w-full cursor-pointer"
            >
              <Zap className="w-4 h-4 text-secondary shrink-0" />
              <span>Add Extra KEY for Longer Limit</span>
            </a>
          </div>
        </div>
      </div>
    </FormPageContainer>
  );
};

export default CapacityPage;
