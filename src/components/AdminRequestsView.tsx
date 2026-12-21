import React, { useState } from 'react';
import { Check, Crown, Lock, UserCheck, X } from 'lucide-react';
import { usePortal } from '../context/PortalContext';
import { departmentLabelArabic } from '../lib/onboarding';
import { formatArabicDateTime, isAdminUser } from '../lib/rbac';
import { approveJoinRequestSchema } from '../lib/validation';
import type { ApprovalStatus, DepartmentSlug, JoinRequest, UserRole } from '../types/sagb';
import { Avatar } from './Avatar';

const RequestApprovalCard: React.FC<{ req: JoinRequest }> = ({ req }) => {
  const { departments, approveJoinRequest, rejectJoinRequest } = usePortal();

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
      if (role !== 'admin') {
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
          <Avatar name={req.displayName} src={req.photoURL} size="md" />
          <div className="min-w-0">
            <h3 className="text-base font-extrabold text-white truncate">{req.displayName}</h3>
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
              · <span className="tabular-nums">{formatArabicDateTime(req.createdAt)}</span>
            </div>
            {req.requestedDepartmentId && (
              <div className="text-xs font-semibold text-amber-300 mt-1">
                القسم المطلوب: {departmentLabelArabic(req.requestedDepartmentId)}
                {req.secondaryDepartmentId
                  ? ` · تفضيل ثانوي: ${departmentLabelArabic(req.secondaryDepartmentId)}`
                  : ''}
              </div>
            )}
          </div>
        </div>
        <span className="text-xs font-bold text-amber-400 shrink-0">
          {req.onboardingCompleted ? 'مكتمل التسجيل · بانتظار الاعتماد' : 'بانتظار استكمال التسجيل'}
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
                الرتبة / المسمى الوظيفي
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full px-3.5 py-2 rounded-lg bg-[#0F0F13] border border-white/[0.1] text-sm text-white focus:border-[#E50914]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-zinc-300 mb-1.5">
                الصلاحية (الدور)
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
                className="w-full px-3.5 py-2 rounded-lg bg-[#0F0F13] border border-white/[0.1] text-sm text-white focus:border-[#E50914]"
              >
                <option value="member">عضو</option>
                <option value="head">مدير قسم</option>
                <option value="admin">أدمن (كامل الصلاحيات)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-zinc-300 mb-1.5">
                النقاط الابتدائية
              </label>
              <input
                type="number"
                min={0}
                max={5000}
                value={initialPoints}
                onChange={(e) => setInitialPoints(e.target.value)}
                className="w-full px-3.5 py-2 rounded-lg bg-[#0F0F13] border border-white/[0.1] text-sm font-mono tabular-nums text-white focus:border-[#E50914]"
              />
            </div>
          </div>

          {role !== 'admin' && (
            <div className="space-y-2">
              <div className="text-xs font-semibold text-zinc-300">الأقسام المصرح بدخولها</div>
              <div className="grid sm:grid-cols-3 gap-2.5">
                {departments.map((dept) => {
                  const checked = selectedDepts.includes(dept.id);
                  const isHead = headDepts.includes(dept.id);
                  return (
                    <div
                      key={dept.id}
                      className={`p-3 rounded-lg border transition-colors ${
                        checked
                          ? 'bg-[#E50914]/10 border-[#E50914]/45'
                          : 'bg-[#0F0F13] border-white/[0.08]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => toggleDept(dept.id)}
                        className="w-full flex items-center justify-between text-right text-sm font-bold text-white cursor-pointer"
                      >
                        <span>{dept.name}</span>
                        <span
                          className={`w-4 h-4 rounded border flex items-center justify-center ${
                            checked
                              ? 'bg-[#E50914] border-[#E50914] text-white'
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
                          <span>{isHead ? 'مدير هذا القسم' : 'تعيين كمدير للقسم'}</span>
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
              ملاحظة ترحيبية أو سبب الرفض (اختياري)
            </label>
            <input
              type="text"
              value={adminNote}
              onChange={(e) => setAdminNote(e.target.value)}
              placeholder="تظهر للمتقدم ضمن إشعار الاعتماد أو الرفض..."
              className="w-full px-3.5 py-2 rounded-lg bg-[#0F0F13] border border-white/[0.1] text-sm text-white placeholder:text-zinc-500 focus:border-[#E50914]"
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
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-[#E50914] hover:bg-[#FF1E2D] disabled:opacity-60 text-white text-sm font-bold sagb-cta-glow cursor-pointer transition-colors"
            >
              <UserCheck className="w-4 h-4" />
              <span>اعتماد وتفعيل الحساب</span>
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleReject()}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-white/[0.06] hover:bg-red-500/20 text-zinc-300 hover:text-red-300 text-sm font-semibold cursor-pointer transition-colors"
            >
              <X className="w-4 h-4" />
              <span>رفض الطلب</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="text-sm text-[#A1A1AA]">
          الحالة:{' '}
          <span
            className={`font-bold ${
              req.status === 'approved' ? 'text-emerald-400' : 'text-red-400'
            }`}
          >
            {req.status === 'approved' ? 'معتمد' : 'مرفوض'}
          </span>
          {req.reviewedBy && ` · بواسطة ${req.reviewedBy}`}
          {req.adminNote && <p className="mt-1.5 text-zinc-300">{req.adminNote}</p>}
        </div>
      )}
    </article>
  );
};

export const AdminRequestsView: React.FC = () => {
  const { currentUser, joinRequests } = usePortal();
  const [tab, setTab] = useState<ApprovalStatus>('pending');

  if (!isAdminUser(currentUser)) {
    return (
      <div className="sagb-panel rounded-xl p-12 text-center max-w-lg mx-auto my-8">
        <Lock className="w-8 h-8 mx-auto mb-3 text-zinc-500" />
        <h2 className="text-lg font-bold text-white mb-2">صفحة مخصصة للأدمن فقط</h2>
        <p className="text-sm text-[#A1A1AA]">
          لا يملك حسابك صلاحية مراجعة أو اعتماد طلبات الانضمام.
        </p>
      </div>
    );
  }

  const filtered = joinRequests.filter((r) => r.status === tab);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl sm:text-3xl font-extrabold text-white mb-1">
            طلبات الانضمام
          </h2>
          <p className="text-sm text-[#A1A1AA]">
            أي مستخدم يسجل دخوله للمرة الأولى يصل طلبه هنا فوراً لتحديد رتبته وأقسامه وصلاحياته ونقاطه.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-lg bg-[#0F0F13] border border-white/[0.08] self-start">
          {(
            [
              { id: 'pending', label: 'قيد الانتظار' },
              { id: 'approved', label: 'المعتمدة' },
              { id: 'rejected', label: 'المرفوضة' },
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
              ? 'لا توجد طلبات انضمام جديدة حالياً'
              : 'لا توجد سجلات ضمن هذه الحالة'}
          </p>
          <p className="text-sm text-[#A1A1AA]">
            ستظهر هنا طلبات الأعضاء الجدد تلقائياً فور تسجيل دخولهم عبر البوابة.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((req) => (
            <RequestApprovalCard key={req.uid} req={req} />
          ))}
        </div>
      )}
    </div>
  );
};
