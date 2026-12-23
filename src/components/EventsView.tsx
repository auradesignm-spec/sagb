import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  CalendarPlus,
  Check,
  Clock,
  List,
  Loader2,
  MapPin,
  Trash2,
  X,
} from 'lucide-react';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  writeBatch,
} from 'firebase/firestore';
import { usePortal } from '../context/PortalContext';
import { db } from '../lib/firebase';
import {
  EVENT_TYPE_META,
  agencyEventSchema,
  formatMuscatDateOnly,
  formatMuscatDateTime,
  mapGovernanceErrorMessage,
} from '../lib/governance';
import { pickText, useLang } from '../lib/i18n';
import { canEditModule, canViewModule } from '../lib/permissions';
import { generateSafeId } from '../lib/rbac';
import { postPublicEventMessage } from '../lib/eventDispatch';
import { dispatchTransactionalEmailBroadcast, notifyTelegramEvent } from '../lib/transactionalEmail';
import type { AgencyEvent, DepartmentSlug, EventRsvpStatus, EventType } from '../types/sagb';
import { AccessLockedView } from './AccessLockedView';

export const EventsView: React.FC = () => {
  const { currentUser, members, sessionMode, showToast } = usePortal();
  const lang = useLang();
  const isEn = lang === 'en';

  const canView = canViewModule(currentUser, 'events');
  const canEdit = canEditModule(currentUser, 'events');

  const [viewMode, setViewMode] = useState<'list' | 'calendar'>('list');
  const [events, setEvents] = useState<AgencyEvent[]>([]);
  const [myRsvps, setMyRsvps] = useState<Record<string, EventRsvpStatus>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [modalOpen, setModalOpen] = useState(false);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [type, setType] = useState<EventType>('meeting');
  const [startsAt, setStartsAt] = useState('');
  const [endsAt, setEndsAt] = useState('');
  const [locationOrLink, setLocationOrLink] = useState('');
  const [targetDept, setTargetDept] = useState<'all' | DepartmentSlug>('all');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const loadEvents = useCallback(async () => {
    if (!currentUser || !canView || sessionMode !== 'firebase') return;
    setLoading(true);
    setError('');
    try {
      const snap = await getDocs(
        query(collection(db, 'events'), orderBy('startsAt', 'asc'), limit(30))
      );
      const rows: AgencyEvent[] = snap.docs.map((d) => {
        const data = d.data() as Record<string, unknown>;
        return {
          id: d.id,
          title: String(data.title || ''),
          description: String(data.description || ''),
          type: (data.type as EventType) || 'other',
          startsAt: String(data.startsAt || ''),
          endsAt: String(data.endsAt || ''),
          locationOrLink: String(data.locationOrLink || ''),
          targetDepartments: Array.isArray(data.targetDepartments)
            ? (data.targetDepartments as Array<DepartmentSlug | 'all'>)
            : ['all'],
          goingCount: typeof data.goingCount === 'number' ? data.goingCount : 0,
          declinedCount: typeof data.declinedCount === 'number' ? data.declinedCount : 0,
          createdBy: String(data.createdBy || ''),
          createdByName: String(data.createdByName || ''),
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
      });
      setEvents(rows);

      // Load current user's RSVP status in parallel without N+1 member scans
      const rsvpMap: Record<string, EventRsvpStatus> = {};
      await Promise.allSettled(
        rows.slice(0, 15).map(async (ev) => {
          const rSnap = await getDoc(doc(db, 'events', ev.id, 'rsvps', currentUser.uid));
          if (rSnap.exists()) {
            const s = rSnap.data()?.status;
            if (s === 'going' || s === 'declined') rsvpMap[ev.id] = s;
          }
        })
      );
      setMyRsvps(rsvpMap);
    } catch (err) {
      setError(mapGovernanceErrorMessage(err, lang));
    } finally {
      setLoading(false);
    }
  }, [currentUser, canView, sessionMode, lang]);

  useEffect(() => {
    void loadEvents();
  }, [loadEvents]);

  const groupedByDate = useMemo(() => {
    const map = new Map<string, AgencyEvent[]>();
    for (const ev of events) {
      const key = formatMuscatDateOnly(ev.startsAt, lang);
      const list = map.get(key) || [];
      list.push(ev);
      map.set(key, list);
    }
    return Array.from(map.entries());
  }, [events, lang]);

  if (!canView) {
    return <AccessLockedView sectionName={pickText(lang, 'الفعاليات والمواعيد', 'Agency Events')} />;
  }

  const handleRsvp = async (ev: AgencyEvent, status: EventRsvpStatus) => {
    if (!currentUser) return;
    const prevStatus = myRsvps[ev.id];
    if (prevStatus === status) return;

    try {
      if (sessionMode === 'firebase') {
        const evRef = doc(db, 'events', ev.id);
        const rsvpRef = doc(db, 'events', ev.id, 'rsvps', currentUser.uid);
        await runTransaction(db, async (tx) => {
          const existing = await tx.get(rsvpRef);
          const oldStatus = existing.exists() ? (existing.data()?.status as EventRsvpStatus | undefined) : undefined;
          tx.set(rsvpRef, {
            uid: currentUser.uid,
            displayName: (currentUser.displayName || 'عضو').slice(0, 80),
            status,
            updatedAt: serverTimestamp(),
          });
          const updates: Record<string, unknown> = { updatedAt: serverTimestamp() };
          if (status === 'going') {
            updates.goingCount = increment(1);
            if (oldStatus === 'declined') updates.declinedCount = increment(-1);
          } else {
            updates.declinedCount = increment(1);
            if (oldStatus === 'going') updates.goingCount = increment(-1);
          }
          tx.update(evRef, updates);
        });
      }

      setMyRsvps((prev) => ({ ...prev, [ev.id]: status }));
      setEvents((prev) =>
        prev.map((item) => {
          if (item.id !== ev.id) return item;
          let going = item.goingCount;
          let declined = item.declinedCount;
          if (status === 'going') {
            going += 1;
            if (prevStatus === 'declined') declined = Math.max(0, declined - 1);
          } else {
            declined += 1;
            if (prevStatus === 'going') going = Math.max(0, going - 1);
          }
          return { ...item, goingCount: going, declinedCount: declined };
        })
      );
      showToast(
        status === 'going'
          ? pickText(lang, 'تم تأكيد حضورك للفعالية.', 'RSVP confirmed: Going.')
          : pickText(lang, 'تم تسجيل اعتذارك عن الحضور.', 'RSVP saved: Declined.'),
        'success'
      );
    } catch (err) {
      showToast(mapGovernanceErrorMessage(err, lang), 'error');
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || !canEdit || saving) return;
    setFormError('');

    const parsed = agencyEventSchema.safeParse({
      title,
      description,
      type,
      startsAt,
      endsAt,
      locationOrLink,
      targetDepartments: [targetDept],
    });
    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message || 'تحقق من بيانات الفعالية.');
      return;
    }

    const id = generateSafeId('evt');
    setSaving(true);
    try {
      const startIso = new Date(parsed.data.startsAt).toISOString();
      const endIso = new Date(parsed.data.endsAt).toISOString();
      if (sessionMode === 'firebase') {
        await setDoc(doc(db, 'events', id), {
          id,
          title: parsed.data.title,
          description: parsed.data.description,
          type: parsed.data.type,
          startsAt: startIso,
          endsAt: endIso,
          locationOrLink: parsed.data.locationOrLink,
          targetDepartments: parsed.data.targetDepartments,
          goingCount: 0,
          declinedCount: 0,
          createdBy: currentUser.uid,
          createdByName: (currentUser.displayName || 'أدمن').slice(0, 80),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      setEvents((prev) =>
        [
          ...prev,
          {
            id,
            title: parsed.data.title,
            description: parsed.data.description,
            type: parsed.data.type,
            startsAt: startIso,
            endsAt: endIso,
            locationOrLink: parsed.data.locationOrLink,
            targetDepartments: parsed.data.targetDepartments,
            goingCount: 0,
            declinedCount: 0,
            createdBy: currentUser.uid,
            createdByName: currentUser.displayName,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          },
        ].sort((a, b) => a.startsAt.localeCompare(b.startsAt))
      );
      setModalOpen(false);
      setTitle('');
      setDescription('');
      setLocationOrLink('');
      showToast(pickText(lang, 'تم إضافة الفعالية بنجاح.', 'Event created successfully.'), 'success');

      // Multi-channel broadcast: Email + Public General Chat + In-App Notification
      if (sessionMode === 'firebase') {
        const eventTypeLabel = EVENT_TYPE_META[parsed.data.type]?.ar || parsed.data.type;
        const whenText = formatMuscatDateTime(startIso, 'ar');
        const targetScope =
          parsed.data.targetDepartments.includes('management') ||
          parsed.data.targetDepartments.includes('planning') ||
          parsed.data.targetDepartments.includes('ideas')
            ? parsed.data.targetDepartments[0]
            : 'all';

        // 1. Public Chat announcement (#general or target department)
        const chatText = [
          `📅 فعالية جديدة: ${parsed.data.title}`,
          `النوع: ${eventTypeLabel} · الموعد: ${whenText}`,
          parsed.data.locationOrLink ? `المكان/الرابط: ${parsed.data.locationOrLink}` : '',
          parsed.data.description ? parsed.data.description.slice(0, 220) : '',
        ]
          .filter(Boolean)
          .join('\n');
        void postPublicEventMessage({
          sender: currentUser,
          channelId:
            targetScope === 'planning' || targetScope === 'ideas' || targetScope === 'management'
              ? targetScope
              : 'general',
          text: chatText,
        });
        void notifyTelegramEvent({
          eventType: 'event_scheduled',
          entityId: id,
          title: parsed.data.title,
          messageText: [
            `🏷️ النوع: ${eventTypeLabel}`,
            `⏰ الموعد: ${whenText}`,
            parsed.data.locationOrLink ? `📍 المكان/الرابط: ${parsed.data.locationOrLink}` : '',
            parsed.data.description ? `📝 التفاصيل: ${parsed.data.description.slice(0, 320)}` : '',
          ]
            .filter(Boolean)
            .join('\n'),
        });

        // 2. Email BCC broadcast
        void dispatchTransactionalEmailBroadcast({
          eventType: 'event_created',
          scope: targetScope,
          excludeSender: true,
          details: {
            title: parsed.data.title,
            status: eventTypeLabel,
            dateRange: whenText,
            locationOrLink: parsed.data.locationOrLink || undefined,
            notes: parsed.data.description || undefined,
            adminName: currentUser.displayName,
            date: startIso,
          },
        });

        // 3. In-App notifications (bounded batch)
        const recipients = members
          .filter(
            (m) =>
              m.uid !== currentUser.uid &&
              m.approvalStatus === 'approved' &&
              (targetScope === 'all' ||
                m.role === 'admin' ||
                m.departmentIds.includes(targetScope))
          )
          .slice(0, 35);
        if (recipients.length > 0) {
          void (async () => {
            try {
              const batch = writeBatch(db);
              for (const m of recipients) {
                const notifId = generateSafeId('notif');
                batch.set(doc(db, 'notifications', notifId), {
                  id: notifId,
                  recipientId: m.uid,
                  type: 'ON_EVENT_CREATED',
                  title: `فعالية جديدة: ${parsed.data.title}`.slice(0, 120),
                  message: `${eventTypeLabel} — ${whenText}`.slice(0, 400),
                  read: false,
                  link: 'events',
                  createdAt: serverTimestamp(),
                });
              }
              await batch.commit();
            } catch {
              // Non-blocking notification failure
            }
          })();
        }
      }
    } catch (err) {
      setFormError(mapGovernanceErrorMessage(err, lang));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!canEdit) return;
    try {
      if (sessionMode === 'firebase') {
        await deleteDoc(doc(db, 'events', id));
      }
      setEvents((prev) => prev.filter((e) => e.id !== id));
      showToast(pickText(lang, 'تم حذف الفعالية.', 'Event deleted.'), 'success');
    } catch (err) {
      showToast(mapGovernanceErrorMessage(err, lang), 'error');
    }
  };

  return (
    <div dir={isEn ? 'ltr' : 'rtl'} className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-[#5A0A0E] text-white flex items-center justify-center shrink-0 sagb-dept-icon-box">
            <Calendar className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl font-extrabold text-white">
              {pickText(lang, 'الفعاليات والمواعيد', 'Events & Schedule')}
            </h1>
            <p className="text-xs text-zinc-400">
              {pickText(
                lang,
                'جميع التوقيتات بتوقيت مسقط (Asia/Muscat).',
                'All times shown in Muscat time (Asia/Muscat).'
              )}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex items-center rounded-lg border border-white/[0.12] overflow-hidden">
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`h-9 px-3 text-xs font-bold inline-flex items-center gap-1.5 ${
                viewMode === 'list' ? 'bg-[#5A0A0E] text-white' : 'text-zinc-400 hover:text-white'
              }`}
            >
              <List className="w-3.5 h-3.5" />
              {pickText(lang, 'قائمة', 'List')}
            </button>
            <button
              type="button"
              onClick={() => setViewMode('calendar')}
              className={`h-9 px-3 text-xs font-bold inline-flex items-center gap-1.5 ${
                viewMode === 'calendar' ? 'bg-[#5A0A0E] text-white' : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Calendar className="w-3.5 h-3.5" />
              {pickText(lang, 'تقويم', 'Calendar')}
            </button>
          </div>
          {canEdit && (
            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className="h-9 px-4 rounded-lg bg-[#5A0A0E] hover:bg-[#6E0C12] text-white text-xs font-bold inline-flex items-center gap-1.5"
            >
              <CalendarPlus className="w-4 h-4" />
              {pickText(lang, 'فعالية جديدة', 'New Event')}
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-red-500/12 border border-red-500/35 text-sm text-red-200">
          {error}
        </div>
      )}

      {loading ? (
        <div className="p-10 text-center text-zinc-400 flex items-center justify-center gap-2">
          <Loader2 className="w-5 h-5 animate-spin" />
          {pickText(lang, 'جارٍ تحميل الفعاليات...', 'Loading events...')}
        </div>
      ) : events.length === 0 ? (
        <div className="p-10 text-center rounded-2xl bg-[#111115] border border-white/[0.08] text-zinc-400">
          {pickText(lang, 'لا توجد فعاليات قادمة حالياً.', 'No upcoming events scheduled.')}
        </div>
      ) : viewMode === 'list' ? (
        <div className="space-y-3">
          {events.map((ev) => {
            const myStatus = myRsvps[ev.id];
            return (
              <article key={ev.id} className="p-5 rounded-2xl bg-[#111115] border border-white/[0.08] space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`px-2 py-0.5 rounded text-xs font-bold border ${EVENT_TYPE_META[ev.type].className}`}>
                        {EVENT_TYPE_META[ev.type][lang]}
                      </span>
                      <h2 className="text-base font-extrabold text-white">{ev.title}</h2>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-xs text-zinc-400">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5" />
                        {formatMuscatDateTime(ev.startsAt, lang)}
                      </span>
                      {ev.locationOrLink && (
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="w-3.5 h-3.5" />
                          {ev.locationOrLink}
                        </span>
                      )}
                    </div>
                  </div>

                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => void handleDelete(ev.id)}
                      className="p-2 rounded-lg text-zinc-500 hover:text-red-400"
                      aria-label={pickText(lang, 'حذف', 'Delete')}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>

                {ev.description && (
                  <p className="text-sm text-zinc-300 whitespace-pre-line">{ev.description}</p>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/[0.06]">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleRsvp(ev, 'going')}
                      className={`h-8 px-3 rounded-lg text-xs font-bold border inline-flex items-center gap-1 ${
                        myStatus === 'going'
                          ? 'bg-emerald-600 border-emerald-500 text-white'
                          : 'border-white/[0.12] text-zinc-300 hover:border-emerald-500/50'
                      }`}
                    >
                      <Check className="w-3.5 h-3.5" />
                      {pickText(lang, 'حاضر', 'Going')} ({ev.goingCount})
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleRsvp(ev, 'declined')}
                      className={`h-8 px-3 rounded-lg text-xs font-bold border inline-flex items-center gap-1 ${
                        myStatus === 'declined'
                          ? 'bg-[#5A0A0E]/15 border-[#6E0C12]/60 text-[var(--text)]'
                          : 'border-white/[0.12] text-zinc-300 hover:border-zinc-500'
                      }`}
                    >
                      <X className="w-3.5 h-3.5" />
                      {pickText(lang, 'معتذر', 'Declined')} ({ev.declinedCount})
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {groupedByDate.map(([dateLabel, dayEvents]) => (
            <div key={dateLabel} className="p-4 rounded-2xl bg-[#111115] border border-white/[0.08] space-y-2.5">
              <div className="text-sm font-extrabold text-[#B52A2A] border-b border-white/[0.08] pb-2">
                {dateLabel}
              </div>
              {dayEvents.map((ev) => (
                <div key={ev.id} className="p-3 rounded-lg bg-[#0A0A0D] border border-white/[0.06] space-y-1">
                  <div className="text-xs font-bold text-white">{ev.title}</div>
                  <div className="text-[11px] text-zinc-400">
                    {EVENT_TYPE_META[ev.type][lang]} · {formatMuscatDateTime(ev.startsAt, lang)}
                  </div>
                </div>
              ))}
            </div>
          ))}
        </div>
      )}

      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-xs"
          onClick={() => !saving && setModalOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl bg-[#111115] border border-white/[0.10] shadow-2xl"
          >
            <div className="px-5 py-4 border-b border-white/[0.08] flex items-center justify-between">
              <h2 className="text-base font-extrabold text-white">
                {pickText(lang, 'إضافة فعالية جديدة', 'Create Event')}
              </h2>
              <button type="button" onClick={() => setModalOpen(false)} className="text-zinc-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="p-5 space-y-4">
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={pickText(lang, 'عنوان الفعالية', 'Event title')}
                className="w-full h-11 px-3 rounded-lg bg-[#0A0A0D] border border-white/[0.12] text-sm text-white"
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <select
                  value={type}
                  onChange={(e) => setType(e.target.value as EventType)}
                  className="h-11 px-3 rounded-lg bg-[#0A0A0D] border border-white/[0.12] text-sm text-white"
                >
                  {(Object.keys(EVENT_TYPE_META) as EventType[]).map((t) => (
                    <option key={t} value={t}>
                      {EVENT_TYPE_META[t][lang]}
                    </option>
                  ))}
                </select>
                <select
                  value={targetDept}
                  onChange={(e) => setTargetDept(e.target.value as 'all' | DepartmentSlug)}
                  className="h-11 px-3 rounded-lg bg-[#0A0A0D] border border-white/[0.12] text-sm text-white"
                >
                  <option value="all">{pickText(lang, 'جميع الأقسام', 'All Departments')}</option>
                  <option value="management">{pickText(lang, 'الإدارة', 'Management')}</option>
                  <option value="planning">{pickText(lang, 'التخطيط', 'Planning')}</option>
                  <option value="ideas">{pickText(lang, 'الأفكار', 'Ideas')}</option>
                </select>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="datetime-local"
                  required
                  value={startsAt}
                  onChange={(e) => setStartsAt(e.target.value)}
                  className="h-11 px-3 rounded-lg bg-[#0A0A0D] border border-white/[0.12] text-sm text-white"
                />
                <input
                  type="datetime-local"
                  required
                  value={endsAt}
                  onChange={(e) => setEndsAt(e.target.value)}
                  className="h-11 px-3 rounded-lg bg-[#0A0A0D] border border-white/[0.12] text-sm text-white"
                />
              </div>
              <input
                type="text"
                value={locationOrLink}
                onChange={(e) => setLocationOrLink(e.target.value)}
                placeholder={pickText(lang, 'الموقع أو رابط الاجتماع (Discord)', 'Location or meeting link')}
                className="w-full h-11 px-3 rounded-lg bg-[#0A0A0D] border border-white/[0.12] text-sm text-white"
              />
              <textarea
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={pickText(lang, 'تفاصيل الفعالية (اختياري)', 'Event description (optional)')}
                className="w-full p-3 rounded-lg bg-[#0A0A0D] border border-white/[0.12] text-sm text-white"
              />
              {formError && <p className="text-xs text-red-300 font-semibold">{formError}</p>}
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="h-10 px-4 rounded-lg border border-white/[0.12] text-sm text-zinc-300"
                >
                  {pickText(lang, 'إلغاء', 'Cancel')}
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="h-10 px-5 rounded-lg bg-[#5A0A0E] hover:bg-[#6E0C12] text-white text-sm font-bold inline-flex items-center gap-2"
                >
                  {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                  {pickText(lang, 'نشر الفعالية', 'Publish Event')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
