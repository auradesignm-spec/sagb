import {
  IDEA_DOMAINS,
  IDEA_REQUIREMENTS,
  normalizeIdeaCategory,
} from '../config/ideaFormFields';
import type {
  ChatChannelId,
  IdeaCategoryId,
  IdeaDomainId,
  IdeaDraft,
  IdeaRequirementId,
} from '../types/sagb';

const DRAFTS_STORAGE_PREFIX = 'sagb_idea_drafts_v1:';
const CHAT_DRAFT_PREFIX = 'sagb_chat_draft_v1:';
const MAX_LOCAL_DRAFTS = 40;

function getStorage(): Storage | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function getIdeaDraftsStorageKey(uid: string): string {
  return `${DRAFTS_STORAGE_PREFIX}${uid}`;
}

export function loadLocalIdeaDrafts(uid: string): IdeaDraft[] {
  if (!uid) return [];
  const store = getStorage();
  if (!store) return [];
  try {
    const raw = store.getItem(getIdeaDraftsStorageKey(uid));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is Record<string, unknown> => typeof item === 'object' && item !== null && typeof item.id === 'string')
      .map((item) => mapIdeaDraftDoc(String(item.id), item, Boolean(item.synced)))
      .filter((d) => d.authorId === uid || !d.authorId)
      .map((d) => ({ ...d, authorId: uid }))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .slice(0, MAX_LOCAL_DRAFTS);
  } catch {
    return [];
  }
}

export function saveLocalIdeaDrafts(uid: string, drafts: IdeaDraft[]): void {
  if (!uid) return;
  const store = getStorage();
  if (!store) return;
  try {
    const trimmed = [...drafts]
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .slice(0, MAX_LOCAL_DRAFTS);
    store.setItem(getIdeaDraftsStorageKey(uid), JSON.stringify(trimmed));
  } catch {
    // Ignore quota or privacy-mode errors safely.
  }
}

export function hasDraftContent(input: {
  title?: string;
  description?: string;
  category?: string;
  goal?: string;
  domain?: string;
  executionSummary?: string;
  requirements?: string[];
  estimatedDuration?: string;
  uniqueValue?: string;
  attachmentsOrNotes?: string;
}): boolean {
  return Boolean(
    (input.title && input.title.trim().length > 0) ||
      (input.description && input.description.trim().length > 0) ||
      (input.category && input.category.trim().length > 0) ||
      (input.goal && input.goal.trim().length > 0) ||
      (input.domain && input.domain.trim().length > 0) ||
      (input.executionSummary && input.executionSummary.trim().length > 0) ||
      (Array.isArray(input.requirements) && input.requirements.length > 0) ||
      (input.estimatedDuration && input.estimatedDuration.trim().length > 0) ||
      (input.uniqueValue && input.uniqueValue.trim().length > 0) ||
      (input.attachmentsOrNotes && input.attachmentsOrNotes.trim().length > 0)
  );
}

export function isDraftPublishable(draft: Pick<IdeaDraft, 'title' | 'description' | 'category'>): boolean {
  const cleanTitle = draft.title.trim();
  const cleanDesc = draft.description.trim();
  const normalizedCat = normalizeIdeaCategory(draft.category);
  return cleanTitle.length >= 3 && cleanDesc.length >= 10 && normalizedCat !== '';
}

export function draftToIdeaPayload(draft: IdeaDraft): {
  title: string;
  description: string;
  category: IdeaCategoryId | '';
  goal: string;
} {
  return {
    title: draft.title.trim().slice(0, 140),
    description: draft.description.trim().slice(0, 2500),
    category: normalizeIdeaCategory(draft.category),
    goal: (draft.goal || '').trim().slice(0, 600),
  };
}

function toIsoStringSafe(value: unknown): string {
  if (!value) return new Date().toISOString();
  if (typeof value === 'string') return value;
  if (
    typeof value === 'object' &&
    value !== null &&
    'toDate' in value &&
    typeof (value as { toDate: unknown }).toDate === 'function'
  ) {
    try {
      return (value as { toDate: () => Date }).toDate().toISOString();
    } catch {
      return new Date().toISOString();
    }
  }
  return new Date().toISOString();
}

export function mapIdeaDraftDoc(
  id: string,
  data: Record<string, unknown>,
  synced = true
): IdeaDraft {
  const rawCat = typeof data.category === 'string' ? data.category : '';
  const rawDomain = typeof data.domain === 'string' ? data.domain.trim() : '';
  const validDomain = IDEA_DOMAINS.some((d) => d.id === rawDomain)
    ? (rawDomain as IdeaDomainId)
    : '';
  const validReqs = Array.isArray(data.requirements)
    ? data.requirements
        .filter((r): r is IdeaRequirementId =>
          typeof r === 'string' && IDEA_REQUIREMENTS.some((item) => item.id === r)
        )
        .slice(0, 7)
    : [];

  const draft: IdeaDraft = {
    id,
    authorId: typeof data.authorId === 'string' ? data.authorId : '',
    title: typeof data.title === 'string' ? data.title.slice(0, 140) : '',
    category: normalizeIdeaCategory(rawCat),
    description: typeof data.description === 'string' ? data.description.slice(0, 2500) : '',
    goal: typeof data.goal === 'string' ? data.goal.slice(0, 600) : '',
    synced,
    createdAt: toIsoStringSafe(data.createdAt),
    updatedAt: toIsoStringSafe(data.updatedAt),
  };

  if (typeof data.submitterName === 'string' && data.submitterName.trim()) {
    draft.submitterName = data.submitterName.trim().slice(0, 80);
  }
  if (validDomain) draft.domain = validDomain;
  if (typeof data.executionSummary === 'string' && data.executionSummary.trim()) {
    draft.executionSummary = data.executionSummary.trim().slice(0, 500);
  }
  if (validReqs.length > 0) draft.requirements = validReqs;
  if (typeof data.estimatedDuration === 'string' && data.estimatedDuration.trim()) {
    draft.estimatedDuration = data.estimatedDuration.trim().slice(0, 100);
  }
  if (typeof data.uniqueValue === 'string' && data.uniqueValue.trim()) {
    draft.uniqueValue = data.uniqueValue.trim().slice(0, 300);
  }
  if (typeof data.attachmentsOrNotes === 'string' && data.attachmentsOrNotes.trim()) {
    draft.attachmentsOrNotes = data.attachmentsOrNotes.trim().slice(0, 300);
  }
  return draft;
}

/**
 * Merges remote Firestore drafts and local backup drafts without losing unsynced edits.
 * For colliding IDs, keeps whichever snapshot has the newer `updatedAt` timestamp.
 */
export function mergeIdeaDrafts(remoteDrafts: IdeaDraft[], localDrafts: IdeaDraft[]): IdeaDraft[] {
  const byId = new Map<string, IdeaDraft>();

  for (const r of remoteDrafts) {
    byId.set(r.id, { ...r, synced: true });
  }

  for (const l of localDrafts) {
    const existing = byId.get(l.id);
    if (!existing) {
      byId.set(l.id, l);
      continue;
    }
    const localTime = Date.parse(l.updatedAt) || 0;
    const remoteTime = Date.parse(existing.updatedAt) || 0;
    if (localTime > remoteTime && !l.synced) {
      byId.set(l.id, l);
    }
  }

  return Array.from(byId.values())
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, MAX_LOCAL_DRAFTS);
}

export function getChatDraftStorageKey(uid: string, channelId: ChatChannelId): string {
  return `${CHAT_DRAFT_PREFIX}${uid}:${channelId}`;
}

export function loadChatDraft(uid: string, channelId: ChatChannelId): string {
  if (!uid) return '';
  const store = getStorage();
  if (!store) return '';
  try {
    return store.getItem(getChatDraftStorageKey(uid, channelId)) || '';
  } catch {
    return '';
  }
}

export function saveChatDraft(uid: string, channelId: ChatChannelId, text: string): void {
  if (!uid) return;
  const store = getStorage();
  if (!store) return;
  try {
    const key = getChatDraftStorageKey(uid, channelId);
    if (!text.trim()) {
      store.removeItem(key);
    } else {
      store.setItem(key, text.slice(0, 2000));
    }
  } catch {
    // Ignore storage errors safely.
  }
}

export function getFirestoreErrorCode(err: unknown): string {
  if (typeof err === 'object' && err !== null && 'code' in err) {
    return String((err as { code?: unknown }).code || '').toLowerCase();
  }
  return '';
}

export function isTransientFirestoreError(err: unknown): boolean {
  const code = getFirestoreErrorCode(err);
  const raw = err instanceof Error ? err.message.toLowerCase() : String(err || '').toLowerCase();
  return (
    code === 'unavailable' ||
    code === 'deadline-exceeded' ||
    raw.includes('offline') ||
    raw.includes('network') ||
    raw.includes('failed to fetch') ||
    raw.includes('timeout')
  );
}

export function diagnoseSendError(
  err: unknown,
  context: 'idea' | 'chat' | 'draft',
  lang: 'ar' | 'en' = 'ar'
): string {
  const code = getFirestoreErrorCode(err);
  const raw = err instanceof Error ? err.message.toLowerCase() : String(err || '').toLowerCase();
  const isEn = lang === 'en';

  if (code === 'unauthenticated' || raw.includes('unauthenticated') || raw.includes('no auth')) {
    return isEn
      ? 'Your session has expired. Please sign in again and retry.'
      : 'انتهت جلسة تسجيل الدخول. يرجى إعادة تسجيل الدخول والمحاولة مجدداً.';
  }

  if (isTransientFirestoreError(err)) {
    if (context === 'idea') {
      return isEn
        ? 'Connection lost. Your idea has been saved safely in Drafts so you can publish it once online.'
        : 'انقطع الاتصال بالإنترنت. تم حفظ فكرتك بأمان في المسودات لتتمكن من إرسالها فور عودة الاتصال.';
    }
    if (context === 'chat') {
      return isEn
        ? 'Connection lost. Your message is kept safely in the composer so you can resend it.'
        : 'انقطع الاتصال بالإنترنت. تم الاحتفاظ بنص رسالتك لتتمكن من إعادة إرسالها فور عودة الاتصال.';
    }
    return isEn
      ? 'Offline mode: draft saved locally and will sync when you reconnect.'
      : 'أنت غير متصل حالياً: حُفظت المسودة محلياً وستتم مزامنتها عند عودة الاتصال.';
  }

  if (
    code === 'permission-denied' ||
    raw.includes('permission-denied') ||
    raw.includes('missing or insufficient permissions')
  ) {
    if (context === 'idea') {
      return isEn
        ? 'Permission denied while publishing. Verify your account is approved and assigned to the Ideas department.'
        : 'تم رفض نشر الفكرة بسبب الصلاحيات. تأكد من اعتماد حسابك وتعيينك في قسم الأفكار (أو نشر أحدث قواعد الحماية).';
    }
    if (context === 'chat') {
      return isEn
        ? 'Permission denied in this channel. You may be muted, the channel is locked, links are disabled, or your role needs syncing.'
        : 'تم رفض إرسال الرسالة حسب صلاحيات القناة أو الكتم أو منع الروابط. تأكد من اعتماد حسابك وحالة القناة.';
    }
    return isEn
      ? 'Draft saved locally on your device because cloud draft permissions are not enabled yet.'
      : 'تم حفظ المسودة محلياً على جهازك (صلاحيات المسودات السحابية غير مفعّلة بعد على قاعدة البيانات).';
  }

  if (code === 'invalid-argument' || raw.includes('invalid-argument')) {
    return isEn
      ? 'Some fields contain unsupported values or exceed the allowed length.'
      : 'بعض الحقول تحتوي قيماً غير مدعومة أو تتجاوز الحد المسموح به.';
  }

  if (context === 'idea') {
    return isEn
      ? 'Could not publish the idea right now. Your text is saved so you can try again.'
      : 'تعذّر نشر الفكرة حالياً. تم الاحتفاظ بنص فكرتك للمحاولة مجدداً.';
  }
  if (context === 'chat') {
    return isEn
      ? 'Could not send the message right now. Your draft is preserved—please try again.'
      : 'تعذّر إرسال الرسالة حالياً. تم الاحتفاظ بنص رسالتك لإعادة المحاولة.';
  }
  return isEn
    ? 'Could not sync the draft to the cloud; a local copy was kept.'
    : 'تعذّرت مزامنة المسودة سحابياً، لكن تم حفظ نسخة محلية بأمان.';
}
