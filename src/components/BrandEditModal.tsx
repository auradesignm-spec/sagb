import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, ImagePlus, Link2, RotateCcw, Sparkles, Upload, X } from 'lucide-react';
import { usePortal } from '../context/PortalContext';
import {
  BRANDING_MAX_BYTES,
  DEFAULT_BRANDING,
  deriveLogoMark,
  siteBrandingSchema,
  validateLogoBuffer,
} from '../lib/branding';
import { BrandLogo } from './BrandLogo';

interface BrandEditModalProps {
  open: boolean;
  initialFocus?: 'name' | 'logo' | 'title';
  context?: 'global' | 'auth';
  onClose: () => void;
}

interface PendingLocalLogo {
  bytes: Uint8Array;
  mimeType: string;
  previewUrl: string;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('تعذّر قراءة ملف الصورة.'));
    reader.readAsDataURL(file);
  });
}

export const BrandEditModal: React.FC<BrandEditModalProps> = ({
  open,
  initialFocus = 'name',
  context = 'global',
  onClose,
}) => {
  const {
    branding,
    resolvedLogoUrl,
    hasLocalLogo,
    currentUser,
    saveLocalLogo,
    clearLocalLogo,
    uploadBrandLogo,
    updateSiteBranding,
    showToast,
  } = usePortal();

  const isAdminSession = currentUser?.role === 'admin';

  const [siteName, setSiteName] = useState(branding.siteName);
  const [logoMark, setLogoMark] = useState(branding.logoMark);
  const [logoUrl, setLogoUrl] = useState(branding.logoUrl);
  const [authTitle, setAuthTitle] = useState(branding.authTitle || DEFAULT_BRANDING.authTitle || '');
  const [authSubtitle, setAuthSubtitle] = useState(
    branding.authSubtitle || DEFAULT_BRANDING.authSubtitle || ''
  );
  const [heroTitle, setHeroTitle] = useState(branding.heroTitle || DEFAULT_BRANDING.heroTitle || '');
  const [pendingLocal, setPendingLocal] = useState<PendingLocalLogo | null>(null);
  const [dropLocalLogo, setDropLocalLogo] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [localNotice, setLocalNotice] = useState('');
  const [showUrlInput, setShowUrlInput] = useState(false);

  const nameInputRef = useRef<HTMLInputElement>(null);
  const titleInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const pendingPreviewRef = useRef<string>('');

  const replacePendingLocal = (next: PendingLocalLogo | null) => {
    if (pendingPreviewRef.current) {
      URL.revokeObjectURL(pendingPreviewRef.current);
      pendingPreviewRef.current = '';
    }
    if (next) {
      pendingPreviewRef.current = next.previewUrl;
    }
    setPendingLocal(next);
  };

  useEffect(() => {
    return () => {
      if (pendingPreviewRef.current) {
        URL.revokeObjectURL(pendingPreviewRef.current);
        pendingPreviewRef.current = '';
      }
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    setSiteName(branding.siteName);
    setLogoMark(branding.logoMark);
    setLogoUrl(branding.logoUrl);
    setAuthTitle(branding.authTitle || DEFAULT_BRANDING.authTitle || '');
    setAuthSubtitle(branding.authSubtitle || DEFAULT_BRANDING.authSubtitle || '');
    setHeroTitle(branding.heroTitle || DEFAULT_BRANDING.heroTitle || '');
    replacePendingLocal(null);
    setDropLocalLogo(false);
    setError('');
    setLocalNotice('');
    setShowUrlInput(Boolean(branding.logoUrl && /^https:\/\//.test(branding.logoUrl)));
    if (initialFocus === 'name') {
      const t = window.setTimeout(() => nameInputRef.current?.select(), 60);
      return () => window.clearTimeout(t);
    }
    if (initialFocus === 'title') {
      const t = window.setTimeout(() => titleInputRef.current?.select(), 60);
      return () => window.clearTimeout(t);
    }
  }, [
    open,
    branding.siteName,
    branding.logoMark,
    branding.logoUrl,
    branding.authTitle,
    branding.authSubtitle,
    branding.heroTitle,
    initialFocus,
  ]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving && !uploading) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, saving, uploading, onClose]);

  const previewLogoUrl =
    pendingLocal?.previewUrl || (!dropLocalLogo && hasLocalLogo ? resolvedLogoUrl : logoUrl);

  const stageLocalFile = async (file: File): Promise<boolean> => {
    const rawBytes = new Uint8Array(await file.arrayBuffer());
    const inspection = validateLogoBuffer(rawBytes);
    if (!inspection.valid || !inspection.mimeType || !inspection.extension) {
      setError(inspection.error || 'ملف الصورة المختار غير صالح.');
      return false;
    }
    const safeBytes =
      inspection.extension === 'svg' && inspection.sanitizedSvg
        ? new TextEncoder().encode(inspection.sanitizedSvg)
        : rawBytes;
    const copy = new Uint8Array(safeBytes.byteLength);
    copy.set(safeBytes);
    const previewUrl = URL.createObjectURL(new Blob([copy], { type: inspection.mimeType }));
    replacePendingLocal({ bytes: copy, mimeType: inspection.mimeType, previewUrl });
    setDropLocalLogo(false);
    setLocalNotice(
      isAdminSession
        ? 'تم تحميل الشعار من جهازك بنجاح (بما في ذلك الحركة الأصلية) وسيُحفظ في هذا المتصفح مباشرة.'
        : 'تم تحميل الشعار بنجاح! سيُحفظ مباشرة في هذا المتصفح لعرضه في صفحة تسجيل الدخول. سجّل الدخول كأدمن لمزامنته لجميع الأجهزة.'
    );
    return true;
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError('');
    setLocalNotice('');

    if (file.size > BRANDING_MAX_BYTES) {
      setError(
        `حجم الصورة يتجاوز الحد المسموح (${Math.round(BRANDING_MAX_BYTES / (1024 * 1024))} MB).`
      );
      return;
    }

    setUploading(true);
    try {
      // On the login page (not signed in as admin), validate & stage locally into IndexedDB
      if (!isAdminSession) {
        await stageLocalFile(file);
        return;
      }

      // Admin session: try server upload first so all members see it
      const dataUrl = await readFileAsDataUrl(file);
      const res = await uploadBrandLogo(dataUrl);

      if (res.ok && res.url) {
        replacePendingLocal(null);
        setDropLocalLogo(true);
        setLogoUrl(res.url);
        return;
      }

      if (res.status === 404 || res.status === 401 || res.status === 403) {
        await stageLocalFile(file);
        return;
      }

      setError(res.error || 'تعذّر رفع صورة الشعار.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذّر رفع صورة الشعار.');
    } finally {
      setUploading(false);
    }
  };

  const handleResetDefault = () => {
    replacePendingLocal(null);
    setDropLocalLogo(true);
    setLogoUrl('');
    setLogoMark(deriveLogoMark(siteName, DEFAULT_BRANDING.logoMark));
    setError('');
    setLocalNotice('');
  };

  const handleResetCopy = () => {
    setAuthTitle(DEFAULT_BRANDING.authTitle || '');
    setAuthSubtitle(DEFAULT_BRANDING.authSubtitle || '');
    setHeroTitle(DEFAULT_BRANDING.heroTitle || '');
    setError('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const nextMark = logoMark.trim() || deriveLogoMark(siteName);
    const parsed = siteBrandingSchema.safeParse({
      siteName,
      logoMark: nextMark,
      logoUrl: pendingLocal ? branding.logoUrl : logoUrl,
      authTitle: authTitle.trim() || DEFAULT_BRANDING.authTitle,
      authSubtitle: authSubtitle.trim() || DEFAULT_BRANDING.authSubtitle,
      heroTitle: heroTitle.trim() || DEFAULT_BRANDING.heroTitle,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message || 'تحقق من بيانات الهوية.');
      return;
    }

    setSaving(true);
    try {
      if (pendingLocal) {
        const savedLocal = await saveLocalLogo(pendingLocal.bytes, pendingLocal.mimeType);
        if (!savedLocal) {
          setError('تعذّر حفظ صورة الشعار في ذاكرة المتصفح.');
          return;
        }
        replacePendingLocal(null);
        await updateSiteBranding({
          siteName: parsed.data.siteName,
          logoMark: parsed.data.logoMark,
          logoUrl: branding.logoUrl,
          authTitle: parsed.data.authTitle,
          authSubtitle: parsed.data.authSubtitle,
          heroTitle: parsed.data.heroTitle,
        });
        showToast('تم حفظ الشعار وعنوان الصفحة بنجاح.', 'success');
        onClose();
        return;
      }

      if (dropLocalLogo) {
        await clearLocalLogo();
      }

      const res = await updateSiteBranding(parsed.data);
      if (!res.ok) {
        setError(res.error || 'تعذّر حفظ تعديلات الهوية.');
        return;
      }
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <div
          dir="rtl"
          role="dialog"
          aria-modal="true"
          aria-label="تعديل الشعار وعنوان الصفحة"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 overflow-y-auto"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={() => !saving && !uploading && onClose()}
            className="fixed inset-0 bg-black/75 backdrop-blur-md"
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 10 }}
            transition={{ type: 'spring', stiffness: 420, damping: 32 }}
            className="relative z-10 w-full max-w-lg my-auto rounded-2xl sagb-modal-surface shadow-2xl overflow-hidden"
          >
            <div className="h-1.5 bg-gradient-to-l from-[#FF1E2D] via-[#E50914] to-[#9E000A]" />

            <div className="px-6 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-[#E50914] text-white flex items-center justify-center shrink-0 shadow-lg shadow-[#E50914]/35">
                  <Sparkles className="w-4 h-4 text-white" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-base font-extrabold text-[var(--text)] leading-tight">
                    {context === 'auth' ? 'تعديل شعار وعنوان صفحة الدخول' : 'تعديل هوية الموقع'}
                  </h2>
                  <p className="text-xs text-[var(--text)] opacity-70 truncate">
                    {isAdminSession
                      ? 'يتحدّث الاسم والشعار في كامل البوابة مباشرة'
                      : 'التعديلات تُحفظ فوراً في هذا المتصفح (سجّل كأدمن للمزامنة)'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="إغلاق"
                disabled={saving || uploading}
                onClick={onClose}
                className="p-2 rounded-xl text-[var(--text)] opacity-70 hover:opacity-100 hover:bg-[var(--hover-bg)] transition-all cursor-pointer disabled:opacity-40"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-5 max-h-[78vh] overflow-y-auto">
              {/* Live Preview Bar */}
              <motion.div
                layout
                className="p-4 rounded-xl border border-[var(--border)] bg-[var(--hover-bg)] flex items-center justify-between gap-4"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <BrandLogo
                    logoUrl={previewLogoUrl}
                    logoMark={logoMark || deriveLogoMark(siteName)}
                    siteName={siteName || DEFAULT_BRANDING.siteName}
                    size="lg"
                  />
                  <div className="min-w-0">
                    <div className="text-base font-extrabold text-[var(--text)] truncate">
                      {siteName.trim() || DEFAULT_BRANDING.siteName}
                    </div>
                    <div className="text-xs text-[var(--text)] opacity-70 truncate">
                      {authTitle.trim() || DEFAULT_BRANDING.authTitle}
                    </div>
                  </div>
                </div>

                {previewLogoUrl && (
                  <button
                    type="button"
                    onClick={handleResetDefault}
                    className="sagb-btn-white inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer shrink-0"
                    title="استعادة الشعار النصي الافتراضي"
                  >
                    <RotateCcw className="w-3.5 h-3.5 text-[#E50914]" />
                    <span>افتراضي</span>
                  </button>
                )}
              </motion.div>

              {/* Site Name + Monogram */}
              <div className="grid sm:grid-cols-4 gap-3">
                <div className="sm:col-span-3 space-y-1.5">
                  <label
                    htmlFor="brand-site-name"
                    className="block text-xs font-bold text-[var(--text)]"
                  >
                    اسم العلامة / الموقع <span className="text-[#E50914]">*</span>
                  </label>
                  <input
                    id="brand-site-name"
                    ref={nameInputRef}
                    type="text"
                    maxLength={40}
                    value={siteName}
                    onChange={(e) => {
                      const next = e.target.value;
                      setSiteName(next);
                      if (!logoMark || logoMark === deriveLogoMark(siteName)) {
                        setLogoMark(deriveLogoMark(next));
                      }
                    }}
                    placeholder="مثال: ساجب"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border)] focus:border-[#E50914] focus:outline-none text-sm font-semibold transition-colors"
                  />
                </div>
                <div className="space-y-1.5">
                  <label
                    htmlFor="brand-logo-mark"
                    className="block text-xs font-bold text-[var(--text)]"
                  >
                    حرف الشعار
                  </label>
                  <input
                    id="brand-logo-mark"
                    type="text"
                    maxLength={3}
                    value={logoMark}
                    placeholder={deriveLogoMark(siteName, DEFAULT_BRANDING.logoMark)}
                    onChange={(e) => setLogoMark(e.target.value)}
                    className="w-full text-center px-2.5 py-2.5 rounded-xl border border-[var(--border)] focus:border-[#E50914] focus:outline-none text-sm font-extrabold"
                  />
                </div>
              </div>

              {/* Login Page Titles */}
              <div className="space-y-3 pt-1 border-t border-[var(--border-subtle)]">
                <div className="flex items-center justify-between gap-2 pt-2">
                  <span className="text-xs font-extrabold text-[var(--text)]">
                    نصوص صفحة تسجيل الدخول
                  </span>
                  <button
                    type="button"
                    onClick={handleResetCopy}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-[#E50914] hover:underline cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>استعادة النصوص الافتراضية</span>
                  </button>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="brand-auth-title"
                    className="block text-xs font-bold text-[var(--text)]"
                  >
                    عنوان نموذج الدخول
                  </label>
                  <input
                    id="brand-auth-title"
                    ref={titleInputRef}
                    type="text"
                    maxLength={80}
                    value={authTitle}
                    onChange={(e) => setAuthTitle(e.target.value)}
                    placeholder={DEFAULT_BRANDING.authTitle}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border)] focus:border-[#E50914] focus:outline-none text-sm font-semibold transition-colors"
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="brand-auth-subtitle"
                    className="block text-xs font-bold text-[var(--text)]"
                  >
                    الوصف الفرعي أسفل العنوان
                  </label>
                  <input
                    id="brand-auth-subtitle"
                    type="text"
                    maxLength={160}
                    value={authSubtitle}
                    onChange={(e) => setAuthSubtitle(e.target.value)}
                    placeholder={DEFAULT_BRANDING.authSubtitle}
                    className="w-full px-3.5 py-2 rounded-xl border border-[var(--border)] focus:border-[#E50914] focus:outline-none text-sm transition-colors"
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="brand-hero-title"
                    className="block text-xs font-bold text-[var(--text)]"
                  >
                    العنوان الرئيسي للواجهة الجانبية
                  </label>
                  <input
                    id="brand-hero-title"
                    type="text"
                    maxLength={100}
                    value={heroTitle}
                    onChange={(e) => setHeroTitle(e.target.value)}
                    placeholder={DEFAULT_BRANDING.heroTitle}
                    className="w-full px-3.5 py-2 rounded-xl border border-[var(--border)] focus:border-[#E50914] focus:outline-none text-sm transition-colors"
                  />
                </div>
              </div>

              {/* Logo Upload */}
              <div className="space-y-2.5 pt-1 border-t border-[var(--border-subtle)]">
                <div className="flex items-center justify-between gap-2 pt-2">
                  <span className="text-xs font-extrabold text-[var(--text)]">صورة الشعار</span>
                  <button
                    type="button"
                    onClick={() => setShowUrlInput((prev) => !prev)}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-[#E50914] hover:underline cursor-pointer"
                  >
                    <Link2 className="w-3.5 h-3.5" />
                    <span>{showUrlInput ? 'إخفاء الرابط' : 'استخدام رابط صورة'}</span>
                  </button>
                </div>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*,.gif,.webp,.apng,.svg,.png,.jpg,.jpeg,.avif,.bmp,.ico,.tiff,.heic"
                  onChange={handleFileChange}
                  className="hidden"
                />

                <button
                  type="button"
                  disabled={uploading || saving}
                  onClick={() => fileInputRef.current?.click()}
                  className="sagb-btn-white sagb-btn-sheen w-full flex items-center justify-center gap-2.5 px-4 py-3 rounded-xl text-sm font-bold cursor-pointer disabled:opacity-60"
                >
                  {uploading ? (
                    <>
                      <Upload className="w-4 h-4 animate-bounce text-[#E50914]" />
                      <span>جارٍ رفع الشعار...</span>
                    </>
                  ) : (
                    <>
                      <ImagePlus className="w-4 h-4 text-[#E50914]" />
                      <span>
                        {previewLogoUrl
                          ? 'تغيير صورة الشعار (ثابتة أو متحركة)'
                          : 'رفع صورة الشعار من جهازك (حتى 15MB)'}
                      </span>
                    </>
                  )}
                </button>

                {showUrlInput && (
                  <div className="space-y-1.5">
                    <input
                      type="url"
                      dir="ltr"
                      maxLength={500}
                      value={logoUrl}
                      onChange={(e) => {
                        replacePendingLocal(null);
                        setDropLocalLogo(true);
                        setLocalNotice('');
                        setLogoUrl(e.target.value);
                      }}
                      placeholder="https://example.com/logo.gif"
                      className="w-full px-3.5 py-2 rounded-xl border border-[var(--border)] focus:border-[#E50914] focus:outline-none text-xs font-mono transition-colors"
                    />
                    <p className="text-[11px] text-[var(--text)] opacity-70">
                      يدعم روابط https:// المباشرة (GIF، WebP متحركة، PNG، SVG).
                    </p>
                  </div>
                )}
              </div>

              {localNotice && (
                <div className="p-3 rounded-xl border border-[#E50914]/50 bg-[#E50914]/10 text-xs font-semibold text-[var(--text)] leading-relaxed">
                  {localNotice}
                </div>
              )}

              {error && (
                <div
                  role="alert"
                  className="p-3 rounded-xl border border-[#E50914] bg-[#E50914]/12 text-xs font-bold text-[#E50914]"
                >
                  {error}
                </div>
              )}

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-[var(--border-subtle)]">
                <button
                  type="button"
                  disabled={saving || uploading}
                  onClick={onClose}
                  className="sagb-btn-white px-4 py-2.5 rounded-xl text-sm font-bold cursor-pointer disabled:opacity-50"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={saving || uploading}
                  className="sagb-btn-red sagb-btn-sheen sagb-cta-glow inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-extrabold cursor-pointer disabled:opacity-60"
                >
                  <Check className="w-4 h-4" />
                  <span>{saving ? 'جارٍ الحفظ...' : 'حفظ التعديلات'}</span>
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
