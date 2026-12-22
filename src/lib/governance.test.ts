import assert from 'node:assert/strict';
import test from 'node:test';
import {
  agencyEventSchema,
  adminIncidentSchema,
  adminReportSchema,
  buildDmThreadId,
  canViewIncident,
  dmMessageSchema,
  memberReportSchema,
} from './governance.ts';
import {
  canApproveLeaves,
  canEditModule,
  canUseDm,
  canViewModule,
  getModuleAccess,
  isExecutive,
  isTopManagement,
  sanitizePermissionsOverride,
} from './permissions.ts';

test('global admin always holds full edit access regardless of overrides while non-admin executive does not bypass admin gate', () => {
  const execOnly = {
    role: 'executive' as const,
    departmentIds: [],
    headDepartmentIds: [],
    permissions: { ideas: 'none' as const, reports: 'view' as const },
  };
  const admin = {
    role: 'admin' as const,
    departmentIds: [],
    headDepartmentIds: [],
    permissions: { events: 'none' as const },
  };

  assert.equal(isExecutive(execOnly), true);
  assert.equal(isTopManagement(execOnly), false);
  assert.equal(isTopManagement(admin), true);
  assert.equal(getModuleAccess(execOnly, 'ideas'), 'none');
  assert.equal(getModuleAccess(execOnly, 'reports'), 'view');
  assert.equal(getModuleAccess(admin, 'events'), 'edit');
  assert.equal(canApproveLeaves(execOnly), false);
  assert.equal(canApproveLeaves(admin), true);
  assert.equal(canUseDm(admin), true);
});

test('per-user permissions override department role fallback (view-only & explicit none)', () => {
  const viewOnlyHead = {
    role: 'department_head' as const,
    departmentIds: ['ideas' as const, 'planning' as const],
    headDepartmentIds: ['ideas' as const],
    permissions: { ideas: 'view' as const, planning: 'none' as const, canApproveLeaves: true },
  };

  assert.equal(getModuleAccess(viewOnlyHead, 'ideas'), 'view');
  assert.equal(canViewModule(viewOnlyHead, 'ideas'), true);
  assert.equal(canEditModule(viewOnlyHead, 'ideas'), false);

  assert.equal(getModuleAccess(viewOnlyHead, 'planning'), 'none');
  assert.equal(canViewModule(viewOnlyHead, 'planning'), false);

  assert.equal(canApproveLeaves(viewOnlyHead), true);
  assert.equal(getModuleAccess(viewOnlyHead, 'reports'), 'view'); // role fallback
});

test('sanitizePermissionsOverride strips unknown keys and invalid values', () => {
  const clean = sanitizePermissionsOverride({
    ideas: 'view',
    planning: 'invalid',
    reports: 'edit',
    dm: false,
    canExportPdf: 'yes',
    extraAdminFlag: true,
  });
  assert.deepEqual(clean, { ideas: 'view', reports: 'edit', dm: false });
});

test('canViewIncident enforces strict audience scoping (Admins only unless explicitly listed)', () => {
  const execOnly = { uid: 'exec1', role: 'executive' as const };
  const admin = { uid: 'adm1', role: 'admin' as const };
  const head = { uid: 'head1', role: 'department_head' as const };
  const regular = { uid: 'mem1', role: 'member' as const };

  const incident = { createdBy: 'adm1', visibleTo: ['head1'] };
  assert.equal(canViewIncident(execOnly, incident), false);
  assert.equal(canViewIncident(admin, incident), true);
  assert.equal(canViewIncident(head, incident), true);
  assert.equal(canViewIncident(regular, incident), false);
});

test('buildDmThreadId is symmetric and deterministic', () => {
  assert.equal(buildDmThreadId('userB', 'userA'), 'userA_userB');
  assert.equal(buildDmThreadId('userA', 'userB'), 'userA_userB');
});

test('governance zod schemas validate reports, incidents, anonymous complaints, events, and DMs', () => {
  assert.equal(
    adminReportSchema.safeParse({
      title: 'تقرير الربع الأول',
      departmentId: 'ideas',
      period: 'يناير 2026',
      summary: 'ملخص تنفيذي شامل لأبرز الإنجازات والتحديات.',
      metrics: '12 فكرة معتمدة',
      actionItems: 'متابعة الإطلاق',
      status: 'published',
    }).success,
    true
  );

  assert.equal(
    adminIncidentSchema.safeParse({
      targetUserId: 'u1',
      category: 'attendance',
      severity: 'high',
      description: 'تكرار التأخر عن الاجتماعات الأسبوعية بدون إشعار مسبق.',
      visibleToMode: 'executives_only',
    }).success,
    true
  );

  assert.equal(
    memberReportSchema.safeParse({
      subject: 'ملاحظة هامة',
      category: 'conduct',
      details: 'أرغب في رفع هذه الملاحظة بشكل سري للإدارة العليا.',
      isAnonymous: true,
    }).success,
    true
  );

  assert.equal(
    agencyEventSchema.safeParse({
      title: 'اجتماع الإطلاق',
      type: 'launch',
      startsAt: '2026-12-25T10:00',
      endsAt: '2026-12-25T09:00',
      targetDepartments: ['all'],
    }).success,
    false
  );

  assert.equal(dmMessageSchema.safeParse({ text: 'مرحباً' }).success, true);
  assert.equal(dmMessageSchema.safeParse({ text: '   ' }).success, false);
});
