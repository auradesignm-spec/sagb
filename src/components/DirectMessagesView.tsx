import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Loader2, Mail, MessageSquareLock, Send } from 'lucide-react';
import {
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
  type QueryDocumentSnapshot,
} from 'firebase/firestore';
import { usePortal } from '../context/PortalContext';
import { usePageVisible } from '../hooks/useQuotaGuards';
import { db } from '../lib/firebase';
import {
  buildDmThreadId,
  dmMessageSchema,
  formatMuscatDateTime,
  mapGovernanceErrorMessage,
} from '../lib/governance';
import { pickText, useLang } from '../lib/i18n';
import { canUseDm } from '../lib/permissions';
import { generateSafeId } from '../lib/rbac';
import type { DmMessage } from '../types/sagb';
import { AccessLockedView } from './AccessLockedView';
import { AvatarWithFlame } from './AvatarWithFlame';
import { MaroonBadgeStrip } from './MemberIdentityRow';

const PAGE_SIZE = 30;

export const DirectMessagesView: React.FC = () => {
  const { currentUser, members, sessionMode, showToast } = usePortal();
  const lang = useLang();
  const isEn = lang === 'en';
  const isVisible = usePageVisible();
  const allowed = canUseDm(currentUser);

  const [selectedUid, setSelectedUid] = useState<string>('');
  const [messages, setMessages] = useState<DmMessage[]>([]);
  const [olderMessages, setOlderMessages] = useState<DmMessage[]>([]);
  const [cursor, setCursor] = useState<QueryDocumentSnapshot | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const endRef = useRef<HTMLDivElement>(null);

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

  // Pause onSnapshot listener automatically when tab is hidden
  useEffect(() => {
    if (!allowed || !threadId || !isVisible || sessionMode !== 'firebase') {
      return;
    }
    setError('');
    setOlderMessages([]);
    setCursor(null);
    setHasMore(false);

    const q = query(
      collection(db, 'dm_threads', threadId, 'messages'),
      orderBy('createdAt', 'desc'),
      limit(PAGE_SIZE)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const rows = snap.docs
          .map((d) => {
            const data = d.data() as Record<string, unknown>;
            return {
              id: d.id,
              threadId,
              senderId: String(data.senderId || ''),
              senderName: String(data.senderName || ''),
              text: String(data.text || ''),
              createdAt:
                typeof (data.createdAt as { toDate?: () => Date })?.toDate === 'function'
                  ? (data.createdAt as { toDate: () => Date }).toDate().toISOString()
                  : new Date().toISOString(),
            };
          })
          .reverse();
        setMessages(rows);
        if (snap.docs.length === PAGE_SIZE) {
          setCursor(snap.docs[snap.docs.length - 1]);
          setHasMore(true);
        } else {
          setHasMore(false);
        }
      },
      (err) => {
        setError(mapGovernanceErrorMessage(err, lang));
      }
    );
    return () => unsub();
  }, [allowed, threadId, isVisible, sessionMode, lang]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  if (!allowed) {
    return <AccessLockedView sectionName={pickText(lang, 'الرسائل الخاصة', 'Direct Messages')} />;
  }

  const loadOlder = async () => {
    if (!threadId || !cursor || loadingOlder) return;
    setLoadingOlder(true);
    try {
      const snap = await getDocs(
        query(
          collection(db, 'dm_threads', threadId, 'messages'),
          orderBy('createdAt', 'desc'),
          startAfter(cursor),
          limit(PAGE_SIZE)
        )
      );
      const rows = snap.docs
        .map((d) => {
          const data = d.data() as Record<string, unknown>;
          return {
            id: d.id,
            threadId,
            senderId: String(data.senderId || ''),
            senderName: String(data.senderName || ''),
            text: String(data.text || ''),
            createdAt:
              typeof (data.createdAt as { toDate?: () => Date })?.toDate === 'function'
                ? (data.createdAt as { toDate: () => Date }).toDate().toISOString()
                : new Date().toISOString(),
          };
        })
        .reverse();
      setOlderMessages((prev) => [...rows, ...prev]);
      setCursor(snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : null);
      setHasMore(snap.docs.length === PAGE_SIZE);
    } catch (err) {
      showToast(mapGovernanceErrorMessage(err, lang), 'error');
    } finally {
      setLoadingOlder(false);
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
        await setDoc(
          doc(db, 'dm_threads', threadId),
          {
            id: threadId,
            participants,
            participantNames: {
              [currentUser.uid]: (currentUser.displayName || 'عضو').slice(0, 80),
              [activePeer.uid]: (activePeer.displayName || 'عضو').slice(0, 80),
            },
            participantPhotos: {
              [currentUser.uid]: (currentUser.photoURL || '').slice(0, 500),
              [activePeer.uid]: (activePeer.photoURL || '').slice(0, 500),
            },
            lastMessage: parsed.data.text.slice(0, 140),
            lastMessageBy: currentUser.uid,
            lastMessageAt: serverTimestamp(),
            unreadBy: {
              [currentUser.uid]: 0,
              [activePeer.uid]: 1,
            },
          },
          { merge: true }
        );

        await setDoc(doc(db, 'dm_threads', threadId, 'messages', msgId), {
          id: msgId,
          threadId,
          senderId: currentUser.uid,
          senderName: (currentUser.displayName || 'عضو').slice(0, 80),
          text: parsed.data.text,
          createdAt: serverTimestamp(),
        });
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

              {combined.map((m) => {
                const mine = m.senderId === currentUser?.uid;
                const senderMember = mine ? currentUser : activePeer;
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
                      <div className="text-[10px] opacity-65 mt-1">
                        {formatMuscatDateTime(m.createdAt, lang)}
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
