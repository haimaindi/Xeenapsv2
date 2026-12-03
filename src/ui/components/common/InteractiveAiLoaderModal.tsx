import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowPathIcon,
  ChevronDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ChevronUpIcon,
  ExclamationTriangleIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline';

export type AiLoaderMode =
  | 'fetching'
  | 'insights'
  | 'outline'
  | 'subchapter'
  | 'audio'
  | 'mindmap'
  | 'concept-image'
  | 'concept-video'
  | 'questions';

interface InteractiveAiLoaderModalProps {
  isOpen: boolean;
  mode: AiLoaderMode;
  statusMessage?: string | null;
  title?: string;
  onCancel?: () => void;
}

const STATUS_MESSAGES: Record<AiLoaderMode, string[]> = {
  fetching: [
    'Connecting...',
    'Checking saved notes...',
    'Syncing workspace data...',
    'Preparing your study view...',
  ],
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
};

const MODAL_TITLES: Record<AiLoaderMode, string> = {
  fetching: 'Loading Stored Notes...',
  insights: 'Preparing Document Insights...',
  outline: 'Structuring Learning Outline...',
  subchapter: 'Explaining Topic...',
  audio: 'Generating AI Audio',
  mindmap: 'Generating Mind Map...',
  'concept-image': 'Generating Concept Visual...',
  'concept-video': 'Creating Explainer Video...',
  questions: 'Generating Exam Questions...',
};

const BEST_SCORE_STORAGE_KEY = 'xeenaps_loader_snake_best';
const CELL_SIZE = 12;
const GRID_COLS = 40;
const GRID_ROWS = 16;
const CANVAS_WIDTH = GRID_COLS * CELL_SIZE; // 480 logical coords
const CANVAS_HEIGHT = GRID_ROWS * CELL_SIZE; // 192 logical coords

type Direction = 'UP' | 'DOWN' | 'LEFT' | 'RIGHT';

interface GridPoint {
  x: number;
  y: number;
}

const INITIAL_SNAKE: GridPoint[] = [
  { x: 10, y: 8 },
  { x: 9, y: 8 },
  { x: 8, y: 8 },
  { x: 7, y: 8 },
];

const isOppositeDirection = (a: Direction, b: Direction): boolean => {
  return (
    (a === 'UP' && b === 'DOWN') ||
    (a === 'DOWN' && b === 'UP') ||
    (a === 'LEFT' && b === 'RIGHT') ||
    (a === 'RIGHT' && b === 'LEFT')
  );
};

const spawnFood = (occupied: GridPoint[]): GridPoint => {
  const occupiedSet = new Set(occupied.map((pt) => `${pt.x},${pt.y}`));
  const available: GridPoint[] = [];
  for (let x = 0; x < GRID_COLS; x++) {
    for (let y = 0; y < GRID_ROWS; y++) {
      if (!occupiedSet.has(`${x},${y}`)) {
        available.push({ x, y });
      }
    }
  }
  if (available.length === 0) {
    return { x: 0, y: 0 };
  }
  return available[Math.floor(Math.random() * available.length)];
};

export const InteractiveAiLoaderModal: React.FC<InteractiveAiLoaderModalProps> = ({
  isOpen,
  mode,
  statusMessage,
  title,
  onCancel,
}) => {
  const [messageIndex, setMessageIndex] = useState(0);
  const [score, setScore] = useState(0);
  const [bestScore, setBestScore] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem(BEST_SCORE_STORAGE_KEY) || '0');
      return Number.isFinite(saved) && saved > 0 ? saved : 0;
    } catch {
      return 0;
    }
  });
  const [isGameOver, setIsGameOver] = useState(false);
  const [showCancelWarning, setShowCancelWarning] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const bestScoreRef = useRef(bestScore);
  bestScoreRef.current = bestScore;

  const gameStateRef = useRef<{
    snake: GridPoint[];
    direction: Direction;
    directionQueue: Direction[];
    food: GridPoint;
    scoreValue: number;
    gameOver: boolean;
    hasStarted: boolean;
    elapsedSinceStepMs: number;
  }>({
    snake: [...INITIAL_SNAKE],
    direction: 'RIGHT',
    directionQueue: [],
    food: { x: 24, y: 8 },
    scoreValue: 0,
    gameOver: false,
    hasStarted: false,
    elapsedSinceStepMs: 0,
  });

  // Reset warning and rotate concise progress status copy while modal is open
  useEffect(() => {
    if (!isOpen) {
      setShowCancelWarning(false);
      return;
    }
    setShowCancelWarning(false);
    setMessageIndex(0);
    const messages = STATUS_MESSAGES[mode];
    if (messages.length <= 1) return;

    const timer = window.setInterval(() => {
      setMessageIndex((prev) => (prev + 1) % messages.length);
    }, 2400);

    return () => window.clearInterval(timer);
  }, [isOpen, mode]);

  const resetGame = useCallback((startImmediately: boolean = true) => {
    const startSnake = INITIAL_SNAKE.map((pt) => ({ ...pt }));
    gameStateRef.current = {
      snake: startSnake,
      direction: 'RIGHT',
      directionQueue: [],
      food: spawnFood(startSnake),
      scoreValue: 0,
      gameOver: false,
      hasStarted: startImmediately,
      elapsedSinceStepMs: 0,
    };
    setScore(0);
    setIsGameOver(false);
  }, []);

  const changeDirection = useCallback(
    (nextDir: Direction) => {
      const state = gameStateRef.current;
      if (state.gameOver) {
        resetGame(true);
        return;
      }
      if (!state.hasStarted) {
        state.hasStarted = true;
      }

      const lastPlannedDir =
        state.directionQueue.length > 0
          ? state.directionQueue[state.directionQueue.length - 1]
          : state.direction;

      if (nextDir === lastPlannedDir || isOppositeDirection(nextDir, lastPlannedDir)) {
        return;
      }

      if (state.directionQueue.length < 2) {
        state.directionQueue.push(nextDir);
      }
    },
    [resetGame]
  );

  // Keyboard listener (Arrows / WASD / Space / Enter / Escape) while loader is active
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      const key = e.key;
      if (key === 'Escape' && onCancel) {
        e.preventDefault();
        setShowCancelWarning((prev) => !prev);
        return;
      }

      if (showCancelWarning || mode === 'fetching') return;

      if (
        key === 'ArrowUp' ||
        key === 'ArrowDown' ||
        key === 'ArrowLeft' ||
        key === 'ArrowRight' ||
        e.code === 'Space'
      ) {
        e.preventDefault();
      }

      if (key === 'ArrowUp' || key === 'w' || key === 'W') {
        changeDirection('UP');
      } else if (key === 'ArrowDown' || key === 's' || key === 'S') {
        changeDirection('DOWN');
      } else if (key === 'ArrowLeft' || key === 'a' || key === 'A') {
        changeDirection('LEFT');
      } else if (key === 'ArrowRight' || key === 'd' || key === 'D') {
        changeDirection('RIGHT');
      } else if (e.code === 'Space' || key === 'Enter') {
        const state = gameStateRef.current;
        if (state.gameOver) {
          resetGame(true);
        } else if (!state.hasStarted) {
          state.hasStarted = true;
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown, { passive: false });
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, mode, showCancelWarning, onCancel, changeDirection, resetGame]);

  // Smooth Snake game tick & canvas render loop
  useEffect(() => {
    if (!isOpen || mode === 'fetching') return;

    resetGame(false);

    let animationFrameId = 0;
    let lastTimestamp = performance.now();

    const stepLoop = (now: number) => {
      const dtMs = Math.min(80, Math.max(1, now - lastTimestamp));
      lastTimestamp = now;

      const state = gameStateRef.current;
      const tickIntervalMs = Math.max(70, 112 - Math.floor(state.scoreValue / 3) * 3);

      if (state.hasStarted && !state.gameOver) {
        state.elapsedSinceStepMs += dtMs;

        while (state.elapsedSinceStepMs >= tickIntervalMs && !state.gameOver) {
          state.elapsedSinceStepMs -= tickIntervalMs;

          if (state.directionQueue.length > 0) {
            state.direction = state.directionQueue.shift()!;
          }

          const head = state.snake[0];
          const nextHead: GridPoint = { x: head.x, y: head.y };
          if (state.direction === 'UP') nextHead.y -= 1;
          else if (state.direction === 'DOWN') nextHead.y += 1;
          else if (state.direction === 'LEFT') nextHead.x -= 1;
          else if (state.direction === 'RIGHT') nextHead.x += 1;

          const hitWall =
            nextHead.x < 0 ||
            nextHead.x >= GRID_COLS ||
            nextHead.y < 0 ||
            nextHead.y >= GRID_ROWS;

          const willEat = nextHead.x === state.food.x && nextHead.y === state.food.y;
          const bodyToCheck = willEat ? state.snake : state.snake.slice(0, -1);
          const hitSelf = bodyToCheck.some(
            (seg) => seg.x === nextHead.x && seg.y === nextHead.y
          );

          if (hitWall || hitSelf) {
            state.gameOver = true;
            setIsGameOver(true);
            if (state.scoreValue > bestScoreRef.current) {
              setBestScore(state.scoreValue);
              try {
                localStorage.setItem(BEST_SCORE_STORAGE_KEY, String(state.scoreValue));
              } catch {
                // Ignore storage quota errors
              }
            }
            break;
          }

          const nextSnake = [nextHead, ...state.snake];
          if (!willEat) {
            nextSnake.pop();
          } else {
            state.scoreValue += 1;
            setScore(state.scoreValue);
            state.food = spawnFood(nextSnake);
          }
          state.snake = nextSnake;
        }
      }

      // Draw classic Nokia Snake grid inside Calm Enterprise palette
      const canvas = canvasRef.current;
      const ctx = canvas ? canvas.getContext('2d') : null;
      if (ctx) {
        ctx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

        // Background arena fill
        ctx.fillStyle = '#F8FAFC';
        ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

        // Subtle Nokia LCD pixel grid dots
        ctx.fillStyle = '#E2E8F0';
        for (let x = 0; x < GRID_COLS; x++) {
          for (let y = 0; y < GRID_ROWS; y++) {
            ctx.fillRect(
              x * CELL_SIZE + CELL_SIZE / 2 - 0.5,
              y * CELL_SIZE + CELL_SIZE / 2 - 0.5,
              1,
              1
            );
          }
        }

        // Crisp inner arena boundary border
        ctx.strokeStyle = '#CBD5E1';
        ctx.lineWidth = 2;
        ctx.strokeRect(1, 1, CANVAS_WIDTH - 2, CANVAS_HEIGHT - 2);

        // Classic Nokia Snake food pellet
        const fx = state.food.x * CELL_SIZE;
        const fy = state.food.y * CELL_SIZE;
        ctx.fillStyle = '#FED400';
        ctx.strokeStyle = '#004A74';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.roundRect(fx + 2, fy + 2, CELL_SIZE - 4, CELL_SIZE - 4, 3);
        ctx.fill();
        ctx.stroke();

        // Snake segments (compact cells so snake can grow long across wide field)
        for (let i = state.snake.length - 1; i >= 0; i--) {
          const seg = state.snake[i];
          const sx = seg.x * CELL_SIZE;
          const sy = seg.y * CELL_SIZE;
          const isHead = i === 0;

          if (state.gameOver) {
            ctx.fillStyle = isHead ? '#9F1239' : '#BE123C';
          } else {
            ctx.fillStyle = isHead ? '#003859' : '#004A74';
          }

          ctx.beginPath();
          ctx.roundRect(
            sx + 1,
            sy + 1,
            CELL_SIZE - 2,
            CELL_SIZE - 2,
            isHead ? 3 : 2
          );
          ctx.fill();

          if (isHead) {
            ctx.fillStyle = '#FED400';
            if (state.direction === 'RIGHT') {
              ctx.fillRect(sx + CELL_SIZE - 4, sy + 3, 2, 2);
              ctx.fillRect(sx + CELL_SIZE - 4, sy + CELL_SIZE - 5, 2, 2);
            } else if (state.direction === 'LEFT') {
              ctx.fillRect(sx + 2, sy + 3, 2, 2);
              ctx.fillRect(sx + 2, sy + CELL_SIZE - 5, 2, 2);
            } else if (state.direction === 'UP') {
              ctx.fillRect(sx + 3, sy + 2, 2, 2);
              ctx.fillRect(sx + CELL_SIZE - 5, sy + 2, 2, 2);
            } else {
              ctx.fillRect(sx + 3, sy + CELL_SIZE - 4, 2, 2);
              ctx.fillRect(sx + CELL_SIZE - 5, sy + CELL_SIZE - 4, 2, 2);
            }
          }
        }

        // Start / Game Over overlay prompts
        if (!state.hasStarted && !state.gameOver) {
          ctx.fillStyle = 'rgba(248, 250, 252, 0.85)';
          ctx.fillRect(CANVAS_WIDTH / 2 - 145, CANVAS_HEIGHT / 2 - 16, 290, 32);
          ctx.fillStyle = '#004A74';
          ctx.font = '600 11px Inter, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('Press Arrow keys, WASD, or tap D-Pad to start', CANVAS_WIDTH / 2, CANVAS_HEIGHT / 2);
        } else if (state.gameOver) {
          ctx.fillStyle = 'rgba(248, 250, 252, 0.9)';
          ctx.fillRect(CANVAS_WIDTH / 2 - 125, CANVAS_HEIGHT / 2 - 18, 250, 36);
          ctx.fillStyle = '#004A74';
          ctx.font = '700 12px Inter, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('Game Over — Press Space or tap to restart', CANVAS_WIDTH / 2, CANVAS_HEIGHT / 2);
        }
      }

      animationFrameId = window.requestAnimationFrame(stepLoop);
    };

    animationFrameId = window.requestAnimationFrame(stepLoop);
    return () => window.cancelAnimationFrame(animationFrameId);
  }, [isOpen, mode, resetGame]);

  const handleCanvasClick = () => {
    const state = gameStateRef.current;
    if (state.gameOver) {
      resetGame(true);
    } else if (!state.hasStarted) {
      state.hasStarted = true;
    }
  };

  const handleTouchStart = (e: React.TouchEvent<HTMLCanvasElement>) => {
    const touch = e.touches[0];
    if (!touch) return;
    touchStartRef.current = { x: touch.clientX, y: touch.clientY };
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLCanvasElement>) => {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    const touch = e.changedTouches[0];
    if (!start || !touch) return;

    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (Math.abs(dx) < 16 && Math.abs(dy) < 16) return;

    if (Math.abs(dx) > Math.abs(dy)) {
      changeDirection(dx > 0 ? 'RIGHT' : 'LEFT');
    } else {
      changeDirection(dy > 0 ? 'DOWN' : 'UP');
    }
  };

  if (!isOpen || typeof document === 'undefined') {
    return null;
  }

  const messages = STATUS_MESSAGES[mode];
  const currentMessage = statusMessage || messages[messageIndex % messages.length];
  const modalTitle = title || MODAL_TITLES[mode];

  return createPortal(
    <div
      className="fixed inset-0 xeenaps-modal-overlay bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-label={modalTitle}
    >
      <div className="relative bg-white rounded-2xl p-4 sm:p-6 max-w-xl w-full shadow-xl border border-slate-200 flex flex-col gap-4 max-h-full overflow-y-auto">
        {/* Header Status */}
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-sky-50 border border-sky-100 flex items-center justify-center shrink-0">
            <ArrowPathIcon className="w-5 h-5 text-primary animate-spin" />
          </div>
          <div className="min-w-0 flex-1 space-y-1">
            <h3 className="text-sm font-bold text-primary tracking-tight">
              {modalTitle}
            </h3>
            <p className="text-xs text-slate-600 font-medium leading-relaxed transition-opacity duration-300">
              {currentMessage}
            </p>
          </div>
        </div>

        {/* Classic Nokia Snake Mini-Game while waiting for background generation */}
        {mode !== 'fetching' && (
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-primary">
                Play the game while waiting for the process to finish
              </span>
              <div className="flex items-center gap-3 font-semibold text-slate-500 shrink-0">
                <span>
                  Score: <strong className="text-primary">{score}</strong>
                </span>
                <span>
                  Best: <strong className="text-slate-700">{bestScore}</strong>
                </span>
              </div>
            </div>

            <canvas
              ref={canvasRef}
              width={CANVAS_WIDTH}
              height={CANVAS_HEIGHT}
              onClick={handleCanvasClick}
              onTouchStart={handleTouchStart}
              onTouchEnd={handleTouchEnd}
              className="w-full h-48 rounded-lg border border-slate-200 bg-slate-50 cursor-pointer block select-none touch-none"
            />

            <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
              <span className="text-xs text-slate-500">
                Use Arrow keys, WASD, swipe, or D-Pad
              </span>

              <div className="flex items-center gap-2">
                {isGameOver && (
                  <button
                    type="button"
                    onClick={() => resetGame(true)}
                    className="px-2.5 py-1 rounded-lg bg-primary text-white text-xs font-semibold hover:bg-primary-dark transition cursor-pointer"
                  >
                    Restart
                  </button>
                )}

                {/* Compact Touch / Click D-Pad */}
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    aria-label="Move left"
                    onClick={() => changeDirection('LEFT')}
                    className="w-7 h-7 rounded-lg bg-white border border-slate-200 text-slate-700 flex items-center justify-center hover:bg-slate-100 hover:text-primary transition cursor-pointer"
                  >
                    <ChevronLeftIcon className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    aria-label="Move up"
                    onClick={() => changeDirection('UP')}
                    className="w-7 h-7 rounded-lg bg-white border border-slate-200 text-slate-700 flex items-center justify-center hover:bg-slate-100 hover:text-primary transition cursor-pointer"
                  >
                    <ChevronUpIcon className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    aria-label="Move down"
                    onClick={() => changeDirection('DOWN')}
                    className="w-7 h-7 rounded-lg bg-white border border-slate-200 text-slate-700 flex items-center justify-center hover:bg-slate-100 hover:text-primary transition cursor-pointer"
                  >
                    <ChevronDownIcon className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    aria-label="Move right"
                    onClick={() => changeDirection('RIGHT')}
                    className="w-7 h-7 rounded-lg bg-white border border-slate-200 text-slate-700 flex items-center justify-center hover:bg-slate-100 hover:text-primary transition cursor-pointer"
                  >
                    <ChevronRightIcon className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Footer */}
        <div className="flex items-center justify-between gap-3 pt-1">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-primary animate-pulse" />
            <span className="text-xs font-medium text-slate-500">
              Please keep this tab open...
            </span>
          </div>

          {onCancel && (
            <button
              type="button"
              onClick={() => setShowCancelWarning(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-600 hover:bg-slate-100 hover:text-primary transition cursor-pointer"
            >
              <XMarkIcon className="w-4 h-4" />
              <span>Cancel</span>
            </button>
          )}
        </div>

        {/* Cancel Warning Overlay rendered inside portal modal to avoid SweetAlert2 z-index conflict */}
        {showCancelWarning && onCancel && (
          <div
            className="absolute inset-0 z-20 bg-white/95 backdrop-blur-sm rounded-2xl p-6 flex flex-col items-center justify-center text-center gap-4"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="loader-cancel-warning-title"
          >
            <div className="w-12 h-12 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-600">
              <ExclamationTriangleIcon className="w-6 h-6" />
            </div>
            <div className="space-y-1.5 max-w-sm">
              <h4
                id="loader-cancel-warning-title"
                className="text-base font-bold text-primary"
              >
                Cancel Active Process?
              </h4>
              <p className="text-xs text-slate-600 leading-relaxed">
                Cancelling now will immediately abort the ongoing generation and discard unfinished work.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => setShowCancelWarning(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100 transition cursor-pointer"
              >
                Continue Waiting
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowCancelWarning(false);
                  onCancel();
                }}
                className="px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700 transition cursor-pointer shadow-sm"
              >
                Yes, Cancel
              </button>
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
};

export default InteractiveAiLoaderModal;
