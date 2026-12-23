import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  CalendarDays,
  Check,
  ChevronDown,
  ClipboardCheck,
  Loader2,
  RefreshCw,
  X,
} from 'lucide-react';
import {
  collection,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  startAfter,
  where,
  type QueryDocumentSnapshot,
} from 'firebase/firestore';
import { usePortal } from '../context/PortalContext';
import { db } from '../lib/firebase';
import { formatPortalDateTime, pickText, useLang } from '../lib/i18n';
import {
  LEAVE_STATUS_META,
  emitLeavesChanged,
  formatLeaveRange,
  leaveDecisionSchema,
  leaveTypeLabel,
  mapLeaveDoc,
  mapLeaveErrorMessage,
} from '../lib/leaves';
import { canApproveLeaves } from '../lib/permissions';
import { generateSafeId } from '../lib/rbac';
import { sendPrivateEventMessage } from '../lib/eventDispatch';
import {
  TRANSACTIONAL_EMAIL_SENT_TOAST_AR,
  dispatchTransactionalEmailNotification,
  notifyTelegramEvent,
} from '../lib/transactionalEmail';
import type { LeaveRequest, LeaveStatus } from '../types/sagb';
import { AccessLockedView } from './AccessLockedView';
import { Avatar } from './Avatar';

type AdminLeaveFilter = LeaveStatus | 'all';

const ADMIN_PAGE_SIZE = 20;

export const AdminLeavesView: React.FC = () => {
  const { currentUser, sessionMode, showToast, resolveMemberEmail } = usePortal();
  const lang = useLang();
  const isAdmin = canApproveLeaves(currentUser);

  const [filter, setFilter] = useState<AdminLeaveFilter>('pending');
  const [items, setItems] = useState<LeaveRequest[]>([]);
  const [cursor, setCursor] = useState<QueryDocumentSnapshot | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [usedFallback, setUsedFallback] = useState(false);
  const [notesById, setNotesById] = useState<Record<string, string>>({});
  const [decidingId, setDecidingId] = useState<string | null>(null);
  const decidingRef = useRef<Set<string>>(new Set());

  const loadRequests = useCallback(
    async (targetFilter: AdminLeaveFilter, mode: 'reset' | 'more') => {
      if (!isAdmin) return;
      if (sessionMode !== 'firebase') {
        setLoading(false);
        setLoadingMore(false);
        setHasMore(false);
        return;
      }

      if (mode === 'reset') {
        setLoading(true);
        setError('');
      } else {
        setLoadingMore(true);
      }

      try {
        if (mode === 'more' && usedFallback) {
          setHasMore(false);
          return;
        }

        const baseRef = collection(db, 'leave_requests');
        const constraints =
          targetFilter === 'all'
            ? [
                orderBy('createdAt', 'desc'),
                ...(mode === 'more' && cursor ? [startAfter(cursor)] : []),
                limit(ADMIN_PAGE_SIZE),
              ]
            : [
                where('status', '==', targetFilter),
                orderBy('createdAt', 'desc'),
                ...(mode === 'more' && cursor ? [startAfter(cursor)] : []),
                limit(ADMIN_PAGE_SIZE),
              ];

        const snap = await getDocs(query(baseRef, ...constraints));
        const rows = snap.docs.map((d) =>
          mapLeaveDoc(d.id, d.data() as Record<string, unknown>)
        );

        setUsedFallback(false);
        setCursor(snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : null);
        setHasMore(snap.docs.length === ADMIN_PAGE_SIZE);
        setItems((prev) => (mode === 'reset' ? rows : [...prev, ...rows]));
      } catch (err) {
        const code =
          typeof err === 'object' && err !== null && 'code' in err
            ? String((err as { code?: unknown }).code || '')
            : '';
        // Graceful fallback if composite index isn't deployed yet
        if (
          targetFilter !== 'all' &&
          (code === 'failed-precondition' || String(err).includes('requires an index'))
        ) {
          try {
            const snap = await getDocs(
              query(
                collection(db, 'leave_requests'),
                where('status', '==', targetFilter),
                limit(60)
              )
            );
            const rows = snap.docs
              .map((d) => mapLeaveDoc(d.id, d.data() as Record<string, unknown>))
              .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
            setItems(rows);
            setCursor(null);
            setHasMore(false);
            setUsedFallback(true);
            setError('');
            return;
          } catch (fallbackErr) {
            setError(mapLeaveErrorMessage(fallbackErr, lang));
            return;
          }
        }
        setError(mapLeaveErrorMessage(err, lang));
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [isAdmin, sessionMode, cursor, usedFallback, lang]
  );

  useEffect(() => {
    setCursor(null);
    setHasMore(false);
    setUsedFallback(false);
    void loadRequests(filter, 'reset');
    // Fetch only when filter / auth mode changes (no global listener)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filter, isAdmin, sessionMode]);

  const handleDecision = async (req: LeaveRequest, decision: 'approved' | 'rejected') => {
    if (!currentUser || !isAdmin || decidingRef.current.has(req.id)) return;

    const rawNote = notesById[req.id] || '';
    const parsed = leaveDecisionSchema.safeParse({ decision, adminNote: rawNote });
    if (!parsed.success) {
      showToast(
        parsed.error.issues[0]?.message ||
          pickText(lang, 'تحقق من ملاحظة الإدارة.', 'Please check the admin note.'),
        'error'
      );
      return;
    }

    decidingRef.current.add(req.id);
    setDecidingId(req.id);
    setError('');

    const reviewerName = (currentUser.displayName || 'أدمن').trim().slice(0, 80);

    try {
      const leaveRef = doc(db, 'leave_requests', req.id);
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(leaveRef);
        if (!snap.exists()) {
          throw new Error('NOT_FOUND');
        }
        const currentData = snap.data() as Record<string, unknown>;
        if (currentData.status !== 'pending') {
          throw new Error('ALREADY_DECIDED');
        }
        tx.update(leaveRef, {
          status: parsed.data.decision,
          adminNote: parsed.data.adminNote || '',
          reviewedBy: currentUser.uid,
          reviewedByName: reviewerName,
          reviewedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });

      // Notify the member (best-effort after atomic transaction succeeds)
      try {
        const notifId = generateSafeId('notif');
        const decisionTitle =
          decision === 'approved'
            ? 'تمت الموافقة على طلب إجازتك'
            : 'تم رفض طلب إجازتك';
        const rangeText = formatLeaveRange(req.startDate, req.endDate, req.daysCount, 'ar');
        const notePart = parsed.data.adminNote ? ` · ملاحظة الإدارة: ${parsed.data.adminNote}` : '';
        await setDoc(doc(db, 'notifications', notifId), {
          id: notifId,
          recipientId: req.uid,
          type: 'ON_LEAVE_REQUEST_DECIDED',
          title: decisionTitle,
          message: `${leaveTypeLabel(req.type, 'ar')} — ${rangeText}${notePart}`.slice(0, 400),
          read: false,
          link: 'profile',
          createdAt: serverTimestamp(),
        });
      } catch {
        // Notification failure never rolls back the leave decision
      }

      emitLeavesChanged();
      const updatedReq: LeaveRequest = {
        ...req,
        status: decision,
        adminNote: parsed.data.adminNote || '',
        reviewedBy: currentUser.uid,
        reviewedByName: reviewerName,
        reviewedAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      setItems((prev) =>
        filter === 'all'
          ? prev.map((item) => (item.id === req.id ? updatedReq : item))
          : prev.filter((item) => item.id !== req.id)
      );
      setNotesById((prev) => {
        const next = { ...prev };
        delete next[req.id];
        return next;
      });
      showToast(
        decision === 'approved'
          ? pickText(lang, 'تمت الموافقة على طلب الإجازة وإشعار العضو.', 'Leave request approved and member notified.')
          : pickText(lang, 'تم رفض طلب الإجازة وإشعار العضو.', 'Leave request rejected and member notified.'),
        'success'
      );

      // Fire-and-forget private DM + transactional email + Telegram notification
      void (async () => {
        const rangeText = formatLeaveRange(req.startDate, req.endDate, req.daysCount, 'ar');
        const statusAr = decision === 'approved' ? 'تمت الموافقة' : 'مرفوض';
        void notifyTelegramEvent({
          eventType: 'leave_reviewed',
          entityId: `${req.id}_${decision}`,
          title: `${req.memberName} — ${statusAr}`,
          messageText: [
            `🏷️ النوع: ${leaveTypeLabel(req.type, 'ar')}`,
            `🗓️ المدة: ${rangeText}`,
            `📌 القرار: ${statusAr}`,
            parsed.data.adminNote ? `💬 ملاحظة الإدارة: ${parsed.data.adminNote.slice(0, 220)}` : '',
          ]
            .filter(Boolean)
            .join('\n'),
        });
        const dmLines = [
          decision === 'approved'
            ? `✅ تمت الموافقة على طلب إجازتك (${leaveTypeLabel(req.type, 'ar')})`
            : `⚠️ تم رفض طلب إجازتك (${leaveTypeLabel(req.type, 'ar')})`,
          `الفترة: ${rangeText}`,
          parsed.data.adminNote ? `ملاحظة الإدارة: ${parsed.data.adminNote}` : '',
          `القرار بواسطة: ${reviewerName}`,
        ]
          .filter(Boolean)
          .join('\n');
        void sendPrivateEventMessage({
          sender: currentUser,
          recipient: { uid: req.uid, displayName: req.memberName, photoURL: req.memberPhotoURL },
          text: dmLines,
        });

        try {
          const email = await resolveMemberEmail(req.uid);
          if (!email) {
            console.warn('[SAGB Email] Leave member email not found; skipping.', { uid: req.uid });
            return;
          }
          const res = await dispatchTransactionalEmailNotification({
            to: email,
            eventType: 'leave_status',
            memberName: req.memberName,
            details: {
              title: leaveTypeLabel(req.type, 'ar'),
              dateRange: rangeText,
              status: statusAr,
              notes: parsed.data.adminNote || undefined,
              adminName: reviewerName,
              date: new Date().toISOString(),
            },
          });
          if (res.ok && !res.skipped) {
            showToast(TRANSACTIONAL_EMAIL_SENT_TOAST_AR, 'success');
          }
        } catch (emailErr) {
          console.error('[SAGB Email] Failed to send leave decision email:', emailErr);
        }
      })();
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg === 'ALREADY_DECIDED') {
        showToast(
          pickText(
            lang,
            'تم اتخاذ قرار مسبقاً بشأن هذا الطلب.',
            'This request has already been decided.'
          ),
          'info'
        );
        void loadRequests(filter, 'reset');
      } else if (msg === 'NOT_FOUND') {
        showToast(
          pickText(lang, 'الطلب غير موجود.', 'Request not found.'),
          'error'
        );
        setItems((prev) => prev.filter((i) => i.id !== req.id));
      } else {
        setError(mapLeaveErrorMessage(err, lang));
      }
    } finally {
      decidingRef.current.delete(req.id);
      setDecidingId((prev) => (prev === req.id ? null : prev));
    }
  };

  if (!isAdmin) {
    return <AccessLockedView variant="admin" />;
  }

  return (
    <div className="space-y-6">
      {/* Header & Filter Bar */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl sm:text-3xl font-extrabold text-white mb-1 leading-relaxed py-0.5 flex items-center gap-2.5">
            <ClipboardCheck className="w-6 h-6 text-[#8A0B0B] shrink-0" />
            <span>{pickText(lang, 'طلبات الإجازة', 'Leave Requests')}</span>
          </h2>
          <p className="text-sm text-[#A1A1AA]">
            {pickText(
              lang,
              'مراجعة طلبات إجازات الأعضاء واعتمادها أو رفضها مع إشعار فوري للعضو.',
              'Review member leave requests and approve or reject them with instant notifications.'
            )}
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap self-start sm:self-auto">
          <div className="flex items-center gap-1 p-1 rounded-xl bg-[#0F0F13] border border-white/[0.08]">
            {(
              [
                { id: 'pending', label: pickText(lang, 'قيد المراجعة', 'Pending') },
                { id: 'approved', label: pickText(lang, 'المقبولة', 'Approved') },
                { id: 'rejected', label: pickText(lang, 'المرفوضة', 'Rejected') },
                { id: 'all', label: pickText(lang, 'الكل', 'All') },
              ] as const
            ).map((tabItem) => (
              <button
                key={tabItem.id}
                type="button"
                onClick={() => setFilter(tabItem.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  filter === tabItem.id
                    ? 'sagb-btn-red text-white'
                    : 'text-[#A1A1AA] hover:text-white'
                }`}
              >
                {tabItem.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => void loadRequests(filter, 'reset')}
            disabled={loading}
            aria-label={pickText(lang, 'تحديث الطلبات', 'Refresh requests')}
            className="p-2.5 rounded-xl border border-white/[0.1] bg-[#0F0F13] text-zinc-300 hover:text-white hover:border-[#6E0C12]/50 cursor-pointer transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-500/35 bg-red-500/10 px-4 py-3 text-xs sm:text-sm font-semibold text-red-400 leading-relaxed"
        >
          {error}
        </div>
      )}

      {/* List */}
      {loading ? (
        <div className="sagb-panel rounded-xl py-16 flex items-center justify-center gap-2.5 text-sm text-[#A1A1AA]">
          <Loader2 className="w-5 h-5 animate-spin text-[#8A0B0B]" />
          <span>{pickText(lang, 'جارٍ تحميل طلبات الإجازة...', 'Loading leave requests...')}</span>
        </div>
      ) : items.length === 0 ? (
        <div className="sagb-panel rounded-xl p-12 text-center space-y-2">
          <CalendarDays className="w-8 h-8 text-[#8A0B0B] mx-auto opacity-80" />
          <p className="text-base font-bold text-white">
            {filter === 'pending'
              ? pickText(lang, 'لا توجد طلبات إجازة قيد المراجعة حالياً', 'No pending leave requests right now')
              : pickText(lang, 'لا توجد سجلات ضمن هذه الحالة', 'No leave requests in this status')}
          </p>
          <p className="text-sm text-[#A1A1AA]">
            {pickText(
              lang,
              'ستظهر هنا طلبات الأعضاء فور تقديمها من تبويب الإجازات في الملف الشخصي.',
              'Member requests will appear here once submitted from their profile.'
            )}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {items.map((req) => {
            const statusMeta = LEAVE_STATUS_META[req.status];
            const isBusy = decidingId === req.id;

            return (
              <article key={req.id} className="sagb-panel rounded-xl p-5 sm:p-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/[0.08] pb-4">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <Avatar
                      name={req.memberName}
                      src={req.memberPhotoURL}
                      uid={req.uid}
                      size="md"
                    />
                    <div className="min-w-0">
                      <h3 className="text-base font-extrabold text-white leading-relaxed py-0.5 truncate">
                        {req.memberName}
                      </h3>
                      <div className="text-xs text-[#A1A1AA] flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        {req.departmentNames.length > 0 ? (
                          <span>{req.departmentNames.join(' · ')}</span>
                        ) : (
                          <span>{pickText(lang, 'عضو بالوكالة', 'Agency Member')}</span>
                        )}
                        <span>·</span>
                        <span className="tabular-nums">{formatPortalDateTime(req.createdAt, lang)}</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 flex-wrap">
                    <span className="inline-flex items-center px-2.5 py-1 rounded-full border border-white/[0.12] bg-[#0F0F13] text-[11px] font-bold text-zinc-200">
                      {leaveTypeLabel(req.type, lang)}
                    </span>
                    <span
                      className={`inline-flex items-center px-2.5 py-1 rounded-full border text-[11px] font-bold ${statusMeta.className}`}
                    >
                      {lang === 'en' ? statusMeta.en : statusMeta.ar}
                    </span>
                  </div>
                </div>

                {/* Date range highlight */}
                <div className="rounded-xl bg-[#5A0A0E]/10 border border-[#6E0C12]/30 px-4 py-3 flex items-center gap-2.5">
                  <CalendarDays className="w-4 h-4 text-[#8A0B0B] shrink-0" />
                  <span className="text-sm font-extrabold text-white tabular-nums">
                    {formatLeaveRange(req.startDate, req.endDate, req.daysCount, lang)}
                  </span>
                </div>

                {/* Reason & handover */}
                <div className="space-y-2.5">
                  <div>
                    <span className="text-xs font-bold text-zinc-400 block mb-1">
                      {pickText(lang, 'السبب', 'Reason')}
                    </span>
                    <p className="text-sm text-zinc-200 leading-relaxed">{req.reason}</p>
                  </div>
                  {req.handoverNote && (
                    <div className="rounded-lg bg-[#0F0F13] border border-white/[0.07] px-3.5 py-2.5">
                      <span className="text-xs font-bold text-zinc-400 block mb-0.5">
                        {pickText(lang, 'ملاحظة تسليم المهام', 'Handover Note')}
                      </span>
                      <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed">
                        {req.handoverNote}
                      </p>
                    </div>
                  )}
                </div>

                {/* Decision Area */}
                {req.status === 'pending' ? (
                  <div className="pt-2 space-y-3 border-t border-white/[0.07]">
                    <div>
                      <label
                        htmlFor={`admin-note-${req.id}`}
                        className="block text-xs font-bold text-zinc-300 mb-1.5"
                      >
                        {pickText(
                          lang,
                          'ملاحظة الإدارة (اختياري — تصل للعضو في الإشعار)',
                          'Admin note (optional — included in member notification)'
                        )}
                      </label>
                      <textarea
                        id={`admin-note-${req.id}`}
                        rows={2}
                        maxLength={400}
                        value={notesById[req.id] || ''}
                        onChange={(e) =>
                          setNotesById((prev) => ({ ...prev, [req.id]: e.target.value }))
                        }
                        placeholder={pickText(
                          lang,
                          'مثال: تمت الموافقة مع تمنياتنا لك بإجازة سعيدة...',
                          'e.g., Approved, enjoy your time off...'
                        )}
                        className="w-full px-3.5 py-2 rounded-xl bg-[#0F0F13] border border-white/[0.12] text-sm text-white placeholder:text-zinc-500 focus:border-[#6E0C12] focus:outline-none resize-none"
                      />
                    </div>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleDecision(req, 'approved')}
                        className="sagb-btn-red sagb-btn-sheen sagb-cta-glow inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs sm:text-sm font-bold text-white cursor-pointer disabled:opacity-60"
                      >
                        {isBusy ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Check className="w-4 h-4" />
                        )}
                        <span>{pickText(lang, 'موافقة', 'Approve')}</span>
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleDecision(req, 'rejected')}
                        className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-white/[0.12] bg-white/[0.06] hover:bg-red-500/20 text-zinc-200 hover:text-red-300 text-xs sm:text-sm font-bold cursor-pointer transition-colors disabled:opacity-60"
                      >
                        <X className="w-4 h-4" />
                        <span>{pickText(lang, 'رفض', 'Reject')}</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="pt-3 border-t border-white/[0.07] text-xs text-[#A1A1AA] space-y-1">
                    <div>
                      {pickText(lang, 'تم القرار بواسطة:', 'Reviewed by:')}{' '}
                      <span className="font-bold text-zinc-200">
                        {req.reviewedByName || pickText(lang, 'الإدارة', 'Admin')}
                      </span>
                      {req.reviewedAt && (
                        <>
                          {' '}
                          · <span className="tabular-nums">{formatPortalDateTime(req.reviewedAt, lang)}</span>
                        </>
                      )}
                    </div>
                    {req.adminNote && (
                      <p className="text-zinc-300 leading-relaxed">{req.adminNote}</p>
                    )}
                  </div>
                )}
              </article>
            );
          })}

          {hasMore && (
            <div className="flex justify-center pt-2">
              <button
                type="button"
                disabled={loadingMore}
                onClick={() => void loadRequests(filter, 'more')}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl border border-white/[0.12] bg-[#0F0F13] hover:border-[#6E0C12]/50 text-xs font-bold text-zinc-200 cursor-pointer transition-colors disabled:opacity-50"
              >
                {loadingMore ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <ChevronDown className="w-4 h-4" />
                )}
                <span>{pickText(lang, 'تحميل المزيد', 'Load more')}</span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
