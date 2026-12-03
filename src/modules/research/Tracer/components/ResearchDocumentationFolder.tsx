import React, { useRef, useState } from 'react';
import {
  CloudArrowUpIcon,
  DocumentTextIcon,
  LinkIcon,
} from '@heroicons/react/24/outline';
import { ResearchVaultItem } from '@logic/types';
import { resolveResearchVaultItemUrl } from '@logic/services/TracerService';
import { showXeenapsToast } from '@logic/utils';
import {
  PublicationFilePreviewModal,
  PublicationPreviewTarget,
} from '@modules/publication/components/PublicationFilePreviewModal';
import {
  formatFileSizeLabel,
  getHostDisplayLabel,
  isSafeHttpUrl,
  normalizeResearchUrl,
} from '../utils/researchHelpers';
import {
  isStagedVaultItem,
  revokeStagedVaultItemPreview,
  stageResearchFilesLocally,
} from '../utils/researchVaultStaging';

type ComposerMode = 'CLOSED' | 'LINK' | 'FILE';

interface ResearchDocumentationFolderProps {
  items: ResearchVaultItem[];
  onChange: (nextItems: ResearchVaultItem[]) => void;
  onRemovedS3File?: (item: ResearchVaultItem) => void;
  disabled?: boolean;
  title?: string;
  emptyMessage?: string;
}

const getFileShortBadge = (mimeType?: string, label?: string): string => {
  const mime = (mimeType || '').toLowerCase();
  const name = (label || '').toLowerCase();
  if (mime.includes('pdf') || name.endsWith('.pdf')) return 'PDF';
  if (mime.includes('word') || /\.(doc|docx)$/.test(name)) return 'DOC';
  if (mime.includes('sheet') || mime.includes('excel') || /\.(xls|xlsx|csv)$/.test(name))
    return 'XLS';
  if (mime.includes('presentation') || /\.(ppt|pptx)$/.test(name)) return 'PPT';
  if (mime.includes('zip') || mime.includes('compressed') || /\.(zip|rar|7z)$/.test(name))
    return 'ZIP';
  if (mime.startsWith('image/') || /\.(png|jpe?g|webp|gif|svg)$/.test(name)) return 'IMG';
  return 'FILE';
};

export const ResearchDocumentationFolder: React.FC<
  ResearchDocumentationFolderProps
> = ({
  items,
  onChange,
  onRemovedS3File,
  disabled = false,
  title = 'Research Documentation Folder',
  emptyMessage = 'No operational research files or external dataset links attached yet.',
}) => {
  const [composerMode, setComposerMode] = useState<ComposerMode>('CLOSED');
  const [linkLabel, setLinkLabel] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [linkError, setLinkError] = useState('');
  const [fileLabel, setFileLabel] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [isStaging, setIsStaging] = useState(false);
  const [resolvingKey, setResolvingKey] = useState<string | null>(null);
  const [previewTarget, setPreviewTarget] =
    useState<PublicationPreviewTarget | null>(null);
  const [previewOwnsBlob, setPreviewOwnsBlob] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleAttachLink = (e: React.FormEvent) => {
    e.preventDefault();
    const normalized = normalizeResearchUrl(linkUrl);
    if (!isSafeHttpUrl(normalized)) {
      setLinkError('Please enter a valid URL starting with https:// or http://');
      return;
    }

    const nextItem: ResearchVaultItem = {
      id: `link_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      type: 'LINK',
      label: linkLabel.trim() || getHostDisplayLabel(normalized),
      url: normalized,
      createdAt: new Date().toISOString(),
    };

    onChange([...items, nextItem]);
    setLinkLabel('');
    setLinkUrl('');
    setLinkError('');
    setComposerMode('CLOSED');
    showXeenapsToast('success', 'Link attached. Click Save to commit changes.');
  };

  const stageSelectedFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList || []);
    if (files.length === 0 || isStaging || disabled) return;

    setIsStaging(true);
    try {
      const stagedItems = await stageResearchFilesLocally(files, fileLabel);
      if (!stagedItems || stagedItems.length === 0) return;

      onChange([...items, ...stagedItems]);
      setFileLabel('');
      setComposerMode('CLOSED');
      showXeenapsToast(
        'info',
        stagedItems.length === 1
          ? 'Preview ready. Click Save to upload & store this file.'
          : `${stagedItems.length} file previews staged. Click Save to upload & store.`
      );
    } finally {
      setIsStaging(false);
    }
  };

  const handleFileInputChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && files.length > 0) {
      const copied = Array.from(files);
      e.target.value = '';
      await stageSelectedFiles(copied);
    } else {
      e.target.value = '';
    }
  };

  const handleDrop = async (e: React.DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    if (disabled || isStaging) return;
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      await stageSelectedFiles(e.dataTransfer.files);
    }
  };

  const handleOpenFileItem = async (item: ResearchVaultItem, idx: number) => {
    if (item._previewUrl) {
      setPreviewOwnsBlob(false);
      setPreviewTarget({
        url: item._previewUrl,
        label: item.label || 'Staged Document',
        mimeType: item.mimeType,
      });
      return;
    }

    const key = item.id || `res-doc-${idx}`;
    setResolvingKey(key);
    let resolvedUrl: string | null = null;
    try {
      resolvedUrl = await resolveResearchVaultItemUrl(item);
    } finally {
      setResolvingKey(null);
    }

    if (!resolvedUrl) {
      showXeenapsToast('error', 'Unable to resolve file URL.');
      return;
    }

    setPreviewOwnsBlob(resolvedUrl.startsWith('blob:'));
    setPreviewTarget({
      url: resolvedUrl,
      label: item.label || 'Research Document',
      mimeType: item.mimeType,
    });
  };

  const handleRemoveItem = (idx: number) => {
    const target = items[idx];
    if (!target) return;

    if (isStagedVaultItem(target)) {
      revokeStagedVaultItemPreview(target);
    } else if (target.type === 'FILE' && target.fileId) {
      onRemovedS3File?.(target);
    }

    onChange(items.filter((_, i) => i !== idx));
  };

  const pendingUploadCount = items.filter(isStagedVaultItem).length;

  return (
    <div className="bg-slate-50/50 border border-slate-200/80 rounded-2xl p-4 sm:p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200/70 pb-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base font-bold text-primary">{title}</h3>
            {pendingUploadCount > 0 && (
              <span className="px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-800 text-xs font-semibold tabular-nums">
                {pendingUploadCount} pending upload
              </span>
            )}
          </div>
          <p className="text-sm text-slate-500 mt-0.5 leading-relaxed">
            Stage files for instant preview, or attach external URLs. Files upload when you click Save.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={disabled || isStaging}
            onClick={() => {
              setLinkError('');
              setComposerMode((prev) => (prev === 'LINK' ? 'CLOSED' : 'LINK'));
            }}
            className={`min-h-11 sm:min-h-10 px-3.5 py-2 rounded-xl border text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0 ${
              composerMode === 'LINK'
                ? 'bg-primary text-white border-primary'
                : 'bg-white text-primary border-slate-200 hover:border-primary'
            }`}
          >
            Attach Link
          </button>

          <button
            type="button"
            disabled={disabled || isStaging}
            onClick={() =>
              setComposerMode((prev) => (prev === 'FILE' ? 'CLOSED' : 'FILE'))
            }
            className={`min-h-11 sm:min-h-10 px-3.5 py-2 rounded-xl border text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0 ${
              composerMode === 'FILE'
                ? 'bg-primary text-white border-primary'
                : 'bg-white text-primary border-slate-200 hover:border-primary'
            }`}
          >
            Upload File
          </button>
        </div>
      </div>

      {composerMode === 'LINK' && (
        <form
          onSubmit={handleAttachLink}
          className="bg-white border border-slate-200 rounded-xl p-4 space-y-3"
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="block text-sm font-semibold text-primary">
                Link Label
              </label>
              <input
                type="text"
                value={linkLabel}
                onChange={(e) => setLinkLabel(e.target.value)}
                placeholder="e.g. Ethical Clearance, Survey Form, Raw Dataset"
                disabled={disabled}
                className="w-full min-h-11 px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50/70 text-base font-normal text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-primary focus:bg-white"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-sm font-semibold text-primary">
                URL <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                value={linkUrl}
                onChange={(e) => {
                  setLinkUrl(e.target.value);
                  if (linkError) setLinkError('');
                }}
                placeholder="https://..."
                disabled={disabled}
                className="w-full min-h-11 px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50/70 text-base font-mono font-normal text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-primary focus:bg-white"
              />
            </div>
          </div>

          {linkError && (
            <p className="text-sm font-medium text-rose-600">{linkError}</p>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setComposerMode('CLOSED');
                setLinkError('');
              }}
              className="min-h-11 sm:min-h-10 px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={disabled || !linkUrl.trim()}
              className="min-h-11 sm:min-h-10 px-4 py-2 rounded-xl bg-primary hover:bg-primary-dark text-white text-sm font-bold cursor-pointer disabled:opacity-50"
            >
              Save Link
            </button>
          </div>
        </form>
      )}

      {composerMode === 'FILE' && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
          <div className="space-y-1.5">
            <label className="block text-sm font-semibold text-primary">
              Custom File Label (Optional)
            </label>
            <input
              type="text"
              value={fileLabel}
              onChange={(e) => setFileLabel(e.target.value)}
              placeholder="Leave blank to use original file name"
              disabled={disabled || isStaging}
              className="w-full min-h-11 px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50/70 text-base font-normal text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-primary focus:bg-white"
            />
          </div>

          <label
            onDragEnter={(e) => {
              e.preventDefault();
              e.stopPropagation();
              if (!disabled && !isStaging) setIsDragging(true);
            }}
            onDragOver={(e) => {
              e.preventDefault();
              e.stopPropagation();
              if (!disabled && !isStaging) setIsDragging(true);
            }}
            onDragLeave={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setIsDragging(false);
            }}
            onDrop={handleDrop}
            className={`flex flex-col items-center justify-center text-center gap-2 rounded-xl border-2 border-dashed p-6 transition-colors ${
              isStaging || disabled
                ? 'cursor-not-allowed bg-slate-50 border-slate-200 opacity-75'
                : isDragging
                ? 'cursor-pointer bg-sky-50 border-primary ring-2 ring-primary/20'
                : 'cursor-pointer bg-slate-50/60 border-slate-300 hover:border-primary hover:bg-sky-50/30'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              multiple
              disabled={disabled || isStaging}
              onChange={handleFileInputChange}
              className="hidden"
            />

            <CloudArrowUpIcon className="w-8 h-8 text-primary" />
            <span className="text-sm font-semibold text-primary">
              Drop files here or click to Upload preview
            </span>
            <span className="text-xs text-slate-500">
              PDF, Word, Excel, Images, or ZIP up to 25 MB per file · Saved to storage on Save
            </span>
          </label>

          <div className="flex justify-end">
            <button
              type="button"
              disabled={isStaging}
              onClick={() => setComposerMode('CLOSED')}
              className="min-h-11 sm:min-h-10 px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-semibold cursor-pointer disabled:opacity-50"
            >
              Close
            </button>
          </div>
        </div>
      )}

      {items.length === 0 ? (
        <div className="bg-white border border-dashed border-slate-200 rounded-xl p-5 text-center">
          <p className="text-sm text-slate-500">{emptyMessage}</p>
        </div>
      ) : (
        <div className="divide-y divide-slate-100 bg-white border border-slate-200 rounded-xl overflow-hidden">
          {items.map((item, idx) => {
            const itemKey = item.id || `res-doc-${idx}`;
            const isResolving = resolvingKey === itemKey;
            const isFile = item.type === 'FILE';
            const isStaged = isStagedVaultItem(item);
            const isImagePreview =
              isFile &&
              Boolean(item._previewUrl) &&
              ((item.mimeType || '').toLowerCase().startsWith('image/') ||
                /\.(png|jpe?g|webp|gif|svg)$/i.test(item.label || ''));
            const shortBadge = getFileShortBadge(item.mimeType, item.label);
            const sizeLabel =
              typeof item.sizeBytes === 'number' && item.sizeBytes > 0
                ? formatFileSizeLabel(item.sizeBytes)
                : '';

            return (
              <div
                key={itemKey}
                className="px-4 py-3 space-y-2.5 sm:space-y-0 sm:flex sm:items-center sm:justify-between sm:gap-3 hover:bg-slate-50/70 transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  {isImagePreview && item._previewUrl ? (
                    <img
                      src={item._previewUrl}
                      alt={item.label || 'Preview thumbnail'}
                      className="w-11 h-11 rounded-lg object-cover border border-slate-200 shrink-0"
                    />
                  ) : isFile ? (
                    <div
                      className={`w-11 h-11 rounded-lg border flex flex-col items-center justify-center shrink-0 ${
                        isStaged
                          ? 'bg-amber-50 border-amber-200 text-amber-800'
                          : 'bg-sky-50 border-sky-200 text-primary'
                      }`}
                    >
                      <DocumentTextIcon className="w-4 h-4" />
                      <span className="text-xs font-mono font-bold leading-none mt-0.5">
                        {shortBadge}
                      </span>
                    </div>
                  ) : (
                    <div className="w-11 h-11 rounded-lg border border-slate-200 bg-slate-50 flex items-center justify-center shrink-0 text-slate-500">
                      <LinkIcon className="w-5 h-5" />
                    </div>
                  )}

                  <div className="min-w-0 flex-1 space-y-0.5">
                    <p className="text-sm font-semibold text-primary break-words leading-snug">
                      {item.label || (isFile ? 'Attached File' : 'External Link')}
                    </p>
                    <p className="text-xs text-slate-500 truncate">
                      {isFile
                        ? [
                            isStaged
                              ? 'Ready to upload (saves with Save)'
                              : 'Stored File',
                            sizeLabel,
                          ]
                            .filter(Boolean)
                            .join(' · ')
                        : item.url || 'External URL'}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {isFile ? (
                    <button
                      type="button"
                      disabled={isResolving}
                      onClick={() => void handleOpenFileItem(item, idx)}
                      className="min-h-10 px-3.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-primary text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50"
                    >
                      {isResolving ? 'Loading...' : 'Preview'}
                    </button>
                  ) : item.url && isSafeHttpUrl(item.url) ? (
                    <a
                      href={item.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-10 inline-flex items-center px-3.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-primary text-sm font-semibold transition-colors"
                    >
                      Open Link
                    </a>
                  ) : null}

                  <button
                    type="button"
                    disabled={disabled || isStaging}
                    onClick={() => handleRemoveItem(idx)}
                    className="min-h-10 px-3.5 py-1.5 rounded-xl border border-rose-200 bg-white hover:bg-rose-50 text-rose-600 text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50"
                  >
                    Remove
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <PublicationFilePreviewModal
        preview={previewTarget}
        onClose={() => {
          if (previewOwnsBlob && previewTarget?.url.startsWith('blob:')) {
            URL.revokeObjectURL(previewTarget.url);
          }
          setPreviewOwnsBlob(false);
          setPreviewTarget(null);
        }}
      />
    </div>
  );
};

export default ResearchDocumentationFolder;
