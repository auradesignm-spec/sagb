import { doc, getDoc, serverTimestamp, setDoc, writeBatch } from 'firebase/firestore';
import { db } from './firebase';
import { buildDmThreadId } from './governance';
import { generateSafeId } from './rbac';
import type { ChatChannelId, MemberProfile } from '../types/sagb';

function safePhoto(url?: string): string {
  if (!url) return '';
  if (url.startsWith('data:')) return '';
  return url.slice(0, 500);
}

/**
 * Best-effort delivery of an important event notice into a 1-on-1 Private Message thread
 * between sender (e.g. Admin / Reviewer) and recipient member.
 * Strictly obeys firestore.rules dm_threads participant invariants and never throws.
 */
export async function sendPrivateEventMessage(input: {
  sender: Pick<MemberProfile, 'uid' | 'displayName' | 'photoURL'>;
  recipient: { uid: string; displayName?: string; photoURL?: string };
  text: string;
}): Promise<boolean> {
  const senderUid = input.sender.uid?.trim();
  const recipientUid = input.recipient.uid?.trim();
  const cleanText = input.text.trim().slice(0, 2000);
  if (!senderUid || !recipientUid || senderUid === recipientUid || !cleanText) {
    return false;
  }

  const threadId = buildDmThreadId(senderUid, recipientUid);
  const participants = [senderUid, recipientUid].sort();
  const msgId = generateSafeId('dm');
  const participantNames = {
    [senderUid]: (input.sender.displayName || 'الإدارة').slice(0, 80),
    [recipientUid]: (input.recipient.displayName || 'عضو ساجب').slice(0, 80),
  };
  const participantPhotos = {
    [senderUid]: safePhoto(input.sender.photoURL),
    [recipientUid]: safePhoto(input.recipient.photoURL),
  };
  const lastMessage = cleanText.slice(0, 140);
  const unreadBy = {
    [senderUid]: 0,
    [recipientUid]: 1,
  };

  try {
    const threadRef = doc(db, 'dm_threads', threadId);
    const msgRef = doc(db, 'dm_threads', threadId, 'messages', msgId);
    const existing = await getDoc(threadRef).catch(() => null);

    const batch = writeBatch(db);
    if (existing && existing.exists()) {
      batch.update(threadRef, {
        participantNames,
        participantPhotos,
        lastMessage,
        lastMessageBy: senderUid,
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
        lastMessageBy: senderUid,
        lastMessageAt: serverTimestamp(),
        unreadBy,
      });
    }

    batch.set(msgRef, {
      id: msgId,
      threadId,
      senderId: senderUid,
      senderName: (input.sender.displayName || 'الإدارة').slice(0, 80),
      text: cleanText,
      deliveredTo: [senderUid, recipientUid],
      readBy: [senderUid],
      createdAt: serverTimestamp(),
    });

    await batch.commit();
    return true;
  } catch (err) {
    console.warn('[SAGB EventDispatch] Private DM delivery skipped/failed:', err);
    return false;
  }
}

/**
 * Best-effort delivery of an agency-wide or department-wide important event notice
 * into the Public/General Chat channel (or specified department channel).
 * Matches isValidChatMessage in firestore.rules exactly and never throws.
 */
export async function postPublicEventMessage(input: {
  sender: Pick<MemberProfile, 'uid' | 'displayName' | 'role' | 'photoURL'>;
  channelId?: ChatChannelId;
  text: string;
  mentions?: string[];
}): Promise<boolean> {
  const channelId: ChatChannelId = input.channelId || 'general';
  const cleanText = input.text.trim().slice(0, 2000);
  if (!input.sender.uid || !cleanText) return false;

  const allowedRole =
    input.sender.role === 'executive' ||
    input.sender.role === 'admin' ||
    input.sender.role === 'head' ||
    input.sender.role === 'department_head' ||
    input.sender.role === 'deputy_head'
      ? input.sender.role
      : 'member';

  const msgId = generateSafeId('msg');
  const photo = safePhoto(input.sender.photoURL);
  const mentions = Array.isArray(input.mentions)
    ? Array.from(new Set(input.mentions.filter(Boolean))).slice(0, 10)
    : [];

  try {
    const payload: Record<string, unknown> = {
      id: msgId,
      channelId,
      authorId: input.sender.uid,
      authorName: (input.sender.displayName || 'إدارة ساجب').slice(0, 80),
      authorRole: allowedRole,
      type: 'text',
      text: cleanText,
      mentions,
      pinned: false,
      deleted: false,
      readBy: [input.sender.uid],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (photo) {
      payload.authorPhotoURL = photo;
    }

    await setDoc(doc(db, 'chat_channels', channelId, 'messages', msgId), payload);
    return true;
  } catch (err) {
    console.warn('[SAGB EventDispatch] Public chat broadcast skipped/failed:', err);
    return false;
  }
}
