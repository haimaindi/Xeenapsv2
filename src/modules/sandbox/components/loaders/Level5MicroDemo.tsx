import React, { useEffect, useState } from 'react';
import { Copy, Play, Save, Sparkles, Trash2, Upload } from 'lucide-react';
import {
  AiTaskInlineCard,
  FieldVerificationLoader,
  InlineSpinner,
  LoadingButton,
  UploadProgressBlock,
} from '@ui/components/common/loaders';
import { StandardButton } from '@ui/components/common/ButtonComponents';
import { showXeenapsToast } from '@logic/utils/toastUtils';

const AI_STEPS = [
  'Connecting to active model...',
  'Analyzing document passages...',
  'Synthesizing structured summary...',
  'Verifying citation anchors...',
];

export const Level5MicroDemo: React.FC = () => {
  const [busyButton, setBusyButton] = useState<string | null>(null);
  const [doiValue, setDoiValue] = useState('10.1038/s41586-021-03819-2');
  const [isVerifyingDoi, setIsVerifyingDoi] = useState(false);
  const [isDoiVerified, setIsDoiVerified] = useState(false);

  const [uploadStage, setUploadStage] = useState<'preparing' | 'uploading' | 'processing'>('uploading');
  const [uploadProgress, setUploadProgress] = useState(64);
  const [isAutoUpload, setIsAutoUpload] = useState(false);

  const [aiStepIndex, setAiStepIndex] = useState(1);
  const [isAiRunning, setIsAiRunning] = useState(false);

  const triggerButtonDemo = (key: string, message: string) => {
    setBusyButton(key);
    window.setTimeout(() => {
      setBusyButton(null);
      showXeenapsToast('success', message);
    }, 1600);
  };

  const triggerDoiVerify = () => {
    if (!doiValue.trim()) {
      showXeenapsToast('warning', 'Please enter a DOI value first.');
      return;
    }
    setIsDoiVerified(false);
    setIsVerifyingDoi(true);
    window.setTimeout(() => {
      setIsVerifyingDoi(false);
      setIsDoiVerified(true);
      showXeenapsToast('success', 'DOI metadata verified.');
    }, 1500);
  };

  useEffect(() => {
    if (!isAutoUpload) return;
    setUploadStage('preparing');
    setUploadProgress(0);

    const t1 = window.setTimeout(() => {
      setUploadStage('uploading');
      setUploadProgress(32);
    }, 900);

    const t2 = window.setTimeout(() => {
      setUploadStage('uploading');
      setUploadProgress(86);
    }, 1600);

    const t3 = window.setTimeout(() => {
      setUploadStage('processing');
      setUploadProgress(50);
    }, 2300);

    const t4 = window.setTimeout(() => {
      setUploadStage('processing');
      setUploadProgress(100);
      setIsAutoUpload(false);
      showXeenapsToast('success', 'File upload & extraction simulation complete.');
    }, 3200);

    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
      window.clearTimeout(t4);
    };
  }, [isAutoUpload]);

  useEffect(() => {
    if (!isAiRunning) return;
    setAiStepIndex(0);
    const interval = window.setInterval(() => {
      setAiStepIndex((prev) => {
        if (prev >= AI_STEPS.length - 1) {
          window.clearInterval(interval);
          setIsAiRunning(false);
          showXeenapsToast('success', 'AI inline task completed.');
          return prev;
        }
        return prev + 1;
      });
    }, 1000);
    return () => window.clearInterval(interval);
  }, [isAiRunning]);

  const handleCopySnippet = () => {
    const snippet = `import { LoadingButton, FieldVerificationLoader, UploadProgressBlock, AiTaskInlineCard, InlineSpinner } from '@ui/components/common/loaders';

<LoadingButton isLoading={isSaving} loadingText="Saving..." onClick={handleSave}>
  Save Changes
</LoadingButton>

<FieldVerificationLoader isLoading={isCheckingDoi} isVerified={isVerified} label="Verifying DOI metadata..." />

<UploadProgressBlock stage="uploading" fileName="Systematic_Review_2026.pdf" progress={64} />`;
    navigator.clipboard.writeText(snippet);
    showXeenapsToast('success', 'Level 5 snippet copied to clipboard.');
  };

  return (
    <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
        <div className="space-y-1">
          <h2 className="text-lg font-bold text-primary">
            Level 5. Inline, Form Field, Upload & Action Controls
          </h2>
          <p className="text-xs text-slate-500">
            Micro-level feedback for explicit-label buttons, field verification, dropzone staging, and lightweight AI steps.
          </p>
        </div>
        <StandardButton
          variant="outline"
          size="compact"
          icon={<Copy className="w-4 h-4" />}
          onClick={handleCopySnippet}
        >
          Copy Usage
        </StandardButton>
      </div>

      {/* 5A. LoadingButton Matrix */}
      <div className="space-y-3">
        <div>
          <h3 className="text-sm font-bold text-primary">5A. LoadingButton (Click to Test)</h3>
          <p className="text-xs text-slate-500">
            Automatically locks interaction, swaps icon for spinner, and preserves explicit Proper Case copy.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 p-4 rounded-2xl bg-slate-50/70 border border-slate-200">
          <LoadingButton
            variant="primary"
            icon={<Save className="w-4 h-4" />}
            isLoading={busyButton === 'save'}
            loadingText="Saving Changes..."
            onClick={() => triggerButtonDemo('save', 'Changes saved.')}
          >
            Save Changes
          </LoadingButton>

          <LoadingButton
            variant="outline"
            icon={<Sparkles className="w-4 h-4" />}
            isLoading={busyButton === 'analyze'}
            loadingText="Analyzing File..."
            onClick={() => triggerButtonDemo('analyze', 'Analysis finished.')}
          >
            Analyze File
          </LoadingButton>

          <LoadingButton
            variant="secondary"
            icon={<Upload className="w-4 h-4" />}
            isLoading={busyButton === 'upload'}
            loadingText="Preparing Upload..."
            onClick={() => triggerButtonDemo('upload', 'Upload ready.')}
          >
            Upload File
          </LoadingButton>

          <LoadingButton
            variant="danger"
            icon={<Trash2 className="w-4 h-4" />}
            isLoading={busyButton === 'delete'}
            loadingText="Removing..."
            onClick={() => triggerButtonDemo('delete', 'Item removed.')}
          >
            Delete Item
          </LoadingButton>
        </div>
      </div>

      {/* 5B. FieldVerificationLoader & 5C. InlineSpinner */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 pt-2 border-t border-slate-100">
        <div className="lg:col-span-6 space-y-3">
          <div>
            <h3 className="text-sm font-bold text-primary">5B. FieldVerificationLoader</h3>
            <p className="text-xs text-slate-500">Inline async validation underneath inputs (DOI, URL, email).</p>
          </div>
          <div className="p-4 rounded-2xl bg-slate-50/70 border border-slate-200 space-y-2">
            <label htmlFor="sandbox-doi-input" className="block text-sm font-semibold text-primary">
              DOI Identifier
            </label>
            <div className="flex items-center gap-2">
              <input
                id="sandbox-doi-input"
                type="text"
                value={doiValue}
                onChange={(e) => {
                  setDoiValue(e.target.value);
                  setIsDoiVerified(false);
                }}
                placeholder="e.g. 10.1038/s41586-021-03819-2"
                className="flex-1 min-w-0 h-11 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-base md:text-sm font-mono text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-primary"
              />
              <LoadingButton
                variant="outline"
                isLoading={isVerifyingDoi}
                loadingText="Checking..."
                onClick={triggerDoiVerify}
              >
                Verify DOI
              </LoadingButton>
            </div>
            <FieldVerificationLoader
              isLoading={isVerifyingDoi}
              isVerified={isDoiVerified}
              label="Resolving DOI metadata from Crossref..."
              verifiedLabel="Metadata matched · Nature (2021)"
            />
          </div>
        </div>

        <div className="lg:col-span-6 space-y-3">
          <div>
            <h3 className="text-sm font-bold text-primary">5C. InlineSpinner Scale & Tones</h3>
            <p className="text-xs text-slate-500">Consistent rem-based spinner sizes for headers, pills, and controls.</p>
          </div>
          <div className="p-4 rounded-2xl bg-slate-50/70 border border-slate-200 flex flex-wrap items-center gap-4">
            <div className="flex items-center gap-2 bg-white border border-slate-200 rounded-xl px-3 py-2">
              <InlineSpinner size="xs" tone="primary" label="XS" />
            </div>
            <div className="flex items-center gap-2 bg-white border border-slate-200 rounded-xl px-3 py-2">
              <InlineSpinner size="sm" tone="primary" label="SM" />
            </div>
            <div className="flex items-center gap-2 bg-white border border-slate-200 rounded-xl px-3 py-2">
              <InlineSpinner size="md" tone="slate" label="MD Slate" />
            </div>
            <div className="flex items-center gap-2 bg-primary rounded-xl px-3 py-2">
              <InlineSpinner size="sm" tone="white" label="White on Primary" />
            </div>
            <div className="flex items-center gap-2 bg-white border border-slate-200 rounded-xl px-3 py-2">
              <InlineSpinner size="lg" tone="primary" />
            </div>
          </div>
        </div>
      </div>

      {/* 5D. UploadProgressBlock & 5E. AiTaskInlineCard */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 pt-2 border-t border-slate-100">
        <div className="lg:col-span-6 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-primary">5D. UploadProgressBlock</h3>
              <p className="text-xs text-slate-500">Centered dropzone progress & pre-modal preparation feedback.</p>
            </div>
            <StandardButton
              variant="primary"
              size="compact"
              icon={<Play className="w-4 h-4" />}
              disabled={isAutoUpload}
              onClick={() => setIsAutoUpload(true)}
            >
              {isAutoUpload ? 'Running...' : 'Run Flow'}
            </StandardButton>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
            {(['preparing', 'uploading', 'processing'] as const).map((st) => (
              <button
                key={st}
                type="button"
                disabled={isAutoUpload}
                onClick={() => {
                  setUploadStage(st);
                  setUploadProgress(st === 'uploading' ? 64 : st === 'processing' ? 88 : 0);
                }}
                className={`flex-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold capitalize transition-colors cursor-pointer disabled:opacity-50 ${
                  uploadStage === st
                    ? 'bg-white text-primary shadow-sm'
                    : 'text-slate-600 hover:text-primary'
                }`}
              >
                {st}
              </button>
            ))}
          </div>

          <UploadProgressBlock
            stage={uploadStage}
            fileName="Systematic_Review_Literature_Dataset_2026.pdf"
            progress={uploadProgress}
          />
        </div>

        <div className="lg:col-span-6 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-primary">5E. AiTaskInlineCard</h3>
              <p className="text-xs text-slate-500">Lightweight non-modal alternative for fast AI tasks.</p>
            </div>
            <StandardButton
              variant="outline"
              size="compact"
              icon={<Play className="w-4 h-4" />}
              disabled={isAiRunning}
              onClick={() => setIsAiRunning(true)}
            >
              {isAiRunning ? 'Running...' : 'Simulate Steps'}
            </StandardButton>
          </div>

          <AiTaskInlineCard
            title="Generating Document Insights"
            stepMessage={AI_STEPS[aiStepIndex]}
            stepIndex={aiStepIndex}
            totalSteps={AI_STEPS.length}
            onCancel={() => {
              setIsAiRunning(false);
              showXeenapsToast('info', 'AI inline task cancelled.');
            }}
          />

          <AiTaskInlineCard
            title="Translating Abstract"
            stepMessage="Sending request to multi-engine translator..."
          />
        </div>
      </div>
    </section>
  );
};
