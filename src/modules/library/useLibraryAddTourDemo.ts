import { useEffect, useRef, useState } from 'react';
import { FileFormat, LibraryType, SupportingData } from '@logic/types';
import { useGuidedTour } from '@logic/context/GuidedTourContext';
import { showXeenapsToast } from '@logic/utils';

export interface LibraryAddTourFormState {
  addMethod: 'LINK' | 'FILE';
  type: LibraryType;
  category: string;
  topic: string;
  subTopic: string;
  title: string;
  authors: string[];
  publisher: string;
  journalName: string;
  volume: string;
  issue: string;
  pages: string;
  year: string;
  fullDate: string;
  doi: string;
  issn: string;
  isbn: string;
  pmid: string;
  arxivId: string;
  bibcode: string;
  abstract: string;
  mainInfo: string;
  keywords: string[];
  labels: string[];
  keyqueries: string[];
  url: string;
  fileId: string;
  imageView: string;
  youtubeId: string;
  chunks: string[];
  extractedText: string;
  supportingReferences: SupportingData | undefined;
  detectedLinkFormat: FileFormat | undefined;
}

const INITIAL_DEMO_FORM_STATE: LibraryAddTourFormState = {
  addMethod: 'FILE',
  type: LibraryType.LITERATURE,
  category: '',
  topic: '',
  subTopic: '',
  title: '',
  authors: [],
  publisher: '',
  journalName: '',
  volume: '',
  issue: '',
  pages: '',
  year: '',
  fullDate: '',
  doi: '',
  issn: '',
  isbn: '',
  pmid: '',
  arxivId: '',
  bibcode: '',
  abstract: '',
  mainInfo: '',
  keywords: [],
  labels: [],
  keyqueries: [],
  url: '',
  fileId: '',
  imageView: '',
  youtubeId: '',
  chunks: [],
  extractedText: '',
  supportingReferences: undefined,
  detectedLinkFormat: undefined,
};

const SAMPLE_DEMO_EXTRACTED_TEXT = `Attention Is All You Need: Transformer Architectures in Academic Retrieval

1. Introduction
The dominant sequence transduction models rely on complex recurrent or convolutional neural networks in an encoder-decoder configuration. The Transformer dispenses with recurrence and instead relies entirely on self-attention mechanisms to draw global dependencies between input and output.

2. Model Architecture
Multi-Head Attention projects queries, keys, and values across parallel subspaces:
  Attention(Q, K, V) = softmax((Q * K^T) / sqrt(d_k)) * V

3. Empirical Evaluation
Evaluated on WMT 2014 English-to-German and English-to-French benchmarks, the Transformer achieves superior BLEU scores with significantly lower parallel training cost.`;

const POPULATED_DEMO_METADATA: Partial<LibraryAddTourFormState> = {
  type: LibraryType.LITERATURE,
  category: 'Original Research',
  topic: 'Artificial Intelligence',
  subTopic: 'Neural Retrieval',
  title: 'Attention Is All You Need: Transformer Architectures in Academic Retrieval',
  authors: ['Ashish Vaswani', 'Noam Shazeer', 'Niki Parmar'],
  publisher: 'NeurIPS Proceedings',
  journalName: 'Advances in Neural Information Processing Systems',
  volume: '37',
  issue: '4',
  pages: '5998-6008',
  year: '2024',
  fullDate: '12 Nov 2024',
  doi: '10.1038/s41586-024-07487-w',
  pmid: '38491022',
  arxivId: '1706.03762',
  keywords: ['Transformer', 'Self-Attention', 'Neural Retrieval'],
  labels: ['Core Architecture', 'AI Reading'],
};

const POPULATED_DEMO_ABSTRACT =
  '<p>We propose the Transformer, a sequence modeling architecture based solely on multi-head self-attention mechanisms, enabling parallel computation and capturing global academic context.</p>';

const createDemoPdfFile = (): File =>
  new File(['Demo PDF Binary Content'], 'Attention_Is_All_You_Need_2024.pdf', {
    type: 'application/pdf',
  });

export interface LibraryAddTourDemoSnapshot {
  isActive: boolean;
  activeStepId: string | null;
  formData: LibraryAddTourFormState;
  file: File | null;
  extractionStage: 'IDLE' | 'READING' | 'BYPASS' | 'AI_ANALYSIS' | 'FETCHING_ID';
  showValidationModal: boolean;
  tempExtractedText: string;
  highlightModeSwitch: boolean;
  highlightSourceBox: boolean;
  highlightMetadata: boolean;
  highlightEditors: boolean;
  highlightSubmit: boolean;
}

export const useLibraryAddTourDemo = (): LibraryAddTourDemoSnapshot => {
  const { activeTour, currentStepIndex, stepVersion } = useGuidedTour();
  const isActive = activeTour?.tourId === 'library-add';
  const activeStepId = isActive
    ? activeTour?.steps[currentStepIndex]?.id || null
    : null;

  const [formData, setFormData] = useState<LibraryAddTourFormState>(INITIAL_DEMO_FORM_STATE);
  const [file, setFile] = useState<File | null>(null);
  const [extractionStage, setExtractionStage] = useState<
    'IDLE' | 'READING' | 'BYPASS' | 'AI_ANALYSIS' | 'FETCHING_ID'
  >('IDLE');
  const [showValidationModal, setShowValidationModal] = useState(false);
  const [tempExtractedText, setTempExtractedText] = useState('');
  const [highlightModeSwitch, setHighlightModeSwitch] = useState(false);
  const [highlightSourceBox, setHighlightSourceBox] = useState(false);
  const [highlightMetadata, setHighlightMetadata] = useState(false);
  const [highlightEditors, setHighlightEditors] = useState(false);
  const [highlightSubmit, setHighlightSubmit] = useState(false);

  const runIdRef = useRef(0);

  useEffect(() => {
    const handlePrepare = (e: Event) => {
      const customEvent = e as CustomEvent<{ stepId?: string }>;
      const nextStepId = customEvent.detail?.stepId;
      if (!nextStepId || !nextStepId.startsWith('library-add-')) return;

      if (nextStepId === 'library-add-ai-loader') {
        setShowValidationModal(false);
        setExtractionStage('AI_ANALYSIS');
        setFormData({
          ...INITIAL_DEMO_FORM_STATE,
          addMethod: 'LINK',
          url: 'https://doi.org/10.1038/s41586-024-07487-w',
        });
        setFile(null);
        return;
      }

      setExtractionStage('IDLE');

      if (nextStepId === 'library-add-validation-modal') {
        setShowValidationModal(true);
        setTempExtractedText(SAMPLE_DEMO_EXTRACTED_TEXT);
        setFormData({
          ...INITIAL_DEMO_FORM_STATE,
          addMethod: 'FILE',
        });
        setFile(createDemoPdfFile());
        return;
      }

      setShowValidationModal(false);

      if (nextStepId === 'library-add-link-source') {
        setFile(null);
        setFormData({
          ...INITIAL_DEMO_FORM_STATE,
          addMethod: 'LINK',
          url: 'https://doi.org/10.1038/s41586-024-07487-w',
        });
        return;
      }

      if (nextStepId === 'library-add-file-source') {
        setFile(createDemoPdfFile());
        setFormData({
          ...INITIAL_DEMO_FORM_STATE,
          addMethod: 'FILE',
        });
        return;
      }

      if (nextStepId === 'library-add-metadata') {
        setFile(createDemoPdfFile());
        setFormData({
          ...INITIAL_DEMO_FORM_STATE,
          ...POPULATED_DEMO_METADATA,
          addMethod: 'FILE',
        });
        return;
      }

      if (nextStepId === 'library-add-content-editors' || nextStepId === 'library-add-register') {
        setFile(createDemoPdfFile());
        setFormData({
          ...INITIAL_DEMO_FORM_STATE,
          ...POPULATED_DEMO_METADATA,
          addMethod: 'FILE',
          abstract: POPULATED_DEMO_ABSTRACT,
          extractedText: SAMPLE_DEMO_EXTRACTED_TEXT,
        });
        return;
      }

      setFile(null);
      setFormData(INITIAL_DEMO_FORM_STATE);
    };

    window.addEventListener('xeenaps-library-add-tour-prepare', handlePrepare);
    return () => window.removeEventListener('xeenaps-library-add-tour-prepare', handlePrepare);
  }, []);

  useEffect(() => {
    const runId = ++runIdRef.current;
    const isCancelled = () => runIdRef.current !== runId;

    const pause = (ms: number) =>
      new Promise<boolean>((resolve) => {
        window.setTimeout(() => resolve(!isCancelled()), ms);
      });

    const animateText = async (
      text: string,
      onChunk: (partial: string) => void,
      totalMs: number
    ): Promise<boolean> => {
      const steps = Math.min(Math.max(text.length, 1), 16);
      const delay = Math.max(20, Math.round(totalMs / steps));
      for (let i = 1; i <= steps; i += 1) {
        if (isCancelled()) return false;
        const end = Math.ceil((i / steps) * text.length);
        onChunk(text.slice(0, end));
        const ok = await pause(delay);
        if (!ok) return false;
      }
      return true;
    };

    const clearHighlights = () => {
      setHighlightModeSwitch(false);
      setHighlightSourceBox(false);
      setHighlightMetadata(false);
      setHighlightEditors(false);
      setHighlightSubmit(false);
    };

    if (!isActive || !activeStepId) {
      clearHighlights();
      setExtractionStage('IDLE');
      setShowValidationModal(false);
      setTempExtractedText('');
      setFile(null);
      setFormData(INITIAL_DEMO_FORM_STATE);
      return;
    }

    const runStepAnimation = async () => {
      clearHighlights();

      if (activeStepId === 'library-add-welcome') {
        setExtractionStage('IDLE');
        setShowValidationModal(false);
        setFile(null);
        setFormData(INITIAL_DEMO_FORM_STATE);
        return;
      }

      if (activeStepId === 'library-add-mode-toggle') {
        setExtractionStage('IDLE');
        setShowValidationModal(false);
        setHighlightModeSwitch(true);
        if (!(await pause(450))) return;
        setFormData((prev) => ({ ...prev, addMethod: 'LINK' }));
        if (!(await pause(650))) return;
        setFormData((prev) => ({ ...prev, addMethod: 'FILE' }));
        return;
      }

      if (activeStepId === 'library-add-link-source') {
        setExtractionStage('IDLE');
        setShowValidationModal(false);
        setFile(null);
        setHighlightSourceBox(true);
        setFormData({ ...INITIAL_DEMO_FORM_STATE, addMethod: 'LINK', url: '' });
        if (!(await pause(240))) return;
        await animateText(
          'https://doi.org/10.1038/s41586-024-07487-w',
          (chunk) =>
            setFormData({
              ...INITIAL_DEMO_FORM_STATE,
              addMethod: 'LINK',
              url: chunk,
            }),
          520
        );
        return;
      }

      if (activeStepId === 'library-add-file-source') {
        setExtractionStage('IDLE');
        setShowValidationModal(false);
        setHighlightSourceBox(true);
        setFormData({ ...INITIAL_DEMO_FORM_STATE, addMethod: 'FILE' });
        setFile(createDemoPdfFile());
        return;
      }

      if (activeStepId === 'library-add-ai-loader') {
        setShowValidationModal(false);
        setExtractionStage('AI_ANALYSIS');
        return;
      }

      if (activeStepId === 'library-add-validation-modal') {
        setExtractionStage('IDLE');
        setTempExtractedText(SAMPLE_DEMO_EXTRACTED_TEXT);
        setShowValidationModal(true);
        return;
      }

      if (activeStepId === 'library-add-metadata') {
        setExtractionStage('IDLE');
        setShowValidationModal(false);
        setHighlightMetadata(true);
        setFile(createDemoPdfFile());
        setFormData({ ...INITIAL_DEMO_FORM_STATE, addMethod: 'FILE' });
        if (!(await pause(260))) return;
        setFormData({
          ...INITIAL_DEMO_FORM_STATE,
          ...POPULATED_DEMO_METADATA,
          addMethod: 'FILE',
        });
        return;
      }

      if (activeStepId === 'library-add-content-editors') {
        setExtractionStage('IDLE');
        setShowValidationModal(false);
        setHighlightEditors(true);
        setFile(createDemoPdfFile());
        setFormData({
          ...INITIAL_DEMO_FORM_STATE,
          ...POPULATED_DEMO_METADATA,
          addMethod: 'FILE',
          abstract: POPULATED_DEMO_ABSTRACT,
          extractedText: SAMPLE_DEMO_EXTRACTED_TEXT,
        });
        return;
      }

      if (activeStepId === 'library-add-register') {
        setExtractionStage('IDLE');
        setShowValidationModal(false);
        setHighlightSubmit(true);
        setFile(createDemoPdfFile());
        setFormData({
          ...INITIAL_DEMO_FORM_STATE,
          ...POPULATED_DEMO_METADATA,
          addMethod: 'FILE',
          abstract: POPULATED_DEMO_ABSTRACT,
          extractedText: SAMPLE_DEMO_EXTRACTED_TEXT,
        });
        if (!(await pause(300))) return;
        showXeenapsToast(
          'info',
          'Demo preview: Submitting uploads content and auto-discovers references, videos, and visuals.'
        );
      }
    };

    void runStepAnimation();

    return () => {
      runIdRef.current += 1;
    };
  }, [isActive, activeStepId, stepVersion]);

  return {
    isActive,
    activeStepId,
    formData,
    file,
    extractionStage,
    showValidationModal,
    tempExtractedText,
    highlightModeSwitch,
    highlightSourceBox,
    highlightMetadata,
    highlightEditors,
    highlightSubmit,
  };
};
