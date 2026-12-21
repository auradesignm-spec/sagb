import type { ChatChannelId, ChatTypingUser } from '../types/sagb';

interface TypingBroadcastEvent {
  type: 'typing' | 'stop';
  channelId: ChatChannelId;
  uid: string;
  displayName: string;
  updatedAt: number;
}

const CHANNEL_NAME = 'sagb_ephemeral_presence_v1';
const TYPING_TTL_MS = 5000;

/**
 * Zero-DB ephemeral typing presence bus using BroadcastChannel.
 * Eliminates all Firestore writes/reads for typing indicators (which previously
 * caused O(N^2) real-time update amplification inside active chat channels).
 */
export function createEphemeralTypingBus(
  channelId: ChatChannelId,
  onUpdate: (users: ChatTypingUser[]) => void
) {
  const active = new Map<string, { displayName: string; updatedAt: number }>();
  let bc: BroadcastChannel | null = null;
  let lastEmitAt = 0;

  const emitSnapshot = () => {
    const now = Date.now();
    const list: ChatTypingUser[] = [];
    for (const [uid, meta] of active.entries()) {
      if (now - meta.updatedAt < TYPING_TTL_MS) {
        list.push({
          uid,
          displayName: meta.displayName,
          updatedAt: new Date(meta.updatedAt).toISOString(),
        });
      } else {
        active.delete(uid);
      }
    }
    onUpdate(list);
  };

  if (typeof BroadcastChannel !== 'undefined') {
    try {
      bc = new BroadcastChannel(CHANNEL_NAME);
      bc.onmessage = (event: MessageEvent<TypingBroadcastEvent>) => {
        const msg = event.data;
        if (!msg || msg.channelId !== channelId || !msg.uid) return;
        if (msg.type === 'typing') {
          active.set(msg.uid, { displayName: msg.displayName, updatedAt: msg.updatedAt });
        } else {
          active.delete(msg.uid);
        }
        emitSnapshot();
      };
    } catch {
      bc = null;
    }
  }

  const pruneTimer =
    typeof window !== 'undefined'
      ? window.setInterval(() => {
          if (active.size > 0) emitSnapshot();
        }, 2500)
      : null;

  return {
    sendTyping(uid: string, displayName: string) {
      if (!bc) return;
      const now = Date.now();
      if (now - lastEmitAt < 2000) return;
      lastEmitAt = now;
      try {
        bc.postMessage({
          type: 'typing',
          channelId,
          uid,
          displayName,
          updatedAt: now,
        } satisfies TypingBroadcastEvent);
      } catch {
        // Ignore closed channel errors
      }
    },
    sendStop(uid: string) {
      if (!bc) return;
      lastEmitAt = 0;
      try {
        bc.postMessage({
          type: 'stop',
          channelId,
          uid,
          displayName: '',
          updatedAt: Date.now(),
        } satisfies TypingBroadcastEvent);
      } catch {
        // Ignore closed channel errors
      }
    },
    dispose() {
      if (pruneTimer !== null && typeof window !== 'undefined') {
        window.clearInterval(pruneTimer);
      }
      if (bc) {
        try {
          bc.close();
        } catch {
          // Ignore close errors
        }
        bc = null;
      }
      active.clear();
    },
  };
}
