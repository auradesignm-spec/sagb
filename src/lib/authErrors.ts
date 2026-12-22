export interface AuthErrorDisplay {
  message: string;
  code: string | null;
  suggestNewTab: boolean;
  showCode: boolean;
}

const AUTH_CODE_PATTERN = /\b(auth\/[a-z0-9-]+)\b/i;

export function extractFirebaseAuthCode(err: unknown): string | null {
  if (typeof err === 'object' && err !== null && 'code' in err) {
    const rawCode = (err as { code?: unknown }).code;
    if (typeof rawCode === 'string') {
      const normalized = rawCode.trim().toLowerCase();
      if (normalized.startsWith('auth/')) {
        return normalized;
      }
    }
  }
  const msg = err instanceof Error ? err.message : typeof err === 'string' ? err : '';
  const match = msg.match(AUTH_CODE_PATTERN);
  return match ? match[1].toLowerCase() : null;
}

export function formatAuthError(
  err: unknown,
  context: 'google' | 'email' | 'reset',
  currentHostname?: string
): AuthErrorDisplay {
  const code = extractFirebaseAuthCode(err);

  const isDev =
    typeof import.meta !== 'undefined' &&
    typeof (import.meta as { env?: { DEV?: boolean } }).env === 'object' &&
    Boolean((import.meta as { env?: { DEV?: boolean } }).env?.DEV);
  if (isDev && code) {
    console.warn(`[SAGB Auth] (${context}) raw error code:`, code);
  }

  switch (code) {
    case 'auth/popup-closed-by-user':
      return {
        message: 'تم إغلاق نافذة تسجيل الدخول قبل إتمام العملية.',
        code,
        suggestNewTab: false,
        showCode: false,
      };
    case 'auth/cancelled-popup-request':
      return {
        message: 'تم إلغاء المحاولة بسبب فتح نافذة تسجيل دخول أخرى. انتظر لحظة وحاول مجدداً.',
        code,
        suggestNewTab: false,
        showCode: false,
      };
    case 'auth/popup-blocked':
      return {
        message:
          'منع المتصفح فتح نافذة Google المنبثقة. اسمح بالنوافذ المنبثقة لهذا الموقع أو افتح البوابة في تبويب مستقل.',
        code,
        suggestNewTab: true,
        showCode: true,
      };
    case 'auth/unauthorized-domain': {
      const host = currentHostname?.trim();
      return {
        message: host
          ? `النطاق الحالي (${host}) غير مضاف ضمن النطاقات المصرّح بها في Firebase Auth.`
          : 'النطاق الحالي غير مضاف ضمن النطاقات المصرّح بها في Firebase Auth.',
        code,
        suggestNewTab: false,
        showCode: true,
      };
    }
    case 'auth/operation-not-allowed':
      return {
        message:
          context === 'google'
            ? 'تسجيل الدخول عبر Google غير مفعّل حالياً في إعدادات Firebase.'
            : 'تسجيل الدخول بالبريد الإلكتروني غير مفعّل بعد في إعدادات Firebase. استخدم زر Google للمتابعة.',
        code,
        suggestNewTab: false,
        showCode: true,
      };
    case 'auth/network-request-failed':
      return {
        message:
          'تعذّر الاتصال بخدمة المصادقة. تحقق من اتصال الإنترنت أو عطّل مانع الإعلانات/الإضافات ثم حاول مجدداً.',
        code,
        suggestNewTab: context === 'google',
        showCode: true,
      };
    case 'auth/web-storage-unsupported':
      return {
        message:
          'المتصفح يمنع تخزين بيانات الجلسة داخل هذا الإطار أو في وضع التصفح الخفي. افتح البوابة في تبويب مستقل وحاول مجدداً.',
        code,
        suggestNewTab: true,
        showCode: true,
      };
    case 'auth/internal-error':
      return {
        message:
          'حدث خطأ داخلي من خدمة المصادقة أو بسبب قيود الإطار المضمّن على النوافذ المنبثقة. افتح البوابة في تبويب مستقل ثم أعد المحاولة.',
        code,
        suggestNewTab: context === 'google',
        showCode: true,
      };
    case 'auth/account-exists-with-different-credential':
      return {
        message: 'يوجد حساب مسجّل مسبقاً بهذا البريد الإلكتروني بطريقة دخول مختلفة.',
        code,
        suggestNewTab: false,
        showCode: false,
      };
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return {
        message:
          'البريد الإلكتروني أو كلمة المرور غير صحيحة (أو قد يكون الحساب مسجّلاً عبر Google سابقاً). جرّب «نسيت كلمة المرور؟».',
        code,
        suggestNewTab: false,
        showCode: false,
      };
    case 'auth/missing-email':
      return {
        message: 'أدخل بريدك الإلكتروني أولاً ثم أعد المحاولة.',
        code,
        suggestNewTab: false,
        showCode: false,
      };
    case 'auth/invalid-email':
      return {
        message: 'صيغة البريد الإلكتروني غير صحيحة.',
        code,
        suggestNewTab: false,
        showCode: false,
      };
    case 'auth/email-already-in-use':
      return {
        message:
          'هذا البريد مسجّل مسبقاً. انتقل إلى تسجيل الدخول أو استخدم «نسيت كلمة المرور؟».',
        code,
        suggestNewTab: false,
        showCode: false,
      };
    case 'auth/weak-password':
      return {
        message: 'كلمة المرور ضعيفة، يجب أن تتكون من 6 أحرف على الأقل.',
        code,
        suggestNewTab: false,
        showCode: false,
      };
    case 'auth/user-disabled':
      return {
        message: 'تم تعطيل هذا الحساب. يرجى التواصل مع الإدارة.',
        code,
        suggestNewTab: false,
        showCode: false,
      };
    case 'auth/too-many-requests':
      return {
        message: 'تم تجاوز عدد المحاولات المسموح بها مؤقتاً. انتظر قليلاً ثم أعد المحاولة.',
        code,
        suggestNewTab: false,
        showCode: false,
      };
    default:
      return {
        message:
          context === 'google'
            ? 'تعذّر تسجيل الدخول عبر Google حالياً. جرّب فتح البوابة في تبويب مستقل أو تحقق من السماح بالنوافذ المنبثقة.'
            : context === 'reset'
            ? 'تعذّر إرسال رابط إعادة تعيين كلمة المرور حالياً. تحقق من البريد الإلكتروني وحاول مجدداً.'
            : 'تعذّر إتمام الطلب. تحقق من البيانات وحاول مجدداً.',
        code,
        suggestNewTab: context === 'google',
        showCode: Boolean(code),
      };
  }
}
