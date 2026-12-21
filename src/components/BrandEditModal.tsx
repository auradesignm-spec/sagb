import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, ImagePlus, Link2, RotateCcw, Upload, X } from 'lucide-react';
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
  initialFocus?: 'name' | 'logo';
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
  onClose,
}) => {
  const {
    branding,
    resolvedLogoUrl,
    hasLocalLogo,
    saveLocalLogo,
    clearLocalLogo,
    uploadBrandLogo,
    updateSiteBranding,
    showToast,
  } = usePortal();
  const [siteName, setSiteName] = useState(branding.siteName);
  const [logoMark, setLogoMark] = useState(branding.logoMark);
  const [logoUrl, setLogoUrl] = useState(branding.logoUrl);
  const [pendingLocal, setPendingLocal] = useState<PendingLocalLogo | null>(null);
  const [dropLocalLogo, setDropLocalLogo] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [localNotice, setLocalNotice] = useState('');
  const [showUrlInput, setShowUrlInput] = useState(false);
  const nameInputRef = useRef<HTMLInputElement>(null);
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
    replacePendingLocal(null);
    setDropLocalLogo(false);
    setError('');
    setLocalNotice('');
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

  const previewLogoUrl =
    pendingLocal?.previewUrl || (!dropLocalLogo && hasLocalLogo ? resolvedLogoUrl : logoUrl);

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
      // Read verbatim so animated GIF / WebP / APNG / SVG frames are preserved untouched
      const dataUrl = await readFileAsDataUrl(file);
      const res = await uploadBrandLogo(dataUrl);

      if (res.ok && res.url) {
        replacePendingLocal(null);
        setDropLocalLogo(true);
        setLogoUrl(res.url);
        return;
      }

      // On static/shared preview links where /api/branding/logo is unavailable (404),
      // validate magic bytes + sanitize SVG locally and store in IndexedDB immediately.
      if (res.status === 404) {
        const rawBytes = new Uint8Array(await file.arrayBuffer());
        const inspection = validateLogoBuffer(rawBytes);
        if (!inspection.valid || !inspection.mimeType || !inspection.extension) {
          setError(inspection.error || 'ملف الصورة المختار غير صالح.');
          return;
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
          'تم تحميل الشعار من جهازك بنجاح (بما في ذلك الحركة الأصلية). لأن رابط المعاينة الحالي لا يشغّل خادم الرفع، سيُحفظ في هذا المتصفح مباشرة؛ لمشاركته مع كل الأعضاء ارفعه من رابط التطوير (ais-dev).'
        );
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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const nextMark = logoMark.trim() || deriveLogoMark(siteName);
    const parsed = siteBrandingSchema.safeParse({
      siteName,
      logoMark: nextMark,
      logoUrl: pendingLocal ? branding.logoUrl : logoUrl,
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
        // Only write siteName / logoMark to Firestore if they changed (keeps Firestore valid & zero blobs)
        if (
          parsed.data.siteName !== branding.siteName ||
          parsed.data.logoMark !== branding.logoMark
        ) {
          await updateSiteBranding({
            siteName: parsed.data.siteName,
            logoMark: parsed.data.logoMark,
            logoUrl: branding.logoUrl,
          });
        }
        showToast('تم حفظ الشعار المتحرك من جهازك في هذا المتصفح بنجاح.', 'info');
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
                    logoUrl={previewLogoUrl}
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

                {previewLogoUrl && (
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
                  accept="image/*,.gif,.webp,.apng,.svg,.png,.jpg,.jpeg,.avif,.bmp,.ico,.tiff,.heic"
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
                      <span>جارٍ رفع الشعار...</span>
                    </>
                  ) : (
                    <>
                      <ImagePlus className="w-4 h-4 text-[#FF1E2D]" />
                      <span>
                        {previewLogoUrl
                          ? 'تغيير صورة الشعار (ثابتة أو متحركة)'
                          : 'رفع صورة الشعار — كل الصيغ والمتحركة (حتى 15MB)'}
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
                      className="w-full px-3.5 py-2 rounded-xl bg-[#070709] border border-white/[0.12] focus:border-[#E50914] focus:outline-none text-xs font-mono text-zinc-200 placeholder:text-zinc-600 transition-colors"
                    />
                    <p className="text-[11px] text-[#A1A1AA]">
                      يدعم روابط https:// المباشرة (بما في ذلك GIF وWebP المتحركة وPNG وSVG) وتعمل على جميع الأجهزة.
                    </p>
                  </div>
                )}

                {!previewLogoUrl && (
                  <div className="flex items-center justify-between gap-3 pt-1">
                    <label htmlFor="brand-logo-mark" className="text-xs text-[#A1A1AA]">
                      الحرف داخل الشعار الافتراضي
                    </label>
                    <input
                      id="brand-logo-mark"
                      type="text"
                      maxLength={3}
                      value={logoMark}
                      placeholder={deriveLogoMark(siteName, DEFAULT_BRANDING.logoMark)}
                      onChange={(e) => setLogoMark(e.target.value)}
                      className="w-20 text-center px-2.5 py-1.5 rounded-lg bg-[#070709] border border-white/[0.12] focus:border-[#E50914] focus:outline-none text-sm font-extrabold text-white"
                    />
                  </div>
                )}
              </div>

              {localNotice && (
                <div className="p-3 rounded-xl bg-[#0F0F13] border border-[#E50914]/50 text-xs font-semibold text-white leading-relaxed">
                  {localNotice}
                </div>
              )}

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
