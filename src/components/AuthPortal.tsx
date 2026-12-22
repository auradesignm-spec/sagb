import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowLeft, CheckCircle2, ExternalLink, Eye, EyeOff, ShieldCheck } from 'lucide-react';
import { usePortal } from '../context/PortalContext';
import { SEED_HERO_IMAGE } from '../data/seedData';
import { formatAuthError, type AuthErrorDisplay } from '../lib/authErrors';
import { DEFAULT_BRANDING } from '../lib/branding';
import { COUNTRY_DIAL_OPTIONS } from '../lib/onboarding';
import { loginSchema, passwordResetSchema, registerSchema } from '../lib/validation';
import { pickText, useLang } from '../lib/i18n';
import { BrandLogo } from './BrandLogo';
import { LanguageToggle } from './LanguageToggle';
import { ThemeToggle } from './ThemeToggle';

const LOGIN_BRAND_NAME = 'ساجب | SAGB';
const LOGIN_LOGO_URL = '/assets/aistudio/qqqq_4__f6d38f48.gif';

export const AuthPortal: React.FC = () => {
  const {
    branding,
    resolvedLogoUrl,
    loginWithGoogle,
    loginWithEmail,
    registerWithEmail,
    resetPasswordWithEmail,
  } = usePortal();

  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [displayName, setDisplayName] = useState('');
  const [title, setTitle] = useState('');
  const [phoneCountryCode, setPhoneCountryCode] = useState('+966');
  const [phoneLocal, setPhoneLocal] = useState('');
  const [emergencyPhoneCountryCode, setEmergencyPhoneCountryCode] = useState('+966');
  const [emergencyPhoneLocal, setEmergencyPhoneLocal] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorInfo, setErrorInfo] = useState<AuthErrorDisplay | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [resetSending, setResetSending] = useState(false);
  const [resetCooldown, setResetCooldown] = useState(0);

  useEffect(() => {
    if (resetCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setResetCooldown((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resetCooldown]);

  const lang = useLang();
  const isEn = lang === 'en';
  const authBrandName =
    branding.siteName && branding.siteName !== 'ساجب'
      ? branding.siteName
      : isEn
      ? 'SAGB | ساجب'
      : LOGIN_BRAND_NAME;
  const authLogoUrl = resolvedLogoUrl || LOGIN_LOGO_URL;

  const heroTitleText = isEn
    ? 'Lead Your Agency Departments with Precision'
    : branding.heroTitle?.trim() || DEFAULT_BRANDING.heroTitle || '';
  const loginHeadingText = isEn
    ? 'Sign in to the Portal'
    : branding.authTitle?.trim() || DEFAULT_BRANDING.authTitle || '';
  const loginSubtitleText = isEn
    ? 'Enter your credentials to access your authorized departments and permissions.'
    : branding.authSubtitle?.trim() || DEFAULT_BRANDING.authSubtitle || '';

  const setPlainError = (message: string) => {
    setErrorInfo({ message, code: null, suggestNewTab: false, showCode: false });
  };

  const handleGoogle = async () => {
    setErrorInfo(null);
    setSuccessMessage(null);
    setSubmitting(true);
    try {
      await loginWithGoogle();
    } catch (err) {
      const formatted = formatAuthError(
        err,
        'google',
        typeof window !== 'undefined' ? window.location.hostname : undefined
      );
      setErrorInfo(formatted);
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgotPassword = async () => {
    if (resetSending || submitting) return;
    setErrorInfo(null);
    setSuccessMessage(null);

    if (resetCooldown > 0) {
      setSuccessMessage(
        pickText(
          lang,
          `تم إرسال رابط إعادة التعيين مؤخراً. يمكنك إعادة المحاولة بعد ${resetCooldown} ثانية.`,
          `A reset link was just sent. You can retry in ${resetCooldown}s.`
        )
      );
      return;
    }

    const normalizedInput = email.trim().toLowerCase();
    const parsed = passwordResetSchema.safeParse({ email: normalizedInput });
    if (!parsed.success) {
      setPlainError(
        pickText(
          lang,
          'أدخل بريدك الإلكتروني أولاً لإرسال رابط إعادة تعيين كلمة المرور.',
          'Enter a valid email address first to receive a password reset link.'
        )
      );
      return;
    }

    setEmail(parsed.data.email);
    setResetSending(true);
    try {
      const { cooldownSec } = await resetPasswordWithEmail(parsed.data.email);
      setResetCooldown(cooldownSec);
      setSuccessMessage(
        pickText(
          lang,
          `إذا كان البريد (${parsed.data.email}) مسجّلاً بكلمة مرور، فقد أرسلنا رابط إعادة تعيين كلمة المرور. تحقّق من صندوق الوارد والرسائل غير المرغوب فيها.`,
          `If (${parsed.data.email}) is registered with a password, a reset link has been sent. Please check your inbox and spam folder.`
        )
      );
    } catch (err) {
      setErrorInfo(
        formatAuthError(
          err,
          'reset',
          typeof window !== 'undefined' ? window.location.hostname : undefined
        )
      );
    } finally {
      setResetSending(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorInfo(null);
    setSuccessMessage(null);
    setSubmitting(true);
    try {
      const normalizedEmail = email.trim().toLowerCase();
      if (mode === 'login') {
        const parsed = loginSchema.safeParse({ email: normalizedEmail, password });
        if (!parsed.success) {
          setPlainError(parsed.error.issues[0]?.message || 'بيانات الدخول غير صحيحة.');
          setSubmitting(false);
          return;
        }
        await loginWithEmail(parsed.data.email, parsed.data.password);
      } else {
        const parsed = registerSchema.safeParse({
          displayName,
          title,
          phoneCountryCode,
          phoneLocal,
          emergencyPhoneCountryCode,
          emergencyPhoneLocal,
          email: normalizedEmail,
          password,
        });
        if (!parsed.success) {
          setPlainError(parsed.error.issues[0]?.message || 'يرجى التحقق من الحقول المطلوبة.');
          setSubmitting(false);
          return;
        }
        await registerWithEmail(
          parsed.data.displayName,
          parsed.data.title,
          parsed.data.email,
          parsed.data.password,
          {
            phoneCountryCode: parsed.data.phoneCountryCode,
            phoneLocal: parsed.data.phoneLocal,
            emergencyPhoneCountryCode: parsed.data.emergencyPhoneLocal
              ? parsed.data.emergencyPhoneCountryCode
              : undefined,
            emergencyPhoneLocal: parsed.data.emergencyPhoneLocal || undefined,
          }
        );
      }
    } catch (err) {
      setErrorInfo(
        formatAuthError(
          err,
          'email',
          typeof window !== 'undefined' ? window.location.hostname : undefined
        )
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      dir={isEn ? 'ltr' : 'rtl'}
      className="relative min-h-screen bg-[var(--bg)] text-[var(--text)] grid lg:grid-cols-12 items-stretch overflow-x-hidden"
    >
      {/* Ambient Living Glow on Form Side */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed -bottom-32 -left-32 w-96 h-96 rounded-full bg-[#630404]/12 blur-[120px] sagb-aurora-orb"
      />

      {/* Visual Architectural Side */}
      <section
        data-theme-static="dark"
        className={`relative hidden lg:flex lg:col-span-7 overflow-hidden bg-[#0F0F13] ${
          isEn ? 'border-r' : 'border-l'
        } border-white/[0.08]`}
      >
        <img
          src={SEED_HERO_IMAGE}
          alt="مركز قيادة ساجب الإبداعي"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover sagb-ken-burns"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#070709] via-[#070709]/60 to-[#070709]/45" />
        {/* Drifting crimson aurora orbs */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-16 right-12 w-72 h-72 rounded-full bg-[#630404]/25 blur-[110px] sagb-aurora-orb"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute bottom-10 left-10 w-80 h-80 rounded-full bg-[#8A0B0B]/18 blur-[120px] sagb-aurora-orb"
          style={{ animationDelay: '-4s' }}
        />

        <div className="relative z-10 flex flex-col justify-between w-full p-12 xl:p-16">
          {/* Static Read-Only Brand Header (editing restricted to Admins inside the portal) */}
          <motion.div
            initial={{ opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
            className="flex items-center gap-3.5"
          >
            <BrandLogo
              logoUrl={authLogoUrl}
              logoMark={branding.logoMark}
              siteName={authBrandName}
              size="lg"
              className="ring-2 ring-[#630404]/45 shadow-lg shadow-[#630404]/35"
            />
            <span className="text-xl font-extrabold tracking-wide whitespace-nowrap text-white">
              {authBrandName}
            </span>
          </motion.div>

          {/* Hero Copy */}
          <div className="max-w-xl">
            <motion.div
              initial={{ scaleX: 0 }}
              animate={{ scaleX: 1 }}
              transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
              style={{ transformOrigin: 'right' }}
              className="w-16 h-1.5 rounded-full bg-gradient-to-l from-[#8A0B0B] to-[#630404] mb-6 shadow-lg shadow-[#630404]/50"
            />
            <motion.h1
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.55, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
              className="text-4xl xl:text-5xl font-extrabold leading-[1.2] tracking-tight text-balance mb-5 text-white"
            >
              {heroTitleText}
            </motion.h1>
            <motion.p
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.55, delay: 0.16, ease: [0.16, 1, 0.3, 1] }}
              className="text-base text-zinc-200 leading-relaxed mb-8"
            >
              {pickText(
                lang,
                'منصة موحدة لإدارة الأقسام والصلاحيات بالسحب والإفلات، تتبع النقاط والترتيب، ومراجعة الأفكار وتصديرها في تقارير PDF تنفيذية عربية بدقة طباعية كاملة.',
                'A unified platform to manage departments and drag-and-drop roles, track points and rankings, review ideas, and export print-ready executive PDF reports.'
              )}
            </motion.p>
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.24, ease: [0.16, 1, 0.3, 1] }}
              className="flex flex-wrap items-center gap-x-5 gap-y-2.5 text-sm text-zinc-200 border-t border-white/[0.14] pt-6"
            >
              {(isEn
                ? [
                    'Multi-role permissions',
                    'Verified points & audit log',
                    'Executive PDF exports',
                  ]
                : [
                    'صلاحيات متعددة الأدوار',
                    'سجل نقاط وتدقيق موثّق',
                    'تصدير PDF عربي مجمع',
                  ]
              ).map((item, idx) => (
                <span key={item} className="inline-flex items-center gap-2 whitespace-nowrap">
                  <span
                    className="w-2 h-2 rounded-full bg-[#630404] sagb-pulse-dot"
                    style={{ animationDelay: `${idx * 0.45}s` }}
                  />
                  <span>{item}</span>
                </span>
              ))}
            </motion.div>
          </div>
        </div>
      </section>

      {/* Auth Form Side */}
      <section className="lg:col-span-5 flex flex-col justify-center px-6 py-10 sm:px-12 xl:px-16 relative z-10">
        <div className="w-full max-w-md mx-auto">
          {/* Top Utility Bar */}
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
            className="flex items-center justify-between gap-3 mb-8 lg:mb-6"
          >
            <div className="flex lg:hidden items-center gap-2.5 min-w-0">
              <BrandLogo
                logoUrl={authLogoUrl}
                logoMark={branding.logoMark}
                siteName={authBrandName}
                size="md"
                className="ring-2 ring-[#630404]/40"
              />
              <span className="text-lg font-extrabold truncate text-[var(--text)]">
                {authBrandName}
              </span>
            </div>

            <div className={`flex items-center gap-2 ${isEn ? 'ml-auto' : 'mr-auto'}`}>
              <LanguageToggle variant="compact" />
              <ThemeToggle variant="compact" />
            </div>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.42, ease: [0.16, 1, 0.3, 1] }}
          >
            {/* Dynamic Heading */}
            <AnimatePresence mode="wait">
              <motion.div
                key={mode}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.22 }}
              >
                <h2 className="text-2xl sm:text-3xl font-extrabold mb-2 text-[var(--text)]">
                  {mode === 'login'
                    ? loginHeadingText
                    : pickText(lang, 'إنشاء حساب عضو جديد', 'Create a New Member Account')}
                </h2>
                <p className="text-sm text-[var(--text)] opacity-75 mb-7 leading-relaxed">
                  {mode === 'login'
                    ? loginSubtitleText
                    : pickText(
                        lang,
                        'سجّل حسابك الجديد ليتم اعتماد أقسامك لاحقاً من قبل الإدارة.',
                        'Register your account so management can approve your department access.'
                      )}
                </p>
              </motion.div>
            </AnimatePresence>

            {/* Animated Segmented Control (Solid Crimson Sliding Pill) */}
            <div className="sagb-segmented-track relative grid grid-cols-2 gap-1 p-1.5 rounded-xl mb-6">
              {(['login', 'register'] as const).map((tab) => {
                const isActive = mode === tab;
                return (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => {
                      setMode(tab);
                      setErrorInfo(null);
                      setSuccessMessage(null);
                    }}
                    className={`relative isolate z-10 py-2.5 text-sm font-extrabold rounded-lg transition-colors duration-200 cursor-pointer whitespace-nowrap ${
                      isActive ? 'sagb-on-red' : 'text-[var(--text)] opacity-80 hover:opacity-100'
                    }`}
                  >
                    {isActive && (
                      <motion.span
                        layoutId="auth-mode-active-pill"
                        transition={{ type: 'spring', stiffness: 460, damping: 32 }}
                        className="absolute inset-0 z-0 block rounded-lg sagb-pill-red"
                      />
                    )}
                    <span className={`relative z-10 ${isActive ? 'text-white' : ''}`}>
                      {tab === 'login'
                        ? pickText(lang, 'تسجيل الدخول', 'Sign In')
                        : pickText(lang, 'حساب جديد', 'New Account')}
                    </span>
                  </button>
                );
              })}
            </div>

            <AnimatePresence>
              {successMessage && (
                <motion.div
                  role="status"
                  initial={{ opacity: 0, y: -8, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -6, scale: 0.98 }}
                  transition={{ duration: 0.2 }}
                  className="mb-5 p-3.5 rounded-xl bg-emerald-500/12 border border-emerald-500/40 text-sm text-[var(--text)] leading-relaxed flex items-start gap-2.5"
                >
                  <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                  <p className="font-semibold">{successMessage}</p>
                </motion.div>
              )}
            </AnimatePresence>

            <AnimatePresence>
              {errorInfo && (
                <motion.div
                  role="alert"
                  initial={{ opacity: 0, y: -8, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -6, scale: 0.98 }}
                  transition={{ duration: 0.2 }}
                  className="mb-5 p-3.5 rounded-xl bg-[#630404]/12 border border-[#630404]/45 text-sm text-[var(--text)] leading-relaxed space-y-2.5"
                >
                  <p className="font-semibold">{errorInfo.message}</p>
                  {errorInfo.code === 'auth/email-already-in-use' && (
                    <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-[#630404]/25 text-xs">
                      <button
                        type="button"
                        onClick={() => {
                          setMode('login');
                          setErrorInfo(null);
                        }}
                        className="font-bold text-[#630404] dark:text-[#f06e6e] hover:underline underline-offset-4 cursor-pointer"
                      >
                        {pickText(lang, 'الانتقال إلى تسجيل الدخول', 'Go to Sign In')}
                      </button>
                      <button
                        type="button"
                        onClick={handleForgotPassword}
                        disabled={resetSending || resetCooldown > 0}
                        className="font-bold text-[var(--text)] opacity-85 hover:opacity-100 hover:underline underline-offset-4 cursor-pointer disabled:opacity-50"
                      >
                        {pickText(lang, 'نسيت كلمة المرور؟', 'Forgot password?')}
                      </button>
                    </div>
                  )}
                  {(errorInfo.code === 'auth/invalid-credential' ||
                    errorInfo.code === 'auth/wrong-password' ||
                    errorInfo.code === 'auth/user-not-found') &&
                    mode === 'login' && (
                      <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-[#630404]/25 text-xs">
                        <button
                          type="button"
                          onClick={handleForgotPassword}
                          disabled={resetSending || resetCooldown > 0}
                          className="font-bold text-[#630404] dark:text-[#f06e6e] hover:underline underline-offset-4 cursor-pointer disabled:opacity-50"
                        >
                          {resetCooldown > 0
                            ? pickText(
                                lang,
                                `أعد المحاولة بعد ${resetCooldown} ث`,
                                `Retry in ${resetCooldown}s`
                              )
                            : pickText(lang, 'إرسال رابط إعادة تعيين كلمة المرور', 'Send password reset link')}
                        </button>
                      </div>
                    )}
                  {(errorInfo.showCode || errorInfo.suggestNewTab) && (
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#630404]/25 text-xs">
                      {errorInfo.showCode && errorInfo.code ? (
                        <span dir="ltr" className="font-mono text-[#630404] font-bold">
                          {errorInfo.code}
                        </span>
                      ) : (
                        <span />
                      )}
                      {errorInfo.suggestNewTab && (
                        <a
                          href={typeof window !== 'undefined' ? window.location.href : '/'}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 font-bold text-[#630404] hover:underline underline-offset-4 transition-colors whitespace-nowrap"
                        >
                          <span>فتح في تبويب مستقل</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                    </div>
                  )}
                </motion.div>
              )}
            </AnimatePresence>

            <form onSubmit={handleSubmit} className="space-y-4">
              <AnimatePresence initial={false}>
                {mode === 'register' && (
                  <motion.div
                    key="register-fields"
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={{ opacity: 0, height: 0 }}
                    transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
                    className="space-y-4 overflow-hidden"
                  >
                    <div>
                      <label htmlFor="auth-name" className="block text-sm font-bold text-[var(--text)] mb-1.5">
                        {pickText(lang, 'الاسم الكامل', 'Full Name')}
                      </label>
                      <input
                        id="auth-name"
                        type="text"
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        placeholder={pickText(lang, 'مثال: قصي نادر النبراوي', 'e.g. Alex Carter')}
                        className="w-full px-4 py-2.5 rounded-xl border border-[var(--border)] focus:border-[#630404] focus:outline-none transition-all duration-200"
                        required
                      />
                    </div>
                    <div>
                      <label htmlFor="auth-title" className="block text-sm font-bold text-[var(--text)] mb-1.5">
                        {pickText(lang, 'المسمى الوظيفي', 'Job Title')}
                      </label>
                      <input
                        id="auth-title"
                        type="text"
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        placeholder={pickText(lang, 'مثال: مدير قسم الأفكار', 'e.g. Ideas Dept Head')}
                        className="w-full px-4 py-2.5 rounded-xl border border-[var(--border)] focus:border-[#630404] focus:outline-none transition-all duration-200"
                        required
                      />
                    </div>
                    <div>
                      <label htmlFor="auth-phone" className="block text-sm font-bold text-[var(--text)] mb-1.5">
                        {pickText(lang, 'رقم الهاتف', 'Phone Number')}{' '}
                        <span className="text-[#630404]">*</span>
                      </label>
                      <div className="grid grid-cols-12 gap-2">
                        <select
                          aria-label="رمز الدولة لرقم الهاتف"
                          value={phoneCountryCode}
                          onChange={(e) => {
                            setPhoneCountryCode(e.target.value);
                            if (!emergencyPhoneLocal.trim()) {
                              setEmergencyPhoneCountryCode(e.target.value);
                            }
                          }}
                          className="col-span-5 px-2.5 py-2.5 rounded-xl border border-[var(--border)] text-xs focus:border-[#630404] focus:outline-none transition-colors"
                          required
                        >
                          <option value="">رمز الدولة</option>
                          {COUNTRY_DIAL_OPTIONS.map((c) => (
                            <option key={c.code} value={c.dialCode}>
                              {c.labelAr}
                            </option>
                          ))}
                        </select>
                        <input
                          id="auth-phone"
                          type="tel"
                          dir="ltr"
                          inputMode="tel"
                          value={phoneLocal}
                          onChange={(e) => setPhoneLocal(e.target.value)}
                          placeholder="50 123 4567"
                          maxLength={18}
                          className="col-span-7 px-4 py-2.5 rounded-xl border border-[var(--border)] text-right font-mono focus:border-[#630404] focus:outline-none transition-colors"
                          required
                        />
                      </div>
                    </div>
                    <div>
                      <label
                        htmlFor="auth-emergency-phone"
                        className="block text-sm font-bold text-[var(--text)] mb-1.5"
                      >
                        {pickText(lang, 'رقم هاتف الطوارئ الاحتياطي', 'Emergency Phone')}{' '}
                        <span className="text-xs font-normal opacity-65">
                          {pickText(lang, '(اختياري)', '(optional)')}
                        </span>
                      </label>
                      <div className="grid grid-cols-12 gap-2">
                        <select
                          aria-label="رمز الدولة لرقم هاتف الطوارئ"
                          value={emergencyPhoneCountryCode}
                          onChange={(e) => setEmergencyPhoneCountryCode(e.target.value)}
                          className="col-span-5 px-2.5 py-2.5 rounded-xl border border-[var(--border)] text-xs focus:border-[#630404] focus:outline-none transition-colors"
                        >
                          <option value="">رمز الدولة</option>
                          {COUNTRY_DIAL_OPTIONS.map((c) => (
                            <option key={c.code} value={c.dialCode}>
                              {c.labelAr}
                            </option>
                          ))}
                        </select>
                        <input
                          id="auth-emergency-phone"
                          type="tel"
                          dir="ltr"
                          inputMode="tel"
                          value={emergencyPhoneLocal}
                          onChange={(e) => setEmergencyPhoneLocal(e.target.value)}
                          placeholder="55 987 6543"
                          maxLength={18}
                          className="col-span-7 px-4 py-2.5 rounded-xl border border-[var(--border)] text-right font-mono focus:border-[#630404] focus:outline-none transition-colors"
                        />
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              <div>
                <label htmlFor="auth-email" className="block text-sm font-bold text-[var(--text)] mb-1.5">
                  {pickText(lang, 'البريد الإلكتروني', 'Email Address')}
                </label>
                <input
                  id="auth-email"
                  type="email"
                  dir="ltr"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@sagb.agency"
                  className={`w-full px-4 py-2.5 rounded-xl border border-[var(--border)] ${
                    isEn ? 'text-left' : 'text-right'
                  } focus:border-[#630404] focus:outline-none transition-all duration-200`}
                  required
                />
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label htmlFor="auth-password" className="block text-sm font-bold text-[var(--text)]">
                    {pickText(lang, 'كلمة المرور', 'Password')}
                  </label>
                  {mode === 'login' && (
                    <button
                      type="button"
                      onClick={handleForgotPassword}
                      disabled={resetSending || submitting || resetCooldown > 0}
                      className="text-xs font-bold text-[#630404] dark:text-[#e25d5d] hover:underline underline-offset-4 cursor-pointer disabled:opacity-50 transition-opacity whitespace-nowrap"
                    >
                      {resetSending
                        ? pickText(lang, 'جارٍ الإرسال...', 'Sending...')
                        : resetCooldown > 0
                        ? pickText(lang, `إعادة الإرسال بعد ${resetCooldown} ث`, `Resend in ${resetCooldown}s`)
                        : pickText(lang, 'نسيت كلمة المرور؟', 'Forgot password?')}
                    </button>
                  )}
                </div>
                <div className="relative">
                  <input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    dir="ltr"
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className={`w-full py-2.5 rounded-xl border border-[var(--border)] ${
                      isEn ? 'pl-4 pr-11 text-left' : 'pr-4 pl-11 text-right'
                    } focus:border-[#630404] focus:outline-none transition-all duration-200`}
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={
                      showPassword
                        ? pickText(lang, 'إخفاء كلمة المرور', 'Hide password')
                        : pickText(lang, 'إظهار كلمة المرور', 'Show password')
                    }
                    className={`absolute top-1/2 -translate-y-1/2 ${
                      isEn ? 'right-3' : 'left-3'
                    } p-1 rounded-md text-[var(--text)] opacity-60 hover:opacity-100 transition-opacity cursor-pointer`}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <motion.button
                type="submit"
                disabled={submitting}
                whileHover={{ y: -2, scale: 1.01 }}
                whileTap={{ scale: 0.97 }}
                className="group sagb-btn-red sagb-btn-sheen sagb-cta-glow sagb-act-send w-full mt-2 flex items-center justify-center gap-2 px-5 py-3.5 rounded-xl disabled:opacity-60 font-extrabold text-sm cursor-pointer"
              >
                <span>
                  {submitting
                    ? pickText(lang, 'جارٍ المتابعة...', 'Continuing...')
                    : mode === 'login'
                    ? pickText(lang, 'دخول', 'Sign In')
                    : pickText(lang, 'إنشاء الحساب', 'Create Account')}
                </span>
                <ArrowLeft className="w-4 h-4 sagb-dir-arrow" />
              </motion.button>
            </form>

            <div className="my-6 flex items-center gap-3 text-xs font-semibold text-[var(--text)] opacity-60">
              <div className="h-px flex-1 bg-[var(--border)]" />
              <span>{pickText(lang, 'أو', 'OR')}</span>
              <div className="h-px flex-1 bg-[var(--border)]" />
            </div>

            {/* Crisp WHITE Google Sign-In button in BOTH Dark & Light Mode */}
            <motion.button
              type="button"
              onClick={handleGoogle}
              disabled={submitting}
              whileHover={{ y: -2, scale: 1.01 }}
              whileTap={{ scale: 0.97 }}
              className="group sagb-btn-white sagb-btn-sheen w-full flex items-center justify-center gap-2.5 px-5 py-3.5 rounded-xl text-sm font-extrabold cursor-pointer disabled:opacity-60"
            >
              <ShieldCheck className="w-4 h-4 text-[#630404] transition-transform duration-200 group-hover:scale-110 group-hover:rotate-6" />
              <span>{pickText(lang, 'المتابعة بحساب Google الموثّق', 'Continue with Verified Google Account')}</span>
            </motion.button>
          </motion.div>
        </div>
      </section>
    </div>
  );
};
