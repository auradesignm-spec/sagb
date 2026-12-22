import type {
  ChatChannel,
  ChatChannelId,
  ChatMessageType,
  ChatMute,
  MemberProfile,
} from '../types/sagb';

export const DEFAULT_CHAT_CHANNELS: ChatChannel[] = [
  {
    id: 'general',
    name: 'عام',
    description: 'غرفة التواصل العامة لجميع أعضاء وكالة ساجب المعتمدين.',
    departmentSlug: null,
    sendPermission: 'all',
    allowMedia: true,
    allowLinks: true,
    allowVoiceNotes: true,
    allowStickers: true,
    stickerUploadPermission: 'admins_and_heads',
    locked: false,
    updatedAt: new Date().toISOString(),
    updatedBy: 'system',
  },
  {
    id: 'management',
    name: 'الإدارة',
    description: 'نقاشات خاصة بأعضاء قسم الإدارة والقيادة.',
    departmentSlug: 'management',
    sendPermission: 'all',
    allowMedia: true,
    allowLinks: true,
    allowVoiceNotes: true,
    allowStickers: true,
    stickerUploadPermission: 'admins_only',
    locked: false,
    updatedAt: new Date().toISOString(),
    updatedBy: 'system',
  },
  {
    id: 'planning',
    name: 'التخطيط',
    description: 'تنسيق الجداول الزمنية والمهام اليومية لقسم التخطيط.',
    departmentSlug: 'planning',
    sendPermission: 'all',
    allowMedia: true,
    allowLinks: true,
    allowVoiceNotes: true,
    allowStickers: true,
    stickerUploadPermission: 'admins_and_heads',
    locked: false,
    updatedAt: new Date().toISOString(),
    updatedBy: 'system',
  },
  {
    id: 'ideas',
    name: 'الأفكار',
    description: 'عصف ذهني ومراجعة سريعة للمقترحات الإبداعية.',
    departmentSlug: 'ideas',
    sendPermission: 'all',
    allowMedia: true,
    allowLinks: true,
    allowVoiceNotes: true,
    allowStickers: true,
    stickerUploadPermission: 'admins_and_heads',
    locked: false,
    updatedAt: new Date().toISOString(),
    updatedBy: 'system',
  },
];

const URL_REGEX = /(https?:\/\/[^\s]+|www\.[^\s]+)/i;

export function containsUrl(text: string): boolean {
  return URL_REGEX.test(text);
}

export function isSafeMediaUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function isUserMuted(mute: ChatMute | undefined | null, nowMs = Date.now()): boolean {
  if (!mute) return false;
  if (mute.permanent) return true;
  if (!mute.mutedUntil) return false;
  const untilMs = new Date(mute.mutedUntil).getTime();
  return Number.isFinite(untilMs) && untilMs > nowMs;
}

export function canUserAccessChannel(
  user: MemberProfile | null,
  channelId: ChatChannelId
): boolean {
  if (!user) return false;
  if (user.role === 'admin') return true;
  if (user.approvalStatus !== 'approved') return false;
  if (channelId === 'general') return true;
  return (
    user.departmentIds.includes(channelId) ||
    (Array.isArray(user.assignedDepartments) && user.assignedDepartments.includes(channelId)) ||
    user.headDepartmentIds.includes(channelId)
  );
}

export function isChannelModerator(
  user: MemberProfile | null,
  channelId: ChatChannelId
): boolean {
  if (!user) return false;
  if (user.role === 'admin') return true;
  const isMgrRole =
    user.role === 'head' || user.role === 'department_head' || user.role === 'deputy_head';
  if (channelId === 'general') return isMgrRole;
  return (
    user.headDepartmentIds.includes(channelId) ||
    (isMgrRole &&
      (user.departmentIds.includes(channelId) ||
        (Array.isArray(user.assignedDepartments) && user.assignedDepartments.includes(channelId))))
  );
}

export function canUserSendMessage(params: {
  user: MemberProfile | null;
  channel: ChatChannel;
  mute?: ChatMute | null;
  messageType?: ChatMessageType;
  text?: string;
  nowMs?: number;
}): { allowed: boolean; reason?: string } {
  const { user, channel, mute, messageType = 'text', text = '', nowMs = Date.now() } = params;

  if (!user || !canUserAccessChannel(user, channel.id)) {
    return { allowed: false, reason: 'لا تملك صلاحية الوصول إلى هذه القناة.' };
  }

  // Admins bypass locks, send restrictions, mutes, and content toggles
  if (user.role === 'admin') {
    return { allowed: true };
  }

  if (channel.locked) {
    return { allowed: false, reason: 'هذه القناة مقفلة حالياً من قبل الإدارة.' };
  }

  if (isUserMuted(mute, nowMs)) {
    return {
      allowed: false,
      reason: mute?.permanent
        ? 'تم كتمك بشكل دائم في هذه القناة.'
        : 'تم كتمك مؤقتاً في هذه القناة.',
    };
  }

  const isHead = isChannelModerator(user, channel.id);
  if (channel.sendPermission === 'admins_only') {
    return { allowed: false, reason: 'هذه القناة مخصصة لإعلانات الأدمن فقط.' };
  }
  if (channel.sendPermission === 'admins_and_heads' && !isHead) {
    return { allowed: false, reason: 'الإرسال في هذه القناة متاح للإدارة ومديري الأقسام فقط.' };
  }

  if (messageType === 'media' && !channel.allowMedia) {
    return { allowed: false, reason: 'إرسال الوسائط معطّل حالياً في هذه القناة.' };
  }
  if (messageType === 'voice' && !channel.allowVoiceNotes) {
    return { allowed: false, reason: 'إرسال الرسائل الصوتية معطّل حالياً في هذه القناة.' };
  }
  if (messageType === 'sticker' && !channel.allowStickers) {
    return { allowed: false, reason: 'إرسال الملصقات معطّل حالياً في هذه القناة.' };
  }
  if (!channel.allowLinks && containsUrl(text)) {
    return { allowed: false, reason: 'إرسال الروابط غير مسموح به حالياً في هذه القناة.' };
  }

  return { allowed: true };
}

export function checkMessageRateLimit(
  recentTimestampsMs: number[],
  nowMs = Date.now(),
  maxMessages = 5,
  windowMs = 10_000,
  minCooldownMs = 1_200
): { allowed: boolean; retryAfterMs?: number; reason?: string } {
  const recent = recentTimestampsMs.filter((ts) => nowMs - ts < windowMs);
  const last = recent[recent.length - 1];
  if (last && nowMs - last < minCooldownMs) {
    const retryAfterMs = minCooldownMs - (nowMs - last);
    return {
      allowed: false,
      retryAfterMs,
      reason: 'أنت ترسل بسرعة كبيرة، انتظر لحظة قبل الرسالة التالية.',
    };
  }
  if (recent.length >= maxMessages) {
    const oldest = recent[0];
    const retryAfterMs = Math.max(500, windowMs - (nowMs - oldest));
    return {
      allowed: false,
      retryAfterMs,
      reason: `تجاوزت الحد المسموح (${maxMessages} رسائل خلال ${Math.round(windowMs / 1000)} ثوانٍ).`,
    };
  }
  return { allowed: true };
}

export function extractMentions(text: string): string[] {
  const matches = text.match(/@[a-zA-Z0-9_\u0600-\u06FF]+/g) || [];
  return Array.from(new Set(matches.map((m) => m.slice(1).toLowerCase()))).slice(0, 10);
}

export function resolveMentionRecipients(params: {
  text: string;
  senderId: string;
  members: MemberProfile[];
  channelId: ChatChannelId;
}): string[] {
  const { text, senderId, members, channelId } = params;
  const tokens = extractMentions(text);
  if (tokens.length === 0) return [];

  const eligible = members.filter(
    (m) => m.uid !== senderId && canUserAccessChannel(m, channelId)
  );
  const recipients = new Set<string>();

  for (const token of tokens) {
    if (token === 'everyone' || token === 'الجميع') {
      for (const m of eligible) recipients.add(m.uid);
    } else if (token === 'admin' || token === 'الأدمن' || token === 'ادمن') {
      for (const m of eligible) {
        if (m.role === 'admin') recipients.add(m.uid);
      }
    } else if (token === 'head' || token === 'مدير' || token === 'المديرون') {
      for (const m of eligible) {
        if (isChannelModerator(m, channelId)) recipients.add(m.uid);
      }
    } else {
      for (const m of eligible) {
        const firstWord = m.displayName.trim().split(/\s+/)[0]?.toLowerCase() || '';
        const compact = m.displayName.replace(/\s+/g, '').toLowerCase();
        if (firstWord === token || compact === token || m.uid.toLowerCase() === token) {
          recipients.add(m.uid);
        }
      }
    }
  }

  return Array.from(recipients).slice(0, 20);
}

export interface SeenReader {
  uid: string;
  displayName: string;
  role: MemberProfile['role'];
  photoURL?: string;
}

export interface SeenReceiptsResult {
  readersByMessage: Record<string, SeenReader[]>;
  inlineAvatarsByMessage: Record<string, SeenReader[]>;
}

/**
 * Computes Instagram-style seen receipts for a chronological message list:
 * - readersByMessage: everyone who read a message (excluding its author).
 * - inlineAvatarsByMessage: places each reader's mini avatar ONLY beneath
 *   the latest non-deleted message they have seen (excluding currentUserId).
 */
export function computeSeenReceipts(params: {
  messages: Array<{ id: string; authorId: string; readBy: string[]; deleted: boolean; pending?: boolean }>;
  members: MemberProfile[];
  currentUserId: string | null | undefined;
}): SeenReceiptsResult {
  const { messages, members, currentUserId } = params;
  const memberMap = new Map<string, MemberProfile>();
  for (const m of members) memberMap.set(m.uid, m);

  const toReader = (uid: string): SeenReader => {
    const found = memberMap.get(uid);
    if (found) {
      return {
        uid: found.uid,
        displayName: found.displayName,
        role: found.role,
        photoURL: found.photoURL,
      };
    }
    return {
      uid,
      displayName: 'عضو ساجب',
      role: 'member',
    };
  };

  const readersByMessage: Record<string, SeenReader[]> = {};
  const latestMessageIdByReader = new Map<string, string>();

  for (const msg of messages) {
    if (msg.deleted || msg.pending) continue;
    const uniqueReaders = Array.from(new Set(msg.readBy.filter((uid) => uid && uid !== msg.authorId)));
    if (uniqueReaders.length === 0) continue;

    readersByMessage[msg.id] = uniqueReaders.map(toReader);

    for (const uid of uniqueReaders) {
      if (currentUserId && uid === currentUserId) continue;
      latestMessageIdByReader.set(uid, msg.id);
    }
  }

  const inlineAvatarsByMessage: Record<string, SeenReader[]> = {};
  for (const [uid, msgId] of latestMessageIdByReader.entries()) {
    if (!inlineAvatarsByMessage[msgId]) inlineAvatarsByMessage[msgId] = [];
    inlineAvatarsByMessage[msgId].push(toReader(uid));
  }

  return { readersByMessage, inlineAvatarsByMessage };
}
