import assert from 'node:assert/strict';
import test from 'node:test';
import type { Department, MemberProfile } from '../types/sagb';
import {
  calculateTier,
  canAccessDepartment,
  canAwardPoints,
  canExportIdeasPdf,
  canPromoteToHead,
  canWriteInDepartment,
  computeEffectiveRole,
  formatApprovedIdeasCount,
  formatArabicDate,
  formatMembersCount,
  getSafeFallbackRoute,
} from './rbac';

const makeMember = (overrides: Partial<MemberProfile> = {}): MemberProfile => ({
  uid: 'u1',
  displayName: 'عضو تجريبي',
  title: 'مصمم',
  role: 'member',
  approvalStatus: 'approved',
  onboardingCompleted: true,
  onboardingStatus: 'approved',
  points: 0,
  departmentIds: [],
  headDepartmentIds: [],
  writeDepartmentIds: [],
  achievements: [],
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
  ...overrides,
});

const ideasDept: Department = {
  id: 'ideas',
  slug: 'ideas',
  name: 'قسم الأفكار',
  shortName: 'الأفكار',
  description: 'مختبر الأفكار',
  headIds: ['h1', 'h2'],
  updatedAt: '2026-01-01T00:00:00Z',
};

test('calculateTier returns accurate tier and progress percent', () => {
  const t0 = calculateTier(0);
  assert.equal(t0.id, 'rookie');
  assert.equal(t0.progressPercent, 0);

  const tMid = calculateTier(425);
  assert.equal(tMid.id, 'strategist');
  assert.equal(tMid.progressPercent, 50);

  const tMax = calculateTier(2400);
  assert.equal(tMax.id, 'legend');
  assert.equal(tMax.nextPoints, null);
  assert.equal(tMax.progressPercent, 100);
});

test('department access & admin point-awarding RBAC invariants', () => {
  const admin = makeMember({ uid: 'a1', role: 'admin' });
  const member = makeMember({ uid: 'm1', departmentIds: ['ideas'] });
  const head = makeMember({
    uid: 'h1',
    role: 'head',
    departmentIds: ['ideas'],
    headDepartmentIds: ['ideas'],
  });
  const headOnlyFlag = makeMember({
    uid: 'h2',
    role: 'head',
    departmentIds: [],
    headDepartmentIds: ['planning'],
  });

  assert.equal(canAccessDepartment(admin, 'management'), true);
  assert.equal(canAccessDepartment(member, 'ideas'), true);
  assert.equal(canAccessDepartment(member, 'management'), false);

  assert.equal(canAccessDepartment(head, 'ideas'), true);
  assert.equal(canAccessDepartment(head, 'planning'), false);
  assert.equal(canAccessDepartment(head, 'management'), false);
  assert.equal(canWriteInDepartment(head, 'ideas'), true);
  assert.equal(canWriteInDepartment(head, 'planning'), false);
  assert.equal(canWriteInDepartment(head, 'management'), false);

  assert.equal(canAccessDepartment(headOnlyFlag, 'planning'), true);
  assert.equal(canWriteInDepartment(headOnlyFlag, 'planning'), true);
  assert.equal(canAccessDepartment(headOnlyFlag, 'ideas'), false);
  assert.equal(canWriteInDepartment(headOnlyFlag, 'ideas'), false);

  assert.equal(canAwardPoints(admin), true);
  assert.equal(canAwardPoints(head), false);
  assert.equal(canAwardPoints(member), false);

  assert.equal(canExportIdeasPdf(admin), true);
  assert.equal(canExportIdeasPdf(head), true);
  assert.equal(canExportIdeasPdf(member), false);
});

test('canPromoteToHead enforces max 2 department heads per department', () => {
  assert.equal(canPromoteToHead(ideasDept, 'h3').allowed, false);
  assert.equal(canPromoteToHead(ideasDept, 'h1').allowed, true);
  assert.equal(canPromoteToHead({ ...ideasDept, headIds: ['h1'] }, 'h3').allowed, true);
});

test('computeEffectiveRole preserves admin and promotes head when assigned', () => {
  assert.equal(computeEffectiveRole(makeMember({ role: 'admin' })), 'admin');
  assert.equal(computeEffectiveRole(makeMember({ role: 'member', headDepartmentIds: ['ideas'] })), 'head');
  assert.equal(computeEffectiveRole(makeMember({ role: 'head', headDepartmentIds: [] })), 'member');
});

test('Arabic plural helpers and date formatting produce consistent output', () => {
  assert.equal(formatMembersCount(1), 'عضو واحد');
  assert.equal(formatMembersCount(2), 'عضوان');
  assert.equal(formatMembersCount(5), '5 أعضاء');
  assert.equal(formatApprovedIdeasCount(1), 'فكرة واحدة معتمدة');
  assert.equal(formatApprovedIdeasCount(4), '4 أفكار معتمدة');
  assert.match(formatArabicDate('2026-12-20T12:00:00Z'), /2026/);
});

test('getSafeFallbackRoute returns dashboard or first permitted department', () => {
  assert.equal(getSafeFallbackRoute(null), 'dashboard');
  assert.equal(getSafeFallbackRoute(makeMember({ role: 'admin' })), 'dashboard');
  assert.equal(getSafeFallbackRoute(makeMember({ approvalStatus: 'approved' })), 'dashboard');
  assert.equal(
    getSafeFallbackRoute(makeMember({ approvalStatus: 'pending', departmentIds: ['planning'] })),
    'dept-planning'
  );
});
