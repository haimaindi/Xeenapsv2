import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  ArrowPathIcon,
  CloudArrowUpIcon,
  DocumentCheckIcon,
  EyeIcon,
  TrashIcon,
} from '@heroicons/react/24/outline';
import Swal from 'sweetalert2';
import {
  ACTIVITY_MAX_FILE_BYTES,
  resolveActivityFileUrl,
} from '@logic/services/ActivityService';
import { showXeenapsToast, XEENAPS_SWAL_CONFIG } from '@logic/utils';
import FileThumbnailPreview from '@ui/components/common/FileThumbnailPreview';
import { formatFileSizeLabel } from '../utils/activityHelpers';

export interface StagedCertificateFile {
  file: File;
}

interface ActivityCertificateUploaderProps {
  stagedFile: File | null;
  existingFileId?: string;
  existingNodeUrl?: string;
  existingFileName?: string;
  existingMimeType?: string;
  demoPreviewUrl?: string;
  onSelectFile: (file: File) => void;
  onRemoveFile: () => void;
  onPreviewUrl?: (preview: { url: string; label: string; mimeType?: string }) => void;
  disabled?: boolean;
}

const ALLOWED_CERT_EXTENSIONS = ['pdf', 'jpg', 'jpeg', 'png'];

export const ActivityCertificateUploader: React.FC<ActivityCertificateUploaderProps> = ({
  stagedFile,
  existingFileId,
  existingNodeUrl,
  existingFileName,
  existingMimeType,
  demoPreviewUrl,
  onSelectFile,
  onRemoveFile,
  onPreviewUrl,
  disabled = false,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isResolvingPreview, setIsResolvingPreview] = useState(false);

  const hasCertificate = Boolean(stagedFile || existingFileId || demoPreviewUrl);
  const displayName = stagedFile
    ? stagedFile.name
    : existingFileName || (existingFileId ? existingFileId.split('/').pop() || 'Certificate File' : '');

  const resolveExistingRemoteUrl = useMemo(() => {
    if (stagedFile || demoPreviewUrl || !existingFileId) return null;
    return () => resolveActivityFileUrl(existingFileId, existingNodeUrl);
  }, [stagedFile, demoPreviewUrl, existingFileId, existingNodeUrl]);

  const validateAndStage = useCallback(
    async (selectedFile: File) => {
      const ext = selectedFile.name.split('.').pop()?.toLowerCase() || '';
      if (!ALLOWED_CERT_EXTENSIONS.includes(ext)) {
        await Swal.fire({
          ...XEENAPS_SWAL_CONFIG,
          icon: 'error',
          title: 'Unsupported Certificate Format',
          text: 'Please upload a PDF, JPG, or PNG file for the primary certificate.',
        });
        return;
      }

      if (selectedFile.size > ACTIVITY_MAX_FILE_BYTES) {
        await Swal.fire({
          ...XEENAPS_SWAL_CONFIG,
          icon: 'error',
          title: 'File Too Large',
          text: `Your certificate (${formatFileSizeLabel(selectedFile.size)}) exceeds the 25 MB maximum upload limit.`,
        });
        return;
      }

      onSelectFile(selectedFile);
      showXeenapsToast('info', 'Certificate thumbnail ready. Click Save to upload & store.');
    },
    [onSelectFile]
  );

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) {
      await validateAndStage(file);
    }
  };

  const handleDrop = async (e: React.DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    if (disabled) return;
    const dropped = e.dataTransfer.files?.[0];
    if (dropped) {
      await validateAndStage(dropped);
    }
  };

  const handleViewCertificate = async () => {
    if (stagedFile) {
      const localBlobUrl = URL.createObjectURL(stagedFile);
      onPreviewUrl?.({
        url: localBlobUrl,
        label: stagedFile.name,
        mimeType: stagedFile.type,
      });
      return;
    }

    if (demoPreviewUrl) {
      onPreviewUrl?.({
        url: demoPreviewUrl,
        label: displayName || 'Certificate Preview',
        mimeType: existingMimeType || 'image/svg+xml',
      });
      return;
    }

    if (!existingFileId) return;
    setIsResolvingPreview(true);
    let resolvedUrl: string | null = null;
    try {
      resolvedUrl = await resolveActivityFileUrl(existingFileId, existingNodeUrl);
    } finally {
      setIsResolvingPreview(false);
    }

    if (!resolvedUrl) {
      showXeenapsToast('error', 'Unable to load certificate file from storage.');
      return;
    }

    onPreviewUrl?.({
      url: resolvedUrl,
      label: displayName || 'Primary Certificate',
      mimeType: existingMimeType,
    });
  };

  const handleRemoveClick = () => {
    if (inputRef.current) {
      inputRef.current.value = '';
    }
    onRemoveFile();
  };

  return (
    <div className="space-y-2.5">
      <label
        onDragEnter={(e) => {
          e.preventDefault();
          e.stopPropagation();
          if (!disabled) setIsDragging(true);
        }}
        onDragOver={(e) => {
          e.preventDefault();
          e.stopPropagation();
          if (!disabled && !isDragging) setIsDragging(true);
        }}
        onDragLeave={(e) => {
          e.preventDefault();
          e.stopPropagation();
          if (e.currentTarget.contains(e.relatedTarget as Node)) return;
          setIsDragging(false);
        }}
        onDrop={handleDrop}
        className={`relative flex items-center justify-center w-full px-4 py-5 border-2 border-dashed rounded-2xl cursor-pointer transition-colors ${
          isDragging
            ? 'bg-sky-50 border-primary ring-2 ring-primary/20'
            : hasCertificate
            ? 'bg-slate-50/70 border-slate-300 hover:border-primary/50'
            : 'bg-slate-50/70 border-slate-200 hover:bg-slate-50 hover:border-primary/40'
        } ${disabled ? 'opacity-70 pointer-events-none' : ''}`}
      >
        {hasCertificate ? (
          <div className="flex flex-col items-center justify-center gap-2.5 text-center w-full min-w-0">
            <FileThumbnailPreview
              file={stagedFile}
              previewUrl={stagedFile ? null : demoPreviewUrl || null}
              resolveRemoteUrl={resolveExistingRemoteUrl}
              label={displayName}
              mimeType={stagedFile?.type || existingMimeType}
              isStaged={Boolean(stagedFile)}
              variant="aspect"
              fallback={
                <div className="w-16 h-20 rounded-xl border border-slate-200 bg-white flex flex-col items-center justify-center gap-1 shadow-sm">
                  <DocumentCheckIcon className="w-7 h-7 text-primary shrink-0" />
                  <span className="text-xs font-mono font-bold text-slate-500">
                    {(displayName.split('.').pop() || 'CERT').toUpperCase()}
                  </span>
                </div>
              }
            />

            <div className="space-y-0.5 max-w-full">
              <span className="font-semibold text-sm text-primary block break-words max-w-full">
                {displayName}
              </span>
              <span className="text-xs text-slate-500 font-mono block">
                {stagedFile
                  ? `${formatFileSizeLabel(stagedFile.size)} · Pending Upload (saves with Save)`
                  : 'Stored Certificate File'}
              </span>
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center gap-1.5 text-center w-full py-2">
            <CloudArrowUpIcon className="w-7 h-7 text-slate-400 shrink-0" />
            <div className="space-y-0.5">
              <span className="font-bold text-sm text-primary block">
                Upload Certificate
              </span>
              <span className="text-xs text-slate-500 block">
                Drop PDF, JPG, or PNG here or click to preview thumbnail (max 25 MB)
              </span>
            </div>
          </div>
        )}

        <input
          ref={inputRef}
          type="file"
          accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
          onChange={handleFileChange}
          disabled={disabled}
          className="hidden"
        />
      </label>

      {hasCertificate && (
        <div className="grid grid-cols-1 sm:flex sm:flex-wrap items-center gap-2">
          {onPreviewUrl && (
            <button
              type="button"
              onClick={() => void handleViewCertificate()}
              disabled={disabled || isResolvingPreview}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 min-h-11 px-4 py-2 bg-primary hover:bg-primary-dark text-white rounded-xl text-sm font-bold transition-colors cursor-pointer disabled:opacity-50"
            >
              {isResolvingPreview ? (
                <ArrowPathIcon className="w-4 h-4 animate-spin shrink-0" />
              ) : (
                <EyeIcon className="w-4 h-4 shrink-0" />
              )}
              <span>{isResolvingPreview ? 'Opening File...' : 'View Certificate'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            disabled={disabled}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 min-h-11 px-4 py-2 bg-white border border-slate-200 text-primary hover:bg-slate-50 hover:border-primary rounded-xl text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50"
          >
            <CloudArrowUpIcon className="w-4 h-4 shrink-0" />
            <span>Re-upload File</span>
          </button>

          <button
            type="button"
            onClick={handleRemoveClick}
            disabled={disabled}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 min-h-11 px-4 py-2 bg-white border border-rose-200 text-rose-600 hover:bg-rose-50 hover:border-rose-300 rounded-xl text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50"
          >
            <TrashIcon className="w-4 h-4 shrink-0" />
            <span>Remove File</span>
          </button>
        </div>
      )}
    </div>
  );
};

export default ActivityCertificateUploader;
