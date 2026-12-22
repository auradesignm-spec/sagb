import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Camera, Link2, Save, Trash2, Upload, X } from 'lucide-react';
import { usePortal } from '../context/PortalContext';
import {
  AVATAR_ACCESSORIES,
  clearLocalAvatar,
  isValidFirestoreAvatarDataUrl,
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
  const { currentUser, saveMyAvatarProfile, showToast } = usePortal();
  const lang = useLang();
  const isEn = lang === 'en';
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const objectUrlRef = useRef<string | null>(null);

  const [draftPhotoUrl, setDraftPhotoUrl] = useState('');
  const [uploadedPreviewDataUrl, setUploadedPreviewDataUrl] = useState('');
  const [urlInput, setUrlInput] = useState('');
  const [showUrlField, setShowUrlField] = useState(false);
  const [pendingUpload, setPendingUpload] = useState<PreparedAvatarUpload | null>(null);
  const [removedExplicitly, setRemovedExplicitly] = useState(false);
  const [accessory, setAccessory] = useState<AvatarAccessoryId>('none');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [savingAccessory, setSavingAccessory] = useState(false);

  const revokePreviewObjectUrl = () => {
    if (objectUrlRef.current) {
      try {
        URL.revokeObjectURL(objectUrlRef.current);
      } catch {
        // Ignore revoke errors
      }
      objectUrlRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      revokePreviewObjectUrl();
    };
  }, []);

  useEffect(() => {
    if (!open || !currentUser?.uid) {
      revokePreviewObjectUrl();
      return;
    }
    revokePreviewObjectUrl();
    const savedLocal = loadLocalAvatar(currentUser.uid);
    // Persisted Firestore photoURL always wins over any stale browser local cache
    const initialPhoto = currentUser.photoURL || savedLocal || '';
    const isDataPhoto = initialPhoto.startsWith('data:');
    setDraftPhotoUrl(isDataPhoto ? '' : initialPhoto);
    setUploadedPreviewDataUrl(isDataPhoto ? initialPhoto : '');
    setUrlInput(
      currentUser.photoURL && !currentUser.photoURL.startsWith('data:') ? currentUser.photoURL : ''
    );
    setShowUrlField(false);
    setPendingUpload(null);
    setRemovedExplicitly(false);
    setAccessory(currentUser.avatarAccessory ?? loadAvatarAccessory(currentUser.uid));
    setError('');
    setSaving(false);
    setSavingAccessory(false);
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

  // Single authoritative preview source used identically across hero avatar and all accessory cards
  const rawActivePreview = removedExplicitly
    ? ''
    : draftPhotoUrl || uploadedPreviewDataUrl || currentUser.photoURL || '';
  const activePreviewSrc = rawActivePreview
    ? rawActivePreview.startsWith('blob:') || rawActivePreview.startsWith('data:')
      ? rawActivePreview
      : withAvatarVersion(
          rawActivePreview,
          rawActivePreview === currentUser.photoURL ? currentUser.photoUpdatedAt : undefined
        ) || ''
    : '';
  const previewSrc = activePreviewSrc || undefined;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError('');

    // Show immediate synchronous preview via object URL before async 192x192 WebP/JPEG compression finishes
    revokePreviewObjectUrl();
    const tempObjectUrl = URL.createObjectURL(file);
    objectUrlRef.current = tempObjectUrl;
    setDraftPhotoUrl('');
    setUploadedPreviewDataUrl(tempObjectUrl);
    setRemovedExplicitly(false);
    setShowUrlField(false);

    try {
      const prepared = await prepareAvatarUpload(file);
      // Swap from temporary blob preview to compressed data URL and revoke old object URL
      if (objectUrlRef.current === tempObjectUrl) {
        revokePreviewObjectUrl();
      }
      setPendingUpload(prepared);
      setDraftPhotoUrl('');
      setUploadedPreviewDataUrl(prepared.dataUrl);
      setRemovedExplicitly(false);
      setShowUrlField(false);
    } catch (err) {
      if (objectUrlRef.current === tempObjectUrl) {
        revokePreviewObjectUrl();
        const fallbackExisting = currentUser.photoURL || '';
        setUploadedPreviewDataUrl(fallbackExisting.startsWith('data:') ? fallbackExisting : '');
        setDraftPhotoUrl(fallbackExisting.startsWith('data:') ? '' : fallbackExisting);
      }
      setPendingUpload(null);
      setError(err instanceof Error ? err.message : 'تعذّر تجهيز ملف الصورة.');
    }
  };

  const handleUrlInputChange = (value: string) => {
    setUrlInput(value);
    const trimmed = value.trim();
    if (trimmed && isSafePhotoUrl(trimmed)) {
      revokePreviewObjectUrl();
      setError('');
      setPendingUpload(null);
      setUploadedPreviewDataUrl('');
      setDraftPhotoUrl(trimmed);
      setRemovedExplicitly(false);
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
    revokePreviewObjectUrl();
    setPendingUpload(null);
    setUploadedPreviewDataUrl('');
    setDraftPhotoUrl(trimmed);
    setRemovedExplicitly(!trimmed);
  };

  const handleRemovePhoto = () => {
    revokePreviewObjectUrl();
    setError('');
    setPendingUpload(null);
    setDraftPhotoUrl('');
    setUploadedPreviewDataUrl('');
    setUrlInput('');
    setShowUrlField(false);
    setRemovedExplicitly(true);
  };

  const handleSaveAccessoryOnly = async () => {
    setError('');
    setSavingAccessory(true);
    try {
      const res = await saveMyAvatarProfile({ avatarAccessory: accessory });
      if (!res.ok) {
        // Keep local preference updated even if network/rules temporarily block Firestore sync
        saveAvatarAccessory(currentUser.uid, accessory);
        setError(
          res.error ||
            pickText(lang, 'تعذّر مزامنة الإكسسوار في السحابة حالياً.', 'Failed to sync accessory.')
        );
        return;
      }
      showToast(
        pickText(
          lang,
          'تم حفظ الإكسسوار الشخصي بنجاح.',
          'Avatar accessory saved successfully.'
        ),
        'success'
      );
    } finally {
      setSavingAccessory(false);
    }
  };

  const handleSave = async () => {
    setError('');
    setSaving(true);
    try {
      const typedUrl = showUrlField ? urlInput.trim() : '';
      let nextUrl = pendingUpload
        ? pendingUpload.dataUrl
        : typedUrl
        ? typedUrl
        : draftPhotoUrl.trim() || uploadedPreviewDataUrl.trim();
      if (nextUrl.startsWith('blob:')) {
        nextUrl = '';
      }
      let photoInvalidError = '';

      if (!nextUrl) {
        if (!removedExplicitly && currentUser.photoURL) {
          // Guard against accidental blank draft wiping an existing saved avatar
          nextUrl = currentUser.photoURL;
        }
      } else if (nextUrl.startsWith('data:')) {
        if (!isValidFirestoreAvatarDataUrl(nextUrl)) {
          photoInvalidError = pickText(
            lang,
            'حجم الصورة أو صيغتها غير مناسبة للحفظ (الحد الأقصى 65 KB بصيغة WebP أو JPEG أو PNG).',
            'Image exceeds 65 KB or uses an unsupported format.'
          );
        }
      } else if (!isSafePhotoUrl(nextUrl)) {
        photoInvalidError = pickText(
          lang,
          'رابط الصورة غير صالح. يجب أن يبدأ بـ https://.',
          'Invalid image URL. It must start with https://.'
        );
      }

      const accessoryChanged = accessory !== (currentUser.avatarAccessory ?? 'none');
      if (photoInvalidError) {
        // Keep accessory saving independent so accessory changes never fail due to image errors
        if (accessoryChanged) {
          const accRes = await saveMyAvatarProfile({ avatarAccessory: accessory });
          if (accRes.ok) {
            showToast(
              pickText(
                lang,
                'تم حفظ الإكسسوار بنجاح، لكن لم تُحفظ الصورة.',
                'Accessory saved, but photo could not be saved.'
              ),
              'info'
            );
          }
        }
        setError(photoInvalidError);
        return;
      }

      const photoChanged =
        Boolean(pendingUpload) ||
        removedExplicitly ||
        nextUrl !== (currentUser.photoURL || '');

      const res = await saveMyAvatarProfile({
        ...(photoChanged
          ? { photoURL: nextUrl, explicitRemove: removedExplicitly && !nextUrl }
          : {}),
        avatarAccessory: accessory,
      });

      if (!res.ok) {
        // Still attempt independent accessory save if photo update failed
        if (photoChanged && accessoryChanged) {
          saveAvatarAccessory(currentUser.uid, accessory);
          void saveMyAvatarProfile({ avatarAccessory: accessory });
        }
        setError(
          res.error ||
            pickText(lang, 'تعذّر حفظ التغييرات.', 'Failed to save changes.')
        );
        return;
      }

      if (photoChanged) {
        clearLocalAvatar(currentUser.uid);
      }
      saveAvatarAccessory(currentUser.uid, accessory);
      showToast(
        pickText(
          lang,
          'تم تحديث الصورة والإكسسوار الشخصي وحفظهما بشكل دائم.',
          'Profile photo and accessory updated and saved permanently.'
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
                        `جاهزة للحفظ الدائم (${pendingUpload.extension.toUpperCase()} · ${pendingUpload.width || 192}×${pendingUpload.height || 192} · ${Math.max(1, Math.round(pendingUpload.sizeBytes / 1024))} KB)`,
                        `Ready to save (${pendingUpload.extension.toUpperCase()} · ${pendingUpload.width || 192}×${pendingUpload.height || 192} · ${Math.max(1, Math.round(pendingUpload.sizeBytes / 1024))} KB)`
                      )}
                    </p>
                  ) : (
                    <p className="text-[11px] text-[var(--text)] opacity-60 leading-relaxed">
                      {pickText(
                        lang,
                        'تُضغط الصورة تلقائياً (192×192 · WebP/JPEG · حتى 65 KB) وتُحفظ مجاناً وبشكل دائم في حسابك.',
                        'Auto-compressed (192×192 · WebP/JPEG · max 65 KB) and saved permanently to your profile.'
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
                    onChange={(e) => handleUrlInputChange(e.target.value)}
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
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-extrabold text-[var(--text)]">
                      {pickText(lang, 'اختر إكسسوار الصورة', 'Choose Avatar Accessory')}
                    </h3>
                    <p className="text-xs text-[var(--text)] opacity-65 mt-0.5">
                      {pickText(
                        lang,
                        'يظهر الإكسسوار مباشرة على صورتك عبر جميع الأجهزة.',
                        'Shown directly on your avatar across all devices.'
                      )}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={saving || savingAccessory || accessory === (currentUser.avatarAccessory ?? 'none')}
                    onClick={handleSaveAccessoryOnly}
                    className="px-3 py-1.5 rounded-lg border border-[var(--border)] text-[11px] font-bold text-[var(--text)] hover:bg-[var(--hover-bg)] transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap shrink-0"
                  >
                    {savingAccessory
                      ? pickText(lang, 'جارٍ الحفظ...', 'Saving...')
                      : pickText(lang, 'حفظ الإكسسوار فقط', 'Save Accessory')}
                  </button>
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
                          key={`acc-${item.id}-${activePreviewSrc ? activePreviewSrc.slice(0, 48) : 'empty'}-${activePreviewSrc.length}`}
                          name={currentUser.displayName}
                          src={previewSrc}
                          accessory={item.id}
                          size="md"
                          disablePreview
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
