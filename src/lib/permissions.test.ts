import assert from 'node:assert/strict';
import test from 'node:test';
import {
  canAccessDepartment,
  canManageDepartment,
  getAssignedDepartments,
  isAdmin,
  isDepartmentManagerRole,
} from './permissions.ts';

test('isAdmin grants global access only to admin role', () => {
  assert.equal(isAdmin({ role: 'admin' }), true);
  assert.equal(isAdmin({ role: 'department_head' }), false);
  assert.equal(isAdmin({ role: 'deputy_head' }), false);
  assert.equal(isAdmin({ role: 'head' }), false);
  assert.equal(isAdmin({ role: 'member' }), false);
  assert.equal(isAdmin(null), false);
});

test('isDepartmentManagerRole includes department_head, deputy_head, and legacy head', () => {
  assert.equal(isDepartmentManagerRole('department_head'), true);
  assert.equal(isDepartmentManagerRole('deputy_head'), true);
  assert.equal(isDepartmentManagerRole('head'), true);
  assert.equal(isDepartmentManagerRole('member'), false);
  assert.equal(isDepartmentManagerRole('admin'), false);
});

test('3 global admins override access and management across all departments', () => {
  const admin = { role: 'admin' as const, departmentIds: [], headDepartmentIds: [] };
  for (const dept of ['ideas', 'planning', 'management'] as const) {
    assert.equal(canAccessDepartment(admin, dept), true);
    assert.equal(canManageDepartment(admin, dept), true);
  }
});

test('deputy_head inherits full department management only inside assigned departments', () => {
  const deputyViaAssigned = {
    role: 'deputy_head' as const,
    assignedDepartments: ['ideas' as const],
    departmentIds: [],
    headDepartmentIds: [],
  };
  assert.equal(canAccessDepartment(deputyViaAssigned, 'ideas'), true);
  assert.equal(canManageDepartment(deputyViaAssigned, 'ideas'), true);
  assert.equal(canAccessDepartment(deputyViaAssigned, 'planning'), false);
  assert.equal(canManageDepartment(deputyViaAssigned, 'planning'), false);
  assert.equal(isAdmin(deputyViaAssigned), false);

  const deputyViaLegacyIds = {
    role: 'deputy_head' as const,
    departmentIds: ['planning' as const],
    headDepartmentIds: [],
  };
  assert.equal(canAccessDepartment(deputyViaLegacyIds, 'planning'), true);
  assert.equal(canManageDepartment(deputyViaLegacyIds, 'planning'), true);
  assert.equal(canManageDepartment(deputyViaLegacyIds, 'management'), false);
});

test('department_head and legacy head manage assigned departments only', () => {
  const deptHead = {
    role: 'department_head' as const,
    assignedDepartments: ['management' as const],
    departmentIds: [],
    headDepartmentIds: [],
  };
  assert.equal(canManageDepartment(deptHead, 'management'), true);
  assert.equal(canManageDepartment(deptHead, 'ideas'), false);

  const legacyHead = {
    role: 'head' as const,
    departmentIds: ['ideas' as const],
    headDepartmentIds: ['ideas' as const],
  };
  assert.equal(canManageDepartment(legacyHead, 'ideas'), true);
  assert.equal(canManageDepartment(legacyHead, 'planning'), false);
});

test('regular member can access assigned departments but cannot manage them', () => {
  const member = {
    role: 'member' as const,
    assignedDepartments: ['ideas' as const],
    departmentIds: [],
    headDepartmentIds: [],
  };
  assert.deepEqual(getAssignedDepartments(member), ['ideas']);
  assert.equal(canAccessDepartment(member, 'ideas'), true);
  assert.equal(canManageDepartment(member, 'ideas'), false);
  assert.equal(canAccessDepartment(member, 'planning'), false);
});
