import React from 'react';
import { PdfAnnotation } from '@logic/types';
import { ViewerKind } from '@logic/utils/viewerSourceUtils';
import { DocumentViewerLoader } from '@ui/components/common/loaders';

const InteractivePdfViewer = React.lazy(() => import('@modules/pdf-reader/InteractivePdfViewer'));
const InteractiveOfficeViewer = React.lazy(() => import('@modules/office-reader/InteractiveOfficeViewer'));

export interface UnifiedDocumentViewerProps {
  kind: ViewerKind;
  source: File | string | ArrayBuffer;
  title?: string;
  libraryId?: string;
  initialPage?: number;
  targetQuote?: string;
  targetTopic?: string;
  onClose?: () => void;
  onAnnotationChange?: (annotations: PdfAnnotation[]) => void;
}

export const UnifiedDocumentViewer: React.FC<UnifiedDocumentViewerProps> = ({
  kind,
  source,
  title,
  libraryId,
  initialPage,
  targetQuote,
  targetTopic,
  onClose,
  onAnnotationChange,
}) => {
  return (
    <React.Suspense
      fallback={<DocumentViewerLoader className="w-full h-full" />}
    >
      {kind === 'docx' || kind === 'pptx' ? (
        <InteractiveOfficeViewer
          kind={kind}
          source={source}
          title={title}
          libraryId={libraryId}
          initialPage={initialPage}
          targetQuote={targetQuote}
          targetTopic={targetTopic}
          onClose={onClose}
          onAnnotationChange={onAnnotationChange}
        />
      ) : (
        <InteractivePdfViewer
          source={source}
          title={title}
          libraryId={libraryId}
          initialPage={initialPage}
          targetQuote={targetQuote}
          targetTopic={targetTopic}
          onClose={onClose}
          onAnnotationChange={onAnnotationChange}
        />
      )}
    </React.Suspense>
  );
};

export default UnifiedDocumentViewer;
