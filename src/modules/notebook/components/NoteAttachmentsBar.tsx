import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Download,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  Link2,
  Loader2,
  Plus,
  Trash2,
  Upload,
  Video,
  X,
} from 'lucide-react';
import { NoteAttachment } from '@logic/types';
import {
  createSafeNoteUuid,
  resolveNoteAttachmentUrl,
} from '@logic/services/NoteService';
import { showXeenapsToast } from '@logic/utils';
import {
  getNoteUrlHostLabel,
  isSafeNoteUrl,
  normalizeNoteUrlInput,
  parseNoteVideoEmbed,
} from '../utils/noteMediaUtils';

export type AttachmentComposerTab = 'IMAGE' | 'VIDEO' | 'LINK' | 'FILE';

export interface StagedLocalAttachmentFile {
  file: File;
  previewUrl: string;
  thumbnailDataUrl?: string;
}

interface NoteAttachmentsBarProps {
  attachments: NoteAttachment[];
  onChange: (next: NoteAttachment[]) => void;
  requestedTab?: { tab: AttachmentComposerTab; nonce: number } | null;
  pendingFiles?: Record<string, StagedLocalAttachmentFile>;
  onStageLocalFile?: (att: NoteAttachment, staged: StagedLocalAttachmentFile) => void;
  onRemovedS3File?: (att: NoteAttachment) => void;
  onRemovedPendingFile?: (attId: string) => void;
}

const formatFileSize = (bytes?: number): string => {
  if (!bytes || !Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

const getFileExtLabel = (label?: string, mimeType?: string): string => {
  const name = (label || '').trim();
  const dotIdx = name.lastIndexOf('.');
  if (dotIdx > 0 && dotIdx < name.length - 1) {
    return name.slice(dotIdx + 1, dotIdx + 5).toUpperCase();
  }
  if (mimeType) {
    const slash = mimeType.indexOf('/');
    if (slash >= 0) return mimeType.slice(slash + 1, slash + 5).toUpperCase();
  }
  return 'FILE';
};

const isImageAttachment = (att: NoteAttachment): boolean => {
  if (att.mimeType && att.mimeType.toLowerCase().startsWith('image/')) return true;
  return /\.(png|jpe?g|gif|webp|bmp|svg|avif)$/i.test(att.label || '');
};

const isPdfAttachment = (att: NoteAttachment): boolean => {
  if (att.mimeType && att.mimeType.toLowerCase().includes('pdf')) return true;
  return /\.pdf$/i.test(att.label || '');
};

const isTextLikeAttachment = (att: NoteAttachment): boolean => {
  const mime = (att.mimeType || '').toLowerCase();
  if (mime.startsWith('text/') || mime.includes('json') || mime.includes('xml')) return true;
  return /\.(txt|md|csv|json|xml|log)$/i.test(att.label || '');
};

const createImageThumbnailDataUrl = (file: File): Promise<string | undefined> =>
  new Promise((resolve) => {
    if (!file.type.startsWith('image/') || file.size > 12 * 1024 * 1024) {
      resolve(undefined);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') {
        resolve(undefined);
        return;
      }
      const img = new Image();
      img.onload = () => {
        try {
          const maxDim = 160;
          const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round((img.width || maxDim) * scale));
          canvas.height = Math.max(1, Math.round((img.height || maxDim) * scale));
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(typeof reader.result === 'string' ? reader.result : undefined);
            return;
          }
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL('image/webp', 0.8));
        } catch {
          resolve(typeof reader.result === 'string' ? reader.result : undefined);
        }
      };
      img.onerror = () => resolve(undefined);
      img.src = reader.result;
    };
    reader.onerror = () => resolve(undefined);
    reader.readAsDataURL(file);
  });

export const NoteAttachmentsBar: React.FC<NoteAttachmentsBarProps> = ({
  attachments,
  onChange,
  requestedTab,
  pendingFiles = {},
  onStageLocalFile,
  onRemovedS3File,
  onRemovedPendingFile,
}) => {
  const [composerOpen, setComposerOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<AttachmentComposerTab>('IMAGE');
  const [urlInput, setUrlInput] = useState('');
  const [labelInput, setLabelInput] = useState('');
  const [formError, setFormError] = useState('');
  const [isStaging, setIsStaging] = useState(false);
  const [resolvingId, setResolvingId] = useState<string | null>(null);
  const [lightboxImage, setLightboxImage] = useState<{ url: string; label: string } | null>(null);
  const [filePreview, setFilePreview] = useState<{
    url: string;
    label: string;
    mimeType: string;
    kind: 'image' | 'pdf' | 'text' | 'other';
    sizeBytes?: number;
  } | null>(null);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const [savedImageThumbUrls, setSavedImageThumbUrls] = useState<Record<string, string>>({});

  const fileInputRef = useRef<HTMLInputElement>(null);
  const urlFieldRef = useRef<HTMLInputElement>(null);
  const resolvingThumbsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!requestedTab) return;
    setActiveTab(requestedTab.tab);
    setComposerOpen(true);
    setFormError('');
    window.setTimeout(() => {
      urlFieldRef.current?.focus();
    }, 60);
  }, [requestedTab]);

  useEffect(() => {
    if (!lightboxImage && !filePreview) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLightboxImage(null);
        setFilePreview(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightboxImage, filePreview]);

  // Lazily resolve thumbnails for persisted S3 image attachments
  useEffect(() => {
    let cancelled = false;
    const savedImgAtts = attachments.filter(
      (att) =>
        att.type === 'FILE' &&
        Boolean(att.fileId) &&
        Boolean(att.id) &&
        isImageAttachment(att) &&
        !savedImageThumbUrls[att.id!] &&
        !resolvingThumbsRef.current.has(att.id!)
    );

    if (savedImgAtts.length === 0) return;

    for (const att of savedImgAtts) {
      const id = att.id!;
      resolvingThumbsRef.current.add(id);
      void resolveNoteAttachmentUrl(att).then((resolved) => {
        if (!cancelled && resolved) {
          setSavedImageThumbUrls((prev) => ({ ...prev, [id]: resolved }));
        }
      });
    }

    return () => {
      cancelled = true;
    };
  }, [attachments, savedImageThumbUrls]);

  const handleAddUrlAttachment = (e: React.FormEvent) => {
    e.preventDefault();
    if (activeTab === 'FILE') return;

    const normalized = normalizeNoteUrlInput(urlInput);
    if (!isSafeNoteUrl(normalized)) {
      setFormError('Please enter a valid URL starting with https:// or http://');
      return;
    }

    const defaultLabel =
      activeTab === 'IMAGE'
        ? `Image (${getNoteUrlHostLabel(normalized)})`
        : activeTab === 'VIDEO'
        ? `Video (${getNoteUrlHostLabel(normalized)})`
        : getNoteUrlHostLabel(normalized);

    const nextItem: NoteAttachment = {
      id: createSafeNoteUuid(),
      type: activeTab,
      label: labelInput.trim() || defaultLabel,
      url: normalized,
    };

    onChange([...attachments, nextItem]);
    setUrlInput('');
    setLabelInput('');
    setFormError('');
    setComposerOpen(false);
  };

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setIsStaging(true);
    setFormError('');
    try {
      const previewUrl = URL.createObjectURL(file);
      const thumbnailDataUrl = await createImageThumbnailDataUrl(file);
      const attId = createSafeNoteUuid();

      const nextAtt: NoteAttachment = {
        id: attId,
        type: 'FILE',
        label: labelInput.trim() || file.name,
        mimeType: file.type || 'application/octet-stream',
        sizeBytes: file.size,
      };

      onStageLocalFile?.(nextAtt, {
        file,
        previewUrl,
        thumbnailDataUrl,
      });

      onChange([...attachments, nextAtt]);
      setLabelInput('');
      setComposerOpen(false);
    } catch {
      showXeenapsToast('error', 'Unable to read selected file.');
    } finally {
      setIsStaging(false);
    }
  };

  const handleOpenFile = async (att: NoteAttachment, idx: number) => {
    const key = att.id || `${idx}`;
    const localStaged = att.id ? pendingFiles[att.id] : undefined;

    const kind: 'image' | 'pdf' | 'text' | 'other' = isImageAttachment(att)
      ? 'image'
      : isPdfAttachment(att)
      ? 'pdf'
      : isTextLikeAttachment(att)
      ? 'text'
      : 'other';

    if (localStaged?.previewUrl) {
      setFilePreview({
        url: localStaged.previewUrl,
        label: att.label || localStaged.file.name,
        mimeType: att.mimeType || localStaged.file.type || 'application/octet-stream',
        kind,
        sizeBytes: att.sizeBytes ?? localStaged.file.size,
      });
      return;
    }

    setResolvingId(key);
    try {
      const resolved = await resolveNoteAttachmentUrl(att);
      if (!resolved) {
        showXeenapsToast('error', 'Unable to resolve attachment URL.');
        return;
      }
      setFilePreview({
        url: resolved,
        label: att.label || 'Attached File',
        mimeType: att.mimeType || 'application/octet-stream',
        kind,
        sizeBytes: att.sizeBytes,
      });
    } finally {
      setResolvingId(null);
    }
  };

  const handleRemove = (idx: number) => {
    const target = attachments[idx];
    if (target?.type === 'FILE') {
      if (target.id && pendingFiles[target.id]) {
        onRemovedPendingFile?.(target.id);
      } else if (target.fileId) {
        onRemovedS3File?.(target);
      }
    }
    onChange(attachments.filter((_, i) => i !== idx));
  };

  const imageAttachments = attachments
    .map((att, idx) => ({ att, idx }))
    .filter(({ att }) => att.type === 'IMAGE');

  const videoAttachments = attachments
    .map((att, idx) => ({ att, idx }))
    .filter(({ att }) => att.type === 'VIDEO');

  const linkAttachments = attachments
    .map((att, idx) => ({ att, idx }))
    .filter(({ att }) => att.type === 'LINK');

  const fileAttachments = attachments
    .map((att, idx) => ({ att, idx }))
    .filter(({ att }) => att.type === 'FILE');

  return (
    <div className="space-y-3 pt-2">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h4 className="text-sm font-bold text-primary">
            Attachments &amp; Media ({attachments.length})
          </h4>
        </div>

        {!composerOpen && (
          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => {
                setActiveTab('IMAGE');
                setComposerOpen(true);
                setFormError('');
              }}
              className="min-h-11 inline-flex items-center justify-center sm:justify-start gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-sm font-semibold text-primary transition-colors cursor-pointer"
            >
              <ImageIcon className="w-4 h-4 shrink-0" />
              <span>Image Link</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('VIDEO');
                setComposerOpen(true);
                setFormError('');
              }}
              className="min-h-11 inline-flex items-center justify-center sm:justify-start gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-sm font-semibold text-primary transition-colors cursor-pointer"
            >
              <Video className="w-4 h-4 shrink-0" />
              <span>Video Link</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('LINK');
                setComposerOpen(true);
                setFormError('');
              }}
              className="min-h-11 inline-flex items-center justify-center sm:justify-start gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-sm font-semibold text-primary transition-colors cursor-pointer"
            >
              <Link2 className="w-4 h-4 shrink-0" />
              <span>Any Link</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('FILE');
                setComposerOpen(true);
                setFormError('');
              }}
              className="min-h-11 inline-flex items-center justify-center sm:justify-start gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-sm font-semibold text-slate-700 transition-colors cursor-pointer"
            >
              <Upload className="w-4 h-4 shrink-0" />
              <span>Upload File</span>
            </button>
          </div>
        )}
      </div>

      {composerOpen && (
        <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-3">
          <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2">
            <div className="grid grid-cols-2 sm:inline-flex items-center gap-1 p-1 rounded-xl bg-slate-200/70 w-full sm:w-auto">
              {(
                [
                  { id: 'IMAGE', label: 'Image Link' },
                  { id: 'VIDEO', label: 'Video Link' },
                  { id: 'LINK', label: 'Any Link' },
                  { id: 'FILE', label: 'Upload File' },
                ] as { id: AttachmentComposerTab; label: string }[]
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(tab.id);
                    setFormError('');
                  }}
                  className={`min-h-10 px-3 py-1.5 rounded-lg text-sm font-semibold text-center transition-colors cursor-pointer ${
                    activeTab === tab.id
                      ? 'bg-primary text-white shadow-sm'
                      : 'text-slate-600 hover:text-primary'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => {
                setComposerOpen(false);
                setFormError('');
              }}
              className="min-h-10 inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold shadow-sm transition-colors cursor-pointer self-end sm:self-auto shrink-0"
            >
              <X className="w-4 h-4 shrink-0" />
              <span>Close</span>
            </button>
          </div>

          {activeTab === 'FILE' ? (
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center">
              <div className="sm:col-span-7">
                <input
                  type="text"
                  value={labelInput}
                  onChange={(e) => setLabelInput(e.target.value)}
                  placeholder="Optional custom file title..."
                  className="w-full min-h-11 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-base font-normal text-slate-800 placeholder-slate-400 focus:outline-none focus:border-primary"
                />
              </div>
              <div className="sm:col-span-5 flex justify-end">
                <input
                  ref={fileInputRef}
                  type="file"
                  onChange={handleFileSelect}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isStaging}
                  className="w-full min-h-11 inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-primary text-white text-sm font-bold hover:bg-primary-dark transition-colors disabled:opacity-60 cursor-pointer"
                >
                  {isStaging ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                      <span>Staging...</span>
                    </>
                  ) : (
                    <>
                      <Upload className="w-4 h-4 shrink-0" />
                      <span>Select File</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleAddUrlAttachment} className="space-y-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                <div className="sm:col-span-7">
                  <input
                    ref={urlFieldRef}
                    type="text"
                    value={urlInput}
                    onChange={(e) => {
                      setUrlInput(e.target.value);
                      setFormError('');
                    }}
                    placeholder={
                      activeTab === 'IMAGE'
                        ? 'Paste image URL (https://.../figure.png)'
                        : activeTab === 'VIDEO'
                        ? 'Paste YouTube, Vimeo, Drive, or MP4 URL'
                        : 'Paste any resource URL (https://...)'
                    }
                    className="w-full min-h-11 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-base font-normal text-slate-800 placeholder-slate-400 focus:outline-none focus:border-primary"
                  />
                </div>
                <div className="sm:col-span-3">
                  <input
                    type="text"
                    value={labelInput}
                    onChange={(e) => setLabelInput(e.target.value)}
                    placeholder="Title / Caption (optional)"
                    className="w-full min-h-11 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-base font-normal text-slate-800 placeholder-slate-400 focus:outline-none focus:border-primary"
                  />
                </div>
                <div className="sm:col-span-2">
                  <button
                    type="submit"
                    className="w-full min-h-11 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-primary text-white text-sm font-bold hover:bg-primary-dark transition-colors cursor-pointer"
                  >
                    <Plus className="w-4 h-4 shrink-0" />
                    <span>Attach</span>
                  </button>
                </div>
              </div>
              {formError && (
                <p className="text-xs font-medium text-rose-600">{formError}</p>
              )}
            </form>
          )}
        </div>
      )}

      {imageAttachments.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {imageAttachments.map(({ att, idx }) => {
            const key = att.id || `img-${idx}`;
            const safeUrl = att.url && isSafeNoteUrl(att.url) ? normalizeNoteUrlInput(att.url) : '';
            const hasFailed = Boolean(failedImages[key]);

            return (
              <div
                key={key}
                className="rounded-xl border border-slate-200 bg-white overflow-hidden flex flex-col"
              >
                {safeUrl && !hasFailed ? (
                  <button
                    type="button"
                    onClick={() => setLightboxImage({ url: safeUrl, label: att.label || 'Image Attachment' })}
                    className="w-full h-36 bg-slate-100 overflow-hidden cursor-zoom-in block"
                    title="Click to enlarge"
                  >
                    <img
                      src={safeUrl}
                      alt={att.label || 'Attached image'}
                      onError={() => setFailedImages((prev) => ({ ...prev, [key]: true }))}
                      className="w-full h-full object-cover"
                    />
                  </button>
                ) : (
                  <div className="w-full h-24 bg-slate-50 flex flex-col items-center justify-center text-slate-400 text-xs gap-1 px-3 text-center">
                    <ImageIcon className="w-5 h-5" />
                    <span className="truncate max-w-full">Image preview unavailable</span>
                  </div>
                )}

                <div className="px-3 py-2 flex items-center justify-between gap-2 border-t border-slate-100">
                  <span className="text-xs font-semibold text-slate-700 truncate flex-1">
                    {att.label || 'Image Link'}
                  </span>
                  <div className="flex items-center gap-1 shrink-0">
                    {safeUrl && (
                      <a
                        href={safeUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-10 min-w-10 inline-flex items-center justify-center rounded-lg text-slate-500 hover:text-primary hover:bg-slate-100 transition-colors"
                        title="Open Image"
                      >
                        <ExternalLink className="w-4 h-4" />
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => handleRemove(idx)}
                      className="min-h-10 min-w-10 inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                      title="Remove Attachment"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {videoAttachments.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {videoAttachments.map(({ att, idx }) => {
            const key = att.id || `vid-${idx}`;
            const safeUrl = att.url && isSafeNoteUrl(att.url) ? normalizeNoteUrlInput(att.url) : '';
            const embed = safeUrl ? parseNoteVideoEmbed(safeUrl) : null;

            return (
              <div
                key={key}
                className="rounded-xl border border-slate-200 bg-white overflow-hidden flex flex-col"
              >
                {embed?.provider === 'direct' ? (
                  <video
                    src={embed.embedUrl}
                    controls
                    className="w-full aspect-video bg-slate-900"
                  />
                ) : embed ? (
                  <iframe
                    src={embed.embedUrl}
                    title={att.label || 'Embedded Video'}
                    className="w-full aspect-video bg-slate-900 border-0"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                  />
                ) : (
                  <div className="w-full py-6 px-4 bg-slate-50 flex items-center justify-center gap-2 text-xs font-medium text-slate-500">
                    <Video className="w-4 h-4 text-primary" />
                    <span className="truncate">{safeUrl || 'External Video Link'}</span>
                  </div>
                )}

                <div className="px-3 py-2 flex items-center justify-between gap-2 border-t border-slate-100">
                  <span className="text-xs font-semibold text-slate-700 truncate flex-1">
                    {att.label || 'Video Attachment'}
                  </span>
                  <div className="flex items-center gap-1 shrink-0">
                    {safeUrl && (
                      <a
                        href={safeUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-10 min-w-10 inline-flex items-center justify-center rounded-lg text-slate-500 hover:text-primary hover:bg-slate-100 transition-colors"
                        title="Open Video"
                      >
                        <ExternalLink className="w-4 h-4" />
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => handleRemove(idx)}
                      className="min-h-10 min-w-10 inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                      title="Remove Video"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {fileAttachments.length > 0 && (
        <div className="space-y-2">
          {fileAttachments.map(({ att, idx }) => {
            const key = att.id || `file-${idx}`;
            const localStaged = att.id ? pendingFiles[att.id] : undefined;
            const isResolving = resolvingId === key;
            const isImg = isImageAttachment(att);
            const thumbSrc =
              localStaged?.thumbnailDataUrl ||
              (isImg ? localStaged?.previewUrl : undefined) ||
              (att.id ? savedImageThumbUrls[att.id] : undefined);
            const sizeLabel = formatFileSize(att.sizeBytes ?? localStaged?.file.size);
            const extLabel = getFileExtLabel(att.label, att.mimeType);

            return (
              <div
                key={key}
                className="flex items-center justify-between gap-3 p-2.5 rounded-xl border border-slate-200 bg-white hover:border-primary/40 transition-colors"
              >
                <button
                  type="button"
                  onClick={() => void handleOpenFile(att, idx)}
                  disabled={isResolving}
                  className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer disabled:opacity-60"
                >
                  <div className="w-12 h-12 rounded-xl border border-slate-200 bg-slate-50 overflow-hidden flex flex-col items-center justify-center shrink-0">
                    {thumbSrc ? (
                      <img
                        src={thumbSrc}
                        alt={att.label || 'File thumbnail'}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <>
                        <FileText className="w-4 h-4 text-primary shrink-0" />
                        <span className="text-2xs font-bold text-slate-500 mt-0.5 leading-none">
                          {extLabel}
                        </span>
                      </>
                    )}
                  </div>

                  <div className="min-w-0 flex-1 space-y-0.5">
                    <p className="text-sm font-semibold text-primary truncate">
                      {isResolving ? 'Opening preview...' : att.label || 'Attached File'}
                    </p>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span>{extLabel}</span>
                      {sizeLabel && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">{sizeLabel}</span>
                        </>
                      )}
                    </div>
                  </div>
                </button>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleOpenFile(att, idx)}
                    disabled={isResolving}
                    className="min-h-11 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-white hover:border-primary text-primary text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50"
                  >
                    Open
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRemove(idx)}
                    className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                    title="Remove Attachment"
                    aria-label="Remove Attachment"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {linkAttachments.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {linkAttachments.map(({ att, idx }) => {
            const key = att.id || `link-${idx}`;
            const safeUrl = att.url && isSafeNoteUrl(att.url) ? normalizeNoteUrlInput(att.url) : '';

            return (
              <div
                key={key}
                className="inline-flex items-center gap-2 min-h-11 px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50/70 text-xs max-w-full"
              >
                <Link2 className="w-4 h-4 text-primary shrink-0" />

                {safeUrl ? (
                  <a
                    href={safeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-sm font-semibold text-primary hover:underline truncate max-w-xs"
                  >
                    {att.label || getNoteUrlHostLabel(safeUrl)}
                  </a>
                ) : (
                  <span className="text-sm font-semibold text-slate-600 truncate max-w-xs">
                    {att.label || 'Attachment'}
                  </span>
                )}

                <button
                  type="button"
                  onClick={() => handleRemove(idx)}
                  className="min-h-9 min-w-9 inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-rose-600 transition-colors shrink-0 cursor-pointer"
                  title="Remove Attachment"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {lightboxImage &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            onClick={() => setLightboxImage(null)}
            className="fixed inset-0 xeenaps-modal-overlay bg-slate-900/75 backdrop-blur-sm flex items-center justify-center p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-3xl w-full overflow-hidden"
            >
              <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-2">
                <span className="text-sm font-bold text-primary truncate">
                  {lightboxImage.label}
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  <a
                    href={lightboxImage.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-11 inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 text-primary text-sm font-semibold hover:bg-slate-200 transition-colors"
                  >
                    <ExternalLink className="w-4 h-4" />
                    <span>Open Original</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => setLightboxImage(null)}
                    className="min-h-11 inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 text-slate-600 text-sm font-semibold hover:bg-slate-200 transition-colors cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                    <span>Close</span>
                  </button>
                </div>
              </div>
              <div className="bg-slate-950 flex items-center justify-center p-4 max-h-96 overflow-auto">
                <img
                  src={lightboxImage.url}
                  alt={lightboxImage.label}
                  className="max-h-80 w-auto rounded-lg object-contain"
                />
              </div>
            </div>
          </div>,
          document.body
        )}

      {filePreview &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            onClick={() => setFilePreview(null)}
            className="fixed inset-0 xeenaps-modal-overlay bg-slate-900/75 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-4xl w-full flex flex-col max-h-modal overflow-hidden"
            >
              <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
                <div className="min-w-0 flex-1">
                  <h4 className="text-sm font-bold text-primary truncate">
                    {filePreview.label}
                  </h4>
                  <p className="text-xs text-slate-500">
                    {getFileExtLabel(filePreview.label, filePreview.mimeType)}
                    {filePreview.sizeBytes ? ` · ${formatFileSize(filePreview.sizeBytes)}` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <a
                    href={filePreview.url}
                    download={filePreview.label}
                    className="min-h-11 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-primary text-white text-sm font-semibold hover:bg-primary-dark transition-colors"
                  >
                    <Download className="w-4 h-4 shrink-0" />
                    <span>Download</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => setFilePreview(null)}
                    className="min-h-11 inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 text-slate-600 text-sm font-semibold hover:bg-slate-200 transition-colors cursor-pointer"
                  >
                    <X className="w-4 h-4 shrink-0" />
                    <span>Close</span>
                  </button>
                </div>
              </div>

              <div className="flex-1 min-h-0 bg-slate-100 flex items-center justify-center overflow-auto p-3 sm:p-4">
                {filePreview.kind === 'image' ? (
                  <img
                    src={filePreview.url}
                    alt={filePreview.label}
                    className="max-h-full max-w-full rounded-xl object-contain"
                  />
                ) : filePreview.kind === 'pdf' || filePreview.kind === 'text' ? (
                  <iframe
                    src={filePreview.url}
                    title={filePreview.label}
                    className="w-full h-96 md:h-screen bg-white rounded-xl border border-slate-200"
                  />
                ) : (
                  <div className="bg-white border border-slate-200 rounded-2xl p-6 text-center max-w-md space-y-3">
                    <div className="w-12 h-12 rounded-2xl bg-sky-50 text-primary flex items-center justify-center mx-auto">
                      <FileText className="w-6 h-6" />
                    </div>
                    <div className="space-y-1">
                      <p className="text-sm font-bold text-primary break-words">
                        {filePreview.label}
                      </p>
                      <p className="text-xs text-slate-500">
                        Inline preview is not supported for this file format. You can download it to view on your device.
                      </p>
                    </div>
                    <a
                      href={filePreview.url}
                      download={filePreview.label}
                      className="min-h-11 inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-primary text-white text-sm font-bold hover:bg-primary-dark transition-colors"
                    >
                      <Download className="w-4 h-4" />
                      <span>Download File</span>
                    </a>
                  </div>
                )}
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};

export default NoteAttachmentsBar;
