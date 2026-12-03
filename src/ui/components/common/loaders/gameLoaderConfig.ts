export type LoaderGameType = 'flappy' | 'snake';

export type GameLoaderMode =
  | 'insights'
  | 'outline'
  | 'subchapter'
  | 'audio'
  | 'mindmap'
  | 'concept-image'
  | 'concept-video'
  | 'questions'
  | 'brainstorming'
  | 'quote-finder'
  | 'literature-review';

export const GAME_LOADER_STATUS_MESSAGES: Record<GameLoaderMode, string[]> = {
  insights: [
    'Connecting...',
    'Checking availability...',
    'Trying optimal pathway...',
    'Analyzing document passages...',
    'Synthesizing summary & evaluation...',
    'Verifying generated insights...',
  ],
  outline: [
    'Connecting...',
    'Checking availability...',
    'Trying optimal pathway...',
    'Mapping chapters & sub-topics...',
    'Anchoring concepts to source text...',
    'Finalizing learning roadmap...',
  ],
  subchapter: [
    'Connecting...',
    'Checking availability...',
    'Trying optimal pathway...',
    'Analyzing topic scope...',
    'Drafting topic breakdown...',
    'Verifying comprehension check...',
  ],
  audio: [
    'Preparing document material...',
    'Analyzing material depth and episode pacing...',
    'Writing spoken script...',
    'Synthesizing speech...',
    'Compressing audio...',
    'Uploading audio to storage...',
    'Saving episode...',
  ],
  mindmap: [
    'Preparing manuscript text...',
    'Analyzing document themes & hierarchy...',
    'Mapping branches & sub-topics...',
    'Grounding nodes to source citations...',
    'Synthesizing visual concept structure...',
  ],
  'concept-image': [
    'Reading source document context...',
    'Structuring visual concept architecture...',
    'Validating diagram syntax & layout...',
    'Preparing client-side visual renderer...',
  ],
  'concept-video': [
    'Analyzing document concepts...',
    'Choreographing explainer storyboard...',
    'Drafting scene scripts & visual cues...',
    'Synthesizing voiceover narration...',
    'Aligning scene timeline & animations...',
  ],
  questions: [
    'Reading source document & context...',
    'Designing Bloom-aligned cognitive items...',
    'Crafting scenarios & 5 homogeneous options...',
    'Validating per-option rationales...',
    'Anchoring verbatim PDF evidence citations...',
  ],
  brainstorming: [
    'Connecting to AI synthesis engine...',
    'Analyzing rough idea & observed context...',
    'Structuring conceptual framing & variables...',
    'Organizing discussion pillars & search queries...',
    'Grounding queries against scholarly literature...',
  ],
  'quote-finder': [
    'Connecting to AI verbatim scanner...',
    'Reading extracted reference pages...',
    'Searching word-for-word evidence matches...',
    'Verifying verbatim text & page anchors...',
    'Scoring relevance & finalizing matches...',
  ],
  'literature-review': [
    'Preparing study corpus & full-text passages...',
    'Structuring study design & methodology...',
    'Extracting empirical findings & limitations...',
    'Verifying verbatim evidence & page anchors...',
    'Staging Study Cards into workspace...',
  ],
};

export const GAME_LOADER_TITLES: Record<GameLoaderMode, string> = {
  insights: 'Preparing Document Insights...',
  outline: 'Structuring Learning Outline...',
  subchapter: 'Explaining Topic...',
  audio: 'Generating AI Audio...',
  mindmap: 'Generating Mind Map...',
  'concept-image': 'Generating Concept Visual...',
  'concept-video': 'Creating Explainer Video...',
  questions: 'Generating Exam Questions...',
  brainstorming: 'Synthesizing Research Concept...',
  'quote-finder': 'Scanning for Verbatim Quotes...',
  'literature-review': 'Extracting Study Cards...',
};

export const FLAPPY_BEST_SCORE_KEY = 'xeenaps_loader_flappy_best';
export const SNAKE_BEST_SCORE_KEY = 'xeenaps_loader_snake_best';
export const PREFERRED_LOADER_GAME_KEY = 'xeenaps_loader_preferred_game';
export const XEENAPS_LOGO_ICON_PATH = '/assets/aistudio/image_c47f6f1d.png';

export const readPreferredLoaderGame = (
  fallback: LoaderGameType = 'flappy'
): LoaderGameType => {
  try {
    const saved = localStorage.getItem(PREFERRED_LOADER_GAME_KEY);
    return saved === 'snake' || saved === 'flappy' ? saved : fallback;
  } catch {
    return fallback;
  }
};

export const savePreferredLoaderGame = (game: LoaderGameType): void => {
  try {
    localStorage.setItem(PREFERRED_LOADER_GAME_KEY, game);
  } catch {
    // Ignore storage quota errors
  }
};

export const readStoredBestScore = (storageKey: string): number => {
  try {
    const saved = Number(localStorage.getItem(storageKey) || '0');
    return Number.isFinite(saved) && saved > 0 ? saved : 0;
  } catch {
    return 0;
  }
};

export const saveStoredBestScore = (storageKey: string, value: number): void => {
  try {
    localStorage.setItem(storageKey, String(value));
  } catch {
    // Ignore storage quota errors
  }
};

let sharedAudioCtx: AudioContext | null = null;

const getAudioContext = (): AudioContext | null => {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new AudioCtx();
  }
  if (sharedAudioCtx.state === 'suspended') {
    void sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
};

export type GameToneKind = 'flap' | 'score' | 'eat' | 'gameover' | 'complete';

export const playGameTone = (kind: GameToneKind, muted: boolean): void => {
  if (muted) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);

    if (kind === 'flap') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(340, now);
      osc.frequency.exponentialRampToValueAtTime(520, now + 0.08);
      gain.gain.setValueAtTime(0.055, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      osc.start(now);
      osc.stop(now + 0.095);
    } else if (kind === 'score' || kind === 'eat') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(587.33, now);
      osc.frequency.setValueAtTime(880, now + 0.055);
      gain.gain.setValueAtTime(0.06, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      osc.start(now);
      osc.stop(now + 0.17);
    } else if (kind === 'gameover') {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(240, now);
      osc.frequency.exponentialRampToValueAtTime(95, now + 0.22);
      gain.gain.setValueAtTime(0.06, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      osc.start(now);
      osc.stop(now + 0.25);
    } else if (kind === 'complete') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(523.25, now);
      osc.frequency.setValueAtTime(659.25, now + 0.08);
      osc.frequency.setValueAtTime(783.99, now + 0.16);
      gain.gain.setValueAtTime(0.06, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
      osc.start(now);
      osc.stop(now + 0.35);
    }
  } catch {
    // Ignore audio synthesis failures
  }
};
