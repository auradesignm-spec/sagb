import assert from 'node:assert/strict';
import test from 'node:test';
import {
  assignCommitteeSeat,
  canOfficiallyEvaluateIdea,
  computeCommitteeReviewStats,
  EMPTY_IDEA_COMMITTEE,
  getCommitteeRoleForUser,
  getReviewerRoleMeta,
  IDEA_COMMITTEE_SLOTS,
  normalizeIdeaReviewCommittee,
  resolveEffectiveReviewerRole,
  validateCommitteeAssignment,
} from './ideaCommittee';
import {
  MAX_IDEA_FEEDBACK_CHARS,
  packAdminEvaluationFeedback,
  parseAdminEvaluationFromFeedback,
} from './ideaForms';

const sampleManager = {
  uid: 'u_mgr',
  displayName: 'أحمد مدير المراجعة',
  title: 'مدير الإبداع',
  role: 'department_head' as const,
  approvalStatus: 'approved' as const,
};

const sampleDeputy1 = {
  uid: 'u_dep1',
  displayName: 'سالم النائب الأول',
  title: 'نائب القسم',
  role: 'deputy_head' as const,
  approvalStatus: 'approved' as const,
};

const sampleDeputy2 = {
  uid: 'u_dep2',
  displayName: 'منى النائب الثاني',
  title: 'عضو قيادي',
  role: 'member' as const,
  approvalStatus: 'approved' as const,
};

const regularHead = {
  uid: 'u_other_head',
  displayName: 'رئيس غير معين',
  title: 'رئيس قسم',
  role: 'department_head' as const,
  approvalStatus: 'approved' as const,
};

const globalAdmin = {
  uid: 'u_admin',
  displayName: 'المالك العام',
  title: 'أدمن',
  role: 'admin' as const,
  approvalStatus: 'approved' as const,
};

test('IDEA_COMMITTEE_SLOTS defines exactly 3 seats (1 manager + 2 deputies)', () => {
  assert.equal(IDEA_COMMITTEE_SLOTS.length, 3);
  assert.deepEqual(
    IDEA_COMMITTEE_SLOTS.map((s) => s.slot),
    ['lead_reviewer', 'deputy_1', 'deputy_2']
  );
  assert.deepEqual(
    IDEA_COMMITTEE_SLOTS.map((s) => s.tier),
    ['manager', 'deputy', 'deputy']
  );
});

test('assignCommitteeSeat assigns unique seats and blocks assigning same member twice', () => {
  const step1 = assignCommitteeSeat(EMPTY_IDEA_COMMITTEE, 'lead_reviewer', sampleManager, 'u_admin', '2026-12-24T00:00:00Z');
  assert.equal(step1.ok, true);
  if (!step1.ok) return;

  const duplicate = assignCommitteeSeat(step1.next, 'deputy_1', sampleManager, 'u_admin');
  assert.equal(duplicate.ok, false);
  if (!duplicate.ok) {
    assert.match(duplicate.error, /معيّن بالفعل/);
  }

  const step2 = assignCommitteeSeat(step1.next, 'deputy_1', sampleDeputy1, 'u_admin', '2026-12-24T00:00:00Z');
  assert.equal(step2.ok, true);
  if (!step2.ok) return;

  const step3 = assignCommitteeSeat(step2.next, 'deputy_2', sampleDeputy2, 'u_admin', '2026-12-24T00:00:00Z');
  assert.equal(step3.ok, true);
  if (!step3.ok) return;

  assert.equal(validateCommitteeAssignment(step3.next).ok, true);

  // Removing a seat clears it cleanly
  const cleared = assignCommitteeSeat(step3.next, 'deputy_2', null, 'u_admin');
  assert.equal(cleared.ok, true);
  if (cleared.ok) {
    assert.equal(cleared.next.deputy_2, null);
  }
});

test('canOfficiallyEvaluateIdea strictly allows only the 3 appointed seats and global admins', () => {
  const committee = normalizeIdeaReviewCommittee({
    lead_reviewer: { ...sampleManager, assignedAt: '2026-12-24T00:00:00Z', assignedBy: 'u_admin' },
    deputy_1: { ...sampleDeputy1, assignedAt: '2026-12-24T00:00:00Z', assignedBy: 'u_admin' },
    deputy_2: { ...sampleDeputy2, assignedAt: '2026-12-24T00:00:00Z', assignedBy: 'u_admin' },
  });

  assert.equal(canOfficiallyEvaluateIdea(sampleManager, committee), true);
  assert.equal(canOfficiallyEvaluateIdea(sampleDeputy1, committee), true);
  assert.equal(canOfficiallyEvaluateIdea(sampleDeputy2, committee), true);
  assert.equal(canOfficiallyEvaluateIdea(globalAdmin, committee), true);

  // Non-committee head or suspended member is blocked
  assert.equal(canOfficiallyEvaluateIdea(regularHead, committee), false);
  assert.equal(
    canOfficiallyEvaluateIdea({ ...sampleDeputy1, approvalStatus: 'suspended' }, committee),
    false
  );
  assert.equal(canOfficiallyEvaluateIdea(null, committee), false);

  assert.equal(getCommitteeRoleForUser(committee, sampleManager.uid), 'lead_reviewer');
  assert.equal(getCommitteeRoleForUser(committee, sampleDeputy1.uid), 'deputy_1');
  assert.equal(getCommitteeRoleForUser(committee, sampleDeputy2.uid), 'deputy_2');
  assert.equal(resolveEffectiveReviewerRole(globalAdmin, committee), 'admin');
  assert.equal(getReviewerRoleMeta('lead_reviewer', 'ar')?.shortLabel, 'المدير');
});

test('normalizeIdeaReviewCommittee drops duplicate UIDs defensively', () => {
  const normalized = normalizeIdeaReviewCommittee({
    lead_reviewer: { uid: 'dup_1', displayName: 'أول', assignedAt: '2026-01-01', assignedBy: 'admin' },
    deputy_1: { uid: 'dup_1', displayName: 'مكرر', assignedAt: '2026-01-01', assignedBy: 'admin' },
    deputy_2: { uid: 'unique_2', displayName: 'ثاني', assignedAt: '2026-01-01', assignedBy: 'admin' },
  });
  assert.equal(normalized.lead_reviewer?.uid, 'dup_1');
  assert.equal(normalized.deputy_1, null);
  assert.equal(normalized.deputy_2?.uid, 'unique_2');
});

test('computeCommitteeReviewStats tracks evaluated counts per seat accurately', () => {
  const committee = normalizeIdeaReviewCommittee({
    lead_reviewer: { ...sampleManager, assignedAt: '2026-12-24T00:00:00Z', assignedBy: 'u_admin' },
    deputy_1: { ...sampleDeputy1, assignedAt: '2026-12-24T00:00:00Z', assignedBy: 'u_admin' },
    deputy_2: null,
  });

  const stats = computeCommitteeReviewStats(committee, [
    {
      reviewedBy: sampleManager.displayName,
      feedback: '[تقييم-TNT]',
      adminEvaluation: {
        ideaRef: 'TNT-1',
        reviewerName: sampleManager.displayName,
        reviewerRole: 'lead_reviewer',
        reviewDate: '2026-12-20',
        scores: { clarity: 5, creativity: 5, importance: 5, impact: 4, feasibility: 4 },
        totalScore: 23,
        strengths: '',
        improvements: '',
        recommendations: '',
        decision: 'approved_initial',
        decisionRationale: 'ممتازة',
        headName: sampleManager.displayName,
        deputyName: sampleDeputy1.displayName,
        approvalDate: '2026-12-20',
      },
    },
    {
      reviewedBy: sampleDeputy1.displayName,
      feedback: '[تقييم-TNT]',
      adminEvaluation: {
        ideaRef: 'TNT-2',
        reviewerName: sampleDeputy1.displayName,
        reviewerRole: 'deputy_1',
        reviewDate: '2026-12-22',
        scores: { clarity: 4, creativity: 4, importance: 4, impact: 4, feasibility: 4 },
        totalScore: 20,
        strengths: '',
        improvements: '',
        recommendations: '',
        decision: 'approved_with_edits',
        decisionRationale: 'جيدة',
        headName: sampleManager.displayName,
        deputyName: sampleDeputy1.displayName,
        approvalDate: '2026-12-22',
      },
    },
    { reviewedBy: '', feedback: '' },
  ]);

  assert.equal(stats.totalIdeas, 3);
  assert.equal(stats.evaluatedIdeas, 2);
  assert.equal(stats.pendingIdeas, 1);
  assert.equal(stats.seats[0].evaluatedCount, 1);
  assert.equal(stats.seats[1].evaluatedCount, 1);
  assert.equal(stats.seats[2].evaluatedCount, 0);
});

test('packAdminEvaluationFeedback round-trips reviewerRole and deputy2Name cleanly within 1200 chars', () => {
  const packed = packAdminEvaluationFeedback({
    ideaRef: 'TNT-ROLE1',
    reviewerName: 'سالم النائب الأول',
    reviewerRole: 'deputy_1',
    reviewDate: '2026-12-24',
    scores: { clarity: 5, creativity: 4, importance: 5, impact: 4, feasibility: 4 },
    totalScore: 22,
    strengths: 'مرتبطة بالاستراتيجية',
    improvements: 'جدول زمني أوضح',
    recommendations: 'إطلاق تجريبي',
    decision: 'approved_initial',
    decisionRationale: 'تحقق أثراً واضحاً',
    headName: 'أحمد مدير',
    deputyName: 'سالم نائب 1',
    deputy2Name: 'منى نائب 2',
    approvalDate: '2026-12-24',
  });
  assert.ok(packed.length <= MAX_IDEA_FEEDBACK_CHARS);
  const parsed = parseAdminEvaluationFromFeedback(packed);
  assert.ok(parsed);
  assert.equal(parsed.reviewerRole, 'deputy_1');
  assert.equal(parsed.headName, 'أحمد مدير');
  assert.equal(parsed.deputyName, 'سالم نائب 1');
  assert.equal(parsed.deputy2Name, 'منى نائب 2');
});
