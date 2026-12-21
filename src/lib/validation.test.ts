import assert from 'node:assert/strict';
import test from 'node:test';
import { getIdeaCategoryMeta, IDEA_CATEGORIES } from '../config/ideaFormFields';
import {
  approveJoinRequestSchema,
  awardPointsSchema,
  chatChannelSettingsSchema,
  chatMessageSchema,
  chatMuteSchema,
  ideaRatingSchema,
  ideaSubmissionSchema,
  registerSchema,
  sanitizePlainText,
  suggestIdeaSchema,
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

test('registerSchema requires primary phone and validates optional emergency phone', () => {
  assert.equal(
    registerSchema.safeParse({
      displayName: 'قصي نادر النبراوي',
      title: 'مدير قسم الأفكار',
      email: 'user@sagb.agency',
      password: 'password123',
      phoneCountryCode: '+966',
      phoneLocal: '50 123 4567',
      emergencyPhoneCountryCode: '',
      emergencyPhoneLocal: '',
    }).success,
    true
  );

  assert.equal(
    registerSchema.safeParse({
      displayName: 'قصي نادر النبراوي',
      title: 'مدير قسم الأفكار',
      email: 'user@sagb.agency',
      password: 'password123',
      phoneCountryCode: '+966',
      phoneLocal: '501234567',
      emergencyPhoneCountryCode: '+962',
      emergencyPhoneLocal: '791234567',
    }).success,
    true
  );

  assert.equal(
    registerSchema.safeParse({
      displayName: 'قصي نادر النبراوي',
      title: 'مدير قسم الأفكار',
      email: 'user@sagb.agency',
      password: 'password123',
      phoneCountryCode: '+966',
      phoneLocal: '',
    }).success,
    false
  );

  assert.equal(
    registerSchema.safeParse({
      displayName: 'قصي نادر النبراوي',
      title: 'مدير قسم الأفكار',
      email: 'user@sagb.agency',
      password: 'password123',
      phoneCountryCode: '+966',
      phoneLocal: '501234567',
      emergencyPhoneCountryCode: '+966',
      emergencyPhoneLocal: '12',
    }).success,
    false
  );
});

test('suggestIdeaSchema enforces title, description, and exact 4 category options', () => {
  for (const cat of ['marketing', 'entertainment', 'advertising', 'educational'] as const) {
    assert.equal(
      suggestIdeaSchema.safeParse({
        title: 'حملة إطلاق جديدة',
        description: 'شرح واضح ومفصل للفكرة الإبداعية وخطة تنفيذها على المنصات.',
        category: cat,
      }).success,
      true
    );
  }

  assert.equal(
    suggestIdeaSchema.safeParse({
      title: 'حملة إطلاق جديدة',
      description: 'شرح واضح ومفصل للفكرة الإبداعية وخطة تنفيذها على المنصات.',
      category: 'other_category',
    }).success,
    false
  );

  assert.equal(
    suggestIdeaSchema.safeParse({
      title: 'أ',
      description: 'قصير',
      category: 'marketing',
    }).success,
    false
  );
});

test('ideaRatingSchema enforces integer scores from 1 to 10', () => {
  assert.equal(ideaRatingSchema.safeParse({ ideaId: 'idea_1', score: 1 }).success, true);
  assert.equal(ideaRatingSchema.safeParse({ ideaId: 'idea_1', score: 10 }).success, true);
  assert.equal(ideaRatingSchema.safeParse({ ideaId: 'idea_1', score: 0 }).success, false);
  assert.equal(ideaRatingSchema.safeParse({ ideaId: 'idea_1', score: 11 }).success, false);
  assert.equal(ideaRatingSchema.safeParse({ ideaId: 'idea_1', score: 7.5 }).success, false);
  assert.equal(ideaRatingSchema.safeParse({ ideaId: '', score: 5 }).success, false);
});

test('getIdeaCategoryMeta maps exact 4 IDs and preserves legacy labels gracefully', () => {
  assert.equal(IDEA_CATEGORIES.length, 4);
  assert.equal(getIdeaCategoryMeta('marketing').label, 'الأفكار التسويقية');
  assert.equal(getIdeaCategoryMeta('entertainment').label, 'الأفكار الترفيهية');
  assert.equal(getIdeaCategoryMeta('advertising').label, 'الأفكار الإعلانية');
  assert.equal(getIdeaCategoryMeta('educational').label, 'الأفكار التعليمية');
  assert.equal(getIdeaCategoryMeta('الأفكار التعليمية').id, 'educational');
  assert.equal(getIdeaCategoryMeta('فئة قديمة').label, 'فئة قديمة');
});
