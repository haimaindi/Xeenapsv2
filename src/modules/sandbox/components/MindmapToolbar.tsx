import React, { useState, useRef, useEffect } from 'react';
import {
  ArrowPathIcon,
  ArrowDownTrayIcon,
  SparklesIcon,
  ArrowsPointingOutIcon,
  ArrowsPointingInIcon,
  PresentationChartBarIcon,
  PhotoIcon,
  CheckCircleIcon,
  PencilSquareIcon,
  EyeIcon,
  ChevronDownIcon,
  ArrowUturnLeftIcon,
  ArrowUturnRightIcon,
  AdjustmentsHorizontalIcon,
  CodeBracketIcon,
} from '@heroicons/react/24/outline';
import { Save } from 'lucide-react';
import { MindmapEdgeType, normalizeMindmapEdgeType } from '@logic/types/mindmapTypes';
import { useSmartDropdownPosition } from '@logic/hooks';
import { UI_TOKENS } from '@ui/styles/tokens';

interface MindmapToolbarProps {
  onAddWaypoint?: () => void;
  onExportJson: () => void;
  onExportPptx?: () => void;
  onExportImage?: (format: 'png' | 'svg') => void;
  onSaveMindmap?: () => void;
  onUndo?: () => void;
  onRedo?: () => void;
  edgeType?: MindmapEdgeType | string;
  onChangeEdgeType?: (type: MindmapEdgeType) => void;
  canUndo?: boolean;
  canRedo?: boolean;
  isDirty?: boolean;
  isSaving?: boolean;
  isExportingPptx?: boolean;
  isExportingImage?: boolean;
  isReadOnly?: boolean;
  onSelectMode?: (mode: 'read' | 'edit') => void;
  isFullscreen?: boolean;
  onToggleFullscreen?: () => void;
  documentTitle?: string;
}

const EDGE_LABELS: Record<MindmapEdgeType, string> = {
  smoothstep: 'Smooth Step',
  bezier: 'Curved',
  straight: 'Straight',
};

export const MindmapToolbar: React.FC<MindmapToolbarProps> = ({
  onAddWaypoint,
  onExportJson,
  onExportPptx,
  onExportImage,
  onSaveMindmap,
  onUndo,
  onRedo,
  edgeType = 'smoothstep',
  onChangeEdgeType,
  canUndo = false,
  canRedo = false,
  isDirty = false,
  isSaving = false,
  isExportingPptx = false,
  isExportingImage = false,
  isReadOnly = true,
  onSelectMode,
  isFullscreen = false,
  onToggleFullscreen,
  documentTitle,
}) => {
  const [showDownloadDropdown, setShowDownloadDropdown] = useState(false);
  const [showEdgeDropdown, setShowEdgeDropdown] = useState(false);
  const downloadDropdownRef = useRef<HTMLDivElement>(null);
  const downloadMenuRef = useRef<HTMLDivElement>(null);
  const edgeDropdownRef = useRef<HTMLDivElement>(null);
  const edgeMenuRef = useRef<HTMLDivElement>(null);
  const isMac = typeof window !== 'undefined' && /Mac|iPod|iPhone|iPad/.test(navigator.platform);
  const normalizedEdgeType = normalizeMindmapEdgeType(edgeType);

  const edgeMenuPos = useSmartDropdownPosition({
    isOpen: showEdgeDropdown,
    containerRef: edgeDropdownRef,
    menuRef: edgeMenuRef,
    preferredAlignX: 'left',
    preferredAlignY: 'bottom',
    estimatedWidthRem: 12,
    estimatedHeightRem: 10,
  });

  const downloadMenuPos = useSmartDropdownPosition({
    isOpen: showDownloadDropdown,
    containerRef: downloadDropdownRef,
    menuRef: downloadMenuRef,
    preferredAlignX: 'right',
    preferredAlignY: 'bottom',
    estimatedWidthRem: 11,
    estimatedHeightRem: 12,
  });

  // Light Dismiss (outside click & Escape) for all dropdowns
  useEffect(() => {
    if (!showDownloadDropdown && !showEdgeDropdown) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (downloadDropdownRef.current && !downloadDropdownRef.current.contains(e.target as Node)) {
        setShowDownloadDropdown(false);
      }
      if (edgeDropdownRef.current && !edgeDropdownRef.current.contains(e.target as Node)) {
        setShowEdgeDropdown(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowDownloadDropdown(false);
        setShowEdgeDropdown(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [showDownloadDropdown, showEdgeDropdown]);

  const isExportingAny = isExportingImage || isExportingPptx;

  return (
    <div
      className={
        isFullscreen
          ? 'bg-white border-b border-slate-200 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs shrink-0'
          : 'bg-white border border-slate-200 rounded-2xl p-2.5 shadow-sm flex flex-wrap items-center justify-between gap-3 text-xs'
      }
    >
      {/* Left controls */}
      <div className="flex flex-wrap items-center gap-2">
        {isFullscreen && documentTitle && (
          <span className="text-primary font-semibold truncate max-w-48 sm:max-w-xs pr-2 border-r border-slate-200">
            {documentTitle}
          </span>
        )}

        {/* Calm Enterprise Segmented Control (Read | Edit) */}
        {onSelectMode && (
          <div
            role="group"
            aria-label="Canvas mode"
            className="flex items-center p-1 rounded-xl border bg-slate-100 border-slate-200"
          >
            <button
              type="button"
              onClick={() => {
                if (!isReadOnly) onSelectMode('read');
              }}
              className={`min-h-10 flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                isReadOnly
                  ? 'bg-primary text-white shadow-sm'
                  : 'text-slate-600 hover:text-primary'
              }`}
            >
              <EyeIcon className="w-4 h-4 shrink-0" />
              <span>Read</span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (isReadOnly) onSelectMode('edit');
              }}
              className={`min-h-10 flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                !isReadOnly
                  ? 'bg-primary text-white shadow-sm'
                  : 'text-slate-600 hover:text-primary'
              }`}
            >
              <PencilSquareIcon className="w-4 h-4 shrink-0" />
              <span>Edit</span>
            </button>
          </div>
        )}

        {/* Undo / Redo */}
        {!isReadOnly && onUndo && onRedo && (
          <div className="flex items-center p-1 rounded-xl border gap-0.5 bg-slate-100 border-slate-200">
            <button
              type="button"
              disabled={!canUndo}
              onClick={onUndo}
              className="min-h-10 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs sm:text-sm font-semibold disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed transition-colors text-slate-700 hover:bg-white disabled:hover:bg-transparent"
              title={`Undo (${isMac ? '⌘Z' : 'Ctrl+Z'})`}
            >
              <ArrowUturnLeftIcon className="w-4 h-4 shrink-0" />
              <span>Undo</span>
            </button>
            <button
              type="button"
              disabled={!canRedo}
              onClick={onRedo}
              className="min-h-10 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs sm:text-sm font-semibold disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed transition-colors text-slate-700 hover:bg-white disabled:hover:bg-transparent"
              title={`Redo (${isMac ? '⌘⇧Z' : 'Ctrl+Shift+Z'})`}
            >
              <ArrowUturnRightIcon className="w-4 h-4 shrink-0" />
              <span>Redo</span>
            </button>
          </div>
        )}

        {/* Connector Line Style Selector (Smooth Step / Curved / Straight) */}
        {!isReadOnly && onChangeEdgeType && (
          <div className="relative" ref={edgeDropdownRef}>
            <button
              type="button"
              onClick={() => {
                setShowDownloadDropdown(false);
                setShowEdgeDropdown((prev) => !prev);
              }}
              className="min-h-10 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs sm:text-sm font-semibold transition-colors cursor-pointer border bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200"
              title="Select connector line style"
            >
              <span>Line: {EDGE_LABELS[normalizedEdgeType]}</span>
              <ChevronDownIcon className="w-4 h-4 text-slate-400 shrink-0" />
            </button>

            {showEdgeDropdown && (
              <div
                ref={edgeMenuRef}
                role="menu"
                className={`absolute ${edgeMenuPos.horizontalClass} ${edgeMenuPos.verticalClass} z-50 bg-white border border-slate-200 rounded-xl shadow-lg py-1 w-48 text-sm font-semibold overflow-x-hidden ${UI_TOKENS.dropdown.scrollFit}`}
              >
                {(Object.keys(EDGE_LABELS) as MindmapEdgeType[]).map((type) => (
                  <button
                    key={type}
                    type="button"
                    onClick={() => {
                      setShowEdgeDropdown(false);
                      onChangeEdgeType(type);
                    }}
                    className={`w-full min-h-11 text-left px-3.5 py-2 flex items-center justify-between cursor-pointer transition-colors ${
                      normalizedEdgeType === type
                        ? 'bg-sky-50 text-primary font-bold'
                        : 'hover:bg-slate-50 text-slate-700'
                    }`}
                  >
                    <span>{EDGE_LABELS[type]}</span>
                    {normalizedEdgeType === type && (
                      <CheckCircleIcon className="w-4 h-4 text-primary shrink-0" />
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Add Waypoint Button */}
        {!isReadOnly && onAddWaypoint && (
          <button
            type="button"
            onClick={onAddWaypoint}
            className="min-h-10 inline-flex items-center gap-1.5 px-3 py-1.5 bg-sky-50 hover:bg-sky-100 text-primary border border-sky-200 rounded-xl text-xs sm:text-sm font-semibold transition-colors cursor-pointer"
          >
            <AdjustmentsHorizontalIcon className="w-4 h-4 shrink-0" />
            <span>Waypoint</span>
          </button>
        )}

        {/* Save Button (Visible when in Edit mode or when there are unsaved changes) */}
        {onSaveMindmap && (!isReadOnly || isDirty) && (
          <button
            type="button"
            onClick={onSaveMindmap}
            disabled={!isDirty || isSaving}
            className={`min-h-10 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-semibold transition-colors shadow-sm ${
              isDirty && !isSaving
                ? 'bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer'
                : 'bg-slate-100 text-slate-400 border border-slate-200 cursor-not-allowed opacity-75'
            }`}
            title={isDirty ? `Unsaved changes (${isMac ? '⌘S' : 'Ctrl+S'})` : 'All changes saved'}
          >
            {isSaving ? (
              <>
                <ArrowPathIcon className="w-4 h-4 animate-spin shrink-0" />
                <span>Saving...</span>
              </>
            ) : isDirty ? (
              <>
                <Save className="w-4 h-4 shrink-0" />
                <span>Save Changes</span>
              </>
            ) : (
              <>
                <CheckCircleIcon className="w-4 h-4 shrink-0" />
                <span>Saved</span>
              </>
            )}
          </button>
        )}
      </div>

      {/* Right controls */}
      <div className="flex flex-wrap items-center gap-2">
        {/* Unified Download Dropdown (PNG, SVG, PPTX, JSON) */}
        <div className="relative" ref={downloadDropdownRef}>
          <button
            type="button"
            onClick={() => {
              setShowEdgeDropdown(false);
              setShowDownloadDropdown((prev) => !prev);
            }}
            disabled={isExportingAny}
            className="min-h-10 inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-primary hover:bg-primary-dark text-white rounded-xl text-xs sm:text-sm font-semibold transition-colors shadow-sm cursor-pointer disabled:opacity-50"
            title="Download mind map diagram or presentation"
          >
            {isExportingAny ? (
              <ArrowPathIcon className="w-4 h-4 animate-spin shrink-0" />
            ) : (
              <ArrowDownTrayIcon className="w-4 h-4 shrink-0" />
            )}
            <span>Download</span>
            <ChevronDownIcon className="w-4 h-4 shrink-0" />
          </button>

          {showDownloadDropdown && (
            <div
              ref={downloadMenuRef}
              role="menu"
              className={`absolute ${downloadMenuPos.horizontalClass} ${downloadMenuPos.verticalClass} z-50 bg-white border border-slate-200 rounded-xl shadow-lg py-1 w-44 text-sm font-semibold overflow-x-hidden ${UI_TOKENS.dropdown.scrollFit}`}
            >
              {onExportImage && (
                <>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setShowDownloadDropdown(false);
                      onExportImage('png');
                    }}
                    className="w-full min-h-11 text-left px-3.5 py-2 text-slate-700 hover:bg-sky-50 hover:text-primary flex items-center gap-2.5 cursor-pointer transition-colors"
                  >
                    <PhotoIcon className="w-4 h-4 text-primary shrink-0" />
                    <span>PNG Image</span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setShowDownloadDropdown(false);
                      onExportImage('svg');
                    }}
                    className="w-full min-h-11 text-left px-3.5 py-2 text-slate-700 hover:bg-sky-50 hover:text-primary flex items-center gap-2.5 cursor-pointer transition-colors border-t border-slate-100"
                  >
                    <SparklesIcon className="w-4 h-4 text-amber-500 shrink-0" />
                    <span>Vector SVG</span>
                  </button>
                </>
              )}

              {onExportPptx && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setShowDownloadDropdown(false);
                    onExportPptx();
                  }}
                  className="w-full min-h-11 text-left px-3.5 py-2 text-slate-700 hover:bg-sky-50 hover:text-primary flex items-center gap-2.5 cursor-pointer transition-colors border-t border-slate-100"
                >
                  <PresentationChartBarIcon className="w-4 h-4 text-orange-600 shrink-0" />
                  <span>PPTX Slides</span>
                </button>
              )}

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setShowDownloadDropdown(false);
                  onExportJson();
                }}
                className="w-full min-h-11 text-left px-3.5 py-2 text-slate-700 hover:bg-sky-50 hover:text-primary flex items-center gap-2.5 cursor-pointer transition-colors border-t border-slate-100"
              >
                <CodeBracketIcon className="w-4 h-4 text-slate-600 shrink-0" />
                <span>JSON Data</span>
              </button>
            </div>
          )}
        </div>

        {onToggleFullscreen && (
          <button
            type="button"
            onClick={onToggleFullscreen}
            className="min-h-10 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs sm:text-sm font-semibold transition-colors cursor-pointer shadow-sm border bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200"
            title={isFullscreen ? 'Exit Full Screen (ESC)' : 'Open Full Screen'}
          >
            {isFullscreen ? (
              <>
                <ArrowsPointingInIcon className="w-4 h-4 shrink-0" />
                <span>Exit Full Screen</span>
              </>
            ) : (
              <>
                <ArrowsPointingOutIcon className="w-4 h-4 shrink-0" />
                <span>Full Screen</span>
              </>
            )}
          </button>
        )}
      </div>
    </div>
  );
};

export default MindmapToolbar;
