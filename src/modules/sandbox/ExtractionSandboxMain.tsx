import React, { useState, useEffect } from 'react';
import Swal from 'sweetalert2';
import { 
  extractTextFromFile, 
  LocalExtractionResult, 
  scanForIdentifiers 
} from '@logic/services/localExtractorService';
import { 
  CloudArrowUpIcon, 
  ArrowPathIcon, 
  SparklesIcon, 
  CheckCircleIcon,
  DocumentTextIcon,
  ArrowTopRightOnSquareIcon,
  LinkIcon,
  GlobeAltIcon,
  MusicalNoteIcon
} from '@heroicons/react/24/outline';
import { XEENAPS_SWAL_CONFIG } from '@logic/utils/swalUtils';
import { showXeenapsToast } from '@logic/utils/toastUtils';
import { formatStorageBytes, uploadFileToS3Node, StorageUploadResult } from '@logic/services/s3StorageService';
import { extractFromPublicUrl } from '@logic/services/urlDocumentService';
import { scrapeWithScrapingAnt, getActiveScrapingAntKey, checkScrapingAntUsage } from '@logic/services/scrapingAntService';
import { ScrapingAntUsageInfo } from '@logic/types/types';
import { ShieldCheck, Cpu, Key, ExternalLink } from 'lucide-react';
import MindmapSandboxTab from './MindmapSandboxTab';
import PodcastSandboxTab from './components/PodcastSandboxTab';

export const ExtractionSandboxMain: React.FC = () => {
  const [activeSubMenu, setActiveSubMenu] = useState<'extraction' | 'mindmap' | 'podcast'>('extraction');
  const [file, setFile] = useState<File | null>(null);
  const [isExtracting, setIsExtracting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [extractedData, setExtractedData] = useState<LocalExtractionResult | null>(null);
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [creditsCost, setCreditsCost] = useState<number | null>(null);
  const [extractionSource, setExtractionSource] = useState<'FILE' | 'CLOUD_LINK' | 'SCRAPINGANT'>('FILE');

  // S3 Upload Simulation States
  const [isUploadingShard, setIsUploadingShard] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadShardResult, setUploadShardResult] = useState<(StorageUploadResult & { fileSize: number; originalSize?: number }) | null>(null);

  // Cloud Link Input
  const [publicUrlInput, setPublicUrlInput] = useState('');

  // ScrapingAnt Web Extractor States
  const [scrapingAntUrl, setScrapingAntUrl] = useState('');
  const [useBrowser, setUseBrowser] = useState(false);
  const [proxyType, setProxyType] = useState<'datacenter' | 'residential'>('residential');
  const [activeKeyInfo, setActiveKeyInfo] = useState<{ key: string; id: string; label: string } | null>(null);
  const [keyUsage, setKeyUsage] = useState<ScrapingAntUsageInfo | null>(null);

  // Load Active ScrapingAnt Key
  useEffect(() => {
    const loadKey = async () => {
      try {
        const active = await getActiveScrapingAntKey();
        setActiveKeyInfo(active);
        if (active && active.key) {
          const usage = await checkScrapingAntUsage(active.key);
          setKeyUsage(usage);
        }
      } catch (err) {
        console.warn('Sandbox load ScrapingAnt key warning:', err);
      }
    };
    loadKey();
  }, []);

  // Checks if file extension is locally readable/extractable
  const isExtractable = (targetFile: File): boolean => {
    const ext = targetFile.name.split('.').pop()?.toLowerCase();
    return ['pdf', 'docx', 'pptx', 'txt', 'md'].includes(ext || '');
  };

  // 1. Cloud Link Extractor (Google Drive / Docs / Dropbox)
  const handleExtractFromUrl = async () => {
    if (!publicUrlInput.trim()) {
      showXeenapsToast('warning', 'Please enter a public document URL first.');
      return;
    }
    setIsExtracting(true);
    setProgress(15);
    setUploadShardResult(null);
    setExtractedData(null);
    setFile(null);
    setCreditsCost(null);
    setExtractionSource('CLOUD_LINK');
    const start = Date.now();

    try {
      const res = await extractFromPublicUrl(publicUrlInput, undefined, (p) => {
        setProgress(p);
      });

      if (res.status === 'success') {
        const duration = Date.now() - start;
        setLatencyMs(duration);
        setExtractedData({
          text: res.extractedText,
          extractedText: res.extractedText,
          detectedIdentifiers: {
            doi: res.detectedDoi,
            isbn: res.detectedIsbn,
            issn: res.detectedIssn,
            pmid: res.detectedPmid,
            arxivId: res.detectedArxiv,
            imageView: res.imageView
          },
          pageCount: 1,
          wordCount: res.extractedText.trim().split(/\s+/).filter(Boolean).length
        });

        if (res.fileBlob) {
          setFile(new File([res.fileBlob], res.fileName || 'remote_document', { type: res.contentType || 'application/octet-stream' }));
        } else {
          const textBlob = new Blob([res.extractedText], { type: 'text/plain' });
          setFile(new File([textBlob], res.fileName || 'remote_document.txt', { type: 'text/plain' }));
        }

        showXeenapsToast('success', 'Document extracted from public link!');
      } else {
        showXeenapsToast('error', res.message || 'Failed to extract document.');
      }
    } catch (err: any) {
      console.error(err);
      showXeenapsToast('error', err.message || 'An error occurred while extracting the link.');
    } finally {
      setIsExtracting(false);
    }
  };

  // 2. ScrapingAnt Web Article Extractor
  const handleExtractWithScrapingAnt = async () => {
    if (!scrapingAntUrl.trim()) {
      showXeenapsToast('warning', 'Please enter the article website URL to extract.');
      return;
    }

    if (!activeKeyInfo) {
      showXeenapsToast('warning', 'ScrapingAnt API Key is not registered. Please add one in Settings (API Key Manager).');
      return;
    }

    setIsExtracting(true);
    setProgress(20);
    setUploadShardResult(null);
    setExtractedData(null);
    setFile(null);
    setCreditsCost(null);
    setExtractionSource('SCRAPINGANT');

    const progressTimer = setInterval(() => {
      setProgress((prev) => (prev < 90 ? prev + 15 : prev));
    }, 600);

    try {
      const res = await scrapeWithScrapingAnt(scrapingAntUrl.trim(), {
        apiKey: activeKeyInfo.key,
        browser: useBrowser,
        proxyType: proxyType,
      });

      clearInterval(progressTimer);
      setProgress(100);

      if (res.status === 'success' && res.extractedText) {
        setLatencyMs(res.latencyMs || null);
        setCreditsCost(res.creditsCost || (useBrowser ? 10 : 1));

        setExtractedData({
          text: res.extractedText,
          extractedText: res.extractedText,
          detectedIdentifiers: {
            doi: res.detectedIdentifiers?.doi,
            isbn: res.detectedIdentifiers?.isbn,
            issn: res.detectedIdentifiers?.issn,
            pmid: res.detectedIdentifiers?.pmid,
            arxivId: res.detectedIdentifiers?.arxivId,
          },
          pageCount: 1,
          wordCount: res.wordCount || res.extractedText.trim().split(/\s+/).filter(Boolean).length,
        });

        const textBlob = new Blob([res.extractedText], { type: 'text/plain' });
        const cleanName = (res.pageTitle || 'web_scraped_document').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 40);
        setFile(new File([textBlob], `${cleanName}.txt`, { type: 'text/plain' }));

        // Refresh usage credits in background
        if (activeKeyInfo.key) {
          checkScrapingAntUsage(activeKeyInfo.key).then(setKeyUsage).catch(() => {});
        }

        showXeenapsToast('success', `Web scraping succeeded! (${res.creditsCost || (useBrowser ? 10 : 1)} credits used)`);
      } else {
        showXeenapsToast('error', res.message || 'Failed to extract website text via ScrapingAnt.');
      }
    } catch (err: any) {
      clearInterval(progressTimer);
      console.error(err);
      showXeenapsToast('error', err.message || 'An error occurred while running ScrapingAnt.');
    } finally {
      setIsExtracting(false);
    }
  };

  // 3. Local File Upload Change Handler
  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFile = e.target.files?.[0];
    if (!selectedFile) return;

    const limitBytes = 25 * 1024 * 1024; // 25 MB
    if (selectedFile.size > limitBytes) {
      Swal.fire({
        ...XEENAPS_SWAL_CONFIG,
        icon: 'error',
        title: 'FILE TOO LARGE',
        text: `Your file size (${formatStorageBytes(selectedFile.size)}) exceeds the 25 MB maximum limit. Please use the LINK upload option for large files.`
      });
      e.target.value = '';
      return;
    }

    setFile(selectedFile);
    setExtractedData(null);
    setLatencyMs(null);
    setCreditsCost(null);
    setUploadShardResult(null);
    setExtractionSource('FILE');

    if (isExtractable(selectedFile)) {
      Swal.fire({
        ...XEENAPS_SWAL_CONFIG,
        title: 'ANALYZE FILE?',
        text: `Supported format detected for local text extraction (${selectedFile.name.split('.').pop()?.toUpperCase()}). Start data extraction now?`,
        icon: 'question',
        showCancelButton: true,
        confirmButtonText: 'Analyze File',
        cancelButtonText: 'Not Now'
      }).then((result) => {
        if (result.isConfirmed) {
          triggerExtraction(selectedFile);
        } else {
          showXeenapsToast('info', 'File loaded. You can run manual analysis later.');
        }
      });
    } else {
      showXeenapsToast('info', 'This format is classified as Stored Asset-only. Document content cannot be parsed locally.');
    }
  };

  const triggerExtraction = async (targetFile: File) => {
    if (!targetFile) return;
    setIsExtracting(true);
    setProgress(0);
    setUploadShardResult(null);
    setCreditsCost(null);
    setExtractionSource('FILE');
    const start = Date.now();

    try {
      const result = await extractTextFromFile(targetFile, (p) => {
        setProgress(p);
      });
      const end = Date.now();
      
      setExtractedData(result);
      setLatencyMs(end - start);
      showXeenapsToast('success', 'Local extraction completed!');
    } catch (err) {
      console.error(err);
      showXeenapsToast('error', 'Failed to process file extraction.');
    } finally {
      setIsExtracting(false);
    }
  };

  const handleUploadExtractedToStorage = async () => {
    if (!extractedData || !extractedData.text) {
      showXeenapsToast('info', 'No extracted text available to upload.');
      return;
    }

    setIsUploadingShard(true);
    setUploadProgress(0);

    try {
      const blob = new Blob([extractedData.text], { type: 'text/plain;charset=utf-8' });
      const textFileName = `extracted_sandbox_${Date.now()}.txt`;
      const textFile = new File([blob], textFileName, { type: 'text/plain' });

      const result = await uploadFileToS3Node(textFile, null, (p) => {
        setUploadProgress(p);
      });

      if (result && result.status !== 'error') {
        setUploadShardResult({
          ...result,
          fileSize: textFile.size,
          originalSize: file ? file.size : undefined,
        });
        showXeenapsToast('success', 'Extracted text file uploaded to S3 Storage!');
      } else {
        showXeenapsToast('error', 'Failed to upload extracted text shard to storage.');
      }
    } catch (err) {
      console.error(err);
      showXeenapsToast('error', 'An error occurred while uploading to S3.');
    } finally {
      setIsUploadingShard(false);
    }
  };

  const clearSandbox = () => {
    setFile(null);
    setIsExtracting(false);
    setProgress(0);
    setExtractedData(null);
    setLatencyMs(null);
    setCreditsCost(null);
    setIsUploadingShard(false);
    setUploadProgress(0);
    setUploadShardResult(null);
    setPublicUrlInput('');
    setScrapingAntUrl('');
  };

  return (
    <div className="flex-1 p-4 md:p-6 space-y-6 bg-white min-h-screen">
      {/* Page Header with Sub-menu Tabs */}
      <div className="border-b border-gray-100 pb-4 space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h1 className="text-xl md:text-2xl font-black text-slate-800 tracking-tight uppercase">
              Extraction Sandbox & Visual Mind Map
            </h1>
            <p className="text-xs text-slate-500 font-medium mt-1">
              Uji coba ekstraksi dokumen publik cloud, web scraper anti-bot, serta simulasi visual mind mapping interaktif secara aman.
            </p>
          </div>

          {/* Sub-menu Switcher */}
          <div className="flex items-center gap-1.5 p-1 bg-slate-100 rounded-2xl border border-slate-200 self-start md:self-auto shrink-0">
            <button
              type="button"
              onClick={() => setActiveSubMenu('extraction')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                activeSubMenu === 'extraction'
                  ? 'bg-white text-sky-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <DocumentTextIcon className="w-4 h-4" />
              Ekstraksi & Scraper
            </button>

            <button
              type="button"
              onClick={() => setActiveSubMenu('mindmap')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                activeSubMenu === 'mindmap'
                  ? 'bg-sky-700 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <SparklesIcon className="w-4 h-4 text-amber-400" />
              Visual Mind Map Sandbox
              {extractedData?.text && (
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setActiveSubMenu('podcast')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                activeSubMenu === 'podcast'
                  ? 'bg-sky-700 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <MusicalNoteIcon className="w-4 h-4 text-pink-500" />
              Audio Podcast Sandbox
              {extractedData?.text && (
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              )}
            </button>
          </div>
        </div>
      </div>

      {activeSubMenu === 'mindmap' ? (
        <MindmapSandboxTab initialExtractedText={extractedData?.text} />
      ) : activeSubMenu === 'podcast' ? (
        <PodcastSandboxTab initialExtractedText={extractedData?.text} />
      ) : (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Column: Input Panels */}
        <div className="lg:col-span-5 space-y-6">
          
          {/* PANEL 1: ScrapingAnt Web Article Scraper */}
          <div className="bg-sky-50/40 rounded-2xl border border-sky-100 p-5 space-y-4 shadow-sm">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-sky-900 uppercase tracking-wide flex items-center gap-1.5">
                  <GlobeAltIcon className="w-4 h-4 text-sky-700 shrink-0" />
                  Web Scraping Ant (Anti-Bot & JS)
                </h2>
                <p className="text-xs text-slate-500 font-medium mt-0.5">
                  Ekstraksi artikel web umum, portal berita, dan situs berproteksi Cloudflare/CAPTCHA.
                </p>
              </div>

              <span className="bg-sky-100 text-sky-800 text-[10px] font-bold px-2 py-0.5 rounded-full flex items-center gap-1 shrink-0">
                <ShieldCheck className="w-3 h-3" /> ScrapingAnt
              </span>
            </div>

            {/* Active Key Status Badge */}
            {activeKeyInfo ? (
              <div className="bg-white p-2.5 rounded-xl border border-sky-100 text-xs flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <Key className="w-3.5 h-3.5 text-sky-700" />
                  <span className="font-semibold text-slate-700 truncate max-w-[140px]">{activeKeyInfo.label}</span>
                </div>
                {keyUsage && (
                  <span className="text-[11px] font-bold text-emerald-700">
                    {keyUsage.remained_credits.toLocaleString()} / {keyUsage.plan_total_credits.toLocaleString()} Credits
                  </span>
                )}
              </div>
            ) : (
              <div className="bg-amber-50 border border-amber-200 text-amber-800 text-xs rounded-xl p-2.5 flex items-center justify-between">
                <span>API Key ScrapingAnt belum terdaftar</span>
                <a href="#/settings" className="font-bold underline text-amber-900 text-xs">
                  Daftarkan di Settings
                </a>
              </div>
            )}

            {/* Input URL Web */}
            <div className="space-y-3">
              <input
                type="url"
                value={scrapingAntUrl}
                onChange={(e) => setScrapingAntUrl(e.target.value)}
                placeholder="https://example.com/artikel-atau-berita..."
                disabled={isExtracting}
                className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-sky-500 focus:border-sky-500 transition-all font-mono"
              />

              {/* Options: Headless Browser & Proxy Type */}
              <div className="grid grid-cols-2 gap-2 text-xs bg-white p-2.5 rounded-xl border border-sky-100/80">
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={useBrowser}
                    onChange={(e) => setUseBrowser(e.target.checked)}
                    className="rounded border-slate-300 text-sky-600 focus:ring-sky-500"
                  />
                  <span className="text-slate-700 font-medium">Headless Chrome (JS)</span>
                </label>

                <div className="flex items-center justify-end gap-1">
                  <span className="text-slate-500 text-[10px]">Proxy:</span>
                  <select
                    value={proxyType}
                    onChange={(e) => setProxyType(e.target.value as any)}
                    className="text-[11px] bg-slate-50 border border-slate-200 rounded px-1.5 py-0.5 text-slate-700 focus:outline-none"
                  >
                    <option value="datacenter">Datacenter (1-10 credits)</option>
                    <option value="residential">Residential (25 credits)</option>
                  </select>
                </div>
              </div>

              <button
                type="button"
                disabled={isExtracting || !scrapingAntUrl.trim() || !activeKeyInfo}
                onClick={handleExtractWithScrapingAnt}
                className="w-full py-2.5 bg-sky-700 hover:bg-sky-800 disabled:bg-slate-300 text-white rounded-xl text-xs font-bold uppercase tracking-wider shadow-sm flex items-center justify-center gap-2 transition-all cursor-pointer"
              >
                {isExtracting && extractionSource === 'SCRAPINGANT' ? (
                  <>
                    <ArrowPathIcon className="w-4 h-4 animate-spin" />
                    Mengekstrak via ScrapingAnt... {progress}%
                  </>
                ) : (
                  <>
                    <GlobeAltIcon className="w-4 h-4" />
                    Ekstrak Web dengan ScrapingAnt
                  </>
                )}
              </button>
            </div>
          </div>

          {/* PANEL 2: Local File Upload Tester */}
          <div className="bg-slate-50 rounded-2xl border border-slate-100 p-5 space-y-4 shadow-sm">
            <h2 className="text-sm font-bold text-slate-800 uppercase tracking-wide flex items-center gap-1.5">
              <DocumentTextIcon className="w-4 h-4 text-slate-600" />
              Uji Ekstraksi File Lokal (PDF/DOCX/PPTX)
            </h2>
            
            <div className="relative group w-full">
              <label className={`relative flex flex-col items-center justify-center w-full h-36 bg-white border-2 border-dashed ${!file ? 'border-sky-200 hover:border-sky-700' : 'border-sky-700'} rounded-2xl cursor-pointer group transition-all`}>
                {isExtracting && extractionSource === 'FILE' ? (
                  <div className="flex flex-col items-center px-4 text-center">
                    <ArrowPathIcon className="w-8 h-8 text-sky-700 animate-spin mb-2" />
                    <p className="text-xs font-black text-sky-800 uppercase tracking-widest">Parsing File... {progress}%</p>
                    <div className="w-32 bg-slate-100 h-1.5 rounded-full overflow-hidden mt-2">
                      <div className="bg-sky-700 h-full transition-all duration-300" style={{ width: `${progress}%` }} />
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col items-center p-4 text-center">
                    <CloudArrowUpIcon className="w-8 h-8 text-slate-400 group-hover:text-sky-700 transition-colors mb-1.5" />
                    <p className="text-xs font-semibold text-slate-600">
                      {file ? <span className="font-bold text-sky-900">{file.name}</span> : "Klik atau seret file ke sini"}
                    </p>
                    <p className="text-[10px] text-slate-400 font-bold uppercase tracking-wider mt-0.5">
                      PDF, DOCX, PPTX, TXT, MD (Max: 25 MB)
                    </p>
                  </div>
                )}
                <input type="file" className="hidden" onChange={handleFileChange} disabled={isExtracting} />
              </label>

              {file && isExtractable(file) && !isExtracting && (
                <button
                  type="button"
                  onClick={() => triggerExtraction(file)}
                  className="absolute right-3 bottom-3 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold uppercase tracking-wider shadow-md flex items-center gap-1 transition-all cursor-pointer"
                >
                  <SparklesIcon className="w-3.5 h-3.5" />
                  Analisis Ulang
                </button>
              )}
            </div>

            {file && (
              <div className="flex items-center justify-between p-3 bg-white rounded-xl border border-slate-100 text-xs">
                <div>
                  <p className="font-bold text-slate-800 truncate max-w-[200px]">{file.name}</p>
                  <p className="text-slate-500">{formatStorageBytes(file.size)}</p>
                </div>
                <button
                  type="button"
                  onClick={clearSandbox}
                  className="px-2.5 py-1 text-xs font-bold uppercase tracking-wider bg-slate-100 hover:bg-rose-50 hover:text-rose-600 text-slate-500 rounded-lg transition-colors cursor-pointer"
                >
                  Reset
                </button>
              </div>
            )}
          </div>

          {/* PANEL 3: Public Cloud Document Link Tester */}
          <div className="bg-slate-50 rounded-2xl border border-slate-100 p-5 space-y-4 shadow-sm">
            <div>
              <h2 className="text-sm font-bold text-slate-800 uppercase tracking-wide flex items-center gap-1.5">
                <LinkIcon className="w-4 h-4 text-slate-600" />
                Uji Tautan Publik Cloud (Google Drive / Dropbox)
              </h2>
              <p className="text-xs text-slate-500 font-medium mt-0.5">
                Google Drive publik, Google Docs, Slides, atau file langsung PDF/DOCX.
              </p>
            </div>

            <div className="space-y-3">
              <input
                type="url"
                value={publicUrlInput}
                onChange={(e) => setPublicUrlInput(e.target.value)}
                placeholder="https://drive.google.com/file/d/... atau docs.google.com/..."
                disabled={isExtracting}
                className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-sky-500 focus:border-sky-500 transition-all font-mono"
              />
              <button
                type="button"
                disabled={isExtracting || !publicUrlInput.trim()}
                onClick={handleExtractFromUrl}
                className="w-full py-2.5 bg-slate-800 hover:bg-slate-900 disabled:bg-slate-300 text-white rounded-xl text-xs font-bold uppercase tracking-wider shadow-sm flex items-center justify-center gap-2 transition-all cursor-pointer"
              >
                {isExtracting && extractionSource === 'CLOUD_LINK' ? (
                  <>
                    <ArrowPathIcon className="w-4 h-4 animate-spin" />
                    Mengekstrak Tautan Cloud... {progress}%
                  </>
                ) : (
                  <>
                    <LinkIcon className="w-4 h-4" />
                    Ekstrak dari Tautan Cloud
                  </>
                )}
              </button>
            </div>
          </div>
        </div>

        {/* Right Column: Extraction Results Display */}
        <div className="lg:col-span-7 space-y-6">
          {extractedData ? (
            <div className="space-y-6 animate-in fade-in duration-300">
              {/* Metrics Header */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3 bg-emerald-50/50 p-4 rounded-2xl border border-emerald-100">
                <div className="text-center p-1.5">
                  <p className="text-[10px] text-slate-500 font-bold uppercase tracking-wider">Status</p>
                  <p className="text-xs font-bold text-emerald-600 uppercase mt-1 flex items-center justify-center gap-1">
                    <CheckCircleIcon className="w-4 h-4 shrink-0" /> Selesai
                  </p>
                </div>
                <div className="text-center p-1.5 border-l border-emerald-100">
                  <p className="text-[10px] text-slate-500 font-bold uppercase tracking-wider">Waktu Latensi</p>
                  <p className="text-xs font-bold text-slate-800 mt-1">{latencyMs !== null ? `${latencyMs} ms` : '-'}</p>
                </div>
                <div className="text-center p-1.5 border-l border-emerald-100">
                  <p className="text-[10px] text-slate-500 font-bold uppercase tracking-wider">Total Kata</p>
                  <p className="text-xs font-bold text-slate-800 mt-1">{extractedData.wordCount?.toLocaleString() || 0}</p>
                </div>
                <div className="text-center p-1.5 border-l border-emerald-100">
                  <p className="text-[10px] text-slate-500 font-bold uppercase tracking-wider">
                    {creditsCost !== null ? 'Kredit Terpakai' : 'Sumber'}
                  </p>
                  <p className="text-xs font-bold text-sky-800 mt-1">
                    {creditsCost !== null ? `${creditsCost} Credits` : extractionSource}
                  </p>
                </div>
              </div>

              {/* Scanned Identifiers Panel */}
              <div className="bg-slate-50 rounded-2xl border border-slate-100 p-5 space-y-3">
                <h3 className="text-xs text-slate-500 font-bold uppercase tracking-wider">
                  Pengenal Akademik Terdeteksi
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                  <div className="p-3 bg-white rounded-xl border border-slate-100">
                    <p className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">DOI (Digital Object Identifier)</p>
                    <p className="font-bold text-slate-800 mt-0.5 break-all font-mono">
                      {extractedData.detectedIdentifiers?.doi || <span className="text-slate-300 font-sans italic font-normal">Tidak ditemukan</span>}
                    </p>
                  </div>
                  <div className="p-3 bg-white rounded-xl border border-slate-100">
                    <p className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">ISBN (Buku)</p>
                    <p className="font-bold text-slate-800 mt-0.5 break-all font-mono">
                      {extractedData.detectedIdentifiers?.isbn || <span className="text-slate-300 font-sans italic font-normal">Tidak ditemukan</span>}
                    </p>
                  </div>
                  <div className="p-3 bg-white rounded-xl border border-slate-100">
                    <p className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">ISSN (Jurnal)</p>
                    <p className="font-bold text-slate-800 mt-0.5 break-all font-mono">
                      {extractedData.detectedIdentifiers?.issn || <span className="text-slate-300 font-sans italic font-normal">Tidak ditemukan</span>}
                    </p>
                  </div>
                  <div className="p-3 bg-white rounded-xl border border-slate-100">
                    <p className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">arXiv ID / PMID</p>
                    <p className="font-bold text-slate-800 mt-0.5 break-all font-mono">
                      {extractedData.detectedIdentifiers?.arxivId ? `arXiv: ${extractedData.detectedIdentifiers.arxivId}` : 
                       extractedData.detectedIdentifiers?.pmid ? `PMID: ${extractedData.detectedIdentifiers.pmid}` : 
                       <span className="text-slate-300 font-sans italic font-normal">Tidak ditemukan</span>}
                    </p>
                  </div>
                </div>
              </div>

              {/* S3 Storage Shard Upload Simulation Panel */}
              <div className="bg-sky-50/50 rounded-2xl border border-sky-100 p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h3 className="text-xs text-sky-900 font-bold uppercase tracking-wider flex items-center gap-1.5">
                      <CloudArrowUpIcon className="w-4 h-4 text-sky-700 shrink-0" />
                      Simulasi Upload Shard Teks ke S3 Node Storage
                    </h3>
                    <p className="text-[11px] text-slate-500 font-medium mt-0.5">
                      Uji pembungkusan teks hasil ekstraksi menjadi berkas teks ringan (.txt) dan simpan ke S3 Node aktif.
                    </p>
                  </div>

                  {!uploadShardResult && (
                    <button
                      type="button"
                      disabled={isUploadingShard}
                      onClick={handleUploadExtractedToStorage}
                      className="px-3.5 py-2 bg-sky-700 hover:bg-sky-800 disabled:bg-slate-300 text-white rounded-xl text-xs font-bold uppercase tracking-wider shadow-sm flex items-center justify-center gap-1.5 transition-all shrink-0 cursor-pointer"
                    >
                      {isUploadingShard ? (
                        <>
                          <ArrowPathIcon className="w-3.5 h-3.5 animate-spin" />
                          Mengunggah {uploadProgress}%
                        </>
                      ) : (
                        <>
                          <CloudArrowUpIcon className="w-4 h-4" />
                          Upload ke S3 Storage
                        </>
                      )}
                    </button>
                  )}
                </div>

                {uploadShardResult && (
                  <div className="p-4 bg-white rounded-xl border border-sky-100 space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <CheckCircleIcon className="w-5 h-5 text-emerald-600 shrink-0" />
                        <div>
                          <p className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                            Pecahan Teks Berhasil Tersimpan di S3 Node
                          </p>
                          <p className="text-[10px] text-slate-400 font-mono mt-0.5 break-all">
                            ID: {uploadShardResult.fileId}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={handleUploadExtractedToStorage}
                        className="text-[10px] font-bold text-sky-700 hover:underline uppercase tracking-wider shrink-0 cursor-pointer"
                      >
                        Upload Ulang
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2 border-t border-slate-100 text-xs">
                      <div className="p-2 bg-slate-50 rounded-lg">
                        <p className="text-[9px] text-slate-400 font-bold uppercase tracking-wider">Ukuran Teks</p>
                        <p className="text-xs font-bold text-emerald-600 mt-0.5">
                          {formatStorageBytes(uploadShardResult.fileSize)}
                        </p>
                      </div>
                      <div className="p-2 bg-slate-50 rounded-lg">
                        <p className="text-[9px] text-slate-400 font-bold uppercase tracking-wider">Efisiensi Bandwidth</p>
                        <p className="text-xs font-bold text-sky-700 mt-0.5">
                          {uploadShardResult.originalSize ? (
                            `Hemat ${Math.max(0, Math.round((1 - uploadShardResult.fileSize / uploadShardResult.originalSize) * 100))}% vs Asli`
                          ) : (
                            'Ringan (UTF-8)'
                          )}
                        </p>
                      </div>
                      <div className="p-2 bg-slate-50 rounded-lg">
                        <p className="text-[9px] text-slate-400 font-bold uppercase tracking-wider">Target Node</p>
                        <p className="text-xs font-bold text-slate-700 mt-0.5 truncate">
                          {uploadShardResult.provider || 'Tigris S3 Node'}
                        </p>
                      </div>
                    </div>

                    {uploadShardResult.publicOrPresignedUrl && (
                      <div className="pt-2 flex items-center justify-between">
                        <a
                          href={uploadShardResult.publicOrPresignedUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-3 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-lg text-xs font-bold uppercase tracking-wider transition-colors"
                        >
                          <ArrowTopRightOnSquareIcon className="w-3.5 h-3.5" />
                          Buka / Unduh File Teks (.txt)
                        </a>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Parsed Full Text Box */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <h3 className="text-xs text-slate-500 font-bold uppercase tracking-wider">
                      Parsed Txt Output (Full Text)
                    </h3>
                    {extractedData.text && (
                      <span className="text-[10px] font-bold text-sky-700 bg-sky-50 px-2.5 py-0.5 rounded-full border border-sky-200">
                        Total: {extractedData.text.length.toLocaleString()} Karakter
                      </span>
                    )}
                  </div>

                  {extractedData.text && (
                    <button
                      type="button"
                      onClick={() => setActiveSubMenu('mindmap')}
                      className="inline-flex items-center gap-1.5 px-3 py-1 bg-sky-700 hover:bg-sky-800 text-white text-xs font-bold rounded-xl transition-all shadow-sm cursor-pointer"
                    >
                      <SparklesIcon className="w-3.5 h-3.5 text-amber-300" />
                      Visualisasikan Mind Map &rarr;
                    </button>
                  )}
                </div>
                <div className="relative">
                  <textarea
                    readOnly
                    className="w-full h-80 p-4 bg-slate-900 text-sky-400 font-mono text-xs rounded-2xl border border-slate-800 focus:outline-none resize-none custom-scrollbar shadow-inner leading-relaxed"
                    value={extractedData.text || '// Tidak ada data teks yang terurai.'}
                  />
                </div>
              </div>
            </div>
          ) : (
            <div className="h-96 flex flex-col items-center justify-center border-2 border-dashed border-slate-200 bg-slate-50/50 rounded-3xl p-6 text-center">
              <DocumentTextIcon className="w-12 h-12 text-slate-300 mb-2" />
              <p className="text-sm font-bold text-slate-700 uppercase tracking-wider">Menunggu Eksekusi Ekstraksi</p>
              <p className="text-xs text-slate-400 mt-1 max-w-sm">
                Pilih opsi ekstraksi di panel kiri (Web ScrapingAnt, Upload File Lokal, atau Tautan Cloud) untuk menguji penguraian teks dan pengenal akademik secara instan.
              </p>
            </div>
          )}
        </div>
      </div>
      )}
    </div>
  );
};

export default ExtractionSandboxMain;
