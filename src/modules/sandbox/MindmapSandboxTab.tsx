import React, { useState, useEffect, useRef } from 'react';
import { SparklesIcon, ArrowPathIcon, DocumentTextIcon, DocumentDuplicateIcon } from '@heroicons/react/24/outline';
import { MindmapHierarchyItem } from '@logic/types/mindmapTypes';
import { generateMindmapHierarchyFromText, generateFallbackMindmap } from '@logic/services/mindmapAiService';
import MindmapCanvas from './components/MindmapCanvas';
import { showXeenapsToast } from '@logic/utils/toastUtils';
import { useAsyncWorkflow } from '@logic/hooks/useAsyncWorkflow';

interface MindmapSandboxTabProps {
  initialExtractedText?: string;
}

const PRESET_SAMPLES = [
  {
    title: 'Renewable Energy Transformation & Smart Grids',
    snippet: 'This study explores the integration of photovoltaic solar panels and micro wind turbines into smart grid networks. Multi-agent computational simulation with genetic algorithm load optimization is applied. Results demonstrate a 24.8% improvement in distribution efficiency and a 12.3% reduction in transmission losses. Policy implications require national standardization of smart inverters.',
  },
  {
    title: 'Large Language Models in Clinical Diagnosis',
    snippet: 'This study evaluates diagnostic accuracy of multimodal AI models across chest radiology imaging and electronic health records. On a dataset of 15,000 patients, the model achieves 94.2% sensitivity and 91.8% specificity. Key limitations include demographic bias and the need for human clinical verification. Recommendations cover a human-in-the-loop framework for hospital deployment.',
  },
];

export const MindmapSandboxTab: React.FC<MindmapSandboxTabProps> = ({ initialExtractedText }) => {
  const [inputText, setInputText] = useState(initialExtractedText || PRESET_SAMPLES[0].snippet);
  const [documentTitle, setDocumentTitle] = useState(PRESET_SAMPLES[0].title);
  const [isGenerating, setIsGenerating] = useState(false);
  const [mindmapHierarchy, setMindmapHierarchy] = useState<MindmapHierarchyItem | null>(() => {
    return generateFallbackMindmap(PRESET_SAMPLES[0].title, PRESET_SAMPLES[0].snippet);
  });
  const workflow = useAsyncWorkflow(150000);
  const isMountedRef = useRef<boolean>(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const handleGenerateMindmap = async () => {
    if (!inputText.trim()) {
      showXeenapsToast('warning', 'Please enter or paste source text first.');
      return;
    }

    setIsGenerating(true);
    await workflow.execute(
      async (signal) => {
        return await generateMindmapHierarchyFromText(inputText.trim(), documentTitle.trim(), undefined, signal);
      },
      (hierarchy) => {
        if (!isMountedRef.current) return;
        setMindmapHierarchy(hierarchy);
        setIsGenerating(false);
        showXeenapsToast('success', 'Visual mind map generated successfully!');
      },
      (err: any) => {
        if (!isMountedRef.current) return;
        setIsGenerating(false);
        if (err?.name === 'AbortError' && err?.message !== 'TIMEOUT') return;
        console.error(err);
        showXeenapsToast('error', 'Failed to generate mind map.');
      }
    );
  };

  const handleUseExtractedText = () => {
    if (!initialExtractedText) {
      showXeenapsToast('info', 'No extracted text available from the previous tab yet.');
      return;
    }
    setInputText(initialExtractedText);
    setDocumentTitle('Extracted Document');
    showXeenapsToast('success', 'Extracted text loaded into input.');
  };

  return (
    <div className="space-y-6">
      {/* Top Description Card */}
      <div className="bg-sky-50/50 border border-sky-100 rounded-2xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-sm font-bold text-sky-900 uppercase tracking-wide flex items-center gap-1.5">
            <SparklesIcon className="w-4 h-4 text-sky-700" />
            Interactive Knowledge Canvas (AI Mind Mapping)
          </h2>
          <p className="text-xs text-slate-500 font-medium mt-0.5">
            Convert extracted text or academic manuscripts into an interactive concept map. Drag nodes, edit labels, change colors, and customize branches freely.
          </p>
        </div>

        {initialExtractedText && (
          <button
            type="button"
            onClick={handleUseExtractedText}
            className="px-3.5 py-2 bg-white hover:bg-sky-50 text-sky-800 border border-sky-200 rounded-xl text-xs font-bold transition-all shadow-sm shrink-0 flex items-center gap-1.5 cursor-pointer"
          >
            <DocumentDuplicateIcon className="w-3.5 h-3.5 text-sky-600" />
            Use Extracted Text
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Column: Input & AI Generation Setup */}
        <div className="lg:col-span-4 space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 shadow-sm">
            <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider">
              Source Text / Manuscript
            </h3>

            {/* Document Title */}
            <div>
              <label className="text-xs text-slate-500 font-semibold block mb-1">
                Document Title / Core Topic
              </label>
              <input
                type="text"
                value={documentTitle}
                onChange={(e) => setDocumentTitle(e.target.value)}
                placeholder="Example: AI Model Performance Analysis..."
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 focus:bg-white focus:outline-none focus:ring-1 focus:ring-sky-500 font-medium"
              />
            </div>

            {/* Document Body Input */}
            <div>
              <label className="text-xs text-slate-500 font-semibold block mb-1">
                Content / Summary (Extracted Text)
              </label>
              <textarea
                rows={7}
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                placeholder="Paste article or academic document text here..."
                className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 focus:bg-white focus:outline-none focus:ring-1 focus:ring-sky-500 font-mono leading-relaxed resize-none"
              />
            </div>

            {/* Quick Sample Presets */}
            <div className="space-y-1.5 pt-1">
              <span className="text-xs text-slate-400 font-semibold block uppercase">
                Quick Sample Presets:
              </span>
              <div className="flex flex-col gap-1.5">
                {PRESET_SAMPLES.map((sample, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      setDocumentTitle(sample.title);
                      setInputText(sample.snippet);
                    }}
                    className="text-left text-xs p-2 bg-slate-50 hover:bg-sky-50 hover:text-sky-800 border border-slate-200 rounded-lg text-slate-600 font-medium transition-all"
                  >
                    {sample.title}
                  </button>
                ))}
              </div>
            </div>

            {/* Generate Action Button */}
            <button
              type="button"
              disabled={isGenerating || !inputText.trim()}
              onClick={handleGenerateMindmap}
              className="w-full py-2.5 bg-sky-700 hover:bg-sky-800 disabled:bg-slate-300 text-white rounded-xl text-xs font-bold shadow-sm flex items-center justify-center gap-2 transition-all cursor-pointer"
            >
              {isGenerating ? (
                <>
                  <ArrowPathIcon className="w-4 h-4 animate-spin" />
                  <span>Generating Mind Map...</span>
                </>
              ) : (
                <>
                  <SparklesIcon className="w-4 h-4" />
                  <span>Generate Mind Map</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Right Column: Interactive Canvas */}
        <div className="lg:col-span-8">
          <MindmapCanvas
            initialHierarchy={mindmapHierarchy}
            documentTitle={documentTitle}
            extractedText={inputText}
            isGenerating={isGenerating}
          />
        </div>
      </div>
    </div>
  );
};

export default MindmapSandboxTab;
