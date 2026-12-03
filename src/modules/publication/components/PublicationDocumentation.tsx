import React, { useRef, useState } from 'react';
import {
  ArrowPathIcon,
  CloudArrowUpIcon,
  DocumentTextIcon,
  FolderOpenIcon,
  LinkIcon,
  TrashIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline';
import { PublicationVaultItem } from '@logic/types';
import {
  createSafePublicationId,
  resolvePublicationVaultItemUrl,
} from '@logic/services/PublicationService';
import { showXeenapsToast } from '@logic/utils';
import FileThumbnailPreview from '@ui/components/common/FileThumbnailPreview';
import {
  formatFileSizeLabel,
  getHostDisplayLabel,
  isSafeHttpUrl,
  normalizePublicationUrl,
} from '../utils/publicationHelpers';
import {
  isStagedPublicationVaultItem,
  revokeStagedPublicationVaultItemPreview,
  stagePublicationFilesLocally,
} from '../utils/publicationVaultStaging';
import { PublicationPreviewTarget } from './PublicationFilePreviewModal';

type ComposerMode = 'CLOSED' | 'LINK' | 'FILE';

interface PublicationDocumentationProps {
  items: PublicationVaultItem[];
  onChange: (nextItems: PublicationVaultItem[]) => void;
  onRemovedS3File?: (item: PublicationVaultItem) => void;
  onPreviewFile?: (preview: PublicationPreviewTarget) => void;
  disabled?: boolean;
}

export const PublicationDocumentation: React.FC<PublicationDocumentationProps> = ({
  items,
  onChange,
  onRemovedS3File,
  onPreviewFile,
  disabled = false,
}) => {
  const [composerMode, setComposerMode] = useState<ComposerMode>('CLOSED');
  const [linkLabel, setLinkLabel] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [linkError, setLinkError] = useState('');
  const [fileLabel, setFileLabel] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [isStaging, setIsStaging] = useState(false);
  const [resolvingKey, setResolvingKey] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleAttachLink = (e: React.FormEvent) => {
    e.preventDefault();
    const normalized = normalizePublicationUrl(linkUrl);
    if (!isSafeHttpUrl(normalized)) {
      setLinkError('Please enter a valid URL starting with https:// or http://');
      return;
    }

    const nextItem: PublicationVaultItem = {
      id: createSafePublicationId(),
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
      const stagedItems = await stagePublicationFilesLocally(files, fileLabel);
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

  const handleOpenFileItem = async (item: PublicationVaultItem, idx: number) => {
    if (item._previewUrl) {
      onPreviewFile?.({
        url: item._previewUrl,
        label: item.label || 'Staged Document',
        mimeType: item.mimeType,
      });
      return;
    }

    const key = item.id || `pub-vault-${idx}`;
    setResolvingKey(key);
    let resolvedUrl: string | null = null;
    try {
      resolvedUrl = await resolvePublicationVaultItemUrl(item);
    } finally {
      setResolvingKey(null);
    }

    if (!resolvedUrl) {
      showXeenapsToast('error', 'Unable to open supporting file from storage.');
      return;
    }

    onPreviewFile?.({
      url: resolvedUrl,
      label: item.label || 'Supporting Document',
      mimeType: item.mimeType,
    });
  };

  const handleRemoveItem = (idx: number) => {
    const target = items[idx];
    if (!target) return;

    if (isStagedPublicationVaultItem(target)) {
      revokeStagedPublicationVaultItemPreview(target);
    } else if (target.type === 'FILE' && target.fileId) {
      onRemovedS3File?.(target);
    }

    onChange(items.filter((_, i) => i !== idx));
    showXeenapsToast('info', 'Documentation item removed.');
  };

  const linkItems = items
    .map((item, idx) => ({ item, idx }))
    .filter(({ item }) => item.type === 'LINK');
  const fileItems = items
    .map((item, idx) => ({ item, idx }))
    .filter(({ item }) => item.type === 'FILE');
  const pendingUploadCount = items.filter(isStagedPublicationVaultItem).length;

  return (
    <div className="bg-slate-50/50 border border-slate-200/80 rounded-2xl p-4 sm:p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0 space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <FolderOpenIcon className="w-5 h-5 text-primary shrink-0" />
            <h3 className="text-lg font-bold text-primary">Documentation</h3>
            {pendingUploadCount > 0 && (
              <span className="px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-800 text-xs font-semibold tabular-nums">
                {pendingUploadCount} pending upload
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500 leading-relaxed">
            Stage files for instant thumbnail preview, or attach external URLs. Staged files upload when you click Save.
          </p>
        </div>

        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full sm:w-auto shrink-0">
          <button
            type="button"
            onClick={() => {
              setComposerMode(composerMode === 'LINK' ? 'CLOSED' : 'LINK');
              setLinkError('');
            }}
            disabled={disabled || isStaging}
            className={`inline-flex items-center justify-center gap-2 min-h-11 px-3.5 py-2 rounded-xl border text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50 ${
              composerMode === 'LINK'
                ? 'bg-primary text-white border-primary'
                : 'bg-white text-primary border-slate-200 hover:bg-slate-50 hover:border-primary'
            }`}
          >
            <LinkIcon className="w-4 h-4 shrink-0" />
            <span>Attach Link</span>
          </button>

          <button
            type="button"
            onClick={() => setComposerMode(composerMode === 'FILE' ? 'CLOSED' : 'FILE')}
            disabled={disabled || isStaging}
            className={`inline-flex items-center justify-center gap-2 min-h-11 px-3.5 py-2 rounded-xl border text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50 ${
              composerMode === 'FILE'
                ? 'bg-primary text-white border-primary'
                : 'bg-white text-primary border-slate-200 hover:bg-slate-50 hover:border-primary'
            }`}
          >
            <CloudArrowUpIcon className="w-4 h-4 shrink-0" />
            <span>Upload File</span>
          </button>
        </div>
      </div>

      {composerMode === 'LINK' && (
        <form
          onSubmit={handleAttachLink}
          className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3.5"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-base font-bold text-primary">Attach External Link</span>
            <button
              type="button"
              onClick={() => {
                setComposerMode('CLOSED');
                setLinkError('');
              }}
              className="inline-flex items-center gap-1.5 min-h-11 px-3 py-2 rounded-xl text-sm font-semibold text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
            >
              <XMarkIcon className="w-4 h-4 shrink-0" />
              <span>Close</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5">
            <div className="md:col-span-5 min-w-0">
              <label className="block text-sm font-semibold text-primary mb-1.5">
                Link Label
              </label>
              <input
                type="text"
                value={linkLabel}
                onChange={(e) => setLinkLabel(e.target.value)}
                placeholder="e.g. Google Drive Manuscript, OJS Submission"
                disabled={disabled}
                className="w-full min-w-0 min-h-11 px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50/70 text-base font-normal text-slate-800 placeholder:text-slate-400 placeholder:font-normal focus:outline-none focus:bg-white focus:border-primary focus:ring-2 focus:ring-primary/10 transition-colors"
              />
            </div>

            <div className="md:col-span-5 min-w-0">
              <label className="block text-sm font-semibold text-primary mb-1.5">
                URL <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                value={linkUrl}
                onChange={(e) => {
                  setLinkUrl(e.target.value);
                  setLinkError('');
                }}
                placeholder="e.g. https://drive.google.com/..."
                disabled={disabled}
                className="w-full min-w-0 min-h-11 px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50/70 text-base font-mono font-normal text-slate-800 placeholder:text-slate-400 placeholder:font-normal focus:outline-none focus:bg-white focus:border-primary focus:ring-2 focus:ring-primary/10 transition-colors"
              />
            </div>

            <div className="md:col-span-2 flex items-end">
              <button
                type="submit"
                disabled={disabled}
                className="w-full inline-flex items-center justify-center gap-2 min-h-11 px-4 py-2 rounded-xl bg-primary hover:bg-primary-dark text-white text-sm font-bold transition-colors cursor-pointer disabled:opacity-50"
              >
                <span>Save Link</span>
              </button>
            </div>
          </div>

          {linkError && <p className="text-xs font-medium text-rose-600">{linkError}</p>}
        </form>
      )}

      {composerMode === 'FILE' && (
        <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-base font-bold text-primary">Stage Supporting Files</span>
            <button
              type="button"
              onClick={() => setComposerMode('CLOSED')}
              disabled={isStaging}
              className="inline-flex items-center gap-1.5 min-h-11 px-3 py-2 rounded-xl text-sm font-semibold text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer disabled:opacity-50"
            >
              <XMarkIcon className="w-4 h-4 shrink-0" />
              <span>Close</span>
            </button>
          </div>

          <div className="min-w-0">
            <label className="block text-sm font-semibold text-primary mb-1.5">
              Custom File Label (Optional for Single File)
            </label>
            <input
              type="text"
              value={fileLabel}
              onChange={(e) => setFileLabel(e.target.value)}
              placeholder="e.g. Published Article PDF, Letter of Acceptance (LoA), HKI Certificate"
              disabled={disabled || isStaging}
              className="w-full min-w-0 min-h-11 px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50/70 text-base font-normal text-slate-800 placeholder:text-slate-400 placeholder:font-normal focus:outline-none focus:bg-white focus:border-primary focus:ring-2 focus:ring-primary/10 transition-colors"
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
              if (!disabled && !isStaging && !isDragging) setIsDragging(true);
            }}
            onDragLeave={(e) => {
              e.preventDefault();
              e.stopPropagation();
              if (e.currentTarget.contains(e.relatedTarget as Node)) return;
              setIsDragging(false);
            }}
            onDrop={handleDrop}
            className={`relative flex items-center justify-center w-full px-4 py-6 border-2 border-dashed rounded-2xl cursor-pointer transition-colors ${
              isDragging
                ? 'bg-sky-50 border-primary ring-2 ring-primary/20'
                : 'bg-slate-50/70 border-slate-200 hover:bg-slate-50 hover:border-primary/40'
            } ${disabled || isStaging ? 'opacity-70 pointer-events-none' : ''}`}
          >
            <div className="flex flex-col items-center justify-center gap-1.5 text-center w-full">
              <CloudArrowUpIcon className="w-7 h-7 text-primary shrink-0" />
              <div className="space-y-0.5">
                <span className="font-bold text-sm text-primary block">
                  Drop files here or click to preview thumbnail
                </span>
                <span className="text-xs text-slate-500 block">
                  PDF, Word, Excel, Images, or LoA up to 25 MB per file · Saved to storage on Save
                </span>
              </div>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              multiple
              onChange={handleFileInputChange}
              disabled={disabled || isStaging}
              className="hidden"
            />
          </label>
        </div>
      )}

      {items.length === 0 ? (
        <div className="bg-white border border-dashed border-slate-200 rounded-xl p-6 text-center space-y-1.5">
          <p className="text-sm font-semibold text-slate-700">
            No supporting documentation attached yet
          </p>
          <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
            Use Attach Link or Upload File above to stage manuscripts, LoA letters, certificates, or final PDFs.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <span className="text-sm font-bold text-primary">
                External Links ({linkItems.length})
              </span>
            </div>

            {linkItems.length === 0 ? (
              <p className="text-sm text-slate-400 py-2">No external links attached.</p>
            ) : (
              <div className="space-y-2.5">
                {linkItems.map(({ item, idx }) => {
                  const safeUrl =
                    item.url && isSafeHttpUrl(item.url)
                      ? normalizePublicationUrl(item.url)
                      : '';
                  return (
                    <div
                      key={item.id || `link-${idx}`}
                      className="p-3 rounded-xl border border-slate-100 bg-slate-50/60 space-y-2.5"
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        <LinkIcon className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-semibold text-slate-800 break-words">
                            {item.label || 'External Resource'}
                          </p>
                          {safeUrl && (
                            <p className="text-xs font-mono text-slate-500 break-all mt-0.5">
                              {safeUrl}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-end gap-2">
                        {safeUrl && (
                          <a
                            href={safeUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center justify-center gap-2 min-h-11 px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-primary hover:border-primary text-sm font-semibold transition-colors"
                          >
                            <LinkIcon className="w-4 h-4 shrink-0" />
                            <span>Open Link</span>
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => handleRemoveItem(idx)}
                          disabled={disabled}
                          className="inline-flex items-center justify-center gap-2 min-h-11 px-3.5 py-2 rounded-xl bg-white border border-rose-200 text-rose-600 hover:bg-rose-50 text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50"
                        >
                          <TrashIcon className="w-4 h-4 shrink-0" />
                          <span>Remove</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <span className="text-sm font-bold text-primary">
                Supporting Files ({fileItems.length})
              </span>
            </div>

            {fileItems.length === 0 ? (
              <p className="text-sm text-slate-400 py-2">No supporting files attached.</p>
            ) : (
              <div className="space-y-2.5">
                {fileItems.map(({ item, idx }) => {
                  const key = item.id || `pub-vault-${idx}`;
                  const isResolving = resolvingKey === key;
                  const isStaged = isStagedPublicationVaultItem(item);
                  const sizeLabel =
                    typeof item.sizeBytes === 'number' && item.sizeBytes > 0
                      ? formatFileSizeLabel(item.sizeBytes)
                      : '';
                  return (
                    <div
                      key={key}
                      className="p-3 rounded-xl border border-slate-100 bg-slate-50/60 space-y-2.5"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <FileThumbnailPreview
                          file={item._stagedFile}
                          previewUrl={item._previewUrl || null}
                          label={item.label}
                          mimeType={item.mimeType}
                          isStaged={isStaged}
                          variant="compact"
                        />

                        <div className="min-w-0 flex-1 space-y-0.5">
                          <p className="text-sm font-semibold text-slate-800 break-words leading-snug">
                            {item.label || 'Supporting File'}
                          </p>
                          <p className="text-xs text-slate-500 truncate">
                            {[
                              isStaged
                                ? 'Ready to upload (saves with Save)'
                                : 'Stored File',
                              sizeLabel,
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => void handleOpenFileItem(item, idx)}
                          disabled={disabled || isResolving}
                          className="inline-flex items-center justify-center gap-2 min-h-11 px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-primary hover:border-primary text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50"
                        >
                          {isResolving ? (
                            <ArrowPathIcon className="w-4 h-4 animate-spin shrink-0" />
                          ) : (
                            <DocumentTextIcon className="w-4 h-4 shrink-0" />
                          )}
                          <span>{isResolving ? 'Opening...' : 'Preview'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemoveItem(idx)}
                          disabled={disabled || isStaging}
                          className="inline-flex items-center justify-center gap-2 min-h-11 px-3.5 py-2 rounded-xl bg-white border border-rose-200 text-rose-600 hover:bg-rose-50 text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50"
                        >
                          <TrashIcon className="w-4 h-4 shrink-0" />
                          <span>Remove</span>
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
    </div>
  );
};

export default PublicationDocumentation;
