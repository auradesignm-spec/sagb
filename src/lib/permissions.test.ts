import assert from 'node:assert/strict';
import test from 'node:test';
import {
  canAccessDepartment,
  canAccessExecutive,
  canAccessManagement,
  canCreateIdea,
  canCreatePlan,
  canEditIdea,
  canEditPlan,
  canManageDepartment,
  canManagePermissions,
  filterDepartmentMembers,
  getAssignedDepartments,
  isAdmin,
  isDepartmentManagerRole,
  isManagementLeader,
  splitLeaderboardMembers,
} from './permissions.ts';
import { computeEffectiveRole } from './rbac.ts';

test('isAdmin grants global access only to admin role or exact 3 primary admin emails', () => {
  assert.equal(isAdmin({ role: 'admin' }), true);
  assert.equal(isAdmin({ role: 'member', email: '  AuraDesignM@gmail.com  ' }), true);
  assert.equal(isAdmin({ role: 'member', email: 'mysteriousblackbearblake@gmail.com' }), true);
  assert.equal(isAdmin({ role: 'member', email: 'CEOSAGB@GMAIL.COM' }), true);
  assert.equal(isAdmin({ role: 'executive' }), false);
  assert.equal(isAdmin({ role: 'department_head' }), false);
  assert.equal(isAdmin({ role: 'deputy_head' }), false);
  assert.equal(isAdmin({ role: 'head' }), false);
  assert.equal(isAdmin({ role: 'member', email: 'qusayalnabrawi@gmail.com' }), false);
  assert.equal(isAdmin(null), false);
});

test('3-tier access matrix strictly locks Executive & Permissions to Admins ONLY', () => {
  const admin = { role: 'admin' as const, departmentIds: [], headDepartmentIds: [] };
  const execOnly = { role: 'executive' as const, departmentIds: [], headDepartmentIds: [] };
  const head = {
    role: 'department_head' as const,
    assignedDepartments: ['ideas' as const],
    departmentIds: ['ideas' as const],
    headDepartmentIds: ['ideas' as const],
  };
  const deputy = {
    role: 'deputy_head' as const,
    assignedDepartments: ['planning' as const],
    departmentIds: ['planning' as const],
    headDepartmentIds: [],
  };
  const member = {
    role: 'member' as const,
    assignedDepartments: ['ideas' as const],
    departmentIds: ['ideas' as const],
    headDepartmentIds: [],
  };

  // Executive & Permissions: Admins ONLY
  assert.equal(canAccessExecutive(admin), true);
  assert.equal(canManagePermissions(admin), true);
  for (const user of [execOnly, head, deputy, member, null]) {
    assert.equal(canAccessExecutive(user), false);
    assert.equal(canManagePermissions(user), false);
  }

  // Management section: Admins + Department Heads / Deputies ONLY
  assert.equal(canAccessManagement(admin), true);
  assert.equal(canAccessManagement(head), true);
  assert.equal(canAccessManagement(deputy), true);
  assert.equal(canAccessManagement(member), false);
  assert.equal(canAccessDepartment(member, 'management'), false);
  assert.equal(canAccessDepartment(head, 'management'), true);
  assert.equal(canAccessDepartment(deputy, 'management'), true);
});

test('isDepartmentManagerRole includes department_head, deputy_head, and legacy head', () => {
  assert.equal(isDepartmentManagerRole('department_head'), true);
  assert.equal(isDepartmentManagerRole('deputy_head'), true);
  assert.equal(isDepartmentManagerRole('head'), true);
  assert.equal(isDepartmentManagerRole('member'), false);
  assert.equal(isDepartmentManagerRole('admin'), false);
});

test('global admin can ALSO be assigned as department head without losing admin privileges', () => {
  const adminHead = {
    uid: 'admin_1',
    displayName: 'Admin Head',
    title: 'مدير عام',
    role: 'admin' as const,
    approvalStatus: 'approved' as const,
    onboardingCompleted: true,
    onboardingStatus: 'approved' as const,
    points: 100,
    departmentIds: ['ideas' as const],
    headDepartmentIds: ['ideas' as const],
    writeDepartmentIds: ['ideas' as const],
    achievements: [],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };

  assert.equal(computeEffectiveRole(adminHead), 'admin');
  assert.equal(isAdmin(adminHead), true);
  assert.equal(canAccessExecutive(adminHead), true);
  assert.equal(canManagePermissions(adminHead), true);
  assert.equal(canAccessManagement(adminHead), true);
  for (const dept of ['ideas', 'planning', 'management'] as const) {
    assert.equal(canAccessDepartment(adminHead, dept), true);
    assert.equal(canManageDepartment(adminHead, dept), true);
  }
});

test('deputy_head inherits full department management only inside assigned departments plus management', () => {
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
  assert.equal(canAccessDepartment(deputyViaAssigned, 'management'), true);
  assert.equal(isAdmin(deputyViaAssigned), false);

  const deputyViaLegacyIds = {
    role: 'deputy_head' as const,
    departmentIds: ['planning' as const],
    headDepartmentIds: [],
  };
  assert.equal(canAccessDepartment(deputyViaLegacyIds, 'planning'), true);
  assert.equal(canManageDepartment(deputyViaLegacyIds, 'planning'), true);
  assert.equal(canAccessManagement(deputyViaLegacyIds), true);
  assert.equal(canManageDepartment(deputyViaLegacyIds, 'management'), true);
});

test('department_head and legacy head manage assigned departments and management only', () => {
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
  assert.equal(canAccessManagement(legacyHead), true);
});

test('regular member can access assigned operational departments only and never management', () => {
  const member = {
    role: 'member' as const,
    assignedDepartments: ['ideas' as const],
    departmentIds: ['ideas' as const, 'management' as const],
    headDepartmentIds: [],
  };
  assert.deepEqual(getAssignedDepartments(member), ['ideas', 'management']);
  assert.equal(canAccessDepartment(member, 'ideas'), true);
  assert.equal(canManageDepartment(member, 'ideas'), false);
  assert.equal(canAccessDepartment(member, 'planning'), false);
  assert.equal(canAccessDepartment(member, 'management'), false);
  assert.equal(canAccessManagement(member), false);
});

test('bootstrap admin emails and 3-tier helpers stay synchronized across client, server, rules, and blueprint', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const root = process.cwd();
  const firebaseSrc = fs.readFileSync(path.join(root, 'src/lib/firebase.ts'), 'utf8');
  const permissionsSrc = fs.readFileSync(path.join(root, 'src/lib/permissions.ts'), 'utf8');
  const serverSrc = fs.readFileSync(path.join(root, 'server.ts'), 'utf8');
  const rulesSrc = fs.readFileSync(path.join(root, 'firestore.rules'), 'utf8');
  const blueprintSrc = fs.readFileSync(path.join(root, 'firebase-blueprint.json'), 'utf8');

  const expectedAdmins = [
    'auradesignm@gmail.com',
    'mysteriousblackbearblake@gmail.com',
    'ceosagb@gmail.com',
  ];
  const removedAdmins = ['qusayalnabrawi@gmail.com', 'qusainab2016@gmail.com'];

  for (const email of expectedAdmins) {
    assert.ok(firebaseSrc.includes(email), `Missing ${email} in src/lib/firebase.ts`);
    assert.ok(permissionsSrc.includes(email), `Missing ${email} in src/lib/permissions.ts`);
    assert.ok(serverSrc.includes(email), `Missing ${email} in server.ts`);
    assert.ok(rulesSrc.includes(email), `Missing ${email} in firestore.rules`);
    assert.ok(blueprintSrc.includes(email), `Missing ${email} in firebase-blueprint.json`);
  }

  for (const removed of removedAdmins) {
    assert.ok(!firebaseSrc.includes(removed), `Removed email ${removed} still in src/lib/firebase.ts`);
    assert.ok(!permissionsSrc.includes(removed), `Removed email ${removed} still in src/lib/permissions.ts`);
    assert.ok(!serverSrc.includes(removed), `Removed email ${removed} still in server.ts`);
    assert.ok(!rulesSrc.includes(removed), `Removed email ${removed} still in firestore.rules`);
    assert.ok(!blueprintSrc.includes(removed), `Removed email ${removed} still in firebase-blueprint.json`);
  }

  assert.ok(rulesSrc.includes('function canAccessExecutive()'), 'Missing canAccessExecutive() in rules');
  assert.ok(rulesSrc.includes('function canManagePermissions()'), 'Missing canManagePermissions() in rules');
  assert.ok(rulesSrc.includes('function canAccessManagement()'), 'Missing canAccessManagement() in rules');
  assert.ok(rulesSrc.includes('match /leave_requests/{leaveId}'), 'Missing leave_requests rule block');
  assert.ok(rulesSrc.includes('ON_LEAVE_REQUEST_SUBMITTED'), 'Missing ON_LEAVE_REQUEST_SUBMITTED');
  assert.ok(rulesSrc.includes('ON_LEAVE_REQUEST_DECIDED'), 'Missing ON_LEAVE_REQUEST_DECIDED');
});

test('isManagementLeader classifies admins, executives, heads, and deputies only', () => {
  assert.equal(isManagementLeader({ role: 'admin' }), true);
  assert.equal(isManagementLeader({ role: 'member', email: '  AuraDesignM@gmail.com ' }), true);
  assert.equal(isManagementLeader({ role: 'member', email: 'mysteriousblackbearblake@gmail.com' }), true);
  assert.equal(isManagementLeader({ role: 'member', email: 'CEOSAGB@GMAIL.COM' }), true);
  assert.equal(isManagementLeader({ role: 'executive' }), true);
  assert.equal(isManagementLeader({ role: 'department_head' }), true);
  assert.equal(isManagementLeader({ role: 'deputy_head' }), true);
  assert.equal(isManagementLeader({ role: 'head' }), true);
  assert.equal(isManagementLeader({ role: 'member' }), false);
  assert.equal(isManagementLeader({ role: 'member', email: 'regular@example.com' }), false);
  assert.equal(isManagementLeader(null), false);
  assert.equal(isManagementLeader(undefined), false);
});

test('splitLeaderboardMembers enforces strict exclusion and tie-breaker sorting', () => {
  const input = [
    { uid: 'adm1', displayName: 'الأدمن الأول', role: 'admin' as const, points: 900, stats: { tasksCompleted: 1 } },
    { uid: 'adm_email', displayName: 'أدمن بالبريد', role: 'member' as const, email: 'ceosagb@gmail.com', points: 500, stats: { tasksCompleted: 3 } },
    { uid: 'exec', displayName: 'تنفيذي', role: 'executive' as const, points: 500, stats: { tasksCompleted: 8 } },
    { uid: 'head', displayName: 'رئيس قسم', role: 'department_head' as const, points: 450 },
    { uid: 'dep', displayName: 'نائب قسم', role: 'deputy_head' as const, points: 450, stats: { tasksCompleted: 5 } },
    { uid: 'mem_tie_a', displayName: 'باسم', role: 'member' as const, points: 300, stats: { tasksCompleted: 4 } },
    { uid: 'mem_tie_b', displayName: 'أحمد', role: 'member' as const, points: 300, stats: { tasksCompleted: 4 } },
    { uid: 'mem_tie_top', displayName: 'سامي', role: 'member' as const, points: 300, stats: { tasksCompleted: 9 } },
    { uid: 'mem_high', displayName: 'نديم', role: 'member' as const, points: 650, stats: { tasksCompleted: 2 } },
  ];

  const { teamMembers, managementLeaders } = splitLeaderboardMembers(input);

  // Strict non-overlapping exclusion
  assert.deepEqual(
    teamMembers.map((m) => m.uid),
    ['mem_high', 'mem_tie_top', 'mem_tie_b', 'mem_tie_a']
  );
  assert.deepEqual(
    managementLeaders.map((m) => m.uid),
    ['adm1', 'exec', 'adm_email', 'dep', 'head']
  );
  assert.equal(teamMembers.some((m) => isManagementLeader(m)), false);
  assert.equal(managementLeaders.every((m) => isManagementLeader(m)), true);
  // Original array order untouched
  assert.equal(input[0].uid, 'adm1');
});

test('canCreateIdea, canEditIdea, canCreatePlan, and canEditPlan align across roles and explicit overrides', () => {
  const adminByEmail = {
    uid: 'a1',
    role: 'member' as const,
    email: '  AuraDesignM@gmail.com ',
    departmentIds: [],
    headDepartmentIds: [],
    permissions: { ideas: 'none' as const, planning: 'none' as const },
  };
  assert.equal(canCreateIdea(adminByEmail), true);
  assert.equal(canEditIdea(adminByEmail, { authorId: 'other' }), true);
  assert.equal(canCreatePlan(adminByEmail), true);
  assert.equal(canEditPlan(adminByEmail, { assigneeId: 'other', departmentId: 'planning' }), true);

  const ideasHead = {
    uid: 'h1',
    role: 'department_head' as const,
    assignedDepartments: ['ideas' as const],
    departmentIds: ['ideas' as const],
    headDepartmentIds: ['ideas' as const],
  };
  assert.equal(canCreateIdea(ideasHead), true);
  assert.equal(canEditIdea(ideasHead, { authorId: 'other' }), true);
  assert.equal(canCreatePlan(ideasHead), false);
  assert.equal(canEditPlan(ideasHead, { assigneeId: 'other', departmentId: 'planning' }), false);

  const planningDeputy = {
    uid: 'd1',
    role: 'deputy_head' as const,
    assignedDepartments: ['planning' as const],
    departmentIds: ['planning' as const],
    headDepartmentIds: [],
  };
  assert.equal(canCreatePlan(planningDeputy), true);
  assert.equal(canEditPlan(planningDeputy, { assigneeId: 'other', departmentId: 'planning' }), true);
  assert.equal(canCreateIdea(planningDeputy), false);

  const overrideEditMember = {
    uid: 'e1',
    role: 'member' as const,
    departmentIds: [],
    headDepartmentIds: [],
    permissions: { ideas: 'edit' as const, planning: 'edit' as const },
  };
  assert.equal(canCreateIdea(overrideEditMember), true);
  assert.equal(canEditIdea(overrideEditMember, { authorId: 'other' }), true);
  assert.equal(canCreatePlan(overrideEditMember), true);
  assert.equal(canEditPlan(overrideEditMember, { assigneeId: 'other', departmentId: 'planning' }), true);

  const viewOnlyMember = {
    uid: 'v1',
    role: 'member' as const,
    departmentIds: ['ideas' as const, 'planning' as const],
    headDepartmentIds: [],
    permissions: { ideas: 'view' as const, planning: 'view' as const },
  };
  assert.equal(canCreateIdea(viewOnlyMember), false);
  assert.equal(canEditIdea(viewOnlyMember, { authorId: 'v1' }), false);
  assert.equal(canCreatePlan(viewOnlyMember), false);
  // Assignee with view access may update own task status
  assert.equal(canEditPlan(viewOnlyMember, { assigneeId: 'v1', departmentId: 'planning' }), true);
  assert.equal(canEditPlan(viewOnlyMember, { assigneeId: 'other', departmentId: 'planning' }), false);

  const ideasMember = {
    uid: 'm1',
    role: 'member' as const,
    departmentIds: ['ideas' as const],
    headDepartmentIds: [],
  };
  assert.equal(canCreateIdea(ideasMember), true);
  assert.equal(canEditIdea(ideasMember, { authorId: 'm1' }), true);
  assert.equal(canEditIdea(ideasMember, { authorId: 'other' }), false);
});

test('firestore.rules enforces single-source ideas & planning rules with immutable field locks', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const rulesSrc = fs.readFileSync(path.join(process.cwd(), 'firestore.rules'), 'utf8');

  for (const snippet of [
    'function hasModulePermissionExact(module, level)',
    'function canAccessIdeas()',
    'function canCreateIdeaRule()',
    'function canManageIdeasRule()',
    'function canAccessPlanning()',
    'function canManagePlanningRule(deptId)',
    "!incoming().diff(existing()).affectedKeys().hasAny(['id', 'authorId', 'createdAt'])",
    "!incoming().diff(existing()).affectedKeys().hasAny(['id', 'createdBy', 'createdAt'])",
    'existing().authorId == request.auth.uid &&',
    'canManagePlanningRule(incoming().departmentId)',
  ]) {
    assert.ok(rulesSrc.includes(snippet), `Missing expected rule snippet: ${snippet}`);
  }
});

test('filterDepartmentMembers strictly returns active members assigned to the department with heads first', () => {
  const sample = [
    {
      uid: 'p-member',
      displayName: 'خالد',
      role: 'member' as const,
      departmentIds: ['planning' as const],
      headDepartmentIds: [],
      approvalStatus: 'approved',
    },
    {
      uid: 'p-head',
      displayName: 'يعرب',
      role: 'department_head' as const,
      departmentIds: ['planning' as const],
      headDepartmentIds: ['planning' as const],
      approvalStatus: 'approved',
    },
    {
      uid: 'p-canonical',
      displayName: 'أحمد',
      role: 'member' as const,
      departmentIds: [],
      assignedDepartments: ['planning' as const],
      headDepartmentIds: [],
      approvalStatus: 'approved',
    },
    {
      uid: 'ideas-only',
      displayName: 'سارة',
      role: 'member' as const,
      departmentIds: ['ideas' as const],
      headDepartmentIds: [],
      approvalStatus: 'approved',
    },
    {
      uid: 'mgmt-only',
      displayName: 'ريم',
      role: 'executive' as const,
      departmentIds: ['management' as const],
      headDepartmentIds: [],
      approvalStatus: 'approved',
    },
    {
      uid: 'p-revoked',
      displayName: 'علي',
      role: 'member' as const,
      departmentIds: ['planning' as const],
      headDepartmentIds: [],
      approvalStatus: 'approved',
      permissions: { planning: 'none' as const },
    },
    {
      uid: 'p-banned',
      displayName: 'ماجد',
      role: 'member' as const,
      departmentIds: ['planning' as const],
      headDepartmentIds: [],
      approvalStatus: 'banned',
    },
    {
      uid: 'p-pending',
      displayName: 'فهد',
      role: 'member' as const,
      departmentIds: ['planning' as const],
      headDepartmentIds: [],
      approvalStatus: 'pending',
    },
  ];

  const result = filterDepartmentMembers(sample, 'planning');
  assert.deepEqual(
    result.map((m) => m.uid),
    ['p-head', 'p-canonical', 'p-member']
  );
});



