import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Loader2, Plus, RefreshCw, ShieldAlert, X } from 'lucide-react';
import {
  collection,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { usePortal } from '../context/PortalContext';
import { db } from '../lib/firebase';
import {
  INCIDENT_CATEGORY_LABELS,
  INCIDENT_SEVERITY_META,
  INCIDENT_STATUS_META,
  adminIncidentSchema,
  formatMuscatDateTime,
  mapGovernanceErrorMessage,
} from '../lib/governance';
import { pickText, useLang } from '../lib/i18n';
import { canEditModule, canViewModule, isTopManagement } from '../lib/permissions';
import { generateSafeId } from '../lib/rbac';
import { sendPrivateEventMessage } from '../lib/eventDispatch';
import {
  TRANSACTIONAL_EMAIL_SENT_TOAST_AR,
  dispatchTransactionalEmailNotification,
  notifyTelegramEvent,
} from '../lib/transactionalEmail';
import type {
  AdminIncident,
  IncidentCategory,
  IncidentSeverity,
  IncidentStatus,
} from '../types/sagb';
import { AccessLockedView } from './AccessLockedView';

const mapIncidentDoc = (id: string, data: Record<string, unknown>): AdminIncident => ({
  id,
  targetUserId: String(data.targetUserId || ''),
  targetUserName: String(data.targetUserName || 'عضو'),
  category: (data.category as IncidentCategory) || 'other',
  severity: (data.severity as IncidentSeverity) || 'medium',
  description: String(data.description || ''),
  actionTaken: String(data.actionTaken || ''),
  visibleTo: Array.isArray(data.visibleTo) ? data.visibleTo.map(String) : ['executives_only'],
  status: (data.status as IncidentStatus) || 'open',
  createdBy: String(data.createdBy || ''),
  createdByName: String(data.createdByName || ''),
  createdAt:
    typeof (data.createdAt as { toDate?: () => Date })?.toDate === 'function'
      ? (data.createdAt as { toDate: () => Date }).toDate().toISOString()
      : new Date().toISOString(),
  updatedAt: new Date().toISOString(),
});

export const AdminIncidentsView: React.FC = () => {
  const { currentUser, members, sessionMode, showToast, resolveMemberEmail } = usePortal();
  const lang = useLang();
  const isEn = lang === 'en';

  const isTop = isTopManagement(currentUser);
  const canView = isTop || canViewModule(currentUser, 'adminAlerts');
  const canEdit = isTop || canEditModule(currentUser, 'adminAlerts');

  const [incidents, setIncidents] = useState<AdminIncident[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [modalOpen, setModalOpen] = useState(false);

  const [targetUserId, setTargetUserId] = useState('');
  const [category, setCategory] = useState<IncidentCategory>('behavior');
  const [severity, setSeverity] = useState<IncidentSeverity>('medium');
  const [description, setDescription] = useState('');
  const [actionTaken, setActionTaken] = useState('');
  const [visibleToMode, setVisibleToMode] = useState<'executives_only' | 'all_admins' | 'specific'>('executives_only');
  const [visibleToUids, setVisibleToUids] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const loadIncidents = useCallback(async () => {
    if (!currentUser || !canView || sessionMode !== 'firebase') return;
    setLoading(true);
    setError('');
    try {
      const q = isTop
        ? query(collection(db, 'admin_incidents'), orderBy('createdAt', 'desc'), limit(25))
        : query(
            collection(db, 'admin_incidents'),
            where('visibleTo', 'array-contains', currentUser.uid),
            limit(25)
          );
      const snap = await getDocs(q);
      const rows = snap.docs
        .map((d) => mapIncidentDoc(d.id, d.data() as Record<string, unknown>))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      setIncidents(rows);
    } catch (err) {
      setError(mapGovernanceErrorMessage(err, lang));
    } finally {
      setLoading(false);
    }
  }, [currentUser, canView, isTop, sessionMode, lang]);

  useEffect(() => {
    void loadIncidents();
  }, [loadIncidents]);

  if (!canView) {
    return (
      <AccessLockedView sectionName={pickText(lang, 'التنبيهات والمخالفات الإدارية', 'Management Incidents')} />
    );
  }

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || !canEdit || saving) return;
    setFormError('');

    const parsed = adminIncidentSchema.safeParse({
      targetUserId,
      category,
      severity,
      description,
      actionTaken,
      visibleToMode,
      visibleToUids,
      status: 'open',
    });
    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message || 'تحقق من الحقول المطلوبة.');
      return;
    }

    const visibleTo =
      parsed.data.visibleToMode === 'specific'
        ? Array.from(new Set([...parsed.data.visibleToUids, currentUser.uid]))
        : [parsed.data.visibleToMode];

    const targetMember = members.find((m) => m.uid === parsed.data.targetUserId);
    const id = generateSafeId('inc');
    setSaving(true);
    try {
      if (sessionMode === 'firebase') {
        await setDoc(doc(db, 'admin_incidents', id), {
          id,
          targetUserId: parsed.data.targetUserId,
          targetUserName: targetMember?.displayName || 'عضو',
          category: parsed.data.category,
          severity: parsed.data.severity,
          description: parsed.data.description,
          actionTaken: parsed.data.actionTaken,
          visibleTo,
          status: 'open',
          createdBy: currentUser.uid,
          createdByName: (currentUser.displayName || 'أدمن').slice(0, 80),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        if (parsed.data.severity === 'high') {
          const execUids = members
            .filter((m) => isTopManagement(m) && m.uid !== currentUser.uid)
            .map((m) => m.uid)
            .slice(0, 5);
          await Promise.allSettled(
            execUids.map((recipientId) => {
              const notifId = generateSafeId('notif');
              return setDoc(doc(db, 'notifications', notifId), {
                id: notifId,
                recipientId,
                type: 'ON_ADMIN_INCIDENT',
                title: 'تنبيه إداري عالي الخطورة',
                message: `${targetMember?.displayName || 'عضو'} — ${INCIDENT_CATEGORY_LABELS[parsed.data.category].ar}`,
                read: false,
                link: 'admin-incidents',
                createdAt: serverTimestamp(),
              });
            })
          );
        }
      }

      setIncidents((prev) => [
        {
          id,
          targetUserId: parsed.data.targetUserId,
          targetUserName: targetMember?.displayName || 'عضو',
          category: parsed.data.category,
          severity: parsed.data.severity,
          description: parsed.data.description,
          actionTaken: parsed.data.actionTaken,
          visibleTo,
          status: 'open',
          createdBy: currentUser.uid,
          createdByName: currentUser.displayName,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
        ...prev,
      ]);
      setModalOpen(false);
      setDescription('');
      setActionTaken('');
      showToast(pickText(lang, 'تم تسجيل التنبيه الإداري بنجاح.', 'Incident alert created.'), 'success');

      {
        const severityLabel =
          INCIDENT_SEVERITY_META[parsed.data.severity]?.ar || parsed.data.severity;
        const categoryLabel = INCIDENT_CATEGORY_LABELS[parsed.data.category].ar;
        void notifyTelegramEvent({
          eventType: 'warning_issued',
          entityId: id,
          title: `${categoryLabel} — ${targetMember?.displayName || 'عضو'}`,
          messageText: [
            `👤 العضو: ${targetMember?.displayName || 'عضو'}`,
            `⚡ مستوى الخطورة: ${severityLabel}`,
            `📌 الحالة: مفتوح`,
            parsed.data.actionTaken?.trim()
              ? `🛠️ الإجراء المتخذ: ${parsed.data.actionTaken.trim().slice(0, 240)}`
              : '',
          ]
            .filter(Boolean)
            .join('\n'),
        });
      }

      // Fire-and-forget private DM + transactional email notification (strictly private, never public)
      void (async () => {
        const severityLabel =
          INCIDENT_SEVERITY_META[parsed.data.severity]?.ar || parsed.data.severity;
        const categoryLabel = INCIDENT_CATEGORY_LABELS[parsed.data.category].ar;
        const dmLines = [
          `⚠️ تنبيه إداري رسمي — ${categoryLabel}`,
          `مستوى الخطورة: ${severityLabel}`,
          parsed.data.description ? `التفاصيل: ${parsed.data.description}` : '',
          parsed.data.actionTaken ? `الإجراء المتخذ: ${parsed.data.actionTaken}` : '',
          `صادر عن: ${currentUser.displayName}`,
        ]
          .filter(Boolean)
          .join('\n');
        if (sessionMode === 'firebase') {
          void sendPrivateEventMessage({
            sender: currentUser,
            recipient: {
              uid: parsed.data.targetUserId,
              displayName: targetMember?.displayName || 'عضو ساجب',
              photoURL: targetMember?.photoURL,
            },
            text: dmLines,
          });
        }

        try {
          const email =
            targetMember?.email || (await resolveMemberEmail(parsed.data.targetUserId));
          if (!email) {
            console.warn('[SAGB Email] Incident target member email not found; skipping.', {
              uid: parsed.data.targetUserId,
            });
            return;
          }
          const res = await dispatchTransactionalEmailNotification({
            to: email,
            eventType: 'warning_issued',
            memberName: targetMember?.displayName || 'عضو ساجب',
            details: {
              title: categoryLabel,
              severity: severityLabel,
              reason: parsed.data.description,
              actionTaken: parsed.data.actionTaken,
              adminName: currentUser.displayName,
              date: new Date().toISOString(),
            },
          });
          if (res.ok && !res.skipped) {
            showToast(TRANSACTIONAL_EMAIL_SENT_TOAST_AR, 'success');
          }
        } catch (emailErr) {
          console.error('[SAGB Email] Failed to send warning email:', emailErr);
        }
      })();
    } catch (err) {
      setFormError(mapGovernanceErrorMessage(err, lang));
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (inc: AdminIncident, nextStatus: IncidentStatus) => {
    if (!canEdit) return;
    try {
      if (sessionMode === 'firebase') {
        await updateDoc(doc(db, 'admin_incidents', inc.id), {
          status: nextStatus,
          updatedAt: serverTimestamp(),
        });
      }
      setIncidents((prev) =>
        prev.map((i) => (i.id === inc.id ? { ...i, status: nextStatus } : i))
      );
      showToast(pickText(lang, 'تم تحديث حالة التنبيه.', 'Incident status updated.'), 'success');
      {
        const categoryLabel = INCIDENT_CATEGORY_LABELS[inc.category].ar;
        const statusLabel = INCIDENT_STATUS_META[nextStatus]?.ar || nextStatus;
        void notifyTelegramEvent({
          eventType: 'warning_issued',
          entityId: `${inc.id}_${nextStatus}`,
          title: `تحديث حالة تنبيه: ${categoryLabel}`,
          messageText: [
            `👤 العضو: ${inc.targetUserName}`,
            `📌 الحالة الجديدة: ${statusLabel}`,
          ].join('\n'),
        });
      }
    } catch (err) {
      showToast(mapGovernanceErrorMessage(err, lang), 'error');
    }
  };

  const toggleAudienceUid = (uid: string) => {
    setVisibleToUids((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  };

  return (
    <div dir={isEn ? 'ltr' : 'rtl'} className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-[#5A0A0E] text-white flex items-center justify-center shrink-0 sagb-dept-icon-box">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl font-extrabold text-white">
              {pickText(lang, 'التنبيهات والمخالفات الإدارية', 'Management Incident Alerts')}
            </h1>
            <p className="text-xs text-zinc-400">
              {pickText(
                lang,
                'بوابة إدارية خاصة مع تحكم صارم في نطاق الرؤية — لا يراها الأعضاء العاديون أبداً.',
                'Management-only portal with strict audience scoping.'
              )}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadIncidents()}
            disabled={loading}
            className="h-10 px-3.5 rounded-lg border border-white/[0.12] text-sm font-semibold text-zinc-300 hover:text-white inline-flex items-center gap-2"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            {pickText(lang, 'تحديث', 'Refresh')}
          </button>
          {canEdit && (
            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className="h-10 px-4 rounded-lg bg-[#5A0A0E] hover:bg-[#6E0C12] text-white text-sm font-bold inline-flex items-center gap-2"
            >
              <Plus className="w-4 h-4" />
              {pickText(lang, 'تسجيل تنبيه', 'Log Incident')}
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-red-500/12 border border-red-500/35 text-sm text-red-200 flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="space-y-3">
        {loading ? (
          <div className="p-10 text-center text-zinc-400 flex items-center justify-center gap-2">
            <Loader2 className="w-5 h-5 animate-spin" />
            {pickText(lang, 'جارٍ التحميل...', 'Loading...')}
          </div>
        ) : incidents.length === 0 ? (
          <div className="p-10 text-center rounded-2xl bg-[#111115] border border-white/[0.08] text-zinc-400">
            {pickText(lang, 'لا توجد تنبيهات إدارية ضمن نطاق صلاحيتك.', 'No incidents within your visibility scope.')}
          </div>
        ) : (
          incidents.map((inc) => (
            <article key={inc.id} className="p-5 rounded-2xl bg-[#111115] border border-white/[0.08] space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-base font-extrabold text-white">{inc.targetUserName}</span>
                    <span className={`px-2 py-0.5 rounded text-xs font-bold border ${INCIDENT_SEVERITY_META[inc.severity].className}`}>
                      {INCIDENT_SEVERITY_META[inc.severity][lang]}
                    </span>
                    <span className="px-2 py-0.5 rounded text-xs font-semibold border border-white/[0.10] text-zinc-300">
                      {INCIDENT_CATEGORY_LABELS[inc.category][lang]}
                    </span>
                  </div>
                  <div className="text-xs text-zinc-500 mt-1">
                    {pickText(lang, 'سجّله:', 'Logged by:')} {inc.createdByName} · {formatMuscatDateTime(inc.createdAt, lang)}
                  </div>
                </div>

                {canEdit ? (
                  <select
                    value={inc.status}
                    onChange={(e) => void handleStatusChange(inc, e.target.value as IncidentStatus)}
                    className={`h-9 px-2.5 rounded-lg text-xs font-bold border bg-[#0A0A0D] ${INCIDENT_STATUS_META[inc.status].className}`}
                  >
                    <option value="open">{INCIDENT_STATUS_META.open[lang]}</option>
                    <option value="reviewed">{INCIDENT_STATUS_META.reviewed[lang]}</option>
                    <option value="resolved">{INCIDENT_STATUS_META.resolved[lang]}</option>
                  </select>
                ) : (
                  <span className={`px-2.5 py-1 rounded text-xs font-bold border ${INCIDENT_STATUS_META[inc.status].className}`}>
                    {INCIDENT_STATUS_META[inc.status][lang]}
                  </span>
                )}
              </div>

              <p className="text-sm text-zinc-200 whitespace-pre-line">{inc.description}</p>
              {inc.actionTaken && (
                <div className="text-xs text-zinc-400 border-t border-white/[0.06] pt-2">
                  <strong className="text-zinc-200">{pickText(lang, 'الإجراء المتخذ:', 'Action taken:')}</strong> {inc.actionTaken}
                </div>
              )}
            </article>
          ))
        )}
      </div>

      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-xs"
          onClick={() => !saving && setModalOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl bg-[#111115] border border-white/[0.10] shadow-2xl"
          >
            <div className="px-5 py-4 border-b border-white/[0.08] flex items-center justify-between">
              <h2 className="text-base font-extrabold text-white">
                {pickText(lang, 'تسجيل تنبيه إداري جديد', 'Log Management Incident')}
              </h2>
              <button type="button" onClick={() => setModalOpen(false)} className="text-zinc-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="p-5 space-y-4">
              <select
                required
                value={targetUserId}
                onChange={(e) => setTargetUserId(e.target.value)}
                className="w-full h-11 px-3 rounded-lg bg-[#0A0A0D] border border-white/[0.12] text-sm text-white"
              >
                <option value="">{pickText(lang, 'اختر العضو المعني...', 'Select target member...')}</option>
                {members.map((m) => (
                  <option key={m.uid} value={m.uid}>
                    {m.displayName}
                  </option>
                ))}
              </select>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as IncidentCategory)}
                  className="h-11 px-3 rounded-lg bg-[#0A0A0D] border border-white/[0.12] text-sm text-white"
                >
                  {(Object.keys(INCIDENT_CATEGORY_LABELS) as IncidentCategory[]).map((cat) => (
                    <option key={cat} value={cat}>
                      {INCIDENT_CATEGORY_LABELS[cat][lang]}
                    </option>
                  ))}
                </select>
                <select
                  value={severity}
                  onChange={(e) => setSeverity(e.target.value as IncidentSeverity)}
                  className="h-11 px-3 rounded-lg bg-[#0A0A0D] border border-white/[0.12] text-sm text-white"
                >
                  <option value="low">{INCIDENT_SEVERITY_META.low[lang]}</option>
                  <option value="medium">{INCIDENT_SEVERITY_META.medium[lang]}</option>
                  <option value="high">{INCIDENT_SEVERITY_META.high[lang]}</option>
                </select>
              </div>

              <textarea
                required
                rows={4}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={pickText(lang, 'وصف التنبيه أو الواقعة...', 'Incident description...')}
                className="w-full p-3 rounded-lg bg-[#0A0A0D] border border-white/[0.12] text-sm text-white"
              />

              <input
                type="text"
                value={actionTaken}
                onChange={(e) => setActionTaken(e.target.value)}
                placeholder={pickText(lang, 'الإجراء المتخذ (اختياري)', 'Action taken (optional)')}
                className="w-full h-11 px-3 rounded-lg bg-[#0A0A0D] border border-white/[0.12] text-sm text-white"
              />

              <div className="space-y-2">
                <label className="text-xs font-bold text-zinc-300">
                  {pickText(lang, 'نطاق الرؤية (من يحق له القراءة)', 'Visibility Scope')}
                </label>
                <select
                  value={visibleToMode}
                  onChange={(e) =>
                    setVisibleToMode(e.target.value as 'executives_only' | 'all_admins' | 'specific')
                  }
                  className="w-full h-11 px-3 rounded-lg bg-[#0A0A0D] border border-white/[0.12] text-sm text-white"
                >
                  <option value="executives_only">{pickText(lang, 'الإدارة العليا فقط', 'Executives only')}</option>
                  <option value="all_admins">{pickText(lang, 'جميع الأدمن', 'All admins')}</option>
                  <option value="specific">{pickText(lang, 'مستخدمون محددون', 'Specific users')}</option>
                </select>

                {visibleToMode === 'specific' && (
                  <div className="max-h-36 overflow-y-auto p-2.5 rounded-lg bg-[#0A0A0D] border border-white/[0.10] space-y-1.5">
                    {members.map((m) => (
                      <label key={m.uid} className="flex items-center gap-2 text-xs text-zinc-200 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={visibleToUids.includes(m.uid)}
                          onChange={() => toggleAudienceUid(m.uid)}
                          className="accent-[#6E0C12]"
                        />
                        <span>{m.displayName}</span>
                      </label>
                    ))}
                  </div>
                )}
              </div>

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
                  {pickText(lang, 'حفظ التنبيه', 'Save Alert')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
