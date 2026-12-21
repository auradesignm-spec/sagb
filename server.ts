import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { z } from 'zod';
import { STICKER_MAX_BYTES, validateStickerBuffer } from './src/lib/stickers.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const firebaseConfigPath = path.join(__dirname, 'firebase-applet-config.json');
const firebaseConfig = JSON.parse(fs.readFileSync(firebaseConfigPath, 'utf8')) as {
  projectId: string;
  apiKey: string;
  firestoreDatabaseId: string;
};

const UPLOAD_DIR = path.join(__dirname, '.uploads', 'stickers');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

const uploadBodySchema = z.object({
  channelId: z.enum(['general', 'management', 'planning', 'ideas']),
  packId: z.enum(['sagb-brand', 'reactions', 'campaigns']),
  label: z.string().trim().min(1).max(60),
  dataBase64: z.string().min(16).max(1_000_000),
});

interface VerifiedAuthUser {
  uid: string;
  email: string;
  emailVerified: boolean;
}

async function verifyFirebaseIdToken(idToken: string): Promise<VerifiedAuthUser | null> {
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
    return {
      uid: u.localId,
      email: (u.email || '').toLowerCase(),
      emailVerified: Boolean(u.emailVerified),
    };
  } catch {
    return null;
  }
}

async function fetchFirestoreDoc(docPath: string, idToken: string): Promise<Record<string, unknown> | null> {
  const url = `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/${firebaseConfig.firestoreDatabaseId}/documents/${docPath}`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${idToken}` },
  });
  if (!res.ok) return null;
  const json = (await res.json()) as { fields?: Record<string, Record<string, unknown>> };
  if (!json.fields) return null;
  const out: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(json.fields)) {
    if ('stringValue' in val) out[key] = val.stringValue;
    else if ('booleanValue' in val) out[key] = val.booleanValue;
    else if ('integerValue' in val) out[key] = Number(val.integerValue);
    else if ('arrayValue' in val) {
      const arr = val.arrayValue as { values?: Array<{ stringValue?: string }> };
      out[key] = (arr.values || []).map((v) => v.stringValue).filter(Boolean);
    }
  }
  return out;
}

const app = express();
app.disable('x-powered-by');
app.use((_req, res, next) => {
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  next();
});

// Serve validated custom stickers with strict MIME, nosniff, and CDN-ready immutable caching
app.get('/api/stickers/file/:filename', (req, res) => {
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

// Server-side validated sticker upload endpoint
app.post('/api/stickers/upload', express.json({ limit: '1mb' }), async (req, res) => {
  try {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!token) {
      res.status(401).json({ error: 'يلزم تسجيل الدخول لرفع الملصقات.' });
      return;
    }

    const authUser = await verifyFirebaseIdToken(token);
    if (!authUser) {
      res.status(401).json({ error: 'جلسة الدخول غير صالحة أو منتهية.' });
      return;
    }

    const parsed = uploadBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'بيانات الرفع غير صالحة.' });
      return;
    }

    const { channelId, dataBase64 } = parsed.data;

    // Enforce channel & RBAC permissions server-side against Firestore
    const [memberDoc, channelDoc] = await Promise.all([
      fetchFirestoreDoc(`members/${authUser.uid}`, token),
      fetchFirestoreDoc(`chat_channels/${channelId}`, token),
    ]);

    const isBootstrapAdmin =
      authUser.emailVerified && authUser.email === 'auradesignm@gmail.com';
    const role = isBootstrapAdmin ? 'admin' : String(memberDoc?.role || 'member');
    const approvalStatus = isBootstrapAdmin
      ? 'approved'
      : String(memberDoc?.approvalStatus || 'pending');
    const headDepts = Array.isArray(memberDoc?.headDepartmentIds)
      ? (memberDoc?.headDepartmentIds as string[])
      : [];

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
      const isHead =
        channelId === 'general' ? role === 'head' : headDepts.includes(channelId);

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

    const storageName = `${crypto.randomUUID()}.${inspection.extension}`;
    const destPath = path.join(UPLOAD_DIR, storageName);
    await fs.promises.writeFile(destPath, buffer);

    res.status(201).json({
      url: `/api/stickers/file/${storageName}`,
      mimeType: inspection.mimeType,
      width: inspection.width,
      height: inspection.height,
      sizeBytes: inspection.sizeBytes,
    });
  } catch (err) {
    console.error('Sticker upload error:', err);
    res.status(500).json({ error: 'تعذّر حفظ الملصق على الخادم.' });
  }
});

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
