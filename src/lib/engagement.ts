import type { LangMode } from './i18n';
import type {
  AppRoute,
  DepartmentSlug,
  DepartmentTask,
  IdeaSubmission,
  MemberProfile,
  PointsLedgerEntry,
} from '../types/sagb';

export type SeasonCycle = 'all' | 'monthly' | 'biweekly';

export interface DailyQuestItem {
  id: string;
  department: DepartmentSlug;
  route: AppRoute;
  titleAr: string;
  titleEn: string;
  descAr: string;
  descEn: string;
  rewardPoints: number;
  category: string;
  current: number;
  target: number;
  completed: boolean;
  alreadyGrantedToday: boolean;
}

export interface StreakState {
  currentStreak: number;
  bestStreak: number;
  shieldsRemaining: number;
  shieldUsedThisMonth: boolean;
  shieldProtectedDate: string | null;
  activeToday: boolean;
  totalActiveDays: number;
}

export interface SeasonLeaderboardRow {
  member: MemberProfile;
  score: number;
  featuredCount: number;
}

export interface SeasonCycleInfo {
  cycle: SeasonCycle;
  labelAr: string;
  labelEn: string;
  daysRemaining: number;
  startIso: string | null;
}

interface StoredStreakPayload {
  activeDays: string[];
  shieldUsedMonth: string | null;
  shieldProtectedDate: string | null;
  bestStreak: number;
}

const STREAK_STORAGE_PREFIX = 'sagb_streak_v1_';
const MAX_STORED_DAYS = 90;

export function toLocalDateKey(dateInput: Date | string): string {
  const d = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  if (Number.isNaN(d.getTime())) return '';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function toMonthKey(dateInput: Date): string {
  const y = dateInput.getFullYear();
  const m = String(dateInput.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

function daysBetweenDateKeys(a: string, b: string): number {
  const [ay, am, ad] = a.split('-').map(Number);
  const [by, bm, bd] = b.split('-').map(Number);
  const utcA = Date.UTC(ay, am - 1, ad);
  const utcB = Date.UTC(by, bm - 1, bd);
  return Math.round((utcB - utcA) / 86_400_000);
}

/**
 * Deduplicates ideas + featuredIdeas in memory (zero extra Firestore reads).
 */
export function mergeUniqueIdeas(
  ideas: IdeaSubmission[],
  featuredIdeas: IdeaSubmission[]
): IdeaSubmission[] {
  const map = new Map<string, IdeaSubmission>();
  for (const item of ideas) map.set(item.id, item);
  for (const item of featuredIdeas) map.set(item.id, item);
  return Array.from(map.values());
}

/**
 * Counts how many unique ideas authored by each member are saved to Featured Ideas (PDF).
 */
export function buildFeaturedCountMap(
  ideas: IdeaSubmission[],
  featuredIdeas: IdeaSubmission[]
): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const idea of mergeUniqueIdeas(ideas, featuredIdeas)) {
    if (idea.isFeatured && idea.authorId) {
      counts[idea.authorId] = (counts[idea.authorId] || 0) + 1;
    }
  }
  return counts;
}

/**
 * Computes a forgiving daily streak with 1 free monthly grace shield
 * strictly from localStorage + already-loaded in-memory user activity.
 * Zero extra Firestore reads/writes.
 */
export function computeForgivingStreak(params: {
  uid: string;
  ideas: IdeaSubmission[];
  featuredIdeas: IdeaSubmission[];
  tasks: DepartmentTask[];
  pointsLedger: PointsLedgerEntry[];
  now?: Date;
}): StreakState {
  const { uid, ideas, featuredIdeas, tasks, pointsLedger } = params;
  const now = params.now || new Date();
  const todayKey = toLocalDateKey(now);
  const currentMonth = toMonthKey(now);
  const storageKey = `${STREAK_STORAGE_PREFIX}${uid}`;

  let stored: StoredStreakPayload = {
    activeDays: [],
    shieldUsedMonth: null,
    shieldProtectedDate: null,
    bestStreak: 0,
  };

  if (typeof window !== 'undefined') {
    try {
      const raw = window.localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<StoredStreakPayload>;
        if (Array.isArray(parsed.activeDays)) {
          stored = {
            activeDays: parsed.activeDays.filter((d) => typeof d === 'string'),
            shieldUsedMonth:
              typeof parsed.shieldUsedMonth === 'string' ? parsed.shieldUsedMonth : null,
            shieldProtectedDate:
              typeof parsed.shieldProtectedDate === 'string' ? parsed.shieldProtectedDate : null,
            bestStreak: typeof parsed.bestStreak === 'number' ? parsed.bestStreak : 0,
          };
        }
      }
    } catch {
      // Ignore storage access errors in private browsing
    }
  }

  // Merge active days from already-loaded in-memory activity + today's portal visit
  const daySet = new Set<string>(stored.activeDays);
  daySet.add(todayKey);

  for (const idea of mergeUniqueIdeas(ideas, featuredIdeas)) {
    if (idea.authorId === uid) {
      const k = toLocalDateKey(idea.createdAt);
      if (k) daySet.add(k);
    }
    if (idea.featuredBy === uid && idea.featuredAt) {
      const k = toLocalDateKey(idea.featuredAt);
      if (k) daySet.add(k);
    }
  }
  for (const entry of pointsLedger) {
    if (entry.targetUserId === uid || entry.actorId === uid) {
      const k = toLocalDateKey(entry.createdAt);
      if (k) daySet.add(k);
    }
  }
  for (const task of tasks) {
    if (task.assigneeId === uid && task.status === 'done') {
      const k = toLocalDateKey(task.updatedAt || task.createdAt);
      if (k) daySet.add(k);
    }
  }

  const sortedDays = Array.from(daySet).filter(Boolean).sort().slice(-MAX_STORED_DAYS);

  // Walk backwards from today allowing 1 single-day grace shield per calendar month
  let streak = 0;
  let shieldUsedMonth = stored.shieldUsedMonth === currentMonth ? currentMonth : null;
  let shieldProtectedDate =
    stored.shieldUsedMonth === currentMonth ? stored.shieldProtectedDate : null;

  if (sortedDays.length > 0) {
    streak = 1;
    for (let i = sortedDays.length - 1; i > 0; i -= 1) {
      const newer = sortedDays[i];
      const older = sortedDays[i - 1];
      const diff = daysBetweenDateKeys(older, newer);
      if (diff === 1) {
        streak += 1;
      } else if (diff === 2 && !shieldUsedMonth) {
        // Forgiving grace shield absorbs one missed day this calendar month
        const missedDate = new Date(`${older}T12:00:00`);
        missedDate.setDate(missedDate.getDate() + 1);
        const missedKey = toLocalDateKey(missedDate);
        if (missedKey.startsWith(currentMonth)) {
          shieldUsedMonth = currentMonth;
          shieldProtectedDate = missedKey;
          streak += 1;
        } else {
          break;
        }
      } else {
        break;
      }
    }
  }

  const bestStreak = Math.max(stored.bestStreak, streak);

  if (typeof window !== 'undefined') {
    try {
      const nextPayload: StoredStreakPayload = {
        activeDays: sortedDays,
        shieldUsedMonth,
        shieldProtectedDate,
        bestStreak,
      };
      window.localStorage.setItem(storageKey, JSON.stringify(nextPayload));
    } catch {
      // Ignore quota errors
    }
  }

  return {
    currentStreak: streak,
    bestStreak,
    shieldsRemaining: shieldUsedMonth === currentMonth ? 0 : 1,
    shieldUsedThisMonth: shieldUsedMonth === currentMonth,
    shieldProtectedDate,
    activeToday: daySet.has(todayKey),
    totalActiveDays: sortedDays.length,
  };
}

/**
 * Generates 1–2 scoped daily micro-quests per accessible department
 * using already-loaded in-memory state (zero extra DB reads).
 */
export function buildDailyQuests(params: {
  uid: string;
  accessibleDepartments: DepartmentSlug[];
  ideas: IdeaSubmission[];
  featuredIdeas: IdeaSubmission[];
  myIdeaVotes: Record<string, number>;
  tasks: DepartmentTask[];
  pointsLedger: PointsLedgerEntry[];
  now?: Date;
}): DailyQuestItem[] {
  const { uid, accessibleDepartments, ideas, featuredIdeas, myIdeaVotes, tasks, pointsLedger } =
    params;
  const now = params.now || new Date();
  const todayKey = toLocalDateKey(now);
  const allIdeas = mergeUniqueIdeas(ideas, featuredIdeas);

  const hasGrantedToday = (questId: string) =>
    pointsLedger.some(
      (entry) =>
        entry.targetUserId === uid &&
        toLocalDateKey(entry.createdAt) === todayKey &&
        entry.reason.includes(`[${questId}]`)
    );

  const quests: DailyQuestItem[] = [];

  if (accessibleDepartments.includes('ideas')) {
    const submittedToday = allIdeas.filter(
      (i) => i.authorId === uid && toLocalDateKey(i.createdAt) === todayKey
    ).length;
    quests.push({
      id: 'quest-idea-submit',
      department: 'ideas',
      route: 'dept-ideas',
      titleAr: 'اقترح فكرة جديدة اليوم',
      titleEn: 'Submit a new idea today',
      descAr: 'شارك فكرة إبداعية واحدة في قسم الأفكار لتعزيز رصيد الفريق.',
      descEn: 'Share one creative idea in the Ideas department.',
      rewardPoints: 25,
      category: 'فكرة معتمدة',
      current: Math.min(1, submittedToday),
      target: 1,
      completed: submittedToday >= 1,
      alreadyGrantedToday: hasGrantedToday('quest-idea-submit'),
    });

    const votedCount = Object.keys(myIdeaVotes).length;
    const targetVotes = 2;
    quests.push({
      id: 'quest-idea-rate',
      department: 'ideas',
      route: 'dept-ideas',
      titleAr: 'قيّم أفكار الفريق (1–10)',
      titleEn: 'Rate team ideas (1–10)',
      descAr: 'ساهم في تقييم فكرتين على الأقل لمساعدة الإدارة في الفرز.',
      descEn: 'Rate at least two ideas to help prioritize top concepts.',
      rewardPoints: 15,
      category: 'تعاون استثنائي',
      current: Math.min(targetVotes, votedCount),
      target: targetVotes,
      completed: votedCount >= targetVotes,
      alreadyGrantedToday: hasGrantedToday('quest-idea-rate'),
    });
  }

  if (accessibleDepartments.includes('planning')) {
    const doneTasksCount = tasks.filter(
      (t) => t.assigneeId === uid && t.status === 'done'
    ).length;
    quests.push({
      id: 'quest-planning-done',
      department: 'planning',
      route: 'dept-planning',
      titleAr: 'أنجز مهمة في التخطيط',
      titleEn: 'Complete a planning card',
      descAr: 'حرّك بطاقة مهمة مسندة إليك إلى حالة «مكتملة».',
      descEn: 'Move one assigned planning card to Done status.',
      rewardPoints: 30,
      category: 'إنجاز حملة',
      current: Math.min(1, doneTasksCount),
      target: 1,
      completed: doneTasksCount >= 1,
      alreadyGrantedToday: hasGrantedToday('quest-planning-done'),
    });
  }

  if (accessibleDepartments.includes('management')) {
    const reviewedToday =
      allIdeas.some(
        (i) => i.featuredBy === uid && i.featuredAt && toLocalDateKey(i.featuredAt) === todayKey
      ) ||
      pointsLedger.some(
        (entry) => entry.actorId === uid && toLocalDateKey(entry.createdAt) === todayKey
      );
    quests.push({
      id: 'quest-mgmt-review',
      department: 'management',
      route: 'dept-management',
      titleAr: 'مراجعة واعتماد يومي',
      titleEn: 'Daily review & recognition',
      descAr: 'ميّز فكرة ضمن أبرز الأفكار أو اعتمد نقاط إنجاز لأحد الأعضاء.',
      descEn: 'Feature one top idea or award recognition points today.',
      rewardPoints: 20,
      category: 'مبادرة قيادية',
      current: reviewedToday ? 1 : 0,
      target: 1,
      completed: reviewedToday,
      alreadyGrantedToday: hasGrantedToday('quest-mgmt-review'),
    });
  }

  return quests;
}

export function getSeasonCycleInfo(cycle: SeasonCycle, now: Date = new Date()): SeasonCycleInfo {
  const year = now.getFullYear();
  const month = now.getMonth();
  const day = now.getDate();
  const lastDayOfMonth = new Date(year, month + 1, 0).getDate();

  if (cycle === 'monthly') {
    const start = new Date(year, month, 1, 0, 0, 0, 0);
    return {
      cycle,
      labelAr: 'الموسم الشهري الحالي',
      labelEn: 'Current Monthly Season',
      daysRemaining: Math.max(0, lastDayOfMonth - day),
      startIso: start.toISOString(),
    };
  }

  if (cycle === 'biweekly') {
    const isFirstHalf = day <= 14;
    const start = new Date(year, month, isFirstHalf ? 1 : 15, 0, 0, 0, 0);
    const endDay = isFirstHalf ? 14 : lastDayOfMonth;
    return {
      cycle,
      labelAr: isFirstHalf ? 'الدورة النصف شهرية (1–14)' : `الدورة النصف شهرية (15–${lastDayOfMonth})`,
      labelEn: isFirstHalf ? 'Bi-Weekly Sprint (1–14)' : `Bi-Weekly Sprint (15–${lastDayOfMonth})`,
      daysRemaining: Math.max(0, endDay - day),
      startIso: start.toISOString(),
    };
  }

  return {
    cycle: 'all',
    labelAr: 'الترتيب العام لجميع الأوقات',
    labelEn: 'All-Time Ranking',
    daysRemaining: 0,
    startIso: null,
  };
}

export function computeSeasonLeaderboard(params: {
  cycle: SeasonCycle;
  members: MemberProfile[];
  pointsLedger: PointsLedgerEntry[];
  ideas: IdeaSubmission[];
  featuredIdeas: IdeaSubmission[];
  now?: Date;
}): { info: SeasonCycleInfo; rows: SeasonLeaderboardRow[] } {
  const { cycle, members, pointsLedger, ideas, featuredIdeas } = params;
  const info = getSeasonCycleInfo(cycle, params.now);
  const featuredCounts = buildFeaturedCountMap(ideas, featuredIdeas);

  const compareRows = (a: SeasonLeaderboardRow, b: SeasonLeaderboardRow): number => {
    const scoreDiff = b.score - a.score;
    if (scoreDiff !== 0) return scoreDiff;
    const tasksDiff =
      (b.member.stats?.tasksCompleted ?? 0) - (a.member.stats?.tasksCompleted ?? 0);
    if (tasksDiff !== 0) return tasksDiff;
    return (a.member.displayName || '').localeCompare(b.member.displayName || '', 'ar');
  };

  if (cycle === 'all' || !info.startIso) {
    const rows = members
      .map((member) => ({
        member,
        score: member.points,
        featuredCount: featuredCounts[member.uid] || 0,
      }))
      .sort(compareRows);
    return { info, rows };
  }

  const startMs = new Date(info.startIso).getTime();
  const totals: Record<string, number> = {};
  for (const entry of pointsLedger) {
    const t = new Date(entry.createdAt).getTime();
    if (!Number.isNaN(t) && t >= startMs) {
      totals[entry.targetUserId] = (totals[entry.targetUserId] || 0) + entry.delta;
    }
  }

  const rows = members
    .map((member) => ({
      member,
      score: totals[member.uid] || 0,
      featuredCount: featuredCounts[member.uid] || 0,
    }))
    .sort(compareRows);

  return { info, rows };
}

export function formatDaysLabel(days: number, lang: LangMode): string {
  if (lang === 'en') {
    return `${days} day${days === 1 ? '' : 's'}`;
  }
  if (days === 1) return 'يوم واحد';
  if (days === 2) return 'يومان';
  if (days >= 3 && days <= 10) return `${days} أيام`;
  return `${days} يوماً`;
}
