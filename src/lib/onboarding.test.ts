import assert from 'node:assert/strict';
import test from 'node:test';
import {
  countNameParts,
  departmentLabelArabic,
  formatFullPhone,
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
