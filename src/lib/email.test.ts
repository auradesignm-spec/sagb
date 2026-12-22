import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildMeetingEmailHtml,
  buildMeetingEmailSubject,
  chunkRecipients,
  escapeHtml,
  isValidDiscordMeetingUrl,
  isValidDiscordWebhookUrl,
  sendMeetingInvitesViaResend,
} from './email.ts';

test('escapeHtml neutralizes HTML injection characters', () => {
  assert.equal(
    escapeHtml('<script>alert("x")</script>&\''),
    '&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;&amp;&#39;'
  );
});

test('Discord URL validators enforce strict HTTPS Discord host allowlists', () => {
  assert.equal(isValidDiscordMeetingUrl('https://discord.gg/sagb123'), true);
  assert.equal(isValidDiscordMeetingUrl('https://discord.com/channels/123/456'), true);
  assert.equal(isValidDiscordMeetingUrl('http://discord.gg/sagb123'), false);
  assert.equal(isValidDiscordMeetingUrl('javascript:alert(1)'), false);
  assert.equal(isValidDiscordMeetingUrl('https://evil.example.com/invite'), false);

  assert.equal(
    isValidDiscordWebhookUrl('https://discord.com/api/webhooks/123456789/AbC_def-123'),
    true
  );
  assert.equal(isValidDiscordWebhookUrl('https://127.0.0.1/api/webhooks/1/a'), false);
});

test('chunkRecipients deduplicates, validates, and chunks emails into batches of 50', () => {
  const emails = [
    ...Array.from({ length: 65 }, (_, i) => `Member${i}@sagb.test`),
    'member0@sagb.test',
    'not-an-email',
  ];
  const chunks = chunkRecipients(emails);
  assert.equal(chunks.length, 2);
  assert.equal(chunks[0].length, 50);
  assert.equal(chunks[1].length, 15);
  assert.equal(chunks[0][0], 'member0@sagb.test');
});

test('buildMeetingEmailHtml emits branded RTL Arabic HTML with escaped fields', () => {
  const html = buildMeetingEmailHtml({
    title: 'اجتماع <الحملة> الأسبوعي',
    scheduledAt: '2026-12-22T15:30:00.000Z',
    durationMinutes: 45,
    targetScope: 'ideas',
    organizerName: 'قصي',
    discordUrl: 'https://discord.gg/sagbteam',
    notes: 'يرجى مراجعة العرض\nقبل الدخول',
  });
  assert.equal(
    buildMeetingEmailSubject('اجتماع الحملة'),
    'دعوة اجتماع | اجتماع الحملة — وكالة ساجب'
  );
  assert.match(html, /dir="rtl"/);
  assert.match(html, /#5A0A0E/);
  assert.match(html, /#FFFFFF/);
  assert.match(html, /#0A0A0A/);
  assert.match(html, /الانضمام إلى الاجتماع عبر Discord/);
  assert.match(html, /وكالة ساجب \(SAGB\) — إشعار تلقائي للأعضاء المعتمدين/);
  assert.match(html, /&lt;الحملة&gt;/);
  assert.doesNotMatch(html, /<الحملة>/);
  assert.match(html, /<br \/>/);
});

test('sendMeetingInvitesViaResend gracefully skips when RESEND_API_KEY is unset', async () => {
  const prev = process.env.RESEND_API_KEY;
  delete process.env.RESEND_API_KEY;
  try {
    const stats = await sendMeetingInvitesViaResend(['a@sagb.test', 'b@sagb.test'], {
      title: 'اجتماع التخطيط',
      scheduledAt: '2026-12-22T15:30:00.000Z',
      durationMinutes: 60,
      targetScope: 'all',
      organizerName: 'الإدارة',
      discordUrl: 'https://discord.gg/sagbteam',
    });
    assert.equal(stats.skipped, true);
    assert.equal(stats.sent, 0);
    assert.equal(stats.failed, 0);
    assert.equal(stats.recipientCount, 2);
  } finally {
    if (prev !== undefined) process.env.RESEND_API_KEY = prev;
  }
});
