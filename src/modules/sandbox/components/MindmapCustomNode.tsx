import React, { useState, memo, useMemo, useEffect, useRef } from 'react';
import { Handle, Position, NodeProps, NodeResizer } from '@xyflow/react';
import { MindmapCustomNodeData } from '@logic/types/mindmapTypes';
import { SUPPORTED_LANGUAGES } from '@logic/constants';
import { useSmartDropdownPosition } from '@logic/hooks';
import { UI_TOKENS } from '@ui/styles/tokens';
import {
  PlusIcon,
  TrashIcon,
  PencilSquareIcon,
  CheckIcon,
  SparklesIcon,
  ArrowPathIcon,
  DocumentTextIcon,
  LanguageIcon,
  ChevronDownIcon,
} from '@heroicons/react/24/outline';

const COLOR_VARIANTS: Record<string, { hex: string }> = {
  primary: { hex: '#004a74' },
  sky: { hex: '#0284c7' },
  emerald: { hex: '#059669' },
  amber: { hex: '#d97706' },
  violet: { hex: '#7c3aed' },
  rose: { hex: '#e11d48' },
  slate: { hex: '#475569' },
};

export const MindmapCustomNode: React.FC<NodeProps> = ({ id, data: rawData, selected }) => {
  const data = rawData as unknown as MindmapCustomNodeData;
  const isReadOnly = Boolean(data.isReadOnly);

  // Label Title State
  const [isEditingLabel, setIsEditingLabel] = useState(false);
  const [currentLabel, setCurrentLabel] = useState(data.label || '');

  // Category Title State
  const [isEditingCategory, setIsEditingCategory] = useState(false);
  const [currentCategory, setCurrentCategory] = useState(data.category || (data.isRoot ? 'Core Concept' : 'Topic'));

  // Description / Body State (Always edits the Original description)
  const [isEditingDescription, setIsEditingDescription] = useState(false);
  const [currentDescription, setCurrentDescription] = useState(data.description || '');

  // Translation & Language Switcher Popover State
  const [showViewLangMenu, setShowViewLangMenu] = useState(false);
  const [showTranslateMenu, setShowTranslateMenu] = useState(false);
  const viewMenuRef = useRef<HTMLDivElement>(null);
  const viewMenuPanelRef = useRef<HTMLDivElement>(null);
  const translateMenuRef = useRef<HTMLDivElement>(null);
  const translateMenuPanelRef = useRef<HTMLDivElement>(null);

  const viewMenuPos = useSmartDropdownPosition({
    isOpen: showViewLangMenu,
    containerRef: viewMenuRef,
    menuRef: viewMenuPanelRef,
    preferredAlignX: 'left',
    preferredAlignY: 'bottom',
    estimatedWidthRem: 11,
    estimatedHeightRem: 13,
  });

  const translateMenuPos = useSmartDropdownPosition({
    isOpen: showTranslateMenu,
    containerRef: translateMenuRef,
    menuRef: translateMenuPanelRef,
    preferredAlignX: 'right',
    preferredAlignY: 'bottom',
    estimatedWidthRem: 12,
    estimatedHeightRem: 14,
  });

  // Sync local editing buffers when external node data updates (AI Explain, Undo/Redo, Rollback)
  useEffect(() => {
    if (!isEditingLabel) {
      setCurrentLabel(data.label || '');
    }
  }, [data.label, isEditingLabel]);

  useEffect(() => {
    if (!isEditingCategory) {
      setCurrentCategory(data.category || (data.isRoot ? 'Core Concept' : 'Topic'));
    }
  }, [data.category, data.isRoot, isEditingCategory]);

  useEffect(() => {
    if (!isEditingDescription) {
      setCurrentDescription(data.description || '');
    }
  }, [data.description, isEditingDescription]);

  // Light Dismiss (outside click & Escape) for card translation menus
  useEffect(() => {
    if (!showViewLangMenu && !showTranslateMenu) return;
    const handleOutsideClick = (event: MouseEvent) => {
      if (viewMenuRef.current && !viewMenuRef.current.contains(event.target as Node)) {
        setShowViewLangMenu(false);
      }
      if (translateMenuRef.current && !translateMenuRef.current.contains(event.target as Node)) {
        setShowTranslateMenu(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setShowViewLangMenu(false);
        setShowTranslateMenu(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [showViewLangMenu, showTranslateMenu]);

  // Translation derived values
  const activeLanguage = data.activeDescriptionLanguage || 'original';
  const savedTranslations = data.descriptionTranslations || {};
  const savedLanguageCodes = Object.keys(savedTranslations);
  const savedLanguageOptions = SUPPORTED_LANGUAGES.filter((lang) => savedLanguageCodes.includes(lang.code));

  const displayedDescription =
    activeLanguage !== 'original' && savedTranslations[activeLanguage]
      ? savedTranslations[activeLanguage]
      : (data.description || '');

  const activeLanguageLabel =
    activeLanguage === 'original'
      ? 'Original'
      : SUPPORTED_LANGUAGES.find((l) => l.code === activeLanguage)?.name || activeLanguage;

  // Derive colors
  const isCustomHex = data.customHex || (data.color && data.color.startsWith('#'));
  const activeHex = (isCustomHex ? data.customHex || data.color : COLOR_VARIANTS[data.color]?.hex) || '#0284c7';

  // Automatic contrast detection: if background is bright (e.g. lime, yellow, cyan), use dark text & icons
  const isBright = useMemo(() => {
    const cleanHex = (activeHex || '#0284c7').replace('#', '');
    const r = parseInt(cleanHex.substring(0, 2) || '0', 16);
    const g = parseInt(cleanHex.substring(2, 4) || '0', 16);
    const b = parseInt(cleanHex.substring(4, 6) || '0', 16);
    const yiq = (r * 299 + g * 587 + b * 114) / 1000;
    return yiq >= 140;
  }, [activeHex]);

  const handleSaveLabel = () => {
    setIsEditingLabel(false);
    if (currentLabel.trim() && currentLabel !== data.label) {
      data.onEditLabel(id, currentLabel.trim());
    }
  };

  const handleSaveCategory = () => {
    setIsEditingCategory(false);
    if (currentCategory.trim() && currentCategory !== data.category) {
      data.onEditCategory?.(id, currentCategory.trim());
    }
  };

  const handleSaveDescription = () => {
    setIsEditingDescription(false);
    if (currentDescription.trim() !== (data.description || '').trim()) {
      data.onEditDescription?.(id, currentDescription.trim());
    }
  };

  const handleLabelKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      handleSaveLabel();
    } else if (e.key === 'Escape') {
      setCurrentLabel(data.label);
      setIsEditingLabel(false);
    }
  };

  const handleCategoryKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      handleSaveCategory();
    } else if (e.key === 'Escape') {
      setCurrentCategory(data.category || 'Topic');
      setIsEditingCategory(false);
    }
  };

  const handleDescriptionKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSaveDescription();
    } else if (e.key === 'Escape') {
      setCurrentDescription(data.description || '');
      setIsEditingDescription(false);
    }
  };

  const isAiBusy = Boolean(data.isExplainingAi || data.isTranslatingDescription);

  return (
    <div
      style={{ borderColor: activeHex }}
      className={`relative group w-72 shrink-0 flex flex-col rounded-2xl border-2 bg-white shadow-md transition-all ${
        isReadOnly
          ? 'hover:ring-2 hover:ring-sky-400 hover:shadow-xl cursor-pointer'
          : 'hover:shadow-xl'
      }`}
    >
      {/* Free-Form Resizer Handle Controls (Only in Edit Mode) */}
      {!isReadOnly && (
        <NodeResizer
          minWidth={256}
          minHeight={112}
          isVisible={Boolean(selected)}
          lineClassName="border-sky-400 border-dashed"
          handleClassName="w-2.5 h-2.5 rounded-sm border-2 border-sky-600 bg-white"
        />
      )}

      {/* 4 Single Magnetic Handles (Top, Right, Bottom, Left) - ConnectionMode.Loose Compatible */}
      <Handle
        type="source"
        position={Position.Top}
        id="top"
        className="w-3.5 h-3.5 bg-sky-500 border-2 border-white rounded-full shadow-md transition-all opacity-0 group-hover:opacity-100 hover:scale-150 hover:bg-sky-400"
      />
      <Handle
        type="source"
        position={Position.Bottom}
        id="bottom"
        className="w-3.5 h-3.5 bg-sky-500 border-2 border-white rounded-full shadow-md transition-all opacity-0 group-hover:opacity-100 hover:scale-150 hover:bg-sky-400"
      />
      <Handle
        type="source"
        position={Position.Left}
        id="left"
        className="w-3.5 h-3.5 bg-slate-400 border-2 border-white rounded-full shadow-md transition-all hover:scale-150 hover:bg-sky-500"
      />
      <Handle
        type="source"
        position={Position.Right}
        id="right"
        className="w-3.5 h-3.5 bg-slate-400 border-2 border-white rounded-full shadow-md transition-all hover:scale-150 hover:bg-sky-500"
      />

      {/* Node Header */}
      <div
        style={{ backgroundColor: activeHex }}
        className={`px-3 py-1.5 rounded-t-xl text-xs font-bold flex items-center justify-between gap-2 shrink-0 transition-colors ${
          isBright ? 'text-slate-900' : 'text-white'
        }`}
      >
        {!isReadOnly && isEditingCategory ? (
          <input
            autoFocus
            type="text"
            value={currentCategory}
            onChange={(e) => setCurrentCategory(e.target.value)}
            onBlur={handleSaveCategory}
            onKeyDown={handleCategoryKeyDown}
            className={`w-full text-xs font-bold uppercase tracking-wider rounded px-1 py-0.5 outline-none nodrag nopan ${
              isBright
                ? 'bg-black/10 text-slate-900 placeholder:text-slate-600 focus:ring-1 focus:ring-slate-900'
                : 'bg-white/20 text-white placeholder:text-white/60 focus:ring-1 focus:ring-white'
            }`}
          />
        ) : (
          <span
            onDoubleClick={() => !isReadOnly && setIsEditingCategory(true)}
            onClick={(e) => {
              if (!isReadOnly && selected) {
                e.stopPropagation();
                setIsEditingCategory(true);
              }
            }}
            title={!isReadOnly ? 'Click or double-click to edit category' : 'Topic Category'}
            className={`truncate max-w-44 uppercase tracking-wider text-xs ${!isReadOnly ? 'cursor-pointer hover:underline' : ''}`}
          >
            {currentCategory}
          </span>
        )}

        {/* Edit actions (Hidden in Read Mode) */}
        {!isReadOnly && (
          <div className="flex items-center gap-1 opacity-90 group-hover:opacity-100 shrink-0">
            {/* Centralized Top-Level Color Picker Modal Trigger */}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                data.onOpenColorModal?.(id, activeHex, data.label);
              }}
              title="Choose Custom Color"
              style={{ backgroundColor: activeHex }}
              className={`w-4 h-4 rounded-full shadow-sm hover:scale-125 transition-transform flex items-center justify-center cursor-pointer border ${
                isBright ? 'border-slate-800' : 'border-white/80'
              }`}
            />

            {!isEditingLabel ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setIsEditingLabel(true);
                }}
                title="Edit Title"
                className={`p-0.5 rounded cursor-pointer ${
                  isBright ? 'hover:bg-black/15 text-slate-900' : 'hover:bg-black/20 text-white'
                }`}
              >
                <PencilSquareIcon className="w-3.5 h-3.5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleSaveLabel();
                }}
                title="Save"
                className={`p-0.5 rounded cursor-pointer ${
                  isBright ? 'hover:bg-black/15 text-slate-900' : 'hover:bg-black/20 text-white'
                }`}
              >
                <CheckIcon className="w-3.5 h-3.5" />
              </button>
            )}

            {!data.isRoot && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  data.onDeleteNode(id);
                }}
                title="Delete Node"
                className={`p-0.5 rounded cursor-pointer ${
                  isBright ? 'hover:bg-rose-500 hover:text-white text-slate-900' : 'hover:bg-rose-500/50 text-white'
                }`}
              >
                <TrashIcon className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}
      </div>

      {/* Node Body */}
      <div className="p-3 space-y-2 flex-1 flex flex-col justify-between">
        <div className="space-y-2 flex-1">
          {/* Label Title */}
          {!isReadOnly && isEditingLabel ? (
            <input
              autoFocus
              type="text"
              value={currentLabel}
              onChange={(e) => setCurrentLabel(e.target.value)}
              onBlur={handleSaveLabel}
              onKeyDown={handleLabelKeyDown}
              className="w-full text-xs font-bold p-1 border border-sky-400 rounded-lg bg-sky-50/50 focus:outline-none focus:ring-1 focus:ring-sky-500 text-slate-800 nodrag nopan"
            />
          ) : (
            <div
              onDoubleClick={() => !isReadOnly && setIsEditingLabel(true)}
              className={`font-bold text-xs text-slate-800 leading-snug break-words ${
                !isReadOnly ? 'cursor-pointer hover:text-sky-700' : ''
              }`}
              title={!isReadOnly ? 'Double-click to edit title' : undefined}
            >
              {data.label}
            </div>
          )}

          {/* Description / Body Text */}
          {!isReadOnly && isEditingDescription ? (
            <textarea
              autoFocus
              rows={3}
              value={currentDescription}
              onChange={(e) => setCurrentDescription(e.target.value)}
              onBlur={handleSaveDescription}
              onKeyDown={handleDescriptionKeyDown}
              placeholder="Write description or details here..."
              className="w-full text-xs p-1.5 border border-sky-400 rounded-lg bg-sky-50/50 focus:outline-none focus:ring-1 focus:ring-sky-500 resize-none text-slate-700 leading-relaxed nodrag nopan nowheel"
            />
          ) : (
            <div
              onDoubleClick={(e) => {
                if (!isReadOnly) {
                  e.stopPropagation();
                  setCurrentDescription(data.description || '');
                  setIsEditingDescription(true);
                }
              }}
              onClick={(e) => {
                if (!isReadOnly && selected) {
                  e.stopPropagation();
                  setCurrentDescription(data.description || '');
                  setIsEditingDescription(true);
                }
              }}
              className={`text-xs text-slate-600 leading-relaxed font-normal border-t border-slate-100 pt-1.5 break-words ${
                !isReadOnly ? 'cursor-pointer hover:bg-slate-50 hover:text-sky-800 rounded p-1 transition-colors' : ''
              }`}
              title={!isReadOnly ? 'Click or double-click to edit description (Original)' : undefined}
            >
              {displayedDescription || (!isReadOnly ? <span className="text-slate-400 italic">+ Add details</span> : null)}
            </div>
          )}

          {/* Description AI Explain & Translate Bar (Matching Explanation Tab UX) */}
          {(data.onAiExplainDescription || data.onTranslateDescription) && (
            <div
              onClick={(e) => e.stopPropagation()}
              onPointerDown={(e) => e.stopPropagation()}
              onMouseDown={(e) => e.stopPropagation()}
              className="nodrag nopan nowheel pt-1 flex flex-wrap items-center gap-1.5 relative"
            >
              {/* Saved Language Switcher (when 1+ translations exist) */}
              {savedLanguageOptions.length > 0 && data.onSelectDescriptionLanguage && (
                <div className="relative" ref={viewMenuRef}>
                  <button
                    type="button"
                    disabled={isAiBusy}
                    onClick={(e) => {
                      e.stopPropagation();
                      setShowTranslateMenu(false);
                      setShowViewLangMenu((prev) => !prev);
                    }}
                    className="px-2 py-1 rounded-lg text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer border bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200 disabled:opacity-50"
                  >
                    <span>{activeLanguageLabel}</span>
                    <ChevronDownIcon className="w-3 h-3 shrink-0" />
                  </button>

                  {showViewLangMenu && (
                    <div
                      ref={viewMenuPanelRef}
                      className={`absolute ${viewMenuPos.horizontalClass} ${viewMenuPos.verticalClass} w-52 bg-white rounded-xl shadow-lg border border-slate-200 p-1.5 z-50 font-sans`}
                    >
                      <div className="px-2.5 py-1.5 border-b border-slate-100 mb-1">
                        <p className="text-xs font-semibold text-slate-500">Switch Language Version</p>
                      </div>
                      <div className={`max-h-48 overflow-y-auto custom-scrollbar space-y-0.5 ${UI_TOKENS.dropdown.scrollFit}`}>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setShowViewLangMenu(false);
                            data.onSelectDescriptionLanguage?.(id, 'original');
                          }}
                          className={`w-full text-left min-h-10 px-3 py-2 text-sm font-semibold rounded-lg transition-colors flex items-center justify-between cursor-pointer ${
                            activeLanguage === 'original'
                              ? 'bg-sky-50 text-primary'
                              : 'text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <span>Original</span>
                          {activeLanguage === 'original' && <CheckIcon className="w-4 h-4 text-primary shrink-0" />}
                        </button>
                        {savedLanguageOptions.map((lang) => {
                          const isActive = activeLanguage === lang.code;
                          return (
                            <button
                              key={lang.code}
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setShowViewLangMenu(false);
                                data.onSelectDescriptionLanguage?.(id, lang.code);
                              }}
                              className={`w-full text-left min-h-10 px-3 py-2 text-sm font-semibold rounded-lg transition-colors flex items-center justify-between cursor-pointer ${
                                isActive ? 'bg-sky-50 text-primary' : 'text-slate-700 hover:bg-slate-50'
                              }`}
                            >
                              <span>{lang.name}</span>
                              {isActive && <CheckIcon className="w-4 h-4 text-primary shrink-0" />}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* AI Explain Button (Grounded in extracted text only) */}
              {data.onAiExplainDescription && (
                <button
                  type="button"
                  disabled={isAiBusy}
                  onClick={(e) => {
                    e.stopPropagation();
                    setShowViewLangMenu(false);
                    setShowTranslateMenu(false);
                    data.onAiExplainDescription?.(id);
                  }}
                  title="Generate a brief AI explanation strictly grounded in the extracted document text"
                  className="px-2 py-1 rounded-lg text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer border bg-white text-primary border-slate-200 hover:border-primary hover:bg-sky-50 disabled:opacity-50"
                >
                  {data.isExplainingAi ? (
                    <ArrowPathIcon className="w-3.5 h-3.5 animate-spin shrink-0" />
                  ) : (
                    <SparklesIcon className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                  )}
                  <span>{data.isExplainingAi ? 'Explaining...' : 'AI Explain'}</span>
                </button>
              )}

              {/* Translate Button (Translates from Original description) */}
              {data.onTranslateDescription && Boolean((data.description || '').trim()) && (
                <div className="relative" ref={translateMenuRef}>
                  <button
                    type="button"
                    disabled={isAiBusy}
                    onClick={(e) => {
                      e.stopPropagation();
                      setShowViewLangMenu(false);
                      setShowTranslateMenu((prev) => !prev);
                    }}
                    title="Translate description from Original"
                    className="px-2 py-1 rounded-lg text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer border bg-white text-primary border-slate-200 hover:border-primary hover:bg-sky-50 disabled:opacity-50"
                  >
                    {data.isTranslatingDescription ? (
                      <ArrowPathIcon className="w-3.5 h-3.5 animate-spin shrink-0" />
                    ) : (
                      <LanguageIcon className="w-3.5 h-3.5 shrink-0" />
                    )}
                    <span>{data.isTranslatingDescription ? 'Translating...' : 'Translate'}</span>
                  </button>

                  {showTranslateMenu && (
                    <div
                      ref={translateMenuPanelRef}
                      className={`absolute ${translateMenuPos.horizontalClass} ${translateMenuPos.verticalClass} w-52 bg-white rounded-xl shadow-lg border border-slate-200 p-1.5 z-50 font-sans`}
                    >
                      <div className="px-2.5 py-1.5 border-b border-slate-100 mb-1">
                        <p className="text-xs font-semibold text-slate-500">Translate to</p>
                      </div>
                      <div className={`max-h-56 overflow-y-auto custom-scrollbar space-y-0.5 ${UI_TOKENS.dropdown.scrollFit}`}>
                        {SUPPORTED_LANGUAGES.map((lang) => {
                          const isSaved = savedLanguageCodes.includes(lang.code);
                          return (
                            <button
                              key={lang.code}
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setShowTranslateMenu(false);
                                data.onTranslateDescription?.(id, lang.code);
                              }}
                              className="w-full text-left min-h-10 px-3 py-2 text-sm font-semibold text-primary hover:bg-sky-50 rounded-lg transition-colors flex items-center justify-between gap-2 cursor-pointer"
                            >
                              <span className="truncate">{lang.name}</span>
                              {isSaved && (
                                <span className="px-2 py-0.5 rounded bg-sky-50 border border-sky-200 text-primary text-xs font-semibold shrink-0">
                                  Saved
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Action bar (Only in Edit Mode) */}
        {!isReadOnly && (
          <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center gap-1.5 text-xs shrink-0">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                data.onAddChild(id);
              }}
              className="inline-flex items-center gap-1 px-2 py-1 bg-slate-50 hover:bg-sky-50 text-slate-600 hover:text-sky-700 border border-slate-200 rounded-lg text-xs font-bold transition-all cursor-pointer"
            >
              <PlusIcon className="w-3 h-3" />
              <span>Sub</span>
            </button>

            {!data.isRoot && data.onAddSibling && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  data.onAddSibling?.(id);
                }}
                className="inline-flex items-center gap-1 px-2 py-1 bg-slate-50 hover:bg-slate-100 text-slate-600 border border-slate-200 rounded-lg text-xs font-medium transition-all cursor-pointer"
              >
                <span>+ Sibling</span>
              </button>
            )}
          </div>
        )}

        {/* Read-Only Mode Hint Footer */}
        {isReadOnly && (
          <div className="pt-1.5 border-t border-slate-100 flex items-center justify-between text-xs text-slate-400">
            <span className="flex items-center gap-1">
              <DocumentTextIcon className="w-3.5 h-3.5 text-sky-600" />
              <span>Click to view reference</span>
            </span>
            <span className="text-sky-600 font-bold hover:underline">
              Open PDF &rarr;
            </span>
          </div>
        )}
      </div>
    </div>
  );
};

export default memo(MindmapCustomNode);
