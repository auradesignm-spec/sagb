import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { CheckCircle2, Sparkles, Trophy } from 'lucide-react';
import { CELEBRATION_EVENT, type CelebrationPayload } from '../lib/celebration';

const CONFETTI_COLORS = ['#630404', '#8A0B0B', '#FFFFFF', '#FACC15', '#FB7185', '#F8FAFC'];

interface ParticleSpec {
  id: number;
  x: number;
  y: number;
  rotate: number;
  color: string;
  w: number;
  h: number;
  rounded: boolean;
  delay: number;
}

function buildParticles(seed: number): ParticleSpec[] {
  const list: ParticleSpec[] = [];
  const count = 36;
  for (let i = 0; i < count; i += 1) {
    const pseudo = Math.sin(seed * 127.1 + i * 311.7) * 43758.5453;
    const r1 = pseudo - Math.floor(pseudo);
    const pseudo2 = Math.sin(seed * 269.5 + i * 183.3) * 43758.5453;
    const r2 = pseudo2 - Math.floor(pseudo2);
    const angle = (Math.PI * 2 * i) / count + (r1 - 0.5) * 0.35;
    const distance = 120 + r2 * 210;
    list.push({
      id: i,
      x: Math.cos(angle) * distance,
      y: Math.sin(angle) * distance - 30 + r1 * 80,
      rotate: (r1 > 0.5 ? 1 : -1) * (180 + Math.round(r2 * 420)),
      color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
      w: i % 3 === 0 ? 10 : 7,
      h: i % 3 === 0 ? 10 : 14,
      rounded: i % 4 === 0,
      delay: (i % 6) * 0.025,
    });
  }
  return list;
}

export const CelebrationBurst: React.FC = () => {
  const [active, setActive] = useState<CelebrationPayload | null>(null);

  useEffect(() => {
    let timer: number | undefined;
    const onCelebrate = (e: Event) => {
      const custom = e as CustomEvent<CelebrationPayload>;
      if (!custom.detail) return;
      setActive(custom.detail);
      if (timer) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        setActive(null);
      }, 2800);
    };
    window.addEventListener(CELEBRATION_EVENT, onCelebrate);
    return () => {
      window.removeEventListener(CELEBRATION_EVENT, onCelebrate);
      if (timer) window.clearTimeout(timer);
    };
  }, []);

  const particles = useMemo(() => (active ? buildParticles(active.id) : []), [active]);

  const Icon =
    active?.tone === 'points' ? Trophy : active?.tone === 'publish' ? Sparkles : CheckCircle2;

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-0 z-[80] flex items-start justify-center pt-16 sm:pt-20 overflow-hidden no-print"
    >
      <AnimatePresence>
        {active && (
          <div key={active.id} className="relative flex flex-col items-center">
            {/* Confetti burst */}
            <div className="pointer-events-none absolute top-6 left-1/2 -translate-x-1/2">
              {particles.map((p) => (
                <motion.span
                  key={p.id}
                  initial={{ x: 0, y: 0, scale: 0, opacity: 1, rotate: 0 }}
                  animate={{
                    x: p.x,
                    y: p.y + 110,
                    scale: [0, 1.15, 0.9, 0.6],
                    opacity: [1, 1, 0.85, 0],
                    rotate: p.rotate,
                  }}
                  transition={{
                    duration: 1.55,
                    delay: p.delay,
                    ease: [0.16, 1, 0.3, 1],
                  }}
                  style={{
                    position: 'absolute',
                    width: p.w,
                    height: p.h,
                    backgroundColor: p.color,
                    borderRadius: p.rounded ? '9999px' : '3px',
                    boxShadow: '0 2px 6px rgba(0,0,0,0.2)',
                  }}
                />
              ))}
            </div>

            {/* Celebratory Badge Banner */}
            <motion.div
              initial={{ opacity: 0, scale: 0.65, y: -24 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.88, y: -18 }}
              transition={{ type: 'spring', stiffness: 440, damping: 24 }}
              className="relative z-10 flex items-center gap-3.5 px-5 py-3.5 rounded-2xl bg-[#0B0B0F] text-white border-2 border-[#630404] shadow-[0_18px_50px_-10px_rgba(99, 4, 4,0.55)]"
            >
              <motion.div
                initial={{ rotate: -20, scale: 0.7 }}
                animate={{ rotate: [0, -10, 10, 0], scale: 1 }}
                transition={{ duration: 0.6, ease: 'easeOut' }}
                className="w-11 h-11 rounded-xl bg-[#630404] text-white flex items-center justify-center shrink-0 shadow-lg shadow-[#630404]/50"
              >
                <Icon className="w-5 h-5 text-white" />
              </motion.div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-sm sm:text-base font-extrabold text-white whitespace-nowrap">
                    {active.title}
                  </span>
                  {active.badge && (
                    <span className="px-2 py-0.5 rounded-full bg-white text-[#0A0A0A] font-mono text-xs font-extrabold tabular-nums">
                      {active.badge}
                    </span>
                  )}
                </div>
                {active.subtitle && (
                  <p className="text-xs text-zinc-200 mt-0.5">{active.subtitle}</p>
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};
