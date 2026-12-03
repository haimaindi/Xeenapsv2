import React, { useState } from 'react';
import { 
  Search, 
  Video, 
  ExternalLink, 
  Play, 
  X, 
  Copy, 
  Check, 
  Sparkles, 
  SlidersHorizontal, 
  CheckCircle2, 
  AlertTriangle, 
  Clock, 
  GraduationCap, 
  Tv, 
  Info,
  Layers,
  ArrowRight
} from 'lucide-react';
import { 
  searchYouTubeVideos, 
  DetailedVideoCandidate, 
  YouTubeSearchResult 
} from '@logic/services/youtubeSearchService';
import { showXeenapsToast } from '@logic/utils/toastUtils';

export const YoutubeSearchSandboxMain: React.FC = () => {
  // Query states
  const [queryInput, setQueryInput] = useState('');
  const [keywordsInput, setKeywordsInput] = useState('');
  const [useSynthesizer, setUseSynthesizer] = useState(true);
  
  // Filter states
  const [durationFilter, setDurationFilter] = useState<'all' | 'short' | 'medium' | 'long'>('all');
  const [minScoreFilter, setMinScoreFilter] = useState<number>(0);
  const [embeddableOnly, setEmbeddableOnly] = useState(false);
  const [showAdvancedSettings, setShowAdvancedSettings] = useState(false);

  // Results & Player state
  const [isLoading, setIsLoading] = useState(false);
  const [searchResult, setSearchResult] = useState<YouTubeSearchResult | null>(null);
  const [activeVideoModal, setActiveVideoModal] = useState<DetailedVideoCandidate | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Presets
  const PRESETS = [
    { label: '3Blue1Brown Linear Algebra', query: 'Essence of linear algebra', keywords: 'matrix, vectors' },
    { label: 'MIT Deep Learning', query: 'MIT Introduction to Deep Learning', keywords: 'neural networks, AI' },
    { label: 'StatQuest Machine Learning', query: 'StatQuest Machine Learning fundamentals', keywords: 'statistics, regression' },
    { label: 'Systematic Literature Review', query: 'How to write a systematic literature review PRISMA', keywords: 'methodology, academic' },
    { label: 'Stanford Quantum Physics', query: 'Quantum Mechanics Lecture Stanford', keywords: 'physics, quantum state' }
  ];

  const handlePerformSearch = async (overrideQuery?: string, overrideKeywords?: string) => {
    const targetQuery = (overrideQuery !== undefined ? overrideQuery : queryInput).trim();
    const targetKeywords = overrideKeywords !== undefined ? overrideKeywords : keywordsInput;

    if (!targetQuery) {
      showXeenapsToast('warning', 'Please enter a video keyword or topic first.');
      return;
    }

    setIsLoading(true);

    try {
      const result = await searchYouTubeVideos({
        query: targetQuery,
        synthesizePedagogical: useSynthesizer,
        keywords: targetKeywords
      });

      setSearchResult(result);

      if (result.candidates.length === 0) {
        showXeenapsToast('info', 'No YouTube videos found for that query.');
      } else {
        showXeenapsToast('success', `Found ${result.candidates.length} educational video candidates.`);
      }
    } catch (err) {
      console.error('YouTube search error in sandbox:', err);
      showXeenapsToast('error', 'Failed to process video search.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleCopyEmbedUrl = (embedUrl: string, id: string) => {
    navigator.clipboard.writeText(embedUrl);
    setCopiedId(id);
    showXeenapsToast('success', 'YouTube embed URL copied!');
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleSelectPreset = (preset: typeof PRESETS[0]) => {
    setQueryInput(preset.query);
    setKeywordsInput(preset.keywords);
    handlePerformSearch(preset.query, preset.keywords);
  };

  // Filter candidates
  const filteredCandidates = (searchResult?.candidates || []).filter((c) => {
    // 1. Duration filter
    const durSec = c.durationSeconds;
    if (durationFilter === 'short' && (durSec > 600 || durSec < 60)) return false; // 1-10m
    if (durationFilter === 'medium' && (durSec <= 600 || durSec > 1800)) return false; // 10-30m
    if (durationFilter === 'long' && durSec <= 1800) return false; // >30m

    // 2. Score filter
    if (c.score < minScoreFilter) return false;

    // 3. Embeddable only filter
    if (embeddableOnly && !c.isEmbeddable) return false;

    return true;
  });

  return (
    <div className="w-full min-h-screen bg-white text-gray-800 p-4 md:p-8 space-y-6">
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-[#004A74] to-[#002f4b] rounded-3xl p-6 md:p-8 text-white shadow-xl relative overflow-hidden">
        <div className="relative z-10 max-w-3xl space-y-3">
          <div className="inline-flex items-center gap-2 px-3 py-1 bg-[#FED400] text-[#004A74] rounded-full text-xs font-black uppercase tracking-wider">
            <Tv className="w-3.5 h-3.5" />
            <span>Sandbox Mode</span>
          </div>
          <h1 className="text-2xl md:text-3xl font-black tracking-tight text-white uppercase">
            YouTube Video Search Sandbox
          </h1>
          <p className="text-sm font-medium text-white/80 leading-relaxed">
            Eksplorasi dan uji coba pencarian video edukatif YouTube dengan kueri kustom, sintesis pedagogis otomatis (*anti-slop & anti-shorts*), serta verifikasi izin *iframe oEmbed* secara instan tanpa kunci API eksternal.
          </p>
        </div>
        <div className="absolute right-4 bottom-4 opacity-10 pointer-events-none">
          <Video className="w-48 h-48 text-white" />
        </div>
      </div>

      {/* Preset Buttons */}
      <div className="bg-gray-50 border border-gray-100 rounded-2xl p-4 space-y-2">
        <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-gray-500">
          <Sparkles className="w-4 h-4 text-[#004A74]" />
          <span>Preset Pencarian Cepat (Quick Presets):</span>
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
              <span>Topik / Judul / Kueri Pencarian (Query)</span>
            </label>
            <div className="relative">
              <input
                type="text"
                value={queryInput}
                onChange={(e) => setQueryInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handlePerformSearch();
                }}
                placeholder="Contoh: Quantum Computing Basics, Neural Networks Explained, dll."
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
              placeholder="Contoh: algorithm, math, physics"
              className="w-full px-4 py-3 bg-gray-50 border border-gray-200 rounded-2xl text-sm font-semibold text-[#004A74] placeholder-gray-400 focus:bg-white focus:border-[#004A74] outline-none transition-all"
            />
          </div>
        </div>

        {/* Toggle Controls Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-gray-100">
          <div className="flex flex-wrap items-center gap-4">
            {/* Pedagogical Synthesizer Toggle */}
            <label className="flex items-center gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={useSynthesizer}
                onChange={(e) => setUseSynthesizer(e.target.checked)}
                className="w-4 h-4 text-[#004A74] rounded accent-[#004A74]"
              />
              <span className="text-xs font-bold text-gray-700 flex items-center gap-1">
                <GraduationCap className="w-4 h-4 text-[#004A74]" />
                Sintesis Pedagogis Cerdas (*Clean noise & boost lecture terms*)
              </span>
            </label>

            {/* Advanced Filters Toggle */}
            <button
              type="button"
              onClick={() => setShowAdvancedSettings(!showAdvancedSettings)}
              className="text-xs font-bold text-[#004A74] hover:underline flex items-center gap-1 cursor-pointer"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>{showAdvancedSettings ? 'Sembunyikan Filter' : 'Opsi Filter Tambahan'}</span>
            </button>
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
            <span>{isLoading ? 'Mencari Video...' : 'Cari Video YouTube'}</span>
          </button>
        </div>

        {/* Advanced Filters Expandable Panel */}
        {showAdvancedSettings && (
          <div className="pt-4 border-t border-gray-100 grid grid-cols-1 sm:grid-cols-3 gap-4 animate-in fade-in duration-200">
            {/* Duration Filter */}
            <div className="space-y-1.5">
              <label className="text-xs font-black uppercase tracking-wider text-gray-500 flex items-center gap-1">
                <Clock className="w-3.5 h-3.5 text-[#004A74]" />
                <span>Filter Durasi Video:</span>
              </label>
              <div className="flex gap-1.5 bg-gray-50 p-1 rounded-xl">
                {(['all', 'short', 'medium', 'long'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setDurationFilter(mode)}
                    className={`flex-1 py-1.5 text-xs font-bold uppercase rounded-lg transition-all cursor-pointer ${
                      durationFilter === mode
                        ? 'bg-[#004A74] text-white shadow-sm'
                        : 'text-gray-600 hover:text-black'
                    }`}
                  >
                    {mode === 'all' ? 'Semua' : mode === 'short' ? '3-10m' : mode === 'medium' ? '10-30m' : '>30m'}
                  </button>
                ))}
              </div>
            </div>

            {/* Min Score Filter */}
            <div className="space-y-1.5">
              <label className="text-xs font-black uppercase tracking-wider text-gray-500">
                Skor Kelayakan Minimal: <span className="text-[#004A74]">{minScoreFilter}+</span>
              </label>
              <input
                type="range"
                min="0"
                max="100"
                step="10"
                value={minScoreFilter}
                onChange={(e) => setMinScoreFilter(parseInt(e.target.value, 10))}
                className="w-full accent-[#004A74]"
              />
            </div>

            {/* Embeddable Only Toggle */}
            <div className="flex items-center">
              <label className="flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={embeddableOnly}
                  onChange={(e) => setEmbeddableOnly(e.target.checked)}
                  className="w-4 h-4 text-[#004A74] rounded accent-[#004A74]"
                />
                <span className="text-xs font-bold text-gray-700 flex items-center gap-1">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  Hanya video yang 100% lolos verifikasi embed oEmbed
                </span>
              </label>
            </div>
          </div>
        )}
      </div>

      {/* Query Explanation Banner if searched */}
      {searchResult && (
        <div className="bg-[#004A74]/5 border border-[#004A74]/10 rounded-2xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs">
          <div className="space-y-1">
            <div className="font-bold text-[#004A74] flex items-center gap-2">
              <Info className="w-4 h-4 shrink-0" />
              <span>Kueri yang Dijalankan ke Server:</span>
              <code className="px-2 py-0.5 bg-white border border-[#004A74]/20 rounded-md font-mono text-gray-800">
                {searchResult.effectiveQuery}
              </code>
            </div>
            {searchResult.synthesized && searchResult.rawQuery !== searchResult.effectiveQuery && (
              <p className="text-gray-500 ml-6">
                Kueri asli disintesis untuk memprioritaskan kuliah/tutorial edukasi dan menghindari noise istilah jurnal.
              </p>
            )}
          </div>
          <div className="text-gray-600 font-bold shrink-0">
            Total Ditemukan: <span className="text-[#004A74] font-black">{filteredCandidates.length}</span> dari {searchResult.candidates.length} kandidat
          </div>
        </div>
      )}

      {/* Candidates List / Grid */}
      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 py-6">
          {[...Array(6)].map((_, i) => (
            <div key={i} className="bg-white rounded-3xl border border-gray-100 p-4 space-y-3 animate-pulse shadow-sm">
              <div className="aspect-video bg-gray-200 rounded-2xl w-full" />
              <div className="h-4 bg-gray-200 rounded-md w-3/4" />
              <div className="h-3 bg-gray-200 rounded-md w-1/2" />
              <div className="h-8 bg-gray-200 rounded-xl w-full" />
            </div>
          ))}
        </div>
      ) : filteredCandidates.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredCandidates.map((candidate) => {
            const isHighScore = candidate.score >= 70;
            const isMidScore = candidate.score >= 40 && candidate.score < 70;

            return (
              <div
                key={candidate.videoId}
                className="bg-white rounded-3xl border border-gray-100 overflow-hidden shadow-sm hover:shadow-xl transition-all duration-300 flex flex-col group"
              >
                {/* Thumbnail Container */}
                <div className="relative aspect-video bg-black overflow-hidden cursor-pointer" onClick={() => setActiveVideoModal(candidate)}>
                  <img
                    src={candidate.thumbnailUrl || `https://i.ytimg.com/vi/${candidate.videoId}/hqdefault.jpg`}
                    alt={candidate.title}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                    loading="lazy"
                  />
                  {/* Play Overlay */}
                  <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                    <div className="w-12 h-12 rounded-full bg-[#FED400] text-[#004A74] flex items-center justify-center shadow-lg transform group-hover:scale-110 transition-transform">
                      <Play className="w-6 h-6 fill-current ml-0.5" />
                    </div>
                  </div>

                  {/* Duration Badge */}
                  {candidate.durationFormatted && (
                    <div className="absolute bottom-2 right-2 px-2 py-0.5 bg-black/80 text-white font-mono text-[10px] font-bold rounded-md">
                      {candidate.durationFormatted}
                    </div>
                  )}

                  {/* Embeddable Status Badge */}
                  <div className="absolute top-2 left-2">
                    {candidate.isEmbeddable ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-emerald-500/90 backdrop-blur-sm text-white text-[9px] font-black uppercase rounded-md shadow-sm">
                        <CheckCircle2 className="w-2.5 h-2.5" /> Embed OK
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-amber-500/90 backdrop-blur-sm text-white text-[9px] font-black uppercase rounded-md shadow-sm">
                        <AlertTriangle className="w-2.5 h-2.5" /> Limited Embed
                      </span>
                    )}
                  </div>

                  {/* Score Pill */}
                  <div className="absolute top-2 right-2">
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[9px] font-black uppercase shadow-sm ${
                        isHighScore
                          ? 'bg-[#004A74] text-[#FED400]'
                          : isMidScore
                          ? 'bg-blue-600 text-white'
                          : 'bg-gray-700 text-gray-200'
                      }`}
                    >
                      Score: {candidate.score}
                    </span>
                  </div>
                </div>

                {/* Card Content */}
                <div className="p-5 flex-1 flex flex-col justify-between space-y-3">
                  <div className="space-y-1.5">
                    <h3
                      onClick={() => setActiveVideoModal(candidate)}
                      className="font-bold text-[#004A74] text-sm leading-snug line-clamp-2 hover:text-blue-700 transition-colors cursor-pointer"
                      title={candidate.title}
                    >
                      {candidate.title}
                    </h3>
                    <p className="text-xs font-semibold text-gray-500 flex items-center gap-1">
                      <GraduationCap className="w-3.5 h-3.5 text-gray-400" />
                      <span>{candidate.channelTitle || 'YouTube Creator'}</span>
                    </p>
                    {candidate.description && (
                      <p className="text-[11px] text-gray-400 line-clamp-2 leading-relaxed">
                        {candidate.description}
                      </p>
                    )}
                  </div>

                  {/* Action Buttons */}
                  <div className="pt-3 border-t border-gray-100 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setActiveVideoModal(candidate)}
                      className="flex-1 py-2 bg-[#004A74] text-[#FED400] text-xs font-bold uppercase tracking-wider rounded-xl hover:bg-[#003858] transition-all flex items-center justify-center gap-1.5 cursor-pointer shadow-sm"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                      <span>Putar Video</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleCopyEmbedUrl(candidate.embedUrl, candidate.videoId)}
                      className="p-2 bg-gray-50 border border-gray-200 hover:bg-gray-100 text-[#004A74] rounded-xl transition-all cursor-pointer"
                      title="Salin Embed URL"
                    >
                      {copiedId === candidate.videoId ? (
                        <Check className="w-4 h-4 text-emerald-600" />
                      ) : (
                        <Copy className="w-4 h-4" />
                      )}
                    </button>

                    <a
                      href={`https://www.youtube.com/watch?v=${candidate.videoId}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="p-2 bg-gray-50 border border-gray-200 hover:bg-gray-100 text-[#004A74] rounded-xl transition-all cursor-pointer"
                      title="Buka di YouTube"
                    >
                      <ExternalLink className="w-4 h-4" />
                    </a>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : searchResult ? (
        <div className="bg-gray-50 rounded-3xl p-12 text-center space-y-4 border border-gray-100">
          <div className="w-16 h-16 bg-gray-200 rounded-full flex items-center justify-center mx-auto text-gray-400">
            <Video className="w-8 h-8" />
          </div>
          <div className="space-y-1">
            <h3 className="font-black text-gray-700 text-lg uppercase">Tidak ada video yang cocok</h3>
            <p className="text-xs text-gray-500 max-w-md mx-auto leading-relaxed">
              Coba gunakan kueri yang lebih umum atau sesuaikan filter durasi dan batas skor kelayakan di atas.
            </p>
          </div>
        </div>
      ) : (
        <div className="bg-gray-50/60 rounded-3xl p-12 text-center space-y-4 border border-dashed border-gray-200">
          <div className="w-16 h-16 bg-[#004A74]/10 text-[#004A74] rounded-full flex items-center justify-center mx-auto">
            <Search className="w-8 h-8" />
          </div>
          <div className="space-y-1">
            <h3 className="font-black text-[#004A74] text-lg uppercase">Mulai Eksplorasi YouTube</h3>
            <p className="text-xs text-gray-500 max-w-md mx-auto leading-relaxed">
              Ketikkan topik materi atau pilih salah satu preset di atas untuk menguji pencarian dan pemutaran video YouTube.
            </p>
          </div>
        </div>
      )}

      {/* Active Video Player Modal */}
      {activeVideoModal && (
        <div className="fixed inset-0 z-[1000] flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white rounded-3xl overflow-hidden max-w-3xl w-full shadow-2xl border border-white/20 flex flex-col">
            {/* Modal Header */}
            <div className="px-6 py-4 bg-[#004A74] text-white flex items-center justify-between">
              <div className="flex items-center gap-2 overflow-hidden pr-4">
                <Tv className="w-5 h-5 text-[#FED400] shrink-0" />
                <h3 className="font-bold text-sm truncate">{activeVideoModal.title}</h3>
              </div>
              <button
                type="button"
                onClick={() => setActiveVideoModal(null)}
                className="p-1.5 text-white/70 hover:text-white hover:bg-white/10 rounded-full transition-all cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Video Player Frame */}
            <div className="aspect-video bg-black w-full relative">
              <iframe
                className="w-full h-full"
                src={activeVideoModal.embedUrl}
                title={activeVideoModal.title}
                frameBorder="0"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                allowFullScreen
              />
            </div>

            {/* Playability Notice Banner if Embedding is Disabled by Video Owner */}
            {!activeVideoModal.isEmbeddable && (
              <div className="bg-amber-500/10 border-y border-amber-500/20 px-6 py-3 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-2 text-amber-900 font-medium">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>
                    Pemilik video mematikan izin pemutaran di situs eksternal. Video tetap dapat ditonton langsung di YouTube.
                  </span>
                </div>
                {filteredCandidates.findIndex(c => c.videoId === activeVideoModal.videoId) < filteredCandidates.length - 1 && (
                  <button
                    type="button"
                    onClick={() => {
                      const currentIndex = filteredCandidates.findIndex(c => c.videoId === activeVideoModal.videoId);
                      const nextCandidate = filteredCandidates[currentIndex + 1];
                      if (nextCandidate) {
                        setActiveVideoModal(nextCandidate);
                        showXeenapsToast('info', `Switched to candidate: ${nextCandidate.title.substring(0, 30)}...`);
                      }
                    }}
                    className="px-3 py-1.5 bg-[#004A74] text-[#FED400] font-bold rounded-lg text-xs hover:bg-[#003858] transition-all shrink-0 cursor-pointer shadow-sm"
                  >
                    Putar Rekomendasi Berikutnya &rarr;
                  </button>
                )}
              </div>
            )}

            {/* Modal Info Footer */}
            <div className="p-6 bg-gray-50 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-gray-700">{activeVideoModal.channelTitle}</span>
                  {activeVideoModal.durationFormatted && (
                    <span className="text-xs text-gray-400">• {activeVideoModal.durationFormatted}</span>
                  )}
                  <span className="text-xs font-black text-[#004A74] bg-[#004A74]/10 px-2 py-0.5 rounded-md">
                    Score: {activeVideoModal.score}
                  </span>
                </div>
                <p className="text-[11px] text-gray-400 font-mono">
                  Video ID: {activeVideoModal.videoId}
                </p>
              </div>

              <div className="flex items-center gap-2 w-full md:w-auto">
                <button
                  type="button"
                  onClick={() => handleCopyEmbedUrl(activeVideoModal.embedUrl, activeVideoModal.videoId)}
                  className="flex-1 md:flex-initial px-4 py-2 bg-white border border-gray-200 hover:border-[#004A74] text-[#004A74] text-xs font-bold rounded-xl transition-all flex items-center justify-center gap-1.5 cursor-pointer shadow-sm"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>Salin Embed URL</span>
                </button>
                <a
                  href={`https://www.youtube.com/watch?v=${activeVideoModal.videoId}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 md:flex-initial px-4 py-2 bg-[#004A74] text-[#FED400] text-xs font-bold rounded-xl hover:bg-[#003858] transition-all flex items-center justify-center gap-1.5 cursor-pointer shadow-sm"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Buka di YouTube</span>
                </a>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default YoutubeSearchSandboxMain;
