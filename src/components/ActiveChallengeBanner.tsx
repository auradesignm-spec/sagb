import React from 'react';
import { CalendarClock, Flame, Sparkles, Tag } from 'lucide-react';
import { usePortal } from '../context/PortalContext';
import { formatMuscatChallengeDeadline } from '../lib/gamification';
import { getIdeaCategoryMeta } from '../config/ideaFormFields';
import { pickText, useLang } from '../lib/i18n';
import type { DepartmentSlug } from '../types/sagb';

interface ActiveChallengeBannerProps {
  context?: 'dashboard' | 'ideas';
  className?: string;
}

const DEPT_LABELS: Record<DepartmentSlug | 'all', { ar: string; en: string }> = {
  all: { ar: 'كل الأقسام', en: 'All Departments' },
  management: { ar: 'الإدارة', en: 'Management' },
  planning: { ar: 'التخطيط', en: 'Planning' },
  ideas: { ar: 'الأفكار', en: 'Ideas' },
};

export const ActiveChallengeBanner: React.FC<ActiveChallengeBannerProps> = ({
  context = 'dashboard',
  className = '',
}) => {
  const { engagementConfig, setActiveRoute } = usePortal();
  const lang = useLang();
  const isEn = lang === 'en';
  const ch = engagementConfig.challenge;

  if (!ch.isActive || !ch.title.trim()) return null;

  const deadlineText = formatMuscatChallengeDeadline(ch.deadline, lang);
  const categoryMeta =
    ch.targetCategory !== 'all' ? getIdeaCategoryMeta(ch.targetCategory) : null;
  const deptLabel = DEPT_LABELS[ch.targetDepartment]?.[lang] || ch.targetDepartment;

  return (
    <section
      dir={isEn ? 'ltr' : 'rtl'}
      aria-label={pickText(lang, 'التحدي النشط', 'Active Challenge')}
      className={`rounded-2xl bg-[#111115] border border-[#6E0C12]/45 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${className}`}
    >
      <div className="flex items-start gap-3.5 min-w-0">
        <div className="w-10 h-10 rounded-xl bg-[#5A0A0E] text-white flex items-center justify-center shrink-0">
          <Flame className="w-5 h-5" />
        </div>
        <div className="min-w-0 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#5A0A0E] text-white text-[10px] font-extrabold tracking-wide">
              <Sparkles className="w-3 h-3" />
              {pickText(lang, 'تحدي نشط الآن', 'LIVE CHALLENGE')}
            </span>
            <span className="px-2 py-0.5 rounded-md bg-[#0A0A0D] border border-white/[0.1] text-[11px] font-bold text-zinc-300">
              {deptLabel}
            </span>
            {categoryMeta && (
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-bold ${categoryMeta.bgClass} ${categoryMeta.borderClass} ${categoryMeta.textClass}`}
              >
                <Tag className="w-3 h-3" />
                {categoryMeta.label}
              </span>
            )}
            {ch.bonusPoints > 0 && (
              <span className="px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/40 text-amber-300 text-[11px] font-extrabold tabular-nums">
                +{ch.bonusPoints} {pickText(lang, 'نقطة إضافية', 'bonus pts')}
              </span>
            )}
          </div>
          <h3 className="text-sm sm:text-base font-extrabold text-white truncate">
            {ch.title}
          </h3>
          {ch.description && (
            <p className="text-xs text-zinc-400 leading-relaxed max-w-2xl">
              {ch.description}
            </p>
          )}
          {deadlineText && (
            <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-zinc-300">
              <CalendarClock className="w-3.5 h-3.5 text-amber-300" />
              <span>
                {pickText(lang, 'آخر موعد (مسقط):', 'Deadline (Muscat):')} {deadlineText}
              </span>
            </div>
          )}
        </div>
      </div>

      {context === 'dashboard' && ch.targetDepartment !== 'all' && (() => {
        const targetRoute = `dept-${ch.targetDepartment}` as const;
        return (
          <button
            type="button"
            onClick={() => setActiveRoute(targetRoute)}
            className="h-9 px-4 rounded-xl bg-[#5A0A0E] hover:bg-[#6E0C12] text-white text-xs font-extrabold whitespace-nowrap shrink-0 cursor-pointer transition-colors self-start sm:self-center"
          >
            {pickText(lang, 'شارك في التحدي', 'Join Challenge')}
          </button>
        );
      })()}
    </section>
  );
};
