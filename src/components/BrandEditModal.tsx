import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, ImagePlus, Link2, RotateCcw, Upload, X } from 'lucide-react';
import { usePortal } from '../context/PortalContext';
import {
  BRANDING_MAX_BYTES,
  DEFAULT_BRANDING,
  deriveLogoMark,
  siteBrandingSchema,
} from '../lib/branding';
import { BrandLogo } from './BrandLogo';

interface BrandEditModalProps {
  open: boolean;
  initialFocus?: 'name' | 'logo';
  onClose: () => void;
}

async function resizeImageToPngBase64(file: File): Promise<string> {
  if (!['image/png', 'image/webp', 'image/jpeg'].includes(file.type)) {
    throw new Error('يُسمح فقط برفع صور PNG أو WebP أو JPG.');
  }

  // If file is already compact (<= 480 KB), try reading directly first
  if (file.size <= 480 * 1024) {
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('تعذّر قراءة ملف الصورة.'));
      reader.readAsDataURL(file);
    });
  }

  // Otherwise downscale smoothly to max 512px PNG/WebP client-side
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('تعذّر تحميل الصورة للمعالجة.'));
      el.src = objectUrl;
    });

    const maxSide = 512;
    const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
    const targetW = Math.max(16, Math.round(img.width * scale));
    const targetH = Math.max(16, Math.round(img.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('المتصفح لا يدعم ضغط الصورة حالياً.');
    ctx.drawImage(img, 0, 0, targetW, targetH);

    const webp = canvas.toDataURL('image/webp', 0.9);
    if (webp.startsWith('data:image/webp') && webp.length < 680_000) {
      return webp;
    }
    return canvas.toDataURL('image/png');
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export const BrandEditModal: React.FC<BrandEditModalProps> = ({
  open,
  initialFocus = 'name',
  onClose,
}) => {
  const { branding, uploadBrandLogo, updateSiteBranding } = usePortal();
  const [siteName, setSiteName] = useState(branding.siteName);
  const [logoMark, setLogoMark] = useState(branding.logoMark);
  const [logoUrl, setLogoUrl] = useState(branding.logoUrl);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [showUrlInput, setShowUrlInput] = useState(false);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setSiteName(branding.siteName);
    setLogoMark(branding.logoMark);
    setLogoUrl(branding.logoUrl);
    setError('');
    setShowUrlInput(Boolean(branding.logoUrl && /^https:\/\//.test(branding.logoUrl)));
    if (initialFocus === 'name') {
      const t = window.setTimeout(() => nameInputRef.current?.select(), 60);
      return () => window.clearTimeout(t);
    }
  }, [open, branding.siteName, branding.logoMark, branding.logoUrl, initialFocus]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving && !uploading) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, saving, uploading, onClose]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError('');

    if (file.size > 8 * 1024 * 1024) {
      setError('حجم الصورة كبير جداً (الحد الأقصى قبل الضغط 8 MB).');
      return;
    }

    setUploading(true);
    try {
      const dataUrl = await resizeImageToPngBase64(file);
      // Quick check on decoded estimate
      const rawBase64 = dataUrl.split(',')[1] || '';
      const approxBytes = Math.ceil((rawBase64.length * 3) / 4);
      if (approxBytes > BRANDING_MAX_BYTES) {
        setError('تعذّر ضغط الشعار لأقل من 512 KB. اختر صورة أصغر.');
        return;
      }
      const res = await uploadBrandLogo(dataUrl);
      if (!res.ok || !res.url) {
        setError(res.error || 'تعذّر رفع صورة الشعار.');
        return;
      }
      setLogoUrl(res.url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذّر رفع صورة الشعار.');
    } finally {
      setUploading(false);
    }
  };

  const handleResetDefault = () => {
    setLogoUrl('');
    setLogoMark(deriveLogoMark(siteName, DEFAULT_BRANDING.logoMark));
    setError('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const nextMark = logoMark.trim() || deriveLogoMark(siteName);
    const parsed = siteBrandingSchema.safeParse({
      siteName,
      logoMark: nextMark,
      logoUrl,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message || 'تحقق من بيانات الهوية.');
      return;
    }

    setSaving(true);
    try {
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
          aria-label="تعديل اسم الموقع والشعار"
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => !saving && !uploading && onClose()}
            className="fixed inset-0 bg-black/75 backdrop-blur-sm"
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 6 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="relative z-10 w-full max-w-md rounded-2xl bg-[#14141A] border border-white/[0.12] shadow-2xl overflow-hidden"
          >
            <div className="h-1 bg-[#E50914]" />

            <div className="px-6 py-4 border-b border-white/[0.08] flex items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-extrabold text-white">تعديل هوية الموقع</h2>
                <p className="text-xs text-[#A1A1AA]">
                  صلاحية سوبر أدمن — يتحدّث الاسم والشعار في كامل البوابة
                </p>
              </div>
              <button
                type="button"
                aria-label="إغلاق"
                disabled={saving || uploading}
                onClick={onClose}
                className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/[0.06] cursor-pointer disabled:opacity-50"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-5">
              {/* Live Preview Bar */}
              <div className="p-4 rounded-xl bg-[#0F0F13] border border-white/[0.08] flex items-center justify-between gap-4">
                <div className="flex items-center gap-3 min-w-0">
                  <BrandLogo
                    logoUrl={logoUrl}
                    logoMark={logoMark || deriveLogoMark(siteName)}
                    siteName={siteName || DEFAULT_BRANDING.siteName}
                    size="lg"
                  />
                  <div className="min-w-0">
                    <div className="text-lg font-extrabold text-white truncate">
                      {siteName.trim() || DEFAULT_BRANDING.siteName}
                    </div>
                    <div className="text-[11px] text-[#A1A1AA]">معاينة مباشرة للشريط الجانبي</div>
                  </div>
                </div>

                {logoUrl && (
                  <button
                    type="button"
                    onClick={handleResetDefault}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-zinc-300 hover:text-white bg-white/[0.05] hover:bg-white/[0.1] transition-colors cursor-pointer shrink-0"
                    title="استعادة الشعار النصي الافتراضي"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>افتراضي</span>
                  </button>
                )}
              </div>

              {/* Site Name */}
              <div className="space-y-1.5">
                <label htmlFor="brand-site-name" className="block text-xs font-bold text-zinc-200">
                  اسم الموقع <span className="text-[#FF1E2D]">*</span>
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
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#070709] border border-white/[0.12] focus:border-[#E50914] focus:outline-none text-sm text-white placeholder:text-zinc-600 transition-colors"
                />
              </div>

              {/* Logo Upload & Fallback Mark */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-zinc-200">صورة الشعار</span>
                  <button
                    type="button"
                    onClick={() => setShowUrlInput((prev) => !prev)}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-zinc-400 hover:text-white cursor-pointer"
                  >
                    <Link2 className="w-3.5 h-3.5" />
                    <span>{showUrlInput ? 'إخفاء الرابط' : 'استخدام رابط صورة'}</span>
                  </button>
                </div>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/webp,image/jpeg"
                  onChange={handleFileChange}
                  className="hidden"
                />

                <button
                  type="button"
                  disabled={uploading || saving}
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full flex items-center justify-center gap-2.5 px-4 py-3 rounded-xl border border-dashed border-white/[0.18] hover:border-[#E50914]/70 bg-[#0F0F13] hover:bg-[#E50914]/[0.06] text-sm font-semibold text-zinc-200 hover:text-white transition-colors cursor-pointer disabled:opacity-60"
                >
                  {uploading ? (
                    <>
                      <Upload className="w-4 h-4 animate-pulse text-[#FF1E2D]" />
                      <span>جارٍ رفع وتجهيز الشعار...</span>
                    </>
                  ) : (
                    <>
                      <ImagePlus className="w-4 h-4 text-[#FF1E2D]" />
                      <span>{logoUrl ? 'تغيير صورة الشعار من الجهاز' : 'رفع صورة الشعار (PNG / WebP / JPG)'}</span>
                    </>
                  )}
                </button>

                {showUrlInput && (
                  <input
                    type="url"
                    dir="ltr"
                    maxLength={500}
                    value={logoUrl}
                    onChange={(e) => setLogoUrl(e.target.value)}
                    placeholder="https://example.com/logo.png"
                    className="w-full px-3.5 py-2 rounded-xl bg-[#070709] border border-white/[0.12] focus:border-[#E50914] focus:outline-none text-xs font-mono text-zinc-200 placeholder:text-zinc-600 transition-colors"
                  />
                )}

                {!logoUrl && (
                  <div className="flex items-center justify-between gap-3 pt-1">
                    <label htmlFor="brand-logo-mark" className="text-xs text-[#A1A1AA]">
                      الحرف داخل الشعار الافتراضي
                    </label>
                    <input
                      id="brand-logo-mark"
                      type="text"
                      maxLength={3}
                      value={logoMark}
                      onChange={(e) => setLogoMark(e.target.value)}
                      className="w-20 text-center px-2.5 py-1.5 rounded-lg bg-[#070709] border border-white/[0.12] focus:border-[#E50914] focus:outline-none text-sm font-extrabold text-white"
                    />
                  </div>
                )}
              </div>

              {error && (
                <div className="p-3 rounded-xl bg-[#220B0E] border border-red-500/35 text-xs font-semibold text-red-200">
                  {error}
                </div>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-white/[0.08]">
                <button
                  type="button"
                  disabled={saving || uploading}
                  onClick={onClose}
                  className="px-4 py-2.5 rounded-xl text-sm font-semibold text-zinc-300 hover:text-white hover:bg-white/[0.06] cursor-pointer disabled:opacity-50"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={saving || uploading}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#E50914] hover:bg-[#FF1E2D] text-white text-sm font-bold shadow-lg shadow-[#E50914]/20 transition-colors cursor-pointer disabled:opacity-60"
                >
                  <Check className="w-4 h-4" />
                  <span>{saving ? 'جارٍ الحفظ...' : 'حفظ الهوية'}</span>
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
