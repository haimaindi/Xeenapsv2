import React, { useRef, useState } from 'react';
import {
  ArrowPathIcon,
  ArrowUpTrayIcon,
  CheckIcon,
  ClipboardDocumentIcon,
  TrashIcon,
} from '@heroicons/react/24/outline';
import { UserProfile } from '@logic/types';
import { BRAND_ASSETS } from '@ui/styles/assets';
import { showXeenapsToast } from '@logic/utils';
import {
  calculateDynamicAge,
  sanitizeAcademicName,
} from '@logic/services/ProfileService';

interface ProfileIdCardProps {
  profile: UserProfile;
  resolvedPhotoUrl: string;
  isUploadingPhoto: boolean;
  onUploadPhoto: (file: File) => Promise<void>;
  onRemovePhoto: () => Promise<void>;
}

export const ProfileIdCard: React.FC<ProfileIdCardProps> = ({
  profile,
  resolvedPhotoUrl,
  isUploadingPhoto,
  onUploadPhoto,
  onRemovePhoto,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [copiedId, setCopiedId] = useState(false);

  const displayPhoto = resolvedPhotoUrl || profile.photoUrl || BRAND_ASSETS.USER_DEFAULT;
  const hasCustomPhoto = Boolean(resolvedPhotoUrl || profile.photoUrl);
  const headerDisplayName = sanitizeAcademicName(profile.fullName);
  const computedAge = calculateDynamicAge(profile.birthDate);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      showXeenapsToast('error', 'Please select a valid image file (JPG, PNG, or WebP).');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      showXeenapsToast('error', 'Profile photo size must not exceed 5 MB.');
      return;
    }

    await onUploadPhoto(file);
  };

  const handleCopyIdentifier = async () => {
    const val = (profile.uniqueAppId || '').trim();
    if (!val) return;
    try {
      await navigator.clipboard.writeText(val);
      setCopiedId(true);
      showXeenapsToast('success', 'Profile identifier copied to clipboard.');
      window.setTimeout(() => setCopiedId(false), 1800);
    } catch {
      showXeenapsToast('error', 'Failed to copy profile identifier.');
    }
  };

  return (
    <div className="bg-white border border-slate-200/90 rounded-2xl p-5 md:p-6 shadow-sm space-y-5">
      <div className="flex flex-col md:flex-row md:items-start gap-6">
        {/* Avatar Preview + Action Buttons Below (Anti-Overlap Rule) */}
        <div className="flex flex-col items-center space-y-3 shrink-0 md:w-56">
          <div className="w-28 h-28 rounded-full border-2 border-secondary p-1 bg-slate-50 overflow-hidden shadow-sm">
            <img
              src={displayPhoto}
              alt={profile.fullName || 'User Profile Photo'}
              className="w-full h-full object-cover rounded-full bg-white"
            />
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={(e) => void handleFileChange(e)}
            className="hidden"
          />

          <div className="flex flex-wrap items-center justify-center gap-2 w-full">
            <button
              type="button"
              disabled={isUploadingPhoto}
              onClick={() => fileInputRef.current?.click()}
              className="px-3 py-2 rounded-xl border border-slate-200 bg-white hover:border-primary text-primary text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
            >
              {isUploadingPhoto ? (
                <ArrowPathIcon className="w-3.5 h-3.5 animate-spin shrink-0" />
              ) : (
                <ArrowUpTrayIcon className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>
                {isUploadingPhoto
                  ? 'Uploading Photo...'
                  : hasCustomPhoto
                  ? 'Re-upload Photo'
                  : 'Upload Photo'}
              </span>
            </button>

            {hasCustomPhoto && (
              <button
                type="button"
                disabled={isUploadingPhoto}
                onClick={() => void onRemovePhoto()}
                className="px-3 py-2 rounded-xl border border-rose-200 bg-white hover:bg-rose-50 text-rose-600 text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
              >
                <TrashIcon className="w-3.5 h-3.5 shrink-0" />
                <span>Remove Photo</span>
              </button>
            )}
          </div>
        </div>

        {/* Identity Card Details */}
        <div className="flex-1 min-w-0 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
            <div className="space-y-1 min-w-0 flex-1">
              <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
                Academic Identity Card
              </p>
              <h2
                title={profile.fullName || 'Unregistered Scholar'}
                className="text-lg md:text-xl font-extrabold text-primary break-words leading-snug"
              >
                {profile.fullName?.trim() || 'Unregistered Scholar'}
              </h2>
              <p className="text-xs text-slate-600">
                Header Display Name:{' '}
                <span className="font-bold text-primary">{headerDisplayName}</span>
              </p>
            </div>

            {profile.uniqueAppId && (
              <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200 shrink-0">
                <span className="text-xs font-mono font-bold text-primary">
                  {profile.uniqueAppId}
                </span>
                <button
                  type="button"
                  onClick={() => void handleCopyIdentifier()}
                  className="px-2 py-0.5 rounded-lg bg-white border border-slate-200 hover:border-primary text-primary text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  {copiedId ? (
                    <CheckIcon className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  ) : (
                    <ClipboardDocumentIcon className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span>{copiedId ? 'Copied' : 'Copy ID'}</span>
                </button>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
            <div className="rounded-xl bg-slate-50/80 border border-slate-200/70 p-3 space-y-0.5">
              <p className="text-slate-400 font-semibold">Functional Role</p>
              <p
                title={profile.jobTitle || 'Not specified'}
                className="font-bold text-primary break-words"
              >
                {profile.jobTitle?.trim() || 'Not specified'}
              </p>
            </div>

            <div className="rounded-xl bg-slate-50/80 border border-slate-200/70 p-3 space-y-0.5">
              <p className="text-slate-400 font-semibold">Primary Affiliation</p>
              <p
                title={profile.affiliation || 'Not specified'}
                className="font-bold text-primary break-words"
              >
                {profile.affiliation?.trim() || 'Not specified'}
              </p>
            </div>

            <div className="rounded-xl bg-slate-50/80 border border-slate-200/70 p-3 space-y-0.5">
              <p className="text-slate-400 font-semibold">Official Email</p>
              <p
                title={profile.email || 'Not specified'}
                className="font-bold text-primary break-all"
              >
                {profile.email?.trim() || 'Not specified'}
              </p>
            </div>

            <div className="rounded-xl bg-slate-50/80 border border-slate-200/70 p-3 space-y-0.5">
              <p className="text-slate-400 font-semibold">Current Age</p>
              <p className="font-bold text-primary">{computedAge}</p>
            </div>

            <div className="rounded-xl bg-slate-50/80 border border-slate-200/70 p-3 space-y-0.5 sm:col-span-2">
              <p className="text-slate-400 font-semibold">Residence Address</p>
              <p
                title={profile.address || 'Not specified'}
                className="font-bold text-primary break-words"
              >
                {profile.address?.trim() || 'Not specified'}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ProfileIdCard;
