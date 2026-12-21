import assert from 'node:assert/strict';
import test from 'node:test';
import {
  approveJoinRequestSchema,
  awardPointsSchema,
  chatChannelSettingsSchema,
  chatMessageSchema,
  chatMuteSchema,
  ideaSubmissionSchema,
  sanitizePlainText,
} from './validation';

test('ideaSubmissionSchema validates required fields and rejects short content', () => {
  const valid = ideaSubmissionSchema.safeParse({
    title: 'حملة اليوم الوطني الرقمية',
    category: 'حملة إعلانية',
    description: 'تصميم سلسلة محتوى تفاعلية عبر منصات التواصل الاجتماعي مع مؤثرين محليين.',
    goal: 'زيادة الوعي بالعلامة التجارية',
  });
  assert.equal(valid.success, true);

  const invalid = ideaSubmissionSchema.safeParse({
    title: 'أ',
    category: '',
    description: 'قصير',
    goal: '',
  });
  assert.equal(invalid.success, false);
});

test('awardPointsSchema rejects zero delta and missing reason', () => {
  assert.equal(
    awardPointsSchema.safeParse({
      targetUserId: 'u1',
      delta: 0,
      category: 'فكرة معتمدة',
      reason: 'سبب واضح',
    }).success,
    false
  );

  assert.equal(
    awardPointsSchema.safeParse({
      targetUserId: 'u1',
      delta: 150,
      category: 'فكرة معتمدة',
      reason: 'اعتماد فكرة حملة الربع الثالث',
    }).success,
    true
  );
});

test('approveJoinRequestSchema enforces non-negative initialPoints and valid role', () => {
  assert.equal(
    approveJoinRequestSchema.safeParse({
      uid: 'user_123',
      title: 'مصمم إبداعي',
      role: 'member',
      departmentIds: ['ideas'],
      headDepartmentIds: [],
      initialPoints: 100,
      adminNote: 'أهلاً بك في ساجب',
    }).success,
    true
  );

  assert.equal(
    approveJoinRequestSchema.safeParse({
      uid: 'user_123',
      title: 'مصمم',
      role: 'member',
      departmentIds: ['ideas'],
      headDepartmentIds: [],
      initialPoints: -50,
      adminNote: '',
    }).success,
    false
  );
});

test('sanitizePlainText removes angle brackets', () => {
  assert.equal(sanitizePlainText('  <script>مرحباً</script>  '), 'scriptمرحباً/script');
});

test('chatMessageSchema validates text, media URLs, and voice durations', () => {
  assert.equal(chatMessageSchema.safeParse({ type: 'text', text: 'مرحباً بالفريق' }).success, true);
  assert.equal(chatMessageSchema.safeParse({ type: 'text', text: '   ' }).success, false);
  assert.equal(
    chatMessageSchema.safeParse({
      type: 'media',
      text: 'التصميم الجديد',
      mediaUrl: 'https://cdn.example.com/poster.png',
    }).success,
    true
  );
  assert.equal(
    chatMessageSchema.safeParse({
      type: 'media',
      text: '',
      mediaUrl: 'javascript:alert(1)',
    }).success,
    false
  );
  assert.equal(
    chatMessageSchema.safeParse({
      type: 'voice',
      text: 'ملاحظة سريعة',
      voiceDurationSec: 45,
    }).success,
    true
  );
  assert.equal(
    chatMessageSchema.safeParse({
      type: 'voice',
      text: '',
      voiceDurationSec: 450,
    }).success,
    false
  );
});

test('chatChannelSettingsSchema and chatMuteSchema validate WhatsApp-style controls', () => {
  assert.equal(
    chatChannelSettingsSchema.safeParse({
      sendPermission: 'admins_only',
      allowMedia: false,
      allowLinks: false,
      allowVoiceNotes: true,
      allowStickers: true,
      stickerUploadPermission: 'admins_and_heads',
      locked: true,
    }).success,
    true
  );
  assert.equal(
    chatMessageSchema.safeParse({
      type: 'sticker',
      text: '',
      stickerUrl: '/stickers/sagb-logo.svg',
      stickerLabel: 'ساجب',
      stickerPackId: 'sagb-brand',
    }).success,
    true
  );
  assert.equal(
    chatMessageSchema.safeParse({
      type: 'sticker',
      text: '',
      stickerUrl: 'javascript:alert(1)',
    }).success,
    false
  );
  assert.equal(
    chatMuteSchema.safeParse({
      uid: 'u1',
      duration: '1h',
      reason: 'تكرار الرسائل',
    }).success,
    true
  );
  assert.equal(
    chatMuteSchema.safeParse({
      uid: '',
      duration: 'permanent',
      reason: '',
    }).success,
    false
  );
});
