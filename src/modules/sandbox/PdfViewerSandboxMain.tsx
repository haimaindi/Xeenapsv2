import React, { useState, useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { 
  FileText, 
  Upload, 
  Database, 
  Eye, 
  Layers, 
  Code2, 
  RefreshCw, 
  ArrowLeft,
  BookOpen
} from 'lucide-react';
import { InteractivePdfViewer } from '@modules/pdf-reader/InteractivePdfViewer';
import { PdfAnnotation, LibraryItem } from '@logic/types';
import { fetchLibraryFromSupabase } from '@logic/services/LibrarySupabaseService';
import { createPresignedGetUrl } from '@logic/services/s3StorageService';

// Reliable academic demo PDF for instant 1-click test
const DEMO_PDF_URL = 'https://raw.githubusercontent.com/mozilla/pdf.js/ba2edeae/examples/learning/helloworld.pdf';

export const PdfViewerSandboxMain: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();

  // Source State
  const [activeSource, setActiveSource] = useState<File | string | null>(() => {
    if (location.state?.targetPage) {
      return DEMO_PDF_URL;
    }
    return null;
  });
  const [activeTitle, setActiveTitle] = useState<string>(() => {
    return location.state?.documentTitle || 'Sample Academic Paper (Mozilla PDF.js)';
  });
  const [activeLibraryId, setActiveLibraryId] = useState<string>('sandbox-demo-01');


  // Library Items state for S3 testing
  const [libraryItems, setLibraryItems] = useState<LibraryItem[]>([]);
  const [loadingItems, setLoadingItems] = useState<boolean>(false);
  const [selectedLibraryItem, setSelectedLibraryItem] = useState<LibraryItem | null>(null);

  // Annotations Tracker for Live Inspector
  const [liveAnnotations, setLiveAnnotations] = useState<PdfAnnotation[]>([]);
  const [showInspector, setShowInspector] = useState<boolean>(false);

  // Load Library Items that have PDF documents
  useEffect(() => {
    let isMounted = true;
    const loadLibrary = async () => {
      setLoadingItems(true);
      try {
        const items = await fetchLibraryFromSupabase();
        if (isMounted) {
          const pdfItems = (items || []).filter(it => 
            (it.format || '').toUpperCase() === 'PDF' || 
            (it.fileId && it.fileId.endsWith('.pdf')) ||
            (it.url && it.url.toLowerCase().includes('.pdf'))
          );
          setLibraryItems(pdfItems);
        }
      } catch (err) {
        console.warn('Gagal memuat daftar buku library:', err);
      } finally {
        if (isMounted) setLoadingItems(false);
      }
    };
    loadLibrary();
    return () => { isMounted = false; };
  }, []);

  // Handle Local File Upload
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setActiveSource(file);
      setActiveTitle(file.name);
      setActiveLibraryId(`local-${Date.now()}`);
      setSelectedLibraryItem(null);
    }
  };

  // Handle S3 Library Selection
  const handleSelectLibraryItem = async (item: LibraryItem) => {
    setSelectedLibraryItem(item);
    setActiveTitle(item.title || 'Dokumen S3 Library');
    setActiveLibraryId(item.id);

    // Resolve URL (Presigned S3 GET URL)
    const targetFile = item.fileId || item.url || '';
    if (targetFile) {
      try {
        const presigned = await createPresignedGetUrl(targetFile, 3600);
        setActiveSource(presigned || targetFile);
      } catch {
        setActiveSource(item.url || targetFile);
      }
    }
  };

  // Load Built-in Demo
  const handleLoadDemo = () => {
    setActiveSource(DEMO_PDF_URL);
    setActiveTitle('Sample Academic Paper (Mozilla PDF.js)');
    setActiveLibraryId('sandbox-demo-01');
    setSelectedLibraryItem(null);
  };

  return (
    <div className="flex flex-col h-[calc(100vh-4rem)] w-full overflow-hidden bg-slate-950 text-slate-100">
      {/* If No PDF is Active, Show Source Selector Dashboard */}
      {!activeSource ? (
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 md:p-8 max-w-5xl mx-auto w-full space-y-6">
          {/* Header Banner */}
          <div className="border border-slate-800 bg-slate-900/60 rounded-2xl p-6 shadow-xl space-y-2">
            <div className="flex items-center gap-2 text-amber-400 font-semibold text-xs uppercase tracking-wider">
              <Layers className="w-4 h-4" /> Sandbox Environment
            </div>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-100">
              Interactive PDF Reader & Layering Sandbox
            </h1>
            <p className="text-xs sm:text-sm text-slate-400 leading-relaxed max-w-3xl">
              Uji coba pembacaan PDF interaktif ala Zotero dan Mendeley. Anotasi teks, highlight warna, dan komentar disimpan menggunakan arsitektur non-destructive coordinate layering tanpa mengubah berkas fisik asli di S3.
            </p>
          </div>

          {/* 3 Testing Cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* Card 1: Upload Local File */}
            <div className="border border-slate-800 bg-slate-900 rounded-2xl p-5 flex flex-col justify-between space-y-4 hover:border-slate-700 transition-colors">
              <div className="space-y-2">
                <div className="w-10 h-10 rounded-xl bg-amber-400/10 text-amber-400 flex items-center justify-center">
                  <Upload className="w-5 h-5" />
                </div>
                <h3 className="text-sm font-bold text-slate-100">Uji Berkas PDF Lokal</h3>
                <p className="text-xs text-slate-400">
                  Pilih file PDF dari perangkat lokal Anda untuk menguji rendering canvas, text selection, dan penyimpanan layer secara mandiri.
                </p>
              </div>

              <label className="cursor-pointer block">
                <input 
                  type="file" 
                  accept="application/pdf" 
                  onChange={handleFileUpload} 
                  className="hidden" 
                />
                <span className="w-full inline-flex items-center justify-center gap-2 py-2 px-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs transition-colors">
                  <Upload className="w-3.5 h-3.5" /> Pilih File PDF
                </span>
              </label>
            </div>

            {/* Card 2: Demo Sample */}
            <div className="border border-slate-800 bg-slate-900 rounded-2xl p-5 flex flex-col justify-between space-y-4 hover:border-slate-700 transition-colors">
              <div className="space-y-2">
                <div className="w-10 h-10 rounded-xl bg-emerald-400/10 text-emerald-400 flex items-center justify-center">
                  <FileText className="w-5 h-5" />
                </div>
                <h3 className="text-sm font-bold text-slate-100">Demo Sampel Instan</h3>
                <p className="text-xs text-slate-400">
                  Uji coba instan dengan dokumen sampel bawaan tanpa perlu menyiapkan atau mengunggah berkas baru.
                </p>
              </div>

              <button
                onClick={handleLoadDemo}
                className="w-full inline-flex items-center justify-center gap-2 py-2 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-emerald-400 font-bold text-xs border border-emerald-500/30 transition-colors"
              >
                <Eye className="w-3.5 h-3.5" /> Buka Sampel PDF
              </button>
            </div>

            {/* Card 3: S3 Library Document */}
            <div className="border border-slate-800 bg-slate-900 rounded-2xl p-5 flex flex-col justify-between space-y-4 hover:border-slate-700 transition-colors">
              <div className="space-y-2">
                <div className="w-10 h-10 rounded-xl bg-cyan-400/10 text-cyan-400 flex items-center justify-center">
                  <Database className="w-5 h-5" />
                </div>
                <h3 className="text-sm font-bold text-slate-100">Dokumen Library S3</h3>
                <p className="text-xs text-slate-400">
                  Uji pembacaan dokumen dari Tigris S3 Storage via Presigned URL dan sinkronisasi database PostgreSQL Supabase.
                </p>
              </div>

              <div className="space-y-2">
                {loadingItems ? (
                  <p className="text-xs text-slate-500">Memeriksa database Library...</p>
                ) : libraryItems.length > 0 ? (
                  <select
                    onChange={(e) => {
                      const item = libraryItems.find(it => it.id === e.target.value);
                      if (item) handleSelectLibraryItem(item);
                    }}
                    defaultValue=""
                    className="w-full py-1.5 px-2 bg-slate-800 border border-slate-700 rounded-xl text-xs text-slate-200 focus:outline-none focus:border-amber-400"
                  >
                    <option value="" disabled>Pilih Dokumen Library ({libraryItems.length})</option>
                    {libraryItems.map(it => (
                      <option key={it.id} value={it.id}>
                        {it.title}
                      </option>
                    ))}
                  </select>
                ) : (
                  <p className="text-xs text-slate-500 italic">Belum ada item format PDF di Library</p>
                )}
              </div>
            </div>
          </div>

          {/* Architecture Principles Explanatory Banner */}
          <div className="border border-slate-800 bg-slate-900/40 rounded-2xl p-5 space-y-3">
            <h4 className="text-xs font-bold text-slate-300 uppercase tracking-wider flex items-center gap-2">
              <Code2 className="w-4 h-4 text-amber-400" /> Prinsip Non-Destructive Layering Xeenaps
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs text-slate-400">
              <div className="p-3 rounded-xl bg-slate-900 border border-slate-800">
                <span className="font-semibold text-slate-200 block mb-1">1. Read-Only Physical S3</span>
                File PDF asli tidak pernah ditimpa atau dimutasi byte-nya, menjaga integritas hash, cache browser, dan kuota 4.5 GB.
              </div>
              <div className="p-3 rounded-xl bg-slate-900 border border-slate-800">
                <span className="font-semibold text-slate-200 block mb-1">2. Normalized Rect Ratio</span>
                Koordinat diukur dalam persentase rasio (0.0 s.d 1.0) sehingga highlight tahan terhadap zoom level dan pergantian perangkat.
              </div>
              <div className="p-3 rounded-xl bg-slate-900 border border-slate-800">
                <span className="font-semibold text-slate-200 block mb-1">3. Instant Sync Supabase</span>
                Penyimpanan hanya mengirimkan payload koordinat ringan ke tabel PostgreSQL `library_annotations` dengan relasi CASCADE.
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* PDF Viewer Container Active */
        <div className="flex flex-col flex-1 h-full w-full overflow-hidden">
          {/* Sub-bar for Sandbox controls */}
          <div className="flex items-center justify-between px-4 py-1.5 bg-slate-900 border-b border-slate-800 shrink-0 text-xs">
            <div className="flex items-center gap-2">
              <button
                onClick={() => {
                  setActiveSource(null);
                  setSelectedLibraryItem(null);
                }}
                className="flex items-center gap-1 text-slate-400 hover:text-slate-100 transition-colors font-medium"
              >
                <ArrowLeft className="w-3.5 h-3.5" /> Switch Document
              </button>
              <span className="text-slate-600">|</span>
              <span className="text-slate-300 font-mono truncate max-w-xs sm:max-w-md">
                ID: {activeLibraryId}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() => setShowInspector(!showInspector)}
                className={`flex items-center gap-1 px-2.5 py-1 rounded-lg border font-medium transition-colors ${
                  showInspector 
                    ? 'bg-amber-400/10 border-amber-400 text-amber-400' 
                    : 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'
                }`}
                title="Tampilkan JSON Koordinat Layering Real-Time"
              >
                <Code2 className="w-3.5 h-3.5" />
                <span>Live Layering Inspector ({liveAnnotations.length})</span>
              </button>
            </div>
          </div>

          {/* Interactive Viewer Viewport */}
          <div className="flex flex-1 min-h-0 overflow-hidden relative">
            <div className="flex-1 h-full overflow-hidden">
              <InteractivePdfViewer
                source={activeSource}
                title={activeTitle}
                libraryId={activeLibraryId}
                initialPage={location.state?.targetPage}
                targetQuote={location.state?.targetQuote}
                targetTopic={location.state?.targetTopic}
                onClose={() => {
                  const returnTo = (location.state as any)?.returnTo;
                  if (typeof returnTo === 'string' && returnTo) {
                    navigate(returnTo);
                    return;
                  }
                  setActiveSource(null);
                }}
                onAnnotationChange={(updated) => setLiveAnnotations(updated)}
              />
            </div>

            {/* LIVE LAYERING INSPECTOR DRAWER */}
            {showInspector && (
              <div className="w-80 md:w-96 border-l border-slate-800 bg-slate-900 p-3 flex flex-col shrink-0 animate-in slide-in-from-right-4 duration-200">
                <div className="flex items-center justify-between pb-2 border-b border-slate-800 mb-2">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-200">
                    <Code2 className="w-4 h-4 text-amber-400" />
                    <span>Real-Time Layer JSON</span>
                  </div>
                  <button
                    onClick={() => setShowInspector(false)}
                    className="text-slate-400 hover:text-slate-200 text-xs"
                  >
                    Close
                  </button>
                </div>
                <p className="text-[0.6875rem] text-slate-400 mb-2">
                  Data koordinat berikut tersimpan di database tanpa mengubah berkas PDF asli:
                </p>
                <div className="flex-1 overflow-auto rounded-xl bg-slate-950 p-2 font-mono text-[0.625rem] text-emerald-400 border border-slate-800">
                  <pre>{JSON.stringify(liveAnnotations, null, 2)}</pre>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default PdfViewerSandboxMain;
