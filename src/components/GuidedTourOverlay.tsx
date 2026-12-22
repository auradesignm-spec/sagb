import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  Building2,
  CalendarClock,
  CheckCircle2,
  Compass,
  LayoutDashboard,
  Lightbulb,
  Lock,
  MessageSquare,
  Shield,
  UserPlus,
  UserRound,
  X,
} from 'lucide-react';
import { pickText, useLang } from '../lib/i18n';
import { getTourStepAccess, TOUR_STEPS, type TourStepDefinition } from '../lib/tour';
import type { AppRoute, MemberProfile } from '../types/sagb';

interface TargetRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

interface GuidedTourOverlayProps {
  open: boolean;
  currentUser: MemberProfile | null;
  activeRoute: AppRoute;
  onClose: (completed: boolean) => void;
  onNavigateAllowed: (route: AppRoute) => void;
  onRequestMobileSidebar: (visible: boolean) => void;
}

const STEP_ICONS: Record<string, React.FC<{ className?: string }>> = {
  dashboard: LayoutDashboard,
  chat: MessageSquare,
  profile: UserRound,
  'admin-requests': UserPlus,
  'admin-roles': Shield,
  'admin-points': Award,
  'dept-management': Building2,
  'dept-planning': CalendarClock,
  'dept-ideas': Lightbulb,
};

function findVisibleTarget(step: TourStepDefinition): HTMLElement | null {
  if (typeof document === 'undefined') return null;
  const candidates = [step.targetId, step.fallbackTargetId].filter(
    (id): id is string => Boolean(id)
  );
  for (const id of candidates) {
    const nodes = document.querySelectorAll<HTMLElement>(`[data-tour-id="${id}"]`);
    for (const node of nodes) {
      const rect = node.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        return node;
      }
    }
  }
  return null;
}

export const GuidedTourOverlay: React.FC<GuidedTourOverlayProps> = ({
  open,
  currentUser,
  activeRoute,
  onClose,
  onNavigateAllowed,
  onRequestMobileSidebar,
}) => {
  const lang = useLang();
  const isEn = lang === 'en';
  const prefersReducedMotion = useReducedMotion();

  const [stepIndex, setStepIndex] = useState(0);
  const [targetRect, setTargetRect] = useState<TargetRect | null>(null);
  const [isFallbackAnchor, setIsFallbackAnchor] = useState(false);
  const [viewport, setViewport] = useState({ width: 1280, height: 800 });

  const step = TOUR_STEPS[stepIndex] ?? TOUR_STEPS[0];
  const isFirst = stepIndex === 0;
  const isLast = stepIndex === TOUR_STEPS.length - 1;
  const progressPct = ((stepIndex + 1) / TOUR_STEPS.length) * 100;

  const access = useMemo(() => getTourStepAccess(step, currentUser), [step, currentUser]);
  const StepIcon = STEP_ICONS[step.id] ?? Compass;

  // Reset to step 0 and open mobile sidebar drawer when starting
  useEffect(() => {
    if (!open) return;
    setStepIndex(0);
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      onRequestMobileSidebar(true);
    }
  }, [open, onRequestMobileSidebar]);

  const measureTarget = useCallback(() => {
    if (typeof window === 'undefined') return;
    setViewport({ width: window.innerWidth, height: window.innerHeight });

    const primaryNodes = document.querySelectorAll<HTMLElement>(`[data-tour-id="${step.targetId}"]`);
    let foundPrimary: HTMLElement | null = null;
    for (const node of primaryNodes) {
      const r = node.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        foundPrimary = node;
        break;
      }
    }

    const el = foundPrimary ?? findVisibleTarget(step);
    setIsFallbackAnchor(!foundPrimary && Boolean(el));
    if (!el) {
      setTargetRect(null);
      return;
    }

    const rect = el.getBoundingClientRect();
    const pad = 6;
    setTargetRect({
      top: Math.max(4, rect.top - pad),
      left: Math.max(4, rect.left - pad),
      width: Math.min(window.innerWidth - 8, rect.width + pad * 2),
      height: Math.min(window.innerHeight - 8, rect.height + pad * 2),
    });
  }, [step]);

  // Ensure target is scrolled into view and tracked on resize/scroll
  useEffect(() => {
    if (!open) return;
    const isDesktop = typeof window !== 'undefined' && window.innerWidth >= 1024;
    if (!isDesktop) {
      onRequestMobileSidebar(true);
    }

    const el = findVisibleTarget(step);
    if (el) {
      el.scrollIntoView({ block: 'nearest', behavior: prefersReducedMotion ? 'auto' : 'smooth' });
    }

    measureTarget();
    const timer1 = window.setTimeout(measureTarget, 120);
    const timer2 = window.setTimeout(measureTarget, 320);

    const handleChange = () => measureTarget();
    window.addEventListener('resize', handleChange);
    window.addEventListener('scroll', handleChange, true);
    return () => {
      window.clearTimeout(timer1);
      window.clearTimeout(timer2);
      window.removeEventListener('resize', handleChange);
      window.removeEventListener('scroll', handleChange, true);
    };
  }, [open, step, measureTarget, onRequestMobileSidebar, prefersReducedMotion]);

  const handleNext = useCallback(() => {
    if (isLast) {
      onClose(true);
    } else {
      setStepIndex((prev) => Math.min(TOUR_STEPS.length - 1, prev + 1));
    }
  }, [isLast, onClose]);

  const handlePrev = useCallback(() => {
    setStepIndex((prev) => Math.max(0, prev - 1));
  }, []);

  // Keyboard navigation
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose(false);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        if (isEn) handleNext();
        else handlePrev();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        if (isEn) handlePrev();
        else handleNext();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, isEn, handleNext, handlePrev, onClose]);

  const isDesktop = viewport.width >= 1024;
  const cardWidth = Math.min(410, viewport.width - 32);

  // Position the explanatory card next to the sidebar target on desktop
  const cardStyle = useMemo<React.CSSProperties>(() => {
    if (!isDesktop) {
      return {
        bottom: 16,
        left: 16,
        right: 16,
        maxHeight: '62vh',
      };
    }

    const gap = 22;
    const approxCardHeight = 360;
    const topBase = targetRect ? targetRect.top - 16 : viewport.height / 2 - approxCardHeight / 2;
    const top = Math.max(20, Math.min(viewport.height - approxCardHeight - 20, topBase));

    if (!targetRect) {
      return {
        top,
        left: Math.max(16, (viewport.width - cardWidth) / 2),
        width: cardWidth,
      };
    }

    if (isEn) {
      const preferredLeft = targetRect.left + targetRect.width + gap;
      const left = Math.min(viewport.width - cardWidth - 20, Math.max(20, preferredLeft));
      return { top, left, width: cardWidth };
    }

    const preferredLeft = targetRect.left - gap - cardWidth;
    const left = Math.max(20, Math.min(viewport.width - cardWidth - 20, preferredLeft));
    return { top, left, width: cardWidth };
  }, [isDesktop, targetRect, viewport.width, viewport.height, cardWidth, isEn]);

  const PrevIcon = isEn ? ArrowLeft : ArrowRight;
  const NextIcon = isEn ? ArrowRight : ArrowLeft;

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-[70] no-print"
          role="dialog"
          aria-modal="true"
          aria-labelledby="sagb-tour-title"
          dir={isEn ? 'ltr' : 'rtl'}
        >
          {/* SVG dimmed backdrop with spotlight cutout */}
          <motion.svg
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: prefersReducedMotion ? 0 : 0.18 }}
            className="fixed inset-0 w-full h-full pointer-events-auto"
            aria-hidden="true"
            onClick={() => onClose(false)}
          >
            <defs>
              <mask id="sagb-tour-spotlight-mask">
                <rect x="0" y="0" width="100%" height="100%" fill="white" />
                {targetRect && (
                  <rect
                    x={targetRect.left}
                    y={targetRect.top}
                    width={targetRect.width}
                    height={targetRect.height}
                    rx={12}
                    fill="black"
                  />
                )}
              </mask>
            </defs>
            <rect
              x="0"
              y="0"
              width="100%"
              height="100%"
              fill="rgba(7, 7, 9, 0.72)"
              mask="url(#sagb-tour-spotlight-mask)"
            />
          </motion.svg>

          {/* Crisp crimson highlight frame around target */}
          {targetRect && (
            <div
              aria-hidden="true"
              className="fixed pointer-events-none rounded-xl border-2 border-[#8A0B0B] transition-all duration-200"
              style={{
                top: targetRect.top,
                left: targetRect.left,
                width: targetRect.width,
                height: targetRect.height,
                boxShadow: '0 0 0 4px rgba(99, 4, 4, 0.28)',
              }}
            />
          )}

          {/* Explanatory Tour Card */}
          <motion.div
            key={step.id}
            initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 8, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 6, scale: 0.98 }}
            transition={{ duration: prefersReducedMotion ? 0 : 0.2, ease: [0.16, 1, 0.3, 1] }}
            style={cardStyle}
            className="fixed z-10 flex flex-col rounded-2xl bg-[var(--surface)] text-[var(--text)] border border-[var(--border)] shadow-2xl overflow-hidden"
          >
            {/* Linear Progress Track */}
            <div className="h-1 w-full bg-[var(--hover-bg)]" aria-hidden="true">
              <div
                className="h-full bg-[#630404] transition-transform duration-200"
                style={{
                  transform: `scaleX(${progressPct / 100})`,
                  transformOrigin: isEn ? 'left' : 'right',
                }}
              />
            </div>

            <div className="p-5 sm:p-6 overflow-y-auto space-y-4">
              {/* Top Kicker + Close */}
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-[#630404]/15 border border-[#630404]/35 text-[#630404] dark:text-[#e25d5d] flex items-center justify-center shrink-0">
                    <StepIcon className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs text-[var(--text)] opacity-65">
                      <span>{isEn ? step.sectionLabel.en : step.sectionLabel.ar}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums" dir="ltr">
                        {stepIndex + 1} / {TOUR_STEPS.length}
                      </span>
                    </div>
                    <h2
                      id="sagb-tour-title"
                      className="text-lg font-extrabold text-[var(--text)] leading-snug text-balance"
                    >
                      {isEn ? step.title.en : step.title.ar}
                    </h2>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onClose(false)}
                  aria-label={pickText(lang, 'إغلاق الجولة', 'Close tour')}
                  className="p-1.5 rounded-lg text-[var(--text)] opacity-60 hover:opacity-100 hover:bg-[var(--hover-bg)] transition-colors cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Clean Unboxed Access Status Line */}
              <div className="flex items-start gap-2 pt-2 border-t border-[var(--border-subtle)] text-xs">
                {access.allowed ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                ) : (
                  <Lock className="w-4 h-4 text-[#8A0B0B] dark:text-[#e25d5d] shrink-0 mt-0.5" />
                )}
                <div className="space-y-0.5 leading-relaxed">
                  <div
                    className={`font-bold ${
                      access.allowed
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-[#630404] dark:text-[#e25d5d]'
                    }`}
                  >
                    {isEn ? access.statusText.en : access.statusText.ar}
                  </div>
                  <div className="text-[var(--text)] opacity-70">
                    {isEn ? access.requirementText.en : access.requirementText.ar}
                    {isFallbackAnchor && !access.allowed && (
                      <span>
                        {' '}
                        {pickText(
                          lang,
                          '· لا يظهر الرابط في قائمتك لحماية بيانات الإدارة.',
                          '· Hidden from your menu to protect admin data.'
                        )}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Why This Section Exists */}
              <div className="space-y-1">
                <div className="text-xs font-extrabold text-[var(--text)] opacity-75">
                  {pickText(lang, 'لماذا يوجد هذا القسم؟', 'Why does this section exist?')}
                </div>
                <p className="text-sm text-[var(--text)] opacity-90 leading-relaxed">
                  {isEn ? step.why.en : step.why.ar}
                </p>
              </div>

              {/* What Happens Inside */}
              <div className="space-y-1.5">
                <div className="text-xs font-extrabold text-[var(--text)] opacity-75">
                  {pickText(lang, 'ماذا يحدث داخله؟', 'What happens inside?')}
                </div>
                <ul className="space-y-1.5 text-sm text-[var(--text)] opacity-85 leading-relaxed">
                  {step.whatHappens.map((point, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <span
                        aria-hidden="true"
                        className="mt-2 w-1.5 h-1.5 rounded-full bg-[#630404] shrink-0"
                      />
                      <span>{isEn ? point.en : point.ar}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Allowed Route Shortcut (Strictly hidden when unauthorized) */}
              {access.allowed && activeRoute !== step.route && (
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() => onNavigateAllowed(step.route)}
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-[#630404] dark:text-[#e25d5d] hover:underline underline-offset-4 cursor-pointer whitespace-nowrap"
                  >
                    <span>{pickText(lang, 'الانتقال إلى هذا القسم وإنهاء الجولة', 'Open this section & finish tour')}</span>
                    <NextIcon className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {/* Footer Controls */}
              <div className="pt-3 border-t border-[var(--border-subtle)] flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handlePrev}
                    disabled={isFirst}
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-lg text-xs font-bold border border-[var(--border)] text-[var(--text)] hover:bg-[var(--hover-bg)] transition-colors disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap"
                  >
                    <PrevIcon className="w-3.5 h-3.5" />
                    <span>{pickText(lang, 'السابق', 'Back')}</span>
                  </button>
                  {!isLast && (
                    <button
                      type="button"
                      onClick={() => onClose(false)}
                      className="px-2.5 py-2 rounded-lg text-xs font-semibold text-[var(--text)] opacity-65 hover:opacity-100 hover:bg-[var(--hover-bg)] transition-colors cursor-pointer whitespace-nowrap"
                    >
                      {pickText(lang, 'تخطي', 'Skip')}
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  onClick={handleNext}
                  className="sagb-btn-red inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-extrabold cursor-pointer whitespace-nowrap"
                >
                  <span>
                    {isLast
                      ? pickText(lang, 'إنهاء الجولة', 'Finish Tour')
                      : pickText(lang, 'التالي', 'Next')}
                  </span>
                  {!isLast && <NextIcon className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
