import React, { memo } from 'react';
import { Handle, Position, NodeProps } from '@xyflow/react';
import { XMarkIcon } from '@heroicons/react/24/outline';

export interface MindmapWaypointNodeData extends Record<string, unknown> {
  id: string;
  isReadOnly?: boolean;
  onDeleteNode?: (id: string) => void;
}

export const MindmapWaypointNode: React.FC<NodeProps> = ({ id, data: rawData, selected }) => {
  const data = rawData as unknown as MindmapWaypointNodeData;
  const isReadOnly = Boolean(data.isReadOnly);

  return (
    <div className="relative group flex items-center justify-center">
      {/* Magnetic Multi-directional Connection Handles */}
      <Handle
        type="target"
        position={Position.Top}
        id="top"
        className="w-2.5 h-2.5 bg-sky-500 border border-white rounded-full opacity-0 group-hover:opacity-100 transition-opacity"
      />
      <Handle
        type="source"
        position={Position.Bottom}
        id="bottom"
        className="w-2.5 h-2.5 bg-sky-500 border border-white rounded-full opacity-0 group-hover:opacity-100 transition-opacity"
      />
      <Handle
        type="target"
        position={Position.Left}
        id="left"
        className="w-2.5 h-2.5 bg-sky-500 border border-white rounded-full opacity-0 group-hover:opacity-100 transition-opacity"
      />
      <Handle
        type="source"
        position={Position.Right}
        id="right"
        className="w-2.5 h-2.5 bg-sky-500 border border-white rounded-full opacity-0 group-hover:opacity-100 transition-opacity"
      />

      {/* Central Draggable Pivot Dot */}
      <div
        className={`w-4 h-4 rounded-full bg-sky-600 border-2 border-white shadow-md flex items-center justify-center transition-all ${
          selected ? 'ring-4 ring-sky-300 scale-125' : 'hover:scale-125 hover:bg-sky-500'
        } ${isReadOnly ? 'cursor-default' : 'cursor-move'}`}
        title="Connector Waypoint - Drag to adjust line routing"
      >
        <span className="w-1.5 h-1.5 rounded-full bg-white" />
      </div>

      {/* Quick Delete Button on Hover / Selection (Edit Mode) */}
      {!isReadOnly && selected && data.onDeleteNode && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            data.onDeleteNode?.(id);
          }}
          className="absolute -top-5 -right-5 p-0.5 bg-rose-600 hover:bg-rose-700 text-white rounded-full shadow-md cursor-pointer transition-transform hover:scale-110"
          title="Remove Waypoint"
        >
          <XMarkIcon className="w-3 h-3" />
        </button>
      )}
    </div>
  );
};

export default memo(MindmapWaypointNode);
