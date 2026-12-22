import { z } from 'zod';

export type MeetingTargetScope = 'all' | 'management' | 'planning' | 'ideas';

export interface MeetingEmailPayload {
  title: string;
  scheduledAt: string;
  durationMinutes: number;
  targetScope: MeetingTargetScope;
  organizerName: string;
  discordUrl: string;
  notes?: string;
}

export interface EmailDispatchStats {
  sent: number;
  failed: number;
  skipped: boolean;
  recipientCount: number;
  skippedReason?: string;
}

export const EMAIL_BATCH_SIZE = 50;
export const MUSCAT_TIMEZONE = 'Asia/Muscat';

const ALLOWED_DISCORD_HOSTS = new Set([
  'discord.gg',
  'www.discord.gg',
  'discord.com',
  'www.discord.com',
  'discordapp.com',
  'www.discordapp.com',
  'ptb.discord.com',
  'canary.discord.com',
]);

const ALLOWED_DISCORD_WEBHOOK_HOSTS = new Set([
  'discord.com',
  'www.discord.com',
  'discordapp.com',
  'ptb.discord.com',
  'canary.discord.com',
]);

const simpleEmailSchema = z.string().trim().toLowerCase().email().max(160);

export function escapeHtml(raw: string): string {
  return raw
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function isValidDiscordMeetingUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:') return false;
    return ALLOWED_DISCORD_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

export function isValidDiscordWebhookUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:') return false;
    if (!ALLOWED_DISCORD_WEBHOOK_HOSTS.has(parsed.hostname.toLowerCase())) return false;
    return /^\/api\/webhooks\/\d+\/[A-Za-z0-9_-]+$/.test(parsed.pathname);
  } catch {
    return false;
  }
}

export function scopeLabelArabic(scope: MeetingTargetScope): string {
  switch (scope) {
    case 'management':
      return 'قسم الإدارة';
    case 'planning':
      return 'قسم التخطيط';
    case 'ideas':
      return 'قسم الأفكار';
    default:
      return 'جميع الأعضاء المعتمدين';
  }
}

export function formatMuscatDateTime(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  return new Intl.DateTimeFormat('ar-OM-u-nu-latn', {
    timeZone: MUSCAT_TIMEZONE,
    numberingSystem: 'latn',
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(date);
}

export function formatDurationArabic(minutes: number): string {
  const safe = Math.max(1, Math.round(minutes));
  if (safe === 60) return 'ساعة واحدة (60 دقيقة)';
  if (safe === 90) return 'ساعة ونصف (90 دقيقة)';
  if (safe === 120) return 'ساعتان (120 دقيقة)';
  return `${safe} دقيقة`;
}

export function buildMeetingEmailSubject(title: string): string {
  const cleanTitle = title.replace(/[\r\n]+/g, ' ').trim().slice(0, 140);
  return `دعوة اجتماع | ${cleanTitle} — وكالة ساجب`;
}

/**
 * Deduplicates, validates, and chunks emails into privacy-safe BCC batches (max 50).
 */
export function chunkRecipients(emails: string[], batchSize = EMAIL_BATCH_SIZE): string[][] {
  const safeSize = Math.max(1, Math.min(EMAIL_BATCH_SIZE, Math.floor(batchSize)));
  const unique = Array.from(
    new Set(
      emails
        .map((e) => e.trim().toLowerCase())
        .filter((e) => simpleEmailSchema.safeParse(e).success)
    )
  );
  const batches: string[][] = [];
  for (let i = 0; i < unique.length; i += safeSize) {
    batches.push(unique.slice(i, i + safeSize));
  }
  return batches;
}

/**
 * Builds the pure-white (#FFFFFF), charcoal text (#0A0A0A), SAGB maroon (#5A0A0E)
 * Arabic RTL HTML email for Discord meeting invitations.
 */
export function buildMeetingEmailHtml(payload: MeetingEmailPayload): string {
  const safeTitle = escapeHtml(payload.title.trim());
  const safeOrganizer = escapeHtml(payload.organizerName.trim() || 'الإدارة');
  const safeScope = escapeHtml(scopeLabelArabic(payload.targetScope));
  const safeDateTime = escapeHtml(formatMuscatDateTime(payload.scheduledAt));
  const safeDuration = escapeHtml(formatDurationArabic(payload.durationMinutes));
  const safeUrl = escapeHtml(payload.discordUrl.trim());
  const safeNotes = payload.notes?.trim()
    ? escapeHtml(payload.notes.trim()).replaceAll('\n', '<br />')
    : '';

  const notesBlock = safeNotes
    ? `
      <div style="margin:20px 0;padding:14px 16px;background-color:#F7F5F5;border-right:3px solid #5A0A0E;border-radius:8px;">
        <div style="font-size:12px;font-weight:700;color:#5A0A0E;margin-bottom:6px;">ملاحظات الإدارة</div>
        <div style="font-size:14px;line-height:1.7;color:#0A0A0A;">${safeNotes}</div>
      </div>`
    : '';

  return `<!doctype html>
<html lang="ar" dir="rtl">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${escapeHtml(buildMeetingEmailSubject(payload.title))}</title>
  </head>
  <body style="margin:0;padding:0;background-color:#F4F4F5;color:#0A0A0A;font-family:'Cairo','Segoe UI',Tahoma,Arial,sans-serif;direction:rtl;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#F4F4F5;padding:24px 12px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:600px;background-color:#FFFFFF;border:1px solid #E4E4E7;border-radius:16px;overflow:hidden;direction:rtl;text-align:right;">
            <tr>
              <td style="height:4px;background-color:#5A0A0E;font-size:0;line-height:0;">&nbsp;</td>
            </tr>
            <tr>
              <td style="padding:28px 28px 20px 28px;">
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                  <tr>
                    <td style="vertical-align:middle;">
                      <span style="display:inline-block;padding:6px 12px;background-color:#0A0A0A;color:#FFFFFF;font-size:13px;font-weight:800;letter-spacing:0.06em;border-radius:8px;">SAGB | ساجب</span>
                    </td>
                    <td align="left" style="vertical-align:middle;font-size:12px;font-weight:700;color:#5A0A0E;">دعوة اجتماع رسمية</td>
                  </tr>
                </table>

                <h1 style="margin:22px 0 8px 0;font-size:22px;line-height:1.4;font-weight:800;color:#0A0A0A;">
                  ${safeTitle}
                </h1>
                <p style="margin:0;font-size:14px;line-height:1.7;color:#3F3F46;">
                  تمت دعوتك لحضور اجتماع مباشر عبر Discord. إليك تفاصيل الموعد ورابط الانضمام:
                </p>

                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:22px 0;border:1px solid #E4E4E7;border-radius:12px;background-color:#FAFAFA;">
                  <tr>
                    <td style="padding:14px 16px;border-bottom:1px solid #E4E4E7;">
                      <div style="font-size:11px;font-weight:700;color:#71717A;margin-bottom:2px;">التاريخ والوقت (بتوقيت مسقط)</div>
                      <div style="font-size:14px;font-weight:700;color:#0A0A0A;">${safeDateTime}</div>
                    </td>
                  </tr>
                  <tr>
                    <td style="padding:14px 16px;border-bottom:1px solid #E4E4E7;">
                      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                        <tr>
                          <td width="50%" style="vertical-align:top;padding-left:8px;">
                            <div style="font-size:11px;font-weight:700;color:#71717A;margin-bottom:2px;">المدة</div>
                            <div style="font-size:14px;font-weight:700;color:#0A0A0A;">${safeDuration}</div>
                          </td>
                          <td width="50%" style="vertical-align:top;padding-right:8px;">
                            <div style="font-size:11px;font-weight:700;color:#71717A;margin-bottom:2px;">النطاق</div>
                            <div style="font-size:14px;font-weight:700;color:#0A0A0A;">${safeScope}</div>
                          </td>
                        </tr>
                      </table>
                    </td>
                  </tr>
                  <tr>
                    <td style="padding:14px 16px;">
                      <div style="font-size:11px;font-weight:700;color:#71717A;margin-bottom:2px;">المُنظِّم</div>
                      <div style="font-size:14px;font-weight:700;color:#0A0A0A;">${safeOrganizer}</div>
                    </td>
                  </tr>
                </table>

                ${notesBlock}

                <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:26px 0 18px 0;">
                  <tr>
                    <td align="center" bgcolor="#5A0A0E" style="border-radius:10px;background-color:#5A0A0E;">
                      <a href="${safeUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:13px 26px;font-size:15px;font-weight:800;color:#FFFFFF;text-decoration:none;border-radius:10px;">
                        الانضمام إلى الاجتماع عبر Discord
                      </a>
                    </td>
                  </tr>
                </table>

                <p style="margin:0 0 8px 0;font-size:12px;color:#52525B;line-height:1.6;">
                  إذا لم يعمل الزر أعلاه، انسخ الرابط التالي وافتحه في المتصفح:
                </p>
                <p style="margin:0;font-size:12px;color:#5A0A0E;word-break:break-all;direction:ltr;text-align:right;">
                  <a href="${safeUrl}" target="_blank" rel="noopener noreferrer" style="color:#5A0A0E;text-decoration:underline;">${safeUrl}</a>
                </p>
              </td>
            </tr>
            <tr>
              <td style="padding:16px 28px;border-top:1px solid #E4E4E7;background-color:#FAFAFA;font-size:12px;color:#71717A;text-align:center;">
                وكالة ساجب (SAGB) — إشعار تلقائي للأعضاء المعتمدين
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

export function buildMeetingEmailText(payload: MeetingEmailPayload): string {
  const lines = [
    buildMeetingEmailSubject(payload.title),
    '',
    `التاريخ والوقت (بتوقيت مسقط): ${formatMuscatDateTime(payload.scheduledAt)}`,
    `المدة: ${formatDurationArabic(payload.durationMinutes)}`,
    `النطاق: ${scopeLabelArabic(payload.targetScope)}`,
    `المُنظِّم: ${payload.organizerName}`,
  ];
  if (payload.notes?.trim()) {
    lines.push('', `ملاحظات الإدارة: ${payload.notes.trim()}`);
  }
  lines.push(
    '',
    `الانضمام إلى الاجتماع عبر Discord: ${payload.discordUrl.trim()}`,
    '',
    'وكالة ساجب (SAGB) — إشعار تلقائي للأعضاء المعتمدين'
  );
  return lines.join('\n');
}

/**
 * Server-side Resend email dispatcher using BCC chunks of 50 to protect member privacy.
 * Reads RESEND_API_KEY and EMAIL_FROM strictly from server environment variables.
 * Gracefully logs and skips sending if RESEND_API_KEY is unset in dev.
 */
export async function sendMeetingInvitesViaResend(
  recipients: string[],
  payload: MeetingEmailPayload
): Promise<EmailDispatchStats> {
  if (!isValidDiscordMeetingUrl(payload.discordUrl)) {
    throw new Error('Invalid Discord meeting URL.');
  }

  const batches = chunkRecipients(recipients, EMAIL_BATCH_SIZE);
  const recipientCount = batches.reduce((acc, b) => acc + b.length, 0);
  if (recipientCount === 0) {
    return {
      sent: 0,
      failed: 0,
      skipped: true,
      recipientCount: 0,
      skippedReason: 'no_eligible_recipients',
    };
  }

  const apiKey = (process.env.RESEND_API_KEY || '').trim();
  const fromAddress =
    (process.env.EMAIL_FROM || '').trim() || 'SAGB Agency <noreply@sagb.agency>';
  const subject = buildMeetingEmailSubject(payload.title);

  if (!apiKey) {
    console.info('[SAGB Email] RESEND_API_KEY missing; skipping send (dev fallback).', {
      subject,
      targetScope: payload.targetScope,
      scheduledAt: payload.scheduledAt,
      recipientCount,
      batchCount: batches.length,
    });
    return {
      sent: 0,
      failed: 0,
      skipped: true,
      recipientCount,
      skippedReason: 'RESEND_API_KEY_NOT_CONFIGURED',
    };
  }

  const html = buildMeetingEmailHtml(payload);
  const text = buildMeetingEmailText(payload);

  // Extract bare sender address for the envelope "to" field so BCC recipients remain fully private.
  const envelopeToMatch = fromAddress.match(/<([^>]+)>/);
  const envelopeTo = envelopeToMatch?.[1]?.trim() || fromAddress;

  const results = await Promise.allSettled(
    batches.map(async (batch) => {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: fromAddress,
          to: [envelopeTo],
          bcc: batch,
          subject,
          html,
          text,
        }),
      });
      if (!response.ok) {
        const errorText = await response.text().catch(() => 'unknown');
        throw new Error(`Resend HTTP ${response.status}: ${errorText.slice(0, 200)}`);
      }
      return batch.length;
    })
  );

  let sent = 0;
  let failed = 0;
  results.forEach((result, idx) => {
    if (result.status === 'fulfilled') {
      sent += result.value;
    } else {
      failed += batches[idx].length;
      console.error('[SAGB Email] Batch delivery failed:', result.reason);
    }
  });

  return {
    sent,
    failed,
    skipped: false,
    recipientCount,
  };
}
