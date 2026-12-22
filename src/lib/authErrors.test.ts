import assert from 'node:assert/strict';
import test from 'node:test';
import { extractFirebaseAuthCode, formatAuthError } from './authErrors.ts';

test('extractFirebaseAuthCode reads structured .code property', () => {
  assert.equal(extractFirebaseAuthCode({ code: 'auth/popup-blocked', message: 'blocked' }), 'auth/popup-blocked');
  assert.equal(extractFirebaseAuthCode({ code: 'AUTH/INTERNAL-ERROR' }), 'auth/internal-error');
});

test('extractFirebaseAuthCode falls back to error message parsing', () => {
  assert.equal(
    extractFirebaseAuthCode(new Error('Firebase: Error (auth/unauthorized-domain).')),
    'auth/unauthorized-domain'
  );
  assert.equal(extractFirebaseAuthCode(new Error('Unknown error')), null);
});

test('formatAuthError reports unauthorized domain with hostname', () => {
  const res = formatAuthError({ code: 'auth/unauthorized-domain' }, 'google', 'example.local');
  assert.equal(res.code, 'auth/unauthorized-domain');
  assert.equal(res.showCode, true);
  assert.match(res.message, /example\.local/);
});

test('formatAuthError suggests standalone tab for popup and iframe storage errors', () => {
  for (const code of ['auth/popup-blocked', 'auth/web-storage-unsupported', 'auth/internal-error']) {
    const res = formatAuthError({ code }, 'google');
    assert.equal(res.suggestNewTab, true);
    assert.equal(res.showCode, true);
  }
});

test('formatAuthError handles popup-closed without showing technical code', () => {
  const res = formatAuthError({ code: 'auth/popup-closed-by-user' }, 'google');
  assert.equal(res.suggestNewTab, false);
  assert.equal(res.showCode, false);
});

test('formatAuthError differentiates operation-not-allowed by context', () => {
  const googleRes = formatAuthError({ code: 'auth/operation-not-allowed' }, 'google');
  const emailRes = formatAuthError({ code: 'auth/operation-not-allowed' }, 'email');
  assert.match(googleRes.message, /Google/);
  assert.match(emailRes.message, /البريد الإلكتروني/);
});

test('formatAuthError maps common email auth errors accurately', () => {
  assert.equal(formatAuthError({ code: 'auth/user-not-found' }, 'email').showCode, false);
  assert.match(formatAuthError({ code: 'auth/invalid-email' }, 'email').message, /صيغة/);
  assert.match(formatAuthError({ code: 'auth/weak-password' }, 'email').message, /6/);
  assert.match(formatAuthError({ code: 'auth/too-many-requests' }, 'email').message, /المحاولات/);
  assert.equal(
    formatAuthError({ code: 'auth/email-already-in-use' }, 'email').message,
    'هذا البريد مسجّل مسبقاً. انتقل إلى تسجيل الدخول أو استخدم «نسيت كلمة المرور؟».'
  );
  assert.equal(
    formatAuthError({ code: 'auth/invalid-credential' }, 'email').message,
    'البريد الإلكتروني أو كلمة المرور غير صحيحة (أو قد يكون الحساب مسجّلاً عبر Google سابقاً). جرّب «نسيت كلمة المرور؟».'
  );
  assert.match(formatAuthError({ code: 'auth/missing-email' }, 'reset').message, /بريدك/);
  assert.match(formatAuthError(new Error('unknown'), 'reset').message, /إعادة تعيين/);
});
