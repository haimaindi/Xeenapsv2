import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { 
  Sparkles, 
  Image as ImageIcon, 
  Wand2, 
  RefreshCw, 
  Download, 
  Maximize2, 
  Check, 
  Layers, 
  ExternalLink,
  ShieldCheck,
  Copy,
  Key,
  Globe,
  Info
} from 'lucide-react';
import { 
  generateAiImage, 
  enhancePromptWithStyle, 
  convertGeneratedToGalleryItem 
} from '@logic/services/imageGenerationService';
import { getActiveGeminiKey } from '@logic/services/geminiKeyService';
import { getGeminiImageModel } from '@logic/services/aiModelConfigService';
import { 
  ImageAspectRatios, 
  ImageStylePreset, 
  GeneratedImageResult,
  GalleryImageItem
} from '@logic/types/types';
import { showXeenapsToast } from '@logic/utils/toastUtils';

export const ImageGenSandboxMain: React.FC = () => {
  // Mode Tab Selection
  const [sandboxMode, setSandboxMode] = useState<'gemini' | 'horde' | 'pollinations' | 'auto'>('auto');

  // Active Key & Model State Info
  const [activeGeminiLabel, setActiveGeminiLabel] = useState<string>('Memuat Kunci...');
  const [activeGeminiModel, setActiveGeminiModel] = useState<string>('Memuat Model...');

  // AI Horde API Key (Defaults to Anonymous '0000000000')
  const [hordeApiKey, setHordeApiKey] = useState<string>(() => {
    try {
      return localStorage.getItem('xeenaps_horde_api_key') || '';
    } catch {
      return '';
    }
  });

  // Form Inputs
  const [promptInput, setPromptInput] = useState<string>('Arsitektur Transformer Deep Learning dengan mekanisme Attention');
  const [selectedStyle, setSelectedStyle] = useState<ImageStylePreset>('academic');
  const [selectedRatio, setSelectedRatio] = useState<ImageAspectRatios>('1:1');
  const [isSavingToS3, setIsSavingToS3] = useState<boolean>(true);

  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [generationProgress, setGenerationProgress] = useState<string>('');
  const [currentResult, setCurrentResult] = useState<GeneratedImageResult | null>(null);
  const [pinnedGallery, setPinnedGallery] = useState<GalleryImageItem[]>([]);
  const [previewImageUrl, setPreviewImageUrl] = useState<string | null>(null);

  // Quick Preset Prompts
  const PRESET_PROMPTS = [
    { label: 'Diagram Transformer AI', prompt: 'Transformer Neural Network Architecture diagram showing multi-head attention and positional encoding' },
    { label: 'Struktur Sel & Mitokondria', prompt: 'Detailed biological cell cross-section showing mitochondria and organelle structures' },
    { label: 'Model Tata Surya 3D', prompt: 'Isometric 3d render of solar system planets orbiting the sun' },
    { label: 'Alur PRISMA Systematic Review', prompt: 'PRISMA flow diagram for systematic literature review methodology' },
  ];

  useEffect(() => {
    const checkActiveKeyAndModel = async () => {
      const activeObj = await getActiveGeminiKey();
      if (activeObj && activeObj.label) {
        setActiveGeminiLabel(activeObj.label);
      } else if (activeObj && activeObj.key) {
        setActiveGeminiLabel('BYOK Key Terdeteksi');
      } else {
        setActiveGeminiLabel('Bawaan Environment (.env)');
      }

      const model = await getGeminiImageModel();
      setActiveGeminiModel(model || 'Belum Diisi di Spreadsheet');
    };
    checkActiveKeyAndModel();
  }, []);

  const handleSaveHordeApiKey = (val: string) => {
    setHordeApiKey(val);
    try {
      localStorage.setItem('xeenaps_horde_api_key', val.trim());
    } catch {}
  };

  const handleGenerate = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!promptInput.trim()) {
      showXeenapsToast('warning', 'Please enter an image description or prompt first.');
      return;
    }

    setIsGenerating(true);
    setGenerationProgress(
      sandboxMode === 'horde' 
        ? 'Submitting task to image network...' 
        : 'Analyzing prompt & rendering image...'
    );

    try {
      const res = await generateAiImage({
        prompt: promptInput.trim(),
        aspectRatio: selectedRatio,
        style: selectedStyle,
        provider: sandboxMode,
        apiKey: sandboxMode === 'horde' ? (hordeApiKey.trim() || '0000000000') : undefined,
        saveToS3: isSavingToS3
      });

      if (res.status === 'success') {
        setCurrentResult(res);
        showXeenapsToast(
          'success',
          `Image generated successfully (${res.latencyMs}ms)!`
        );
      } else {
        showXeenapsToast('error', res.message || 'Failed to generate image');
      }
    } catch (err: any) {
      showXeenapsToast('error', `System error: ${err?.message || 'Failed to generate image'}`);
    } finally {
      setIsGenerating(false);
      setGenerationProgress('');
    }
  };

  const handlePinToSimulatedLibrary = () => {
    if (!currentResult || !currentResult.imageUrl) return;

    const galleryItem = convertGeneratedToGalleryItem(currentResult);
    if (pinnedGallery.some((g) => g.url === galleryItem.url)) {
      showXeenapsToast('info', 'This image is already pinned to the Simulated Visual Gallery.');
      return;
    }

    setPinnedGallery((prev) => [galleryItem, ...prev]);
    showXeenapsToast('success', 'Image pinned to the Simulated Library Gallery!');
  };

  const handleRemovePin = (id: string) => {
    setPinnedGallery((prev) => prev.filter((item) => item.id !== id));
    showXeenapsToast('info', 'Image pin removed.');
  };

  const handleCopyPrompt = () => {
    const full = enhancePromptWithStyle(promptInput, selectedStyle);
    navigator.clipboard.writeText(full);
    showXeenapsToast('info', 'Enhanced prompt copied to clipboard.');
  };

  return (
    <div className="w-full max-w-6xl mx-auto p-4 md:p-6 space-y-6">
      {/* Header Halaman */}
      <div className="border-b border-slate-200 pb-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <div className="p-2 bg-sky-100 text-sky-800 rounded-xl">
                <Wand2 className="w-5 h-5" />
              </div>
              <h1 className="text-xl md:text-2xl font-bold text-slate-800">
                Sandbox Generasi Gambar AI (Terpisah Engine)
              </h1>
            </div>
            <p className="text-xs md:text-sm text-slate-600 mt-1">
              Uji coba mandiri generasi gambar terpisah antara Google Imagen 3 (BYOK Gemini Key) dan Pollinations FLUX.1 (Tanpa API Key).
            </p>
          </div>

          <div className="flex items-center gap-2">
            <Link
              to="/settings/api-keys"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-lg transition"
            >
              <Key className="w-3.5 h-3.5" /> Kelola Roster BYOK Key
            </Link>
          </div>
        </div>
      </div>

      {/* Selector Mode Engine Terpisah */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3">
        <span className="block text-xs font-bold text-slate-700">
          Pilih Mode Pengujian Engine AI:
        </span>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {/* Mode 1: Google Imagen 3 BYOK */}
          <button
            type="button"
            onClick={() => setSandboxMode('gemini')}
            className={`p-3.5 rounded-xl border text-left transition cursor-pointer flex flex-col justify-between space-y-2 ${
              sandboxMode === 'gemini'
                ? 'border-sky-600 bg-sky-50/80 ring-2 ring-sky-500 shadow-sm'
                : 'border-slate-200 bg-white hover:bg-slate-50'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-amber-500" /> 1. Google Imagen 3
              </span>
              <span className="text-[0.625rem] font-bold bg-sky-600 text-white px-2 py-0.5 rounded-full">
                BYOK Key
              </span>
            </div>
            <p className="text-[0.6875rem] text-slate-600">
              Pengujian mandiri menggunakan Kunci API Gemini yang tersimpan di Roster Supabase / .env.
            </p>
            <div className="text-[0.625rem] text-slate-500 font-mono pt-1 border-t border-slate-200/60 truncate space-y-0.5">
              <div>Kunci: <strong>{activeGeminiLabel}</strong></div>
              <div>Model: <strong className="text-sky-700">{activeGeminiModel}</strong></div>
            </div>
          </button>

          {/* Mode 2: AI Horde (Stable Horde Crowdsourced) */}
          <button
            type="button"
            onClick={() => setSandboxMode('horde')}
            className={`p-3.5 rounded-xl border text-left transition cursor-pointer flex flex-col justify-between space-y-2 ${
              sandboxMode === 'horde'
                ? 'border-purple-600 bg-purple-50/80 ring-2 ring-purple-500 shadow-sm'
                : 'border-slate-200 bg-white hover:bg-slate-50'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                <Layers className="w-4 h-4 text-purple-600" /> 2. AI Horde
              </span>
              <span className="text-[0.625rem] font-bold bg-purple-600 text-white px-2 py-0.5 rounded-full">
                {hordeApiKey.trim() ? 'Custom Key' : 'Anonim (0000)'}
              </span>
            </div>
            <p className="text-[0.6875rem] text-slate-600">
              Crowdsourced GPU SDXL/Flux gratis. Tanpa kartu kredit atau limit kuota 0 Google.
            </p>
            <div className="text-[0.625rem] text-purple-700 font-bold pt-1 border-t border-slate-200/60">
              Status: Jaringan GPU Komunitas
            </div>
          </button>

          {/* Mode 3: Pollinations FLUX.1 (Tanpa Key) */}
          <button
            type="button"
            onClick={() => setSandboxMode('pollinations')}
            className={`p-3.5 rounded-xl border text-left transition cursor-pointer flex flex-col justify-between space-y-2 ${
              sandboxMode === 'pollinations'
                ? 'border-emerald-600 bg-emerald-50/80 ring-2 ring-emerald-500 shadow-sm'
                : 'border-slate-200 bg-white hover:bg-slate-50'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                <Globe className="w-4 h-4 text-emerald-600" /> 3. Pollinations FLUX.1
              </span>
              <span className="text-[0.625rem] font-bold bg-emerald-600 text-white px-2 py-0.5 rounded-full">
                Tanpa API Key
              </span>
            </div>
            <p className="text-[0.6875rem] text-slate-600">
              Pengujian mandiri tanpa memerlukan Kunci API sama sekali (Zero Friction REST).
            </p>
            <div className="text-[0.625rem] text-emerald-700 font-bold pt-1 border-t border-slate-200/60">
              Status: Gratis & Unlimited 24/7
            </div>
          </button>

          {/* Mode 4: Multi-Engine Auto Fallback */}
          <button
            type="button"
            onClick={() => setSandboxMode('auto')}
            className={`p-3.5 rounded-xl border text-left transition cursor-pointer flex flex-col justify-between space-y-2 ${
              sandboxMode === 'auto'
                ? 'border-indigo-600 bg-indigo-50/80 ring-2 ring-indigo-500 shadow-sm'
                : 'border-slate-200 bg-white hover:bg-slate-50'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-indigo-600" /> 4. Otomatis Multi-Engine
              </span>
              <span className="text-[0.625rem] font-bold bg-indigo-600 text-white px-2 py-0.5 rounded-full">
                Auto Fallback
              </span>
            </div>
            <p className="text-[0.6875rem] text-slate-600">
              Prioritas Gemini $\rightarrow$ Pollinations $\rightarrow$ AI Horde.
            </p>
            <div className="text-[0.625rem] text-indigo-700 font-bold pt-1 border-t border-slate-200/60">
              Mode Produksi Paling Stabil
            </div>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Kolom Kiri: Form Generator (5 Cols) */}
        <div className="lg:col-span-5 space-y-5">
          <form onSubmit={handleGenerate} className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <span className="text-sm font-bold text-slate-800 flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-amber-500" /> Kustomisasi Prompt & Gaya
              </span>
              <button
                type="button"
                onClick={handleCopyPrompt}
                className="text-xs text-sky-700 hover:text-sky-800 font-medium flex items-center gap-1 hover:underline cursor-pointer"
                title="Salin Prompt Terenkapsulasi"
              >
                <Copy className="w-3 h-3" /> Salin Prompt Full
              </button>
            </div>

            {/* Banner Mode Aktif */}
            <div className={`p-3 rounded-xl border text-xs flex items-center justify-between ${
              sandboxMode === 'gemini' 
                ? 'bg-sky-50 border-sky-200 text-sky-800' 
                : sandboxMode === 'horde'
                ? 'bg-purple-50 border-purple-200 text-purple-800'
                : sandboxMode === 'pollinations'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-indigo-50 border-indigo-200 text-indigo-800'
            }`}>
              <div className="flex items-center gap-1.5 font-bold">
                <Info className="w-4 h-4 shrink-0" />
                <span>
                  Engine: {
                    sandboxMode === 'gemini' ? 'Google Imagen 3 (BYOK)' :
                    sandboxMode === 'horde' ? 'AI Horde (Stable Diffusion XL / Community GPU)' :
                    sandboxMode === 'pollinations' ? 'Pollinations FLUX.1 (Tanpa Key)' :
                    'Otomatis Multi-Engine'
                  }
                </span>
              </div>
            </div>

            {/* AI Horde Custom API Key Input (Shown when Horde or Auto selected) */}
            {(sandboxMode === 'horde' || sandboxMode === 'auto') && (
              <div className="p-3 bg-purple-50/70 border border-purple-200 rounded-xl space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-purple-900 flex items-center gap-1.5">
                    <Key className="w-3.5 h-3.5 text-purple-700" /> API Key AI Horde (Opsional)
                  </label>
                  <span className="text-[0.625rem] text-purple-700 font-medium">
                    {hordeApiKey.trim() ? 'Key Tersimpan' : 'Fallback: Anonim (0000000000)'}
                  </span>
                </div>
                <input
                  type="text"
                  value={hordeApiKey}
                  onChange={(e) => handleSaveHordeApiKey(e.target.value)}
                  placeholder="Masukkan API Key AI Horde Anda, atau kosongkan untuk anonim..."
                  className="w-full text-xs p-2.5 bg-white border border-purple-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-purple-500 font-mono text-slate-800"
                />
                <p className="text-[0.625rem] text-purple-700">
                  Daftar gratis di <strong>stablehorde.net</strong> untuk prioritas antrean lebih cepat, atau biarkan kosong untuk mode anonim bawaan.
                </p>
              </div>
            )}

            {/* Input Prompt */}
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Deskripsi / Prompt Utama *
              </label>
              <textarea
                rows={3}
                value={promptInput}
                onChange={(e) => setPromptInput(e.target.value)}
                placeholder="Misal: Diagram arsitektur jaringan saraf tiruan Convolutional Neural Network (CNN)..."
                required
                className="w-full text-xs p-3 border border-slate-300 rounded-xl focus:outline-none focus:border-sky-500 resize-none font-medium text-slate-800"
              />
            </div>

            {/* Quick Presets */}
            <div>
              <span className="block text-[0.6875rem] font-bold text-slate-500 uppercase tracking-wider mb-1.5">
                Preset Prompt Cepat
              </span>
              <div className="flex flex-wrap gap-1.5">
                {PRESET_PROMPTS.map((preset, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setPromptInput(preset.prompt)}
                    className="text-[0.6875rem] bg-slate-100 hover:bg-sky-100 hover:text-sky-800 text-slate-700 px-2.5 py-1 rounded-lg transition font-medium cursor-pointer"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Gaya / Preset Visual */}
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Gaya / Preset Visual
              </label>
              <div className="grid grid-cols-2 gap-2">
                {[
                  { id: 'academic', label: 'Ilustrasi Ilmiah' },
                  { id: 'diagram', label: 'Diagram Skematik' },
                  { id: 'realistic', label: 'Fotorealistis 8K' },
                  { id: 'illustration', label: 'Vektor Digital' },
                  { id: '3d-render', label: 'Model 3D Clay' },
                  { id: 'cyberpunk', label: 'Cyberpunk Neon' },
                ].map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => setSelectedStyle(st.id as ImageStylePreset)}
                    className={`text-xs p-2 rounded-xl border text-center transition font-medium cursor-pointer ${
                      selectedStyle === st.id
                        ? 'border-sky-600 bg-sky-50 text-sky-800 font-bold ring-1 ring-sky-500'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {st.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Aspek Rasio */}
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Aspek Rasio
              </label>
              <select
                value={selectedRatio}
                onChange={(e) => setSelectedRatio(e.target.value as ImageAspectRatios)}
                className="w-full text-xs p-2 border border-slate-300 rounded-xl focus:outline-none focus:border-sky-500 bg-white font-medium text-slate-800"
              >
                <option value="1:1">1:1 (Persegi)</option>
                <option value="16:9">16:9 (Layar Lebar)</option>
                <option value="4:3">4:3 (Standar)</option>
                <option value="3:2">3:2 (Fotografi)</option>
                <option value="9:16">9:16 (Vertikal)</option>
              </select>
            </div>

            {/* S3 Storage Sharding Checkbox */}
            <div className="flex items-center gap-2 pt-1 border-t border-slate-100">
              <input
                type="checkbox"
                id="s3StorageCheckbox"
                checked={isSavingToS3}
                onChange={(e) => setIsSavingToS3(e.target.checked)}
                className="rounded border-slate-300 text-sky-600 focus:ring-sky-500 cursor-pointer"
              />
              <label htmlFor="s3StorageCheckbox" className="text-xs text-slate-700 font-medium cursor-pointer">
                Simpan Permanen ke Tigris S3 Node (Immortal Hosting)
              </label>
            </div>

            {/* Submit Button */}
            <button
              type="submit"
              disabled={isGenerating}
              className={`w-full py-2.5 text-white font-bold text-xs rounded-xl shadow-md transition flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer ${
                sandboxMode === 'gemini' 
                  ? 'bg-sky-700 hover:bg-sky-800' 
                  : sandboxMode === 'horde'
                  ? 'bg-purple-700 hover:bg-purple-800'
                  : sandboxMode === 'pollinations'
                  ? 'bg-emerald-700 hover:bg-emerald-800'
                  : 'bg-indigo-700 hover:bg-indigo-800'
              }`}
            >
              {isGenerating ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>{generationProgress || 'Sedang Mengenerate Gambar AI...'}</span>
                </>
              ) : (
                <>
                  <Wand2 className="w-4 h-4" />
                  <span>Uji Generate ({sandboxMode.toUpperCase()})</span>
                </>
              )}
            </button>
          </form>
        </div>

        {/* Kolom Kanan: Hasil Generasi & Preview (7 Cols) */}
        <div className="lg:col-span-7 space-y-5">
          {/* Card Preview Utama */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <span className="text-sm font-bold text-slate-800 flex items-center gap-2">
                <ImageIcon className="w-4 h-4 text-sky-700" /> Pratinjau Hasil Generasi
              </span>
              {currentResult && currentResult.latencyMs && (
                <span className="text-xs text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full font-bold">
                  {currentResult.latencyMs} ms
                </span>
              )}
            </div>

            {isGenerating ? (
              <div className="flex flex-col items-center justify-center py-16 bg-slate-50 rounded-2xl border border-dashed border-slate-300 space-y-3">
                <div className={`p-3 rounded-full animate-bounce ${sandboxMode === 'horde' ? 'bg-purple-100 text-purple-700' : 'bg-sky-100 text-sky-700'}`}>
                  <Wand2 className="w-8 h-8" />
                </div>
                <h3 className="text-sm font-bold text-slate-700">
                  {generationProgress || 'Menganalisis Prompt & Merender Piksel...'}
                </h3>
                <p className="text-xs text-slate-500 max-w-xs text-center">
                  {sandboxMode === 'horde' 
                    ? 'AI Horde mengantrekan permintaan Anda ke GPU sukarelawan komunitas global. Harap tunggu 15-40 detik.' 
                    : 'Engine AI sedang memproses diagram visual Anda. Harap tunggu beberapa detik.'}
                </p>
              </div>
            ) : currentResult && currentResult.imageUrl ? (
              <div className="space-y-4">
                <div className="relative group rounded-2xl overflow-hidden border border-slate-200 bg-slate-900 flex items-center justify-center min-h-[18rem] max-h-[26rem]">
                  <img
                    src={currentResult.imageUrl}
                    alt={currentResult.prompt}
                    className="w-full h-auto max-h-[26rem] object-contain transition duration-300"
                  />

                  {/* Lightbox Zoom & Download Actions Overlay */}
                  <div className="absolute inset-0 bg-slate-900/40 opacity-0 group-hover:opacity-100 transition flex items-center justify-center gap-3 p-4">
                    <button
                      type="button"
                      onClick={() => setPreviewImageUrl(currentResult.imageUrl)}
                      className="p-2.5 bg-white/90 hover:bg-white text-slate-800 rounded-full shadow-lg transition cursor-pointer"
                      title="Perbesar Gambar"
                    >
                      <Maximize2 className="w-5 h-5" />
                    </button>
                    <a
                      href={currentResult.imageUrl}
                      download={`xeenaps_ai_${currentResult.id}.jpg`}
                      target="_blank"
                      rel="noreferrer"
                      className="p-2.5 bg-white/90 hover:bg-white text-slate-800 rounded-full shadow-lg transition cursor-pointer"
                      title="Unduh Berkas Gambar"
                    >
                      <Download className="w-5 h-5" />
                    </a>
                  </div>
                </div>

                {/* Metadata Breakdown */}
                <div className="bg-slate-50 rounded-xl p-3.5 border border-slate-200 space-y-2 text-xs text-slate-700">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-800">Penyedia / Model Terpakai:</span>
                    <span className="bg-sky-100 text-sky-800 font-bold px-2 py-0.5 rounded-md uppercase">
                      {currentResult.provider}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-800">Ukuran & Rasio:</span>
                    <span className="font-mono text-slate-600">
                      {currentResult.width} &times; {currentResult.height} ({currentResult.aspectRatio})
                    </span>
                  </div>
                  <div>
                    <span className="font-bold text-slate-800">Prompt Asli:</span>
                    <p className="text-slate-600 mt-0.5 italic bg-white p-2 rounded border border-slate-200">
                      &quot;{currentResult.prompt}&quot;
                    </p>
                  </div>
                </div>

                {/* Pin Action */}
                <button
                  type="button"
                  onClick={handlePinToSimulatedLibrary}
                  className="w-full py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs rounded-xl shadow-sm transition flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  <span>Tambat ke Galeri Visual simulasi Library</span>
                </button>
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center py-16 bg-slate-50 rounded-2xl border border-dashed border-slate-300 space-y-3">
                <ImageIcon className="w-10 h-10 text-slate-400" />
                <h3 className="text-sm font-bold text-slate-700">Belum Ada Gambar yang Dihasilkan</h3>
                <p className="text-xs text-slate-500 max-w-xs text-center">
                  Pilih mode engine di atas, ketik prompt, lalu klik &quot;Uji Generate&quot;.
                </p>
              </div>
            )}
          </div>

          {/* Simulated Dual Coding Visual Tray */}
          {pinnedGallery.length > 0 && (
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <span className="text-sm font-bold text-slate-800 flex items-center gap-2">
                  <Layers className="w-4 h-4 text-sky-700" /> Galeri Visual Simulasi Dual Coding ({pinnedGallery.length})
                </span>
                <span className="text-xs text-slate-500">Terhubung ke `supportingReferences.images`</span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {pinnedGallery.map((img) => (
                  <div key={img.id} className="relative group rounded-xl overflow-hidden border border-slate-200 bg-slate-100 aspect-square">
                    <img src={img.url} alt={img.title} className="w-full h-full object-cover" />
                    <div className="absolute inset-0 bg-slate-900/60 opacity-0 group-hover:opacity-100 transition p-2 flex flex-col justify-between">
                      <span className="text-[0.625rem] text-white font-medium line-clamp-2">{img.title}</span>
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => setPreviewImageUrl(img.url)}
                          className="p-1 bg-white text-slate-800 rounded-md hover:bg-slate-100 cursor-pointer"
                          title="Perbesar"
                        >
                          <Maximize2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemovePin(img.id)}
                          className="p-1 bg-rose-600 text-white rounded-md hover:bg-rose-700 cursor-pointer"
                          title="Hapus Pin"
                        >
                          &times;
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Lightbox Modal */}
      {previewImageUrl && (
        <div className="fixed inset-0 z-[150] flex items-center justify-center bg-slate-900/80 p-4">
          <div className="relative max-w-4xl w-full max-h-[90vh] bg-slate-900 rounded-2xl overflow-hidden p-2 flex flex-col items-center justify-center">
            <button
              type="button"
              onClick={() => setPreviewImageUrl(null)}
              className="absolute top-4 right-4 z-10 w-8 h-8 rounded-full bg-slate-800/80 hover:bg-slate-700 text-white flex items-center justify-center text-lg cursor-pointer"
            >
              &times;
            </button>
            <img src={previewImageUrl} alt="Lightbox Zoom" className="max-w-full max-h-[82vh] object-contain rounded-xl" />
          </div>
        </div>
      )}
    </div>
  );
};

export default ImageGenSandboxMain;
