import { z } from 'zod';

export interface SiteBranding {
  siteName: string;
  logoUrl: string;
  logoMark: string;
  updatedAt?: string;
}

export const DEFAULT_BRANDING: SiteBranding = {
  siteName: 'ساجب',
  logoUrl: '',
  logoMark: 'س',
};

export const BRANDING_MAX_BYTES = 512 * 1024; // 512 KB strict cap
export const BRANDING_MIN_DIMENSION = 16;
export const BRANDING_MAX_DIMENSION = 1024;
export const BRANDING_STORAGE_KEY = 'sagb_branding_v1';

const UNSAFE_TEXT_RE = /<|>|javascript\s*:|script\s*:|on\w+\s*=/i;

export function isSafeLogoUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return true;
  if (trimmed.length > 500) return false;
  if (/[<>"'\s]/.test(trimmed)) return false;
  if (/^\/stickers\/[a-zA-Z0-9_\-]+\.(svg|png|webp)$/.test(trimmed)) return true;
  if (/^\/api\/branding\/logo\/[a-f0-9\-]{8,64}\.(png|webp|jpg)$/.test(trimmed)) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export const siteBrandingSchema = z.object({
  siteName: z
    .string()
    .trim()
    .min(2, 'اسم الموقع يجب أن لا يقل عن حرفين.')
    .max(40, 'اسم الموقع يجب أن لا يتجاوز 40 حرفاً.')
    .refine((v) => !UNSAFE_TEXT_RE.test(v), 'اسم الموقع يحتوي على رموز غير مسموح بها.'),
  logoMark: z
    .string()
    .trim()
    .min(1, 'حرف الشعار مطلوب.')
    .max(3, 'حرف الشعار يجب أن يكون من 1 إلى 3 أحرف.')
    .refine((v) => !UNSAFE_TEXT_RE.test(v), 'حرف الشعار يحتوي على رموز غير مسموح بها.'),
  logoUrl: z
    .string()
    .trim()
    .max(500, 'رابط الشعار طويل جداً.')
    .refine(isSafeLogoUrl, 'رابط الشعار يجب أن يبدأ بـ https:// أو يكون صورة مرفوعة عبر النظام.'),
});

export type AllowedLogoMime = 'image/png' | 'image/webp' | 'image/jpeg';

export interface LogoInspectionResult {
  valid: boolean;
  mimeType?: AllowedLogoMime;
  extension?: 'png' | 'webp' | 'jpg';
  width?: number;
  height?: number;
  sizeBytes: number;
  error?: string;
}

function readUint16LE(b: Uint8Array, offset: number): number {
  return b[offset] | (b[offset + 1] << 8);
}

function readUint16BE(b: Uint8Array, offset: number): number {
  return (b[offset] << 8) | b[offset + 1];
}

function readUint24LE(b: Uint8Array, offset: number): number {
  return b[offset] | (b[offset + 1] << 8) | (b[offset + 2] << 16);
}

function readUint32BE(b: Uint8Array, offset: number): number {
  return (
    ((b[offset] << 24) |
      (b[offset + 1] << 16) |
      (b[offset + 2] << 8) |
      b[offset + 3]) >>>
    0
  );
}

function ascii(b: Uint8Array, offset: number, len: number): string {
  let out = '';
  for (let i = 0; i < len && offset + i < b.length; i++) {
    out += String.fromCharCode(b[offset + i]);
  }
  return out;
}

function parseJpegDimensions(bytes: Uint8Array): { width: number; height: number } {
  let offset = 2;
  while (offset + 9 < bytes.length) {
    if (bytes[offset] !== 0xff) {
      offset += 1;
      continue;
    }
    const marker = bytes[offset + 1];
    // Standalone markers
    if (marker === 0xd8 || marker === 0xd9 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      offset += 2;
      continue;
    }
    if (offset + 4 > bytes.length) break;
    const segmentLen = readUint16BE(bytes, offset + 2);
    if (segmentLen < 2) break;
    // Start of Frame markers containing dimensions
    if (
      marker === 0xc0 ||
      marker === 0xc1 ||
      marker === 0xc2 ||
      marker === 0xc3 ||
      marker === 0xc5 ||
      marker === 0xc6 ||
      marker === 0xc7 ||
      marker === 0xc9 ||
      marker === 0xca ||
      marker === 0xcb ||
      marker === 0xcd ||
      marker === 0xce ||
      marker === 0xcf
    ) {
      if (offset + 9 <= bytes.length) {
        const height = readUint16BE(bytes, offset + 5);
        const width = readUint16BE(bytes, offset + 7);
        return { width, height };
      }
      break;
    }
    offset += 2 + segmentLen;
  }
  return { width: 0, height: 0 };
}

/**
 * Validates raw PNG/WebP/JPEG logo binary headers (magic bytes + dimensions) and size cap.
 * Never trusts client-provided Content-Type or filename extension.
 */
export function validateLogoBuffer(bytes: Uint8Array): LogoInspectionResult {
  const sizeBytes = bytes.byteLength;
  if (sizeBytes === 0) {
    return { valid: false, sizeBytes, error: 'الملف فارغ.' };
  }
  if (sizeBytes > BRANDING_MAX_BYTES) {
    return {
      valid: false,
      sizeBytes,
      error: `حجم الشعار يتجاوز الحد المسموح (${Math.round(BRANDING_MAX_BYTES / 1024)} KB).`,
    };
  }

  let mimeType: AllowedLogoMime | undefined;
  let extension: 'png' | 'webp' | 'jpg' | undefined;
  let width = 0;
  let height = 0;

  const isPng =
    bytes.length >= 24 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a &&
    ascii(bytes, 12, 4) === 'IHDR';

  const isWebp =
    bytes.length >= 30 && ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 4) === 'WEBP';

  const isJpeg = bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;

  if (isPng) {
    mimeType = 'image/png';
    extension = 'png';
    width = readUint32BE(bytes, 16);
    height = readUint32BE(bytes, 20);
  } else if (isWebp) {
    mimeType = 'image/webp';
    extension = 'webp';
    const chunk = ascii(bytes, 12, 4);
    if (chunk === 'VP8X' && bytes.length >= 30) {
      width = readUint24LE(bytes, 24) + 1;
      height = readUint24LE(bytes, 27) + 1;
    } else if (chunk === 'VP8L' && bytes.length >= 25 && bytes[20] === 0x2f) {
      const b0 = bytes[21];
      const b1 = bytes[22];
      const b2 = bytes[23];
      const b3 = bytes[24];
      width = 1 + (((b1 & 0x3f) << 8) | b0);
      height = 1 + (((b3 & 0x0f) << 10) | (b2 << 2) | ((b1 & 0xc0) >> 6));
    } else if (chunk === 'VP8 ' && bytes.length >= 30) {
      if (bytes[23] === 0x9d && bytes[24] === 0x01 && bytes[25] === 0x2a) {
        width = readUint16LE(bytes, 26) & 0x3fff;
        height = readUint16LE(bytes, 28) & 0x3fff;
      }
    }
  } else if (isJpeg) {
    mimeType = 'image/jpeg';
    extension = 'jpg';
    const dims = parseJpegDimensions(bytes);
    width = dims.width;
    height = dims.height;
  }

  if (!mimeType || !extension) {
    return {
      valid: false,
      sizeBytes,
      error: 'الصيغة غير مدعومة. يُسمح فقط بصور PNG أو WebP أو JPG.',
    };
  }

  if (!width || !height) {
    return {
      valid: false,
      sizeBytes,
      error: 'تعذّر قراءة أبعاد صورة الشعار.',
    };
  }

  if (width > BRANDING_MAX_DIMENSION || height > BRANDING_MAX_DIMENSION) {
    return {
      valid: false,
      sizeBytes,
      width,
      height,
      error: `الأبعاد القصوى للشعار هي ${BRANDING_MAX_DIMENSION}×${BRANDING_MAX_DIMENSION} بكسل.`,
    };
  }

  if (width < BRANDING_MIN_DIMENSION || height < BRANDING_MIN_DIMENSION) {
    return {
      valid: false,
      sizeBytes,
      width,
      height,
      error: `أبعاد الشعار صغيرة جداً (الحد الأدنى ${BRANDING_MIN_DIMENSION}×${BRANDING_MIN_DIMENSION} بكسل).`,
    };
  }

  return { valid: true, mimeType, extension, width, height, sizeBytes };
}

export function deriveLogoMark(siteName: string, fallback = 'س'): string {
  const cleaned = siteName.trim();
  if (!cleaned) return fallback;
  return Array.from(cleaned)[0] || fallback;
}

export function loadCachedBranding(): SiteBranding {
  if (typeof window === 'undefined') return DEFAULT_BRANDING;
  try {
    const raw = window.localStorage.getItem(BRANDING_STORAGE_KEY);
    if (!raw) return DEFAULT_BRANDING;
    const parsed = JSON.parse(raw) as Partial<SiteBranding>;
    const check = siteBrandingSchema.safeParse({
      siteName: typeof parsed.siteName === 'string' ? parsed.siteName : DEFAULT_BRANDING.siteName,
      logoMark: typeof parsed.logoMark === 'string' ? parsed.logoMark : DEFAULT_BRANDING.logoMark,
      logoUrl: typeof parsed.logoUrl === 'string' ? parsed.logoUrl : DEFAULT_BRANDING.logoUrl,
    });
    if (!check.success) return DEFAULT_BRANDING;
    return {
      ...check.data,
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : undefined,
    };
  } catch {
    return DEFAULT_BRANDING;
  }
}

export function saveCachedBranding(branding: SiteBranding): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(BRANDING_STORAGE_KEY, JSON.stringify(branding));
  } catch {
    // Ignore storage quota issues
  }
}
