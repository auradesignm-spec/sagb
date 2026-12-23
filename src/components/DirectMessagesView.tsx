import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Loader2, Mail, MessageSquareLock, Send } from 'lucide-react';
import {
  arrayUnion,
  collection,
  doc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  startAfter,
  where,
  writeBatch,
  type QueryDocumentSnapshot,
} from 'firebase/firestore';
import { usePortal } from '../context/PortalContext';
import { usePageVisible } from '../hooks/useQuotaGuards';
import { auth, db } from '../lib/firebase';
import {
  buildDmThreadId,
  dmMessageSchema,
  formatMuscatDateTime,
  mapGovernanceErrorMessage,
  resolveDmMessageReceipt,
} from '../lib/governance';
import { pickText, useLang } from '../lib/i18n';
import { canUseDm } from '../lib/permissions';
import { generateSafeId } from '../lib/rbac';
import { dispatchTransactionalEmailNotification } from '../lib/transactionalEmail';
import type { DmMessage } from '../types/sagb';
import { AccessLockedView } from './AccessLockedView';
import { AvatarWithFlame } from './AvatarWithFlame';
import { MaroonBadgeStrip } from './MemberIdentityRow';
import { MessageReceiptTicks } from './MessageReceiptTicks';

const PAGE_SIZE = 30;
const THREADS_LIMIT = 50;

interface ExistingThreadMeta {
  lastMessage: string;
  lastMessageAt: string;
  unreadCount: number;
  lastReadAt: Record<string, string>;
}

function normalizeLastReadAt(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== 'object') return {};
  const result: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (v && typeof (v as { toDate?: () => Date }).toDate === 'function') {
      result[k] = (v as { toDate: () => Date }).toDate().toISOString();
    } else if (typeof v === 'string' && v) {
      result[k] = v;
    }
  }
  return result;
}

export const DirectMessagesView: React.FC = () => {
  const { currentUser, members, sessionMode, authReady, showToast, resolveMemberEmail } = usePortal();
  const lang = useLang();
  const isEn = lang === 'en';
  const isVisible = usePageVisible();
  const allowed = canUseDm(currentUser);

  const [selectedUid, setSelectedUid] = useState<string>('');
  const [threadsLoaded, setThreadsLoaded] = useState(false);
  const [threadMap, setThreadMap] = useState<Record<string, ExistingThreadMeta>>({});
  const [messages, setMessages] = useState<DmMessage[]>([]);
  const [olderMessages, setOlderMessages] = useState<DmMessage[]>([]);
  const [cursor, setCursor] = useState<QueryDocumentSnapshot | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const endRef = useRef<HTMLDivElement>(null);
  const activeUidRef = useRef<string>('');
  const activeThreadIdRef = useRef<string>('');
  const initialThreadsSettledRef = useRef<boolean>(false);
  const messagesUnsubRef = useRef<(() => void) | null>(null);
  const markedReadRef = useRef<Set<string>>(new Set());
  const readFallbackDoneRef = useRef<string>('');
  const [windowFocused, setWindowFocused] = useState<boolean>(
    () => (typeof document === 'undefined' ? true : document.hasFocus())
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onFocus = () => setWindowFocused(true);
    const onBlur = () => setWindowFocused(false);
    window.addEventListener('focus', onFocus);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  const peers = useMemo(
    () =>
      members.filter(
        (m) => m.uid !== currentUser?.uid && (m.approvalStatus === 'approved' || m.role === 'admin' || m.role === 'executive')
      ),
    [members, currentUser?.uid]
  );

  const activePeer = useMemo(
    () => peers.find((p) => p.uid === selectedUid) || null,
    [peers, selectedUid]
  );

  const threadId = useMemo(() => {
    if (!currentUser || !activePeer) return '';
    return buildDmThreadId(currentUser.uid, activePeer.uid);
  }, [currentUser, activePeer]);

  const threadExists = Boolean(threadId && threadMap[threadId]);

  // Keep refs synced synchronously so stale listener callbacks never update state or flash errors
  activeUidRef.current = currentUser?.uid || '';
  activeThreadIdRef.current = threadId;

  // Listen only to this user's own DM threads once authReady === true
  useEffect(() => {
    const subscribedUid = currentUser?.uid || '';
    activeUidRef.current = subscribedUid;
    initialThreadsSettledRef.current = false;
    setThreadsLoaded(false);
    setThreadMap({});
    setError('');
    if (!authReady || !allowed || !subscribedUid || !isVisible || sessionMode !== 'firebase') {
      return;
    }
    const q = query(
      collection(db, 'dm_threads'),
      where('participants', 'array-contains', subscribedUid),
      limit(THREADS_LIMIT)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        if (activeUidRef.current !== subscribedUid) return;
        const next: Record<string, ExistingThreadMeta> = {};
        for (const d of snap.docs) {
          const data = d.data() as Record<string, unknown>;
          const unreadMap =
            data.unreadBy && typeof data.unreadBy === 'object'
              ? (data.unreadBy as Record<string, unknown>)
              : {};
          const rawUnread = unreadMap[subscribedUid];
          next[d.id] = {
            lastMessage: typeof data.lastMessage === 'string' ? data.lastMessage : '',
            lastMessageAt:
              typeof (data.lastMessageAt as { toDate?: () => Date })?.toDate === 'function'
                ? (data.lastMessageAt as { toDate: () => Date }).toDate().toISOString()
                : '',
            unreadCount: typeof rawUnread === 'number' && rawUnread > 0 ? rawUnread : 0,
            lastReadAt: normalizeLastReadAt(data.lastReadAt),
          };
        }
        initialThreadsSettledRef.current = true;
        setThreadMap(next);
        setThreadsLoaded(true);
        setError('');
      },
      (err) => {
        if (activeUidRef.current !== subscribedUid) return;
        const wasSettled = initialThreadsSettledRef.current;
        initialThreadsSettledRef.current = true;
        setThreadsLoaded(true);
        if (!authReady || !wasSettled) {
          console.warn('[DirectMessagesView] Suppressed transient pre-settlement dm_threads error:', err);
          return;
        }
        console.warn('[DirectMessagesView] dm_threads listener error:', err);
        setError(mapGovernanceErrorMessage(err, lang));
      }
    );
    return () => {
      unsub();
    };
  }, [authReady, allowed, currentUser?.uid, isVisible, sessionMode, lang]);

  // Immediately detach any previous messages listener and reset panel state when activeThreadId changes
  useEffect(() => {
    if (messagesUnsubRef.current) {
      messagesUnsubRef.current();
      messagesUnsubRef.current = null;
    }
    activeThreadIdRef.current = threadId;
    markedReadRef.current.clear();
    readFallbackDoneRef.current = '';
    setError('');
    setMessages([]);
    setOlderMessages([]);
    setCursor(null);
    setHasMore(false);
  }, [threadId]);

  // Only subscribe to messages subcollection once authReady, initial thread list settled, and the parent doc exists.
  // Non-existent dm_threads/{threadId} are treated cleanly as empty draft threads with zero permission-denied errors.
  useEffect(() => {
    if (messagesUnsubRef.current) {
      messagesUnsubRef.current();
      messagesUnsubRef.current = null;
    }
    if (
      !authReady ||
      !allowed ||
      !threadId ||
      !threadsLoaded ||
      !threadExists ||
      !isVisible ||
      sessionMode !== 'firebase'
    ) {
      return;
    }
    const subscribedThreadId = threadId;
    let settledInitial = false;
    setError('');

    const q = query(
      collection(db, 'dm_threads', subscribedThreadId, 'messages'),
      orderBy('createdAt', 'desc'),
      limit(PAGE_SIZE)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        if (activeThreadIdRef.current !== subscribedThreadId) return;
        settledInitial = true;
        const rows = snap.docs
          .map((d) => {
            const data = d.data() as Record<string, unknown>;
            return {
              id: d.id,
              threadId: subscribedThreadId,
              senderId: String(data.senderId || ''),
              senderName: String(data.senderName || ''),
              text: String(data.text || ''),
              createdAt:
                typeof (data.createdAt as { toDate?: () => Date })?.toDate === 'function'
                  ? (data.createdAt as { toDate: () => Date }).toDate().toISOString()
                  : new Date().toISOString(),
              deliveredTo: Array.isArray(data.deliveredTo)
                ? (data.deliveredTo as unknown[]).map(String)
                : [],
              readBy: Array.isArray(data.readBy)
                ? (data.readBy as unknown[]).map(String)
                : [],
            };
          })
          .reverse();
        setError('');
        setMessages(rows);
        if (snap.docs.length === PAGE_SIZE) {
          setCursor(snap.docs[snap.docs.length - 1]);
          setHasMore(true);
        } else {
          setHasMore(false);
        }
      },
      (err) => {
        if (activeThreadIdRef.current !== subscribedThreadId) return;
        const code =
          typeof err === 'object' && err !== null && 'code' in err
            ? String((err as { code?: unknown }).code || '')
            : '';
        // Suppress transient permission-denied before auth + initial snapshot settle
        if (!authReady || (!settledInitial && code === 'permission-denied')) {
          settledInitial = true;
          console.warn('[DirectMessagesView] Suppressed transient messages permission error:', err);
          return;
        }
        settledInitial = true;
        setError(mapGovernanceErrorMessage(err, lang));
      }
    );
    messagesUnsubRef.current = unsub;
    return () => {
      unsub();
      if (messagesUnsubRef.current === unsub) {
        messagesUnsubRef.current = null;
      }
    };
  }, [authReady, allowed, threadId, threadsLoaded, threadExists, isVisible, sessionMode, lang]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  // Mark incoming DM messages as read via arrayUnion(currentUid) and update lastReadAt[currentUid] fallback
  useEffect(() => {
    const uid = currentUser?.uid || '';
    if (
      !authReady ||
      !uid ||
      !threadId ||
      !threadExists ||
      !isVisible ||
      !windowFocused ||
      sessionMode !== 'firebase'
    ) {
      return;
    }

    const unreadIncoming = messages
      .filter(
        (m) =>
          m.senderId &&
          m.senderId !== uid &&
          !(Array.isArray(m.readBy) && m.readBy.includes(uid)) &&
          !markedReadRef.current.has(m.id)
      )
      .slice(-15);

    const threadMeta = threadMap[threadId];
    const lastIncomingAt =
      messages.filter((m) => m.senderId !== uid).slice(-1)[0]?.createdAt || '';
    const needThreadFallback =
      unreadIncoming.length > 0 ||
      Boolean(threadMeta && threadMeta.unreadCount > 0) ||
      Boolean(lastIncomingAt && readFallbackDoneRef.current !== `${threadId}:${lastIncomingAt}`);

    if (unreadIncoming.length === 0 && !needThreadFallback) return;

    const targetThreadId = threadId;
    const fallbackKey = `${targetThreadId}:${lastIncomingAt || 'open'}`;
    const timer = window.setTimeout(() => {
      if (activeThreadIdRef.current !== targetThreadId) return;
      const batch = writeBatch(db);
      let ops = 0;

      const toMark = unreadIncoming.filter((m) => !markedReadRef.current.has(m.id));
      for (const m of toMark) {
        markedReadRef.current.add(m.id);
        batch.update(doc(db, 'dm_threads', targetThreadId, 'messages', m.id), {
          readBy: arrayUnion(uid),
        });
        ops += 1;
      }

      if (needThreadFallback) {
        readFallbackDoneRef.current = fallbackKey;
        batch.update(doc(db, 'dm_threads', targetThreadId), {
          [`lastReadAt.${uid}`]: serverTimestamp(),
          [`unreadBy.${uid}`]: 0,
        });
        ops += 1;
      }

      if (ops === 0) return;
      void batch.commit().catch(() => {
        for (const m of toMark) markedReadRef.current.delete(m.id);
        if (readFallbackDoneRef.current === fallbackKey) {
          readFallbackDoneRef.current = '';
        }
      });
    }, 350);

    return () => {
      window.clearTimeout(timer);
    };
  }, [authReady, currentUser?.uid, threadId, threadExists, isVisible, windowFocused, sessionMode, messages, threadMap]);

  if (!allowed) {
    return <AccessLockedView sectionName={pickText(lang, 'الرسائل الخاصة', 'Direct Messages')} />;
  }

  const loadOlder = async () => {
    const requestedThreadId = threadId;
    if (!requestedThreadId || !cursor || loadingOlder) return;
    setLoadingOlder(true);
    try {
      const snap = await getDocs(
        query(
          collection(db, 'dm_threads', requestedThreadId, 'messages'),
          orderBy('createdAt', 'desc'),
          startAfter(cursor),
          limit(PAGE_SIZE)
        )
      );
      if (activeThreadIdRef.current !== requestedThreadId) return;
      const rows = snap.docs
        .map((d) => {
          const data = d.data() as Record<string, unknown>;
          return {
            id: d.id,
            threadId: requestedThreadId,
            senderId: String(data.senderId || ''),
            senderName: String(data.senderName || ''),
            text: String(data.text || ''),
            createdAt:
              typeof (data.createdAt as { toDate?: () => Date })?.toDate === 'function'
                ? (data.createdAt as { toDate: () => Date }).toDate().toISOString()
                : new Date().toISOString(),
            deliveredTo: Array.isArray(data.deliveredTo)
              ? (data.deliveredTo as unknown[]).map(String)
              : [],
            readBy: Array.isArray(data.readBy)
              ? (data.readBy as unknown[]).map(String)
              : [],
          };
        })
        .reverse();
      setOlderMessages((prev) => [...rows, ...prev]);
      setCursor(snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : null);
      setHasMore(snap.docs.length === PAGE_SIZE);
    } catch (err) {
      if (activeThreadIdRef.current !== requestedThreadId) return;
      showToast(mapGovernanceErrorMessage(err, lang), 'error');
    } finally {
      if (activeThreadIdRef.current === requestedThreadId) {
        setLoadingOlder(false);
      }
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || !activePeer || !threadId || sending) return;
    const parsed = dmMessageSchema.safeParse({ text });
    if (!parsed.success) {
      showToast(parsed.error.issues[0]?.message || 'اكتب نص الرسالة أولاً.', 'error');
      return;
    }

    setSending(true);
    const msgId = generateSafeId('dm');
    const participants = [currentUser.uid, activePeer.uid].sort();
    try {
      if (sessionMode === 'firebase') {
        const writeThreadAndMessage = async () => {
          const batch = writeBatch(db);
          const threadRef = doc(db, 'dm_threads', threadId);
          const msgRef = doc(db, 'dm_threads', threadId, 'messages', msgId);
          const threadAlreadyExists = Boolean(threadMap[threadId]);

          const participantNames = {
            [currentUser.uid]: (currentUser.displayName || 'عضو').slice(0, 80),
            [activePeer.uid]: (activePeer.displayName || 'عضو').slice(0, 80),
          };
          const participantPhotos = {
            [currentUser.uid]:
              currentUser.photoURL && !currentUser.photoURL.startsWith('data:')
                ? currentUser.photoURL.slice(0, 500)
                : '',
            [activePeer.uid]:
              activePeer.photoURL && !activePeer.photoURL.startsWith('data:')
                ? activePeer.photoURL.slice(0, 500)
                : '',
          };
          const lastMessage = parsed.data.text.slice(0, 140);
          const unreadBy = {
            [currentUser.uid]: 0,
            [activePeer.uid]: 1,
          };

          if (threadAlreadyExists) {
            batch.update(threadRef, {
              participantNames,
              participantPhotos,
              lastMessage,
              lastMessageBy: currentUser.uid,
              lastMessageAt: serverTimestamp(),
              unreadBy,
            });
          } else {
            batch.set(threadRef, {
              id: threadId,
              participants,
              participantNames,
              participantPhotos,
              lastMessage,
              lastMessageBy: currentUser.uid,
              lastMessageAt: serverTimestamp(),
              unreadBy,
            });
          }

          batch.set(msgRef, {
            id: msgId,
            threadId,
            senderId: currentUser.uid,
            senderName: (currentUser.displayName || 'عضو').slice(0, 80),
            text: parsed.data.text,
            deliveredTo: [currentUser.uid, activePeer.uid],
            readBy: [currentUser.uid],
            createdAt: serverTimestamp(),
          });

          await batch.commit();
        };

        try {
          await writeThreadAndMessage();
        } catch (firstErr) {
          const code =
            typeof firstErr === 'object' && firstErr !== null && 'code' in firstErr
              ? String((firstErr as { code?: unknown }).code)
              : '';
          if (code === 'permission-denied' && auth.currentUser) {
            await auth.currentUser.getIdToken(true);
            await writeThreadAndMessage();
          } else {
            throw firstErr;
          }
        }

        const nowIso = new Date().toISOString();
        setError('');
        setThreadMap((prev) => ({
          ...prev,
          [threadId]: {
            lastMessage: parsed.data.text.slice(0, 140),
            lastMessageAt: nowIso,
            unreadCount: 0,
            lastReadAt: {
              ...(prev[threadId]?.lastReadAt || {}),
              [currentUser.uid]: nowIso,
            },
          },
        }));

        // Fire-and-forget in-app ON_DM_MESSAGE notification + email notification to peer
        const peerUid = activePeer.uid;
        const peerName = activePeer.displayName || 'عضو ساجب';
        const peerEmailKnown = activePeer.email;
        const msgPreview = parsed.data.text.slice(0, 300);
        const senderName = (currentUser.displayName || 'عضو').slice(0, 80);

        void (async () => {
          try {
            const notifId = generateSafeId('notif');
            await setDoc(doc(db, 'notifications', notifId), {
              id: notifId,
              recipientId: peerUid,
              type: 'ON_DM_MESSAGE',
              title: `رسالة خاصة جديدة من ${senderName}`.slice(0, 120),
              message: msgPreview.slice(0, 400),
              read: false,
              link: 'messages',
              createdAt: serverTimestamp(),
            });
          } catch {
            // Non-blocking notification failure
          }

          try {
            const email = peerEmailKnown || (await resolveMemberEmail(peerUid));
            if (!email) return;
            await dispatchTransactionalEmailNotification({
              to: email,
              eventType: 'dm_message',
              memberName: peerName,
              details: {
                adminName: senderName,
                notes: msgPreview,
                date: nowIso,
              },
            });
          } catch (emailErr) {
            console.error('[SAGB Email] Failed to send DM email:', emailErr);
          }
        })();
      } else {
        setMessages((prev) => [
          ...prev,
          {
            id: msgId,
            threadId,
            senderId: currentUser.uid,
            senderName: currentUser.displayName,
            text: parsed.data.text,
            createdAt: new Date().toISOString(),
          },
        ]);
      }
      setText('');
    } catch (err) {
      showToast(mapGovernanceErrorMessage(err, lang), 'error');
    } finally {
      setSending(false);
    }
  };

  const combined = [...olderMessages, ...messages];

  return (
    <div dir={isEn ? 'ltr' : 'rtl'} className="grid grid-cols-1 md:grid-cols-12 gap-4 min-h-[70vh]">
      {/* Peers list */}
      <aside className="md:col-span-4 lg:col-span-3 rounded-2xl bg-[#111115] border border-white/[0.08] overflow-hidden flex flex-col">
        <div className="p-4 border-b border-white/[0.08] flex items-center gap-2.5">
          <MessageSquareLock className="w-4 h-4 text-[#B52A2A]" />
          <h1 className="text-sm font-extrabold text-white">
            {pickText(lang, 'الرسائل الخاصة', 'Direct Messages')}
          </h1>
        </div>
        <div className="flex-1 overflow-y-auto divide-y divide-white/[0.05]">
          {peers.map((peer) => {
            const active = peer.uid === selectedUid;
            return (
              <button
                key={peer.uid}
                type="button"
                onClick={() => setSelectedUid(peer.uid)}
                className={`w-full p-3.5 flex items-center gap-3 text-right transition-colors ${
                  active ? 'bg-[#5A0A0E]/25 border-r-2 border-[#6E0C12]' : 'hover:bg-white/[0.03]'
                }`}
              >
                <AvatarWithFlame member={peer} name={peer.displayName} src={peer.photoURL} size="sm" />
                <div className="min-w-0 flex-1 space-y-0.5 text-start">
                  <div className="text-sm font-bold text-white truncate">{peer.displayName}</div>
                  <MaroonBadgeStrip member={peer} maxBadges={1} compact />
                  <div className="text-[11px] text-zinc-400 truncate">{peer.title}</div>
                </div>
              </button>
            );
          })}
          {peers.length === 0 && (
            <div className="p-6 text-center text-xs text-zinc-500">
              {pickText(lang, 'لا يوجد أعضاء متاحون للمراسلة.', 'No members available.')}
            </div>
          )}
        </div>
      </aside>

      {/* Thread panel */}
      <section className="md:col-span-8 lg:col-span-9 rounded-2xl bg-[#111115] border border-white/[0.08] flex flex-col overflow-hidden">
        {!activePeer ? (
          <div className="flex-1 flex flex-col items-center justify-center p-10 text-center text-zinc-400 gap-2">
            <Mail className="w-8 h-8 text-zinc-600" />
            <p className="text-sm font-semibold">
              {pickText(lang, 'اختر عضواً لبدء محادثة خاصة ومشفرة بينكما فقط.', 'Select a member to start a private 1-on-1 conversation.')}
            </p>
          </div>
        ) : (
          <>
            <div className="p-4 border-b border-white/[0.08] flex items-center gap-3">
              <AvatarWithFlame member={activePeer} name={activePeer.displayName} src={activePeer.photoURL} size="sm" />
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="text-sm font-extrabold text-white truncate">{activePeer.displayName}</div>
                  <MaroonBadgeStrip member={activePeer} maxBadges={2} compact />
                </div>
                <div className="text-[11px] text-zinc-400">
                  {pickText(lang, 'محادثة خاصة 1-on-1 · مرئية للطرفين فقط', 'Private 1-on-1 · Visible to participants only')}
                </div>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3 max-h-[55vh]">
              {hasMore && (
                <div className="text-center">
                  <button
                    type="button"
                    onClick={() => void loadOlder()}
                    disabled={loadingOlder}
                    className="h-8 px-3 rounded-lg border border-white/[0.12] text-xs font-semibold text-zinc-300 hover:text-white inline-flex items-center gap-1.5"
                  >
                    {loadingOlder && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    {pickText(lang, 'عرض رسائل أقدم', 'Load older messages')}
                  </button>
                </div>
              )}

              {error && (
                <div className="p-3 rounded-lg bg-red-500/15 border border-red-500/35 text-xs text-red-200">
                  {error}
                </div>
              )}

              {!error && combined.length === 0 && (
                <div className="py-16 text-center text-xs text-zinc-400">
                  {pickText(
                    lang,
                    `ابدأ أول رسالة خاصة مع ${activePeer.displayName}. المحادثة مرئية لكما فقط.`,
                    `Start your first private message with ${activePeer.displayName}. Visible to both of you only.`
                  )}
                </div>
              )}

              {combined.map((m) => {
                const mine = m.senderId === currentUser?.uid;
                const senderMember = mine ? currentUser : activePeer;
                const otherLastReadAt = threadMap[threadId]?.lastReadAt?.[activePeer.uid];
                const receiptStatus = mine
                  ? resolveDmMessageReceipt({
                      otherUid: activePeer.uid,
                      createdAt: m.createdAt,
                      readBy: m.readBy,
                      deliveredTo: m.deliveredTo,
                      otherLastReadAt,
                    })
                  : 'delivered';
                return (
                  <div
                    key={m.id}
                    className={`flex items-end gap-2 ${mine ? 'justify-start' : 'justify-end'}`}
                  >
                    {mine && (
                      <AvatarWithFlame member={senderMember} name={m.senderName} size="sm" showFlameChip={false} />
                    )}
                    <div
                      className={`max-w-[78%] px-3.5 py-2.5 rounded-2xl text-sm ${
                        mine
                          ? 'bg-[#5A0A0E] text-white'
                          : 'bg-[#0A0A0D] border border-white/[0.10] text-zinc-100'
                      }`}
                    >
                      <p className="whitespace-pre-wrap break-words">{m.text}</p>
                      <div className="text-[10px] opacity-80 mt-1 flex items-center gap-1.5 justify-end">
                        <span className="opacity-75">{formatMuscatDateTime(m.createdAt, lang)}</span>
                        {mine && (
                          <MessageReceiptTicks
                            status={receiptStatus}
                            reader={receiptStatus === 'seen' ? activePeer : null}
                            lang={lang}
                            seenAtLabel={
                              receiptStatus === 'seen' && otherLastReadAt
                                ? formatMuscatDateTime(otherLastReadAt, lang)
                                : undefined
                            }
                          />
                        )}
                      </div>
                    </div>
                    {!mine && (
                      <AvatarWithFlame member={senderMember} name={m.senderName} size="sm" showFlameChip={false} />
                    )}
                  </div>
                );
              })}
              <div ref={endRef} />
            </div>

            <form onSubmit={handleSend} className="p-3 border-t border-white/[0.08] flex items-center gap-2">
              <input
                type="text"
                value={text}
                onChange={(e) => setText(e.target.value)}
                maxLength={2000}
                placeholder={pickText(lang, 'اكتب رسالة خاصة...', 'Write a private message...')}
                className="flex-1 h-11 px-4 rounded-xl bg-[#0A0A0D] border border-white/[0.12] text-[16px] text-white focus:outline-none focus:border-[#6E0C12]"
              />
              <button
                type="submit"
                disabled={sending || !text.trim()}
                className="h-11 px-4 rounded-xl bg-[#5A0A0E] hover:bg-[#6E0C12] text-white text-sm font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              </button>
            </form>
          </>
        )}
      </section>
    </div>
  );
};
