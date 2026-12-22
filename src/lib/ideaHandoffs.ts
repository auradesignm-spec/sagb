import type { IdeaStatus, IdeaSubmission } from '../types/sagb';

export const MAX_HANDOFF_IDEAS = 50;
export const MAX_HANDOFF_SNAPSHOTS = 10;
export const HANDOFF_STORAGE_KEY = 'sagb_idea_handoffs_v1';
export const HANDOFF_UPDATED_EVENT = 'sagb-handoffs-updated';

export interface HandoffComment {
  authorName: string;
  text: string;
  createdAt: string;
}

export interface HandoffRatingSummary {
  averageRating: number;
  votersCount: number;
  scoreDistribution?: Record<string, number>;
}

/**
 * Privacy-first idea snapshot transferred from Ideas Dept to Planning Inbox.
 * Intentionally excludes raterId, raterName, voterIds, and per-user vote lists.
 */
export interface IdeaHandoffItem {
  id: string;
  title: string;
  category: string;
  description: string;
  goal: string;
  status: IdeaStatus;
  authorName: string;
  createdAt: string;
  rating: HandoffRatingSummary;
  comments: HandoffComment[];
  linkedTaskId?: string;
  linkedTaskTitle?: string;
}

export interface IdeaHandoffSnapshot {
  id: string;
  createdAt: string;
  createdByName: string;
  note?: string;
  items: IdeaHandoffItem[];
}

export interface RawCommentLike {
  authorName?: string;
  text?: string;
  createdAt?: string;
  raterId?: unknown;
  raterName?: unknown;
  authorId?: unknown;
}

/** Builds a clean score-bucket map (e.g. { "10": 3, "9": 2 }) containing only non-zero counts. */
export function buildScoreDistribution(scores: number[]): Record<string, number> | undefined {
  const buckets: Record<string, number> = {};
  let validCount = 0;
  for (const raw of scores) {
    if (!Number.isFinite(raw)) continue;
    const rounded = Math.round(raw);
    if (rounded < 1 || rounded > 10) continue;
    const key = String(rounded);
    buckets[key] = (buckets[key] || 0) + 1;
    validCount += 1;
  }
  return validCount > 0 ? buckets : undefined;
}

/** Sanitizes a list of comments into compact `{ authorName, text, createdAt }` entries. */
export function sanitizeHandoffComments(comments: RawCommentLike[]): HandoffComment[] {
  const out: HandoffComment[] = [];
  for (const item of comments) {
    const text = typeof item.text === 'string' ? item.text.trim().slice(0, 1000) : '';
    if (!text) continue;
    const authorName =
      typeof item.authorName === 'string' && item.authorName.trim()
        ? item.authorName.trim().slice(0, 80)
        : 'عضو قسم الأفكار';
    const createdAt =
      typeof item.createdAt === 'string' && item.createdAt.trim()
        ? item.createdAt.trim()
        : new Date().toISOString();
    out.push({ authorName, text, createdAt });
  }
  return out;
}

/**
 * Converts a cached IdeaSubmission into an anonymized Planning Inbox snapshot item.
 * Never copies raterId, raterName, or individual voter identities.
 */
export function buildHandoffItem(
  idea: IdeaSubmission,
  options?: {
    cachedComments?: RawCommentLike[];
    scoreBuckets?: number[];
  }
): IdeaHandoffItem {
  const rawComments: RawCommentLike[] = Array.isArray(options?.cachedComments)
    ? [...options!.cachedComments!]
    : [];

  // Preserve Ideas Dept review feedback as a comment if not already present.
  const feedbackText = idea.feedback?.trim();
  if (
    feedbackText &&
    !rawComments.some((c) => (c.text || '').trim() === feedbackText)
  ) {
    rawComments.push({
      authorName: idea.reviewedBy?.trim() || 'قسم الأفكار',
      text: feedbackText,
      createdAt: idea.updatedAt || idea.createdAt,
    });
  }

  const votersCount = Math.max(0, Math.round(idea.ratingCount ?? 0));
  const rawAvg = Number.isFinite(idea.ratingAvg) ? Number(idea.ratingAvg) : 0;
  const averageRating =
    votersCount > 0 ? Math.round(Math.min(10, Math.max(0, rawAvg)) * 10) / 10 : 0;
  const scoreDistribution = options?.scoreBuckets?.length
    ? buildScoreDistribution(options.scoreBuckets)
    : undefined;

  const rating: HandoffRatingSummary = scoreDistribution
    ? { averageRating, votersCount, scoreDistribution }
    : { averageRating, votersCount };

  return {
    id: idea.id,
    title: idea.title,
    category: idea.category,
    description: idea.description,
    goal: idea.goal || '',
    status: idea.status,
    authorName: idea.authorName,
    createdAt: idea.createdAt,
    rating,
    comments: sanitizeHandoffComments(rawComments),
  };
}

/** Creates a capped (<= 50 ideas), anonymized handoff snapshot using cached data only (zero N+1 reads). */
export function createIdeaHandoffSnapshot(params: {
  ideas: IdeaSubmission[];
  createdByName: string;
  note?: string;
  commentsByIdeaId?: Record<string, RawCommentLike[]>;
  scoreBucketsByIdeaId?: Record<string, number[]>;
}): IdeaHandoffSnapshot {
  const capped = params.ideas.slice(0, MAX_HANDOFF_IDEAS);
  const items = capped.map((idea) =>
    buildHandoffItem(idea, {
      cachedComments: params.commentsByIdeaId?.[idea.id],
      scoreBuckets: params.scoreBucketsByIdeaId?.[idea.id],
    })
  );

  return {
    id: `ho_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    createdAt: new Date().toISOString(),
    createdByName: params.createdByName.trim() || 'قسم الأفكار',
    note: params.note?.trim() ? params.note.trim().slice(0, 400) : undefined,
    items,
  };
}

export function loadIdeaHandoffSnapshots(): IdeaHandoffSnapshot[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(HANDOFF_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.slice(0, MAX_HANDOFF_SNAPSHOTS) as IdeaHandoffSnapshot[];
  } catch {
    return [];
  }
}

export function saveIdeaHandoffSnapshot(snapshot: IdeaHandoffSnapshot): IdeaHandoffSnapshot[] {
  const existing = loadIdeaHandoffSnapshots();
  const next = [snapshot, ...existing.filter((s) => s.id !== snapshot.id)].slice(
    0,
    MAX_HANDOFF_SNAPSHOTS
  );
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(HANDOFF_STORAGE_KEY, JSON.stringify(next));
      window.dispatchEvent(new CustomEvent(HANDOFF_UPDATED_EVENT));
    } catch {
      // Ignore storage quota / privacy mode errors safely.
    }
  }
  return next;
}

function persistHandoffSnapshots(next: IdeaHandoffSnapshot[]): IdeaHandoffSnapshot[] {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(HANDOFF_STORAGE_KEY, JSON.stringify(next));
      window.dispatchEvent(new CustomEvent(HANDOFF_UPDATED_EVENT));
    } catch {
      // Ignore storage quota / privacy mode errors safely.
    }
  }
  return next;
}

export interface HandoffIdeaEditPatch {
  title?: string;
  category?: string;
  description?: string;
  goal?: string;
  status?: IdeaStatus;
}

/** Pure helper: updates matching idea across snapshots without mutating inputs. */
export function applyIdeaPatchToSnapshots(
  snapshots: IdeaHandoffSnapshot[],
  ideaId: string,
  patch: HandoffIdeaEditPatch
): IdeaHandoffSnapshot[] {
  return snapshots.map((snap) => ({
    ...snap,
    items: snap.items.map((item) =>
      item.id === ideaId
        ? {
            ...item,
            title: patch.title ?? item.title,
            category: patch.category ?? item.category,
            description: patch.description ?? item.description,
            goal: patch.goal ?? item.goal,
            status: patch.status ?? item.status,
          }
        : item
    ),
  }));
}

/** Pure helper: removes one or more idea IDs from snapshots (drops empty snapshots). */
export function removeIdeasFromSnapshots(
  snapshots: IdeaHandoffSnapshot[],
  ideaIds: string[]
): IdeaHandoffSnapshot[] {
  const dropSet = new Set(ideaIds);
  return snapshots
    .map((snap) => ({
      ...snap,
      items: snap.items.filter((item) => !dropSet.has(item.id)),
    }))
    .filter((snap) => snap.items.length > 0);
}

/** Pure helper: attaches or clears a linked task reference on matching handed-off ideas. */
export function applyTaskLinkToSnapshots(
  snapshots: IdeaHandoffSnapshot[],
  ideaIds: string[],
  link: { taskId?: string; taskTitle: string } | null
): IdeaHandoffSnapshot[] {
  const targetSet = new Set(ideaIds);
  return snapshots.map((snap) => ({
    ...snap,
    items: snap.items.map((item) => {
      if (!targetSet.has(item.id)) return item;
      if (!link) {
        const { linkedTaskId: _id, linkedTaskTitle: _title, ...rest } = item;
        return rest;
      }
      return {
        ...item,
        linkedTaskId: link.taskId,
        linkedTaskTitle: link.taskTitle,
      };
    }),
  }));
}

export function updateIdeaInHandoffSnapshots(
  ideaId: string,
  patch: HandoffIdeaEditPatch
): IdeaHandoffSnapshot[] {
  const next = applyIdeaPatchToSnapshots(loadIdeaHandoffSnapshots(), ideaId, patch);
  return persistHandoffSnapshots(next);
}

export function removeIdeasFromHandoffSnapshots(ideaIds: string[]): IdeaHandoffSnapshot[] {
  const next = removeIdeasFromSnapshots(loadIdeaHandoffSnapshots(), ideaIds);
  return persistHandoffSnapshots(next);
}

export function linkTaskToHandoffIdeas(
  ideaIds: string[],
  link: { taskId?: string; taskTitle: string } | null
): IdeaHandoffSnapshot[] {
  const next = applyTaskLinkToSnapshots(loadIdeaHandoffSnapshots(), ideaIds, link);
  return persistHandoffSnapshots(next);
}
