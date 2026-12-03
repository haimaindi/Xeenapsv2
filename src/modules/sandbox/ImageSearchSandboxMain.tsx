import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { 
  Search, 
  Image as ImageIcon, 
  ExternalLink, 
  X, 
  Copy, 
  Check, 
  Sparkles, 
  SlidersHorizontal, 
  GraduationCap, 
  Info,
  Layers,
  ArrowRight,
  Pin,
  Trash2,
  Maximize2,
  Globe
} from 'lucide-react';
import { 
  searchImages, 
  ImageCandidate, 
  ImageSearchResult 
} from '@logic/services/imageSearchService';
import { showXeenapsToast } from '@logic/utils/toastUtils';

export const ImageSearchSandboxMain: React.FC = () => {
  // Query states
  const [queryInput, setQueryInput] = useState('');
  const [keywordsInput, setKeywordsInput] = useState('');
  const [useSynthesizer, setUseSynthesizer] = useState(true);
  const [sourceFilter, setSourceFilter] = useState<'all' | 'ddg' | 'wikimedia'>('all');
  
  // Results state
  const [isLoading, setIsLoading] = useState(false);
  const [searchResult, setSearchResult] = useState<ImageSearchResult | null>(null);
  const [activeImageModal, setActiveImageModal] = useState<ImageCandidate | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  
  // Simulated Pinned Images Tray (Demonstrating Dual Coding Theory attachment)
  const [pinnedImages, setPinnedImages] = useState<ImageCandidate[]>([]);

  // Presets
  const PRESETS = [
    { label: 'Deep Learning Transformer', query: 'Transformer Attention Architecture', keywords: 'neural network, deep learning' },
    { label: 'Human Brain Anatomy', query: 'Human Brain Anatomy Lobes', keywords: 'medical, diagram, biology' },
    { label: 'Photosynthesis Cycle', query: 'Photosynthesis Light Reactions Calvin Cycle', keywords: 'chloroplast, biochemistry' },
    { label: 'PRISMA Flow Diagram', query: 'PRISMA 2020 Flow Diagram', keywords: 'systematic literature review, methodology' },
    { label: 'CRISPR Cas9 Mechanism', query: 'CRISPR Cas9 Gene Editing Mechanism', keywords: 'genetics, biotechnology' }
  ];

  const handlePerformSearch = async (overrideQuery?: string, overrideKeywords?: string) => {
    const targetQuery = (overrideQuery !== undefined ? overrideQuery : queryInput).trim();
    const targetKeywords = overrideKeywords !== undefined ? overrideKeywords : keywordsInput;

    if (!targetQuery) {
      showXeenapsToast('warning', 'Please enter an image keyword or topic first.');
      return;
    }

    setIsLoading(true);

    try {
      const result = await searchImages({
        query: targetQuery,
        keywords: targetKeywords,
        source: sourceFilter,
        synthesizeVisual: useSynthesizer,
        limit: 24
      });

      setSearchResult(result);

      if (result.candidates.length === 0) {
        showXeenapsToast('info', 'No images found for that query.');
      } else {
        showXeenapsToast('success', `Found ${result.candidates.length} educational visuals & diagrams.`);
      }
    } catch (err) {
      console.error('Image search error in sandbox:', err);
      showXeenapsToast('error', 'Failed to process image search.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleCopyUrl = (url: string, id: string) => {
    navigator.clipboard.writeText(url);
    setCopiedId(id);
    showXeenapsToast('success', 'Image URL copied!');
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleSelectPreset = (preset: typeof PRESETS[0]) => {
    setQueryInput(preset.query);
    setKeywordsInput(preset.keywords);
    handlePerformSearch(preset.query, preset.keywords);
  };

  const handleTogglePin = (candidate: ImageCandidate) => {
    const isAlreadyPinned = pinnedImages.some(img => img.id === candidate.id || img.url === candidate.url);
    if (isAlreadyPinned) {
      setPinnedImages(prev => prev.filter(img => img.id !== candidate.id && img.url !== candidate.url));
      showXeenapsToast('info', 'Image removed from simulation pin list.');
    } else {
      setPinnedImages(prev => [...prev, { ...candidate, isPinned: true }]);
      showXeenapsToast('success', 'Image pinned permanently! (Dual Coding Ready)');
    }
  };

  return (
    <div className="w-full min-h-screen bg-white text-gray-800 p-4 md:p-8 space-y-6">
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-[#004A74] to-[#002f4b] rounded-3xl p-6 md:p-8 text-white shadow-xl relative overflow-hidden">
        <div className="relative z-10 max-w-3xl space-y-3">
          <div className="inline-flex items-center gap-2 px-3 py-1 bg-[#FED400] text-[#004A74] rounded-full text-xs font-black uppercase tracking-wider">
            <ImageIcon className="w-3.5 h-3.5" />
            <span>Sandbox Mode</span>
          </div>
          <h1 className="text-2xl md:text-3xl font-black tracking-tight text-white uppercase">
            Image Search & Visual Dual Coding Sandbox
          </h1>
          <p className="text-sm font-medium text-white/80 leading-relaxed">
            Uji coba pencarian visual beresolusi tinggi, diagram ilmiah, dan ilustrasi edukatif. Gambar yang dipilih dapat di-pin permanen pada data topik Library agar tidak berganti dan mendukung prinsip non-verbal koding (*Dual Coding Theory*).
          </p>
          <div className="pt-1">
            <Link
              to="/sandbox/image-gen"
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-[#FED400] text-[#004A74] font-black text-xs rounded-xl shadow-md hover:bg-yellow-300 transition"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#004A74]" />
              <span>Generate Gambar Baru dengan AI Copilot</span>
            </Link>
          </div>
        </div>
        <div className="absolute right-4 bottom-4 opacity-10 pointer-events-none">
          <ImageIcon className="w-48 h-48 text-white" />
        </div>
      </div>

      {/* Preset Buttons */}
      <div className="bg-gray-50 border border-gray-100 rounded-2xl p-4 space-y-2">
        <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-gray-500">
          <Sparkles className="w-4 h-4 text-[#004A74]" />
          <span>Preset Visual Ilmiah & Diagram Cepat:</span>
        </div>
        <div className="flex flex-wrap gap-2">
          {PRESETS.map((p, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => handleSelectPreset(p)}
              className="px-3 py-1.5 bg-white border border-gray-200 hover:border-[#004A74] text-xs font-bold text-[#004A74] rounded-xl hover:bg-[#004A74] hover:text-white transition-all shadow-sm flex items-center gap-1.5 cursor-pointer"
            >
              <span>{p.label}</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          ))}
        </div>
      </div>

      {/* Main Search Controls */}
      <div className="bg-white border border-gray-100 rounded-3xl p-6 shadow-sm space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* Query Input */}
          <div className="md:col-span-2 space-y-1.5">
            <label className="text-xs font-black uppercase tracking-wider text-gray-500 flex items-center gap-1.5">
              <Search className="w-3.5 h-3.5 text-[#004A74]" />
              <span>Topik / Kata Kunci Visual (Query)</span>
            </label>
            <div className="relative">
              <input
                type="text"
                value={queryInput}
                onChange={(e) => setQueryInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handlePerformSearch();
                }}
                placeholder="Contoh: Photosynthesis Calvin Cycle, Convolutional Neural Network, Mitosis Stages..."
                className="w-full pl-4 pr-10 py-3 bg-gray-50 border border-gray-200 rounded-2xl text-sm font-semibold text-[#004A74] placeholder-gray-400 focus:bg-white focus:border-[#004A74] outline-none transition-all"
              />
              {queryInput && (
                <button
                  type="button"
                  onClick={() => setQueryInput('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-gray-400 hover:text-gray-600 rounded-full cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          {/* Keywords Input */}
          <div className="space-y-1.5">
            <label className="text-xs font-black uppercase tracking-wider text-gray-500 flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 text-[#004A74]" />
              <span>Kata Kunci Tambahan (Opsional)</span>
            </label>
            <input
              type="text"
              value={keywordsInput}
              onChange={(e) => setKeywordsInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handlePerformSearch();
              }}
              placeholder="Contoh: diagram, architecture, chart"
              className="w-full px-4 py-3 bg-gray-50 border border-gray-200 rounded-2xl text-sm font-semibold text-[#004A74] placeholder-gray-400 focus:bg-white focus:border-[#004A74] outline-none transition-all"
            />
          </div>
        </div>

        {/* Source Provider Tabs & Action Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-gray-100">
          <div className="flex flex-wrap items-center gap-4">
            {/* Source Selector */}
            <div className="flex items-center gap-1 bg-gray-50 p-1 rounded-xl border border-gray-100">
              <button
                type="button"
                onClick={() => setSourceFilter('all')}
                className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                  sourceFilter === 'all'
                    ? 'bg-[#004A74] text-[#FED400] shadow-sm'
                    : 'text-gray-600 hover:text-black'
                }`}
              >
                Semua Sumber (Multi-Provider)
              </button>
              <button
                type="button"
                onClick={() => setSourceFilter('wikimedia')}
                className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                  sourceFilter === 'wikimedia'
                    ? 'bg-[#004A74] text-[#FED400] shadow-sm'
                    : 'text-gray-600 hover:text-black'
                }`}
              >
                Wikimedia (Diagram Ilmiah)
              </button>
              <button
                type="button"
                onClick={() => setSourceFilter('ddg')}
                className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                  sourceFilter === 'ddg'
                    ? 'bg-[#004A74] text-[#FED400] shadow-sm'
                    : 'text-gray-600 hover:text-black'
                }`}
              >
                DuckDuckGo (Web Images)
              </button>
            </div>

            {/* Visual Synthesizer Toggle */}
            <label className="flex items-center gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={useSynthesizer}
                onChange={(e) => setUseSynthesizer(e.target.checked)}
                className="w-4 h-4 text-[#004A74] rounded accent-[#004A74]"
              />
              <span className="text-xs font-bold text-gray-700 flex items-center gap-1">
                <GraduationCap className="w-4 h-4 text-[#004A74]" />
                Sintesis Visual Otomatis (*Fokus diagram & struktur*)
              </span>
            </label>
          </div>

          {/* Search Button */}
          <button
            type="button"
            onClick={() => handlePerformSearch()}
            disabled={isLoading}
            className="px-6 py-3 bg-[#004A74] text-[#FED400] font-black text-xs uppercase tracking-widest rounded-2xl shadow-lg hover:bg-[#003858] active:scale-95 transition-all flex items-center gap-2 disabled:opacity-50 cursor-pointer"
          >
            {isLoading ? (
              <span className="w-4 h-4 border-2 border-[#FED400] border-t-transparent rounded-full animate-spin" />
            ) : (
              <Search className="w-4 h-4" />
            )}
            <span>{isLoading ? 'Mencari Visual...' : 'Cari Gambar & Diagram'}</span>
          </button>
        </div>
      </div>

      {/* Pinned Images Tray (Simulated Dual Coding Shelf) */}
      {pinnedImages.length > 0 && (
        <div className="bg-[#004A74]/5 border-2 border-dashed border-[#004A74]/20 rounded-3xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Pin className="w-4 h-4 text-[#004A74] fill-current" />
              <h3 className="font-black text-sm uppercase tracking-wider text-[#004A74]">
                Gambar Ter-Pin untuk Library Ini ({pinnedImages.length})
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setPinnedImages([])}
              className="text-xs font-bold text-red-500 hover:underline cursor-pointer"
            >
              Lepas Semua Pin
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-3">
            {pinnedImages.map((img) => (
              <div
                key={img.id}
                className="relative rounded-2xl overflow-hidden border border-[#004A74]/20 shadow-sm aspect-video bg-gray-100 group"
              >
                <img
                  src={img.thumbnailUrl || img.url}
                  alt={img.title}
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-1.5 p-1">
                  <button
                    type="button"
                    onClick={() => setActiveImageModal(img)}
                    className="p-1.5 bg-white text-[#004A74] rounded-lg cursor-pointer"
                    title="Zoom"
                  >
                    <Maximize2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleTogglePin(img)}
                    className="p-1.5 bg-red-500 text-white rounded-lg cursor-pointer"
                    title="Hapus Pin"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Search Metadata Banner */}
      {searchResult && (
        <div className="bg-[#004A74]/5 border border-[#004A74]/10 rounded-2xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs">
          <div className="space-y-1">
            <div className="font-bold text-[#004A74] flex items-center gap-2">
              <Info className="w-4 h-4 shrink-0" />
              <span>Kueri Efektif:</span>
              <code className="px-2 py-0.5 bg-white border border-[#004A74]/20 rounded-md font-mono text-gray-800">
                {searchResult.effectiveQuery}
              </code>
            </div>
          </div>
          <div className="text-gray-600 font-bold shrink-0">
            Total Ditemukan: <span className="text-[#004A74] font-black">{searchResult.candidates.length}</span> visual
          </div>
        </div>
      )}

      {/* Image Grid / Candidates */}
      {isLoading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-6 py-6">
          {[...Array(8)].map((_, i) => (
            <div key={i} className="bg-white rounded-3xl border border-gray-100 p-4 space-y-3 animate-pulse shadow-sm">
              <div className="aspect-video bg-gray-200 rounded-2xl w-full" />
              <div className="h-4 bg-gray-200 rounded-md w-3/4" />
              <div className="h-3 bg-gray-200 rounded-md w-1/2" />
            </div>
          ))}
        </div>
      ) : searchResult && searchResult.candidates.length > 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-6">
          {searchResult.candidates.map((candidate) => {
            const isPinned = pinnedImages.some(img => img.id === candidate.id || img.url === candidate.url);

            return (
              <div
                key={candidate.id}
                className="bg-white rounded-3xl border border-gray-100 overflow-hidden shadow-sm hover:shadow-xl transition-all duration-300 flex flex-col group"
              >
                {/* Image Container */}
                <div 
                  className="relative aspect-video bg-gray-100 overflow-hidden cursor-pointer flex items-center justify-center"
                  onClick={() => setActiveImageModal(candidate)}
                >
                  <img
                    src={candidate.thumbnailUrl || candidate.url}
                    alt={candidate.title}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                    loading="lazy"
                  />

                  {/* Provider Badge */}
                  <div className="absolute top-2 left-2">
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-black/60 backdrop-blur-md text-white text-[9px] font-black uppercase rounded-md shadow-sm">
                      <Globe className="w-2.5 h-2.5" />
                      <span>{candidate.provider === 'wikimedia' ? 'Wikimedia' : 'Web Image'}</span>
                    </span>
                  </div>

                  {/* Pin Status Badge */}
                  {isPinned && (
                    <div className="absolute top-2 right-2">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-[#FED400] text-[#004A74] text-[9px] font-black uppercase rounded-md shadow-md">
                        <Pin className="w-2.5 h-2.5 fill-current" />
                        <span>Pinned</span>
                      </span>
                    </div>
                  )}

                  {/* Quick Zoom Overlay */}
                  <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                    <div className="w-10 h-10 rounded-full bg-[#FED400] text-[#004A74] flex items-center justify-center shadow-lg">
                      <Maximize2 className="w-5 h-5" />
                    </div>
                  </div>
                </div>

                {/* Card Content */}
                <div className="p-4 flex-1 flex flex-col justify-between space-y-3">
                  <div className="space-y-1">
                    <h3 
                      onClick={() => setActiveImageModal(candidate)}
                      className="font-bold text-[#004A74] text-xs leading-snug line-clamp-2 hover:text-blue-700 transition-colors cursor-pointer" 
                      title={candidate.title}
                    >
                      {candidate.title}
                    </h3>
                    {candidate.sourceTitle && (
                      <p className="text-[10px] font-semibold text-gray-400 truncate">
                        Sumber: {candidate.sourceTitle}
                      </p>
                    )}
                  </div>

                  {/* Action Buttons */}
                  <div className="pt-2 border-t border-gray-100 flex items-center justify-between gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleTogglePin(candidate)}
                      className={`flex-1 py-1.5 px-2 rounded-xl text-xs font-bold uppercase tracking-wider transition-all flex items-center justify-center gap-1 cursor-pointer shadow-sm ${
                        isPinned
                          ? 'bg-[#FED400] text-[#004A74]'
                          : 'bg-[#004A74] text-[#FED400] hover:bg-[#003858]'
                      }`}
                    >
                      <Pin className={`w-3.5 h-3.5 ${isPinned ? 'fill-current' : ''}`} />
                      <span>{isPinned ? 'Pinned' : 'Pin Gambar'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleCopyUrl(candidate.url, candidate.id)}
                      className="p-1.5 bg-gray-50 border border-gray-200 hover:bg-gray-100 text-[#004A74] rounded-xl transition-all cursor-pointer"
                      title="Salin URL Gambar"
                    >
                      {copiedId === candidate.id ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>

                    {candidate.sourceUrl && (
                      <a
                        href={candidate.sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="p-1.5 bg-gray-50 border border-gray-200 hover:bg-gray-100 text-[#004A74] rounded-xl transition-all cursor-pointer"
                        title="Buka Situs Asli"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : searchResult ? (
        <div className="bg-gray-50 rounded-3xl p-12 text-center space-y-4 border border-gray-100">
          <div className="w-16 h-16 bg-gray-200 rounded-full flex items-center justify-center mx-auto text-gray-400">
            <ImageIcon className="w-8 h-8" />
          </div>
          <div className="space-y-1">
            <h3 className="font-black text-gray-700 text-lg uppercase">Tidak ada gambar yang cocok</h3>
            <p className="text-xs text-gray-500 max-w-md mx-auto leading-relaxed">
              Coba gunakan kueri dalam bahasa Inggris atau ubah opsi penyedia ke Wikimedia / Web Images.
            </p>
          </div>
        </div>
      ) : (
        <div className="bg-gray-50/60 rounded-3xl p-12 text-center space-y-4 border border-dashed border-gray-200">
          <div className="w-16 h-16 bg-[#004A74]/10 text-[#004A74] rounded-full flex items-center justify-center mx-auto">
            <Search className="w-8 h-8" />
          </div>
          <div className="space-y-1">
            <h3 className="font-black text-[#004A74] text-lg uppercase">Mulai Eksplorasi Visual Dual Coding</h3>
            <p className="text-xs text-gray-500 max-w-md mx-auto leading-relaxed">
              Ketikkan topik materi atau pilih salah satu preset di atas untuk mencari diagram, bagan, dan gambar pendukung teori koding ganda.
            </p>
          </div>
        </div>
      )}

      {/* High-Resolution Lightbox Modal */}
      {activeImageModal && (
        <div className="fixed inset-0 z-[1000] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in duration-200">
          <div className="bg-white rounded-3xl overflow-hidden max-w-4xl w-full shadow-2xl border border-white/20 flex flex-col max-h-[90vh]">
            {/* Modal Header */}
            <div className="px-6 py-4 bg-[#004A74] text-white flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2 overflow-hidden pr-4">
                <ImageIcon className="w-5 h-5 text-[#FED400] shrink-0" />
                <h3 className="font-bold text-sm truncate">{activeImageModal.title}</h3>
              </div>
              <button
                type="button"
                onClick={() => setActiveImageModal(null)}
                className="p-1.5 text-white/70 hover:text-white hover:bg-white/10 rounded-full transition-all cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* High-Res Image View */}
            <div className="flex-1 bg-black/90 p-4 flex items-center justify-center overflow-auto min-h-[300px]">
              <img
                src={activeImageModal.url}
                alt={activeImageModal.title}
                className="max-h-[60vh] max-w-full object-contain rounded-xl shadow-lg"
              />
            </div>

            {/* Modal Footer Controls */}
            <div className="p-6 bg-gray-50 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 shrink-0">
              <div className="space-y-1 max-w-md">
                <p className="text-xs font-bold text-[#004A74] line-clamp-2">{activeImageModal.title}</p>
                <div className="flex items-center gap-2 text-[10px] text-gray-400">
                  <span>Provider: {activeImageModal.provider}</span>
                  {activeImageModal.width && activeImageModal.height && (
                    <span>• {activeImageModal.width} &times; {activeImageModal.height}px</span>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2 w-full md:w-auto">
                <button
                  type="button"
                  onClick={() => handleTogglePin(activeImageModal)}
                  className={`flex-1 md:flex-initial px-4 py-2 text-xs font-black uppercase tracking-wider rounded-xl transition-all flex items-center justify-center gap-1.5 cursor-pointer shadow-sm ${
                    pinnedImages.some(img => img.id === activeImageModal.id || img.url === activeImageModal.url)
                      ? 'bg-[#FED400] text-[#004A74]'
                      : 'bg-[#004A74] text-[#FED400] hover:bg-[#003858]'
                  }`}
                >
                  <Pin className="w-3.5 h-3.5" />
                  <span>
                    {pinnedImages.some(img => img.id === activeImageModal.id || img.url === activeImageModal.url)
                      ? 'Lepas Pin'
                      : 'Pin Gambar Ini'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => handleCopyUrl(activeImageModal.url, activeImageModal.id)}
                  className="px-4 py-2 bg-white border border-gray-200 hover:border-[#004A74] text-[#004A74] text-xs font-bold rounded-xl transition-all flex items-center justify-center gap-1.5 cursor-pointer shadow-sm"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>Salin URL</span>
                </button>

                {activeImageModal.sourceUrl && (
                  <a
                    href={activeImageModal.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-4 py-2 bg-white border border-gray-200 hover:border-[#004A74] text-[#004A74] text-xs font-bold rounded-xl transition-all flex items-center justify-center gap-1.5 cursor-pointer shadow-sm"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Sumber</span>
                  </a>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ImageSearchSandboxMain;
