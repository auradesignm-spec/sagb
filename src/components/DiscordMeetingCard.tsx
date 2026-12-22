import React, { useMemo, useRef, useState } from 'react';
import { CalendarClock, CheckCircle2, Loader2, Mail, Send, Video } from 'lucide-react';
import { auth } from '../lib/firebase';
import { pickText, useLang } from '../lib/i18n';
import { generateSafeId } from '../lib/rbac';

interface MeetingResponse {
  meeting: {
    id: string;
    title: string;
    scheduledAt: string;
    durationMinutes: number;
    targetScope: 'all' | 'management' | 'planning' | 'ideas';
    discordUrl: string;
  };
  emailStats: {
    sent: number;
    failed: number;
    skipped: boolean;
    recipientCount: number;
    skippedReason?: string;
  };
  discordPosted: boolean;
  saved: boolean;
}

export const DiscordMeetingCard: React.FC = () => {
  const lang = useLang();
  const isEn = lang === 'en';
  const defaultLocalDateTime = useMemo(() => {
    const dt = new Date(Date.now() + 2 * 60 * 60 * 1000);
    dt.setMinutes(0, 0, 0);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}T${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
  }, []);

  const [title, setTitle] = useState('');
  const [scheduledAt, setScheduledAt] = useState(defaultLocalDateTime);
  const [durationMinutes, setDurationMinutes] = useState('45');
  const [targetScope, setTargetScope] = useState<'all' | 'management' | 'planning' | 'ideas'>('all');
  const [discordUrl, setDiscordUrl] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<MeetingResponse | null>(null);
  const inFlightRef = useRef(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (inFlightRef.current || submitting) return;
    setError('');
    setResult(null);

    const cleanTitle = title.trim();
    const cleanUrl = discordUrl.trim();
    if (cleanTitle.length < 3) {
      setError(pickText(lang, 'عنوان الاجتماع يجب أن يكون 3 أحرف على الأقل.', 'Meeting title must be at least 3 characters.'));
      return;
    }
    const parsedDate = new Date(scheduledAt);
    if (Number.isNaN(parsedDate.getTime())) {
      setError(pickText(lang, 'يرجى تحديد تاريخ ووقت صالحين.', 'Please choose a valid date and time.'));
      return;
    }

    const idToken = await auth.currentUser?.getIdToken().catch(() => '');
    if (!idToken) {
      setError(pickText(lang, 'تعذّر التحقق من جلسة الأدمن الحالية.', 'Could not verify current admin session.'));
      return;
    }

    inFlightRef.current = true;
    setSubmitting(true);
    try {
      const idempotencyKey = generateSafeId('mtgreq');
      const res = await fetch('/api/discord/meetings', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
          'Idempotency-Key': idempotencyKey,
        },
        body: JSON.stringify({
          title: cleanTitle,
          scheduledAt: parsedDate.toISOString(),
          durationMinutes: Number(durationMinutes) || 45,
          targetScope,
          discordUrl: cleanUrl,
          notes: notes.trim(),
        }),
      });
      const json = (await res.json().catch(() => ({}))) as Partial<MeetingResponse> & {
        error?: string;
      };
      if (!res.ok || !json.meeting || !json.emailStats) {
        setError(
          json.error ||
            pickText(lang, 'تعذّر إنشاء الاجتماع وإرسال الدعوات.', 'Could not create meeting or send invites.')
        );
        return;
      }
      setResult(json as MeetingResponse);
      setTitle('');
      setNotes('');
    } catch {
      setError(pickText(lang, 'حدث خطأ في الاتصال بالخادم.', 'Network error while reaching the server.'));
    } finally {
      inFlightRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <div dir={isEn ? 'ltr' : 'rtl'} className="sagb-panel rounded-xl p-5 sm:p-6 space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <h3 className="text-base font-bold text-[var(--text)] flex items-center gap-2">
            <Video className="w-4 h-4 text-[#5A0A0E] shrink-0" aria-hidden="true" />
            <span>{pickText(lang, 'جدولة اجتماع Discord وإرسال الدعوات بالبريد', 'Schedule Discord Meeting & Email Invites')}</span>
          </h3>
          <p className="text-xs text-[#A1A1AA] leading-relaxed">
            {pickText(
              lang,
              'يرسل دعوة عربية رسمية عبر البريد (BCC لحماية الخصوصية) وينشر الرابط في قناة Discord الخاصة.',
              'Dispatches a branded Arabic RTL invite via BCC and posts the link to the private Discord channel.'
            )}
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={pickText(lang, 'عنوان الاجتماع (مثال: مراجعة الحملة)', 'Meeting title (e.g. Campaign review)')}
            className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border)] bg-transparent text-sm text-[var(--text)] focus:border-[#5A0A0E] focus:outline-none"
          />
          <select
            value={targetScope}
            onChange={(e) => setTargetScope(e.target.value as 'all' | 'management' | 'planning' | 'ideas')}
            className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-sm text-[var(--text)] focus:border-[#5A0A0E] focus:outline-none"
          >
            <option value="all">{pickText(lang, 'جميع الأعضاء المعتمدين', 'All approved members')}</option>
            <option value="management">{pickText(lang, 'قسم الإدارة', 'Management department')}</option>
            <option value="planning">{pickText(lang, 'قسم التخطيط', 'Planning department')}</option>
            <option value="ideas">{pickText(lang, 'قسم الأفكار', 'Ideas department')}</option>
          </select>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="block space-y-1">
            <span className="text-xs font-semibold text-[#A1A1AA] flex items-center gap-1.5">
              <CalendarClock className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{pickText(lang, 'التاريخ والوقت', 'Date & Time')}</span>
            </span>
            <input
              type="datetime-local"
              value={scheduledAt}
              onChange={(e) => setScheduledAt(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border)] bg-transparent text-sm text-[var(--text)] focus:border-[#5A0A0E] focus:outline-none"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-semibold text-[#A1A1AA]">
              {pickText(lang, 'المدة (بالدقائق)', 'Duration (minutes)')}
            </span>
            <select
              value={durationMinutes}
              onChange={(e) => setDurationMinutes(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-sm text-[var(--text)] focus:border-[#5A0A0E] focus:outline-none"
            >
              <option value="15">15</option>
              <option value="30">30</option>
              <option value="45">45</option>
              <option value="60">60</option>
              <option value="90">90</option>
              <option value="120">120</option>
            </select>
          </label>
        </div>

        <input
          type="url"
          dir="ltr"
          value={discordUrl}
          onChange={(e) => setDiscordUrl(e.target.value)}
          placeholder="https://discord.gg/..."
          className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border)] bg-transparent text-sm text-[var(--text)] focus:border-[#5A0A0E] focus:outline-none"
        />

        <textarea
          rows={2}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder={pickText(lang, 'ملاحظات اختيارية للأعضاء...', 'Optional notes for attendees...')}
          className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border)] bg-transparent text-sm text-[var(--text)] focus:border-[#5A0A0E] focus:outline-none resize-none"
        />

        {error && (
          <div role="alert" className="px-3.5 py-2.5 rounded-lg border border-red-500/30 bg-red-500/10 text-xs text-red-400">
            {error}
          </div>
        )}

        {result && (
          <div
            role="status"
            className="px-4 py-3 rounded-xl border border-[var(--border)] bg-[var(--hover-bg)] text-xs text-[var(--text)] space-y-1"
          >
            <div className="font-bold flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-[#5A0A0E] shrink-0" aria-hidden="true" />
              <span>{pickText(lang, 'تم إنشاء دعوة الاجتماع بنجاح', 'Meeting invite created')}</span>
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[#A1A1AA] tabular-nums">
              <span className="inline-flex items-center gap-1">
                <Mail className="w-3.5 h-3.5" aria-hidden="true" />
                {result.emailStats.skipped
                  ? pickText(
                      lang,
                      `تم التخطي (${result.emailStats.recipientCount} مستهدف — أضف RESEND_API_KEY للتفعيل)`,
                      `Skipped (${result.emailStats.recipientCount} targeted — configure RESEND_API_KEY)`
                    )
                  : pickText(
                      lang,
                      `تم الإرسال: ${result.emailStats.sent} | تعذّر: ${result.emailStats.failed}`,
                      `Sent: ${result.emailStats.sent} | Failed: ${result.emailStats.failed}`
                    )}
              </span>
              <span>
                {result.discordPosted
                  ? pickText(lang, 'نُشر في Discord', 'Posted to Discord')
                  : pickText(lang, 'Discord: غير مهيأ بعد', 'Discord webhook not configured')}
              </span>
            </div>
          </div>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="sagb-btn-red sagb-btn-sheen inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-extrabold cursor-pointer disabled:opacity-55"
        >
          {submitting ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <Send className="w-3.5 h-3.5" aria-hidden="true" />
          )}
          <span>
            {submitting
              ? pickText(lang, 'جارٍ الإرسال...', 'Sending invites...')
              : pickText(lang, 'إنشاء الاجتماع وإرسال الدعوات', 'Create Meeting & Send Invites')}
          </span>
        </button>
      </form>
    </div>
  );
};
