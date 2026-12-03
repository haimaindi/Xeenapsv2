export type MindmapNodeColor = 'sky' | 'emerald' | 'amber' | 'violet' | 'rose' | 'slate' | 'primary' | string;

export type MindmapEdgeType = 'smoothstep' | 'bezier' | 'straight';

export const normalizeMindmapEdgeType = (rawType?: string): MindmapEdgeType => {
  if (rawType === 'bezier' || rawType === 'straight' || rawType === 'smoothstep') {
    return rawType;
  }
  return 'smoothstep';
};

export interface EdgeTextLabel {
  id: string;
  text: string;
  x: number;
  y: number;
}

export interface MindmapHierarchyItem {
  id: string;
  label: string;
  description?: string;
  descriptionTranslations?: Record<string, string>;
  activeDescriptionLanguage?: string;
  category?: string;
  color?: MindmapNodeColor;
  customHex?: string;
  width?: number;
  height?: number;
  pageNumber?: number;
  sourceQuote?: string;
  children?: MindmapHierarchyItem[];
}

export interface MindmapCustomNodeData extends Record<string, unknown> {
  id: string;
  label: string;
  description?: string;
  descriptionTranslations?: Record<string, string>;
  activeDescriptionLanguage?: string;
  category?: string;
  color: MindmapNodeColor;
  customHex?: string;
  isRoot?: boolean;
  depth: number;
  width?: number;
  height?: number;
  pageNumber?: number;
  sourceQuote?: string;
  isExplainingAi?: boolean;
  isTranslatingDescription?: boolean;
  isReadOnly?: boolean;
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

export interface MindmapCitationMetadata {
  title?: string;
  authors?: string[];
  year?: string;
  fullDate?: string;
  publisher?: string;
  journal?: string;
  volume?: string;
  issue?: string;
  pages?: string;
  doi?: string;
  url?: string;
  bibHarvard?: string;
  category?: string;
  topic?: string;
}

export interface MindmapExportData {
  title: string;
  edgeType?: MindmapEdgeType;
  generatedAt: string;
  nodes: {
    id: string;
    label: string;
    description?: string;
    descriptionTranslations?: Record<string, string>;
    activeDescriptionLanguage?: string;
    category?: string;
    color: MindmapNodeColor;
    customHex?: string;
    position: { x: number; y: number };
    style?: { width?: number; height?: number };
    depth?: number;
    isRoot?: boolean;
    pageNumber?: number;
    sourceQuote?: string;
  }[];
  edges: {
    id: string;
    source: string;
    target: string;
    label?: string;
    labels?: EdgeTextLabel[];
    waypoints?: { id: string; x: number; y: number }[];
    sourceHandle?: string | null;
    targetHandle?: string | null;
    type?: string;
  }[];
}
