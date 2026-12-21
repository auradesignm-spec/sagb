import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { Building2, Check, LogOut, Mail, Phone, ShieldCheck, UserCheck } from 'lucide-react';
import { usePortal } from '../context/PortalContext';
import { pickText, useLang } from '../lib/i18n';
import {
  COUNTRY_DIAL_OPTIONS,
  DEPARTMENT_OPTIONS,
  countNameParts,
  onboardingSubmissionSchema,
  splitStoredPhone,
} from '../lib/onboarding';
import type { DepartmentSlug } from '../types/sagb';
import { Avatar } from './Avatar';
import { BrandLogo } from './BrandLogo';
import { LanguageToggle } from './LanguageToggle';
import { ThemeToggle } from './ThemeToggle';

export const OnboardingView: React.FC = () => {
  const { branding, resolvedLogoUrl, currentUser, myJoinRequest, authEmail, authEmailReadOnly, completeOnboarding, logout } =
    usePortal();
  const lang = useLang();
  const isEn = lang === 'en';

  const initialPhone = useMemo(
    () =>
      splitStoredPhone(
        currentUser?.phone || myJoinRequest?.phone || '',
        currentUser?.phoneCountryCode || myJoinRequest?.phoneCountryCode || ''
      ),
    [currentUser?.phone, currentUser?.phoneCountryCode, myJoinRequest?.phone, myJoinRequest?.phoneCountryCode]
  );

  const [fullName, setFullName] = useState(
    myJoinRequest?.displayName || currentUser?.displayName || ''
  );
  const [email, setEmail] = useState(authEmail || myJoinRequest?.email || '');
  const [phoneCountryCode, setPhoneCountryCode] = useState(initialPhone.dialCode);
  const [phoneLocal, setPhoneLocal] = useState(initialPhone.localNumber);
  const [requestedDepartmentId, setRequestedDepartmentId] = useState<DepartmentSlug | ''>(
    currentUser?.requestedDepartmentId || myJoinRequest?.requestedDepartmentId || ''
  );
  const [secondaryDepartmentId, setSecondaryDepartmentId] = useState<DepartmentSlug | ''>(
    currentUser?.secondaryDepartmentId || myJoinRequest?.secondaryDepartmentId || ''
  );
  const [fieldError, setFieldError] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);

  if (!currentUser) return null;

  const namePartsCount = countNameParts(fullName);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFieldError('');

    const finalEmail = authEmailReadOnly ? authEmail : email;
    const parsed = onboardingSubmissionSchema.safeParse({
      fullName,
      email: finalEmail,
      phoneCountryCode,
      phoneLocal,
      requestedDepartmentId,
      secondaryDepartmentId,
    });

    if (!parsed.success) {
      setFieldError(
        parsed.error.issues[0]?.message ||
          pickText(lang, 'يرجى التحقق من جميع الحقول المطلوبة.', 'Please check all required fields.')
      );
      return;
    }

    setSubmitting(true);
    const result = await completeOnboarding({
      fullName: parsed.data.fullName,
      email: parsed.data.email,
      phoneCountryCode: parsed.data.phoneCountryCode,
      phoneLocal: parsed.data.phoneLocal,
      requestedDepartmentId: parsed.data.requestedDepartmentId,
      secondaryDepartmentId: parsed.data.secondaryDepartmentId || '',
    });
    setSubmitting(false);

    if (!result.ok) {
      setFieldError(
        result.error ||
          pickText(lang, 'تعذّر إرسال البيانات. يرجى المحاولة مجدداً.', 'Failed to submit details. Please try again.')
      );
    }
  };

  return (
    <div
      dir={isEn ? 'ltr' : 'rtl'}
      className="min-h-screen bg-[#070709] text-white flex items-center justify-center p-4 sm:p-6"
    >
      <motion.div
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
        className="w-full max-w-2xl sagb-panel rounded-2xl overflow-hidden border border-white/[0.08]"
      >
        <div className="h-1.5 w-full bg-gradient-to-l from-[#630404] via-[#8A0B0B] to-transparent" />

        <div className="p-6 sm:p-8 space-y-6">
          {/* Header */}
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <BrandLogo
                logoUrl={resolvedLogoUrl}
                logoMark={branding.logoMark}
                siteName={branding.siteName}
                size="lg"
              />
              <div>
                <h1 className="text-xl sm:text-2xl font-extrabold text-white">
                  {pickText(lang, 'استكمال بيانات الحساب الجديد', 'Complete Your Profile')}
                </h1>
                <p className="text-xs sm:text-sm text-[#A1A1AA] mt-0.5">
                  {pickText(
                    lang,
                    `خطوة إلزامية قبل الوصول إلى أقسام بوابة ${branding.siteName} (تُراجع من قِبل الإدارة).`,
                    `Required step before accessing ${branding.siteName} departments (reviewed by Admin).`
                  )}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0 pt-1">
              <LanguageToggle variant="compact" />
              <ThemeToggle variant="compact" />
              <button
                type="button"
                onClick={() => void logout()}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-400 hover:text-white cursor-pointer shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>{pickText(lang, 'خروج', 'Sign Out')}</span>
              </button>
            </div>
          </div>

          {/* Account Preview */}
          <div className="flex items-center gap-3.5 p-3.5 rounded-xl bg-[#0F0F13] border border-white/[0.08]">
            <Avatar name={fullName || currentUser.displayName} src={currentUser.photoURL} size="md" />
            <div className="min-w-0 flex-1">
              <div className="text-sm font-bold text-white truncate">
                {fullName || currentUser.displayName}
              </div>
              <div className="text-xs text-[#A1A1AA] truncate flex items-center gap-1.5 mt-0.5">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span dir="ltr" className="truncate font-mono">
                  {authEmail || email || pickText(lang, 'بانتظار إدخال البريد الإلكتروني', 'Waiting for email')}
                </span>
              </div>
            </div>
            <span className="text-[11px] font-bold text-amber-400 shrink-0">
              {pickText(lang, 'تسجيل أول مرة', 'First-time setup')}
            </span>
          </div>

          <form onSubmit={handleSubmit} className="space-y-5" noValidate>
            {/* 1. Triple Name */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label
                  htmlFor="onb-fullname"
                  className="text-sm font-semibold text-zinc-200 flex items-center gap-1.5"
                >
                  <UserCheck className="w-4 h-4 text-[#630404]" />
                  <span>{pickText(lang, 'الاسم الثلاثي الكامل', 'Full Name (3 parts)')}</span>
                  <span className="text-[#8A0B0B]">*</span>
                </label>
                <span
                  className={`text-[11px] font-mono tabular-nums ${
                    namePartsCount >= 3 ? 'text-emerald-400' : 'text-zinc-500'
                  }`}
                >
                  {pickText(lang, `${namePartsCount}/3 مقاطع`, `${namePartsCount}/3 parts`)}
                </span>
              </div>
              <input
                id="onb-fullname"
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder={pickText(lang, 'مثال: قصي نبيل نبراوي', 'e.g., Qusay Nabil Nabrawi')}
                maxLength={80}
                className="w-full px-4 py-2.5 rounded-lg bg-[#0F0F13] border border-white/[0.1] text-sm text-white placeholder:text-zinc-500 focus:border-[#630404] transition-colors"
                required
              />
            </div>

            {/* 2. Email */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label
                  htmlFor="onb-email"
                  className="text-sm font-semibold text-zinc-200 flex items-center gap-1.5"
                >
                  <Mail className="w-4 h-4 text-[#630404]" />
                  <span>{pickText(lang, 'البريد الإلكتروني', 'Email Address')}</span>
                  <span className="text-[#8A0B0B]">*</span>
                </label>
                {authEmailReadOnly && (
                  <span className="text-[11px] font-semibold text-emerald-400">
                    {pickText(lang, 'متزامن مع مزوّد الدخول', 'Synced with sign-in provider')}
                  </span>
                )}
              </div>
              <input
                id="onb-email"
                type="email"
                dir="ltr"
                value={authEmailReadOnly ? authEmail : email}
                readOnly={authEmailReadOnly}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@sagb.agency"
                className={`w-full px-4 py-2.5 rounded-lg border text-sm ${
                  isEn ? 'text-left' : 'text-right'
                } font-mono transition-colors ${
                  authEmailReadOnly
                    ? 'bg-[#0B0B0E] border-white/[0.06] text-zinc-300 cursor-not-allowed'
                    : 'bg-[#0F0F13] border-white/[0.1] text-white placeholder:text-zinc-500 focus:border-[#630404]'
                }`}
                required
              />
            </div>

            {/* 3. Phone Number */}
            <div>
              <label
                htmlFor="onb-phone"
                className="text-sm font-semibold text-zinc-200 flex items-center gap-1.5 mb-1.5"
              >
                <Phone className="w-4 h-4 text-[#630404]" />
                <span>{pickText(lang, 'رقم الهاتف للتواصل', 'Contact Phone Number')}</span>
                <span className="text-[#8A0B0B]">*</span>
              </label>
              <div className="grid grid-cols-12 gap-2.5">
                <div className="col-span-5 sm:col-span-4">
                  <select
                    aria-label={pickText(lang, 'رمز الدولة', 'Country code')}
                    value={phoneCountryCode}
                    onChange={(e) => setPhoneCountryCode(e.target.value)}
                    className="w-full h-full px-3 py-2.5 rounded-lg bg-[#0F0F13] border border-white/[0.1] text-sm text-white focus:border-[#630404] transition-colors"
                    required
                  >
                    <option value="">{pickText(lang, 'اختر رمز الدولة', 'Select code')}</option>
                    {COUNTRY_DIAL_OPTIONS.map((c) => (
                      <option key={c.code} value={c.dialCode}>
                        {isEn ? c.labelEn : c.labelAr}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="col-span-7 sm:col-span-8">
                  <input
                    id="onb-phone"
                    type="tel"
                    dir="ltr"
                    inputMode="tel"
                    value={phoneLocal}
                    onChange={(e) => setPhoneLocal(e.target.value)}
                    placeholder="50 123 4567"
                    maxLength={18}
                    className={`w-full px-4 py-2.5 rounded-lg bg-[#0F0F13] border border-white/[0.1] text-sm text-white ${
                      isEn ? 'text-left' : 'text-right'
                    } font-mono placeholder:text-zinc-500 focus:border-[#630404] transition-colors`}
                    required
                  />
                </div>
              </div>
              <p className="text-[11px] text-zinc-500 mt-1.5">
                {pickText(
                  lang,
                  'يُحفظ رقم الهاتف بشكل خاص ومشفّر ضمن صلاحياتك وصلاحيات الإدارة فقط.',
                  'Your phone number is kept private and visible only to you and admins.'
                )}
              </p>
            </div>

            {/* 4. Requested Department */}
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm font-semibold text-zinc-200 flex items-center gap-1.5">
                  <Building2 className="w-4 h-4 text-[#630404]" />
                  <span>{pickText(lang, 'القسم المطلوب (طلب انضمام / تفضيل)', 'Preferred Department')}</span>
                  <span className="text-[#8A0B0B]">*</span>
                </span>
                <span className="text-[11px] text-amber-400/90">
                  {pickText(lang, 'الصلاحية الفعلية تُعتمد من الأدمن', 'Final access approved by Admin')}
                </span>
              </div>

              <div className="grid sm:grid-cols-3 gap-2.5">
                {DEPARTMENT_OPTIONS.map((dept) => {
                  const selected = requestedDepartmentId === dept.id;
                  return (
                    <button
                      key={dept.id}
                      type="button"
                      onClick={() => {
                        setRequestedDepartmentId(dept.id);
                        if (secondaryDepartmentId === dept.id) {
                          setSecondaryDepartmentId('');
                        }
                      }}
                      className={`p-3.5 rounded-xl border ${
                        isEn ? 'text-left' : 'text-right'
                      } transition-all cursor-pointer flex flex-col gap-1 ${
                        selected
                          ? 'bg-[#630404]/15 border-[#630404] shadow-[0_0_20px_rgba(99, 4, 4,0.18)]'
                          : 'bg-[#0F0F13] border-white/[0.08] hover:border-white/[0.22]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-bold text-white">
                          {isEn ? dept.labelEn : dept.labelAr}
                        </span>
                        <span
                          className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                            selected
                              ? 'bg-[#630404] border-[#630404] text-white'
                              : 'border-white/[0.25]'
                          }`}
                        >
                          {selected && <Check className="w-2.5 h-2.5" />}
                        </span>
                      </div>
                      <span className="text-[11px] text-[#A1A1AA] leading-snug">
                        {isEn ? dept.descEn : dept.descAr}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Optional secondary preference */}
              <div>
                <label
                  htmlFor="onb-secondary-dept"
                  className="block text-xs font-medium text-zinc-400 mb-1.5"
                >
                  {pickText(lang, 'تفضيل قسم ثانوي (اختياري)', 'Secondary Department Preference (optional)')}
                </label>
                <select
                  id="onb-secondary-dept"
                  value={secondaryDepartmentId}
                  onChange={(e) => setSecondaryDepartmentId(e.target.value as DepartmentSlug | '')}
                  className="w-full px-3.5 py-2 rounded-lg bg-[#0F0F13] border border-white/[0.08] text-sm text-zinc-200 focus:border-[#630404]"
                >
                  <option value="">{pickText(lang, 'بدون تفضيل ثانوي', 'No secondary preference')}</option>
                  {DEPARTMENT_OPTIONS.filter((d) => d.id !== requestedDepartmentId).map((d) => (
                    <option key={d.id} value={d.id}>
                      {isEn ? d.labelEn : d.labelAr}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {fieldError && (
              <div
                role="alert"
                className="p-3.5 rounded-lg bg-red-500/10 border border-red-500/30 text-sm text-red-200"
              >
                {fieldError}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="sagb-btn-red sagb-btn-sheen sagb-cta-glow w-full inline-flex items-center justify-center gap-2 px-6 py-3 rounded-lg disabled:opacity-60 text-white text-sm font-bold cursor-pointer"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>
                {submitting
                  ? pickText(lang, 'جارٍ حفظ البيانات...', 'Saving details...')
                  : pickText(lang, 'إرسال طلب الانضمام للاعتماد', 'Submit Join Request')}
              </span>
            </button>
          </form>
        </div>
      </motion.div>
    </div>
  );
};
