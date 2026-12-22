import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Award,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Flame,
  Shield,
  Sparkles,
  Target,
} from 'lucide-react';
import { usePortal } from '../context/PortalContext';
import {
  buildDailyQuests,
  buildFeaturedCountMap,
  computeForgivingStreak,
  formatDaysLabel,
  type DailyQuestItem,
} from '../lib/engagement';
import { pickText, useLang } from '../lib/i18n';
import { canAccessDepartment, canAwardPoints } from '../lib/rbac';
import type { DepartmentSlug } from '../types/sagb';

export interface DailyQuestsCardProps {
  collapsible?: boolean;
  defaultExpanded?: boolean;
}

export const DailyQuestsCard: React.FC<DailyQuestsCardProps> = ({
  collapsible = false,
  defaultExpanded = true,
}) => {
  const {
    currentUser,
    ideas,
    featuredIdeas,
    myIdeaVotes,
    tasks,
    pointsLedger,
    awardPoints,
    setActiveRoute,
  } = usePortal();
  const lang = useLang();
  const isEn = lang === 'en';
  const [grantingId, setGrantingId] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<boolean>(defaultExpanded);

  const accessibleDepartments = useMemo<DepartmentSlug[]>(() => {
    if (!currentUser) return [];
    const list: DepartmentSlug[] = ['ideas', 'planning', 'management'];
    return list.filter((slug) => canAccessDepartment(currentUser, slug));
  }, [currentUser]);

  const streak = useMemo(() => {
    if (!currentUser) return null;
    return computeForgivingStreak({
      uid: currentUser.uid,
      ideas,
      featuredIdeas,
      tasks,
      pointsLedger,
    });
  }, [currentUser, ideas, featuredIdeas, tasks, pointsLedger]);

  const quests = useMemo(() => {
    if (!currentUser) return [];
    return buildDailyQuests({
      uid: currentUser.uid,
      accessibleDepartments,
      ideas,
      featuredIdeas,
      myIdeaVotes,
      tasks,
      pointsLedger,
    });
  }, [currentUser, accessibleDepartments, ideas, featuredIdeas, myIdeaVotes, tasks, pointsLedger]);

  const myFeaturedCount = useMemo(() => {
    if (!currentUser) return 0;
    return buildFeaturedCountMap(ideas, featuredIdeas)[currentUser.uid] || 0;
  }, [currentUser, ideas, featuredIdeas]);

  if (!currentUser || !streak || quests.length === 0) return null;

  const isAdmin = canAwardPoints(currentUser);
  const completedCount = quests.filter((q) => q.completed).length;

  const handleGrantQuest = async (quest: DailyQuestItem) => {
    if (!isAdmin || !quest.completed || quest.alreadyGrantedToday || grantingId) return;
    setGrantingId(quest.id);
    try {
      await awardPoints({
        targetUserId: currentUser.uid,
        delta: quest.rewardPoints,
        category: quest.category,
        reason: `${isEn ? quest.titleEn : quest.titleAr} [${quest.id}]`,
      });
    } finally {
      setGrantingId(null);
    }
  };

  return (
    <section
      aria-label={pickText(lang, 'المهام اليومية وسلسلة النشاط', 'Daily Quests & Streak')}
      className="sagb-panel rounded-xl p-5 sm:p-6 space-y-5"
    >
      {/* Top Strip: Title + Forgiving Streak + Featured Badge */}
      <div
        className={`flex flex-col md:flex-row md:items-center justify-between gap-4 ${
          !collapsible || expanded ? 'border-b border-[var(--border-subtle)] pb-4' : ''
        }`}
      >
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl sagb-dept-icon-box bg-gradient-to-br from-[#8F1219] to-[#5A0A0E] text-white flex items-center justify-center shrink-0">
            <Target className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base sm:text-lg font-extrabold text-[var(--text)] flex items-center gap-2">
              <span>{pickText(lang, 'المهام اليومية المصغّرة', 'Daily Micro-Quests')}</span>
              <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded-full bg-[#630404]/12 text-[#630404] border border-[#630404]/30 tabular-nums">
                {completedCount}/{quests.length}
              </span>
            </h3>
            <p className="text-xs text-[var(--text)] opacity-65 mt-0.5">
              {pickText(
                lang,
                'تتحدث المهام تلقائياً من نشاطك دون قراءات إضافية — تُمنح النقاط باعتماد الأدمن فقط.',
                'Progress tracks your current workspace activity — quest points are awarded by Admins only.'
              )}
            </p>
          </div>
        </div>

        {/* Streak & Badge Cluster */}
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-[#630404]/30 bg-[#630404]/10">
            <Flame className="w-4 h-4 text-[#630404] shrink-0" />
            <span className="text-xs font-extrabold text-[var(--text)] tabular-nums">
              {formatDaysLabel(streak.currentStreak, lang)}
            </span>
          </div>

          <div
            title={
              streak.shieldUsedThisMonth
                ? pickText(
                    lang,
                    'تم استخدام درع الحماية الشهري لتعويض يوم واحد فائت.',
                    'Monthly grace shield absorbed 1 missed day this month.'
                  )
                : pickText(
                    lang,
                    'لديك درع حماية شهري يحفظ سلسلتك إذا فاتك يوم واحد.',
                    '1 free monthly grace shield protects your streak on a missed day.'
                  )
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface)] text-xs font-bold text-[var(--text)] opacity-85"
          >
            <Shield className="w-3.5 h-3.5 text-[#630404] shrink-0" />
            <span>
              {streak.shieldsRemaining > 0
                ? pickText(lang, 'درع شهري متاح', '1 Grace Shield')
                : pickText(lang, 'الدرع مفعّل هذا الشهر', 'Shield Used')}
            </span>
          </div>

          {myFeaturedCount > 0 && (
            <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-amber-500/40 bg-amber-500/12 text-xs font-extrabold text-amber-300">
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span>
                {pickText(lang, `مُدرج في PDF (${myFeaturedCount})`, `Featured in PDF (${myFeaturedCount})`)}
              </span>
            </div>
          )}

          {collapsible && (
            <button
              type="button"
              onClick={() => setExpanded((prev) => !prev)}
              aria-expanded={expanded}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--hover-bg)] text-xs font-extrabold text-[var(--text)] cursor-pointer transition-colors"
            >
              <span>
                {expanded
                  ? pickText(lang, 'إخفاء المهام', 'Hide')
                  : pickText(lang, 'عرض المهام', 'Expand')}
              </span>
              {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
          )}
        </div>
      </div>

      {/* Scoped Quest Cards Grid */}
      {(!collapsible || expanded) && (
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {quests.map((quest) => {
          const pct = Math.min(100, Math.round((quest.current / Math.max(1, quest.target)) * 100));
          const isGranting = grantingId === quest.id;
          return (
            <div
              key={quest.id}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] p-4 flex flex-col justify-between gap-3"
            >
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 text-[11px] font-extrabold text-[#630404] tabular-nums">
                    <Award className="w-3.5 h-3.5 shrink-0" />
                    +{quest.rewardPoints} {pickText(lang, 'نقطة', 'pts')}
                  </span>
                  {quest.completed ? (
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-400">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      <span>{pickText(lang, 'مكتملة', 'Done')}</span>
                    </span>
                  ) : (
                    <span className="text-[11px] font-mono text-[var(--text)] opacity-60 tabular-nums">
                      {quest.current}/{quest.target}
                    </span>
                  )}
                </div>

                <h4 className="text-sm font-extrabold text-[var(--text)] leading-snug">
                  {isEn ? quest.titleEn : quest.titleAr}
                </h4>
                <p className="text-xs text-[var(--text)] opacity-65 leading-relaxed">
                  {isEn ? quest.descEn : quest.descAr}
                </p>
              </div>

              <div className="space-y-2.5">
                <div className="h-1.5 w-full rounded-full bg-white/[0.08] overflow-hidden">
                  <div
                    className={`h-full transition-all duration-300 ${
                      quest.completed ? 'bg-emerald-500' : 'bg-[#630404]'
                    }`}
                    style={{ width: `${pct}%` }}
                  />
                </div>

                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setActiveRoute(quest.route)}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-[var(--text)] opacity-75 hover:opacity-100 cursor-pointer"
                  >
                    <span>{pickText(lang, 'انتقال للقسم', 'Open Dept')}</span>
                    <ArrowLeft className="w-3 h-3 sagb-dir-arrow" />
                  </button>

                  {isAdmin && quest.completed ? (
                    <button
                      type="button"
                      disabled={quest.alreadyGrantedToday || isGranting}
                      onClick={() => void handleGrantQuest(quest)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                        quest.alreadyGrantedToday
                          ? 'bg-emerald-500/12 border border-emerald-500/35 text-emerald-400'
                          : 'sagb-btn-red text-white'
                      }`}
                    >
                      {quest.alreadyGrantedToday
                        ? pickText(lang, 'تم المنح اليوم', 'Awarded')
                        : isGranting
                        ? pickText(lang, 'جارٍ المنح...', 'Granting...')
                        : pickText(lang, `اعتماد +${quest.rewardPoints}`, `Grant +${quest.rewardPoints}`)}
                    </button>
                  ) : (
                    <span className="text-[10.5px] font-semibold text-[var(--text)] opacity-55">
                      {quest.alreadyGrantedToday
                        ? pickText(lang, 'تم المنح اليوم', 'Awarded today')
                        : pickText(lang, 'اعتماد الأدمن', 'Admin-granted')}
                    </span>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
      )}
    </section>
  );
};
