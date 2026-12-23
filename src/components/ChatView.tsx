import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  startAfter,
  Timestamp,
  updateDoc,
  writeBatch,
  type DocumentData,
  type QueryDocumentSnapshot,
} from 'firebase/firestore';
import {
  Building2,
  CalendarClock,
  CheckCheck,
  ExternalLink,
  Eye,
  Hash,
  Image as ImageIcon,
  Lightbulb,
  Link2,
  Lock,
  Mail,
  Megaphone,
  MessageSquare,
  Mic,
  Pin,
  PinOff,
  Reply,
  Send,
  Settings2,
  ShieldAlert,
  Square,
  Sticker,
  Trash2,
  Unlock,
  VolumeX,
  X,
} from 'lucide-react';
import { usePortal } from '../context/PortalContext';
import {
  canUserAccessChannel,
  canUserSendMessage,
  checkMessageRateLimit,
  computeSeenReceipts,
  DEFAULT_CHAT_CHANNELS,
  extractMentions,
  isChannelModerator,
  isSafeMediaUrl,
  isUserMuted,
  resolveMentionRecipients,
  type SeenReader,
} from '../lib/chat';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  diagnoseSendError,
  isTransientFirestoreError,
  loadChatDraft,
  saveChatDraft,
} from '../lib/ideaDrafts';
import { createEphemeralTypingBus } from '../lib/ephemeralPresence';
import { usePageVisible } from '../hooks/useQuotaGuards';
import { dispatchNotificationEvent } from '../lib/notifications';
import {
  dispatchTransactionalEmailBroadcast,
  notifyGeneralAnnouncement,
} from '../lib/transactionalEmail';
import { getCached, invalidateCache, setCached } from '../lib/queryCache';
import {
  registerListener,
  trackCacheHit,
  trackDelete,
  trackRead,
  trackSkippedNoOp,
  trackWrite,
} from '../lib/quotaTelemetry';
import {
  formatPortalDateTime,
  pickText,
  roleLabel,
  useLang,
  type LangMode,
} from '../lib/i18n';
import { generateSafeId } from '../lib/rbac';
import { isSafeStickerUrl } from '../lib/stickers';
import {
  chatChannelSettingsSchema,
  chatMessageSchema,
  chatMuteSchema,
  sanitizePlainText,
} from '../lib/validation';
import type {
  ChatChannel,
  ChatChannelId,
  ChatMessage,
  ChatMessageType,
  ChatMute,
  ChatReplyRef,
  ChatSendPermission,
  ChatTypingUser,
  CustomSticker,
  MemberProfile,
  StickerItem,
  StickerPackId,
  StickerUploadPermission,
} from '../types/sagb';
import { buildMemberByUidMap } from '../lib/memberIdentity';
import { AccessLockedView } from './AccessLockedView';
import { AvatarWithFlame } from './AvatarWithFlame';
import { MaroonBadgeStrip } from './MemberIdentityRow';
import { StickerPicker } from './StickerPicker';

function tsToIso(val: unknown): string {
  if (val && typeof val === 'object' && 'toDate' in val && typeof (val as { toDate: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

function formatDuration(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function channelIcon(id: ChatChannelId) {
  switch (id) {
    case 'general':
      return Hash;
    case 'management':
      return Building2;
    case 'planning':
      return CalendarClock;
    case 'ideas':
      return Lightbulb;
  }
}

function channelCopy(ch: ChatChannel, lang: LangMode): { name: string; description: string } {
  if (lang !== 'en') return { name: ch.name, description: ch.description };
  const map: Record<ChatChannelId, { name: string; description: string }> = {
    general: {
      name: 'General',
      description: 'Agency-wide announcements and daily coordination',
    },
    management: {
      name: 'Management',
      description: 'Executive decisions and operational updates',
    },
    planning: {
      name: 'Planning',
      description: 'Timelines, campaigns, and task alignment',
    },
    ideas: {
      name: 'Ideas',
      description: 'Creative brainstorming and idea feedback',
    },
  };
  return map[ch.id] || { name: ch.name, description: ch.description };
}

function permissionLabel(perm: ChatSendPermission, lang: LangMode): string {
  if (lang === 'en') {
    switch (perm) {
      case 'all':
        return 'Everyone';
      case 'admins_and_heads':
        return 'Admins & Dept Heads';
      case 'admins_only':
        return 'Admin Announcements Only';
    }
  }
  switch (perm) {
    case 'all':
      return 'الجميع';
    case 'admins_and_heads':
      return 'الإدارة والمديرون';
    case 'admins_only':
      return 'إعلانات الأدمن فقط';
  }
}

function renderMessageText(text: string): React.ReactNode {
  const parts = text.split(/(@[a-zA-Z0-9_\u0600-\u06FF]+|https?:\/\/[^\s]+)/g);
  return parts.map((part, idx) => {
    if (!part) return null;
    if (part.startsWith('@')) {
      return (
        <span
          key={idx}
          className="inline-block px-1 rounded bg-[#630404]/15 text-[#C94444] font-semibold"
        >
          {part}
        </span>
      );
    }
    if (/^https?:\/\//i.test(part) && isSafeMediaUrl(part)) {
      return (
        <a
          key={idx}
          href={part}
          target="_blank"
          rel="noopener noreferrer"
          className="underline decoration-white/30 hover:decoration-[#8A0B0B] text-red-300 hover:text-red-200 break-all"
        >
          {part}
        </a>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

const VOICE_BARS = [35, 65, 45, 85, 55, 95, 40, 75, 60, 90, 50, 70, 35, 80, 55, 65, 45, 75];
const CHAT_INITIAL_WINDOW = 30;
const CHAT_HISTORY_PAGE_SIZE = 25;
const STICKER_CACHE_KEY = 'custom_stickers';
const STICKER_CACHE_TTL_MS = 30 * 60 * 1000;

function mapChatMessageDoc(d: QueryDocumentSnapshot<DocumentData>, fallbackChannel: ChatChannelId): ChatMessage {
  const data = d.data();
  return {
    id: String(data.id || d.id),
    channelId: (data.channelId as ChatChannelId) || fallbackChannel,
    authorId: String(data.authorId || ''),
    authorName: String(data.authorName || 'عضو ساجب'),
    authorRole: (data.authorRole as ChatMessage['authorRole']) || 'member',
    authorPhotoURL:
      typeof data.authorPhotoURL === 'string' && data.authorPhotoURL ? data.authorPhotoURL : undefined,
    type: (data.type as ChatMessageType) || 'text',
    text: String(data.text || ''),
    mediaUrl: typeof data.mediaUrl === 'string' ? data.mediaUrl : undefined,
    mediaName: typeof data.mediaName === 'string' ? data.mediaName : undefined,
    voiceDurationSec: typeof data.voiceDurationSec === 'number' ? data.voiceDurationSec : undefined,
    stickerUrl: typeof data.stickerUrl === 'string' ? data.stickerUrl : undefined,
    stickerLabel: typeof data.stickerLabel === 'string' ? data.stickerLabel : undefined,
    stickerPackId: (data.stickerPackId as StickerPackId | undefined) || undefined,
    replyTo: data.replyTo && typeof data.replyTo === 'object' ? (data.replyTo as ChatReplyRef) : null,
    mentions: Array.isArray(data.mentions) ? (data.mentions as string[]) : [],
    pinned: Boolean(data.pinned),
    deleted: Boolean(data.deleted),
    readBy: Array.isArray(data.readBy) ? (data.readBy as string[]) : [],
    createdAt: tsToIso(data.createdAt),
    updatedAt: tsToIso(data.updatedAt),
  };
}

const MediaBubble: React.FC<{ url: string; name?: string }> = ({ url, name }) => {
  const lang = useLang();
  const [imgFailed, setImgFailed] = useState(false);
  if (!isSafeMediaUrl(url)) return null;

  return (
    <div className="mt-2 w-full max-w-[360px]">
      {!imgFailed ? (
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="block rounded-lg overflow-hidden border border-white/[0.1] bg-[#0B0B0E] hover:border-[#630404]/45 transition-colors"
        >
          <img
            src={url}
            alt={name || pickText(lang, 'وسائط مرفقة', 'Attached media')}
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="w-full max-h-[260px] object-cover"
          />
          {name && (
            <div className="px-3 py-2 text-xs text-[#A1A1AA] truncate border-t border-white/[0.06]">
              {name}
            </div>
          )}
        </a>
      ) : (
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg bg-[#0F0F13] border border-white/[0.1] hover:border-[#630404]/45 transition-colors"
        >
          <span className="flex items-center gap-2.5 min-w-0">
            <Link2 className="w-4 h-4 text-[#8A0B0B] shrink-0" />
            <span className="text-sm text-zinc-200 truncate">{name || url}</span>
          </span>
          <ExternalLink className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
        </a>
      )}
    </div>
  );
};

const MiniSeenAvatar: React.FC<{ reader: SeenReader }> = ({ reader }) => {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [reader.photoURL]);

  const initials =
    reader.displayName
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 1)
      .map((p) => p[0])
      .join('') || 'س';

  return (
    <span
      title={reader.displayName}
      className="w-[18px] h-[18px] rounded-full overflow-hidden ring-2 ring-[#14141A] bg-[#1F1F28] flex items-center justify-center text-[9px] font-bold text-white shrink-0 select-none"
    >
      {reader.photoURL && !failed ? (
        <img
          src={reader.photoURL}
          alt={reader.displayName}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="w-full h-full object-cover object-top"
        />
      ) : (
        <span className="bg-gradient-to-br from-[#630404]/45 to-zinc-800 w-full h-full flex items-center justify-center">
          {initials}
        </span>
      )}
    </span>
  );
};

export const ChatView: React.FC = () => {
  const { currentUser, members, showToast } = usePortal();
  const lang = useLang();
  const isEn = lang === 'en';
  const pageVisible = usePageVisible();
  const memberByUid = useMemo(() => buildMemberByUidMap(members), [members]);
  const [seenModalMsgId, setSeenModalMsgId] = useState<string | null>(null);

  const [channelsMap, setChannelsMap] = useState<Record<ChatChannelId, ChatChannel>>(() => {
    const map = {} as Record<ChatChannelId, ChatChannel>;
    for (const c of DEFAULT_CHAT_CHANNELS) map[c.id] = c;
    return map;
  });
  const [activeChannelId, setActiveChannelId] = useState<ChatChannelId>('general');
  const [mobileChannelsOpen, setMobileChannelsOpen] = useState(false);
  const [controlsOpen, setControlsOpen] = useState(false);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [olderMessages, setOlderMessages] = useState<ChatMessage[]>([]);
  const [hasMoreHistory, setHasMoreHistory] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [messagesLoading, setMessagesLoading] = useState(true);
  const [pendingMessages, setPendingMessages] = useState<ChatMessage[]>([]);
  const [mutes, setMutes] = useState<ChatMute[]>([]);
  const [myMute, setMyMute] = useState<ChatMute | null>(null);
  const [typingUsers, setTypingUsers] = useState<ChatTypingUser[]>([]);
  const [customStickers, setCustomStickers] = useState<CustomSticker[]>([]);

  // Composer state
  const [draft, setDraft] = useState('');
  const [replyTo, setReplyTo] = useState<ChatReplyRef | null>(null);
  const [mediaOpen, setMediaOpen] = useState(false);
  const [stickerOpen, setStickerOpen] = useState(false);
  const [mediaUrl, setMediaUrl] = useState('');
  const [mediaName, setMediaName] = useState('');
  const [voiceActive, setVoiceActive] = useState(false);
  const [voiceSeconds, setVoiceSeconds] = useState(0);
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [notifyGeneralEmail, setNotifyGeneralEmail] = useState(false);
  const [sending, setSending] = useState(false);
  const [launchPlaneIds, setLaunchPlaneIds] = useState<number[]>([]);
  const planeSeqRef = useRef(0);
  const planeTimersRef = useRef<number[]>([]);

  // Mute form state (Moderator Drawer)
  const [muteTargetUid, setMuteTargetUid] = useState('');
  const [muteDuration, setMuteDuration] = useState<'15m' | '1h' | '24h' | 'permanent'>('1h');
  const [muteReason, setMuteReason] = useState('');
  const [savingSettings, setSavingSettings] = useState(false);

  const endRef = useRef<HTMLDivElement | null>(null);
  const messagesScrollRef = useRef<HTMLDivElement | null>(null);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);
  const recentSentRef = useRef<number[]>([]);
  const markedReadRef = useRef<Set<string>>(new Set());
  const readReceiptTimerRef = useRef<number | null>(null);
  const oldestDocRef = useRef<QueryDocumentSnapshot<DocumentData> | null>(null);
  const typingBusRef = useRef<ReturnType<typeof createEphemeralTypingBus> | null>(null);

  useEffect(() => {
    const timers = planeTimersRef.current;
    return () => {
      timers.forEach((t) => window.clearTimeout(t));
    };
  }, []);

  const triggerPlaneLaunch = useCallback(() => {
    const id = ++planeSeqRef.current;
    setLaunchPlaneIds((prev) => [...prev.slice(-3), id]);
    const timer = window.setTimeout(() => {
      setLaunchPlaneIds((prev) => prev.filter((item) => item !== id));
      planeTimersRef.current = planeTimersRef.current.filter((t) => t !== timer);
    }, 820);
    planeTimersRef.current.push(timer);
  }, []);
  const voiceTimerRef = useRef<number | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const bootstrappedChannelsRef = useRef<Set<ChatChannelId>>(new Set());

  const activeChannel = channelsMap[activeChannelId] || DEFAULT_CHAT_CHANNELS[0];
  const isModerator = isChannelModerator(currentUser, activeChannelId);
  const isAdmin = currentUser?.role === 'admin';

  // Auto-enable email broadcast toggle only in General channel announcement mode (admins_only)
  useEffect(() => {
    setNotifyGeneralEmail(
      activeChannelId === 'general' && activeChannel.sendPermission === 'admins_only'
    );
  }, [activeChannelId, activeChannel.sendPermission]);

  const userId = currentUser?.uid || '';
  const userRole = currentUser?.role || 'member';
  const userApproval = currentUser?.approvalStatus || 'pending';
  const isApproved = userApproval === 'approved' || userRole === 'admin';
  const canAccessActive = Boolean(currentUser && canUserAccessChannel(currentUser, activeChannelId));

  // Ensure active channel stays valid if permissions change
  useEffect(() => {
    if (currentUser && !canUserAccessChannel(currentUser, activeChannelId)) {
      setActiveChannelId('general');
    }
  }, [activeChannelId, currentUser]);

  // Scoped listener on ACTIVE channel metadata doc only (never lists restricted department channels)
  useEffect(() => {
    if (!userId || !isApproved || !canAccessActive || !pageVisible) return;
    const stopTrack = registerListener(`chat_channel:${activeChannelId}`, 'chat');
    const unsub = onSnapshot(
      doc(db, 'chat_channels', activeChannelId),
      (snap) => {
        trackRead(1, `chat_channels/${activeChannelId}`);
        const base =
          DEFAULT_CHAT_CHANNELS.find((c) => c.id === activeChannelId) || DEFAULT_CHAT_CHANNELS[0];
        if (!snap.exists()) {
          if (userRole === 'admin' && !bootstrappedChannelsRef.current.has(activeChannelId)) {
            bootstrappedChannelsRef.current.add(activeChannelId);
            setDoc(doc(db, 'chat_channels', base.id), {
              id: base.id,
              name: base.name,
              description: base.description,
              departmentSlug: base.departmentSlug,
              sendPermission: base.sendPermission,
              allowMedia: base.allowMedia,
              allowLinks: base.allowLinks,
              allowVoiceNotes: base.allowVoiceNotes,
              allowStickers: base.allowStickers,
              stickerUploadPermission: base.stickerUploadPermission,
              locked: base.locked,
              updatedAt: serverTimestamp(),
              updatedBy: userId,
            })
              .then(() => trackWrite(1))
              .catch(() => {
                bootstrappedChannelsRef.current.delete(activeChannelId);
              });
          }
          return;
        }
        const data = snap.data();
        setChannelsMap((prev) => ({
          ...prev,
          [activeChannelId]: {
            ...base,
            name: String(data.name || base.name),
            description: String(data.description || base.description),
            sendPermission: (data.sendPermission as ChatSendPermission) || 'all',
            allowMedia: Boolean(data.allowMedia),
            allowLinks: Boolean(data.allowLinks),
            allowVoiceNotes: Boolean(data.allowVoiceNotes),
            allowStickers: typeof data.allowStickers === 'boolean' ? data.allowStickers : true,
            stickerUploadPermission:
              (data.stickerUploadPermission as StickerUploadPermission) ||
              base.stickerUploadPermission,
            locked: Boolean(data.locked),
            updatedAt: tsToIso(data.updatedAt),
            updatedBy: String(data.updatedBy || 'system'),
          },
        }));
      },
      (err) => {
        handleFirestoreError(err, OperationType.GET, `chat_channels/${activeChannelId}`);
      }
    );
    return () => {
      unsub();
      stopTrack();
    };
  }, [activeChannelId, canAccessActive, isApproved, pageVisible, userId, userRole]);

  // TTL-cached one-time fetch for custom stickers (eliminates live pack-catalog re-downloads)
  const loadCustomStickers = useCallback(async (force = false) => {
    if (!userId || !isApproved) return;
    if (!force) {
      const cached = getCached<CustomSticker[]>(STICKER_CACHE_KEY, { persist: true });
      if (cached) {
        trackCacheHit(1);
        setCustomStickers(cached);
        return;
      }
    }
    try {
      const snap = await getDocs(
        query(collection(db, 'custom_stickers'), orderBy('createdAt', 'desc'), limit(50))
      );
      trackRead(snap.size || 1, 'custom_stickers');
      const list: CustomSticker[] = snap.docs
        .map((d) => {
          const data = d.data();
          return {
            id: String(data.id || d.id),
            packId: (data.packId as StickerPackId) || 'sagb-brand',
            label: String(data.label || 'ملصق مخصص'),
            url: String(data.url || ''),
            mimeType: (data.mimeType as 'image/png' | 'image/webp') || 'image/png',
            width: typeof data.width === 'number' ? data.width : 256,
            height: typeof data.height === 'number' ? data.height : 256,
            sizeBytes: typeof data.sizeBytes === 'number' ? data.sizeBytes : 0,
            uploadedBy: String(data.uploadedBy || ''),
            uploadedByName: String(data.uploadedByName || 'عضو'),
            createdAt: tsToIso(data.createdAt),
          };
        })
        .filter((s) => isSafeStickerUrl(s.url));
      setCustomStickers(list);
      setCached(STICKER_CACHE_KEY, list, STICKER_CACHE_TTL_MS, { persist: true });
    } catch {
      setCustomStickers([]);
    }
  }, [isApproved, userId]);

  useEffect(() => {
    void loadCustomStickers(false);
  }, [loadCustomStickers]);

  // Listen to latest 30 messages in active channel (pauses when tab hidden)
  useEffect(() => {
    if (!userId || !canAccessActive || !pageVisible) return;
    setMessagesLoading(true);
    setPendingMessages([]);
    setOlderMessages([]);
    setHasMoreHistory(false);
    oldestDocRef.current = null;
    setReplyTo(null);
    setMediaOpen(false);
    setStickerOpen(false);
    markedReadRef.current = new Set();

    const stopTrack = registerListener(`chat_messages:${activeChannelId}`, 'chat');
    const msgQuery = query(
      collection(db, 'chat_channels', activeChannelId, 'messages'),
      orderBy('createdAt', 'desc'),
      limit(CHAT_INITIAL_WINDOW)
    );

    const unsub = onSnapshot(
      msgQuery,
      (snap) => {
        trackRead(snap.docChanges().length || snap.size, `messages/${activeChannelId}`);
        if (snap.docs.length > 0 && !oldestDocRef.current) {
          oldestDocRef.current = snap.docs[snap.docs.length - 1];
          setHasMoreHistory(snap.docs.length >= CHAT_INITIAL_WINDOW);
        }
        const list: ChatMessage[] = snap.docs
          .map((d) => mapChatMessageDoc(d, activeChannelId))
          .reverse();

        setMessages(list);
        setMessagesLoading(false);
        const serverIds = new Set(list.map((m) => m.id));
        setPendingMessages((prev) => prev.filter((p) => !serverIds.has(p.id)));
      },
      (err) => {
        setMessagesLoading(false);
        handleFirestoreError(err, OperationType.LIST, `chat_channels/${activeChannelId}/messages`);
      }
    );

    return () => {
      unsub();
      stopTrack();
    };
  }, [activeChannelId, canAccessActive, pageVisible, userId]);

  // Cursor-paginated "load older messages" (one-time fetch, never widens live listener)
  const handleLoadOlderMessages = useCallback(async () => {
    if (!oldestDocRef.current || loadingOlder || !hasMoreHistory) return;
    setLoadingOlder(true);
    try {
      const olderQuery = query(
        collection(db, 'chat_channels', activeChannelId, 'messages'),
        orderBy('createdAt', 'desc'),
        startAfter(oldestDocRef.current),
        limit(CHAT_HISTORY_PAGE_SIZE)
      );
      const snap = await getDocs(olderQuery);
      trackRead(snap.size || 1, `messages_history/${activeChannelId}`);
      if (snap.empty) {
        setHasMoreHistory(false);
        return;
      }
      oldestDocRef.current = snap.docs[snap.docs.length - 1];
      setHasMoreHistory(snap.docs.length >= CHAT_HISTORY_PAGE_SIZE);
      const fetched = snap.docs.map((d) => mapChatMessageDoc(d, activeChannelId)).reverse();
      setOlderMessages((prev) => {
        const seen = new Set(prev.map((m) => m.id));
        return [...fetched.filter((m) => !seen.has(m.id)), ...prev];
      });
    } catch {
      showToast(pickText(lang, 'تعذّر تحميل الرسائل الأقدم.', 'Could not load older messages.'), 'error');
    } finally {
      setLoadingOlder(false);
    }
  }, [activeChannelId, hasMoreHistory, lang, loadingOlder, showToast]);

  // Listen to mute status (scoped to own doc for members; moderator list only when drawer open or channel moderator)
  useEffect(() => {
    if (!userId || !canAccessActive || !pageVisible) return;

    if (isModerator && controlsOpen) {
      const stopTrack = registerListener(`chat_mutes:${activeChannelId}`, 'chat');
      const unsub = onSnapshot(
        query(collection(db, 'chat_channels', activeChannelId, 'mutes'), limit(30)),
        (snap) => {
          trackRead(snap.docChanges().length || snap.size, `mutes/${activeChannelId}`);
          const list: ChatMute[] = snap.docs.map((d) => {
            const data = d.data();
            return {
              uid: String(data.uid || d.id),
              targetName: String(data.targetName || 'عضو'),
              reason: String(data.reason || ''),
              mutedBy: String(data.mutedBy || ''),
              permanent: Boolean(data.permanent),
              mutedUntil: data.mutedUntil ? tsToIso(data.mutedUntil) : null,
              createdAt: tsToIso(data.createdAt),
            };
          });
          setMutes(list);
          setMyMute(list.find((m) => m.uid === userId) || null);
        },
        () => {
          setMutes([]);
        }
      );
      return () => {
        unsub();
        stopTrack();
      };
    }

    // Regular members (and moderators with drawer closed) only watch their own mute doc (1 read!)
    const stopTrack = registerListener(`chat_my_mute:${activeChannelId}`, 'chat');
    const unsub = onSnapshot(
      doc(db, 'chat_channels', activeChannelId, 'mutes', userId),
      (snap) => {
        trackRead(1, `my_mute/${activeChannelId}`);
        if (!snap.exists()) {
          setMyMute(null);
          return;
        }
        const data = snap.data();
        setMyMute({
          uid: String(data.uid || userId),
          targetName: String(data.targetName || 'عضو'),
          reason: String(data.reason || ''),
          mutedBy: String(data.mutedBy || ''),
          permanent: Boolean(data.permanent),
          mutedUntil: data.mutedUntil ? tsToIso(data.mutedUntil) : null,
          createdAt: tsToIso(data.createdAt),
        });
      },
      () => {
        setMyMute(null);
      }
    );
    return () => {
      unsub();
      stopTrack();
    };
  }, [activeChannelId, canAccessActive, controlsOpen, isModerator, pageVisible, userId]);

  // Zero-DB ephemeral typing indicators via BroadcastChannel (0 Firestore reads/writes)
  useEffect(() => {
    if (!userId || !canAccessActive) return;
    const bus = createEphemeralTypingBus(activeChannelId, (list) => {
      setTypingUsers(list.filter((t) => t.uid !== userId));
    });
    typingBusRef.current = bus;
    return () => {
      bus.sendStop(userId);
      bus.dispose();
      typingBusRef.current = null;
      setTypingUsers([]);
    };
  }, [activeChannelId, canAccessActive, userId]);

  // Only run mute-expiry clock tick when a temporary mute is actually active
  const [clockNow, setClockNow] = useState(() => Date.now());
  const hasTimedMute = useMemo(
    () =>
      Boolean(myMute && !myMute.permanent && myMute.mutedUntil) ||
      mutes.some((m) => !m.permanent && m.mutedUntil),
    [mutes, myMute]
  );
  useEffect(() => {
    if (!hasTimedMute || !pageVisible) return;
    const id = window.setInterval(() => setClockNow(Date.now()), 15_000);
    return () => window.clearInterval(id);
  }, [hasTimedMute, pageVisible]);

  const activeTyping = typingUsers;

  const displayedMessages = useMemo(() => {
    const liveIds = new Set(messages.map((m) => m.id));
    const uniqueOlder = olderMessages.filter((m) => !liveIds.has(m.id));
    const allIds = new Set([...uniqueOlder.map((m) => m.id), ...messages.map((m) => m.id)]);
    return [...uniqueOlder, ...messages, ...pendingMessages.filter((p) => !allIds.has(p.id))];
  }, [messages, olderMessages, pendingMessages]);

  const pinnedMessages = useMemo(
    () => messages.filter((m) => m.pinned && !m.deleted),
    [messages]
  );

  const seenReceipts = useMemo(
    () =>
      computeSeenReceipts({
        messages: displayedMessages,
        members,
        currentUserId: userId || undefined,
      }),
    [displayedMessages, members, userId]
  );

  const activeSeenReaders = seenModalMsgId
    ? seenReceipts.readersByMessage[seenModalMsgId] || []
    : [];

  // Auto-scroll only on new live message or channel switch (not when prepending history)
  const lastLiveMsgId = messages[messages.length - 1]?.id || pendingMessages[pendingMessages.length - 1]?.id;
  useEffect(() => {
    const el = messagesScrollRef.current;
    if (el && !loadingOlder) {
      el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
    }
  }, [lastLiveMsgId, activeChannelId, loadingOlder]);

  // Batched, debounced read-receipt updates (single writeBatch, max 5 unread, visible tab only)
  useEffect(() => {
    if (!userId || !pageVisible) return;
    const unread = messages
      .filter(
        (m) =>
          !m.deleted &&
          m.authorId !== userId &&
          m.readBy.length < 50 &&
          !m.readBy.includes(userId) &&
          !markedReadRef.current.has(m.id)
      )
      .slice(-5);

    if (unread.length === 0) return;
    if (readReceiptTimerRef.current) window.clearTimeout(readReceiptTimerRef.current);

    readReceiptTimerRef.current = window.setTimeout(() => {
      const toMark = unread.filter((m) => !markedReadRef.current.has(m.id));
      if (toMark.length === 0) return;
      const batch = writeBatch(db);
      for (const m of toMark) {
        markedReadRef.current.add(m.id);
        batch.update(doc(db, 'chat_channels', activeChannelId, 'messages', m.id), {
          readBy: arrayUnion(userId),
          updatedAt: serverTimestamp(),
        });
      }
      batch
        .commit()
        .then(() => trackWrite(toMark.length))
        .catch(() => {
          for (const m of toMark) markedReadRef.current.delete(m.id);
        });
    }, 1200);

    return () => {
      if (readReceiptTimerRef.current) {
        window.clearTimeout(readReceiptTimerRef.current);
        readReceiptTimerRef.current = null;
      }
    };
  }, [activeChannelId, messages, pageVisible, userId]);

  const eligibleMembers = useMemo<MemberProfile[]>(
    () => members.filter((m) => m.approvalStatus === 'approved' && canUserAccessChannel(m, activeChannelId)),
    [activeChannelId, members]
  );

  const muteCandidates = useMemo(
    () => eligibleMembers.filter((m) => m.role !== 'admin' && m.uid !== currentUser?.uid),
    [currentUser?.uid, eligibleMembers]
  );

  const sendStatus = useMemo(
    () =>
      canUserSendMessage({
        user: currentUser,
        channel: activeChannel,
        mute: myMute,
        nowMs: clockNow,
        lang,
      }),
    [activeChannel, clockNow, currentUser, lang, myMute]
  );

  const activeMutes = useMemo(
    () => mutes.filter((m) => isUserMuted(m, clockNow)),
    [clockNow, mutes]
  );

  // Clean up voice timer/recorder on unmount
  const stopVoiceRecording = useCallback(() => {
    if (voiceTimerRef.current) {
      window.clearInterval(voiceTimerRef.current);
      voiceTimerRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
      mediaRecorderRef.current.stream.getTracks().forEach((tr) => tr.stop());
    }
    mediaRecorderRef.current = null;
    setVoiceActive(false);
  }, []);

  useEffect(() => {
    return () => {
      stopVoiceRecording();
    };
  }, [stopVoiceRecording]);

  const emitTypingPing = useCallback(() => {
    if (!currentUser || !sendStatus.allowed) return;
    typingBusRef.current?.sendTyping(currentUser.uid, currentUser.displayName);
  }, [currentUser, sendStatus.allowed]);

  const clearTypingPing = useCallback(() => {
    if (!currentUser) return;
    typingBusRef.current?.sendStop(currentUser.uid);
  }, [currentUser]);

  // Restore per-channel draft from localStorage so unsent messages survive refresh or channel switch
  useEffect(() => {
    if (!userId) return;
    const saved = loadChatDraft(userId, activeChannelId);
    setDraft(saved);
    setMentionQuery(null);
  }, [activeChannelId, userId]);

  const handleDraftChange = (value: string) => {
    setDraft(value);
    if (userId) {
      saveChatDraft(userId, activeChannelId, value);
    }
    const cursorMatch = value.match(/(?:^|\s)@([a-zA-Z0-9_\u0600-\u06FF]*)$/);
    setMentionQuery(cursorMatch ? cursorMatch[1].toLowerCase() : null);
    if (value.trim().length > 0) {
      emitTypingPing();
    } else {
      clearTypingPing();
    }
  };

  const insertMention = (token: string) => {
    const updated = draft.replace(/(^|\s)@[a-zA-Z0-9_\u0600-\u06FF]*$/, `$1@${token} `);
    setDraft(updated);
    if (userId) {
      saveChatDraft(userId, activeChannelId, updated);
    }
    setMentionQuery(null);
    composerRef.current?.focus();
  };

  const mentionSuggestions = useMemo(() => {
    if (mentionQuery === null) return [];
    const roleOptions = [
      { token: 'everyone', label: pickText(lang, 'الجميع (@everyone)', 'Everyone (@everyone)') },
      { token: 'admin', label: pickText(lang, 'الأدمن (@admin)', 'Admins (@admin)') },
      { token: 'head', label: pickText(lang, 'المديرون (@head)', 'Dept Heads (@head)') },
    ];
    const memberOptions = eligibleMembers
      .filter((m) => m.uid !== currentUser?.uid)
      .map((m) => ({
        token: m.displayName.trim().split(/\s+/)[0] || m.displayName,
        label: `${m.displayName} · ${roleLabel(m.role, lang)}`,
      }));
    const all = [...roleOptions, ...memberOptions];
    if (!mentionQuery) return all.slice(0, 6);
    return all
      .filter(
        (opt) =>
          opt.token.toLowerCase().includes(mentionQuery) ||
          opt.label.toLowerCase().includes(mentionQuery)
      )
      .slice(0, 6);
  }, [currentUser?.uid, eligibleMembers, lang, mentionQuery]);

  const dispatchChatNotifications = useCallback(
    async (
      msgText: string,
      messageType: ChatMessageType,
      suppressChatAnnouncementEmail = false
    ) => {
      if (!currentUser) return;
      const snippet = sanitizePlainText(
        msgText ||
          (messageType === 'media'
            ? 'أرسل وسائط جديدة'
            : messageType === 'sticker'
            ? 'أرسل ملصقاً'
            : 'أرسل رسالة صوتية')
      ).slice(0, 120);

      // 1. Mention notifications
      const mentionRecipients = resolveMentionRecipients({
        text: msgText,
        senderId: currentUser.uid,
        members: eligibleMembers,
        channelId: activeChannelId,
      });

      if (mentionRecipients.length > 0) {
        await dispatchNotificationEvent(
          {
            type: 'ON_CHAT_MENTION',
            recipientIds: mentionRecipients,
            title: `إشارة في #${activeChannel.name}`,
            message: `${currentUser.displayName}: ${snippet}`,
            link: 'chat',
          },
          async (items) => {
            const batch = writeBatch(db);
            for (const item of items) {
              batch.set(doc(db, 'notifications', item.id), {
                ...item,
                createdAt: serverTimestamp(),
              });
            }
            try {
              await batch.commit();
            } catch {
              // Non-blocking notification failure
            }
          }
        );

        // Fire-and-forget email notification to mentioned members
        void dispatchTransactionalEmailBroadcast({
          eventType: 'chat_mention',
          scope: 'specific_uids',
          recipientUids: mentionRecipients,
          excludeSender: true,
          details: {
            channelName: activeChannel.name,
            adminName: currentUser.displayName,
            notes: snippet,
            date: new Date().toISOString(),
          },
        });
      }

      // 2. Announcement notifications (Admin posting inside admins_only channel)
      if (currentUser.role === 'admin' && activeChannel.sendPermission === 'admins_only') {
        const alreadyNotified = new Set(mentionRecipients);
        const others = eligibleMembers
          .filter((m) => m.uid !== currentUser.uid && !alreadyNotified.has(m.uid))
          .map((m) => m.uid)
          .slice(0, 40);
        if (others.length > 0) {
          await dispatchNotificationEvent(
            {
              type: 'ON_CHAT_ANNOUNCEMENT',
              recipientIds: others,
              title: `إعلان جديد في #${activeChannel.name}`,
              message: `${currentUser.displayName}: ${snippet}`,
              link: 'chat',
            },
            async (items) => {
              const batch = writeBatch(db);
              for (const item of items) {
                batch.set(doc(db, 'notifications', item.id), {
                  ...item,
                  createdAt: serverTimestamp(),
                });
              }
              try {
                await batch.commit();
              } catch {
                // Non-blocking notification failure
              }
            }
          );

          // Fire-and-forget BCC email broadcast for admin channel announcements
          // (suppressed in #general where the explicit toggle + /api/announcements/notify owns delivery)
          if (!suppressChatAnnouncementEmail) {
            const broadcastScope =
              activeChannelId === 'general'
                ? 'all'
                : activeChannelId === 'management' ||
                  activeChannelId === 'planning' ||
                  activeChannelId === 'ideas'
                ? activeChannelId
                : 'all';
            void dispatchTransactionalEmailBroadcast({
              eventType: 'chat_announcement',
              scope: broadcastScope,
              excludeSender: true,
              details: {
                channelName: activeChannel.name,
                adminName: currentUser.displayName,
                notes: snippet,
                date: new Date().toISOString(),
              },
            });
          }
        }
      }
    },
    [activeChannel.name, activeChannel.sendPermission, activeChannelId, currentUser, eligibleMembers]
  );

  const sendMessage = async (opts: {
    type: ChatMessageType;
    text: string;
    mediaUrl?: string;
    mediaName?: string;
    voiceDurationSec?: number;
    stickerUrl?: string;
    stickerLabel?: string;
    stickerPackId?: StickerPackId;
  }) => {
    if (!currentUser || sending) return;

    const cleanText = sanitizePlainText(opts.text);
    const parsed = chatMessageSchema.safeParse({
      type: opts.type,
      text: cleanText,
      mediaUrl: opts.mediaUrl?.trim() || undefined,
      mediaName: opts.mediaName ? sanitizePlainText(opts.mediaName) : undefined,
      voiceDurationSec: opts.voiceDurationSec,
      stickerUrl: opts.stickerUrl?.trim() || undefined,
      stickerLabel: opts.stickerLabel ? sanitizePlainText(opts.stickerLabel) : undefined,
      stickerPackId: opts.stickerPackId,
    });

    if (!parsed.success) {
      showToast(
        parsed.error.issues[0]?.message ||
          pickText(lang, 'تحقق من محتوى الرسالة', 'Please check your message content'),
        'error'
      );
      return;
    }

    const policyCheck = canUserSendMessage({
      user: currentUser,
      channel: activeChannel,
      mute: myMute,
      messageType: opts.type,
      text: cleanText,
      lang,
    });
    if (!policyCheck.allowed) {
      showToast(
        policyCheck.reason || pickText(lang, 'الإرسال غير متاح حالياً.', 'Sending is currently unavailable.'),
        'error'
      );
      return;
    }

    const nowMs = Date.now();
    const rate = checkMessageRateLimit(recentSentRef.current, nowMs, 5, 10_000, 1_200, lang);
    if (!rate.allowed) {
      showToast(
        rate.reason || pickText(lang, 'انتظر لحظة قبل الإرسال مجدداً.', 'Please wait a moment before sending again.'),
        'error'
      );
      return;
    }

    const activeAuthUser = auth.currentUser;
    if (!activeAuthUser) {
      showToast(
        pickText(
          lang,
          'انتهت جلسة تسجيل الدخول. يرجى إعادة تسجيل الدخول والمحاولة مجدداً.',
          'Your session expired. Please sign in again and retry.'
        ),
        'error'
      );
      return;
    }

    recentSentRef.current = [...recentSentRef.current.filter((t) => nowMs - t < 15_000), nowMs];
    triggerPlaneLaunch();
    const msgId = generateSafeId('msg');
    const safeText = cleanText.slice(0, 2000);
    const shouldNotifyGeneralEmail =
      activeChannelId === 'general' && notifyGeneralEmail && safeText.trim().length > 0;
    const safeAuthorName = sanitizePlainText(currentUser.displayName || '').slice(0, 80) || 'عضو ساجب';
    const safeAuthorPhoto =
      currentUser.photoURL &&
      !currentUser.photoURL.startsWith('data:') &&
      currentUser.photoURL.length <= 500
        ? currentUser.photoURL
        : undefined;
    const mentions = extractMentions(safeText).slice(0, 10);
    const nowIso = new Date().toISOString();

    const optimistic: ChatMessage = {
      id: msgId,
      channelId: activeChannelId,
      authorId: activeAuthUser.uid,
      authorName: safeAuthorName,
      authorRole: currentUser.role,
      authorPhotoURL: currentUser.photoURL,
      type: opts.type,
      text: safeText,
      mediaUrl: parsed.data.mediaUrl,
      mediaName: parsed.data.mediaName?.slice(0, 120),
      voiceDurationSec: parsed.data.voiceDurationSec,
      stickerUrl: parsed.data.stickerUrl,
      stickerLabel: parsed.data.stickerLabel?.slice(0, 80),
      stickerPackId: parsed.data.stickerPackId,
      replyTo: replyTo || null,
      mentions,
      pinned: false,
      deleted: false,
      readBy: [activeAuthUser.uid],
      pending: true,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    // Optimistic UI update
    setPendingMessages((prev) => [...prev, optimistic]);
    setDraft('');
    if (userId) saveChatDraft(userId, activeChannelId, '');
    setReplyTo(null);
    setMentionQuery(null);
    setMediaUrl('');
    setMediaName('');
    setMediaOpen(false);
    setStickerOpen(false);
    clearTypingPing();
    setSending(true);

    const payload: Record<string, unknown> = {
      id: msgId,
      channelId: activeChannelId,
      authorId: activeAuthUser.uid,
      authorName: safeAuthorName,
      authorRole: currentUser.role,
      type: opts.type,
      text: safeText,
      mentions,
      pinned: false,
      deleted: false,
      readBy: [activeAuthUser.uid],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (safeAuthorPhoto) {
      payload.authorPhotoURL = safeAuthorPhoto;
    }
    if (parsed.data.mediaUrl) payload.mediaUrl = parsed.data.mediaUrl;
    if (parsed.data.mediaName) payload.mediaName = parsed.data.mediaName.slice(0, 120);
    if (typeof parsed.data.voiceDurationSec === 'number') {
      payload.voiceDurationSec = parsed.data.voiceDurationSec;
    }
    if (parsed.data.stickerUrl) payload.stickerUrl = parsed.data.stickerUrl;
    if (parsed.data.stickerLabel) payload.stickerLabel = parsed.data.stickerLabel.slice(0, 80);
    if (parsed.data.stickerPackId) payload.stickerPackId = parsed.data.stickerPackId;
    if (optimistic.replyTo) {
      payload.replyTo = optimistic.replyTo;
    }

    const msgRef = doc(db, 'chat_channels', activeChannelId, 'messages', msgId);
    try {
      try {
        await setDoc(msgRef, payload);
      } catch (firstErr) {
        const firstCode = (firstErr as { code?: string })?.code;
        if (firstCode === 'permission-denied') {
          await activeAuthUser.getIdToken(true);
          await setDoc(msgRef, payload);
        } else if (isTransientFirestoreError(firstErr)) {
          await new Promise((resolve) => window.setTimeout(resolve, 600));
          await setDoc(msgRef, payload);
        } else {
          throw firstErr;
        }
      }
      trackWrite(1);
      void dispatchChatNotifications(safeText, opts.type, activeChannelId === 'general');
      if (shouldNotifyGeneralEmail) {
        setNotifyGeneralEmail(activeChannel.sendPermission === 'admins_only');
        void notifyGeneralAnnouncement({
          messageId: msgId,
          messageText: safeText,
        }).then((result) => {
          const eligibleCount = result.eligibleCount ?? result.recipientCount ?? 0;
          if (result.status === 429) {
            showToast(
              pickText(
                lang,
                'تم نشر الرسالة، لكن تم تجاوز حد الإشعارات الجماعية المؤقت (3 كل 10 دقائق).',
                'Message posted, but the announcement rate limit was reached (3 per 10 minutes).'
              ),
              'info'
            );
            return;
          }
          const effectiveErrorCode = result.errorCode || '';
          if (
            result.channel === 'telegram' ||
            effectiveErrorCode === 'TELEGRAM_SEND_FAILED'
          ) {
            if (result.ok) {
              showToast(
                pickText(
                  lang,
                  'تم نشر الرسالة وإرسال إشعار فوري للأعضاء في جروب تليجرام.',
                  'Message posted and an instant alert was sent to the Telegram group.'
                ),
                'success'
              );
              return;
            }
            const cleanReason = (result.error || '').trim().slice(0, 140);
            console.warn('[SAGB Telegram] General announcement notification failed:', {
              channel: result.channel,
              errorCode: effectiveErrorCode || 'TELEGRAM_SEND_FAILED',
              status: result.status,
              serverStatus: result.serverStatus,
              error: cleanReason || undefined,
            });
            showToast(
              pickText(
                lang,
                cleanReason
                  ? `تم نشر الرسالة، لكن تعذّر إرسال إشعار تليجرام (${cleanReason}).`
                  : 'تم نشر الرسالة، لكن تعذّر إرسال إشعار تليجرام.',
                cleanReason
                  ? `Message posted, but Telegram notification failed (${cleanReason}).`
                  : 'Message posted, but Telegram notification failed.'
              ),
              'error'
            );
            return;
          }
          const directoryDeniedOnly =
            result.skippedReason === 'RECIPIENT_DIRECTORY_UNAVAILABLE' ||
            (effectiveErrorCode === 'PRIVATE_EMAIL_DIRECTORY_FORBIDDEN' &&
              result.sent === 0 &&
              eligibleCount === 0);

          if (
            effectiveErrorCode === 'MEMBERS_AUTH_INVALID' ||
            result.skippedReason === 'MEMBERS_AUTH_INVALID'
          ) {
            const label = effectiveErrorCode || 'MEMBERS_AUTH_INVALID';
            console.warn('[SAGB Email] General announcement auth invalid:', {
              errorCode: label,
              readMode: result.readMode,
              serverStatus: result.serverStatus,
            });
            showToast(
              pickText(
                lang,
                `تم نشر الرسالة — [${label}] جلسة الدخول غير صالحة أو منتهية لقراءة قائمة الأعضاء على السيرفر.`,
                `Message posted — [${label}] session token is invalid or expired for reading members on the server.`
              ),
              'info'
            );
            return;
          }

          if (
            effectiveErrorCode === 'MEMBERS_READ_FORBIDDEN' ||
            result.skippedReason === 'MEMBERS_READ_FORBIDDEN'
          ) {
            const diag = result.diagnostic;
            const rd = result.restDiagnostics;
            const shortReasonAr = diag
              ? diag.callerApproval === 'missing'
                ? 'لا توجد وثيقة عضو أو حقل الاعتماد مفقود'
                : !diag.isBootstrapAdmin &&
                  !diag.hasAdminMarker &&
                  diag.callerRole === 'admin' &&
                  diag.callerApproval !== 'approved'
                ? `دور admin بدون admins/${'uid'} أو اعتماد (${diag.callerApproval})`
                : diag.callerApproval !== 'approved' && !diag.isBootstrapAdmin && !diag.hasAdminMarker
                ? `حالة الاعتماد: ${diag.callerApproval}`
                : diag.firestoreStatus
                ? `السبب: ${diag.firestoreStatus}`
                : 'تأكد من نشر أحدث قواعد Firestore'
              : '';
            const shortReasonEn = diag
              ? diag.callerApproval === 'missing'
                ? 'member doc or approvalStatus missing'
                : !diag.isBootstrapAdmin &&
                  !diag.hasAdminMarker &&
                  diag.callerRole === 'admin' &&
                  diag.callerApproval !== 'approved'
                ? `admin role without admin marker or approval (${diag.callerApproval})`
                : diag.callerApproval !== 'approved' && !diag.isBootstrapAdmin && !diag.hasAdminMarker
                ? `approvalStatus: ${diag.callerApproval}`
                : diag.firestoreStatus
                ? `reason: ${diag.firestoreStatus}`
                : 'verify published Firestore rules'
              : '';
            const restSummary = rd
              ? `admin:${rd.adminDocStatus} member:${rd.memberDocStatus} banned:${rd.bannedDocStatus} list:${rd.listStatus} query:${rd.runQueryStatus}`
              : '';
            console.warn('[SAGB Email] General announcement members read forbidden:', {
              errorCode: result.errorCode,
              skippedReason: result.skippedReason,
              readMode: result.readMode,
              serverStatus: result.serverStatus,
              diagnostic: result.diagnostic,
              restDiagnostics: result.restDiagnostics,
              restSummary: restSummary || undefined,
              diagnostics: result.diagnostics,
            });
            showToast(
              effectiveErrorCode
                ? pickText(
                    lang,
                    `تم نشر الرسالة — [${effectiveErrorCode}]${shortReasonAr ? ` (${shortReasonAr})` : ''} رُفضت صلاحية قراءة قائمة الأعضاء على السيرفر (HTTP ${result.serverStatus ?? result.status})${restSummary ? ` | ${restSummary}` : ''}.`,
                    `Message posted — [${effectiveErrorCode}]${shortReasonEn ? ` (${shortReasonEn})` : ''} permission denied reading members on the server (HTTP ${result.serverStatus ?? result.status})${restSummary ? ` | ${restSummary}` : ''}.`
                  )
                : pickText(
                    lang,
                    'تم نشر الرسالة — تعذّر قراءة قائمة الأعضاء على السيرفر (تأكد من صلاحية القراءة ونشر قواعد Firestore).',
                    'Message posted — server could not read the members list (verify read permissions and published Firestore rules).'
                  ),
              'info'
            );
            return;
          }

          if (
            effectiveErrorCode === 'MEMBERS_READ_FAILED' ||
            result.skippedReason === 'MEMBERS_READ_FAILED'
          ) {
            const label = effectiveErrorCode || 'MEMBERS_READ_FAILED';
            console.warn('[SAGB Email] General announcement members read failed:', {
              errorCode: label,
              readMode: result.readMode,
              serverStatus: result.serverStatus,
            });
            showToast(
              pickText(
                lang,
                `تم نشر الرسالة — [${label}] تعذّر الاتصال بقاعدة البيانات لقراءة قائمة الأعضاء على السيرفر (HTTP ${result.serverStatus ?? result.status}).`,
                `Message posted — [${label}] server could not reach the database to read members (HTTP ${result.serverStatus ?? result.status}).`
              ),
              'info'
            );
            return;
          }

          if (directoryDeniedOnly) {
            const label = effectiveErrorCode || 'RECIPIENT_DIRECTORY_UNAVAILABLE';
            console.info(
              '[SAGB Email] General announcement email skipped (recipient directory unavailable).',
              {
                eligibleCount,
                totalMembersRead: result.totalMembersRead,
                errorCode: label,
                readMode: result.readMode,
                serverStatus: result.serverStatus,
                eligibilitySummary: result.eligibilitySummary,
                diagnostics: result.diagnostics,
              }
            );
            const totalReadNote =
              typeof result.totalMembersRead === 'number' && result.totalMembersRead > 0
                ? pickText(
                    lang,
                    `تم نشر الرسالة — [${label}] تم قراءة ${result.totalMembersRead} عضو، لكن دليل البريد الخاص غير متاح لهذا الحساب — أرسل الإشعار من أحد حسابات الأدمن الرئيسي الثلاثة.`,
                    `Message posted — [${label}] read ${result.totalMembersRead} members, but private emails are restricted for this account — send from a primary admin account.`
                  )
                : pickText(
                    lang,
                    `تم نشر الرسالة — [${label}] قائمة إيميلات الأعضاء غير متاحة حالياً لهذا الحساب (المؤهلون: ${eligibleCount}).`,
                    `Message posted — [${label}] member email directory unavailable for this account (eligible: ${eligibleCount}).`
                  );
            showToast(totalReadNote, 'info');
            return;
          }

          if (result.skipped) {
            if (result.skippedReason === 'RESEND_API_KEY_NOT_CONFIGURED') {
              console.info(
                '[SAGB Email] General announcement email skipped (RESEND_API_KEY not configured).',
                {
                  eligibleCount,
                  totalMembersRead: result.totalMembersRead,
                  eligibilitySummary: result.eligibilitySummary,
                }
              );
              showToast(
                pickText(
                  lang,
                  `تم نشر الرسالة — عدد المستلمين المؤهلين: ${eligibleCount} (إرسال البريد معطّل مؤقتاً لعدم ضبط مفتاح Resend على السيرفر).`,
                  `Message posted — eligible recipients: ${eligibleCount} (email disabled: RESEND_API_KEY not configured).`
                ),
                'info'
              );
              return;
            }
            if (eligibleCount === 0) {
              const ex = result.eligibilitySummary?.excludedCounts;
              const reasonsAr: string[] = [];
              const reasonsEn: string[] = [];
              if (ex) {
                if (ex.missing_email > 0) {
                  reasonsAr.push(`بدون بريد: ${ex.missing_email}`);
                  reasonsEn.push(`no email: ${ex.missing_email}`);
                }
                if (ex.self_excluded > 0) {
                  reasonsAr.push(`المرسل: ${ex.self_excluded}`);
                  reasonsEn.push(`self: ${ex.self_excluded}`);
                }
                if (ex.pending_approval > 0) {
                  reasonsAr.push(`قيد الانتظار: ${ex.pending_approval}`);
                  reasonsEn.push(`pending: ${ex.pending_approval}`);
                }
                if (ex.inactive > 0) {
                  reasonsAr.push(`غير نشط/محظور: ${ex.inactive}`);
                  reasonsEn.push(`inactive: ${ex.inactive}`);
                }
                if (ex.opted_out > 0) {
                  reasonsAr.push(`ألغى الإشعارات: ${ex.opted_out}`);
                  reasonsEn.push(`opted out: ${ex.opted_out}`);
                }
                if (ex.duplicate_email > 0) {
                  reasonsAr.push(`مكرر: ${ex.duplicate_email}`);
                  reasonsEn.push(`duplicate: ${ex.duplicate_email}`);
                }
              }
              const totalRead = result.eligibilitySummary?.totalRead ?? result.totalMembersRead;
              const reasonSuffixAr =
                reasonsAr.length > 0
                  ? ` — الأسباب: ${reasonsAr.join('، ')}`
                  : ' (لا يوجد أعضاء مؤهلون لإشعار البريد حالياً)';
              const reasonSuffixEn =
                reasonsEn.length > 0
                  ? ` — reasons: ${reasonsEn.join(', ')}`
                  : ' (no eligible members for email right now)';
              const readTagAr = typeof totalRead === 'number' ? ` (من أصل ${totalRead} عضو)` : '';
              const readTagEn = typeof totalRead === 'number' ? ` (of ${totalRead} read)` : '';
              if (import.meta.env.DEV) {
                console.info('[SAGB Email] Zero eligible email recipients:', {
                  eligibleCount,
                  totalMembersRead: totalRead,
                  readMode: result.readMode,
                  eligibilitySummary: result.eligibilitySummary,
                  diagnostics: result.diagnostics,
                });
              }
              showToast(
                pickText(
                  lang,
                  `تم نشر الرسالة — عدد المستلمين المؤهلين: ${eligibleCount}${readTagAr}${reasonSuffixAr}.`,
                  `Message posted — eligible recipients: ${eligibleCount}${readTagEn}${reasonSuffixEn}.`
                ),
                'info'
              );
              return;
            }
          }
          if (result.failed > 0) {
            console.error('[SAGB Email] General announcement partial/full delivery failure:', {
              url: result.url,
              method: result.method,
              status: result.status,
              responseText: result.responseText,
              sent: result.sent,
              failed: result.failed,
              eligibleCount,
              recipientCount: result.recipientCount,
              eligibilitySummary: result.eligibilitySummary,
              error: result.error,
            });
            showToast(
              pickText(
                lang,
                `تم نشر الرسالة، وتعذّر إرسال البريد لـ ${result.failed} من أصل ${eligibleCount} عضو مؤهل`,
                `Message posted, but email delivery failed for ${result.failed} of ${eligibleCount} eligible member(s).`
              ),
              'error'
            );
            return;
          }
          if (result.ok && result.sent > 0) {
            showToast(
              pickText(
                lang,
                `تم نشر الرسالة وإرسال الإشعار إلى ${result.sent} من أصل ${eligibleCount} عضو مؤهل`,
                `Message posted and email sent to ${result.sent} of ${eligibleCount} eligible member(s).`
              ),
              'success'
            );
            return;
          }
          console.error('[SAGB Email] General announcement email failed:', {
            ok: result.ok,
            url: result.url,
            method: result.method,
            status: result.status,
            responseText: result.responseText,
            error: result.error,
            sent: result.sent,
            failed: result.failed,
            eligibleCount,
            recipientCount: result.recipientCount,
            eligibilitySummary: result.eligibilitySummary,
          });
          showToast(
            pickText(
              lang,
              `تم نشر الرسالة، وتعذّر إرسال البريد (المؤهلون: ${eligibleCount})`,
              `Message posted, but email delivery failed (eligible: ${eligibleCount}).`
            ),
            'error'
          );
        });
      }
    } catch (err) {
      // Rollback optimistic message and preserve user's unsent text safely
      setPendingMessages((prev) => prev.filter((p) => p.id !== msgId));
      if (opts.type === 'text' && opts.text.trim()) {
        setDraft(opts.text);
        if (userId) saveChatDraft(userId, activeChannelId, opts.text);
      }
      showToast(diagnoseSendError(err, 'chat', lang), 'error');
    } finally {
      setSending(false);
    }
  };

  const handleToggleVoice = async () => {
    if (voiceActive) {
      const duration = Math.max(1, voiceSeconds);
      stopVoiceRecording();
      setVoiceSeconds(0);
      await sendMessage({
        type: 'voice',
        text: draft.trim() || pickText(lang, 'رسالة صوتية', 'Voice message'),
        voiceDurationSec: Math.min(300, duration),
      });
      return;
    }

    if (!activeChannel.allowVoiceNotes && !isAdmin) {
      showToast(
        pickText(
          lang,
          'إرسال الرسائل الصوتية معطّل في هذه القناة.',
          'Voice messages are disabled in this channel.'
        ),
        'error'
      );
      return;
    }

    try {
      if (navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== 'undefined') {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const recorder = new MediaRecorder(stream);
        mediaRecorderRef.current = recorder;
        recorder.start();
      }
    } catch {
      // Fallback to silent duration timer when mic permission is unavailable in sandbox/iframe
      showToast(
        pickText(
          lang,
          'تم تفعيل مؤقت التسجيل الصوتي بدون ميكروفون.',
          'Silent voice recording timer enabled without microphone.'
        ),
        'info'
      );
    }

    setVoiceSeconds(0);
    setVoiceActive(true);
    voiceTimerRef.current = window.setInterval(() => {
      setVoiceSeconds((prev) => prev + 1);
    }, 1000);
  };

  useEffect(() => {
    if (voiceActive && voiceSeconds >= 300) {
      stopVoiceRecording();
      showToast(
        pickText(
          lang,
          'تم إيقاف التسجيل عند الحد الأقصى (5 دقائق).',
          'Recording stopped at the maximum limit (5 minutes).'
        ),
        'info'
      );
    }
  }, [lang, showToast, stopVoiceRecording, voiceActive, voiceSeconds]);

  const handleTogglePin = async (msg: ChatMessage) => {
    if (!isModerator) return;
    try {
      await updateDoc(doc(db, 'chat_channels', activeChannelId, 'messages', msg.id), {
        pinned: !msg.pinned,
        updatedAt: serverTimestamp(),
      });
      trackWrite(1);
      showToast(
        !msg.pinned
          ? pickText(lang, 'تم تثبيت الرسالة', 'Message pinned')
          : pickText(lang, 'تم إلغاء تثبيت الرسالة', 'Message unpinned'),
        'info'
      );
    } catch {
      showToast(pickText(lang, 'تعذّر تحديث حالة التثبيت', 'Could not update pin status'), 'error');
    }
  };

  const handleDeleteMessage = async (msg: ChatMessage) => {
    if (!currentUser || msg.deleted) {
      trackSkippedNoOp();
      return;
    }
    if (msg.authorId !== currentUser.uid && !isModerator) return;
    try {
      const updatePayload: Record<string, unknown> = {
        deleted: true,
        text: '',
        updatedAt: serverTimestamp(),
      };
      if (msg.pinned) {
        updatePayload.pinned = false;
      }
      await updateDoc(doc(db, 'chat_channels', activeChannelId, 'messages', msg.id), updatePayload);
      trackWrite(1);
      showToast(pickText(lang, 'تم حذف الرسالة', 'Message deleted'), 'info');
    } catch {
      showToast(pickText(lang, 'تعذّر حذف الرسالة', 'Failed to delete message'), 'error');
    }
  };

  const updateChannelSettings = async (patch: Partial<ChatChannel>) => {
    if (!currentUser || !isModerator) return;

    // No-op diff guard: only write fields that actually changed
    const diffFields: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(patch)) {
      if ((activeChannel as unknown as Record<string, unknown>)[k] !== v) {
        diffFields[k] = v;
      }
    }
    if (Object.keys(diffFields).length === 0) {
      trackSkippedNoOp();
      return;
    }

    const nextState: ChatChannel = {
      ...activeChannel,
      ...patch,
      updatedBy: currentUser.uid,
      updatedAt: new Date().toISOString(),
    };
    const parsed = chatChannelSettingsSchema.safeParse({
      sendPermission: nextState.sendPermission,
      allowMedia: nextState.allowMedia,
      allowLinks: nextState.allowLinks,
      allowVoiceNotes: nextState.allowVoiceNotes,
      allowStickers: nextState.allowStickers,
      stickerUploadPermission: nextState.stickerUploadPermission,
      locked: nextState.locked,
    });
    if (!parsed.success) return;

    setSavingSettings(true);
    setChannelsMap((prev) => ({ ...prev, [activeChannelId]: nextState }));

    try {
      await updateDoc(doc(db, 'chat_channels', activeChannelId), {
        ...diffFields,
        updatedAt: serverTimestamp(),
        updatedBy: currentUser.uid,
      });
      trackWrite(1);
      showToast(pickText(lang, 'تم تحديث إعدادات القناة بنجاح.', 'Channel settings updated successfully.'));
    } catch {
      setChannelsMap((prev) => ({ ...prev, [activeChannelId]: activeChannel }));
      showToast(
        pickText(
          lang,
          'تعذّر حفظ إعدادات القناة (تأكد من صلاحية الإدارة).',
          'Failed to save channel settings (check admin permissions).'
        ),
        'error'
      );
    } finally {
      setSavingSettings(false);
    }
  };

  const handleMuteMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || !isModerator) return;
    const parsed = chatMuteSchema.safeParse({
      uid: muteTargetUid,
      duration: muteDuration,
      reason: muteReason,
    });
    if (!parsed.success) {
      showToast(parsed.error.issues[0]?.message || pickText(lang, 'تحقق من بيانات الكتم', 'Please check mute details'), 'error');
      return;
    }

    const target = members.find((m) => m.uid === parsed.data.uid);
    if (!target) return;

    const permanent = parsed.data.duration === 'permanent';
    const msMap: Record<string, number> = {
      '15m': 15 * 60_000,
      '1h': 60 * 60_000,
      '24h': 24 * 60 * 60_000,
    };
    const mutedUntilTs = permanent
      ? null
      : Timestamp.fromMillis(Date.now() + msMap[parsed.data.duration]);

    try {
      await setDoc(doc(db, 'chat_channels', activeChannelId, 'mutes', target.uid), {
        uid: target.uid,
        targetName: target.displayName,
        reason: sanitizePlainText(parsed.data.reason),
        mutedBy: currentUser.uid,
        permanent,
        mutedUntil: mutedUntilTs,
        createdAt: serverTimestamp(),
      });
      trackWrite(1);
      setMuteTargetUid('');
      setMuteReason('');
      showToast(
        pickText(
          lang,
          `تم كتم ${target.displayName} في #${activeChannelCopy.name}`,
          `Muted ${target.displayName} in #${activeChannelCopy.name}`
        ),
        'info'
      );
    } catch {
      showToast(pickText(lang, 'تعذّر تنفيذ الكتم، تحقق من الصلاحيات.', 'Failed to mute member. Check permissions.'), 'error');
    }
  };

  const handleUnmuteMember = async (uid: string, name: string) => {
    if (!isModerator) return;
    try {
      await deleteDoc(doc(db, 'chat_channels', activeChannelId, 'mutes', uid));
      trackDelete(1);
      showToast(pickText(lang, `تم رفع الكتم عن ${name}`, `Unmuted ${name}`));
    } catch {
      showToast(pickText(lang, 'تعذّر رفع الكتم', 'Failed to unmute member'), 'error');
    }
  };

  const scrollToMessage = (id: string) => {
    const el = document.getElementById(`chat-msg-${id}`);
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const activeChannelCopy = channelCopy(activeChannel, lang);

  const renderChannelList = () => (
    <div
      className={`flex flex-col h-full bg-[#0F0F13] ${
        isEn ? 'border-r' : 'border-l'
      } border-white/[0.08]`}
    >
      <div className="px-4 py-4 border-b border-white/[0.08] flex items-center justify-between">
        <div>
          <h2 className="text-sm font-bold text-white">
            {pickText(lang, 'قنوات التواصل', 'Channels')}
          </h2>
          <p className="text-xs text-[#A1A1AA] mt-0.5 tabular-nums">
            {pickText(
              lang,
              `${DEFAULT_CHAT_CHANNELS.filter((c) => canUserAccessChannel(currentUser, c.id)).length} قنوات متاحة`,
              `${DEFAULT_CHAT_CHANNELS.filter((c) => canUserAccessChannel(currentUser, c.id)).length} available`
            )}
          </p>
        </div>
        <button
          type="button"
          aria-label={pickText(lang, 'إغلاق قائمة القنوات', 'Close channels list')}
          onClick={() => setMobileChannelsOpen(false)}
          className="md:hidden p-1.5 text-zinc-400 hover:text-white cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-2.5 space-y-1">
        {DEFAULT_CHAT_CHANNELS.map((base) => {
          const ch = channelsMap[base.id] || base;
          const localizedCh = channelCopy(ch, lang);
          const allowed = canUserAccessChannel(currentUser, ch.id);
          const active = activeChannelId === ch.id;
          const Icon = channelIcon(ch.id);

          return (
            <button
              key={ch.id}
              type="button"
              disabled={!allowed}
              onClick={() => {
                if (!allowed) return;
                setActiveChannelId(ch.id);
                setMobileChannelsOpen(false);
              }}
              className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg text-sm font-semibold transition-colors ${
                !allowed
                  ? 'text-zinc-600 cursor-not-allowed opacity-70'
                  : active
                  ? 'bg-[#630404]/15 text-white border border-[#630404]/40 cursor-pointer'
                  : 'text-[#A1A1AA] hover:text-white hover:bg-white/[0.04] border border-transparent cursor-pointer'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    !allowed ? 'text-zinc-600' : active ? 'text-[#8A0B0B]' : 'text-zinc-400'
                  }`}
                />
                <span className="truncate">{localizedCh.name}</span>
              </span>
              <span className="flex items-center gap-1.5 shrink-0">
                {!allowed && (
                  <Lock
                    className="w-3.5 h-3.5 text-zinc-600"
                    aria-label={pickText(lang, 'غير مصرح', 'Locked')}
                  />
                )}
                {allowed && ch.locked && (
                  <Lock
                    className="w-3.5 h-3.5 text-amber-400"
                    aria-label={pickText(lang, 'مقفلة', 'Read-only')}
                  />
                )}
                {allowed && !ch.locked && ch.sendPermission === 'admins_only' && (
                  <Megaphone
                    className="w-3.5 h-3.5 text-[#8A0B0B]"
                    aria-label={pickText(lang, 'إعلانات فقط', 'Announcements only')}
                  />
                )}
              </span>
            </button>
          );
        })}
      </div>

      <div className="p-3.5 border-t border-white/[0.08] text-xs text-zinc-500 leading-relaxed">
        {pickText(
          lang,
          'القنوات معزولة حسب صلاحيات الأقسام، وتُطبَّق سياسات الإرسال والكتم من الخادم مباشرة.',
          'Channels are isolated by department permissions. Sending and mute policies are enforced server-side.'
        )}
      </div>
    </div>
  );

  return (
    <div className="relative w-full max-w-full min-w-0 h-[calc(100dvh-9.5rem)] sm:h-[calc(100dvh-10.5rem)] min-h-[420px] rounded-xl overflow-hidden border border-white/[0.08] bg-[#14141A] flex">
      {/* Desktop Channels Rail */}
      <aside className="hidden md:block w-[230px] shrink-0 h-full">{renderChannelList()}</aside>

      {/* Mobile Channels Overlay */}
      <AnimatePresence>
        {mobileChannelsOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setMobileChannelsOpen(false)}
              className="fixed inset-0 z-30 bg-black/70 md:hidden"
            />
            <motion.aside
              initial={{ x: isEn ? '-100%' : '100%' }}
              animate={{ x: 0 }}
              exit={{ x: isEn ? '-100%' : '100%' }}
              transition={{ duration: 0.2 }}
              className={`fixed inset-y-0 ${isEn ? 'left-0' : 'right-0'} z-40 w-[260px] md:hidden`}
            >
              {renderChannelList()}
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      {/* Main Chat Deck */}
      <section className="flex-1 min-w-0 max-w-full overflow-x-hidden flex flex-col h-full bg-[#14141A]">
        {/* Channel Header */}
        <header className="px-3 sm:px-6 py-3 sm:py-3.5 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-2 sm:gap-3 shrink-0 min-w-0 max-w-full bg-[#14141A]">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
            <button
              type="button"
              onClick={() => setMobileChannelsOpen(true)}
              className="md:hidden p-2 rounded-lg bg-[#0F0F13] border border-white/[0.08] text-zinc-300 cursor-pointer shrink-0"
              aria-label={pickText(lang, 'عرض القنوات', 'Show channels')}
            >
              <MessageSquare className="w-4 h-4" />
            </button>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                <h2 className="text-sm sm:text-base font-extrabold text-white truncate">
                  #{activeChannelCopy.name}
                </h2>
                {activeChannel.locked && (
                  <Lock
                    className="w-3.5 h-3.5 text-amber-400 shrink-0"
                    aria-label={pickText(lang, 'قناة مقفلة', 'Locked channel')}
                  />
                )}
              </div>
              <p className="text-[11px] sm:text-xs text-[#A1A1AA] truncate mt-0.5">
                {permissionLabel(activeChannel.sendPermission, lang)}
                <span className="mx-1.5 text-zinc-600">·</span>
                <span className="tabular-nums">
                  {pickText(lang, `${eligibleMembers.length} عضو`, `${eligibleMembers.length} members`)}
                </span>
                <span className="hidden sm:inline">
                  <span className="mx-1.5 text-zinc-600">·</span>
                  {activeChannelCopy.description}
                </span>
              </p>
            </div>
          </div>

          {isModerator && (
            <button
              type="button"
              onClick={() => setControlsOpen(true)}
              className="sagb-btn-white sagb-btn-sheen inline-flex items-center justify-center gap-1.5 sm:gap-2 px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-xl text-[11px] sm:text-xs font-extrabold cursor-pointer shrink-0 max-w-full whitespace-nowrap"
            >
              <Settings2 className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#630404] shrink-0" />
              <span className="truncate">{pickText(lang, 'إعدادات القناة', 'Channel Settings')}</span>
            </button>
          )}
        </header>

        {!canAccessActive ? (
          <div className="flex-1 min-h-0 flex p-2 sm:p-3">
            <AccessLockedView variant="chat" compact />
          </div>
        ) : (
        <>
        {/* Pinned Message Banner */}
        {pinnedMessages.length > 0 && (
          <div className="px-3 sm:px-6 py-2.5 bg-[#0F0F13] border-b border-white/[0.08] flex items-center justify-between gap-2 sm:gap-3 shrink-0 min-w-0 max-w-full overflow-hidden">
            <button
              type="button"
              onClick={() => scrollToMessage(pinnedMessages[pinnedMessages.length - 1].id)}
              className="flex items-center gap-2.5 min-w-0 text-right cursor-pointer flex-1"
            >
              <Pin className="w-3.5 h-3.5 text-[#8A0B0B] shrink-0" />
              <span className="text-xs font-bold text-zinc-300 shrink-0">
                {pickText(lang, 'مثبتة:', 'Pinned:')}
              </span>
              <span className="text-xs text-[#A1A1AA] truncate">
                {pinnedMessages[pinnedMessages.length - 1].authorName}:{' '}
                {pinnedMessages[pinnedMessages.length - 1].text ||
                  (pinnedMessages[pinnedMessages.length - 1].type === 'media'
                    ? pickText(lang, 'وسائط مرفقة', 'Attached media')
                    : pinnedMessages[pinnedMessages.length - 1].type === 'sticker'
                    ? pickText(
                        lang,
                        `ملصق: ${pinnedMessages[pinnedMessages.length - 1].stickerLabel || ''}`,
                        `Sticker: ${pinnedMessages[pinnedMessages.length - 1].stickerLabel || ''}`
                      )
                    : pickText(lang, 'رسالة صوتية', 'Voice message'))}
              </span>
            </button>
            {isModerator && (
              <button
                type="button"
                aria-label={pickText(lang, 'إلغاء تثبيت الرسالة', 'Unpin message')}
                onClick={() => void handleTogglePin(pinnedMessages[pinnedMessages.length - 1])}
                className="p-1 text-zinc-500 hover:text-white cursor-pointer shrink-0"
              >
                <PinOff className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}

        {/* Messages Stream */}
        <div ref={messagesScrollRef} className="flex-1 overflow-y-auto overflow-x-hidden min-w-0 max-w-full px-3 sm:px-6 py-4 sm:py-5 space-y-4">
          {messagesLoading ? (
            <div className="h-full flex items-center justify-center text-sm text-[#A1A1AA]">
              {pickText(
                lang,
                `جارٍ تحميل محادثات #${activeChannelCopy.name}...`,
                `Loading #${activeChannelCopy.name}...`
              )}
            </div>
          ) : displayedMessages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center px-6">
              <div className="w-12 h-12 rounded-xl bg-[#0F0F13] border border-white/[0.08] flex items-center justify-center mb-3">
                <MessageSquare className="w-5 h-5 text-[#8A0B0B]" />
              </div>
              <p className="text-sm font-bold text-white">
                {pickText(
                  lang,
                  `لا توجد رسائل في #${activeChannelCopy.name} بعد`,
                  `No messages in #${activeChannelCopy.name} yet`
                )}
              </p>
              <p className="text-xs text-[#A1A1AA] mt-1 max-w-xs">
                {pickText(
                  lang,
                  'ابدأ أول رسالة أو استخدم @ للإشارة إلى عضو أو مدير قسم.',
                  'Start the conversation or use @ to mention a teammate or head.'
                )}
              </p>
            </div>
          ) : (
            <>
              {hasMoreHistory && (
                <div className="flex justify-center pb-2">
                  <button
                    type="button"
                    disabled={loadingOlder}
                    onClick={() => void handleLoadOlderMessages()}
                    className="sagb-btn-white sagb-btn-sheen px-4 py-1.5 rounded-xl text-xs font-extrabold disabled:opacity-50 cursor-pointer"
                  >
                    {loadingOlder
                      ? pickText(lang, 'جارٍ تحميل الرسائل الأقدم...', 'Loading older messages...')
                      : pickText(lang, 'تحميل الرسائل الأقدم', 'Load older messages')}
                  </button>
                </div>
              )}
              {displayedMessages.map((msg) => {
              const isMine = msg.authorId === currentUser?.uid;
              const readers = seenReceipts.readersByMessage[msg.id] || [];
              const inlineReaders = seenReceipts.inlineAvatarsByMessage[msg.id] || [];
              const visibleInline = inlineReaders.slice(0, 5);
              const extraInline = Math.max(0, inlineReaders.length - visibleInline.length);

              const authorMember = memberByUid.get(msg.authorId) || null;
              return (
                <div
                  key={msg.id}
                  id={`chat-msg-${msg.id}`}
                  className={`group flex flex-wrap sm:flex-nowrap items-start gap-2 sm:gap-3 rounded-lg px-1.5 sm:px-2.5 py-1.5 min-w-0 max-w-full overflow-hidden hover:bg-white/[0.025] transition-colors ${
                    msg.pending ? 'opacity-65' : ''
                  }`}
                >
                  <AvatarWithFlame
                    member={authorMember}
                    name={msg.authorName}
                    src={msg.authorPhotoURL}
                    uid={msg.authorId}
                    previewMeta={{ role: msg.authorRole }}
                    size="sm"
                    wrapperClassName="mt-0.5 shrink-0"
                  />

                  <div className="flex-1 min-w-[calc(100%-3rem)] sm:min-w-0 max-w-full">
                    <div className="flex items-center flex-wrap gap-x-2 gap-y-0.5 min-w-0">
                      <span className="text-sm font-bold text-white break-words [overflow-wrap:anywhere] max-w-full">{msg.authorName}</span>
                      {authorMember ? (
                        <MaroonBadgeStrip member={authorMember} maxBadges={1} compact />
                      ) : (
                        <span className="inline-flex items-center rounded-md px-1.5 py-0.5 text-[10px] font-bold leading-tight whitespace-nowrap sagb-maroon-role-badge">
                          {roleLabel(msg.authorRole, lang)}
                        </span>
                      )}
                      <span className="text-[11px] text-zinc-500 font-mono tabular-nums break-words [overflow-wrap:anywhere] min-w-0">
                        {msg.pending
                          ? pickText(lang, 'جارٍ الإرسال...', 'Sending...')
                          : formatPortalDateTime(msg.createdAt, lang)}
                      </span>
                      {msg.pinned && !msg.deleted && (
                        <Pin
                          className="w-3 h-3 text-[#8A0B0B] inline shrink-0"
                          aria-label={pickText(lang, 'مثبتة', 'Pinned')}
                        />
                      )}
                    </div>

                    {msg.replyTo && !msg.deleted && (
                      <button
                        type="button"
                        onClick={() => scrollToMessage(msg.replyTo!.id)}
                        className="mt-1 mb-1 flex items-center gap-1.5 text-xs text-zinc-400 hover:text-zinc-200 bg-[#0F0F13] border border-white/[0.06] rounded px-2.5 py-1 min-w-0 max-w-full cursor-pointer"
                      >
                        <Reply className="w-3 h-3 text-[#8A0B0B] shrink-0" />
                        <span className="font-semibold shrink-0">{msg.replyTo.authorName}:</span>
                        <span className="truncate min-w-0">{msg.replyTo.snippet}</span>
                      </button>
                    )}

                    {msg.deleted ? (
                      <p className="mt-1 text-sm italic text-zinc-500 break-words [overflow-wrap:anywhere]">
                        {pickText(lang, 'تم حذف هذه الرسالة', 'This message was deleted')}
                      </p>
                    ) : (
                      <>
                        {msg.text && (
                          <p className="mt-1 text-sm text-zinc-200 leading-relaxed whitespace-pre-wrap break-words [overflow-wrap:anywhere]">
                            {renderMessageText(msg.text)}
                          </p>
                        )}

                        {msg.type === 'media' && msg.mediaUrl && (
                          <MediaBubble url={msg.mediaUrl} name={msg.mediaName} />
                        )}

                        {msg.type === 'sticker' && msg.stickerUrl && isSafeStickerUrl(msg.stickerUrl) && (
                          <div className="mt-1.5 inline-block max-w-full">
                            <img
                              src={msg.stickerUrl}
                              alt={msg.stickerLabel || pickText(lang, 'ملصق', 'Sticker')}
                              title={msg.stickerLabel || pickText(lang, 'ملصق', 'Sticker')}
                              loading="lazy"
                              className="w-[138px] h-[138px] sm:w-[152px] sm:h-[152px] max-w-full object-contain drop-shadow-[0_10px_22px_rgba(0,0,0,0.48)] select-none"
                            />
                          </div>
                        )}

                        {msg.type === 'voice' && (
                          <div className="mt-2 inline-flex flex-wrap items-center gap-2.5 sm:gap-3 px-3 sm:px-3.5 py-2.5 rounded-lg bg-[#0F0F13] border border-white/[0.08] max-w-full">
                            <span className="w-8 h-8 rounded-full bg-[#630404]/15 flex items-center justify-center shrink-0">
                              <Mic className="w-4 h-4 text-[#8A0B0B]" />
                            </span>
                            <div className="flex items-end gap-[3px] h-5 min-w-0" aria-hidden="true">
                              {VOICE_BARS.map((h, i) => (
                                <span
                                  key={i}
                                  style={{ height: `${h}%` }}
                                  className="w-[3px] rounded-full bg-zinc-500/70"
                                />
                              ))}
                            </div>
                            <span className="text-xs font-mono tabular-nums text-zinc-300 shrink-0">
                              {formatDuration(msg.voiceDurationSec || 0)}
                            </span>
                          </div>
                        )}

                        {!msg.pending && (
                          <div className="mt-1.5 flex items-center flex-wrap gap-2 min-w-0">
                            {inlineReaders.length > 0 ? (
                              <button
                                type="button"
                                onClick={() => setSeenModalMsgId(msg.id)}
                                title={pickText(
                                  lang,
                                  `شوهدت بواسطة: ${inlineReaders.map((r) => r.displayName).join('، ')}`,
                                  `Seen by: ${inlineReaders.map((r) => r.displayName).join(', ')}`
                                )}
                                className="inline-flex flex-wrap items-center gap-1.5 group/seen cursor-pointer rounded-full py-0.5 px-1 -mx-1 hover:bg-white/[0.05] transition-colors max-w-full"
                              >
                                <span
                                  className={`flex items-center -space-x-1 shrink-0 ${
                                    isEn ? '' : 'space-x-reverse'
                                  }`}
                                >
                                  {visibleInline.map((reader) => (
                                    <MiniSeenAvatar key={reader.uid} reader={reader} />
                                  ))}
                                  {extraInline > 0 && (
                                    <span className="w-[18px] h-[18px] rounded-full ring-2 ring-[#14141A] bg-zinc-800 text-[9px] font-mono font-bold text-zinc-200 flex items-center justify-center shrink-0">
                                      +{extraInline}
                                    </span>
                                  )}
                                </span>
                                <span className="text-[11px] text-zinc-500 group-hover/seen:text-zinc-300 transition-colors min-w-0 break-words [overflow-wrap:anywhere]">
                                  {inlineReaders.length === 1
                                    ? pickText(
                                        lang,
                                        `شوهدت · ${inlineReaders[0].displayName}`,
                                        `Seen · ${inlineReaders[0].displayName}`
                                      )
                                    : pickText(
                                        lang,
                                        `شوهدت · ${inlineReaders.length}`,
                                        `Seen · ${inlineReaders.length}`
                                      )}
                                </span>
                              </button>
                            ) : isMine && readers.length === 0 ? (
                              <span className="inline-flex items-center gap-1 text-[11px] text-zinc-500">
                                <CheckCheck className="w-3.5 h-3.5 text-zinc-600 shrink-0" />
                                <span>{pickText(lang, 'تم الإرسال', 'Sent')}</span>
                              </span>
                            ) : null}
                          </div>
                        )}
                      </>
                    )}
                  </div>

                  {/* Quick Hover Actions */}
                  {!msg.deleted && !msg.pending && (
                    <div className="opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-within:opacity-100 transition-opacity flex items-center gap-1 bg-[#0F0F13] border border-white/[0.08] rounded-lg p-1 shrink-0 ms-auto sm:ms-0 max-w-full">
                      {readers.length > 0 && (
                        <button
                          type="button"
                          title={pickText(lang, `عرض من شاهد الرسالة (${readers.length})`, `View seen by (${readers.length})`)}
                          aria-label={pickText(lang, 'عرض من شاهد الرسالة', 'View who saw this message')}
                          onClick={() => setSeenModalMsgId(msg.id)}
                          className="p-1.5 rounded text-zinc-400 hover:text-emerald-300 hover:bg-white/[0.06] cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        title={pickText(lang, 'رد', 'Reply')}
                        aria-label={pickText(lang, 'رد على الرسالة', 'Reply to message')}
                        onClick={() => {
                          setReplyTo({
                            id: msg.id,
                            authorName: msg.authorName,
                            snippet: (
                              msg.text ||
                              (msg.type === 'media'
                                ? pickText(lang, 'وسائط', 'Media')
                                : msg.type === 'sticker'
                                ? pickText(lang, `ملصق: ${msg.stickerLabel || ''}`, `Sticker: ${msg.stickerLabel || ''}`)
                                : pickText(lang, 'رسالة صوتية', 'Voice message'))
                            ).slice(0, 80),
                          });
                          composerRef.current?.focus();
                        }}
                        className="p-1.5 rounded text-zinc-400 hover:text-white hover:bg-white/[0.06] cursor-pointer"
                      >
                        <Reply className="w-3.5 h-3.5" />
                      </button>
                      {isModerator && (
                        <button
                          type="button"
                          title={msg.pinned ? pickText(lang, 'إلغاء التثبيت', 'Unpin') : pickText(lang, 'تثبيت الرسالة', 'Pin message')}
                          aria-label={msg.pinned ? pickText(lang, 'إلغاء التثبيت', 'Unpin') : pickText(lang, 'تثبيت الرسالة', 'Pin message')}
                          onClick={() => void handleTogglePin(msg)}
                          className="p-1.5 rounded text-zinc-400 hover:text-amber-300 hover:bg-white/[0.06] cursor-pointer"
                        >
                          {msg.pinned ? (
                            <PinOff className="w-3.5 h-3.5" />
                          ) : (
                            <Pin className="w-3.5 h-3.5" />
                          )}
                        </button>
                      )}
                      {(isMine || isModerator) && (
                        <button
                          type="button"
                          title={pickText(lang, 'حذف الرسالة', 'Delete message')}
                          aria-label={pickText(lang, 'حذف الرسالة', 'Delete message')}
                          onClick={() => void handleDeleteMessage(msg)}
                          className="p-1.5 rounded text-zinc-400 hover:text-red-400 hover:bg-white/[0.06] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
            </>
          )}
          <div ref={endRef} />
        </div>

        {/* Typing Indicators Bar */}
        <div className="px-4 sm:px-6 h-6 flex items-center text-xs text-zinc-400 shrink-0">
          {activeTyping.length > 0 && (
            <span className="truncate">
              {pickText(
                lang,
                `يكتب الآن: ${activeTyping.map((t) => t.displayName).join('، ')}...`,
                `Typing: ${activeTyping.map((t) => t.displayName).join(', ')}...`
              )}
            </span>
          )}
        </div>

        {/* Composer Area */}
        <div className="px-2.5 sm:px-6 pb-3 sm:pb-4 pt-1 shrink-0 relative min-w-0 max-w-full">
          {/* Mention Autocomplete */}
          <AnimatePresence>
            {mentionSuggestions.length > 0 && sendStatus.allowed && (
              <motion.div
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 4 }}
                className="absolute bottom-full right-3 sm:right-6 mb-2 z-20 w-[260px] max-w-[calc(100%-1.5rem)] bg-[#0F0F13] border border-white/[0.12] rounded-xl shadow-2xl overflow-hidden"
              >
                <div className="px-3 py-1.5 text-[11px] font-semibold text-zinc-500 border-b border-white/[0.06]">
                  {pickText(lang, 'الإشارة السريعة', 'Quick mention')}
                </div>
                {mentionSuggestions.map((s) => (
                  <button
                    key={s.token}
                    type="button"
                    onClick={() => insertMention(s.token)}
                    className="w-full text-right px-3 py-2 text-xs text-zinc-200 hover:bg-white/[0.06] hover:text-white flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <span className="truncate">{s.label}</span>
                    <span className="font-mono text-[#C94444] shrink-0">@{s.token}</span>
                  </button>
                ))}
              </motion.div>
            )}
          </AnimatePresence>

          {/* Sticker Picker Popover */}
          <AnimatePresence>
            {stickerOpen && sendStatus.allowed && (
              <StickerPicker
                currentUser={currentUser}
                channel={activeChannel}
                myMute={myMute}
                customStickers={customStickers}
                onSelectSticker={(sticker: StickerItem) => {
                  void sendMessage({
                    type: 'sticker',
                    text: '',
                    stickerUrl: sticker.url,
                    stickerLabel: sticker.label,
                    stickerPackId: sticker.packId,
                  });
                }}
                onClose={() => setStickerOpen(false)}
                onNotify={showToast}
                onStickersChanged={() => {
                  invalidateCache(STICKER_CACHE_KEY);
                  void loadCustomStickers(true);
                }}
              />
            )}
          </AnimatePresence>

          {/* Media URL Popover */}
          <AnimatePresence>
            {mediaOpen && sendStatus.allowed && (
              <motion.div
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 4 }}
                className="mb-2.5 p-3 rounded-xl bg-[#0F0F13] border border-white/[0.1] space-y-2.5"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-white">
                    {pickText(lang, 'إرفاق وسائط عبر رابط آمن', 'Attach media via safe URL')}
                  </span>
                  <button
                    type="button"
                    onClick={() => setMediaOpen(false)}
                    className="text-zinc-400 hover:text-white cursor-pointer"
                    aria-label={pickText(lang, 'إغلاق إرفاق الوسائط', 'Close attach media')}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="url"
                    dir="ltr"
                    value={mediaUrl}
                    onChange={(e) => setMediaUrl(e.target.value)}
                    placeholder="https://example.com/design.png"
                    className="px-3 py-2 rounded-lg bg-[#14141A] border border-white/[0.1] text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#630404]"
                  />
                  <input
                    type="text"
                    value={mediaName}
                    onChange={(e) => setMediaName(e.target.value)}
                    placeholder={pickText(lang, 'اسم وصفي اختياري (مثال: بوستر الحملة)', 'Optional label (e.g. Campaign poster)')}
                    className="px-3 py-2 rounded-lg bg-[#14141A] border border-white/[0.1] text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#630404]"
                  />
                </div>
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() =>
                      void sendMessage({
                        type: 'media',
                        text: draft,
                        mediaUrl,
                        mediaName,
                      })
                    }
                    className="px-3.5 py-1.5 rounded-lg bg-[#630404] hover:bg-[#8A0B0B] text-xs font-bold text-white cursor-pointer"
                  >
                    {pickText(lang, 'إرسال الوسائط', 'Send media')}
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Reply Preview */}
          {replyTo && sendStatus.allowed && (
            <div className="mb-2 px-3 py-2 rounded-lg bg-[#0F0F13] border border-white/[0.08] flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <Reply className="w-3.5 h-3.5 text-[#8A0B0B] shrink-0" />
                <span className="font-bold text-zinc-200 shrink-0">
                  {pickText(lang, `رد على ${replyTo.authorName}:`, `Replying to ${replyTo.authorName}:`)}
                </span>
                <span className="text-zinc-400 truncate">{replyTo.snippet}</span>
              </div>
              <button
                type="button"
                aria-label={pickText(lang, 'إلغاء الرد', 'Cancel reply')}
                onClick={() => setReplyTo(null)}
                className="text-zinc-500 hover:text-white cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {!sendStatus.allowed ? (
            <div className="px-3 sm:px-4 py-3 rounded-xl bg-[#0F0F13] border border-white/[0.08] flex items-center gap-2.5 text-sm text-zinc-300 min-w-0 max-w-full">
              <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0" />
              <span className="min-w-0 break-words [overflow-wrap:anywhere]">{sendStatus.reason}</span>
            </div>
          ) : (
            <div className="space-y-2 min-w-0 max-w-full">
              {activeChannelId === 'general' && (
                <label className="flex items-center justify-between gap-3 px-3 py-2 rounded-lg bg-[#0F0F13] border border-white/[0.08] cursor-pointer select-none min-w-0 max-w-full">
                  <span className="flex items-center gap-2 min-w-0">
                    <Mail
                      className={`w-3.5 h-3.5 shrink-0 ${
                        notifyGeneralEmail ? 'text-amber-400' : 'text-zinc-400'
                      }`}
                    />
                    <span className="text-xs font-semibold text-zinc-200 min-w-0 break-words [overflow-wrap:anywhere]">
                      {pickText(
                        lang,
                        'إرسال إشعار بالبريد الإلكتروني للأعضاء المسجلين',
                        'Send email notification to registered members'
                      )}
                    </span>
                    {activeChannel.sendPermission === 'admins_only' && (
                      <span className="hidden sm:inline text-[11px] text-amber-400 shrink-0">
                        {pickText(
                          lang,
                          '(مفعّل تلقائياً في وضع الإعلانات)',
                          '(Auto-enabled in announcement mode)'
                        )}
                      </span>
                    )}
                  </span>
                  <span className="relative inline-flex items-center shrink-0">
                    <input
                      type="checkbox"
                      role="switch"
                      aria-checked={notifyGeneralEmail}
                      checked={notifyGeneralEmail}
                      onChange={(e) => setNotifyGeneralEmail(e.target.checked)}
                      className="sr-only"
                    />
                    <span
                      className={`w-9 h-5 rounded-full transition-colors flex items-center px-0.5 ${
                        notifyGeneralEmail ? 'bg-[#630404]' : 'bg-white/[0.15]'
                      }`}
                    >
                      <span
                        className={`w-4 h-4 rounded-full bg-white shadow transition-transform ${
                          notifyGeneralEmail
                            ? isEn
                              ? 'translate-x-4'
                              : '-translate-x-4'
                            : 'translate-x-0'
                        }`}
                      />
                    </span>
                  </span>
                </label>
              )}
              <div className="flex items-end gap-1 sm:gap-2 min-w-0 max-w-full bg-[#0F0F13] border border-white/[0.1] focus-within:border-[#630404]/70 rounded-xl p-1.5 sm:p-2 transition-colors">
              <button
                type="button"
                title={
                  activeChannel.allowStickers || isAdmin
                    ? pickText(lang, 'الملصقات', 'Stickers')
                    : pickText(lang, 'الملصقات معطّلة في هذه القناة', 'Stickers are disabled in this channel')
                }
                aria-label={pickText(lang, 'إرسال ملصق', 'Send sticker')}
                disabled={!activeChannel.allowStickers && !isAdmin}
                onClick={() => {
                  setStickerOpen((v) => !v);
                  setMediaOpen(false);
                }}
                className={`p-2 rounded-lg transition-colors cursor-pointer shrink-0 disabled:opacity-40 disabled:cursor-not-allowed ${
                  stickerOpen
                    ? 'bg-[#630404]/20 text-[#C94444]'
                    : 'text-zinc-400 hover:text-white hover:bg-white/[0.06]'
                }`}
              >
                <Sticker className="w-4 h-4" />
              </button>

              <button
                type="button"
                title={
                  activeChannel.allowMedia || isAdmin
                    ? pickText(lang, 'إرفاق وسائط', 'Attach media')
                    : pickText(lang, 'الوسائط معطّلة في هذه القناة', 'Media is disabled in this channel')
                }
                aria-label={pickText(lang, 'إرفاق وسائط', 'Attach media')}
                disabled={!activeChannel.allowMedia && !isAdmin}
                onClick={() => {
                  setMediaOpen((v) => !v);
                  setStickerOpen(false);
                }}
                className="p-2 rounded-lg text-zinc-400 hover:text-white hover:bg-white/[0.06] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer shrink-0"
              >
                <ImageIcon className="w-4 h-4" />
              </button>

              <button
                type="button"
                title={
                  voiceActive
                    ? pickText(lang, 'إيقاف وإرسال الرسالة الصوتية', 'Stop and send voice note')
                    : activeChannel.allowVoiceNotes || isAdmin
                    ? pickText(lang, 'تسجيل رسالة صوتية', 'Record voice note')
                    : pickText(lang, 'الرسائل الصوتية معطّلة في هذه القناة', 'Voice notes are disabled in this channel')
                }
                aria-label={pickText(lang, 'رسالة صوتية', 'Voice note')}
                disabled={!voiceActive && !activeChannel.allowVoiceNotes && !isAdmin}
                onClick={() => void handleToggleVoice()}
                className={`p-2 rounded-lg transition-colors cursor-pointer shrink-0 disabled:opacity-40 disabled:cursor-not-allowed ${
                  voiceActive
                    ? 'bg-[#630404] text-white'
                    : 'text-zinc-400 hover:text-white hover:bg-white/[0.06]'
                }`}
              >
                {voiceActive ? <Square className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              </button>

              {voiceActive ? (
                <div className="flex-1 min-w-0 flex items-center justify-between gap-2 px-2 sm:px-3 py-2 text-sm text-white">
                  <span className="font-semibold truncate">
                    {pickText(lang, 'جارٍ تسجيل رسالة صوتية...', 'Recording voice note...')}
                  </span>
                  <span className="font-mono tabular-nums text-[#C94444] shrink-0">
                    {formatDuration(voiceSeconds)}
                  </span>
                </div>
              ) : (
                <textarea
                  ref={composerRef}
                  rows={1}
                  value={draft}
                  onChange={(e) => handleDraftChange(e.target.value)}
                  onBlur={clearTypingPing}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      void sendMessage({ type: 'text', text: draft });
                    }
                  }}
                  placeholder={pickText(
                    lang,
                    `اكتب رسالة في #${activeChannelCopy.name}... (استخدم @ للإشارة)`,
                    `Message #${activeChannelCopy.name}... (use @ to mention)`
                  )}
                  className="flex-1 min-w-0 bg-transparent resize-none max-h-32 py-2 px-1.5 text-sm text-white placeholder:text-zinc-500 focus:outline-none leading-relaxed"
                />
              )}

              <div className="relative shrink-0">
                {/* Launch ripple ring + flying paper plane with curved wind contrail */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 z-30 overflow-visible no-print"
                >
                  <AnimatePresence>
                    {launchPlaneIds.map((planeId) => {
                      const dirSign = isEn ? -1 : 1;
                      return (
                        <React.Fragment key={planeId}>
                          <span className="sagb-send-ripple absolute inset-0 rounded-lg border-2 border-[#8F1219]/75" />

                          {/* Curved dashed wind trail */}
                          <motion.svg
                            viewBox="0 0 180 140"
                            fill="none"
                            initial={{ opacity: 0 }}
                            animate={{ opacity: [0, 0.9, 0.55, 0] }}
                            exit={{ opacity: 0 }}
                            transition={{ duration: 0.72, ease: [0.22, 1, 0.36, 1] }}
                            className="absolute bottom-1/2 w-[170px] h-[132px]"
                            style={
                              isEn
                                ? { right: '50%', transform: 'scaleX(-1)' }
                                : { left: '50%' }
                            }
                          >
                            <motion.path
                              d="M 4 128 Q 36 112 72 78 T 168 12"
                              stroke="#6E0C12"
                              strokeWidth="2.2"
                              strokeLinecap="round"
                              strokeDasharray="6 6"
                              initial={{ pathLength: 0, pathOffset: 0 }}
                              animate={{ pathLength: [0, 0.65, 0.35], pathOffset: [0, 0.25, 0.85] }}
                              transition={{ duration: 0.68, ease: [0.22, 1, 0.36, 1] }}
                            />
                          </motion.svg>

                          {/* Taking-off paper plane */}
                          <motion.span
                            initial={{ x: 0, y: 0, scale: 1, rotate: 0, opacity: 1 }}
                            animate={{
                              x: [0, -7 * dirSign, 34 * dirSign, 102 * dirSign, 158 * dirSign],
                              y: [0, 5, -24, -76, -124],
                              scale: [1, 0.86, 1.24, 0.94, 0.35],
                              rotate: [
                                0,
                                -14 * dirSign,
                                18 * dirSign,
                                10 * dirSign,
                                2 * dirSign,
                              ],
                              opacity: [1, 1, 1, 0.78, 0],
                            }}
                            exit={{ opacity: 0 }}
                            transition={{
                              duration: 0.72,
                              times: [0, 0.14, 0.42, 0.76, 1],
                              ease: [0.22, 1, 0.36, 1],
                            }}
                            className="absolute inset-0 flex items-center justify-center"
                          >
                            <span className="w-8 h-8 rounded-full bg-gradient-to-br from-[#8F1219] to-[#5A0A0E] text-white shadow-[0_6px_18px_rgba(90,10,14,0.55)] ring-1 ring-white/30 flex items-center justify-center">
                              <Send
                                className="w-4 h-4"
                                style={{
                                  color: '#ffffff',
                                  transform: isEn ? 'scaleX(-1)' : undefined,
                                }}
                              />
                            </span>
                          </motion.span>
                        </React.Fragment>
                      );
                    })}
                  </AnimatePresence>
                </div>

                <button
                  type="button"
                  aria-label={pickText(lang, 'إرسال الرسالة', 'Send message')}
                  disabled={sending || (!voiceActive && draft.trim().length === 0)}
                  onClick={() => {
                    if (voiceActive) {
                      void handleToggleVoice();
                    } else {
                      void sendMessage({ type: 'text', text: draft });
                    }
                  }}
                  className="relative z-10 p-2.5 rounded-lg bg-[#630404] hover:bg-[#8A0B0B] disabled:opacity-40 disabled:cursor-not-allowed text-white transition-colors cursor-pointer shrink-0"
                >
                  <Send
                    key={launchPlaneIds[launchPlaneIds.length - 1] ?? 0}
                    className={`w-4 h-4 ${launchPlaneIds.length > 0 ? 'sagb-plane-reload' : ''}`}
                    style={{ color: '#ffffff' }}
                  />
                </button>
              </div>
            </div>
            </div>
          )}
        </div>
        </>
        )}
      </section>

      {/* WhatsApp-Style Channel Admin Controls Drawer */}
      <AnimatePresence>
        {controlsOpen && isModerator && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setControlsOpen(false)}
              className="fixed inset-0 z-40 bg-black/70 backdrop-blur-sm"
            />
            <motion.aside
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              className="fixed inset-y-0 left-0 z-50 w-full max-w-[380px] bg-[#0F0F13] border-r border-white/[0.1] flex flex-col shadow-2xl"
            >
              <div className="px-5 py-4 border-b border-white/[0.08] flex items-center justify-between">
                <div>
                  <h3 className="text-base font-extrabold text-white">
                    {pickText(lang, `إعدادات #${activeChannelCopy.name}`, `#${activeChannelCopy.name} Settings`)}
                  </h3>
                  <p className="text-xs text-[#A1A1AA] mt-0.5">
                    {pickText(lang, 'تحكم فوري بصلاحيات الإرسال والكتم', 'Live send permissions & mutes')}
                  </p>
                </div>
                <button
                  type="button"
                  aria-label={pickText(lang, 'إغلاق الإعدادات', 'Close settings')}
                  onClick={() => setControlsOpen(false)}
                  className="p-2 rounded-lg text-zinc-400 hover:text-white hover:bg-white/[0.06] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-5 space-y-6">
                {/* Lock Toggle */}
                <div className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[#14141A] border border-white/[0.08]">
                  <div className="flex items-center gap-3">
                    {activeChannel.locked ? (
                      <Lock className="w-4 h-4 text-amber-400 shrink-0" />
                    ) : (
                      <Unlock className="w-4 h-4 text-emerald-400 shrink-0" />
                    )}
                    <div>
                      <div className="text-sm font-bold text-white">
                        {pickText(lang, 'قفل القناة', 'Lock Channel')}
                      </div>
                      <div className="text-xs text-[#A1A1AA]">
                        {activeChannel.locked
                          ? pickText(lang, 'مقفلة حالياً للأعضاء', 'Currently locked for members')
                          : pickText(lang, 'مفتوحة للمحادثة', 'Open for discussion')}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={savingSettings}
                    onClick={() => void updateChannelSettings({ locked: !activeChannel.locked })}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                      activeChannel.locked
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                        : 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                    }`}
                  >
                    {activeChannel.locked
                      ? pickText(lang, 'فتح القناة', 'Unlock')
                      : pickText(lang, 'قفل', 'Lock')}
                  </button>
                </div>

                {/* Send Permission Segmented Control */}
                <div className="space-y-2.5">
                  <div className="text-xs font-bold text-zinc-300">
                    {pickText(lang, 'من يمكنه إرسال الرسائل؟', 'Who can send messages?')}
                  </div>
                  <div className="grid grid-cols-1 gap-2">
                    {(
                      [
                        {
                          id: 'all',
                          title: pickText(lang, 'الجميع', 'Everyone'),
                          desc: pickText(lang, 'كل الأعضاء المعتمدين في القناة', 'All approved channel members'),
                        },
                        {
                          id: 'admins_and_heads',
                          title: pickText(lang, 'الإدارة والمديرون', 'Admins & Dept Heads'),
                          desc: pickText(lang, 'الأدمن ومديرو الأقسام فقط', 'Admins and department heads only'),
                        },
                        {
                          id: 'admins_only',
                          title: pickText(lang, 'وضع الإعلانات (الأدمن فقط)', 'Announcements (Admins Only)'),
                          desc: pickText(lang, 'إرسال تنبيهات رسمية لجميع أعضاء القناة', 'Official broadcasts to channel members'),
                        },
                      ] as const
                    ).map((opt) => {
                      const active = activeChannel.sendPermission === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          disabled={savingSettings}
                          onClick={() => void updateChannelSettings({ sendPermission: opt.id })}
                          className={`${isEn ? 'text-left' : 'text-right'} p-3 rounded-xl border transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#630404]/15 border-[#630404]/50 text-white'
                              : 'bg-[#14141A] border-white/[0.08] text-zinc-300 hover:bg-white/[0.04]'
                          }`}
                        >
                          <div className="text-sm font-bold">{opt.title}</div>
                          <div className="text-xs text-[#A1A1AA] mt-0.5">{opt.desc}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Content Policy Toggles */}
                <div className="space-y-2.5">
                  <div className="text-xs font-bold text-zinc-300">
                    {pickText(lang, 'سياسات المحتوى', 'Content Policies')}
                  </div>
                  <div className="divide-y divide-white/[0.06] rounded-xl bg-[#14141A] border border-white/[0.08]">
                    {(
                      [
                        { key: 'allowMedia', label: pickText(lang, 'السماح بإرسال الوسائط', 'Allow media') },
                        { key: 'allowLinks', label: pickText(lang, 'السماح بإرسال الروابط', 'Allow links') },
                        { key: 'allowVoiceNotes', label: pickText(lang, 'السماح بالرسائل الصوتية', 'Allow voice notes') },
                        { key: 'allowStickers', label: pickText(lang, 'السماح بالملصقات', 'Allow stickers') },
                      ] as const
                    ).map((toggle) => {
                      const enabled = activeChannel[toggle.key];
                      return (
                        <div
                          key={toggle.key}
                          className="flex items-center justify-between gap-3 px-4 py-3"
                        >
                          <span className="text-sm text-zinc-200">{toggle.label}</span>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={enabled}
                            disabled={savingSettings}
                            onClick={() =>
                              void updateChannelSettings({ [toggle.key]: !enabled })
                            }
                            className={`w-11 h-6 rounded-full p-0.5 border transition-colors cursor-pointer shrink-0 ${
                              enabled
                                ? 'bg-[#630404] border-[#630404]'
                                : 'bg-[#0F0F13] border-white/[0.28]'
                            }`}
                          >
                            <span
                              className={`block w-4.5 h-4.5 rounded-full transition-transform ${
                                enabled
                                  ? `${isEn ? 'translate-x-5' : '-translate-x-5'} bg-white theme-keep-white`
                                  : 'translate-x-0 bg-[#630404]'
                              }`}
                            />
                          </button>
                        </div>
                      );
                    })}
                  </div>

                  {/* Sticker Upload Permission Control */}
                  <div className="pt-2 space-y-2">
                    <div className="text-xs font-bold text-zinc-300">
                      {pickText(lang, 'من يمكنه رفع ملصقات مخصصة؟', 'Who can upload custom stickers?')}
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(
                        [
                          { id: 'admins_only', label: pickText(lang, 'الأدمن فقط', 'Admins') },
                          { id: 'admins_and_heads', label: pickText(lang, 'والمديرون', '+ Heads') },
                          { id: 'all', label: pickText(lang, 'الجميع', 'Everyone') },
                        ] as const
                      ).map((opt) => {
                        const active = activeChannel.stickerUploadPermission === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            disabled={savingSettings}
                            onClick={() =>
                              void updateChannelSettings({ stickerUploadPermission: opt.id })
                            }
                            className={`py-2 px-2 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                              active
                                ? 'bg-[#630404]/20 border-[#630404]/60 text-white'
                                : 'bg-[#14141A] border-white/[0.08] text-zinc-400 hover:text-white'
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Mute Member Section */}
                <div className="space-y-3 pt-2 border-t border-white/[0.08]">
                  <div className="flex items-center gap-2 text-xs font-bold text-zinc-300">
                    <VolumeX className="w-4 h-4 text-[#8A0B0B]" />
                    <span>{pickText(lang, 'كتم عضو داخل القناة', 'Mute Member')}</span>
                  </div>

                  <form onSubmit={handleMuteMember} className="space-y-2.5">
                    <select
                      value={muteTargetUid}
                      onChange={(e) => setMuteTargetUid(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-lg bg-[#14141A] border border-white/[0.1] text-sm text-white focus:outline-none focus:border-[#630404]"
                    >
                      <option value="">{pickText(lang, 'اختر العضو...', 'Select member...')}</option>
                      {muteCandidates.map((m) => (
                        <option key={m.uid} value={m.uid}>
                          {m.displayName} ({roleLabel(m.role, lang)})
                        </option>
                      ))}
                    </select>

                    <div className="grid grid-cols-4 gap-1.5">
                      {(
                        [
                          { id: '15m', label: pickText(lang, '15 د', '15m') },
                          { id: '1h', label: pickText(lang, 'ساعة', '1h') },
                          { id: '24h', label: pickText(lang, '24 س', '24h') },
                          { id: 'permanent', label: pickText(lang, 'دائم', 'Perm') },
                        ] as const
                      ).map((dur) => (
                        <button
                          key={dur.id}
                          type="button"
                          onClick={() => setMuteDuration(dur.id)}
                          className={`py-2 rounded-lg text-xs font-bold border cursor-pointer transition-colors ${
                            muteDuration === dur.id
                              ? 'bg-[#630404]/20 border-[#630404]/60 text-white'
                              : 'bg-[#14141A] border-white/[0.08] text-zinc-400 hover:text-white'
                          }`}
                        >
                          {dur.label}
                        </button>
                      ))}
                    </div>

                    <input
                      type="text"
                      value={muteReason}
                      onChange={(e) => setMuteReason(e.target.value)}
                      placeholder={pickText(lang, 'سبب الكتم (اختياري)', 'Reason (optional)')}
                      className="w-full px-3 py-2 rounded-lg bg-[#14141A] border border-white/[0.1] text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#630404]"
                    />

                    <button
                      type="submit"
                      disabled={!muteTargetUid}
                      className="w-full py-2.5 rounded-lg bg-[#630404] hover:bg-[#8A0B0B] disabled:opacity-40 text-xs font-bold text-white cursor-pointer"
                    >
                      {pickText(lang, 'تطبيق الكتم', 'Apply Mute')}
                    </button>
                  </form>

                  {/* Active Mutes List */}
                  {activeMutes.length > 0 && (
                    <div className="space-y-2 pt-2">
                      <div className="text-[11px] font-semibold text-zinc-500">
                        {pickText(
                          lang,
                          `المكتومون حالياً (${activeMutes.length})`,
                          `Currently muted (${activeMutes.length})`
                        )}
                      </div>
                      {activeMutes.map((m) => (
                        <div
                          key={m.uid}
                          className="p-3 rounded-lg bg-[#14141A] border border-white/[0.08] flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="text-sm font-bold text-white truncate">
                              {m.targetName}
                            </div>
                            <div className="text-xs text-[#A1A1AA] truncate tabular-nums">
                              {m.permanent
                                ? pickText(lang, 'كتم دائم', 'Permanent')
                                : m.mutedUntil
                                ? pickText(
                                    lang,
                                    `حتى ${formatPortalDateTime(m.mutedUntil, lang)}`,
                                    `Until ${formatPortalDateTime(m.mutedUntil, lang)}`
                                  )
                                : pickText(lang, 'كتم مؤقت', 'Temporary')}
                              {m.reason ? ` · ${m.reason}` : ''}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => void handleUnmuteMember(m.uid, m.targetName)}
                            className="px-2.5 py-1 rounded-md bg-white/[0.06] hover:bg-white/[0.12] text-xs font-semibold text-zinc-200 cursor-pointer shrink-0"
                          >
                            {pickText(lang, 'إلغاء الكتم', 'Unmute')}
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      {/* Seen By Details Modal (Instagram-style) */}
      <AnimatePresence>
        {seenModalMsgId && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setSeenModalMsgId(null)}
              className="fixed inset-0 z-40 bg-black/70 backdrop-blur-sm"
            />
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label={pickText(lang, 'شوهدت بواسطة', 'Seen by')}
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 6 }}
              transition={{ duration: 0.16 }}
              className="fixed z-50 left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[92vw] max-w-[360px] bg-[#0F0F13] border border-white/[0.12] rounded-2xl shadow-2xl overflow-hidden"
            >
              <div className="px-4 py-3.5 border-b border-white/[0.08] flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Eye className="w-4 h-4 text-[#8A0B0B]" />
                  <h3 className="text-sm font-bold text-white">
                    {pickText(
                      lang,
                      `شوهدت بواسطة (${activeSeenReaders.length})`,
                      `Seen by (${activeSeenReaders.length})`
                    )}
                  </h3>
                </div>
                <button
                  type="button"
                  aria-label={pickText(lang, 'إغلاق القائمة', 'Close list')}
                  onClick={() => setSeenModalMsgId(null)}
                  className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/[0.06] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="max-h-[320px] overflow-y-auto divide-y divide-white/[0.06]">
                {activeSeenReaders.length === 0 ? (
                  <div className="p-6 text-center text-xs text-zinc-400">
                    {pickText(
                      lang,
                      'لم يشاهد هذه الرسالة أي عضو آخر بعد.',
                      'No one else has seen this message yet.'
                    )}
                  </div>
                ) : (
                  activeSeenReaders.map((reader) => {
                    const readerMember = memberByUid.get(reader.uid) || null;
                    return (
                      <div
                        key={reader.uid}
                        className="px-4 py-3 flex items-center gap-3"
                      >
                        <AvatarWithFlame
                          member={readerMember}
                          name={reader.displayName}
                          src={reader.photoURL}
                          uid={reader.uid}
                          previewMeta={{ role: reader.role }}
                          size="sm"
                          showFlameChip={false}
                          className="rounded-full"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-bold text-white truncate">
                            {reader.displayName}
                          </div>
                          {readerMember ? (
                            <MaroonBadgeStrip member={readerMember} maxBadges={1} compact className="mt-1" />
                          ) : (
                            <div className="text-xs text-[#A1A1AA]">
                              {roleLabel(reader.role, lang)}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
};
