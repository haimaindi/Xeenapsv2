import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowPathIcon,
  PhotoIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  XMarkIcon,
  ArrowTopRightOnSquareIcon,
  PlusIcon,
  TrashIcon,
  EyeIcon,
  MagnifyingGlassIcon,
  ArrowDownTrayIcon,
  SparklesIcon,
} from '@heroicons/react/24/outline';
import { Pin } from 'lucide-react';
import { LibraryItem, GalleryImageItem } from '@logic/types';
import {
  searchImages,
  synthesizeVisualQuery,
  ImageCandidate,
} from '@logic/services/imageSearchService';
import {
  createPresignedGetUrl,
  deleteFileFromS3Node,
  ensureStorageNodesHydrated,
  resolveS3ConfigForFile,
} from '@logic/services/s3StorageService';
import { parseStorageNodeCell } from '@logic/services/storageManifestService';
import { showXeenapsToast } from '@logic/utils/toastUtils';
import { showXeenapsDeleteConfirm } from '@logic/utils/confirmUtils';
import Swal from 'sweetalert2';
import { XEENAPS_SWAL_CONFIG } from '@logic/utils/swalUtils';
import { ConceptImageGeneratorModal } from './ConceptImageGeneratorModal';

interface LibraryVisualTabProps {
  item: LibraryItem;
  pinnedImages: GalleryImageItem[];
  keywords: string[];
  onUpdateImages: (newImages: GalleryImageItem[]) => Promise<void>;
  onUpdateSearchQuery?: (newQuery: string) => Promise<void> | void;
}

export const LibraryVisualTab: React.FC<LibraryVisualTabProps> = ({
  item,
  pinnedImages,
  keywords,
  onUpdateImages,
  onUpdateSearchQuery,
}) => {
  // Active Lightbox Modal state
  const [activeLightboxImage, setActiveLightboxImage] = useState<GalleryImageItem | null>(null);
  const [imgLoadError, setImgLoadError] = useState(false);
  const [isDownloadingImage, setIsDownloadingImage] = useState(false);

  // Search States
  const [ddgQuery, setDdgQuery] = useState<string>(() => {
    const saved = item.supportingReferences?.queries?.imageQuery?.trim();
    if (saved) return saved;
    return synthesizeVisualQuery(item.topic || item.title, keywords, 'diagram');
  });
  const lastSyncedQueryRef = React.useRef<string>(
    item.supportingReferences?.queries?.imageQuery?.trim() || ''
  );
  const lastItemIdRef = React.useRef<string>(item.id);

  useEffect(() => {
    const saved = item.supportingReferences?.queries?.imageQuery?.trim() || '';
    if (lastItemIdRef.current !== item.id) {
      lastItemIdRef.current = item.id;
      lastSyncedQueryRef.current = saved;
      setDdgQuery(saved || synthesizeVisualQuery(item.topic || item.title, keywords, 'diagram'));
      return;
    }
    if (saved && saved !== lastSyncedQueryRef.current) {
      lastSyncedQueryRef.current = saved;
      setDdgQuery(saved);
    }
  }, [item.id, item.supportingReferences?.queries?.imageQuery, item.topic, item.title, keywords]);

  const [isSearchingDdg, setIsSearchingDdg] = useState(false);
  const [ddgCandidates, setDdgCandidates] = useState<ImageCandidate[]>([]);
  const [isDdgSearchModalOpen, setIsDdgSearchModalOpen] = useState(false);
  const [isGenerateModalOpen, setIsGenerateModalOpen] = useState(false);
  const [resolvedUrls, setResolvedUrls] = useState<Record<string, string>>({});

  // Resolve presigned GET URLs for Tigris S3 stored concept visuals
  useEffect(() => {
    let cancelled = false;
    const refreshS3Urls = async () => {
      const hasS3Images = pinnedImages.some(
        (img) => img.fileId && !img.fileId.startsWith('local_') && !img.fileId.startsWith('err_')
      );
      if (!hasS3Images) {
        setResolvedUrls({});
        return;
      }
      await ensureStorageNodesHydrated().catch(() => {});
      if (cancelled) return;
      const nextMap: Record<string, string> = {};
      for (const img of pinnedImages) {
        if (img.fileId && !img.fileId.startsWith('local_') && !img.fileId.startsWith('err_')) {
          try {
            const parsedMeta = parseStorageNodeCell(img.storageNodeUrl);
            const effectiveNodeId = img.nodeId || parsedMeta.nodeId;
            const cfg = resolveS3ConfigForFile({ nodeId: effectiveNodeId, nodeUrl: parsedMeta.url || img.storageNodeUrl || img.fileId });
            const signed = await createPresignedGetUrl(img.fileId, 3600, cfg);
            if (signed) {
              nextMap[img.id] = signed;
            }
          } catch {
            // Fall back to stored url
          }
        }
      }
      if (!cancelled) {
        setResolvedUrls(nextMap);
      }
    };
    refreshS3Urls();
    return () => {
      cancelled = true;
    };
  }, [pinnedImages]);

  const getDisplayImageUrl = (img: GalleryImageItem): string =>
    resolvedUrls[img.id] || img.url;

  const getDisplayThumbnailUrl = (img: GalleryImageItem): string =>
    resolvedUrls[img.id] || img.thumbnailUrl || img.url;

  // Lightbox navigation context
  const [lightboxContext, setLightboxContext] = useState<'pinned' | 'ddg' | 'custom'>('pinned');

  // Compute current image list and active index for Prev / Next navigation
  const currentImageList: GalleryImageItem[] =
    lightboxContext === 'pinned'
      ? pinnedImages
      : lightboxContext === 'ddg'
      ? ddgCandidates.map((c) => ({
          id: c.id,
          url: c.url,
          thumbnailUrl: c.thumbnailUrl || c.url,
          title: c.title,
          sourceUrl: c.sourceUrl,
          sourceTitle: c.sourceTitle,
          provider: c.provider,
          isPinned: pinnedImages.some((img) => img.id === c.id || img.url === c.url),
        }))
      : activeLightboxImage
      ? [activeLightboxImage]
      : [];

  const currentImageIndex = activeLightboxImage
    ? currentImageList.findIndex(
        (img) => img.id === activeLightboxImage.id || img.url === activeLightboxImage.url
      )
    : -1;

  const hasPrevImage = currentImageIndex > 0;
  const hasNextImage = currentImageIndex >= 0 && currentImageIndex < currentImageList.length - 1;

  const handlePrevImage = () => {
    if (hasPrevImage) {
      setActiveLightboxImage(currentImageList[currentImageIndex - 1]);
    }
  };

  const handleNextImage = () => {
    if (hasNextImage) {
      setActiveLightboxImage(currentImageList[currentImageIndex + 1]);
    }
  };

  const lightboxNavRef = React.useRef({
    hasPrevImage,
    hasNextImage,
    currentImageList,
    currentImageIndex,
  });
  lightboxNavRef.current = {
    hasPrevImage,
    hasNextImage,
    currentImageList,
    currentImageIndex,
  };

  // Reset image error state whenever active image changes & handle body scroll lock, Escape, and Arrow keys
  useEffect(() => {
    setImgLoadError(false);
    if (activeLightboxImage) {
      const originalOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      const handleKeyDown = (e: KeyboardEvent) => {
        const nav = lightboxNavRef.current;
        if (e.key === 'Escape') {
          setActiveLightboxImage(null);
        } else if (e.key === 'ArrowLeft') {
          if (nav.hasPrevImage) {
            setActiveLightboxImage(nav.currentImageList[nav.currentImageIndex - 1]);
          }
        } else if (e.key === 'ArrowRight') {
          if (nav.hasNextImage) {
            setActiveLightboxImage(nav.currentImageList[nav.currentImageIndex + 1]);
          }
        }
      };
      window.addEventListener('keydown', handleKeyDown);
      return () => {
        document.body.style.overflow = originalOverflow;
        window.removeEventListener('keydown', handleKeyDown);
      };
    }
  }, [activeLightboxImage]);

  // Handle Search
  const handlePerformDdgSearch = async (overrideQuery?: string) => {
    const q = (overrideQuery !== undefined ? overrideQuery : ddgQuery).trim();
    if (!q) return;

    if (overrideQuery !== undefined) {
      setDdgQuery(q);
    }
    lastSyncedQueryRef.current = q;
    void onUpdateSearchQuery?.(q);

    setIsSearchingDdg(true);
    try {
      const res = await searchImages({
        query: q,
        keywords,
        source: 'all',
        limit: 20,
      });
      setDdgCandidates(res.candidates);
      setIsDdgSearchModalOpen(true);
      if (res.candidates.length === 0) {
        showXeenapsToast('info', 'No images found for this query.');
      }
    } catch {
      showXeenapsToast('error', 'Failed to load image search results.');
    } finally {
      setIsSearchingDdg(false);
    }
  };

  // Toggle Pin for candidate
  const handleTogglePin = async (candidate: ImageCandidate | GalleryImageItem) => {
    const exists = pinnedImages.some(
      (img) => img.id === candidate.id || img.url === candidate.url
    );
    let updated: GalleryImageItem[];

    if (exists) {
      updated = pinnedImages.filter(
        (img) => img.id !== candidate.id && img.url !== candidate.url
      );
      showXeenapsToast('info', 'Image unpinned from Library.');
    } else {
      const newItem: GalleryImageItem = {
        id: candidate.id || `img-${Date.now()}`,
        url: candidate.url,
        thumbnailUrl: candidate.thumbnailUrl || candidate.url,
        title: candidate.title || item.title,
        sourceUrl: candidate.sourceUrl,
        sourceTitle: candidate.sourceTitle,
        width: candidate.width,
        height: candidate.height,
        provider: candidate.provider || 'web',
        isPinned: true,
      };
      updated = [...pinnedImages, newItem];
      showXeenapsToast('success', 'Image pinned to Library.');
    }

    await onUpdateImages(updated);
  };

  // Delete an image permanently from gallery
  const handleDeleteImage = async (imageId: string) => {
    const confirmed = await showXeenapsDeleteConfirm(1);
    if (!confirmed) return;

    const targetImg = pinnedImages.find((img) => img.id === imageId);
    const updated = pinnedImages.filter((img) => img.id !== imageId);
    await onUpdateImages(updated);
    if (
      targetImg?.fileId &&
      !targetImg.fileId.startsWith('local_') &&
      !targetImg.fileId.startsWith('err_')
    ) {
      await ensureStorageNodesHydrated().catch(() => {});
      const parsedMeta = parseStorageNodeCell(targetImg.storageNodeUrl);
      const effectiveNodeId = targetImg.nodeId || parsedMeta.nodeId;
      const effectiveSize = targetImg.sizeBytes ?? parsedMeta.sizeBytes;
      const cfg = resolveS3ConfigForFile({ nodeId: effectiveNodeId, nodeUrl: parsedMeta.url || targetImg.storageNodeUrl || targetImg.fileId });
      await deleteFileFromS3Node(targetImg.fileId, cfg, effectiveSize, effectiveNodeId).catch(() => false);
    }
    if (activeLightboxImage?.id === imageId) {
      setActiveLightboxImage(null);
    }
    showXeenapsToast('success', 'Image removed from gallery.');
  };

  // Direct download to device via server-side proxy (bypasses CORS and never redirects)
  const handleDownloadImage = async (imgUrl: string, title?: string) => {
    if (!imgUrl || isDownloadingImage) return;

    const baseName =
      (title || 'image')
        .replace(/[^a-z0-9_-]/gi, '_')
        .replace(/_+/g, '_')
        .replace(/^_|_$/g, '')
        .toLowerCase()
        .slice(0, 80) || 'image';

    if (imgUrl.startsWith('data:') || imgUrl.startsWith('blob:')) {
      const link = document.createElement('a');
      link.href = imgUrl;
      link.download = `${baseName}.png`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      showXeenapsToast('success', 'Image saved to device.');
      return;
    }

    setIsDownloadingImage(true);
    try {
      const proxyUrl = `/api/download-image?url=${encodeURIComponent(
        imgUrl
      )}&filename=${encodeURIComponent(baseName)}`;
      const res = await fetch(proxyUrl);

      if (!res.ok) {
        throw new Error('Image download proxy failed.');
      }

      const blob = await res.blob();
      if (!blob || blob.size === 0) {
        throw new Error('Empty image file.');
      }

      const headerFilename = res.headers.get('X-Image-Filename');
      const mimeType = (res.headers.get('content-type') || blob.type || '').toLowerCase();
      const extFromMime = mimeType.includes('png')
        ? 'png'
        : mimeType.includes('webp')
        ? 'webp'
        : mimeType.includes('gif')
        ? 'gif'
        : mimeType.includes('svg')
        ? 'svg'
        : 'jpg';
      const downloadFilename = headerFilename || `${baseName}.${extFromMime}`;

      const blobUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = downloadFilename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
      showXeenapsToast('success', 'Image saved to device.');
    } catch {
      showXeenapsToast(
        'error',
        'Unable to download image directly. Please open it via the Source button.'
      );
    } finally {
      setIsDownloadingImage(false);
    }
  };

  // Manual Add Image URL via SweetAlert
  const handleManualAddUrl = async () => {
    const { value: formValues } = await Swal.fire({
      ...XEENAPS_SWAL_CONFIG,
      title: 'Add Image URL',
      html: `
        <div class="space-y-3 text-left">
          <div>
            <label class="text-xs font-semibold text-primary block">Image URL (Direct Link)</label>
            <input id="swal-img-url" class="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm font-medium text-primary mt-1 outline-none focus:border-primary" placeholder="https://..." />
          </div>
          <div>
            <label class="text-xs font-semibold text-primary block">Title / Image Caption</label>
            <input id="swal-img-title" class="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm font-medium text-primary mt-1 outline-none focus:border-primary" placeholder="System architecture diagram..." />
          </div>
        </div>
      `,
      focusConfirm: false,
      showCancelButton: true,
      confirmButtonText: 'Save Image',
      cancelButtonText: 'Cancel',
      preConfirm: () => {
        const url = (document.getElementById('swal-img-url') as HTMLInputElement)?.value?.trim();
        const title = (document.getElementById('swal-img-title') as HTMLInputElement)?.value?.trim();
        if (!url) {
          Swal.showValidationMessage('Image URL is required');
          return false;
        }
        return { url, title: title || item.title };
      },
    });

    if (formValues) {
      const newItem: GalleryImageItem = {
        id: `custom-${Date.now()}`,
        url: formValues.url,
        thumbnailUrl: formValues.url,
        title: formValues.title,
        provider: 'custom',
        isPinned: true,
      };
      await onUpdateImages([...pinnedImages, newItem]);
      showXeenapsToast('success', 'Image added successfully.');
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-300 font-sans">
      {/* Search Controls (outermost wrapper border transparent) */}
      <div className="p-4 bg-slate-50/60 rounded-2xl border border-transparent space-y-3">
        <div className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="text"
            value={ddgQuery}
            onChange={(e) => setDdgQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handlePerformDdgSearch();
            }}
            placeholder="Search images, diagrams, workflows, or scientific figures..."
            className="flex-1 min-h-11 px-4 py-2.5 bg-white border border-slate-300 rounded-xl text-base font-normal text-primary outline-none focus:border-primary transition-colors"
          />
          <button
            type="button"
            onClick={() => handlePerformDdgSearch()}
            disabled={isSearchingDdg}
            className="min-h-11 px-4 py-2.5 bg-primary hover:bg-primary-dark text-white text-sm font-bold rounded-xl shadow-sm transition-colors inline-flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer shrink-0"
          >
            {isSearchingDdg ? (
              <ArrowPathIcon className="w-4 h-4 animate-spin shrink-0" />
            ) : (
              <MagnifyingGlassIcon className="w-4 h-4 shrink-0" />
            )}
            <span>{isSearchingDdg ? 'Searching...' : 'Search'}</span>
          </button>
          <button
            type="button"
            onClick={handleManualAddUrl}
            className="min-h-11 px-4 py-2.5 bg-white border border-slate-300 hover:border-primary text-primary hover:bg-slate-50 rounded-xl text-sm font-semibold transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer shadow-sm shrink-0"
          >
            <PlusIcon className="w-4 h-4 text-primary shrink-0" />
            <span>Add URL</span>
          </button>
          <button
            type="button"
            disabled={!item.extractedJsonId}
            title={!item.extractedJsonId ? 'Extract document text first to create AI images' : undefined}
            onClick={() => {
              if (!item.extractedJsonId) return;
              setIsGenerateModalOpen(true);
            }}
            className="min-h-11 px-4 py-2.5 bg-secondary hover:bg-secondary-dark text-primary rounded-xl text-sm font-bold transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer shadow-sm shrink-0 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-secondary"
          >
            <SparklesIcon className="w-4 h-4 shrink-0" />
            <span>Create Image</span>
          </button>
        </div>
      </div>

      {/* Pinned Gallery Grid - Google Images Style Clean Cards */}
      {pinnedImages.length > 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
          {pinnedImages.map((img) => (
            <div
              key={img.id}
              className="bg-white rounded-2xl border border-slate-300 overflow-hidden shadow-sm hover:border-primary/50 hover:shadow-md transition-all flex flex-col group"
            >
              <div
                className="aspect-video bg-slate-100 relative overflow-hidden cursor-pointer flex items-center justify-center"
                onClick={() => {
                  setLightboxContext('pinned');
                  setActiveLightboxImage(img);
                }}
              >
                <img
                  src={getDisplayThumbnailUrl(img)}
                  alt={img.title}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  loading="lazy"
                  onError={(e) => {
                    const target = e.currentTarget as HTMLImageElement;
                    if (img.thumbnailUrl && target.src !== img.thumbnailUrl) {
                      target.src = img.thumbnailUrl;
                    }
                  }}
                />
              </div>
              <div className="p-3.5 flex-1 flex flex-col justify-between space-y-3">
                <p
                  className="text-sm font-semibold text-primary line-clamp-2 leading-snug cursor-pointer hover:underline"
                  onClick={() => {
                    setLightboxContext('pinned');
                    setActiveLightboxImage(img);
                  }}
                  title={img.title}
                >
                  {img.title}
                </p>
                <div className="pt-2.5 border-t border-slate-200 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setLightboxContext('pinned');
                      setActiveLightboxImage(img);
                    }}
                    className="flex-1 min-h-10 px-3 py-2 bg-primary hover:bg-primary-dark text-white text-sm font-semibold rounded-xl shadow-sm cursor-pointer transition-colors inline-flex items-center justify-center gap-1.5"
                    title="View Image"
                  >
                    <EyeIcon className="w-4 h-4 shrink-0" />
                    <span>View</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteImage(img.id)}
                    className="min-h-10 min-w-10 px-3 py-2 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition-colors cursor-pointer border border-slate-300 inline-flex items-center justify-center"
                    title="Delete Image"
                    aria-label="Delete Image"
                  >
                    <TrashIcon className="w-4 h-4 shrink-0" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="p-8 text-center bg-slate-50/50 rounded-2xl border-2 border-dashed border-slate-300 space-y-3">
          <PhotoIcon className="w-8 h-8 text-slate-300 mx-auto" />
          <p className="text-sm font-semibold text-slate-500">
            No images pinned to this collection yet.
          </p>
          <button
            type="button"
            onClick={() => handlePerformDdgSearch()}
            className="min-h-11 px-4 py-2.5 bg-primary hover:bg-primary-dark text-white text-sm font-bold rounded-xl shadow-sm transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <MagnifyingGlassIcon className="w-4 h-4 shrink-0" />
            <span>Search Now</span>
          </button>
        </div>
      )}

      {/* ========================================================= */}
      {/* SEARCH CANDIDATES MODAL (WEB SEARCH RESULT BROWSER)       */}
      {/* ========================================================= */}
      {isDdgSearchModalOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 xeenaps-modal-overlay flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm animate-in fade-in duration-200"
            onClick={() => setIsDdgSearchModalOpen(false)}
          >
            <div
              className="bg-white rounded-2xl w-full max-w-4xl shadow-xl border border-slate-200 flex flex-col max-h-modal overflow-hidden"
              onClick={(e) => e.stopPropagation()}
              role="dialog"
              aria-modal="true"
              aria-label="Select Web Images & Diagrams"
            >
              <div className="px-4 sm:px-6 py-3.5 sm:py-4 bg-primary text-white flex items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-white/15 text-white flex items-center justify-center shrink-0">
                    <PhotoIcon className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-bold text-sm sm:text-base text-white tracking-tight truncate">
                      Select Web Images & Diagrams
                    </h3>
                    <p className="text-xs font-medium text-white/80">
                      {ddgCandidates.length} Results Found
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsDdgSearchModalOpen(false)}
                  className="min-h-11 min-w-11 flex items-center justify-center text-white/80 hover:text-white hover:bg-white/10 rounded-xl transition-colors cursor-pointer shrink-0"
                  aria-label="Close"
                >
                  <XMarkIcon className="w-6 h-6" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-4 sm:p-5 custom-scrollbar">
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
                  {ddgCandidates.map((c) => {
                    const isPinned = pinnedImages.some(
                      (img) => img.id === c.id || img.url === c.url
                    );
                    return (
                      <div
                        key={c.id}
                        className="bg-white rounded-2xl border border-slate-300 overflow-hidden shadow-sm flex flex-col group hover:border-primary/50 hover:shadow-md transition-all"
                      >
                        <div
                          className="aspect-video bg-slate-100 relative overflow-hidden cursor-pointer flex items-center justify-center"
                          onClick={() => {
                            setLightboxContext('ddg');
                            setActiveLightboxImage({
                              id: c.id,
                              url: c.url,
                              thumbnailUrl: c.thumbnailUrl || c.url,
                              title: c.title,
                              sourceUrl: c.sourceUrl,
                              sourceTitle: c.sourceTitle,
                              provider: c.provider,
                              isPinned,
                            });
                          }}
                        >
                          <img
                            src={c.thumbnailUrl || c.url}
                            alt={c.title}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                            loading="lazy"
                            onError={(e) => {
                              const target = e.currentTarget as HTMLImageElement;
                              if (c.thumbnailUrl && target.src !== c.thumbnailUrl) {
                                target.src = c.thumbnailUrl;
                              }
                            }}
                          />
                          {isPinned && (
                            <div className="absolute top-1.5 right-1.5 px-2 py-0.5 bg-secondary text-primary text-xs font-bold rounded-lg shadow-sm inline-flex items-center gap-1">
                              <Pin className="w-3 h-3 fill-current" />
                              <span>Pinned</span>
                            </div>
                          )}
                        </div>
                        <div className="p-3.5 flex-1 flex flex-col justify-between space-y-2.5">
                          <p
                            className="text-xs font-semibold text-primary line-clamp-2 leading-snug"
                            title={c.title}
                          >
                            {c.title}
                          </p>
                          <button
                            type="button"
                            onClick={() => handleTogglePin(c)}
                            className={`w-full min-h-10 py-2 px-3 rounded-xl text-sm font-semibold transition-colors inline-flex items-center justify-center cursor-pointer shadow-sm ${
                              isPinned
                                ? 'bg-secondary text-primary hover:bg-secondary-dark'
                                : 'bg-primary text-white hover:bg-primary-dark'
                            }`}
                          >
                            <span>{isPinned ? 'Pinned' : 'Pin to Library'}</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="p-4 bg-slate-50 border-t border-slate-200 flex justify-end shrink-0">
                <button
                  type="button"
                  onClick={() => setIsDdgSearchModalOpen(false)}
                  className="min-h-11 px-5 py-2.5 bg-primary hover:bg-primary-dark text-white text-sm font-bold rounded-xl transition-colors cursor-pointer shadow-sm"
                >
                  Done
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* ========================================================= */}
      {/* FULLSCREEN IMAGE VIEW (LIGHTBOX)                          */}
      {/* ========================================================= */}
      {activeLightboxImage &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed inset-0 xeenaps-modal-overlay bg-slate-950/95 flex flex-col justify-between animate-in fade-in duration-200 p-4 md:p-6 select-none">
            {/* Top Bar: Close Button */}
            <div className="flex justify-end w-full shrink-0">
              <button
                type="button"
                onClick={() => setActiveLightboxImage(null)}
                className="min-h-11 min-w-11 flex items-center justify-center text-white/80 hover:text-white bg-white/10 hover:bg-white/20 rounded-xl transition-colors cursor-pointer backdrop-blur-sm"
                title="Close (Esc)"
                aria-label="Close"
              >
                <XMarkIcon className="w-6 h-6" />
              </button>
            </div>

            {/* Center Image with Next/Prev navigation */}
            <div
              className="flex-1 min-h-0 relative flex items-center justify-center p-2 overflow-hidden"
              onClick={() => setActiveLightboxImage(null)}
            >
              {hasPrevImage && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handlePrevImage();
                  }}
                  className="absolute left-3 md:left-6 z-10 min-h-11 px-3 py-2 md:px-4 md:py-2.5 bg-slate-900/70 hover:bg-slate-900/90 text-white rounded-xl backdrop-blur-md transition-colors inline-flex items-center gap-1.5 cursor-pointer shadow-lg border border-white/15"
                  title="Previous Image (←)"
                >
                  <ChevronLeftIcon className="w-5 h-5 stroke-2" />
                  <span className="text-sm font-semibold hidden sm:inline">Prev</span>
                </button>
              )}

              <img
                src={
                  imgLoadError
                    ? getDisplayThumbnailUrl(activeLightboxImage)
                    : getDisplayImageUrl(activeLightboxImage)
                }
                alt={activeLightboxImage.title}
                referrerPolicy="no-referrer"
                onClick={(e) => e.stopPropagation()}
                className="max-h-full max-w-full object-contain cursor-default"
                onError={() => {
                  if (!imgLoadError && activeLightboxImage.thumbnailUrl) {
                    setImgLoadError(true);
                  }
                }}
              />

              {hasNextImage && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleNextImage();
                  }}
                  className="absolute right-3 md:right-6 z-10 min-h-11 px-3 py-2 md:px-4 md:py-2.5 bg-slate-900/70 hover:bg-slate-900/90 text-white rounded-xl backdrop-blur-md transition-colors inline-flex items-center gap-1.5 cursor-pointer shadow-lg border border-white/15"
                  title="Next Image (→)"
                >
                  <span className="text-sm font-semibold hidden sm:inline">Next</span>
                  <ChevronRightIcon className="w-5 h-5 stroke-2" />
                </button>
              )}
            </div>

            {/* Bottom Bar: Download (Save to Device) & Source */}
            <div className="flex flex-wrap items-center justify-between gap-3 w-full shrink-0 pt-2">
              <button
                type="button"
                disabled={isDownloadingImage}
                onClick={() =>
                  handleDownloadImage(
                    getDisplayImageUrl(activeLightboxImage),
                    activeLightboxImage.title
                  )
                }
                className="min-h-11 px-4 py-2.5 bg-primary hover:bg-primary-dark text-white text-sm font-bold rounded-xl transition-colors inline-flex items-center gap-1.5 cursor-pointer shadow-sm disabled:opacity-60"
              >
                {isDownloadingImage ? (
                  <ArrowPathIcon className="w-4 h-4 animate-spin shrink-0" />
                ) : (
                  <ArrowDownTrayIcon className="w-4 h-4 shrink-0" />
                )}
                <span>{isDownloadingImage ? 'Saving...' : 'Download'}</span>
              </button>

              <div className="flex items-center gap-3">
                <a
                  href={activeLightboxImage.sourceUrl || getDisplayImageUrl(activeLightboxImage)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-11 px-4 py-2.5 bg-white/15 hover:bg-white/25 text-white text-sm font-semibold rounded-xl transition-colors inline-flex items-center gap-1.5 cursor-pointer shadow-sm backdrop-blur-sm"
                >
                  <span>Source</span>
                  <ArrowTopRightOnSquareIcon className="w-4 h-4 shrink-0" />
                </a>
              </div>
            </div>
          </div>,
          document.body
        )}

      <ConceptImageGeneratorModal
        isOpen={isGenerateModalOpen}
        item={item}
        onClose={() => setIsGenerateModalOpen(false)}
        onSaveGeneratedImage={async (newImage) => {
          await onUpdateImages([newImage, ...pinnedImages]);
        }}
      />
    </div>
  );
};

export default LibraryVisualTab;
