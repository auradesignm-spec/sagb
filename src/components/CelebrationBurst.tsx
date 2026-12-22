import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { CheckCircle2, Sparkles, Trophy } from 'lucide-react';
import {
  CELEBRATION_EVENT,
  getConfettiConfig,
  type CelebrationPayload,
  type ConfettiConfig,
} from '../lib/celebration';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  w: number;
  h: number;
  color: string;
  shape: 'rect' | 'square' | 'circle';
  rotation: number;
  rotationSpeed: number;
  tilt: number;
  tiltSpeed: number;
  wobble: number;
  wobbleSpeed: number;
  gravity: number;
  drag: number;
  lifeOffset: number;
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function isLightThemeActive(): boolean {
  if (typeof document === 'undefined') return false;
  return document.documentElement.classList.contains('light');
}

function spawnParticles(width: number, height: number, config: ConfettiConfig): Particle[] {
  const particles: Particle[] = [];
  const origins = [
    { x: width * 0.5, y: Math.min(110, height * 0.16), angleBias: 0 },
    { x: width * 0.34, y: Math.min(126, height * 0.2), angleBias: 0.22 },
    { x: width * 0.66, y: Math.min(126, height * 0.2), angleBias: -0.22 },
  ];

  const halfSpreadRad = ((config.spreadDeg * Math.PI) / 180) * 0.5;

  for (let i = 0; i < config.particleCount; i += 1) {
    const origin = origins[i % origins.length];
    const randAngle = (Math.random() * 2 - 1) * halfSpreadRad;
    // Shoot upward in a celebratory fan, then let gravity arc ribbons down naturally.
    const angle = -Math.PI * 0.5 + randAngle + origin.angleBias;
    const speed = config.speedMin + Math.random() * (config.speedMax - config.speedMin);
    const shapeRoll = i % 5;
    const shape: Particle['shape'] = shapeRoll === 0 ? 'circle' : shapeRoll === 3 ? 'square' : 'rect';
    const w = shape === 'rect' ? 5 + Math.random() * 4 : 6 + Math.random() * 4;
    const h = shape === 'rect' ? 10 + Math.random() * 6 : w;

    particles.push({
      x: origin.x + (Math.random() - 0.5) * 32,
      y: origin.y + (Math.random() - 0.5) * 18,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - Math.random() * 2.5,
      w,
      h,
      color: config.palette[i % config.palette.length],
      shape,
      rotation: Math.random() * Math.PI * 2,
      rotationSpeed: (Math.random() - 0.5) * 0.22,
      tilt: Math.random() * Math.PI * 2,
      tiltSpeed: 0.08 + Math.random() * 0.12,
      wobble: Math.random() * Math.PI * 2,
      wobbleSpeed: 0.06 + Math.random() * 0.08,
      gravity: config.gravity * (0.88 + Math.random() * 0.24),
      drag: 0.965 + Math.random() * 0.015,
      lifeOffset: Math.random() * 0.18,
    });
  }

  return particles;
}

const ConfettiCanvas: React.FC<{
  celebration: CelebrationPayload;
  onComplete: (id: number) => void;
}> = ({ celebration, onComplete }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      onComplete(celebration.id);
      return;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      onComplete(celebration.id);
      return;
    }

    const config = getConfettiConfig(celebration);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      canvas.width = Math.max(1, Math.floor(vw * dpr));
      canvas.height = Math.max(1, Math.floor(vh * dpr));
      canvas.style.width = `${vw}px`;
      canvas.style.height = `${vh}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    const particles = spawnParticles(window.innerWidth, window.innerHeight, config);
    const lightTheme = isLightThemeActive();
    const startAt = performance.now();
    let rafId = 0;
    let lastFrameAt = startAt;
    let finished = false;

    const cleanup = () => {
      if (finished) return;
      finished = true;
      if (rafId) cancelAnimationFrame(rafId);
      ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      onComplete(celebration.id);
    };

    const onVisibilityChange = () => {
      if (document.hidden) {
        cleanup();
      }
    };

    window.addEventListener('resize', resize);
    document.addEventListener('visibilitychange', onVisibilityChange);

    const step = (now: number) => {
      if (finished) return;
      const elapsed = now - startAt;
      const progress = Math.min(1, elapsed / config.durationMs);
      const dt = Math.min(2.2, Math.max(0.4, (now - lastFrameAt) / 16.6667));
      lastFrameAt = now;

      const vw = window.innerWidth;
      const vh = window.innerHeight;
      ctx.clearRect(0, 0, vw, vh);

      for (let i = 0; i < particles.length; i += 1) {
        const p = particles[i];
        p.vx *= Math.pow(p.drag, dt);
        p.vy = p.vy * Math.pow(p.drag, dt) + p.gravity * dt;
        p.wobble += p.wobbleSpeed * dt;
        p.x += (p.vx + Math.sin(p.wobble) * 0.65) * dt;
        p.y += p.vy * dt;
        p.rotation += p.rotationSpeed * dt;
        p.tilt += p.tiltSpeed * dt;

        const fadeStart = 0.62 - p.lifeOffset * 0.35;
        const alpha =
          progress <= fadeStart ? 1 : Math.max(0, 1 - (progress - fadeStart) / (1 - fadeStart));
        if (alpha <= 0.01 || p.y > vh + 40) continue;

        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rotation);
        const tiltScale = Math.max(0.22, Math.abs(Math.cos(p.tilt)));
        ctx.scale(1, tiltScale);
        ctx.fillStyle = p.color;

        if (p.shape === 'circle') {
          ctx.beginPath();
          ctx.arc(0, 0, p.w * 0.5, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillRect(-p.w * 0.5, -p.h * 0.5, p.w, p.h);
        }

        // Crisp hairline rim so charcoal pops on dark mode & white pops on light mode (strictly monochrome).
        if (!lightTheme && p.color === '#0A0A0A') {
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.32)';
          ctx.lineWidth = 1;
          if (p.shape === 'circle') {
            ctx.stroke();
          } else {
            ctx.strokeRect(-p.w * 0.5, -p.h * 0.5, p.w, p.h);
          }
        } else if (lightTheme && p.color === '#FFFFFF') {
          ctx.strokeStyle = 'rgba(10, 10, 10, 0.22)';
          ctx.lineWidth = 1;
          if (p.shape === 'circle') {
            ctx.stroke();
          } else {
            ctx.strokeRect(-p.w * 0.5, -p.h * 0.5, p.w, p.h);
          }
        }

        ctx.restore();
      }

      if (progress >= 1) {
        cleanup();
        return;
      }

      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [celebration, onComplete]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[79] w-screen h-screen no-print sagb-celebration-layer"
    />
  );
};

export const CelebrationBurst: React.FC = () => {
  const [active, setActive] = useState<CelebrationPayload | null>(null);
  const [canvasRun, setCanvasRun] = useState<CelebrationPayload | null>(null);

  useEffect(() => {
    let badgeTimer: number | undefined;

    const onCelebrate = (e: Event) => {
      const custom = e as CustomEvent<CelebrationPayload>;
      if (!custom.detail) return;

      const payload = custom.detail;
      const reduced = prefersReducedMotion();
      const config = getConfettiConfig(payload);

      setActive(payload);
      if (reduced || document.hidden) {
        setCanvasRun(null);
      } else {
        setCanvasRun(payload);
      }

      if (badgeTimer) window.clearTimeout(badgeTimer);
      badgeTimer = window.setTimeout(() => {
        setActive((curr) => (curr?.id === payload.id ? null : curr));
      }, Math.min(2600, Math.max(2000, config.durationMs + 450)));
    };

    const onVisibilityChange = () => {
      if (document.hidden) {
        setCanvasRun(null);
      }
    };

    window.addEventListener(CELEBRATION_EVENT, onCelebrate);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener(CELEBRATION_EVENT, onCelebrate);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      if (badgeTimer) window.clearTimeout(badgeTimer);
    };
  }, []);

  const handleCanvasComplete = useRef((completedId: number) => {
    setCanvasRun((curr) => (curr?.id === completedId ? null : curr));
  }).current;

  if (!active && !canvasRun) {
    return null;
  }

  const Icon =
    active?.tone === 'points' ? Trophy : active?.tone === 'publish' ? Sparkles : CheckCircle2;

  return (
    <>
      {canvasRun && (
        <ConfettiCanvas
          key={canvasRun.id}
          celebration={canvasRun}
          onComplete={handleCanvasComplete}
        />
      )}

      {active && (
        <div
          aria-live="polite"
          className="pointer-events-none fixed inset-x-0 top-0 z-[80] flex justify-center pt-16 sm:pt-20 px-3 overflow-hidden no-print sagb-celebration-layer"
        >
          <AnimatePresence mode="wait">
            <motion.div
              key={active.id}
              initial={{ opacity: 0, scale: 0.9, y: -16 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94, y: -12 }}
              transition={{ type: 'spring', stiffness: 420, damping: 28 }}
              className="flex items-center gap-3 max-w-[calc(100vw-1.5rem)] px-4 sm:px-5 py-3 sm:py-3.5 rounded-2xl bg-[#0A0A0A] text-white border-2 border-[#6E0C12] shadow-[0_18px_50px_-10px_rgba(90,10,14,0.55)]"
            >
              <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-[#5A0A0E] text-white flex items-center justify-center shrink-0 shadow-lg shadow-[#5A0A0E]/50">
                <Icon className="w-5 h-5 text-white" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center flex-wrap gap-2">
                  <span className="text-sm sm:text-base font-extrabold text-white break-words">
                    {active.title}
                  </span>
                  {active.badge && (
                    <span className="px-2 py-0.5 rounded-full bg-white text-[#0A0A0A] font-mono text-xs font-extrabold tabular-nums shrink-0">
                      {active.badge}
                    </span>
                  )}
                </div>
                {active.subtitle && (
                  <p className="text-xs text-zinc-200 mt-0.5 break-words">{active.subtitle}</p>
                )}
              </div>
            </motion.div>
          </AnimatePresence>
        </div>
      )}
    </>
  );
};
