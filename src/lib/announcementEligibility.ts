export type MemberExclusionReason =
  | 'self_excluded'
  | 'inactive'
  | 'pending_approval'
  | 'opted_out'
  | 'missing_email'
  | 'duplicate_email';

export interface MemberEligibilityDiagnosticEntry {
  uid: string;
  reason: MemberExclusionReason;
}

export interface EligibilityExcludedCounts {
  self_excluded: number;
  inactive: number;
  pending_approval: number;
  opted_out: number;
  missing_email: number;
  duplicate_email: number;
}

export interface EligibilitySummary {
  totalRead: number;
  eligibleCount: number;
  excludedCounts: EligibilityExcludedCounts;
}

export interface CandidateMemberRecord {
  id: string;
  data: Record<string, unknown>;
}

const SIMPLE_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PLACEHOLDER_EMAIL_DOMAINS = new Set(['pending.local', 'example.invalid']);

export function createEmptyExcludedCounts(): EligibilityExcludedCounts {
  return {
    self_excluded: 0,
    inactive: 0,
    pending_approval: 0,
    opted_out: 0,
    missing_email: 0,
    duplicate_email: 0,
  };
}

/**
 * Normalizes and validates a single candidate email string (trim + lowercase + format check).
 * Rejects placeholder domains such as `no-email@pending.local`.
 */
export function normalizeValidEmail(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const cleaned = raw.trim().toLowerCase();
  if (!cleaned || cleaned.length > 160) return '';
  if (!SIMPLE_EMAIL_RE.test(cleaned)) return '';
  const domain = cleaned.split('@')[1] || '';
  if (!domain || PLACEHOLDER_EMAIL_DOMAINS.has(domain)) return '';
  return cleaned;
}

/**
 * Extracts the first valid email from a record checking `email` first, then `userEmail`.
 */
export function extractEmailFromRecord(record?: Record<string, unknown> | null): string {
  if (!record || typeof record !== 'object') return '';
  const fromEmail = normalizeValidEmail(record.email);
  if (fromEmail) return fromEmail;
  return normalizeValidEmail(record.userEmail);
}

/**
 * Evaluates whether a member record is eligible for General Channel bulk email alerts.
 * Legacy-tolerant: never excludes a member for missing `emailVerified`, `emailOptIn`,
 * `emailNotifications`, or `approvalStatus`; excludes only explicit opt-outs (`false`),
 * explicit `pending` (for non-admins), inactive/banned/suspended/deleted accounts, or sender self.
 */
export function evaluateMemberEligibility(input: {
  id: string;
  callerUid: string;
  data: Record<string, unknown>;
  privateInfo?: Record<string, unknown> | null;
}): { eligible: true } | { eligible: false; reason: Exclude<MemberExclusionReason, 'missing_email' | 'duplicate_email'> } {
  if (input.id === input.callerUid) {
    return { eligible: false, reason: 'self_excluded' };
  }

  const data = input.data || {};
  const info = input.privateInfo || null;
  const approvalStatus =
    typeof data.approvalStatus === 'string' ? data.approvalStatus.trim().toLowerCase() : '';
  const status =
    typeof data.status === 'string' ? data.status.trim().toLowerCase() : '';
  const role =
    typeof data.role === 'string' ? data.role.trim().toLowerCase() : 'member';

  if (
    data.deleted === true ||
    data.disabled === true ||
    data.active === false ||
    data.isActive === false ||
    status === 'banned' ||
    status === 'suspended' ||
    status === 'inactive' ||
    status === 'disabled' ||
    status === 'deleted' ||
    approvalStatus === 'banned' ||
    approvalStatus === 'suspended' ||
    approvalStatus === 'rejected'
  ) {
    return { eligible: false, reason: 'inactive' };
  }

  if (role !== 'admin' && approvalStatus === 'pending') {
    return { eligible: false, reason: 'pending_approval' };
  }

  const explicitlyOptedOut =
    data.emailNotifications === false ||
    data.emailOptIn === false ||
    info?.emailNotifications === false ||
    info?.emailOptIn === false;
  if (explicitlyOptedOut) {
    return { eligible: false, reason: 'opted_out' };
  }

  return { eligible: true };
}

/**
 * Masks a user ID for safe diagnostic logging without exposing full identifiers or PII.
 */
export function maskUidForLogs(uid: string): string {
  if (!uid) return 'unknown';
  if (uid.length <= 6) return `${uid.slice(0, 2)}***`;
  return `${uid.slice(0, 4)}...${uid.slice(-2)}`;
}

/**
 * Resolves eligible unique emails and structured exclusion diagnostics from member records.
 */
export async function resolveEligibleAnnouncementRecipients(input: {
  allMembers: CandidateMemberRecord[];
  callerUid: string;
  resolveMemberMeta: (member: CandidateMemberRecord) => Promise<{
    email: string;
    privateInfo?: Record<string, unknown> | null;
  }>;
  concurrency?: number;
}): Promise<{
  recipientEmails: string[];
  summary: EligibilitySummary;
  exclusions: MemberEligibilityDiagnosticEntry[];
  preEmailEligibleCount: number;
}> {
  const excludedCounts = createEmptyExcludedCounts();
  const exclusions: MemberEligibilityDiagnosticEntry[] = [];
  const preFiltered: CandidateMemberRecord[] = [];

  for (const member of input.allMembers) {
    const check = evaluateMemberEligibility({
      id: member.id,
      callerUid: input.callerUid,
      data: member.data,
    });
    if (!check.eligible) {
      excludedCounts[check.reason] += 1;
      exclusions.push({ uid: maskUidForLogs(member.id), reason: check.reason });
      continue;
    }
    preFiltered.push(member);
  }

  const recipientEmails: string[] = [];
  const seenEmails = new Set<string>();
  const batchSize = Math.max(1, Math.min(25, input.concurrency ?? 10));

  for (let i = 0; i < preFiltered.length; i += batchSize) {
    const chunk = preFiltered.slice(i, i + batchSize);
    const resolvedChunk = await Promise.all(
      chunk.map(async (member) => {
        const meta = await input.resolveMemberMeta(member);
        return { member, meta };
      })
    );

    for (const { member, meta } of resolvedChunk) {
      // Re-check opt-out against private info document when available
      const privateCheck = evaluateMemberEligibility({
        id: member.id,
        callerUid: input.callerUid,
        data: member.data,
        privateInfo: meta.privateInfo,
      });
      if (!privateCheck.eligible) {
        excludedCounts[privateCheck.reason] += 1;
        exclusions.push({ uid: maskUidForLogs(member.id), reason: privateCheck.reason });
        continue;
      }

      const normalized = normalizeValidEmail(meta.email);
      if (!normalized) {
        excludedCounts.missing_email += 1;
        exclusions.push({ uid: maskUidForLogs(member.id), reason: 'missing_email' });
        continue;
      }

      if (seenEmails.has(normalized)) {
        excludedCounts.duplicate_email += 1;
        exclusions.push({ uid: maskUidForLogs(member.id), reason: 'duplicate_email' });
        continue;
      }

      seenEmails.add(normalized);
      recipientEmails.push(normalized);
    }
  }

  return {
    recipientEmails,
    preEmailEligibleCount: preFiltered.length,
    exclusions,
    summary: {
      totalRead: input.allMembers.length,
      eligibleCount: recipientEmails.length,
      excludedCounts,
    },
  };
}
