import { z } from 'zod';
import { isAdmin } from './permissions';
import type {
  IdeaCommitteeMember,
  IdeaCommitteeRole,
  IdeaReviewCommittee,
  IdeaSubmission,
  MemberProfile,
} from '../types/sagb';

export const IDEA_COMMITTEE_STORAGE_KEY = 'sagb_idea_committee_v1';

export interface IdeaCommitteeSlotMeta {
  slot: IdeaCommitteeRole;
  order: number;
  tier: 'manager' | 'deputy';
  labelAr: string;
  shortLabelAr: string;
  labelEn: string;
  shortLabelEn: string;
  descriptionAr: string;
  printBadgeBg: string;
  printBadgeBorder: string;
  printBadgeText: string;
}

export const IDEA_COMMITTEE_SLOTS: readonly IdeaCommitteeSlotMeta[] = [
  {
    slot: 'lead_reviewer',
    order: 1,
    tier: 'manager',
    labelAr: 'مدير مراجعة وتقييم الأفكار',
    shortLabelAr: 'المدير',
    labelEn: 'Lead Idea Reviewer',
    shortLabelEn: 'Lead Manager',
    descriptionAr: 'رئيس لجنة مراجعة وتقييم الأفكار وصاحب التوقيع الأول في التقرير الرسمي.',
    printBadgeBg: '#5A0A0E',
    printBadgeBorder: '#5A0A0E',
    printBadgeText: '#FFFFFF',
  },
  {
    slot: 'deputy_1',
    order: 2,
    tier: 'deputy',
    labelAr: 'النائب الأول لمراجعة الأفكار',
    shortLabelAr: 'النائب الأول',
    labelEn: 'First Deputy Reviewer',
    shortLabelEn: 'Deputy 1',
    descriptionAr: 'العضو الثاني في اللجنة المعتمدة لمراجعة وتقييم الأفكار رسمياً.',
    printBadgeBg: '#FBF8F1',
    printBadgeBorder: '#C9A962',
    printBadgeText: '#6E521C',
  },
  {
    slot: 'deputy_2',
    order: 3,
    tier: 'deputy',
    labelAr: 'النائب الثاني لمراجعة الأفكار',
    shortLabelAr: 'النائب الثاني',
    labelEn: 'Second Deputy Reviewer',
    shortLabelEn: 'Deputy 2',
    descriptionAr: 'العضو الثالث في اللجنة المعتمدة لمراجعة وتقييم الأفكار رسمياً.',
    printBadgeBg: '#F4F4F5',
    printBadgeBorder: '#A1A1AA',
    printBadgeText: '#27272A',
  },
] as const;

export const IDEA_COMMITTEE_ROLE_KEYS: readonly IdeaCommitteeRole[] = [
  'lead_reviewer',
  'deputy_1',
  'deputy_2',
] as const;

export const EMPTY_IDEA_COMMITTEE: IdeaReviewCommittee = {
  lead_reviewer: null,
  deputy_1: null,
  deputy_2: null,
  updatedAt: '',
  updatedBy: '',
};

const committeeMemberSchema = z.object({
  uid: z.string().trim().min(1).max(128).regex(/^[a-zA-Z0-9_\-]+$/),
  displayName: z.string().trim().min(2).max(80),
  title: z.string().trim().max(80).optional(),
  photoURL: z.string().trim().max(500).optional(),
  assignedAt: z.string().trim().max(64),
  assignedBy: z.string().trim().min(1).max(128),
});

export const ideaReviewCommitteeSchema = z
  .object({
    lead_reviewer: committeeMemberSchema.nullable(),
    deputy_1: committeeMemberSchema.nullable(),
    deputy_2: committeeMemberSchema.nullable(),
  })
  .superRefine((data, ctx) => {
    const seen = new Map<string, IdeaCommitteeRole>();
    for (const slot of IDEA_COMMITTEE_ROLE_KEYS) {
      const member = data[slot];
      if (!member) continue;
      const existingSlot = seen.get(member.uid);
      if (existingSlot) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: [slot],
          message: `لا يمكن تعيين نفس العضو (${member.displayName}) في أكثر من مقعد داخل اللجنة.`,
        });
      } else {
        seen.set(member.uid, slot);
      }
    }
  });

export function getCommitteeSlotMeta(slot: IdeaCommitteeRole): IdeaCommitteeSlotMeta {
  return (
    IDEA_COMMITTEE_SLOTS.find((item) => item.slot === slot) || IDEA_COMMITTEE_SLOTS[0]
  );
}

export function getReviewerRoleMeta(
  role?: IdeaCommitteeRole | 'admin' | null,
  lang: 'ar' | 'en' = 'ar'
): {
  label: string;
  shortLabel: string;
  printBg: string;
  printBorder: string;
  printText: string;
  uiClass: string;
} | null {
  if (!role) return null;
  if (role === 'admin') {
    return {
      label: lang === 'en' ? 'Global Admin' : 'الإدارة العليا',
      shortLabel: lang === 'en' ? 'Admin' : 'إدارة عليا',
      printBg: '#18181B',
      printBorder: '#18181B',
      printText: '#FFFFFF',
      uiClass: 'bg-zinc-900 text-white border-zinc-700',
    };
  }
  const slot = IDEA_COMMITTEE_SLOTS.find((item) => item.slot === role);
  if (!slot) return null;
  const uiClass =
    role === 'lead_reviewer'
      ? 'bg-[#5A0A0E] text-white border-[#8A0B0B]'
      : role === 'deputy_1'
      ? 'bg-[#FBF8F1] text-[#6E521C] border-[#C9A962]/70 dark:bg-amber-500/15 dark:text-amber-200 dark:border-amber-500/45'
      : 'bg-zinc-100 text-zinc-800 border-zinc-300 dark:bg-white/10 dark:text-zinc-200 dark:border-white/[0.14]';
  return {
    label: lang === 'en' ? slot.labelEn : slot.labelAr,
    shortLabel: lang === 'en' ? slot.shortLabelEn : slot.shortLabelAr,
    printBg: slot.printBadgeBg,
    printBorder: slot.printBadgeBorder,
    printText: slot.printBadgeText,
    uiClass,
  };
}

export function parseIdeaCommitteeRoleToken(raw?: string | null): IdeaCommitteeRole | 'admin' | undefined {
  const clean = (raw || '').trim();
  if (clean === 'lead_reviewer' || clean === 'مدير مراجعة وتقييم الأفكار' || clean === 'المدير') {
    return 'lead_reviewer';
  }
  if (clean === 'deputy_1' || clean === 'النائب الأول لمراجعة الأفكار' || clean === 'النائب الأول') {
    return 'deputy_1';
  }
  if (clean === 'deputy_2' || clean === 'النائب الثاني لمراجعة الأفكار' || clean === 'النائب الثاني') {
    return 'deputy_2';
  }
  if (clean === 'admin' || clean === 'الإدارة العليا' || clean === 'إدارة عليا') {
    return 'admin';
  }
  return undefined;
}

function normalizeSeat(raw: unknown): IdeaCommitteeMember | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Record<string, unknown>;
  const uid = typeof rec.uid === 'string' ? rec.uid.trim() : '';
  const displayName = typeof rec.displayName === 'string' ? rec.displayName.trim() : '';
  if (!uid || !displayName || !/^[a-zA-Z0-9_\-]+$/.test(uid)) return null;
  const title = typeof rec.title === 'string' && rec.title.trim() ? rec.title.trim().slice(0, 80) : undefined;
  const photoURL =
    typeof rec.photoURL === 'string' && rec.photoURL.trim()
      ? rec.photoURL.trim().slice(0, 500)
      : undefined;
  const assignedAt =
    typeof rec.assignedAt === 'string' && rec.assignedAt.trim()
      ? rec.assignedAt.trim()
      : new Date().toISOString();
  const assignedBy =
    typeof rec.assignedBy === 'string' && rec.assignedBy.trim() ? rec.assignedBy.trim() : 'system';
  return {
    uid,
    displayName: displayName.slice(0, 80),
    ...(title ? { title } : {}),
    ...(photoURL ? { photoURL } : {}),
    assignedAt,
    assignedBy,
  };
}

export function normalizeIdeaReviewCommittee(raw: unknown): IdeaReviewCommittee {
  if (!raw || typeof raw !== 'object') {
    return { ...EMPTY_IDEA_COMMITTEE };
  }
  const rec = raw as Record<string, unknown>;
  const seen = new Set<string>();
  const pickUnique = (value: unknown): IdeaCommitteeMember | null => {
    const member = normalizeSeat(value);
    if (!member || seen.has(member.uid)) return null;
    seen.add(member.uid);
    return member;
  };

  let updatedAt = '';
  const rawUpdatedAt = rec.updatedAt;
  if (typeof rawUpdatedAt === 'string') {
    updatedAt = rawUpdatedAt;
  } else if (
    rawUpdatedAt &&
    typeof rawUpdatedAt === 'object' &&
    'toDate' in rawUpdatedAt &&
    typeof (rawUpdatedAt as { toDate?: () => Date }).toDate === 'function'
  ) {
    updatedAt = (rawUpdatedAt as { toDate: () => Date }).toDate().toISOString();
  }

  return {
    lead_reviewer: pickUnique(rec.lead_reviewer),
    deputy_1: pickUnique(rec.deputy_1),
    deputy_2: pickUnique(rec.deputy_2),
    updatedAt,
    updatedBy: typeof rec.updatedBy === 'string' ? rec.updatedBy.trim() : '',
  };
}

export function getCommitteeRoleForUser(
  committee: IdeaReviewCommittee | null | undefined,
  uid?: string | null
): IdeaCommitteeRole | null {
  if (!committee || !uid) return null;
  for (const slot of IDEA_COMMITTEE_ROLE_KEYS) {
    if (committee[slot]?.uid === uid) return slot;
  }
  return null;
}

export function isCommitteeReviewer(
  committee: IdeaReviewCommittee | null | undefined,
  uid?: string | null
): boolean {
  return getCommitteeRoleForUser(committee, uid) !== null;
}

/**
 * Resolves whether a user can perform OFFICIAL idea evaluations & administrative reviews:
 * Strictly limited to the 3 appointed committee reviewers (lead_reviewer, deputy_1, deputy_2)
 * OR a Global Admin / Owner (per agency policy).
 */
export function canOfficiallyEvaluateIdea(
  user: Pick<MemberProfile, 'uid' | 'role' | 'email' | 'approvalStatus'> | null | undefined,
  committee: IdeaReviewCommittee | null | undefined
): boolean {
  if (!user) return false;
  if (isAdmin(user)) return true;
  if (user.approvalStatus && user.approvalStatus !== 'approved') return false;
  return isCommitteeReviewer(committee, user.uid);
}

export function resolveEffectiveReviewerRole(
  user: Pick<MemberProfile, 'uid' | 'role' | 'email'> | null | undefined,
  committee: IdeaReviewCommittee | null | undefined
): IdeaCommitteeRole | 'admin' | null {
  if (!user) return null;
  const committeeRole = getCommitteeRoleForUser(committee, user.uid);
  if (committeeRole) return committeeRole;
  if (isAdmin(user)) return 'admin';
  return null;
}

export function validateCommitteeAssignment(
  committee: Pick<IdeaReviewCommittee, 'lead_reviewer' | 'deputy_1' | 'deputy_2'>
): { ok: true } | { ok: false; error: string } {
  const parsed = ideaReviewCommitteeSchema.safeParse({
    lead_reviewer: committee.lead_reviewer,
    deputy_1: committee.deputy_1,
    deputy_2: committee.deputy_2,
  });
  if (parsed.success) {
    return { ok: true };
  }
  return {
    ok: false,
    error: parsed.error.issues[0]?.message || 'تعذر التحقق من تشكيل لجنة التقييم.',
  };
}

export function assignCommitteeSeat(
  committee: IdeaReviewCommittee,
  slot: IdeaCommitteeRole,
  member: Pick<MemberProfile, 'uid' | 'displayName' | 'title' | 'photoURL'> | null,
  actorUid: string,
  nowIso: string = new Date().toISOString()
): { ok: true; next: IdeaReviewCommittee } | { ok: false; error: string } {
  if (!member) {
    return {
      ok: true,
      next: {
        ...committee,
        [slot]: null,
        updatedAt: nowIso,
        updatedBy: actorUid,
      },
    };
  }

  for (const otherSlot of IDEA_COMMITTEE_ROLE_KEYS) {
    if (otherSlot === slot) continue;
    if (committee[otherSlot]?.uid === member.uid) {
      const otherMeta = getCommitteeSlotMeta(otherSlot);
      return {
        ok: false,
        error: `العضو «${member.displayName}» معيّن بالفعل في مقعد ${otherMeta.shortLabelAr}. اختر عضواً مختلفاً أو أزل تعيينه السابق أولاً.`,
      };
    }
  }

  const nextMember: IdeaCommitteeMember = {
    uid: member.uid,
    displayName: member.displayName.trim().slice(0, 80),
    ...(member.title?.trim() ? { title: member.title.trim().slice(0, 80) } : {}),
    ...(member.photoURL?.trim() && /^https:\/\/|^\/assets\/|^\/api\//.test(member.photoURL.trim())
      ? { photoURL: member.photoURL.trim().slice(0, 500) }
      : {}),
    assignedAt: nowIso,
    assignedBy: actorUid,
  };

  return {
    ok: true,
    next: {
      ...committee,
      [slot]: nextMember,
      updatedAt: nowIso,
      updatedBy: actorUid,
    },
  };
}

export function getCommitteeUids(committee: IdeaReviewCommittee | null | undefined): string[] {
  if (!committee) return [];
  const out: string[] = [];
  for (const slot of IDEA_COMMITTEE_ROLE_KEYS) {
    const uid = committee[slot]?.uid;
    if (uid && !out.includes(uid)) out.push(uid);
  }
  return out;
}

export interface CommitteeSeatReviewSummary {
  slot: IdeaCommitteeRole;
  member: IdeaCommitteeMember | null;
  evaluatedCount: number;
  lastReviewDate: string;
}

export function computeCommitteeReviewStats(
  committee: IdeaReviewCommittee,
  ideas: ReadonlyArray<Pick<IdeaSubmission, 'reviewedBy' | 'adminEvaluation' | 'feedback'>>
): {
  totalIdeas: number;
  evaluatedIdeas: number;
  pendingIdeas: number;
  seats: CommitteeSeatReviewSummary[];
} {
  let evaluatedIdeas = 0;
  const counts = new Map<IdeaCommitteeRole, number>();
  const lastDates = new Map<IdeaCommitteeRole, string>();

  for (const idea of ideas) {
    const ev = idea.adminEvaluation;
    const isEvaluated = Boolean(ev || (idea.feedback && idea.feedback.trim().startsWith('[تقييم-TNT]')));
    if (isEvaluated) evaluatedIdeas += 1;

    let matchedSlot: IdeaCommitteeRole | null = null;
    if (ev?.reviewerUid) {
      matchedSlot = getCommitteeRoleForUser(committee, ev.reviewerUid);
    }
    if (!matchedSlot && ev?.reviewerRole && ev.reviewerRole !== 'admin') {
      matchedSlot = ev.reviewerRole;
    }
    if (!matchedSlot && (ev?.reviewerName || idea.reviewedBy)) {
      const targetName = (ev?.reviewerName || idea.reviewedBy || '').trim();
      for (const slot of IDEA_COMMITTEE_ROLE_KEYS) {
        if (committee[slot]?.displayName.trim() === targetName) {
          matchedSlot = slot;
          break;
        }
      }
    }

    if (matchedSlot) {
      counts.set(matchedSlot, (counts.get(matchedSlot) || 0) + 1);
      const reviewDate = ev?.reviewDate || '';
      const prevDate = lastDates.get(matchedSlot) || '';
      if (reviewDate && reviewDate > prevDate) {
        lastDates.set(matchedSlot, reviewDate);
      }
    }
  }

  return {
    totalIdeas: ideas.length,
    evaluatedIdeas,
    pendingIdeas: Math.max(0, ideas.length - evaluatedIdeas),
    seats: IDEA_COMMITTEE_ROLE_KEYS.map((slot) => ({
      slot,
      member: committee[slot],
      evaluatedCount: counts.get(slot) || 0,
      lastReviewDate: lastDates.get(slot) || '',
    })),
  };
}

export function loadCachedIdeaCommittee(): IdeaReviewCommittee {
  if (typeof window === 'undefined') return { ...EMPTY_IDEA_COMMITTEE };
  try {
    const raw = window.localStorage.getItem(IDEA_COMMITTEE_STORAGE_KEY);
    if (!raw) return { ...EMPTY_IDEA_COMMITTEE };
    return normalizeIdeaReviewCommittee(JSON.parse(raw));
  } catch {
    return { ...EMPTY_IDEA_COMMITTEE };
  }
}

export function saveCachedIdeaCommittee(committee: IdeaReviewCommittee): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(IDEA_COMMITTEE_STORAGE_KEY, JSON.stringify(committee));
  } catch {
    // Ignore storage quota issues
  }
}
