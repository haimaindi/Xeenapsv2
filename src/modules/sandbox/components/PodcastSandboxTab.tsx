import React, { useState, useRef, useEffect } from 'react';
import { 
  PlayIcon, 
  PauseIcon, 
  ArrowDownTrayIcon, 
  ArrowPathIcon, 
  SparklesIcon, 
  LanguageIcon, 
  ChatBubbleLeftRightIcon,
  MusicalNoteIcon,
  SpeakerWaveIcon
} from '@heroicons/react/24/outline';
import { UI_TOKENS } from '@ui/styles/tokens';
import { showXeenapsToast } from '@logic/utils/toastUtils';
import { generatePodcastScript, generatePodcastAudio, DialogueTurn, PodcastScript } from '@logic/services/podcastService';

interface PodcastSandboxTabProps {
  initialExtractedText?: string;
}

export const PodcastSandboxTab: React.FC<PodcastSandboxTabProps> = ({ initialExtractedText = '' }) => {
  const [extractedText, setExtractedText] = useState(initialExtractedText);
  const [language, setLanguage] = useState<'id' | 'en'>('id');
  const [style, setStyle] = useState<'casual' | 'academic' | 'debate'>('casual');
  
  // Statuses
  const [isGeneratingScript, setIsGeneratingScript] = useState(false);
  const [isGeneratingAudio, setIsGeneratingAudio] = useState(false);
  
  const [script, setScript] = useState<PodcastScript | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [activeTurnIndex, setActiveTurnIndex] = useState<number | null>(null);

  // Audio Player States
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playbackRate, setPlaybackRate] = useState<number>(1);

  const audioRef = useRef<HTMLAudioElement | null>(null);

  // Sync initial text from parent extracted data
  useEffect(() => {
    if (initialExtractedText) {
      setExtractedText(initialExtractedText);
    }
  }, [initialExtractedText]);

  // Clean audio on unmount or script change
  useEffect(() => {
    return () => {
      if (audioUrl) {
        URL.revokeObjectURL(audioUrl);
      }
    };
  }, [audioUrl]);

  // Phase 1: Generate Script
  const handleGenerateScript = async () => {
    if (!extractedText || !extractedText.trim()) {
      showXeenapsToast('warning', 'Please enter text or run extraction first.');
      return;
    }

    setIsGeneratingScript(true);
    setScript(null);
    setAudioUrl(null);
    setIsPlaying(false);
    setActiveTurnIndex(null);

    try {
      const podcastScript = await generatePodcastScript(extractedText, { language, style });
      setScript(podcastScript);
      showXeenapsToast('success', 'Podcast script generated! Click "Generate Audio" to listen.');
    } catch (err: any) {
      console.error(err);
      showXeenapsToast('error', err.message || 'Failed to generate podcast script.');
    } finally {
      setIsGeneratingScript(false);
    }
  };

  // Phase 2: Generate Full MP3 Audio
  const handleGenerateAudio = async () => {
    if (!script || script.dialogue.length === 0) {
      showXeenapsToast('warning', 'Please generate a podcast script first.');
      return;
    }

    setIsGeneratingAudio(true);
    setAudioUrl(null);
    setIsPlaying(false);

    try {
      const audioBlob = await generatePodcastAudio(script.dialogue);
      const url = URL.createObjectURL(audioBlob);
      setAudioUrl(url);
      showXeenapsToast('success', 'Podcast audio synthesized! You can listen to it now.');
    } catch (err: any) {
      console.error(err);
      showXeenapsToast('error', err.message || 'Failed to synthesize conversation audio.');
    } finally {
      setIsGeneratingAudio(false);
    }
  };

  // Estimate active dialogue turn based on audio time percentage
  // We map the total characters of the script to the audio duration
  const handleTimeUpdate = () => {
    if (!audioRef.current || !script || duration === 0) return;
    const current = audioRef.current.currentTime;
    setCurrentTime(current);

    const percent = current / duration;
    
    // Sum char lengths of turns
    const totalChars = script.dialogue.reduce((sum, d) => sum + d.text.length, 0);
    if (totalChars === 0) return;

    let cumulativeChars = 0;
    let detectedIndex = 0;

    for (let i = 0; i < script.dialogue.length; i++) {
      cumulativeChars += script.dialogue[i].text.length;
      const cumulativePercent = cumulativeChars / totalChars;
      if (percent <= cumulativePercent) {
        detectedIndex = i;
        break;
      }
    }
    setActiveTurnIndex(detectedIndex);
  };

  const handleLoadedMetadata = () => {
    if (audioRef.current) {
      setDuration(audioRef.current.duration);
    }
  };

  const handleAudioEnded = () => {
    setIsPlaying(false);
    setCurrentTime(0);
    setActiveTurnIndex(null);
  };

  const togglePlay = () => {
    if (!audioRef.current || !audioUrl) return;
    if (isPlaying) {
      audioRef.current.pause();
      setIsPlaying(false);
    } else {
      audioRef.current.play().then(() => {
        setIsPlaying(true);
      }).catch(err => {
        console.error('Audio play failed:', err);
      });
    }
  };

  const handlePlaybackRateChange = (rate: number) => {
    setPlaybackRate(rate);
    if (audioRef.current) {
      audioRef.current.playbackRate = rate;
    }
  };

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
  };

  const handleProgressBarChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!audioRef.current) return;
    const val = parseFloat(e.target.value);
    audioRef.current.currentTime = val;
    setCurrentTime(val);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 animate-in fade-in duration-300">
      
      {/* LEFT COLUMN: Input Text & Configuration */}
      <div className="lg:col-span-5 space-y-5">
        
        {/* Card 1: Configuration */}
        <div className={UI_TOKENS.card.base}>
          <div className="flex items-center gap-2 mb-4 border-b border-slate-100 pb-2">
            <SparklesIcon className="w-5 h-5 text-sky-700" />
            <h3 className={UI_TOKENS.typography.h4}>Podcast Studio Configurator</h3>
          </div>

          <div className="space-y-4">
            
            {/* Language */}
            <div>
              <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">
                Pilih Bahasa Studio
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setLanguage('id')}
                  className={`py-2 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                    language === 'id'
                      ? 'bg-sky-50 border-sky-300 text-sky-800 font-extrabold ring-1 ring-sky-300'
                      : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <LanguageIcon className="w-4 h-4" />
                  Bahasa Indonesia
                </button>
                <button
                  type="button"
                  onClick={() => setLanguage('en')}
                  className={`py-2 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                    language === 'en'
                      ? 'bg-sky-50 border-sky-300 text-sky-800 font-extrabold ring-1 ring-sky-300'
                      : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <LanguageIcon className="w-4 h-4" />
                  English Language
                </button>
              </div>
            </div>

            {/* Conversation Style */}
            <div>
              <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">
                Gaya Obrolan Podcast
              </label>
              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={() => setStyle('casual')}
                  className={`py-2 px-1 rounded-xl border text-[11px] font-bold text-center transition-all cursor-pointer ${
                    style === 'casual'
                      ? 'bg-emerald-50 border-emerald-300 text-emerald-800 font-extrabold'
                      : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  Casual & Santai
                </button>
                <button
                  type="button"
                  onClick={() => setStyle('academic')}
                  className={`py-2 px-1 rounded-xl border text-[11px] font-bold text-center transition-all cursor-pointer ${
                    style === 'academic'
                      ? 'bg-amber-50 border-amber-300 text-amber-800 font-extrabold'
                      : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  Mendalam (Akademis)
                </button>
                <button
                  type="button"
                  onClick={() => setStyle('debate')}
                  className={`py-2 px-1 rounded-xl border text-[11px] font-bold text-center transition-all cursor-pointer ${
                    style === 'debate'
                      ? 'bg-rose-50 border-rose-300 text-rose-800 font-extrabold'
                      : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  Debat Kritis
                </button>
              </div>
            </div>

            {/* Source Text Area */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider">
                  Sumber Teks Artikel / Dokumen
                </label>
                {initialExtractedText && (
                  <span className={UI_TOKENS.badge.success}>Teks Terhubung</span>
                )}
              </div>
              <textarea
                value={extractedText}
                onChange={(e) => setExtractedText(e.target.value)}
                placeholder="Tempel naskah riset, rangkuman, atau gunakan hasil ekstraksi file di tab sebelah..."
                rows={8}
                disabled={isGeneratingScript || isGeneratingAudio}
                className={UI_TOKENS.input.textarea}
              />
              <p className="text-[10px] text-slate-400 font-medium mt-1">
                Teks akan disintesis oleh Gemini menjadi naskah podcast interaktif sebelum diubah menjadi audio.
              </p>
            </div>

            {/* Generate Button */}
            <button
              type="button"
              onClick={handleGenerateScript}
              disabled={isGeneratingScript || !extractedText.trim() || isGeneratingAudio}
              className="w-full py-3.5 rounded-xl bg-sky-700 hover:bg-sky-800 disabled:bg-slate-300 text-white font-bold text-xs uppercase tracking-widest shadow-sm flex items-center justify-center gap-2 transition-all cursor-pointer"
            >
              {isGeneratingScript ? (
                <>
                  <ArrowPathIcon className="w-4 h-4 animate-spin" />
                  Merancang Naskah Obrolan...
                </>
              ) : (
                <>
                  <ChatBubbleLeftRightIcon className="w-5 h-5" />
                  Mulai Buat Podcast Script
                </>
              )}
            </button>

          </div>
        </div>

        {/* Info panel */}
        <div className="bg-slate-50 rounded-2xl border border-slate-100 p-4 text-xs space-y-2 leading-relaxed text-slate-600 shadow-inner">
          <p className="font-bold text-slate-800 uppercase tracking-wide text-[10px] flex items-center gap-1">
            <MusicalNoteIcon className="w-3.5 h-3.5 text-slate-600" /> Detail Pengisi Suara (Microsoft Neural):
          </p>
          <ul className="list-disc pl-4 space-y-1 text-slate-500 font-medium">
            <li><strong>Bahasa Indonesia:</strong> Host Gadis (Wanita - Santun, ramah) & Ahli Ardi (Pria - Wibawa, cerdas).</li>
            <li><strong>Bahasa Inggris:</strong> Host Jenny (Wanita - Cepat, ekspresif) & Ahli Guy (Pria - Dalam, mendalam).</li>
          </ul>
        </div>

      </div>

      {/* RIGHT COLUMN: Podcast Studio & Interactive Player */}
      <div className="lg:col-span-7 space-y-6">
        
        {script ? (
          <div className="space-y-6">
            
            {/* Audio Controller Panel */}
            <div className="bg-sky-50/40 rounded-3xl border border-sky-100 p-6 space-y-4 shadow-sm relative overflow-hidden">
              <div className="absolute right-0 top-0 translate-x-12 -translate-y-12 w-48 h-48 rounded-full bg-sky-100/30 blur-2xl pointer-events-none" />
              
              <div className="flex flex-col md:flex-row items-center justify-between gap-4">
                <div>
                  <span className="text-[10px] font-bold text-sky-800 bg-sky-100 px-2.5 py-0.5 rounded-full border border-sky-200 uppercase tracking-widest">
                    EPISODE AKSI BELAJAR
                  </span>
                  <h2 className="text-base md:text-lg font-black text-slate-800 mt-1 uppercase tracking-tight">
                    {script.title}
                  </h2>
                </div>

                {/* Compile Audio Button */}
                {!audioUrl && (
                  <button
                    type="button"
                    onClick={handleGenerateAudio}
                    disabled={isGeneratingAudio}
                    className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 text-white rounded-xl text-xs font-bold uppercase tracking-wider shadow-md flex items-center justify-center gap-1.5 transition-all shrink-0 cursor-pointer"
                  >
                    {isGeneratingAudio ? (
                      <>
                        <ArrowPathIcon className="w-4 h-4 animate-spin" />
                        Sintesis Suara...
                      </>
                    ) : (
                      <>
                        <MusicalNoteIcon className="w-4 h-4" />
                        Generate Audio Podcast
                      </>
                    )}
                  </button>
                )}

                {/* Download audio */}
                {audioUrl && (
                  <a
                    href={audioUrl}
                    download={`${script.title.toLowerCase().replace(/[^a-z0-9]+/g, '_')}.mp3`}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-slate-800 hover:bg-slate-900 text-white rounded-xl text-xs font-bold uppercase tracking-wider shadow-md transition-all shrink-0"
                  >
                    <ArrowDownTrayIcon className="w-4 h-4" />
                    Download MP3
                  </a>
                )}
              </div>

              {/* Native Hidden Audio Element */}
              {audioUrl && (
                <audio
                  ref={audioRef}
                  src={audioUrl}
                  onTimeUpdate={handleTimeUpdate}
                  onLoadedMetadata={handleLoadedMetadata}
                  onEnded={handleAudioEnded}
                />
              )}

              {/* Playback Control Bar */}
              {audioUrl && (
                <div className="space-y-3 pt-3 border-t border-sky-100/50">
                  
                  {/* Progress bar */}
                  <div className="flex items-center gap-3">
                    <span className="text-[10px] text-slate-500 font-mono font-bold">{formatTime(currentTime)}</span>
                    <input
                      type="range"
                      min={0}
                      max={duration || 100}
                      value={currentTime}
                      onChange={handleProgressBarChange}
                      className="flex-1 h-1.5 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-sky-700"
                    />
                    <span className="text-[10px] text-slate-500 font-mono font-bold">{formatTime(duration)}</span>
                  </div>

                  {/* Player Buttons */}
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    
                    {/* Play Rate Speed Switches */}
                    <div className="flex items-center gap-1 bg-white p-1 rounded-xl border border-sky-100/60">
                      {[1, 1.25, 1.5, 2].map((rate) => (
                        <button
                          key={rate}
                          type="button"
                          onClick={() => handlePlaybackRateChange(rate)}
                          className={`px-2.5 py-1 rounded-lg text-[10px] font-extrabold transition-all cursor-pointer ${
                            playbackRate === rate
                              ? 'bg-sky-700 text-white shadow-sm'
                              : 'text-slate-500 hover:text-slate-800'
                          }`}
                        >
                          {rate}x
                        </button>
                      ))}
                    </div>

                    {/* Unified Play button */}
                    <button
                      type="button"
                      onClick={togglePlay}
                      className="w-12 h-12 rounded-full bg-sky-700 hover:bg-sky-800 text-white shadow-md hover:shadow-lg transition-all flex items-center justify-center cursor-pointer transform hover:scale-105 active:scale-95"
                    >
                      {isPlaying ? (
                        <PauseIcon className="w-6 h-6" />
                      ) : (
                        <PlayIcon className="w-6 h-6 translate-x-0.5" />
                      )}
                    </button>

                    {/* Wave visualizer placeholder */}
                    <div className="flex items-center gap-0.5 h-6">
                      {[1, 2, 3, 4, 3, 2, 1, 2, 4, 3, 2, 1].map((h, i) => (
                        <span
                          key={i}
                          className={`w-0.5 rounded-full bg-sky-700 transition-all ${
                            isPlaying ? 'animate-pulse' : 'opacity-40'
                          }`}
                          style={{
                            height: isPlaying ? `${h * 4}px` : '4px',
                            animationDelay: `${i * 0.1}s`
                          }}
                        />
                      ))}
                    </div>

                  </div>
                </div>
              )}
            </div>

            {/* Interactive Chat Transcript Panel */}
            <div className="space-y-3">
              <h3 className="text-xs text-slate-500 font-bold uppercase tracking-wider flex items-center gap-1">
                <ChatBubbleLeftRightIcon className="w-4 h-4 text-slate-400" /> Transkrip Studio Podcast (Live)
              </h3>

              <div className="space-y-3 max-h-[480px] overflow-y-auto pr-2 custom-scrollbar">
                {script.dialogue.map((turn, index) => {
                  const isActive = index === activeTurnIndex;
                  const isHost = turn.speaker === 'Host';

                  return (
                    <div
                      key={index}
                      className={`p-4 rounded-2xl border transition-all duration-300 flex items-start gap-3.5 ${
                        isActive
                          ? 'bg-sky-50 border-sky-300 shadow-md translate-x-1 ring-1 ring-sky-300'
                          : 'bg-white border-slate-100 hover:border-slate-200'
                      }`}
                    >
                      {/* Avatar */}
                      <div className={`w-10 h-10 rounded-xl flex items-center justify-center font-bold text-xs shrink-0 shadow-sm ${
                        isHost 
                          ? 'bg-gradient-to-br from-indigo-500 to-indigo-700 text-white' 
                          : 'bg-gradient-to-br from-amber-500 to-amber-700 text-white'
                      }`}>
                        {isHost ? 'H' : 'E'}
                      </div>

                      {/* Content */}
                      <div className="flex-1 space-y-1">
                        <div className="flex items-center justify-between">
                          <p className={`text-xs font-extrabold tracking-wide uppercase ${
                            isHost ? 'text-indigo-800' : 'text-amber-800'
                          }`}>
                            {isHost ? '🎙️ Host (Gadis/Jenny)' : '🎓 Ahli (Ardi/Guy)'}
                          </p>
                          {isActive && (
                            <span className="text-[9px] font-bold text-sky-800 bg-sky-100 px-2 py-0.5 rounded-md flex items-center gap-1 animate-pulse">
                              <span className="w-1.5 h-1.5 rounded-full bg-sky-600 animate-ping" />
                              Speaking...
                            </span>
                          )}
                        </div>
                        <p className={`text-sm leading-relaxed ${
                          isActive ? 'text-slate-800 font-medium' : 'text-slate-600'
                        }`}>
                          {turn.text}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

          </div>
        ) : (
          <div className="h-[450px] flex flex-col items-center justify-center border-2 border-dashed border-slate-200 bg-slate-50/50 rounded-3xl p-6 text-center">
            <ChatBubbleLeftRightIcon className="w-16 h-16 text-slate-300 mb-3" />
            <p className="text-sm font-bold text-slate-700 uppercase tracking-wider">Studio Podcast Siap</p>
            <p className="text-xs text-slate-400 mt-1.5 max-w-sm leading-relaxed">
              Konfigurasi pilihan bahasa dan tipe obrolan Anda di panel sebelah kiri, kemudian klik tombol **"Mulai Buat Podcast Script"** untuk merancang dialog interaktif secara instan.
            </p>
          </div>
        )}

      </div>

    </div>
  );
};

export default PodcastSandboxTab;
