import React, { useState, useMemo, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { HexColorPicker, HexColorInput } from 'react-colorful';
import { XMarkIcon, DocumentDuplicateIcon, CheckIcon, SparklesIcon } from '@heroicons/react/24/outline';
import { showXeenapsToast } from '@logic/utils/toastUtils';

interface MindmapColorPickerModalProps {
  initialColor: string;
  isOpen: boolean;
  nodeLabel?: string;
  onClose: () => void;
  onApplyColor: (hexColor: string) => void;
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  let clean = hex.replace(/^#/, '');
  if (clean.length === 3) {
    clean = clean.split('').map((c) => c + c).join('');
  }
  const num = parseInt(clean || '000000', 16);
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

function rgbToHsl(r: number, g: number, b: number) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let h = 0, s = 0;
  const l = (max + min) / 2;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r: h = (g - b) / d + (g < b ? 6 : 0); break;
      case g: h = (b - r) / d + 2; break;
      case b: h = (r - g) / d + 4; break;
    }
    h /= 6;
  }
  return {
    h: Math.round(h * 360),
    s: Math.round(s * 100),
    l: Math.round(l * 100),
  };
}

function rgbToHsv(r: number, g: number, b: number) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  const s = max === 0 ? 0 : d / max;
  const v = max;

  if (max !== min) {
    switch (max) {
      case r: h = (g - b) / d + (g < b ? 6 : 0); break;
      case g: h = (b - r) / d + 2; break;
      case b: h = (r - g) / d + 4; break;
    }
    h /= 6;
  }
  return {
    h: Math.round(h * 360),
    s: Math.round(s * 100),
    v: Math.round(v * 100),
  };
}

const PRESET_SWATCHES = [
  '#0284c7', // Sky Blue
  '#059669', // Emerald Green
  '#10b981', // Vivid Green
  '#32a852', // Forest Green (From user screenshot)
  '#d97706', // Amber / Gold
  '#e11d48', // Crimson Rose
  '#7c3aed', // Royal Violet
  '#4f46e5', // Indigo
  '#475569', // Modern Slate
  '#004a74', // Xeenaps Primary
  '#0d9488', // Teal
  '#ea580c', // Orange
];

export const MindmapColorPickerModal: React.FC<MindmapColorPickerModalProps> = ({
  initialColor,
  isOpen,
  nodeLabel,
  onClose,
  onApplyColor,
}) => {
  const [color, setColor] = useState<string>(initialColor || '#0284c7');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (initialColor) {
      setColor(initialColor);
    }
  }, [initialColor]);

  const rgb = useMemo(() => hexToRgb(color), [color]);
  const hsl = useMemo(() => rgbToHsl(rgb.r, rgb.g, rgb.b), [rgb]);
  const hsv = useMemo(() => rgbToHsv(rgb.r, rgb.g, rgb.b), [rgb]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleCopyHex = () => {
    navigator.clipboard.writeText(color.toUpperCase());
    setCopied(true);
    showXeenapsToast('info', `Color code ${color.toUpperCase()} copied!`);
    setTimeout(() => setCopied(false), 1500);
  };

  const handleConfirm = () => {
    onApplyColor(color);
    onClose();
  };

  const modalContent = (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      onClick={onClose}
      className="fixed inset-0 xeenaps-modal-overlay bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-hidden nodrag nopan nowheel"
    >
      <div
        onPointerDown={(e) => e.stopPropagation()}
        onMouseDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="mindmap-color-picker-title"
        className="bg-white border border-slate-200 rounded-2xl shadow-xl max-w-lg w-full flex flex-col max-h-full overflow-hidden text-slate-700 xeenaps-swal-show nodrag nopan"
      >
        {/* Pinned Header */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-100 flex items-center justify-between gap-3 shrink-0 bg-white">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <span
              style={{ backgroundColor: color }}
              className="w-6 h-6 rounded-lg border border-slate-300 shadow-sm shrink-0"
            />
            <div className="min-w-0 flex-1">
              <h3
                id="mindmap-color-picker-title"
                className="text-base font-bold text-primary tracking-tight leading-snug"
              >
                Node Color
              </h3>
              {nodeLabel && (
                <p className="text-xs text-slate-500 font-medium truncate">
                  {nodeLabel}
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
            aria-label="Close"
          >
            <XMarkIcon className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-4">
          {/* Main Color Picker Stage */}
          <div className="flex flex-col sm:flex-row gap-3 sm:gap-4 items-stretch">
            {/* Live Color Swatch Box */}
            <div
              style={{ backgroundColor: color }}
              className="w-full sm:w-32 h-16 sm:h-auto rounded-xl border border-slate-200 shadow-inner flex sm:flex-col items-center sm:items-stretch justify-between p-2.5 shrink-0 transition-colors"
            >
              <span className="text-xs font-semibold bg-black/35 text-white px-2 py-0.5 rounded-md text-center">
                Preview
              </span>
              <span className="text-xs font-mono font-bold bg-white/95 text-slate-800 px-2 py-1 rounded-lg text-center uppercase shadow-sm">
                {color}
              </span>
            </div>

            {/* React Colorful HexColorPicker Container */}
            <div
              onPointerDown={(e) => e.stopPropagation()}
              onMouseDown={(e) => e.stopPropagation()}
              className="flex-1 nodrag nopan custom-color-picker-box"
            >
              <HexColorPicker
                color={color}
                onChange={setColor}
                className="w-full h-40 sm:h-48 rounded-xl overflow-hidden shadow-sm border border-slate-200"
              />
            </div>
          </div>

          {/* Preset Swatches Palette */}
          <div className="space-y-2">
            <span className="text-xs font-semibold text-primary flex items-center gap-1.5">
              <SparklesIcon className="w-3.5 h-3.5 text-amber-500 shrink-0" />
              <span>Quick Palette</span>
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {PRESET_SWATCHES.map((swatch) => (
                <button
                  key={swatch}
                  type="button"
                  style={{ backgroundColor: swatch }}
                  onClick={() => setColor(swatch)}
                  className={`w-7 h-7 rounded-xl border-2 transition-transform hover:scale-110 cursor-pointer shadow-sm ${
                    color.toLowerCase() === swatch.toLowerCase()
                      ? 'border-primary ring-2 ring-sky-300 scale-110'
                      : 'border-white'
                  }`}
                  title={swatch}
                />
              ))}
            </div>
          </div>

          {/* HEX Input Box with Copy Button */}
          <div className="bg-slate-50/80 border border-slate-200 rounded-xl p-2.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 flex-1 min-w-0">
              <span className="text-xs font-semibold text-primary shrink-0">HEX:</span>
              <span className="text-slate-400 font-mono text-sm">#</span>
              <HexColorInput
                color={color}
                onChange={setColor}
                className="bg-transparent text-base md:text-sm font-mono font-bold text-slate-800 uppercase outline-none w-full"
              />
            </div>
            <button
              type="button"
              onClick={handleCopyHex}
              className="px-3 py-1.5 text-slate-600 hover:text-primary rounded-lg hover:bg-white border border-transparent hover:border-slate-200 transition-colors cursor-pointer flex items-center gap-1.5 text-xs font-semibold shrink-0"
              title="Copy HEX Code"
            >
              {copied ? (
                <>
                  <CheckIcon className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span className="text-emerald-600 font-semibold">Copied</span>
                </>
              ) : (
                <>
                  <DocumentDuplicateIcon className="w-4 h-4 shrink-0" />
                  <span>Copy</span>
                </>
              )}
            </button>
          </div>

          {/* Color Metrics (RGB, HSL, HSV) */}
          <div className="grid grid-cols-3 gap-2 text-xs font-mono">
            <div className="bg-slate-50/80 p-2.5 rounded-xl border border-slate-200">
              <span className="text-slate-400 block font-semibold text-xs mb-0.5">RGB</span>
              <span className="text-slate-700 font-semibold">{rgb.r}, {rgb.g}, {rgb.b}</span>
            </div>
            <div className="bg-slate-50/80 p-2.5 rounded-xl border border-slate-200">
              <span className="text-slate-400 block font-semibold text-xs mb-0.5">HSL</span>
              <span className="text-slate-700 font-semibold">{hsl.h}°, {hsl.s}%, {hsl.l}%</span>
            </div>
            <div className="bg-slate-50/80 p-2.5 rounded-xl border border-slate-200">
              <span className="text-slate-400 block font-semibold text-xs mb-0.5">HSV</span>
              <span className="text-slate-700 font-semibold">{hsv.h}°, {hsv.s}%, {hsv.v}%</span>
            </div>
          </div>
        </div>

        {/* Pinned Footer */}
        <div className="px-4 sm:px-5 py-3.5 border-t border-slate-100 bg-slate-50/50 flex items-center justify-end gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 text-xs font-bold transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            className="px-5 py-2 rounded-xl bg-primary hover:bg-primary-dark text-white text-xs font-bold transition-colors shadow-sm cursor-pointer"
          >
            Apply Color
          </button>
        </div>
      </div>
    </div>
  );

  return createPortal(modalContent, document.body);
};

export default MindmapColorPickerModal;
