import assert from 'node:assert/strict';
import test from 'node:test';
import {
  adminEditMemberSchema,
  countNameParts,
  departmentLabelArabic,
  formatFullPhone,
  isSafePhotoUrl,
  onboardingSubmissionSchema,
  profileEditSchema,
  splitStoredPhone,
  tripleNameSchema,
} from './onboarding.ts';

test('tripleNameSchema enforces at least 3 parts and blocks unsafe HTML/scripts', () => {
  assert.equal(tripleNameSchema.safeParse('أحمد محمد').success, false);
  assert.equal(tripleNameSchema.safeParse('أحمد <script> علي').success, false);
  assert.equal(tripleNameSchema.safeParse('أحمد محمد العتيبي').success, true);
  assert.equal(countNameParts('  سارة   خالد   المنصور '), 3);
});

test('onboardingSubmissionSchema validates complete onboarding payload strictly', () => {
  const valid = onboardingSubmissionSchema.safeParse({
    fullName: 'قصي نبيل نبراوي',
    email: 'member@sagb.agency',
    phoneCountryCode: '+966',
    phoneLocal: '0501234567',
    requestedDepartmentId: 'ideas',
    secondaryDepartmentId: 'planning',
  });
  assert.equal(valid.success, true);

  const missingCountry = onboardingSubmissionSchema.safeParse({
    fullName: 'قصي نبيل نبراوي',
    email: 'member@sagb.agency',
    phoneCountryCode: '',
    phoneLocal: '501234567',
    requestedDepartmentId: 'ideas',
  });
  assert.equal(missingCountry.success, false);

  const duplicateDept = onboardingSubmissionSchema.safeParse({
    fullName: 'قصي نبيل نبراوي',
    email: 'member@sagb.agency',
    phoneCountryCode: '+966',
    phoneLocal: '501234567',
    requestedDepartmentId: 'ideas',
    secondaryDepartmentId: 'ideas',
  });
  assert.equal(duplicateDept.success, false);
});

test('formatFullPhone and splitStoredPhone round-trip cleanly', () => {
  assert.equal(formatFullPhone('+966', '050 123 4567'), '+966501234567');
  assert.deepEqual(splitStoredPhone('+962791234567'), {
    dialCode: '+962',
    localNumber: '791234567',
  });
});

test('profileEditSchema rejects invalid phone numbers and accepts valid edits', () => {
  assert.equal(
    profileEditSchema.safeParse({
      fullName: 'خالد سعيد الحربي',
      phoneCountryCode: '+971',
      phoneLocal: '501234567',
    }).success,
    true
  );
  assert.equal(
    profileEditSchema.safeParse({
      fullName: 'خالد سعيد الحربي',
      phoneCountryCode: '+971',
      phoneLocal: '12',
    }).success,
    false
  );
});

test('departmentLabelArabic maps active agency departments', () => {
  assert.equal(departmentLabelArabic('management'), 'قسم الإدارة');
  assert.equal(departmentLabelArabic('planning'), 'قسم التخطيط');
  assert.equal(departmentLabelArabic('ideas'), 'قسم الأفكار');
});

test('adminEditMemberSchema validates job titles, contact info, role, and rejects unsafe photo URLs', () => {
  assert.equal(
    adminEditMemberSchema.safeParse({
      uid: 'user_abc123',
      displayName: 'قصي نادر النبراوي',
      title: 'المدير العام',
      email: 'qusainab2016@gmail.com',
      phoneCountryCode: '+966',
      phoneLocal: '501234567',
      emergencyPhoneCountryCode: '+962',
      emergencyPhoneLocal: '791234567',
      photoURL: 'https://example.com/avatar.jpg',
      role: 'admin',
      approvalStatus: 'approved',
    }).success,
    true
  );

  assert.equal(
    adminEditMemberSchema.safeParse({
      uid: 'user_abc123',
      displayName: 'قصي نادر النبراوي',
      title: 'أ',
      email: 'qusainab2016@gmail.com',
      role: 'member',
      approvalStatus: 'approved',
    }).success,
    false
  );

  assert.equal(
    adminEditMemberSchema.safeParse({
      uid: 'user_abc123',
      displayName: 'قصي نادر النبراوي',
      title: 'مدير قسم الأفكار',
      email: 'qusainab2016@gmail.com',
      photoURL: 'javascript:alert(1)',
      role: 'head',
      approvalStatus: 'approved',
    }).success,
    false
  );

  assert.equal(isSafePhotoUrl(''), true);
  assert.equal(isSafePhotoUrl('/assets/aistudio/avatar.png'), true);
  assert.equal(isSafePhotoUrl('//evil.com/x.png'), false);
  assert.equal(isSafePhotoUrl('data:image/svg+xml,<svg/>'), false);
  assert.equal(isSafePhotoUrl('javascript:alert(1)'), false);
});

test('profileEditSchema supports optional job title, emergency phone, and safe photoURL', () => {
  assert.equal(
    profileEditSchema.safeParse({
      fullName: 'قصي نادر النبراوي',
      title: 'المؤسس والمدير العام',
      phoneCountryCode: '+966',
      phoneLocal: '501234567',
      emergencyPhoneCountryCode: '+966',
      emergencyPhoneLocal: '551234567',
      photoURL: 'https://example.com/me.png',
    }).success,
    true
  );

  assert.equal(
    profileEditSchema.safeParse({
      fullName: 'قصي نادر النبراوي',
      title: '<script>alert(1)</script>',
      phoneCountryCode: '+966',
      phoneLocal: '501234567',
    }).success,
    false
  );
});
