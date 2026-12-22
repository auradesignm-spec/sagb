import React, { useCallback, useEffect, useState } from 'react';
import {
  CalendarDays,
  CalendarPlus,
  ChevronDown,
  ClipboardList,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import {
  collection,
  getDocs,
  limit,
  orderBy,
  query,
  startAfter,
  where,
  type QueryDocumentSnapshot,
} from 'firebase/firestore';
import { usePortal } from '../context/PortalContext';
import { db } from '../lib/firebase';
import { formatPortalDateTime, pickText, useLang } from '../lib/i18n';
import {
  LEAVE_STATUS_META,
  formatLeaveRange,
  leaveTypeLabel,
  mapLeaveDoc,
  mapLeaveErrorMessage,
} from '../lib/leaves';
import type { LeaveRequest } from '../types/sagb';
import { LeaveRequestModal } from './LeaveRequestModal';

const MEMBER_PAGE_SIZE = 15;

export const MemberLeavesTab: React.FC = () => {
  const { currentUser, sessionMode } = usePortal();
  const lang = useLang();

  const [items, setItems] = useState<LeaveRequest[]>([]);
  const [cursor, setCursor] = useState<QueryDocumentSnapshot | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [usedFallback, setUsedFallback] = useState(false);

  const uid = currentUser?.uid || '';

  const loadLeaves = useCallback(
    async (mode: 'reset' | 'more') => {
      if (!uid) return;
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
        const baseRef = collection(db, 'leave_requests');
        if (mode === 'more' && usedFallback) {
          setHasMore(false);
          return;
        }

        const q =
          mode === 'more' && cursor
            ? query(
                baseRef,
                where('uid', '==', uid),
                orderBy('createdAt', 'desc'),
                startAfter(cursor),
                limit(MEMBER_PAGE_SIZE)
              )
            : query(
                baseRef,
                where('uid', '==', uid),
                orderBy('createdAt', 'desc'),
                limit(MEMBER_PAGE_SIZE)
              );

        const snap = await getDocs(q);
        const rows = snap.docs.map((d) =>
          mapLeaveDoc(d.id, d.data() as Record<string, unknown>)
        );

        setUsedFallback(false);
        setCursor(snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : null);
        setHasMore(snap.docs.length === MEMBER_PAGE_SIZE);
        setItems((prev) => (mode === 'reset' ? rows : [...prev, ...rows]));
      } catch (err) {
        const code =
          typeof err === 'object' && err !== null && 'code' in err
            ? String((err as { code?: unknown }).code || '')
            : '';
        // Fallback without composite index if index is not deployed yet
        if (code === 'failed-precondition' || String(err).includes('requires an index')) {
          try {
            const snap = await getDocs(
              query(collection(db, 'leave_requests'), where('uid', '==', uid), limit(50))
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
    [uid, sessionMode, cursor, usedFallback, lang]
  );

  useEffect(() => {
    void loadLeaves('reset');
    // Only run on mount / uid change to keep Firestore reads minimal
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid, sessionMode]);

  const handleCreated = (created: LeaveRequest) => {
    setItems((prev) => [created, ...prev]);
  };

  return (
    <div className="space-y-5">
      {/* Header strip */}
      <section className="sagb-panel rounded-xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h3 className="text-lg font-extrabold text-white flex items-center gap-2 leading-relaxed py-0.5">
            <CalendarDays className="w-5 h-5 text-[#8A0B0B] shrink-0" />
            <span>{pickText(lang, 'سجل الإجازات والطلبات', 'Leave Requests & History')}</span>
          </h3>
          <p className="text-xs sm:text-sm text-[#A1A1AA]">
            {pickText(
              lang,
              'قدّم طلب إجازة بفترة زمنية محددة وتابع حالة مراجعة الإدارة مباشرة.',
              'Submit date-range leave requests and track admin review status.'
            )}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void loadLeaves('reset')}
            disabled={loading}
            aria-label={pickText(lang, 'تحديث القائمة', 'Refresh list')}
            className="p-2.5 rounded-xl border border-white/[0.12] bg-[#0F0F13] text-zinc-300 hover:text-white hover:border-[#6E0C12]/50 cursor-pointer transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="sagb-btn-red sagb-btn-sheen sagb-cta-glow inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs sm:text-sm font-bold text-white cursor-pointer"
          >
            <CalendarPlus className="w-4 h-4 shrink-0" />
            <span>{pickText(lang, 'طلب إجازة', 'Request Leave')}</span>
          </button>
        </div>
      </section>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-500/35 bg-red-500/10 px-4 py-3 text-xs sm:text-sm font-semibold text-red-400 leading-relaxed"
        >
          {error}
        </div>
      )}

      {/* Requests List */}
      <section className="sagb-panel rounded-xl overflow-hidden">
        {loading ? (
          <div className="py-14 flex items-center justify-center gap-2.5 text-sm text-[#A1A1AA]">
            <Loader2 className="w-4 h-4 animate-spin text-[#8A0B0B]" />
            <span>{pickText(lang, 'جارٍ تحميل سجل الإجازات...', 'Loading leave requests...')}</span>
          </div>
        ) : items.length === 0 ? (
          <div className="py-14 px-6 text-center space-y-2">
            <div className="w-12 h-12 mx-auto rounded-2xl bg-[#5A0A0E]/12 border border-[#6E0C12]/30 flex items-center justify-center">
              <ClipboardList className="w-5 h-5 text-[#8A0B0B]" />
            </div>
            <p className="text-base font-bold text-white">
              {pickText(lang, 'لا توجد طلبات إجازة مسجّلة حتى الآن', 'No leave requests yet')}
            </p>
            <p className="text-xs sm:text-sm text-[#A1A1AA] max-w-md mx-auto">
              {pickText(
                lang,
                'اضغط على زر «طلب إجازة» لإرسال طلب جديد بتاريخ بداية ونهاية محددين.',
                'Click "Request Leave" to submit a new date-range request.'
              )}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-white/[0.07]">
            {items.map((req) => {
              const statusMeta = LEAVE_STATUS_META[req.status];
              return (
                <article key={req.id} className="p-5 sm:p-6 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-full border text-[11px] font-bold ${statusMeta.className}`}
                        >
                          {lang === 'en' ? statusMeta.en : statusMeta.ar}
                        </span>
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full border border-white/[0.12] bg-[#0F0F13] text-[11px] font-semibold text-zinc-300">
                          {leaveTypeLabel(req.type, lang)}
                        </span>
                      </div>
                      <h4 className="text-sm sm:text-base font-extrabold text-white tabular-nums leading-relaxed py-0.5">
                        {formatLeaveRange(req.startDate, req.endDate, req.daysCount, lang)}
                      </h4>
                    </div>
                    <span className="text-xs text-[#A1A1AA] tabular-nums shrink-0">
                      {formatPortalDateTime(req.createdAt, lang)}
                    </span>
                  </div>

                  <p className="text-sm text-zinc-200 leading-relaxed">{req.reason}</p>

                  {req.handoverNote && (
                    <div className="rounded-lg bg-[#0F0F13] border border-white/[0.07] px-3.5 py-2.5 text-xs text-zinc-300 leading-relaxed">
                      <span className="font-bold text-zinc-400">
                        {pickText(lang, 'تسليم المهام: ', 'Handover: ')}
                      </span>
                      {req.handoverNote}
                    </div>
                  )}

                  {(req.status !== 'pending' || req.adminNote) && (
                    <div className="rounded-lg bg-[#5A0A0E]/8 border border-[#6E0C12]/25 px-3.5 py-2.5 text-xs text-zinc-200 leading-relaxed">
                      <span className="font-bold text-[#8A0B0B]">
                        {pickText(lang, 'ملاحظة الإدارة', 'Admin Note')}
                        {req.reviewedByName ? ` (${req.reviewedByName})` : ''}:{' '}
                      </span>
                      {req.adminNote ||
                        (req.status === 'approved'
                          ? pickText(lang, 'تمت الموافقة على الطلب.', 'Approved.')
                          : pickText(lang, 'تم رفض الطلب.', 'Rejected.'))}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}

        {hasMore && !loading && (
          <div className="p-4 border-t border-white/[0.07] flex justify-center">
            <button
              type="button"
              disabled={loadingMore}
              onClick={() => void loadLeaves('more')}
              className="inline-flex items-center gap-2 px-5 py-2 rounded-xl border border-white/[0.12] bg-[#0F0F13] hover:border-[#6E0C12]/50 text-xs font-bold text-zinc-200 cursor-pointer transition-colors disabled:opacity-50"
            >
              {loadingMore ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
              <span>{pickText(lang, 'تحميل المزيد', 'Load more')}</span>
            </button>
          </div>
        )}
      </section>

      <LeaveRequestModal
        open={modalOpen}
        existingLeaves={items}
        onClose={() => setModalOpen(false)}
        onCreated={handleCreated}
      />
    </div>
  );
};
