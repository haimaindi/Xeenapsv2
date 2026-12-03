import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  XMarkIcon,
  VideoCameraIcon,
  PlayIcon,
  PlusIcon,
  CheckIcon,
} from '@heroicons/react/24/outline';
import { DetailedVideoCandidate } from '@logic/services/youtubeSearchService';
import { RecommendedVideoData } from '@logic/types';

interface VideoSearchCandidatesModalProps {
  isOpen: boolean;
  isPreviewOpen?: boolean;
  candidates: DetailedVideoCandidate[];
  savedVideos: RecommendedVideoData[];
  onClose: () => void;
  onToggleAddVideo: (candidate: DetailedVideoCandidate) => Promise<void> | void;
  onPreviewVideo: (candidate: DetailedVideoCandidate) => void;
  isVideoInList: (vid: { videoId?: string; embedUrl?: string }) => boolean;
}

export const VideoSearchCandidatesModal: React.FC<VideoSearchCandidatesModalProps> = ({
  isOpen,
  isPreviewOpen = false,
  candidates,
  onClose,
  onToggleAddVideo,
  onPreviewVideo,
  isVideoInList,
}) => {
  useEffect(() => {
    if (!isOpen || isPreviewOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isPreviewOpen, onClose]);

  if (!isOpen || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 xeenaps-modal-overlay flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl w-full max-w-4xl shadow-xl border border-slate-200 flex flex-col max-h-modal overflow-hidden"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Select Educational Videos"
      >
        <div className="px-4 sm:px-6 py-3.5 sm:py-4 bg-primary text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-white/15 text-white flex items-center justify-center shrink-0">
              <VideoCameraIcon className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="font-bold text-sm sm:text-base text-white tracking-tight truncate">
                Select Educational Videos
              </h3>
              <p className="text-xs font-medium text-white/80">
                {candidates.length} Results Found
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-11 min-w-11 flex items-center justify-center text-white/80 hover:text-white hover:bg-white/10 rounded-xl transition-colors cursor-pointer shrink-0"
            aria-label="Close"
          >
            <XMarkIcon className="w-6 h-6" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 custom-scrollbar">
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
            {candidates.map((c) => {
              const isAdded = isVideoInList({
                videoId: c.videoId,
                embedUrl: c.embedUrl,
              });
              const thumbUrl = c.videoId
                ? `https://img.youtube.com/vi/${c.videoId}/hqdefault.jpg`
                : c.thumbnailUrl || '';

              return (
                <div
                  key={c.videoId || c.embedUrl}
                  className="bg-white rounded-2xl border border-slate-300 overflow-hidden shadow-sm flex flex-col group hover:border-primary/50 hover:shadow-md transition-all"
                >
                  <div
                    className="aspect-video bg-slate-900 relative overflow-hidden cursor-pointer flex items-center justify-center group/thumb"
                    onClick={() => onPreviewVideo(c)}
                  >
                    {thumbUrl ? (
                      <img
                        src={thumbUrl}
                        alt={c.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover group-hover/thumb:scale-105 transition-transform duration-300"
                        loading="lazy"
                      />
                    ) : (
                      <div className="w-full h-full bg-primary flex items-center justify-center">
                        <VideoCameraIcon className="w-8 h-8 text-white/40" />
                      </div>
                    )}

                    <div className="absolute inset-0 bg-slate-950/35 group-hover/thumb:bg-slate-950/20 transition-colors flex items-center justify-center">
                      <div className="w-10 h-10 rounded-full bg-secondary text-primary flex items-center justify-center shadow-lg group-hover/thumb:scale-110 transition-transform">
                        <PlayIcon className="w-5 h-5 fill-current translate-x-0.5" />
                      </div>
                    </div>

                    {c.durationFormatted && (
                      <div className="absolute bottom-2 right-2 px-2 py-0.5 bg-slate-950/80 text-white text-xs font-mono font-semibold rounded-md backdrop-blur-sm">
                        {c.durationFormatted}
                      </div>
                    )}
                  </div>

                  <div className="p-3.5 flex-1 flex flex-col justify-between space-y-2.5">
                    <div className="space-y-1">
                      <h4
                        className="text-xs font-bold text-primary line-clamp-2 leading-snug cursor-pointer hover:underline"
                        onClick={() => onPreviewVideo(c)}
                        title={c.title}
                      >
                        {c.title}
                      </h4>
                      <p className="text-xs text-slate-500 font-medium truncate">
                        {c.channelTitle || 'YouTube Educator'}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => onToggleAddVideo(c)}
                      className={`w-full min-h-10 py-2 px-3 rounded-xl text-sm font-semibold transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer shadow-sm ${
                        isAdded
                          ? 'bg-secondary text-primary hover:bg-secondary-dark'
                          : 'bg-primary text-white hover:bg-primary-dark'
                      }`}
                    >
                      {isAdded ? (
                        <CheckIcon className="w-4 h-4 stroke-2 shrink-0" />
                      ) : (
                        <PlusIcon className="w-4 h-4 shrink-0" />
                      )}
                      <span>{isAdded ? 'Added' : 'Add to Library'}</span>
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
            onClick={onClose}
            className="min-h-11 px-5 py-2.5 bg-primary hover:bg-primary-dark text-white text-sm font-bold rounded-xl transition-colors cursor-pointer shadow-sm"
          >
            Done
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};

export default VideoSearchCandidatesModal;
