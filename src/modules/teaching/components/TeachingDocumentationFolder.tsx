import React, { useMemo, useRef, useState } from 'react';
import {
  Download,
  ExternalLink,
  Eye,
  FileText,
  LayoutGrid,
  Link2,
  List,
  Trash2,
  Upload,
} from 'lucide-react';
import { TeachingVaultItem } from '@logic/types';
import {
  createSafeTeachingId,
  resolveTeachingVaultItemUrl,
} from '@logic/services/TeachingService';
import { showXeenapsDeleteConfirm, showXeenapsToast } from '@logic/utils';
import FileThumbnailPreview, {
  getVaultFileShortBadge,
} from '@ui/components/common/FileThumbnailPreview';
import {
  formatFileSizeLabel,
  getHostDisplayLabel,
  isSafeHttpUrl,
  normalizeTeachingUrl,
} from '../utils/teachingHelpers';
import {
  isStagedTeachingVaultItem,
  revokeStagedTeachingPreviewUrl,
  stageTeachingFilesLocally,
} from '../utils/teachingVaultStaging';
import {
  TeachingFilePreviewModal,
  TeachingPreviewTarget,
} from './TeachingFilePreviewModal';

type ComposerMode = 'CLOSED' | 'LINK' | 'FILE';
type DriveViewMode = 'grid' | 'list';

interface TeachingDocumentationFolderProps {
  items: TeachingVaultItem[];
  onChange: (nextItems: TeachingVaultItem[]) => void;
  onRemovedS3File?: (item: TeachingVaultItem) => void;
  disabled?: boolean;
  readOnlyDemo?: boolean;
}

const insetInputClass =
  'w-full min-w-0 min-h-11 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-base font-normal text-slate-800 placeholder:text-slate-400 placeholder:font-normal focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/10 transition-colors disabled:opacity-50';

export const TeachingDocumentationFolder: React.FC<TeachingDocumentationFolderProps> = ({
  items,
  onChange,
  onRemovedS3File,
  disabled = false,
  readOnlyDemo = false,
}) => {
  const [viewMode, setViewMode] = useState<DriveViewMode>('grid');
  const [composerMode, setComposerMode] = useState<ComposerMode>('CLOSED');
  const [linkLabel, setLinkLabel] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [linkError, setLinkError] = useState('');
  const [fileLabel, setFileLabel] = useState('');
  const [isDragging, setIsDragging] = useState(false);

  const [previewIndex, setPreviewIndex] = useState<number | null>(null);
  const [previewTarget, setPreviewTarget] = useState<TeachingPreviewTarget | null>(null);
  const [isLoadingPreview, setIsLoadingPreview] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const stagedCount = useMemo(
    () => items.filter((item) => isStagedTeachingVaultItem(item)).length,
    [items]
  );

  const handleAttachLink = (e: React.FormEvent) => {
    e.preventDefault();
    if (readOnlyDemo) return;
    const normalized = normalizeTeachingUrl(linkUrl);
    if (!isSafeHttpUrl(normalized)) {
      setLinkError('Please enter a valid URL starting with https:// or http://');
      return;
    }

    const nextItem: TeachingVaultItem = {
      id: createSafeTeachingId(),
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
    showXeenapsToast('success', 'Link added.');
  };

  const processSupportingFiles = async (fileList: FileList | File[]) => {
    if (readOnlyDemo) return;
    const stagedItems = await stageTeachingFilesLocally(fileList, fileLabel);
    if (!stagedItems || stagedItems.length === 0) return;

    onChange([...items, ...stagedItems]);
    setFileLabel('');
    setComposerMode('CLOSED');
    showXeenapsToast(
      'info',
      `${stagedItems.length} file${stagedItems.length > 1 ? 's' : ''} staged. Click Save Changes to upload.`
    );
  };

  const handleFileInputChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && files.length > 0) {
      const copied = Array.from(files);
      e.target.value = '';
      await processSupportingFiles(copied);
    } else {
      e.target.value = '';
    }
  };

  const handleDrop = async (e: React.DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    if (disabled || readOnlyDemo) return;
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      await processSupportingFiles(e.dataTransfer.files);
    }
  };

  const openItemAtIndex = async (idx: number, currentList: TeachingVaultItem[] = items) => {
    const item = currentList[idx];
    if (!item) return;

    setPreviewIndex(idx);
    if (item.type === 'LINK') {
      const safeUrl =
        item.url && isSafeHttpUrl(normalizeTeachingUrl(item.url))
          ? normalizeTeachingUrl(item.url)
          : '';
      setPreviewTarget({
        id: item.id,
        url: safeUrl,
        label: item.label || 'Link',
        isLink: true,
      });
      setIsLoadingPreview(false);
      return;
    }

    if (item._previewUrl) {
      setPreviewTarget({
        id: item.id,
        url: item._previewUrl,
        label: item.label || 'File',
        mimeType: item.mimeType,
        isLink: false,
      });
      setIsLoadingPreview(false);
      return;
    }

    setIsLoadingPreview(true);
    setPreviewTarget({
      id: item.id,
      url: '',
      label: item.label || 'File',
      mimeType: item.mimeType,
      isLink: false,
    });

    try {
      const resolvedUrl = await resolveTeachingVaultItemUrl(item);
      if (!resolvedUrl) {
        showXeenapsToast('error', 'Unable to open file.');
        setPreviewIndex(null);
        setPreviewTarget(null);
        return;
      }
      setPreviewTarget({
        id: item.id,
        url: resolvedUrl,
        label: item.label || 'File',
        mimeType: item.mimeType,
        isLink: false,
      });
    } finally {
      setIsLoadingPreview(false);
    }
  };

  const handleDownloadDirect = async (item: TeachingVaultItem) => {
    if (item.type === 'LINK') {
      const safeUrl =
        item.url && isSafeHttpUrl(normalizeTeachingUrl(item.url))
          ? normalizeTeachingUrl(item.url)
          : '';
      if (safeUrl) window.open(safeUrl, '_blank', 'noopener,noreferrer');
      return;
    }
    const url = item._previewUrl || (await resolveTeachingVaultItemUrl(item));
    if (!url) {
      showXeenapsToast('error', 'Unable to download file.');
      return;
    }
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = item.label || 'file';
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
  };

  const handleDeleteAtIndex = async (idx: number) => {
    if (readOnlyDemo) return;
    const confirmed = await showXeenapsDeleteConfirm(1);
    if (!confirmed) return;

    const target = items[idx];
    if (target?.type === 'FILE') {
      if (isStagedTeachingVaultItem(target)) {
        revokeStagedTeachingPreviewUrl(target._previewUrl);
      } else if (target.fileId) {
        onRemovedS3File?.(target);
      }
    }
    const nextList = items.filter((_, i) => i !== idx);
    onChange(nextList);

    if (previewIndex !== null) {
      if (nextList.length === 0) {
        setPreviewIndex(null);
        setPreviewTarget(null);
      } else {
        const nextIdx = Math.min(idx, nextList.length - 1);
        void openItemAtIndex(nextIdx, nextList);
      }
    }
    showXeenapsToast('info', 'Removed.');
  };

  return (
    <div className="space-y-4">
      {/* Action Bar */}
      <div
        data-tour="teaching-vault-toolbar"
        className="flex flex-wrap items-center justify-between gap-3"
      >
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setComposerMode(composerMode === 'FILE' ? 'CLOSED' : 'FILE')}
            disabled={disabled || readOnlyDemo}
            className="inline-flex items-center justify-center gap-2 min-h-11 sm:min-h-10 px-4 py-2 rounded-xl border border-primary bg-primary hover:bg-primary-dark text-white text-sm font-bold transition-colors cursor-pointer disabled:opacity-50"
          >
            <Upload className="w-4 h-4 shrink-0" />
            <span>Upload File</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setComposerMode(composerMode === 'LINK' ? 'CLOSED' : 'LINK');
              setLinkError('');
            }}
            disabled={disabled || readOnlyDemo}
            className={`inline-flex items-center justify-center gap-2 min-h-11 sm:min-h-10 px-4 py-2 rounded-xl border text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50 ${
              composerMode === 'LINK'
                ? 'bg-primary text-white border-primary'
                : 'bg-white text-primary border-slate-200 hover:border-primary'
            }`}
          >
            <Link2 className="w-4 h-4 shrink-0" />
            <span>Attach Link</span>
          </button>

          {stagedCount > 0 && (
            <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-amber-50 text-amber-800 border border-amber-200 text-xs font-semibold tabular-nums">
              {stagedCount} staged · saves with Save Changes
            </span>
          )}
        </div>

        <div className="inline-flex bg-slate-100 p-1 rounded-xl border border-slate-200/80 gap-1">
          <button
            type="button"
            onClick={() => setViewMode('grid')}
            className={`inline-flex items-center justify-center gap-1.5 min-h-11 sm:min-h-10 px-3.5 py-2 rounded-lg text-sm font-semibold transition-colors cursor-pointer ${
              viewMode === 'grid'
                ? 'bg-primary text-white'
                : 'text-slate-600 hover:text-primary'
            }`}
          >
            <LayoutGrid className="w-4 h-4 shrink-0" />
            <span>Grid</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('list')}
            className={`inline-flex items-center justify-center gap-1.5 min-h-11 sm:min-h-10 px-3.5 py-2 rounded-lg text-sm font-semibold transition-colors cursor-pointer ${
              viewMode === 'list'
                ? 'bg-primary text-white'
                : 'text-slate-600 hover:text-primary'
            }`}
          >
            <List className="w-4 h-4 shrink-0" />
            <span>List</span>
          </button>
        </div>
      </div>

      {/* Inline Link Composer */}
      {composerMode === 'LINK' && (
        <form
          onSubmit={handleAttachLink}
          className="bg-slate-50/70 border border-slate-200 rounded-2xl p-4 space-y-3"
        >
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5">
            <div className="md:col-span-5">
              <label className="block text-sm font-semibold text-primary mb-1.5">
                Label
              </label>
              <input
                type="text"
                value={linkLabel}
                onChange={(e) => setLinkLabel(e.target.value)}
                placeholder="e.g. Session Recording"
                disabled={disabled}
                className={insetInputClass}
              />
            </div>

            <div className="md:col-span-5">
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
                placeholder="e.g. https://..."
                disabled={disabled}
                className={insetInputClass}
              />
            </div>

            <div className="md:col-span-2 grid grid-cols-2 md:flex md:items-end gap-2">
              <button
                type="submit"
                disabled={disabled}
                className="flex-1 min-h-11 px-4 py-2 rounded-xl bg-primary hover:bg-primary-dark text-white text-sm font-bold transition-colors cursor-pointer disabled:opacity-50"
              >
                Save
              </button>
              <button
                type="button"
                onClick={() => setComposerMode('CLOSED')}
                className="min-h-11 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-sm font-semibold transition-colors cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
          {linkError && <p className="text-xs font-medium text-rose-600">{linkError}</p>}
        </form>
      )}

      {/* Inline File Uploader */}
      {composerMode === 'FILE' && (
        <div className="bg-slate-50/70 border border-slate-200 rounded-2xl p-4 space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5 items-end">
            <div className="md:col-span-10">
              <label className="block text-sm font-semibold text-primary mb-1.5">
                Custom File Name (Optional)
              </label>
              <input
                type="text"
                value={fileLabel}
                onChange={(e) => setFileLabel(e.target.value)}
                placeholder="e.g. Official SK Decree 2026"
                disabled={disabled}
                className={insetInputClass}
              />
            </div>
            <div className="md:col-span-2 flex justify-end">
              <button
                type="button"
                onClick={() => setComposerMode('CLOSED')}
                className="w-full min-h-11 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-sm font-semibold transition-colors cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>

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
            className={`flex flex-col items-center justify-center w-full px-4 py-6 border-2 border-dashed rounded-2xl cursor-pointer transition-colors ${
              isDragging
                ? 'bg-sky-50 border-primary'
                : 'bg-white border-slate-200 hover:border-primary/50'
            } ${disabled ? 'opacity-70 pointer-events-none' : ''}`}
          >
            <Upload className="w-5 h-5 text-primary mb-1.5" />
            <span className="text-sm font-bold text-primary text-center">
              Drop files here or click to Upload Files
            </span>
            <span className="text-xs text-slate-500 text-center mt-0.5">
              PDF, images, slides, or documents up to 25 MB · Thumbnail renders immediately before Save
            </span>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              onChange={(e) => void handleFileInputChange(e)}
              disabled={disabled}
              className="hidden"
            />
          </label>
        </div>
      )}

      {/* Drive Content Area */}
      <div data-tour="teaching-vault-content">
        {items.length === 0 ? (
          <div className="bg-slate-50/50 border border-dashed border-slate-200 rounded-2xl py-14 text-center space-y-1.5">
            <p className="text-sm font-semibold text-primary">No documentation attached</p>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Upload SK decrees, classroom photos, attendance exports, or attach recording links above.
            </p>
          </div>
        ) : viewMode === 'grid' ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3.5">
            {items.map((item, idx) => {
              const key = item.id || item.fileId || `idx-${idx}`;
              const isStaged = isStagedTeachingVaultItem(item);
              const badge =
                item.type === 'LINK'
                  ? 'Link'
                  : getVaultFileShortBadge(item.mimeType, item.label);

              return (
                <div
                  key={key}
                  onClick={() => void openItemAtIndex(idx)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      void openItemAtIndex(idx);
                    }
                  }}
                  className="bg-white border border-slate-200 hover:border-primary/50 rounded-2xl overflow-hidden flex flex-col cursor-pointer transition-colors shadow-sm"
                >
                  <div className="h-36 bg-slate-50 border-b border-slate-100 p-2.5 flex items-center justify-center overflow-hidden">
                    {item.type === 'LINK' ? (
                      <div className="px-3 py-1.5 rounded-xl border border-sky-200 bg-white text-primary inline-flex items-center gap-1.5 text-xs font-semibold">
                        <Link2 className="w-4 h-4 shrink-0" />
                        <span>External Link</span>
                      </div>
                    ) : (
                      <FileThumbnailPreview
                        file={item._stagedFile}
                        previewUrl={item._previewUrl || null}
                        resolveRemoteUrl={
                          !item._stagedFile && !item._previewUrl && item.fileId
                            ? () => resolveTeachingVaultItemUrl(item)
                            : null
                        }
                        label={item.label}
                        mimeType={item.mimeType}
                        isStaged={isStaged}
                        variant="aspect"
                        className="max-h-28"
                        fallback={
                          <div
                            className={`px-3 py-2 rounded-xl border inline-flex flex-col items-center gap-1 ${
                              isStaged
                                ? 'bg-amber-50 border-amber-200 text-amber-800'
                                : 'bg-white border-slate-200 text-primary'
                            }`}
                          >
                            <FileText className="w-5 h-5" />
                            <span className="text-xs font-bold">{badge}</span>
                          </div>
                        }
                      />
                    )}
                  </div>

                  <div className="p-3.5 flex-1 flex flex-col justify-between gap-2.5">
                    <div className="space-y-1 min-w-0">
                      <p className="text-sm font-semibold text-slate-800 break-words line-clamp-2">
                        {item.label || 'Untitled'}
                      </p>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {typeof item.sizeBytes === 'number' && item.sizeBytes > 0 && (
                          <span className="text-xs text-slate-500 tabular-nums">
                            {formatFileSizeLabel(item.sizeBytes)}
                          </span>
                        )}
                        {isStaged && (
                          <span className="text-xs font-medium text-amber-700">
                            Pending upload (saves with Save)
                          </span>
                        )}
                      </div>
                    </div>

                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="flex items-center gap-2 pt-2 border-t border-slate-100"
                    >
                      <button
                        type="button"
                        onClick={() => void handleDownloadDirect(item)}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 min-h-11 sm:min-h-10 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:border-primary text-primary text-sm font-semibold transition-colors cursor-pointer"
                      >
                        {item.type === 'LINK' ? (
                          <ExternalLink className="w-4 h-4 shrink-0" />
                        ) : (
                          <Download className="w-4 h-4 shrink-0" />
                        )}
                        <span>{item.type === 'LINK' ? 'Open' : 'Download'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteAtIndex(idx)}
                        disabled={disabled || readOnlyDemo}
                        className="inline-flex items-center justify-center gap-1.5 min-h-11 sm:min-h-10 px-3 py-2 rounded-xl border border-rose-200 bg-white text-rose-600 hover:bg-rose-50 text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50"
                      >
                        <Trash2 className="w-4 h-4 shrink-0" />
                        <span>Delete</span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50/80 border-b border-slate-200 text-xs font-semibold text-primary">
                    <th className="px-4 py-3">Document / Link</th>
                    <th className="px-4 py-3">Type</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {items.map((item, idx) => {
                    const key = item.id || item.fileId || `idx-${idx}`;
                    const isStaged = isStagedTeachingVaultItem(item);
                    const badge =
                      item.type === 'LINK'
                        ? 'Link'
                        : getVaultFileShortBadge(item.mimeType, item.label);
                    return (
                      <tr
                        key={key}
                        onClick={() => void openItemAtIndex(idx)}
                        className="hover:bg-slate-50/70 transition-colors cursor-pointer"
                      >
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3 min-w-0">
                            {item.type === 'LINK' ? (
                              <div className="w-12 h-12 rounded-lg border border-sky-200 bg-sky-50 text-primary flex flex-col items-center justify-center shrink-0">
                                <Link2 className="w-4 h-4" />
                                <span className="text-xs font-semibold leading-none mt-0.5">
                                  Link
                                </span>
                              </div>
                            ) : (
                              <FileThumbnailPreview
                                file={item._stagedFile}
                                previewUrl={item._previewUrl || null}
                                resolveRemoteUrl={
                                  !item._stagedFile && !item._previewUrl && item.fileId
                                    ? () => resolveTeachingVaultItemUrl(item)
                                    : null
                                }
                                label={item.label}
                                mimeType={item.mimeType}
                                isStaged={isStaged}
                                variant="compact"
                              />
                            )}
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-slate-800 truncate max-w-md">
                                {item.label || 'Untitled'}
                              </p>
                              {isStaged && (
                                <p className="text-xs font-medium text-amber-700">
                                  Pending upload (saves with Save)
                                </p>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <span className="px-2.5 py-0.5 rounded-lg border border-slate-200 bg-slate-50 text-xs font-semibold text-primary">
                            {badge}
                          </span>
                        </td>
                        <td
                          onClick={(e) => e.stopPropagation()}
                          className="px-4 py-3 text-right"
                        >
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => void openItemAtIndex(idx)}
                              className="inline-flex items-center justify-center gap-1.5 min-h-11 sm:min-h-10 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:border-primary text-primary text-sm font-semibold transition-colors cursor-pointer"
                            >
                              <Eye className="w-4 h-4 shrink-0" />
                              <span>View</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDownloadDirect(item)}
                              className="inline-flex items-center justify-center gap-1.5 min-h-11 sm:min-h-10 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:border-primary text-primary text-sm font-semibold transition-colors cursor-pointer"
                            >
                              {item.type === 'LINK' ? (
                                <ExternalLink className="w-4 h-4 shrink-0" />
                              ) : (
                                <Download className="w-4 h-4 shrink-0" />
                              )}
                              <span>{item.type === 'LINK' ? 'Open' : 'Download'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeleteAtIndex(idx)}
                              disabled={disabled || readOnlyDemo}
                              className="inline-flex items-center justify-center gap-1.5 min-h-11 sm:min-h-10 px-3.5 py-2 rounded-xl border border-rose-200 bg-white text-rose-600 hover:bg-rose-50 text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50"
                            >
                              <Trash2 className="w-4 h-4 shrink-0" />
                              <span>Delete</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      <TeachingFilePreviewModal
        preview={previewTarget}
        hasPrevious={previewIndex !== null && previewIndex > 0}
        hasNext={previewIndex !== null && previewIndex < items.length - 1}
        isLoadingItem={isLoadingPreview}
        onPrevious={() => {
          if (previewIndex !== null && previewIndex > 0) {
            void openItemAtIndex(previewIndex - 1);
          }
        }}
        onNext={() => {
          if (previewIndex !== null && previewIndex < items.length - 1) {
            void openItemAtIndex(previewIndex + 1);
          }
        }}
        onDelete={
          readOnlyDemo
            ? undefined
            : () => {
                if (previewIndex !== null) {
                  void handleDeleteAtIndex(previewIndex);
                }
              }
        }
        onClose={() => {
          setPreviewIndex(null);
          setPreviewTarget(null);
        }}
      />
    </div>
  );
};

export default TeachingDocumentationFolder;
