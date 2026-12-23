import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BROADCAST_SCOPES,
  TRANSACTIONAL_EMAIL_EVENTS,
  buildTransactionalEmailHtml,
  buildTransactionalEmailSubject,
  buildTransactionalEmailText,
  formatRoleLabelArabic,
  generalAnnouncementBodySchema,
  sanitizeSafeAppUrl,
  sendTransactionalBroadcastViaResend,
  sendTransactionalEmailViaResend,
  transactionalBroadcastBodySchema,
  transactionalEmailBodySchema,
  type TransactionalEmailPayload,
} from './transactionalEmailTemplates.ts';

test('transactionalEmailBodySchema validates all 17 event types and rejects invalid inputs', () => {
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

test('all 17 Arabic RTL HTML templates include SAGB branding and escape XSS', () => {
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

    if (payload.eventType === 'general_announcement') {
      assert.equal(subject, 'إعلان جديد في قناة العام — ساجب');
    } else {
      assert.ok(subject.includes('وكالة ساجب'), `Missing brand in subject for ${payload.eventType}`);
    }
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

test('generalAnnouncementBodySchema, role label, and safe app URL helpers work strictly', () => {
  assert.equal(
    generalAnnouncementBodySchema.safeParse({
      eventType: 'general_announcement',
      channelId: 'general',
      messageId: 'msg_123',
      messageText: 'اجتماع الفريق الساعة 8 مساءً بتوقيت مسقط.',
    }).success,
    true
  );

  assert.equal(
    generalAnnouncementBodySchema.safeParse({
      channelId: 'general',
      messageId: 'msg_124',
      messageText: 'رسالة بدون eventType تبقى متوافقة.',
    }).success,
    true
  );

  for (const eventType of [
    'official_announcement',
    'idea_submitted',
    'idea_approved',
    'idea_evaluated',
    'ideas_handed_off',
    'task_assigned',
    'task_completed',
    'report_published',
    'warning_issued',
    'join_reviewed',
    'leave_requested',
    'leave_reviewed',
    'event_scheduled',
    'permissions_updated',
    'points_awarded',
    'leaderboard_top1',
  ] as const) {
    assert.equal(
      generalAnnouncementBodySchema.safeParse({
        eventType,
        channelId: 'general',
        messageId: `${eventType}_101`,
        title: 'حدث اختباري',
        messageText: 'ملخص اختباري للحدث',
      }).success,
      true,
      `Expected ${eventType} to pass validation`
    );
  }

  assert.equal(
    generalAnnouncementBodySchema.safeParse({
      eventType: 'idea_status',
      channelId: 'general',
      messageText: 'غير صالح',
    }).success,
    false
  );

  assert.equal(
    generalAnnouncementBodySchema.safeParse({
      eventType: 'avatar_updated',
      channelId: 'general',
      messageText: 'غير صالح',
    }).success,
    false
  );

  assert.equal(
    generalAnnouncementBodySchema.safeParse({
      channelId: 'general',
      messageText: '   ',
    }).success,
    false
  );

  assert.equal(
    generalAnnouncementBodySchema.safeParse({
      channelId: 'general',
      messageText: 'أ'.repeat(2001),
    }).success,
    false
  );

  assert.equal(
    generalAnnouncementBodySchema.safeParse({
      channelId: 'management',
      messageText: 'اختبار',
    }).success,
    false
  );

  assert.equal(formatRoleLabelArabic('admin'), 'أدمن رئيسي');
  assert.equal(formatRoleLabelArabic('executive'), 'الإدارة التنفيذية');
  assert.equal(formatRoleLabelArabic('department_head'), 'مدير قسم');
  assert.equal(formatRoleLabelArabic('deputy_head'), 'نائب مدير قسم');
  assert.equal(formatRoleLabelArabic('member'), 'عضو معتمد');

  assert.equal(sanitizeSafeAppUrl('https://sagb-ten.vercel.app/'), 'https://sagb-ten.vercel.app');
  assert.equal(sanitizeSafeAppUrl('http://localhost:3000/chat'), 'http://localhost:3000/chat');
  assert.equal(sanitizeSafeAppUrl('javascript:alert(1)'), 'https://sagb-ten.vercel.app');
  assert.equal(sanitizeSafeAppUrl('http://evil.example/phish'), 'https://sagb-ten.vercel.app');

  const html = buildTransactionalEmailHtml({
    to: 'noreply@sagb.agency',
    eventType: 'general_announcement',
    memberName: 'فريق ساجب',
    details: {
      channelName: 'عام (General)',
      adminName: 'قصي النبراوي',
      senderRole: 'أدمن رئيسي',
      notes: 'تحديث مهم <script>alert(1)</script>',
      appUrl: 'https://sagb-ten.vercel.app',
      date: '2026-12-23T10:00:00.000Z',
    },
  });

  assert.ok(html.includes('إعلان جديد في قناة العام — ساجب'));
  assert.ok(html.includes('قصي النبراوي'));
  assert.ok(html.includes('أدمن رئيسي'));
  assert.ok(!html.includes('<script>alert(1)</script>'));
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(html.includes('href="https://sagb-ten.vercel.app"'));
});

test('sendTransactionalBroadcastViaResend handles partial BCC batch failure gracefully (50 per batch)', async () => {
  const prevKey = process.env.RESEND_API_KEY;
  const prevFetch = globalThis.fetch;
  const recipients = Array.from({ length: 55 }, (_, i) => `user${i}@sagb.agency`);
  const seenBatchSizes: number[] = [];
  let callCount = 0;

  process.env.RESEND_API_KEY = 're_test_mock_key';
  globalThis.fetch = (async (_url: string | URL | Request, init?: RequestInit) => {
    callCount += 1;
    const body = JSON.parse(String(init?.body || '{}')) as { bcc?: string[]; to?: string[] };
    seenBatchSizes.push(body.bcc?.length || 0);
    assert.equal(body.to?.length, 1, 'Envelope to must hide member addresses');
    if (callCount === 1) {
      return new Response('temporary outage', { status: 500 });
    }
    return new Response(JSON.stringify({ id: 'email_batch_2' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof fetch;

  try {
    const result = await sendTransactionalBroadcastViaResend(
      recipients,
      'general_announcement',
      {
        channelName: 'عام (General)',
        adminName: 'قصي',
        senderRole: 'أدمن رئيسي',
        notes: 'رسالة تجريبية للدفعات',
        appUrl: 'https://sagb-ten.vercel.app',
      }
    );

    assert.deepEqual(seenBatchSizes, [50, 5]);
    assert.equal(result.ok, true);
    assert.equal(result.skipped, false);
    assert.equal(result.recipientCount, 55);
    assert.equal(result.sent, 5);
    assert.equal(result.failed, 50);
  } finally {
    globalThis.fetch = prevFetch;
    if (prevKey !== undefined) {
      process.env.RESEND_API_KEY = prevKey;
    } else {
      delete process.env.RESEND_API_KEY;
    }
  }
});

test('Vercel serverless API handlers support OPTIONS CORS, 405 guard, and 401 auth checks', async () => {
  const { EventEmitter } = await import('node:events');
  const notifyMod = await import('../../api/announcements/notify.ts');
  const sendEmailMod = await import('../../api/send-email.ts');
  const healthMod = await import('../../api/health.ts');

  async function invokeHandler(
    handler: (req: never, res: never) => unknown,
    opts: { method: string; headers?: Record<string, string>; body?: Record<string, unknown> }
  ) {
    const req = Object.assign(new EventEmitter(), {
      method: opts.method,
      headers: opts.headers || {},
      body: opts.body,
      socket: { remoteAddress: '127.0.0.1' },
    });
    const headers = new Map<string, string>();
    let body = '';
    const res = {
      statusCode: 200,
      setHeader(k: string, v: string) {
        headers.set(k.toLowerCase(), String(v));
      },
      end(chunk?: string | Buffer) {
        if (chunk) body += chunk.toString();
      },
    };
    await handler(req as never, res as never);
    return { statusCode: res.statusCode, headers, body };
  }

  // OPTIONS preflight on /api/announcements/notify for production origin
  const preflight = await invokeHandler(notifyMod.default, {
    method: 'OPTIONS',
    headers: { origin: 'https://sagb-ten.vercel.app' },
  });
  assert.equal(preflight.statusCode, 204);
  assert.equal(preflight.headers.get('access-control-allow-origin'), 'https://sagb-ten.vercel.app');
  assert.ok((preflight.headers.get('access-control-allow-methods') || '').includes('POST'));

  // Disallowed origin must not be reflected
  const evilPreflight = await invokeHandler(notifyMod.default, {
    method: 'OPTIONS',
    headers: { origin: 'https://evil.example' },
  });
  assert.equal(evilPreflight.statusCode, 204);
  assert.equal(evilPreflight.headers.get('access-control-allow-origin'), undefined);

  // GET rejected with 405
  const getNotify = await invokeHandler(notifyMod.default, { method: 'GET' });
  assert.equal(getNotify.statusCode, 405);

  // Unauthenticated POST returns 401 JSON (never 404)
  const unauthNotify = await invokeHandler(notifyMod.default, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: { eventType: 'general_announcement', channelId: 'general', messageText: 'اختبار' },
  });
  assert.equal(unauthNotify.statusCode, 401);
  assert.equal(JSON.parse(unauthNotify.body).ok, false);

  // /api/send-email routes eventType: general_announcement to bulk handler (401 without token)
  const sendEmailGen = await invokeHandler(sendEmailMod.default, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: { eventType: 'general_announcement', messageText: 'اختبار عبر send-email' },
  });
  assert.equal(sendEmailGen.statusCode, 401);
  assert.equal(JSON.parse(sendEmailGen.body).ok, false);

  // /api/health returns 200 ok
  const health = await invokeHandler(healthMod.default, { method: 'GET' });
  assert.equal(health.statusCode, 200);
  assert.equal(JSON.parse(health.body).status, 'ok');
});


