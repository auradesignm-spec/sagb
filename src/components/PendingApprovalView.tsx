import React, { useEffect, useState } from 'react';
import { Clock, LogOut, RefreshCw, Send, XCircle } from 'lucide-react';
import { usePortal } from '../context/PortalContext';
import { departmentLabelArabic } from '../lib/onboarding';
import { joinRequestUpdateSchema } from '../lib/validation';
import { Avatar } from './Avatar';
import { BrandLogo } from './BrandLogo';
import { ThemeToggle } from './ThemeToggle';

export const PendingApprovalView: React.FC = () => {
  const { branding, resolvedLogoUrl, currentUser, myJoinRequest, updateMyJoinRequest, refreshWorkspace, logout } =
    usePortal();

  const [title, setTitle] = useState(myJoinRequest?.title || currentUser?.title || '');
  const [note, setNote] = useState(myJoinRequest?.note || '');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [cooldownSec, setCooldownSec] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const isCoolingDown = cooldownSec > 0;

  useEffect(() => {
    if (!isCoolingDown) return;
    const timer = window.setInterval(() => {
      setCooldownSec((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isCoolingDown]);

  if (!currentUser) return null;

  const isRejected = currentUser.approvalStatus === 'rejected';
  const displayedPhone = currentUser.phone || myJoinRequest?.phone;
  const displayedDept = currentUser.requestedDepartmentId || myJoinRequest?.requestedDepartmentId;
  const displayedSecondaryDept =
    currentUser.secondaryDepartmentId || myJoinRequest?.secondaryDepartmentId;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const parsed = joinRequestUpdateSchema.safeParse({ title, note });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message || 'تحقق من الحقول المطلوبة.');
      return;
    }
    setSaving(true);
    await updateMyJoinRequest(parsed.data.title, parsed.data.note);
    setSaving(false);
  };

  const handleRefresh = async () => {
    if (cooldownSec > 0 || refreshing) return;
    setRefreshing(true);
    setCooldownSec(10);
    try {
      await refreshWorkspace();
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <div
      dir="rtl"
      className="min-h-screen bg-[#070709] text-white flex items-center justify-center p-6"
    >
      <div className="max-w-lg w-full sagb-panel rounded-2xl overflow-hidden">
        <div
          className={`h-1.5 w-full ${isRejected ? 'bg-red-500' : 'bg-[#E50914]'}`}
        />
        <div className="p-8 space-y-6">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <BrandLogo
                logoUrl={resolvedLogoUrl}
                logoMark={branding.logoMark}
                siteName={branding.siteName}
                size="md"
              />
              <span className="text-lg font-extrabold">{branding.siteName}</span>
            </div>
            <div className="flex items-center gap-3">
              <ThemeToggle variant="compact" />
              <button
                type="button"
                onClick={() => void logout()}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-400 hover:text-white cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>تسجيل الخروج</span>
              </button>
            </div>
          </div>

          <div className="p-4 rounded-xl bg-[#0F0F13] border border-white/[0.08] space-y-3">
            <div className="flex items-center gap-4">
              <Avatar name={currentUser.displayName} src={currentUser.photoURL} size="lg" />
              <div className="min-w-0">
                <div className="text-base font-extrabold text-white truncate">
                  {currentUser.displayName}
                </div>
                <div className="text-xs text-[#A1A1AA] truncate font-mono" dir="ltr">
                  {currentUser.email || myJoinRequest?.email || 'حساب مسجّل عبر بوابة ساجب'}
                </div>
                <div
                  className={`inline-flex items-center gap-1.5 text-xs font-bold mt-1.5 ${
                    isRejected ? 'text-red-400' : 'text-amber-400'
                  }`}
                >
                  {isRejected ? (
                    <XCircle className="w-3.5 h-3.5" />
                  ) : (
                    <Clock className="w-3.5 h-3.5" />
                  )}
                  <span>{isRejected ? 'تم رفض طلب الانضمام' : 'طلب الانضمام قيد المراجعة'}</span>
                </div>
              </div>
            </div>
            {(displayedPhone || displayedDept) && (
              <div className="pt-3 border-t border-white/[0.06] grid sm:grid-cols-2 gap-2 text-xs text-zinc-300">
                {displayedPhone && (
                  <div>
                    <span className="text-zinc-500">الهاتف: </span>
                    <span dir="ltr" className="font-mono text-white">
                      {displayedPhone}
                    </span>
                  </div>
                )}
                {displayedDept && (
                  <div>
                    <span className="text-zinc-500">القسم المطلوب: </span>
                    <span className="font-semibold text-white">
                      {departmentLabelArabic(displayedDept)}
                      {displayedSecondaryDept
                        ? ` · (${departmentLabelArabic(displayedSecondaryDept)})`
                        : ''}
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <h1 className="text-xl font-extrabold text-white">
              {isRejected
                ? 'يمكنك تحديث بياناتك وإعادة إرسال الطلب'
                : 'وصل طلب انضمامك إلى إدارة ساجب'}
            </h1>
            <p className="text-sm text-[#A1A1AA] leading-relaxed">
              {isRejected
                ? myJoinRequest?.adminNote ||
                  'تم رفض الطلب السابق. عدّل المسمى الوظيفي أو أضف رسالة توضيحية لإعادة المراجعة.'
                : 'سيقوم الأدمن بمراجعة حسابك وتحديد رتبتك، الأقسام المسموح بها، ونقاطك الابتدائية. ستفتح البوابة تلقائياً فور الاعتماد.'}
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="jr-title" className="block text-xs font-semibold text-zinc-300 mb-1.5">
                المسمى الوظيفي المطلوب
              </label>
              <input
                id="jr-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="مثال: مصمم جرافيك / أخصائي محتوى"
                className="w-full px-4 py-2.5 rounded-lg bg-[#0F0F13] border border-white/[0.1] text-sm text-white placeholder:text-zinc-500 focus:border-[#E50914]"
                required
              />
            </div>
            <div>
              <label htmlFor="jr-note" className="block text-xs font-semibold text-zinc-300 mb-1.5">
                ملاحظة قصيرة للإدارة (اختياري)
              </label>
              <textarea
                id="jr-note"
                rows={3}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="اذكر القسم الذي ترغب بالانضمام إليه أو نبذة سريعة..."
                className="w-full px-4 py-2.5 rounded-lg bg-[#0F0F13] border border-white/[0.1] text-sm text-white placeholder:text-zinc-500 focus:border-[#E50914] resize-none"
              />
            </div>
            {error && (
              <div role="alert" className="text-xs text-red-400">
                {error}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="submit"
                disabled={saving}
                className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-[#E50914] hover:bg-[#FF1E2D] disabled:opacity-60 text-white text-sm font-bold sagb-cta-glow cursor-pointer transition-colors"
              >
                <Send className="w-4 h-4" />
                <span>{isRejected ? 'إعادة إرسال الطلب' : 'تحديث بيانات الطلب'}</span>
              </button>
              <button
                type="button"
                disabled={cooldownSec > 0 || refreshing}
                onClick={() => void handleRefresh()}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#0F0F13] hover:bg-[#1C1C24] border border-white/[0.1] disabled:opacity-55 disabled:cursor-not-allowed text-zinc-200 text-sm font-semibold cursor-pointer transition-colors"
              >
                <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
                <span>
                  {cooldownSec > 0 ? `تحقق بعد ${cooldownSec}ث` : 'تحقق الآن'}
                </span>
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};
