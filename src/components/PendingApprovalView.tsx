import React, { useEffect, useState } from 'react';
import { Ban, Clock, LogOut, RefreshCw, Send, ShieldAlert, XCircle } from 'lucide-react';
import { usePortal } from '../context/PortalContext';
import { departmentCopy, formatPortalDateTime, pickText, useLang } from '../lib/i18n';
import { isSuspensionActive } from '../lib/memberModeration';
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

  const isSuspended = currentUser.approvalStatus === 'suspended';
  const isBanned = currentUser.approvalStatus === 'banned';
  const isRejected = currentUser.approvalStatus === 'rejected';
  const isRestricted = isSuspended || isBanned;
  const suspensionStillActive =
    isSuspended && isSuspensionActive(currentUser.approvalStatus, currentUser.suspendedUntil);
  const displayedPhone = currentUser.phone || myJoinRequest?.phone;
  const displayedDept = currentUser.requestedDepartmentId || myJoinRequest?.requestedDepartmentId;
  const displayedSecondaryDept =
    currentUser.secondaryDepartmentId || myJoinRequest?.secondaryDepartmentId;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isRestricted) return;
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
      className="min-h-screen bg-[var(--bg)] text-[var(--text)] flex items-center justify-center p-4 sm:p-6"
    >
      <div className="max-w-lg w-full sagb-panel rounded-2xl overflow-hidden">
        <div
          className={`h-1.5 w-full ${
            isBanned
              ? 'bg-red-600'
              : isSuspended
              ? 'bg-amber-500'
              : isRejected
              ? 'bg-red-500'
              : 'bg-[#630404]'
          }`}
        />
        <div className="p-6 sm:p-8 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <BrandLogo
                logoUrl={resolvedLogoUrl}
                logoMark={branding.logoMark}
                siteName={branding.siteName}
                size="md"
              />
              <span className="text-lg font-extrabold text-[var(--text)]">{branding.siteName}</span>
            </div>
            <div className="flex items-center gap-2">
              <LanguageToggle variant="compact" />
              <ThemeToggle variant="compact" />
              <button
                type="button"
                onClick={() => void logout()}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-muted)] hover:text-[var(--text)] cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>{pickText(lang, 'تسجيل الخروج', 'Sign Out')}</span>
              </button>
            </div>
          </div>

          <div className="p-4 rounded-xl bg-[var(--hover-bg)] border border-[var(--border-subtle)] space-y-3">
            <div className="flex items-center gap-4">
              <Avatar name={currentUser.displayName} src={currentUser.photoURL} size="lg" />
              <div className="min-w-0">
                <div className="text-base font-extrabold text-[var(--text)] leading-relaxed py-0.5 truncate">
                  {currentUser.displayName}
                </div>
                <div className="text-xs text-[var(--text-muted)] truncate font-mono" dir="ltr">
                  {currentUser.email ||
                    myJoinRequest?.email ||
                    pickText(lang, 'حساب مسجّل عبر بوابة ساجب', 'Registered via SAGB Portal')}
                </div>
                <div
                  className={`inline-flex items-center gap-1.5 text-xs font-bold mt-1.5 ${
                    isBanned || isRejected
                      ? 'text-red-500'
                      : 'text-amber-600'
                  }`}
                >
                  {isBanned ? (
                    <Ban className="w-3.5 h-3.5" />
                  ) : isSuspended ? (
                    <ShieldAlert className="w-3.5 h-3.5" />
                  ) : isRejected ? (
                    <XCircle className="w-3.5 h-3.5" />
                  ) : (
                    <Clock className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {isBanned
                      ? pickText(lang, 'الحساب محظور نهائياً', 'Account permanently banned')
                      : isSuspended
                      ? pickText(lang, 'الحساب موقوف مؤقتاً', 'Account temporarily suspended')
                      : isRejected
                      ? pickText(lang, 'تم رفض طلب الانضمام', 'Join request rejected')
                      : pickText(lang, 'طلب الانضمام قيد المراجعة', 'Join request under review')}
                  </span>
                </div>
              </div>
            </div>
            {!isRestricted && (displayedPhone || displayedDept) && (
              <div className="pt-3 border-t border-[var(--border-subtle)] grid sm:grid-cols-2 gap-2 text-xs text-[var(--text-muted)]">
                {displayedPhone && (
                  <div>
                    <span>{pickText(lang, 'الهاتف: ', 'Phone: ')}</span>
                    <span dir="ltr" className="font-mono text-[var(--text)]">
                      {displayedPhone}
                    </span>
                  </div>
                )}
                {displayedDept && (
                  <div>
                    <span>
                      {pickText(lang, 'القسم المطلوب: ', 'Requested dept: ')}
                    </span>
                    <span className="font-semibold text-[var(--text)]">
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

          {isRestricted ? (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <h1 className="text-xl font-extrabold text-[var(--text)]">
                  {isBanned
                    ? pickText(
                        lang,
                        'تم حظر هذا الحساب من دخول بوابة ساجب',
                        'This account has been banned from SAGB Portal'
                      )
                    : pickText(
                        lang,
                        'تم إيقاف هذا الحساب مؤقتاً من قِبل الإدارة',
                        'This account has been temporarily suspended'
                      )}
                </h1>
                <p className="text-sm text-[var(--text-muted)] leading-relaxed">
                  {isBanned
                    ? pickText(
                        lang,
                        'لا يمكنك الوصول إلى أقسام الوكالة أو إعادة تقديم طلب انضمام. إن كنت تعتقد أن هناك خطأ، تواصل مع إدارة ساجب مباشرة.',
                        'You cannot access agency departments or submit a new join request. If you believe this is a mistake, contact SAGB management directly.'
                      )
                    : suspensionStillActive
                    ? pickText(
                        lang,
                        'تم تقييد صلاحيات وصولك مؤقتاً. ستعود إمكانية الدخول بعد رفع الإيقاف من قِبل الإدارة.',
                        'Your portal access is temporarily restricted until lifted by management.'
                      )
                    : pickText(
                        lang,
                        'انتهت المدة المحددة للإيقاف المؤقت. يمكنك التواصل مع الإدارة لإعادة تفعيل الحساب.',
                        'The scheduled suspension period has elapsed. Please contact management to restore access.'
                      )}
                </p>
              </div>

              {(currentUser.moderationReason || (isSuspended && currentUser.suspendedUntil)) && (
                <div className="p-4 rounded-xl bg-[var(--hover-bg)] border border-[var(--border)] space-y-2.5 text-sm">
                  {currentUser.moderationReason && (
                    <div>
                      <div className="text-xs font-bold text-[var(--text-muted)] mb-1">
                        {pickText(lang, 'السبب المسجل:', 'Recorded Reason:')}
                      </div>
                      <p className="text-[var(--text)] leading-relaxed">{currentUser.moderationReason}</p>
                    </div>
                  )}
                  {isSuspended && currentUser.suspendedUntil && (
                    <div className="pt-2 border-t border-[var(--border-subtle)] flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-[var(--text-muted)]">
                        {pickText(lang, 'ينتهي الإيقاف في:', 'Suspension ends:')}
                      </span>
                      <span dir="ltr" className="font-mono font-bold text-[var(--text)] tabular-nums">
                        {formatPortalDateTime(currentUser.suspendedUntil, lang)}
                      </span>
                    </div>
                  )}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => void logout()}
                  className="sagb-btn-red sagb-btn-sheen flex-1 inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg text-white text-sm font-bold cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                  <span>{pickText(lang, 'تسجيل الخروج', 'Sign Out')}</span>
                </button>
                <button
                  type="button"
                  disabled={cooldownSec > 0 || refreshing}
                  onClick={() => void handleRefresh()}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[var(--surface)] hover:bg-[var(--hover-bg)] border border-[var(--border)] disabled:opacity-55 disabled:cursor-not-allowed text-[var(--text)] text-sm font-semibold cursor-pointer transition-colors"
                >
                  <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
                  <span className="tabular-nums">
                    {cooldownSec > 0
                      ? pickText(lang, `تحقق بعد ${cooldownSec}ث`, `Check in ${cooldownSec}s`)
                      : pickText(lang, 'تحديث الحالة', 'Refresh Status')}
                  </span>
                </button>
              </div>
            </div>
          ) : (
            <>
          <div className="space-y-1.5">
            <h1 className="text-xl font-extrabold text-[var(--text)]">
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
            <p className="text-sm text-[var(--text-muted)] leading-relaxed">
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
            </>
          )}
        </div>
      </div>
    </div>
  );
};
