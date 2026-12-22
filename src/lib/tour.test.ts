import assert from 'node:assert/strict';
import test from 'node:test';
import type { MemberProfile } from '../types/sagb.ts';
import { getTourStepAccess, getTourStorageKey, TOUR_STEPS } from './tour.ts';

const baseMember: MemberProfile = {
  uid: 'u_ideas_1',
  displayName: 'عضو تجريبي',
  title: 'مصمم',
  role: 'member',
  approvalStatus: 'approved',
  onboardingCompleted: true,
  onboardingStatus: 'approved',
  points: 100,
  departmentIds: ['ideas'],
  headDepartmentIds: [],
  writeDepartmentIds: ['ideas'],
  achievements: [],
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

const adminMember: MemberProfile = {
  ...baseMember,
  uid: 'u_admin_1',
  role: 'admin',
  departmentIds: ['management', 'planning', 'ideas'],
  headDepartmentIds: ['management'],
  writeDepartmentIds: ['management', 'planning', 'ideas'],
};

test('TOUR_STEPS covers all 9 portal sections with bilingual copy', () => {
  assert.equal(TOUR_STEPS.length, 9);
  const routes = new Set(TOUR_STEPS.map((s) => s.route));
  for (const expected of [
    'dashboard',
    'chat',
    'profile',
    'admin-requests',
    'admin-roles',
    'admin-points',
    'dept-management',
    'dept-planning',
    'dept-ideas',
  ]) {
    assert.equal(routes.has(expected as typeof TOUR_STEPS[number]['route']), true);
  }
  for (const step of TOUR_STEPS) {
    assert.ok(step.title.ar.length > 0 && step.title.en.length > 0);
    assert.ok(step.why.ar.length > 0 && step.why.en.length > 0);
    assert.equal(step.whatHappens.length, 3);
  }
});

test('getTourStepAccess accurately gates restricted sections for non-admin members', () => {
  const byId = Object.fromEntries(TOUR_STEPS.map((s) => [s.id, s]));
  assert.equal(getTourStepAccess(byId.dashboard, baseMember).allowed, true);
  assert.equal(getTourStepAccess(byId.chat, baseMember).allowed, true);
  assert.equal(getTourStepAccess(byId.profile, baseMember).allowed, true);
  assert.equal(getTourStepAccess(byId['admin-points'], baseMember).allowed, true);
  assert.equal(getTourStepAccess(byId['dept-ideas'], baseMember).allowed, true);

  assert.equal(getTourStepAccess(byId['admin-requests'], baseMember).allowed, false);
  assert.equal(getTourStepAccess(byId['admin-roles'], baseMember).allowed, false);
  assert.equal(getTourStepAccess(byId['dept-management'], baseMember).allowed, false);
  assert.equal(getTourStepAccess(byId['dept-planning'], baseMember).allowed, false);
});

test('getTourStepAccess unlocks all sections for admins', () => {
  for (const step of TOUR_STEPS) {
    assert.equal(getTourStepAccess(step, adminMember).allowed, true);
  }
});

test('getTourStorageKey scopes completion per user uid', () => {
  assert.notEqual(getTourStorageKey('u1'), getTourStorageKey('u2'));
  assert.match(getTourStorageKey('u1'), /u1$/);
});
