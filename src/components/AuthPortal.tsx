import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowLeft, ExternalLink, ShieldCheck } from 'lucide-react';
import { usePortal } from '../context/PortalContext';
import { SEED_HERO_IMAGE } from '../data/seedData';
import { formatAuthError, type AuthErrorDisplay } from '../lib/authErrors';
import { COUNTRY_DIAL_OPTIONS } from '../lib/onboarding';
import { loginSchema, registerSchema } from '../lib/validation';
import { BrandLogo } from './BrandLogo';
import { ThemeToggle } from './ThemeToggle';

export const AuthPortal: React.FC = () => {
  const { branding, resolvedLogoUrl, loginWithGoogle, loginWithEmail, registerWithEmail } = usePortal();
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
      className="min-h-screen bg-[#070709] text-white grid lg:grid-cols-12 items-stretch"
    >
      {/* Visual Architectural Side */}
      <section
        data-theme-static="dark"
        className="relative hidden lg:flex lg:col-span-7 overflow-hidden bg-[#0F0F13] border-l border-white/[0.08]"
      >
        <img
          src={SEED_HERO_IMAGE}
          alt="مركز قيادة ساجب الإبداعي"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#070709] via-[#070709]/55 to-[#070709]/55" />
        <div className="relative z-10 flex flex-col justify-between w-full p-12 xl:p-16">
          <div className="flex items-center gap-3">
            <BrandLogo
              logoUrl={resolvedLogoUrl}
              logoMark={branding.logoMark}
              siteName={branding.siteName}
              size="lg"
            />
            <span className="text-xl font-extrabold tracking-wide whitespace-nowrap">
              {branding.siteName}
            </span>
          </div>

          <div className="max-w-xl">
            <h1 className="text-4xl xl:text-5xl font-extrabold leading-[1.2] tracking-tight text-balance mb-5">
              بوابة القيادة الداخلية لوكالة التسويق الإبداعي
            </h1>
            <p className="text-base text-zinc-300 leading-relaxed mb-8">
              منصة موحدة لإدارة الأقسام والصلاحيات بالسحب والإفلات، تتبع النقاط والترتيب، ومراجعة الأفكار وتصديرها في تقارير PDF تنفيذية عربية بدقة طباعية كاملة.
            </p>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-zinc-300 border-t border-white/[0.12] pt-6">
              <span className="whitespace-nowrap">صلاحيات متعددة الأدوار</span>
              <span aria-hidden="true" className="text-zinc-500">·</span>
              <span className="whitespace-nowrap">سجل نقاط وتدقيق موثّق</span>
              <span aria-hidden="true" className="text-zinc-500">·</span>
              <span className="whitespace-nowrap">تصدير PDF عربي مجمع</span>
            </div>
          </div>
        </div>
      </section>

      {/* Auth Form Side */}
      <section className="lg:col-span-5 flex flex-col justify-center px-6 py-10 sm:px-12 xl:px-16 relative">
        <div className="w-full max-w-md mx-auto">
          <div className="flex items-center justify-between gap-3 mb-8 lg:mb-6">
            <div className="flex lg:hidden items-center gap-3">
              <BrandLogo
                logoUrl={resolvedLogoUrl}
                logoMark={branding.logoMark}
                siteName={branding.siteName}
                size="md"
              />
              <span className="text-lg font-extrabold">{branding.siteName}</span>
            </div>
            <div className="mr-auto">
              <ThemeToggle variant="compact" />
            </div>
          </div>

          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
          >
            <h2 className="text-2xl sm:text-3xl font-extrabold mb-2">
              {mode === 'login' ? 'تسجيل الدخول إلى البوابة' : 'إنشاء حساب عضو جديد'}
            </h2>
            <p className="text-sm text-[#A1A1AA] mb-7">
              {mode === 'login'
                ? 'أدخل بيانات حسابك للوصول إلى أقسامك وصلاحياتك المعتمدة.'
                : 'سجّل حسابك الجديد ليتم اعتماد أقسامك لاحقاً من قبل الإدارة.'}
            </p>

            {/* Quick Mode Segmented Control */}
            <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#0F0F13] border border-white/[0.08] mb-6">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setErrorInfo(null);
                }}
                className={`py-2 text-sm font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  mode === 'login'
                    ? 'bg-[#14141A] text-white border border-white/[0.1]'
                    : 'text-[#A1A1AA] hover:text-white'
                }`}
              >
                تسجيل الدخول
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setErrorInfo(null);
                }}
                className={`py-2 text-sm font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  mode === 'register'
                    ? 'bg-[#14141A] text-white border border-white/[0.1]'
                    : 'text-[#A1A1AA] hover:text-white'
                }`}
              >
                حساب جديد
              </button>
            </div>

            {errorInfo && (
              <div
                role="alert"
                className="mb-5 p-3.5 rounded-lg bg-red-500/10 border border-red-500/30 text-sm text-red-200 leading-relaxed space-y-2.5"
              >
                <p>{errorInfo.message}</p>
                {(errorInfo.showCode || errorInfo.suggestNewTab) && (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-red-500/20 text-xs">
                    {errorInfo.showCode && errorInfo.code ? (
                      <span dir="ltr" className="font-mono text-red-300/90">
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
                        className="inline-flex items-center gap-1.5 font-semibold text-white hover:text-[#FF4D58] underline underline-offset-4 transition-colors whitespace-nowrap"
                      >
                        <span>فتح في تبويب مستقل</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                  </div>
                )}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === 'register' && (
                <>
                  <div>
                    <label htmlFor="auth-name" className="block text-sm font-medium text-zinc-200 mb-1.5">
                      الاسم الكامل
                    </label>
                    <input
                      id="auth-name"
                      type="text"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="مثال: قصي نادر النبراوي"
                      className="w-full px-4 py-2.5 rounded-lg bg-[#0F0F13] border border-white/[0.1] text-white placeholder:text-zinc-500 focus:border-[#E50914] transition-colors"
                      required
                    />
                  </div>
                  <div>
                    <label htmlFor="auth-title" className="block text-sm font-medium text-zinc-200 mb-1.5">
                      المسمى الوظيفي
                    </label>
                    <input
                      id="auth-title"
                      type="text"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="مثال: مدير قسم الأفكار"
                      className="w-full px-4 py-2.5 rounded-lg bg-[#0F0F13] border border-white/[0.1] text-white placeholder:text-zinc-500 focus:border-[#E50914] transition-colors"
                      required
                    />
                  </div>
                  <div>
                    <label htmlFor="auth-phone" className="block text-sm font-medium text-zinc-200 mb-1.5">
                      رقم الهاتف <span className="text-[#FF1E2D]">*</span>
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
                        className="col-span-5 px-2.5 py-2.5 rounded-lg bg-[#0F0F13] border border-white/[0.1] text-xs text-white focus:border-[#E50914] transition-colors"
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
                        className="col-span-7 px-4 py-2.5 rounded-lg bg-[#0F0F13] border border-white/[0.1] text-white text-right font-mono placeholder:text-zinc-500 focus:border-[#E50914] transition-colors"
                        required
                      />
                    </div>
                  </div>
                  <div>
                    <label htmlFor="auth-emergency-phone" className="block text-sm font-medium text-zinc-200 mb-1.5">
                      رقم هاتف الطوارئ الاحتياطي{' '}
                      <span className="text-xs font-normal text-zinc-400">(اختياري)</span>
                    </label>
                    <div className="grid grid-cols-12 gap-2">
                      <select
                        aria-label="رمز الدولة لرقم هاتف الطوارئ"
                        value={emergencyPhoneCountryCode}
                        onChange={(e) => setEmergencyPhoneCountryCode(e.target.value)}
                        className="col-span-5 px-2.5 py-2.5 rounded-lg bg-[#0F0F13] border border-white/[0.1] text-xs text-white focus:border-[#E50914] transition-colors"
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
                        className="col-span-7 px-4 py-2.5 rounded-lg bg-[#0F0F13] border border-white/[0.1] text-white text-right font-mono placeholder:text-zinc-500 focus:border-[#E50914] transition-colors"
                      />
                    </div>
                  </div>
                </>
              )}

              <div>
                <label htmlFor="auth-email" className="block text-sm font-medium text-zinc-200 mb-1.5">
                  البريد الإلكتروني
                </label>
                <input
                  id="auth-email"
                  type="email"
                  dir="ltr"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@sagb.agency"
                  className="w-full px-4 py-2.5 rounded-lg bg-[#0F0F13] border border-white/[0.1] text-white text-right placeholder:text-zinc-500 focus:border-[#E50914] transition-colors"
                  required
                />
              </div>

              <div>
                <label htmlFor="auth-password" className="block text-sm font-medium text-zinc-200 mb-1.5">
                  كلمة المرور
                </label>
                <input
                  id="auth-password"
                  type="password"
                  dir="ltr"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full px-4 py-2.5 rounded-lg bg-[#0F0F13] border border-white/[0.1] text-white text-right placeholder:text-zinc-500 focus:border-[#E50914] transition-colors"
                  required
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full mt-2 flex items-center justify-center gap-2 px-5 py-3 rounded-lg bg-[#E50914] hover:bg-[#FF1E2D] disabled:opacity-60 text-white font-bold text-sm sagb-cta-glow transition-all cursor-pointer"
              >
                <span>{mode === 'login' ? 'دخول' : 'إنشاء الحساب'}</span>
                <ArrowLeft className="w-4 h-4" />
              </button>
            </form>

            <div className="my-6 flex items-center gap-3 text-xs text-zinc-500">
              <div className="h-px flex-1 bg-white/[0.08]" />
              <span>أو</span>
              <div className="h-px flex-1 bg-white/[0.08]" />
            </div>

            <button
              type="button"
              onClick={handleGoogle}
              disabled={submitting}
              className="w-full flex items-center justify-center gap-2.5 px-5 py-3 rounded-lg bg-[#14141A] hover:bg-[#1C1C24] border border-white/[0.12] text-white text-sm font-semibold transition-colors cursor-pointer"
            >
              <ShieldCheck className="w-4 h-4 text-[#E50914]" />
              <span>المتابعة بحساب Google الموثّق</span>
            </button>
          </motion.div>
        </div>
      </section>
    </div>
  );
};
