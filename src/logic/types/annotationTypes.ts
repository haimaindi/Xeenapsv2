/**
 * PDF Annotation Types
 * Standard Non-Destructive Coordinate-Based Layering Architecture (Zotero/Mendeley Compatible)
 */

export interface NormalizedRect {
  x: number; // 0..1 (fraction of page width)
  y: number; // 0..1 (fraction of page height)
  width: number; // 0..1 (fraction of page width)
  height: number; // 0..1 (fraction of page height)
}

export interface NormalizedPoint {
  x: number; // 0..1 (fraction of page width)
  y: number; // 0..1 (fraction of page height)
}

export interface AnnotationAttachment {
  id: string;
  type: 'link' | 'image' | 'video' | 'comment';
  url?: string;
  title?: string;
  content?: string;
}

export type AnnotationType = 'highlight' | 'underline' | 'area' | 'note' | 'draw';

export interface PdfAnnotation {
  id: string;
  libraryId?: string;
  pageNumber: number;
  type: AnnotationType;
  color: string;
  rects: NormalizedRect[];
  points?: NormalizedPoint[];
  strokeWidth?: number;
  selectedText?: string;
  comment?: string;
  tags?: string[];
  attachments?: AnnotationAttachment[];
  createdDatetime?: string;
  updatedDatetime?: string;
  createdAt?: string;
  createdBy?: string;
}

export interface AnnotationFilterState {
  color?: string;
  type?: AnnotationType;
  searchQuery?: string;
  pageNumber?: number;
}
