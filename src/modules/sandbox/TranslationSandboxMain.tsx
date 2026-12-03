import React, { useState } from 'react';
import { 
  Languages, 
  RefreshCw, 
  Copy, 
  Trash2, 
  Check, 
  Info, 
  BookOpen, 
  ArrowRightLeft, 
  HelpCircle 
} from 'lucide-react';
import { 
  translateText, 
  SUPPORTED_LANGUAGES, 
  sanitizePdfTextForTranslation 
} from '@logic/services/translationService';
import { showXeenapsToast } from '@logic/utils/toastUtils';

export const TranslationSandboxMain: React.FC = () => {
  const [inputText, setInputText] = useState<string>(
    'The transformer is a deep learning model that adopts the mechanism of self-attention, differentially weighting the significance of each part of the input data. It is used primarily in the fields of natural language processing.'
  );
  const [sourceLang, setSourceLang] = useState<string>('auto');
  const [targetLang, setTargetLang] = useState<string>('id');
  const [isSanitizing, setIsSanitizing] = useState<boolean>(true);
  
  const [isTranslating, setIsTranslating] = useState<boolean>(false);
  const [translatedResult, setTranslatedResult] = useState<string>('');
  const [activeEngine, setActiveEngine] = useState<string>('');
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [hasCopied, setHasCopied] = useState<boolean>(false);

  const PRESET_ACADEMIC_TEXTS = [
    {
      label: 'Struktur Jurnal (Abstrak)',
      text: 'Recent advances in generative adversarial networks have shown promising results in image synthesis. However, the application of such models to highly specialized scientific domains, such as medical radiography or architectural blueprints, remains largely unexplored due to data sparsity constraints.'
    },
    {
      label: 'Kutipan Teori (LaTeX)',
      text: 'According to the theory of relativity, the mass-energy equivalence is formulated by the equation E = mc^2, where E represents energy, m represents mass, and c is the constant speed of light in a vacuum.'
    },
    {
      label: 'Teks PDF Berantakan (Newline)',
      text: 'We proposed an end-to-end \nframework that optimizes \nmulti-task learning across \ndiverse scholarly publication \ndatabases.'
    }
  ];

  const handleTranslate = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!inputText.trim()) {
      showXeenapsToast('warning', 'Please enter the text to translate first.');
      return;
    }

    setIsTranslating(true);
    setTranslatedResult('');
    setActiveEngine('');
    const startTime = performance.now();

    try {
      const textToTranslate = isSanitizing 
        ? sanitizePdfTextForTranslation(inputText) 
        : inputText;

      const result = await translateText({
        text: textToTranslate,
        sourceLang,
        targetLang
      });

      const endTime = performance.now();
      setLatencyMs(Math.round(endTime - startTime));

      if (result.success) {
        setTranslatedResult(result.translatedText);
        setActiveEngine(result.engineUsed);
        showXeenapsToast('success', 'Translation completed successfully!');
      } else {
        showXeenapsToast('error', result.error || 'Failed to translate text.');
      }
    } catch (err: any) {
      showXeenapsToast('error', `System error: ${err?.message || 'Failed to translate'}`);
    } finally {
      setIsTranslating(false);
    }
  };

  const handleSwapLanguages = () => {
    if (sourceLang === 'auto') {
      showXeenapsToast('info', 'Cannot swap languages when source is set to Auto Detect.');
      return;
    }
    const temp = sourceLang;
    setSourceLang(targetLang);
    setTargetLang(temp);
  };

  const handleCopyTranslation = () => {
    if (!translatedResult) return;
    navigator.clipboard.writeText(translatedResult);
    setHasCopied(true);
    showXeenapsToast('success', 'Translated text copied to clipboard.');
    setTimeout(() => setHasCopied(false), 2000);
  };

  const handleClear = () => {
    setInputText('');
    setTranslatedResult('');
    setActiveEngine('');
    setLatencyMs(null);
  };

  return (
    <div className="w-full max-w-6xl mx-auto p-4 md:p-6 space-y-6 bg-white min-h-[80vh]">
      {/* Header Halaman */}
      <div className="border-b border-slate-200 pb-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <div className="p-2 bg-sky-100 text-sky-800 rounded-xl">
                <Languages className="w-5 h-5" />
              </div>
              <h1 className="text-xl md:text-2xl font-bold text-slate-800">
                Sandbox Uji Coba Translasi Multi Bahasa (Bebas Token)
              </h1>
            </div>
            <p className="text-xs md:text-sm text-slate-600 mt-1">
              Uji coba penerjemah teks multi bahasa gratis, stabil, dan andal menggunakan arsitektur Multi-Engine Auto Fallback (Google Translate & Lingva).
            </p>
          </div>
        </div>
      </div>

      {/* Info Banner */}
      <div className="bg-sky-50 border border-sky-100 rounded-2xl p-4 flex gap-3 text-xs text-sky-900 leading-relaxed">
        <Info className="w-4 h-4 text-sky-700 shrink-0 mt-0.5" />
        <div className="space-y-1">
          <p className="font-bold">Informasi Strategi Translasi Bebas Kuota Token:</p>
          <p>
            Modul ini menggunakan **Multi-Engine Routing** untuk menghindari penggunaan token Gemini AI untuk urusan penerjemahan biasa. Pertama-tama request akan dikirim ke Google Translate GTX Endpoint (sangat cepat, andal, bebas CORS), dan jika mendeteksi adanya kendala jaringan, otomatis akan berpindah (*auto-fallback*) ke Lingva Translate API utama dan sekundernya secara aman tanpa menginterupsi pengguna.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Kolom Kiri: Input (6 Cols) */}
        <div className="lg:col-span-6 space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 lg:p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <span className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                <BookOpen className="w-4 h-4 text-sky-700" /> Teks Sumber
              </span>
              <button
                type="button"
                onClick={handleClear}
                className="text-xs text-rose-600 hover:text-rose-700 font-bold flex items-center gap-1 cursor-pointer"
                title="Bersihkan Teks"
              >
                <Trash2 className="w-3.5 h-3.5" /> Reset
              </button>
            </div>

            {/* Quick Presets */}
            <div>
              <span className="block text-[0.6875rem] font-bold text-slate-500 uppercase tracking-wider mb-2">
                Gunakan Contoh Teks Akademik:
              </span>
              <div className="flex flex-wrap gap-1.5">
                {PRESET_ACADEMIC_TEXTS.map((preset, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      setInputText(preset.text);
                      setTranslatedResult('');
                    }}
                    className="text-[0.6875rem] bg-slate-100 hover:bg-sky-100 hover:text-sky-800 text-slate-700 px-2.5 py-1.5 rounded-lg transition font-semibold cursor-pointer"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Selector Bahasa */}
            <div className="flex items-center gap-2">
              <div className="flex-1">
                <label className="block text-[0.6875rem] font-bold text-slate-500 uppercase tracking-wider mb-1">
                  Dari Bahasa
                </label>
                <select
                  value={sourceLang}
                  onChange={(e) => setSourceLang(e.target.value)}
                  className="w-full text-xs p-2.5 border border-slate-200 rounded-xl focus:outline-none focus:border-sky-500 bg-white font-semibold text-slate-800"
                >
                  {SUPPORTED_LANGUAGES.map((lang) => (
                    <option key={lang.code} value={lang.code}>
                      {lang.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="pt-5">
                <button
                  type="button"
                  onClick={handleSwapLanguages}
                  disabled={sourceLang === 'auto'}
                  className="p-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-600 active:scale-95 transition disabled:opacity-40 cursor-pointer"
                  title="Tukar Bahasa"
                >
                  <ArrowRightLeft className="w-4 h-4" />
                </button>
              </div>

              <div className="flex-1">
                <label className="block text-[0.6875rem] font-bold text-slate-500 uppercase tracking-wider mb-1">
                  Ke Bahasa
                </label>
                <select
                  value={targetLang}
                  onChange={(e) => setTargetLang(e.target.value)}
                  className="w-full text-xs p-2.5 border border-slate-200 rounded-xl focus:outline-none focus:border-sky-500 bg-white font-semibold text-slate-800"
                >
                  {SUPPORTED_LANGUAGES.filter(l => l.code !== 'auto').map((lang) => (
                    <option key={lang.code} value={lang.code}>
                      {lang.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Text Input */}
            <div>
              <textarea
                rows={8}
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                placeholder="Ketik atau tempel paragraf/teks jurnal ilmiah Anda di sini..."
                className="w-full text-xs p-3 border border-slate-200 rounded-xl focus:outline-none focus:border-sky-500 focus:ring-1 focus:ring-sky-500 text-slate-800 font-medium leading-relaxed resize-none"
              />
              <div className="flex items-center justify-between text-[0.6875rem] text-slate-400 mt-1 font-semibold">
                <span>Panjang Karakter: {inputText.length}</span>
                <span>Batas Rekomendasi per Request: ~5.000 Karakter</span>
              </div>
            </div>

            {/* Sanitization Checklist */}
            <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
              <input
                type="checkbox"
                id="isSanitizing"
                checked={isSanitizing}
                onChange={(e) => setIsSanitizing(e.target.checked)}
                className="rounded border-slate-300 text-sky-600 focus:ring-sky-500 cursor-pointer"
              />
              <label htmlFor="isSanitizing" className="text-xs text-slate-700 font-bold cursor-pointer flex items-center gap-1" title="Mengganti baris baru (\n) menjadi spasi biasa agar kalimat tidak rusak saat diterjemahkan">
                Sanitasi & Bersihkan Format Teks Terpotong (Rekomendasi Copy-Paste PDF)
                <HelpCircle className="w-3 h-3 text-slate-400" />
              </label>
            </div>

            {/* Submit Button */}
            <button
              type="button"
              onClick={() => handleTranslate()}
              disabled={isTranslating || !inputText.trim()}
              className="w-full py-3 bg-[#004A74] hover:bg-[#003c5e] text-[#FED400] font-black text-xs uppercase tracking-wider rounded-xl shadow-md transition flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
            >
              {isTranslating ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin text-[#FED400]" />
                  <span>Sedang Menerjemahkan...</span>
                </>
              ) : (
                <>
                  <Languages className="w-4 h-4 text-[#FED400]" />
                  <span>Mulai Terjemahkan</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Kolom Kanan: Output (6 Cols) */}
        <div className="lg:col-span-6 space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 lg:p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <span className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                <Languages className="w-4 h-4 text-emerald-700" /> Hasil Terjemahan
              </span>
              
              {translatedResult && (
                <button
                  type="button"
                  onClick={handleCopyTranslation}
                  className="text-xs text-sky-700 hover:text-sky-800 font-bold flex items-center gap-1 cursor-pointer"
                >
                  {hasCopied ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                      <span className="text-emerald-600">Berhasil Disalin!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Salin Terjemahan</span>
                    </>
                  )}
                </button>
              )}
            </div>

            {/* Translation Output Container */}
            {isTranslating ? (
              <div className="flex flex-col items-center justify-center py-20 space-y-3 bg-slate-50 border border-dashed border-slate-200 rounded-2xl">
                <RefreshCw className="w-8 h-8 text-sky-600 animate-spin" />
                <h3 className="text-sm font-bold text-slate-700">Menghubungi Engine Translasi...</h3>
                <p className="text-xs text-slate-500 text-center max-w-xs px-4">
                  Sistem sedang menjalankan request translasi Anda dan melakukan validasi kelayakan format.
                </p>
              </div>
            ) : translatedResult ? (
              <div className="space-y-4">
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 font-medium leading-relaxed min-h-[12.5rem] whitespace-pre-wrap select-text">
                  {translatedResult}
                </div>

                {/* Metadata Output */}
                <div className="grid grid-cols-2 gap-3 text-xs bg-slate-50 border border-slate-100 rounded-xl p-3">
                  <div>
                    <span className="text-slate-400 font-bold block uppercase text-[0.625rem]">Engine Terpakai</span>
                    <span className="font-bold text-slate-700 flex items-center gap-1">
                      <span className="inline-block w-2 h-2 rounded-full bg-emerald-500"></span>
                      {activeEngine}
                    </span>
                  </div>
                  {latencyMs !== null && (
                    <div>
                      <span className="text-slate-400 font-bold block uppercase text-[0.625rem]">Waktu Latensi</span>
                      <span className="font-mono font-bold text-slate-700">{latencyMs} ms</span>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center py-24 space-y-3 bg-slate-50 border border-dashed border-slate-200 rounded-2xl text-slate-400">
                <Languages className="w-10 h-10 text-slate-300" />
                <h3 className="text-sm font-bold text-slate-700">Belum Ada Hasil Terjemahan</h3>
                <p className="text-xs text-slate-500 text-center max-w-xs px-4">
                  Silakan sesuaikan teks di kolom kiri, lalu klik &quot;Mulai Terjemahkan&quot;.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default TranslationSandboxMain;
