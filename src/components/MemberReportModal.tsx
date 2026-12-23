import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { EyeOff, Flag, Loader2, Send, ShieldAlert, X } from 'lucide-react';
import {
  collection,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { usePortal } from '../context/PortalContext';
import { db } from '../lib/firebase';
import {
  MEMBER_REPORT_CATEGORY_LABELS,
  formatMuscatDateTime,
  mapGovernanceErrorMessage,
  memberReportSchema,
} from '../lib/governance';
import { pickText, useLang } from '../lib/i18n';
import { isTopManagement } from '../lib/permissions';
import { generateSafeId } from '../lib/rbac';
import { dispatchTransactionalEmailBroadcast } from '../lib/transactionalEmail';
import type { MemberReport, MemberReportCategory } from '../types/sagb';

interface MemberReportModalProps {
  open: boolean;
  onClose: () => void;
}

export const MemberReportModal: React.FC<MemberReportModalProps> = ({ open, onClose }) => {
  const { currentUser, members, sessionMode, showToast } = usePortal();
  const lang = useLang();
  const isEn = lang === 'en';

  const [subject, setSubject] = useState('');
  const [reportedUserId, setReportedUserId] = useState('');
  const [category, setCategory] = useState<MemberReportCategory>('conduct');
  const [details, setDetails] = useState('');
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [myReports, setMyReports] = useState<MemberReport[]>([]);
  const submittingRef = useRef(false);

  useEffect(() => {
    if (!open || !currentUser || sessionMode !== 'firebase') return;
    let cancelled = false;
    const loadMyConfirmations = async () => {
      try {
        const snap = await getDocs(
          query(
            collection(db, 'member_reports'),
            where('isAnonymous', '==', false),
            where('submitterUid', '==', currentUser.uid),
            orderBy('createdAt', 'desc'),
            limit(10)
          )
        );
        if (!cancelled) {
          setMyReports(
            snap.docs.map((d) => {
              const data = d.data() as Record<string, unknown>;
              return {
                id: d.id,
                subject: String(data.subject || ''),
                reportedUserId: String(data.reportedUserId || ''),
                reportedUserName: String(data.reportedUserName || ''),
                category: (data.category as MemberReportCategory) || 'other',
                details: String(data.details || ''),
                isAnonymous: false,
                submitterUid: currentUser.uid,
                submitterName: currentUser.displayName,
                status: (data.status as MemberReport['status']) || 'new',
                executiveNote: String(data.executiveNote || ''),
                createdAt:
                  typeof (data.createdAt as { toDate?: () => Date })?.toDate === 'function'
                    ? (data.createdAt as { toDate: () => Date }).toDate().toISOString()
                    : new Date().toISOString(),
                updatedAt: new Date().toISOString(),
              };
            })
          );
        }
      } catch {
        // Ignore gracefully if rules/index pending
      }
    };
    void loadMyConfirmations();
    return () => {
      cancelled = true;
    };
  }, [open, currentUser, sessionMode]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || submittingRef.current) return;
    setError('');

    const parsed = memberReportSchema.safeParse({
      subject,
      reportedUserId,
      category,
      details,
      isAnonymous,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message || 'تحقق من الحقول المطلوبة.');
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    const reportId = generateSafeId('mrep');
    const targetMember = members.find((m) => m.uid === parsed.data.reportedUserId);

    try {
      if (sessionMode === 'firebase') {
        await setDoc(doc(db, 'member_reports', reportId), {
          id: reportId,
          subject: parsed.data.subject || 'بلاغ للإدارة العليا',
          reportedUserId: parsed.data.reportedUserId || '',
          reportedUserName: targetMember?.displayName || '',
          category: parsed.data.category,
          details: parsed.data.details,
          isAnonymous: parsed.data.isAnonymous,
          submitterUid: parsed.data.isAnonymous ? '' : currentUser.uid,
          submitterName: parsed.data.isAnonymous ? 'هوية مخفية' : (currentUser.displayName || 'عضو').slice(0, 80),
          status: 'new',
          executiveNote: '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        // High-signal notification strictly to executives/admins (best-effort)
        const execRecipients = members
          .filter((m) => isTopManagement(m) && m.uid !== currentUser.uid)
          .map((m) => m.uid)
          .slice(0, 5);
        await Promise.allSettled(
          execRecipients.map((recipientId) => {
            const notifId = generateSafeId('notif');
            return setDoc(doc(db, 'notifications', notifId), {
              id: notifId,
              recipientId,
              type: 'ON_MEMBER_REPORT',
              title: 'بلاغ جديد للإدارة العليا',
              message: `${MEMBER_REPORT_CATEGORY_LABELS[parsed.data.category].ar}${
                parsed.data.isAnonymous ? ' (هوية مخفية)' : ''
              }`.slice(0, 400),
              read: false,
              link: 'executive',
              createdAt: serverTimestamp(),
            });
          })
        );

        // Fire-and-forget confidential email broadcast to executives/admins (strictly respects anonymity)
        void dispatchTransactionalEmailBroadcast({
          eventType: 'report_submitted',
          scope: 'executives',
          excludeSender: true,
          details: {
            title: MEMBER_REPORT_CATEGORY_LABELS[parsed.data.category].ar,
            status: parsed.data.isAnonymous
              ? 'هوية مخفية'
              : (currentUser.displayName || 'عضو ساجب').slice(0, 80),
            reason: parsed.data.subject || 'بلاغ للإدارة العليا',
            notes: 'يرجى مراجعة تفاصيل البلاغ الكاملة من لوحة الإدارة العليا.',
            date: new Date().toISOString(),
          },
        });
      }

      if (!parsed.data.isAnonymous) {
        setMyReports((prev) => [
          {
            id: reportId,
            subject: parsed.data.subject || 'بلاغ للإدارة العليا',
            reportedUserId: parsed.data.reportedUserId || '',
            reportedUserName: targetMember?.displayName || '',
            category: parsed.data.category,
            details: parsed.data.details,
            isAnonymous: false,
            submitterUid: currentUser.uid,
            submitterName: currentUser.displayName,
            status: 'new',
            executiveNote: '',
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          },
          ...prev,
        ]);
      }

      setSubject('');
      setReportedUserId('');
      setCategory('conduct');
      setDetails('');
      setIsAnonymous(false);
      showToast(
        pickText(
          lang,
          'تم رفع البلاغ بسرية تامة إلى الإدارة العليا.',
          'Report submitted confidentially to top management.'
        ),
        'success'
      );
      onClose();
    } catch (err) {
      setError(mapGovernanceErrorMessage(err, lang));
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-xs"
          onClick={() => !submitting && onClose()}
        >
          <motion.div
            dir={isEn ? 'ltr' : 'rtl'}
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 10 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl bg-[#111115] border border-white/[0.10] shadow-2xl"
          >
            <div className="px-5 py-4 border-b border-white/[0.08] flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-[#5A0A0E] text-white flex items-center justify-center shrink-0">
                  <Flag className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-extrabold text-white">
                    {pickText(lang, 'بلاغ للإدارة العليا', 'Confidential Report to Top Management')}
                  </h2>
                  <p className="text-xs text-zinc-400">
                    {pickText(
                      lang,
                      'يُرسل البلاغ بسرية مباشرة إلى الإدارة العليا فقط.',
                      'Delivered directly and confidentially to executives only.'
                    )}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                disabled={submitting}
                className="p-2 rounded-lg text-zinc-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-5 space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-zinc-300">
                  {pickText(lang, 'عنوان مختصر (اختياري)', 'Subject (Optional)')}
                </label>
                <input
                  type="text"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  maxLength={120}
                  placeholder={pickText(lang, 'مثال: ملاحظة حول بيئة العمل', 'e.g., Workflow concern')}
                  className="w-full h-11 px-3 rounded-lg bg-[#0A0A0D] border border-white/[0.12] text-sm text-white focus:outline-none focus:border-[#6E0C12]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-zinc-300">
                    {pickText(lang, 'التصنيف', 'Category')}
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as MemberReportCategory)}
                    className="w-full h-11 px-3 rounded-lg bg-[#0A0A0D] border border-white/[0.12] text-sm text-white focus:outline-none focus:border-[#6E0C12]"
                  >
                    {(Object.keys(MEMBER_REPORT_CATEGORY_LABELS) as MemberReportCategory[]).map((cat) => (
                      <option key={cat} value={cat}>
                        {MEMBER_REPORT_CATEGORY_LABELS[cat][lang]}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-zinc-300">
                    {pickText(lang, 'شخص معني (اختياري)', 'Reported Member (Optional)')}
                  </label>
                  <select
                    value={reportedUserId}
                    onChange={(e) => setReportedUserId(e.target.value)}
                    className="w-full h-11 px-3 rounded-lg bg-[#0A0A0D] border border-white/[0.12] text-sm text-white focus:outline-none focus:border-[#6E0C12]"
                  >
                    <option value="">{pickText(lang, 'بلاغ عام / غير محدد', 'General / Unspecified')}</option>
                    {members
                      .filter((m) => m.uid !== currentUser?.uid)
                      .map((m) => (
                        <option key={m.uid} value={m.uid}>
                          {m.displayName}
                        </option>
                      ))}
                  </select>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-zinc-300">
                  {pickText(lang, 'تفاصيل البلاغ *', 'Report Details *')}
                </label>
                <textarea
                  value={details}
                  onChange={(e) => setDetails(e.target.value)}
                  rows={4}
                  maxLength={2500}
                  required
                  placeholder={pickText(
                    lang,
                    'اشرح الموضوع بوضوح مع ذكر التواريخ أو السياق إن أمكن...',
                    'Describe the issue clearly with dates or context if available...'
                  )}
                  className="w-full p-3 rounded-lg bg-[#0A0A0D] border border-white/[0.12] text-sm text-white focus:outline-none focus:border-[#6E0C12]"
                />
              </div>

              <label className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[#5A0A0E]/12 border border-[#6E0C12]/35 cursor-pointer">
                <div className="flex items-center gap-2.5">
                  <EyeOff className="w-4 h-4 text-red-300 shrink-0" />
                  <div>
                    <div className="text-sm font-bold text-white">
                      {pickText(lang, 'إرسال بهوية مخفية للإدارة', 'Submit Anonymously')}
                    </div>
                    <div className="text-[11px] text-zinc-400">
                      {pickText(
                        lang,
                        'يُحفظ البلاغ بدون اسمك أو معرّفك نهائياً لضمان خصوصيتك.',
                        'Your name and UID are omitted from the stored report.'
                      )}
                    </div>
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={isAnonymous}
                  onChange={(e) => setIsAnonymous(e.target.checked)}
                  className="w-4 h-4 accent-[#6E0C12]"
                />
              </label>

              {error && (
                <div className="p-3 rounded-lg bg-red-500/15 border border-red-500/40 text-xs font-semibold text-red-200 flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={submitting}
                  className="h-10 px-4 rounded-lg border border-white/[0.12] text-sm font-semibold text-zinc-300 hover:text-white"
                >
                  {pickText(lang, 'إلغاء', 'Cancel')}
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="h-10 px-5 rounded-lg bg-[#5A0A0E] hover:bg-[#6E0C12] text-white text-sm font-bold inline-flex items-center gap-2 disabled:opacity-60"
                >
                  {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                  {pickText(lang, 'رفع البلاغ', 'Submit Report')}
                </button>
              </div>
            </form>

            {myReports.length > 0 && (
              <div className="px-5 pb-5 border-t border-white/[0.08] pt-4 space-y-2.5">
                <h3 className="text-xs font-bold text-zinc-400">
                  {pickText(lang, 'حالة بلاغاتك غير المخفية', 'Your Named Report Confirmations')}
                </h3>
                {myReports.map((rep) => (
                  <div
                    key={rep.id}
                    className="p-3 rounded-lg bg-[#0A0A0D] border border-white/[0.08] flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-white truncate">{rep.subject || 'بلاغ'}</div>
                      <div className="text-zinc-500">{formatMuscatDateTime(rep.createdAt, lang)}</div>
                    </div>
                    <span className="px-2 py-0.5 rounded border border-white/[0.12] font-semibold text-zinc-300 shrink-0">
                      {rep.status === 'resolved'
                        ? pickText(lang, 'تمت المعالجة', 'Resolved')
                        : rep.status === 'reviewing'
                          ? pickText(lang, 'قيد المراجعة', 'Reviewing')
                          : pickText(lang, 'تم الاستلام', 'Received')}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
