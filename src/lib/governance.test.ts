import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import {
  agencyEventSchema,
  adminIncidentSchema,
  adminReportSchema,
  buildDmThreadId,
  canViewIncident,
  dmMessageSchema,
  formatFirestoreOperationError,
  memberReportSchema,
  resolveDmMessageReceipt,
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

test('formatFirestoreOperationError distinguishes permission-denied from index, validation, auth, quota, and network errors', () => {
  const opts = {
    actionAr: 'نشر الفكرة',
    actionEn: 'publish the idea',
    moduleLabelAr: 'قسم الأفكار',
    moduleLabelEn: 'Ideas',
    draftSaved: true,
  };

  const permMsg = formatFirestoreOperationError(
    { code: 'permission-denied', message: 'Missing or insufficient permissions', status: 403 },
    opts
  );
  assert.ok(permMsg.includes('permission-denied'));
  assert.ok(permMsg.includes('HTTP 403'));
  assert.ok(permMsg.includes('مسودتك محفوظة'));

  const indexMsg = formatFirestoreOperationError(
    { code: 'failed-precondition', message: 'The query requires an index.' },
    opts
  );
  assert.ok(indexMsg.includes('failed-precondition'));
  assert.ok(indexMsg.includes('وليست مشكلة صلاحيات'));

  const invalidMsg = formatFirestoreOperationError(
    { code: 'invalid-argument', message: 'Bad field' },
    opts
  );
  assert.ok(invalidMsg.includes('invalid-argument'));
  assert.ok(!invalidMsg.includes('permission-denied'));

  const authMsg = formatFirestoreOperationError(
    { code: 'unauthenticated', message: 'Token expired' },
    opts
  );
  assert.ok(authMsg.includes('unauthenticated'));

  const quotaMsg = formatFirestoreOperationError(
    { code: 'resource-exhausted', message: 'Quota exceeded.' },
    opts
  );
  assert.ok(quotaMsg.includes('resource-exhausted'));

  const offlineMsg = formatFirestoreOperationError(
    { code: 'unavailable', message: 'client is offline' },
    opts
  );
  assert.ok(offlineMsg.includes('unavailable'));

  const unknownMsg = formatFirestoreOperationError(
    { code: 'internal', message: 'Boom' },
    opts
  );
  assert.ok(unknownMsg.includes('internal'));
  assert.ok(!unknownMsg.includes('permission-denied'));
});

test('dm_threads rules and DirectMessagesView guard against permission-denied on new and existing threads', () => {
  const rules = readFileSync(resolve(process.cwd(), 'firestore.rules'), 'utf8');
  assert.match(rules, /match \/dm_threads\/\{threadId\}[\s\S]*resource == null \|\| request\.auth\.uid in existing\(\)\.participants/);
  assert.match(rules, /incoming\(\)\.participants\[0\]\s*!=\s*incoming\(\)\.participants\[1\]/);
  assert.match(rules, /incoming\(\)\.id == existing\(\)\.id/);
  assert.match(
    rules,
    /match \/messages\/\{messageId\}[\s\S]*exists\(\/databases\/\$\(database\)\/documents\/dm_threads\/\$\(threadId\)\)/
  );
  assert.match(
    rules,
    /existsAfter\(\/databases\/\$\(database\)\/documents\/dm_threads\/\$\(threadId\)\)/
  );

  const dmView = readFileSync(resolve(process.cwd(), 'src/components/DirectMessagesView.tsx'), 'utf8');
  assert.match(dmView, /where\('participants',\s*'array-contains',\s*subscribedUid\)/);
  assert.match(dmView, /authReady/);
  assert.match(dmView, /activeThreadIdRef\.current !== subscribedThreadId/);
  assert.match(dmView, /messagesUnsubRef\.current\(\)/);
  assert.match(dmView, /!threadExists/);
  assert.match(dmView, /writeBatch\(db\)/);
  assert.match(dmView, /batch\.update\(threadRef/);
  assert.match(dmView, /MessageReceiptTicks/);
  assert.match(dmView, /arrayUnion\(uid\)/);
  assert.match(dmView, /lastReadAt\.\$\{uid\}/);
  assert.doesNotMatch(dmView, /تفعيل Firebase Storage/);
  assert.match(rules, /affectedKeys\(\)\.hasOnly\(\['readBy'\]\)/);

  const ticks = readFileSync(resolve(process.cwd(), 'src/components/MessageReceiptTicks.tsx'), 'utf8');
  assert.match(ticks, /#38BDF8/);
});

test('resolveDmMessageReceipt marks delivered vs seen via readBy and lastReadAt fallback', () => {
  assert.equal(
    resolveDmMessageReceipt({
      otherUid: 'peer_1',
      createdAt: '2026-12-22T10:00:00.000Z',
      readBy: ['me'],
      deliveredTo: ['me', 'peer_1'],
    }),
    'delivered'
  );
  assert.equal(
    resolveDmMessageReceipt({
      otherUid: 'peer_1',
      createdAt: '2026-12-22T10:00:00.000Z',
      readBy: ['me', 'peer_1'],
    }),
    'seen'
  );
  assert.equal(
    resolveDmMessageReceipt({
      otherUid: 'peer_1',
      createdAt: '2026-12-22T10:00:00.000Z',
      readBy: ['me'],
      otherLastReadAt: '2026-12-22T10:05:00.000Z',
    }),
    'seen'
  );
  assert.equal(
    resolveDmMessageReceipt({
      otherUid: 'peer_1',
      createdAt: '2026-12-22T10:05:00.000Z',
      readBy: ['me'],
      otherLastReadAt: '2026-12-22T10:00:00.000Z',
    }),
    'delivered'
  );
});

test('ProfilePhotoModal computes single activePreviewSrc and revokes object URLs', () => {
  const modal = readFileSync(resolve(process.cwd(), 'src/components/ProfilePhotoModal.tsx'), 'utf8');
  assert.match(modal, /draftPhotoUrl \|\| uploadedPreviewDataUrl \|\| currentUser\.photoURL \|\| ''/);
  assert.match(modal, /URL\.revokeObjectURL/);
  assert.match(modal, /URL\.createObjectURL/);
  assert.match(modal, /key=\{`acc-\$\{item\.id\}/);
});

