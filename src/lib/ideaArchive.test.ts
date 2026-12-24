import assert from 'node:assert/strict';
import test from 'node:test';
import type { IdeaReviewCommittee, IdeaSubmission, MemberProfile } from '../types/sagb';
import {
  buildArchiveAuditSummary,
  buildPermanentDeleteAuditSummary,
  buildRestoreAuditSummary,
  canAccessIdeaTrash,
  canArchiveIdea,
  canPermanentlyDeleteIdea,
  filterActiveIdeas,
  filterArchivedIdeas,
  isIdeaArchived,
  normalizeArchiveActorName,
  sortArchivedIdeasDesc,
} from './ideaArchive';

const makeCommittee = (uids: {
  lead?: string;
  d1?: string;
  d2?: string;
}): IdeaReviewCommittee => ({
  lead_reviewer: uids.lead
    ? {
        uid: uids.lead,
        displayName: 'مدير اللجنة',
        assignedAt: '2026-01-01T00:00:00.000Z',
        assignedBy: 'admin_1',
      }
    : null,
  deputy_1: uids.d1
    ? {
        uid: uids.d1,
        displayName: 'النائب الأول',
        assignedAt: '2026-01-01T00:00:00.000Z',
        assignedBy: 'admin_1',
      }
    : null,
  deputy_2: uids.d2
    ? {
        uid: uids.d2,
        displayName: 'النائب الثاني',
        assignedAt: '2026-01-01T00:00:00.000Z',
        assignedBy: 'admin_1',
      }
    : null,
  updatedAt: '2026-01-01T00:00:00.000Z',
  updatedBy: 'admin_1',
});

const makeUser = (
  overrides: Partial<Pick<MemberProfile, 'uid' | 'role' | 'email' | 'approvalStatus'>>
): Pick<MemberProfile, 'uid' | 'role' | 'email' | 'approvalStatus'> => ({
  uid: 'member_1',
  role: 'member',
  email: 'member@example.com',
  approvalStatus: 'approved',
  ...overrides,
});

const makeIdea = (overrides: Partial<IdeaSubmission> = {}): IdeaSubmission => ({
  id: 'idea_1',
  title: 'حملة تفاعلية رمضانية',
  category: 'marketing',
  description: 'وصف تفصيلي لفكرة الحملة التفاعلية',
  goal: 'رفع التفاعل',
  status: 'approved',
  authorId: 'author_1',
  authorName: 'سالم الغاوي',
  feedback: '',
  ratingSum: 18,
  ratingCount: 2,
  ratingAvg: 9,
  createdAt: '2026-02-01T10:00:00.000Z',
  updatedAt: '2026-02-02T10:00:00.000Z',
  ...overrides,
});

test('isIdeaArchived distinguishes archived vs active ideas', () => {
  assert.equal(isIdeaArchived(undefined), false);
  assert.equal(isIdeaArchived(null), false);
  assert.equal(isIdeaArchived(makeIdea()), false);
  assert.equal(isIdeaArchived(makeIdea({ isArchived: false })), false);
  assert.equal(isIdeaArchived(makeIdea({ isArchived: true })), true);
});

test('filterActiveIdeas hides archived ideas and preserves evaluations/ratings', () => {
  const active = makeIdea({ id: 'active_1', isArchived: false, ratingAvg: 8.5 });
  const legacy = makeIdea({ id: 'legacy_1', isArchived: undefined, ratingAvg: 7 });
  const archived = makeIdea({
    id: 'arch_1',
    isArchived: true,
    archivedAt: '2026-03-01T12:00:00.000Z',
    archivedBy: 'admin_1',
    archivedByName: 'الأدمن',
  });
  const result = filterActiveIdeas([active, archived, legacy]);
  assert.deepEqual(
    result.map((i) => i.id),
    ['active_1', 'legacy_1']
  );
  assert.equal(result[0].ratingAvg, 8.5);
});

test('filterArchivedIdeas and sortArchivedIdeasDesc return newest archived first', () => {
  const older = makeIdea({
    id: 'arch_old',
    isArchived: true,
    archivedAt: '2026-03-01T10:00:00.000Z',
  });
  const newer = makeIdea({
    id: 'arch_new',
    isArchived: true,
    archivedAt: '2026-03-05T10:00:00.000Z',
  });
  const active = makeIdea({ id: 'active_1', isArchived: false });

  const archived = filterArchivedIdeas([older, active, newer]);
  assert.deepEqual(
    archived.map((i) => i.id),
    ['arch_new', 'arch_old']
  );

  const fallbackSorted = sortArchivedIdeasDesc([
    makeIdea({ id: 'u_old', updatedAt: '2026-02-01T00:00:00.000Z' }),
    makeIdea({ id: 'u_new', updatedAt: '2026-02-10T00:00:00.000Z' }),
  ]);
  assert.deepEqual(
    fallbackSorted.map((i) => i.id),
    ['u_new', 'u_old']
  );
});

test('RBAC: trash access and soft-delete allowed only for admins and 3 committee seats', () => {
  const committee = makeCommittee({ lead: 'lead_1', d1: 'dep_1', d2: 'dep_2' });
  const admin = makeUser({ uid: 'admin_1', role: 'admin' });
  const lead = makeUser({ uid: 'lead_1', role: 'member' });
  const dep1 = makeUser({ uid: 'dep_1', role: 'member' });
  const dep2 = makeUser({ uid: 'dep_2', role: 'member' });
  const pendingLead = makeUser({ uid: 'lead_1', role: 'member', approvalStatus: 'pending' });
  const regular = makeUser({ uid: 'mem_9', role: 'member' });

  for (const user of [admin, lead, dep1, dep2]) {
    assert.equal(canAccessIdeaTrash(user, committee), true);
    assert.equal(canArchiveIdea(user, committee), true);
  }
  assert.equal(canAccessIdeaTrash(pendingLead, committee), false);
  assert.equal(canArchiveIdea(pendingLead, committee), false);
  assert.equal(canAccessIdeaTrash(regular, committee), false);
  assert.equal(canArchiveIdea(regular, committee), false);
  assert.equal(canAccessIdeaTrash(null, committee), false);
});

test('RBAC: permanent delete is strictly Global Admin only', () => {
  const admin = makeUser({ uid: 'admin_1', role: 'admin' });
  const lead = makeUser({ uid: 'lead_1', role: 'member' });
  const head = makeUser({ uid: 'head_1', role: 'head' });
  const deptHead = makeUser({ uid: 'dhead_1', role: 'department_head' });
  const deputyHead = makeUser({ uid: 'dep_1', role: 'deputy_head' });

  assert.equal(canPermanentlyDeleteIdea(admin), true);
  assert.equal(canPermanentlyDeleteIdea(lead), false);
  assert.equal(canPermanentlyDeleteIdea(head), false);
  assert.equal(canPermanentlyDeleteIdea(deptHead), false);
  assert.equal(canPermanentlyDeleteIdea(deputyHead), false);
  assert.equal(canPermanentlyDeleteIdea(null), false);
});

test('audit summary builders and actor name normalization stay bounded and clear in Arabic', () => {
  const longName = 'أ'.repeat(120);
  assert.equal(normalizeArchiveActorName(longName).length, 80);
  assert.equal(normalizeArchiveActorName('  '), 'مستخدم النظام');

  assert.match(buildArchiveAuditSummary('فكرة تجربة'), /الأرشيف/);
  assert.match(buildRestoreAuditSummary('فكرة تجربة'), /استرجاع/);
  assert.match(buildPermanentDeleteAuditSummary('فكرة تجربة'), /نهائياً/);

  const longTitle = 'ع'.repeat(150);
  assert.ok(buildArchiveAuditSummary(longTitle).length <= 400);
  assert.ok(buildRestoreAuditSummary(longTitle).length <= 400);
  assert.ok(buildPermanentDeleteAuditSummary(longTitle).length <= 400);
});
