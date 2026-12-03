import React from 'react';
import { BRAND_ASSETS } from '@ui/styles/assets';

export const TableSkeletonRows: React.FC<{ count?: number; cols?: number }> = ({
  count = 6,
  cols = 7
}) => {
  return (
    <>
      {Array.from({ length: count }).map((_, i) => (
        <tr key={`skel-row-${i}`} className="border-b border-gray-50 animate-pulse">
          <td className="px-6 py-5 text-center">
            <div className="w-4 h-4 bg-gray-100 rounded mx-auto" />
          </td>
          {Array.from({ length: cols }).map((_, j) => (
            <td key={`skel-col-${j}`} className="px-6 py-5">
              <div
                className="h-3.5 bg-gray-100 rounded-full"
                style={{ width: `${Math.max(40, (j * 23 + 47) % 90)}%` }}
              />
            </td>
          ))}
        </tr>
      ))}
    </>
  );
};

export const CardGridSkeleton: React.FC<{ count?: number }> = ({ count = 6 }) => {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 animate-pulse">
      {Array.from({ length: count }).map((_, i) => (
        <div
          key={`skel-card-${i}`}
          className="bg-white border border-gray-100 rounded-3xl p-6 space-y-4 shadow-sm"
        >
          <div className="flex items-center justify-between">
            <div className="w-16 h-5 bg-gray-100 rounded-full" />
            <div className="w-6 h-6 bg-gray-100 rounded-full" />
          </div>
          <div className="space-y-2">
            <div className="w-full h-4 bg-gray-100 rounded" />
            <div className="w-2/3 h-4 bg-gray-100 rounded" />
          </div>
          <div className="pt-4 border-t border-gray-50 flex items-center justify-between">
            <div className="w-20 h-3 bg-gray-100 rounded" />
            <div className="w-12 h-3 bg-gray-100 rounded" />
          </div>
        </div>
      ))}
    </div>
  );
};

export const GlobalSavingOverlay: React.FC<{ message?: string; isVisible?: boolean }> = ({
  message = "Saving changes to cloud...",
  isVisible = true
}) => {
  if (!isVisible) return null;

  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/30 backdrop-blur-sm animate-in fade-in">
      <div className="bg-white rounded-3xl p-6 shadow-2xl flex items-center gap-4 border border-gray-100">
        <div className="w-6 h-6 rounded-full border-2 border-[#004A74]/20 border-t-[#004A74] animate-spin" />
        <span className="text-xs font-black uppercase tracking-wider text-[#004A74]">{message}</span>
      </div>
    </div>
  );
};

export const GlobalAppLoader: React.FC<{ message?: string }> = ({
  message = "Loading Xeenaps..."
}) => {
  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-white/80 backdrop-blur-sm">
      <div className="relative flex flex-col items-center gap-4">
        <div className="relative w-16 h-16 flex items-center justify-center">
          <div className="absolute inset-0 rounded-full border-4 border-[#004A74]/10 border-t-[#004A74] animate-spin" />
          <img
            src={BRAND_ASSETS.LOGO_ICON}
            alt="Xeenaps"
            className="w-8 h-8 object-contain animate-pulse"
          />
        </div>
        <p className="text-xs font-black uppercase tracking-[0.3em] text-[#004A74]">
          {message}
        </p>
      </div>
    </div>
  );
};
