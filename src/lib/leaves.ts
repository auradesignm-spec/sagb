import { z } from 'zod';
import type { LeaveRequest, LeaveStatus, LeaveType } from '../types/sagb';

export const LEAVES_CHANGED_EVENT = 'sagb-leaves-changed';

export function emitLeavesChanged(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(LEAVES_CHANGED_EVENT));
  }
}

export const LEAVE_TYPES: readonly LeaveType[] = ['annual', 'emergency', 'sick', 'other'] as const;

export const LEAVE_TYPE_LABELS: Record<LeaveType, { ar: string; en: string }> = {
  annual: { ar: 'عادية', en: 'Annual' },
  emergency: { ar: 'طارئة', en: 'Emergency' },
  sick: { ar: 'مرضية', en: 'Sick' },
  other: { ar: 'أخرى', en: 'Other' },
};

export function leaveTypeLabel(type: LeaveType, lang: 'ar' | 'en' = 'ar'): string {
  return LEAVE_TYPE_LABELS[type]?.[lang] ?? LEAVE_TYPE_LABELS.other[lang];
}

export const LEAVE_STATUS_META: Record<
  LeaveStatus,
  { ar: string; en: string; className: string }
> = {
  pending: {
    ar: 'قيد المراجعة',
    en: 'Pending',
    className:
      'bg-amber-500/12 border-amber-500/35 text-amber-700 dark:text-amber-300',
  },
  approved: {
    ar: 'مقبولة',
    en: 'Approved',
    className:
      'bg-emerald-500/12 border-emerald-500/35 text-emerald-700 dark:text-emerald-300',
  },
  rejected: {
    ar: 'مرفوضة',
    en: 'Rejected',
    className:
      'bg-red-500/12 border-red-500/35 text-red-700 dark:text-red-300',
  },
};

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Parses a strict YYYY-MM-DD calendar date in UTC without timezone drift.
 * Rejects impossible calendar dates such as 2026-02-30.
 */
export function parseIsoCalendarDate(value: string): Date | null {
  if (!ISO_DATE_RE.test(value)) return null;
  const [y, m, d] = value.split('-').map(Number);
  if (!y || !m || !d) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (
    dt.getUTCFullYear() !== y ||
    dt.getUTCMonth() !== m - 1 ||
    dt.getUTCDate() !== d
  ) {
    return null;
  }
  return dt;
}

/**
 * Calculates inclusive calendar days between two YYYY-MM-DD dates.
 * Returns null if either date is invalid or endDate < startDate.
 */
export function computeInclusiveDaysCount(startDate: string, endDate: string): number | null {
  const start = parseIsoCalendarDate(startDate);
  const end = parseIsoCalendarDate(endDate);
  if (!start || !end) return null;
  const diffMs = end.getTime() - start.getTime();
  if (diffMs < 0) return null;
  return Math.floor(diffMs / 86_400_000) + 1;
}

export function formatDaysArabic(count: number): string {
  if (count === 1) return 'يوم واحد';
  if (count === 2) return 'يومان';
  if (count >= 3 && count <= 10) return `${count} أيام`;
  return `${count} يوماً`;
}

export function formatLeaveRange(
  startDate: string,
  endDate: string,
  daysCount: number,
  lang: 'ar' | 'en' = 'ar'
): string {
  if (lang === 'en') {
    const unit = daysCount === 1 ? 'day' : 'days';
    return `From ${startDate} to ${endDate} (${daysCount} ${unit})`;
  }
  return `من ${startDate} إلى ${endDate} (${formatDaysArabic(daysCount)})`;
}

export function rangesOverlap(
  aStart: string,
  aEnd: string,
  bStart: string,
  bEnd: string
): boolean {
  return aStart <= bEnd && bStart <= aEnd;
}

/**
 * Finds an overlapping leave request for the same user among active
 * ('pending' or 'approved') requests. Rejected requests never block new submissions.
 */
export function findOverlappingLeave(
  candidate: { startDate: string; endDate: string; uid?: string },
  existing: Pick<LeaveRequest, 'id' | 'uid' | 'startDate' | 'endDate' | 'status'>[]
): Pick<LeaveRequest, 'id' | 'uid' | 'startDate' | 'endDate' | 'status'> | null {
  for (const item of existing) {
    if (candidate.uid && item.uid !== candidate.uid) continue;
    if (item.status !== 'pending' && item.status !== 'approved') continue;
    if (rangesOverlap(candidate.startDate, candidate.endDate, item.startDate, item.endDate)) {
      return item;
    }
  }
  return null;
}

export function todayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export const leaveRequestSchema = z
  .object({
    startDate: z
      .string()
      .trim()
      .refine((v) => parseIsoCalendarDate(v) !== null, {
        message: 'يرجى اختيار تاريخ بداية صحيح (YYYY-MM-DD).',
      }),
    endDate: z
      .string()
      .trim()
      .refine((v) => parseIsoCalendarDate(v) !== null, {
        message: 'يرجى اختيار تاريخ نهاية صحيح (YYYY-MM-DD).',
      }),
    type: z.enum(['annual', 'emergency', 'sick', 'other'], {
      message: 'يرجى اختيار نوع الإجازة.',
    }),
    reason: z
      .string()
      .trim()
      .min(3, { message: 'يرجى كتابة سبب الإجازة (3 أحرف على الأقل).' })
      .max(600, { message: 'سبب الإجازة يجب ألا يتجاوز 600 حرف.' }),
    handoverNote: z
      .string()
      .trim()
      .max(600, { message: 'ملاحظة تسليم المهام يجب ألا تتجاوز 600 حرف.' })
      .optional()
      .default(''),
  })
  .superRefine((data, ctx) => {
    const days = computeInclusiveDaysCount(data.startDate, data.endDate);
    if (days === null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['endDate'],
        message: 'تاريخ النهاية يجب أن يكون في نفس يوم البداية أو بعده.',
      });
      return;
    }
    if (days > 366) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['endDate'],
        message: 'لا يمكن أن تتجاوز مدة الإجازة الواحدة 366 يوماً.',
      });
    }
  });

export type LeaveRequestFormValues = z.infer<typeof leaveRequestSchema>;

export const leaveDecisionSchema = z.object({
  decision: z.enum(['approved', 'rejected']),
  adminNote: z
    .string()
    .trim()
    .max(400, { message: 'ملاحظة الإدارة يجب ألا تتجاوز 400 حرف.' })
    .optional()
    .default(''),
});

export type LeaveDecisionValues = z.infer<typeof leaveDecisionSchema>;

export function mapLeaveErrorMessage(err: unknown, lang: 'ar' | 'en' = 'ar'): string {
  const raw = err instanceof Error ? err.message : String(err || '');
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';
  if (code === 'permission-denied' || raw.includes('permission-denied') || raw.includes('Missing or insufficient permissions')) {
    return lang === 'en'
      ? 'Leave request permissions are not enabled on Firestore yet. Please deploy updated security rules.'
      : 'صلاحيات طلبات الإجازة غير مفعّلة بعد على قاعدة البيانات. يرجى التأكد من نشر قواعد الحماية المحدّثة.';
  }
  if (code === 'failed-precondition' || raw.includes('requires an index')) {
    return lang === 'en'
      ? 'The database index for this view is still initializing. Please try again shortly.'
      : 'فهرس قاعدة البيانات لهذه الصفحة قيد التجهيز. يرجى المحاولة بعد قليل.';
  }
  return lang === 'en'
    ? 'Could not complete the leave request action. Please try again.'
    : 'تعذّر إتمام عملية الإجازة حالياً. يرجى المحاولة مجدداً.';
}

export function normalizeTimestampIso(value: unknown): string {
  if (!value) return new Date().toISOString();
  if (typeof value === 'string') return value;
  if (
    typeof value === 'object' &&
    value !== null &&
    'toDate' in value &&
    typeof (value as { toDate: unknown }).toDate === 'function'
  ) {
    try {
      return (value as { toDate: () => Date }).toDate().toISOString();
    } catch {
      return new Date().toISOString();
    }
  }
  return new Date().toISOString();
}

export function mapLeaveDoc(id: string, data: Record<string, unknown>): LeaveRequest {
  const startDate = typeof data.startDate === 'string' ? data.startDate : '';
  const endDate = typeof data.endDate === 'string' ? data.endDate : '';
  const rawDays = typeof data.daysCount === 'number' && Number.isFinite(data.daysCount)
    ? data.daysCount
    : computeInclusiveDaysCount(startDate, endDate) ?? 1;
  const rawType = typeof data.type === 'string' ? data.type : 'other';
  const type: LeaveType = (LEAVE_TYPES as readonly string[]).includes(rawType)
    ? (rawType as LeaveType)
    : 'other';
  const rawStatus = typeof data.status === 'string' ? data.status : 'pending';
  const status: LeaveStatus =
    rawStatus === 'approved' || rawStatus === 'rejected' ? rawStatus : 'pending';

  return {
    id,
    uid: typeof data.uid === 'string' ? data.uid : '',
    memberName: typeof data.memberName === 'string' ? data.memberName : 'عضو',
    memberPhotoURL: typeof data.memberPhotoURL === 'string' ? data.memberPhotoURL : '',
    departmentNames: Array.isArray(data.departmentNames)
      ? data.departmentNames.filter((d): d is string => typeof d === 'string')
      : [],
    startDate,
    endDate,
    daysCount: rawDays,
    type,
    reason: typeof data.reason === 'string' ? data.reason : '',
    handoverNote: typeof data.handoverNote === 'string' ? data.handoverNote : '',
    status,
    adminNote: typeof data.adminNote === 'string' ? data.adminNote : '',
    reviewedBy: typeof data.reviewedBy === 'string' ? data.reviewedBy : null,
    reviewedByName: typeof data.reviewedByName === 'string' ? data.reviewedByName : undefined,
    reviewedAt: data.reviewedAt ? normalizeTimestampIso(data.reviewedAt) : null,
    createdAt: normalizeTimestampIso(data.createdAt),
    updatedAt: normalizeTimestampIso(data.updatedAt),
  };
}
