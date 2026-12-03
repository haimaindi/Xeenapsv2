import React, { useState, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { LibraryItem, QuestionItem } from '@logic/types';
import { fetchLibraryItemByIdFromSupabase } from '@logic/services/LibrarySupabaseService';
import {
  ensureStorageNodesHydrated,
  resolveDocumentSourceForViewer,
} from '@logic/services/s3StorageService';
import { isItemViewerSupported, ViewerKind } from '@logic/utils/viewerSourceUtils';
import { showXeenapsToast } from '@logic/utils/toastUtils';
import { DocumentViewerLoader } from '@ui/components/common/loaders';

const UnifiedDocumentViewer = React.lazy(
  () => import('../viewer/UnifiedDocumentViewer')
);

interface PdfOverlayState {
  kind: ViewerKind;
  source: string | ArrayBuffer;
  title: string;
  libraryId: string;
  initialPage?: number;
  targetQuote?: string;
  targetTopic?: string;
}

export const useQuestionPdfViewer = (knownLibraryItems: LibraryItem[] = []) => {
  const [overlay, setOverlay] = useState<PdfOverlayState | null>(null);

  const openEvidenceInPdf = useCallback(
    async (question: QuestionItem, explicitCollection?: LibraryItem) => {
      const targetId = (question.collectionId || explicitCollection?.id || '').trim();
      let libItem: LibraryItem | null | undefined =
        explicitCollection ||
        knownLibraryItems.find((item) => item.id === targetId) ||
        null;

      if ((!libItem || (!libItem.fileId && !libItem.url)) && targetId) {
        const fetched = await fetchLibraryItemByIdFromSupabase(targetId);
        if (fetched) libItem = fetched;
      }

      if (!libItem) {
        showXeenapsToast('warning', 'Source library document could not be found.');
        return;
      }

      if (!isItemViewerSupported(libItem)) {
        showXeenapsToast(
          'info',
          'Evidence Viewer is available for PDF, DOCX, PPTX, Google Docs, Google Slides, and supported Google Drive documents.'
        );
        return;
      }

      showXeenapsToast('info', 'Opening Viewer at referenced evidence...');
      await ensureStorageNodesHydrated().catch(() => {});

      const resolved = await resolveDocumentSourceForViewer({
        fileId: libItem.fileId,
        storageNodeUrl: libItem.storageNodeUrl,
        url: libItem.url,
        format: libItem.format,
      });

      if (!resolved.ok || !resolved.source || !resolved.kind) {
        showXeenapsToast('error', resolved.errorMessage || 'Document file source is unavailable.');
        return;
      }

      setOverlay({
        kind: resolved.kind,
        source: resolved.source,
        title: libItem.title || question.collectionTitle || 'Source Document',
        libraryId: libItem.id,
        initialPage: question.evidencePage || 1,
        targetQuote: question.verbatimReference || undefined,
        targetTopic: question.customLabel || question.bloomLevel,
      });
    },
    [knownLibraryItems]
  );

  const pdfViewerPortal =
    overlay && typeof document !== 'undefined'
      ? createPortal(
          <div className="fixed inset-0 xeenaps-pdf-overlay overflow-hidden">
            <React.Suspense
              fallback={<DocumentViewerLoader className="w-full h-full" />}
            >
              <UnifiedDocumentViewer
                kind={overlay.kind}
                source={overlay.source}
                title={overlay.title}
                libraryId={overlay.libraryId}
                initialPage={overlay.initialPage}
                targetQuote={overlay.targetQuote}
                targetTopic={overlay.targetTopic}
                onClose={() => setOverlay(null)}
              />
            </React.Suspense>
          </div>,
          document.body
        )
      : null;

  return {
    openEvidenceInPdf,
    pdfViewerPortal,
  };
};
