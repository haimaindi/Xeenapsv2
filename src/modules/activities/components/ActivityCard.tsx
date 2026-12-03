import React from 'react';
import {
  Award,
  Calendar,
  ExternalLink,
  FileCheck2,
  FolderOpen,
  MapPin,
  Pin,
  Trash2,
} from 'lucide-react';
import { ActivityItem } from '@logic/types';
import {
  formatActivityDateRange,
  getActivityLevelBadgeClass,
  getActivityTypeBadgeClass,
  isSafeHttpUrl,
  normalizeActivityUrl,
  stripActivityHtml,
} from '../utils/activityHelpers';

interface ActivityCardProps {
  activity: ActivityItem;
  onOpen: (activity: ActivityItem) => void;
  onTogglePin: (activity: ActivityItem) => void;
  onDelete: (activity: ActivityItem) => void;
}

export const ActivityCard: React.FC<ActivityCardProps> = ({
  activity,
  onOpen,
  onTogglePin,
  onDelete,
}) => {
  const vaultCount =
    activity.vaultCount ??
    (Array.isArray(activity.vault_items) ? activity.vault_items.length : 0);
  const hasCertificate = Boolean(activity.certificateFileId || activity.certificateNumber);
  const summaryPreview = stripActivityHtml(activity.description);
  const safeEventLink =
    activity.link && isSafeHttpUrl(normalizeActivityUrl(activity.link))
      ? normalizeActivityUrl(activity.link)
      : '';

  return (
    <div
      onClick={() => onOpen(activity)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onOpen(activity);
        }
      }}
      className={`rounded-2xl border p-4 md:p-5 transition-colors cursor-pointer flex flex-col justify-between gap-3.5 bg-white ${
        activity.isFavorite
          ? 'border-primary/40 bg-sky-50/20'
          : 'border-slate-200 hover:border-primary/40'
      }`}
    >
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={`inline-flex items-center px-2.5 py-0.5 rounded-lg border text-xs font-semibold ${getActivityTypeBadgeClass(
                activity.type
              )}`}
            >
              {activity.type}
            </span>
            <span
              className={`inline-flex items-center px-2.5 py-0.5 rounded-lg border text-xs font-semibold ${getActivityLevelBadgeClass(
                activity.level
              )}`}
            >
              {activity.level}
            </span>
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-lg border border-slate-200 bg-slate-50 text-slate-700 text-xs font-medium">
              {activity.role}
            </span>
          </div>

          {activity.isFavorite && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-xs font-semibold">
              <Pin className="w-3 h-3 shrink-0" />
              <span>Pinned</span>
            </span>
          )}
        </div>

        <div className="space-y-1">
          <h3 className="text-base font-bold text-primary leading-snug line-clamp-2">
            {activity.eventName || 'Untitled Activity'}
          </h3>
          <p className="text-sm font-semibold text-slate-700 truncate">
            {activity.organizer || 'Unspecified Organizer'}
          </p>
        </div>

        <div className="space-y-1.5 text-sm text-slate-600">
          <div className="flex items-center gap-2 font-mono tabular-nums">
            <Calendar className="w-4 h-4 text-slate-400 shrink-0" />
            <span className="truncate">
              {formatActivityDateRange(activity.startDate, activity.endDate)}
            </span>
          </div>

          {activity.location && (
            <div className="flex items-center gap-2">
              <MapPin className="w-4 h-4 text-slate-400 shrink-0" />
              <span className="truncate">{activity.location}</span>
            </div>
          )}
        </div>

        {summaryPreview && (
          <p className="text-sm text-slate-600 leading-relaxed line-clamp-2">
            {summaryPreview}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-3 text-sm text-slate-600 pt-1">
          {activity.credit && (
            <span className="inline-flex items-center gap-1.5 font-mono tabular-nums text-primary font-semibold">
              <Award className="w-4 h-4 shrink-0" />
              <span>{activity.credit}</span>
            </span>
          )}

          {hasCertificate && (
            <span className="inline-flex items-center gap-1.5 text-emerald-700 font-medium">
              <FileCheck2 className="w-4 h-4 shrink-0" />
              <span>Certificate</span>
            </span>
          )}

          {vaultCount > 0 && (
            <span className="inline-flex items-center gap-1.5 font-mono tabular-nums text-slate-600">
              <FolderOpen className="w-4 h-4 shrink-0" />
              <span>{vaultCount} Files / Links</span>
            </span>
          )}
        </div>
      </div>

      <div
        onClick={(e) => e.stopPropagation()}
        className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2"
      >
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onTogglePin(activity)}
            className={`inline-flex items-center justify-center gap-2 min-h-11 px-3.5 py-2 rounded-xl border text-sm font-semibold transition-colors cursor-pointer ${
              activity.isFavorite
                ? 'bg-primary text-white border-primary hover:bg-primary-dark'
                : 'bg-white text-slate-700 border-slate-200 hover:border-primary hover:text-primary'
            }`}
          >
            <Pin className="w-4 h-4 shrink-0" />
            <span>{activity.isFavorite ? 'Pinned' : 'Pin'}</span>
          </button>

          {safeEventLink && (
            <a
              href={safeEventLink}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-2 min-h-11 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 hover:border-primary hover:text-primary text-sm font-semibold transition-colors"
            >
              <ExternalLink className="w-4 h-4 shrink-0" />
              <span>Event Link</span>
            </a>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onOpen(activity)}
            className="inline-flex items-center justify-center gap-2 min-h-11 px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-primary text-sm font-semibold transition-colors cursor-pointer"
          >
            <span>Open</span>
          </button>

          <button
            type="button"
            onClick={() => onDelete(activity)}
            className="inline-flex items-center justify-center gap-2 min-h-11 px-3.5 py-2 rounded-xl border border-rose-200 bg-white text-rose-600 hover:bg-rose-50 text-sm font-semibold transition-colors cursor-pointer"
          >
            <Trash2 className="w-4 h-4 shrink-0" />
            <span>Delete</span>
          </button>
        </div>
      </div>
    </div>
  );
};

export default ActivityCard;
