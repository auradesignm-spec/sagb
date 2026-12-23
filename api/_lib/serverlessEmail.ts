import crypto from 'node:crypto';
import fs from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  extractEmailFromRecord,
  maskUidForLogs,
  resolveEligibleAnnouncementRecipients,
} from '../../src/lib/announcementEligibility.ts';
import {
  formatRoleLabelArabic,
  generalAnnouncementBodySchema,
  sanitizeSafeAppUrl,
  sendTransactionalBroadcastViaResend,
  sendTransactionalEmailViaResend,
  transactionalBroadcastBodySchema,
  transactionalEmailBodySchema,
  type TelegramNotifyEventType,
} from '../../src/lib/transactionalEmailTemplates.ts';

interface FirebasePublicConfig {
  projectId: string;
  apiKey: string;
  firestoreDatabaseId: string;
}

type NodeRequest = IncomingMessage & {
  body?: unknown;
  ip?: string;
};

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const BOOTSTRAP_ADMIN_EMAILS = new Set([
  'auradesignm@gmail.com',
  'mysteriousblackbearblake@gmail.com',
  'ceosagb@gmail.com',
]);

const ADMIN_ONLY_EMAIL_EVENTS = new Set([
  'leave_status',
  'points_updated',
  'warning_issued',
  'join_status',
  'account_moderation',
  'announcement_created',
]);

const ALLOWED_EXACT_ORIGINS = new Set([
  'https://sagb-ten.vercel.app',
  'http://localhost:3000',
  'http://127.0.0.1:3000',
]);

let cachedFirebaseConfig: FirebasePublicConfig | null = null;

function loadFirebaseConfig(): FirebasePublicConfig {
  if (cachedFirebaseConfig) return cachedFirebaseConfig;

  const envProjectId = (
    process.env.FIREBASE_PROJECT_ID ||
    process.env.VITE_FIREBASE_PROJECT_ID ||
    ''
  ).trim();
  const envApiKey = (
    process.env.FIREBASE_API_KEY ||
    process.env.VITE_FIREBASE_API_KEY ||
    ''
  ).trim();
  const envDatabaseId = (
    process.env.FIREBASE_DATABASE_ID ||
    process.env.VITE_FIREBASE_DATABASE_ID ||
    ''
  ).trim();

  if (envProjectId && envApiKey && envDatabaseId) {
    cachedFirebaseConfig = {
      projectId: envProjectId,
      apiKey: envApiKey,
      firestoreDatabaseId: envDatabaseId,
    };
    return cachedFirebaseConfig;
  }

  const candidatePaths = [
    path.join(process.cwd(), 'firebase-applet-config.json'),
    path.resolve(__dirname, '..', '..', 'firebase-applet-config.json'),
  ];

  for (const filePath of candidatePaths) {
    try {
      if (fs.existsSync(filePath)) {
        const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as Partial<FirebasePublicConfig>;
        if (parsed.projectId && parsed.apiKey && parsed.firestoreDatabaseId) {
          cachedFirebaseConfig = {
            projectId: envProjectId || parsed.projectId,
            apiKey: envApiKey || parsed.apiKey,
            firestoreDatabaseId: envDatabaseId || parsed.firestoreDatabaseId,
          };
          return cachedFirebaseConfig;
        }
      }
    } catch (err) {
      console.warn('[SAGB Email API] Could not read firebase config candidate:', filePath, err);
    }
  }

  throw new Error(
    'Firebase configuration missing. Ensure firebase-applet-config.json is bundled or set FIREBASE_PROJECT_ID, FIREBASE_API_KEY, and FIREBASE_DATABASE_ID.'
  );
}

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
    this.buckets.delete(key);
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

interface VerifiedAuthUser {
  uid: string;
  email: string;
  emailVerified: boolean;
}

const emailIpLimiter = new SlidingWindowRateLimiter(20, 60_000, 1000);
const emailUserLimiter = new SlidingWindowRateLimiter(15, 60_000, 1000);
const announcementIpLimiter = new SlidingWindowRateLimiter(12, 10 * 60_000, 1000);
const announcementUserLimiter = new SlidingWindowRateLimiter(3, 10 * 60_000, 1000);
const eventAlertIpLimiter = new SlidingWindowRateLimiter(60, 10 * 60_000, 1000);
const eventAlertUserLimiter = new SlidingWindowRateLimiter(30, 10 * 60_000, 1000);

const authTokenCache = new BoundedTtlCache<VerifiedAuthUser>(30_000, 200);
const memberDocCache = new BoundedTtlCache<Record<string, unknown> | null>(15_000, 200);

// In-memory-only server directory (never returned to clients or persisted to disk).
const serverMemberEmailDirectory = new Map<string, string>();

function sha256Hex(input: string | Buffer): string {
  return crypto.createHash('sha256').update(input).digest('hex');
}

function getHeaderString(req: IncomingMessage, name: string): string {
  const value = req.headers[name.toLowerCase()];
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) return value[0] || '';
  return '';
}

function getClientIp(req: NodeRequest): string {
  const fwd = getHeaderString(req, 'x-forwarded-for');
  if (fwd.trim()) return fwd.split(',')[0].trim();
  const realIp = getHeaderString(req, 'x-real-ip');
  if (realIp.trim()) return realIp.trim();
  return req.ip || req.socket?.remoteAddress || 'unknown';
}

function extractBearerToken(req: IncomingMessage): string {
  const authHeader = getHeaderString(req, 'authorization');
  return authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
}

function resolveAllowedOrigin(origin: string): string {
  const trimmed = origin.trim();
  if (!trimmed) return '';
  if (ALLOWED_EXACT_ORIGINS.has(trimmed)) return trimmed;

  const configuredAppUrl = (process.env.APP_URL || '').trim();
  if (configuredAppUrl) {
    try {
      if (new URL(configuredAppUrl).origin === trimmed) return trimmed;
    } catch {
      // Ignore malformed APP_URL
    }
  }

  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase();
    if (
      parsed.protocol === 'https:' &&
      (host === 'sagb-ten.vercel.app' || host.endsWith('.vercel.app') || host.endsWith('.run.app'))
    ) {
      return parsed.origin;
    }
    if (parsed.protocol === 'http:' && (host === 'localhost' || host === '127.0.0.1')) {
      return parsed.origin;
    }
  } catch {
    return '';
  }

  return '';
}

export function applyApiCorsHeaders(req: IncomingMessage, res: ServerResponse): void {
  const origin = getHeaderString(req, 'origin');
  const allowedOrigin = resolveAllowedOrigin(origin);
  if (allowedOrigin) {
    res.setHeader('Access-Control-Allow-Origin', allowedOrigin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Access-Control-Max-Age', '86400');
  res.setHeader('Cache-Control', 'no-store');
}

export function sendJsonResponse(res: ServerResponse, statusCode: number, payload: unknown): void {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

export function handleOptionsOrMethodGuard(
  req: IncomingMessage,
  res: ServerResponse,
  allowedMethods: string[] = ['POST']
): boolean {
  applyApiCorsHeaders(req, res);
  res.setHeader('Access-Control-Allow-Methods', [...allowedMethods, 'OPTIONS'].join(', '));
  const method = (req.method || '').toUpperCase();

  if (method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return true;
  }

  if (!allowedMethods.includes(method)) {
    res.setHeader('Allow', [...allowedMethods, 'OPTIONS'].join(', '));
    sendJsonResponse(res, 405, {
      ok: false,
      error: `الطريقة ${method || 'UNKNOWN'} غير مدعومة لهذا المسار.`,
    });
    return true;
  }

  return false;
}

const MAX_JSON_BODY_BYTES = 64 * 1024;

export async function readJsonBody(req: NodeRequest): Promise<{ ok: true; data: unknown } | { ok: false; status: number; error: string }> {
  if (req.body !== undefined) {
    if (typeof req.body === 'string') {
      if (Buffer.byteLength(req.body, 'utf8') > MAX_JSON_BODY_BYTES) {
        return { ok: false, status: 413, error: 'حجم الطلب يتجاوز الحد المسموح (64 KB).' };
      }
      try {
        return { ok: true, data: JSON.parse(req.body) };
      } catch {
        return { ok: false, status: 400, error: 'صيغة JSON في الطلب غير صالحة.' };
      }
    }
    if (req.body && typeof req.body === 'object') {
      return { ok: true, data: req.body };
    }
  }

  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    let totalBytes = 0;
    let settled = false;

    req.on('data', (chunk: Buffer | string) => {
      if (settled) return;
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      totalBytes += buf.byteLength;
      if (totalBytes > MAX_JSON_BODY_BYTES) {
        settled = true;
        resolve({ ok: false, status: 413, error: 'حجم الطلب يتجاوز الحد المسموح (64 KB).' });
        return;
      }
      chunks.push(buf);
    });

    req.on('end', () => {
      if (settled) return;
      settled = true;
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) {
        resolve({ ok: true, data: {} });
        return;
      }
      try {
        resolve({ ok: true, data: JSON.parse(raw) });
      } catch {
        resolve({ ok: false, status: 400, error: 'صيغة JSON في الطلب غير صالحة.' });
      }
    });

    req.on('error', () => {
      if (settled) return;
      settled = true;
      resolve({ ok: false, status: 400, error: 'تعذّر قراءة بيانات الطلب.' });
    });
  });
}

async function verifyFirebaseIdToken(idToken: string): Promise<VerifiedAuthUser | null> {
  const cacheKey = sha256Hex(idToken);
  const cached = authTokenCache.get(cacheKey);
  if (cached) return cached;

  const firebaseConfig = loadFirebaseConfig();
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

function sanitizeServerLogMessage(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/\/bot[A-Za-z0-9:_-]+/gi, '/bot[redacted]')
    .replace(/[^\s@]+@[^\s@]+\.[^\s@]+/g, '[redacted-email]')
    .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [redacted]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 200);
}

function escapeTelegramHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeTelegramError(raw: unknown, botToken: string): string {
  const base = typeof raw === 'string' ? raw : raw instanceof Error ? raw.message : String(raw || '');
  const withoutToken = botToken ? base.split(botToken).join('[redacted]') : base;
  return sanitizeServerLogMessage(withoutToken);
}

function getDefaultTelegramTitle(eventType: TelegramNotifyEventType): string {
  switch (eventType) {
    case 'official_announcement':
      return 'تعميم رسمي من إدارة ساجب';
    case 'idea_submitted':
      return 'فكرة جديدة في قسم الأفكار';
    case 'idea_approved':
      return 'تم اعتماد فكرة جديدة في ساجب';
    case 'idea_evaluated':
      return 'تقييم فكرة في قسم الأفكار';
    case 'ideas_handed_off':
      return 'تحويل دفعة أفكار إلى قسم التخطيط';
    case 'task_assigned':
      return 'مهمة جديدة في قسم التخطيط';
    case 'task_completed':
      return 'تم إنجاز مهمة بنجاح';
    case 'report_published':
      return 'تقرير إداري جديد';
    case 'warning_issued':
      return 'تحديث تنبيه / مخالفة إدارية';
    case 'join_reviewed':
      return 'تحديث طلب انضمام';
    case 'leave_requested':
      return 'طلب إجازة جديد';
    case 'leave_reviewed':
      return 'قرار إداري بشأن طلب إجازة';
    case 'event_scheduled':
      return 'اجتماع / فعالية مجدولة';
    case 'permissions_updated':
      return 'تحديث الصلاحيات والأقسام';
    case 'points_awarded':
      return 'تحديث نقاط عضو في ساجب';
    case 'leaderboard_top1':
      return 'تحديث صدارة لوحة المتصدرين';
    default:
      return 'إعلان جديد في #عام';
  }
}

function getTelegramCardConfig(eventType: TelegramNotifyEventType): {
  header: string;
  actorLabel: string;
  linkLabel: string;
  maxExcerpt: number;
  showActor: boolean;
} {
  switch (eventType) {
    case 'official_announcement':
      return {
        header: '📣 تعميم رسمي — إدارة ساجب',
        actorLabel: 'أصدره',
        linkLabel: 'فتح منصة ساجب',
        maxExcerpt: 1100,
        showActor: true,
      };
    case 'idea_submitted':
      return {
        header: '🆕 فكرة جديدة — قسم الأفكار',
        actorLabel: 'أُضيفت بواسطة',
        linkLabel: 'عرض الفكرة في قسم الأفكار',
        maxExcerpt: 1800,
        showActor: true,
      };
    case 'idea_approved':
      return {
        header: '✅ تم اعتماد فكرة — قسم الأفكار',
        actorLabel: 'اعتمدها',
        linkLabel: 'عرض الفكرة في قسم الأفكار',
        maxExcerpt: 1800,
        showActor: true,
      };
    case 'idea_evaluated':
      return {
        header: '📝 تقييم فكرة — قسم الأفكار',
        actorLabel: 'المُراجع',
        linkLabel: 'عرض التقييم في قسم الأفكار',
        maxExcerpt: 1800,
        showActor: true,
      };
    case 'ideas_handed_off':
      return {
        header: '📦 دفعة أفكار محوّلة إلى قسم التخطيط',
        actorLabel: 'حوّلها',
        linkLabel: 'فتح صندوق التخطيط',
        maxExcerpt: 1100,
        showActor: true,
      };
    case 'task_assigned':
      return {
        header: '📋 مهمة جديدة — قسم التخطيط',
        actorLabel: 'بواسطة',
        linkLabel: 'فتح لوحة التخطيط',
        maxExcerpt: 700,
        showActor: true,
      };
    case 'task_completed':
      return {
        header: '🎯 تم إنجاز مهمة — قسم التخطيط',
        actorLabel: 'حدّثها',
        linkLabel: 'متابعة المهام في ساجب',
        maxExcerpt: 700,
        showActor: true,
      };
    case 'report_published':
      return {
        header: '📊 تقرير إداري — قسم الإدارة',
        actorLabel: 'أعدّه',
        linkLabel: 'عرض التقارير الإدارية',
        maxExcerpt: 1100,
        showActor: true,
      };
    case 'warning_issued':
      return {
        header: '⚠️ التنبيهات والمخالفات الإدارية',
        actorLabel: 'المسؤول',
        linkLabel: 'فتح سجل التنبيهات',
        maxExcerpt: 700,
        showActor: true,
      };
    case 'join_reviewed':
      return {
        header: '👥 طلبات الانضمام — ساجب',
        actorLabel: 'بواسطة',
        linkLabel: 'إدارة طلبات الانضمام',
        maxExcerpt: 700,
        showActor: true,
      };
    case 'leave_requested':
      return {
        header: '🗓️ طلب إجازة جديد — قسم الإدارة',
        actorLabel: 'مقدّم الطلب',
        linkLabel: 'مراجعة طلبات الإجازة',
        maxExcerpt: 700,
        showActor: true,
      };
    case 'leave_reviewed':
      return {
        header: '📋 قرار طلب إجازة — قسم الإدارة',
        actorLabel: 'قرّره',
        linkLabel: 'عرض طلبات الإجازة',
        maxExcerpt: 700,
        showActor: true,
      };
    case 'event_scheduled':
      return {
        header: '📅 اجتماع / فعالية مجدولة',
        actorLabel: 'نظّمها',
        linkLabel: 'عرض الجدول في ساجب',
        maxExcerpt: 800,
        showActor: true,
      };
    case 'permissions_updated':
      return {
        header: '🛡️ تحديث الصلاحيات والأقسام',
        actorLabel: 'بواسطة',
        linkLabel: 'فتح الصلاحيات والأقسام',
        maxExcerpt: 700,
        showActor: true,
      };
    case 'points_awarded':
      return {
        header: '🏅 تحديث النقاط والترتيب',
        actorLabel: 'بواسطة',
        linkLabel: 'عرض النقاط والترتيب',
        maxExcerpt: 700,
        showActor: true,
      };
    case 'leaderboard_top1':
      return {
        header: '🏆 متصدرو فريق ساجب',
        actorLabel: '',
        linkLabel: 'مشاهدة لوحة المتصدرين',
        maxExcerpt: 900,
        showActor: false,
      };
    default:
      return {
        header: '📢 إعلان جديد في #عام',
        actorLabel: 'المرسل',
        linkLabel: 'فتح منصة ساجب',
        maxExcerpt: 1000,
        showActor: true,
      };
  }
}

function formatTelegramAnnouncementHtml(input: {
  eventType?: TelegramNotifyEventType;
  title: string;
  messageText: string;
  senderName: string;
  senderRole?: string;
  appUrl: string;
}): string {
  const eventType: TelegramNotifyEventType = input.eventType || 'general_announcement';
  const cfg = getTelegramCardConfig(eventType);
  const cleanTitle = input.title.trim().slice(0, 140) || getDefaultTelegramTitle(eventType);
  const cleanMessageRaw = input.messageText.trim();
  const excerpt =
    cleanMessageRaw.length > cfg.maxExcerpt
      ? `${cleanMessageRaw.slice(0, cfg.maxExcerpt).trim()}...`
      : cleanMessageRaw;
  const cleanSender = input.senderName.trim().slice(0, 80) || 'عضو ساجب';
  const cleanRole = (input.senderRole || '').trim().slice(0, 40);
  const safeLink = sanitizeSafeAppUrl(input.appUrl || 'https://sagb-ten.vercel.app');
  const actorSuffix = `${escapeTelegramHtml(cleanSender)}${
    cleanRole ? ` (${escapeTelegramHtml(cleanRole)})` : ''
  }`;
  const divider = '━━━━━━━━━━━━━━━━━━';

  const headerText =
    eventType === 'general_announcement' && cleanTitle !== 'إعلان جديد في #عام'
      ? `📢 ${cleanTitle}`
      : cfg.header;

  const lines: string[] = [
    `<b>${escapeTelegramHtml(headerText)}</b>`,
    divider,
  ];

  if (eventType !== 'general_announcement' && cleanTitle) {
    lines.push(`<b>${escapeTelegramHtml(cleanTitle)}</b>`);
  }

  if (excerpt && excerpt !== cleanTitle) {
    if (eventType !== 'general_announcement') lines.push('');
    lines.push(escapeTelegramHtml(excerpt));
  }

  lines.push(divider);
  if (cfg.showActor) {
    lines.push(`👤 <b>${escapeTelegramHtml(cfg.actorLabel)}:</b> ${actorSuffix}`);
  }
  lines.push(`🔗 <a href="${escapeTelegramHtml(safeLink)}">${escapeTelegramHtml(cfg.linkLabel)}</a>`);

  return lines.join('\n');
}

async function sendGeneralAnnouncementToTelegram(input: {
  eventType?: TelegramNotifyEventType;
  title?: string;
  messageText: string;
  senderName: string;
  senderRole?: string;
  appUrl: string;
}): Promise<{
  ok: boolean;
  status: number;
  messageId?: number;
  telegramErrorCode?: number;
  migrateToChatId?: number;
  errorCode?: string;
  error?: string;
}> {
  const botToken = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
  const chatId = (process.env.TELEGRAM_CHAT_ID || '').trim();
  if (!botToken || !chatId) {
    return {
      ok: false,
      status: 0,
      errorCode: 'TELEGRAM_NOT_CONFIGURED',
      error: 'متغيرات تليجرام غير مضبوطة على الخادم.',
    };
  }

  const eventType: TelegramNotifyEventType = input.eventType || 'general_announcement';
  const text = formatTelegramAnnouncementHtml({
    eventType,
    title: input.title || getDefaultTelegramTitle(eventType),
    messageText: input.messageText,
    senderName: input.senderName,
    senderRole: input.senderRole,
    appUrl: input.appUrl,
  });

  const endpoint = `https://api.telegram.org/bot${botToken}/sendMessage`;
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        chat_id: chatId,
        text,
        parse_mode: 'HTML',
        disable_web_page_preview: false,
      }),
    });

    const rawText = await res.text().catch(() => '');
    let data: {
      ok?: boolean;
      error_code?: number;
      description?: string;
      parameters?: { migrate_to_chat_id?: number };
      result?: { message_id?: number };
    } = {};
    if (rawText) {
      try {
        data = JSON.parse(rawText) as typeof data;
      } catch {
        data = {};
      }
    }

    if (res.status !== 200 || !res.ok || data.ok === false) {
      const rawFailure =
        (typeof data.description === 'string' && data.description.trim()) ||
        rawText ||
        `HTTP ${res.status}`;
      const safeDesc = sanitizeTelegramError(rawFailure, botToken);
      const migrateToChatId =
        typeof data.parameters?.migrate_to_chat_id === 'number'
          ? data.parameters.migrate_to_chat_id
          : undefined;
      console.warn('[SAGB /api/announcements/notify] Telegram API sendMessage failed:', {
        status: res.status,
        telegramErrorCode: data.error_code,
        description: safeDesc,
        ...(migrateToChatId !== undefined ? { migrateToChatId } : {}),
      });
      return {
        ok: false,
        status: res.status || 502,
        telegramErrorCode:
          typeof data.error_code === 'number' ? data.error_code : undefined,
        migrateToChatId,
        errorCode: 'TELEGRAM_SEND_FAILED',
        error: safeDesc || `فشل إرسال إشعار تليجرام (HTTP ${res.status}).`,
      };
    }

    return {
      ok: true,
      status: res.status,
      messageId:
        typeof data.result?.message_id === 'number' ? data.result.message_id : undefined,
    };
  } catch (err) {
    const safeErr = sanitizeTelegramError(err, botToken);
    console.warn('[SAGB /api/announcements/notify] Telegram API network error:', {
      message: safeErr,
    });
    return {
      ok: false,
      status: 502,
      errorCode: 'TELEGRAM_SEND_FAILED',
      error: safeErr || 'تعذّر الاتصال بخادم تليجرام.',
    };
  }
}

async function parseFirestoreErrorPayload(res: Response): Promise<{
  firestoreStatus: string;
  message: string;
}> {
  try {
    const json = (await res.json()) as {
      error?: { status?: unknown; message?: unknown };
    };
    return {
      firestoreStatus: typeof json?.error?.status === 'string' ? json.error.status : '',
      message: sanitizeServerLogMessage(json?.error?.message),
    };
  } catch {
    return { firestoreStatus: '', message: '' };
  }
}

function parseFirestoreValue(val: Record<string, unknown>, depth = 0): unknown {
  if (!val || typeof val !== 'object' || depth > 6) return undefined;
  if ('stringValue' in val) return String(val.stringValue ?? '');
  if ('booleanValue' in val) return Boolean(val.booleanValue);
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('timestampValue' in val) return String(val.timestampValue ?? '');
  if ('nullValue' in val) return null;
  if ('arrayValue' in val) {
    const arr = val.arrayValue as { values?: Array<Record<string, unknown>> };
    return (arr.values || [])
      .map((item) => parseFirestoreValue(item, depth + 1))
      .filter((item) => item !== undefined && item !== null && item !== '');
  }
  if ('mapValue' in val) {
    const mapObj = val.mapValue as { fields?: Record<string, Record<string, unknown>> };
    return parseFirestoreFields(mapObj.fields, depth + 1);
  }
  return undefined;
}

function parseFirestoreFields(
  fields?: Record<string, Record<string, unknown>>,
  depth = 0
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (!fields || depth > 6) return out;
  for (const [key, val] of Object.entries(fields)) {
    const parsed = parseFirestoreValue(val, depth);
    if (parsed !== undefined) {
      out[key] = parsed;
    }
  }
  return out;
}

async function fetchFirestoreDocWithStatus(
  docPath: string,
  idToken: string,
  ignoreStatuses: number[] = [404]
): Promise<{
  status: number;
  data: Record<string, unknown> | null;
  firestoreStatus?: string;
  errorMessage?: string;
}> {
  const firebaseConfig = loadFirebaseConfig();
  const url = `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/${firebaseConfig.firestoreDatabaseId}/documents/${docPath}`;
  try {
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${idToken}` },
    });
    if (!res.ok) {
      const errDetail = await parseFirestoreErrorPayload(res);
      if (!ignoreStatuses.includes(res.status)) {
        console.warn('[SAGB Firestore REST] Document fetch failed:', {
          path: docPath,
          status: res.status,
          firestoreStatus: errDetail.firestoreStatus || undefined,
          message: errDetail.message || undefined,
        });
      }
      return {
        status: res.status,
        data: null,
        firestoreStatus: errDetail.firestoreStatus,
        errorMessage: errDetail.message,
      };
    }
    const json = (await res.json()) as { fields?: Record<string, Record<string, unknown>> };
    if (!json.fields) return { status: res.status, data: null };
    return { status: res.status, data: parseFirestoreFields(json.fields) };
  } catch (err) {
    const msg = sanitizeServerLogMessage(err instanceof Error ? err.message : String(err));
    console.warn('[SAGB Firestore REST] Document fetch network error:', {
      path: docPath,
      message: msg,
    });
    return {
      status: 0,
      data: null,
      firestoreStatus: 'NETWORK_ERROR',
      errorMessage: msg,
    };
  }
}

async function fetchFirestoreDoc(
  docPath: string,
  idToken: string,
  ignoreStatuses: number[] = [404]
): Promise<Record<string, unknown> | null> {
  const result = await fetchFirestoreDocWithStatus(docPath, idToken, ignoreStatuses);
  return result.data;
}

async function listFirestoreCollectionWithStatus(
  collectionPath: string,
  idToken: string,
  maxDocs = 300
): Promise<{
  ok: boolean;
  status: number;
  docs: Array<{ id: string; data: Record<string, unknown> }>;
  firestoreStatus?: string;
  errorMessage?: string;
}> {
  const firebaseConfig = loadFirebaseConfig();
  const docs: Array<{ id: string; data: Record<string, unknown> }> = [];
  let pageToken = '';
  let lastStatus = 200;
  try {
    while (docs.length < maxDocs) {
      const pageSize = Math.min(100, maxDocs - docs.length);
      const params = new URLSearchParams({ pageSize: String(pageSize) });
      if (pageToken) params.set('pageToken', pageToken);
      const url = `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/${firebaseConfig.firestoreDatabaseId}/documents/${collectionPath}?${params.toString()}`;
      const res = await fetch(url, {
        headers: { Authorization: `Bearer ${idToken}` },
      });
      lastStatus = res.status;
      if (!res.ok) {
        const errDetail = await parseFirestoreErrorPayload(res);
        console.warn('[SAGB Firestore REST] Collection list failed:', {
          collection: collectionPath,
          status: res.status,
          firestoreStatus: errDetail.firestoreStatus || undefined,
          message: errDetail.message || undefined,
        });
        return {
          ok: false,
          status: res.status,
          docs,
          firestoreStatus: errDetail.firestoreStatus,
          errorMessage: errDetail.message,
        };
      }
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
    return { ok: true, status: lastStatus, docs };
  } catch (err) {
    const msg = sanitizeServerLogMessage(err instanceof Error ? err.message : String(err));
    console.warn('[SAGB Firestore REST] Collection list network error:', {
      collection: collectionPath,
      message: msg,
    });
    return {
      ok: false,
      status: 0,
      docs,
      firestoreStatus: 'NETWORK_ERROR',
      errorMessage: msg,
    };
  }
}

async function listFirestoreCollection(
  collectionPath: string,
  idToken: string,
  maxDocs = 300
): Promise<Array<{ id: string; data: Record<string, unknown> }>> {
  const result = await listFirestoreCollectionWithStatus(collectionPath, idToken, maxDocs);
  return result.docs;
}

async function runFirestoreMembersQueryWithStatus(
  idToken: string,
  maxDocs = 300
): Promise<{
  ok: boolean;
  status: number;
  docs: Array<{ id: string; data: Record<string, unknown> }>;
  firestoreStatus?: string;
  errorMessage?: string;
}> {
  const firebaseConfig = loadFirebaseConfig();
  const limit = Math.max(1, Math.min(300, maxDocs));
  const url = `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/${firebaseConfig.firestoreDatabaseId}/documents:runQuery`;
  const docs: Array<{ id: string; data: Record<string, unknown> }> = [];
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${idToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: 'members' }],
          limit,
        },
      }),
    });

    if (!res.ok) {
      const errDetail = await parseFirestoreErrorPayload(res);
      console.warn('[SAGB Firestore REST] runQuery on members failed:', {
        projectId: firebaseConfig.projectId,
        databaseId: firebaseConfig.firestoreDatabaseId,
        status: res.status,
        firestoreStatus: errDetail.firestoreStatus || undefined,
        message: errDetail.message || undefined,
      });
      return {
        ok: false,
        status: res.status,
        docs,
        firestoreStatus: errDetail.firestoreStatus,
        errorMessage: errDetail.message,
      };
    }

    const rows = (await res.json()) as Array<{
      document?: { name?: string; fields?: Record<string, Record<string, unknown>> };
    }>;

    if (Array.isArray(rows)) {
      for (const row of rows) {
        const docItem = row?.document;
        if (!docItem?.name) continue;
        const id = docItem.name.split('/').pop() || '';
        if (!id) continue;
        docs.push({ id, data: parseFirestoreFields(docItem.fields) });
      }
    }

    return { ok: true, status: res.status, docs };
  } catch (err) {
    const msg = sanitizeServerLogMessage(err instanceof Error ? err.message : String(err));
    console.warn('[SAGB Firestore REST] runQuery on members network error:', {
      projectId: firebaseConfig.projectId,
      databaseId: firebaseConfig.firestoreDatabaseId,
      message: msg,
    });
    return {
      ok: false,
      status: 0,
      docs,
      firestoreStatus: 'NETWORK_ERROR',
      errorMessage: msg,
    };
  }
}

async function getCachedMemberDoc(uid: string, idToken: string): Promise<Record<string, unknown> | null> {
  const cached = memberDocCache.get(uid);
  if (cached !== undefined) return cached;
  const docData = await fetchFirestoreDoc(`members/${uid}`, idToken);
  if (docData !== null) memberDocCache.set(uid, docData);
  return docData;
}

function mapBodyToGeneralAnnouncementInput(rawBody: unknown): unknown {
  if (!rawBody || typeof rawBody !== 'object') return rawBody;
  const body = rawBody as Record<string, unknown>;

  // Direct /api/announcements/notify format
  if (typeof body.messageText === 'string') {
    return {
      eventType: body.eventType ?? 'general_announcement',
      channelId: body.channelId ?? 'general',
      messageId: body.messageId,
      ...(typeof body.title === 'string' && body.title.trim() ? { title: body.title } : {}),
      messageText: body.messageText,
    };
  }

  // Compatibility wrapper when called through /api/send-email with eventType: "general_announcement"
  if (body.eventType === 'general_announcement' && body.details && typeof body.details === 'object') {
    const details = body.details as Record<string, unknown>;
    const textCandidate =
      typeof details.notes === 'string' && details.notes.trim()
        ? details.notes
        : typeof details.title === 'string'
        ? details.title
        : '';
    return {
      eventType: 'general_announcement',
      channelId: 'general',
      messageId: typeof details.messageId === 'string' ? details.messageId : undefined,
      messageText: textCandidate,
    };
  }

  return rawBody;
}

export async function handleGeneralAnnouncementNotify(
  req: NodeRequest,
  res: ServerResponse,
  preParsedBody?: unknown
): Promise<void> {
  if (preParsedBody === undefined && handleOptionsOrMethodGuard(req, res, ['POST'])) {
    return;
  }
  applyApiCorsHeaders(req, res);

  const readMode = 'bearer_rest_api' as const;

  const clientIp = getClientIp(req);
  const preAuthIpCheck = eventAlertIpLimiter.check(clientIp);
  if (!preAuthIpCheck.allowed) {
    res.setHeader('Retry-After', String(preAuthIpCheck.retryAfterSec));
    sendJsonResponse(res, 429, {
      ok: false,
      readMode,
      errorCode: 'RATE_LIMITED_IP',
      serverStatus: 429,
      sent: 0,
      failed: 0,
      recipientCount: 0,
      skipped: false,
      error: 'تم تجاوز الحد المؤقت للإشعارات. يرجى المحاولة لاحقاً.',
    });
    return;
  }

  const token = extractBearerToken(req);
  if (!token) {
    sendJsonResponse(res, 401, {
      ok: false,
      readMode,
      errorCode: 'MEMBERS_AUTH_INVALID',
      serverStatus: 401,
      sent: 0,
      failed: 0,
      recipientCount: 0,
      skipped: false,
      error: 'يلزم تسجيل الدخول لإرسال إشعار بريدي جماعي.',
    });
    return;
  }

  let authUser: VerifiedAuthUser | null = null;
  try {
    authUser = await verifyFirebaseIdToken(token);
  } catch (err) {
    console.error('[SAGB /api/announcements/notify] Config/auth verification error:', err);
    sendJsonResponse(res, 500, {
      ok: false,
      readMode,
      errorCode: 'AUTH_CONFIG_ERROR',
      serverStatus: 500,
      sent: 0,
      failed: 0,
      recipientCount: 0,
      skipped: false,
      error: 'تعذّر التحقق من إعدادات المصادقة على الخادم.',
    });
    return;
  }

  if (!authUser) {
    sendJsonResponse(res, 401, {
      ok: false,
      readMode,
      errorCode: 'MEMBERS_AUTH_INVALID',
      serverStatus: 401,
      sent: 0,
      failed: 0,
      recipientCount: 0,
      skipped: false,
      error: 'جلسة الدخول غير صالحة أو منتهية.',
    });
    return;
  }

  let rawBody: unknown = preParsedBody;
  if (rawBody === undefined) {
    const bodyResult = await readJsonBody(req);
    if (!bodyResult.ok) {
      sendJsonResponse(res, bodyResult.status, {
        ok: false,
        readMode,
        errorCode: 'INVALID_REQUEST_BODY',
        serverStatus: bodyResult.status,
        sent: 0,
        failed: 0,
        recipientCount: 0,
        skipped: false,
        error: bodyResult.error,
      });
      return;
    }
    rawBody = bodyResult.data;
  }

  const parsed = generalAnnouncementBodySchema.safeParse(mapBodyToGeneralAnnouncementInput(rawBody));
  if (!parsed.success) {
    sendJsonResponse(res, 400, {
      ok: false,
      readMode,
      errorCode: 'INVALID_ANNOUNCEMENT_PAYLOAD',
      serverStatus: 400,
      sent: 0,
      failed: 0,
      recipientCount: 0,
      skipped: false,
      error: parsed.error.issues[0]?.message || 'بيانات الإعلان غير صالحة.',
    });
    return;
  }

  const eventType = parsed.data.eventType;
  const isGeneralAnnouncement = eventType === 'general_announcement';

  if (isGeneralAnnouncement) {
    const ipCheck = announcementIpLimiter.check(clientIp);
    if (!ipCheck.allowed) {
      res.setHeader('Retry-After', String(ipCheck.retryAfterSec));
      sendJsonResponse(res, 429, {
        ok: false,
        readMode,
        errorCode: 'RATE_LIMITED_IP',
        serverStatus: 429,
        sent: 0,
        failed: 0,
        recipientCount: 0,
        skipped: false,
        error: 'تم تجاوز الحد المؤقت للإشعارات الجماعية. يرجى المحاولة لاحقاً.',
      });
      return;
    }
    const userCheck = announcementUserLimiter.check(authUser.uid);
    if (!userCheck.allowed) {
      res.setHeader('Retry-After', String(userCheck.retryAfterSec));
      sendJsonResponse(res, 429, {
        ok: false,
        readMode,
        errorCode: 'RATE_LIMITED_USER',
        serverStatus: 429,
        sent: 0,
        failed: 0,
        recipientCount: 0,
        skipped: false,
        error: 'تم تجاوز حد الإشعارات الجماعية المؤقت (3 إشعارات كل 10 دقائق).',
      });
      return;
    }
  } else {
    const eventUserCheck = eventAlertUserLimiter.check(authUser.uid);
    if (!eventUserCheck.allowed) {
      res.setHeader('Retry-After', String(eventUserCheck.retryAfterSec));
      sendJsonResponse(res, 429, {
        ok: false,
        readMode,
        errorCode: 'RATE_LIMITED_USER',
        serverStatus: 429,
        sent: 0,
        failed: 0,
        recipientCount: 0,
        skipped: false,
        error: 'تم تجاوز حد إشعارات الأحداث المؤقت. يرجى المحاولة لاحقاً.',
      });
      return;
    }
  }

  // Always register verified caller's own email in the transient in-memory directory
  if (authUser.email && authUser.email.includes('@')) {
    serverMemberEmailDirectory.set(authUser.uid, authUser.email);
  }

  const firebaseConfig = loadFirebaseConfig();
  const isBootstrapAdmin = authUser.emailVerified && BOOTSTRAP_ADMIN_EMAILS.has(authUser.email);
  const [adminMarkerRes, callerMemberRes, bannedRes, generalChannel, callerMute] = await Promise.all([
    fetchFirestoreDocWithStatus(`admins/${authUser.uid}`, token, [404]),
    fetchFirestoreDocWithStatus(`members/${authUser.uid}`, token, [404]),
    fetchFirestoreDocWithStatus(`banned_users/${authUser.uid}`, token, [404]),
    fetchFirestoreDoc('chat_channels/general', token),
    fetchFirestoreDoc(`chat_channels/general/mutes/${authUser.uid}`, token),
  ]);

  const adminMarker = adminMarkerRes.data;
  const callerMember = callerMemberRes.data;
  const adminDocStatus = adminMarkerRes.status;
  const memberDocStatus = callerMemberRes.status;
  const bannedDocStatus = bannedRes.status;

  if (callerMember !== null) {
    memberDocCache.set(authUser.uid, callerMember);
  }

  console.info('[SAGB /api/announcements/notify] Pre-list REST diagnostics:', {
    projectId: firebaseConfig.projectId,
    databaseId: firebaseConfig.firestoreDatabaseId,
    callerUid: authUser.uid,
    adminDocStatus,
    memberDocStatus,
    bannedDocStatus,
  });

  const roleRaw = String(callerMember?.role || 'member');
  const canReadPrivateDirectory = isBootstrapAdmin || Boolean(adminMarker);
  const isAdmin = canReadPrivateDirectory || roleRaw === 'admin';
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
    const isBanned =
      Boolean(bannedRes.data) ||
      memberStatus === 'banned' ||
      memberApproval === 'banned';
    const hasAdminMarker = Boolean(adminMarker);
    const firestoreStatus =
      callerMemberRes.firestoreStatus ||
      (callerMemberRes.data === null ? 'MEMBER_DOC_NOT_FOUND' : 'CALLER_NOT_APPROVED');
    const diagnostic = {
      isBootstrapAdmin,
      hasAdminMarker,
      callerApproval: memberApproval || 'missing',
      callerRole: roleRaw,
      firestoreStatus,
    };
    const restDiagnostics = {
      projectId: firebaseConfig.projectId,
      callerUidMasked: maskUidForLogs(authUser.uid),
      adminDocStatus,
      memberDocStatus,
      bannedDocStatus,
      listStatus: 0,
      runQueryStatus: 0,
      hint: 'verify_firebase_rules_deployed_and_token_claims',
    };

    console.warn('[SAGB /api/announcements/notify] Caller blocked before members list:', {
      projectId: firebaseConfig.projectId,
      uid: authUser.uid,
      emailVerified: authUser.emailVerified,
      isBootstrapAdmin,
      hasAdminMarker,
      approvalStatus: memberApproval || 'missing',
      role: roleRaw,
      isBanned,
      adminDocStatus,
      memberDocStatus,
      bannedDocStatus,
      firestoreErrorStatus: callerMemberRes.firestoreStatus || firestoreStatus,
      firestoreErrorMessage: callerMemberRes.errorMessage || 'caller_not_approved',
    });

    sendJsonResponse(res, 403, {
      ok: false,
      readMode,
      errorCode: 'MEMBERS_READ_FORBIDDEN',
      serverStatus: 403,
      diagnostic,
      restDiagnostics,
      sent: 0,
      failed: 0,
      recipientCount: 0,
      skipped: true,
      skippedReason: 'MEMBERS_READ_FORBIDDEN',
      error: 'حسابك غير مصرّح له بإرسال إشعارات في قناة العام.',
    });
    return;
  }

  const headDeptIds = Array.isArray(callerMember?.headDepartmentIds)
    ? callerMember.headDepartmentIds.map((d) => String(d))
    : [];
  const deptIds = Array.isArray(callerMember?.departmentIds)
    ? callerMember.departmentIds.map((d) => String(d))
    : [];
  const assignedDepts = Array.isArray(callerMember?.assignedDepartments)
    ? callerMember.assignedDepartments.map((d) => String(d))
    : [];
  const allDepts = new Set([...deptIds, ...assignedDepts, ...headDeptIds]);
  const memberPermissions =
    callerMember?.permissions && typeof callerMember.permissions === 'object'
      ? (callerMember.permissions as Record<string, unknown>)
      : {};
  const isManagerRole =
    roleRaw === 'department_head' || roleRaw === 'deputy_head' || roleRaw === 'head';

  const isManagementLeader =
    isAdmin ||
    headDeptIds.includes('management') ||
    (isManagerRole && allDepts.has('management')) ||
    roleRaw === 'executive';

  if (
    eventType === 'idea_approved' ||
    eventType === 'idea_evaluated' ||
    eventType === 'ideas_handed_off'
  ) {
    const canNotifyIdea =
      isAdmin ||
      memberPermissions.ideas === 'edit' ||
      headDeptIds.includes('ideas') ||
      (isManagerRole && allDepts.has('ideas'));
    if (!canNotifyIdea) {
      sendJsonResponse(res, 403, {
        ok: false,
        readMode,
        errorCode: 'FORBIDDEN',
        serverStatus: 403,
        sent: 0,
        failed: 0,
        recipientCount: 0,
        skipped: true,
        skippedReason: 'FORBIDDEN',
        error: 'إشعار الأفكار متاح للإدارة أو مسؤولي قسم الأفكار فقط.',
      });
      return;
    }
  } else if (eventType === 'task_assigned') {
    const canNotifyTaskAssign =
      isAdmin ||
      memberPermissions.planning === 'edit' ||
      headDeptIds.includes('planning') ||
      headDeptIds.includes('management') ||
      (isManagerRole && (allDepts.has('planning') || allDepts.has('management')));
    if (!canNotifyTaskAssign) {
      sendJsonResponse(res, 403, {
        ok: false,
        readMode,
        errorCode: 'FORBIDDEN',
        serverStatus: 403,
        sent: 0,
        failed: 0,
        recipientCount: 0,
        skipped: true,
        skippedReason: 'FORBIDDEN',
        error: 'إشعار إسناد المهام متاح للإدارة أو مسؤولي قسم التخطيط فقط.',
      });
      return;
    }
  } else if (
    eventType === 'official_announcement' ||
    eventType === 'report_published' ||
    eventType === 'warning_issued' ||
    eventType === 'leave_reviewed' ||
    eventType === 'event_scheduled'
  ) {
    const canNotifyMgmt =
      isManagementLeader ||
      (eventType === 'report_published' && memberPermissions.reports === 'edit') ||
      (eventType === 'warning_issued' && memberPermissions.incidents === 'edit') ||
      (eventType === 'leave_reviewed' && memberPermissions.leaves === 'edit') ||
      (eventType === 'event_scheduled' && memberPermissions.events === 'edit');
    if (!canNotifyMgmt) {
      sendJsonResponse(res, 403, {
        ok: false,
        readMode,
        errorCode: 'FORBIDDEN',
        serverStatus: 403,
        sent: 0,
        failed: 0,
        recipientCount: 0,
        skipped: true,
        skippedReason: 'FORBIDDEN',
        error: 'هذا الإشعار متاح للإدارة أو المسؤولين المخوّلين فقط.',
      });
      return;
    }
  } else if (
    eventType === 'join_reviewed' ||
    eventType === 'permissions_updated' ||
    eventType === 'points_awarded' ||
    eventType === 'leaderboard_top1'
  ) {
    if (!isAdmin) {
      sendJsonResponse(res, 403, {
        ok: false,
        readMode,
        errorCode: 'FORBIDDEN',
        serverStatus: 403,
        sent: 0,
        failed: 0,
        recipientCount: 0,
        skipped: true,
        skippedReason: 'FORBIDDEN',
        error: 'هذا الإشعار الإداري متاح للأدمن فقط.',
      });
      return;
    }
  } else if (
    eventType === 'idea_submitted' ||
    eventType === 'task_completed' ||
    eventType === 'leave_requested'
  ) {
    // Approved members are permitted to trigger notifications for their own submitted ideas, completed tasks, and leave requests
  } else if (!isAdmin) {
    const isLocked = Boolean(generalChannel?.locked);
    const sendPerm = String(generalChannel?.sendPermission || 'everyone');
    if (isLocked || sendPerm === 'admins_only') {
      sendJsonResponse(res, 403, {
        ok: false,
        readMode,
        errorCode: 'CHANNEL_LOCKED',
        serverStatus: 403,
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
        sendJsonResponse(res, 403, {
          ok: false,
          readMode,
          errorCode: 'CALLER_MUTED',
          serverStatus: 403,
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
        sendJsonResponse(res, 403, {
          ok: false,
          readMode,
          errorCode: 'CALLER_MUTED',
          serverStatus: 403,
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
    const rawTelegramToken = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
    const rawTelegramChatId = (process.env.TELEGRAM_CHAT_ID || '').trim();
    const telegramConfigured = Boolean(rawTelegramToken && rawTelegramChatId);

    const senderName = String(
      callerMember?.displayName || authUser.email.split('@')[0] || 'عضو ساجب'
    ).slice(0, 80);
    const senderRole = formatRoleLabelArabic(isAdmin ? 'admin' : roleRaw);
    const telegramAppUrl = sanitizeSafeAppUrl(
      (process.env.APP_URL || '').trim() || 'https://sagb-ten.vercel.app'
    );
    const eventTitle =
      parsed.data.title ||
      (isGeneralAnnouncement ? 'إعلان جديد في #عام' : getDefaultTelegramTitle(eventType));

    if (telegramConfigured) {
      const tgResult = await sendGeneralAnnouncementToTelegram({
        eventType: parsed.data.eventType,
        title: eventTitle,
        messageText: parsed.data.messageText,
        senderName,
        senderRole,
        appUrl: telegramAppUrl,
      });

      if (tgResult.ok) {
        console.info('[SAGB /api/announcements/notify] Telegram dispatch succeeded:', {
          channel: 'telegram',
          eventType: parsed.data.eventType,
          messageId: parsed.data.messageId,
          telegramMessageId: tgResult.messageId,
          callerUid: authUser.uid,
          role: isAdmin ? 'admin' : roleRaw,
        });
        sendJsonResponse(res, 200, {
          ok: true,
          channel: 'telegram',
          eventType: parsed.data.eventType,
          readMode,
          serverStatus: 200,
          sent: 1,
          failed: 0,
          recipientCount: 1,
          eligibleCount: 1,
          telegramMessageId: tgResult.messageId,
          skipped: false,
        });
        return;
      }

      sendJsonResponse(res, 502, {
        ok: false,
        channel: 'telegram',
        readMode,
        errorCode: tgResult.errorCode || 'TELEGRAM_SEND_FAILED',
        serverStatus: tgResult.status || 502,
        telegramStatus: tgResult.status,
        ...(tgResult.telegramErrorCode !== undefined
          ? { telegramErrorCode: tgResult.telegramErrorCode }
          : {}),
        telegramDescription: tgResult.error || 'تعذّر إرسال إشعار تليجرام.',
        ...(tgResult.migrateToChatId !== undefined
          ? { migrateToChatId: tgResult.migrateToChatId }
          : {}),
        sent: 0,
        failed: 1,
        recipientCount: 1,
        eligibleCount: 0,
        skipped: false,
        error: tgResult.error || 'تعذّر إرسال إشعار تليجرام.',
      });
      return;
    }

    console.info('[SAGB /api/announcements/notify] Telegram env missing, falling back:', {
      eventType: parsed.data.eventType,
      hasTelegramBotToken: Boolean(rawTelegramToken),
      hasTelegramChatId: Boolean(rawTelegramChatId),
    });

    if (!isGeneralAnnouncement) {
      sendJsonResponse(res, 200, {
        ok: true,
        channel: 'telegram',
        eventType,
        readMode,
        serverStatus: 200,
        sent: 0,
        failed: 0,
        recipientCount: 0,
        eligibleCount: 0,
        skipped: true,
        skippedReason: 'TELEGRAM_NOT_CONFIGURED',
      });
      return;
    }

    const isDiagnosticMode =
      process.env.NODE_ENV !== 'production' ||
      process.env.DEBUG_EMAIL_ELIGIBILITY === 'true' ||
      !(process.env.RESEND_API_KEY || '').trim();

    const membersListResult = await listFirestoreCollectionWithStatus('members', token, 300);
    let allMembers = membersListResult.docs;
    let runQueryStatus = 0;

    if (!membersListResult.ok && membersListResult.docs.length === 0) {
      let resolvedErrorStatus = membersListResult.status;
      let resolvedFirestoreStatus = membersListResult.firestoreStatus;
      let resolvedErrorMessage = membersListResult.errorMessage;
      let recoveredViaRunQuery = false;

      if (membersListResult.status === 403) {
        const runQueryResult = await runFirestoreMembersQueryWithStatus(token, 300);
        runQueryStatus = runQueryResult.status;
        if (runQueryResult.ok) {
          allMembers = runQueryResult.docs;
          recoveredViaRunQuery = true;
          console.info('[SAGB /api/announcements/notify] runQuery fallback succeeded after list 403:', {
            readMode,
            projectId: firebaseConfig.projectId,
            callerUid: authUser.uid,
            adminDocStatus,
            memberDocStatus,
            bannedDocStatus,
            listStatus: membersListResult.status,
            runQueryStatus: runQueryResult.status,
            docsCount: allMembers.length,
          });
        } else {
          resolvedErrorStatus = runQueryResult.status || membersListResult.status;
          resolvedFirestoreStatus = runQueryResult.firestoreStatus || membersListResult.firestoreStatus;
          resolvedErrorMessage = runQueryResult.errorMessage || membersListResult.errorMessage;
        }
      }

      if (!recoveredViaRunQuery) {
        const emptyDiagnostics = {
          totalMembers: 0,
          withEmail: 0,
          excludedByStatus: 0,
          excludedByOptOut: 0,
          excludedSelf: 0,
          eligibleCount: 0,
        };
        const isAuthInvalid =
          membersListResult.status === 401 || resolvedErrorStatus === 401;
        const isForbidden =
          membersListResult.status === 403 || resolvedErrorStatus === 403;
        const errorCode = isAuthInvalid
          ? 'MEMBERS_AUTH_INVALID'
          : isForbidden
          ? 'MEMBERS_READ_FORBIDDEN'
          : resolvedFirestoreStatus || 'MEMBERS_READ_FAILED';
        const skippedReason = isAuthInvalid
          ? 'MEMBERS_AUTH_INVALID'
          : isForbidden
          ? 'MEMBERS_READ_FORBIDDEN'
          : 'MEMBERS_READ_FAILED';

        const isBanned =
          Boolean(bannedRes.data) ||
          memberStatus === 'banned' ||
          memberApproval === 'banned';
        const hasAdminMarker = Boolean(adminMarker);
        const firestoreErrorStatus =
          resolvedFirestoreStatus ||
          (isForbidden ? 'PERMISSION_DENIED' : isAuthInvalid ? 'UNAUTHENTICATED' : '');
        const firestoreErrorMessage = resolvedErrorMessage || '';
        const diagnostic = {
          isBootstrapAdmin,
          hasAdminMarker,
          callerApproval: memberApproval || 'missing',
          callerRole: roleRaw,
          firestoreStatus: firestoreErrorStatus,
        };
        const restDiagnostics = {
          projectId: firebaseConfig.projectId,
          callerUidMasked: maskUidForLogs(authUser.uid),
          adminDocStatus,
          memberDocStatus,
          bannedDocStatus,
          listStatus: membersListResult.status,
          runQueryStatus,
          hint: 'verify_firebase_rules_deployed_and_token_claims',
        };
        const httpResponseStatus = isForbidden ? 403 : isAuthInvalid ? 401 : 200;

        console.warn('[SAGB /api/announcements/notify] Failed to list members collection:', {
          projectId: firebaseConfig.projectId,
          uid: authUser.uid,
          emailVerified: authUser.emailVerified,
          isBootstrapAdmin,
          hasAdminMarker,
          approvalStatus: memberApproval || 'missing',
          role: roleRaw,
          isBanned,
          adminDocStatus,
          memberDocStatus,
          bannedDocStatus,
          listStatus: membersListResult.status,
          runQueryStatus,
          firestoreErrorStatus,
          firestoreErrorMessage,
        });
        sendJsonResponse(res, httpResponseStatus, {
          ok: isForbidden || isAuthInvalid ? false : true,
          sent: 0,
          failed: 0,
          recipientCount: 0,
          eligibleCount: 0,
          totalMembersRead: 0,
          readMode,
          errorCode,
          serverStatus: isForbidden ? 403 : resolvedErrorStatus,
          diagnostic,
          restDiagnostics,
          ...(isDiagnosticMode ? { diagnostics: emptyDiagnostics } : {}),
          skipped: true,
          skippedReason,
        });
        return;
      }
    }

    let privateInfoDeniedCount = 0;

    const resolution = await resolveEligibleAnnouncementRecipients({
      allMembers,
      callerUid: authUser.uid,
      concurrency: 10,
      resolveMemberMeta: async ({ id, data }) => {
        const inlineEmail = extractEmailFromRecord(data);
        const cachedEmail = serverMemberEmailDirectory.get(id) || '';

        if (canReadPrivateDirectory) {
          const privateResult = await fetchFirestoreDocWithStatus(
            `users/${id}/private/info`,
            token,
            [404]
          );
          if (privateResult.status === 403) {
            privateInfoDeniedCount += 1;
          }
          const info = privateResult.data;
          const emailFromPrivate = extractEmailFromRecord(info);
          const joinReq = emailFromPrivate
            ? null
            : await fetchFirestoreDoc(`join_requests/${id}`, token);
          const emailFromJoin = extractEmailFromRecord(joinReq);
          const resolvedEmail = emailFromPrivate || emailFromJoin || inlineEmail || cachedEmail;

          if (info?.emailNotifications === false || info?.emailOptIn === false) {
            serverMemberEmailDirectory.delete(id);
          } else if (resolvedEmail) {
            serverMemberEmailDirectory.set(id, resolvedEmail);
          }

          return {
            email: resolvedEmail,
            privateInfo: info,
          };
        }

        return {
          email: inlineEmail || cachedEmail,
          privateInfo: null,
        };
      },
    });

    console.info('[SAGB /api/announcements/notify] Eligibility diagnostics:', {
      readMode,
      isAdmin,
      canReadPrivateDirectory,
      privateInfoDeniedCount,
      diagnostics: resolution.diagnostics,
      ...(isDiagnosticMode
        ? {
            excludedCounts: resolution.summary.excludedCounts,
            exclusions: resolution.exclusions,
          }
        : {}),
    });

    const hasPrivateDirectoryRestriction =
      privateInfoDeniedCount > 0 ||
      (!canReadPrivateDirectory && resolution.summary.excludedCounts.missing_email > 0);

    if (hasPrivateDirectoryRestriction) {
      console.warn(
        '[SAGB /api/announcements/notify] PRIVATE_EMAIL_DIRECTORY_FORBIDDEN while resolving member emails.',
        {
          readMode,
          callerUid: authUser.uid,
          isAdmin,
          isBootstrapAdmin,
          hasAdminMarker: Boolean(adminMarker),
          canReadPrivateDirectory,
          privateInfoDeniedCount,
          availableRecipientsCount: resolution.recipientEmails.length,
          errorCode: 'PRIVATE_EMAIL_DIRECTORY_FORBIDDEN',
          diagnostics: resolution.diagnostics,
        }
      );
    }

    if (
      resolution.recipientEmails.length === 0 &&
      (privateInfoDeniedCount > 0 ||
        (!canReadPrivateDirectory && resolution.preEmailEligibleCount > 0))
    ) {
      sendJsonResponse(res, 200, {
        ok: true,
        sent: 0,
        failed: 0,
        recipientCount: 0,
        eligibleCount: 0,
        totalMembersRead: resolution.summary.totalRead,
        readMode,
        errorCode: 'PRIVATE_EMAIL_DIRECTORY_FORBIDDEN',
        serverStatus: privateInfoDeniedCount > 0 ? 403 : 200,
        eligibilitySummary: resolution.summary,
        ...(isDiagnosticMode ? { diagnostics: resolution.diagnostics } : {}),
        skipped: true,
        skippedReason: 'RECIPIENT_DIRECTORY_UNAVAILABLE',
      });
      return;
    }

    const originHeader = getHeaderString(req, 'origin');
    const appUrl = sanitizeSafeAppUrl((process.env.APP_URL || '').trim() || originHeader);

    const result = await sendTransactionalBroadcastViaResend(
      resolution.recipientEmails,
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

    const httpStatus = result.ok || result.sent > 0 ? 200 : 502;
    const responsePayload = {
      ...result,
      readMode,
      serverStatus: httpStatus,
      ...(hasPrivateDirectoryRestriction
        ? { errorCode: 'PRIVATE_EMAIL_DIRECTORY_FORBIDDEN' }
        : result.skipped && result.skippedReason === 'RESEND_API_KEY_NOT_CONFIGURED'
        ? { errorCode: 'RESEND_API_KEY_NOT_CONFIGURED' }
        : !result.ok && result.sent === 0
        ? { errorCode: 'EMAIL_DISPATCH_FAILED' }
        : {}),
      eligibleCount: resolution.summary.eligibleCount,
      totalMembersRead: resolution.summary.totalRead,
      eligibilitySummary: resolution.summary,
      ...(isDiagnosticMode ? { diagnostics: resolution.diagnostics } : {}),
    };

    console.info('[SAGB /api/announcements/notify] Dispatch summary:', {
      readMode,
      messageId: parsed.data.messageId,
      callerUid: authUser.uid,
      role: isAdmin ? 'admin' : roleRaw,
      errorCode: hasPrivateDirectoryRestriction ? 'PRIVATE_EMAIL_DIRECTORY_FORBIDDEN' : undefined,
      diagnostics: resolution.diagnostics,
      recipientCount: result.recipientCount,
      sent: result.sent,
      failed: result.failed,
      skipped: result.skipped,
      skippedReason: result.skippedReason,
    });

    sendJsonResponse(res, httpStatus, responsePayload);
  } catch (err) {
    console.error('[SAGB /api/announcements/notify] Unexpected error:', err);
    sendJsonResponse(res, 500, {
      ok: false,
      readMode,
      errorCode: 'INTERNAL_SERVER_ERROR',
      serverStatus: 500,
      sent: 0,
      failed: 0,
      recipientCount: 0,
      eligibleCount: 0,
      skipped: false,
      error: 'حدث خطأ داخلي أثناء إرسال إشعار قناة العام.',
    });
  }
}

export async function handleSendTransactionalEmail(
  req: NodeRequest,
  res: ServerResponse
): Promise<void> {
  if (handleOptionsOrMethodGuard(req, res, ['POST'])) {
    return;
  }

  const bodyResult = await readJsonBody(req);
  if (!bodyResult.ok) {
    sendJsonResponse(res, bodyResult.status, {
      ok: false,
      error: bodyResult.error,
    });
    return;
  }

  // Route general_announcement cleanly to the dedicated bulk BCC handler
  const rawBody = bodyResult.data;
  if (
    rawBody &&
    typeof rawBody === 'object' &&
    (rawBody as Record<string, unknown>).eventType === 'general_announcement'
  ) {
    await handleGeneralAnnouncementNotify(req, res, rawBody);
    return;
  }

  const ipCheck = emailIpLimiter.check(getClientIp(req));
  if (!ipCheck.allowed) {
    res.setHeader('Retry-After', String(ipCheck.retryAfterSec));
    sendJsonResponse(res, 429, {
      ok: false,
      error: 'تم تجاوز الحد المؤقت لإرسال الإشعارات البريدية.',
    });
    return;
  }

  const token = extractBearerToken(req);
  if (!token) {
    sendJsonResponse(res, 401, {
      ok: false,
      error: 'يلزم تسجيل الدخول لإرسال إشعار بريدي.',
    });
    return;
  }

  let authUser: VerifiedAuthUser | null = null;
  try {
    authUser = await verifyFirebaseIdToken(token);
  } catch (err) {
    console.error('[SAGB /api/send-email] Config/auth verification error:', err);
    sendJsonResponse(res, 500, {
      ok: false,
      error: 'تعذّر التحقق من إعدادات المصادقة على الخادم.',
    });
    return;
  }

  if (!authUser) {
    sendJsonResponse(res, 401, {
      ok: false,
      error: 'جلسة الدخول غير صالحة أو منتهية.',
    });
    return;
  }

  const userCheck = emailUserLimiter.check(authUser.uid);
  if (!userCheck.allowed) {
    res.setHeader('Retry-After', String(userCheck.retryAfterSec));
    sendJsonResponse(res, 429, {
      ok: false,
      error: 'وصلت للحد الأقصى المؤقت لإرسال الإشعارات. انتظر دقيقة.',
    });
    return;
  }

  const parsed = transactionalEmailBodySchema.safeParse(rawBody);
  if (!parsed.success) {
    sendJsonResponse(res, 400, {
      ok: false,
      error: parsed.error.issues[0]?.message || 'بيانات البريد الإلكتروني غير صالحة.',
    });
    return;
  }

  if (authUser.email && authUser.email.includes('@')) {
    serverMemberEmailDirectory.set(authUser.uid, authUser.email);
  }

  const isBootstrapAdmin = authUser.emailVerified && BOOTSTRAP_ADMIN_EMAILS.has(authUser.email);
  const [adminMarker, callerMember] = await Promise.all([
    isBootstrapAdmin ? Promise.resolve(null) : fetchFirestoreDoc(`admins/${authUser.uid}`, token),
    getCachedMemberDoc(authUser.uid, token),
  ]);

  const isAdmin = isBootstrapAdmin || Boolean(adminMarker) || String(callerMember?.role || '') === 'admin';
  const memberStatus = String(callerMember?.status || '').toLowerCase();
  const isApprovedMember =
    String(callerMember?.approvalStatus || '') === 'approved' &&
    memberStatus !== 'banned' &&
    memberStatus !== 'suspended';

  if (ADMIN_ONLY_EMAIL_EVENTS.has(parsed.data.eventType)) {
    if (!isAdmin) {
      sendJsonResponse(res, 403, {
        ok: false,
        error: 'هذا النوع من الإشعارات البريدية مخصص للأدمن فقط.',
      });
      return;
    }
  } else if (!isAdmin && !isApprovedMember) {
    sendJsonResponse(res, 403, {
      ok: false,
      error: 'حسابك غير مصرّح له بإرسال هذا الإشعار البريدي.',
    });
    return;
  }

  try {
    const result = await sendTransactionalEmailViaResend(parsed.data);
    if (!result.ok) {
      sendJsonResponse(res, 502, {
        ok: false,
        skipped: result.skipped,
        error: result.error || 'تعذّر إرسال البريد الإلكتروني.',
      });
      return;
    }
    sendJsonResponse(res, 200, {
      ok: true,
      id: result.id,
      skipped: result.skipped,
      skippedReason: result.skippedReason,
    });
  } catch (err) {
    console.error('[SAGB /api/send-email] Unexpected error:', err);
    sendJsonResponse(res, 500, {
      ok: false,
      error: 'حدث خطأ داخلي أثناء إرسال البريد الإلكتروني.',
    });
  }
}

export async function handleSendTransactionalEmailBroadcast(
  req: NodeRequest,
  res: ServerResponse
): Promise<void> {
  if (handleOptionsOrMethodGuard(req, res, ['POST'])) {
    return;
  }

  const ipCheck = emailIpLimiter.check(getClientIp(req));
  if (!ipCheck.allowed) {
    res.setHeader('Retry-After', String(ipCheck.retryAfterSec));
    sendJsonResponse(res, 429, {
      ok: false,
      error: 'تم تجاوز الحد المؤقت لإرسال الإشعارات الجماعية.',
    });
    return;
  }

  const token = extractBearerToken(req);
  if (!token) {
    sendJsonResponse(res, 401, {
      ok: false,
      error: 'يلزم تسجيل الدخول لإرسال إشعار جماعي.',
    });
    return;
  }

  let authUser: VerifiedAuthUser | null = null;
  try {
    authUser = await verifyFirebaseIdToken(token);
  } catch (err) {
    console.error('[SAGB /api/send-email-broadcast] Config/auth verification error:', err);
    sendJsonResponse(res, 500, {
      ok: false,
      error: 'تعذّر التحقق من إعدادات المصادقة على الخادم.',
    });
    return;
  }

  if (!authUser) {
    sendJsonResponse(res, 401, {
      ok: false,
      error: 'جلسة الدخول غير صالحة أو منتهية.',
    });
    return;
  }

  const userCheck = emailUserLimiter.check(`bc:${authUser.uid}`);
  if (!userCheck.allowed) {
    res.setHeader('Retry-After', String(userCheck.retryAfterSec));
    sendJsonResponse(res, 429, {
      ok: false,
      error: 'وصلت للحد الأقصى المؤقت للإرسال الجماعي. انتظر دقيقة.',
    });
    return;
  }

  const bodyResult = await readJsonBody(req);
  if (!bodyResult.ok) {
    sendJsonResponse(res, bodyResult.status, {
      ok: false,
      error: bodyResult.error,
    });
    return;
  }

  const parsed = transactionalBroadcastBodySchema.safeParse(bodyResult.data);
  if (!parsed.success) {
    sendJsonResponse(res, 400, {
      ok: false,
      error: parsed.error.issues[0]?.message || 'بيانات الإشعار الجماعي غير صالحة.',
    });
    return;
  }

  if (authUser.email && authUser.email.includes('@')) {
    serverMemberEmailDirectory.set(authUser.uid, authUser.email);
  }

  const isBootstrapAdmin = authUser.emailVerified && BOOTSTRAP_ADMIN_EMAILS.has(authUser.email);
  const [adminMarker, callerMember] = await Promise.all([
    isBootstrapAdmin ? Promise.resolve(null) : fetchFirestoreDoc(`admins/${authUser.uid}`, token),
    getCachedMemberDoc(authUser.uid, token),
  ]);

  const isAdmin = isBootstrapAdmin || Boolean(adminMarker) || String(callerMember?.role || '') === 'admin';
  const memberStatus = String(callerMember?.status || '').toLowerCase();
  const isApprovedMember =
    String(callerMember?.approvalStatus || '') === 'approved' &&
    memberStatus !== 'banned' &&
    memberStatus !== 'suspended';

  const { eventType, scope, recipientUids, excludeSender, details } = parsed.data;
  if (eventType === 'general_announcement') {
    await handleGeneralAnnouncementNotify(req, res, {
      eventType: 'general_announcement',
      channelId: 'general',
      messageId: details.messageId,
      messageText: details.notes || details.title || '',
    });
    return;
  }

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
      sendJsonResponse(res, 403, {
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
    sendJsonResponse(res, result.ok ? 200 : 502, result);
  } catch (err) {
    console.error('[SAGB /api/send-email-broadcast] Unexpected error:', err);
    sendJsonResponse(res, 500, {
      ok: false,
      sent: 0,
      failed: 0,
      recipientCount: 0,
      skipped: false,
      error: 'حدث خطأ داخلي أثناء إرسال الإشعارات الجماعية.',
    });
  }
}
