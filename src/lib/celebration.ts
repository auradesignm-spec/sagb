export interface CelebrationPayload {
  id: number;
  title: string;
  subtitle?: string;
  badge?: string;
  tone: 'points' | 'publish' | 'success';
}

export const CELEBRATION_EVENT = 'sagb-celebration';

let nextCelebrationId = 1;

export function triggerCelebration(input: Omit<CelebrationPayload, 'id'>): void {
  if (typeof window === 'undefined') return;
  const payload: CelebrationPayload = {
    id: nextCelebrationId++,
    ...input,
  };
  window.dispatchEvent(new CustomEvent<CelebrationPayload>(CELEBRATION_EVENT, { detail: payload }));
}
