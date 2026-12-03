import { Node } from '@xyflow/react';

interface ExportImageOptions {
  nodes: Node[];
  canvasElement: HTMLElement;
  fileName: string;
  format: 'png' | 'svg';
  backgroundColor?: string;
}

export const exportMindmapImage = async ({
  nodes,
  canvasElement,
  fileName,
  format,
  backgroundColor = '#0f172a',
}: ExportImageOptions): Promise<void> => {
  if (!canvasElement || nodes.length === 0) return;

  const viewportElement = canvasElement.querySelector('.react-flow__viewport') as HTMLElement;
  if (!viewportElement) return;

  // Calculate precise bounding box of all nodes
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  nodes.forEach((n) => {
    const x = n.position.x;
    const y = n.position.y;
    const w = typeof n.style?.width === 'number' ? n.style.width : 288;
    const h = typeof n.style?.height === 'number' ? n.style.height : 140;

    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x + w > maxX) maxX = x + w;
    if (y + h > maxY) maxY = y + h;
  });

  const padding = 50;
  const targetWidth = Math.max(maxX - minX + padding * 2, 400);
  const targetHeight = Math.max(maxY - minY + padding * 2, 300);

  const imageTransform = `translate(${padding - minX}px, ${padding - minY}px) scale(1)`;

  const filter = (node: HTMLElement) => {
    // Exclude react-flow controls, minimap, and background from export
    const className = (node.className || '').toString();
    return (
      !className.includes('react-flow__controls') &&
      !className.includes('react-flow__minimap') &&
      !className.includes('react-flow__panel') &&
      !className.includes('react-flow__resize-control')
    );
  };

  const options = {
    backgroundColor,
    width: targetWidth,
    height: targetHeight,
    style: {
      width: `${targetWidth}px`,
      height: `${targetHeight}px`,
      transform: imageTransform,
    },
    filter,
    pixelRatio: 2, // 2x sharp Retina quality
  };

  const { toPng, toSvg } = await import('html-to-image');
  let dataUrl: string;
  if (format === 'png') {
    dataUrl = await toPng(viewportElement, options);
  } else {
    dataUrl = await toSvg(viewportElement, options);
  }

  const link = document.createElement('a');
  link.download = `${fileName}.${format}`;
  link.href = dataUrl;
  link.click();
};
