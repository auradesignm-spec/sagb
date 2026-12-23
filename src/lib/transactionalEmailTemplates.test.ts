import assert from 'node:assert/strict';
import test from 'node:test';
import {
  TRANSACTIONAL_EMAIL_EVENTS,
  buildTransactionalEmailHtml,
  buildTransactionalEmailSubject,
  buildTransactionalEmailText,
  sendTransactionalEmailViaResend,
  transactionalEmailBodySchema,
  type TransactionalEmailPayload,
} from './transactionalEmailTemplates.ts';

test('transactionalEmailBodySchema validates all 6 event types and rejects invalid inputs', () => {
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

test('all 6 Arabic RTL HTML templates include SAGB branding and escape XSS', () => {
  const xss = '<script>alert("xss")</script>';
  const samples: TransactionalEmailPayload[] = [
    {
      to: 'member@sagb.agency',
      eventType: 'idea_status',
      memberName: 'سارة',
      details: {
        title: `حملة رمضانية ${xss}`,
        status: 'معتمدة',
        score: 23,
        maxScore: 25,
        notes: `فكرة رائعة ${xss}`,
        adminName: 'قصي',
        date: '2026-12-23T10:00:00.000Z',
      },
    },
    {
      to: 'member@sagb.agency',
      eventType: 'plan_status',
      memberName: 'سارة',
      details: {
        title: 'خطة الربع الأول',
        status: 'مكتملة',
        notes: 'تم التسليم في الموعد',
        date: '2026-12-23T10:00:00.000Z',
      },
    },
    {
      to: 'member@sagb.agency',
      eventType: 'leave_status',
      memberName: 'سارة',
      details: {
        title: 'إجازة سنوية',
        dateRange: '2026-12-25 إلى 2026-12-30 (6 أيام)',
        status: 'تمت الموافقة',
        notes: 'إجازة سعيدة',
        adminName: 'قصي',
        date: '2026-12-23T10:00:00.000Z',
      },
    },
    {
      to: 'member@sagb.agency',
      eventType: 'points_updated',
      memberName: 'سارة',
      details: {
        pointsDelta: 50,
        newBalance: 350,
        reason: 'إنجاز متميز',
        adminName: 'قصي',
        date: '2026-12-23T10:00:00.000Z',
      },
    },
    {
      to: 'member@sagb.agency',
      eventType: 'warning_issued',
      memberName: 'سارة',
      details: {
        title: 'تأخر متكرر',
        severity: 'متوسط',
        reason: 'تأخر في تسليم المهام',
        actionTaken: 'تنبيه أولي',
        adminName: 'قصي',
        date: '2026-12-23T10:00:00.000Z',
      },
    },
    {
      to: 'member@sagb.agency',
      eventType: 'join_status',
      memberName: 'سارة',
      details: {
        status: 'تم قبول طلب الانضمام',
        notes: 'مرحباً بك في ساجب',
        adminName: 'قصي',
        date: '2026-12-23T10:00:00.000Z',
      },
    },
  ];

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

  const ideaHtml = buildTransactionalEmailHtml(samples[0]);
  assert.ok(ideaHtml.includes('&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;'));
  assert.ok(ideaHtml.includes('23') && ideaHtml.includes('25'));

  const ptsHtml = buildTransactionalEmailHtml(samples[3]);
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

test('sendTransactionalEmailViaResend skips gracefully when RESEND_API_KEY is unset', async () => {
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
  } finally {
    if (prevKey !== undefined) {
      process.env.RESEND_API_KEY = prevKey;
    }
  }
});
