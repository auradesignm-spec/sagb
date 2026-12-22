import { z } from 'zod';
import type { ApprovalStatus, MemberProfile } from '../types/sagb';
import { isBootstrapAdminEmail } from './firebase';

export type ModerationAction = 'suspend' | 'ban' | 'restore' | 'delete';

export type SuspendDurationKey = '24h' | '3d' | '7d' | '30d' | 'indefinite';

export const SUSPEND_DURATION_OPTIONS: ReadonlyArray<{
  key: SuspendDurationKey;
  labelAr: string;
  labelEn: string;
  hours: number | null;
}> = [
  { key: '24h', labelAr: '24 ساعة', labelEn: '24 hours', hours: 24 },
  { key: '3d', labelAr: '3 أيام', labelEn: '3 days', hours: 72 },
  { key: '7d', labelAr: '7 أيام', labelEn: '7 days', hours: 168 },
  { key: '30d', labelAr: '30 يوماً', labelEn: '30 days', hours: 720 },
  { key: 'indefinite', labelAr: 'حتى إشعار آخر', labelEn: 'Until lifted', hours: null },
];

export const moderationReasonSchema = z
  .string()
  .trim()
  .max(400, 'يجب ألا يتجاوز السبب 400 حرف')
  .refine((v) => !/[<>]/.test(v), 'السبب يحتوي على رموز غير مسموح بها');

export function computeSuspendedUntilIso(
  duration: SuspendDurationKey,
  nowMs: number = Date.now()
): string | null {
  const opt = SUSPEND_DURATION_OPTIONS.find((o) => o.key === duration);
  if (!opt || opt.hours === null) return null;
  return new Date(nowMs + opt.hours * 3600_000).toISOString();
}

export function isSuspensionActive(
  approvalStatus: ApprovalStatus,
  suspendedUntil?: string | null,
  nowMs: number = Date.now()
): boolean {
  if (approvalStatus !== 'suspended') return false;
  if (!suspendedUntil) return true;
  const endMs = Date.parse(suspendedUntil);
  if (Number.isNaN(endMs)) return true;
  return endMs > nowMs;
}

export function isMemberRestricted(
  member?: Pick<MemberProfile, 'approvalStatus' | 'role'> | null
): boolean {
  if (!member) return false;
  return member.approvalStatus === 'suspended' || member.approvalStatus === 'banned';
}

export function isProtectedAdminAccount(
  targetUid: string,
  targetEmail: string | undefined,
  actorUid: string
): { protected: boolean; reasonAr?: string; reasonEn?: string } {
  if (!targetUid) {
    return {
      protected: true,
      reasonAr: 'معرّف العضو غير صالح.',
      reasonEn: 'Invalid member ID.',
    };
  }
  if (targetUid === actorUid) {
    return {
      protected: true,
      reasonAr: 'لا يمكنك توقيف أو حظر أو حذف حسابك الشخصي.',
      reasonEn: 'You cannot suspend, ban, or delete your own account.',
    };
  }
  if (targetEmail && isBootstrapAdminEmail(targetEmail)) {
    return {
      protected: true,
      reasonAr: 'لا يمكن توقيف أو حظر أو حذف حساب أدمن رئيسي محمي.',
      reasonEn: 'Primary protected admin accounts cannot be suspended, banned, or deleted.',
    };
  }
  return { protected: false };
}

export function canModerateMember(
  actor: Pick<MemberProfile, 'uid' | 'role' | 'approvalStatus'> | null | undefined,
  targetUid: string,
  targetEmail?: string
): { allowed: boolean; reasonAr?: string; reasonEn?: string } {
  if (!actor || actor.role !== 'admin' || actor.approvalStatus !== 'approved') {
    return {
      allowed: false,
      reasonAr: 'هذا الإجراء مخصص لمديري النظام (الأدمن) فقط.',
      reasonEn: 'This action is restricted to Primary Admins only.',
    };
  }
  const guard = isProtectedAdminAccount(targetUid, targetEmail, actor.uid);
  if (guard.protected) {
    return { allowed: false, reasonAr: guard.reasonAr, reasonEn: guard.reasonEn };
  }
  return { allowed: true };
}

export function approvalStatusLabel(
  status: ApprovalStatus,
  lang: 'ar' | 'en'
): string {
  const isEn = lang === 'en';
  switch (status) {
    case 'approved':
      return isEn ? 'Approved' : 'معتمد';
    case 'pending':
      return isEn ? 'Pending' : 'بانتظار الاعتماد';
    case 'rejected':
      return isEn ? 'Rejected' : 'مرفوض';
    case 'suspended':
      return isEn ? 'Suspended' : 'موقوف مؤقتاً';
    case 'banned':
      return isEn ? 'Banned' : 'محظور نهائياً';
    default:
      return status;
  }
}
