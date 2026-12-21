import React, { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowLeft, Camera, ExternalLink, Pencil, ShieldCheck, X } from 'lucide-react';
import { usePortal } from '../context/PortalContext';
import { SEED_HERO_IMAGE } from '../data/seedData';
import { formatAuthError, type AuthErrorDisplay } from '../lib/authErrors';
import { DEFAULT_BRANDING } from '../lib/branding';
import { COUNTRY_DIAL_OPTIONS } from '../lib/onboarding';
import { loginSchema, registerSchema } from '../lib/validation';
import { BrandEditModal } from './BrandEditModal';
import { BrandLogo } from './BrandLogo';
import { ThemeToggle } from './ThemeToggle';

export const AuthPortal: React.FC = () => {
  const {
    branding,
    resolvedLogoUrl,
    loginWithGoogle,
    loginWithEmail,
    registerWithEmail,
    toast,
    clearToast,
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
  const [errorInfo, setErrorInfo] = useState<AuthErrorDisplay | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [brandEditOpen, setBrandEditOpen] = useState(false);
  const [brandEditFocus, setBrandEditFocus] = useState<'name' | 'logo' | 'title'>('title');

  const openBrandEditor = (focus: 'name' | 'logo' | 'title') => {
    setBrandEditFocus(focus);
    setBrandEditOpen(true);
  };

  const heroTitleText = branding.heroTitle?.trim() || DEFAULT_BRANDING.heroTitle || '';
  const loginHeadingText = branding.authTitle?.trim() || DEFAULT_BRANDING.authTitle || '';
  const loginSubtitleText = branding.authSubtitle?.trim() || DEFAULT_BRANDING.authSubtitle || '';

  const setPlainError = (message: string) => {
    setErrorInfo({ message, code: null, suggestNewTab: false, showCode: false });
  };

  const handleGoogle = async () => {
    setErrorInfo(null);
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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorInfo(null);
    setSubmitting(true);
    try {
      if (mode === 'login') {
        const parsed = loginSchema.safeParse({ email, password });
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
          email,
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
      dir="rtl"
      className="relative min-h-screen bg-[var(--bg)] text-[var(--text)] grid lg:grid-cols-12 items-stretch overflow-x-hidden"
    >
      {/* Ambient Living Glow on Form Side */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed -bottom-32 -left-32 w-96 h-96 rounded-full bg-[#E50914]/12 blur-[120px] sagb-aurora-orb"
      />

      {/* Visual Architectural Side */}
      <section
        data-theme-static="dark"
        className="relative hidden lg:flex lg:col-span-7 overflow-hidden bg-[#0F0F13] border-l border-white/[0.08]"
      >
        <img
          src={SEED_HERO_IMAGE}
          alt="مركز قيادة ساجب الإبداعي"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover sagb-ken-burns"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#070709] via-[#070709]/60 to-[#070709]/45" />
        {/* Drifting crimson aurora orb */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-16 right-12 w-72 h-72 rounded-full bg-[#E50914]/25 blur-[110px] sagb-aurora-orb"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute bottom-10 left-10 w-80 h-80 rounded-full bg-[#FF1E2D]/18 blur-[120px] sagb-aurora-orb"
          style={{ animationDelay: '-4s' }}
        />

        <div className="relative z-10 flex flex-col justify-between w-full p-12 xl:p-16">
          {/* Interactive Brand Header */}
          <motion.div
            initial={{ opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
            className="flex items-center justify-between gap-4"
          >
            <div className="flex items-center gap-3">
              <motion.button
                type="button"
                whileHover={{ scale: 1.07, rotate: -2 }}
                whileTap={{ scale: 0.95 }}
                onClick={() => openBrandEditor('logo')}
                title="تغيير الشعار"
                aria-label="تغيير الشعار"
                className="relative group rounded-lg cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#E50914]"
              >
                <BrandLogo
                  logoUrl={resolvedLogoUrl}
                  logoMark={branding.logoMark}
                  siteName={branding.siteName}
                  size="lg"
                />
                <span className="absolute inset-0 rounded-lg bg-black/65 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                  <Camera className="w-4 h-4 text-white" />
                </span>
              </motion.button>
              <motion.button
                type="button"
                whileHover={{ x: -2 }}
                onClick={() => openBrandEditor('name')}
                title="تعديل اسم العلامة"
                className="group inline-flex items-center gap-2 px-2 py-1 rounded-lg hover:bg-white/10 transition-colors cursor-pointer"
              >
                <span className="text-xl font-extrabold tracking-wide whitespace-nowrap text-white">
                  {branding.siteName}
                </span>
                <Pencil className="w-3.5 h-3.5 text-[#FF1E2D] opacity-0 group-hover:opacity-100 transition-opacity" />
              </motion.button>
            </div>
          </motion.div>

          {/* Hero Copy */}
          <div className="max-w-xl">
            <motion.div
              initial={{ scaleX: 0 }}
              animate={{ scaleX: 1 }}
              transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
              style={{ transformOrigin: 'right' }}
              className="w-16 h-1.5 rounded-full bg-gradient-to-l from-[#FF1E2D] to-[#E50914] mb-6 shadow-lg shadow-[#E50914]/50"
            />
            <motion.h1
              key={heroTitleText}
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.55, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
              onClick={() => openBrandEditor('title')}
              title="اضغط لتعديل العنوان"
              className="group text-4xl xl:text-5xl font-extrabold leading-[1.2] tracking-tight text-balance mb-5 text-white cursor-pointer"
            >
              <span>{heroTitleText}</span>
              <Pencil className="inline-block w-5 h-5 mr-3 text-[#FF1E2D] opacity-0 group-hover:opacity-100 transition-opacity align-middle" />
            </motion.h1>
            <motion.p
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.55, delay: 0.16, ease: [0.16, 1, 0.3, 1] }}
              className="text-base text-zinc-200 leading-relaxed mb-8"
            >
              منصة موحدة لإدارة الأقسام والصلاحيات بالسحب والإفلات، تتبع النقاط والترتيب، ومراجعة الأفكار وتصديرها في تقارير PDF تنفيذية عربية بدقة طباعية كاملة.
            </motion.p>
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.24, ease: [0.16, 1, 0.3, 1] }}
              className="flex flex-wrap items-center gap-x-5 gap-y-2.5 text-sm text-zinc-200 border-t border-white/[0.14] pt-6"
            >
              {[
                'صلاحيات متعددة الأدوار',
                'سجل نقاط وتدقيق موثّق',
                'تصدير PDF عربي مجمع',
              ].map((item, idx) => (
                <span key={item} className="inline-flex items-center gap-2 whitespace-nowrap">
                  <span
                    className="w-2 h-2 rounded-full bg-[#E50914] sagb-pulse-dot"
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
              <motion.button
                type="button"
                whileHover={{ scale: 1.07 }}
                whileTap={{ scale: 0.94 }}
                onClick={() => openBrandEditor('logo')}
                aria-label="تغيير الشعار"
                className="relative group rounded-lg shrink-0 cursor-pointer"
              >
                <BrandLogo
                  logoUrl={resolvedLogoUrl}
                  logoMark={branding.logoMark}
                  siteName={branding.siteName}
                  size="md"
                />
                <span className="absolute inset-0 rounded-lg bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                  <Camera className="w-3.5 h-3.5 text-white" />
                </span>
              </motion.button>
              <button
                type="button"
                onClick={() => openBrandEditor('name')}
                className="text-lg font-extrabold truncate text-[var(--text)] hover:text-[#E50914] transition-colors cursor-pointer"
              >
                {branding.siteName}
              </button>
            </div>

            <div className="flex items-center gap-2.5 mr-auto">
              <motion.button
                type="button"
                whileHover={{ y: -2, scale: 1.02 }}
                whileTap={{ scale: 0.96 }}
                onClick={() => openBrandEditor('title')}
                className="sagb-btn-white sagb-btn-sheen inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-extrabold cursor-pointer whitespace-nowrap"
              >
                <Pencil className="w-3.5 h-3.5 text-[#E50914]" />
                <span>تعديل الشعار والعنوان</span>
              </motion.button>
              <ThemeToggle variant="compact" />
            </div>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.42, ease: [0.16, 1, 0.3, 1] }}
          >
            {/* Dynamic Editable Heading */}
            <AnimatePresence mode="wait">
              <motion.div
                key={mode === 'login' ? `login-${loginHeadingText}` : 'register'}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.22 }}
              >
                <h2 className="text-2xl sm:text-3xl font-extrabold mb-2 text-[var(--text)]">
                  {mode === 'login' ? loginHeadingText : 'إنشاء حساب عضو جديد'}
                </h2>
                <p className="text-sm text-[var(--text)] opacity-75 mb-7 leading-relaxed">
                  {mode === 'login'
                    ? loginSubtitleText
                    : 'سجّل حسابك الجديد ليتم اعتماد أقسامك لاحقاً من قبل الإدارة.'}
                </p>
              </motion.div>
            </AnimatePresence>

            {/* Animated Segmented Control (Solid Crimson Sliding Pill — never black!) */}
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
                    }}
                    className={`relative isolate z-10 py-2.5 text-sm font-extrabold rounded-lg transition-colors duration-200 cursor-pointer whitespace-nowrap ${
                      isActive ? 'sagb-on-red' : 'text-[var(--text)] opacity-80 hover:opacity-100'
                    }`}
                  >
                    {isActive && (
                      <motion.span
                        layoutId="auth-mode-active-pill"
                        transition={{ type: 'spring', stiffness: 460, damping: 32 }}
                        className="absolute inset-0 z-0 rounded-lg bg-[#E50914] shadow-lg shadow-[#E50914]/35"
                      />
                    )}
                    <span className={`relative z-10 ${isActive ? 'text-white' : ''}`}>
                      {tab === 'login' ? 'تسجيل الدخول' : 'حساب جديد'}
                    </span>
                  </button>
                );
              })}
            </div>

            <AnimatePresence>
              {errorInfo && (
                <motion.div
                  role="alert"
                  initial={{ opacity: 0, y: -8, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -6, scale: 0.98 }}
                  transition={{ duration: 0.2 }}
                  className="mb-5 p-3.5 rounded-xl bg-[#E50914]/12 border border-[#E50914]/45 text-sm text-[var(--text)] leading-relaxed space-y-2.5"
                >
                  <p className="font-semibold">{errorInfo.message}</p>
                  {(errorInfo.showCode || errorInfo.suggestNewTab) && (
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E50914]/25 text-xs">
                      {errorInfo.showCode && errorInfo.code ? (
                        <span dir="ltr" className="font-mono text-[#E50914] font-bold">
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
                          className="inline-flex items-center gap-1.5 font-bold text-[#E50914] hover:underline underline-offset-4 transition-colors whitespace-nowrap"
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
                        الاسم الكامل
                      </label>
                      <input
                        id="auth-name"
                        type="text"
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        placeholder="مثال: قصي نادر النبراوي"
                        className="w-full px-4 py-2.5 rounded-xl border border-[var(--border)] focus:border-[#E50914] focus:outline-none transition-all duration-200"
                        required
                      />
                    </div>
                    <div>
                      <label htmlFor="auth-title" className="block text-sm font-bold text-[var(--text)] mb-1.5">
                        المسمى الوظيفي
                      </label>
                      <input
                        id="auth-title"
                        type="text"
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        placeholder="مثال: مدير قسم الأفكار"
                        className="w-full px-4 py-2.5 rounded-xl border border-[var(--border)] focus:border-[#E50914] focus:outline-none transition-all duration-200"
                        required
                      />
                    </div>
                    <div>
                      <label htmlFor="auth-phone" className="block text-sm font-bold text-[var(--text)] mb-1.5">
                        رقم الهاتف <span className="text-[#E50914]">*</span>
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
                          className="col-span-5 px-2.5 py-2.5 rounded-xl border border-[var(--border)] text-xs focus:border-[#E50914] focus:outline-none transition-colors"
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
                          className="col-span-7 px-4 py-2.5 rounded-xl border border-[var(--border)] text-right font-mono focus:border-[#E50914] focus:outline-none transition-colors"
                          required
                        />
                      </div>
                    </div>
                    <div>
                      <label
                        htmlFor="auth-emergency-phone"
                        className="block text-sm font-bold text-[var(--text)] mb-1.5"
                      >
                        رقم هاتف الطوارئ الاحتياطي{' '}
                        <span className="text-xs font-normal opacity-65">(اختياري)</span>
                      </label>
                      <div className="grid grid-cols-12 gap-2">
                        <select
                          aria-label="رمز الدولة لرقم هاتف الطوارئ"
                          value={emergencyPhoneCountryCode}
                          onChange={(e) => setEmergencyPhoneCountryCode(e.target.value)}
                          className="col-span-5 px-2.5 py-2.5 rounded-xl border border-[var(--border)] text-xs focus:border-[#E50914] focus:outline-none transition-colors"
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
                          className="col-span-7 px-4 py-2.5 rounded-xl border border-[var(--border)] text-right font-mono focus:border-[#E50914] focus:outline-none transition-colors"
                        />
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              <div>
                <label htmlFor="auth-email" className="block text-sm font-bold text-[var(--text)] mb-1.5">
                  البريد الإلكتروني
                </label>
                <input
                  id="auth-email"
                  type="email"
                  dir="ltr"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@sagb.agency"
                  className="w-full px-4 py-2.5 rounded-xl border border-[var(--border)] text-right focus:border-[#E50914] focus:outline-none transition-all duration-200"
                  required
                />
              </div>

              <div>
                <label htmlFor="auth-password" className="block text-sm font-bold text-[var(--text)] mb-1.5">
                  كلمة المرور
                </label>
                <input
                  id="auth-password"
                  type="password"
                  dir="ltr"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full px-4 py-2.5 rounded-xl border border-[var(--border)] text-right focus:border-[#E50914] focus:outline-none transition-all duration-200"
                  required
                />
              </div>

              <motion.button
                type="submit"
                disabled={submitting}
                whileHover={{ y: -2, scale: 1.01 }}
                whileTap={{ scale: 0.98 }}
                className="group sagb-btn-red sagb-btn-sheen sagb-cta-glow w-full mt-2 flex items-center justify-center gap-2 px-5 py-3.5 rounded-xl disabled:opacity-60 font-extrabold text-sm cursor-pointer"
              >
                <span>{submitting ? 'جارٍ المتابعة...' : mode === 'login' ? 'دخول' : 'إنشاء الحساب'}</span>
                <ArrowLeft className="w-4 h-4 transition-transform duration-200 group-hover:-translate-x-1.5" />
              </motion.button>
            </form>

            <div className="my-6 flex items-center gap-3 text-xs font-semibold text-[var(--text)] opacity-60">
              <div className="h-px flex-1 bg-[var(--border)]" />
              <span>أو</span>
              <div className="h-px flex-1 bg-[var(--border)]" />
            </div>

            {/* Crisp WHITE Google Sign-In button in BOTH Dark & Light Mode */}
            <motion.button
              type="button"
              onClick={handleGoogle}
              disabled={submitting}
              whileHover={{ y: -2, scale: 1.01 }}
              whileTap={{ scale: 0.98 }}
              className="group sagb-btn-white sagb-btn-sheen w-full flex items-center justify-center gap-2.5 px-5 py-3.5 rounded-xl text-sm font-extrabold cursor-pointer disabled:opacity-60"
            >
              <ShieldCheck className="w-4 h-4 text-[#E50914] transition-transform duration-200 group-hover:scale-110" />
              <span>المتابعة بحساب Google الموثّق</span>
            </motion.button>
          </motion.div>
        </div>
      </section>

      {/* Edit Logo & Title Modal directly from Login Page */}
      <BrandEditModal
        open={brandEditOpen}
        initialFocus={brandEditFocus}
        context="auth"
        onClose={() => setBrandEditOpen(false)}
      />

      {/* Toast Feedback on Auth Screen */}
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: 20, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 420, damping: 28 }}
            className="fixed bottom-6 left-6 z-50"
          >
            <div
              role="status"
              className={`px-4 py-3 rounded-xl border text-sm font-bold shadow-2xl flex items-center gap-3 ${
                toast.tone === 'error'
                  ? 'bg-[#E50914] border-[#FF1E2D] text-white'
                  : 'sagb-modal-surface border-[#E50914]/50'
              }`}
            >
              <span>{toast.text}</span>
              <button
                type="button"
                aria-label="إغلاق التنبيه"
                onClick={clearToast}
                className="opacity-70 hover:opacity-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
