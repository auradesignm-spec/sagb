import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { z } from 'zod';
import { BRANDING_MAX_BYTES, validateLogoBuffer } from './src/lib/branding.ts';
import {
  formatDurationArabic,
  formatMuscatDateTime,
  isValidDiscordMeetingUrl,
  isValidDiscordWebhookUrl,
  scopeLabelArabic,
  sendMeetingInvitesViaResend,
  type EmailDispatchStats,
  type MeetingTargetScope,
} from './src/lib/email.ts';
import { STICKER_MAX_BYTES, validateStickerBuffer } from './src/lib/stickers.ts';
import {
  formatRoleLabelArabic,
  generalAnnouncementBodySchema,
  sanitizeSafeAppUrl,
  sendTransactionalBroadcastViaResend,
  sendTransactionalEmailViaResend,
  transactionalBroadcastBodySchema,
  transactionalEmailBodySchema,
} from './src/lib/transactionalEmailTemplates.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const firebaseConfigPath = path.join(__dirname, 'firebase-applet-config.json');
const firebaseConfig = JSON.parse(fs.readFileSync(firebaseConfigPath, 'utf8')) as {
  projectId: string;
  apiKey: string;
  firestoreDatabaseId: string;
};

const UPLOAD_DIR = path.join(__dirname, '.uploads', 'stickers');
const BRANDING_UPLOAD_DIR = path.join(__dirname, '.uploads', 'branding');
const AVATAR_UPLOAD_DIR = path.join(__dirname, '.uploads', 'avatars');
const ACCESSORY_UPLOAD_DIR = path.join(__dirname, '.uploads', 'accessories');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });
fs.mkdirSync(BRANDING_UPLOAD_DIR, { recursive: true });
fs.mkdirSync(AVATAR_UPLOAD_DIR, { recursive: true });
fs.mkdirSync(ACCESSORY_UPLOAD_DIR, { recursive: true });

const BOOTSTRAP_ADMIN_EMAILS = new Set([
  'auradesignm@gmail.com',
  'mysteriousblackbearblake@gmail.com',
  'ceosagb@gmail.com',
]);

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

const uploadBodySchema = z.object({
  channelId: z.enum(['general', 'management', 'planning', 'ideas']),
  packId: z.enum(['sagb-brand', 'reactions', 'campaigns']),
  label: z.string().trim().min(1).max(60),
  dataBase64: z.string().min(16).max(1_000_000),
});

const brandingLogoBodySchema = z.object({
  dataBase64: z.string().min(16).max(22_000_000),
});

const AVATAR_MAX_BYTES = 5 * 1024 * 1024;
const ALLOWED_AVATAR_EXTS = new Set(['png', 'webp', 'jpg', 'jpeg', 'gif']);
const avatarUploadBodySchema = z.object({
  dataBase64: z.string().min(16).max(7_500_000),
});

const accessoryUploadBodySchema = z.object({
  name: z.string().trim().min(1).max(60).optional(),
  dataBase64: z.string().min(16).max(1_000_000),
});

// --- Quota & Abuse Defense Primitives (bounded in-memory maps) ---
interface RateLimitBucket {
  hits: number[];
}

class SlidingWindowRateLimiter {
  private buckets = new Map<string, RateLimitBucket>();
  private readonly maxEntries: number;
  private readonly windowMs: number;
  private readonly maxHits: number;

  constructor(maxHits: number, windowMs: number, maxEntries = 2000) {
    this.maxHits = maxHits;
    this.windowMs = windowMs;
    this.maxEntries = maxEntries;
  }

  check(key: string): { allowed: boolean; retryAfterSec: number } {
    const now = Date.now();
    const cutoff = now - this.windowMs;
    const entry = this.buckets.get(key) || { hits: [] };
    entry.hits = entry.hits.filter((ts) => ts > cutoff);

    if (entry.hits.length >= this.maxHits) {
      const oldest = entry.hits[0] ?? now;
      const retryAfterSec = Math.max(1, Math.ceil((oldest + this.windowMs - now) / 1000));
      this.buckets.set(key, entry);
      return { allowed: false, retryAfterSec };
    }

    entry.hits.push(now);
    this.buckets.delete(key); // refresh insertion order for simple LRU eviction
    this.buckets.set(key, entry);

    if (this.buckets.size > this.maxEntries) {
      const oldestKey = this.buckets.keys().next().value;
      if (oldestKey) this.buckets.delete(oldestKey);
    }
    return { allowed: true, retryAfterSec: 0 };
  }
}

class BoundedTtlCache<T> {
  private store = new Map<string, { value: T; expiresAt: number }>();
  private readonly ttlMs: number;
  private readonly maxEntries: number;

  constructor(ttlMs: number, maxEntries: number) {
    this.ttlMs = ttlMs;
    this.maxEntries = maxEntries;
  }

  get(key: string): T | undefined {
    const entry = this.store.get(key);
    if (!entry) return undefined;
    if (Date.now() > entry.expiresAt) {
      this.store.delete(key);
      return undefined;
    }
    // touch insertion order
    this.store.delete(key);
    this.store.set(key, entry);
    return entry.value;
  }

  set(key: string, value: T): void {
    this.store.delete(key);
    this.store.set(key, { value, expiresAt: Date.now() + this.ttlMs });
    if (this.store.size > this.maxEntries) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey) this.store.delete(oldestKey);
    }
  }
}

const uploadIpLimiter = new SlidingWindowRateLimiter(12, 60_000, 1000);
const uploadUserLimiter = new SlidingWindowRateLimiter(6, 60_000, 1000);
const meetingIpLimiter = new SlidingWindowRateLimiter(10, 60_000, 500);
const meetingUserLimiter = new SlidingWindowRateLimiter(6, 60_000, 500);
const emailIpLimiter = new SlidingWindowRateLimiter(20, 60_000, 1000);
const emailUserLimiter = new SlidingWindowRateLimiter(15, 60_000, 1000);
const announcementIpLimiter = new SlidingWindowRateLimiter(12, 10 * 60_000, 1000);
const announcementUserLimiter = new SlidingWindowRateLimiter(3, 10 * 60_000, 1000);
const stickerFileIpLimiter = new SlidingWindowRateLimiter(120, 60_000, 2000);
// Server-memory-only email directory (never returned to any client or written to disk).
const serverMemberEmailDirectory = new Map<string, string>();

interface VerifiedAuthUser {
  uid: string;
  email: string;
  emailVerified: boolean;
}

interface StoredStickerMeta {
  url: string;
  mimeType: string;
  width: number;
  height: number;
  sizeBytes: number;
}

const authTokenCache = new BoundedTtlCache<VerifiedAuthUser>(30_000, 200);
const channelDocCache = new BoundedTtlCache<Record<string, unknown> | null>(30_000, 10);
const memberDocCache = new BoundedTtlCache<Record<string, unknown> | null>(15_000, 200);
const contentHashCache = new BoundedTtlCache<StoredStickerMeta>(24 * 60 * 60_000, 500);
const accessoryHashCache = new BoundedTtlCache<StoredStickerMeta>(24 * 60 * 60_000, 500);
const idempotencyCache = new BoundedTtlCache<StoredStickerMeta>(10 * 60_000, 500);
const meetingIdempotencyCache = new BoundedTtlCache<Record<string, unknown>>(5 * 60_000, 200);
const inFlightMeetings = new Set<string>();

function getClientIp(req: express.Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) {
    return fwd.split(',')[0].trim();
  }
  return req.socket.remoteAddress || 'unknown';
}

function sha256Hex(input: string | Buffer): string {
  return crypto.createHash('sha256').update(input).digest('hex');
}

function extractBearerToken(req: express.Request): string {
  const authHeader = req.headers.authorization || '';
  return authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
}

async function verifyFirebaseIdToken(idToken: string): Promise<VerifiedAuthUser | null> {
  const cacheKey = sha256Hex(idToken);
  const cached = authTokenCache.get(cacheKey);
  if (cached) return cached;

  try {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseConfig.apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      users?: Array<{ localId?: string; email?: string; emailVerified?: boolean }>;
    };
    const u = data.users?.[0];
    if (!u?.localId) return null;
    const verified: VerifiedAuthUser = {
      uid: u.localId,
      email: (u.email || '').trim().toLowerCase(),
      emailVerified: Boolean(u.emailVerified),
    };
    authTokenCache.set(cacheKey, verified);
    return verified;
  } catch {
    return null;
  }
}

function parseFirestoreFields(fields?: Record<string, Record<string, unknown>>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (!fields) return out;
  for (const [key, val] of Object.entries(fields)) {
    if ('stringValue' in val) out[key] = val.stringValue;
    else if ('booleanValue' in val) out[key] = val.booleanValue;
    else if ('integerValue' in val) out[key] = Number(val.integerValue);
    else if ('timestampValue' in val) out[key] = String(val.timestampValue);
    else if ('arrayValue' in val) {
      const arr = val.arrayValue as { values?: Array<{ stringValue?: string }> };
      out[key] = (arr.values || []).map((v) => v.stringValue).filter(Boolean);
    }
  }
  return out;
}

async function fetchFirestoreDoc(docPath: string, idToken: string): Promise<Record<string, unknown> | null> {
  const url = `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/${firebaseConfig.firestoreDatabaseId}/documents/${docPath}`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${idToken}` },
  });
  if (!res.ok) return null;
  const json = (await res.json()) as { fields?: Record<string, Record<string, unknown>> };
  if (!json.fields) return null;
  return parseFirestoreFields(json.fields);
}

async function listFirestoreCollection(
  collectionPath: string,
  idToken: string,
  maxDocs = 300
): Promise<Array<{ id: string; data: Record<string, unknown> }>> {
  const docs: Array<{ id: string; data: Record<string, unknown> }> = [];
  let pageToken = '';
  while (docs.length < maxDocs) {
    const pageSize = Math.min(100, maxDocs - docs.length);
    const params = new URLSearchParams({ pageSize: String(pageSize) });
    if (pageToken) params.set('pageToken', pageToken);
    const url = `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/${firebaseConfig.firestoreDatabaseId}/documents/${collectionPath}?${params.toString()}`;
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${idToken}` },
    });
    if (!res.ok) break;
    const json = (await res.json()) as {
      documents?: Array<{ name?: string; fields?: Record<string, Record<string, unknown>> }>;
      nextPageToken?: string;
    };
    for (const docItem of json.documents || []) {
      const id = docItem.name?.split('/').pop() || '';
      if (!id) continue;
      docs.push({ id, data: parseFirestoreFields(docItem.fields) });
    }
    if (!json.nextPageToken) break;
    pageToken = json.nextPageToken;
  }
  return docs;
}

async function saveMeetingAnnouncement(
  announcement: { id: string; title: string; body: string; authorId: string; authorName: string },
  idToken: string
): Promise<boolean> {
  const docName = `projects/${firebaseConfig.projectId}/databases/${firebaseConfig.firestoreDatabaseId}/documents/announcements/${announcement.id}`;
  const commitUrl = `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/${firebaseConfig.firestoreDatabaseId}/documents:commit`;
  const res = await fetch(commitUrl, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${idToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      writes: [
        {
          update: {
            name: docName,
            fields: {
              id: { stringValue: announcement.id },
              title: { stringValue: announcement.title.slice(0, 140) },
              body: { stringValue: announcement.body.slice(0, 1500) },
              authorId: { stringValue: announcement.authorId },
              authorName: { stringValue: announcement.authorName.slice(0, 80) },
            },
          },
          currentDocument: { exists: false },
          updateTransforms: [{ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' }],
        },
      ],
    }),
  });
  return res.ok;
}

async function getCachedMemberDoc(uid: string, idToken: string): Promise<Record<string, unknown> | null> {
  const cached = memberDocCache.get(uid);
  if (cached !== undefined) return cached;
  const docData = await fetchFirestoreDoc(`members/${uid}`, idToken);
  if (docData !== null) memberDocCache.set(uid, docData);
  return docData;
}

async function getCachedChannelDoc(channelId: string, idToken: string): Promise<Record<string, unknown> | null> {
  const cached = channelDocCache.get(channelId);
  if (cached !== undefined) return cached;
  const docData = await fetchFirestoreDoc(`chat_channels/${channelId}`, idToken);
  if (docData !== null) channelDocCache.set(channelId, docData);
  return docData;
}

const app = express();
app.disable('x-powered-by');
app.use((_req, res, next) => {
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  next();
});

// Lightweight zero-DB health check
app.get('/api/health', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({ status: 'ok', uptimeSec: Math.round(process.uptime()) });
});

// Serve validated custom stickers with strict MIME, nosniff, rate limit, and CDN-ready immutable caching
app.get('/api/stickers/file/:filename', (req, res) => {
  const ipCheck = stickerFileIpLimiter.check(getClientIp(req));
  if (!ipCheck.allowed) {
    res.setHeader('Retry-After', String(ipCheck.retryAfterSec));
    res.status(429).json({ error: 'تم تجاوز الحد المسموح للطلبات مؤقتاً.' });
    return;
  }

  const filename = req.params.filename;
  if (!/^[a-f0-9\-]{8,64}\.(png|webp)$/.test(filename)) {
    res.status(400).json({ error: 'Invalid sticker filename.' });
    return;
  }

  const resolvedBase = path.resolve(UPLOAD_DIR);
  const filePath = path.resolve(resolvedBase, filename);
  if (!filePath.startsWith(resolvedBase + path.sep)) {
    res.status(400).json({ error: 'Invalid sticker path.' });
    return;
  }
  if (!fs.existsSync(filePath)) {
    res.status(404).json({ error: 'Sticker not found.' });
    return;
  }

  const mimeType = filename.endsWith('.webp') ? 'image/webp' : 'image/png';
  res.setHeader('Content-Type', mimeType);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  res.sendFile(filePath);
});

// Pre-auth + per-IP rate-limit gate BEFORE parsing up to 1MB JSON payload
const preAuthUploadGate: express.RequestHandler = (req, res, next) => {
  const ipCheck = uploadIpLimiter.check(getClientIp(req));
  if (!ipCheck.allowed) {
    res.setHeader('Retry-After', String(ipCheck.retryAfterSec));
    res.status(429).json({ error: 'تم تجاوز الحد المسموح لرفع الملصقات. حاول لاحقاً.' });
    return;
  }
  if (!extractBearerToken(req)) {
    res.status(401).json({ error: 'يلزم تسجيل الدخول لرفع الملصقات.' });
    return;
  }
  next();
};

// Server-side validated sticker upload endpoint
app.post(
  '/api/stickers/upload',
  preAuthUploadGate,
  express.json({ limit: '1mb' }),
  async (req, res) => {
    try {
      const token = extractBearerToken(req);
      const authUser = await verifyFirebaseIdToken(token);
      if (!authUser) {
        res.status(401).json({ error: 'جلسة الدخول غير صالحة أو منتهية.' });
        return;
      }

      const userCheck = uploadUserLimiter.check(authUser.uid);
      if (!userCheck.allowed) {
        res.setHeader('Retry-After', String(userCheck.retryAfterSec));
        res.status(429).json({ error: 'وصلت للحد الأقصى المؤقت لرفع الملصقات. انتظر دقيقة.' });
        return;
      }

      const rawIdemKey = req.headers['idempotency-key'];
      const idemKey =
        typeof rawIdemKey === 'string' && rawIdemKey.trim().length > 0 && rawIdemKey.length <= 128
          ? `${authUser.uid}:${rawIdemKey.trim()}`
          : '';
      if (idemKey) {
        const cachedResp = idempotencyCache.get(idemKey);
        if (cachedResp) {
          res.status(200).json(cachedResp);
          return;
        }
      }

      const parsed = uploadBodySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'بيانات الرفع غير صالحة.' });
        return;
      }

      const { channelId, dataBase64 } = parsed.data;

      // Enforce channel & RBAC permissions server-side against cached Firestore docs
      const [memberDoc, channelDoc] = await Promise.all([
        getCachedMemberDoc(authUser.uid, token),
        getCachedChannelDoc(channelId, token),
      ]);

      const isBootstrapAdmin =
        authUser.emailVerified && BOOTSTRAP_ADMIN_EMAILS.has(authUser.email);
      const role = isBootstrapAdmin ? 'admin' : String(memberDoc?.role || 'member');
      const approvalStatus = isBootstrapAdmin
        ? 'approved'
        : String(memberDoc?.approvalStatus || 'pending');
      const headDepts = Array.isArray(memberDoc?.headDepartmentIds)
        ? (memberDoc?.headDepartmentIds as string[])
        : [];
      const memberDepts = Array.from(
        new Set([
          ...(Array.isArray(memberDoc?.departmentIds) ? (memberDoc.departmentIds as string[]) : []),
          ...(Array.isArray(memberDoc?.assignedDepartments) ? (memberDoc.assignedDepartments as string[]) : []),
        ])
      );

      if (approvalStatus !== 'approved' && role !== 'admin') {
        res.status(403).json({ error: 'حسابك غير معتمد لرفع الملصقات.' });
        return;
      }

      if (role !== 'admin') {
        const allowStickers =
          channelDoc && typeof channelDoc.allowStickers === 'boolean'
            ? channelDoc.allowStickers
            : true;
        const locked = Boolean(channelDoc?.locked);
        const uploadPerm = String(channelDoc?.stickerUploadPermission || 'admins_and_heads');
        const isMgrRole = role === 'head' || role === 'department_head' || role === 'deputy_head';
        const isHead =
          channelId === 'general'
            ? isMgrRole
            : headDepts.includes(channelId) || (isMgrRole && memberDepts.includes(channelId));

        if (locked) {
          res.status(403).json({ error: 'القناة مقفلة حالياً.' });
          return;
        }
        if (!allowStickers) {
          res.status(403).json({ error: 'الملصقات معطّلة حالياً في هذه القناة.' });
          return;
        }
        if (uploadPerm === 'admins_only') {
          res.status(403).json({ error: 'رفع الملصقات المخصصة متاح للأدمن فقط.' });
          return;
        }
        if (uploadPerm === 'admins_and_heads' && !isHead) {
          res.status(403).json({ error: 'رفع الملصقات متاح للإدارة ومديري الأقسام فقط.' });
          return;
        }
      }

      // Strip optional data URL prefix safely before base64 decoding
      const rawBase64 = dataBase64.replace(/^data:image\/(png|webp);base64,/i, '');
      const buffer = Buffer.from(rawBase64, 'base64');
      if (buffer.byteLength > STICKER_MAX_BYTES) {
        res.status(413).json({
          error: `حجم الملصق يتجاوز الحد المسموح (${Math.round(STICKER_MAX_BYTES / 1024)} KB).`,
        });
        return;
      }

      const inspection = validateStickerBuffer(new Uint8Array(buffer));
      if (!inspection.valid || !inspection.mimeType || !inspection.extension) {
        res.status(400).json({ error: inspection.error || 'ملف الملصق غير صالح.' });
        return;
      }

      // Content-hash deduplication avoids rewriting identical sticker binaries to disk
      const digest = sha256Hex(buffer);
      const existingByHash = contentHashCache.get(digest);
      if (existingByHash) {
        if (idemKey) idempotencyCache.set(idemKey, existingByHash);
        res.status(200).json(existingByHash);
        return;
      }

      const storageName = `${crypto.randomUUID()}.${inspection.extension}`;
      const destPath = path.join(UPLOAD_DIR, storageName);
      await fs.promises.writeFile(destPath, buffer);

      const responsePayload: StoredStickerMeta = {
        url: `/api/stickers/file/${storageName}`,
        mimeType: inspection.mimeType,
        width: inspection.width || 0,
        height: inspection.height || 0,
        sizeBytes: inspection.sizeBytes || buffer.byteLength,
      };
      contentHashCache.set(digest, responsePayload);
      if (idemKey) idempotencyCache.set(idemKey, responsePayload);

      res.status(201).json(responsePayload);
    } catch (err) {
      console.error('Sticker upload error:', err);
      res.status(500).json({ error: 'تعذّر حفظ الملصق على الخادم.' });
    }
  }
);

const LOGO_MIME_BY_EXT: Record<string, string> = {
  png: 'image/png',
  webp: 'image/webp',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  avif: 'image/avif',
  bmp: 'image/bmp',
  ico: 'image/x-icon',
  svg: 'image/svg+xml',
  tiff: 'image/tiff',
  heic: 'image/heic',
};

// Serve validated site branding logos (including animated GIF/WebP/APNG & sanitized SVG)
app.get('/api/branding/logo/:filename', (req, res) => {
  const ipCheck = stickerFileIpLimiter.check(getClientIp(req));
  if (!ipCheck.allowed) {
    res.setHeader('Retry-After', String(ipCheck.retryAfterSec));
    res.status(429).json({ error: 'تم تجاوز الحد المسموح للطلبات مؤقتاً.' });
    return;
  }

  const filename = req.params.filename;
  if (!/^[a-f0-9\-]{8,64}\.(png|webp|jpg|jpeg|gif|avif|bmp|ico|svg|tiff|heic)$/.test(filename)) {
    res.status(400).json({ error: 'Invalid logo filename.' });
    return;
  }

  const resolvedBase = path.resolve(BRANDING_UPLOAD_DIR);
  const filePath = path.resolve(resolvedBase, filename);
  if (!filePath.startsWith(resolvedBase + path.sep)) {
    res.status(400).json({ error: 'Invalid logo path.' });
    return;
  }
  if (!fs.existsSync(filePath)) {
    res.status(404).json({ error: 'Logo not found.' });
    return;
  }

  const ext = filename.split('.').pop()?.toLowerCase() || 'png';
  const mimeType = LOGO_MIME_BY_EXT[ext] || 'application/octet-stream';
  res.setHeader('Content-Type', mimeType);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (ext === 'svg') {
    res.setHeader('Content-Security-Policy', "sandbox; default-src 'none'; style-src 'unsafe-inline'");
  }
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  res.sendFile(filePath);
});

const brandingJsonParser: express.RequestHandler = (req, res, next) => {
  express.json({ limit: '22mb' })(req, res, (err) => {
    if (err) {
      if (typeof err === 'object' && err !== null && 'type' in err && (err as { type?: string }).type === 'entity.too.large') {
        res.status(413).json({ error: 'حجم الشعار يتجاوز الحد المسموح (15 MB).' });
        return;
      }
      res.status(400).json({ error: 'تعذّر قراءة بيانات الصورة المرفوعة.' });
      return;
    }
    next();
  });
};

// Super Admin-only validated branding logo upload endpoint (all image formats + animated GIF/WebP/APNG/SVG up to 15 MB)
app.post(
  ['/api/branding/logo', '/api/branding/logo/'],
  preAuthUploadGate,
  brandingJsonParser,
  async (req, res) => {
    try {
      const token = extractBearerToken(req);
      const authUser = await verifyFirebaseIdToken(token);
      if (!authUser) {
        res.status(401).json({ error: 'جلسة الدخول غير صالحة أو منتهية.' });
        return;
      }

      const userCheck = uploadUserLimiter.check(`brand:${authUser.uid}`);
      if (!userCheck.allowed) {
        res.setHeader('Retry-After', String(userCheck.retryAfterSec));
        res.status(429).json({ error: 'وصلت للحد الأقصى المؤقت لرفع الشعار. انتظر دقيقة.' });
        return;
      }

      const isBootstrapAdmin =
        authUser.emailVerified && BOOTSTRAP_ADMIN_EMAILS.has(authUser.email);
      let isAdmin = isBootstrapAdmin;
      if (!isAdmin) {
        const [adminMarker, memberDoc] = await Promise.all([
          fetchFirestoreDoc(`admins/${authUser.uid}`, token),
          getCachedMemberDoc(authUser.uid, token),
        ]);
        isAdmin = Boolean(adminMarker) || String(memberDoc?.role || '') === 'admin';
      }

      if (!isAdmin) {
        res.status(403).json({ error: 'تغيير شعار الموقع متاح للسوبر أدمن فقط.' });
        return;
      }

      const parsed = brandingLogoBodySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'بيانات الشعار غير صالحة.' });
        return;
      }

      const rawBase64 = parsed.data.dataBase64.replace(/^data:[^;]*;base64,/i, '');
      const buffer = Buffer.from(rawBase64, 'base64');
      if (buffer.byteLength > BRANDING_MAX_BYTES) {
        res.status(413).json({
          error: `حجم الشعار يتجاوز الحد المسموح (${Math.round(BRANDING_MAX_BYTES / (1024 * 1024))} MB).`,
        });
        return;
      }

      const inspection = validateLogoBuffer(new Uint8Array(buffer));
      if (!inspection.valid || !inspection.mimeType || !inspection.extension) {
        res.status(400).json({ error: inspection.error || 'ملف الشعار غير صالح.' });
        return;
      }

      const storageName = `${crypto.randomUUID()}.${inspection.extension}`;
      const resolvedBase = path.resolve(BRANDING_UPLOAD_DIR);
      const destPath = path.resolve(resolvedBase, storageName);
      if (!destPath.startsWith(resolvedBase + path.sep)) {
        res.status(400).json({ error: 'مسار الحفظ غير صالح.' });
        return;
      }

      const outputData =
        inspection.extension === 'svg' && inspection.sanitizedSvg
          ? Buffer.from(inspection.sanitizedSvg, 'utf8')
          : buffer;
      await fs.promises.mkdir(BRANDING_UPLOAD_DIR, { recursive: true });
      await fs.promises.writeFile(destPath, outputData);

      res.status(201).json({
        url: `/api/branding/logo/${storageName}`,
        mimeType: inspection.mimeType,
        width: inspection.width || 0,
        height: inspection.height || 0,
        sizeBytes: outputData.byteLength,
      });
    } catch (err) {
      console.error('Branding logo upload error:', err);
      res.status(500).json({ error: 'تعذّر حفظ شعار الموقع على الخادم.' });
    }
  }
);

// Serve validated user avatar images
app.get('/api/avatars/file/:filename', (req, res) => {
  const ipCheck = stickerFileIpLimiter.check(getClientIp(req));
  if (!ipCheck.allowed) {
    res.setHeader('Retry-After', String(ipCheck.retryAfterSec));
    res.status(429).json({ error: 'تم تجاوز الحد المسموح للطلبات مؤقتاً.' });
    return;
  }

  const filename = req.params.filename;
  if (!/^[a-f0-9\-]{8,64}\.(png|webp|jpg|jpeg|gif)$/.test(filename)) {
    res.status(400).json({ error: 'Invalid avatar filename.' });
    return;
  }

  const resolvedBase = path.resolve(AVATAR_UPLOAD_DIR);
  const filePath = path.resolve(resolvedBase, filename);
  if (!filePath.startsWith(resolvedBase + path.sep)) {
    res.status(400).json({ error: 'Invalid avatar path.' });
    return;
  }
  if (!fs.existsSync(filePath)) {
    res.status(404).json({ error: 'Avatar not found.' });
    return;
  }

  const ext = filename.split('.').pop()?.toLowerCase() || 'png';
  const mimeType = LOGO_MIME_BY_EXT[ext] || 'image/png';
  res.setHeader('Content-Type', mimeType);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  res.sendFile(filePath);
});

const avatarJsonParser: express.RequestHandler = (req, res, next) => {
  express.json({ limit: '8mb' })(req, res, (err) => {
    if (err) {
      if (
        typeof err === 'object' &&
        err !== null &&
        'type' in err &&
        (err as { type?: string }).type === 'entity.too.large'
      ) {
        res.status(413).json({ error: 'حجم الصورة الشخصية يتجاوز الحد المسموح (5 MB).' });
        return;
      }
      res.status(400).json({ error: 'تعذّر قراءة بيانات الصورة المرفوعة.' });
      return;
    }
    next();
  });
};

// Authenticated user avatar upload endpoint (PNG, JPG, WebP, GIF up to 5 MB; SVG rejected)
app.post(
  '/api/avatars/upload',
  preAuthUploadGate,
  avatarJsonParser,
  async (req, res) => {
    try {
      const token = extractBearerToken(req);
      const authUser = await verifyFirebaseIdToken(token);
      if (!authUser) {
        res.status(401).json({ error: 'جلسة الدخول غير صالحة أو منتهية.' });
        return;
      }

      const userCheck = uploadUserLimiter.check(`avatar:${authUser.uid}`);
      if (!userCheck.allowed) {
        res.setHeader('Retry-After', String(userCheck.retryAfterSec));
        res.status(429).json({ error: 'وصلت للحد الأقصى المؤقت لرفع الصورة. انتظر دقيقة.' });
        return;
      }

      const isBootstrapAdmin =
        authUser.emailVerified && BOOTSTRAP_ADMIN_EMAILS.has(authUser.email);
      if (!isBootstrapAdmin) {
        const memberDoc = await getCachedMemberDoc(authUser.uid, token);
        const approvalStatus = String(memberDoc?.approvalStatus || '');
        if (approvalStatus === 'suspended' || approvalStatus === 'banned') {
          res.status(403).json({ error: 'حسابك موقوف أو محظور ولا يمكنه رفع صورة حالياً.' });
          return;
        }
      }

      const parsed = avatarUploadBodySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'بيانات الصورة غير صالحة.' });
        return;
      }

      const rawBase64 = parsed.data.dataBase64.replace(/^data:[^;]*;base64,/i, '');
      const buffer = Buffer.from(rawBase64, 'base64');
      if (buffer.byteLength > AVATAR_MAX_BYTES) {
        res.status(413).json({ error: 'حجم الصورة الشخصية يتجاوز الحد المسموح (5 MB).' });
        return;
      }

      const inspection = validateLogoBuffer(new Uint8Array(buffer));
      if (
        !inspection.valid ||
        !inspection.mimeType ||
        !inspection.extension ||
        !ALLOWED_AVATAR_EXTS.has(inspection.extension)
      ) {
        res.status(400).json({
          error: 'صيغة الصورة غير مدعومة. استخدم PNG أو JPG أو WebP أو GIF.',
        });
        return;
      }

      const storageName = `${crypto.randomUUID()}.${inspection.extension}`;
      const resolvedBase = path.resolve(AVATAR_UPLOAD_DIR);
      const destPath = path.resolve(resolvedBase, storageName);
      if (!destPath.startsWith(resolvedBase + path.sep)) {
        res.status(400).json({ error: 'مسار الحفظ غير صالح.' });
        return;
      }

      await fs.promises.mkdir(AVATAR_UPLOAD_DIR, { recursive: true });
      await fs.promises.writeFile(destPath, buffer);

      res.status(201).json({
        url: `/api/avatars/file/${storageName}`,
        mimeType: inspection.mimeType,
        sizeBytes: buffer.byteLength,
      });
    } catch (err) {
      console.error('Avatar upload error:', err);
      res.status(500).json({ error: 'تعذّر حفظ الصورة الشخصية على الخادم.' });
    }
  }
);

// Serve validated custom transparent avatar accessories (PNG/WebP) with strict MIME & immutable cache
app.get('/api/accessories/file/:filename', (req, res) => {
  const ipCheck = stickerFileIpLimiter.check(getClientIp(req));
  if (!ipCheck.allowed) {
    res.setHeader('Retry-After', String(ipCheck.retryAfterSec));
    res.status(429).json({ error: 'تم تجاوز الحد المسموح للطلبات مؤقتاً.' });
    return;
  }

  const filename = req.params.filename;
  if (!/^[a-f0-9\-]{8,64}\.(png|webp)$/.test(filename)) {
    res.status(400).json({ error: 'Invalid accessory filename.' });
    return;
  }

  const resolvedBase = path.resolve(ACCESSORY_UPLOAD_DIR);
  const filePath = path.resolve(resolvedBase, filename);
  if (!filePath.startsWith(resolvedBase + path.sep)) {
    res.status(400).json({ error: 'Invalid accessory path.' });
    return;
  }
  if (!fs.existsSync(filePath)) {
    res.status(404).json({ error: 'Accessory not found.' });
    return;
  }

  const mimeType = filename.endsWith('.webp') ? 'image/webp' : 'image/png';
  res.setHeader('Content-Type', mimeType);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  res.sendFile(filePath);
});

// Upload custom transparent avatar accessory (approved members & admins only; PNG/WebP <= 512x512, <= 512 KB)
app.post(
  '/api/accessories/upload',
  preAuthUploadGate,
  express.json({ limit: '1mb' }),
  async (req, res) => {
    try {
      const token = extractBearerToken(req);
      const authUser = await verifyFirebaseIdToken(token);
      if (!authUser) {
        res.status(401).json({ error: 'جلسة الدخول غير صالحة أو منتهية.' });
        return;
      }

      const userCheck = uploadUserLimiter.check(`acc:${authUser.uid}`);
      if (!userCheck.allowed) {
        res.setHeader('Retry-After', String(userCheck.retryAfterSec));
        res.status(429).json({ error: 'وصلت للحد الأقصى المؤقت لرفع الإكسسوارات. انتظر دقيقة.' });
        return;
      }

      const parsed = accessoryUploadBodySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'بيانات الإكسسوار غير صالحة.' });
        return;
      }

      const memberDoc = await getCachedMemberDoc(authUser.uid, token);
      const isBootstrapAdmin =
        authUser.emailVerified && BOOTSTRAP_ADMIN_EMAILS.has(authUser.email);
      const role = isBootstrapAdmin ? 'admin' : String(memberDoc?.role || 'member');
      const approvalStatus = isBootstrapAdmin
        ? 'approved'
        : String(memberDoc?.approvalStatus || 'pending');

      if (approvalStatus !== 'approved' && role !== 'admin') {
        res.status(403).json({ error: 'رفع الإكسسوارات متاح للأعضاء المعتمدين فقط.' });
        return;
      }

      const rawBase64 = parsed.data.dataBase64.replace(/^data:image\/(png|webp);base64,/i, '');
      const buffer = Buffer.from(rawBase64, 'base64');
      if (buffer.byteLength > STICKER_MAX_BYTES) {
        res.status(413).json({
          error: `حجم الإكسسوار يتجاوز الحد المسموح (${Math.round(STICKER_MAX_BYTES / 1024)} KB).`,
        });
        return;
      }

      const inspection = validateStickerBuffer(new Uint8Array(buffer));
      if (!inspection.valid || !inspection.mimeType || !inspection.extension) {
        res.status(400).json({ error: inspection.error || 'ملف الإكسسوار غير صالح (PNG/WebP فقط).' });
        return;
      }

      const digest = sha256Hex(buffer);
      const existingByHash = accessoryHashCache.get(digest);
      if (existingByHash) {
        res.status(200).json(existingByHash);
        return;
      }

      const storageName = `${crypto.randomUUID()}.${inspection.extension}`;
      const resolvedBase = path.resolve(ACCESSORY_UPLOAD_DIR);
      const destPath = path.resolve(resolvedBase, storageName);
      if (!destPath.startsWith(resolvedBase + path.sep)) {
        res.status(400).json({ error: 'مسار الحفظ غير صالح.' });
        return;
      }

      await fs.promises.mkdir(ACCESSORY_UPLOAD_DIR, { recursive: true });
      await fs.promises.writeFile(destPath, buffer);

      const responsePayload: StoredStickerMeta = {
        url: `/api/accessories/file/${storageName}`,
        mimeType: inspection.mimeType,
        width: inspection.width || 0,
        height: inspection.height || 0,
        sizeBytes: inspection.sizeBytes || buffer.byteLength,
      };
      accessoryHashCache.set(digest, responsePayload);

      res.status(201).json(responsePayload);
    } catch (err) {
      console.error('Accessory upload error:', err);
      res.status(500).json({ error: 'تعذّر حفظ الإكسسوار على الخادم.' });
    }
  }
);

const ADMIN_ONLY_EMAIL_EVENTS = new Set([
  'leave_status',
  'points_updated',
  'warning_issued',
  'join_status',
  'account_moderation',
  'announcement_created',
]);

// Authenticated transactional member notification email route powered by Resend
app.post(
  '/api/send-email',
  express.json({ limit: '64kb' }),
  async (req, res) => {
    const ipCheck = emailIpLimiter.check(getClientIp(req));
    if (!ipCheck.allowed) {
      res.setHeader('Retry-After', String(ipCheck.retryAfterSec));
      res.status(429).json({
        ok: false,
        error: 'تم تجاوز الحد المؤقت لإرسال الإشعارات البريدية.',
      });
      return;
    }

    const token = extractBearerToken(req);
    if (!token) {
      res.status(401).json({
        ok: false,
        error: 'يلزم تسجيل الدخول لإرسال إشعار بريدي.',
      });
      return;
    }

    const authUser = await verifyFirebaseIdToken(token);
    if (!authUser) {
      res.status(401).json({
        ok: false,
        error: 'جلسة الدخول غير صالحة أو منتهية.',
      });
      return;
    }

    const userCheck = emailUserLimiter.check(authUser.uid);
    if (!userCheck.allowed) {
      res.setHeader('Retry-After', String(userCheck.retryAfterSec));
      res.status(429).json({
        ok: false,
        error: 'وصلت للحد الأقصى المؤقت لإرسال الإشعارات. انتظر دقيقة.',
      });
      return;
    }

    const parsed = transactionalEmailBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        ok: false,
        error: parsed.error.issues[0]?.message || 'بيانات البريد الإلكتروني غير صالحة.',
      });
      return;
    }

    const isBootstrapAdmin =
      authUser.emailVerified && BOOTSTRAP_ADMIN_EMAILS.has(authUser.email);
    const [adminMarker, callerMember] = await Promise.all([
      isBootstrapAdmin ? Promise.resolve(null) : fetchFirestoreDoc(`admins/${authUser.uid}`, token),
      getCachedMemberDoc(authUser.uid, token),
    ]);

    const isAdmin =
      isBootstrapAdmin || Boolean(adminMarker) || String(callerMember?.role || '') === 'admin';
    const memberStatus = String(callerMember?.status || '').toLowerCase();
    const isApprovedMember =
      String(callerMember?.approvalStatus || '') === 'approved' &&
      memberStatus !== 'banned' &&
      memberStatus !== 'suspended';

    if (ADMIN_ONLY_EMAIL_EVENTS.has(parsed.data.eventType)) {
      if (!isAdmin) {
        res.status(403).json({
          ok: false,
          error: 'هذا النوع من الإشعارات البريدية مخصص للأدمن فقط.',
        });
        return;
      }
    } else if (!isAdmin && !isApprovedMember) {
      res.status(403).json({
        ok: false,
        error: 'حسابك غير مصرّح له بإرسال هذا الإشعار البريدي.',
      });
      return;
    }

    try {
      const result = await sendTransactionalEmailViaResend(parsed.data);
      if (!result.ok) {
        res.status(502).json({
          ok: false,
          skipped: result.skipped,
          error: result.error || 'تعذّر إرسال البريد الإلكتروني.',
        });
        return;
      }
      res.status(200).json({
        ok: true,
        id: result.id,
        skipped: result.skipped,
        skippedReason: result.skippedReason,
      });
    } catch (err) {
      console.error('[SAGB /api/send-email] Unexpected error:', err);
      res.status(500).json({
        ok: false,
        error: 'حدث خطأ داخلي أثناء إرسال البريد الإلكتروني.',
      });
    }
  }
);

// Privacy-safe BCC broadcast route for multi-recipient important events.
// Resolves member email addresses strictly server-side; never returns emails to clients.
app.post(
  '/api/send-email-broadcast',
  express.json({ limit: '64kb' }),
  async (req, res) => {
    const ipCheck = emailIpLimiter.check(getClientIp(req));
    if (!ipCheck.allowed) {
      res.setHeader('Retry-After', String(ipCheck.retryAfterSec));
      res.status(429).json({
        ok: false,
        error: 'تم تجاوز الحد المؤقت لإرسال الإشعارات الجماعية.',
      });
      return;
    }

    const token = extractBearerToken(req);
    if (!token) {
      res.status(401).json({
        ok: false,
        error: 'يلزم تسجيل الدخول لإرسال إشعار جماعي.',
      });
      return;
    }

    const authUser = await verifyFirebaseIdToken(token);
    if (!authUser) {
      res.status(401).json({
        ok: false,
        error: 'جلسة الدخول غير صالحة أو منتهية.',
      });
      return;
    }

    const userCheck = emailUserLimiter.check(`bc:${authUser.uid}`);
    if (!userCheck.allowed) {
      res.setHeader('Retry-After', String(userCheck.retryAfterSec));
      res.status(429).json({
        ok: false,
        error: 'وصلت للحد الأقصى المؤقت للإرسال الجماعي. انتظر دقيقة.',
      });
      return;
    }

    const parsed = transactionalBroadcastBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        ok: false,
        error: parsed.error.issues[0]?.message || 'بيانات الإشعار الجماعي غير صالحة.',
      });
      return;
    }

    const isBootstrapAdmin =
      authUser.emailVerified && BOOTSTRAP_ADMIN_EMAILS.has(authUser.email);
    const [adminMarker, callerMember] = await Promise.all([
      isBootstrapAdmin ? Promise.resolve(null) : fetchFirestoreDoc(`admins/${authUser.uid}`, token),
      getCachedMemberDoc(authUser.uid, token),
    ]);

    const isAdmin =
      isBootstrapAdmin || Boolean(adminMarker) || String(callerMember?.role || '') === 'admin';
    const memberStatus = String(callerMember?.status || '').toLowerCase();
    const isApprovedMember =
      String(callerMember?.approvalStatus || '') === 'approved' &&
      memberStatus !== 'banned' &&
      memberStatus !== 'suspended';

    const { eventType, scope, recipientUids, excludeSender, details } = parsed.data;
    const isMemberAllowedBroadcast =
      (eventType === 'leave_submitted' && scope === 'admins') ||
      (eventType === 'report_submitted' && scope === 'executives') ||
      (eventType === 'chat_mention' && scope === 'specific_uids');

    const callerDepts = Array.isArray(callerMember?.departmentIds)
      ? (callerMember.departmentIds as string[])
      : [];
    const canBroadcastEvent =
      eventType === 'event_created' &&
      (isAdmin || (isApprovedMember && callerDepts.includes('management')));

    if (!isAdmin) {
      if (!(isApprovedMember && (isMemberAllowedBroadcast || canBroadcastEvent))) {
        res.status(403).json({
          ok: false,
          error: 'غير مصرّح لك بإرسال هذا الإشعار الجماعي.',
        });
        return;
      }
    }

    try {
      let eligibleUids: string[] = [];

      if (scope === 'specific_uids') {
        eligibleUids = Array.from(
          new Set(recipientUids.filter((uid) => !excludeSender || uid !== authUser.uid))
        ).slice(0, 100);
      } else {
        const allMembers = await listFirestoreCollection('members', token, 300);
        eligibleUids = allMembers
          .filter(({ id, data }) => {
            if (excludeSender && id === authUser.uid) return false;
            const approvalStatus = String(data.approvalStatus || 'pending');
            const status = String(data.status || '').toLowerCase();
            const role = String(data.role || 'member');
            if (status === 'banned' || status === 'suspended') return false;
            const isApproved = role === 'admin' || approvalStatus === 'approved';
            if (!isApproved) return false;
            if (data.emailNotifications === false) return false;

            if (scope === 'all') return true;
            if (scope === 'admins') return role === 'admin';
            if (scope === 'executives') return role === 'admin' || role === 'executive';
            if (role === 'admin' || role === 'executive') return true;
            const depts = Array.isArray(data.departmentIds) ? (data.departmentIds as string[]) : [];
            const assigned = Array.isArray(data.assignedDepartments)
              ? (data.assignedDepartments as string[])
              : [];
            const heads = Array.isArray(data.headDepartmentIds)
              ? (data.headDepartmentIds as string[])
              : [];
            const isDeptMgr =
              role === 'head' || role === 'department_head' || role === 'deputy_head';
            if (scope === 'management' && isDeptMgr) return true;
            return depts.includes(scope) || assigned.includes(scope) || heads.includes(scope);
          })
          .map(({ id }) => id);
      }

      const recipientEmails: string[] = [];
      for (let i = 0; i < eligibleUids.length; i += 10) {
        const chunk = eligibleUids.slice(i, i + 10);
        const resolved = await Promise.all(
          chunk.map(async (uid) => {
            const info = await fetchFirestoreDoc(`users/${uid}/private/info`, token);
            if (info && info.emailNotifications === false) {
              serverMemberEmailDirectory.delete(uid);
              return '';
            }
            const emailFromPrivate = typeof info?.email === 'string' ? info.email.trim().toLowerCase() : '';
            if (emailFromPrivate) {
              serverMemberEmailDirectory.set(uid, emailFromPrivate);
              return emailFromPrivate;
            }
            const joinReq = await fetchFirestoreDoc(`join_requests/${uid}`, token);
            const emailFromJoin = typeof joinReq?.email === 'string' ? joinReq.email.trim().toLowerCase() : '';
            if (emailFromJoin) {
              serverMemberEmailDirectory.set(uid, emailFromJoin);
              return emailFromJoin;
            }
            return '';
          })
        );
        for (const email of resolved) {
          if (email) recipientEmails.push(email);
        }
      }

      const result = await sendTransactionalBroadcastViaResend(recipientEmails, eventType, details);
      res.status(result.ok ? 200 : 502).json(result);
    } catch (err) {
      console.error('[SAGB /api/send-email-broadcast] Unexpected error:', err);
      res.status(500).json({
        ok: false,
        sent: 0,
        failed: 0,
        recipientCount: 0,
        skipped: false,
        error: 'حدث خطأ داخلي أثناء إرسال الإشعارات الجماعية.',
      });
    }
  }
);

// Dedicated General Channel (#عام) bulk email notification route.
// Enforces 3 broadcasts / 10 min per user, verifies posting permission, resolves emails strictly
// on the server, excludes inactive/banned/suspended/opt-out/duplicates, and dispatches BCC batches of 50.
app.post(
  '/api/announcements/notify',
  express.json({ limit: '64kb' }),
  async (req, res) => {
    const ipCheck = announcementIpLimiter.check(getClientIp(req));
    if (!ipCheck.allowed) {
      res.setHeader('Retry-After', String(ipCheck.retryAfterSec));
      res.status(429).json({
        ok: false,
        sent: 0,
        failed: 0,
        recipientCount: 0,
        skipped: false,
        error: 'تم تجاوز الحد المؤقت للإشعارات الجماعية. يرجى المحاولة لاحقاً.',
      });
      return;
    }

    const token = extractBearerToken(req);
    if (!token) {
      res.status(401).json({
        ok: false,
        sent: 0,
        failed: 0,
        recipientCount: 0,
        skipped: false,
        error: 'يلزم تسجيل الدخول لإرسال إشعار بريدي جماعي.',
      });
      return;
    }

    const authUser = await verifyFirebaseIdToken(token);
    if (!authUser) {
      res.status(401).json({
        ok: false,
        sent: 0,
        failed: 0,
        recipientCount: 0,
        skipped: false,
        error: 'جلسة الدخول غير صالحة أو منتهية.',
      });
      return;
    }

    const userCheck = announcementUserLimiter.check(authUser.uid);
    if (!userCheck.allowed) {
      res.setHeader('Retry-After', String(userCheck.retryAfterSec));
      res.status(429).json({
        ok: false,
        sent: 0,
        failed: 0,
        recipientCount: 0,
        skipped: false,
        error: 'تم تجاوز حد الإشعارات الجماعية المؤقت (3 إشعارات كل 10 دقائق).',
      });
      return;
    }

    const parsed = generalAnnouncementBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        ok: false,
        sent: 0,
        failed: 0,
        recipientCount: 0,
        skipped: false,
        error: parsed.error.issues[0]?.message || 'بيانات الإعلان غير صالحة.',
      });
      return;
    }

    const isBootstrapAdmin =
      authUser.emailVerified && BOOTSTRAP_ADMIN_EMAILS.has(authUser.email);
    const [adminMarker, callerMember, generalChannel, callerMute] = await Promise.all([
      isBootstrapAdmin ? Promise.resolve(null) : fetchFirestoreDoc(`admins/${authUser.uid}`, token),
      getCachedMemberDoc(authUser.uid, token),
      fetchFirestoreDoc('chat_channels/general', token),
      fetchFirestoreDoc(`chat_channels/general/mutes/${authUser.uid}`, token),
    ]);

    const roleRaw = String(callerMember?.role || 'member');
    const isAdmin =
      isBootstrapAdmin || Boolean(adminMarker) || roleRaw === 'admin';
    const memberApproval = String(callerMember?.approvalStatus || '');
    const memberStatus = String(callerMember?.status || '').toLowerCase();
    const isApprovedMember =
      (isAdmin || memberApproval === 'approved') &&
      memberStatus !== 'banned' &&
      memberStatus !== 'suspended' &&
      memberApproval !== 'banned' &&
      memberApproval !== 'suspended' &&
      memberApproval !== 'rejected';

    if (!isApprovedMember) {
      res.status(403).json({
        ok: false,
        sent: 0,
        failed: 0,
        recipientCount: 0,
        skipped: false,
        error: 'حسابك غير مصرّح له بإرسال إشعارات في قناة العام.',
      });
      return;
    }

    if (!isAdmin) {
      const isLocked = Boolean(generalChannel?.locked);
      const sendPerm = String(generalChannel?.sendPermission || 'everyone');
      if (isLocked || sendPerm === 'admins_only') {
        res.status(403).json({
          ok: false,
          sent: 0,
          failed: 0,
          recipientCount: 0,
          skipped: false,
          error: 'قناة العام مقيدة حالياً للإدارة فقط.',
        });
        return;
      }

      if (callerMute) {
        const mutedUntilRaw = callerMute.mutedUntil;
        if (!mutedUntilRaw) {
          res.status(403).json({
            ok: false,
            sent: 0,
            failed: 0,
            recipientCount: 0,
            skipped: false,
            error: 'حسابك مكتوم حالياً في قناة العام.',
          });
          return;
        }
        const mutedUntilMs = Date.parse(String(mutedUntilRaw));
        if (Number.isFinite(mutedUntilMs) && mutedUntilMs > Date.now()) {
          res.status(403).json({
            ok: false,
            sent: 0,
            failed: 0,
            recipientCount: 0,
            skipped: false,
            error: 'حسابك مكتوم مؤقتاً في قناة العام.',
          });
          return;
        }
      }
    }

    try {
      const allMembers = await listFirestoreCollection('members', token, 300);
      const eligibleMembers = allMembers.filter(({ id, data }) => {
        if (id === authUser.uid) return false;
        const approvalStatus = String(data.approvalStatus || 'pending');
        const status = String(data.status || '').toLowerCase();
        const role = String(data.role || 'member');
        if (status === 'banned' || status === 'suspended') return false;
        if (approvalStatus === 'banned' || approvalStatus === 'suspended' || approvalStatus === 'rejected') {
          return false;
        }
        const isEligible = role === 'admin' || approvalStatus === 'approved';
        if (!isEligible) return false;
        if (data.emailNotifications === false) return false;
        return true;
      });

      const recipientEmails: string[] = [];
      if (isAdmin) {
        for (let i = 0; i < eligibleMembers.length; i += 10) {
          const chunk = eligibleMembers.slice(i, i + 10);
          const resolved = await Promise.all(
            chunk.map(async ({ id, data }) => {
              const info = await fetchFirestoreDoc(`users/${id}/private/info`, token);
              if (info && info.emailNotifications === false) {
                serverMemberEmailDirectory.delete(id);
                return '';
              }
              const emailFromPrivate =
                typeof info?.email === 'string' ? info.email.trim().toLowerCase() : '';
              if (emailFromPrivate) {
                serverMemberEmailDirectory.set(id, emailFromPrivate);
                return emailFromPrivate;
              }
              const joinReq = await fetchFirestoreDoc(`join_requests/${id}`, token);
              const emailFromJoin =
                typeof joinReq?.email === 'string' ? joinReq.email.trim().toLowerCase() : '';
              if (emailFromJoin) {
                serverMemberEmailDirectory.set(id, emailFromJoin);
                return emailFromJoin;
              }
              const inlineEmail =
                typeof data.email === 'string' ? data.email.trim().toLowerCase() : '';
              if (inlineEmail) {
                serverMemberEmailDirectory.set(id, inlineEmail);
                return inlineEmail;
              }
              return '';
            })
          );
          for (const email of resolved) {
            if (email) recipientEmails.push(email);
          }
        }
      } else {
        for (const { id, data } of eligibleMembers) {
          const inlineEmail =
            typeof data.email === 'string' ? data.email.trim().toLowerCase() : '';
          const cachedEmail = serverMemberEmailDirectory.get(id) || '';
          const resolved = inlineEmail || cachedEmail;
          if (resolved) recipientEmails.push(resolved);
        }

        if (recipientEmails.length === 0 && eligibleMembers.length > 0) {
          console.warn('[SAGB /api/announcements/notify] Non-admin caller but server email directory is empty.', {
            callerUid: authUser.uid,
            eligibleCount: eligibleMembers.length,
          });
          res.status(200).json({
            ok: true,
            sent: 0,
            failed: 0,
            recipientCount: 0,
            skipped: true,
            skippedReason: 'RECIPIENT_DIRECTORY_UNAVAILABLE',
          });
          return;
        }
      }

      const senderName = String(
        callerMember?.displayName || authUser.email.split('@')[0] || 'عضو ساجب'
      ).slice(0, 80);
      const senderRole = formatRoleLabelArabic(isAdmin ? 'admin' : roleRaw);
      const originHeader = typeof req.headers.origin === 'string' ? req.headers.origin : '';
      const appUrl = sanitizeSafeAppUrl((process.env.APP_URL || '').trim() || originHeader);

      const result = await sendTransactionalBroadcastViaResend(
        recipientEmails,
        'general_announcement',
        {
          adminName: senderName,
          senderRole,
          notes: parsed.data.messageText,
          appUrl,
          messageId: parsed.data.messageId,
          date: new Date().toISOString(),
        }
      );

      console.info('[SAGB /api/announcements/notify] Dispatch summary:', {
        messageId: parsed.data.messageId,
        callerUid: authUser.uid,
        role: isAdmin ? 'admin' : roleRaw,
        recipientCount: result.recipientCount,
        sent: result.sent,
        failed: result.failed,
        skipped: result.skipped,
        skippedReason: result.skippedReason,
      });

      res.status(result.ok || result.sent > 0 ? 200 : 502).json(result);
    } catch (err) {
      console.error('[SAGB /api/announcements/notify] Unexpected error:', err);
      res.status(500).json({
        ok: false,
        sent: 0,
        failed: 0,
        recipientCount: 0,
        skipped: false,
        error: 'حدث خطأ داخلي أثناء إرسال إشعار قناة العام.',
      });
    }
  }
);

const createMeetingBodySchema = z.object({
  title: z.string().trim().min(3, 'عنوان الاجتماع يجب أن يكون 3 أحرف على الأقل.').max(140),
  scheduledAt: z
    .string()
    .trim()
    .refine((v) => !Number.isNaN(new Date(v).getTime()), 'تاريخ ووقت الاجتماع غير صالحين.'),
  durationMinutes: z.coerce.number().int().min(10).max(480).default(45),
  targetScope: z.enum(['all', 'management', 'planning', 'ideas']).default('all'),
  discordUrl: z.string().trim().max(500).optional().default(''),
  notes: z.string().trim().max(1000).optional().default(''),
});

// Admin-only Discord meeting creation + private-channel post + scoped RTL email dispatch (BCC privacy)
app.post(
  '/api/discord/meetings',
  express.json({ limit: '64kb' }),
  async (req, res) => {
    const ipCheck = meetingIpLimiter.check(getClientIp(req));
    if (!ipCheck.allowed) {
      res.setHeader('Retry-After', String(ipCheck.retryAfterSec));
      res.status(429).json({ error: 'تم تجاوز الحد المسموح لإنشاء الاجتماعات مؤقتاً.' });
      return;
    }

    const token = extractBearerToken(req);
    if (!token) {
      res.status(401).json({ error: 'يلزم تسجيل الدخول لإنشاء اجتماع.' });
      return;
    }

    const authUser = await verifyFirebaseIdToken(token);
    if (!authUser) {
      res.status(401).json({ error: 'جلسة الدخول غير صالحة أو منتهية.' });
      return;
    }

    const userCheck = meetingUserLimiter.check(authUser.uid);
    if (!userCheck.allowed) {
      res.setHeader('Retry-After', String(userCheck.retryAfterSec));
      res.status(429).json({ error: 'وصلت للحد الأقصى المؤقت لإرسال دعوات الاجتماعات. انتظر دقيقة.' });
      return;
    }

    const isBootstrapAdmin =
      authUser.emailVerified && BOOTSTRAP_ADMIN_EMAILS.has(authUser.email);
    const [adminMarker, callerMember] = await Promise.all([
      isBootstrapAdmin ? Promise.resolve(null) : fetchFirestoreDoc(`admins/${authUser.uid}`, token),
      getCachedMemberDoc(authUser.uid, token),
    ]);
    const isAdmin =
      isBootstrapAdmin || Boolean(adminMarker) || String(callerMember?.role || '') === 'admin';
    if (!isAdmin) {
      res.status(403).json({ error: 'إنشاء اجتماعات Discord وإرسال الدعوات متاح للأدمن فقط.' });
      return;
    }

    const parsed = createMeetingBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'بيانات الاجتماع غير صالحة.' });
      return;
    }

    const { title, scheduledAt, durationMinutes, targetScope, notes } = parsed.data;
    const rawDiscordUrl =
      parsed.data.discordUrl.trim() || (process.env.DISCORD_DEFAULT_MEETING_URL || '').trim();
    if (!rawDiscordUrl || !isValidDiscordMeetingUrl(rawDiscordUrl)) {
      res.status(400).json({
        error: 'أدخل رابط Discord صالحاً يبدأ بـ https://discord.gg/ أو https://discord.com/.',
      });
      return;
    }

    const rawIdemKey = req.headers['idempotency-key'];
    const clientIdemKey =
      typeof rawIdemKey === 'string' && rawIdemKey.trim().length > 0 && rawIdemKey.length <= 128
        ? rawIdemKey.trim()
        : '';
    const dedupeKey = sha256Hex(
      clientIdemKey
        ? `${authUser.uid}:idem:${clientIdemKey}`
        : `${authUser.uid}:${title}:${scheduledAt}:${targetScope}:${rawDiscordUrl}`
    );

    const cachedResponse = meetingIdempotencyCache.get(dedupeKey);
    if (cachedResponse) {
      res.status(200).json(cachedResponse);
      return;
    }
    if (inFlightMeetings.has(dedupeKey)) {
      res.status(409).json({ error: 'جارٍ إنشاء الاجتماع وإرسال الدعوات بالفعل. انتظر لحظة.' });
      return;
    }

    inFlightMeetings.add(dedupeKey);
    try {
      const organizerName = String(callerMember?.displayName || authUser.email.split('@')[0] || 'الإدارة').slice(0, 80);
      const meetingId = `mtg_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`;
      const normalizedIso = new Date(scheduledAt).toISOString();

      const meeting = {
        id: meetingId,
        title,
        scheduledAt: normalizedIso,
        durationMinutes,
        targetScope: targetScope as MeetingTargetScope,
        discordUrl: rawDiscordUrl,
        notes,
        organizerId: authUser.uid,
        organizerName,
        createdAt: new Date().toISOString(),
      };

      // 1. Post announcement to private Discord channel if webhook URL is configured server-side
      let discordPosted = false;
      const webhookUrl = (process.env.DISCORD_WEBHOOK_URL || '').trim();
      if (webhookUrl && isValidDiscordWebhookUrl(webhookUrl)) {
        try {
          const discordRes = await fetch(webhookUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              embeds: [
                {
                  title: `دعوة اجتماع | ${title}`,
                  color: 0x5a0a0e,
                  fields: [
                    { name: 'التاريخ والوقت (مسقط)', value: formatMuscatDateTime(normalizedIso), inline: false },
                    { name: 'المدة', value: formatDurationArabic(durationMinutes), inline: true },
                    { name: 'النطاق', value: scopeLabelArabic(targetScope), inline: true },
                    { name: 'المُنظِّم', value: organizerName, inline: true },
                    { name: 'رابط الانضمام', value: rawDiscordUrl, inline: false },
                  ],
                  description: notes || undefined,
                  footer: { text: 'وكالة ساجب (SAGB) — إشعار تلقائي للأعضاء المعتمدين' },
                },
              ],
            }),
          });
          discordPosted = discordRes.ok;
          if (!discordRes.ok) {
            console.error('[SAGB Discord] Webhook returned HTTP', discordRes.status);
          }
        } catch (discordErr) {
          console.error('[SAGB Discord] Webhook request failed:', discordErr);
        }
      } else {
        console.info('[SAGB Discord] DISCORD_WEBHOOK_URL missing or invalid; skipping webhook post.');
      }

      // 2. Persist meeting record to Firestore announcements collection under the Admin caller's token
      let saved = false;
      try {
        const bodyLines = [
          `اجتماع Discord مباشر — ${formatMuscatDateTime(normalizedIso)} (بتوقيت مسقط)`,
          `المدة: ${formatDurationArabic(durationMinutes)} | النطاق: ${scopeLabelArabic(targetScope)}`,
          notes ? `ملاحظات: ${notes}` : '',
          `رابط الانضمام: ${rawDiscordUrl}`,
        ].filter(Boolean);
        saved = await saveMeetingAnnouncement(
          {
            id: meetingId,
            title: title.length >= 3 ? title : `اجتماع: ${title}`,
            body: bodyLines.join('\n'),
            authorId: authUser.uid,
            authorName: organizerName.length >= 2 ? organizerName : 'الإدارة',
          },
          token
        );
      } catch (saveErr) {
        console.error('[SAGB Meetings] Firestore save failed:', saveErr);
      }

      // 3. Resolve scoped approved member emails strictly on the server (never returned to client)
      let emailStats: EmailDispatchStats = {
        sent: 0,
        failed: 0,
        skipped: true,
        recipientCount: 0,
        skippedReason: 'no_eligible_recipients',
      };
      try {
        const allMembers = await listFirestoreCollection('members', token, 300);
        const eligibleUids = allMembers
          .filter(({ data }) => {
            const approvalStatus = String(data.approvalStatus || 'pending');
            const role = String(data.role || 'member');
            const isApproved = role === 'admin' || approvalStatus === 'approved';
            if (!isApproved) return false;
            if (data.emailNotifications === false) return false;
            if (targetScope === 'all') return true;
            if (role === 'admin') return true;
            const depts = Array.isArray(data.departmentIds) ? (data.departmentIds as string[]) : [];
            const assigned = Array.isArray(data.assignedDepartments) ? (data.assignedDepartments as string[]) : [];
            const heads = Array.isArray(data.headDepartmentIds) ? (data.headDepartmentIds as string[]) : [];
            const isDeptMgr = role === 'head' || role === 'department_head' || role === 'deputy_head';
            if (targetScope === 'management' && isDeptMgr) return true;
            return depts.includes(targetScope) || assigned.includes(targetScope) || heads.includes(targetScope);
          })
          .map(({ id }) => id);

        const recipientEmails: string[] = [];
        // Fetch private info docs in bounded chunks of 10 to avoid overwhelming Firestore or sockets
        for (let i = 0; i < eligibleUids.length; i += 10) {
          const chunk = eligibleUids.slice(i, i + 10);
          const resolved = await Promise.all(
            chunk.map(async (uid) => {
              const info = await fetchFirestoreDoc(`users/${uid}/private/info`, token);
              if (info && info.emailNotifications === false) return '';
              const emailFromPrivate = typeof info?.email === 'string' ? info.email : '';
              if (emailFromPrivate) return emailFromPrivate;
              const joinReq = await fetchFirestoreDoc(`join_requests/${uid}`, token);
              return typeof joinReq?.email === 'string' ? joinReq.email : '';
            })
          );
          for (const email of resolved) {
            if (email) recipientEmails.push(email);
          }
        }

        emailStats = await sendMeetingInvitesViaResend(recipientEmails, {
          title,
          scheduledAt: normalizedIso,
          durationMinutes,
          targetScope,
          organizerName,
          discordUrl: rawDiscordUrl,
          notes,
        });
      } catch (emailErr) {
        console.error('[SAGB Email] Failed while dispatching meeting invites:', emailErr);
        emailStats = {
          sent: 0,
          failed: 0,
          skipped: false,
          recipientCount: 0,
          skippedReason: 'email_dispatch_error',
        };
      }

      const responsePayload = {
        meeting,
        emailStats,
        discordPosted,
        saved,
      };
      meetingIdempotencyCache.set(dedupeKey, responsePayload);
      res.status(200).json(responsePayload);
    } finally {
      inFlightMeetings.delete(dedupeKey);
    }
  }
);

const VITE_CLIENT_STUB = `const styles = new Map();

export function updateStyle(id, content) {
  if (typeof document === 'undefined') return;
  let style = styles.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    document.head.appendChild(style);
    styles.set(id, style);
  }
  style.textContent = content;
}

export function removeStyle(id) {
  const style = styles.get(id);
  if (style) {
    style.remove();
    styles.delete(id);
  }
}

export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    invalidate() {},
    decline() {},
    on() {},
    off() {},
    send() {},
  };
}

export function injectQuery(url) {
  return url;
}

export class ErrorOverlay {
  constructor() {}
}
`;

async function startServer() {
  // Always return JSON 404 for unknown /api/* routes instead of SPA index.html
  app.all('/api/*', (_req, res) => {
    res.status(404).json({ error: 'المسار المطلوب غير موجود على الخادم.' });
  });

  if (!IS_PROD) {
    process.env.DISABLE_HMR = 'true';
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
        watch: null,
      },
      appType: 'spa',
    });
    // Intercept /@vite/client so browsers never attempt a dead ws://localhost:24678 HMR connection
    app.get('/@vite/client', (_req, res) => {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.send(VITE_CLIENT_STUB);
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SAGB server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
