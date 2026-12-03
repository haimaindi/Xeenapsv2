import React, { useEffect, useState } from 'react';
import { DocumentTextIcon } from '@heroicons/react/24/outline';
import {
  isImageFileHint,
  isPdfFileHint,
  readFileAsDataUrl,
  RenderedFileThumbnail,
  renderPdfFirstPageThumbnail,
} from '@logic/utils/fileThumbnailUtils';

interface FileThumbnailPreviewProps {
  file?: File | null;
  previewUrl?: string | null;
  resolveRemoteUrl?: (() => Promise<string | null>) | null;
  label?: string;
  mimeType?: string;
  isStaged?: boolean;
  variant?: 'compact' | 'aspect';
  badgeText?: string;
  fallback?: React.ReactNode;
  className?: string;
}

export const getVaultFileShortBadge = (mimeType?: string, label?: string): string => {
  const mime = (mimeType || '').toLowerCase();
  const name = (label || '').toLowerCase();
  if (mime.includes('pdf') || name.endsWith('.pdf')) return 'PDF';
  if (mime.includes('word') || /\.(doc|docx)$/.test(name)) return 'DOC';
  if (mime.includes('sheet') || mime.includes('excel') || /\.(xls|xlsx|csv)$/.test(name)) {
    return 'XLS';
  }
  if (mime.includes('presentation') || /\.(ppt|pptx)$/.test(name)) return 'PPT';
  if (mime.includes('zip') || mime.includes('compressed') || /\.(zip|rar|7z)$/.test(name)) {
    return 'ZIP';
  }
  if (mime.startsWith('image/') || /\.(png|jpe?g|webp|gif|svg)$/.test(name)) return 'IMG';
  return 'FILE';
};

export const FileThumbnailPreview: React.FC<FileThumbnailPreviewProps> = ({
  file,
  previewUrl,
  resolveRemoteUrl,
  label,
  mimeType,
  isStaged = false,
  variant = 'compact',
  badgeText,
  fallback = null,
  className = '',
}) => {
  const effectiveMime = file?.type || mimeType || '';
  const effectiveLabel = file?.name || label || '';
  const isImg = isImageFileHint(effectiveMime, effectiveLabel, previewUrl || undefined);
  const isPdf = isPdfFileHint(effectiveMime, effectiveLabel, previewUrl || undefined);

  const [thumb, setThumb] = useState<RenderedFileThumbnail | null>(() => {
    if (isImg && previewUrl && previewUrl.startsWith('data:')) {
      return { url: previewUrl, width: 0, height: 0, kind: 'image' };
    }
    return null;
  });
  const [failedUrl, setFailedUrl] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    const loadThumbnail = async () => {
      if (isImg) {
        if (previewUrl && previewUrl.startsWith('data:')) {
          setThumb({ url: previewUrl, width: 0, height: 0, kind: 'image' });
          return;
        }
        if (file) {
          const dataUrl = await readFileAsDataUrl(file);
          if (!cancelled && dataUrl) {
            setThumb({ url: dataUrl, width: 0, height: 0, kind: 'image' });
            return;
          }
        }
        if (previewUrl) {
          setThumb({ url: previewUrl, width: 0, height: 0, kind: 'image' });
          return;
        }
        if (resolveRemoteUrl) {
          const url = await resolveRemoteUrl();
          if (!cancelled && url) {
            setThumb({ url, width: 0, height: 0, kind: 'image' });
          }
          return;
        }
        setThumb(null);
        return;
      }

      if (isPdf) {
        if (file) {
          const rendered = await renderPdfFirstPageThumbnail(file);
          if (!cancelled) setThumb(rendered);
          return;
        }
        if (previewUrl) {
          const rendered = await renderPdfFirstPageThumbnail(previewUrl);
          if (!cancelled) setThumb(rendered);
          return;
        }
        if (resolveRemoteUrl) {
          const remoteUrl = await resolveRemoteUrl();
          if (cancelled || !remoteUrl) return;
          const rendered = await renderPdfFirstPageThumbnail(remoteUrl);
          if (!cancelled) setThumb(rendered);
          return;
        }
      }

      if (!cancelled) setThumb(null);
    };

    void loadThumbnail();

    return () => {
      cancelled = true;
    };
  }, [file, previewUrl, resolveRemoteUrl, isImg, isPdf]);

  const shortBadge = badgeText || getVaultFileShortBadge(effectiveMime, effectiveLabel);
  const canRenderThumb = Boolean(thumb?.url && failedUrl !== thumb.url);

  if (variant === 'aspect') {
    if (canRenderThumb && thumb) {
      return (
        <div className={`flex items-center justify-center w-full ${className}`}>
          <img
            key={thumb.url}
            src={thumb.url}
            alt={effectiveLabel || 'File thumbnail'}
            referrerPolicy="no-referrer"
            onError={() => setFailedUrl(thumb.url)}
            className="max-w-full max-h-64 w-auto h-auto object-contain rounded-xl border border-slate-200 bg-white shadow-sm"
          />
        </div>
      );
    }

    return <>{fallback}</>;
  }

  if (canRenderThumb && thumb) {
    return (
      <div
        className={`w-12 h-12 rounded-lg border overflow-hidden shrink-0 bg-white flex items-center justify-center ${
          isStaged ? 'border-amber-300' : 'border-slate-200'
        } ${className}`}
      >
        <img
          key={thumb.url}
          src={thumb.url}
          alt={effectiveLabel || 'Preview thumbnail'}
          referrerPolicy="no-referrer"
          onError={() => setFailedUrl(thumb.url)}
          className="w-full h-full object-cover"
        />
      </div>
    );
  }

  return (
    <div
      className={`w-12 h-12 rounded-lg border flex flex-col items-center justify-center shrink-0 ${
        isStaged
          ? 'bg-amber-50 border-amber-200 text-amber-800'
          : 'bg-sky-50 border-sky-200 text-primary'
      } ${className}`}
    >
      <DocumentTextIcon className="w-4 h-4" />
      <span className="text-xs font-mono font-bold leading-none mt-0.5">
        {shortBadge}
      </span>
    </div>
  );
};

export default FileThumbnailPreview;
