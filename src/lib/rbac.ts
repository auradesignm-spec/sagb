import { MAX_HEADS_PER_DEPARTMENT } from '../config/ideaFormFields';
import {
  canAccessDepartment as permCanAccessDepartment,
  canExportPdfPermission,
  canManageDepartment as permCanManageDepartment,
  getAssignedDepartments,
  isTopManagement,
} from './permissions';
import type {
  AppRoute,
  Department,
  DepartmentSlug,
  MemberProfile,
  TierInfo,
} from '../types/sagb';

const TIERS: Array<{ id: string; label: string; min: number; colorClass: string }> = [
  { id: 'rookie', label: 'عضو صاعد', min: 0, colorClass: 'text-zinc-300' },
  { id: 'strategist', label: 'استراتيجي', min: 250, colorClass: 'text-sky-400' },
  { id: 'vanguard', label: 'طليعة الإبداع', min: 600, colorClass: 'text-amber-400' },
  { id: 'elite', label: 'نخبة ساجب', min: 1100, colorClass: 'text-emerald-400' },
  { id: 'legend', label: 'أسطورة القيادة', min: 1800, colorClass: 'text-[#8A0B0B]' },
];

export function calculateTier(points: number): TierInfo {
  const safePoints = Number.isFinite(points) ? Math.max(0, points) : 0;
  let currentIndex = 0;
  for (let i = 0; i < TIERS.length; i += 1) {
    if (safePoints >= TIERS[i].min) {
      currentIndex = i;
    }
  }
  const current = TIERS[currentIndex];
  const next = TIERS[currentIndex + 1] ?? null;

  if (!next) {
    return {
      id: current.id,
      label: current.label,
      minPoints: current.min,
      nextPoints: null,
      progressPercent: 100,
      colorClass: current.colorClass,
    };
  }

  const range = next.min - current.min;
  const progress = Math.min(100, Math.max(0, Math.round(((safePoints - current.min) / range) * 100)));

  return {
    id: current.id,
    label: current.label,
    minPoints: current.min,
    nextPoints: next.min,
    progressPercent: progress,
    colorClass: current.colorClass,
  };
}

export function isAdminUser(user: MemberProfile | null): boolean {
  return isTopManagement(user);
}

export function canAccessDepartment(
  user: MemberProfile | null,
  deptSlug: DepartmentSlug
): boolean {
  return permCanAccessDepartment(user, deptSlug);
}

export function isDepartmentHead(
  user: MemberProfile | null,
  deptSlug: DepartmentSlug
): boolean {
  return permCanManageDepartment(user, deptSlug);
}

export function canWriteInDepartment(
  user: MemberProfile | null,
  deptSlug: DepartmentSlug
): boolean {
  if (!user) return false;
  if (isTopManagement(user)) return true;
  if (deptSlug === 'ideas' && user.permissions?.ideas !== undefined) {
    return user.permissions.ideas === 'edit';
  }
  if (deptSlug === 'planning' && user.permissions?.planning !== undefined) {
    return user.permissions.planning === 'edit';
  }
  if (permCanManageDepartment(user, deptSlug)) return true;
  return getAssignedDepartments(user).includes(deptSlug) && user.writeDepartmentIds.includes(deptSlug);
}

export function canAwardPoints(user: MemberProfile | null): boolean {
  return isTopManagement(user);
}

export function canExportIdeasPdf(user: MemberProfile | null): boolean {
  return canExportPdfPermission(user);
}

/**
 * Resolves a safe landing route when a user hits an unauthorized view.
 * Always prefers the portal dashboard ('/'), falling back to the first allowed department.
 */
export function getSafeFallbackRoute(user: MemberProfile | null): AppRoute {
  if (!user) return 'dashboard';
  if (isTopManagement(user) || user.approvalStatus === 'approved') {
    return 'dashboard';
  }
  const deptOrder: Array<{ slug: DepartmentSlug; route: AppRoute }> = [
    { slug: 'ideas', route: 'dept-ideas' },
    { slug: 'planning', route: 'dept-planning' },
    { slug: 'management', route: 'dept-management' },
  ];
  for (const item of deptOrder) {
    if (canAccessDepartment(user, item.slug)) return item.route;
  }
  return 'dashboard';
}

export function canPromoteToHead(
  department: Department,
  targetUid: string
): { allowed: boolean; reason?: string } {
  if (department.headIds.includes(targetUid)) {
    return { allowed: true };
  }
  if (department.headIds.length >= MAX_HEADS_PER_DEPARTMENT) {
    return {
      allowed: false,
      reason: `يسمح بحد أقصى (${MAX_HEADS_PER_DEPARTMENT}) مديرين لكل قسم. قم بإلغاء ترقية أحد المديرين الحاليين أولاً.`,
    };
  }
  return { allowed: true };
}

export function computeEffectiveRole(member: MemberProfile): MemberProfile['role'] {
  if (member.role === 'executive') return 'executive';
  if (member.role === 'admin') return 'admin';
  if (member.role === 'deputy_head') return 'deputy_head';
  if (member.role === 'department_head') return 'department_head';
  return member.headDepartmentIds.length > 0 ? 'head' : 'member';
}

export function roleLabelArabic(role: MemberProfile['role']): string {
  if (role === 'executive') return 'الإدارة العليا';
  if (role === 'admin') return 'أدمن';
  if (role === 'head' || role === 'department_head') return 'مدير قسم';
  if (role === 'deputy_head') return 'نائب مدير القسم';
  return 'عضو';
}

export function formatArabicDate(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  return new Intl.DateTimeFormat('ar-SA-u-nu-latn', {
    numberingSystem: 'latn',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(date);
}

export function formatArabicDateTime(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  return new Intl.DateTimeFormat('ar-SA-u-nu-latn', {
    numberingSystem: 'latn',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function formatMembersCount(count: number): string {
  if (count === 0) return 'لا يوجد أعضاء';
  if (count === 1) return 'عضو واحد';
  if (count === 2) return 'عضوان';
  if (count >= 3 && count <= 10) return `${count} أعضاء`;
  return `${count} عضواً`;
}

export function formatApprovedIdeasCount(count: number): string {
  if (count === 0) return 'لا توجد أفكار معتمدة';
  if (count === 1) return 'فكرة واحدة معتمدة';
  if (count === 2) return 'فكرتان معتمدتان';
  if (count >= 3 && count <= 10) return `${count} أفكار معتمدة`;
  return `${count} فكرة معتمدة`;
}

export function generateSafeId(prefix: string): string {
  const cleanPrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 16) || 'item';
  const rand = Math.random().toString(36).slice(2, 9);
  return `${cleanPrefix}_${Date.now().toString(36)}_${rand}`;
}
