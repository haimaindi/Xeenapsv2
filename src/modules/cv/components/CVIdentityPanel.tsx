import React from 'react';
import { ArrowTopRightOnSquareIcon, CheckIcon, UserCircleIcon } from '@heroicons/react/24/outline';
import { CVColorThemeId, CVFontStyle, CVTemplateType } from '@logic/types';
import { SmartCvIdentity } from '@logic/services/CVService';
import {
  CV_COLOR_THEMES,
  CV_FONT_OPTIONS,
  CV_TEMPLATE_OPTIONS,
} from '@logic/services/cvStyleConfig';
import { FormDropdown, FormField } from '@ui/components/common/FormComponents';

interface CVIdentityPanelProps {
  documentTitle: string;
  onDocumentTitleChange: (val: string) => void;
  titleError?: string;
  cvTheme: CVTemplateType;
  onThemeChange: (val: CVTemplateType) => void;
  fontStyle: CVFontStyle;
  onFontStyleChange: (val: CVFontStyle) => void;
  colorTheme: CVColorThemeId;
  onColorThemeChange: (val: CVColorThemeId) => void;
  includePhoto: boolean;
  onIncludePhotoChange: (val: boolean) => void;
  identity: SmartCvIdentity;
  onNavigateProfile: () => void;
}

export const CVIdentityPanel: React.FC<CVIdentityPanelProps> = ({
  documentTitle,
  onDocumentTitleChange,
  titleError,
  cvTheme,
  onThemeChange,
  fontStyle,
  onFontStyleChange,
  colorTheme,
  onColorThemeChange,
  includePhoto,
  onIncludePhotoChange,
  identity,
  onNavigateProfile,
}) => {
  const contactSegments = [
    identity.email,
    identity.phone,
    identity.address,
    identity.socialMedia,
  ].filter(Boolean);

  const selectedTemplateMeta = CV_TEMPLATE_OPTIONS.find((opt) => opt.value === cvTheme);

  return (
    <div className="space-y-5">
      <div className="border-b border-slate-100 pb-3">
        <h3 className="text-base font-bold text-primary">1. Document Identity & Visual Styling</h3>
      </div>

      <div data-tour="cv-builder-identity" className="space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
          <FormField
            label="Document Title"
            required
            error={titleError}
            className="md:col-span-6"
          >
            <input
              type="text"
              value={documentTitle}
              onChange={(e) => onDocumentTitleChange(e.target.value)}
              placeholder="e.g., Academic CV - Grant Application 2026"
              className={`w-full min-h-11 px-3.5 py-2.5 rounded-xl border text-base md:text-sm font-medium text-slate-800 placeholder-slate-400 focus:outline-none focus:bg-white focus:border-primary focus:ring-2 focus:ring-primary/10 transition-all ${
                titleError ? 'bg-rose-50/40 border-rose-300' : 'bg-slate-50/80 border-slate-200'
              }`}
            />
          </FormField>

          <div className="md:col-span-4">
            <FormDropdown
              label="CV Template"
              options={CV_TEMPLATE_OPTIONS.map((opt) => ({
                label: opt.label,
                value: opt.value,
              }))}
              value={cvTheme}
              onChange={(val) => onThemeChange(val as CVTemplateType)}
              placeholder="Select CV Template"
            />
          </div>

          <div className="md:col-span-2 pt-0 md:pt-7">
            <label
              className={`min-h-11 flex items-center gap-2.5 px-3 py-2 rounded-xl border transition-colors ${
                identity.photoUrl
                  ? 'bg-slate-50/80 border-slate-200 hover:border-primary/40 cursor-pointer'
                  : 'bg-slate-50 border-slate-100 opacity-60 cursor-not-allowed'
              }`}
            >
              <input
                type="checkbox"
                checked={includePhoto && Boolean(identity.photoUrl)}
                disabled={!identity.photoUrl}
                onChange={(e) => onIncludePhotoChange(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 text-primary focus:ring-primary shrink-0"
              />
              <span className="text-xs font-semibold text-primary whitespace-nowrap">Include Photo</span>
            </label>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
          <div className="md:col-span-5">
            <FormDropdown
              label="Font Style"
              options={CV_FONT_OPTIONS.map((opt) => ({
                label: opt.label,
                value: opt.id,
              }))}
              value={fontStyle}
              onChange={(val) => onFontStyleChange(val as CVFontStyle)}
              placeholder="Select Font Style"
            />
          </div>

          <div className="md:col-span-7 space-y-1.5">
            <label className="block text-sm font-semibold text-primary">Color Theme</label>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {CV_COLOR_THEMES.map((palette) => {
                const selected = palette.id === colorTheme;
                return (
                  <button
                    key={palette.id}
                    type="button"
                    onClick={() => onColorThemeChange(palette.id)}
                    className={`min-h-11 px-3 py-2 rounded-xl border flex items-center justify-between gap-2 text-left transition-all cursor-pointer ${
                      selected
                        ? 'border-primary bg-sky-50/50 ring-2 ring-primary/10'
                        : 'border-slate-200 bg-slate-50/60 hover:border-slate-300 hover:bg-white'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2 min-w-0">
                      <span
                        className="w-4 h-4 rounded-md shrink-0 border border-black/10"
                        style={{ backgroundColor: palette.primaryHex }}
                      />
                      <span className="text-xs font-semibold text-slate-800 truncate">
                        {palette.label}
                      </span>
                    </span>
                    {selected && <CheckIcon className="w-3.5 h-3.5 text-primary shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {selectedTemplateMeta && (
          <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 px-3.5 py-2.5 text-xs text-slate-600">
            <span className="font-semibold text-primary">{selectedTemplateMeta.label}:</span>{' '}
            {selectedTemplateMeta.description}
          </div>
        )}
      </div>

      <div
        data-tour="cv-builder-profile"
        className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <UserCircleIcon className="w-5 h-5 text-primary shrink-0" />
            <div>
              <h4 className="text-sm font-bold text-primary">Smart Profile Identity</h4>
              <p className="text-xs text-slate-500">
                Automatically populated from your Profile. Private fields such as birth date and internal IDs are omitted.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onNavigateProfile}
            className="min-h-11 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:border-primary text-primary text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>Edit Profile</span>
            <ArrowTopRightOnSquareIcon className="w-3.5 h-3.5 shrink-0" />
          </button>
        </div>

        {identity.isProfileIncomplete ? (
          <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-800">
            Your profile identity fields are still empty. Complete your Name, Title, Affiliation, and Contact info in Profile so they appear on the CV header.
          </div>
        ) : (
          <div className="flex items-start gap-3.5 pt-1">
            {identity.photoUrl && (
              <div className="relative shrink-0">
                <img
                  src={identity.photoUrl}
                  alt={identity.fullName || 'Profile Photo'}
                  onError={(e) => {
                    const el = e.currentTarget;
                    if (!el.dataset.proxied && /^https?:\/\//i.test(identity.photoUrl)) {
                      el.dataset.proxied = '1';
                      el.src = `/api/download-image?url=${encodeURIComponent(identity.photoUrl)}&inline=1`;
                    }
                  }}
                  className={`w-14 h-14 rounded-xl object-cover border border-slate-200 transition-opacity ${
                    includePhoto ? 'opacity-100' : 'opacity-45 grayscale'
                  }`}
                />
                {!includePhoto && (
                  <span className="block text-[10px] font-semibold text-slate-500 text-center mt-1">
                    Hidden
                  </span>
                )}
              </div>
            )}
            <div className="min-w-0 space-y-1">
              <div className="text-sm font-bold text-slate-900">
                {identity.fullName || 'Name not set'}
              </div>
              {(identity.jobTitle || identity.affiliation) && (
                <div className="text-xs font-medium text-slate-700">
                  {[identity.jobTitle, identity.affiliation].filter(Boolean).join(' · ')}
                </div>
              )}
              {contactSegments.length > 0 && (
                <div className="text-xs text-slate-500 break-words">
                  {contactSegments.join(' · ')}
                </div>
              )}
              {identity.academicIds.length > 0 && (
                <div className="text-xs font-medium text-primary break-words pt-0.5">
                  {identity.academicIds.map((item) => `${item.label}: ${item.value}`).join(' · ')}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
