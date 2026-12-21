import React, { useCallback, useRef } from 'react';
import { motion, useMotionValue, useReducedMotion, useSpring, useTransform } from 'framer-motion';
import { ArrowLeft, Lock } from 'lucide-react';
import { formatMembersCount } from '../lib/rbac';
import { departmentCopy, pickText, type LangMode } from '../lib/i18n';
import type { Department } from '../types/sagb';

interface DepartmentCardProps {
  dept: Department;
  index: number;
  icon: React.FC<{ className?: string }>;
  allowed: boolean;
  isDeptHead: boolean;
  isAdmin: boolean;
  deptMembersCount: number;
  headNames: string;
  lang: LangMode;
  onSelect: () => void;
}

const cardVariants = {
  hidden: { opacity: 0, y: 16 },
  show: (i: number) => ({
    opacity: 1,
    y: 0,
    transition: { delay: i * 0.06, duration: 0.38, ease: [0.16, 1, 0.3, 1] as const },
  }),
};

export const DepartmentCard: React.FC<DepartmentCardProps> = ({
  dept,
  index,
  icon: Icon,
  allowed,
  isDeptHead,
  isAdmin,
  deptMembersCount,
  headNames,
  lang,
  onSelect,
}) => {
  const isEn = lang === 'en';
  const deptText = departmentCopy(dept.slug, lang, dept.name, dept.description);
  const cardRef = useRef<HTMLButtonElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const prefersReduced = useReducedMotion();

  const rawX = useMotionValue(0);
  const rawY = useMotionValue(0);

  const rotateY = useSpring(useTransform(rawX, [-0.5, 0.5], [-5.5, 5.5]), {
    stiffness: 300,
    damping: 26,
    mass: 0.6,
  });
  const rotateX = useSpring(useTransform(rawY, [-0.5, 0.5], [5.5, -5.5]), {
    stiffness: 300,
    damping: 26,
    mass: 0.6,
  });

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLButtonElement>) => {
      if (!allowed || prefersReduced || !cardRef.current) return;
      const rect = cardRef.current.getBoundingClientRect();
      const px = e.clientX - rect.left;
      const py = e.clientY - rect.top;
      const nx = Math.max(-0.5, Math.min(0.5, px / rect.width - 0.5));
      const ny = Math.max(-0.5, Math.min(0.5, py / rect.height - 0.5));

      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      rafRef.current = requestAnimationFrame(() => {
        if (!cardRef.current) return;
        cardRef.current.style.setProperty('--mx', `${px.toFixed(1)}px`);
        cardRef.current.style.setProperty('--my', `${py.toFixed(1)}px`);
        rawX.set(nx);
        rawY.set(ny);
      });
    },
    [allowed, prefersReduced, rawX, rawY]
  );

  const handlePointerLeave = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    rawX.set(0);
    rawY.set(0);
  }, [rawX, rawY]);

  return (
    <div className="sagb-dept-perspective h-full">
      <motion.button
        ref={cardRef}
        type="button"
        custom={index + 2}
        variants={cardVariants}
        initial="hidden"
        animate="show"
        whileTap={allowed && !prefersReduced ? { scale: 0.975 } : undefined}
        disabled={!allowed}
        onClick={onSelect}
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
        style={
          allowed && !prefersReduced
            ? {
                rotateX,
                rotateY,
                transformStyle: 'preserve-3d',
              }
            : undefined
        }
        className={`group relative w-full h-full ${
          isEn ? 'text-left' : 'text-right'
        } sagb-panel rounded-xl p-6 flex flex-col justify-between min-h-[196px] overflow-hidden ${
          allowed
            ? 'sagb-dept-card cursor-pointer'
            : 'opacity-50 cursor-not-allowed'
        }`}
        data-delay={index}
      >
        {allowed && (
          <>
            {/* Top specular ignition rail */}
            <span aria-hidden="true" className="sagb-dept-top-rail" />

            {/* Cursor-tracking radial crimson spotlight */}
            <span aria-hidden="true" className="sagb-dept-spotlight" />

            {/* Cursor-tracking glowing border rim */}
            <span aria-hidden="true" className="sagb-dept-border-glow" />

            {/* Always-on staggered katana sheen + overdrive slash on hover */}
            <span
              aria-hidden="true"
              className="sagb-dept-slash"
              style={{ animationDelay: `${index * 1.4}s` }}
            />

            {/* Anime HUD Corner Reticles */}
            <span aria-hidden="true" className="sagb-dept-corner sagb-dept-corner-tl" />
            <span aria-hidden="true" className="sagb-dept-corner sagb-dept-corner-tr" />
            <span aria-hidden="true" className="sagb-dept-corner sagb-dept-corner-bl" />
            <span aria-hidden="true" className="sagb-dept-corner sagb-dept-corner-br" />
          </>
        )}

        <div className="relative z-10">
          <div className="flex items-center justify-between mb-4">
            <div className="relative">
              {allowed && (
                <span aria-hidden="true" className="sagb-dept-icon-ring" />
              )}
              <div
                className={`relative z-10 w-11 h-11 rounded-xl flex items-center justify-center transition-all duration-300 ${
                  allowed
                    ? 'sagb-dept-icon-box bg-gradient-to-br from-[#8F1219] to-[#5A0A0E] text-white'
                    : 'border border-[var(--border)] text-[var(--text)] opacity-60'
                }`}
              >
                <Icon className="w-5 h-5 transition-transform duration-300 group-hover:scale-110" />
              </div>
            </div>

            {allowed ? (
              <div className="flex items-center gap-2">
                {isDeptHead && (
                  <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-md bg-[#630404]/15 text-[#630404] border border-[#630404]/35 transition-colors duration-200 group-hover:bg-[#630404]/25 group-hover:border-[#8F1219]/60">
                    {isAdmin
                      ? pickText(lang, 'أدمن', 'Admin')
                      : pickText(lang, 'صلاحية كاملة', 'Full Access')}
                  </span>
                )}
                <ArrowLeft className="w-4 h-4 text-[#630404] sagb-dir-arrow transition-transform duration-200 group-hover:-translate-x-1.5" />
              </div>
            ) : (
              <Lock className="w-4 h-4 text-[var(--text)] opacity-50" />
            )}
          </div>

          <h4 className="text-lg font-extrabold text-[var(--text)] mb-1.5 transition-colors duration-200 group-hover:text-[#8F1219] dark:group-hover:text-white">
            {deptText.name}
          </h4>
          <p className="text-sm text-[var(--text)] opacity-75 leading-relaxed transition-opacity duration-200 group-hover:opacity-95">
            {deptText.description}
          </p>
        </div>

        <div className="relative z-10 pt-4 mt-4 border-t border-[var(--border-subtle)] flex flex-wrap items-center gap-2 text-xs text-[var(--text)] opacity-65 transition-all duration-200 group-hover:opacity-90 group-hover:border-[#8F1219]/35">
          <span className="tabular-nums">
            {isEn ? `${deptMembersCount} members` : formatMembersCount(deptMembersCount)}
          </span>
          <span aria-hidden="true">·</span>
          <span className="truncate">
            {headNames
              ? `${pickText(lang, 'المدير:', 'Head:')} ${headNames}`
              : pickText(lang, 'دون مدير معين', 'No head assigned')}
          </span>
        </div>
      </motion.button>
    </div>
  );
};
