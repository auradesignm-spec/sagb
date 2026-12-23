import type { DepartmentSlug, MemberProfile, UserRole } from '../types/sagb';
import { createEmptyMemberStats, getEngagementScore } from './gamification';
import type { LangMode } from './i18n';

export type FlameTierLevel = 0 | 1 | 2 | 3;

export interface FlameTierInfo {
  tier: FlameTierLevel;
  score: number;
  streakDays: number;
  labelAr: string;
  labelEn: string;
  tooltipAr: string;
  tooltipEn: string;
}

export interface MemberMaroonBadge {
  id: string;
  label: string;
  kind: 'role' | 'department' | 'permission';
  title?: string;
}

export type MinimalIdentityMember = Pick<
  MemberProfile,
  'uid' | 'displayName' | 'role' | 'points'
> &
  Partial<
    Pick<
      MemberProfile,
      | 'title'
      | 'photoURL'
      | 'photoUpdatedAt'
      | 'avatarAccessory'
      | 'avatarAccessoryId'
      | 'avatarAccessoryConfig'
      | 'departmentIds'
      | 'assignedDepartments'
      | 'headDepartmentIds'
      | 'permissions'
      | 'stats'
      | 'badgeIds'
    >
  >;

export const FLAME_TIER_THRESHOLDS = {
  tier1: 20,
  tier2: 60,
  tier3: 140,
} as const;

const DEPT_LABELS: Record<DepartmentSlug, { ar: string; en: string }> = {
  management: { ar: 'الإدارة', en: 'Management' },
  planning: { ar: 'التخطيط', en: 'Planning' },
  ideas: { ar: 'الأفكار', en: 'Ideas' },
};

const ROLE_BADGE_LABELS: Record<UserRole, { ar: string; en: string }> = {
  admin: { ar: 'أدمن رئيسي', en: 'Primary Admin' },
  executive: { ar: 'إدارة عليا', en: 'Executive' },
  department_head: { ar: 'مدير قسم', en: 'Dept Head' },
  head: { ar: 'مدير قسم', en: 'Dept Head' },
  deputy_head: { ar: 'نائب مدير', en: 'Deputy Head' },
  member: { ar: 'عضو', en: 'Member' },
};

/**
 * Pure, universal engagement flame tier calculation.
 * Zero hardcoded UID, email, or displayName branching — every member is evaluated identically.
 */
export function computeFlameTier(
  member?: MinimalIdentityMember | null
): FlameTierInfo {
  if (!member) {
    return {
      tier: 0,
      score: 0,
      streakDays: 0,
      labelAr: 'بداية النشاط',
      labelEn: 'Getting Started',
      tooltipAr: 'نقاط التفاعل: 0 · المستوى 0 (هادئ)',
      tooltipEn: 'Engagement Score: 0 · Tier 0 (Calm)',
    };
  }

  const normalizedStats = member.stats || createEmptyMemberStats();
  const score = getEngagementScore({
    ...(member as MemberProfile),
    points: Number.isFinite(member.points) ? member.points : 0,
    stats: normalizedStats,
  });
  const streakDays = Math.max(0, Math.floor(normalizedStats.streakDays || 0));

  let tier: FlameTierLevel = 0;
  let labelAr = 'بداية النشاط';
  let labelEn = 'Getting Started';

  if (score >= FLAME_TIER_THRESHOLDS.tier3) {
    tier = 3;
    labelAr = 'شعلة قيادية';
    labelEn = 'Inferno Tier';
  } else if (score >= FLAME_TIER_THRESHOLDS.tier2) {
    tier = 2;
    labelAr = 'شعلة متألقة';
    labelEn = 'Blazing Flame';
  } else if (score >= FLAME_TIER_THRESHOLDS.tier1) {
    tier = 1;
    labelAr = 'شعلة نشطة';
    labelEn = 'Active Spark';
  }

  const streakSuffixAr = streakDays > 0 ? ` · سلسلة ${streakDays} يوم` : '';
  const streakSuffixEn = streakDays > 0 ? ` · ${streakDays}d streak` : '';

  return {
    tier,
    score,
    streakDays,
    labelAr,
    labelEn,
    tooltipAr: `نقاط التفاعل: ${score} · المستوى ${tier} (${labelAr})${streakSuffixAr}`,
    tooltipEn: `Engagement Score: ${score} · Tier ${tier} (${labelEn})${streakSuffixEn}`,
  };
}

/**
 * Pure, universal Maroon role/position/department/permission badge derivation.
 * Strictly reads each member's profile record with zero hardcoded UID/name exceptions.
 */
export function getMemberMaroonBadges(
  member?: MinimalIdentityMember | null,
  lang: LangMode = 'ar'
): MemberMaroonBadge[] {
  if (!member) return [];
  const isEn = lang === 'en';
  const badges: MemberMaroonBadge[] = [];
  const seenIds = new Set<string>();

  const pushBadge = (badge: MemberMaroonBadge) => {
    if (seenIds.has(badge.id)) return;
    seenIds.add(badge.id);
    badges.push(badge);
  };

  // 1. Primary role badge
  const role: UserRole = member.role || 'member';
  const roleCopy = ROLE_BADGE_LABELS[role] || ROLE_BADGE_LABELS.member;
  const roleKey = role === 'head' ? 'department_head' : role;
  pushBadge({
    id: `role:${roleKey}`,
    label: isEn ? roleCopy.en : roleCopy.ar,
    kind: 'role',
    title: member.title || (isEn ? roleCopy.en : roleCopy.ar),
  });

  // 2. Head badge if member heads any department while holding admin/executive role
  const headDepts = Array.isArray(member.headDepartmentIds) ? member.headDepartmentIds : [];
  if (headDepts.length > 0 && roleKey !== 'department_head') {
    pushBadge({
      id: 'role:department_head',
      label: isEn ? ROLE_BADGE_LABELS.department_head.en : ROLE_BADGE_LABELS.department_head.ar,
      kind: 'role',
    });
  }

  // 3. Assigned department tags (assignedDepartments preferred, falls back to departmentIds)
  const rawDepts = [
    ...(Array.isArray(member.assignedDepartments) ? member.assignedDepartments : []),
    ...(Array.isArray(member.departmentIds) ? member.departmentIds : []),
    ...headDepts,
  ];
  for (const slug of rawDepts) {
    const labelPair = DEPT_LABELS[slug];
    if (!labelPair) continue;
    pushBadge({
      id: `dept:${slug}`,
      label: isEn ? labelPair.en : labelPair.ar,
      kind: 'department',
    });
  }

  // 4. Explicit permission override flags
  const perms = member.permissions;
  if (perms) {
    if (perms.canExportPdf === true) {
      pushBadge({
        id: 'perm:canExportPdf',
        label: isEn ? 'PDF Export' : 'تصدير PDF',
        kind: 'permission',
      });
    }
    if (perms.canApproveLeaves === true) {
      pushBadge({
        id: 'perm:canApproveLeaves',
        label: isEn ? 'Leave Approver' : 'اعتماد الإجازات',
        kind: 'permission',
      });
    }
    if (perms.reports === 'edit') {
      pushBadge({
        id: 'perm:reports_edit',
        label: isEn ? 'Reports Editor' : 'محرر تقارير',
        kind: 'permission',
      });
    }
    if (perms.adminAlerts === 'edit') {
      pushBadge({
        id: 'perm:alerts_edit',
        label: isEn ? 'Alerts Manager' : 'إدارة التنبيهات',
        kind: 'permission',
      });
    }
    if (perms.events === 'edit') {
      pushBadge({
        id: 'perm:events_edit',
        label: isEn ? 'Events Host' : 'منظم فعاليات',
        kind: 'permission',
      });
    }
  }

  return badges;
}

/**
 * Slices a badge list to a maximum visible count with overflow tracking (+N).
 * Passing undefined shows all badges (full profile mode).
 */
export function sliceBadgesWithOverflow<T>(
  badges: ReadonlyArray<T>,
  maxBadges?: number
): { visible: T[]; overflowCount: number; overflowBadges: T[] } {
  if (maxBadges === undefined || maxBadges < 0 || badges.length <= maxBadges) {
    return {
      visible: [...badges],
      overflowCount: 0,
      overflowBadges: [],
    };
  }
  return {
    visible: badges.slice(0, maxBadges),
    overflowCount: badges.length - maxBadges,
    overflowBadges: badges.slice(maxBadges),
  };
}

/**
 * Builds an O(1) lookup map from an already-fetched members array (zero N+1 queries).
 */
export function buildMemberByUidMap(members: ReadonlyArray<MemberProfile>): Map<string, MemberProfile> {
  const map = new Map<string, MemberProfile>();
  for (const m of members) {
    if (m?.uid) map.set(m.uid, m);
  }
  return map;
}
