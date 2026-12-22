import { useEffect, useState } from 'react';

export type AvatarAccessoryId = 'none' | 'medal' | 'necktie' | 'hair-clip';

export interface AvatarAccessoryOption {
  id: AvatarAccessoryId;
  labelAr: string;
  labelEn: string;
  descAr: string;
  descEn: string;
}

export const AVATAR_ACCESSORIES: readonly AvatarAccessoryOption[] = [
  {
    id: 'none',
    labelAr: 'بدون إكسسوار',
    labelEn: 'None',
    descAr: 'عرض الصورة بشكلها الكلاسيكي',
    descEn: 'Clean portrait with no accessory',
  },
  {
    id: 'medal',
    labelAr: 'ميدالية',
    labelEn: 'Medal',
    descAr: 'ميدالية ذهبية بشريط عنابي للتميّز',
    descEn: 'Golden star medal on a crimson ribbon',
  },
  {
    id: 'necktie',
    labelAr: 'ربطة عنق',
    labelEn: 'Necktie',
    descAr: 'ربطة عنق أنيقة بلمسة قيادية',
    descEn: 'Tailored crimson necktie with crisp collar',
  },
  {
    id: 'hair-clip',
    labelAr: 'مشبك شعر للبنوتات',
    labelEn: 'Hair Clip',
    descAr: 'فيونكة وردية ناعمة مع حبة لؤلؤ',
    descEn: 'Soft pink bow hair clip with a pearl center',
  },
] as const;

export const AVATAR_ACCESSORY_IDS = new Set<AvatarAccessoryId>([
  'none',
  'medal',
  'necktie',
  'hair-clip',
]);

export const AVATAR_MAX_BYTES = 5 * 1024 * 1024; // 5 MB
export const AVATAR_ACCESSORY_EVENT = 'sagb-avatar-accessory-change';

export function isValidAvatarAccessory(val: unknown): val is AvatarAccessoryId {
  return typeof val === 'string' && AVATAR_ACCESSORY_IDS.has(val as AvatarAccessoryId);
}

export function getAvatarAccessoryStorageKey(uid: string): string {
  return `sagb_avatar_accessory_v1:${uid}`;
}

export function loadAvatarAccessory(uid?: string | null): AvatarAccessoryId {
  if (typeof window === 'undefined' || !uid) return 'none';
  try {
    const raw = window.localStorage.getItem(getAvatarAccessoryStorageKey(uid));
    return isValidAvatarAccessory(raw) ? raw : 'none';
  } catch {
    return 'none';
  }
}

export function saveAvatarAccessory(uid: string, accessory: AvatarAccessoryId): void {
  if (typeof window === 'undefined' || !uid) return;
  const safe: AvatarAccessoryId = isValidAvatarAccessory(accessory) ? accessory : 'none';
  try {
    window.localStorage.setItem(getAvatarAccessoryStorageKey(uid), safe);
    window.dispatchEvent(
      new CustomEvent(AVATAR_ACCESSORY_EVENT, { detail: { uid, accessory: safe } })
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function useAvatarAccessory(uid?: string | null): AvatarAccessoryId {
  const [accessory, setAccessory] = useState<AvatarAccessoryId>(() => loadAvatarAccessory(uid));

  useEffect(() => {
    setAccessory(loadAvatarAccessory(uid));
    if (!uid || typeof window === 'undefined') return;

    const handleCustom = (ev: Event) => {
      const detail = (ev as CustomEvent<{ uid?: string; accessory?: AvatarAccessoryId }>).detail;
      if (detail?.uid === uid && isValidAvatarAccessory(detail.accessory)) {
        setAccessory(detail.accessory);
      }
    };

    const handleStorage = (ev: StorageEvent) => {
      if (ev.key === getAvatarAccessoryStorageKey(uid)) {
        setAccessory(isValidAvatarAccessory(ev.newValue) ? ev.newValue : 'none');
      }
    };

    window.addEventListener(AVATAR_ACCESSORY_EVENT, handleCustom);
    window.addEventListener('storage', handleStorage);
    return () => {
      window.removeEventListener(AVATAR_ACCESSORY_EVENT, handleCustom);
      window.removeEventListener('storage', handleStorage);
    };
  }, [uid]);

  return accessory;
}

export const LOCAL_AVATAR_EVENT = 'sagb-local-avatar-change';
const SAFE_LOCAL_AVATAR_RE = /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i;

export function getLocalAvatarStorageKey(uid: string): string {
  return `sagb_local_avatar_v1:${uid}`;
}

export function isSafeLocalAvatarDataUrl(val: unknown): val is string {
  return (
    typeof val === 'string' &&
    val.length > 32 &&
    val.length <= 450_000 &&
    SAFE_LOCAL_AVATAR_RE.test(val)
  );
}

export function loadLocalAvatar(uid?: string | null): string {
  if (typeof window === 'undefined' || !uid) return '';
  try {
    const raw = window.localStorage.getItem(getLocalAvatarStorageKey(uid));
    return isSafeLocalAvatarDataUrl(raw) ? raw : '';
  } catch {
    return '';
  }
}

export function saveLocalAvatar(uid: string, dataUrl: string): boolean {
  if (typeof window === 'undefined' || !uid || !isSafeLocalAvatarDataUrl(dataUrl)) return false;
  try {
    window.localStorage.setItem(getLocalAvatarStorageKey(uid), dataUrl);
    window.dispatchEvent(new CustomEvent(LOCAL_AVATAR_EVENT, { detail: { uid, dataUrl } }));
    return true;
  } catch {
    return false;
  }
}

export function clearLocalAvatar(uid: string): void {
  if (typeof window === 'undefined' || !uid) return;
  try {
    window.localStorage.removeItem(getLocalAvatarStorageKey(uid));
    window.dispatchEvent(new CustomEvent(LOCAL_AVATAR_EVENT, { detail: { uid, dataUrl: '' } }));
  } catch {
    // Ignore storage errors
  }
}

export function useLocalAvatar(uid?: string | null): string {
  const [dataUrl, setDataUrl] = useState<string>(() => loadLocalAvatar(uid));

  useEffect(() => {
    setDataUrl(loadLocalAvatar(uid));
    if (!uid || typeof window === 'undefined') return;

    const handleCustom = (ev: Event) => {
      const detail = (ev as CustomEvent<{ uid?: string; dataUrl?: string }>).detail;
      if (detail?.uid === uid) {
        setDataUrl(isSafeLocalAvatarDataUrl(detail.dataUrl) ? detail.dataUrl : '');
      }
    };

    const handleStorage = (ev: StorageEvent) => {
      if (ev.key === getLocalAvatarStorageKey(uid)) {
        setDataUrl(isSafeLocalAvatarDataUrl(ev.newValue) ? ev.newValue : '');
      }
    };

    window.addEventListener(LOCAL_AVATAR_EVENT, handleCustom);
    window.addEventListener('storage', handleStorage);
    return () => {
      window.removeEventListener(LOCAL_AVATAR_EVENT, handleCustom);
      window.removeEventListener('storage', handleStorage);
    };
  }, [uid]);

  return dataUrl;
}

const ALLOWED_CLIENT_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
]);

function inferImageType(file: File): string {
  const mime = (file.type || '').toLowerCase();
  if (mime) return mime;
  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  if (ext === 'png') return 'image/png';
  if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg';
  if (ext === 'webp') return 'image/webp';
  if (ext === 'gif') return 'image/gif';
  if (ext === 'heic' || ext === 'heif') return 'image/heic';
  return '';
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('تعذّر قراءة ملف الصورة.'));
    reader.readAsDataURL(file);
  });
}

function loadImage(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('ملف الصورة غير صالح.'));
    img.src = dataUrl;
  });
}

/**
 * Validates and compresses large raster photos (PNG/JPG/WebP) to max 512x512
 * so uploads stay crisp and fast on mobile. Keeps animated GIFs intact.
 */
export async function prepareAvatarUploadDataUrl(file: File): Promise<string> {
  const inferredType = inferImageType(file);
  if (inferredType === 'image/heic' || inferredType === 'image/heif') {
    throw new Error('صيغة HEIC غير مدعومة مباشرة؛ اختر صورة PNG أو JPG أو WebP.');
  }
  if (!ALLOWED_CLIENT_TYPES.has(inferredType)) {
    throw new Error('الصيغ المدعومة للصورة الشخصية: PNG أو JPG أو WebP أو GIF.');
  }
  if (file.size > AVATAR_MAX_BYTES) {
    throw new Error('حجم الصورة كبير جداً. الحد الأقصى 5 MB.');
  }

  const rawDataUrl = await readFileAsDataUrl(file);
  if (inferredType === 'image/gif') {
    return rawDataUrl;
  }

  try {
    const img = await loadImage(rawDataUrl);
    const maxDim = 512;
    if (img.naturalWidth <= maxDim && img.naturalHeight <= maxDim && file.size <= 350_000) {
      return rawDataUrl;
    }

    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
    const width = Math.max(1, Math.round(img.naturalWidth * scale));
    const height = Math.max(1, Math.round(img.naturalHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return rawDataUrl;
    ctx.drawImage(img, 0, 0, width, height);

    const outType = inferredType === 'image/png' ? 'image/png' : 'image/jpeg';
    return canvas.toDataURL(outType, 0.88);
  } catch {
    return rawDataUrl;
  }
}

/**
 * Compresses an avatar data URL to fit reliably inside localStorage when server upload
 * is unavailable (e.g., static Vercel deployment without Express disk storage).
 */
export async function compactAvatarDataUrlForLocal(dataUrl: string): Promise<string> {
  if (isSafeLocalAvatarDataUrl(dataUrl) && dataUrl.length <= 220_000) {
    return dataUrl;
  }
  try {
    const img = await loadImage(dataUrl);
    const maxDim = 256;
    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const width = Math.max(1, Math.round((img.naturalWidth || maxDim) * scale));
    const height = Math.max(1, Math.round((img.naturalHeight || maxDim) * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return dataUrl;
    ctx.drawImage(img, 0, 0, width, height);

    const qualities = [0.84, 0.72, 0.58];
    for (const q of qualities) {
      const candidate = canvas.toDataURL('image/jpeg', q);
      if (isSafeLocalAvatarDataUrl(candidate)) return candidate;
    }
    return canvas.toDataURL('image/jpeg', 0.45);
  } catch {
    return dataUrl;
  }
}

