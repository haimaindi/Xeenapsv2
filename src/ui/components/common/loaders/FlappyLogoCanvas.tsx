import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  FLAPPY_BEST_SCORE_KEY,
  playGameTone,
  readStoredBestScore,
  saveStoredBestScore,
  XEENAPS_LOGO_ICON_PATH,
} from './gameLoaderConfig';
import { createTransparentLogoCanvas } from './transparentLogo';

interface FlappyLogoCanvasProps {
  isPaused: boolean;
  muted: boolean;
  onScoreChange?: (score: number) => void;
  onBestScoreChange?: (bestScore: number) => void;
}

interface PipeColorTheme {
  body: string;
  mid: string;
  highlight: string;
  shadow: string;
  stroke: string;
}

// Primary-harmonized Mario Bros pipe palette (#004A74 + #FED400 accents)
const PIPE_THEMES: PipeColorTheme[] = [
  {
    body: '#004A74',
    mid: '#0A6399',
    highlight: '#38BDF8',
    shadow: '#013452',
    stroke: '#001E30',
  },
  {
    body: '#0284C7',
    mid: '#38BDF8',
    highlight: '#BAE6FD',
    shadow: '#0369A1',
    stroke: '#082F49',
  },
  {
    body: '#0E7490',
    mid: '#06B6D4',
    highlight: '#A5F3FC',
    shadow: '#155E75',
    stroke: '#083344',
  },
  {
    body: '#D97706',
    mid: '#F59E0B',
    highlight: '#FED400',
    shadow: '#B45309',
    stroke: '#451A03',
  },
];

interface PipeObstacle {
  x: number;
  gapCenterRatio: number;
  gapHeight: number;
  passed: boolean;
  theme: PipeColorTheme;
}

interface CloudProp {
  x: number;
  yRatio: number;
  scale: number;
  speed: number;
}

interface ViewportMetrics {
  width: number;
  height: number;
  dpr: number;
  px: number; // Pixel art grid unit
  groundHeight: number;
  playableHeight: number;
  birdX: number;
  birdRadius: number;
  pipeWidth: number;
  pipeSpacing: number;
  basePipeGap: number;
  scrollSpeed: number;
  gravity: number;
  flapVelocity: number;
}

const snap = (val: number, px: number): number => Math.round(val / px) * px;

const computeMetrics = (width: number, height: number, dpr: number): ViewportMetrics => {
  const safeW = Math.max(280, width);
  const safeH = Math.max(260, height);
  const px = safeW < 520 ? 3 : 4;
  const rawGround = Math.max(48, Math.min(84, Math.round(safeH * 0.12)));
  const groundHeight = snap(rawGround, px);
  const playableHeight = Math.max(200, safeH - groundHeight);
  const minDim = Math.min(safeW, playableHeight);

  const birdRadius = Math.max(18, Math.min(29, Math.round(minDim * 0.054)));
  const birdX = Math.max(birdRadius * 2.7, Math.min(safeW * 0.28, 220));
  const rawPipeW = Math.max(52, Math.min(80, Math.round(safeW * 0.09)));
  const pipeWidth = snap(rawPipeW, px);
  const basePipeGap = Math.max(birdRadius * 5.2, Math.min(playableHeight * 0.34, 210));
  const pipeSpacing = Math.max(pipeWidth * 3.5, Math.min(340, Math.round(safeW * 0.44)));

  const gravity = playableHeight * 2.55;
  const flapVelocity = -playableHeight * 0.82;
  const scrollSpeed = Math.max(145, Math.min(245, safeW * 0.24));

  return {
    width: safeW,
    height: safeH,
    dpr,
    px,
    groundHeight,
    playableHeight,
    birdX,
    birdRadius,
    pipeWidth,
    pipeSpacing,
    basePipeGap,
    scrollSpeed,
    gravity,
    flapVelocity,
  };
};

export const FlappyLogoCanvas: React.FC<FlappyLogoCanvasProps> = ({
  isPaused,
  muted,
  onScoreChange,
  onBestScoreChange,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const logoSpriteRef = useRef<HTMLCanvasElement | null>(null);
  const isPausedRef = useRef(isPaused);
  const mutedRef = useRef(muted);
  isPausedRef.current = isPaused;
  mutedRef.current = muted;

  const [bestScore, setBestScore] = useState<number>(() =>
    readStoredBestScore(FLAPPY_BEST_SCORE_KEY)
  );
  const bestScoreRef = useRef(bestScore);
  bestScoreRef.current = bestScore;

  const metricsRef = useRef<ViewportMetrics>(computeMetrics(800, 520, 1));

  const gameRef = useRef<{
    birdYRatio: number;
    velocityY: number;
    rotationRad: number;
    spinBoost: number;
    pipes: PipeObstacle[];
    clouds: CloudProp[];
    groundOffset: number;
    hillOffset: number;
    score: number;
    hasStarted: boolean;
    gameOver: boolean;
    awaitingResume: boolean;
    pipeCounter: number;
    idleTime: number;
    lastGapRatio: number;
  }>({
    birdYRatio: 0.44,
    velocityY: 0,
    rotationRad: 0,
    spinBoost: 0,
    pipes: [],
    clouds: [
      { x: 110, yRatio: 0.16, scale: 1.0, speed: 18 },
      { x: 380, yRatio: 0.29, scale: 0.85, speed: 13 },
      { x: 670, yRatio: 0.13, scale: 1.15, speed: 21 },
      { x: 960, yRatio: 0.24, scale: 0.95, speed: 15 },
    ],
    groundOffset: 0,
    hillOffset: 0,
    score: 0,
    hasStarted: false,
    gameOver: false,
    awaitingResume: false,
    pipeCounter: 0,
    idleTime: 0,
    lastGapRatio: 0.48,
  });

  useEffect(() => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      logoSpriteRef.current = createTransparentLogoCanvas(img);
    };
    img.src = XEENAPS_LOGO_ICON_PATH;
  }, []);

  const prevPausedRef = useRef(isPaused);
  useEffect(() => {
    const wasPaused = prevPausedRef.current;
    prevPausedRef.current = isPaused;
    if (wasPaused && !isPaused) {
      const g = gameRef.current;
      if (g.hasStarted && !g.gameOver) {
        g.awaitingResume = true;
        g.velocityY = 0;
      }
    }
  }, [isPaused]);

  const spawnNextPipe = useCallback((startX: number) => {
    const g = gameRef.current;
    const m = metricsRef.current;
    const minRatio = 0.22;
    const maxRatio = 0.76;
    const maxDelta = 0.34;
    const rawTarget = g.lastGapRatio + (Math.random() * 2 - 1) * maxDelta;
    const clampedRatio = Math.max(minRatio, Math.min(maxRatio, rawTarget));
    g.lastGapRatio = clampedRatio;

    const difficultyTighten = Math.min(34, g.score * 1.4);
    const gapHeight = Math.max(m.birdRadius * 4.5, m.basePipeGap - difficultyTighten);
    const theme = PIPE_THEMES[g.pipeCounter % PIPE_THEMES.length];
    g.pipeCounter += 1;

    g.pipes.push({
      x: startX,
      gapCenterRatio: clampedRatio,
      gapHeight,
      passed: false,
      theme,
    });
  }, []);

  const resetGame = useCallback(
    (startImmediately: boolean) => {
      const m = metricsRef.current;
      const g = gameRef.current;
      g.birdYRatio = 0.44;
      g.velocityY = startImmediately ? m.flapVelocity : 0;
      g.rotationRad = 0;
      g.spinBoost = startImmediately ? 6 : 0;
      g.pipes = [];
      g.score = 0;
      g.hasStarted = startImmediately;
      g.gameOver = false;
      g.awaitingResume = false;
      g.pipeCounter = 0;
      g.lastGapRatio = 0.46;

      if (startImmediately) {
        const firstPipeX = Math.max(m.width * 0.72, m.birdX + m.pipeSpacing * 1.15);
        const count = Math.ceil(m.width / m.pipeSpacing) + 2;
        for (let i = 0; i < count; i++) {
          spawnNextPipe(firstPipeX + i * m.pipeSpacing);
        }
        playGameTone('flap', mutedRef.current);
      }

      onScoreChange?.(0);
    },
    [onScoreChange, spawnNextPipe]
  );

  const triggerFlap = useCallback(() => {
    if (isPausedRef.current) return;
    const g = gameRef.current;
    const m = metricsRef.current;

    if (g.gameOver) {
      resetGame(true);
      return;
    }

    if (!g.hasStarted) {
      resetGame(true);
      return;
    }

    if (g.awaitingResume) {
      g.awaitingResume = false;
    }

    g.velocityY = m.flapVelocity;
    g.spinBoost = 7.5;
    playGameTone('flap', mutedRef.current);
  }, [resetGame]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isPausedRef.current) return;
      if (e.code === 'Space' || e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') {
        e.preventDefault();
        triggerFlap();
      }
    };
    window.addEventListener('keydown', onKeyDown, { passive: false });
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [triggerFlap]);

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const updateSize = () => {
      const rect = container.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);
      metricsRef.current = computeMetrics(rect.width, rect.height, dpr);
    };

    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(container);
    window.addEventListener('orientationchange', updateSize);

    return () => {
      observer.disconnect();
      window.removeEventListener('orientationchange', updateSize);
    };
  }, []);

  useEffect(() => {
    let rafId = 0;
    let lastTime = performance.now();

    // Pixel-art stepped Mario cloud
    const drawPixelCloud = (
      ctx: CanvasRenderingContext2D,
      cx: number,
      cy: number,
      scale: number,
      px: number
    ) => {
      const u = Math.max(3, Math.round(px * scale));
      const x0 = snap(cx, px);
      const y0 = snap(cy, px);

      // Outline/shadow silhouette
      ctx.fillStyle = '#7DD3FC';
      ctx.fillRect(x0 - u * 6, y0 + u * 2, u * 12, u * 2);
      ctx.fillRect(x0 - u * 4, y0 - u, u * 8, u * 4);
      ctx.fillRect(x0 - u * 2, y0 - u * 3, u * 4, u * 2);

      // Crisp white pixel cloud fill
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(x0 - u * 5, y0 + u, u * 10, u * 2);
      ctx.fillRect(x0 - u * 4, y0 - u, u * 8, u * 3);
      ctx.fillRect(x0 - u * 2, y0 - u * 2.5, u * 4, u * 2);

      // Bottom cool tint row
      ctx.fillStyle = '#E0F2FE';
      ctx.fillRect(x0 - u * 5, y0 + u * 2, u * 10, u);
    };

    // Pixel-art stepped Mario hill on horizon
    const drawPixelHill = (
      ctx: CanvasRenderingContext2D,
      x: number,
      baseY: number,
      w: number,
      h: number,
      px: number,
      mainColor: string,
      highlightColor: string,
      outlineColor: string
    ) => {
      const steps = Math.max(4, Math.floor(h / (px * 2)));
      const stepH = Math.ceil(h / steps);
      for (let s = 0; s < steps; s++) {
        const inset = s * px * 2.5;
        const rowW = Math.max(px * 4, w - inset * 2);
        const rowX = snap(x + inset, px);
        const rowY = snap(baseY - (s + 1) * stepH, px);

        ctx.fillStyle = outlineColor;
        ctx.fillRect(rowX - px, rowY - px, rowW + px * 2, stepH + px);

        ctx.fillStyle = mainColor;
        ctx.fillRect(rowX, rowY, rowW, stepH);

        // Retro SMB3-style pixel highlight dots
        if (s > 0 && s < steps - 1) {
          ctx.fillStyle = highlightColor;
          ctx.fillRect(rowX + px * 2, rowY + px, px * 2, px);
          if (rowW > px * 10) {
            ctx.fillRect(rowX + rowW - px * 4, rowY + px, px * 2, px);
          }
        }
      }
    };

    // Pixel-art Mario Bros vertical pipe
    const drawPixelPipe = (
      ctx: CanvasRenderingContext2D,
      rawX: number,
      rawY: number,
      w: number,
      h: number,
      capAtBottom: boolean,
      theme: PipeColorTheme,
      px: number
    ) => {
      if (h <= 0) return;
      const x = snap(rawX, px);
      const y = snap(rawY, px);
      const capHeight = snap(Math.min(px * 7, Math.max(px * 4, h * 0.25)), px);
      const capOverhang = px * 2;
      const border = Math.max(2, Math.round(px * 0.75));

      // Pipe shaft
      ctx.fillStyle = theme.stroke;
      ctx.fillRect(x, y, w, h);

      ctx.fillStyle = theme.body;
      ctx.fillRect(x + border, y, w - border * 2, h);

      // Stepped pixel specular highlight bands (left side)
      ctx.fillStyle = theme.mid;
      ctx.fillRect(x + border, y, px * 3, h);
      ctx.fillStyle = theme.highlight;
      ctx.fillRect(x + border + px, y, px * 1.5, h);
      ctx.fillRect(x + border + px * 3.5, y, px * 0.75, h);

      // Stepped pixel shadow band (right side)
      ctx.fillStyle = theme.shadow;
      ctx.fillRect(x + w - border - px * 3, y, px * 3, h);

      // Lip cap
      const capY = capAtBottom ? y + h - capHeight : y;
      const capX = x - capOverhang;
      const capW = w + capOverhang * 2;

      ctx.fillStyle = theme.stroke;
      ctx.fillRect(capX, capY, capW, capHeight);

      ctx.fillStyle = theme.body;
      ctx.fillRect(capX + border, capY + border, capW - border * 2, capHeight - border * 2);

      // Cap highlight & shadow pixels
      ctx.fillStyle = theme.mid;
      ctx.fillRect(capX + border, capY + border, px * 3.5, capHeight - border * 2);
      ctx.fillStyle = theme.highlight;
      ctx.fillRect(capX + border + px, capY + border, px * 1.5, capHeight - border * 2);
      ctx.fillRect(capX + border, capY + border, capW - border * 2, Math.max(2, px * 0.6));

      ctx.fillStyle = theme.shadow;
      ctx.fillRect(
        capX + capW - border - px * 3.5,
        capY + border,
        px * 3.5,
        capHeight - border * 2
      );
    };

    // Pure transparent PNG rotating Xeenaps logo (zero white bg, zero shadow)
    const drawRotatingLogo = (
      ctx: CanvasRenderingContext2D,
      cx: number,
      cy: number,
      radius: number,
      angleRad: number
    ) => {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(angleRad);

      const sprite = logoSpriteRef.current;
      const drawSize = radius * 2.15;
      if (sprite) {
        ctx.imageSmoothingEnabled = true;
        ctx.drawImage(sprite, -drawSize / 2, -drawSize / 2, drawSize, drawSize);
      } else {
        const arm = radius * 0.82;
        const colors = ['#0284C7', '#9333EA', '#E11D74', '#65A30D'];
        ctx.lineCap = 'round';
        ctx.lineWidth = Math.max(5, radius * 0.3);
        colors.forEach((col, idx) => {
          const rot = (idx * Math.PI) / 2 + Math.PI / 4;
          ctx.strokeStyle = col;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(Math.cos(rot) * arm, Math.sin(rot) * arm);
          ctx.stroke();
        });
      }

      ctx.restore();
    };

    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      const m = metricsRef.current;
      const g = gameRef.current;
      const paused = isPausedRef.current;

      if (!paused) {
        g.idleTime += dt;

        if (!g.gameOver) {
          for (const cloud of g.clouds) {
            cloud.x -= cloud.speed * dt;
            if (cloud.x < -90) {
              cloud.x = m.width + 90;
            }
          }
        }

        if (!g.hasStarted && !g.gameOver) {
          g.birdYRatio = 0.44 + Math.sin(g.idleTime * 3.2) * 0.025;
          g.rotationRad += dt * 3.4;
          g.groundOffset = (g.groundOffset + m.scrollSpeed * 0.55 * dt) % (m.px * 8);
          g.hillOffset = (g.hillOffset + m.scrollSpeed * 0.16 * dt) % 220;
        } else if (g.hasStarted && !g.gameOver && g.awaitingResume) {
          g.rotationRad += dt * 2.8;
        } else if (g.hasStarted && !g.gameOver) {
          g.velocityY += m.gravity * dt;
          const nextBirdY = g.birdYRatio * m.playableHeight + g.velocityY * dt;
          g.birdYRatio = nextBirdY / m.playableHeight;

          g.spinBoost = Math.max(0, g.spinBoost - dt * 14);
          g.rotationRad += dt * (4.1 + g.spinBoost);

          const difficultySpeedBoost = Math.min(75, g.score * 2.2);
          const currentSpeed = m.scrollSpeed + difficultySpeedBoost;
          g.groundOffset = (g.groundOffset + currentSpeed * dt) % (m.px * 8);
          g.hillOffset = (g.hillOffset + currentSpeed * 0.22 * dt) % 220;

          for (const pipe of g.pipes) {
            pipe.x -= currentSpeed * dt;
            if (!pipe.passed && pipe.x + m.pipeWidth < m.birdX) {
              pipe.passed = true;
              g.score += 1;
              onScoreChange?.(g.score);
              playGameTone('score', mutedRef.current);
              if (g.score > bestScoreRef.current) {
                setBestScore(g.score);
                bestScoreRef.current = g.score;
                saveStoredBestScore(FLAPPY_BEST_SCORE_KEY, g.score);
                onBestScoreChange?.(g.score);
              }
            }
          }

          if (g.pipes.length > 0 && g.pipes[0].x + m.pipeWidth < -24) {
            g.pipes.shift();
          }

          const lastPipe = g.pipes[g.pipes.length - 1];
          if (!lastPipe || lastPipe.x < m.width + m.pipeSpacing * 0.5) {
            const nextX = lastPipe ? lastPipe.x + m.pipeSpacing : m.width + 60;
            spawnNextPipe(nextX);
          }

          const birdY = g.birdYRatio * m.playableHeight;
          const hitRadius = m.birdRadius * 0.78;

          if (birdY - hitRadius < 0) {
            g.birdYRatio = hitRadius / m.playableHeight;
            g.velocityY = Math.max(0, g.velocityY);
          }

          let collided = birdY + hitRadius >= m.playableHeight;

          if (!collided) {
            for (const pipe of g.pipes) {
              const gapCenterY = pipe.gapCenterRatio * m.playableHeight;
              const topPipeBottom = Math.max(24, gapCenterY - pipe.gapHeight / 2);
              const bottomPipeTop = Math.min(
                m.playableHeight - 24,
                gapCenterY + pipe.gapHeight / 2
              );

              if (
                m.birdX + hitRadius > pipe.x &&
                m.birdX - hitRadius < pipe.x + m.pipeWidth
              ) {
                if (birdY - hitRadius < topPipeBottom || birdY + hitRadius > bottomPipeTop) {
                  collided = true;
                  break;
                }
              }
            }
          }

          if (collided) {
            g.gameOver = true;
            g.birdYRatio = Math.min(
              g.birdYRatio,
              (m.playableHeight - hitRadius) / m.playableHeight
            );
            playGameTone('gameover', mutedRef.current);
            if (g.score > bestScoreRef.current) {
              setBestScore(g.score);
              bestScoreRef.current = g.score;
              saveStoredBestScore(FLAPPY_BEST_SCORE_KEY, g.score);
              onBestScoreChange?.(g.score);
            }
          }
        }
      }

      const canvas = canvasRef.current;
      const ctx = canvas ? canvas.getContext('2d') : null;
      if (ctx) {
        ctx.save();
        ctx.scale(m.dpr, m.dpr);
        ctx.imageSmoothingEnabled = false;

        // 1. Stepped Retro Pixel Sky Bands harmonized with Primary #004A74
        const skyBands = ['#CFE8F7', '#DCF0FA', '#E7F5FC', '#F2FAFE'];
        const bandH = Math.ceil(m.playableHeight / skyBands.length);
        skyBands.forEach((col, i) => {
          ctx.fillStyle = col;
          ctx.fillRect(0, i * bandH, m.width, bandH + 1);
        });

        // Stepped Pixel Sun (Secondary Gold #FED400)
        const sunX = snap(m.width - Math.max(58, m.width * 0.1), m.px);
        const sunY = snap(Math.max(44, m.playableHeight * 0.14), m.px);
        ctx.fillStyle = '#FEF08A';
        ctx.fillRect(sunX - m.px * 4, sunY - m.px * 3, m.px * 8, m.px * 6);
        ctx.fillRect(sunX - m.px * 3, sunY - m.px * 4, m.px * 6, m.px * 8);
        ctx.fillStyle = '#FED400';
        ctx.fillRect(sunX - m.px * 3, sunY - m.px * 2, m.px * 6, m.px * 4);
        ctx.fillRect(sunX - m.px * 2, sunY - m.px * 3, m.px * 4, m.px * 6);

        // 2. Stepped Pixel Clouds
        for (const cloud of g.clouds) {
          drawPixelCloud(
            ctx,
            cloud.x,
            cloud.yRatio * m.playableHeight,
            cloud.scale,
            m.px
          );
        }

        // 3. Stepped Retro Mario Hills on Horizon (Primary-tinted)
        const hillBaseY = m.playableHeight;
        for (let hx = -220; hx <= m.width + 220; hx += 220) {
          drawPixelHill(
            ctx,
            hx - g.hillOffset * 0.55,
            hillBaseY,
            136,
            68,
            m.px,
            '#93C5FD',
            '#DBEAFE',
            '#60A5FA'
          );
          drawPixelHill(
            ctx,
            hx + 96 - g.hillOffset,
            hillBaseY,
            108,
            46,
            m.px,
            '#38BDF8',
            '#BAE6FD',
            '#0284C7'
          );
        }

        // 4. Mario Bros Pixel Pipes (Primary #004A74 theme + #FED400 accent pipe)
        for (const pipe of g.pipes) {
          if (pipe.x > m.width + 40 || pipe.x + m.pipeWidth < -40) continue;
          const gapCenterY = pipe.gapCenterRatio * m.playableHeight;
          const topPipeHeight = Math.max(24, snap(gapCenterY - pipe.gapHeight / 2, m.px));
          const bottomPipeY = Math.min(
            m.playableHeight - 24,
            snap(gapCenterY + pipe.gapHeight / 2, m.px)
          );
          const bottomPipeHeight = Math.max(0, m.playableHeight - bottomPipeY);

          drawPixelPipe(ctx, pipe.x, 0, m.pipeWidth, topPipeHeight, true, pipe.theme, m.px);
          drawPixelPipe(
            ctx,
            pipe.x,
            bottomPipeY,
            m.pipeWidth,
            bottomPipeHeight,
            false,
            pipe.theme,
            m.px
          );
        }

        // 5. Scrolling Mario Bros Pixel Brick Ground (#004A74 Primary Brick Theme)
        const gy = m.playableHeight;
        const capH = m.px * 4;
        const brickW = m.px * 8;
        const brickH = m.px * 4;
        const offsetPx = snap(g.groundOffset, m.px);

        // Brick wall base
        ctx.fillStyle = '#013452';
        ctx.fillRect(0, gy + capH, m.width, m.groundHeight - capH);

        const brickRows = Math.ceil((m.groundHeight - capH) / brickH) + 1;
        for (let r = 0; r < brickRows; r++) {
          const rowY = gy + capH + r * brickH;
          const stagger = (r % 2) * (brickW / 2);
          for (let bx = -brickW * 2; bx < m.width + brickW * 2; bx += brickW) {
            const drawX = bx - offsetPx + stagger;
            // Brick face
            ctx.fillStyle = '#004A74';
            ctx.fillRect(drawX + 1, rowY + 1, brickW - 2, brickH - 2);
            // Top & left pixel bevel
            ctx.fillStyle = '#0A6399';
            ctx.fillRect(drawX + 1, rowY + 1, brickW - 3, m.px * 0.75);
            ctx.fillRect(drawX + 1, rowY + 1, m.px * 0.75, brickH - 3);
            // Bottom & right shadow bevel
            ctx.fillStyle = '#00263D';
            ctx.fillRect(drawX + 1, rowY + brickH - m.px * 0.75 - 1, brickW - 2, m.px * 0.75);
          }
        }

        // Walkable Top Platform Edge (Crisp Primary Sky + Gold Pixel Rivets)
        ctx.fillStyle = '#001E30';
        ctx.fillRect(0, gy, m.width, capH);
        ctx.fillStyle = '#0284C7';
        ctx.fillRect(0, gy + 2, m.width, capH - 4);
        ctx.fillStyle = '#7DD3FC';
        ctx.fillRect(0, gy + 2, m.width, m.px);

        // Scrolling pixel block notches along top platform
        ctx.fillStyle = '#FED400';
        for (let sx = -brickW; sx < m.width + brickW; sx += brickW) {
          ctx.fillRect(sx - offsetPx + m.px * 3, gy + m.px * 1.75, m.px * 2, m.px);
        }

        // 6. Rotating Transparent PNG Xeenaps Logo
        const birdY = g.birdYRatio * m.playableHeight;
        drawRotatingLogo(ctx, m.birdX, birdY, m.birdRadius, g.rotationRad);

        // 7. Pixel-Framed Prompt Cards (Start / Resume / Game Over)
        const drawPixelPromptBox = (
          bx: number,
          by: number,
          boxW: number,
          boxH: number,
          borderColor: string
        ) => {
          const sx = snap(bx, m.px);
          const sy = snap(by, m.px);
          const sw = snap(boxW, m.px);
          const sh = snap(boxH, m.px);

          // Hard pixel drop shadow
          ctx.fillStyle = '#013452';
          ctx.fillRect(sx + m.px, sy + m.px, sw, sh);

          // Crisp border + fill
          ctx.fillStyle = borderColor;
          ctx.fillRect(sx, sy, sw, sh);
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(sx + m.px, sy + m.px, sw - m.px * 2, sh - m.px * 2);

          // Retro gold corner pixel studs
          ctx.fillStyle = '#FED400';
          ctx.fillRect(sx + m.px * 1.5, sy + m.px * 1.5, m.px, m.px);
          ctx.fillRect(sx + sw - m.px * 2.5, sy + m.px * 1.5, m.px, m.px);
          ctx.fillRect(sx + m.px * 1.5, sy + sh - m.px * 2.5, m.px, m.px);
          ctx.fillRect(sx + sw - m.px * 2.5, sy + sh - m.px * 2.5, m.px, m.px);
        };

        if (!g.hasStarted && !g.gameOver) {
          const boxW = Math.min(m.width - 32, 344);
          const boxH = 76;
          const bx = (m.width - boxW) / 2;
          const by = Math.max(24, m.playableHeight * 0.64);
          drawPixelPromptBox(bx, by, boxW, boxH, '#004A74');

          ctx.fillStyle = '#004A74';
          ctx.font = '800 14px Inter, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('Tap Anywhere or Press Space', m.width / 2, by + 27);

          ctx.fillStyle = '#475569';
          ctx.font = '600 12px Inter, sans-serif';
          ctx.fillText('Keep touching to lift the rotating Xeenaps logo', m.width / 2, by + 51);
        } else if (g.awaitingResume && !paused) {
          const boxW = Math.min(m.width - 32, 316);
          const boxH = 56;
          const bx = (m.width - boxW) / 2;
          const by = m.playableHeight / 2 - boxH / 2;
          drawPixelPromptBox(bx, by, boxW, boxH, '#004A74');

          ctx.fillStyle = '#004A74';
          ctx.font = '800 13px Inter, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('Tap or Press Space to Resume', m.width / 2, by + boxH / 2);
        } else if (g.gameOver) {
          const boxW = Math.min(m.width - 32, 324);
          const boxH = 108;
          const bx = (m.width - boxW) / 2;
          const by = m.playableHeight / 2 - boxH / 2;
          drawPixelPromptBox(bx, by, boxW, boxH, '#BE123C');

          ctx.fillStyle = '#BE123C';
          ctx.font = '800 16px Inter, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('Game Over', m.width / 2, by + 28);

          ctx.fillStyle = '#004A74';
          ctx.font = '700 13px Inter, sans-serif';
          ctx.fillText(
            `Score: ${g.score}   ·   Best: ${bestScoreRef.current}`,
            m.width / 2,
            by + 56
          );

          ctx.fillStyle = '#64748B';
          ctx.font = '600 12px Inter, sans-serif';
          ctx.fillText('Tap anywhere or press Space to fly again', m.width / 2, by + 82);
        }

        ctx.restore();
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [onBestScoreChange, onScoreChange, spawnNextPipe]);

  return (
    <div
      ref={containerRef}
      className="relative w-full h-full overflow-hidden select-none touch-none"
    >
      <canvas
        ref={canvasRef}
        onPointerDown={(e) => {
          e.preventDefault();
          triggerFlap();
        }}
        className="w-full h-full block cursor-pointer select-none touch-none"
      />
    </div>
  );
};

export default FlappyLogoCanvas;
