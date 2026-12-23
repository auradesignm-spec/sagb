import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Camera,
  Check,
  ImagePlus,
  Link2,
  Move,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { usePortal } from '../context/PortalContext';
import {
  ACCESSORY_OFFSET_MAX,
  ACCESSORY_OFFSET_MIN,
  ACCESSORY_ROTATION_MAX,
  ACCESSORY_ROTATION_MIN,
  ACCESSORY_SCALE_MAX,
  ACCESSORY_SCALE_MIN,
  AVATAR_ACCESSORIES,
  AVATAR_ACCESSORY_ANCHORS,
  clampAccessoryConfig,
  clearLocalAvatar,
  computeAccessoryPositionPercent,
  computeOffsetFromPointer,
  DEFAULT_ACCESSORY_CONFIG,
  isValidFirestoreAvatarDataUrl,
  loadAvatarAccessory,
  loadLocalAvatar,
  prepareAvatarUpload,
  prepareCustomAccessoryUpload,
  saveAvatarAccessory,
  withAvatarVersion,
  type AvatarAccessoryId,
  type PreparedAvatarUpload,
  type PreparedCustomAccessory,
} from '../lib/avatarAccessories';
import { pickText, useLang } from '../lib/i18n';
import { isSafePhotoUrl } from '../lib/onboarding';
import type { AvatarAccessoryAnchor, AvatarAccessoryConfig } from '../types/sagb';
import { Avatar } from './Avatar';
import { AvatarWithFlame } from './AvatarWithFlame';

interface ProfilePhotoModalProps {
  open: boolean;
  onClose: () => void;
}

export const ProfilePhotoModal: React.FC<ProfilePhotoModalProps> = ({ open, onClose }) => {
  const {
    currentUser,
    customAccessories,
    saveMyAvatarProfile,
    uploadCustomAvatarAccessory,
    updateCustomAvatarAccessory,
    deleteCustomAvatarAccessory,
    showToast,
  } = usePortal();
  const lang = useLang();
  const isEn = lang === 'en';
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const accFileInputRef = useRef<HTMLInputElement | null>(null);
  const previewStageRef = useRef<HTMLDivElement | null>(null);
  const objectUrlRef = useRef<string | null>(null);

  const [draftPhotoUrl, setDraftPhotoUrl] = useState('');
  const [uploadedPreviewDataUrl, setUploadedPreviewDataUrl] = useState('');
  const [urlInput, setUrlInput] = useState('');
  const [showUrlField, setShowUrlField] = useState(false);
  const [pendingUpload, setPendingUpload] = useState<PreparedAvatarUpload | null>(null);
  const [removedExplicitly, setRemovedExplicitly] = useState(false);

  const [accessory, setAccessory] = useState<AvatarAccessoryId>('none');
  const [selectedCustomId, setSelectedCustomId] = useState<string | null>(null);
  const [accessoryConfig, setAccessoryConfig] = useState<AvatarAccessoryConfig>(
    DEFAULT_ACCESSORY_CONFIG
  );

  // Custom accessory upload state
  const [showUploadAccForm, setShowUploadAccForm] = useState(false);
  const [newAccPrepared, setNewAccPrepared] = useState<PreparedCustomAccessory | null>(null);
  const [newAccName, setNewAccName] = useState('');
  const [newAccError, setNewAccError] = useState('');
  const [uploadingAcc, setUploadingAcc] = useState(false);
  const [savingDefaultCfg, setSavingDefaultCfg] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingAccId, setDeletingAccId] = useState<string | null>(null);
  const [isDraggingAcc, setIsDraggingAcc] = useState(false);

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

    const initialCustomId = currentUser.avatarAccessoryId || null;
    setSelectedCustomId(initialCustomId);
    const matchedCustom = initialCustomId
      ? customAccessories.find((item) => item.id === initialCustomId) || null
      : null;
    setAccessoryConfig(
      clampAccessoryConfig(
        currentUser.avatarAccessoryConfig ?? matchedCustom?.defaultConfig ?? DEFAULT_ACCESSORY_CONFIG
      )
    );

    setShowUploadAccForm(false);
    setNewAccPrepared(null);
    setNewAccName('');
    setNewAccError('');
    setUploadingAcc(false);
    setSavingDefaultCfg(false);
    setConfirmDeleteId(null);
    setDeletingAccId(null);
    setIsDraggingAcc(false);
    setError('');
    setSaving(false);
    setSavingAccessory(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, currentUser?.uid]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving && !uploadingAcc) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, saving, uploadingAcc, onClose]);

  const selectedCustom = useMemo(
    () =>
      selectedCustomId
        ? customAccessories.find((item) => item.id === selectedCustomId) || null
        : null,
    [customAccessories, selectedCustomId]
  );

  if (!currentUser) return null;

  const isStagingUpload = Boolean(showUploadAccForm && newAccPrepared?.dataUrl);
  const activeCustomUrl = isStagingUpload
    ? newAccPrepared!.dataUrl
    : selectedCustom?.url || null;
  const hasActiveCustomAccessory = Boolean(activeCustomUrl);
  const activeCustomPos = hasActiveCustomAccessory
    ? computeAccessoryPositionPercent(accessoryConfig)
    : null;

  const canManageSelectedCustom = Boolean(
    selectedCustom &&
      !isStagingUpload &&
      (currentUser.role === 'admin' || selectedCustom.createdBy === currentUser.uid)
  );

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

  const initialCustomIdOnUser = currentUser.avatarAccessoryId || null;
  const initialCustomCfgOnUser = currentUser.avatarAccessoryConfig || null;
  const accessoryChangedFromSaved =
    accessory !== (currentUser.avatarAccessory ?? 'none') ||
    (selectedCustomId ?? null) !== initialCustomIdOnUser ||
    (Boolean(selectedCustomId) &&
      JSON.stringify(clampAccessoryConfig(accessoryConfig)) !==
        JSON.stringify(initialCustomCfgOnUser ? clampAccessoryConfig(initialCustomCfgOnUser) : null));

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError('');

    revokePreviewObjectUrl();
    const tempObjectUrl = URL.createObjectURL(file);
    objectUrlRef.current = tempObjectUrl;
    setDraftPhotoUrl('');
    setUploadedPreviewDataUrl(tempObjectUrl);
    setRemovedExplicitly(false);
    setShowUrlField(false);

    try {
      const prepared = await prepareAvatarUpload(file);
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

  const handleCustomAccessoryFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setNewAccError('');
    setError('');
    try {
      const prepared = await prepareCustomAccessoryUpload(file);
      setNewAccPrepared(prepared);
      if (!newAccName.trim()) {
        const base = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
        setNewAccName(base.slice(0, 40));
      }
      setAccessoryConfig(clampAccessoryConfig(DEFAULT_ACCESSORY_CONFIG));
      setShowUploadAccForm(true);
    } catch (err) {
      setNewAccPrepared(null);
      setNewAccError(
        err instanceof Error
          ? err.message
          : pickText(lang, 'تعذّر تجهيز ملف الإكسسوار.', 'Failed to prepare accessory image.')
      );
    }
  };

  const handleUploadCustomAccessory = async () => {
    if (!newAccPrepared) {
      setNewAccError(
        pickText(lang, 'اختر صورة مفرّغة (PNG/WebP) أولاً.', 'Choose a transparent PNG/WebP file first.')
      );
      return;
    }
    const trimmedName = newAccName.trim();
    if (!trimmedName) {
      setNewAccError(
        pickText(lang, 'أدخل اسماً للإكسسوار.', 'Enter a name for this accessory.')
      );
      return;
    }
    setNewAccError('');
    setError('');
    setUploadingAcc(true);
    try {
      const res = await uploadCustomAvatarAccessory({
        name: trimmedName,
        dataUrl: newAccPrepared.dataUrl,
        defaultConfig: clampAccessoryConfig(accessoryConfig),
      });
      if (!res.ok || !res.accessory) {
        setNewAccError(
          res.error || pickText(lang, 'تعذّر رفع الإكسسوار.', 'Failed to upload accessory.')
        );
        return;
      }
      setSelectedCustomId(res.accessory.id);
      setAccessoryConfig(clampAccessoryConfig(res.accessory.defaultConfig));
      setNewAccPrepared(null);
      setNewAccName('');
      setShowUploadAccForm(false);
      showToast(
        pickText(
          lang,
          'تم رفع الإكسسوار ومشاركته مع الفريق بنجاح.',
          'Accessory uploaded and shared with the team.'
        ),
        'success'
      );
    } finally {
      setUploadingAcc(false);
    }
  };

  const handleSaveDefaultConfig = async () => {
    if (!selectedCustom || !canManageSelectedCustom) return;
    setError('');
    setSavingDefaultCfg(true);
    try {
      const res = await updateCustomAvatarAccessory(selectedCustom.id, {
        defaultConfig: clampAccessoryConfig(accessoryConfig),
      });
      if (!res.ok) {
        setError(
          res.error ||
            pickText(lang, 'تعذّر حفظ الموضع الافتراضي.', 'Failed to update default position.')
        );
        return;
      }
      showToast(
        pickText(
          lang,
          'تم حفظ الموضع كافتراضي لجميع أعضاء الفريق.',
          'Default position saved for all members.'
        ),
        'success'
      );
    } finally {
      setSavingDefaultCfg(false);
    }
  };

  const handleConfirmDeleteAccessory = async (id: string) => {
    setError('');
    setDeletingAccId(id);
    try {
      const res = await deleteCustomAvatarAccessory(id);
      if (!res.ok) {
        setError(res.error || pickText(lang, 'تعذّر حذف الإكسسوار.', 'Failed to delete accessory.'));
        return;
      }
      if (selectedCustomId === id) {
        setSelectedCustomId(null);
        setAccessoryConfig(DEFAULT_ACCESSORY_CONFIG);
      }
      setConfirmDeleteId(null);
      showToast(
        pickText(lang, 'تم حذف الإكسسوار بنجاح.', 'Accessory deleted.'),
        'success'
      );
    } finally {
      setDeletingAccId(null);
    }
  };

  const handleSelectBuiltIn = (id: AvatarAccessoryId) => {
    setAccessory(id);
    setSelectedCustomId(null);
    if (isStagingUpload) {
      setNewAccPrepared(null);
      setShowUploadAccForm(false);
    }
  };

  const handleSelectCustom = (accId: string) => {
    const found = customAccessories.find((item) => item.id === accId);
    if (!found) return;
    setSelectedCustomId(found.id);
    if (isStagingUpload) {
      setNewAccPrepared(null);
      setShowUploadAccForm(false);
    }
    const useOwnCfg =
      currentUser.avatarAccessoryId === found.id && currentUser.avatarAccessoryConfig;
    setAccessoryConfig(clampAccessoryConfig(useOwnCfg || found.defaultConfig));
  };

  const handleSelectAnchor = (anchor: AvatarAccessoryAnchor) => {
    setAccessoryConfig((prev) =>
      clampAccessoryConfig({
        ...prev,
        anchor,
        offsetX: 0,
        offsetY: 0,
      })
    );
  };

  const handleResetPosition = () => {
    setAccessoryConfig(
      clampAccessoryConfig(
        isStagingUpload
          ? DEFAULT_ACCESSORY_CONFIG
          : selectedCustom?.defaultConfig ?? DEFAULT_ACCESSORY_CONFIG
      )
    );
  };

  const updateOffsetFromClientPoint = (clientX: number, clientY: number) => {
    const el = previewStageRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const pointerX = clientX - rect.left;
    const pointerY = clientY - rect.top;
    setAccessoryConfig((prev) => {
      const next = computeOffsetFromPointer(
        prev.anchor,
        pointerX,
        pointerY,
        rect.width,
        rect.height
      );
      return clampAccessoryConfig({ ...prev, ...next });
    });
  };

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!hasActiveCustomAccessory) return;
    e.preventDefault();
    e.stopPropagation();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore environments without pointer capture
    }
    setIsDraggingAcc(true);
    updateOffsetFromClientPoint(e.clientX, e.clientY);
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingAcc || !hasActiveCustomAccessory) return;
    e.preventDefault();
    updateOffsetFromClientPoint(e.clientX, e.clientY);
  };

  const handleStagePointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingAcc) return;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore release errors
    }
    setIsDraggingAcc(false);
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
      const nextCustomId = selectedCustom ? selectedCustom.id : null;
      const nextCustomCfg = nextCustomId ? clampAccessoryConfig(accessoryConfig) : null;
      const res = await saveMyAvatarProfile({
        avatarAccessory: accessory,
        avatarAccessoryId: nextCustomId,
        avatarAccessoryConfig: nextCustomCfg,
      });
      if (!res.ok) {
        saveAvatarAccessory(currentUser.uid, accessory);
        setError(
          res.error ||
            pickText(lang, 'تعذّر مزامنة الإكسسوار في السحابة حالياً.', 'Failed to sync accessory.')
        );
        return;
      }
      saveAvatarAccessory(currentUser.uid, accessory);
      showToast(
        pickText(
          lang,
          'تم حفظ الإكسسوار الشخصي والموضع بنجاح.',
          'Avatar accessory and position saved.'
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

      const nextCustomId = selectedCustom ? selectedCustom.id : null;
      const nextCustomCfg = nextCustomId ? clampAccessoryConfig(accessoryConfig) : null;

      if (photoInvalidError) {
        if (accessoryChangedFromSaved) {
          const accRes = await saveMyAvatarProfile({
            avatarAccessory: accessory,
            avatarAccessoryId: nextCustomId,
            avatarAccessoryConfig: nextCustomCfg,
          });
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
        avatarAccessoryId: nextCustomId,
        avatarAccessoryConfig: nextCustomCfg,
      });

      if (!res.ok) {
        if (photoChanged && accessoryChangedFromSaved) {
          saveAvatarAccessory(currentUser.uid, accessory);
          void saveMyAvatarProfile({
            avatarAccessory: accessory,
            avatarAccessoryId: nextCustomId,
            avatarAccessoryConfig: nextCustomCfg,
          });
        }
        setError(
          res.error || pickText(lang, 'تعذّر حفظ التغييرات.', 'Failed to save changes.')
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
            onClick={() => !saving && !uploadingAcc && onClose()}
            className="fixed inset-0 bg-black/70 backdrop-blur-sm"
            aria-hidden="true"
          />

          <motion.div
            initial={{ opacity: 0, y: 12, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.97 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="relative z-10 w-full max-w-2xl max-h-[90dvh] flex flex-col rounded-2xl bg-[var(--surface)] text-[var(--text)] border border-[var(--border)] shadow-2xl overflow-hidden"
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
                disabled={saving || uploadingAcc}
                onClick={onClose}
                aria-label={pickText(lang, 'إغلاق', 'Close')}
                className="p-1.5 rounded-lg text-[var(--text)] opacity-60 hover:opacity-100 hover:bg-[var(--hover-bg)] transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 min-h-0 p-4 sm:p-5 space-y-4 overflow-y-auto">
              {/* Live Preview Stage + Upload Controls */}
              <div className="flex flex-col sm:flex-row items-center gap-4">
                <div className="flex flex-col items-center gap-1.5 shrink-0">
                  <div className="p-5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--hover-bg)]">
                    <div
                      ref={previewStageRef}
                      onPointerDown={handleStagePointerDown}
                      onPointerMove={handleStagePointerMove}
                      onPointerUp={handleStagePointerEnd}
                      onPointerCancel={handleStagePointerEnd}
                      style={{ touchAction: hasActiveCustomAccessory ? 'none' : 'auto' }}
                      className={`relative inline-flex select-none rounded-xl transition-all ${
                        hasActiveCustomAccessory
                          ? isDraggingAcc
                            ? 'ring-2 ring-[#630404]/50 cursor-grabbing'
                            : 'ring-1 ring-dashed ring-[#630404]/55 cursor-grab'
                          : ''
                      }`}
                    >
                      <div className="pointer-events-none">
                        <AvatarWithFlame
                          key={`hero-${activePreviewSrc ? activePreviewSrc.slice(0, 48) : 'empty'}-${activePreviewSrc.length}`}
                          member={{
                            ...currentUser,
                            photoURL: previewSrc,
                            photoUpdatedAt:
                              previewSrc && previewSrc === currentUser.photoURL
                                ? currentUser.photoUpdatedAt
                                : undefined,
                          }}
                          name={currentUser.displayName}
                          src={previewSrc}
                          accessory={hasActiveCustomAccessory ? 'none' : accessory}
                          hideCustomAccessory
                          size="2xl"
                          disablePreview
                          showFlameChip={false}
                        />
                      </div>

                      {hasActiveCustomAccessory && activeCustomPos && activeCustomUrl && (
                        <span
                          className="pointer-events-none absolute z-20 flex items-center justify-center"
                          style={{
                            left: `${activeCustomPos.leftPct}%`,
                            top: `${activeCustomPos.topPct}%`,
                            width: `${activeCustomPos.widthPct}%`,
                            transform: activeCustomPos.transform,
                          }}
                        >
                          <img
                            src={activeCustomUrl}
                            alt=""
                            draggable={false}
                            className="w-full h-auto max-h-full object-contain select-none drop-shadow-md"
                          />
                        </span>
                      )}
                    </div>
                  </div>

                  {hasActiveCustomAccessory && (
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold text-[#630404] dark:text-[#e25d5d]">
                      <Move className="w-3 h-3" />
                      {pickText(
                        lang,
                        'اسحب الإكسسوار مباشرة بالماوس أو اللمس',
                        'Drag accessory directly with mouse or touch'
                      )}
                    </span>
                  )}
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
                      className={`text-[11px] font-bold text-emerald-700 dark:text-emerald-400 tabular-nums ${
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

              {/* Free Positioning Controls (Preset Anchors + Sliders) */}
              {hasActiveCustomAccessory && (
                <div className="p-3.5 rounded-2xl border border-[#630404]/30 bg-[#630404]/[0.04] space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <Move className="w-4 h-4 text-[#630404] dark:text-[#e25d5d]" />
                      <h3 className="text-xs font-extrabold text-[var(--text)]">
                        {pickText(
                          lang,
                          'ضبط موضع وحجم الإكسسوار بدقة',
                          'Accessory Position & Transform'
                        )}
                      </h3>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={handleResetPosition}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--border)] text-[11px] font-bold text-[var(--text)] hover:bg-[var(--hover-bg)] cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>{pickText(lang, 'إعادة ضبط الموضع', 'Reset')}</span>
                      </button>
                      {canManageSelectedCustom && (
                        <button
                          type="button"
                          disabled={savingDefaultCfg}
                          onClick={handleSaveDefaultConfig}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#5A0A0E] text-white text-[11px] font-bold hover:bg-[#6E0C12] transition-colors cursor-pointer disabled:opacity-60"
                        >
                          <Check className="w-3 h-3" />
                          <span>
                            {savingDefaultCfg
                              ? pickText(lang, 'جارٍ الحفظ...', 'Saving...')
                              : pickText(lang, 'حفظ الموضع كافتراضي', 'Save as Default')}
                          </span>
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3.5 items-start">
                    {/* 3×3 Preset Anchors Grid */}
                    <div className="sm:col-span-5 space-y-1.5">
                      <div className="text-[11px] font-bold text-[var(--text)] opacity-75">
                        {pickText(lang, 'مواضع سريعة جاهزة', 'Preset Anchors')}
                      </div>
                      <div className="grid grid-cols-3 gap-1.5" dir="ltr">
                        {AVATAR_ACCESSORY_ANCHORS.map((preset) => {
                          const active = accessoryConfig.anchor === preset.id;
                          return (
                            <button
                              key={preset.id}
                              type="button"
                              onClick={() => handleSelectAnchor(preset.id)}
                              title={isEn ? preset.labelEn : preset.labelAr}
                              className={`px-1.5 py-1.5 rounded-lg text-[10px] font-bold border transition-all cursor-pointer truncate ${
                                active
                                  ? 'bg-[#5A0A0E] text-white border-[#5A0A0E] shadow-sm'
                                  : 'bg-[var(--surface)] text-[var(--text)] border-[var(--border)] hover:border-[#630404]/60'
                              }`}
                            >
                              {isEn ? preset.labelEn : preset.labelAr}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Precision Sliders */}
                    <div className="sm:col-span-7 space-y-2.5" dir="ltr">
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px] font-bold">
                          <span className="text-[var(--text)] opacity-80">
                            {pickText(lang, 'الحجم (Scale)', 'Scale')}
                          </span>
                          <span className="tabular-nums text-[#630404] dark:text-[#e25d5d]">
                            {accessoryConfig.scale.toFixed(2)}x
                          </span>
                        </div>
                        <input
                          type="range"
                          min={ACCESSORY_SCALE_MIN}
                          max={ACCESSORY_SCALE_MAX}
                          step={0.05}
                          value={accessoryConfig.scale}
                          onChange={(e) =>
                            setAccessoryConfig((prev) =>
                              clampAccessoryConfig({ ...prev, scale: Number(e.target.value) })
                            )
                          }
                          className="w-full accent-[#5A0A0E] cursor-pointer"
                        />
                      </div>

                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px] font-bold">
                          <span className="text-[var(--text)] opacity-80">
                            {pickText(lang, 'الدوران (Rotation)', 'Rotation')}
                          </span>
                          <span className="tabular-nums text-[#630404] dark:text-[#e25d5d]">
                            {accessoryConfig.rotation}°
                          </span>
                        </div>
                        <input
                          type="range"
                          min={ACCESSORY_ROTATION_MIN}
                          max={ACCESSORY_ROTATION_MAX}
                          step={1}
                          value={accessoryConfig.rotation}
                          onChange={(e) =>
                            setAccessoryConfig((prev) =>
                              clampAccessoryConfig({ ...prev, rotation: Number(e.target.value) })
                            )
                          }
                          className="w-full accent-[#5A0A0E] cursor-pointer"
                        />
                      </div>

                      <div className="grid grid-cols-2 gap-2.5">
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[11px] font-bold">
                            <span className="text-[var(--text)] opacity-80">X %</span>
                            <span className="tabular-nums text-[#630404] dark:text-[#e25d5d]">
                              {accessoryConfig.offsetX.toFixed(1)}%
                            </span>
                          </div>
                          <input
                            type="range"
                            min={ACCESSORY_OFFSET_MIN}
                            max={ACCESSORY_OFFSET_MAX}
                            step={0.5}
                            value={accessoryConfig.offsetX}
                            onChange={(e) =>
                              setAccessoryConfig((prev) =>
                                clampAccessoryConfig({ ...prev, offsetX: Number(e.target.value) })
                              )
                            }
                            className="w-full accent-[#5A0A0E] cursor-pointer"
                          />
                        </div>

                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[11px] font-bold">
                            <span className="text-[var(--text)] opacity-80">Y %</span>
                            <span className="tabular-nums text-[#630404] dark:text-[#e25d5d]">
                              {accessoryConfig.offsetY.toFixed(1)}%
                            </span>
                          </div>
                          <input
                            type="range"
                            min={ACCESSORY_OFFSET_MIN}
                            max={ACCESSORY_OFFSET_MAX}
                            step={0.5}
                            value={accessoryConfig.offsetY}
                            onChange={(e) =>
                              setAccessoryConfig((prev) =>
                                clampAccessoryConfig({ ...prev, offsetY: Number(e.target.value) })
                              )
                            }
                            className="w-full accent-[#5A0A0E] cursor-pointer"
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Built-in Accessories Picker */}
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
                    disabled={saving || savingAccessory || !accessoryChangedFromSaved}
                    onClick={handleSaveAccessoryOnly}
                    className="px-3 py-1.5 rounded-lg border border-[var(--border)] text-[11px] font-bold text-[var(--text)] hover:bg-[var(--hover-bg)] transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap shrink-0"
                  >
                    {savingAccessory
                      ? pickText(lang, 'جارٍ الحفظ...', 'Saving...')
                      : pickText(lang, 'حفظ الإكسسوار فقط', 'Save Accessory')}
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {AVATAR_ACCESSORIES.map((item) => {
                    const active = !hasActiveCustomAccessory && accessory === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleSelectBuiltIn(item.id)}
                        className={`flex flex-col items-center text-center gap-1.5 p-2.5 rounded-xl border transition-all cursor-pointer ${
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
                          hideCustomAccessory
                          size="md"
                          disablePreview
                        />
                        <div>
                          <div className="text-[11px] font-extrabold text-[var(--text)] leading-tight">
                            {isEn ? item.labelEn : item.labelAr}
                          </div>
                          <div className="text-[10px] text-[var(--text)] opacity-60 mt-0.5 leading-snug line-clamp-2">
                            {isEn ? item.descEn : item.descAr}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Team / Uploaded Custom Accessories */}
              <div className="space-y-3 pt-3 border-t border-[var(--border-subtle)]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4 text-[#630404] dark:text-[#e25d5d]" />
                    <h3 className="text-sm font-extrabold text-[var(--text)]">
                      {pickText(lang, 'إكسسوارات الفريق / المرفوعة', 'Team / Custom Accessories')}
                    </h3>
                    <span
                      dir="ltr"
                      className="text-[11px] font-bold px-1.5 py-0.5 rounded-md bg-[var(--hover-bg)] text-[var(--text)] opacity-75 tabular-nums"
                    >
                      {customAccessories.length}
                    </span>
                  </div>

                  <input
                    ref={accFileInputRef}
                    type="file"
                    accept="image/png,image/webp"
                    onChange={handleCustomAccessoryFileChange}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setNewAccError('');
                      setShowUploadAccForm((prev) => {
                        const next = !prev;
                        if (!next) {
                          setNewAccPrepared(null);
                          setNewAccName('');
                        }
                        return next;
                      });
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#5A0A0E] text-white text-xs font-extrabold hover:bg-[#6E0C12] transition-colors cursor-pointer"
                  >
                    <ImagePlus className="w-3.5 h-3.5" />
                    <span>
                      {pickText(
                        lang,
                        'رفع إكسسوار مفرّغ (PNG/WebP)',
                        'Upload Transparent (PNG/WebP)'
                      )}
                    </span>
                  </button>
                </div>

                {/* Inline Upload Form */}
                {showUploadAccForm && (
                  <div className="p-3.5 rounded-2xl border border-[var(--border)] bg-[var(--hover-bg)] space-y-3">
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => accFileInputRef.current?.click()}
                        disabled={uploadingAcc}
                        className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#630404]/50 bg-[var(--surface)] text-xs font-extrabold text-[#630404] dark:text-[#e25d5d] hover:bg-[#630404]/10 cursor-pointer shrink-0"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        <span>
                          {newAccPrepared
                            ? pickText(lang, 'تغيير الملف', 'Change File')
                            : pickText(lang, 'اختر PNG/WebP شفاف', 'Pick Transparent PNG/WebP')}
                        </span>
                      </button>

                      <input
                        type="text"
                        value={newAccName}
                        onChange={(e) => setNewAccName(e.target.value)}
                        maxLength={60}
                        placeholder={pickText(
                          lang,
                          'اسم الإكسسوار (مثال: تاج ذهبي، نظارة قيادة)',
                          'Accessory name (e.g. Gold Crown)'
                        )}
                        className="flex-1 px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-xs font-semibold text-[var(--text)] focus:border-[#630404] focus:outline-none"
                      />
                    </div>

                    {newAccPrepared ? (
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        <span
                          dir="ltr"
                          className="font-bold text-emerald-700 dark:text-emerald-400 tabular-nums"
                        >
                          {pickText(
                            lang,
                            `شفافية مؤكدة · ${newAccPrepared.mimeType === 'image/webp' ? 'WebP' : 'PNG'} · ${newAccPrepared.width}×${newAccPrepared.height} · ${Math.max(1, Math.round(newAccPrepared.sizeBytes / 1024))} KB`,
                            `Alpha OK · ${newAccPrepared.mimeType === 'image/webp' ? 'WebP' : 'PNG'} · ${newAccPrepared.width}×${newAccPrepared.height} · ${Math.max(1, Math.round(newAccPrepared.sizeBytes / 1024))} KB`
                          )}
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={uploadingAcc}
                            onClick={() => {
                              setNewAccPrepared(null);
                              setNewAccName('');
                              setShowUploadAccForm(false);
                            }}
                            className="px-3 py-1.5 rounded-lg border border-[var(--border)] text-xs font-bold text-[var(--text)] hover:bg-[var(--surface)] cursor-pointer"
                          >
                            {pickText(lang, 'إلغاء', 'Cancel')}
                          </button>
                          <button
                            type="button"
                            disabled={uploadingAcc || !newAccName.trim()}
                            onClick={handleUploadCustomAccessory}
                            className="sagb-btn-red inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-extrabold cursor-pointer disabled:opacity-60"
                          >
                            <Upload className="w-3.5 h-3.5" />
                            <span>
                              {uploadingAcc
                                ? pickText(lang, 'جارٍ الرفع...', 'Uploading...')
                                : pickText(lang, 'رفع ومشاركة للجميع', 'Upload & Share')}
                            </span>
                          </button>
                        </div>
                      </div>
                    ) : (
                      <p className="text-[11px] text-[var(--text)] opacity-65">
                        {pickText(
                          lang,
                          'يجب أن تكون الصورة مفرّغة بخلفية شفافة (PNG أو WebP) · الأبعاد حتى 512×512 · الحجم حتى 512 KB. بعد الاختيار اسحبها فوق صورتك لضبط الموضع الافتراضي.',
                          'Transparent background required (PNG/WebP) · max 512×512 · max 512 KB. Drag over your avatar to set its default position.'
                        )}
                      </p>
                    )}

                    {newAccError && (
                      <div
                        role="alert"
                        className="text-xs font-semibold text-red-600 dark:text-red-300 bg-red-500/10 border border-red-500/35 rounded-xl px-3 py-2"
                      >
                        {newAccError}
                      </div>
                    )}
                  </div>
                )}

                {/* Team Accessories Grid */}
                {customAccessories.length === 0 ? (
                  <div className="p-4 rounded-xl border border-dashed border-[var(--border)] text-center text-xs text-[var(--text)] opacity-65">
                    {pickText(
                      lang,
                      'لا توجد إكسسوارات مرفوعة بعد. كن أول من يشارك إكسسواراً مفرّغاً مع فريق ساجب!',
                      'No custom accessories yet. Be the first to share a transparent accessory with SAGB!'
                    )}
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
                    {customAccessories.map((acc) => {
                      const active = !isStagingUpload && selectedCustomId === acc.id;
                      const canDelete =
                        currentUser.role === 'admin' || acc.createdBy === currentUser.uid;
                      const confirmingDelete = confirmDeleteId === acc.id;
                      return (
                        <div
                          key={acc.id}
                          className={`relative flex flex-col items-center text-center gap-1.5 p-2.5 rounded-xl border transition-all ${
                            active
                              ? 'border-[#630404] bg-[#630404]/10 ring-1 ring-[#630404]/40'
                              : 'border-[var(--border-subtle)] hover:border-[var(--border)] hover:bg-[var(--hover-bg)]'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => handleSelectCustom(acc.id)}
                            className="w-full flex flex-col items-center gap-1.5 cursor-pointer"
                          >
                            <Avatar
                              key={`custom-${acc.id}-${activePreviewSrc ? activePreviewSrc.slice(0, 48) : 'empty'}-${activePreviewSrc.length}`}
                              name={currentUser.displayName}
                              src={previewSrc}
                              accessory="none"
                              customAccessoryUrl={acc.url}
                              accessoryConfig={active ? accessoryConfig : acc.defaultConfig}
                              size="md"
                              disablePreview
                            />
                            <div className="w-full min-w-0">
                              <div className="text-[11px] font-extrabold text-[var(--text)] truncate">
                                {acc.name}
                              </div>
                              <div className="text-[10px] text-[var(--text)] opacity-55 truncate">
                                {acc.createdByName}
                              </div>
                            </div>
                          </button>

                          {canDelete && (
                            <div className="w-full pt-1 border-t border-[var(--border-subtle)] flex items-center justify-center gap-1">
                              {confirmingDelete ? (
                                <>
                                  <button
                                    type="button"
                                    disabled={deletingAccId === acc.id}
                                    onClick={() => handleConfirmDeleteAccessory(acc.id)}
                                    className="px-2 py-0.5 rounded-md bg-red-600 text-white text-[10px] font-bold hover:bg-red-700 cursor-pointer disabled:opacity-60"
                                  >
                                    {deletingAccId === acc.id
                                      ? '...'
                                      : pickText(lang, 'تأكيد', 'Yes')}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(null)}
                                    className="px-2 py-0.5 rounded-md border border-[var(--border)] text-[10px] font-bold text-[var(--text)] hover:bg-[var(--surface)] cursor-pointer"
                                  >
                                    {pickText(lang, 'لا', 'No')}
                                  </button>
                                </>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(acc.id)}
                                  aria-label={pickText(lang, `حذف ${acc.name}`, `Delete ${acc.name}`)}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold text-red-600 dark:text-red-400 hover:bg-red-500/10 cursor-pointer"
                                >
                                  <Trash2 className="w-3 h-3" />
                                  <span>{pickText(lang, 'حذف', 'Delete')}</span>
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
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
                disabled={saving || uploadingAcc}
                onClick={onClose}
                className="px-4 py-2 rounded-xl border border-[var(--border)] text-xs font-bold text-[var(--text)] hover:bg-[var(--hover-bg)] transition-colors cursor-pointer disabled:opacity-50"
              >
                {pickText(lang, 'إلغاء', 'Cancel')}
              </button>
              <button
                type="button"
                disabled={saving || uploadingAcc}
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
