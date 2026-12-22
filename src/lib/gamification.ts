import { z } from 'zod';
import type {
  AnalyticsRollup,
  BadgeColorToken,
  BadgeIconToken,
  BadgeRuleType,
  DepartmentSlug,
  EngagementBadge,
  EngagementConfig,
  IdeaCategoryId,
  IdeaSubmission,
  MemberEngagementStats,
  MemberProfile,
} from '../types/sagb';
import type { LangMode } from './i18n';

export const ASIA_MUSCAT_TZ = 'Asia/Muscat';
export const ENGAGEMENT_CONFIG_CACHE_KEY = 'sagb_engagement_config_v1';
export const DAILY_VISIT_STORAGE_PREFIX = 'sagb_daily_visit_v1:';
export const ANALYTICS_REFRESH_COOLDOWN_MS = 60_000;
export const MAX_CUSTOM_BADGES = 16;

export const BADGE_COLOR_OPTIONS: ReadonlyArray<{
  id: BadgeColorToken;
  labelAr: string;
  labelEn: string;
  chipClass: string;
}> = [
  {
    id: 'maroon',
    labelAr: 'عنابي ساجب',
    labelEn: 'SAGB Maroon',
    chipClass: 'bg-[#5A0A0E] text-white border-[#6E0C12]',
  },
  {
    id: 'amber',
    labelAr: 'ذهبي',
    labelEn: 'Gold',
    chipClass: 'bg-amber-500/15 text-amber-300 border-amber-500/40',
  },
  {
    id: 'emerald',
    labelAr: 'زمردي',
    labelEn: 'Emerald',
    chipClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40',
  },
  {
    id: 'sky',
    labelAr: 'سماوي',
    labelEn: 'Sky',
    chipClass: 'bg-sky-500/15 text-sky-300 border-sky-500/40',
  },
  {
    id: 'zinc',
    labelAr: 'رمادي أنيق',
    labelEn: 'Slate',
    chipClass: 'bg-zinc-500/20 text-zinc-200 border-white/[0.12]',
  },
];

export const BADGE_ICON_OPTIONS: ReadonlyArray<{
  id: BadgeIconToken;
  labelAr: string;
  labelEn: string;
}> = [
  { id: 'lightbulb', labelAr: 'فكرة', labelEn: 'Lightbulb' },
  { id: 'sparkles', labelAr: 'بريق', labelEn: 'Sparkles' },
  { id: 'flame', labelAr: 'شعلة', labelEn: 'Flame' },
  { id: 'trophy', labelAr: 'كأس', labelEn: 'Trophy' },
  { id: 'radar', labelAr: 'رادار', labelEn: 'Radar' },
  { id: 'message', labelAr: 'نقد بنّاء', labelEn: 'Message' },
  { id: 'crown', labelAr: 'تاج', labelEn: 'Crown' },
  { id: 'zap', labelAr: 'سرعة', labelEn: 'Zap' },
];

export const BADGE_RULE_OPTIONS: ReadonlyArray<{
  id: BadgeRuleType;
  labelAr: string;
  labelEn: string;
}> = [
  { id: 'manual', labelAr: 'إسناد يدوي', labelEn: 'Manual' },
  { id: 'ideas_min', labelAr: 'عدد أفكار ≥', labelEn: 'Ideas ≥' },
  { id: 'ratings_min', labelAr: 'عدد تقييمات ≥', labelEn: 'Ratings ≥' },
  { id: 'tasks_min', labelAr: 'مهام مكتملة ≥', labelEn: 'Completed tasks ≥' },
  { id: 'visits_min', labelAr: 'أيام دخول ≥', labelEn: 'Active days ≥' },
  { id: 'points_min', labelAr: 'نقاط ≥', labelEn: 'Points ≥' },
];

export const DEFAULT_BADGES: EngagementBadge[] = [
  {
    id: 'badge-idea-machine',
    label: 'مكينة أفكار',
    description: 'مساهمة مستمرة بأفكار إبداعية قابلة للتنفيذ.',
    icon: 'lightbulb',
    color: 'maroon',
    ruleType: 'ideas_min',
    ruleThreshold: 5,
  },
  {
    id: 'badge-constructive-critic',
    label: 'الناقد البنّاء',
    description: 'تقييم عادل ومستمر يرفع جودة أفكار الفريق.',
    icon: 'message',
    color: 'sky',
    ruleType: 'ratings_min',
    ruleThreshold: 10,
  },
  {
    id: 'badge-opportunity-radar',
    label: 'رادار الفرص',
    description: 'رصد مبكر للترندات والفرص التسويقية الموسمية.',
    icon: 'radar',
    color: 'emerald',
    ruleType: 'manual',
    ruleThreshold: 1,
  },
  {
    id: 'badge-plot-twist',
    label: 'صاحب الـ Plot Twist',
    description: 'أفكار خارج الصندوق تصنع فرقاً واضحاً.',
    icon: 'zap',
    color: 'amber',
    ruleType: 'manual',
    ruleThreshold: 1,
  },
];

export const engagementBadgeSchema = z.object({
  id: z
    .string()
    .trim()
    .min(2)
    .max(64)
    .regex(/^[a-zA-Z0-9_-]+$/),
  label: z.string().trim().min(2).max(40),
  description: z.string().trim().max(140),
  icon: z.enum(['sparkles', 'flame', 'trophy', 'lightbulb', 'radar', 'message', 'crown', 'zap']),
  color: z.enum(['maroon', 'amber', 'emerald', 'sky', 'zinc']),
  ruleType: z.enum(['manual', 'ideas_min', 'ratings_min', 'tasks_min', 'visits_min', 'points_min']),
  ruleThreshold: z.number().int().min(0).max(100000),
});

export const engagementConfigSchema = z.object({
  challenge: z.object({
    isActive: z.boolean(),
    title: z.string().trim().min(0).max(100),
    description: z.string().trim().max(280),
    targetCategory: z.enum(['all', 'marketing', 'entertainment', 'advertising', 'educational']),
    targetDepartment: z.enum(['all', 'management', 'planning', 'ideas']),
    deadline: z.string().trim().max(32),
    bonusPoints: z.number().int().min(0).max(1000),
  }),
  hallOfFame: z.object({
    minRating: z.number().min(1).max(10),
    minVotes: z.number().int().min(1).max(50),
  }),
  badges: z.array(engagementBadgeSchema).max(MAX_CUSTOM_BADGES),
  seasonRewardLabel: z.string().trim().max(120),
});

export function createDefaultEngagementConfig(): EngagementConfig {
  return {
    challenge: {
      isActive: false,
      title: 'تحدي الخميس السريع',
      description: 'شارك فكرة إبداعية سريعة قبل نهاية اليوم لتحصل على نقاط إضافية.',
      targetCategory: 'all',
      targetDepartment: 'ideas',
      deadline: '',
      bonusPoints: 50,
    },
    hallOfFame: {
      minRating: 9.0,
      minVotes: 3,
    },
    badges: DEFAULT_BADGES.map((b) => ({ ...b })),
    seasonRewardLabel: '',
    updatedAt: new Date().toISOString(),
    updatedBy: 'system',
  };
}

export function createEmptyMemberStats(): MemberEngagementStats {
  return {
    ideasCount: 0,
    commentsCount: 0,
    ratingsCount: 0,
    tasksCompleted: 0,
    visitDaysCount: 0,
    streakDays: 0,
  };
}

export function createEmptyRollup(monthKey: string): AnalyticsRollup {
  return {
    month: monthKey,
    ideasTotal: 0,
    ideasByCategory: {
      marketing: 0,
      entertainment: 0,
      advertising: 0,
      educational: 0,
    },
    featuredTotal: 0,
    handoffsTotal: 0,
    tasksByStatus: {
      todo: 0,
      reviewing: 0,
      in_progress: 0,
      done: 0,
    },
    ratingsTotal: 0,
    ratingsSum: 0,
    commentsTotal: 0,
    activeVisitsTotal: 0,
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Formats a Date into 'YYYY-MM-DD' using Asia/Muscat timezone consistently.
 */
export function getMuscatDateKey(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: ASIA_MUSCAT_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const year = parts.find((p) => p.type === 'year')?.value || '1970';
  const month = parts.find((p) => p.type === 'month')?.value || '01';
  const day = parts.find((p) => p.type === 'day')?.value || '01';
  return `${year}-${month}-${day}`;
}

/**
 * Formats a Date into 'YYYY-MM' using Asia/Muscat timezone consistently.
 */
export function getMuscatMonthKey(date: Date = new Date()): string {
  return getMuscatDateKey(date).slice(0, 7);
}

/**
 * Difference in whole calendar days: (toKey - fromKey).
 */
export function diffDateKeys(fromKey: string, toKey: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fromKey) || !/^\d{4}-\d{2}-\d{2}$/.test(toKey)) {
    return NaN;
  }
  const [fy, fm, fd] = fromKey.split('-').map(Number);
  const [ty, tm, td] = toKey.split('-').map(Number);
  const fromUtc = Date.UTC(fy, fm - 1, fd);
  const toUtc = Date.UTC(ty, tm - 1, td);
  return Math.round((toUtc - fromUtc) / 86_400_000);
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/**
 * Strict once-per-day visit guard combining member.lastActiveDay with localStorage
 * to eliminate duplicate multi-tab writes.
 */
export function shouldRecordDailyVisit(params: {
  uid: string;
  lastActiveDay?: string | null;
  todayKey: string;
  storage?: StorageLike | null;
}): boolean {
  const { uid, lastActiveDay, todayKey, storage } = params;
  if (!uid || !/^\d{4}-\d{2}-\d{2}$/.test(todayKey)) return false;

  // Never move backwards or repeat same day
  if (lastActiveDay && lastActiveDay >= todayKey) {
    return false;
  }

  if (storage) {
    try {
      const stored = storage.getItem(`${DAILY_VISIT_STORAGE_PREFIX}${uid}`);
      if (stored && stored >= todayKey) {
        return false;
      }
    } catch {
      // Ignore storage restrictions
    }
  }
  return true;
}

export function markDailyVisitRecorded(
  uid: string,
  todayKey: string,
  storage?: StorageLike | null
): void {
  if (!uid || !storage) return;
  try {
    storage.setItem(`${DAILY_VISIT_STORAGE_PREFIX}${uid}`, todayKey);
  } catch {
    // Ignore storage quota errors
  }
}

export function computeNextStreak(
  lastActiveDay: string | undefined | null,
  todayKey: string,
  currentStreak: number
): number {
  const safeCurrent =
    Number.isFinite(currentStreak) && currentStreak > 0 ? Math.floor(currentStreak) : 0;
  if (!lastActiveDay || !/^\d{4}-\d{2}-\d{2}$/.test(lastActiveDay)) {
    return 1;
  }
  const diff = diffDateKeys(lastActiveDay, todayKey);
  if (diff === 0) return Math.max(1, safeCurrent);
  if (diff === 1) return safeCurrent + 1;
  return 1;
}

function toSafeNonNegInt(val: unknown): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return 0;
  return Math.max(0, Math.floor(val));
}

export function normalizeMemberStats(raw: unknown): MemberEngagementStats {
  if (!raw || typeof raw !== 'object') return createEmptyMemberStats();
  const obj = raw as Record<string, unknown>;
  return {
    ideasCount: toSafeNonNegInt(obj.ideasCount),
    commentsCount: toSafeNonNegInt(obj.commentsCount),
    ratingsCount: toSafeNonNegInt(obj.ratingsCount),
    tasksCompleted: toSafeNonNegInt(obj.tasksCompleted),
    visitDaysCount: toSafeNonNegInt(obj.visitDaysCount),
    streakDays: toSafeNonNegInt(obj.streakDays),
  };
}

export function normalizeRollup(monthKey: string, raw: unknown): AnalyticsRollup {
  const base = createEmptyRollup(monthKey);
  if (!raw || typeof raw !== 'object') return base;
  const data = raw as Record<string, unknown>;
  const byCat =
    data.ideasByCategory && typeof data.ideasByCategory === 'object'
      ? (data.ideasByCategory as Record<string, unknown>)
      : {};
  const byStatus =
    data.tasksByStatus && typeof data.tasksByStatus === 'object'
      ? (data.tasksByStatus as Record<string, unknown>)
      : {};

  return {
    month: typeof data.month === 'string' && /^\d{4}-\d{2}$/.test(data.month) ? data.month : monthKey,
    ideasTotal: toSafeNonNegInt(data.ideasTotal),
    ideasByCategory: {
      marketing: toSafeNonNegInt(byCat.marketing),
      entertainment: toSafeNonNegInt(byCat.entertainment),
      advertising: toSafeNonNegInt(byCat.advertising),
      educational: toSafeNonNegInt(byCat.educational),
    },
    featuredTotal: toSafeNonNegInt(data.featuredTotal),
    handoffsTotal: toSafeNonNegInt(data.handoffsTotal),
    tasksByStatus: {
      todo: toSafeNonNegInt(byStatus.todo),
      reviewing: toSafeNonNegInt(byStatus.reviewing),
      in_progress: toSafeNonNegInt(byStatus.in_progress),
      done: toSafeNonNegInt(byStatus.done),
    },
    ratingsTotal: toSafeNonNegInt(data.ratingsTotal),
    ratingsSum: toSafeNonNegInt(data.ratingsSum),
    commentsTotal: toSafeNonNegInt(data.commentsTotal),
    activeVisitsTotal: toSafeNonNegInt(data.activeVisitsTotal),
    updatedAt:
      data.updatedAt &&
      typeof data.updatedAt === 'object' &&
      'toDate' in data.updatedAt &&
      typeof (data.updatedAt as { toDate: () => Date }).toDate === 'function'
        ? (data.updatedAt as { toDate: () => Date }).toDate().toISOString()
        : typeof data.updatedAt === 'string'
        ? data.updatedAt
        : base.updatedAt,
  };
}

export function normalizeEngagementConfig(raw: unknown): EngagementConfig {
  const fallback = createDefaultEngagementConfig();
  if (!raw || typeof raw !== 'object') return fallback;
  const data = raw as Record<string, unknown>;
  const ch =
    data.challenge && typeof data.challenge === 'object'
      ? (data.challenge as Record<string, unknown>)
      : {};
  const hof =
    data.hallOfFame && typeof data.hallOfFame === 'object'
      ? (data.hallOfFame as Record<string, unknown>)
      : {};

  const parsedBadges: EngagementBadge[] = Array.isArray(data.badges)
    ? data.badges
        .map((item) => engagementBadgeSchema.safeParse(item))
        .filter((r): r is { success: true; data: EngagementBadge } => r.success)
        .map((r) => r.data)
        .slice(0, MAX_CUSTOM_BADGES)
    : fallback.badges;

  const candidate = {
    challenge: {
      isActive: typeof ch.isActive === 'boolean' ? ch.isActive : fallback.challenge.isActive,
      title: typeof ch.title === 'string' ? ch.title.slice(0, 100) : fallback.challenge.title,
      description:
        typeof ch.description === 'string'
          ? ch.description.slice(0, 280)
          : fallback.challenge.description,
      targetCategory: (['all', 'marketing', 'entertainment', 'advertising', 'educational'].includes(
        String(ch.targetCategory)
      )
        ? String(ch.targetCategory)
        : 'all') as IdeaCategoryId | 'all',
      targetDepartment: (['all', 'management', 'planning', 'ideas'].includes(
        String(ch.targetDepartment)
      )
        ? String(ch.targetDepartment)
        : 'ideas') as DepartmentSlug | 'all',
      deadline: typeof ch.deadline === 'string' ? ch.deadline.slice(0, 32) : '',
      bonusPoints:
        typeof ch.bonusPoints === 'number' && Number.isFinite(ch.bonusPoints)
          ? Math.max(0, Math.min(1000, Math.round(ch.bonusPoints)))
          : fallback.challenge.bonusPoints,
    },
    hallOfFame: {
      minRating:
        typeof hof.minRating === 'number' && Number.isFinite(hof.minRating)
          ? Math.max(1, Math.min(10, Math.round(hof.minRating * 10) / 10))
          : 9.0,
      minVotes:
        typeof hof.minVotes === 'number' && Number.isFinite(hof.minVotes)
          ? Math.max(1, Math.min(50, Math.round(hof.minVotes)))
          : 3,
    },
    badges: parsedBadges,
    seasonRewardLabel:
      typeof data.seasonRewardLabel === 'string' ? data.seasonRewardLabel.slice(0, 120) : '',
  };

  const validated = engagementConfigSchema.safeParse(candidate);
  if (!validated.success) return fallback;

  return {
    ...validated.data,
    updatedAt:
      data.updatedAt &&
      typeof data.updatedAt === 'object' &&
      'toDate' in data.updatedAt &&
      typeof (data.updatedAt as { toDate: () => Date }).toDate === 'function'
        ? (data.updatedAt as { toDate: () => Date }).toDate().toISOString()
        : typeof data.updatedAt === 'string'
        ? data.updatedAt
        : fallback.updatedAt,
    updatedBy: typeof data.updatedBy === 'string' ? data.updatedBy : 'system',
  };
}

export function isIdeaHallOfFame(
  idea: Pick<IdeaSubmission, 'ratingAvg' | 'ratingCount'>,
  threshold: { minRating: number; minVotes: number }
): boolean {
  const avg = typeof idea.ratingAvg === 'number' ? idea.ratingAvg : 0;
  const count = typeof idea.ratingCount === 'number' ? idea.ratingCount : 0;
  return count >= threshold.minVotes && avg >= threshold.minRating;
}

export function memberQualifiesForBadge(member: MemberProfile, badge: EngagementBadge): boolean {
  if (Array.isArray(member.badgeIds) && member.badgeIds.includes(badge.id)) {
    return true;
  }
  const stats = member.stats || createEmptyMemberStats();
  switch (badge.ruleType) {
    case 'manual':
      return false;
    case 'ideas_min':
      return stats.ideasCount >= badge.ruleThreshold;
    case 'ratings_min':
      return stats.ratingsCount >= badge.ruleThreshold;
    case 'tasks_min':
      return stats.tasksCompleted >= badge.ruleThreshold;
    case 'visits_min':
      return stats.visitDaysCount >= badge.ruleThreshold;
    case 'points_min':
      return member.points >= badge.ruleThreshold;
  }
}

export function getMemberBadges(member: MemberProfile, badges: EngagementBadge[]): EngagementBadge[] {
  return badges.filter((b) => memberQualifiesForBadge(member, b));
}

export function getBadgeColorClass(color: BadgeColorToken): string {
  return (
    BADGE_COLOR_OPTIONS.find((c) => c.id === color)?.chipClass ||
    BADGE_COLOR_OPTIONS[0].chipClass
  );
}

export function getRemainingCooldownSec(
  lastRefreshMs: number,
  nowMs: number = Date.now(),
  cooldownMs: number = ANALYTICS_REFRESH_COOLDOWN_MS
): number {
  if (!lastRefreshMs || lastRefreshMs <= 0) return 0;
  const elapsed = nowMs - lastRefreshMs;
  if (elapsed >= cooldownMs) return 0;
  return Math.ceil((cooldownMs - elapsed) / 1000);
}

export function formatMuscatChallengeDeadline(rawDeadline: string, lang: LangMode): string {
  if (!rawDeadline) return '';
  // Accept YYYY-MM-DD or YYYY-MM-DDTHH:mm treated as Asia/Muscat (+04:00)
  const isoCandidate = rawDeadline.includes('T')
    ? rawDeadline.endsWith('Z') || /[+-]\d{2}:\d{2}$/.test(rawDeadline)
      ? rawDeadline
      : `${rawDeadline}:00+04:00`
    : `${rawDeadline}T23:59:00+04:00`;
  const parsed = new Date(isoCandidate);
  if (Number.isNaN(parsed.getTime())) return rawDeadline;
  return new Intl.DateTimeFormat(lang === 'en' ? 'en-GB' : 'ar-OM-u-nu-latn', {
    timeZone: ASIA_MUSCAT_TZ,
    numberingSystem: 'latn',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: rawDeadline.includes('T') ? '2-digit' : undefined,
    minute: rawDeadline.includes('T') ? '2-digit' : undefined,
  }).format(parsed);
}

export function loadCachedEngagementConfig(): EngagementConfig {
  if (typeof window === 'undefined') return createDefaultEngagementConfig();
  try {
    const raw = window.localStorage.getItem(ENGAGEMENT_CONFIG_CACHE_KEY);
    if (!raw) return createDefaultEngagementConfig();
    return normalizeEngagementConfig(JSON.parse(raw));
  } catch {
    return createDefaultEngagementConfig();
  }
}

export function saveCachedEngagementConfig(config: EngagementConfig): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(ENGAGEMENT_CONFIG_CACHE_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage quota errors
  }
}

export function getEngagementScore(member: MemberProfile): number {
  const s = member.stats || createEmptyMemberStats();
  return (
    s.ideasCount * 10 +
    s.commentsCount * 3 +
    s.ratingsCount * 2 +
    s.tasksCompleted * 8 +
    Math.round(member.points / 10)
  );
}
