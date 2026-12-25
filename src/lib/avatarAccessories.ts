import { useEffect, useState } from 'react';
import type {
  AvatarAccessoryAnchor,
  AvatarAccessoryConfig,
  CustomAvatarAccessory,
} from '../types/sagb';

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

export const AVATAR_DATA_URL_MAX_DIM = 192;
export const AVATAR_DATA_URL_MAX_BYTES = 65 * 1024; // 65 KB binary target
export const AVATAR_DATA_URL_MAX_CHARS = 95_000; // ~88.8 KB base64 + prefix with safety margin
export const AVATAR_FIRESTORE_MAX_CHARS = 260_000; // Cap supported by firestore.rules
export const AVATAR_TARGET_MAX_BYTES = AVATAR_DATA_URL_MAX_BYTES;
export const AVATAR_STORAGE_MAX_BYTES = 2 * 1024 * 1024; // Legacy storage cap
export const MAX_PHOTO_URL_LENGTH = 2000;
export const EMBEDDED_REF_PHOTO_URL_MAX_LENGTH = 500;

const FIRESTORE_AVATAR_DATA_URL_RE =
  /^data:image\/(webp|jpeg|jpg|png);base64,\s*[A-Za-z0-9+/=\s_-]+$/i;
const SAFE_EXTERNAL_PHOTO_URL_RE =
  /^(https?:\/\/.+|\/(api\/avatars\/file\/[a-f0-9\-]{8,64}\.(png|webp|jpg|jpeg|gif)|assets\/[a-zA-Z0-9_\-./]+))$/i;
const UNSAFE_PHOTO_MARKUP_RE = /<|>|script\s*:|javascript\s*:|on\w+\s*=/i;

export type AvatarFileExt = 'jpg' | 'webp' | 'png' | 'gif';

export interface PreparedAvatarUpload {
  blob: Blob;
  dataUrl: string;
  extension: AvatarFileExt;
  contentType: string;
  sizeBytes: number;
  width?: number;
  height?: number;
}

/**
 * Estimates decoded byte length of a base64 data URL (pure, usable in Node tests).
 */
export function estimateDataUrlBytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx < 0) return 0;
  const b64 = dataUrl.slice(commaIdx + 1).replace(/\s+/g, '');
  if (!b64) return 0;
  const padding = b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((b64.length * 3) / 4) - padding);
}

/**
 * Strict validator for compressed profile avatar data URLs stored directly in Firestore.
 * Allows image/webp, image/jpeg, or image/png base64 within the safe character & byte cap.
 */
export function isValidFirestoreAvatarDataUrl(val: unknown): boolean {
  if (typeof val !== 'string') return false;
  const trimmed = val.trim();
  if (trimmed.length <= 32 || trimmed.length > AVATAR_DATA_URL_MAX_CHARS) return false;
  if (!FIRESTORE_AVATAR_DATA_URL_RE.test(trimmed)) return false;
  return estimateDataUrlBytes(trimmed) <= AVATAR_DATA_URL_MAX_BYTES;
}

/**
 * Validates any stored member photoURL without ever truncating a valid data URL.
 * Automatically cleans any accidental whitespace inside the base64 payload.
 */
export function sanitizeStoredPhotoUrl(raw?: string | null): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (isValidFirestoreAvatarDataUrl(trimmed)) {
    const commaIdx = trimmed.indexOf(',');
    const prefix = trimmed.slice(0, commaIdx + 1);
    const b64 = trimmed.slice(commaIdx + 1).replace(/\s+/g, '');
    return `${prefix}${b64}`;
  }
  if (trimmed.startsWith('data:') || trimmed.startsWith('blob:')) return '';
  if (trimmed.length > MAX_PHOTO_URL_LENGTH || UNSAFE_PHOTO_MARKUP_RE.test(trimmed)) return '';
  return SAFE_EXTERNAL_PHOTO_URL_RE.test(trimmed) ? trimmed : '';
}

/**
 * Returns an external HTTPS/relative photo URL suitable for denormalized secondary docs
 * (ideas, chat messages, DM threads, join requests, leave requests) where data URLs must not be copied.
 */
export function toCompactExternalPhotoUrl(
  raw?: string | null,
  maxLen: number = EMBEDDED_REF_PHOTO_URL_MAX_LENGTH
): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed || trimmed.startsWith('data:') || trimmed.startsWith('blob:')) return '';
  if (trimmed.length > maxLen || UNSAFE_PHOTO_MARKUP_RE.test(trimmed)) return '';
  return SAFE_EXTERNAL_PHOTO_URL_RE.test(trimmed) ? trimmed : '';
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
 * Client-side compression pipeline for free persistent Firestore profile avatars:
 * - Resizes uploaded images keeping aspect ratio to max 192x192.
 * - Encodes as image/webp first (fallback image/jpeg) targeting <= 65 KB.
 * - Rejects clearly if the compressed image still exceeds 65 KB or safe data URL length.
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
    throw new Error('حجم الصورة كبير جداً. الحد الأقصى للملف الأصلي 5 MB.');
  }

  const rawDataUrl = await readFileAsDataUrl(file);
  const img = await loadImage(rawDataUrl);

  const maxDim = AVATAR_DATA_URL_MAX_DIM;
  const naturalW = img.naturalWidth || maxDim;
  const naturalH = img.naturalHeight || maxDim;
  const scale = Math.min(1, maxDim / Math.max(naturalW, naturalH));
  const width = Math.max(1, Math.round(naturalW * scale));
  const height = Math.max(1, Math.round(naturalH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('المتصفح لا يدعم ضغط الصور حالياً.');
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, width, height);

  const needsAlpha =
    (inferredType === 'image/png' || inferredType === 'image/webp') &&
    canvasHasTransparency(ctx, width, height);

  const flatCanvas = document.createElement('canvas');
  flatCanvas.width = width;
  flatCanvas.height = height;
  const flatCtx = flatCanvas.getContext('2d');
  if (flatCtx) {
    flatCtx.imageSmoothingEnabled = true;
    flatCtx.imageSmoothingQuality = 'high';
    flatCtx.fillStyle = '#FFFFFF';
    flatCtx.fillRect(0, 0, width, height);
    flatCtx.drawImage(img, 0, 0, width, height);
  }

  const qualities = [0.86, 0.76, 0.66, 0.56, 0.46, 0.36, 0.28];
  let chosenBlob: Blob | null = null;
  let chosenType = 'image/webp';
  let chosenExt: AvatarFileExt = 'webp';

  // 1) Preferred: WebP (keeps alpha when needed, smaller payload for Firestore)
  const webpCanvas = needsAlpha ? canvas : flatCtx ? flatCanvas : canvas;
  for (const q of qualities) {
    const candidate = await canvasToBlob(webpCanvas, 'image/webp', q);
    if (candidate && candidate.type === 'image/webp') {
      if (!chosenBlob || candidate.size < chosenBlob.size) {
        chosenBlob = candidate;
        chosenType = 'image/webp';
        chosenExt = 'webp';
      }
      if (candidate.size <= AVATAR_DATA_URL_MAX_BYTES) break;
    }
  }

  // 2) Fallback: JPEG (if browser does not encode WebP or WebP exceeded 65 KB)
  if (!chosenBlob || chosenBlob.size > AVATAR_DATA_URL_MAX_BYTES) {
    const jpegCanvas = flatCtx ? flatCanvas : canvas;
    for (const q of qualities) {
      const candidate = await canvasToBlob(jpegCanvas, 'image/jpeg', q);
      if (candidate) {
        if (!chosenBlob || candidate.size < chosenBlob.size) {
          chosenBlob = candidate;
          chosenType = 'image/jpeg';
          chosenExt = 'jpg';
        }
        if (candidate.size <= AVATAR_DATA_URL_MAX_BYTES) break;
      }
    }
  }

  if (!chosenBlob) {
    throw new Error('تعذّر ضغط الصورة الشخصية.');
  }
  if (chosenBlob.size > AVATAR_DATA_URL_MAX_BYTES) {
    const kb = Math.ceil(chosenBlob.size / 1024);
    throw new Error(
      `حجم الصورة بعد الضغط (${kb} KB) يتجاوز الحد المسموح (65 KB). اختر صورة أبسط أو أقل تفاصيل.`
    );
  }

  const dataUrl = await blobToDataUrl(chosenBlob);
  if (!isValidFirestoreAvatarDataUrl(dataUrl)) {
    throw new Error(
      'تعذّر تجهيز الصورة ضمن الحجم الآمن للحفظ (65 KB). جرّب صورة PNG أو JPG أو WebP أخرى.'
    );
  }

  return {
    blob: chosenBlob,
    dataUrl,
    extension: chosenExt,
    contentType: chosenType,
    sizeBytes: chosenBlob.size,
    width,
    height,
  };
}

// =====================================================================
// Custom Uploadable & Shareable Avatar Accessories + Free Positioning
// =====================================================================

export const CUSTOM_ACCESSORY_MAX_BYTES = 512 * 1024; // 512 KB
export const CUSTOM_ACCESSORY_MIN_DIM = 32;
export const CUSTOM_ACCESSORY_MAX_DIM = 512;

export const ACCESSORY_OFFSET_MIN = -50;
export const ACCESSORY_OFFSET_MAX = 50;
export const ACCESSORY_SCALE_MIN = 0.3;
export const ACCESSORY_SCALE_MAX = 2.0;
export const ACCESSORY_ROTATION_MIN = -180;
export const ACCESSORY_ROTATION_MAX = 180;

export const CUSTOM_ACCESSORIES_EVENT = 'sagb-custom-accessories-change';

export interface AccessoryAnchorPreset {
  id: AvatarAccessoryAnchor;
  labelAr: string;
  labelEn: string;
  baseX: number; // % of avatar width (0 = left edge, 100 = right edge)
  baseY: number; // % of avatar height (0 = top edge, 100 = bottom edge)
}

export const AVATAR_ACCESSORY_ANCHORS: readonly AccessoryAnchorPreset[] = [
  { id: 'top-left', labelAr: 'أعلى يسار', labelEn: 'Top Left', baseX: 12, baseY: 10 },
  { id: 'top', labelAr: 'فوق', labelEn: 'Top', baseX: 50, baseY: 6 },
  { id: 'top-right', labelAr: 'أعلى يمين', labelEn: 'Top Right', baseX: 88, baseY: 10 },
  { id: 'left', labelAr: 'يسار', labelEn: 'Left', baseX: 6, baseY: 50 },
  { id: 'center', labelAr: 'المنتصف', labelEn: 'Center', baseX: 50, baseY: 50 },
  { id: 'right', labelAr: 'يمين', labelEn: 'Right', baseX: 94, baseY: 50 },
  { id: 'bottom-left', labelAr: 'أسفل يسار', labelEn: 'Bottom Left', baseX: 12, baseY: 90 },
  { id: 'bottom', labelAr: 'تحت', labelEn: 'Bottom', baseX: 50, baseY: 94 },
  { id: 'bottom-right', labelAr: 'أسفل يمين', labelEn: 'Bottom Right', baseX: 88, baseY: 90 },
] as const;

export const AVATAR_ACCESSORY_ANCHOR_IDS = new Set<AvatarAccessoryAnchor>(
  AVATAR_ACCESSORY_ANCHORS.map((a) => a.id)
);

export const DEFAULT_ACCESSORY_CONFIG: AvatarAccessoryConfig = {
  anchor: 'top-right',
  offsetX: 0,
  offsetY: 0,
  scale: 0.75,
  rotation: 0,
};

export const CUSTOM_ACCESSORY_DATA_URL_MAX_CHARS = 360_000;
export const CUSTOM_ACCESSORY_FIRESTORE_MAX_BYTES = 260 * 1024; // 260 KB binary cap
export const CUSTOM_ACCESSORY_FIRESTORE_MAX_DIM = 256;

const SAFE_ACCESSORY_URL_RE =
  /^(\/api\/accessories\/file\/[a-f0-9\-]{8,64}\.(png|webp)|https:\/\/.+)$/i;
const SAFE_ACCESSORY_DATA_URL_RE =
  /^data:image\/(png|webp);base64,[A-Za-z0-9+/=]+$/i;

export function isValidAccessoryAnchor(val: unknown): val is AvatarAccessoryAnchor {
  return typeof val === 'string' && AVATAR_ACCESSORY_ANCHOR_IDS.has(val as AvatarAccessoryAnchor);
}

export function isValidAccessoryDataUrl(val: unknown): boolean {
  if (typeof val !== 'string') return false;
  const trimmed = val.trim();
  if (trimmed.length <= 32 || trimmed.length > CUSTOM_ACCESSORY_DATA_URL_MAX_CHARS) return false;
  if (!SAFE_ACCESSORY_DATA_URL_RE.test(trimmed)) return false;
  return estimateDataUrlBytes(trimmed) <= CUSTOM_ACCESSORY_FIRESTORE_MAX_BYTES;
}

export function isSafeAccessoryUrl(val: unknown): val is string {
  if (typeof val !== 'string') return false;
  const trimmed = val.trim();
  if (!trimmed) return false;
  if (isValidAccessoryDataUrl(trimmed)) return true;
  if (trimmed.startsWith('data:') || trimmed.startsWith('blob:')) return false;
  if (trimmed.length > 600) return false;
  if (UNSAFE_PHOTO_MARKUP_RE.test(trimmed)) return false;
  return SAFE_ACCESSORY_URL_RE.test(trimmed);
}

function clampNum(val: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(val)) return fallback;
  return Math.min(max, Math.max(min, val));
}

function roundTo(val: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(val * factor) / factor;
}

export function clampAccessoryConfig(
  raw?: Partial<AvatarAccessoryConfig> | null
): AvatarAccessoryConfig {
  const anchor = isValidAccessoryAnchor(raw?.anchor) ? raw.anchor : DEFAULT_ACCESSORY_CONFIG.anchor;
  const offsetX = roundTo(
    clampNum(Number(raw?.offsetX), ACCESSORY_OFFSET_MIN, ACCESSORY_OFFSET_MAX, 0),
    1
  );
  const offsetY = roundTo(
    clampNum(Number(raw?.offsetY), ACCESSORY_OFFSET_MIN, ACCESSORY_OFFSET_MAX, 0),
    1
  );
  const scale = roundTo(
    clampNum(
      raw?.scale === undefined ? DEFAULT_ACCESSORY_CONFIG.scale : Number(raw.scale),
      ACCESSORY_SCALE_MIN,
      ACCESSORY_SCALE_MAX,
      DEFAULT_ACCESSORY_CONFIG.scale
    ),
    2
  );
  const rotation = Math.round(
    clampNum(Number(raw?.rotation), ACCESSORY_ROTATION_MIN, ACCESSORY_ROTATION_MAX, 0)
  );
  return { anchor, offsetX, offsetY, scale, rotation };
}

export function isValidAccessoryConfig(val: unknown): val is AvatarAccessoryConfig {
  if (!val || typeof val !== 'object') return false;
  const cfg = val as Record<string, unknown>;
  if (!isValidAccessoryAnchor(cfg.anchor)) return false;
  if (typeof cfg.offsetX !== 'number' || !Number.isFinite(cfg.offsetX)) return false;
  if (typeof cfg.offsetY !== 'number' || !Number.isFinite(cfg.offsetY)) return false;
  if (typeof cfg.scale !== 'number' || !Number.isFinite(cfg.scale)) return false;
  if (typeof cfg.rotation !== 'number' || !Number.isFinite(cfg.rotation)) return false;
  if (cfg.offsetX < ACCESSORY_OFFSET_MIN || cfg.offsetX > ACCESSORY_OFFSET_MAX) return false;
  if (cfg.offsetY < ACCESSORY_OFFSET_MIN || cfg.offsetY > ACCESSORY_OFFSET_MAX) return false;
  if (cfg.scale < ACCESSORY_SCALE_MIN || cfg.scale > ACCESSORY_SCALE_MAX) return false;
  if (cfg.rotation < ACCESSORY_ROTATION_MIN || cfg.rotation > ACCESSORY_ROTATION_MAX) return false;
  return true;
}

export function getAnchorPreset(anchor: AvatarAccessoryAnchor): AccessoryAnchorPreset {
  return (
    AVATAR_ACCESSORY_ANCHORS.find((a) => a.id === anchor) ||
    AVATAR_ACCESSORY_ANCHORS[2] // top-right
  );
}

/**
 * Pure scale-invariant positioning helper using percentages relative to the avatar box,
 * guaranteeing identical accessory placement across sm, md, lg, xl, and 2xl avatars.
 */
export function computeAccessoryPositionPercent(rawConfig?: Partial<AvatarAccessoryConfig> | null): {
  leftPct: number;
  topPct: number;
  widthPct: number;
  transform: string;
} {
  const cfg = clampAccessoryConfig(rawConfig);
  const preset = getAnchorPreset(cfg.anchor);
  const leftPct = roundTo(preset.baseX + cfg.offsetX, 2);
  const topPct = roundTo(preset.baseY + cfg.offsetY, 2);
  // Base accessory width is 60% of the avatar box at scale=1.0
  const widthPct = roundTo(cfg.scale * 60, 2);
  return {
    leftPct,
    topPct,
    widthPct,
    transform: `translate(-50%, -50%) rotate(${cfg.rotation}deg)`,
  };
}

/**
 * Converts a pointer coordinate inside the avatar container into clamped relative offsetX/offsetY (%).
 */
export function computeOffsetFromPointer(
  anchor: AvatarAccessoryAnchor,
  pointerX: number,
  pointerY: number,
  boxWidth: number,
  boxHeight: number
): { offsetX: number; offsetY: number } {
  const safeW = Math.max(1, boxWidth);
  const safeH = Math.max(1, boxHeight);
  const preset = getAnchorPreset(anchor);
  const pctX = (pointerX / safeW) * 100;
  const pctY = (pointerY / safeH) * 100;
  return {
    offsetX: roundTo(clampNum(pctX - preset.baseX, ACCESSORY_OFFSET_MIN, ACCESSORY_OFFSET_MAX, 0), 1),
    offsetY: roundTo(clampNum(pctY - preset.baseY, ACCESSORY_OFFSET_MIN, ACCESSORY_OFFSET_MAX, 0), 1),
  };
}

export function isValidCustomAccessoryId(val: unknown): val is string {
  return typeof val === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(val);
}

// --- Global reactive accessory registry (zero extra Firestore reads per Avatar) ---
let registryAccessories: CustomAvatarAccessory[] = [];
const registryById = new Map<string, CustomAvatarAccessory>();

export function syncCustomAvatarAccessories(items: CustomAvatarAccessory[]): void {
  registryAccessories = [...items];
  registryById.clear();
  for (const item of items) {
    registryById.set(item.id, item);
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(CUSTOM_ACCESSORIES_EVENT));
  }
}

export function getCustomAvatarAccessoryById(id?: string | null): CustomAvatarAccessory | null {
  if (!id) return null;
  return registryById.get(id) || null;
}

export function useCustomAvatarAccessory(id?: string | null): CustomAvatarAccessory | null {
  const [item, setItem] = useState<CustomAvatarAccessory | null>(() =>
    getCustomAvatarAccessoryById(id)
  );

  useEffect(() => {
    setItem(getCustomAvatarAccessoryById(id));
    if (!id || typeof window === 'undefined') return;
    const handleUpdate = () => setItem(getCustomAvatarAccessoryById(id));
    window.addEventListener(CUSTOM_ACCESSORIES_EVENT, handleUpdate);
    return () => window.removeEventListener(CUSTOM_ACCESSORIES_EVENT, handleUpdate);
  }, [id]);

  return item;
}

export function useCustomAvatarAccessoriesList(): CustomAvatarAccessory[] {
  const [items, setItems] = useState<CustomAvatarAccessory[]>(() => registryAccessories);

  useEffect(() => {
    setItems(registryAccessories);
    if (typeof window === 'undefined') return;
    const handleUpdate = () => setItems([...registryAccessories]);
    window.addEventListener(CUSTOM_ACCESSORIES_EVENT, handleUpdate);
    return () => window.removeEventListener(CUSTOM_ACCESSORIES_EVENT, handleUpdate);
  }, []);

  return items;
}

export interface PreparedCustomAccessory {
  dataUrl: string;
  mimeType: 'image/png' | 'image/webp';
  width: number;
  height: number;
  sizeBytes: number;
  hasTransparency: boolean;
}

/**
 * Validates and resizes a transparent PNG/WebP custom avatar accessory client-side
 * to max 512x512 while preserving full alpha transparency.
 */
export async function prepareCustomAccessoryUpload(file: File): Promise<PreparedCustomAccessory> {
  const inferred = inferImageType(file);
  if (inferred !== 'image/png' && inferred !== 'image/webp') {
    throw new Error('يُسمح فقط برفع إكسسوارات مفرّغة بصيغة PNG أو WebP.');
  }
  if (file.size > 5 * 1024 * 1024) {
    throw new Error('حجم الملف الأصلي كبير جداً. الحد الأقصى 5 MB.');
  }

  const rawDataUrl = await readFileAsDataUrl(file);
  const img = await loadImage(rawDataUrl);
  const natW = img.naturalWidth;
  const natH = img.naturalHeight;
  if (!natW || !natH) {
    throw new Error('تعذّر قراءة أبعاد صورة الإكسسوار.');
  }

  const scale = Math.min(1, CUSTOM_ACCESSORY_MAX_DIM / Math.max(natW, natH));
  const width = Math.max(CUSTOM_ACCESSORY_MIN_DIM, Math.round(natW * scale));
  const height = Math.max(CUSTOM_ACCESSORY_MIN_DIM, Math.round(natH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('المتصفح لا يدعم معالجة الصور حالياً.');
  }
  ctx.clearRect(0, 0, width, height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, width, height);

  const hasTransparency = canvasHasTransparency(ctx, width, height);
  if (!hasTransparency) {
    throw new Error(
      'يجب أن تكون صورة الإكسسوار مفرّغة (بخلفية شفافة PNG/WebP) حتى تظهر بشكل نظيف فوق الأفاتار.'
    );
  }

  // Prefer keeping original format if already small enough, else encode WebP/PNG with alpha
  let chosenBlob: Blob | null = null;
  let chosenMime: 'image/png' | 'image/webp' = inferred;

  if (
    natW >= CUSTOM_ACCESSORY_MIN_DIM &&
    natH >= CUSTOM_ACCESSORY_MIN_DIM &&
    natW <= CUSTOM_ACCESSORY_MAX_DIM &&
    natH <= CUSTOM_ACCESSORY_MAX_DIM &&
    file.size <= CUSTOM_ACCESSORY_MAX_BYTES
  ) {
    return {
      dataUrl: rawDataUrl,
      mimeType: inferred,
      width: natW,
      height: natH,
      sizeBytes: file.size,
      hasTransparency: true,
    };
  }

  const pngBlob = await canvasToBlob(canvas, 'image/png');
  if (pngBlob && pngBlob.size <= CUSTOM_ACCESSORY_MAX_BYTES) {
    chosenBlob = pngBlob;
    chosenMime = 'image/png';
  } else {
    for (const q of [0.9, 0.82, 0.72, 0.62, 0.5]) {
      const webpBlob = await canvasToBlob(canvas, 'image/webp', q);
      if (webpBlob && webpBlob.type === 'image/webp') {
        chosenBlob = webpBlob;
        chosenMime = 'image/webp';
        if (webpBlob.size <= CUSTOM_ACCESSORY_MAX_BYTES) break;
      }
    }
  }

  if (!chosenBlob || chosenBlob.size > CUSTOM_ACCESSORY_MAX_BYTES) {
    throw new Error(
      `حجم الإكسسوار بعد المعالجة يتجاوز الحد المسموح (${Math.round(
        CUSTOM_ACCESSORY_MAX_BYTES / 1024
      )} KB). جرّب صورة أبسط.`
    );
  }

  const finalDataUrl = await blobToDataUrl(chosenBlob);
  return {
    dataUrl: finalDataUrl,
    mimeType: chosenMime,
    width,
    height,
    sizeBytes: chosenBlob.size,
    hasTransparency: true,
  };
}

/**
 * Compresses a transparent PNG/WebP accessory to fit reliably inside a Firestore document
 * as a Base64 data URL (max 256x256, alpha preserved, <= 260 KB binary / <= 360,000 chars).
 * Used automatically when server disk upload is unavailable (e.g. static deployments).
 */
export async function compactAccessoryDataUrlForFirestore(
  dataUrl: string
): Promise<Omit<PreparedCustomAccessory, 'hasTransparency'>> {
  const img = await loadImage(dataUrl);
  const natW = img.naturalWidth || CUSTOM_ACCESSORY_FIRESTORE_MAX_DIM;
  const natH = img.naturalHeight || CUSTOM_ACCESSORY_FIRESTORE_MAX_DIM;

  const targetDims = [CUSTOM_ACCESSORY_FIRESTORE_MAX_DIM, 192, 128];
  let bestBlob: Blob | null = null;
  let bestMime: 'image/png' | 'image/webp' = 'image/webp';
  let bestW = CUSTOM_ACCESSORY_FIRESTORE_MAX_DIM;
  let bestH = CUSTOM_ACCESSORY_FIRESTORE_MAX_DIM;

  for (const maxDim of targetDims) {
    const scale = Math.min(1, maxDim / Math.max(natW, natH));
    const width = Math.max(CUSTOM_ACCESSORY_MIN_DIM, Math.min(CUSTOM_ACCESSORY_MAX_DIM, Math.round(natW * scale)));
    const height = Math.max(CUSTOM_ACCESSORY_MIN_DIM, Math.min(CUSTOM_ACCESSORY_MAX_DIM, Math.round(natH * scale)));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) continue;
    ctx.clearRect(0, 0, width, height);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, width, height);

    // 1) Try transparent WebP first (smallest crisp output with alpha)
    for (const q of [0.88, 0.78, 0.68, 0.56, 0.45]) {
      const webpBlob = await canvasToBlob(canvas, 'image/webp', q);
      if (webpBlob && webpBlob.type === 'image/webp') {
        if (!bestBlob || webpBlob.size < bestBlob.size) {
          bestBlob = webpBlob;
          bestMime = 'image/webp';
          bestW = width;
          bestH = height;
        }
        if (webpBlob.size <= CUSTOM_ACCESSORY_FIRESTORE_MAX_BYTES) {
          const outUrl = await blobToDataUrl(webpBlob);
          if (isValidAccessoryDataUrl(outUrl)) {
            return {
              dataUrl: outUrl,
              mimeType: 'image/webp',
              width,
              height,
              sizeBytes: webpBlob.size,
            };
          }
        }
      }
    }

    // 2) Fallback transparent PNG
    const pngBlob = await canvasToBlob(canvas, 'image/png');
    if (pngBlob) {
      if (!bestBlob || pngBlob.size < bestBlob.size) {
        bestBlob = pngBlob;
        bestMime = 'image/png';
        bestW = width;
        bestH = height;
      }
      if (pngBlob.size <= CUSTOM_ACCESSORY_FIRESTORE_MAX_BYTES) {
        const outUrl = await blobToDataUrl(pngBlob);
        if (isValidAccessoryDataUrl(outUrl)) {
          return {
            dataUrl: outUrl,
            mimeType: 'image/png',
            width,
            height,
            sizeBytes: pngBlob.size,
          };
        }
      }
    }
  }

  if (bestBlob && bestBlob.size <= CUSTOM_ACCESSORY_FIRESTORE_MAX_BYTES) {
    const outUrl = await blobToDataUrl(bestBlob);
    if (isValidAccessoryDataUrl(outUrl)) {
      return {
        dataUrl: outUrl,
        mimeType: bestMime,
        width: bestW,
        height: bestH,
        sizeBytes: bestBlob.size,
      };
    }
  }

  throw new Error('حجم الإكسسوار بعد الضغط لا يزال يتجاوز الحد المسموح للحفظ المباشر (260 KB).');
}


