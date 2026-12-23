import React, { useCallback, useEffect, useState } from 'react';
import {
  FileBarChart2,
  Loader2,
  Plus,
  Printer,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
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
} from 'firebase/firestore';
import { usePortal } from '../context/PortalContext';
import { db } from '../lib/firebase';
import {
  REPORT_STATUS_META,
  adminReportSchema,
  formatMuscatDateTime,
  mapGovernanceErrorMessage,
} from '../lib/governance';
import { departmentCopy, pickText, useLang } from '../lib/i18n';
import {
  canEditModule,
  canExportPdfPermission,
  canViewModule,
  isTopManagement,
} from '../lib/permissions';
import { generateSafeId } from '../lib/rbac';
import { notifyTelegramEvent } from '../lib/transactionalEmail';
import type { AdminReport, DepartmentSlug, ReportStatus } from '../types/sagb';
import { AccessLockedView } from './AccessLockedView';

const mapReportDoc = (id: string, data: Record<string, unknown>): AdminReport => ({
  id,
  title: String(data.title || ''),
  departmentId: (data.departmentId as DepartmentSlug | 'all') || 'all',
  period: String(data.period || ''),
  summary: String(data.summary || ''),
  metrics: String(data.metrics || ''),
  actionItems: String(data.actionItems || ''),
  status: (data.status as ReportStatus) || 'draft',
  authorId: String(data.authorId || ''),
  authorName: String(data.authorName || ''),
  createdAt:
    typeof (data.createdAt as { toDate?: () => Date })?.toDate === 'function'
      ? (data.createdAt as { toDate: () => Date }).toDate().toISOString()
      : new Date().toISOString(),
  updatedAt:
    typeof (data.updatedAt as { toDate?: () => Date })?.toDate === 'function'
      ? (data.updatedAt as { toDate: () => Date }).toDate().toISOString()
      : new Date().toISOString(),
});

export const AdminReportsView: React.FC = () => {
  const { currentUser, auditLogs, sessionMode, showToast } = usePortal();
  const lang = useLang();
  const isEn = lang === 'en';

  const canView = canViewModule(currentUser, 'reports');
  const canEdit = canEditModule(currentUser, 'reports');
  const canPrint = canExportPdfPermission(currentUser);
  const isExec = isTopManagement(currentUser);

  const [tab, setTab] = useState<'reports' | 'executive'>('reports');
  const [reports, setReports] = useState<AdminReport[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [selectedReport, setSelectedReport] = useState<AdminReport | null>(null);

  const [title, setTitle] = useState('');
  const [departmentId, setDepartmentId] = useState<DepartmentSlug | 'all'>('all');
  const [period, setPeriod] = useState('');
  const [summary, setSummary] = useState('');
  const [metrics, setMetrics] = useState('');
  const [actionItems, setActionItems] = useState('');
  const [status, setStatus] = useState<ReportStatus>('draft');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const loadReports = useCallback(async () => {
    if (!canView || sessionMode !== 'firebase') return;
    setLoading(true);
    setError('');
    try {
      const snap = await getDocs(
        query(collection(db, 'admin_reports'), orderBy('createdAt', 'desc'), limit(25))
      );
      setReports(snap.docs.map((d) => mapReportDoc(d.id, d.data() as Record<string, unknown>)));
    } catch (err) {
      setError(mapGovernanceErrorMessage(err, lang));
    } finally {
      setLoading(false);
    }
  }, [canView, sessionMode, lang]);

  useEffect(() => {
    void loadReports();
  }, [loadReports]);

  if (!canView) {
    return <AccessLockedView sectionName={pickText(lang, 'التقارير الإدارية', 'Administrative Reports')} />;
  }

  const openCreate = () => {
    setSelectedReport(null);
    setTitle('');
    setDepartmentId('all');
    setPeriod('');
    setSummary('');
    setMetrics('');
    setActionItems('');
    setStatus('published');
    setFormError('');
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || !canEdit || saving) return;
    setFormError('');

    const parsed = adminReportSchema.safeParse({
      title,
      departmentId,
      period,
      summary,
      metrics,
      actionItems,
      status,
    });
    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message || 'تحقق من الحقول المطلوبة.');
      return;
    }

    setSaving(true);
    const id = selectedReport?.id || generateSafeId('rep');
    try {
      if (sessionMode === 'firebase') {
        if (selectedReport) {
          await updateDoc(doc(db, 'admin_reports', id), {
            ...parsed.data,
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(doc(db, 'admin_reports', id), {
            id,
            ...parsed.data,
            authorId: currentUser.uid,
            authorName: (currentUser.displayName || 'أدمن').slice(0, 80),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      }
      const nextItem: AdminReport = {
        id,
        ...parsed.data,
        authorId: selectedReport?.authorId || currentUser.uid,
        authorName: selectedReport?.authorName || currentUser.displayName,
        createdAt: selectedReport?.createdAt || new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      setReports((prev) =>
        selectedReport ? prev.map((r) => (r.id === id ? nextItem : r)) : [nextItem, ...prev]
      );
      setModalOpen(false);
      showToast(pickText(lang, 'تم حفظ التقرير الإداري بنجاح.', 'Report saved successfully.'), 'success');
      if (parsed.data.status === 'published') {
        const deptName = deptLabel(parsed.data.departmentId);
        void notifyTelegramEvent({
          eventType: 'report_published',
          entityId: id,
          title: parsed.data.title,
          messageText: [
            `🗂️ القسم: ${deptName}`,
            `🗓️ الفترة: ${parsed.data.period}`,
            parsed.data.summary ? `📝 الملخص: ${parsed.data.summary.trim().slice(0, 400)}` : '',
            parsed.data.metrics ? `📈 المؤشرات: ${parsed.data.metrics.trim().slice(0, 220)}` : '',
            parsed.data.actionItems ? `✅ خطوات العمل: ${parsed.data.actionItems.trim().slice(0, 220)}` : '',
          ]
            .filter(Boolean)
            .join('\n'),
        });
      }
    } catch (err) {
      setFormError(mapGovernanceErrorMessage(err, lang));
    } finally {
      setSaving(false);
    }
  };

  const deptLabel = (id: DepartmentSlug | 'all') =>
    id === 'all'
      ? pickText(lang, 'كافة الأقسام', 'All Departments')
      : departmentCopy(id, lang, id, '').name;

  return (
    <div dir={isEn ? 'ltr' : 'rtl'} className="space-y-6">
      {/* Screen Header */}
      <div className="print:hidden flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-[#5A0A0E] text-white flex items-center justify-center shrink-0 sagb-dept-icon-box">
            <FileBarChart2 className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl font-extrabold text-white">
              {pickText(lang, 'بوابة التقارير الإدارية', 'Administrative Reports Portal')}
            </h1>
            <p className="text-xs text-zinc-400">
              {pickText(
                lang,
                'تقارير دورية موثقة مع ملخص تدقيق تنفيذي وتصدير PDF رسمي.',
                'Structured periodic reports with executive audit summary and PDF export.'
              )}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadReports()}
            disabled={loading}
            className="h-10 px-3.5 rounded-lg border border-white/[0.12] text-sm font-semibold text-zinc-300 hover:text-white inline-flex items-center gap-2"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            {pickText(lang, 'تحديث', 'Refresh')}
          </button>
          {canPrint && (
            <button
              type="button"
              onClick={() => window.print()}
              className="h-10 px-4 rounded-lg border border-[#6E0C12]/50 text-sm font-bold text-red-200 hover:bg-[#5A0A0E]/20 inline-flex items-center gap-2"
            >
              <Printer className="w-4 h-4" />
              {pickText(lang, 'تصدير / طباعة PDF', 'Export / Print PDF')}
            </button>
          )}
          {canEdit && (
            <button
              type="button"
              onClick={openCreate}
              className="h-10 px-4 rounded-lg bg-[#5A0A0E] hover:bg-[#6E0C12] text-white text-sm font-bold inline-flex items-center gap-2"
            >
              <Plus className="w-4 h-4" />
              {pickText(lang, 'تقرير جديد', 'New Report')}
            </button>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className="print:hidden flex items-center gap-2 border-b border-white/[0.08] pb-3">
        <button
          type="button"
          onClick={() => setTab('reports')}
          className={`h-9 px-4 rounded-lg text-sm font-bold border transition-colors ${
            tab === 'reports'
              ? 'bg-[#5A0A0E] border-[#6E0C12] text-white'
              : 'border-white/[0.08] text-zinc-400 hover:text-white'
          }`}
        >
          {pickText(lang, 'التقارير الدورية', 'Reports')} ({reports.length})
        </button>
        {isExec && (
          <button
            type="button"
            onClick={() => setTab('executive')}
            className={`h-9 px-4 rounded-lg text-sm font-bold border transition-colors inline-flex items-center gap-1.5 ${
              tab === 'executive'
                ? 'bg-[#5A0A0E] border-[#6E0C12] text-white'
                : 'border-white/[0.08] text-zinc-400 hover:text-white'
            }`}
          >
            <ShieldCheck className="w-4 h-4" />
            {pickText(lang, 'ملخص الإدارة العليا والتدقيق', 'Executive Audit Snapshot')}
          </button>
        )}
      </div>

      {error && (
        <div className="print:hidden p-3.5 rounded-xl bg-red-500/12 border border-red-500/35 text-sm text-red-200">
          {error}
        </div>
      )}

      {/* Branded Print Header (only visible on PDF print) */}
      <div className="hidden print:block bg-white text-black p-6 border-b-2 border-[#5A0A0E] mb-6" dir="rtl">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-extrabold text-[#5A0A0E]">تقرير بوابة ساجب (SAGB) الإداري</h1>
            <p className="text-xs text-zinc-600 mt-1">تاريخ الإصدار: {formatMuscatDateTime(new Date().toISOString(), 'ar')}</p>
          </div>
          <img src="/assets/aistudio/qqqq_2__99941ff8.png" alt="SAGB" className="h-12 object-contain" />
        </div>
      </div>

      {/* Reports Tab */}
      {tab === 'reports' && (
        <div className="grid grid-cols-1 gap-4">
          {loading ? (
            <div className="p-10 text-center text-zinc-400 flex items-center justify-center gap-2">
              <Loader2 className="w-5 h-5 animate-spin" />
              {pickText(lang, 'جارٍ تحميل التقارير...', 'Loading reports...')}
            </div>
          ) : reports.length === 0 ? (
            <div className="p-10 text-center rounded-2xl bg-[#111115] border border-white/[0.08] text-zinc-400">
              {pickText(lang, 'لا توجد تقارير إدارية مسجلة بعد.', 'No administrative reports recorded yet.')}
            </div>
          ) : (
            reports.map((rep) => (
              <article
                key={rep.id}
                className="p-5 rounded-2xl bg-[#111115] border border-white/[0.08] print:bg-white print:text-black print:border-zinc-300 space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-base font-extrabold text-white print:text-[#5A0A0E]">
                      {rep.title}
                    </h2>
                    <div className="text-xs text-zinc-400 print:text-zinc-600 mt-0.5">
                      {deptLabel(rep.departmentId)} · {rep.period} · {rep.authorName} ·{' '}
                      {formatMuscatDateTime(rep.createdAt, lang)}
                    </div>
                  </div>
                  <span
                    className={`px-2.5 py-1 rounded-md text-xs font-bold border ${
                      REPORT_STATUS_META[rep.status].className
                    }`}
                  >
                    {REPORT_STATUS_META[rep.status][lang]}
                  </span>
                </div>
                <p className="text-sm text-zinc-200 print:text-black whitespace-pre-line leading-relaxed">
                  {rep.summary}
                </p>
                {(rep.metrics || rep.actionItems) && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-white/[0.08] print:border-zinc-200">
                    {rep.metrics && (
                      <div>
                        <div className="text-xs font-bold text-[#B52A2A] print:text-[#5A0A0E] mb-1">
                          {pickText(lang, 'المؤشرات والأرقام', 'Metrics')}
                        </div>
                        <p className="text-xs text-zinc-300 print:text-zinc-800 whitespace-pre-line">
                          {rep.metrics}
                        </p>
                      </div>
                    )}
                    {rep.actionItems && (
                      <div>
                        <div className="text-xs font-bold text-[#B52A2A] print:text-[#5A0A0E] mb-1">
                          {pickText(lang, 'خطوات العمل القادمة', 'Action Items')}
                        </div>
                        <p className="text-xs text-zinc-300 print:text-zinc-800 whitespace-pre-line">
                          {rep.actionItems}
                        </p>
                      </div>
                    )}
                  </div>
                )}
              </article>
            ))
          )}
        </div>
      )}

      {/* Executive Audit Snapshot Tab */}
      {tab === 'executive' && isExec && (
        <div className="p-5 rounded-2xl bg-[#111115] border border-white/[0.08] print:bg-white print:text-black space-y-3">
          <h2 className="text-base font-extrabold text-white print:text-[#5A0A0E]">
            {pickText(lang, 'ملخص آخر التعديلات وسجل التدقيق', 'Recent Audit Trail Snapshot')}
          </h2>
          <div className="divide-y divide-white/[0.06]">
            {auditLogs.slice(0, 20).map((log) => (
              <div key={log.id} className="py-3 flex flex-wrap items-center justify-between gap-2 text-sm">
                <div>
                  <span className="font-bold text-white print:text-black">{log.actorName}</span>
                  <span className="text-zinc-400 print:text-zinc-600 mx-1.5">—</span>
                  <span className="text-zinc-200 print:text-zinc-800">{log.summary}</span>
                </div>
                <span className="text-xs text-zinc-500">
                  {formatMuscatDateTime(log.createdAt, lang)}
                </span>
              </div>
            ))}
            {auditLogs.length === 0 && (
              <p className="py-6 text-center text-sm text-zinc-400">
                {pickText(lang, 'لا توجد سجلات تدقيق حالياً.', 'No audit entries yet.')}
              </p>
            )}
          </div>
        </div>
      )}

      {/* Create Report Modal */}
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
                {pickText(lang, 'إعداد تقرير إداري جديد', 'Create Administrative Report')}
              </h2>
              <button type="button" onClick={() => setModalOpen(false)} className="text-zinc-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSave} className="p-5 space-y-4">
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={pickText(lang, 'عنوان التقرير', 'Report title')}
                className="w-full h-11 px-3 rounded-lg bg-[#0A0A0D] border border-white/[0.12] text-sm text-white"
              />
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <select
                  value={departmentId}
                  onChange={(e) => setDepartmentId(e.target.value as DepartmentSlug | 'all')}
                  className="h-11 px-3 rounded-lg bg-[#0A0A0D] border border-white/[0.12] text-sm text-white"
                >
                  <option value="all">{pickText(lang, 'كافة الأقسام', 'All Depts')}</option>
                  <option value="management">{pickText(lang, 'الإدارة', 'Management')}</option>
                  <option value="planning">{pickText(lang, 'التخطيط', 'Planning')}</option>
                  <option value="ideas">{pickText(lang, 'الأفكار', 'Ideas')}</option>
                </select>
                <input
                  type="text"
                  required
                  value={period}
                  onChange={(e) => setPeriod(e.target.value)}
                  placeholder={pickText(lang, 'الفترة (مثال: ديسمبر 2026)', 'Period')}
                  className="h-11 px-3 rounded-lg bg-[#0A0A0D] border border-white/[0.12] text-sm text-white"
                />
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as ReportStatus)}
                  className="h-11 px-3 rounded-lg bg-[#0A0A0D] border border-white/[0.12] text-sm text-white"
                >
                  <option value="draft">{REPORT_STATUS_META.draft[lang]}</option>
                  <option value="published">{REPORT_STATUS_META.published[lang]}</option>
                  <option value="archived">{REPORT_STATUS_META.archived[lang]}</option>
                </select>
              </div>
              <textarea
                required
                rows={4}
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
                placeholder={pickText(lang, 'ملخص التقرير التنفيذي...', 'Executive summary...')}
                className="w-full p-3 rounded-lg bg-[#0A0A0D] border border-white/[0.12] text-sm text-white"
              />
              <textarea
                rows={2}
                value={metrics}
                onChange={(e) => setMetrics(e.target.value)}
                placeholder={pickText(lang, 'المؤشرات والأرقام (اختياري)', 'Key metrics (optional)')}
                className="w-full p-3 rounded-lg bg-[#0A0A0D] border border-white/[0.12] text-sm text-white"
              />
              <textarea
                rows={2}
                value={actionItems}
                onChange={(e) => setActionItems(e.target.value)}
                placeholder={pickText(lang, 'خطوات العمل والتوصيات (اختياري)', 'Action items (optional)')}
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
                  {pickText(lang, 'حفظ التقرير', 'Save Report')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
