export type CelebrationKind = 'onboarding' | 'task-completed' | 'points' | 'publish' | 'success';

export interface CelebrationPayload {
  id: number;
  title: string;
  subtitle?: string;
  badge?: string;
  tone: 'points' | 'publish' | 'success';
  kind?: CelebrationKind;
  points?: number;
  dedupeKey?: string;
  persistDedupe?: 'memory' | 'session';
}

export interface ConfettiConfig {
  particleCount: number;
  durationMs: number;
  spreadDeg: number;
  gravity: number;
  speedMin: number;
  speedMax: number;
  palette: readonly string[];
}

export const CELEBRATION_EVENT = 'sagb-celebration';
export const CELEBRATION_SESSION_STORAGE_KEY = 'sagb_celebrations_seen_v1';

/** Strict SAGB branded confetti palette (maroon, pure white, deep ink/charcoal). No rainbow colors. */
export const CONFETTI_PALETTE = ['#5A0A0E', '#6E0C12', '#FFFFFF', '#0A0A0A'] as const;

const MIN_DURATION_MS = 1200;
const MAX_DURATION_MS = 2200;
const MAX_SESSION_KEYS = 100;

let nextCelebrationId = 1;
const memorySeenKeys = new Set<string>();

function readSessionSeenKeys(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.sessionStorage.getItem(CELEBRATION_SESSION_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === 'string')
      : [];
  } catch {
    return [];
  }
}

function writeSessionSeenKeys(keys: string[]): void {
  if (typeof window === 'undefined') return;
  try {
    const trimmed = keys.slice(-MAX_SESSION_KEYS);
    window.sessionStorage.setItem(CELEBRATION_SESSION_STORAGE_KEY, JSON.stringify(trimmed));
  } catch {
    // Ignore storage quota or privacy-mode errors safely.
  }
}

export function hasCelebrationBeenSeen(
  dedupeKey: string | undefined,
  persist: 'memory' | 'session' = 'memory'
): boolean {
  if (!dedupeKey) return false;
  if (memorySeenKeys.has(dedupeKey)) return true;
  if (persist === 'session') {
    const list = readSessionSeenKeys();
    if (list.includes(dedupeKey)) {
      memorySeenKeys.add(dedupeKey);
      return true;
    }
  }
  return false;
}

export function markCelebrationSeen(
  dedupeKey: string | undefined,
  persist: 'memory' | 'session' = 'memory'
): void {
  if (!dedupeKey) return;
  memorySeenKeys.add(dedupeKey);
  if (persist === 'session') {
    const list = readSessionSeenKeys();
    if (!list.includes(dedupeKey)) {
      list.push(dedupeKey);
      writeSessionSeenKeys(list);
    }
  }
}

export function clampConfettiDuration(ms: number): number {
  return Math.min(MAX_DURATION_MS, Math.max(MIN_DURATION_MS, Math.round(ms)));
}

/** Computes intensity and timing strictly within the 1.2s–2.2s self-cleanup window. */
export function getConfettiConfig(
  input: Pick<CelebrationPayload, 'kind' | 'tone' | 'points'>
): ConfettiConfig {
  const effectiveKind: CelebrationKind =
    input.kind ?? (input.tone === 'points' ? 'points' : input.tone === 'publish' ? 'publish' : 'success');

  if (effectiveKind === 'points') {
    const pts = Math.abs(Number.isFinite(input.points) ? (input.points as number) : 25);
    if (pts <= 15) {
      return {
        particleCount: 42,
        durationMs: clampConfettiDuration(1250),
        spreadDeg: 52,
        gravity: 0.42,
        speedMin: 6.5,
        speedMax: 11.5,
        palette: CONFETTI_PALETTE,
      };
    }
    if (pts <= 50) {
      return {
        particleCount: 78,
        durationMs: clampConfettiDuration(1600),
        spreadDeg: 68,
        gravity: 0.44,
        speedMin: 7.5,
        speedMax: 13.5,
        palette: CONFETTI_PALETTE,
      };
    }
    if (pts <= 150) {
      return {
        particleCount: 115,
        durationMs: clampConfettiDuration(1900),
        spreadDeg: 80,
        gravity: 0.45,
        speedMin: 8.5,
        speedMax: 15.5,
        palette: CONFETTI_PALETTE,
      };
    }
    return {
      particleCount: 150,
      durationMs: clampConfettiDuration(2150),
      spreadDeg: 90,
      gravity: 0.46,
      speedMin: 9.5,
      speedMax: 17.0,
      palette: CONFETTI_PALETTE,
    };
  }

  if (effectiveKind === 'onboarding') {
    return {
      particleCount: 95,
      durationMs: clampConfettiDuration(1850),
      spreadDeg: 76,
      gravity: 0.42,
      speedMin: 8.0,
      speedMax: 14.5,
      palette: CONFETTI_PALETTE,
    };
  }

  if (effectiveKind === 'task-completed') {
    return {
      particleCount: 70,
      durationMs: clampConfettiDuration(1550),
      spreadDeg: 64,
      gravity: 0.44,
      speedMin: 7.0,
      speedMax: 13.0,
      palette: CONFETTI_PALETTE,
    };
  }

  return {
    particleCount: 56,
    durationMs: clampConfettiDuration(1400),
    spreadDeg: 58,
    gravity: 0.44,
    speedMin: 6.8,
    speedMax: 12.2,
    palette: CONFETTI_PALETTE,
  };
}

/**
 * Triggers a client-only branded celebration event.
 * Returns `false` if deduplicated or skipped (e.g. SSR).
 * Zero Firestore/backend reads or writes.
 */
export function triggerCelebration(input: Omit<CelebrationPayload, 'id'>): boolean {
  if (typeof window === 'undefined') return false;
  const persist = input.persistDedupe ?? 'memory';
  if (input.dedupeKey && hasCelebrationBeenSeen(input.dedupeKey, persist)) {
    return false;
  }
  if (input.dedupeKey) {
    markCelebrationSeen(input.dedupeKey, persist);
  }
  const payload: CelebrationPayload = {
    id: nextCelebrationId++,
    ...input,
  };
  window.dispatchEvent(new CustomEvent<CelebrationPayload>(CELEBRATION_EVENT, { detail: payload }));
  return true;
}

export function resetCelebrationDedupeForTests(): void {
  memorySeenKeys.clear();
  nextCelebrationId = 1;
  if (typeof window !== 'undefined') {
    try {
      window.sessionStorage.removeItem(CELEBRATION_SESSION_STORAGE_KEY);
    } catch {
      // Ignore storage errors in test environments.
    }
  }
}
