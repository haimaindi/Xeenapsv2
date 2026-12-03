import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowPathIcon,
  PlusIcon,
  PlayIcon,
  ArrowTopRightOnSquareIcon,
  VideoCameraIcon,
  XMarkIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  DocumentDuplicateIcon,
  MagnifyingGlassIcon,
  TrashIcon,
  SparklesIcon,
  FilmIcon,
} from '@heroicons/react/24/outline';
import { MonitorPlay } from 'lucide-react';
import { ConceptVideoItem, LibraryItem, RecommendedVideoData } from '@logic/types';
import {
  searchYouTubeVideos,
  DetailedVideoCandidate,
  synthesizePedagogicalQuery,
} from '@logic/services/youtubeSearchService';
import {
  createPresignedGetUrl,
  deleteFileFromS3Node,
  ensureStorageNodesHydrated,
  resolveS3ConfigForFile,
} from '@logic/services/s3StorageService';
import { parseStorageNodeCell } from '@logic/services/storageManifestService';
import { formatAudioTimestamp } from '@logic/utils/audioSubtitleUtils';
import { showXeenapsToast } from '@logic/utils/toastUtils';
import { showXeenapsDeleteConfirm } from '@logic/utils/confirmUtils';
import Swal from 'sweetalert2';
import { XEENAPS_SWAL_CONFIG } from '@logic/utils/swalUtils';
import { VideoSearchCandidatesModal } from './VideoSearchCandidatesModal';
import { ConceptVideoGeneratorModal } from './ConceptVideoGeneratorModal';
import { ConceptVideoPlayerModal } from './ConceptVideoPlayerModal';

interface LibraryVideoTabProps {
  item: LibraryItem;
  activeVideoUrl?: string;
  savedVideos?: RecommendedVideoData[];
  conceptVideos?: ConceptVideoItem[];
  keywords: string[];
  onUpdateVideo: (newActiveUrl: string, candidateVideos?: RecommendedVideoData[]) => Promise<void>;
  onUpdateConceptVideos?: (newConceptVideos: ConceptVideoItem[]) => Promise<void>;
  onUpdateSearchQuery?: (newQuery: string) => Promise<void> | void;
}

export const extractYouTubeVideoId = (url: string): string | null => {
  if (!url) return null;
  const clean = url.trim();
  const regExp =
    /(?:youtube\.com\/(?:[^\/]+\/.+\/|(?:v|e(?:mbed)?|shorts)\/|.*[?&]v=)|youtu\.be\/)([^"&?\/\s]{11})/i;
  const match = clean.match(regExp);
  return match && match[1] ? match[1] : null;
};

export const toYouTubeEmbedUrl = (rawUrlOrId: string): string | null => {
  const videoId =
    extractYouTubeVideoId(rawUrlOrId) || (rawUrlOrId.length === 11 ? rawUrlOrId : null);
  if (!videoId) return null;
  return `https://www.youtube.com/embed/${videoId}`;
};

export const getVideoThumbnailUrl = (vid: { videoId?: string; embedUrl?: string }): string => {
  const vId = vid.videoId || (vid.embedUrl ? extractYouTubeVideoId(vid.embedUrl) : null);
  if (vId) {
    return `https://img.youtube.com/vi/${vId}/hqdefault.jpg`;
  }
  return '';
};

const getNormalizedVideoKey = (vid: { videoId?: string; embedUrl?: string }): string => {
  const extractedId =
    (vid.videoId && vid.videoId.length === 11 ? vid.videoId : null) ||
    (vid.embedUrl ? extractYouTubeVideoId(vid.embedUrl) : null);
  if (extractedId) return extractedId.toLowerCase();
  return (vid.embedUrl || vid.videoId || '').trim().toLowerCase();
};

const EMPTY_VIDEO_ITEMS: RecommendedVideoData[] = [];
const EMPTY_CONCEPT_VIDEOS: ConceptVideoItem[] = [];

export const LibraryVideoTab: React.FC<LibraryVideoTabProps> = ({
  item,
  activeVideoUrl,
  savedVideos = EMPTY_VIDEO_ITEMS,
  conceptVideos = EMPTY_CONCEPT_VIDEOS,
  keywords,
  onUpdateVideo,
  onUpdateConceptVideos,
  onUpdateSearchQuery,
}) => {
  const [searchQuery, setSearchQuery] = useState(() => {
    const saved = item.supportingReferences?.queries?.youtubeQuery?.trim();
    if (saved) return saved;
    return synthesizePedagogicalQuery(item.topic || item.title, keywords);
  });
  const lastSyncedQueryRef = React.useRef<string>(
    item.supportingReferences?.queries?.youtubeQuery?.trim() || ''
  );
  const lastItemIdRef = React.useRef<string>(item.id);

  useEffect(() => {
    const saved = item.supportingReferences?.queries?.youtubeQuery?.trim() || '';
    if (lastItemIdRef.current !== item.id) {
      lastItemIdRef.current = item.id;
      lastSyncedQueryRef.current = saved;
      pendingGeneratedVideoRef.current = null;
      setSearchQuery(saved || synthesizePedagogicalQuery(item.topic || item.title, keywords));
      return;
    }
    if (saved && saved !== lastSyncedQueryRef.current) {
      lastSyncedQueryRef.current = saved;
      setSearchQuery(saved);
    }
  }, [item.id, item.supportingReferences?.queries?.youtubeQuery, item.topic, item.title, keywords]);

  const [isSearching, setIsSearching] = useState(false);
  const [videoList, setVideoList] = useState<RecommendedVideoData[]>(savedVideos);
  const [currentEmbedUrl, setCurrentEmbedUrl] = useState<string>(
    activeVideoUrl || item.youtubeId || savedVideos[0]?.embedUrl || ''
  );

  // Search preview modal state
  const [videoCandidates, setVideoCandidates] = useState<DetailedVideoCandidate[]>([]);
  const [isSearchModalOpen, setIsSearchModalOpen] = useState(false);

  // Fullscreen video player modal state
  const [activeFullscreenVideo, setActiveFullscreenVideo] = useState<RecommendedVideoData | null>(
    null
  );
  const [fullscreenContext, setFullscreenContext] = useState<'saved' | 'search'>('saved');

  // Client-Side Concept Explainer Video state
  const [isConceptGeneratorOpen, setIsConceptGeneratorOpen] = useState(false);
  const [activeConceptVideo, setActiveConceptVideo] = useState<ConceptVideoItem | null>(null);
  const pendingGeneratedVideoRef = React.useRef<ConceptVideoItem | null>(null);
  const [resolvedConceptAudioUrls, setResolvedConceptAudioUrls] = useState<Record<string, string>>(
    {}
  );

  useEffect(() => {
    let cancelled = false;
    const refreshAudioUrls = async () => {
      const hasS3Audio = conceptVideos.some(
        (v) =>
          v.audioFileId &&
          !v.audioFileId.startsWith('local_') &&
          !v.audioFileId.startsWith('err_')
      );
      if (!hasS3Audio) {
        setResolvedConceptAudioUrls({});
        return;
      }
      await ensureStorageNodesHydrated().catch(() => {});
      if (cancelled) return;
      const nextMap: Record<string, string> = {};
      for (const vid of conceptVideos) {
        if (
          vid.audioFileId &&
          !vid.audioFileId.startsWith('local_') &&
          !vid.audioFileId.startsWith('err_')
        ) {
          try {
            const parsedMeta = parseStorageNodeCell(vid.audioStorageNodeUrl);
            const effectiveNodeId = vid.audioNodeId || parsedMeta.nodeId;
            const cfg = resolveS3ConfigForFile({ nodeId: effectiveNodeId, nodeUrl: parsedMeta.url || vid.audioStorageNodeUrl || vid.audioFileId });
            const signed = await createPresignedGetUrl(vid.audioFileId, 3600, cfg);
            if (signed) {
              nextMap[vid.id] = signed;
              continue;
            }
          } catch {
            // Fall back to saved audioUrl
          }
        }
        if (vid.audioUrl) {
          nextMap[vid.id] = vid.audioUrl;
        }
      }
      if (!cancelled) {
        setResolvedConceptAudioUrls(nextMap);
      }
    };
    refreshAudioUrls();
    return () => {
      cancelled = true;
    };
  }, [conceptVideos]);

  useEffect(() => {
    const incoming = savedVideos || [];
    setVideoList((prev) => {
      if (prev.length === 0 && incoming.length === 0) return prev;
      if (
        prev.length === incoming.length &&
        prev.every((p, idx) => p.videoId === incoming[idx]?.videoId && p.embedUrl === incoming[idx]?.embedUrl)
      ) {
        return prev;
      }
      return incoming;
    });
  }, [item.id, savedVideos]);

  useEffect(() => {
    if (activeVideoUrl) {
      setCurrentEmbedUrl(activeVideoUrl);
    } else if (item.youtubeId) {
      setCurrentEmbedUrl(item.youtubeId);
    }
  }, [activeVideoUrl, item.youtubeId]);

  const isVideoInSavedList = (vid: { videoId?: string; embedUrl?: string }): boolean => {
    const targetKey = getNormalizedVideoKey(vid);
    if (!targetKey) return false;
    return videoList.some((existing) => getNormalizedVideoKey(existing) === targetKey);
  };

  const currentPlayerList: RecommendedVideoData[] =
    fullscreenContext === 'saved'
      ? videoList
      : videoCandidates.map((c) => ({
          videoId: c.videoId,
          title: c.title,
          channelTitle: c.channelTitle,
          durationFormatted: c.durationFormatted,
          embedUrl: c.embedUrl,
        }));

  const currentVideoIndex = activeFullscreenVideo
    ? currentPlayerList.findIndex(
        (v) => getNormalizedVideoKey(v) === getNormalizedVideoKey(activeFullscreenVideo)
      )
    : -1;

  const hasPrevVideo = currentVideoIndex > 0;
  const hasNextVideo = currentVideoIndex >= 0 && currentVideoIndex < currentPlayerList.length - 1;

  const handlePrevVideo = () => {
    if (hasPrevVideo) {
      const prevVid = currentPlayerList[currentVideoIndex - 1];
      setActiveFullscreenVideo(prevVid);
      if (fullscreenContext === 'saved') {
        setCurrentEmbedUrl(prevVid.embedUrl);
      }
    }
  };

  const handleNextVideo = () => {
    if (hasNextVideo) {
      const nextVid = currentPlayerList[currentVideoIndex + 1];
      setActiveFullscreenVideo(nextVid);
      if (fullscreenContext === 'saved') {
        setCurrentEmbedUrl(nextVid.embedUrl);
      }
    }
  };

  useEffect(() => {
    if (activeFullscreenVideo) {
      const originalOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      const handleKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'Escape') {
          setActiveFullscreenVideo(null);
        } else if (e.key === 'ArrowLeft') {
          if (hasPrevVideo) {
            handlePrevVideo();
          }
        } else if (e.key === 'ArrowRight') {
          if (hasNextVideo) {
            handleNextVideo();
          }
        }
      };
      window.addEventListener('keydown', handleKeyDown);
      return () => {
        document.body.style.overflow = originalOverflow;
        window.removeEventListener('keydown', handleKeyDown);
      };
    }
  }, [activeFullscreenVideo, hasPrevVideo, hasNextVideo, currentVideoIndex, currentPlayerList]);

  const handlePerformVideoSearch = async (overrideQuery?: string) => {
    const q = (overrideQuery !== undefined ? overrideQuery : searchQuery).trim();
    if (!q) return;

    if (overrideQuery !== undefined) {
      setSearchQuery(q);
    }
    lastSyncedQueryRef.current = q;
    void onUpdateSearchQuery?.(q);

    setIsSearching(true);
    try {
      const res = await searchYouTubeVideos({
        query: q,
        keywords,
        synthesizePedagogical: false,
      });

      if (res.error && res.candidates.length === 0) {
        showXeenapsToast('error', 'Failed to load video search results.');
        return;
      }

      const embeddableCandidates = res.candidates.filter((c) => c.isEmbeddable !== false);
      const pool = embeddableCandidates.length > 0 ? embeddableCandidates : res.candidates;
      const freshCandidates = pool.filter(
        (c) => !isVideoInSavedList({ videoId: c.videoId, embedUrl: c.embedUrl })
      );

      if (freshCandidates.length > 0) {
        setVideoCandidates(freshCandidates);
        setIsSearchModalOpen(true);
      } else if (pool.length > 0) {
        showXeenapsToast('info', 'All matching videos from this search are already in your Library.');
      } else {
        showXeenapsToast('info', 'No matching videos found.');
      }
    } catch {
      showXeenapsToast('error', 'Failed to load video search results.');
    } finally {
      setIsSearching(false);
    }
  };

  const handleToggleAddCandidate = async (candidate: DetailedVideoCandidate) => {
    const exists = isVideoInSavedList({
      videoId: candidate.videoId,
      embedUrl: candidate.embedUrl,
    });

    if (exists) {
      const targetKey = getNormalizedVideoKey({
        videoId: candidate.videoId,
        embedUrl: candidate.embedUrl,
      });
      const updated = videoList.filter((v) => getNormalizedVideoKey(v) !== targetKey);
      const nextActiveUrl =
        currentEmbedUrl &&
        getNormalizedVideoKey({ embedUrl: currentEmbedUrl }) === targetKey
          ? updated[0]?.embedUrl || ''
          : currentEmbedUrl;
      setVideoList(updated);
      setCurrentEmbedUrl(nextActiveUrl);
      await onUpdateVideo(nextActiveUrl, updated);
      showXeenapsToast('info', 'Video removed from Library.');
    } else {
      const newVideo: RecommendedVideoData = {
        videoId: candidate.videoId,
        title: candidate.title,
        channelTitle: candidate.channelTitle,
        durationFormatted: candidate.durationFormatted,
        embedUrl: candidate.embedUrl,
      };
      const updated = [...videoList, newVideo];
      const nextActiveUrl = currentEmbedUrl || newVideo.embedUrl;
      setVideoList(updated);
      setCurrentEmbedUrl(nextActiveUrl);
      await onUpdateVideo(nextActiveUrl, updated);
      showXeenapsToast('success', 'Video added to Library.');
    }
  };

  const handleDeleteVideo = async (vidToDelete: RecommendedVideoData) => {
    const confirmed = await showXeenapsDeleteConfirm(1);
    if (!confirmed) return;

    const targetKey = getNormalizedVideoKey(vidToDelete);
    const updated = videoList.filter((v) => getNormalizedVideoKey(v) !== targetKey);
    const nextActiveUrl =
      currentEmbedUrl && getNormalizedVideoKey({ embedUrl: currentEmbedUrl }) === targetKey
        ? updated[0]?.embedUrl || ''
        : currentEmbedUrl;

    setVideoList(updated);
    setCurrentEmbedUrl(nextActiveUrl);

    if (
      activeFullscreenVideo &&
      getNormalizedVideoKey(activeFullscreenVideo) === targetKey
    ) {
      setActiveFullscreenVideo(null);
    }

    await onUpdateVideo(nextActiveUrl, updated);
    showXeenapsToast('success', 'Video removed from gallery.');
  };

  const handleSelectActiveVideo = async (vid: RecommendedVideoData) => {
    setFullscreenContext('saved');
    setCurrentEmbedUrl(vid.embedUrl);
    setActiveFullscreenVideo(vid);
    await onUpdateVideo(vid.embedUrl, videoList);
  };

  const handleDeleteConceptVideo = async (vidToDelete: ConceptVideoItem) => {
    if (!onUpdateConceptVideos) return;
    const confirmed = await showXeenapsDeleteConfirm(1);
    if (!confirmed) return;

    const updated = conceptVideos.filter((v) => v.id !== vidToDelete.id);
    await onUpdateConceptVideos(updated);
    if (
      vidToDelete.audioFileId &&
      !vidToDelete.audioFileId.startsWith('local_') &&
      !vidToDelete.audioFileId.startsWith('err_')
    ) {
      await ensureStorageNodesHydrated().catch(() => {});
      const parsedMeta = parseStorageNodeCell(vidToDelete.audioStorageNodeUrl);
      const effectiveNodeId = vidToDelete.audioNodeId || parsedMeta.nodeId;
      const effectiveSize = vidToDelete.audioSizeBytes ?? parsedMeta.sizeBytes;
      const cfg = resolveS3ConfigForFile({
        nodeId: effectiveNodeId,
        nodeUrl: parsedMeta.url || vidToDelete.audioStorageNodeUrl || vidToDelete.audioFileId,
      });
      await deleteFileFromS3Node(
        vidToDelete.audioFileId,
        cfg,
        effectiveSize,
        effectiveNodeId
      ).catch(() => false);
    }
    if (activeConceptVideo?.id === vidToDelete.id) {
      setActiveConceptVideo(null);
    }
    showXeenapsToast('success', 'Explainer video deleted.');
  };

  const handleAddCustomVideoUrl = async () => {
    const swalRes = await Swal.fire({
      ...XEENAPS_SWAL_CONFIG,
      title: 'Add YouTube Video',
      text: 'Paste any YouTube video link (watch, youtu.be, shorts, embed)',
      input: 'url',
      inputPlaceholder: 'https://www.youtube.com/watch?v=... or https://youtu.be/...',
      showCancelButton: true,
      confirmButtonText: 'Add Video',
      cancelButtonText: 'Cancel',
      preConfirm: (val) => {
        if (!val || !val.trim()) {
          Swal.showValidationMessage('YouTube link is required');
          return false;
        }
        const embed = toYouTubeEmbedUrl(val);
        if (!embed) {
          Swal.showValidationMessage('Invalid link. Please enter a valid YouTube URL.');
          return false;
        }
        return { raw: val.trim(), embed, videoId: extractYouTubeVideoId(val) };
      },
    });

    if (swalRes.isConfirmed && swalRes.value) {
      const { embed, videoId } = swalRes.value;
      if (isVideoInSavedList({ videoId: videoId || undefined, embedUrl: embed })) {
        showXeenapsToast('info', 'This video is already in your Library.');
        return;
      }

      let resolvedTitle = `Custom Video (${item.title.substring(0, 35)}...)`;
      let resolvedChannel = 'YouTube Educator';

      if (videoId) {
        try {
          const oembedRes = await fetch(
            `https://www.youtube.com/oembed?url=${encodeURIComponent(
              `https://www.youtube.com/watch?v=${videoId}`
            )}&format=json`,
            { signal: AbortSignal.timeout(3000) }
          );
          if (oembedRes.ok) {
            const oembedData = await oembedRes.json();
            if (oembedData?.title) resolvedTitle = String(oembedData.title);
            if (oembedData?.author_name) resolvedChannel = String(oembedData.author_name);
          }
        } catch {
          // Fallback to default title/channel
        }
      }

      const newCustomVideo: RecommendedVideoData = {
        videoId: videoId || `custom-${Date.now()}`,
        title: resolvedTitle,
        channelTitle: resolvedChannel,
        embedUrl: embed,
      };

      const updatedList = [...videoList, newCustomVideo];
      const nextActiveUrl = currentEmbedUrl || embed;
      setVideoList(updatedList);
      setCurrentEmbedUrl(nextActiveUrl);
      await onUpdateVideo(nextActiveUrl, updatedList);
      showXeenapsToast('success', 'Video added successfully.');
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-300 font-sans">
      {/* Search Controls (outermost wrapper border transparent) */}
      <div className="p-4 bg-slate-50/60 rounded-2xl border border-transparent space-y-3">
        <div className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handlePerformVideoSearch();
            }}
            placeholder="Search tutorial videos or concept explanations..."
            className="flex-1 min-h-11 px-4 py-2.5 bg-white border border-slate-300 rounded-xl text-base font-normal text-primary outline-none focus:border-primary transition-colors"
          />
          <button
            type="button"
            onClick={() => handlePerformVideoSearch()}
            disabled={isSearching}
            className="min-h-11 px-4 py-2.5 bg-primary hover:bg-primary-dark text-white text-sm font-bold rounded-xl shadow-sm transition-colors inline-flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer shrink-0"
          >
            {isSearching ? (
              <ArrowPathIcon className="w-4 h-4 animate-spin shrink-0" />
            ) : (
              <MagnifyingGlassIcon className="w-4 h-4 shrink-0" />
            )}
            <span>{isSearching ? 'Searching...' : 'Search'}</span>
          </button>
          <button
            type="button"
            onClick={handleAddCustomVideoUrl}
            className="min-h-11 px-4 py-2.5 bg-white border border-slate-300 hover:border-primary text-primary hover:bg-slate-50 rounded-xl text-sm font-semibold transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer shadow-sm shrink-0"
          >
            <PlusIcon className="w-4 h-4 text-primary shrink-0" />
            <span>Add URL</span>
          </button>
          <button
            type="button"
            disabled={!item.extractedJsonId}
            title={!item.extractedJsonId ? 'Extract document text first to create AI videos' : undefined}
            onClick={() => {
              if (!item.extractedJsonId) return;
              setIsConceptGeneratorOpen(true);
            }}
            className="min-h-11 px-4 py-2.5 bg-secondary hover:bg-secondary-dark text-primary rounded-xl text-sm font-bold transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer shadow-sm shrink-0 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-secondary"
          >
            <SparklesIcon className="w-4 h-4 shrink-0" />
            <span>Create Video</span>
          </button>
        </div>
      </div>

      {/* Generated Explainer Videos (Client-Side Solvely-Style Canvas Studio) */}
      {conceptVideos.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-xs font-bold text-primary uppercase tracking-wider flex items-center gap-1.5">
              <FilmIcon className="w-4 h-4 shrink-0" />
              <span>Explainer Videos</span>
            </h4>
            <span className="text-xs font-medium text-slate-500">
              {`${conceptVideos.length} Generated`}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {conceptVideos.map((cvid) => {
              const boardTone =
                cvid.theme === 'academic-light'
                  ? 'bg-slate-100 text-primary border-slate-200'
                  : cvid.theme === 'blueprint-navy'
                  ? 'bg-sky-950 text-white border-sky-800'
                  : 'bg-slate-900 text-white border-slate-800';
              return (
                <div
                  key={cvid.id}
                  className="bg-white rounded-2xl border border-slate-300 overflow-hidden shadow-sm hover:border-primary/50 hover:shadow-md flex flex-col justify-between transition-all group"
                >
                  <div
                    className={`aspect-video relative overflow-hidden cursor-pointer flex flex-col justify-between p-4 border-b ${boardTone}`}
                    onClick={() => setActiveConceptVideo(cvid)}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="px-2 py-0.5 rounded-md bg-secondary text-primary text-xs font-bold">
                        {`${cvid.scenes.length} Scenes`}
                      </span>
                      <span className="text-xs font-mono opacity-80">
                        {formatAudioTimestamp(cvid.totalDurationSec)}
                      </span>
                    </div>

                    <div className="space-y-1 my-auto py-2">
                      <p className="text-sm font-bold line-clamp-2 leading-snug">
                        {cvid.scenes[0]?.headline || cvid.title}
                      </p>
                      <p className="text-xs opacity-75 line-clamp-1">
                        {cvid.language}
                      </p>
                    </div>

                    <div className="flex items-center justify-between text-xs opacity-80">
                      <span>Interactive Explainer</span>
                      <span className="inline-flex items-center gap-1 font-semibold">
                        <PlayIcon className="w-3.5 h-3.5 fill-current" />
                        <span>Play</span>
                      </span>
                    </div>
                  </div>

                  <div className="p-4 flex-1 flex flex-col justify-between space-y-3">
                    <div className="space-y-1">
                      <h4
                        className="text-xs font-bold text-primary line-clamp-2 leading-snug cursor-pointer hover:underline"
                        onClick={() => setActiveConceptVideo(cvid)}
                        title={cvid.title}
                      >
                        {cvid.title}
                      </h4>
                      <p className="text-xs text-slate-500 font-medium line-clamp-1">
                        {`${cvid.scenes.length} scenes · ${formatAudioTimestamp(cvid.totalDurationSec)} · ${cvid.language}`}
                      </p>
                    </div>

                    <div className="pt-2.5 border-t border-slate-200 flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setActiveConceptVideo(cvid)}
                        className="flex-1 min-h-10 py-2 px-3 rounded-xl text-sm font-bold transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer shadow-sm bg-primary hover:bg-primary-dark text-white"
                      >
                        <PlayIcon className="w-4 h-4 fill-current shrink-0" />
                        <span>Play Video</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleDeleteConceptVideo(cvid)}
                        className="min-h-10 min-w-10 flex items-center justify-center text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition-colors cursor-pointer border border-slate-300"
                        title="Delete Video"
                        aria-label="Delete Video"
                      >
                        <TrashIcon className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Video Cards Grid with Uniform Borders (No Active Card State) */}
      <div className="space-y-3">
        {videoList.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {videoList.map((vid, idx) => {
              const directWatchUrl = vid.videoId
                ? `https://www.youtube.com/watch?v=${vid.videoId}`
                : undefined;
              const thumbUrl = getVideoThumbnailUrl(vid);

              return (
                <div
                  key={vid.videoId || vid.embedUrl || idx}
                  className="bg-white rounded-2xl border border-slate-300 overflow-hidden shadow-sm hover:border-primary/50 hover:shadow-md flex flex-col justify-between transition-all group"
                >
                  <div
                    className="aspect-video bg-slate-900 relative overflow-hidden cursor-pointer flex items-center justify-center group/thumb"
                    onClick={() => handleSelectActiveVideo(vid)}
                  >
                    {thumbUrl ? (
                      <img
                        src={thumbUrl}
                        alt={vid.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover group-hover/thumb:scale-105 transition-transform duration-300"
                        loading="lazy"
                        onError={(e) => {
                          const target = e.currentTarget as HTMLImageElement;
                          const fallbackId =
                            vid.videoId || (vid.embedUrl ? extractYouTubeVideoId(vid.embedUrl) : null);
                          if (fallbackId && target.src.includes('hqdefault.jpg')) {
                            target.src = `https://img.youtube.com/vi/${fallbackId}/mqdefault.jpg`;
                          }
                        }}
                      />
                    ) : (
                      <div className="w-full h-full bg-primary flex items-center justify-center">
                        <VideoCameraIcon className="w-10 h-10 text-white/40" />
                      </div>
                    )}

                    {/* Default Play Badge */}
                    <div className="absolute inset-0 bg-slate-950/30 group-hover/thumb:bg-slate-950/15 transition-colors flex items-center justify-center">
                      <div className="w-12 h-12 rounded-full bg-secondary text-primary flex items-center justify-center shadow-lg group-hover/thumb:scale-110 transition-transform">
                        <PlayIcon className="w-6 h-6 fill-current translate-x-0.5" />
                      </div>
                    </div>

                    {vid.durationFormatted && (
                      <div className="absolute bottom-2 right-2 px-2 py-0.5 bg-slate-950/80 text-white text-xs font-mono font-semibold rounded-md backdrop-blur-sm z-20">
                        {vid.durationFormatted}
                      </div>
                    )}
                  </div>

                  <div className="p-4 flex-1 flex flex-col justify-between space-y-3">
                    <div className="space-y-1">
                      <h4
                        className="text-sm font-bold text-primary line-clamp-2 leading-snug cursor-pointer hover:underline"
                        onClick={() => handleSelectActiveVideo(vid)}
                        title={vid.title}
                      >
                        {vid.title}
                      </h4>
                      <p className="text-xs text-slate-500 font-medium truncate">
                        {vid.channelTitle || 'YouTube Educator'}
                      </p>
                    </div>

                    <div className="pt-2.5 border-t border-slate-200 flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => handleSelectActiveVideo(vid)}
                        className="flex-1 min-h-10 py-2 px-3 rounded-xl text-sm font-bold transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer shadow-sm bg-primary hover:bg-primary-dark text-white"
                      >
                        <PlayIcon className="w-4 h-4 fill-current shrink-0" />
                        <span>Play Video</span>
                      </button>

                      {directWatchUrl && (
                        <a
                          href={directWatchUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-h-10 min-w-10 flex items-center justify-center text-slate-500 hover:text-primary hover:bg-slate-50 rounded-xl transition-colors cursor-pointer border border-slate-300"
                          title="Open on YouTube"
                          aria-label="Open on YouTube"
                        >
                          <ArrowTopRightOnSquareIcon className="w-4 h-4" />
                        </a>
                      )}

                      <button
                        type="button"
                        onClick={() => handleDeleteVideo(vid)}
                        className="min-h-10 min-w-10 flex items-center justify-center text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition-colors cursor-pointer border border-slate-300"
                        title="Delete Video"
                        aria-label="Delete Video"
                      >
                        <TrashIcon className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="p-8 text-center bg-slate-50/50 rounded-2xl border-2 border-dashed border-slate-300 space-y-3">
            <MonitorPlay className="w-8 h-8 text-slate-300 mx-auto" />
            <p className="text-sm font-semibold text-slate-500">
              No videos added to this collection yet.
            </p>
            <button
              type="button"
              onClick={() => handlePerformVideoSearch()}
              disabled={isSearching}
              className="min-h-11 px-4 py-2.5 bg-primary hover:bg-primary-dark text-white text-sm font-bold rounded-xl shadow-sm transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <MagnifyingGlassIcon className="w-4 h-4 shrink-0" />
              <span>Search Now</span>
            </button>
          </div>
        )}
      </div>

      {/* ========================================================= */}
      {/* SEARCH CANDIDATES MODAL (YOUTUBE SEARCH RESULT BROWSER)   */}
      {/* ========================================================= */}
      <VideoSearchCandidatesModal
        isOpen={isSearchModalOpen}
        isPreviewOpen={Boolean(activeFullscreenVideo)}
        candidates={videoCandidates}
        savedVideos={videoList}
        onClose={() => setIsSearchModalOpen(false)}
        onToggleAddVideo={handleToggleAddCandidate}
        onPreviewVideo={(candidate) => {
          setFullscreenContext('search');
          setActiveFullscreenVideo({
            videoId: candidate.videoId,
            title: candidate.title,
            channelTitle: candidate.channelTitle,
            durationFormatted: candidate.durationFormatted,
            embedUrl: candidate.embedUrl,
          });
        }}
        isVideoInList={isVideoInSavedList}
      />

      {/* ========================================================= */}
      {/* FULLSCREEN VIDEO PLAYER MODAL                             */}
      {/* ========================================================= */}
      {activeFullscreenVideo &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed inset-0 xeenaps-modal-overlay bg-slate-950/95 flex flex-col justify-between animate-in fade-in duration-200 p-4 md:p-6 select-none">
            <div className="flex items-center justify-between gap-3 w-full shrink-0">
              <div className="text-white max-w-2xl min-w-0 pr-2">
                <h3 className="text-sm md:text-base font-bold text-white truncate">
                  {activeFullscreenVideo.title}
                </h3>
                <p className="text-xs text-slate-300 font-medium truncate">
                  {activeFullscreenVideo.channelTitle || 'YouTube Educator'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveFullscreenVideo(null)}
                className="min-h-11 min-w-11 flex items-center justify-center text-white/80 hover:text-white bg-white/10 hover:bg-white/20 rounded-xl transition-colors cursor-pointer backdrop-blur-sm shrink-0"
                title="Close (Esc)"
                aria-label="Close"
              >
                <XMarkIcon className="w-6 h-6" />
              </button>
            </div>

            <div className="flex-1 min-h-0 relative flex items-center justify-center p-2 overflow-hidden">
              {hasPrevVideo && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handlePrevVideo();
                  }}
                  className="absolute left-3 md:left-6 z-10 min-h-11 px-3 py-2 md:px-4 md:py-2.5 bg-slate-900/70 hover:bg-slate-900/90 text-white rounded-xl backdrop-blur-md transition-colors inline-flex items-center gap-1.5 cursor-pointer shadow-lg border border-white/15"
                  title="Previous Video (←)"
                >
                  <ChevronLeftIcon className="w-5 h-5 stroke-2" />
                  <span className="text-sm font-semibold hidden sm:inline">Prev</span>
                </button>
              )}

              <div className="w-full max-w-5xl aspect-video rounded-2xl overflow-hidden bg-black shadow-2xl border border-white/10">
                <iframe
                  className="w-full h-full"
                  src={
                    activeFullscreenVideo.embedUrl
                      ? `${activeFullscreenVideo.embedUrl}${
                          activeFullscreenVideo.embedUrl.includes('?') ? '&' : '?'
                        }autoplay=1`
                      : ''
                  }
                  title={activeFullscreenVideo.title}
                  frameBorder="0"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                  allowFullScreen
                />
              </div>

              {hasNextVideo && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleNextVideo();
                  }}
                  className="absolute right-3 md:right-6 z-10 min-h-11 px-3 py-2 md:px-4 md:py-2.5 bg-slate-900/70 hover:bg-slate-900/90 text-white rounded-xl backdrop-blur-md transition-colors inline-flex items-center gap-1.5 cursor-pointer shadow-lg border border-white/15"
                  title="Next Video (→)"
                >
                  <span className="text-sm font-semibold hidden sm:inline">Next</span>
                  <ChevronRightIcon className="w-5 h-5 stroke-2" />
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 w-full shrink-0 pt-2">
              <div>
                {fullscreenContext === 'saved' && isVideoInSavedList(activeFullscreenVideo) && (
                  <button
                    type="button"
                    onClick={() => handleDeleteVideo(activeFullscreenVideo)}
                    className="min-h-11 px-4 py-2.5 bg-rose-600 hover:bg-rose-700 text-white text-sm font-bold rounded-xl transition-colors inline-flex items-center gap-1.5 cursor-pointer shadow-sm"
                  >
                    <TrashIcon className="w-4 h-4 shrink-0" />
                    <span>Delete</span>
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                {activeFullscreenVideo.videoId && (
                  <a
                    href={`https://www.youtube.com/watch?v=${activeFullscreenVideo.videoId}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-11 px-4 py-2.5 bg-white/15 hover:bg-white/25 text-white text-sm font-semibold rounded-xl transition-colors inline-flex items-center gap-1.5 cursor-pointer shadow-sm backdrop-blur-sm"
                  >
                    <span>Source</span>
                    <ArrowTopRightOnSquareIcon className="w-4 h-4 shrink-0" />
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => {
                    const urlToCopy = activeFullscreenVideo.videoId
                      ? `https://www.youtube.com/watch?v=${activeFullscreenVideo.videoId}`
                      : activeFullscreenVideo.embedUrl;
                    navigator.clipboard.writeText(urlToCopy);
                    showXeenapsToast('success', 'Video URL copied.');
                  }}
                  className="min-h-11 px-4 py-2.5 bg-primary hover:bg-primary-dark text-white text-sm font-bold rounded-xl transition-colors inline-flex items-center gap-1.5 cursor-pointer shadow-sm"
                >
                  <DocumentDuplicateIcon className="w-4 h-4 shrink-0" />
                  <span>Copy URL</span>
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
      {/* ========================================================= */}
      {/* EXPLAINER VIDEO STUDIO & INTERACTIVE PLAYER MODALS        */}
      {/* ========================================================= */}
      <ConceptVideoGeneratorModal
        isOpen={isConceptGeneratorOpen}
        item={item}
        onClose={() => {
          setIsConceptGeneratorOpen(false);
          if (pendingGeneratedVideoRef.current) {
            const nextToPlay = pendingGeneratedVideoRef.current;
            pendingGeneratedVideoRef.current = null;
            setActiveConceptVideo(nextToPlay);
          }
        }}
        onCreatedConceptVideo={async (newVideo) => {
          if (onUpdateConceptVideos) {
            await onUpdateConceptVideos([newVideo, ...conceptVideos]);
          }
          pendingGeneratedVideoRef.current = newVideo;
        }}
      />

      <ConceptVideoPlayerModal
        video={activeConceptVideo}
        resolvedAudioUrl={
          activeConceptVideo
            ? resolvedConceptAudioUrls[activeConceptVideo.id] || activeConceptVideo.audioUrl
            : undefined
        }
        onClose={() => setActiveConceptVideo(null)}
      />
    </div>
  );
};

export default LibraryVideoTab;
