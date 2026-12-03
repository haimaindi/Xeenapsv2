import React, { useState, useCallback, useMemo, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  applyNodeChanges,
  applyEdgeChanges,
  addEdge,
  reconnectEdge,
  Node,
  Edge,
  Connection,
  NodeChange,
  EdgeChange,
  BackgroundVariant,
  ConnectionMode,
} from '@xyflow/react';
import MindmapCustomNode from './MindmapCustomNode';
import MindmapWaypointNode from './MindmapWaypointNode';
import MindmapInteractiveEdge, { WaypointPoint } from './MindmapInteractiveEdge';
import MindmapToolbar from './MindmapToolbar';
import MindmapColorPickerModal from './MindmapColorPickerModal';
import MindmapPdfReferenceModal from './MindmapPdfReferenceModal';
import ExplanationLanguageModal from '@modules/library/components/ExplanationLanguageModal';
import {
  MindmapCustomNodeData,
  MindmapHierarchyItem,
  MindmapNodeColor,
  MindmapEdgeType,
  MindmapExportData,
  MindmapCitationMetadata,
  EdgeTextLabel,
  normalizeMindmapEdgeType,
} from '@logic/types/mindmapTypes';
import {
  transformHierarchyToGraph,
  computeNonOverlappingChildPositions,
  LayoutCallbacks,
} from '@logic/utils/mindmapLayoutUtils';
import {
  generateFallbackMindmap,
  explainMindmapNodeFromText,
  translateMindmapNodeDescription,
} from '@logic/services/mindmapAiService';
import { exportMindmapToPptx } from '@logic/services/mindmapPptxService';
import { exportMindmapImage } from '@logic/services/mindmapImageExportService';
import { showXeenapsToast } from '@logic/utils/toastUtils';
import { formatUserSafeAiError } from '@logic/utils/aiErrorUtils';
import Swal from 'sweetalert2';
import { XEENAPS_SWAL_CONFIG } from '@logic/utils/swalUtils';

interface MindmapCanvasProps {
  initialHierarchy?: MindmapHierarchyItem | null;
  initialSavedData?: MindmapExportData | null;
  documentTitle?: string;
  extractedText?: string;
  citationMeta?: MindmapCitationMetadata;
  isGenerating?: boolean;
  isPdfAvailable?: boolean;
  onPersistMindmap?: (data: MindmapExportData) => Promise<boolean>;
  onDirtyChange?: (isDirty: boolean) => void;
  onRegisterSaveHandler?: (saveFn: (() => Promise<boolean>) | null) => void;
  onOpenPdfReader?: (node: MindmapCustomNodeData) => void;
}

const nodeTypes = {
  mindmapCustom: MindmapCustomNode,
  mindmapWaypoint: MindmapWaypointNode,
};

const edgeTypes = {
  mindmapInteractive: MindmapInteractiveEdge,
};

const DEFAULT_MINDMAP_VIEWPORT = { x: 0, y: 0, zoom: 0.85 };
const getMinimapNodeColor = (node: Node) => (node.data as any)?.customHex || '#004A74';

interface HistorySnapshot {
  nodes: Node<MindmapCustomNodeData>[];
  edges: Edge[];
}

interface SavedBaselineSnapshot {
  nodes: Node<MindmapCustomNodeData>[];
  edges: Edge[];
  edgeType: MindmapEdgeType;
}

function cloneGraphSnapshot(
  sourceNodes: Node<MindmapCustomNodeData>[],
  sourceEdges: Edge[]
): { nodes: Node<MindmapCustomNodeData>[]; edges: Edge[] } {
  return {
    nodes: sourceNodes.map((n) => ({
      ...n,
      position: { ...n.position },
      style: n.style ? { ...n.style } : undefined,
      data: {
        ...n.data,
        descriptionTranslations: n.data.descriptionTranslations
          ? { ...n.data.descriptionTranslations }
          : undefined,
      },
    })),
    edges: sourceEdges.map((e) => ({
      ...e,
      style: e.style ? { ...e.style } : undefined,
      data: e.data
        ? {
            ...e.data,
            labels: Array.isArray((e.data as any).labels)
              ? (e.data as any).labels.map((l: EdgeTextLabel) => ({ ...l }))
              : [],
            waypoints: Array.isArray((e.data as any).waypoints)
              ? (e.data as any).waypoints.map((w: WaypointPoint) => ({ ...w }))
              : [],
          }
        : undefined,
    })),
  };
}

export const MindmapCanvas: React.FC<MindmapCanvasProps> = ({
  initialHierarchy,
  initialSavedData,
  documentTitle = 'Academic Document',
  extractedText = '',
  citationMeta,
  isPdfAvailable = true,
  onPersistMindmap,
  onDirtyChange,
  onRegisterSaveHandler,
  onOpenPdfReader,
}) => {
  const [isFullscreen, setIsFullscreen] = useState(false);
  // Default mode MUST be Read so user must explicitly switch to Edit before modifying
  const [isReadOnly, setIsReadOnly] = useState(true);
  const [isDirty, setIsDirty] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isExportingPptx, setIsExportingPptx] = useState(false);
  const [isExportingImage, setIsExportingImage] = useState(false);

  // Edge Routing Style: Smooth Step, Curved, Straight (never Stepped)
  const [edgeType, setEdgeType] = useState<MindmapEdgeType>('smoothstep');

  // Centralized Color Picker Modal State
  const [activeColorNode, setActiveColorNode] = useState<{ id: string; color: string; label: string } | null>(null);

  // PDF Reference modal state
  const [pdfReferenceNode, setPdfReferenceNode] = useState<MindmapCustomNodeData | null>(null);

  // AI Explain Language Modal State (Matches Explanation Tab UX)
  const [explainModalNodeId, setExplainModalNodeId] = useState<string | null>(null);
  const [explainLanguage, setExplainLanguage] = useState<string>('en');

  const canvasWrapperRef = useRef<HTMLDivElement>(null);
  const explainAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      if (explainAbortRef.current) explainAbortRef.current.abort();
    };
  }, []);

  const [hierarchyState, setHierarchyState] = useState<MindmapHierarchyItem>(() => {
    return initialHierarchy || generateFallbackMindmap(documentTitle);
  });

  const [nodes, setNodes] = useState<Node<MindmapCustomNodeData>[]>([]);
  const [edges, setEdges] = useState<Edge[]>([]);

  // Undo/Redo UI flags
  const [canUndoState, setCanUndoState] = useState(false);
  const [canRedoState, setCanRedoState] = useState(false);

  // History Stack & Saved Baseline Refs
  const historyRef = useRef<HistorySnapshot[]>([]);
  const historyIndexRef = useRef<number>(-1);
  const isUndoRedoAction = useRef<boolean>(false);
  const lastSavedSnapshotRef = useRef<SavedBaselineSnapshot | null>(null);
  const lastPersistedGeneratedAtRef = useRef<string | null>(null);
  const hasHydratedRef = useRef<boolean>(false);

  // Mutable live refs for async/event callbacks
  const nodesRef = useRef<Node<MindmapCustomNodeData>[]>([]);
  nodesRef.current = nodes;

  const edgesRef = useRef<Edge[]>([]);
  edgesRef.current = edges;

  const edgeTypeRef = useRef<MindmapEdgeType>(edgeType);
  edgeTypeRef.current = edgeType;

  const isReadOnlyRef = useRef<boolean>(isReadOnly);
  isReadOnlyRef.current = isReadOnly;

  const isDirtyRef = useRef<boolean>(isDirty);
  isDirtyRef.current = isDirty;

  const onDirtyChangeRef = useRef(onDirtyChange);
  onDirtyChangeRef.current = onDirtyChange;

  const onRegisterSaveHandlerRef = useRef(onRegisterSaveHandler);
  onRegisterSaveHandlerRef.current = onRegisterSaveHandler;

  const onPersistMindmapRef = useRef(onPersistMindmap);
  onPersistMindmapRef.current = onPersistMindmap;

  // Global Unsaved Guard Sync (Sidebar + Parent LibraryDetailView)
  useEffect(() => {
    (window as any).xeenapsIsDirty = isDirty;
    onDirtyChangeRef.current?.(isDirty);
  }, [isDirty]);

  useEffect(() => {
    return () => {
      (window as any).xeenapsIsDirty = false;
    };
  }, []);

  // Helper to sync undo/redo state to UI
  const syncUndoRedoState = useCallback(() => {
    setCanUndoState(historyIndexRef.current > 0);
    setCanRedoState(historyIndexRef.current < historyRef.current.length - 1);
  }, []);

  // Push to history helper
  const pushHistory = useCallback(
    (currentNodes: Node<MindmapCustomNodeData>[], currentEdges: Edge[]) => {
      if (isUndoRedoAction.current) {
        isUndoRedoAction.current = false;
        return;
      }
      const snapshot = cloneGraphSnapshot(currentNodes, currentEdges);
      const nextHistory = historyRef.current.slice(0, historyIndexRef.current + 1);
      nextHistory.push(snapshot);
      if (nextHistory.length > 25) nextHistory.shift();

      historyRef.current = nextHistory;
      historyIndexRef.current = nextHistory.length - 1;
      syncUndoRedoState();
    },
    [syncUndoRedoState]
  );

  // Build standardized export/save payload
  const buildPayloadFromGraph = useCallback(
    (
      sourceNodes: Node<MindmapCustomNodeData>[],
      sourceEdges: Edge[],
      activeEdgeType: MindmapEdgeType
    ): MindmapExportData => {
      return {
        title: documentTitle,
        edgeType: activeEdgeType,
        generatedAt: new Date().toISOString(),
        nodes: sourceNodes.map((n) => ({
          id: n.id,
          label: n.data.label || 'Node',
          description: n.data.description,
          descriptionTranslations: n.data.descriptionTranslations,
          activeDescriptionLanguage: n.data.activeDescriptionLanguage,
          category: n.data.category,
          color: n.data.color || 'sky',
          customHex: n.data.customHex,
          position: n.position,
          depth: n.data.depth,
          isRoot: n.data.isRoot,
          pageNumber: n.data.pageNumber,
          sourceQuote: n.data.sourceQuote,
          style: {
            width: typeof n.style?.width === 'number' ? n.style.width : undefined,
            height: typeof n.style?.height === 'number' ? n.style.height : undefined,
          },
        })),
        edges: sourceEdges.map((e) => ({
          id: e.id,
          source: e.source,
          target: e.target,
          label: (e.data as any)?.label,
          labels: (e.data as any)?.labels,
          waypoints: (e.data as any)?.waypoints,
          sourceHandle: e.sourceHandle,
          targetHandle: e.targetHandle,
          type: e.type,
        })),
      };
    },
    [documentTitle]
  );

  // Persist explicit graph snapshot (used by Save button & Read-mode AI actions)
  const persistPayload = useCallback(
    async (
      sourceNodes: Node<MindmapCustomNodeData>[],
      sourceEdges: Edge[],
      activeEdgeType: MindmapEdgeType,
      options?: { silentSuccess?: boolean; successMessage?: string }
    ): Promise<boolean> => {
      setIsSaving(true);
      const payload = buildPayloadFromGraph(sourceNodes, sourceEdges, activeEdgeType);
      lastPersistedGeneratedAtRef.current = payload.generatedAt;

      try {
        let savedOk = true;
        if (onPersistMindmapRef.current) {
          savedOk = await onPersistMindmapRef.current(payload);
        } else {
          localStorage.setItem(
            `xeenaps_mindmap_${documentTitle.replace(/\s+/g, '_')}`,
            JSON.stringify(payload)
          );
        }

        if (!savedOk) {
          lastPersistedGeneratedAtRef.current = null;
          showXeenapsToast('error', 'Failed to save mind map changes.');
          return false;
        }

        const cleanBaseline = cloneGraphSnapshot(sourceNodes, sourceEdges);
        lastSavedSnapshotRef.current = {
          nodes: cleanBaseline.nodes,
          edges: cleanBaseline.edges,
          edgeType: activeEdgeType,
        };
        setIsDirty(false);
        if (!options?.silentSuccess) {
          showXeenapsToast('success', options?.successMessage || 'All mind map changes saved!');
        }
        return true;
      } catch (err) {
        console.error(err);
        lastPersistedGeneratedAtRef.current = null;
        showXeenapsToast('error', 'Failed to save changes.');
        return false;
      } finally {
        setIsSaving(false);
      }
    },
    [buildPayloadFromGraph, documentTitle]
  );

  // Single-Save Action
  const handleSaveMindmap = useCallback(async (): Promise<boolean> => {
    if (isSaving) return false;
    if (!isDirtyRef.current) return true;
    return await persistPayload(nodesRef.current, edgesRef.current, edgeTypeRef.current);
  }, [isSaving, persistPayload]);

  const handleSaveMindmapRef = useRef(handleSaveMindmap);
  handleSaveMindmapRef.current = handleSaveMindmap;

  useEffect(() => {
    const registerFn = onRegisterSaveHandlerRef.current;
    registerFn?.(() => handleSaveMindmapRef.current());
    return () => {
      onRegisterSaveHandlerRef.current?.(null);
    };
  }, []);

  // Undo / Redo Handlers
  const handleUndo = useCallback(() => {
    if (historyIndexRef.current > 0) {
      isUndoRedoAction.current = true;
      historyIndexRef.current -= 1;
      const targetSnapshot = historyRef.current[historyIndexRef.current];
      if (targetSnapshot) {
        setNodes(targetSnapshot.nodes);
        setEdges(targetSnapshot.edges);
        setIsDirty(true);
        syncUndoRedoState();
      }
    }
  }, [syncUndoRedoState]);

  const handleRedo = useCallback(() => {
    if (historyIndexRef.current < historyRef.current.length - 1) {
      isUndoRedoAction.current = true;
      historyIndexRef.current += 1;
      const targetSnapshot = historyRef.current[historyIndexRef.current];
      if (targetSnapshot) {
        setNodes(targetSnapshot.nodes);
        setEdges(targetSnapshot.edges);
        setIsDirty(true);
        syncUndoRedoState();
      }
    }
  }, [syncUndoRedoState]);

  // Edge handlers
  const handleDeleteEdge = useCallback(
    (edgeId: string) => {
      setEdges((eds) => {
        const nextEdges = eds.filter((e) => e.id !== edgeId);
        pushHistory(nodesRef.current, nextEdges);
        return nextEdges;
      });
      setIsDirty(true);
    },
    [pushHistory]
  );

  const handleUpdateWaypoints = useCallback(
    (edgeId: string, waypoints: WaypointPoint[]) => {
      setEdges((eds) => {
        const updated = eds.map((e) => (e.id === edgeId ? { ...e, data: { ...e.data, waypoints } } : e));
        pushHistory(nodesRef.current, updated);
        return updated;
      });
      setIsDirty(true);
    },
    [pushHistory]
  );

  const handleUpdateEdgeLabel = useCallback(
    (edgeId: string, label: string) => {
      setEdges((eds) => {
        const updated = eds.map((e) => (e.id === edgeId ? { ...e, data: { ...e.data, label } } : e));
        pushHistory(nodesRef.current, updated);
        return updated;
      });
      setIsDirty(true);
    },
    [pushHistory]
  );

  const handleUpdateEdgeLabels = useCallback(
    (edgeId: string, labels: EdgeTextLabel[]) => {
      setEdges((eds) => {
        const updated = eds.map((e) =>
          e.id === edgeId
            ? {
                ...e,
                data: {
                  ...e.data,
                  labels,
                  label: labels.length > 0 ? labels[0].text : '',
                },
              }
            : e
        );
        pushHistory(nodesRef.current, updated);
        return updated;
      });
      setIsDirty(true);
    },
    [pushHistory]
  );

  const handleChangeEdgeType = useCallback(
    (newEdgeType: MindmapEdgeType) => {
      const normalized = normalizeMindmapEdgeType(newEdgeType);
      setEdgeType(normalized);
      setEdges((eds) => {
        const updated = eds.map((e) => ({
          ...e,
          data: {
            ...e.data,
            edgeType: normalized,
          },
        }));
        pushHistory(nodesRef.current, updated);
        return updated;
      });
      setIsDirty(true);
    },
    [pushHistory]
  );

  const handleOpenColorModal = useCallback((id: string, currentColor: string, label: string) => {
    setActiveColorNode({ id, color: currentColor, label });
  }, []);

  // Node editing handlers
  const handleEditLabel = useCallback(
    (id: string, newLabel: string) => {
      setNodes((nds) => {
        const updated = nds.map((node) =>
          node.id === id ? { ...node, data: { ...node.data, label: newLabel } } : node
        );
        pushHistory(updated, edgesRef.current);
        return updated;
      });
      setIsDirty(true);
    },
    [pushHistory]
  );

  const handleEditCategory = useCallback(
    (id: string, newCategory: string) => {
      setNodes((nds) => {
        const updated = nds.map((node) =>
          node.id === id ? { ...node, data: { ...node.data, category: newCategory } } : node
        );
        pushHistory(updated, edgesRef.current);
        return updated;
      });
      setIsDirty(true);
    },
    [pushHistory]
  );

  const handleEditDescription = useCallback(
    (id: string, newDescription: string) => {
      setNodes((nds) => {
        const updated = nds.map((node) =>
          node.id === id
            ? {
                ...node,
                data: {
                  ...node.data,
                  description: newDescription,
                  descriptionTranslations: undefined,
                  activeDescriptionLanguage: 'original',
                },
              }
            : node
        );
        pushHistory(updated, edgesRef.current);
        return updated;
      });
      setIsDirty(true);
    },
    [pushHistory]
  );

  const handleEditPageNumber = useCallback(
    (id: string, newPageNumber: number) => {
      setNodes((nds) => {
        const updated = nds.map((node) =>
          node.id === id ? { ...node, data: { ...node.data, pageNumber: newPageNumber } } : node
        );
        pushHistory(updated, edgesRef.current);
        return updated;
      });
      setIsDirty(true);
    },
    [pushHistory]
  );

  const handleChangeColor = useCallback(
    (id: string, newColor: MindmapNodeColor, customHex?: string) => {
      const targetHex = customHex || (newColor.startsWith('#') ? newColor : '#0284c7');
      setNodes((nds) => {
        const updated = nds.map((node) =>
          node.id === id
            ? {
                ...node,
                data: {
                  ...node.data,
                  color: newColor,
                  customHex: targetHex,
                },
              }
            : node
        );

        setEdges((eds) => {
          const updatedEdges = eds.map((e) =>
            e.source === id ? { ...e, style: { ...e.style, stroke: targetHex } } : e
          );
          pushHistory(updated, updatedEdges);
          return updatedEdges;
        });

        return updated;
      });
      setIsDirty(true);
    },
    [pushHistory]
  );

  const handleDeleteNode = useCallback(
    (id: string) => {
      const nextNodes = nodesRef.current.filter((n) => n.id !== id);
      const nextEdges = edgesRef.current.filter((e) => e.source !== id && e.target !== id);
      setNodes(nextNodes);
      setEdges(nextEdges);
      pushHistory(nextNodes, nextEdges);
      setIsDirty(true);
    },
    [pushHistory]
  );

  const handleSelectForPdf = useCallback((nodeData: MindmapCustomNodeData) => {
    setPdfReferenceNode(nodeData);
  }, []);

  // Card AI Explain Modal Trigger & Execution
  const handleAiExplainDescription = useCallback(
    (nodeId: string) => {
      if (!(extractedText || '').trim()) {
        showXeenapsToast(
          'warning',
          'Extracted document text is not available yet. Complete document extraction first to avoid ungrounded AI responses.'
        );
        return;
      }
      setExplainModalNodeId(nodeId);
    },
    [extractedText]
  );

  const handleConfirmAiExplain = useCallback(async () => {
    if (!explainModalNodeId) return;
    const targetNodeId = explainModalNodeId;
    const targetLang = explainLanguage;
    setExplainModalNodeId(null);

    const targetNode = nodesRef.current.find((n) => n.id === targetNodeId);
    if (!targetNode) return;

    if (explainAbortRef.current) {
      explainAbortRef.current.abort();
    }
    const controller = new AbortController();
    explainAbortRef.current = controller;
    const timeoutId = setTimeout(() => {
      controller.abort('TIMEOUT');
    }, 90000);

    setNodes((nds) =>
      nds.map((n) => (n.id === targetNodeId ? { ...n, data: { ...n.data, isExplainingAi: true } } : n))
    );

    try {
      const result = await explainMindmapNodeFromText({
        nodeLabel: targetNode.data.label,
        nodeCategory: targetNode.data.category,
        currentDescription: targetNode.data.description,
        documentTitle,
        extractedText: extractedText || '',
        targetLanguageCode: targetLang,
        signal: controller.signal,
      });

      const updatedNodes = nodesRef.current.map((n) => {
        if (n.id !== targetNodeId) return n;
        return {
          ...n,
          data: {
            ...n.data,
            description: result.explanation,
            descriptionTranslations: undefined,
            activeDescriptionLanguage: 'original',
            pageNumber: result.pageNumber ?? n.data.pageNumber,
            sourceQuote: result.sourceQuote ?? n.data.sourceQuote,
            isExplainingAi: false,
          },
        };
      });

      setNodes(updatedNodes);

      if (isReadOnlyRef.current && onPersistMindmap) {
        await persistPayload(updatedNodes, edgesRef.current, edgeTypeRef.current, {
          successMessage: 'AI explanation generated and saved!',
        });
      } else {
        pushHistory(updatedNodes, edgesRef.current);
        setIsDirty(true);
        showXeenapsToast('success', 'Brief AI explanation generated from document text!');
      }
    } catch (err: any) {
      if ((err?.name === 'AbortError' || controller.signal.aborted) && controller.signal.reason !== 'TIMEOUT') {
        return;
      }
      console.error('[MindmapCanvas] AI Explain failed:', err);
      setNodes((nds) =>
        nds.map((n) => (n.id === targetNodeId ? { ...n, data: { ...n.data, isExplainingAi: false } } : n))
      );
      showXeenapsToast('error', formatUserSafeAiError(err, 'Failed to generate AI explanation.'));
    } finally {
      clearTimeout(timeoutId);
      if (explainAbortRef.current === controller) {
        explainAbortRef.current = null;
      }
    }
  }, [explainModalNodeId, explainLanguage, documentTitle, extractedText, onPersistMindmap, persistPayload, pushHistory]);

  // Card Translate Handler (Translates strictly from Original description & caches per language)
  const handleTranslateDescription = useCallback(
    async (nodeId: string, targetLangCode: string) => {
      const targetNode = nodesRef.current.find((n) => n.id === nodeId);
      if (!targetNode) return;

      const originalDescription = (targetNode.data.description || '').trim();
      if (!originalDescription) {
        showXeenapsToast('warning', 'Please add or generate a card description first before translating.');
        return;
      }

      setNodes((nds) =>
        nds.map((n) => (n.id === nodeId ? { ...n, data: { ...n.data, isTranslatingDescription: true } } : n))
      );

      try {
        const translatedText = await translateMindmapNodeDescription(
          originalDescription,
          targetLangCode
        );

        const updatedNodes = nodesRef.current.map((n) => {
          if (n.id !== nodeId) return n;
          return {
            ...n,
            data: {
              ...n.data,
              descriptionTranslations: {
                ...(n.data.descriptionTranslations || {}),
                [targetLangCode]: translatedText,
              },
              activeDescriptionLanguage: targetLangCode,
              isTranslatingDescription: false,
            },
          };
        });

        setNodes(updatedNodes);

        if (isReadOnlyRef.current && onPersistMindmap) {
          await persistPayload(updatedNodes, edgesRef.current, edgeTypeRef.current, {
            successMessage: 'Card description translated and saved!',
          });
        } else {
          pushHistory(updatedNodes, edgesRef.current);
          setIsDirty(true);
          showXeenapsToast('success', 'Card description translated!');
        }
      } catch (err: any) {
        console.error('[MindmapCanvas] Translate failed:', err);
        setNodes((nds) =>
          nds.map((n) => (n.id === nodeId ? { ...n, data: { ...n.data, isTranslatingDescription: false } } : n))
        );
        showXeenapsToast('error', formatUserSafeAiError(err, 'Failed to translate description.'));
      }
    },
    [onPersistMindmap, persistPayload, pushHistory]
  );

  // Switch Displayed Language on Card
  const handleSelectDescriptionLanguage = useCallback(
    (nodeId: string, langCode: string) => {
      const updatedNodes = nodesRef.current.map((n) =>
        n.id === nodeId
          ? {
              ...n,
              data: {
                ...n.data,
                activeDescriptionLanguage: langCode,
              },
            }
          : n
      );
      setNodes(updatedNodes);
      if (isReadOnlyRef.current && onPersistMindmap) {
        void persistPayload(updatedNodes, edgesRef.current, edgeTypeRef.current, {
          silentSuccess: true,
        });
      } else if (!isReadOnlyRef.current) {
        setIsDirty(true);
      }
    },
    [onPersistMindmap, persistPayload]
  );

  // Forward-declared ref for mutually recursive child/sibling/expand handlers
  const callbacksRef = useRef<LayoutCallbacks>({} as LayoutCallbacks);

  const handleAddChild = useCallback(
    (parentId: string) => {
      const newId = `node_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
      const currentNodes = nodesRef.current;
      const parentNode = currentNodes.find((n) => n.id === parentId);
      const parentColor = parentNode?.data.color || 'sky';
      const parentHex = parentNode?.data.customHex;
      const depth = (parentNode?.data.depth || 0) + 1;

      const positions = parentNode
        ? computeNonOverlappingChildPositions(parentNode, currentNodes, edgesRef.current, 1, 220)
        : [{ x: 100, y: 100 }];

      const newNode: Node<MindmapCustomNodeData> = {
        id: newId,
        type: 'mindmapCustom',
        position: positions[0],
        data: {
          id: newId,
          label: 'New Sub-topic',
          category: `Level ${depth}`,
          color: parentColor,
          customHex: parentHex,
          depth,
          isRoot: false,
          isReadOnly: isReadOnlyRef.current,
          pageNumber: parentNode?.data.pageNumber || depth + 1,
          ...callbacksRef.current,
        },
      };

      const edgeId = `edge_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
      const nextNodes = [...currentNodes, newNode];
      const nextEdges = [
        ...edgesRef.current,
        {
          id: edgeId,
          source: parentId,
          target: newId,
          sourceHandle: 'right',
          targetHandle: 'left',
          type: 'mindmapInteractive',
          style: { stroke: parentHex || '#0284c7', strokeWidth: 2 },
          data: {
            edgeType: edgeTypeRef.current,
            label: '',
            labels: [],
            waypoints: [],
            onUpdateWaypoints: handleUpdateWaypoints,
            onUpdateLabel: handleUpdateEdgeLabel,
            onUpdateLabels: handleUpdateEdgeLabels,
            onDeleteEdge: handleDeleteEdge,
            isReadOnly: isReadOnlyRef.current,
          },
        },
      ];

      setNodes(nextNodes);
      setEdges(nextEdges);
      pushHistory(nextNodes, nextEdges);
      setIsDirty(true);
    },
    [pushHistory, handleUpdateWaypoints, handleUpdateEdgeLabel, handleUpdateEdgeLabels, handleDeleteEdge]
  );

  const handleAddSibling = useCallback(
    (nodeId: string) => {
      const currentNodes = nodesRef.current;
      const currentEdges = edgesRef.current;
      const targetNode = currentNodes.find((n) => n.id === nodeId);
      const parentEdge = currentEdges.find((e) => e.target === nodeId);
      const parentId = parentEdge ? parentEdge.source : null;

      if (parentId) {
        handleAddChild(parentId);
      } else {
        const newId = `sibling_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
        const x = targetNode ? targetNode.position.x : 200;
        const maxY = currentNodes.reduce((m, n) => Math.max(m, n.position.y), 100);
        const y = maxY + 240;
        const newNode: Node<MindmapCustomNodeData> = {
          id: newId,
          type: 'mindmapCustom',
          position: { x, y },
          data: {
            id: newId,
            label: 'New Branch',
            category: 'Sibling Topic',
            color: 'emerald',
            customHex: '#059669',
            depth: targetNode?.data.depth || 1,
            isRoot: false,
            isReadOnly: isReadOnlyRef.current,
            pageNumber: targetNode?.data.pageNumber || 2,
            ...callbacksRef.current,
          },
        };
        const nextNodes = [...currentNodes, newNode];
        setNodes(nextNodes);
        pushHistory(nextNodes, currentEdges);
        setIsDirty(true);
      }
    },
    [handleAddChild, pushHistory]
  );

  const callbacks: LayoutCallbacks = useMemo(
    () => ({
      onEditLabel: handleEditLabel,
      onEditCategory: handleEditCategory,
      onEditDescription: handleEditDescription,
      onEditPageNumber: handleEditPageNumber,
      onChangeColor: handleChangeColor,
      onOpenColorModal: handleOpenColorModal,
      onAddChild: handleAddChild,
      onAddSibling: handleAddSibling,
      onDeleteNode: handleDeleteNode,
      onSelectForPdf: handleSelectForPdf,
      onAiExplainDescription: handleAiExplainDescription,
      onTranslateDescription: handleTranslateDescription,
      onSelectDescriptionLanguage: handleSelectDescriptionLanguage,
    }),
    [
      handleEditLabel,
      handleEditCategory,
      handleEditDescription,
      handleEditPageNumber,
      handleChangeColor,
      handleOpenColorModal,
      handleAddChild,
      handleAddSibling,
      handleDeleteNode,
      handleSelectForPdf,
      handleAiExplainDescription,
      handleTranslateDescription,
      handleSelectDescriptionLanguage,
    ]
  );

  callbacksRef.current = callbacks;

  // Hydrate graph when initialSavedData or initialHierarchy changes (ignoring self-persisted saves)
  useEffect(() => {
    if (
      initialSavedData &&
      initialSavedData.generatedAt &&
      initialSavedData.generatedAt === lastPersistedGeneratedAtRef.current
    ) {
      return;
    }

    hasHydratedRef.current = false;

    if (initialSavedData && Array.isArray(initialSavedData.nodes) && initialSavedData.nodes.length > 0) {
      const activeEdgeType = normalizeMindmapEdgeType(initialSavedData.edgeType || edgeTypeRef.current);
      if (activeEdgeType !== edgeTypeRef.current) {
        setEdgeType(activeEdgeType);
      }

      const rehydratedNodes: Node<MindmapCustomNodeData>[] = initialSavedData.nodes.map((n) => ({
        id: n.id,
        type: 'mindmapCustom',
        position: n.position || { x: 100, y: 100 },
        style: n.style,
        data: {
          id: n.id,
          label: n.label || 'Node',
          description: n.description,
          descriptionTranslations: n.descriptionTranslations,
          activeDescriptionLanguage: n.activeDescriptionLanguage || 'original',
          category: n.category,
          color: n.color || 'sky',
          customHex: n.customHex,
          depth: n.depth ?? 1,
          isRoot: !!n.isRoot,
          pageNumber: n.pageNumber,
          sourceQuote: n.sourceQuote,
          isReadOnly: isReadOnlyRef.current,
          ...callbacksRef.current,
        },
      }));

      const rehydratedEdges: Edge[] = (initialSavedData.edges || []).map((e) => ({
        id: e.id,
        source: e.source,
        target: e.target,
        sourceHandle: e.sourceHandle || 'right',
        targetHandle: e.targetHandle || 'left',
        type: 'mindmapInteractive',
        style: { stroke: '#0284c7', strokeWidth: 2 },
        data: {
          edgeType: activeEdgeType,
          label: e.label || (e.labels && e.labels[0]?.text) || '',
          labels: e.labels || [],
          waypoints: e.waypoints || [],
          onUpdateWaypoints: handleUpdateWaypoints,
          onUpdateLabel: handleUpdateEdgeLabel,
          onUpdateLabels: handleUpdateEdgeLabels,
          onDeleteEdge: handleDeleteEdge,
          isReadOnly: isReadOnlyRef.current,
        },
      }));

      setNodes(rehydratedNodes);
      setEdges(rehydratedEdges);
      const baseline = cloneGraphSnapshot(rehydratedNodes, rehydratedEdges);
      historyRef.current = [baseline];
      historyIndexRef.current = 0;
      lastSavedSnapshotRef.current = {
        nodes: baseline.nodes,
        edges: baseline.edges,
        edgeType: activeEdgeType,
      };
      setCanUndoState(false);
      setCanRedoState(false);
      setIsDirty(false);

      const hydrateTimer = setTimeout(() => {
        hasHydratedRef.current = true;
      }, 300);
      return () => clearTimeout(hydrateTimer);
    }

    const targetHierarchy = initialHierarchy || hierarchyState;
    const initialGraph = transformHierarchyToGraph(targetHierarchy, callbacksRef.current);
    const syncedNodes = initialGraph.nodes.map((n) => ({
      ...n,
      data: {
        ...n.data,
        isReadOnly: isReadOnlyRef.current,
      },
    }));
    const configuredEdges = initialGraph.edges.map((e, index) => ({
      ...e,
      id: `edge_${Date.now()}_${index}_${Math.random().toString(36).substring(2, 6)}`,
      type: 'mindmapInteractive',
      sourceHandle: 'right',
      targetHandle: 'left',
      style: { stroke: '#0284c7', strokeWidth: 2 },
      data: {
        edgeType: edgeTypeRef.current,
        label: (e as any).label || '',
        labels: (e as any).labels || [],
        waypoints: [],
        onUpdateWaypoints: handleUpdateWaypoints,
        onUpdateLabel: handleUpdateEdgeLabel,
        onUpdateLabels: handleUpdateEdgeLabels,
        onDeleteEdge: handleDeleteEdge,
        isReadOnly: isReadOnlyRef.current,
      },
    }));

    setNodes(syncedNodes);
    setEdges(configuredEdges);
    const baseline = cloneGraphSnapshot(syncedNodes, configuredEdges);
    historyRef.current = [baseline];
    historyIndexRef.current = 0;
    lastSavedSnapshotRef.current = {
      nodes: baseline.nodes,
      edges: baseline.edges,
      edgeType: edgeTypeRef.current,
    };
    setCanUndoState(false);
    setCanRedoState(false);
    setIsDirty(false);

    const hydrateTimer = setTimeout(() => {
      hasHydratedRef.current = true;
    }, 300);
    return () => clearTimeout(hydrateTimer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialSavedData, initialHierarchy, hierarchyState]);

  // Sync isReadOnly & latest callbacks ONLY when isReadOnly changes (prevents callback churn from looping ReactFlow)
  const edgeHandlersRef = useRef({
    handleUpdateWaypoints,
    handleUpdateEdgeLabel,
    handleUpdateEdgeLabels,
    handleDeleteEdge,
  });
  edgeHandlersRef.current = {
    handleUpdateWaypoints,
    handleUpdateEdgeLabel,
    handleUpdateEdgeLabels,
    handleDeleteEdge,
  };

  useEffect(() => {
    setNodes((nds) => {
      if (nds.length === 0) return nds;
      return nds.map((node) => ({
        ...node,
        data: {
          ...node.data,
          ...callbacksRef.current,
          isReadOnly,
        },
      }));
    });
    setEdges((eds) => {
      if (eds.length === 0) return eds;
      return eds.map((edge) => ({
        ...edge,
        data: {
          ...edge.data,
          isReadOnly,
          onUpdateWaypoints: edgeHandlersRef.current.handleUpdateWaypoints,
          onUpdateLabel: edgeHandlersRef.current.handleUpdateEdgeLabel,
          onUpdateLabels: edgeHandlersRef.current.handleUpdateEdgeLabels,
          onDeleteEdge: edgeHandlersRef.current.handleDeleteEdge,
        },
      }));
    });
  }, [isReadOnly]);

  // Mode Switch Guard (Read <-> Edit) with rollback on "Switch Without Saving"
  const handleSelectMode = useCallback(
    async (targetMode: 'read' | 'edit') => {
      if (targetMode === 'edit') {
        setIsReadOnly(false);
        return;
      }

      // Switching Edit -> Read
      if (!isReadOnly && isDirtyRef.current) {
        const result = await Swal.fire({
          ...XEENAPS_SWAL_CONFIG,
          title: 'Save Changes Before Switching?',
          text: 'You have unsaved edits on the Mind Map canvas.',
          icon: 'question',
          showCancelButton: true,
          showDenyButton: true,
          confirmButtonText: 'Save & Switch',
          denyButtonText: 'Switch Without Saving',
          cancelButtonText: 'Cancel',
        });

        if (result.isConfirmed) {
          const saved = await handleSaveMindmap();
          if (saved) {
            setIsReadOnly(true);
          }
        } else if (result.isDenied) {
          if (lastSavedSnapshotRef.current) {
            const restored = cloneGraphSnapshot(
              lastSavedSnapshotRef.current.nodes,
              lastSavedSnapshotRef.current.edges
            );
            const restoredNodes = restored.nodes.map((n) => ({
              ...n,
              data: {
                ...n.data,
                ...callbacksRef.current,
                isReadOnly: true,
              },
            }));
            const restoredEdges = restored.edges.map((e) => ({
              ...e,
              data: {
                ...e.data,
                edgeType: lastSavedSnapshotRef.current!.edgeType,
                onUpdateWaypoints: handleUpdateWaypoints,
                onUpdateLabel: handleUpdateEdgeLabel,
                onUpdateLabels: handleUpdateEdgeLabels,
                onDeleteEdge: handleDeleteEdge,
                isReadOnly: true,
              },
            }));
            setEdgeType(lastSavedSnapshotRef.current.edgeType);
            setNodes(restoredNodes);
            setEdges(restoredEdges);
            historyRef.current = [cloneGraphSnapshot(restoredNodes, restoredEdges)];
            historyIndexRef.current = 0;
            syncUndoRedoState();
          }
          setIsDirty(false);
          setIsReadOnly(true);
        }
        return;
      }

      setIsReadOnly(true);
    },
    [
      isReadOnly,
      handleSaveMindmap,
      handleUpdateWaypoints,
      handleUpdateEdgeLabel,
      handleUpdateEdgeLabels,
      handleDeleteEdge,
      syncUndoRedoState,
    ]
  );

  // Global Keyboard Shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isFullscreen) {
        setIsFullscreen(false);
        return;
      }

      const isMac = /Mac|iPod|iPhone|iPad/.test(navigator.platform);
      const isCmdOrCtrl = isMac ? e.metaKey : e.ctrlKey;

      const activeTag = document.activeElement?.tagName;
      const isTyping = activeTag === 'INPUT' || activeTag === 'TEXTAREA';

      if (isCmdOrCtrl && (e.key === 's' || e.key === 'S')) {
        e.preventDefault();
        if (isDirtyRef.current && !isSaving) {
          handleSaveMindmap();
        }
        return;
      }

      if (isTyping || isReadOnlyRef.current) return;

      if (isCmdOrCtrl && (e.key === 'z' || e.key === 'Z') && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
        return;
      }

      if (
        (isCmdOrCtrl && (e.key === 'z' || e.key === 'Z') && e.shiftKey) ||
        (isCmdOrCtrl && (e.key === 'y' || e.key === 'Y'))
      ) {
        e.preventDefault();
        handleRedo();
        return;
      }

      if (e.key === 'Delete' || e.key === 'Backspace') {
        const selectedEdges = edgesRef.current.filter((ed) => ed.selected);
        if (selectedEdges.length > 0) {
          e.preventDefault();
          const nextEdges = edgesRef.current.filter((ed) => !ed.selected);
          setEdges(nextEdges);
          pushHistory(nodesRef.current, nextEdges);
          setIsDirty(true);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isFullscreen, isSaving, handleSaveMindmap, handleUndo, handleRedo, pushHistory]);

  // Browser Reload / Close Unsaved Changes Guard
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (isDirty) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isDirty]);

  const onNodesChange = useCallback(
    (changes: NodeChange<Node<MindmapCustomNodeData>>[]) => {
      if (isReadOnly) {
        // Only permit internal React Flow dimension measurements in Read mode without dirtying
        const passiveChanges = changes.filter((c) => c.type === 'dimensions');
        if (passiveChanges.length > 0) {
          setNodes((nds) => applyNodeChanges(passiveChanges, nds));
        }
        return;
      }

      setNodes((nds) => applyNodeChanges(changes, nds));
      const hasMeaningfulChange = changes.some((c) => {
        if (c.type === 'remove') return true;
        if (c.type === 'position') return (c as any).dragging === true || (c as any).dragging === false;
        if (c.type === 'dimensions') return Boolean((c as any).resizing);
        return false;
      });
      if (hasMeaningfulChange && hasHydratedRef.current) {
        setIsDirty(true);
      }
    },
    [isReadOnly]
  );

  const onNodeDragStop = useCallback(() => {
    if (!isReadOnly) {
      pushHistory(nodesRef.current, edgesRef.current);
      setIsDirty(true);
    }
  }, [isReadOnly, pushHistory]);

  const onEdgesChange = useCallback(
    (changes: EdgeChange<Edge>[]) => {
      if (isReadOnly) return;
      setEdges((eds) => applyEdgeChanges(changes, eds));
      const hasRemoval = changes.some((c) => c.type === 'remove');
      if (hasRemoval && hasHydratedRef.current) {
        setIsDirty(true);
      }
    },
    [isReadOnly]
  );

  const onConnect = useCallback(
    (params: Connection) => {
      if (isReadOnly) return;
      setEdges((eds) => {
        const sourceNode = nodesRef.current.find((n) => n.id === params.source);
        const strokeColor = sourceNode?.data.customHex || '#0284c7';
        const edgeId = `edge_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
        const next = addEdge(
          {
            ...params,
            id: edgeId,
            type: 'mindmapInteractive',
            style: { stroke: strokeColor, strokeWidth: 2 },
            data: {
              edgeType: edgeTypeRef.current,
              label: '',
              labels: [],
              waypoints: [],
              onUpdateWaypoints: handleUpdateWaypoints,
              onUpdateLabel: handleUpdateEdgeLabel,
              onUpdateLabels: handleUpdateEdgeLabels,
              onDeleteEdge: handleDeleteEdge,
              isReadOnly: false,
            },
          },
          eds
        );
        pushHistory(nodesRef.current, next);
        return next;
      });
      setIsDirty(true);
    },
    [isReadOnly, pushHistory, handleUpdateWaypoints, handleUpdateEdgeLabel, handleUpdateEdgeLabels, handleDeleteEdge]
  );

  const onReconnect = useCallback(
    (oldEdge: Edge, newConnection: Connection) => {
      if (isReadOnly) return;
      setEdges((eds) => {
        const next = reconnectEdge(oldEdge, newConnection, eds);
        pushHistory(nodesRef.current, next);
        return next;
      });
      setIsDirty(true);
    },
    [isReadOnly, pushHistory]
  );

  const handleReactFlowNodeClick = useCallback(
    (_: React.MouseEvent, node: Node) => {
      if (isReadOnly && node.type === 'mindmapCustom') {
        const nodeData = node.data as unknown as MindmapCustomNodeData;
        setPdfReferenceNode(nodeData);
      }
    },
    [isReadOnly]
  );

  // Lock body scroll while true document.body fullscreen canvas is open
  useEffect(() => {
    if (!isFullscreen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isFullscreen]);

  const handleExportPptx = async () => {
    setIsExportingPptx(true);
    const payload = buildPayloadFromGraph(nodes, edges, edgeType);
    try {
      await exportMindmapToPptx(payload, citationMeta);
      showXeenapsToast('success', 'PPTX presentation slides generated and downloaded!');
    } catch (err) {
      console.error(err);
      showXeenapsToast('error', 'Failed to export PPTX presentation.');
    } finally {
      setIsExportingPptx(false);
    }
  };

  const handleExportImage = async (format: 'png' | 'svg') => {
    if (!canvasWrapperRef.current || nodes.length === 0) {
      showXeenapsToast('info', 'No canvas elements available to download.');
      return;
    }

    setIsExportingImage(true);
    try {
      const sanitizedFileName = (documentTitle || 'Mindmap_Canvas')
        .replace(/[^a-zA-Z0-9_\-]/g, '_')
        .substring(0, 40);

      await exportMindmapImage({
        nodes,
        canvasElement: canvasWrapperRef.current,
        fileName: `${sanitizedFileName}_${Date.now()}`,
        format,
        backgroundColor: '#f8fafc',
      });

      showXeenapsToast('success', `Canvas diagram downloaded as ${format.toUpperCase()} (Fit to Map)!`);
    } catch (err) {
      console.error(err);
      showXeenapsToast('error', `Failed to download ${format.toUpperCase()} image.`);
    } finally {
      setIsExportingImage(false);
    }
  };

  const handleExportJson = () => {
    const payload = buildPayloadFromGraph(nodes, edges, edgeType);
    const sanitizedExport: MindmapExportData = {
      ...payload,
      nodes: payload.nodes.map(({ pageNumber: _omittedPageNumber, ...rest }) => rest),
    };
    const jsonStr = JSON.stringify(sanitizedExport, null, 2);
    const blob = new Blob([jsonStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `mindmap_${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showXeenapsToast('success', 'Mind map structure exported as JSON!');
  };

  const targetExplainNode = explainModalNodeId
    ? nodes.find((n) => n.id === explainModalNodeId)
    : undefined;

  const canvasViewport = (
    <div
      className={
        isFullscreen
          ? 'fixed inset-0 xeenaps-fullscreen-canvas bg-slate-50 flex flex-col w-screen h-screen overflow-hidden'
          : 'space-y-3'
      }
    >
      {/* Unified Toolbar (Shared in Normal & Fullscreen Mode) */}
      <MindmapToolbar
        documentTitle={documentTitle}
        onExportJson={handleExportJson}
        onExportPptx={handleExportPptx}
        onExportImage={handleExportImage}
        onSaveMindmap={handleSaveMindmap}
        onUndo={handleUndo}
        onRedo={handleRedo}
        edgeType={edgeType}
        onChangeEdgeType={handleChangeEdgeType}
        canUndo={canUndoState}
        canRedo={canRedoState}
        isDirty={isDirty}
        isSaving={isSaving}
        isExportingPptx={isExportingPptx}
        isExportingImage={isExportingImage}
        isReadOnly={isReadOnly}
        onSelectMode={handleSelectMode}
        isFullscreen={isFullscreen}
        onToggleFullscreen={() => setIsFullscreen((prev) => !prev)}
      />

      {/* React Flow Interactive Canvas Container */}
      <div
        ref={canvasWrapperRef}
        className={
          isFullscreen
            ? 'flex-1 w-full h-full relative overflow-hidden bg-slate-50'
            : 'w-full h-96 md:aspect-video rounded-2xl border-2 border-slate-200 bg-slate-50/50 shadow-inner overflow-hidden relative'
        }
      >
        <ReactFlow
          nodes={nodes}
          edges={edges}
          onNodesChange={onNodesChange}
          onNodeDragStop={onNodeDragStop}
          onEdgesChange={onEdgesChange}
          onConnect={onConnect}
          onReconnect={onReconnect}
          onNodeClick={handleReactFlowNodeClick}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          connectionMode={ConnectionMode.Loose}
          fitView
          minZoom={0.08}
          maxZoom={2.5}
          nodesDraggable={!isReadOnly}
          elementsSelectable={!isReadOnly}
          defaultViewport={DEFAULT_MINDMAP_VIEWPORT}
        >
          <Background
            variant={BackgroundVariant.Dots}
            gap={20}
            size={1.5}
            color="#cbd5e1"
          />
          <Controls className="bg-white border border-slate-200 shadow-md rounded-xl p-1" />
          <MiniMap
            nodeColor={getMinimapNodeColor}
            nodeStrokeColor="#ffffff"
            nodeStrokeWidth={1.5}
            nodeBorderRadius={6}
            bgColor="#f1f5f9"
            maskColor="rgba(15, 23, 42, 0.18)"
            maskStrokeColor="#004A74"
            maskStrokeWidth={2}
            pannable
            zoomable
            className="border border-slate-300 rounded-xl shadow-lg overflow-hidden hidden sm:block"
          />
        </ReactFlow>

        {/* Tip floating bar */}
        <div className="absolute bottom-3 left-3 px-3 py-1.5 rounded-xl border text-xs font-medium shadow-sm hidden md:flex items-center gap-2 pointer-events-none bg-white/90 border-slate-200 text-slate-500">
          {isReadOnly ? (
            <span>
              <b>Read Mode:</b> Click any node card to open its PDF source reference.
            </span>
          ) : (
            <span>
              <b>Edit Mode:</b> Drag nodes freely or click a connector line to customize waypoints and labels.
            </span>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Centralized react-colorful Modal (Rendered at document.body Top Level) */}
      <MindmapColorPickerModal
        isOpen={Boolean(activeColorNode)}
        initialColor={activeColorNode?.color || '#0284c7'}
        nodeLabel={activeColorNode?.label}
        onClose={() => setActiveColorNode(null)}
        onApplyColor={(hexColor) => {
          if (activeColorNode) {
            handleChangeColor(activeColorNode.id, hexColor, hexColor);
          }
        }}
      />

      {/* PDF Reference Modal (preserves fullscreen and viewport beneath PDF Viewer overlay) */}
      <MindmapPdfReferenceModal
        selectedNode={pdfReferenceNode}
        documentTitle={documentTitle}
        isPdfAvailable={isPdfAvailable}
        onOpenPdfReader={(node) => {
          onOpenPdfReader?.(node);
        }}
        onClose={() => setPdfReferenceNode(null)}
      />

      {/* AI Explain Language Picker Modal */}
      <ExplanationLanguageModal
        isOpen={Boolean(explainModalNodeId)}
        mode={targetExplainNode?.data.description ? 'subchapter_reexplain' : 'subchapter'}
        selectedLanguage={explainLanguage}
        onSelectLanguage={setExplainLanguage}
        onClose={() => setExplainModalNodeId(null)}
        onConfirm={handleConfirmAiExplain}
      />

      {isFullscreen && typeof document !== 'undefined'
        ? createPortal(canvasViewport, document.body)
        : canvasViewport}
    </>
  );
};

export default MindmapCanvas;
