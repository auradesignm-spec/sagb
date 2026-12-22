import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Crown,
  EyeOff,
  FileBarChart2,
  Flag,
  Loader2,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import {
  collection,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { usePortal } from '../context/PortalContext';
import { db } from '../lib/firebase';
import {
  INCIDENT_SEVERITY_META,
  MEMBER_REPORT_CATEGORY_LABELS,
  formatMuscatDateTime,
  mapGovernanceErrorMessage,
} from '../lib/governance';
import { pickText, useLang } from '../lib/i18n';
import { canAccessExecutive } from '../lib/permissions';
import type { AdminIncident, AdminReport, MemberReport, MemberReportStatus } from '../types/sagb';
import { AccessLockedView } from './AccessLockedView';
import { ExecutiveAnalyticsTab } from './ExecutiveAnalyticsTab';
import { ExecutiveGamificationTab } from './ExecutiveGamificationTab';

type ExecTab = 'alerts' | 'reports' | 'audit' | 'permissions' | 'gamification' | 'analytics';

export const ExecutiveSuiteView: React.FC = () => {
  const { currentUser, auditLogs, setActiveRoute, sessionMode, showToast } = usePortal();
  const lang = useLang();
  const isEn = lang === 'en';
  const allowed = canAccessExecutive(currentUser);

  const [tab, setTab] = useState<ExecTab>('alerts');
  const [criticalIncidents, setCriticalIncidents] = useState<AdminIncident[]>([]);
  const [memberReports, setMemberReports] = useState<MemberReport[]>([]);
  const [execReports, setExecReports] = useState<AdminReport[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadedTabs, setLoadedTabs] = useState<Record<string, boolean>>({});
  const [error, setError] = useState('');

  useEffect(() => {
    if (!allowed || sessionMode !== 'firebase') return;
    if (tab === 'gamification' || tab === 'analytics' || tab === 'permissions') return;
    if (loadedTabs[tab]) return;

    let cancelled = false;
    const loadTab = async () => {
      setLoading(true);
      setError('');
      try {
        if (tab === 'alerts') {
          const snap = await getDocs(
            query(
              collection(db, 'admin_incidents'),
              where('severity', '==', 'high'),
              limit(20)
            )
          );
          if (!cancelled) {
            setCriticalIncidents(
              snap.docs.map((d) => {
                const data = d.data() as Record<string, unknown>;
                return {
                  id: d.id,
                  targetUserId: String(data.targetUserId || ''),
                  targetUserName: String(data.targetUserName || 'عضو'),
                  category: (data.category as AdminIncident['category']) || 'other',
                  severity: 'high',
                  description: String(data.description || ''),
                  actionTaken: String(data.actionTaken || ''),
                  visibleTo: Array.isArray(data.visibleTo) ? data.visibleTo.map(String) : [],
                  status: (data.status as AdminIncident['status']) || 'open',
                  createdBy: String(data.createdBy || ''),
                  createdByName: String(data.createdByName || ''),
                  createdAt:
                    typeof (data.createdAt as { toDate?: () => Date })?.toDate === 'function'
                      ? (data.createdAt as { toDate: () => Date }).toDate().toISOString()
                      : new Date().toISOString(),
                  updatedAt: new Date().toISOString(),
                };
              })
            );
          }
        } else if (tab === 'reports') {
          const snap = await getDocs(
            query(collection(db, 'member_reports'), orderBy('createdAt', 'desc'), limit(20))
          );
          if (!cancelled) {
            setMemberReports(
              snap.docs.map((d) => {
                const data = d.data() as Record<string, unknown>;
                const isAnon = Boolean(data.isAnonymous);
                return {
                  id: d.id,
                  subject: String(data.subject || 'بلاغ'),
                  reportedUserId: String(data.reportedUserId || ''),
                  reportedUserName: String(data.reportedUserName || ''),
                  category: (data.category as MemberReport['category']) || 'other',
                  details: String(data.details || ''),
                  isAnonymous: isAnon,
                  submitterUid: isAnon ? '' : String(data.submitterUid || ''),
                  submitterName: isAnon ? 'هوية مخفية' : String(data.submitterName || 'عضو'),
                  status: (data.status as MemberReportStatus) || 'new',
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
        } else if (tab === 'audit') {
          const snap = await getDocs(
            query(collection(db, 'admin_reports'), orderBy('createdAt', 'desc'), limit(20))
          );
          if (!cancelled) {
            setExecReports(
              snap.docs.map((d) => {
                const data = d.data() as Record<string, unknown>;
                return {
                  id: d.id,
                  title: String(data.title || ''),
                  departmentId: (data.departmentId as AdminReport['departmentId']) || 'all',
                  period: String(data.period || ''),
                  summary: String(data.summary || ''),
                  metrics: String(data.metrics || ''),
                  actionItems: String(data.actionItems || ''),
                  status: (data.status as AdminReport['status']) || 'draft',
                  authorId: String(data.authorId || ''),
                  authorName: String(data.authorName || ''),
                  createdAt:
                    typeof (data.createdAt as { toDate?: () => Date })?.toDate === 'function'
                      ? (data.createdAt as { toDate: () => Date }).toDate().toISOString()
                      : new Date().toISOString(),
                  updatedAt: new Date().toISOString(),
                };
              })
            );
          }
        }
        if (!cancelled) setLoadedTabs((prev) => ({ ...prev, [tab]: true }));
      } catch (err) {
        if (!cancelled) setError(mapGovernanceErrorMessage(err, lang));
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void loadTab();
    return () => {
      cancelled = true;
    };
  }, [allowed, sessionMode, tab, loadedTabs, lang]);

  if (!allowed) {
    return (
      <AccessLockedView
        variant="admin"
        sectionName={pickText(lang, 'قسم الإدارة العليا', 'Executive Suite')}
      />
    );
  }

  const updateReportStatus = async (rep: MemberReport, status: MemberReportStatus) => {
    try {
      if (sessionMode === 'firebase') {
        await updateDoc(doc(db, 'member_reports', rep.id), {
          status,
          updatedAt: serverTimestamp(),
        });
      }
      setMemberReports((prev) =>
        prev.map((r) => (r.id === rep.id ? { ...r, status } : r))
      );
      showToast(pickText(lang, 'تم تحديث حالة البلاغ.', 'Report status updated.'), 'success');
    } catch (err) {
      showToast(mapGovernanceErrorMessage(err, lang), 'error');
    }
  };

  return (
    <div dir={isEn ? 'ltr' : 'rtl'} className="space-y-6">
      <div className="flex items-center gap-3">
        <div className="w-11 h-11 rounded-xl bg-[#5A0A0E] text-white flex items-center justify-center shrink-0 sagb-dept-icon-box">
          <Crown className="w-5 h-5" />
        </div>
        <div>
          <h1 className="text-xl font-extrabold text-white">
            {pickText(lang, 'جناح الإدارة العليا', 'Executive Suite')}
          </h1>
          <p className="text-xs text-zinc-400">
            {pickText(
              lang,
              'لوحة قيادة معزولة لمتابعة التنبيهات الحرجة، بلاغات الأعضاء، والتقارير التنفيذية.',
              'Isolated executive hub for critical alerts, confidential reports, and audit oversight.'
            )}
          </p>
        </div>
      </div>

      {/* Lazy-Loaded Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-white/[0.08] pb-3">
        {(
          [
            { id: 'alerts', icon: AlertTriangle, ar: 'التنبيهات الحرجة', en: 'Critical Alerts' },
            { id: 'reports', icon: Flag, ar: 'البلاغات والشكاوى الواردة', en: 'Member Reports' },
            { id: 'audit', icon: FileBarChart2, ar: 'التقارير وسجل التعديلات', en: 'Reports & Audit' },
            { id: 'gamification', icon: Sparkles, ar: 'إدارة التحفيز والتحديات', en: 'Gamification & Challenges' },
            { id: 'analytics', icon: BarChart3, ar: 'التحليلات والتقدم', en: 'Analytics & Progress' },
            { id: 'permissions', icon: ShieldCheck, ar: 'مراجعة الصلاحيات الدقيقة', en: 'Permissions Review' },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`h-9 px-3.5 rounded-lg text-xs font-bold border inline-flex items-center gap-1.5 transition-colors ${
                tab === item.id
                  ? 'bg-[#5A0A0E] border-[#6E0C12] text-white'
                  : 'border-white/[0.08] text-zinc-400 hover:text-white'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {isEn ? item.en : item.ar}
            </button>
          );
        })}
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-red-500/12 border border-red-500/35 text-sm text-red-200">
          {error}
        </div>
      )}

      {loading ? (
        <div className="p-10 text-center text-zinc-400 flex items-center justify-center gap-2">
          <Loader2 className="w-5 h-5 animate-spin" />
          {pickText(lang, 'جارٍ تحميل البيانات...', 'Loading...')}
        </div>
      ) : tab === 'alerts' ? (
        <div className="space-y-3">
          {criticalIncidents.length === 0 ? (
            <div className="p-8 text-center rounded-2xl bg-[#111115] border border-white/[0.08] text-zinc-400">
              {pickText(lang, 'لا توجد تنبيهات حرجة حالياً.', 'No critical alerts right now.')}
            </div>
          ) : (
            criticalIncidents.map((inc) => (
              <div key={inc.id} className="p-4 rounded-xl bg-[#111115] border border-red-500/30 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-white">{inc.targetUserName}</span>
                  <span className={`px-2 py-0.5 rounded text-xs font-bold border ${INCIDENT_SEVERITY_META.high.className}`}>
                    {INCIDENT_SEVERITY_META.high[lang]}
                  </span>
                </div>
                <p className="text-sm text-zinc-300">{inc.description}</p>
                <div className="text-[11px] text-zinc-500">{formatMuscatDateTime(inc.createdAt, lang)}</div>
              </div>
            ))
          )}
        </div>
      ) : tab === 'reports' ? (
        <div className="space-y-3">
          {memberReports.length === 0 ? (
            <div className="p-8 text-center rounded-2xl bg-[#111115] border border-white/[0.08] text-zinc-400">
              {pickText(lang, 'لا توجد بلاغات واردة من الأعضاء.', 'No member reports submitted yet.')}
            </div>
          ) : (
            memberReports.map((rep) => (
              <div key={rep.id} className="p-4 rounded-xl bg-[#111115] border border-white/[0.08] space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-bold text-white flex items-center gap-2">
                      <span>{rep.subject}</span>
                      {rep.isAnonymous && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] bg-zinc-800 text-zinc-300 border border-white/[0.10]">
                          <EyeOff className="w-3 h-3" />
                          {pickText(lang, 'هوية مخفية', 'Anonymous')}
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-zinc-400 mt-0.5">
                      {MEMBER_REPORT_CATEGORY_LABELS[rep.category][lang]} · {rep.submitterName}
                      {rep.reportedUserName ? ` ← ${rep.reportedUserName}` : ''}
                    </div>
                  </div>
                  <select
                    value={rep.status}
                    onChange={(e) => void updateReportStatus(rep, e.target.value as MemberReportStatus)}
                    className="h-9 px-2.5 rounded-lg bg-[#0A0A0D] border border-white/[0.12] text-xs font-bold text-white"
                  >
                    <option value="new">{pickText(lang, 'جديد', 'New')}</option>
                    <option value="reviewing">{pickText(lang, 'قيد المراجعة', 'Reviewing')}</option>
                    <option value="resolved">{pickText(lang, 'تمت المعالجة', 'Resolved')}</option>
                  </select>
                </div>
                <p className="text-sm text-zinc-200 whitespace-pre-line">{rep.details}</p>
                <div className="text-[11px] text-zinc-500">{formatMuscatDateTime(rep.createdAt, lang)}</div>
              </div>
            ))
          )}
        </div>
      ) : tab === 'audit' ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="p-4 rounded-xl bg-[#111115] border border-white/[0.08] space-y-2.5">
            <h2 className="text-sm font-extrabold text-white">
              {pickText(lang, 'أحدث التقارير الإدارية', 'Recent Reports')}
            </h2>
            {execReports.slice(0, 10).map((r) => (
              <div key={r.id} className="p-3 rounded-lg bg-[#0A0A0D] border border-white/[0.06] text-xs space-y-1">
                <div className="font-bold text-white">{r.title}</div>
                <div className="text-zinc-400">{r.period} · {r.authorName}</div>
              </div>
            ))}
            {execReports.length === 0 && (
              <p className="text-xs text-zinc-500">{pickText(lang, 'لا توجد تقارير بعد.', 'No reports yet.')}</p>
            )}
          </div>
          <div className="p-4 rounded-xl bg-[#111115] border border-white/[0.08] space-y-2.5">
            <h2 className="text-sm font-extrabold text-white">
              {pickText(lang, 'آخر تعديلات النظام', 'Latest Audit Changes')}
            </h2>
            {auditLogs.slice(0, 12).map((l) => (
              <div key={l.id} className="p-3 rounded-lg bg-[#0A0A0D] border border-white/[0.06] text-xs">
                <strong className="text-white">{l.actorName}</strong>: <span className="text-zinc-300">{l.summary}</span>
              </div>
            ))}
          </div>
        </div>
      ) : tab === 'gamification' ? (
        <ExecutiveGamificationTab />
      ) : tab === 'analytics' ? (
        <ExecutiveAnalyticsTab />
      ) : (
        <div className="p-6 rounded-2xl bg-[#111115] border border-white/[0.08] flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-extrabold text-white">
              {pickText(lang, 'مراجعة وتعديل الصلاحيات الدقيقة', 'Review & Edit Granular Permissions')}
            </h2>
            <p className="text-xs text-zinc-400 mt-1">
              {pickText(
                lang,
                'انتقل إلى إدارة الصلاحيات والأقسام لفتح لوحة الصلاحيات الدقيقة لأي عضو.',
                'Open Roles & Departments to edit granular module permissions for any member.'
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setActiveRoute('admin-roles')}
            className="h-10 px-5 rounded-lg bg-[#5A0A0E] hover:bg-[#6E0C12] text-white text-sm font-bold"
          >
            {pickText(lang, 'فتح إدارة الصلاحيات', 'Open Roles & Permissions')}
          </button>
        </div>
      )}
    </div>
  );
};
