import { z } from 'zod';
import { escapeHtml, formatMuscatDateTime } from './email.ts';

export const TRANSACTIONAL_EMAIL_EVENTS = [
  'idea_status',
  'plan_status',
  'leave_status',
  'points_updated',
  'warning_issued',
  'join_status',
] as const;

export type TransactionalEmailEventType = (typeof TRANSACTIONAL_EMAIL_EVENTS)[number];

export interface TransactionalEmailDetails {
  title?: string;
  status?: string;
  score?: number;
  maxScore?: number;
  pointsDelta?: number;
  newBalance?: number;
  reason?: string;
  notes?: string;
  date?: string;
  dateRange?: string;
  severity?: string;
  actionTaken?: string;
  adminName?: string;
}

export interface TransactionalEmailPayload {
  to: string;
  eventType: TransactionalEmailEventType;
  memberName: string;
  details: TransactionalEmailDetails;
}

export interface TransactionalEmailSendResult {
  ok: boolean;
  id?: string;
  skipped: boolean;
  skippedReason?: string;
  error?: string;
}

const safeText = (max: number) => z.string().trim().max(max).optional();

export const transactionalEmailDetailsSchema = z
  .object({
    title: safeText(200),
    status: safeText(120),
    score: z.number().finite().min(0).max(1000).optional(),
    maxScore: z.number().finite().min(1).max(1000).optional(),
    pointsDelta: z.number().finite().min(-100000).max(100000).optional(),
    newBalance: z.number().finite().min(-1000000).max(10000000).optional(),
    reason: safeText(1500),
    notes: safeText(2000),
    date: safeText(120),
    dateRange: safeText(160),
    severity: safeText(80),
    actionTaken: safeText(1000),
    adminName: safeText(120),
  })
  .strict();

export const transactionalEmailBodySchema = z
  .object({
    to: z.string().trim().toLowerCase().email('البريد الإلكتروني للعضو غير صالح.').max(160),
    eventType: z.enum(TRANSACTIONAL_EMAIL_EVENTS),
    memberName: z.string().trim().min(1, 'اسم العضو مطلوب.').max(120),
    details: transactionalEmailDetailsSchema.default({}),
  })
  .strict();

interface EventTheme {
  categoryLabel: string;
  headline: string;
  intro: string;
  badgeBg: string;
  badgeText: string;
  badgeBorder: string;
  accentColor: string;
}

function getEventTheme(eventType: TransactionalEmailEventType): EventTheme {
  switch (eventType) {
    case 'idea_status':
      return {
        categoryLabel: 'قسم الأفكار',
        headline: 'تحديث وتقييم فكرتك في ساجب',
        intro: 'تمت مراجعة فكرتك وتحديث حالتها من قبل فريق المراجعة والإدارة. إليك ملخص التفاصيل:',
        badgeBg: '#FAF5E6',
        badgeText: '#7C5E08',
        badgeBorder: '#D4AF37',
        accentColor: '#5A0A0E',
      };
    case 'plan_status':
      return {
        categoryLabel: 'قسم التخطيط',
        headline: 'تحديث حالة خطة / مهمة',
        intro: 'طرأ تحديث جديد على حالة إحدى الخطط أو المهام المرتبطة بك في بوابة ساجب:',
        badgeBg: '#FDF2F2',
        badgeText: '#5A0A0E',
        badgeBorder: '#E9C5C7',
        accentColor: '#6E0C12',
      };
    case 'leave_status':
      return {
        categoryLabel: 'طلبات الإجازة',
        headline: 'قرار الإدارة بشأن طلب إجازتك',
        intro: 'قامت إدارة وكالة ساجب بمراجعة طلب الإجازة الخاص بك وإصدار القرار التالي:',
        badgeBg: '#FAF5E6',
        badgeText: '#7C5E08',
        badgeBorder: '#D4AF37',
        accentColor: '#5A0A0E',
      };
    case 'points_updated':
      return {
        categoryLabel: 'النقاط والترتيب',
        headline: 'تحديث رصيد نقاطك في ساجب',
        intro: 'تم تسجيل حركة جديدة على رصيد نقاطك ضمن سجل النقاط الرسمي في بوابة ساجب:',
        badgeBg: '#FAF5E6',
        badgeText: '#7C5E08',
        badgeBorder: '#D4AF37',
        accentColor: '#5A0A0E',
      };
    case 'warning_issued':
      return {
        categoryLabel: 'التنبيهات والمخالفات',
        headline: 'تنبيه إداري رسمي',
        intro: 'تم توثيق تنبيه أو ملاحظة إدارية بحق حسابك في ساجب. يرجى الاطلاع على التفاصيل والالتزام بالتوجيهات:',
        badgeBg: '#FDF2F2',
        badgeText: '#6E0C12',
        badgeBorder: '#5A0A0E',
        accentColor: '#6E0C12',
      };
    case 'join_status':
      return {
        categoryLabel: 'طلبات الانضمام',
        headline: 'تحديث حالة طلب انضمامك إلى ساجب',
        intro: 'شكراً لتواصلك مع وكالة ساجب. نحيطك علماً بالقرار النهائي بشأن طلب الانضمام:',
        badgeBg: '#FAF5E6',
        badgeText: '#7C5E08',
        badgeBorder: '#D4AF37',
        accentColor: '#5A0A0E',
      };
  }
}

function cleanSingleLine(value: string, max = 140): string {
  return value.replace(/[\r\n]+/g, ' ').trim().slice(0, max);
}

function formatDisplayDate(raw?: string): string {
  if (!raw || !raw.trim()) {
    return formatMuscatDateTime(new Date().toISOString());
  }
  const trimmed = raw.trim();
  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime()) && (/T/.test(trimmed) || /^\d{4}-\d{2}-\d{2}/.test(trimmed))) {
    return formatMuscatDateTime(parsed.toISOString());
  }
  return trimmed;
}

function formatEnglishNumber(n: number): string {
  return new Intl.NumberFormat('en-US', {
    maximumFractionDigits: 2,
  }).format(n);
}

export function buildTransactionalEmailSubject(payload: TransactionalEmailPayload): string {
  const { eventType, details } = payload;
  const titlePart = details.title ? ` | ${cleanSingleLine(details.title, 70)}` : '';
  const statusPart = details.status ? ` (${cleanSingleLine(details.status, 40)})` : '';

  switch (eventType) {
    case 'idea_status':
      return `تقييم فكرة${titlePart}${statusPart} — وكالة ساجب`;
    case 'plan_status':
      return `تحديث خطة/مهمة${titlePart}${statusPart} — وكالة ساجب`;
    case 'leave_status':
      return `قرار طلب الإجازة${statusPart} — وكالة ساجب`;
    case 'points_updated': {
      const delta = typeof details.pointsDelta === 'number' ? details.pointsDelta : 0;
      const sign = delta > 0 ? `+${formatEnglishNumber(delta)}` : formatEnglishNumber(delta);
      return `تحديث رصيد النقاط (${sign} نقطة) — وكالة ساجب`;
    }
    case 'warning_issued':
      return `تنبيه إداري رسمي${titlePart} — وكالة ساجب`;
    case 'join_status':
      return `حالة طلب الانضمام${statusPart} — وكالة ساجب`;
  }
}

interface DetailRow {
  label: string;
  value: string;
  ltr?: boolean;
  highlight?: 'maroon' | 'gold' | 'positive' | 'negative';
}

function buildDetailRows(payload: TransactionalEmailPayload): DetailRow[] {
  const { eventType, details } = payload;
  const rows: DetailRow[] = [];
  const formattedDate = formatDisplayDate(details.date);

  if (eventType === 'idea_status') {
    if (details.title) rows.push({ label: 'عنوان الفكرة', value: details.title });
    if (details.status) rows.push({ label: 'الحالة الجديدة', value: details.status, highlight: 'maroon' });
    if (typeof details.score === 'number') {
      const maxScore = typeof details.maxScore === 'number' ? details.maxScore : 25;
      rows.push({
        label: 'درجة التقييم',
        value: `${formatEnglishNumber(details.score)} / ${formatEnglishNumber(maxScore)}`,
        highlight: 'gold',
        ltr: true,
      });
    }
    if (details.adminName) rows.push({ label: 'اسم المراجع', value: details.adminName });
    rows.push({ label: 'التاريخ', value: formattedDate });
  } else if (eventType === 'plan_status') {
    if (details.title) rows.push({ label: 'اسم الخطة / المهمة', value: details.title });
    if (details.status) rows.push({ label: 'الحالة الحالية', value: details.status, highlight: 'maroon' });
    if (details.adminName) rows.push({ label: 'تم التحديث بواسطة', value: details.adminName });
    rows.push({ label: 'التاريخ', value: formattedDate });
  } else if (eventType === 'leave_status') {
    if (details.title) rows.push({ label: 'نوع الإجازة', value: details.title });
    if (details.dateRange) rows.push({ label: 'فترة الإجازة', value: details.dateRange });
    if (details.status) rows.push({ label: 'الحالة', value: details.status, highlight: 'maroon' });
    if (details.adminName) rows.push({ label: 'اسم المسؤول / الأدمن', value: details.adminName });
    rows.push({ label: 'تاريخ القرار', value: formattedDate });
  } else if (eventType === 'points_updated') {
    if (typeof details.pointsDelta === 'number') {
      const sign =
        details.pointsDelta > 0
          ? `+${formatEnglishNumber(details.pointsDelta)}`
          : formatEnglishNumber(details.pointsDelta);
      rows.push({
        label: details.pointsDelta >= 0 ? 'النقاط المضافة' : 'النقاط المخصومة',
        value: `${sign} نقطة`,
        highlight: details.pointsDelta >= 0 ? 'positive' : 'negative',
      });
    }
    if (typeof details.newBalance === 'number') {
      rows.push({
        label: 'الرصيد الإجمالي الحالي',
        value: `${formatEnglishNumber(details.newBalance)} نقطة`,
        highlight: 'gold',
      });
    }
    if (details.reason) rows.push({ label: 'السبب', value: details.reason });
    if (details.adminName) rows.push({ label: 'اسم الأدمن', value: details.adminName });
    rows.push({ label: 'التاريخ', value: formattedDate });
  } else if (eventType === 'warning_issued') {
    if (details.title) rows.push({ label: 'نوع التنبيه / المخالفة', value: details.title, highlight: 'maroon' });
    if (details.severity) rows.push({ label: 'مستوى الخطورة', value: details.severity, highlight: 'negative' });
    if (details.reason) rows.push({ label: 'السبب والتفاصيل', value: details.reason });
    if (details.actionTaken) rows.push({ label: 'الإجراء المتخذ', value: details.actionTaken });
    if (details.adminName) rows.push({ label: 'صادر عن', value: details.adminName });
    rows.push({ label: 'التاريخ', value: formattedDate });
  } else if (eventType === 'join_status') {
    if (details.status) rows.push({ label: 'قرار طلب الانضمام', value: details.status, highlight: 'maroon' });
    if (details.adminName) rows.push({ label: 'اسم الأدمن', value: details.adminName });
    rows.push({ label: 'التاريخ', value: formattedDate });
  }

  return rows;
}

function getNotesBlockContent(payload: TransactionalEmailPayload): { heading: string; text: string } | null {
  const { eventType, details } = payload;
  if (details.notes?.trim()) {
    const heading =
      eventType === 'idea_status'
        ? 'ملاحظات التقييم'
        : eventType === 'leave_status'
        ? 'ملاحظة الإدارة'
        : eventType === 'join_status'
        ? 'ملاحظات الإدارة'
        : 'ملاحظات';
    return { heading, text: details.notes.trim() };
  }
  if (eventType !== 'points_updated' && eventType !== 'warning_issued' && details.reason?.trim()) {
    return { heading: 'السبب / الملاحظات', text: details.reason.trim() };
  }
  return null;
}

function getHighlightColor(highlight?: DetailRow['highlight']): string {
  switch (highlight) {
    case 'maroon':
      return '#5A0A0E';
    case 'gold':
      return '#8A6700';
    case 'positive':
      return '#166534';
    case 'negative':
      return '#6E0C12';
    default:
      return '#0A0A0A';
  }
}

export function buildTransactionalEmailHtml(payload: TransactionalEmailPayload): string {
  const theme = getEventTheme(payload.eventType);
  const safeSubject = escapeHtml(buildTransactionalEmailSubject(payload));
  const safeMemberName = escapeHtml(payload.memberName.trim() || 'عضو ساجب');
  const safeCategory = escapeHtml(theme.categoryLabel);
  const safeHeadline = escapeHtml(theme.headline);
  const safeIntro = escapeHtml(theme.intro);

  const detailRows = buildDetailRows(payload);
  const rowsHtml = detailRows
    .map((row, idx) => {
      const borderStyle = idx < detailRows.length - 1 ? 'border-bottom:1px solid #EAEAEA;' : '';
      const valueColor = getHighlightColor(row.highlight);
      const dirAttr = row.ltr ? ' style="font-size:14px;font-weight:800;color:' + valueColor + ';direction:ltr;display:inline-block;"' : ' style="font-size:14px;font-weight:700;color:' + valueColor + ';line-height:1.6;"';
      return `
        <tr>
          <td style="padding:13px 16px;${borderStyle}">
            <div style="font-size:11px;font-weight:700;color:#71717A;margin-bottom:4px;">${escapeHtml(row.label)}</div>
            <div${dirAttr}>${escapeHtml(row.value).replaceAll('\n', '<br />')}</div>
          </td>
        </tr>`;
    })
    .join('');

  const notesBlock = getNotesBlockContent(payload);
  const notesHtml = notesBlock
    ? `
      <div style="margin:20px 0 6px 0;padding:14px 16px;background-color:#FAF7F5;border-right:4px solid #D4AF37;border-radius:10px;border-top:1px solid #EFE6D0;border-bottom:1px solid #EFE6D0;border-left:1px solid #EFE6D0;">
        <div style="font-size:12px;font-weight:800;color:#5A0A0E;margin-bottom:6px;">${escapeHtml(notesBlock.heading)}</div>
        <div style="font-size:14px;line-height:1.8;color:#18181B;">${escapeHtml(notesBlock.text).replaceAll('\n', '<br />')}</div>
      </div>`
    : '';

  const pointsBadgeHtml =
    payload.eventType === 'points_updated' && typeof payload.details.pointsDelta === 'number'
      ? (() => {
          const isPositive = payload.details.pointsDelta >= 0;
          const sign = isPositive
            ? `+${formatEnglishNumber(payload.details.pointsDelta)}`
            : formatEnglishNumber(payload.details.pointsDelta);
          return `
            <div style="margin:18px 0 2px 0;text-align:center;">
              <span style="display:inline-block;padding:10px 22px;border-radius:12px;background-color:${isPositive ? '#5A0A0E' : '#0A0A0A'};color:#D4AF37;font-size:24px;font-weight:900;letter-spacing:0.02em;direction:ltr;border:1px solid #D4AF37;">
                ${escapeHtml(sign)} PTS
              </span>
            </div>`;
        })()
      : '';

  const scoreBadgeHtml =
    payload.eventType === 'idea_status' && typeof payload.details.score === 'number'
      ? (() => {
          const maxScore = typeof payload.details.maxScore === 'number' ? payload.details.maxScore : 25;
          return `
            <div style="margin:18px 0 2px 0;text-align:center;">
              <span style="display:inline-block;padding:10px 22px;border-radius:12px;background-color:#5A0A0E;color:#FFFFFF;font-size:20px;font-weight:900;direction:ltr;border:1px solid #D4AF37;">
                <span style="color:#D4AF37;">${escapeHtml(formatEnglishNumber(payload.details.score))}</span> / ${escapeHtml(formatEnglishNumber(maxScore))}
              </span>
            </div>`;
        })()
      : '';

  return `<!doctype html>
<html lang="ar" dir="rtl">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${safeSubject}</title>
  </head>
  <body style="margin:0;padding:0;background-color:#F4F2F2;color:#0A0A0A;font-family:'Cairo','Segoe UI',Tahoma,Arial,sans-serif;direction:rtl;-webkit-font-smoothing:antialiased;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#F4F2F2;padding:28px 12px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:600px;background-color:#FFFFFF;border:1px solid #E5DFDF;border-radius:18px;overflow:hidden;direction:rtl;text-align:right;box-shadow:0 6px 24px rgba(90,10,14,0.06);">
            <!-- Top Brand Bar -->
            <tr>
              <td style="background-color:#5A0A0E;padding:20px 28px;border-bottom:3px solid #D4AF37;">
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                  <tr>
                    <td style="vertical-align:middle;">
                      <span style="display:inline-block;padding:6px 14px;background-color:#0A0A0A;color:#FFFFFF;font-size:13px;font-weight:900;letter-spacing:0.06em;border-radius:8px;border:1px solid #D4AF37;">
                        SAGB <span style="color:#D4AF37;">|</span> ساجب
                      </span>
                    </td>
                    <td align="left" style="vertical-align:middle;">
                      <span style="display:inline-block;padding:4px 12px;border-radius:999px;background-color:rgba(212,175,55,0.16);color:#F7E39A;border:1px solid #D4AF37;font-size:11px;font-weight:700;">
                        ${safeCategory}
                      </span>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>

            <!-- Main Content -->
            <tr>
              <td style="padding:28px 28px 22px 28px;">
                <div style="font-size:14px;font-weight:700;color:#5A0A0E;margin-bottom:6px;">
                  مرحباً ${safeMemberName}،
                </div>
                <h1 style="margin:0 0 10px 0;font-size:21px;line-height:1.45;font-weight:900;color:#0A0A0A;">
                  ${safeHeadline}
                </h1>
                <p style="margin:0;font-size:14px;line-height:1.8;color:#3F3F46;">
                  ${safeIntro}
                </p>

                ${pointsBadgeHtml}
                ${scoreBadgeHtml}

                <!-- Details Table -->
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:20px 0 18px 0;border:1px solid #E5DFDF;border-radius:12px;background-color:#FAFAFA;overflow:hidden;">
                  ${rowsHtml}
                </table>

                ${notesHtml}

                <div style="margin-top:24px;padding:12px 14px;background-color:#F8F6F6;border-radius:10px;border:1px solid #EAE4E4;font-size:12px;line-height:1.7;color:#52525B;text-align:center;">
                  يمكنك متابعة كافة التفاصيل والتحديثات عبر الدخول إلى <strong style="color:#5A0A0E;">بوابة وكالة ساجب (SAGB)</strong>.
                </div>
              </td>
            </tr>

            <!-- Footer -->
            <tr>
              <td style="padding:18px 28px;background-color:#0A0A0A;color:#D4D4D8;border-top:2px solid #D4AF37;text-align:center;">
                <div style="font-size:12px;font-weight:800;color:#D4AF37;margin-bottom:4px;">
                  وكالة ساجب (SAGB Agency)
                </div>
                <div style="font-size:11px;line-height:1.6;color:#A1A1AA;">
                  هذا بريد إلكتروني تلقائي صادر عن نظام إشعارات بوابة ساجب. يرجى عدم الرد مباشرة على هذه الرسالة.
                </div>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

export function buildTransactionalEmailText(payload: TransactionalEmailPayload): string {
  const theme = getEventTheme(payload.eventType);
  const rows = buildDetailRows(payload);
  const notesBlock = getNotesBlockContent(payload);

  const lines: string[] = [
    buildTransactionalEmailSubject(payload),
    '========================================',
    `مرحباً ${payload.memberName.trim() || 'عضو ساجب'}،`,
    '',
    theme.headline,
    theme.intro,
    '',
  ];

  for (const row of rows) {
    lines.push(`${row.label}: ${row.value}`);
  }

  if (notesBlock) {
    lines.push('', `${notesBlock.heading}:`, notesBlock.text);
  }

  lines.push(
    '',
    'يمكنك متابعة كافة التفاصيل عبر بوابة وكالة ساجب (SAGB).',
    'وكالة ساجب (SAGB Agency) — إشعار تلقائي'
  );

  return lines.join('\n');
}

/**
 * Server-side Resend sender for individual transactional member emails.
 * Reads RESEND_API_KEY and EMAIL_FROM strictly from server environment variables.
 * Never logs or leaks the API key. Gracefully skips if unset in dev.
 */
export async function sendTransactionalEmailViaResend(
  payload: TransactionalEmailPayload
): Promise<TransactionalEmailSendResult> {
  const validated = transactionalEmailBodySchema.safeParse(payload);
  if (!validated.success) {
    return {
      ok: false,
      skipped: false,
      error: validated.error.issues[0]?.message || 'بيانات البريد الإلكتروني غير صالحة.',
    };
  }

  const cleanPayload = validated.data;
  const apiKey = (process.env.RESEND_API_KEY || '').trim();
  const fromAddress =
    (process.env.EMAIL_FROM || '').trim() || 'SAGB Agency <noreply@sagb.agency>';
  const subject = buildTransactionalEmailSubject(cleanPayload);

  if (!apiKey) {
    console.info('[SAGB Transactional Email] RESEND_API_KEY missing; skipping send (dev fallback).', {
      eventType: cleanPayload.eventType,
      toDomain: cleanPayload.to.split('@')[1] || 'unknown',
      subject,
    });
    return {
      ok: true,
      skipped: true,
      skippedReason: 'RESEND_API_KEY_NOT_CONFIGURED',
    };
  }

  const html = buildTransactionalEmailHtml(cleanPayload);
  const text = buildTransactionalEmailText(cleanPayload);

  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: fromAddress,
        to: [cleanPayload.to],
        subject,
        html,
        text,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => 'unknown');
      console.error('[SAGB Transactional Email] Resend HTTP error:', response.status, errorText.slice(0, 200));
      return {
        ok: false,
        skipped: false,
        error: `Resend HTTP ${response.status}`,
      };
    }

    const body = (await response.json().catch(() => ({}))) as { id?: string };
    return {
      ok: true,
      id: body.id,
      skipped: false,
    };
  } catch (err) {
    console.error('[SAGB Transactional Email] Network error sending email:', err);
    return {
      ok: false,
      skipped: false,
      error: err instanceof Error ? err.message : 'network_error',
    };
  }
}
