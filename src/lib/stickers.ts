import type {
  ChatChannel,
  ChatMute,
  MemberProfile,
  StickerItem,
  StickerPack,
  StickerPackId,
} from '../types/sagb';
import { canUserAccessChannel, isChannelModerator, isUserMuted } from './chat.ts';

export const STICKER_MAX_BYTES = 512 * 1024; // 512 KB strict cap
export const STICKER_MIN_DIMENSION = 32;
export const STICKER_MAX_DIMENSION = 512;
export const ALLOWED_STICKER_MIMES = ['image/png', 'image/webp'] as const;
export type AllowedStickerMime = (typeof ALLOWED_STICKER_MIMES)[number];

export const STICKER_PACKS: StickerPack[] = [
  { id: 'sagb-brand', name: 'SAGB Brand', nameAr: 'هوية ساجب' },
  { id: 'reactions', name: 'Reactions', nameAr: 'التفاعلات' },
  { id: 'campaigns', name: 'Campaigns', nameAr: 'الحملات' },
];

export const BUILT_IN_STICKERS: StickerItem[] = [
  // Pack 1: SAGB Brand
  { id: 'sagb-logo', packId: 'sagb-brand', label: 'ساجب SAGB', url: '/stickers/sagb-logo.svg', builtIn: true },
  { id: 'sagb-approved', packId: 'sagb-brand', label: 'معتمد!', url: '/stickers/sagb-approved.svg', builtIn: true },
  { id: 'sagb-fire', packId: 'sagb-brand', label: 'فكرة نارية', url: '/stickers/sagb-fire.svg', builtIn: true },
  { id: 'sagb-vip', packId: 'sagb-brand', label: 'أدمن VIP', url: '/stickers/sagb-vip.svg', builtIn: true },
  // Pack 2: Reactions
  { id: 'kafu', packId: 'reactions', label: 'كفو!', url: '/stickers/kafu.svg', builtIn: true },
  { id: 'bravo', packId: 'reactions', label: 'برافو!', url: '/stickers/bravo.svg', builtIn: true },
  { id: 'review', packId: 'reactions', label: 'قيد المراجعة', url: '/stickers/review.svg', builtIn: true },
  { id: 'perfect', packId: 'reactions', label: 'ممتاز 100%', url: '/stickers/perfect.svg', builtIn: true },
  // Pack 3: Campaigns
  { id: 'launch', packId: 'campaigns', label: 'إطلاق!', url: '/stickers/launch.svg', builtIn: true },
  { id: 'delivered', packId: 'campaigns', label: 'تم التسليم', url: '/stickers/delivered.svg', builtIn: true },
  { id: 'priority', packId: 'campaigns', label: 'أولوية قصوى', url: '/stickers/priority.svg', builtIn: true },
  { id: 'target', packId: 'campaigns', label: 'هدف!', url: '/stickers/target.svg', builtIn: true },
];

const RECENT_STICKERS_STORAGE_KEY = 'sagb_recent_stickers_v1';
const MAX_RECENT_STICKERS = 12;

export function isSafeStickerUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  // Built-in static stickers or server-validated upload endpoint
  if (/^\/stickers\/[a-zA-Z0-9_\-]+\.(svg|png|webp)$/.test(trimmed)) return true;
  if (/^\/api\/stickers\/file\/[a-zA-Z0-9_\-]+\.(png|webp)$/.test(trimmed)) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function canUserUploadSticker(params: {
  user: MemberProfile | null;
  channel: ChatChannel;
  mute?: ChatMute | null;
  nowMs?: number;
}): { allowed: boolean; reason?: string } {
  const { user, channel, mute, nowMs = Date.now() } = params;
  if (!user || !canUserAccessChannel(user, channel.id)) {
    return { allowed: false, reason: 'لا تملك صلاحية الوصول إلى هذه القناة.' };
  }
  if (user.role === 'admin') {
    return { allowed: true };
  }
  if (channel.locked) {
    return { allowed: false, reason: 'القناة مقفلة حالياً.' };
  }
  if (isUserMuted(mute, nowMs)) {
    return { allowed: false, reason: 'أنت مكتوم حالياً في هذه القناة.' };
  }
  if (!channel.allowStickers) {
    return { allowed: false, reason: 'الملصقات معطّلة في هذه القناة.' };
  }

  const perm = channel.stickerUploadPermission || 'admins_and_heads';
  const isHead = isChannelModerator(user, channel.id);

  if (perm === 'admins_only') {
    return { allowed: false, reason: 'رفع الملصقات المخصصة متاح للأدمن فقط.' };
  }
  if (perm === 'admins_and_heads' && !isHead) {
    return { allowed: false, reason: 'رفع الملصقات متاح للإدارة ومديري الأقسام فقط.' };
  }
  return { allowed: true };
}

function readUint16LE(b: Uint8Array, offset: number): number {
  return b[offset] | (b[offset + 1] << 8);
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

export interface StickerInspectionResult {
  valid: boolean;
  mimeType?: AllowedStickerMime;
  extension?: 'png' | 'webp';
  width?: number;
  height?: number;
  sizeBytes: number;
  error?: string;
}

/**
 * Validates raw PNG/WebP binary headers (magic bytes + dimensions) and size cap.
 * Never trusts client-provided Content-Type or filename extension.
 */
export function validateStickerBuffer(bytes: Uint8Array): StickerInspectionResult {
  const sizeBytes = bytes.byteLength;
  if (sizeBytes === 0) {
    return { valid: false, sizeBytes, error: 'الملف فارغ.' };
  }
  if (sizeBytes > STICKER_MAX_BYTES) {
    return {
      valid: false,
      sizeBytes,
      error: `حجم الملصق يتجاوز الحد المسموح (${Math.round(STICKER_MAX_BYTES / 1024)} KB).`,
    };
  }

  let mimeType: AllowedStickerMime | undefined;
  let extension: 'png' | 'webp' | undefined;
  let width = 0;
  let height = 0;

  // Check PNG signature: 89 50 4E 47 0D 0A 1A 0A + IHDR chunk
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
    mimeType = 'image/png';
    extension = 'png';
    width = readUint32BE(bytes, 16);
    height = readUint32BE(bytes, 20);
  } else if (
    bytes.length >= 30 &&
    ascii(bytes, 0, 4) === 'RIFF' &&
    ascii(bytes, 8, 4) === 'WEBP'
  ) {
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
      // Lossy VP8 bitstream frame header (start code 9D 01 2A at offset 23..25)
      if (bytes[23] === 0x9d && bytes[24] === 0x01 && bytes[25] === 0x2a) {
        width = readUint16LE(bytes, 26) & 0x3fff;
        height = readUint16LE(bytes, 28) & 0x3fff;
      }
    }
  }

  if (!mimeType || !extension) {
    return {
      valid: false,
      sizeBytes,
      error: 'الصيغة غير مدعومة. يُسمح فقط بملفات PNG أو WebP.',
    };
  }

  if (!width || !height) {
    return {
      valid: false,
      sizeBytes,
      error: 'تعذّر قراءة أبعاد صورة الملصق.',
    };
  }

  if (width > STICKER_MAX_DIMENSION || height > STICKER_MAX_DIMENSION) {
    return {
      valid: false,
      sizeBytes,
      width,
      height,
      error: `الأبعاد القصوى للملصق هي ${STICKER_MAX_DIMENSION}×${STICKER_MAX_DIMENSION} بكسل (الحالي: ${width}×${height}).`,
    };
  }

  if (width < STICKER_MIN_DIMENSION || height < STICKER_MIN_DIMENSION) {
    return {
      valid: false,
      sizeBytes,
      width,
      height,
      error: `أبعاد الملصق صغيرة جداً (الحد الأدنى ${STICKER_MIN_DIMENSION}×${STICKER_MIN_DIMENSION} بكسل).`,
    };
  }

  return { valid: true, mimeType, extension, width, height, sizeBytes };
}

export function groupStickersByPack(stickers: StickerItem[]): Record<StickerPackId, StickerItem[]> {
  const grouped: Record<StickerPackId, StickerItem[]> = {
    'sagb-brand': [],
    reactions: [],
    campaigns: [],
  };
  for (const s of stickers) {
    if (grouped[s.packId]) grouped[s.packId].push(s);
  }
  return grouped;
}

export function loadRecentStickerIds(): string[] {
  try {
    const raw = window.localStorage.getItem(RECENT_STICKERS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((id): id is string => typeof id === 'string').slice(0, MAX_RECENT_STICKERS)
      : [];
  } catch {
    return [];
  }
}

export function recordRecentStickerId(stickerId: string): string[] {
  const existing = loadRecentStickerIds().filter((id) => id !== stickerId);
  const next = [stickerId, ...existing].slice(0, MAX_RECENT_STICKERS);
  try {
    window.localStorage.setItem(RECENT_STICKERS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota issues
  }
  return next;
}
