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
  const mime = (file.type || '').toLowerCase().trim();
  if (mime === 'image/pjpeg' || mime === 'image/jpg') return 'image/jpeg';
  if (mime === 'image/x-png') return 'image/png';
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

export const AVATAR_TARGET_MAX_BYTES = 350 * 1024; // 350 KB target for fast global sync
export const AVATAR_STORAGE_MAX_BYTES = 2 * 1024 * 1024; // 2 MB hard cap matching storage.rules
export const MAX_PHOTO_URL_LENGTH = 1000;

export type AvatarFileExt = 'jpg' | 'webp' | 'png' | 'gif';

export interface PreparedAvatarUpload {
  blob: Blob;
  dataUrl: string;
  extension: AvatarFileExt;
  contentType: string;
  sizeBytes: number;
}

/**
 * Generates a deterministic owner-scoped, versioned Firebase Storage path
 * (`avatars/{uid}/avatar_{timestamp}.{ext}`) to bypass stale CDN/browser cache cleanly.
 */
export function buildAvatarStoragePath(
  uid: string,
  extension: AvatarFileExt,
  timestampMs: number = Date.now()
): string {
  const safeUid = uid.trim();
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(safeUid)) {
    throw new Error('معرّف المستخدم غير صالح لرفع الصورة.');
  }
  const safeTs = Number.isFinite(timestampMs) ? Math.max(1, Math.floor(timestampMs)) : Date.now();
  return `avatars/${safeUid}/avatar_${safeTs}.${extension}`;
}

/**
 * Safely extracts an owner-scoped Firebase Storage path from a stored download URL
 * so old avatar files can be cleaned up without ever touching another user's object.
 */
export function extractOwnStorageAvatarPath(url: string | null | undefined, uid: string): string | null {
  if (!url || !uid || !/^[a-zA-Z0-9_-]{1,128}$/.test(uid)) return null;
  try {
    const parsed = new URL(url);
    if (
      parsed.hostname !== 'firebasestorage.googleapis.com' &&
      !parsed.hostname.endsWith('.firebasestorage.app')
    ) {
      return null;
    }
    const match = parsed.pathname.match(/\/o\/([^?]+)/);
    if (!match?.[1]) return null;
    const decoded = decodeURIComponent(match[1]);
    const prefix = `avatars/${uid}/`;
    if (!decoded.startsWith(prefix) || decoded.includes('..')) return null;
    if (!/^avatars\/[a-zA-Z0-9_-]{1,128}\/[a-zA-Z0-9_.-]+\.(jpg|jpeg|png|webp|gif)$/i.test(decoded)) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

function toVersionToken(updatedAt?: string | number | null): string | null {
  if (updatedAt === null || updatedAt === undefined || updatedAt === '') return null;
  if (typeof updatedAt === 'number' && Number.isFinite(updatedAt) && updatedAt > 0) {
    return String(Math.floor(updatedAt));
  }
  if (typeof updatedAt === 'string') {
    const trimmed = updatedAt.trim();
    if (!trimmed) return null;
    const ms = Date.parse(trimmed);
    if (Number.isFinite(ms) && ms > 0) return String(ms);
    if (/^[a-zA-Z0-9_-]{1,32}$/.test(trimmed)) return trimmed;
  }
  return null;
}

/**
 * Appends or updates `?v={photoUpdatedAt}` (or `&v=...` for URLs with existing query strings)
 * so browsers never serve a stale cached profile photo after an update.
 * Leaves `data:` / `blob:` URIs untouched.
 */
export function withAvatarVersion(
  url?: string | null,
  updatedAt?: string | number | null
): string | undefined {
  if (!url) return undefined;
  const trimmed = url.trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith('data:') || trimmed.startsWith('blob:')) return trimmed;
  const token = toVersionToken(updatedAt);
  if (!token) return trimmed;

  const hashIdx = trimmed.indexOf('#');
  const hash = hashIdx >= 0 ? trimmed.slice(hashIdx) : '';
  const withoutHash = hashIdx >= 0 ? trimmed.slice(0, hashIdx) : trimmed;

  const qIdx = withoutHash.indexOf('?');
  if (qIdx < 0) {
    return `${withoutHash}?v=${encodeURIComponent(token)}${hash}`;
  }
  const base = withoutHash.slice(0, qIdx);
  const params = new URLSearchParams(withoutHash.slice(qIdx + 1));
  params.set('v', token);
  return `${base}?${params.toString()}${hash}`;
}

/**
 * Critical sync guard: never overwrite an existing non-empty `photoURL` with
 * `null`, empty string, or a placeholder unless the user explicitly removed it.
 */
export function resolveSafePreservedPhotoUrl(
  incoming?: string | null,
  existing?: string | null,
  explicitRemove = false
): string {
  const cleanIncoming = typeof incoming === 'string' ? incoming.trim() : '';
  const cleanExisting = typeof existing === 'string' ? existing.trim() : '';
  if (explicitRemove) return cleanIncoming;
  return cleanIncoming || cleanExisting;
}

function canvasHasTransparency(ctx: CanvasRenderingContext2D, width: number, height: number): boolean {
  try {
    const sampleStepX = Math.max(1, Math.floor(width / 32));
    const sampleStepY = Math.max(1, Math.floor(height / 32));
    const data = ctx.getImageData(0, 0, width, height).data;
    for (let y = 0; y < height; y += sampleStepY) {
      for (let x = 0; x < width; x += sampleStepX) {
        const alpha = data[(y * width + x) * 4 + 3];
        if (alpha < 250) return true;
      }
    }
    return false;
  } catch {
    return false;
  }
}

function canvasToBlob(canvas: HTMLCanvasElement, mime: string, quality?: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mime, quality);
  });
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('تعذّر قراءة الصورة المضغوطة.'));
    reader.readAsDataURL(blob);
  });
}

/**
 * Client-side compression pipeline for Firebase Storage profile photos:
 * - Resizes keeping aspect ratio to max 512x512.
 * - Keeps PNG/WebP transparency only when actually present; otherwise encodes JPEG/WebP.
 * - Targets <= 350 KB (hard cap 2 MB matching storage.rules).
 */
export async function prepareAvatarUpload(file: File): Promise<PreparedAvatarUpload> {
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

  // Keep animated GIFs intact if within storage rules cap (2 MB)
  if (inferredType === 'image/gif') {
    if (file.size <= AVATAR_STORAGE_MAX_BYTES) {
      const dataUrl = await readFileAsDataUrl(file);
      return {
        blob: file,
        dataUrl,
        extension: 'gif',
        contentType: 'image/gif',
        sizeBytes: file.size,
      };
    }
    throw new Error('حجم صورة GIF المتحركة يجب أن لا يتجاوز 2 MB.');
  }

  const rawDataUrl = await readFileAsDataUrl(file);
  const img = await loadImage(rawDataUrl);

  const maxDim = 512;
  const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
  const width = Math.max(1, Math.round((img.naturalWidth || maxDim) * scale));
  const height = Math.max(1, Math.round((img.naturalHeight || maxDim) * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    const ext: AvatarFileExt =
      inferredType === 'image/png' ? 'png' : inferredType === 'image/webp' ? 'webp' : 'jpg';
    const contentType = inferredType === 'image/jpg' ? 'image/jpeg' : inferredType;
    return { blob: file, dataUrl: rawDataUrl, extension: ext, contentType, sizeBytes: file.size };
  }

  ctx.drawImage(img, 0, 0, width, height);
  const needsAlpha =
    (inferredType === 'image/png' || inferredType === 'image/webp') &&
    canvasHasTransparency(ctx, width, height);

  let chosenBlob: Blob | null = null;
  let chosenType = 'image/jpeg';
  let chosenExt: AvatarFileExt = 'jpg';

  if (needsAlpha) {
    // Try WebP with transparency first (smaller), then PNG
    for (const q of [0.88, 0.78, 0.66, 0.54]) {
      const candidate = await canvasToBlob(canvas, 'image/webp', q);
      if (candidate && candidate.type === 'image/webp') {
        chosenBlob = candidate;
        chosenType = 'image/webp';
        chosenExt = 'webp';
        if (candidate.size <= AVATAR_TARGET_MAX_BYTES) break;
      }
    }
    if (!chosenBlob || chosenBlob.size > AVATAR_TARGET_MAX_BYTES) {
      const pngBlob = await canvasToBlob(canvas, 'image/png');
      if (pngBlob && (!chosenBlob || pngBlob.size < chosenBlob.size)) {
        chosenBlob = pngBlob;
        chosenType = 'image/png';
        chosenExt = 'png';
      }
    }
  } else {
    // Solid photo: flatten onto white canvas for JPEG so transparent edges never turn black
    const flatCanvas = document.createElement('canvas');
    flatCanvas.width = width;
    flatCanvas.height = height;
    const flatCtx = flatCanvas.getContext('2d');
    if (flatCtx) {
      flatCtx.fillStyle = '#FFFFFF';
      flatCtx.fillRect(0, 0, width, height);
      flatCtx.drawImage(img, 0, 0, width, height);
    }
    const targetCanvas = flatCtx ? flatCanvas : canvas;
    for (const q of [0.88, 0.8, 0.72, 0.62, 0.52]) {
      const candidate = await canvasToBlob(targetCanvas, 'image/jpeg', q);
      if (candidate) {
        chosenBlob = candidate;
        chosenType = 'image/jpeg';
        chosenExt = 'jpg';
        if (candidate.size <= AVATAR_TARGET_MAX_BYTES) break;
      }
    }
    // If JPEG still exceeds 350 KB, attempt WebP compression
    if (chosenBlob && chosenBlob.size > AVATAR_TARGET_MAX_BYTES) {
      for (const q of [0.76, 0.64, 0.52]) {
        const candidate = await canvasToBlob(targetCanvas, 'image/webp', q);
        if (candidate && candidate.type === 'image/webp' && candidate.size < chosenBlob.size) {
          chosenBlob = candidate;
          chosenType = 'image/webp';
          chosenExt = 'webp';
          if (candidate.size <= AVATAR_TARGET_MAX_BYTES) break;
        }
      }
    }
  }

  if (!chosenBlob) {
    throw new Error('تعذّر ضغط الصورة الشخصية.');
  }
  if (chosenBlob.size > AVATAR_STORAGE_MAX_BYTES) {
    throw new Error('تعذّر تقليل حجم الصورة لأقل من 2 MB. جرّب صورة أصغر.');
  }

  const dataUrl = await blobToDataUrl(chosenBlob);
  return {
    blob: chosenBlob,
    dataUrl,
    extension: chosenExt,
    contentType: chosenType,
    sizeBytes: chosenBlob.size,
  };
}
