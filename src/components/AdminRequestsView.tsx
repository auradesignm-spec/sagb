import React, { useState } from 'react';
import { Ban, Check, Crown, RotateCcw, Trash2, UserCheck, X } from 'lucide-react';
import { usePortal } from '../context/PortalContext';
import { departmentCopy, formatPortalDateTime, pickText, useLang } from '../lib/i18n';
import {
  approvalStatusLabel,
  canModerateMember,
  type ModerationAction,
} from '../lib/memberModeration';
import { departmentLabelArabic } from '../lib/onboarding';
import { isAdminUser } from '../lib/rbac';
import { approveJoinRequestSchema } from '../lib/validation';
import type { ApprovalStatus, DepartmentSlug, JoinRequest, UserRole } from '../types/sagb';
import { AccessLockedView } from './AccessLockedView';
import {
  AdminMemberModerationModal,
  type ModerationTarget,
} from './AdminMemberModerationModal';
import { Avatar } from './Avatar';

const RequestApprovalCard: React.FC<{
  req: JoinRequest;
  onModerate: (req: JoinRequest, action: ModerationAction) => void;
}> = ({ req, onModerate }) => {
  const { currentUser, departments, approveJoinRequest, rejectJoinRequest } = usePortal();
  const lang = useLang();
  const isEn = lang === 'en';
  const allowMod = canModerateMember(currentUser, req.uid, req.email).allowed;

  const [title, setTitle] = useState(req.title);
  const [role, setRole] = useState<UserRole>('member');
  const [selectedDepts, setSelectedDepts] = useState<DepartmentSlug[]>(
    req.requestedDepartmentId ? [req.requestedDepartmentId] : ['ideas']
  );
  const [headDepts, setHeadDepts] = useState<DepartmentSlug[]>([]);
  const [initialPoints, setInitialPoints] = useState('0');
  const [adminNote, setAdminNote] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const toggleDept = (deptId: DepartmentSlug) => {
    setSelectedDepts((prev) => {
      if (prev.includes(deptId)) {
        setHeadDepts((h) => h.filter((id) => id !== deptId));
        return prev.filter((id) => id !== deptId);
      }
      return [...prev, deptId];
    });
  };

  const toggleHeadDept = (deptId: DepartmentSlug) => {
    if (!selectedDepts.includes(deptId)) {
      setSelectedDepts((prev) => [...prev, deptId]);
    }
    setHeadDepts((prev) => {
      const next = prev.includes(deptId) ? prev.filter((id) => id !== deptId) : [...prev, deptId];
      if (role !== 'admin' && role !== 'deputy_head' && role !== 'department_head') {
        setRole(next.length > 0 ? 'head' : 'member');
      }
      return next;
    });
  };

  const handleApprove = async () => {
    setError('');
    const pts = Number.parseInt(initialPoints || '0', 10);
    const parsed = approveJoinRequestSchema.safeParse({
      uid: req.uid,
      title,
      role,
      departmentIds: role === 'admin' ? ['management', 'planning', 'ideas'] : selectedDepts,
      headDepartmentIds: headDepts,
      initialPoints: Number.isNaN(pts) ? 0 : pts,
      adminNote,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message || 'تحقق من الحقول المدخلة.');
      return;
    }
    setSubmitting(true);
    await approveJoinRequest(parsed.data);
    setSubmitting(false);
  };

  const handleReject = async () => {
    setError('');
    setSubmitting(true);
    await rejectJoinRequest(req.uid, adminNote);
    setSubmitting(false);
  };

  return (
    <article className="sagb-panel rounded-xl p-6 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/[0.08] pb-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <Avatar
            name={req.displayName}
            src={req.photoURL}
            uid={req.uid}
            previewMeta={{ role: 'member', title: req.title }}
            size="md"
          />
          <div className="min-w-0">
            <h3 className="text-base font-extrabold text-white leading-relaxed py-0.5 truncate">{req.displayName}</h3>
            <div className="text-xs text-[#A1A1AA] truncate">
              <span dir="ltr" className="font-mono">
                {req.email}
              </span>
              {req.phone && (
                <>
                  {' '}
                  ·{' '}
                  <span dir="ltr" className="font-mono text-zinc-200">
                    {req.phone}
                  </span>
                </>
              )}
              {req.emergencyPhone && (
                <>
                  {' '}
                  · طوارئ:{' '}
                  <span dir="ltr" className="font-mono text-amber-300">
                    {req.emergencyPhone}
                  </span>
                </>
              )}{' '}
              · <span className="tabular-nums">{formatPortalDateTime(req.createdAt, lang)}</span>
            </div>
            {req.requestedDepartmentId && (
              <div className="text-xs font-semibold text-amber-300 mt-1">
                {pickText(lang, 'القسم المطلوب:', 'Requested Dept:')}{' '}
                {departmentCopy(
                  req.requestedDepartmentId,
                  lang,
                  departmentLabelArabic(req.requestedDepartmentId),
                  ''
                ).name}
                {req.secondaryDepartmentId
                  ? ` · ${pickText(lang, 'تفضيل ثانوي:', 'Secondary:')} ${
                      departmentCopy(
                        req.secondaryDepartmentId,
                        lang,
                        departmentLabelArabic(req.secondaryDepartmentId),
                        ''
                      ).name
                    }`
                  : ''}
              </div>
            )}
          </div>
        </div>
        <span className="text-xs font-bold text-amber-400 shrink-0">
          {req.onboardingCompleted
            ? pickText(lang, 'مكتمل التسجيل · بانتظار الاعتماد', 'Completed · Pending Review')
            : pickText(lang, 'بانتظار استكمال التسجيل', 'Awaiting Onboarding')}
        </span>
      </div>

      {req.note && (
        <div className="p-3.5 rounded-lg bg-[#0F0F13] border border-white/[0.06] text-sm text-zinc-300">
          <span className="text-xs font-semibold text-zinc-400 block mb-1">رسالة المتقدم:</span>
          {req.note}
        </div>
      )}

      {req.status === 'pending' ? (
        <div className="space-y-4">
          <div className="grid sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-zinc-300 mb-1.5">
                {pickText(lang, 'الرتبة / المسمى الوظيفي', 'Job Title')}
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full px-3.5 py-2 rounded-lg bg-[#0F0F13] border border-white/[0.1] text-sm text-white focus:border-[#630404]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-zinc-300 mb-1.5">
                {pickText(lang, 'الصلاحية (الدور)', 'Role / Permission')}
              </label>
              <select
                value={role}
                onChange={(e) => {
                  const nextRole = e.target.value as UserRole;
                  setRole(nextRole);
                  if (nextRole === 'admin') {
                    setHeadDepts([]);
                  }
                }}
                className="w-full px-3.5 py-2 rounded-lg bg-[#0F0F13] border border-white/[0.1] text-sm text-white focus:border-[#630404]"
              >
                <option value="member">{pickText(lang, 'عضو', 'Member')}</option>
                <option value="deputy_head">{pickText(lang, 'نائب مدير القسم', 'Deputy Dept Head')}</option>
                <option value="department_head">{pickText(lang, 'مدير قسم', 'Department Head')}</option>
                <option value="admin">{pickText(lang, 'أدمن (كامل الصلاحيات)', 'Admin (Full Access)')}</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-zinc-300 mb-1.5">
                {pickText(lang, 'النقاط الابتدائية', 'Starting Points')}
              </label>
              <input
                type="number"
                min={0}
                max={5000}
                value={initialPoints}
                onChange={(e) => setInitialPoints(e.target.value)}
                className="w-full px-3.5 py-2 rounded-lg bg-[#0F0F13] border border-white/[0.1] text-sm font-mono tabular-nums text-white focus:border-[#630404]"
              />
            </div>
          </div>

          {role !== 'admin' && (
            <div className="space-y-2">
              <div className="text-xs font-semibold text-zinc-300">
                {pickText(lang, 'الأقسام المصرح بدخولها', 'Authorized Departments')}
              </div>
              <div className="grid sm:grid-cols-3 gap-2.5">
                {departments.map((dept) => {
                  const checked = selectedDepts.includes(dept.id);
                  const isHead = headDepts.includes(dept.id);
                  return (
                    <div
                      key={dept.id}
                      className={`p-3 rounded-lg border transition-colors ${
                        checked
                          ? 'bg-[#630404]/10 border-[#630404]/45'
                          : 'bg-[#0F0F13] border-white/[0.08]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => toggleDept(dept.id)}
                        className={`w-full flex items-center justify-between ${
                          isEn ? 'text-left' : 'text-right'
                        } text-sm font-bold text-white cursor-pointer`}
                      >
                        <span>{departmentCopy(dept.slug, lang, dept.name, dept.description).name}</span>
                        <span
                          className={`w-4 h-4 rounded border flex items-center justify-center ${
                            checked
                              ? 'bg-[#630404] border-[#630404] text-white'
                              : 'border-white/[0.25]'
                          }`}
                        >
                          {checked && <Check className="w-3 h-3" />}
                        </span>
                      </button>
                      {checked && (
                        <button
                          type="button"
                          onClick={() => toggleHeadDept(dept.id)}
                          className={`mt-2 w-full inline-flex items-center justify-center gap-1 py-1 rounded text-[11px] font-semibold cursor-pointer transition-colors ${
                            isHead
                              ? 'bg-amber-500/20 text-amber-300 border border-amber-500/35'
                              : 'bg-white/[0.05] text-zinc-400 hover:text-white'
                          }`}
                        >
                          <Crown className="w-3 h-3" />
                          <span>
                            {isHead
                              ? pickText(lang, 'مدير هذا القسم', 'Head of this Dept')
                              : pickText(lang, 'تعيين كمدير للقسم', 'Assign as Dept Head')}
                          </span>
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-zinc-300 mb-1.5">
              {pickText(
                lang,
                'ملاحظة ترحيبية أو سبب الرفض (اختياري)',
                'Welcome note or rejection reason (optional)'
              )}
            </label>
            <input
              type="text"
              value={adminNote}
              onChange={(e) => setAdminNote(e.target.value)}
              placeholder={pickText(
                lang,
                'تظهر للمتقدم ضمن إشعار الاعتماد أو الرفض...',
                'Shown to the applicant in the approval/rejection notification...'
              )}
              className="w-full px-3.5 py-2 rounded-lg bg-[#0F0F13] border border-white/[0.1] text-sm text-white placeholder:text-zinc-500 focus:border-[#630404]"
            />
          </div>

          {error && (
            <div role="alert" className="text-xs text-red-400">
              {error}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleApprove()}
              className="sagb-btn-red sagb-btn-sheen sagb-cta-glow inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg disabled:opacity-60 text-white text-sm font-bold cursor-pointer"
            >
              <UserCheck className="w-4 h-4" />
              <span>{pickText(lang, 'اعتماد وتفعيل الحساب', 'Approve & Activate')}</span>
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleReject()}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-white/[0.06] hover:bg-red-500/20 text-zinc-300 hover:text-red-300 text-sm font-semibold cursor-pointer transition-colors"
            >
              <X className="w-4 h-4" />
              <span>{pickText(lang, 'رفض الطلب', 'Reject Request')}</span>
            </button>
            {allowMod && (
              <>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => onModerate(req, 'ban')}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-lg border border-red-500/35 bg-red-500/10 hover:bg-red-500/20 text-red-400 text-xs font-bold cursor-pointer transition-colors"
                >
                  <Ban className="w-3.5 h-3.5" />
                  <span>{pickText(lang, 'حظر', 'Ban')}</span>
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => onModerate(req, 'delete')}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-lg border border-[var(--border)] hover:border-red-500/40 hover:bg-red-500/10 text-[var(--text-muted)] hover:text-red-400 text-xs font-bold cursor-pointer transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{pickText(lang, 'حذف', 'Delete')}</span>
                </button>
              </>
            )}
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-sm text-[#A1A1AA]">
            {pickText(lang, 'الحالة:', 'Status:')}{' '}
            <span
              className={`font-bold ${
                req.status === 'approved'
                  ? 'text-emerald-400'
                  : req.status === 'suspended'
                  ? 'text-amber-500'
                  : 'text-red-400'
              }`}
            >
              {approvalStatusLabel(req.status, lang)}
            </span>
            {req.reviewedBy && ` · ${pickText(lang, 'بواسطة', 'by')} ${req.reviewedBy}`}
            {req.adminNote && <p className="mt-1.5 text-[var(--text)]">{req.adminNote}</p>}
          </div>
          {allowMod && (
            <div className="flex items-center gap-2 shrink-0">
              {(req.status === 'suspended' || req.status === 'banned') && (
                <button
                  type="button"
                  onClick={() => onModerate(req, 'restore')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#5A0A0E] text-white text-xs font-bold cursor-pointer hover:bg-[#6E0C12]"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{pickText(lang, 'إعادة تفعيل', 'Restore')}</span>
                </button>
              )}
              {req.status !== 'banned' && (
                <button
                  type="button"
                  onClick={() => onModerate(req, 'ban')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-500/35 bg-red-500/10 hover:bg-red-500/20 text-red-400 text-xs font-bold cursor-pointer"
                >
                  <Ban className="w-3.5 h-3.5" />
                  <span>{pickText(lang, 'حظر', 'Ban')}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => onModerate(req, 'delete')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border)] hover:border-red-500/40 hover:bg-red-500/10 text-[var(--text-muted)] hover:text-red-400 text-xs font-bold cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{pickText(lang, 'حذف', 'Delete')}</span>
              </button>
            </div>
          )}
        </div>
      )}
    </article>
  );
};

export const AdminRequestsView: React.FC = () => {
  const { currentUser, joinRequests } = usePortal();
  const [tab, setTab] = useState<ApprovalStatus>('pending');
  const [moderationState, setModerationState] = useState<{
    target: ModerationTarget;
    initialAction: ModerationAction;
  } | null>(null);
  const lang = useLang();

  if (!isAdminUser(currentUser)) {
    return <AccessLockedView variant="admin" />;
  }

  const filtered = joinRequests.filter((r) => r.status === tab);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl sm:text-3xl font-extrabold text-white mb-1">
            {pickText(lang, 'طلبات الانضمام', 'Join Requests')}
          </h2>
          <p className="text-sm text-[#A1A1AA]">
            {pickText(
              lang,
              'أي مستخدم يسجل دخوله للمرة الأولى يصل طلبه هنا فوراً لتحديد رتبته وأقسامه وصلاحياته ونقاطه.',
              'New signups appear here so admins can assign roles, departments, permissions, and starting points.'
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#0F0F13] border border-white/[0.08] self-start">
          {(
            [
              { id: 'pending', label: pickText(lang, 'قيد الانتظار', 'Pending') },
              { id: 'approved', label: pickText(lang, 'المعتمدة', 'Approved') },
              { id: 'rejected', label: pickText(lang, 'المرفوضة', 'Rejected') },
              { id: 'suspended', label: pickText(lang, 'موقوفون', 'Suspended') },
              { id: 'banned', label: pickText(lang, 'محظورون', 'Banned') },
            ] as const
          ).map((item) => {
            const count = joinRequests.filter((r) => r.status === item.id).length;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  tab === item.id
                    ? 'bg-[#14141A] text-white border border-white/[0.12]'
                    : 'text-[#A1A1AA] hover:text-white border border-transparent'
                }`}
              >
                {item.label} <span className="font-mono tabular-nums opacity-75">({count})</span>
              </button>
            );
          })}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="sagb-panel rounded-xl p-12 text-center">
          <p className="text-base font-bold text-white mb-1">
            {tab === 'pending'
              ? pickText(lang, 'لا توجد طلبات انضمام جديدة حالياً', 'No pending join requests')
              : pickText(lang, 'لا توجد سجلات ضمن هذه الحالة', 'No records in this status')}
          </p>
          <p className="text-sm text-[#A1A1AA]">
            {pickText(
              lang,
              'ستظهر هنا طلبات الأعضاء الجدد تلقائياً فور تسجيل دخولهم عبر البوابة.',
              'New member requests will appear here automatically after they sign up.'
            )}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((req) => (
            <RequestApprovalCard
              key={req.uid}
              req={req}
              onModerate={(r, action) =>
                setModerationState({
                  target: {
                    uid: r.uid,
                    displayName: r.displayName,
                    email: r.email,
                    title: r.title,
                    photoURL: r.photoURL,
                    approvalStatus: r.status,
                    moderationReason: r.adminNote,
                  },
                  initialAction: action,
                })
              }
            />
          ))}
        </div>
      )}

      <AdminMemberModerationModal
        target={moderationState?.target || null}
        initialAction={moderationState?.initialAction}
        onClose={() => setModerationState(null)}
      />
    </div>
  );
};
