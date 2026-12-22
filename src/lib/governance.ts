import { z } from 'zod';
import { isTopManagement } from './permissions';
import type {
  AdminIncident,
  EventType,
  IncidentCategory,
  IncidentSeverity,
  IncidentStatus,
  MemberProfile,
  MemberReportCategory,
  ReportStatus,
} from '../types/sagb';

export function buildDmThreadId(uidA: string, uidB: string): string {
  return [uidA.trim(), uidB.trim()].sort().join('_');
}

export function canViewIncident(
  user: Pick<MemberProfile, 'uid' | 'role'> | null | undefined,
  incident: Pick<AdminIncident, 'visibleTo' | 'createdBy'>
): boolean {
  if (!user) return false;
  if (isTopManagement(user)) return true;
  if (incident.createdBy === user.uid) return true;
  if (Array.isArray(incident.visibleTo)) {
    if (incident.visibleTo.includes(user.uid)) return true;
    if (incident.visibleTo.includes('all_admins') && isTopManagement(user)) return true;
  }
  return false;
}

export function formatMuscatDateTime(iso: string, lang: 'ar' | 'en' = 'ar'): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return new Intl.DateTimeFormat(lang === 'en' ? 'en-US' : 'ar-OM-u-nu-latn', {
    timeZone: 'Asia/Muscat',
    numberingSystem: 'latn',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(dt);
}

export function formatMuscatDateOnly(iso: string, lang: 'ar' | 'en' = 'ar'): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return new Intl.DateTimeFormat(lang === 'en' ? 'en-US' : 'ar-OM-u-nu-latn', {
    timeZone: 'Asia/Muscat',
    numberingSystem: 'latn',
    weekday: 'short',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(dt);
}

export const REPORT_STATUS_META: Record<
  ReportStatus,
  { ar: string; en: string; className: string }
> = {
  draft: {
    ar: 'مسودة',
    en: 'Draft',
    className: 'bg-zinc-500/12 border-zinc-500/30 text-zinc-700 dark:text-zinc-300',
  },
  published: {
    ar: 'منشور',
    en: 'Published',
    className: 'bg-emerald-500/12 border-emerald-500/35 text-emerald-700 dark:text-emerald-300',
  },
  archived: {
    ar: 'مؤرشف',
    en: 'Archived',
    className: 'bg-amber-500/12 border-amber-500/35 text-amber-700 dark:text-amber-300',
  },
};

export const INCIDENT_CATEGORY_LABELS: Record<IncidentCategory, { ar: string; en: string }> = {
  behavior: { ar: 'سلوكي', en: 'Behavior' },
  performance: { ar: 'أداء', en: 'Performance' },
  attendance: { ar: 'التزام وحضور', en: 'Attendance' },
  other: { ar: 'أخرى', en: 'Other' },
};

export const INCIDENT_SEVERITY_META: Record<
  IncidentSeverity,
  { ar: string; en: string; className: string }
> = {
  low: {
    ar: 'منخفضة',
    en: 'Low',
    className: 'bg-sky-500/12 border-sky-500/35 text-sky-700 dark:text-sky-300',
  },
  medium: {
    ar: 'متوسطة',
    en: 'Medium',
    className: 'bg-amber-500/12 border-amber-500/35 text-amber-700 dark:text-amber-300',
  },
  high: {
    ar: 'حرجة / عالية',
    en: 'High / Critical',
    className: 'bg-red-500/12 border-red-500/35 text-red-700 dark:text-red-300',
  },
};

export const INCIDENT_STATUS_META: Record<
  IncidentStatus,
  { ar: string; en: string; className: string }
> = {
  open: {
    ar: 'مفتوح',
    en: 'Open',
    className: 'bg-red-500/12 border-red-500/35 text-red-700 dark:text-red-300',
  },
  reviewed: {
    ar: 'قيد المراجعة',
    en: 'Reviewed',
    className: 'bg-amber-500/12 border-amber-500/35 text-amber-700 dark:text-amber-300',
  },
  resolved: {
    ar: 'تمت المعالجة',
    en: 'Resolved',
    className: 'bg-emerald-500/12 border-emerald-500/35 text-emerald-700 dark:text-emerald-300',
  },
};

export const MEMBER_REPORT_CATEGORY_LABELS: Record<
  MemberReportCategory,
  { ar: string; en: string }
> = {
  conduct: { ar: 'سلوك وتصرف', en: 'Conduct' },
  harassment: { ar: 'مضايقة أو تجاوز', en: 'Harassment' },
  unfairness: { ar: 'عدم إنصاف', en: 'Unfairness' },
  technical: { ar: 'مشكلة تقنية', en: 'Technical' },
  other: { ar: 'أخرى', en: 'Other' },
};

export const EVENT_TYPE_META: Record<
  EventType,
  { ar: string; en: string; className: string }
> = {
  meeting: {
    ar: 'اجتماع',
    en: 'Meeting',
    className: 'bg-sky-500/12 border-sky-500/35 text-sky-700 dark:text-sky-300',
  },
  shoot: {
    ar: 'تصوير',
    en: 'Shoot',
    className: 'bg-[#5A0A0E]/12 border-[#5A0A0E]/35 text-[#5A0A0E] dark:text-red-300',
  },
  launch: {
    ar: 'إطلاق',
    en: 'Launch',
    className: 'bg-emerald-500/12 border-emerald-500/35 text-emerald-700 dark:text-emerald-300',
  },
  workshop: {
    ar: 'ورشة عمل',
    en: 'Workshop',
    className: 'bg-amber-500/12 border-amber-500/35 text-amber-700 dark:text-amber-300',
  },
  other: {
    ar: 'فعالية أخرى',
    en: 'Other',
    className: 'bg-zinc-500/12 border-zinc-500/30 text-zinc-700 dark:text-zinc-300',
  },
};

export const adminReportSchema = z.object({
  title: z.string().trim().min(3, 'عنوان التقرير مطلوب (3 أحرف على الأقل).').max(140),
  departmentId: z.enum(['all', 'management', 'planning', 'ideas']),
  period: z.string().trim().min(2, 'يرجى تحديد الفترة الزمنية.').max(60),
  summary: z.string().trim().min(10, 'ملخص التقرير مطلوب (10 أحرف على الأقل).').max(2500),
  metrics: z.string().trim().max(1000).optional().default(''),
  actionItems: z.string().trim().max(1000).optional().default(''),
  status: z.enum(['draft', 'published', 'archived']),
});

export const adminIncidentSchema = z.object({
  targetUserId: z.string().trim().min(1, 'اختر العضو المعني بالتنبيه.').max(128),
  category: z.enum(['behavior', 'performance', 'attendance', 'other']),
  severity: z.enum(['low', 'medium', 'high']),
  description: z.string().trim().min(10, 'وصف التنبيه مطلوب (10 أحرف على الأقل).').max(2000),
  actionTaken: z.string().trim().max(1000).optional().default(''),
  visibleToMode: z.enum(['executives_only', 'all_admins', 'specific']),
  visibleToUids: z.array(z.string().trim().min(1).max(128)).max(20).optional().default([]),
  status: z.enum(['open', 'reviewed', 'resolved']).optional().default('open'),
});

export const memberReportSchema = z.object({
  subject: z.string().trim().max(120).optional().default(''),
  reportedUserId: z.string().trim().max(128).optional().default(''),
  category: z.enum(['conduct', 'harassment', 'unfairness', 'technical', 'other']),
  details: z.string().trim().min(10, 'يرجى كتابة تفاصيل البلاغ (10 أحرف على الأقل).').max(2500),
  isAnonymous: z.boolean().default(false),
});

export const agencyEventSchema = z
  .object({
    title: z.string().trim().min(3, 'عنوان الفعالية مطلوب (3 أحرف على الأقل).').max(140),
    description: z.string().trim().max(1500).optional().default(''),
    type: z.enum(['meeting', 'shoot', 'launch', 'workshop', 'other']),
    startsAt: z.string().trim().min(1, 'حدد تاريخ ووقت البداية.'),
    endsAt: z.string().trim().min(1, 'حدد تاريخ ووقت النهاية.'),
    locationOrLink: z.string().trim().max(400).optional().default(''),
    targetDepartments: z
      .array(z.enum(['all', 'management', 'planning', 'ideas']))
      .min(1, 'اختر نطاقاً مستهدفاً واحداً على الأقل.'),
  })
  .superRefine((val, ctx) => {
    const startMs = Date.parse(val.startsAt);
    const endMs = Date.parse(val.endsAt);
    if (Number.isNaN(startMs)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['startsAt'],
        message: 'تاريخ البداية غير صالح.',
      });
      return;
    }
    if (Number.isNaN(endMs)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['endsAt'],
        message: 'تاريخ النهاية غير صالح.',
      });
      return;
    }
    if (endMs < startMs) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['endsAt'],
        message: 'يجب أن يكون وقت النهاية مساوياً أو بعد وقت البداية.',
      });
    }
  });

export const dmMessageSchema = z.object({
  text: z
    .string()
    .trim()
    .min(1, 'اكتب نص الرسالة أولاً.')
    .max(2000, 'الرسالة يجب ألا تتجاوز 2000 حرف.'),
});

export function mapGovernanceErrorMessage(err: unknown, lang: 'ar' | 'en' = 'ar'): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';
  const msg = err instanceof Error ? err.message : String(err || '');
  if (code === 'permission-denied' || msg.includes('permission-denied')) {
    return lang === 'en'
      ? 'Permission denied. Please ensure updated Firestore rules are published.'
      : 'تم رفض الصلاحية (permission-denied). تأكد من نشر قواعد Firestore المحدّثة وصلاحيتك في هذا القسم.';
  }
  if (code === 'failed-precondition' || msg.includes('requires an index')) {
    return lang === 'en'
      ? 'Required database index is initializing. Please try again shortly.'
      : 'فهرس قاعدة البيانات قيد التجهيز. يرجى المحاولة بعد قليل.';
  }
  return lang === 'en'
    ? 'Operation could not be completed. Please try again.'
    : 'تعذّر إتمام العملية حالياً. يرجى المحاولة مجدداً.';
}
