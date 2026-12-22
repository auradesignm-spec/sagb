import React, { useEffect, useState } from 'react';
import { Clock, LogOut, RefreshCw, Send, XCircle } from 'lucide-react';
import { usePortal } from '../context/PortalContext';
import { departmentCopy, pickText, useLang } from '../lib/i18n';
import { departmentLabelArabic } from '../lib/onboarding';
import { joinRequestUpdateSchema } from '../lib/validation';
import { Avatar } from './Avatar';
import { BrandLogo } from './BrandLogo';
import { LanguageToggle } from './LanguageToggle';
import { ThemeToggle } from './ThemeToggle';

export const PendingApprovalView: React.FC = () => {
  const { branding, resolvedLogoUrl, currentUser, myJoinRequest, updateMyJoinRequest, refreshWorkspace, logout } =
    usePortal();
  const lang = useLang();
  const isEn = lang === 'en';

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
      setError(
        parsed.error.issues[0]?.message ||
          pickText(lang, 'تحقق من الحقول المطلوبة.', 'Please check the required fields.')
      );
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
      dir={isEn ? 'ltr' : 'rtl'}
      className="min-h-screen bg-[#070709] text-white flex items-center justify-center p-6"
    >
      <div className="max-w-lg w-full sagb-panel rounded-2xl overflow-hidden">
        <div
          className={`h-1.5 w-full ${isRejected ? 'bg-red-500' : 'bg-[#630404]'}`}
        />
        <div className="p-8 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <BrandLogo
                logoUrl={resolvedLogoUrl}
                logoMark={branding.logoMark}
                siteName={branding.siteName}
                size="md"
              />
              <span className="text-lg font-extrabold">{branding.siteName}</span>
            </div>
            <div className="flex items-center gap-2">
              <LanguageToggle variant="compact" />
              <ThemeToggle variant="compact" />
              <button
                type="button"
                onClick={() => void logout()}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-400 hover:text-white cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>{pickText(lang, 'تسجيل الخروج', 'Sign Out')}</span>
              </button>
            </div>
          </div>

          <div className="p-4 rounded-xl bg-[#0F0F13] border border-white/[0.08] space-y-3">
            <div className="flex items-center gap-4">
              <Avatar name={currentUser.displayName} src={currentUser.photoURL} size="lg" />
              <div className="min-w-0">
                <div className="text-base font-extrabold text-white leading-relaxed py-0.5 truncate">
                  {currentUser.displayName}
                </div>
                <div className="text-xs text-[#A1A1AA] truncate font-mono" dir="ltr">
                  {currentUser.email ||
                    myJoinRequest?.email ||
                    pickText(lang, 'حساب مسجّل عبر بوابة ساجب', 'Registered via SAGB Portal')}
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
                  <span>
                    {isRejected
                      ? pickText(lang, 'تم رفض طلب الانضمام', 'Join request rejected')
                      : pickText(lang, 'طلب الانضمام قيد المراجعة', 'Join request under review')}
                  </span>
                </div>
              </div>
            </div>
            {(displayedPhone || displayedDept) && (
              <div className="pt-3 border-t border-white/[0.06] grid sm:grid-cols-2 gap-2 text-xs text-zinc-300">
                {displayedPhone && (
                  <div>
                    <span className="text-zinc-500">{pickText(lang, 'الهاتف: ', 'Phone: ')}</span>
                    <span dir="ltr" className="font-mono text-white">
                      {displayedPhone}
                    </span>
                  </div>
                )}
                {displayedDept && (
                  <div>
                    <span className="text-zinc-500">
                      {pickText(lang, 'القسم المطلوب: ', 'Requested dept: ')}
                    </span>
                    <span className="font-semibold text-white">
                      {departmentCopy(displayedDept, lang, departmentLabelArabic(displayedDept), '').name}
                      {displayedSecondaryDept
                        ? ` · (${
                            departmentCopy(
                              displayedSecondaryDept,
                              lang,
                              departmentLabelArabic(displayedSecondaryDept),
                              ''
                            ).name
                          })`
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
                ? pickText(
                    lang,
                    'يمكنك تحديث بياناتك وإعادة إرسال الطلب',
                    'Update your details and resubmit'
                  )
                : pickText(
                    lang,
                    'وصل طلب انضمامك إلى إدارة ساجب',
                    'Your request has reached SAGB Management'
                  )}
            </h1>
            <p className="text-sm text-[#A1A1AA] leading-relaxed">
              {isRejected
                ? myJoinRequest?.adminNote ||
                  pickText(
                    lang,
                    'تم رفض الطلب السابق. عدّل المسمى الوظيفي أو أضف رسالة توضيحية لإعادة المراجعة.',
                    'Your previous request was rejected. Update your title or add a short note to resubmit.'
                  )
                : pickText(
                    lang,
                    'سيقوم الأدمن بمراجعة حسابك وتحديد رتبتك، الأقسام المسموح بها، ونقاطك الابتدائية. ستفتح البوابة تلقائياً فور الاعتماد.',
                    'An admin will review your account and assign your role, departments, and starting points. Access unlocks automatically upon approval.'
                  )}
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="jr-title" className="block text-xs font-semibold text-zinc-300 mb-1.5">
                {pickText(lang, 'المسمى الوظيفي المطلوب', 'Requested Job Title')}
              </label>
              <input
                id="jr-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={pickText(
                  lang,
                  'مثال: مصمم جرافيك / أخصائي محتوى',
                  'e.g., Graphic Designer / Content Specialist'
                )}
                className="w-full px-4 py-2.5 rounded-lg bg-[#0F0F13] border border-white/[0.1] text-sm text-white placeholder:text-zinc-500 focus:border-[#630404]"
                required
              />
            </div>
            <div>
              <label htmlFor="jr-note" className="block text-xs font-semibold text-zinc-300 mb-1.5">
                {pickText(lang, 'ملاحظة قصيرة للإدارة (اختياري)', 'Short Note to Admin (optional)')}
              </label>
              <textarea
                id="jr-note"
                rows={3}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={pickText(
                  lang,
                  'اذكر القسم الذي ترغب بالانضمام إليه أو نبذة سريعة...',
                  'Share the department you want to join or a brief intro...'
                )}
                className="w-full px-4 py-2.5 rounded-lg bg-[#0F0F13] border border-white/[0.1] text-sm text-white placeholder:text-zinc-500 focus:border-[#630404] resize-none"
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
                className="sagb-btn-red sagb-btn-sheen sagb-cta-glow flex-1 inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg disabled:opacity-60 text-white text-sm font-bold cursor-pointer"
              >
                <Send className="w-4 h-4" />
                <span>
                  {isRejected
                    ? pickText(lang, 'إعادة إرسال الطلب', 'Resubmit Request')
                    : pickText(lang, 'تحديث بيانات الطلب', 'Update Request')}
                </span>
              </button>
              <button
                type="button"
                disabled={cooldownSec > 0 || refreshing}
                onClick={() => void handleRefresh()}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#0F0F13] hover:bg-[#1C1C24] border border-white/[0.1] disabled:opacity-55 disabled:cursor-not-allowed text-zinc-200 text-sm font-semibold cursor-pointer transition-colors"
              >
                <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
                <span>
                  {cooldownSec > 0
                    ? pickText(lang, `تحقق بعد ${cooldownSec}ث`, `Check in ${cooldownSec}s`)
                    : pickText(lang, 'تحقق الآن', 'Check Now')}
                </span>
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};
