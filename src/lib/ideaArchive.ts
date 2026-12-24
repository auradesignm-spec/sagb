import { canOfficiallyEvaluateIdea } from './ideaCommittee';
import { isAdmin } from './permissions';
import type { IdeaReviewCommittee, IdeaSubmission, MemberProfile } from '../types/sagb';

export type IdeaArchiveAuditAction = 'IDEA_ARCHIVED' | 'IDEA_RESTORED' | 'IDEA_DELETED';

/**
 * Returns true if an idea is soft-deleted / archived.
 */
export function isIdeaArchived(
  idea: Pick<IdeaSubmission, 'isArchived'> | null | undefined
): boolean {
  return Boolean(idea?.isArchived);
}

/**
 * Filters out archived ideas so main feeds, search, KPIs, and default PDF/print
 * views never surface soft-deleted items.
 */
export function filterActiveIdeas<T extends Pick<IdeaSubmission, 'isArchived'>>(
  ideas: readonly T[]
): T[] {
  return ideas.filter((idea) => !isIdeaArchived(idea));
}

/**
 * Keeps only archived ideas sorted newest-archived first.
 */
export function filterArchivedIdeas<
  T extends Pick<IdeaSubmission, 'isArchived' | 'archivedAt' | 'updatedAt' | 'createdAt'>
>(ideas: readonly T[]): T[] {
  return sortArchivedIdeasDesc(ideas.filter((idea) => isIdeaArchived(idea)));
}

/**
 * Sorts archived ideas with the most recently archived items first.
 */
export function sortArchivedIdeasDesc<
  T extends Pick<IdeaSubmission, 'archivedAt' | 'updatedAt' | 'createdAt'>
>(ideas: readonly T[]): T[] {
  return [...ideas].sort((a, b) => {
    const keyA = a.archivedAt || a.updatedAt || a.createdAt || '';
    const keyB = b.archivedAt || b.updatedAt || b.createdAt || '';
    return keyB.localeCompare(keyA);
  });
}

/**
 * Only Global Admins and the 3-member Idea Review Committee can view the
 * Archive / Trash tab for ideas.
 */
export function canAccessIdeaTrash(
  user: Pick<MemberProfile, 'uid' | 'role' | 'email' | 'approvalStatus'> | null | undefined,
  committee: IdeaReviewCommittee | null | undefined
): boolean {
  return canOfficiallyEvaluateIdea(user, committee);
}

/**
 * Only Global Admins and the 3-member Idea Review Committee can soft-delete
 * (archive) or restore ideas.
 */
export function canArchiveIdea(
  user: Pick<MemberProfile, 'uid' | 'role' | 'email' | 'approvalStatus'> | null | undefined,
  committee: IdeaReviewCommittee | null | undefined
): boolean {
  return canOfficiallyEvaluateIdea(user, committee);
}

/**
 * Permanent deletion (`deleteDoc`) is strictly limited to Global Admins.
 */
export function canPermanentlyDeleteIdea(
  user: Pick<MemberProfile, 'uid' | 'role' | 'email'> | null | undefined
): boolean {
  if (!user) return false;
  return isAdmin(user);
}

/**
 * Normalizes a display name safely to fit Firestore audit/idea string bounds (0..80).
 */
export function normalizeArchiveActorName(displayName?: string | null): string {
  const cleaned = typeof displayName === 'string' ? displayName.trim() : '';
  return (cleaned || 'مستخدم النظام').slice(0, 80);
}

export function buildArchiveAuditSummary(title: string): string {
  const safeTitle = (title || '').trim().slice(0, 60) || 'فكرة بدون عنوان';
  return `نقل الفكرة "${safeTitle}" إلى الأرشيف / سلة المحذوفات`;
}

export function buildRestoreAuditSummary(title: string): string {
  const safeTitle = (title || '').trim().slice(0, 60) || 'فكرة بدون عنوان';
  return `استرجاع الفكرة "${safeTitle}" من الأرشيف بكامل بياناتها وتقييماتها`;
}

export function buildPermanentDeleteAuditSummary(title: string): string {
  const safeTitle = (title || '').trim().slice(0, 60) || 'فكرة بدون عنوان';
  return `حذف الفكرة "${safeTitle}" نهائياً من قاعدة البيانات`;
}
