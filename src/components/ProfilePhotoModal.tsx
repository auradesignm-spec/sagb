import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Camera, Link2, Save, Trash2, Upload, X } from 'lucide-react';
import { usePortal } from '../context/PortalContext';
import {
  AVATAR_ACCESSORIES,
  clearLocalAvatar,
  loadAvatarAccessory,
  loadLocalAvatar,
  prepareAvatarUpload,
  saveAvatarAccessory,
  withAvatarVersion,
  type AvatarAccessoryId,
  type PreparedAvatarUpload,
} from '../lib/avatarAccessories';
import { pickText, useLang } from '../lib/i18n';
import { isSafePhotoUrl } from '../lib/onboarding';
import { Avatar } from './Avatar';
import { AvatarWithFlame } from './AvatarWithFlame';

interface ProfilePhotoModalProps {
  open: boolean;
  onClose: () => void;
}

export const ProfilePhotoModal: React.FC<ProfilePhotoModalProps> = ({ open, onClose }) => {
  const { currentUser, uploadMyAvatar, updateMyAvatarUrl, showToast } = usePortal();
  const lang = useLang();
  const isEn = lang === 'en';
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [photoDraft, setPhotoDraft] = useState('');
  const [urlInput, setUrlInput] = useState('');
  const [showUrlField, setShowUrlField] = useState(false);
  const [pendingUpload, setPendingUpload] = useState<PreparedAvatarUpload | null>(null);
  const [removedExplicitly, setRemovedExplicitly] = useState(false);
  const [accessory, setAccessory] = useState<AvatarAccessoryId>('none');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open || !currentUser?.uid) return;
    const savedLocal = loadLocalAvatar(currentUser.uid);
    // Cloud photoURL always wins over any stale browser local cache
    const initialPhoto = currentUser.photoURL || savedLocal || '';
    setPhotoDraft(initialPhoto);
    setUrlInput(currentUser.photoURL || '');
    setShowUrlField(false);
    setPendingUpload(null);
    setRemovedExplicitly(false);
    setAccessory(loadAvatarAccessory(currentUser.uid));
    setError('');
    setSaving(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, currentUser?.uid]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, saving, onClose]);

  if (!currentUser) return null;

  const previewSrc =
    pendingUpload?.dataUrl ||
    (removedExplicitly
      ? undefined
      : withAvatarVersion(
          photoDraft,
          photoDraft === currentUser.photoURL ? currentUser.photoUpdatedAt : undefined
        )) ||
    undefined;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError('');
    try {
      const prepared = await prepareAvatarUpload(file);
      setPendingUpload(prepared);
      setPhotoDraft(prepared.dataUrl);
      setRemovedExplicitly(false);
      setShowUrlField(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذّر تجهيز ملف الصورة.');
    }
  };

  const handleApplyUrl = () => {
    const trimmed = urlInput.trim();
    setError('');
    if (trimmed && !isSafePhotoUrl(trimmed)) {
      setError(
        pickText(
          lang,
          'أدخل رابط صورة يبدأ بـ https:// أو اختر صورة من جهازك.',
          'Enter a valid https:// image URL or upload from your device.'
        )
      );
      return;
    }
    setPendingUpload(null);
    setPhotoDraft(trimmed);
    setRemovedExplicitly(!trimmed);
  };

  const handleRemovePhoto = () => {
    setError('');
    setPendingUpload(null);
    setPhotoDraft('');
    setUrlInput('');
    setShowUrlField(false);
    setRemovedExplicitly(true);
  };

  const handleSave = async () => {
    setError('');
    setSaving(true);
    try {
      const typedUrl = showUrlField ? urlInput.trim() : '';
      let nextUrl = !pendingUpload && typedUrl ? typedUrl : photoDraft.trim();
      let usedServerFallback = false;

      if (pendingUpload) {
        const uploaded = await uploadMyAvatar(pendingUpload);
        if (!uploaded.ok || !uploaded.url) {
          setError(
            uploaded.error ||
              pickText(
                lang,
                'تعذّر رفع الصورة الشخصية إلى التخزين السحابي حالياً.',
                'Failed to upload profile photo to cloud storage.'
              )
          );
          setSaving(false);
          return;
        }
        nextUrl = uploaded.url;
        usedServerFallback = uploaded.storageProvider === 'server';
        clearLocalAvatar(currentUser.uid);
      } else if (!nextUrl) {
        if (!removedExplicitly && currentUser.photoURL) {
          // Guard against accidental blank draft wiping an existing saved avatar
          nextUrl = currentUser.photoURL;
        } else {
          clearLocalAvatar(currentUser.uid);
        }
      } else if (nextUrl.startsWith('data:image/')) {
        setError(
          pickText(
            lang,
            'أعد اختيار الصورة لرفعها وحفظها بشكل دائم عبر جميع الأجهزة.',
            'Re-select the image to upload and sync it permanently across all devices.'
          )
        );
        setSaving(false);
        return;
      } else if (!isSafePhotoUrl(nextUrl)) {
        setError(
          pickText(
            lang,
            'رابط الصورة غير صالح. يجب أن يبدأ بـ https://.',
            'Invalid image URL. It must start with https://.'
          )
        );
        setSaving(false);
        return;
      }

      const photoChanged =
        Boolean(pendingUpload) ||
        removedExplicitly ||
        nextUrl !== (currentUser.photoURL || '');
      if (photoChanged) {
        const res = await updateMyAvatarUrl(nextUrl, {
          explicitRemove: removedExplicitly && !nextUrl,
        });
        if (!res.ok) {
          setError(res.error || pickText(lang, 'تعذّر حفظ الصورة.', 'Failed to save photo.'));
          setSaving(false);
          return;
        }
      }
      clearLocalAvatar(currentUser.uid);

      saveAvatarAccessory(currentUser.uid, accessory);
      showToast(
        usedServerFallback
          ? pickText(
              lang,
              'تم حفظ الصورة الشخصية وتحديثها بنجاح عبر الخادم الاحتياطي.',
              'Profile photo saved and updated via backup server.'
            )
          : pickText(
              lang,
              'تم تحديث الصورة والإكسسوار الشخصي وحفظهما بنجاح.',
              'Profile photo and accessory updated and saved successfully.'
            ),
        'success'
      );
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center p-3 sm:p-4 no-print"
          role="dialog"
          aria-modal="true"
          aria-labelledby="profile-photo-modal-title"
          dir={isEn ? 'ltr' : 'rtl'}
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => !saving && onClose()}
            className="fixed inset-0 bg-black/70 backdrop-blur-sm"
            aria-hidden="true"
          />

          <motion.div
            initial={{ opacity: 0, y: 12, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.97 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="relative z-10 w-full max-w-lg max-h-[90dvh] flex flex-col rounded-2xl bg-[var(--surface)] text-[var(--text)] border border-[var(--border)] shadow-2xl overflow-hidden"
          >
            {/* Header */}
            <div className="px-4 sm:px-5 py-3.5 border-b border-[var(--border-subtle)] flex items-center justify-between gap-3 shrink-0 bg-[var(--surface)]">
              <div className="flex items-center gap-2.5 min-w-0">
                <Camera className="w-5 h-5 text-[#630404] dark:text-[#e25d5d] shrink-0" />
                <h2
                  id="profile-photo-modal-title"
                  className="text-base sm:text-lg font-extrabold truncate"
                >
                  {pickText(lang, 'تعديل الصورة والإكسسوار', 'Edit Photo & Accessory')}
                </h2>
              </div>
              <button
                type="button"
                disabled={saving}
                onClick={onClose}
                aria-label={pickText(lang, 'إغلاق', 'Close')}
                className="p-1.5 rounded-lg text-[var(--text)] opacity-60 hover:opacity-100 hover:bg-[var(--hover-bg)] transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 min-h-0 p-4 sm:p-5 space-y-4 overflow-y-auto">
              {/* Live Preview + Upload Controls */}
              <div className="flex flex-col sm:flex-row items-center gap-4">
                <div className="p-2.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--hover-bg)] shrink-0">
                  <AvatarWithFlame
                    member={
                      removedExplicitly
                        ? { ...currentUser, photoURL: undefined, photoUpdatedAt: undefined }
                        : currentUser
                    }
                    name={currentUser.displayName}
                    src={previewSrc}
                    accessory={accessory}
                    size="xl"
                    disablePreview
                    showFlameChip={false}
                  />
                </div>

                <div className="flex-1 w-full space-y-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={saving}
                    className="sagb-btn-red w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-extrabold cursor-pointer disabled:opacity-60"
                  >
                    <Upload className="w-4 h-4" />
                    <span>
                      {pickText(lang, 'اختيار صورة من الجهاز', 'Upload from Device')}
                    </span>
                  </button>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowUrlField((prev) => !prev)}
                      disabled={saving}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-[var(--border)] text-xs font-bold text-[var(--text)] hover:bg-[var(--hover-bg)] transition-colors cursor-pointer"
                    >
                      <Link2 className="w-3.5 h-3.5" />
                      <span>{pickText(lang, 'رابط صورة', 'Image URL')}</span>
                    </button>
                    {previewSrc && (
                      <button
                        type="button"
                        onClick={handleRemovePhoto}
                        disabled={saving}
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-red-500/35 text-xs font-bold text-red-600 dark:text-red-400 hover:bg-red-500/10 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>{pickText(lang, 'إزالة', 'Remove')}</span>
                      </button>
                    )}
                  </div>

                  {pendingUpload ? (
                    <p
                      dir="ltr"
                      className={`text-[11px] font-bold text-emerald-700 dark:text-emerald-400 ${
                        isEn ? 'text-left' : 'text-right'
                      }`}
                    >
                      {pickText(
                        lang,
                        `جاهزة للحفظ (${pendingUpload.extension.toUpperCase()} · ${Math.max(1, Math.round(pendingUpload.sizeBytes / 1024))} KB)`,
                        `Ready to save (${pendingUpload.extension.toUpperCase()} · ${Math.max(1, Math.round(pendingUpload.sizeBytes / 1024))} KB)`
                      )}
                    </p>
                  ) : (
                    <p className="text-[11px] text-[var(--text)] opacity-60 leading-relaxed">
                      {pickText(
                        lang,
                        'PNG أو JPG أو WebP أو GIF · الحد الأقصى 5 MB',
                        'PNG, JPG, WebP, or GIF · Max 5 MB'
                      )}
                    </p>
                  )}
                </div>
              </div>

              {/* Optional URL input */}
              {showUrlField && (
                <div className="flex items-center gap-2">
                  <input
                    type="url"
                    dir="ltr"
                    value={urlInput}
                    onChange={(e) => setUrlInput(e.target.value)}
                    maxLength={1000}
                    placeholder="https://example.com/avatar.jpg"
                    className={`flex-1 px-3.5 py-2 rounded-xl border border-[var(--border)] bg-transparent text-sm font-mono ${
                      isEn ? 'text-left' : 'text-right'
                    } focus:border-[#630404] focus:outline-none`}
                  />
                  <button
                    type="button"
                    onClick={handleApplyUrl}
                    className="px-3.5 py-2 rounded-xl border border-[var(--border)] text-xs font-bold hover:bg-[var(--hover-bg)] cursor-pointer whitespace-nowrap"
                  >
                    {pickText(lang, 'تطبيق', 'Apply')}
                  </button>
                </div>
              )}

              {/* Accessories Picker */}
              <div className="space-y-2.5 pt-3 border-t border-[var(--border-subtle)]">
                <div>
                  <h3 className="text-sm font-extrabold text-[var(--text)]">
                    {pickText(lang, 'اختر إكسسوار الصورة', 'Choose Avatar Accessory')}
                  </h3>
                  <p className="text-xs text-[var(--text)] opacity-65 mt-0.5">
                    {pickText(
                      lang,
                      'يظهر الإكسسوار مباشرة على صورتك في الملف الشخصي والقائمة الجانبية.',
                      'Shown directly on your avatar in your profile and sidebar.'
                    )}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  {AVATAR_ACCESSORIES.map((item) => {
                    const active = accessory === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setAccessory(item.id)}
                        className={`flex flex-col items-center text-center gap-2 p-3 rounded-xl border transition-all cursor-pointer ${
                          active
                            ? 'border-[#630404] bg-[#630404]/10 ring-1 ring-[#630404]/40'
                            : 'border-[var(--border-subtle)] hover:border-[var(--border)] hover:bg-[var(--hover-bg)]'
                        }`}
                      >
                        <Avatar
                          name={currentUser.displayName}
                          src={previewSrc}
                          accessory={item.id}
                          size="md"
                        />
                        <div>
                          <div className="text-xs font-extrabold text-[var(--text)]">
                            {isEn ? item.labelEn : item.labelAr}
                          </div>
                          <div className="text-[11px] text-[var(--text)] opacity-65 mt-0.5 leading-snug">
                            {isEn ? item.descEn : item.descAr}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {error && (
                <div
                  role="alert"
                  className="text-xs font-semibold text-red-600 dark:text-red-300 bg-red-500/10 border border-red-500/35 rounded-xl px-3.5 py-2.5"
                >
                  {error}
                </div>
              )}
            </div>

            {/* Footer Actions — Always pinned & visible */}
            <div className="px-4 sm:px-5 py-3 border-t border-[var(--border-subtle)] bg-[var(--surface)] flex items-center justify-end gap-2.5 shrink-0">
              <button
                type="button"
                disabled={saving}
                onClick={onClose}
                className="px-4 py-2 rounded-xl border border-[var(--border)] text-xs font-bold text-[var(--text)] hover:bg-[var(--hover-bg)] transition-colors cursor-pointer disabled:opacity-50"
              >
                {pickText(lang, 'إلغاء', 'Cancel')}
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleSave}
                className="sagb-btn-red inline-flex items-center gap-1.5 px-5 py-2 rounded-xl text-xs font-extrabold cursor-pointer disabled:opacity-60"
              >
                <Save className="w-3.5 h-3.5" />
                <span>
                  {saving
                    ? pickText(lang, 'جارٍ الحفظ...', 'Saving...')
                    : pickText(lang, 'حفظ التغييرات', 'Save Changes')}
                </span>
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
