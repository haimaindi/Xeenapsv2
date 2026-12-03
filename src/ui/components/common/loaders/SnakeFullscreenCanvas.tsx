import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  RotateCcw,
} from 'lucide-react';
import {
  playGameTone,
  readStoredBestScore,
  saveStoredBestScore,
  SNAKE_BEST_SCORE_KEY,
} from './gameLoaderConfig';

interface SnakeFullscreenCanvasProps {
  isPaused: boolean;
  muted: boolean;
  onScoreChange?: (score: number) => void;
  onBestScoreChange?: (bestScore: number) => void;
}

type Direction = 'UP' | 'DOWN' | 'LEFT' | 'RIGHT';

interface GridPoint {
  x: number;
  y: number;
}

interface SnakeViewportMetrics {
  width: number;
  height: number;
  dpr: number;
  cols: number;
  rows: number;
  cellSize: number;
  offsetX: number;
  offsetY: number;
}

const isOppositeDirection = (a: Direction, b: Direction): boolean => {
  return (
    (a === 'UP' && b === 'DOWN') ||
    (a === 'DOWN' && b === 'UP') ||
    (a === 'LEFT' && b === 'RIGHT') ||
    (a === 'RIGHT' && b === 'LEFT')
  );
};

const computeSnakeMetrics = (
  width: number,
  height: number,
  dpr: number
): SnakeViewportMetrics => {
  const safeW = Math.max(240, width);
  const safeH = Math.max(200, height);
  const padding = safeW < 520 ? 10 : 18;
  const usableW = Math.max(180, safeW - padding * 2);
  const usableH = Math.max(160, safeH - padding * 2);

  // Target crisp square cells scaled gently to viewport size
  const targetCell = safeW < 520 ? 18 : safeW < 960 ? 20 : 22;
  const cols = Math.max(12, Math.floor(usableW / targetCell));
  const rows = Math.max(10, Math.floor(usableH / targetCell));

  const cellSize = Math.floor(Math.min(usableW / cols, usableH / rows));
  const arenaW = cols * cellSize;
  const arenaH = rows * cellSize;
  const offsetX = Math.floor((safeW - arenaW) / 2);
  const offsetY = Math.floor((safeH - arenaH) / 2);

  return {
    width: safeW,
    height: safeH,
    dpr,
    cols,
    rows,
    cellSize,
    offsetX,
    offsetY,
  };
};

const createInitialSnake = (cols: number, rows: number): GridPoint[] => {
  const cx = Math.max(4, Math.floor(cols / 2));
  const cy = Math.floor(rows / 2);
  return [
    { x: cx, y: cy },
    { x: cx - 1, y: cy },
    { x: cx - 2, y: cy },
    { x: cx - 3, y: cy },
  ];
};

const spawnFood = (occupied: GridPoint[], cols: number, rows: number): GridPoint => {
  const occupiedSet = new Set(occupied.map((pt) => `${pt.x},${pt.y}`));
  const available: GridPoint[] = [];
  for (let x = 0; x < cols; x++) {
    for (let y = 0; y < rows; y++) {
      if (!occupiedSet.has(`${x},${y}`)) {
        available.push({ x, y });
      }
    }
  }
  if (available.length === 0) return { x: 0, y: 0 };
  return available[Math.floor(Math.random() * available.length)];
};

export const SnakeFullscreenCanvas: React.FC<SnakeFullscreenCanvasProps> = ({
  isPaused,
  muted,
  onScoreChange,
  onBestScoreChange,
}) => {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  const isPausedRef = useRef(isPaused);
  const mutedRef = useRef(muted);
  isPausedRef.current = isPaused;
  mutedRef.current = muted;

  const [isGameOver, setIsGameOver] = useState(false);
  const [bestScore, setBestScore] = useState<number>(() =>
    readStoredBestScore(SNAKE_BEST_SCORE_KEY)
  );
  const bestScoreRef = useRef(bestScore);
  bestScoreRef.current = bestScore;

  const metricsRef = useRef<SnakeViewportMetrics>(computeSnakeMetrics(760, 460, 1));

  const gameRef = useRef<{
    snake: GridPoint[];
    direction: Direction;
    directionQueue: Direction[];
    food: GridPoint;
    scoreValue: number;
    gameOver: boolean;
    hasStarted: boolean;
    awaitingResume: boolean;
    elapsedSinceStepMs: number;
  }>({
    snake: createInitialSnake(32, 18),
    direction: 'RIGHT',
    directionQueue: [],
    food: { x: 24, y: 9 },
    scoreValue: 0,
    gameOver: false,
    hasStarted: false,
    awaitingResume: false,
    elapsedSinceStepMs: 0,
  });

  const prevPausedRef = useRef(isPaused);
  useEffect(() => {
    const wasPaused = prevPausedRef.current;
    prevPausedRef.current = isPaused;
    if (wasPaused && !isPaused) {
      const g = gameRef.current;
      if (g.hasStarted && !g.gameOver) {
        g.awaitingResume = true;
      }
    }
  }, [isPaused]);

  const resetGame = useCallback(
    (startImmediately: boolean) => {
      const m = metricsRef.current;
      const startSnake = createInitialSnake(m.cols, m.rows);
      gameRef.current = {
        snake: startSnake,
        direction: 'RIGHT',
        directionQueue: [],
        food: spawnFood(startSnake, m.cols, m.rows),
        scoreValue: 0,
        gameOver: false,
        hasStarted: startImmediately,
        awaitingResume: false,
        elapsedSinceStepMs: 0,
      };
      setIsGameOver(false);
      onScoreChange?.(0);
    },
    [onScoreChange]
  );

  const changeDirection = useCallback(
    (nextDir: Direction) => {
      if (isPausedRef.current) return;
      const g = gameRef.current;
      if (g.gameOver) {
        resetGame(true);
        return;
      }
      if (!g.hasStarted) {
        g.hasStarted = true;
      }
      if (g.awaitingResume) {
        g.awaitingResume = false;
      }

      const lastPlannedDir =
        g.directionQueue.length > 0
          ? g.directionQueue[g.directionQueue.length - 1]
          : g.direction;

      if (nextDir === lastPlannedDir || isOppositeDirection(nextDir, lastPlannedDir)) {
        return;
      }
      if (g.directionQueue.length < 2) {
        g.directionQueue.push(nextDir);
      }
    },
    [resetGame]
  );

  // Keyboard listener (Arrows / WASD / Space / Enter)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (isPausedRef.current) return;
      const key = e.key;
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
        const g = gameRef.current;
        if (g.gameOver) {
          resetGame(true);
        } else if (!g.hasStarted) {
          g.hasStarted = true;
        } else if (g.awaitingResume) {
          g.awaitingResume = false;
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown, { passive: false });
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [changeDirection, resetGame]);

  // Responsive ResizeObserver
  useEffect(() => {
    const stage = stageRef.current;
    const canvas = canvasRef.current;
    if (!stage || !canvas) return;

    const updateSize = () => {
      const rect = stage.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);

      const nextMetrics = computeSnakeMetrics(rect.width, rect.height, dpr);
      metricsRef.current = nextMetrics;

      const g = gameRef.current;
      if (!g.hasStarted) {
        const startSnake = createInitialSnake(nextMetrics.cols, nextMetrics.rows);
        g.snake = startSnake;
        g.food = spawnFood(startSnake, nextMetrics.cols, nextMetrics.rows);
      } else {
        // Safely clamp snake & food if viewport shrank mid-game
        g.snake = g.snake.map((seg) => ({
          x: Math.max(0, Math.min(nextMetrics.cols - 1, seg.x)),
          y: Math.max(0, Math.min(nextMetrics.rows - 1, seg.y)),
        }));
        if (
          g.food.x >= nextMetrics.cols ||
          g.food.y >= nextMetrics.rows
        ) {
          g.food = spawnFood(g.snake, nextMetrics.cols, nextMetrics.rows);
        }
      }
    };

    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(stage);
    window.addEventListener('orientationchange', updateSize);
    return () => {
      observer.disconnect();
      window.removeEventListener('orientationchange', updateSize);
    };
  }, []);

  // Main Snake game loop
  useEffect(() => {
    let rafId = 0;
    let lastTimestamp = performance.now();

    const stepLoop = (now: number) => {
      const dtMs = Math.min(80, Math.max(1, now - lastTimestamp));
      lastTimestamp = now;

      const m = metricsRef.current;
      const g = gameRef.current;
      const paused = isPausedRef.current;
      const tickIntervalMs = Math.max(68, 114 - Math.floor(g.scoreValue / 3) * 3);

      if (!paused && g.hasStarted && !g.gameOver && !g.awaitingResume) {
        g.elapsedSinceStepMs += dtMs;

        while (g.elapsedSinceStepMs >= tickIntervalMs && !g.gameOver) {
          g.elapsedSinceStepMs -= tickIntervalMs;

          if (g.directionQueue.length > 0) {
            g.direction = g.directionQueue.shift()!;
          }

          const head = g.snake[0];
          const nextHead: GridPoint = { x: head.x, y: head.y };
          if (g.direction === 'UP') nextHead.y -= 1;
          else if (g.direction === 'DOWN') nextHead.y += 1;
          else if (g.direction === 'LEFT') nextHead.x -= 1;
          else if (g.direction === 'RIGHT') nextHead.x += 1;

          const hitWall =
            nextHead.x < 0 ||
            nextHead.x >= m.cols ||
            nextHead.y < 0 ||
            nextHead.y >= m.rows;

          const willEat = nextHead.x === g.food.x && nextHead.y === g.food.y;
          const bodyToCheck = willEat ? g.snake : g.snake.slice(0, -1);
          const hitSelf = bodyToCheck.some(
            (seg) => seg.x === nextHead.x && seg.y === nextHead.y
          );

          if (hitWall || hitSelf) {
            g.gameOver = true;
            setIsGameOver(true);
            playGameTone('gameover', mutedRef.current);
            if (g.scoreValue > bestScoreRef.current) {
              setBestScore(g.scoreValue);
              bestScoreRef.current = g.scoreValue;
              saveStoredBestScore(SNAKE_BEST_SCORE_KEY, g.scoreValue);
              onBestScoreChange?.(g.scoreValue);
            }
            break;
          }

          const nextSnake = [nextHead, ...g.snake];
          if (!willEat) {
            nextSnake.pop();
          } else {
            g.scoreValue += 1;
            onScoreChange?.(g.scoreValue);
            playGameTone('eat', mutedRef.current);
            if (g.scoreValue > bestScoreRef.current) {
              setBestScore(g.scoreValue);
              bestScoreRef.current = g.scoreValue;
              saveStoredBestScore(SNAKE_BEST_SCORE_KEY, g.scoreValue);
              onBestScoreChange?.(g.scoreValue);
            }
            g.food = spawnFood(nextSnake, m.cols, m.rows);
          }
          g.snake = nextSnake;
        }
      }

      const canvas = canvasRef.current;
      const ctx = canvas ? canvas.getContext('2d') : null;
      if (ctx) {
        ctx.save();
        ctx.scale(m.dpr, m.dpr);

        // Outer backdrop
        ctx.fillStyle = '#F1F5F9';
        ctx.fillRect(0, 0, m.width, m.height);

        const arenaW = m.cols * m.cellSize;
        const arenaH = m.rows * m.cellSize;

        // Playable LCD field
        ctx.fillStyle = '#F8FAFC';
        ctx.beginPath();
        ctx.roundRect(m.offsetX, m.offsetY, arenaW, arenaH, 12);
        ctx.fill();

        // Subtle dot matrix
        ctx.fillStyle = '#E2E8F0';
        for (let x = 0; x < m.cols; x++) {
          for (let y = 0; y < m.rows; y++) {
            ctx.fillRect(
              m.offsetX + x * m.cellSize + m.cellSize / 2 - 0.75,
              m.offsetY + y * m.cellSize + m.cellSize / 2 - 0.75,
              1.5,
              1.5
            );
          }
        }

        // Crisp arena border
        ctx.strokeStyle = '#CBD5E1';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(m.offsetX, m.offsetY, arenaW, arenaH, 12);
        ctx.stroke();

        // Food pellet
        const fx = m.offsetX + g.food.x * m.cellSize;
        const fy = m.offsetY + g.food.y * m.cellSize;
        const foodPad = Math.max(3, Math.floor(m.cellSize * 0.16));
        ctx.fillStyle = '#FED400';
        ctx.strokeStyle = '#004A74';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(
          fx + foodPad,
          fy + foodPad,
          m.cellSize - foodPad * 2,
          m.cellSize - foodPad * 2,
          5
        );
        ctx.fill();
        ctx.stroke();

        // Snake segments
        for (let i = g.snake.length - 1; i >= 0; i--) {
          const seg = g.snake[i];
          const sx = m.offsetX + seg.x * m.cellSize;
          const sy = m.offsetY + seg.y * m.cellSize;
          const isHead = i === 0;

          if (g.gameOver) {
            ctx.fillStyle = isHead ? '#9F1239' : '#BE123C';
          } else {
            ctx.fillStyle = isHead ? '#003859' : '#004A74';
          }

          ctx.beginPath();
          ctx.roundRect(
            sx + 1.5,
            sy + 1.5,
            m.cellSize - 3,
            m.cellSize - 3,
            isHead ? 5 : 3.5
          );
          ctx.fill();

          if (isHead) {
            const eyeSize = Math.max(2, Math.round(m.cellSize * 0.16));
            const edgeOffset = Math.max(3, Math.round(m.cellSize * 0.22));
            ctx.fillStyle = '#FED400';
            if (g.direction === 'RIGHT') {
              ctx.fillRect(sx + m.cellSize - edgeOffset - eyeSize, sy + edgeOffset, eyeSize, eyeSize);
              ctx.fillRect(sx + m.cellSize - edgeOffset - eyeSize, sy + m.cellSize - edgeOffset - eyeSize, eyeSize, eyeSize);
            } else if (g.direction === 'LEFT') {
              ctx.fillRect(sx + edgeOffset, sy + edgeOffset, eyeSize, eyeSize);
              ctx.fillRect(sx + edgeOffset, sy + m.cellSize - edgeOffset - eyeSize, eyeSize, eyeSize);
            } else if (g.direction === 'UP') {
              ctx.fillRect(sx + edgeOffset, sy + edgeOffset, eyeSize, eyeSize);
              ctx.fillRect(sx + m.cellSize - edgeOffset - eyeSize, sy + edgeOffset, eyeSize, eyeSize);
            } else {
              ctx.fillRect(sx + edgeOffset, sy + m.cellSize - edgeOffset - eyeSize, eyeSize, eyeSize);
              ctx.fillRect(sx + m.cellSize - edgeOffset - eyeSize, sy + m.cellSize - edgeOffset - eyeSize, eyeSize, eyeSize);
            }
          }
        }

        // Start / Resume / Game Over prompts
        if (!g.hasStarted && !g.gameOver) {
          const boxW = Math.min(arenaW - 24, 340);
          const boxH = 54;
          const bx = m.width / 2 - boxW / 2;
          const by = m.height / 2 - boxH / 2;
          ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
          ctx.strokeStyle = 'rgba(0, 74, 116, 0.18)';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.roundRect(bx, by, boxW, boxH, 14);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = '#004A74';
          ctx.font = '700 13px Inter, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('Swipe, Arrow keys, WASD, or tap D-Pad', m.width / 2, m.height / 2);
        } else if (g.awaitingResume && !paused) {
          const boxW = Math.min(arenaW - 24, 310);
          const boxH = 50;
          const bx = m.width / 2 - boxW / 2;
          const by = m.height / 2 - boxH / 2;
          ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
          ctx.strokeStyle = '#004A74';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.roundRect(bx, by, boxW, boxH, 14);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = '#004A74';
          ctx.font = '700 13px Inter, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('Tap or Press Key to Resume', m.width / 2, m.height / 2);
        } else if (g.gameOver) {
          const boxW = Math.min(arenaW - 24, 310);
          const boxH = 92;
          const bx = m.width / 2 - boxW / 2;
          const by = m.height / 2 - boxH / 2;
          ctx.fillStyle = 'rgba(255, 255, 255, 0.95)';
          ctx.strokeStyle = 'rgba(225, 29, 72, 0.35)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.roundRect(bx, by, boxW, boxH, 16);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = '#BE123C';
          ctx.font = '800 15px Inter, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('Game Over', m.width / 2, by + 24);

          ctx.fillStyle = '#004A74';
          ctx.font = '700 12px Inter, sans-serif';
          ctx.fillText(
            `Score: ${g.scoreValue}   ·   Best: ${bestScoreRef.current}`,
            m.width / 2,
            by + 48
          );

          ctx.fillStyle = '#64748B';
          ctx.font = '600 11px Inter, sans-serif';
          ctx.fillText('Tap canvas or press Space to restart', m.width / 2, by + 72);
        }

        ctx.restore();
      }

      rafId = window.requestAnimationFrame(stepLoop);
    };

    rafId = window.requestAnimationFrame(stepLoop);
    return () => window.cancelAnimationFrame(rafId);
  }, [onBestScoreChange, onScoreChange]);

  const handleCanvasPointerDown = () => {
    if (isPausedRef.current) return;
    const g = gameRef.current;
    if (g.gameOver) {
      resetGame(true);
    } else if (!g.hasStarted) {
      g.hasStarted = true;
    } else if (g.awaitingResume) {
      g.awaitingResume = false;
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
    if (Math.abs(dx) < 14 && Math.abs(dy) < 14) return;

    if (Math.abs(dx) > Math.abs(dy)) {
      changeDirection(dx > 0 ? 'RIGHT' : 'LEFT');
    } else {
      changeDirection(dy > 0 ? 'DOWN' : 'UP');
    }
  };

  return (
    <div className="w-full h-full flex flex-col overflow-hidden bg-slate-100 select-none">
      {/* Flexible Full-Fit Snake Canvas */}
      <div ref={stageRef} className="relative flex-1 min-h-0 w-full overflow-hidden">
        <canvas
          ref={canvasRef}
          onPointerDown={handleCanvasPointerDown}
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
          className="w-full h-full block cursor-pointer select-none touch-none"
        />
      </div>

      {/* Compact Responsive Control Dock (Zero Overflow, >= 44px Touch Targets) */}
      <div className="shrink-0 bg-white border-t border-slate-200 px-3 py-2 sm:px-5 sm:py-2.5 flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs text-slate-500 hidden sm:inline">
          Use Arrow keys, WASD, swipe on arena, or D-Pad
        </span>
        <span className="text-xs text-slate-500 sm:hidden">
          Swipe arena or tap D-Pad
        </span>

        <div className="flex items-center gap-2 ml-auto">
          {isGameOver && (
            <button
              type="button"
              onClick={() => resetGame(true)}
              className="inline-flex items-center gap-1.5 min-h-11 sm:min-h-10 px-3.5 py-2 rounded-xl bg-primary text-white text-xs font-semibold hover:bg-primary-dark transition cursor-pointer whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Restart</span>
            </button>
          )}

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              aria-label="Move left"
              onPointerDown={(e) => {
                e.preventDefault();
                changeDirection('LEFT');
              }}
              className="w-11 h-11 sm:w-10 sm:h-10 rounded-xl bg-slate-50 border border-slate-200 text-slate-700 flex items-center justify-center hover:bg-slate-100 hover:text-primary active:scale-95 transition cursor-pointer touch-manipulation"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <button
              type="button"
              aria-label="Move up"
              onPointerDown={(e) => {
                e.preventDefault();
                changeDirection('UP');
              }}
              className="w-11 h-11 sm:w-10 sm:h-10 rounded-xl bg-slate-50 border border-slate-200 text-slate-700 flex items-center justify-center hover:bg-slate-100 hover:text-primary active:scale-95 transition cursor-pointer touch-manipulation"
            >
              <ChevronUp className="w-5 h-5" />
            </button>
            <button
              type="button"
              aria-label="Move down"
              onPointerDown={(e) => {
                e.preventDefault();
                changeDirection('DOWN');
              }}
              className="w-11 h-11 sm:w-10 sm:h-10 rounded-xl bg-slate-50 border border-slate-200 text-slate-700 flex items-center justify-center hover:bg-slate-100 hover:text-primary active:scale-95 transition cursor-pointer touch-manipulation"
            >
              <ChevronDown className="w-5 h-5" />
            </button>
            <button
              type="button"
              aria-label="Move right"
              onPointerDown={(e) => {
                e.preventDefault();
                changeDirection('RIGHT');
              }}
              className="w-11 h-11 sm:w-10 sm:h-10 rounded-xl bg-slate-50 border border-slate-200 text-slate-700 flex items-center justify-center hover:bg-slate-100 hover:text-primary active:scale-95 transition cursor-pointer touch-manipulation"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default SnakeFullscreenCanvas;
