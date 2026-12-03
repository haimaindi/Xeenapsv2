import { Node, Edge } from '@xyflow/react';
import {
  MindmapHierarchyItem,
  MindmapCustomNodeData,
  MindmapNodeColor,
  MindmapEdgeType,
  MindmapExportData,
} from '@logic/types/mindmapTypes';

const PALETTE_CYCLE: MindmapNodeColor[] = ['sky', 'emerald', 'amber', 'violet', 'rose'];

export interface LayoutCallbacks {
  onEditLabel: (id: string, newLabel: string) => void;
  onEditCategory?: (id: string, newCategory: string) => void;
  onEditDescription?: (id: string, newDescription: string) => void;
  onEditPageNumber?: (id: string, newPageNumber: number) => void;
  onChangeColor: (id: string, newColor: MindmapNodeColor, customHex?: string) => void;
  onOpenColorModal?: (id: string, currentColor: string, label: string) => void;
  onAddChild: (parentId: string) => void;
  onAddSibling?: (nodeId: string) => void;
  onDeleteNode: (id: string) => void;
  onAiExplainDescription?: (id: string) => void;
  onTranslateDescription?: (id: string, targetLangCode: string) => void;
  onSelectDescriptionLanguage?: (id: string, langCode: string) => void;
  onSelectForPdf?: (nodeData: MindmapCustomNodeData) => void;
}

const estimateNodeBlockHeight = (item: MindmapHierarchyItem): number => {
  const labelLen = (item.label || '').length;
  const descLen = (item.description || '').length;
  const labelLines = Math.max(1, Math.ceil(labelLen / 28));
  const descLines = descLen > 0 ? Math.max(1, Math.ceil(descLen / 32)) : 1;
  // Base chrome (header + card padding + AI Explain/Translate bar + mode footer) + text lines
  const estimated = 164 + labelLines * 20 + descLines * 19;
  return Math.max(245, estimated);
};

export const computeSubtreeHeight = (item: MindmapHierarchyItem, verticalGap: number = 60): number => {
  const ownHeight = estimateNodeBlockHeight(item);
  if (!item.children || item.children.length === 0) {
    return ownHeight;
  }
  const childrenTotal = item.children.reduce(
    (sum, child, idx) => sum + computeSubtreeHeight(child, verticalGap) + (idx > 0 ? verticalGap : 0),
    0
  );
  return Math.max(ownHeight, childrenTotal);
};

export const transformHierarchyToGraph = (
  rootItem: MindmapHierarchyItem,
  callbacks: LayoutCallbacks
): { nodes: Node<MindmapCustomNodeData>[]; edges: Edge[] } => {
  const nodes: Node<MindmapCustomNodeData>[] = [];
  const edges: Edge[] = [];

  const HORIZONTAL_GAP = 420;
  const VERTICAL_GAP = 64;
  const SUBTREE_TOP_PADDING = 40;

  const positionNode = (
    item: MindmapHierarchyItem,
    depth: number,
    branchColor: MindmapNodeColor,
    slotTopY: number
  ): { x: number; y: number; subtreeHeight: number } => {
    const isRoot = depth === 0;
    const assignedColor: MindmapNodeColor = isRoot
      ? 'primary'
      : (item.color || branchColor);

    const x = depth * HORIZONTAL_GAP + 60;
    const ownHeight = estimateNodeBlockHeight(item);
    const totalHeight = computeSubtreeHeight(item, VERTICAL_GAP);

    let y = slotTopY;

    if (!item.children || item.children.length === 0) {
      y = slotTopY + (totalHeight - ownHeight) / 2;
    } else {
      const childrenBlockHeight = item.children.reduce(
        (sum, child, idx) => sum + computeSubtreeHeight(child, VERTICAL_GAP) + (idx > 0 ? VERTICAL_GAP : 0),
        0
      );
      let cursorY = slotTopY + Math.max(0, (totalHeight - childrenBlockHeight) / 2);
      const childCenters: number[] = [];

      item.children.forEach((child, idx) => {
        const childBranchColor = isRoot ? PALETTE_CYCLE[idx % PALETTE_CYCLE.length] : assignedColor;
        const childH = computeSubtreeHeight(child, VERTICAL_GAP);
        const childPos = positionNode(child, depth + 1, childBranchColor, cursorY);
        const childOwnH = estimateNodeBlockHeight(child);
        childCenters.push(childPos.y + childOwnH / 2);
        cursorY += childH + VERTICAL_GAP;

        edges.push({
          id: `e-${item.id}-${child.id}`,
          source: item.id,
          target: child.id,
          type: 'smoothstep',
          animated: depth === 0,
          style: {
            stroke: getEdgeStrokeColor(childBranchColor),
            strokeWidth: depth === 0 ? 3 : 2,
          },
        });
      });

      const minCenter = Math.min(...childCenters);
      const maxCenter = Math.max(...childCenters);
      y = (minCenter + maxCenter) / 2 - ownHeight / 2;
    }

    nodes.push({
      id: item.id,
      type: 'mindmapCustom',
      position: { x, y },
      data: {
        id: item.id,
        label: item.label || 'Topic',
        description: item.description,
        descriptionTranslations: item.descriptionTranslations,
        activeDescriptionLanguage: item.activeDescriptionLanguage,
        category: item.category || (isRoot ? 'Core Concept' : `Level ${depth}`),
        color: assignedColor,
        customHex: item.customHex,
        pageNumber: item.pageNumber,
        sourceQuote: item.sourceQuote,
        isRoot,
        depth,
        ...callbacks,
      },
    });

    return { x, y, subtreeHeight: totalHeight };
  };

  positionNode(rootItem, 0, 'sky', SUBTREE_TOP_PADDING);

  return { nodes, edges };
};

export const convertHierarchyToExportData = (
  rootItem: MindmapHierarchyItem,
  documentTitle: string,
  edgeType: MindmapEdgeType = 'smoothstep'
): MindmapExportData => {
  const noopCallbacks: LayoutCallbacks = {
    onEditLabel: () => {},
    onChangeColor: () => {},
    onAddChild: () => {},
    onDeleteNode: () => {},
  };

  const graph = transformHierarchyToGraph(rootItem, noopCallbacks);
  const stamp = Date.now();

  return {
    title: documentTitle || rootItem.label || 'Academic Document',
    edgeType,
    generatedAt: new Date().toISOString(),
    nodes: graph.nodes.map((n) => ({
      id: n.id,
      label: n.data.label || 'Node',
      description: n.data.description,
      descriptionTranslations: n.data.descriptionTranslations,
      activeDescriptionLanguage: n.data.activeDescriptionLanguage || 'original',
      category: n.data.category,
      color: n.data.color || 'sky',
      customHex: n.data.customHex,
      position: n.position,
      depth: n.data.depth,
      isRoot: n.data.isRoot,
      pageNumber: n.data.pageNumber,
      sourceQuote: n.data.sourceQuote,
    })),
    edges: graph.edges.map((e, index) => ({
      id: `edge_${stamp}_${index}_${Math.random().toString(36).substring(2, 6)}`,
      source: e.source,
      target: e.target,
      label: '',
      labels: [],
      waypoints: [],
      sourceHandle: 'right',
      targetHandle: 'left',
      type: 'mindmapInteractive',
    })),
  };
};

export const computeNonOverlappingChildPositions = (
  parentNode: Node<MindmapCustomNodeData> | undefined,
  existingNodes: Node<MindmapCustomNodeData>[],
  existingEdges: Edge[],
  count: number,
  estimatedChildHeight: number = 220
): { x: number; y: number }[] => {
  const parentX = parentNode ? parentNode.position.x : 100;
  const parentY = parentNode ? parentNode.position.y : 100;
  const targetX = parentX + 420;
  const slotStep = estimatedChildHeight + 48;

  // Find existing direct children of parent or nearby nodes in the target X column
  const directChildIds = new Set(
    existingEdges.filter((e) => e.source === parentNode?.id).map((e) => e.target)
  );
  const columnNodes = existingNodes.filter(
    (n) => directChildIds.has(n.id) || Math.abs(n.position.x - targetX) < 260
  );

  const isPositionClear = (candY: number, reservedYs: number[]): boolean => {
    for (const ry of reservedYs) {
      if (Math.abs(candY - ry) < slotStep) return false;
    }
    for (const colNode of columnNodes) {
      const colH = typeof colNode.measured?.height === 'number'
        ? colNode.measured.height
        : typeof colNode.style?.height === 'number'
          ? colNode.style.height
          : 200;
      const neededGap = Math.max(slotStep, colH + 44);
      if (Math.abs(candY - colNode.position.y) < neededGap) return false;
    }
    return true;
  };

  const results: { x: number; y: number }[] = [];
  const startBaseY = parentY - ((count - 1) * slotStep) / 2;

  for (let i = 0; i < count; i++) {
    let candY = startBaseY + i * slotStep;
    let attempts = 0;
    while (!isPositionClear(candY, results.map((r) => r.y)) && attempts < 50) {
      candY += slotStep;
      attempts++;
    }
    results.push({ x: targetX, y: candY });
  }

  return results;
};

const getEdgeStrokeColor = (color: MindmapNodeColor): string => {
  switch (color) {
    case 'sky':
      return '#0284c7';
    case 'emerald':
      return '#059669';
    case 'amber':
      return '#d97706';
    case 'violet':
      return '#7c3aed';
    case 'rose':
      return '#e11d48';
    case 'primary':
      return '#004a74';
    default:
      return '#64748b';
  }
};
