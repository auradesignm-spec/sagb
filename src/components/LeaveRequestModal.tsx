import React, { useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { CalendarDays, CalendarPlus, Loader2, Send, X } from 'lucide-react';
import {
  collection,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { usePortal } from '../context/PortalContext';
import { triggerCelebration } from '../lib/celebration';
import { db } from '../lib/firebase';
import { departmentCopy, pickText, useLang } from '../lib/i18n';
import {
  LEAVE_TYPES,
  computeInclusiveDaysCount,
  emitLeavesChanged,
  findOverlappingLeave,
  formatDaysArabic,
  formatLeaveRange,
  leaveRequestSchema,
  leaveTypeLabel,
  mapLeaveDoc,
  mapLeaveErrorMessage,
  todayIsoDate,
} from '../lib/leaves';
import { generateSafeId } from '../lib/rbac';
import { dispatchTransactionalEmailBroadcast, notifyTelegramEvent } from '../lib/transactionalEmail';
import type { LeaveRequest, LeaveType } from '../types/sagb';

interface LeaveRequestModalProps {
  open: boolean;
  existingLeaves: LeaveRequest[];
  onClose: () => void;
  onCreated: (created: LeaveRequest) => void;
}

export const LeaveRequestModal: React.FC<LeaveRequestModalProps> = ({
  open,
  existingLeaves,
  onClose,
  onCreated,
}) => {
  const { currentUser, departments, members, sessionMode, showToast } = usePortal();
  const lang = useLang();
  const isEn = lang === 'en';

  const today = useMemo(() => todayIsoDate(), []);
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState(today);
  const [type, setType] = useState<LeaveType>('annual');
  const [reason, setReason] = useState('');
  const [handoverNote, setHandoverNote] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);

  const daysCount = useMemo(
    () => computeInclusiveDaysCount(startDate, endDate),
    [startDate, endDate]
  );

  const resetForm = () => {
    const nextToday = todayIsoDate();
    setStartDate(nextToday);
    setEndDate(nextToday);
    setType('annual');
    setReason('');
    setHandoverNote('');
    setError('');
  };

  const handleClose = () => {
    if (submittingRef.current) return;
    setError('');
    onClose();
  };

  const handleStartDateChange = (value: string) => {
    setStartDate(value);
    if (value && endDate && endDate < value) {
      setEndDate(value);
    }
    setError('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || submittingRef.current) return;
    setError('');

    const parsed = leaveRequestSchema.safeParse({
      startDate,
      endDate,
      type,
      reason,
      handoverNote,
    });
    if (!parsed.success) {
      setError(
        parsed.error.issues[0]?.message ||
          pickText(lang, 'يرجى التحقق من جميع الحقول المطلوبة.', 'Please verify all required fields.')
      );
      return;
    }

    const computedDays = computeInclusiveDaysCount(parsed.data.startDate, parsed.data.endDate);
    if (!computedDays || computedDays < 1) {
      setError(
        pickText(
          lang,
          'تاريخ النهاية يجب أن يكون في نفس يوم البداية أو بعده.',
          'End date must be on or after the start date.'
        )
      );
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);

    try {
      // Check against locally loaded requests first
      let activeForOverlap = existingLeaves;

      // Authoritative one-shot overlap check in Firestore (bounded, zero lingering listeners)
      if (sessionMode === 'firebase') {
        try {
          const activeSnap = await getDocs(
            query(
              collection(db, 'leave_requests'),
              where('uid', '==', currentUser.uid),
              where('status', 'in', ['pending', 'approved']),
              limit(50)
            )
          );
          activeForOverlap = activeSnap.docs.map((d) =>
            mapLeaveDoc(d.id, d.data() as Record<string, unknown>)
          );
        } catch (overlapErr) {
          // If Firestore rules aren't deployed yet, propagate cleanly on write
          const code =
            typeof overlapErr === 'object' && overlapErr !== null && 'code' in overlapErr
              ? String((overlapErr as { code?: unknown }).code || '')
              : '';
          if (code === 'permission-denied') {
            throw overlapErr;
          }
        }
      }

      const overlap = findOverlappingLeave(
        {
          uid: currentUser.uid,
          startDate: parsed.data.startDate,
          endDate: parsed.data.endDate,
        },
        activeForOverlap
      );
      if (overlap) {
        const statusText =
          overlap.status === 'approved'
            ? pickText(lang, 'مقبولة', 'approved')
            : pickText(lang, 'قيد المراجعة', 'pending');
        setError(
          pickText(
            lang,
            `يوجد تعارض مع طلب إجازة آخر (${statusText}) من ${overlap.startDate} إلى ${overlap.endDate}.`,
            `This overlaps an existing ${statusText} leave from ${overlap.startDate} to ${overlap.endDate}.`
          )
        );
        return;
      }

      const leaveId = generateSafeId('leave');
      const deptNames = departments
        .filter(
          (d) =>
            currentUser.role === 'admin' ||
            currentUser.departmentIds.includes(d.id) ||
            currentUser.headDepartmentIds.includes(d.id)
        )
        .map((d) => departmentCopy(d.slug, 'ar', d.name, d.description).name)
        .slice(0, 10);

      const safePhotoUrl =
        currentUser.photoURL &&
        !currentUser.photoURL.startsWith('data:') &&
        currentUser.photoURL.length <= 500
          ? currentUser.photoURL
          : '';

      const safeMemberName = (currentUser.displayName || 'عضو').trim().slice(0, 80);

      const localRecord: LeaveRequest = {
        id: leaveId,
        uid: currentUser.uid,
        memberName: safeMemberName,
        memberPhotoURL: safePhotoUrl,
        departmentNames: deptNames,
        startDate: parsed.data.startDate,
        endDate: parsed.data.endDate,
        daysCount: computedDays,
        type: parsed.data.type,
        reason: parsed.data.reason,
        handoverNote: parsed.data.handoverNote || '',
        status: 'pending',
        adminNote: '',
        reviewedBy: null,
        reviewedAt: null,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      if (sessionMode === 'firebase') {
        await setDoc(doc(db, 'leave_requests', leaveId), {
          id: leaveId,
          uid: currentUser.uid,
          memberName: safeMemberName,
          memberPhotoURL: safePhotoUrl,
          departmentNames: deptNames,
          startDate: parsed.data.startDate,
          endDate: parsed.data.endDate,
          daysCount: computedDays,
          type: parsed.data.type,
          reason: parsed.data.reason,
          handoverNote: parsed.data.handoverNote || '',
          status: 'pending',
          adminNote: '',
          reviewedBy: null,
          reviewedAt: null,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        // Notify Admins asynchronously (never blocks leave submission)
        const adminRecipients = members
          .filter((m) => m.role === 'admin' && m.uid !== currentUser.uid)
          .map((m) => m.uid)
          .slice(0, 10);

        if (adminRecipients.length > 0) {
          const notifTitle = 'طلب إجازة جديد بانتظار المراجعة';
          const notifMessage = `${safeMemberName} — ${leaveTypeLabel(parsed.data.type, 'ar')} (${formatLeaveRange(
            parsed.data.startDate,
            parsed.data.endDate,
            computedDays,
            'ar'
          )})`.slice(0, 400);

          await Promise.allSettled(
            adminRecipients.map((recipientId) => {
              const notifId = generateSafeId('notif');
              return setDoc(doc(db, 'notifications', notifId), {
                id: notifId,
                recipientId,
                type: 'ON_LEAVE_REQUEST_SUBMITTED',
                title: notifTitle,
                message: notifMessage,
                read: false,
                link: 'admin-leaves',
                createdAt: serverTimestamp(),
              });
            })
          );

          // Fire-and-forget email broadcast to Admins
          void dispatchTransactionalEmailBroadcast({
            eventType: 'leave_submitted',
            scope: 'admins',
            excludeSender: true,
            details: {
              title: safeMemberName,
              status: leaveTypeLabel(parsed.data.type, 'ar'),
              dateRange: formatLeaveRange(parsed.data.startDate, parsed.data.endDate, computedDays, 'ar'),
              notes: parsed.data.reason || undefined,
              date: new Date().toISOString(),
            },
          });
        }
      }

      emitLeavesChanged();
      onCreated(localRecord);
      void notifyTelegramEvent({
        eventType: 'leave_requested',
        entityId: leaveId,
        title: `${safeMemberName} — ${leaveTypeLabel(parsed.data.type, 'ar')}`,
        messageText: [
          `🗓️ المدة: ${formatLeaveRange(parsed.data.startDate, parsed.data.endDate, computedDays, 'ar')}`,
          parsed.data.reason?.trim() ? `📝 السبب: ${parsed.data.reason.trim().slice(0, 220)}` : '',
          `📌 الحالة: بانتظار مراجعة الإدارة`,
        ]
          .filter(Boolean)
          .join('\n'),
      });
      showToast(
        pickText(
          lang,
          'تم إرسال طلب الإجازة بنجاح وهو الآن قيد مراجعة الإدارة.',
          'Leave request submitted and is now pending admin review.'
        ),
        'success'
      );
      triggerCelebration({
        title: pickText(lang, 'تم إرسال طلب الإجازة', 'Leave Request Sent'),
        subtitle: formatLeaveRange(parsed.data.startDate, parsed.data.endDate, computedDays, lang),
        badge: leaveTypeLabel(parsed.data.type, lang),
        tone: 'success',
        kind: 'success',
      });
      resetForm();
      onClose();
    } catch (err) {
      setError(mapLeaveErrorMessage(err, lang));
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <div
          dir={isEn ? 'ltr' : 'rtl'}
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="leave-modal-title"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={handleClose}
            className="fixed inset-0 bg-black/70 backdrop-blur-sm"
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 10 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="relative z-10 w-full max-w-xl max-h-[90vh] overflow-y-auto sagb-panel rounded-2xl border border-white/[0.12] shadow-2xl"
          >
            <div className="h-1.5 w-full bg-gradient-to-l from-[#5A0A0E] via-[#6E0C12] to-transparent" />

            <div className="px-6 py-4 border-b border-white/[0.08] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-[#5A0A0E]/15 border border-[#6E0C12]/35 flex items-center justify-center shrink-0">
                  <CalendarPlus className="w-4 h-4 text-[#6E0C12]" />
                </div>
                <div className="min-w-0">
                  <h2
                    id="leave-modal-title"
                    className="text-base font-extrabold text-white leading-relaxed py-0.5 truncate"
                  >
                    {pickText(lang, 'تقديم طلب إجازة', 'Request Leave')}
                  </h2>
                  <p className="text-xs text-[#A1A1AA]">
                    {pickText(
                      lang,
                      'حدد الفترة الزمنية ونوع الإجازة وسبب الطلب.',
                      'Specify your date range, leave type, and reason.'
                    )}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleClose}
                disabled={submitting}
                aria-label={pickText(lang, 'إغلاق', 'Close')}
                className="p-2 rounded-lg text-zinc-400 hover:text-white hover:bg-white/[0.06] cursor-pointer transition-colors disabled:opacity-50"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-5" noValidate>
              {/* Date Range */}
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="leave-start-date"
                    className="block text-xs font-bold text-zinc-300 mb-1.5"
                  >
                    {pickText(lang, 'من تاريخ', 'Start Date')} <span className="text-[#8A0B0B]">*</span>
                  </label>
                  <input
                    id="leave-start-date"
                    type="date"
                    dir="ltr"
                    value={startDate}
                    onChange={(e) => handleStartDateChange(e.target.value)}
                    required
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#0F0F13] border border-white/[0.12] text-sm font-mono text-white focus:border-[#6E0C12] focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="leave-end-date"
                    className="block text-xs font-bold text-zinc-300 mb-1.5"
                  >
                    {pickText(lang, 'إلى تاريخ', 'End Date')} <span className="text-[#8A0B0B]">*</span>
                  </label>
                  <input
                    id="leave-end-date"
                    type="date"
                    dir="ltr"
                    min={startDate || undefined}
                    value={endDate}
                    onChange={(e) => {
                      setEndDate(e.target.value);
                      setError('');
                    }}
                    required
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#0F0F13] border border-white/[0.12] text-sm font-mono text-white focus:border-[#6E0C12] focus:outline-none"
                  />
                </div>
              </div>

              {/* Inclusive Duration Preview */}
              <div
                className={`rounded-xl border px-4 py-3 flex items-center justify-between gap-3 ${
                  daysCount && daysCount > 0
                    ? 'bg-[#5A0A0E]/10 border-[#6E0C12]/35'
                    : 'bg-red-500/10 border-red-500/35'
                }`}
              >
                <div className="flex items-center gap-2 text-xs font-semibold text-zinc-300">
                  <CalendarDays className="w-4 h-4 text-[#8A0B0B] shrink-0" />
                  <span>{pickText(lang, 'إجمالي المدة المحسوبة:', 'Calculated duration:')}</span>
                </div>
                <span className="text-sm font-extrabold text-white tabular-nums">
                  {daysCount && daysCount > 0
                    ? isEn
                      ? `${daysCount} ${daysCount === 1 ? 'day' : 'days'}`
                      : formatDaysArabic(daysCount)
                    : pickText(lang, 'نطاق غير صالح', 'Invalid range')}
                </span>
              </div>

              {/* Leave Type */}
              <div>
                <span className="block text-xs font-bold text-zinc-300 mb-2">
                  {pickText(lang, 'نوع الإجازة', 'Leave Type')} <span className="text-[#8A0B0B]">*</span>
                </span>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {LEAVE_TYPES.map((t) => {
                    const selected = type === t;
                    return (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setType(t)}
                        className={`px-3 py-2.5 rounded-xl border text-xs font-bold transition-colors cursor-pointer ${
                          selected
                            ? 'sagb-btn-red text-white border-[#6E0C12]'
                            : 'bg-[#0F0F13] border-white/[0.1] text-zinc-300 hover:border-[#6E0C12]/50'
                        }`}
                      >
                        {leaveTypeLabel(t, lang)}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Reason */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label htmlFor="leave-reason" className="text-xs font-bold text-zinc-300">
                    {pickText(lang, 'السبب', 'Reason')} <span className="text-[#8A0B0B]">*</span>
                  </label>
                  <span className="text-[11px] font-mono text-zinc-500 tabular-nums">
                    {reason.length}/600
                  </span>
                </div>
                <textarea
                  id="leave-reason"
                  rows={3}
                  maxLength={600}
                  value={reason}
                  onChange={(e) => {
                    setReason(e.target.value);
                    setError('');
                  }}
                  placeholder={pickText(
                    lang,
                    'اكتب سبباً واضحاً ومختصراً لطلب الإجازة...',
                    'Write a brief, clear reason for your leave request...'
                  )}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#0F0F13] border border-white/[0.12] text-sm text-white placeholder:text-zinc-500 focus:border-[#6E0C12] focus:outline-none resize-none"
                  required
                />
              </div>

              {/* Handover Note (Optional) */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label htmlFor="leave-handover" className="text-xs font-bold text-zinc-300">
                    {pickText(lang, 'ملاحظة تسليم المهام (اختياري)', 'Handover Note (optional)')}
                  </label>
                  <span className="text-[11px] font-mono text-zinc-500 tabular-nums">
                    {handoverNote.length}/600
                  </span>
                </div>
                <textarea
                  id="leave-handover"
                  rows={2}
                  maxLength={600}
                  value={handoverNote}
                  onChange={(e) => setHandoverNote(e.target.value)}
                  placeholder={pickText(
                    lang,
                    'اسم العضو البديل أو المهام العاجلة خلال غيابك...',
                    'Covering teammate or urgent tasks during your absence...'
                  )}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#0F0F13] border border-white/[0.12] text-sm text-white placeholder:text-zinc-500 focus:border-[#6E0C12] focus:outline-none resize-none"
                />
              </div>

              {error && (
                <div
                  role="alert"
                  className="text-xs font-semibold text-red-400 bg-red-500/10 border border-red-500/35 rounded-xl px-4 py-2.5 leading-relaxed"
                >
                  {error}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-white/[0.08]">
                <button
                  type="button"
                  onClick={handleClose}
                  disabled={submitting}
                  className="px-4 py-2.5 rounded-xl border border-white/[0.12] bg-white/[0.04] hover:bg-white/[0.08] text-xs font-bold text-zinc-300 cursor-pointer transition-colors disabled:opacity-50"
                >
                  {pickText(lang, 'إلغاء', 'Cancel')}
                </button>
                <button
                  type="submit"
                  disabled={submitting || !daysCount || daysCount < 1}
                  className="sagb-btn-red sagb-btn-sheen sagb-cta-glow inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-bold text-white cursor-pointer disabled:opacity-60"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>{pickText(lang, 'جارٍ الإرسال...', 'Submitting...')}</span>
                    </>
                  ) : (
                    <>
                      <Send className="w-4 h-4" />
                      <span>{pickText(lang, 'إرسال الطلب', 'Submit Request')}</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
