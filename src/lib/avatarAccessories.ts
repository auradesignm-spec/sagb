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

const ALLOWED_CLIENT_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
]);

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
  if (!ALLOWED_CLIENT_TYPES.has(file.type.toLowerCase())) {
    throw new Error('الصيغ المدعومة للصورة الشخصية: PNG أو JPG أو WebP أو GIF.');
  }
  if (file.size > AVATAR_MAX_BYTES) {
    throw new Error('حجم الصورة كبير جداً. الحد الأقصى 5 MB.');
  }

  const rawDataUrl = await readFileAsDataUrl(file);
  if (file.type.toLowerCase() === 'image/gif') {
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

    const outType = file.type.toLowerCase() === 'image/png' ? 'image/png' : 'image/jpeg';
    return canvas.toDataURL(outType, 0.88);
  } catch {
    return rawDataUrl;
  }
}
