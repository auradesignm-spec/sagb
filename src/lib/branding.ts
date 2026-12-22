import { z } from 'zod';

export interface SiteBranding {
  siteName: string;
  logoUrl: string;
  logoMark: string;
  authTitle?: string;
  authSubtitle?: string;
  heroTitle?: string;
  updatedAt?: string;
}

export const OFFICIAL_SAGB_SITE_NAME = 'ساجب | SAGB';
export const OFFICIAL_SAGB_LOGO_URL = '/assets/aistudio/qqqq_2__99941ff8.png';

export const DEFAULT_BRANDING: SiteBranding = {
  siteName: OFFICIAL_SAGB_SITE_NAME,
  logoUrl: OFFICIAL_SAGB_LOGO_URL,
  logoMark: 'S',
  authTitle: 'تسجيل الدخول إلى البوابة',
  authSubtitle: 'أدخل بيانات حسابك للوصول إلى أقسامك وصلاحياتك المعتمدة.',
  heroTitle: 'بوابة القيادة الداخلية لوكالة التسويق الإبداعي',
};

/**
 * Ensures legacy defaults ("ساجب" / "س" / empty logo / unreachable server logo paths)
 * consistently resolve to the official "ساجب | SAGB" brand name and S-emblem across all devices.
 */
export function normalizeLegacyBranding(raw: {
  siteName?: string;
  logoMark?: string;
  logoUrl?: string;
}): { siteName: string; logoMark: string; logoUrl: string } {
  const rawName = (raw.siteName || '').trim();
  const rawMark = (raw.logoMark || '').trim();
  const rawLogo = (raw.logoUrl || '').trim();

  const siteName = !rawName || rawName === 'ساجب' ? OFFICIAL_SAGB_SITE_NAME : rawName;
  const logoMark = !rawMark || rawMark === 'س' ? 'S' : rawMark;
  const logoUrl = !rawLogo ? OFFICIAL_SAGB_LOGO_URL : rawLogo;

  return { siteName, logoMark, logoUrl };
}

export const BRANDING_MAX_BYTES = 15 * 1024 * 1024; // 15 MB cap (supports high-res & animated GIF/WebP/APNG)
export const BRANDING_STORAGE_KEY = 'sagb_branding_v1';

const UNSAFE_TEXT_RE = /<|>|javascript\s*:|script\s*:|on\w+\s*=/i;

export const ALLOWED_LOGO_EXTENSIONS = [
  'png',
  'webp',
  'jpg',
  'jpeg',
  'gif',
  'avif',
  'bmp',
  'ico',
  'svg',
  'tiff',
  'heic',
] as const;

export type AllowedLogoExtension = (typeof ALLOWED_LOGO_EXTENSIONS)[number];

export type AllowedLogoMime =
  | 'image/png'
  | 'image/webp'
  | 'image/jpeg'
  | 'image/gif'
  | 'image/avif'
  | 'image/bmp'
  | 'image/x-icon'
  | 'image/svg+xml'
  | 'image/tiff'
  | 'image/heic';

export function isSafeLogoUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return true;
  if (trimmed.length > 500) return false;
  if (/[<>"'\s]/.test(trimmed)) return false;
  if (/^\/stickers\/[a-zA-Z0-9_\-]+\.(svg|png|webp|gif)$/.test(trimmed)) return true;
  if (/^\/assets\/aistudio\/[a-zA-Z0-9_\-]+\.(svg|png|webp|gif|jpg|jpeg)$/.test(trimmed)) return true;
  if (
    /^\/api\/branding\/logo\/[a-f0-9\-]{8,64}\.(png|webp|jpg|jpeg|gif|avif|bmp|ico|svg|tiff|heic)$/.test(
      trimmed
    )
  ) {
    return true;
  }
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
  authTitle: z
    .string()
    .trim()
    .max(80, 'عنوان صفحة الدخول يجب أن لا يتجاوز 80 حرفاً.')
    .refine((v) => !UNSAFE_TEXT_RE.test(v), 'العنوان يحتوي على رموز غير مسموح بها.')
    .optional(),
  authSubtitle: z
    .string()
    .trim()
    .max(160, 'الوصف الفرعي يجب أن لا يتجاوز 160 حرفاً.')
    .refine((v) => !UNSAFE_TEXT_RE.test(v), 'الوصف يحتوي على رموز غير مسموح بها.')
    .optional(),
  heroTitle: z
    .string()
    .trim()
    .max(100, 'عنوان الواجهة يجب أن لا يتجاوز 100 حرف.')
    .refine((v) => !UNSAFE_TEXT_RE.test(v), 'العنوان يحتوي على رموز غير مسموح بها.')
    .optional(),
});

export interface LogoInspectionResult {
  valid: boolean;
  mimeType?: AllowedLogoMime;
  extension?: AllowedLogoExtension;
  width?: number;
  height?: number;
  sizeBytes: number;
  sanitizedSvg?: string;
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
    if (marker === 0xd8 || marker === 0xd9 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      offset += 2;
      continue;
    }
    if (offset + 4 > bytes.length) break;
    const segmentLen = readUint16BE(bytes, offset + 2);
    if (segmentLen < 2) break;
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
        return {
          width: readUint16BE(bytes, offset + 7),
          height: readUint16BE(bytes, offset + 5),
        };
      }
      break;
    }
    offset += 2 + segmentLen;
  }
  return { width: 0, height: 0 };
}

/**
 * Strips executable content from uploaded SVG logos while preserving vector artwork and CSS/SMIL animations.
 */
export function sanitizeSvgLogo(rawSvg: string): string | null {
  const trimmed = rawSvg.replace(/^\uFEFF/, '').trim();
  if (!/<svg[\s>]/i.test(trimmed)) return null;

  let clean = trimmed
    .replace(/<!DOCTYPE[\s\S]*?>/gi, '')
    .replace(/<!ENTITY[\s\S]*?>/gi, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<script[^>]*\/?>/gi, '')
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/<iframe[\s\S]*?<\/iframe>/gi, '')
    .replace(/<object[\s\S]*?<\/object>/gi, '')
    .replace(/<embed[^>]*\/?>/gi, '')
    // Remove inline event handlers (onclick, onload, etc.)
    .replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    // Neutralize javascript:/vbscript:/data:text/html URIs in href/xlink:href/src/style
    .replace(
      /(href|xlink:href|src)\s*=\s*(["'])\s*(?:javascript|vbscript|data\s*:\s*text\/html)[^"']*\2/gi,
      '$1=$2#$2'
    )
    // Neutralize external http(s) references in href/xlink:href/src to block SSRF/tracking beacons
    .replace(
      /(href|xlink:href|src)\s*=\s*(["'])\s*(?:https?:|\/\/)[^"']*\2/gi,
      '$1=$2#$2'
    );

  // Strip dangerous CSS expressions inside <style> blocks
  clean = clean.replace(/expression\s*\(|javascript\s*:|@import/gi, '');

  if (!/<svg[\s>]/i.test(clean) || !/<\/svg>/i.test(clean)) return null;
  return clean;
}

/**
 * Validates raw image binary headers (magic bytes) for all standard & animated image formats
 * (PNG/APNG, WebP/animated WebP, GIF/animated GIF, JPEG, AVIF, HEIC, BMP, ICO, TIFF, sanitized SVG).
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
      error: `حجم الشعار يتجاوز الحد المسموح (${Math.round(BRANDING_MAX_BYTES / (1024 * 1024))} MB).`,
    };
  }

  // PNG / APNG (animated PNG)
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

  if (isPng) {
    return {
      valid: true,
      mimeType: 'image/png',
      extension: 'png',
      width: readUint32BE(bytes, 16),
      height: readUint32BE(bytes, 20),
      sizeBytes,
    };
  }

  // GIF87a / GIF89a (static & animated)
  const gifHeader = ascii(bytes, 0, 6);
  if (bytes.length >= 10 && (gifHeader === 'GIF87a' || gifHeader === 'GIF89a')) {
    return {
      valid: true,
      mimeType: 'image/gif',
      extension: 'gif',
      width: readUint16LE(bytes, 6),
      height: readUint16LE(bytes, 8),
      sizeBytes,
    };
  }

  // WebP (static & animated VP8X/VP8L/VP8)
  if (bytes.length >= 12 && ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 4) === 'WEBP') {
    let width = 0;
    let height = 0;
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
    return { valid: true, mimeType: 'image/webp', extension: 'webp', width, height, sizeBytes };
  }

  // JPEG / JPG
  if (bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    const dims = parseJpegDimensions(bytes);
    return {
      valid: true,
      mimeType: 'image/jpeg',
      extension: 'jpg',
      width: dims.width,
      height: dims.height,
      sizeBytes,
    };
  }

  // AVIF / HEIC (ISO BMFF ftyp container)
  if (bytes.length >= 12 && ascii(bytes, 4, 4) === 'ftyp') {
    const brand = ascii(bytes, 8, 4).toLowerCase();
    if (brand === 'avif' || brand === 'avis') {
      return { valid: true, mimeType: 'image/avif', extension: 'avif', width: 0, height: 0, sizeBytes };
    }
    if (brand === 'heic' || brand === 'heix' || brand === 'hevc' || brand === 'hevx' || brand === 'mif1') {
      return { valid: true, mimeType: 'image/heic', extension: 'heic', width: 0, height: 0, sizeBytes };
    }
  }

  // BMP
  if (bytes.length >= 26 && bytes[0] === 0x42 && bytes[1] === 0x4d) {
    return { valid: true, mimeType: 'image/bmp', extension: 'bmp', width: 0, height: 0, sizeBytes };
  }

  // ICO
  if (bytes.length >= 6 && bytes[0] === 0x00 && bytes[1] === 0x00 && bytes[2] === 0x01 && bytes[3] === 0x00) {
    return { valid: true, mimeType: 'image/x-icon', extension: 'ico', width: 0, height: 0, sizeBytes };
  }

  // TIFF
  if (
    bytes.length >= 4 &&
    ((bytes[0] === 0x49 && bytes[1] === 0x49 && bytes[2] === 0x2a && bytes[3] === 0x00) ||
      (bytes[0] === 0x4d && bytes[1] === 0x4d && bytes[2] === 0x00 && bytes[3] === 0x2a))
  ) {
    return { valid: true, mimeType: 'image/tiff', extension: 'tiff', width: 0, height: 0, sizeBytes };
  }

  // SVG (sanitized vector logo)
  const sampleText = new TextDecoder('utf-8', { fatal: false }).decode(
    bytes.subarray(0, Math.min(bytes.length, 512))
  );
  if (/^\s*(?:<\?xml[\s\S]*?\?>\s*)?(?:<!--[\s\S]*?-->\s*)*<svg[\s>]/i.test(sampleText)) {
    const fullText = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
    const sanitizedSvg = sanitizeSvgLogo(fullText);
    if (!sanitizedSvg) {
      return { valid: false, sizeBytes, error: 'ملف SVG غير صالح.' };
    }
    return {
      valid: true,
      mimeType: 'image/svg+xml',
      extension: 'svg',
      width: 0,
      height: 0,
      sizeBytes: sanitizedSvg.length,
      sanitizedSvg,
    };
  }

  return {
    valid: false,
    sizeBytes,
    error: 'الملف المختار ليس صورة صالحة. يدعم النظام PNG وAPNG وGIF وWebP وJPG وSVG وAVIF وBMP وICO.',
  };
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
    const normalized = normalizeLegacyBranding({
      siteName: typeof parsed.siteName === 'string' ? parsed.siteName : undefined,
      logoMark: typeof parsed.logoMark === 'string' ? parsed.logoMark : undefined,
      logoUrl: typeof parsed.logoUrl === 'string' ? parsed.logoUrl : undefined,
    });
    const check = siteBrandingSchema.safeParse({
      siteName: normalized.siteName,
      logoMark: normalized.logoMark,
      logoUrl: normalized.logoUrl,
      authTitle: typeof parsed.authTitle === 'string' ? parsed.authTitle : DEFAULT_BRANDING.authTitle,
      authSubtitle:
        typeof parsed.authSubtitle === 'string' ? parsed.authSubtitle : DEFAULT_BRANDING.authSubtitle,
      heroTitle: typeof parsed.heroTitle === 'string' ? parsed.heroTitle : DEFAULT_BRANDING.heroTitle,
    });
    if (!check.success) return DEFAULT_BRANDING;
    return {
      ...DEFAULT_BRANDING,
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
