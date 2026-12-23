import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BROADCAST_SCOPES,
  TRANSACTIONAL_EMAIL_EVENTS,
  buildTransactionalEmailHtml,
  buildTransactionalEmailSubject,
  buildTransactionalEmailText,
  sendTransactionalBroadcastViaResend,
  sendTransactionalEmailViaResend,
  transactionalBroadcastBodySchema,
  transactionalEmailBodySchema,
  type TransactionalEmailPayload,
} from './transactionalEmailTemplates.ts';

test('transactionalEmailBodySchema validates all 16 event types and rejects invalid inputs', () => {
  for (const eventType of TRANSACTIONAL_EMAIL_EVENTS) {
    const parsed = transactionalEmailBodySchema.safeParse({
      to: 'member@sagb.agency',
      eventType,
      memberName: 'أحمد العماني',
      details: {
        title: 'اختبار الحدث',
        status: 'معتمد',
        date: '2026-12-23T10:00:00.000Z',
      },
    });
    assert.equal(parsed.success, true, `Expected ${eventType} to pass schema validation`);
  }

  assert.equal(
    transactionalEmailBodySchema.safeParse({
      to: 'not-an-email',
      eventType: 'idea_status',
      memberName: 'عضو',
      details: {},
    }).success,
    false
  );

  assert.equal(
    transactionalEmailBodySchema.safeParse({
      to: 'member@sagb.agency',
      eventType: 'unknown_event',
      memberName: 'عضو',
      details: {},
    }).success,
    false
  );

  assert.equal(
    transactionalEmailBodySchema.safeParse({
      to: 'member@sagb.agency',
      eventType: 'points_updated',
      memberName: 'عضو',
      details: {
        title: 'x'.repeat(250),
      },
    }).success,
    false
  );
});

test('transactionalBroadcastBodySchema validates all scopes and bounds recipients', () => {
  for (const scope of BROADCAST_SCOPES) {
    const parsed = transactionalBroadcastBodySchema.safeParse({
      eventType: 'announcement_created',
      scope,
      recipientUids: scope === 'specific_uids' ? ['uid_1', 'uid_2'] : [],
      details: {
        title: 'تعميم اختبار',
        notes: 'تفاصيل التعميم',
      },
    });
    assert.equal(parsed.success, true, `Expected broadcast scope ${scope} to pass validation`);
  }

  const tooMany = transactionalBroadcastBodySchema.safeParse({
    eventType: 'chat_mention',
    scope: 'specific_uids',
    recipientUids: Array.from({ length: 101 }, (_, i) => `u_${i}`),
    details: {},
  });
  assert.equal(tooMany.success, false);
});

test('all 16 Arabic RTL HTML templates include SAGB branding and escape XSS', () => {
  const xss = '<script>alert("xss")</script>';
  const samples: TransactionalEmailPayload[] = TRANSACTIONAL_EMAIL_EVENTS.map((eventType) => ({
    to: 'member@sagb.agency',
    eventType,
    memberName: 'سارة',
    details: {
      title: `عنوان اختبار ${xss}`,
      status: 'معتمد',
      score: eventType === 'idea_status' ? 23 : undefined,
      maxScore: eventType === 'idea_status' ? 25 : undefined,
      pointsDelta: eventType === 'points_updated' ? 50 : undefined,
      newBalance: eventType === 'points_updated' ? 350 : undefined,
      reason: `سبب ${xss}`,
      notes: `ملاحظة ${xss}`,
      severity: eventType === 'warning_issued' ? 'متوسط' : undefined,
      actionTaken: eventType === 'warning_issued' ? 'تنبيه أولي' : undefined,
      channelName: eventType === 'chat_mention' || eventType === 'chat_announcement' ? 'عام' : undefined,
      locationOrLink: eventType === 'event_created' ? 'https://discord.gg/sagb' : undefined,
      priority: eventType === 'task_assigned' ? 'عالية' : undefined,
      dateRange: '2026-12-25 إلى 2026-12-30',
      adminName: 'قصي',
      date: '2026-12-23T10:00:00.000Z',
    },
  }));

  for (const payload of samples) {
    const html = buildTransactionalEmailHtml(payload);
    const text = buildTransactionalEmailText(payload);
    const subject = buildTransactionalEmailSubject(payload);

    assert.ok(subject.includes('وكالة ساجب'), `Missing brand in subject for ${payload.eventType}`);
    assert.ok(html.includes('dir="rtl"'), `Missing RTL dir for ${payload.eventType}`);
    assert.ok(html.includes('lang="ar"'), `Missing ar lang for ${payload.eventType}`);
    assert.ok(html.includes('#5A0A0E'), `Missing SAGB maroon for ${payload.eventType}`);
    assert.ok(html.includes('#D4AF37'), `Missing SAGB gold for ${payload.eventType}`);
    assert.ok(html.includes('#FFFFFF'), `Missing white surface for ${payload.eventType}`);
    assert.ok(!html.includes('<script>'), `Unescaped script tag in ${payload.eventType}`);
    assert.ok(text.includes('سارة'), `Missing memberName in text for ${payload.eventType}`);
  }

  const ideaHtml = buildTransactionalEmailHtml(samples.find((s) => s.eventType === 'idea_status')!);
  assert.ok(ideaHtml.includes('&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;'));
  assert.ok(ideaHtml.includes('23') && ideaHtml.includes('25'));

  const ptsHtml = buildTransactionalEmailHtml(samples.find((s) => s.eventType === 'points_updated')!);
  assert.ok(ptsHtml.includes('+50') && ptsHtml.includes('350'));

  const negPtsHtml = buildTransactionalEmailHtml({
    to: 'member@sagb.agency',
    eventType: 'points_updated',
    memberName: 'سارة',
    details: {
      pointsDelta: -20,
      newBalance: 330,
      reason: 'خصم إداري',
    },
  });
  assert.ok(negPtsHtml.includes('-20') && negPtsHtml.includes('330'));
});

test('sendTransactionalEmailViaResend and broadcast skip gracefully when RESEND_API_KEY is unset', async () => {
  const prevKey = process.env.RESEND_API_KEY;
  delete process.env.RESEND_API_KEY;
  try {
    const res = await sendTransactionalEmailViaResend({
      to: 'member@sagb.agency',
      eventType: 'join_status',
      memberName: 'محمد',
      details: {
        status: 'تم قبول طلب الانضمام',
        notes: 'أهلاً بك',
        adminName: 'الإدارة',
      },
    });
    assert.equal(res.ok, true);
    assert.equal(res.skipped, true);
    assert.equal(res.skippedReason, 'RESEND_API_KEY_NOT_CONFIGURED');

    const bc = await sendTransactionalBroadcastViaResend(
      ['a@sagb.agency', 'b@sagb.agency', 'a@sagb.agency'],
      'announcement_created',
      {
        title: 'تعميم مهم',
        notes: 'اجتماع الفريق غداً',
        adminName: 'الإدارة',
      }
    );
    assert.equal(bc.ok, true);
    assert.equal(bc.skipped, true);
    assert.equal(bc.recipientCount, 2);
    assert.equal(bc.skippedReason, 'RESEND_API_KEY_NOT_CONFIGURED');
  } finally {
    if (prevKey !== undefined) {
      process.env.RESEND_API_KEY = prevKey;
    }
  }
});
