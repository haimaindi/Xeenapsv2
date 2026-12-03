import React, { memo, useState, useCallback, useMemo, useRef, useEffect } from 'react';
import { 
  EdgeProps, 
  getSmoothStepPath, 
  getBezierPath, 
  getStraightPath, 
  BaseEdge, 
  EdgeLabelRenderer, 
  useReactFlow 
} from '@xyflow/react';
import { 
  TrashIcon, 
  PlusIcon, 
  XMarkIcon, 
  ChatBubbleBottomCenterTextIcon, 
  CheckIcon,
  MapPinIcon,
  Bars2Icon
} from '@heroicons/react/24/outline';
import { EdgeTextLabel, MindmapEdgeType, normalizeMindmapEdgeType } from '@logic/types/mindmapTypes';

export interface WaypointPoint {
  id: string;
  x: number;
  y: number;
}

export interface MindmapInteractiveEdgeData extends Record<string, unknown> {
  edgeType?: MindmapEdgeType | 'step';
  label?: string; // legacy single label
  labels?: EdgeTextLabel[]; // modern multi-label support
  waypoints?: WaypointPoint[];
  segmentOffset?: number;
  onUpdateWaypoints?: (edgeId: string, waypoints: WaypointPoint[], segmentOffset?: number) => void;
  onUpdateLabels?: (edgeId: string, labels: EdgeTextLabel[]) => void;
  onUpdateLabel?: (edgeId: string, label: string) => void;
  onDeleteEdge?: (edgeId: string) => void;
  isReadOnly?: boolean;
}

interface SegmentItem {
  id: string;
  midX: number;
  midY: number;
  insertIndex: number;
}

const MIN_OVERLAP_DIST = 46; // Distance cushion to avoid visual collision

const EMPTY_EDGE_STYLE: React.CSSProperties = {};

export const MindmapInteractiveEdge: React.FC<EdgeProps> = ({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  style = EMPTY_EDGE_STYLE,
  markerEnd,
  selected,
  data,
}) => {
  const edgeData = data as unknown as MindmapInteractiveEdgeData;
  const isReadOnly = Boolean(edgeData?.isReadOnly);
  const { screenToFlowPosition } = useReactFlow();

  const waypoints = (edgeData?.waypoints || []) as WaypointPoint[];
  const currentType = normalizeMindmapEdgeType(edgeData?.edgeType);
  const legacyLabel = edgeData?.label || '';

  // Active menu popover for "+": null | { segId: string; x: number; y: number; insertIndex: number }
  const [activeMenu, setActiveMenu] = useState<{ segId: string; x: number; y: number; insertIndex: number } | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  // Editing state for label text: null | labelId
  const [editingLabelId, setEditingLabelId] = useState<string | null>(null);
  const [editingLabelValue, setEditingLabelValue] = useState<string>('');

  // Close menu when edge is deselected
  useEffect(() => {
    if (!selected) {
      setActiveMenu(null);
      setEditingLabelId(null);
    }
  }, [selected]);

  // Light Dismiss for active "+" popover menu (outside click & Escape)
  useEffect(() => {
    if (!activeMenu) return;
    const handleOutsideMouseDown = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setActiveMenu(null);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setActiveMenu(null);
      }
    };
    document.addEventListener('mousedown', handleOutsideMouseDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsideMouseDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [activeMenu]);

  // Compute multi-segment path and clean segment centers
  const { path: edgePath, segments, defaultMidX, defaultMidY } = useMemo(() => {
    // 1. If user has explicit waypoints
    if (waypoints.length > 0) {
      const pts = [{ x: sourceX, y: sourceY }, ...waypoints, { x: targetX, y: targetY }];
      let d = `M ${pts[0].x} ${pts[0].y}`;
      const segList: SegmentItem[] = [];

      for (let i = 1; i < pts.length; i++) {
        const prev = pts[i - 1];
        const curr = pts[i];
        if (currentType === 'straight') {
          d += ` L ${curr.x} ${curr.y}`;
        } else {
          const midX = (prev.x + curr.x) / 2;
          d += ` L ${midX} ${prev.y} L ${midX} ${curr.y} L ${curr.x} ${curr.y}`;
        }
        segList.push({
          id: `seg_${i}`,
          midX: (prev.x + curr.x) / 2,
          midY: (prev.y + curr.y) / 2,
          insertIndex: i - 1,
        });
      }

      const midIdx = Math.floor(pts.length / 2);
      return {
        path: d,
        segments: segList,
        defaultMidX: pts[midIdx].x,
        defaultMidY: pts[midIdx].y,
      };
    }

    // 2. Default SmoothStep (Guaranteed on true path center)
    if (currentType === 'smoothstep') {
      const [smoothPath, lx, ly] = getSmoothStepPath({
        sourceX,
        sourceY,
        sourcePosition,
        targetX,
        targetY,
        targetPosition,
        borderRadius: 16,
      });

      const segList: SegmentItem[] = [
        {
          id: 'seg_mid',
          midX: lx,
          midY: ly,
          insertIndex: 0,
        },
      ];

      return {
        path: smoothPath,
        segments: segList,
        defaultMidX: lx,
        defaultMidY: ly,
      };
    }

    // 3. Bezier
    if (currentType === 'bezier') {
      const [bezPath, lx, ly] = getBezierPath({
        sourceX,
        sourceY,
        sourcePosition,
        targetX,
        targetY,
        targetPosition,
      });
      return {
        path: bezPath,
        segments: [{ id: 'seg_bez', midX: lx, midY: ly, insertIndex: 0 }],
        defaultMidX: lx,
        defaultMidY: ly,
      };
    }

    // 4. Straight
    const [strPath, lx, ly] = getStraightPath({
      sourceX,
      sourceY,
      targetX,
      targetY,
    });
    return {
      path: strPath,
      segments: [{ id: 'seg_str', midX: lx, midY: ly, insertIndex: 0 }],
      defaultMidX: lx,
      defaultMidY: ly,
    };
  }, [sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, waypoints, currentType]);

  // Normalize all labels into array
  const allLabels = useMemo<EdgeTextLabel[]>(() => {
    if (edgeData?.labels && edgeData.labels.length > 0) {
      return edgeData.labels;
    }
    if (legacyLabel) {
      return [
        {
          id: `lbl_legacy_${id}`,
          text: legacyLabel,
          x: defaultMidX,
          y: defaultMidY,
        },
      ];
    }
    return [];
  }, [edgeData?.labels, legacyLabel, id, defaultMidX, defaultMidY]);

  // Helper to commit label array
  const commitLabels = useCallback((updated: EdgeTextLabel[]) => {
    edgeData?.onUpdateLabels?.(id, updated);
    if (updated.length > 0) {
      edgeData?.onUpdateLabel?.(id, updated[0].text);
    } else {
      edgeData?.onUpdateLabel?.(id, '');
    }
  }, [edgeData, id]);

  // Prevent collision: push coordinate if too close to an existing item
  const applyCollisionAvoidance = (targetCoord: { x: number; y: number }, excludeId?: string): { x: number; y: number } => {
    let { x, y } = targetCoord;
    const obstacles: { x: number; y: number }[] = [
      ...waypoints,
      ...allLabels.filter((l) => l.id !== excludeId),
      { x: targetX - 22, y: targetY - 22 }, // delete button pos
    ];

    for (const obs of obstacles) {
      const dist = Math.hypot(x - obs.x, y - obs.y);
      if (dist < MIN_OVERLAP_DIST) {
        // Push slightly downwards/rightwards
        x += (MIN_OVERLAP_DIST - dist) + 8;
        y += 12;
      }
    }
    return { x, y };
  };

  // Click on a segment's '+' button -> Open Action Menu
  const handleSegmentPlusClick = (seg: SegmentItem, e: React.MouseEvent) => {
    e.stopPropagation();
    if (activeMenu?.segId === seg.id) {
      setActiveMenu(null);
    } else {
      setActiveMenu({
        segId: seg.id,
        x: seg.midX,
        y: seg.midY,
        insertIndex: seg.insertIndex,
      });
    }
  };

  // Add Waypoint Corner from Menu
  const handleAddWaypointFromMenu = () => {
    if (!activeMenu) return;
    const cleanPos = applyCollisionAvoidance({ x: activeMenu.x, y: activeMenu.y });
    const newPoint: WaypointPoint = {
      id: `wp_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      x: cleanPos.x,
      y: cleanPos.y,
    };
    const nextWaypoints = [...waypoints];
    nextWaypoints.splice(activeMenu.insertIndex, 0, newPoint);
    edgeData?.onUpdateWaypoints?.(id, nextWaypoints);
    setActiveMenu(null);
  };

  // Add Text Label from Menu
  const handleAddTextFromMenu = () => {
    if (!activeMenu) return;
    const cleanPos = applyCollisionAvoidance({ x: activeMenu.x, y: activeMenu.y });
    const newLabelId = `lbl_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const newLabel: EdgeTextLabel = {
      id: newLabelId,
      text: 'Relation',
      x: cleanPos.x,
      y: cleanPos.y,
    };
    const updated = [...allLabels, newLabel];
    commitLabels(updated);
    setActiveMenu(null);
    // Open editor immediately
    setEditingLabelId(newLabelId);
    setEditingLabelValue('Relation');
  };

  // Dragging a Text Label along the line / canvas
  const handleLabelPointerDown = (lbl: EdgeTextLabel, e: React.PointerEvent) => {
    if (isReadOnly || !selected) return;
    e.stopPropagation();
    const target = e.currentTarget as HTMLElement;
    target.setPointerCapture(e.pointerId);

    const onPointerMove = (moveEvent: PointerEvent) => {
      moveEvent.stopPropagation();
      const flowPos = screenToFlowPosition({ x: moveEvent.clientX, y: moveEvent.clientY });
      const updated = allLabels.map((item) => (item.id === lbl.id ? { ...item, x: flowPos.x, y: flowPos.y } : item));
      commitLabels(updated);
    };

    const onPointerUp = (upEvent: PointerEvent) => {
      upEvent.stopPropagation();
      target.releasePointerCapture(e.pointerId);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
  };

  // Save edited text
  const handleSaveLabelText = (lblId: string) => {
    const trimmed = editingLabelValue.trim();
    if (!trimmed) {
      // Remove if emptied
      const remaining = allLabels.filter((l) => l.id !== lblId);
      commitLabels(remaining);
    } else {
      const updated = allLabels.map((l) => (l.id === lblId ? { ...l, text: trimmed } : l));
      commitLabels(updated);
    }
    setEditingLabelId(null);
  };

  // Remove a specific text label
  const handleRemoveTextLabel = (lblId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const remaining = allLabels.filter((l) => l.id !== lblId);
    commitLabels(remaining);
    if (editingLabelId === lblId) setEditingLabelId(null);
  };

  // Handle Dragging of a 2D Waypoint Corner
  const handleWaypointDrag = useCallback((waypointId: string, e: React.PointerEvent) => {
    e.stopPropagation();
    const target = e.currentTarget as HTMLElement;
    target.setPointerCapture(e.pointerId);

    const onPointerMove = (moveEvent: PointerEvent) => {
      moveEvent.stopPropagation();
      const flowPos = screenToFlowPosition({ x: moveEvent.clientX, y: moveEvent.clientY });
      const updated = waypoints.map((wp) => (wp.id === waypointId ? { ...wp, x: flowPos.x, y: flowPos.y } : wp));
      edgeData?.onUpdateWaypoints?.(id, updated);
    };

    const onPointerUp = (upEvent: PointerEvent) => {
      upEvent.stopPropagation();
      target.releasePointerCapture(e.pointerId);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
  }, [id, waypoints, edgeData, screenToFlowPosition]);

  // Remove a specific waypoint
  const handleRemoveWaypoint = (waypointId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const updated = waypoints.filter((wp) => wp.id !== waypointId);
    edgeData?.onUpdateWaypoints?.(id, updated);
  };

  const handleDeleteEdgeClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    edgeData?.onDeleteEdge?.(id);
  };

  return (
    <>
      {/* CSS for flowing animated dashed lines */}
      <style>{`
        @keyframes xeenapsFlowDash {
          from { stroke-dashoffset: 24; }
          to { stroke-dashoffset: 0; }
        }
        .animated-flowing-edge {
          stroke-dasharray: 6 6;
          animation: xeenapsFlowDash 1.2s linear infinite;
        }
      `}</style>

      {/* Invisible wide hit area for easy selection */}
      <path
        d={edgePath}
        fill="none"
        strokeOpacity={0}
        strokeWidth={36}
        className="cursor-pointer"
      />

      {/* Base Edge Path:
          - If NOT selected: Animated flowing dashed line
          - If SELECTED: Solid thick line with glowing highlight
      */}
      <BaseEdge
        path={edgePath}
        markerEnd={markerEnd}
        className={!selected ? 'animated-flowing-edge' : undefined}
        style={{
          ...style,
          strokeWidth: selected ? 4 : (style.strokeWidth || 2.5),
          stroke: selected ? '#0284c7' : (style.stroke || '#0284c7'),
          strokeDasharray: selected ? 'none' : '6 6',
          filter: selected ? 'drop-shadow(0 0 8px rgba(2, 132, 199, 0.6))' : undefined,
          transition: 'stroke 0.2s, stroke-width 0.2s, filter 0.2s',
        }}
      />

      {/* EdgeLabelRenderer: Dedicated +, Draggable Text Labels, Waypoints, Delete Icon */}
      <EdgeLabelRenderer>
        {/* 1. Dedicated Clean '+' Buttons on each segment (Selected in Edit Mode) */}
        {!isReadOnly && selected &&
          segments.map((seg) => {
            // Check if there is already a label or waypoint sitting on this exact midpoint
            const hasConflict =
              waypoints.some((wp) => Math.hypot(wp.x - seg.midX, wp.y - seg.midY) < 24) ||
              allLabels.some((lbl) => Math.hypot(lbl.x - seg.midX, lbl.y - seg.midY) < 24);

            if (hasConflict && segments.length > 1) return null;

            return (
              <div
                key={`btn_add_${seg.id}`}
                style={{
                  position: 'absolute',
                  transform: `translate(-50%, -50%) translate(${seg.midX}px,${seg.midY}px)`,
                  pointerEvents: 'all',
                }}
                className="nodrag nopan z-30"
              >
                <button
                  type="button"
                  onClick={(e) => handleSegmentPlusClick(seg, e)}
                  className={`w-5 h-5 rounded-full shadow-md border-2 border-white flex items-center justify-center cursor-pointer transition-all hover:scale-125 ${
                    activeMenu?.segId === seg.id
                      ? 'bg-amber-500 text-white rotate-45 ring-2 ring-amber-300'
                      : 'bg-sky-600 hover:bg-sky-500 text-white'
                  }`}
                  title="Click to choose: Add Waypoint or Add Text Label"
                >
                  <PlusIcon className="w-3.5 h-3.5 stroke-2" />
                </button>
              </div>
            );
          })}

        {/* 2. Menu Popover when '+' is clicked */}
        {!isReadOnly && selected && activeMenu && (
          <div
            ref={menuRef}
            onMouseDown={(e) => e.stopPropagation()}
            style={{
              position: 'absolute',
              transform: `translate(-50%, -100%) translate(${activeMenu.x}px,${activeMenu.y - 12}px)`,
              pointerEvents: 'all',
            }}
            className="nodrag nopan z-50 bg-slate-900 border border-slate-700 shadow-2xl rounded-2xl p-1.5 flex flex-col gap-1 text-white text-xs font-semibold animate-in fade-in zoom-in-95 duration-100 min-w-36"
          >
            <button
              type="button"
              onClick={handleAddWaypointFromMenu}
              className="w-full text-left px-2.5 py-1.5 rounded-xl hover:bg-slate-800 flex items-center gap-2 cursor-pointer transition-colors text-slate-200 hover:text-white"
            >
              <MapPinIcon className="w-3.5 h-3.5 text-sky-400" />
              <span>Waypoint</span>
            </button>
            <button
              type="button"
              onClick={handleAddTextFromMenu}
              className="w-full text-left px-2.5 py-1.5 rounded-xl hover:bg-slate-800 flex items-center gap-2 cursor-pointer transition-colors text-slate-200 hover:text-white border-t border-slate-800 pt-1"
            >
              <ChatBubbleBottomCenterTextIcon className="w-3.5 h-3.5 text-amber-400" />
              <span>Text Label</span>
            </button>
          </div>
        )}

        {/* 3. Draggable Waypoint Corner Knobs */}
        {!isReadOnly && selected &&
          waypoints.map((wp, index) => (
            <div
              key={wp.id}
              style={{
                position: 'absolute',
                transform: `translate(-50%, -50%) translate(${wp.x}px,${wp.y}px)`,
                pointerEvents: 'all',
              }}
              className="nodrag nopan group/wp flex items-center justify-center z-40"
            >
              {/* Central Draggable Corner Knob */}
              <div
                onPointerDown={(e) => handleWaypointDrag(wp.id, e)}
                className="w-4 h-4 rounded-full bg-white border-2 border-sky-600 shadow-md cursor-grab active:cursor-grabbing hover:scale-125 transition-transform flex items-center justify-center ring-2 ring-sky-300"
                title={`Drag waypoint #${index + 1}`}
              >
                <span className="w-1.5 h-1.5 rounded-full bg-sky-600" />
              </div>

              {/* Remove single waypoint button on hover */}
              <button
                type="button"
                onClick={(e) => handleRemoveWaypoint(wp.id, e)}
                className="absolute -top-3.5 -right-3.5 p-0.5 bg-rose-600 hover:bg-rose-700 text-white rounded-full shadow cursor-pointer opacity-0 group-hover/wp:opacity-100 transition-opacity"
                title="Remove this waypoint"
              >
                <XMarkIcon className="w-2.5 h-2.5" />
              </button>
            </div>
          ))}

        {/* 4. Multiple Draggable Text Labels (White Background, Black Text, Repositionable) */}
        {allLabels.map((lbl) => {
          const isThisEditing = editingLabelId === lbl.id;

          return (
            <div
              key={lbl.id}
              style={{
                position: 'absolute',
                transform: `translate(-50%, -50%) translate(${lbl.x}px,${lbl.y}px)`,
                pointerEvents: 'all',
              }}
              className="nodrag nopan z-30 group/lbl select-none"
            >
              {isThisEditing ? (
                <div className="flex items-center gap-1 bg-white p-1 rounded-xl shadow-2xl border-2 border-sky-500">
                  <input
                    autoFocus
                    type="text"
                    value={editingLabelValue}
                    placeholder="Enter relation..."
                    onChange={(e) => setEditingLabelValue(e.target.value)}
                    onBlur={() => handleSaveLabelText(lbl.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleSaveLabelText(lbl.id);
                      if (e.key === 'Escape') setEditingLabelId(null);
                    }}
                    className="px-2 py-0.5 text-xs font-bold text-slate-900 bg-transparent outline-none w-28"
                  />
                  <button
                    type="button"
                    onClick={() => handleSaveLabelText(lbl.id)}
                    className="p-1 bg-sky-600 hover:bg-sky-700 text-white rounded-lg cursor-pointer"
                  >
                    <CheckIcon className="w-3 h-3" />
                  </button>
                </div>
              ) : (
                <div
                  onPointerDown={(e) => handleLabelPointerDown(lbl, e)}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    if (!isReadOnly) {
                      setEditingLabelId(lbl.id);
                      setEditingLabelValue(lbl.text);
                    }
                  }}
                  className={`bg-white text-slate-900 px-3 py-1 rounded-xl border border-slate-300 font-bold text-xs shadow-md flex items-center gap-1.5 transition-all ${
                    !isReadOnly && selected
                      ? 'cursor-grab active:cursor-grabbing hover:border-sky-500 hover:ring-2 hover:ring-sky-200'
                      : ''
                  }`}
                  title={
                    !isReadOnly && selected
                      ? 'Drag label along the canvas, double-click to edit text'
                      : lbl.text
                  }
                >
                  {/* Subtle drag grip icon in edit mode */}
                  {!isReadOnly && selected && (
                    <Bars2Icon className="w-3 h-3 text-slate-400 group-hover/lbl:text-sky-600" />
                  )}
                  <span>{lbl.text}</span>

                  {/* Remove text button */}
                  {!isReadOnly && selected && (
                    <button
                      type="button"
                      onClick={(e) => handleRemoveTextLabel(lbl.id, e)}
                      className="ml-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                      title="Remove this text label"
                    >
                      <XMarkIcon className="w-3 h-3" />
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}

        {/* 5. Sleek Floating Delete Icon (Safely positioned near target handle, NEVER overlapping) */}
        {!isReadOnly && selected && edgeData?.onDeleteEdge && (
          <div
            style={{
              position: 'absolute',
              transform: `translate(-50%, -50%) translate(${targetX - 22}px,${targetY - 22}px)`,
              pointerEvents: 'all',
            }}
            className="nodrag nopan z-30 animate-in fade-in zoom-in-75 duration-100"
          >
            <button
              type="button"
              onClick={handleDeleteEdgeClick}
              className="p-1.5 rounded-full bg-rose-600 hover:bg-rose-700 text-white shadow-md border-2 border-white cursor-pointer transition-transform hover:scale-115 flex items-center justify-center"
              title="Delete Line (or press Delete)"
            >
              <TrashIcon className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </EdgeLabelRenderer>
    </>
  );
};

export default memo(MindmapInteractiveEdge);
