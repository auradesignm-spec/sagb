import { z } from 'zod';
import type { DepartmentSlug } from '../types/sagb';
import {
  AVATAR_FIRESTORE_MAX_CHARS,
  isValidFirestoreAvatarDataUrl,
  MAX_PHOTO_URL_LENGTH,
} from './avatarAccessories';

export interface CountryDialOption {
  code: string;
  dialCode: string;
  labelAr: string;
  labelEn: string;
}

export const COUNTRY_DIAL_OPTIONS: CountryDialOption[] = [
  { code: 'SA', dialCode: '+966', labelAr: 'السعودية (+966)', labelEn: 'Saudi Arabia (+966)' },
  { code: 'AE', dialCode: '+971', labelAr: 'الإمارات (+971)', labelEn: 'UAE (+971)' },
  { code: 'JO', dialCode: '+962', labelAr: 'الأردن (+962)', labelEn: 'Jordan (+962)' },
  { code: 'EG', dialCode: '+20', labelAr: 'مصر (+20)', labelEn: 'Egypt (+20)' },
  { code: 'KW', dialCode: '+965', labelAr: 'الكويت (+965)', labelEn: 'Kuwait (+965)' },
  { code: 'QA', dialCode: '+974', labelAr: 'قطر (+974)', labelEn: 'Qatar (+974)' },
  { code: 'BH', dialCode: '+973', labelAr: 'البحرين (+973)', labelEn: 'Bahrain (+973)' },
  { code: 'OM', dialCode: '+968', labelAr: 'عُمان (+968)', labelEn: 'Oman (+968)' },
  { code: 'IQ', dialCode: '+964', labelAr: 'العراق (+964)', labelEn: 'Iraq (+964)' },
  { code: 'PS', dialCode: '+970', labelAr: 'فلسطين (+970)', labelEn: 'Palestine (+970)' },
  { code: 'LB', dialCode: '+961', labelAr: 'لبنان (+961)', labelEn: 'Lebanon (+961)' },
  { code: 'MA', dialCode: '+212', labelAr: 'المغرب (+212)', labelEn: 'Morocco (+212)' },
  { code: 'TN', dialCode: '+216', labelAr: 'تونس (+216)', labelEn: 'Tunisia (+216)' },
  { code: 'DZ', dialCode: '+213', labelAr: 'الجزائر (+213)', labelEn: 'Algeria (+213)' },
  { code: 'TR', dialCode: '+90', labelAr: 'تركيا (+90)', labelEn: 'Turkey (+90)' },
  { code: 'GB', dialCode: '+44', labelAr: 'المملكة المتحدة (+44)', labelEn: 'United Kingdom (+44)' },
  { code: 'US', dialCode: '+1', labelAr: 'الولايات المتحدة / كندا (+1)', labelEn: 'US / Canada (+1)' },
  { code: 'DE', dialCode: '+49', labelAr: 'ألمانيا (+49)', labelEn: 'Germany (+49)' },
  { code: 'FR', dialCode: '+33', labelAr: 'فرنسا (+33)', labelEn: 'France (+33)' },
];

export const DEPARTMENT_OPTIONS: {
  id: DepartmentSlug;
  labelAr: string;
  labelEn: string;
  descAr: string;
  descEn: string;
}[] = [
  {
    id: 'management',
    labelAr: 'قسم الإدارة',
    labelEn: 'Management',
    descAr: 'التنسيق التشغيلي والإعلانات والتدقيق',
    descEn: 'Operations, announcements & audit log',
  },
  {
    id: 'planning',
    labelAr: 'قسم التخطيط',
    labelEn: 'Planning',
    descAr: 'إدارة المهام والخطط والمواعيد',
    descEn: 'Tasks, roadmaps & deadlines',
  },
  {
    id: 'ideas',
    labelAr: 'قسم الأفكار',
    labelEn: 'Ideas',
    descAr: 'طرح الأفكار الإبداعية ومراجعتها',
    descEn: 'Submit, rate & review creative ideas',
  },
];

const UNSAFE_MARKUP_RE = /<|>|script\s*:|javascript\s*:|on\w+\s*=/i;

export function normalizeSpaces(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

export function hasUnsafeMarkup(value: string): boolean {
  return UNSAFE_MARKUP_RE.test(value);
}

export function countNameParts(value: string): number {
  const cleaned = normalizeSpaces(value);
  if (!cleaned) return 0;
  return cleaned.split(' ').filter((part) => part.length >= 2).length;
}

export function normalizePhoneDigits(raw: string): string {
  return raw.replace(/[^\d]/g, '').replace(/^00/, '');
}

export function formatFullPhone(dialCode: string, localNumber: string): string {
  const cleanDial = dialCode.trim().startsWith('+')
    ? dialCode.trim()
    : dialCode.trim()
    ? `+${dialCode.replace(/[^\d]/g, '')}`
    : '';
  const digits = localNumber.replace(/[^\d]/g, '').replace(/^0+/, '');
  return cleanDial ? `${cleanDial}${digits}` : digits;
}

export function departmentLabelArabic(slug?: DepartmentSlug | null): string {
  if (!slug) return 'غير محدد';
  return DEPARTMENT_OPTIONS.find((d) => d.id === slug)?.labelAr || slug;
}

export function splitStoredPhone(fullPhone: string, fallbackDialCode = ''): {
  dialCode: string;
  localNumber: string;
} {
  const trimmed = fullPhone.trim();
  if (!trimmed) return { dialCode: fallbackDialCode, localNumber: '' };
  if (fallbackDialCode && trimmed.startsWith(fallbackDialCode)) {
    return {
      dialCode: fallbackDialCode,
      localNumber: trimmed.slice(fallbackDialCode.length).trim(),
    };
  }
  const sorted = [...COUNTRY_DIAL_OPTIONS].sort((a, b) => b.dialCode.length - a.dialCode.length);
  for (const opt of sorted) {
    if (trimmed.startsWith(opt.dialCode)) {
      return {
        dialCode: opt.dialCode,
        localNumber: trimmed.slice(opt.dialCode.length).trim(),
      };
    }
  }
  return { dialCode: fallbackDialCode, localNumber: trimmed.replace(/[^\d]/g, '') };
}

export const tripleNameSchema = z
  .string()
  .trim()
  .transform(normalizeSpaces)
  .refine((val) => !hasUnsafeMarkup(val), 'الاسم يحتوي على رموز غير مسموح بها')
  .refine((val) => val.length >= 6 && val.length <= 80, 'الاسم الثلاثي يجب أن يكون بين 6 و 80 حرفاً')
  .refine((val) => countNameParts(val) >= 3, 'يرجى إدخال الاسم الثلاثي كاملاً (3 مقاطع على الأقل)');

export const phoneCountryCodeSchema = z
  .string()
  .trim()
  .min(2, 'اختر رمز الدولة أولاً')
  .regex(/^\+\d{1,4}$/, 'رمز الدولة غير صالح');

export const phoneLocalSchema = z
  .string()
  .trim()
  .refine((val) => !hasUnsafeMarkup(val), 'رقم الهاتف يحتوي على رموز غير صالحة')
  .transform((val) => val.replace(/[\s\-()]/g, ''))
  .refine((val) => /^\d{6,14}$/.test(val), 'أدخل رقم هاتف صالحاً (6 إلى 14 رقماً بدون رموز)');

export const onboardingSubmissionSchema = z
  .object({
    fullName: tripleNameSchema,
    email: z.string().trim().email('أدخل بريداً إلكترونياً صحيحاً').max(160),
    phoneCountryCode: phoneCountryCodeSchema,
    phoneLocal: phoneLocalSchema,
    requestedDepartmentId: z.enum(['management', 'planning', 'ideas'], {
      error: 'اختر القسم المطلوب',
    }),
    secondaryDepartmentId: z.enum(['management', 'planning', 'ideas', '']).optional(),
  })
  .superRefine((val, ctx) => {
    if (val.secondaryDepartmentId && val.secondaryDepartmentId === val.requestedDepartmentId) {
      ctx.addIssue({
        code: 'custom',
        path: ['secondaryDepartmentId'],
        message: 'القسم الثانوي يجب أن يكون مختلفاً عن القسم الأساسي',
      });
    }
    const totalDigits = normalizePhoneDigits(formatFullPhone(val.phoneCountryCode, val.phoneLocal));
    if (totalDigits.length < 8 || totalDigits.length > 15) {
      ctx.addIssue({
        code: 'custom',
        path: ['phoneLocal'],
        message: 'إجمالي أرقام الهاتف مع رمز الدولة يجب أن يكون بين 8 و 15 رقماً',
      });
    }
  });

const SAFE_STORED_AVATAR_DATA_URL_RE =
  /^data:image\/(webp|jpeg|jpg|png);base64,[A-Za-z0-9+/=\s_-]+$/i;

export function isSafePhotoUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return true;
  if (trimmed.length > MAX_PHOTO_URL_LENGTH || hasUnsafeMarkup(trimmed)) return false;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function isAvatarDataUrl(url: string): boolean {
  return url.trim().toLowerCase().startsWith('data:image/');
}

export function isSafeStoredOrExternalPhotoUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return true;
  if (isValidFirestoreAvatarDataUrl(trimmed)) return true;
  if (
    trimmed.length <= AVATAR_FIRESTORE_MAX_CHARS &&
    SAFE_STORED_AVATAR_DATA_URL_RE.test(trimmed) &&
    !hasUnsafeMarkup(trimmed)
  ) {
    return true;
  }
  return isSafePhotoUrl(trimmed);
}

export const optionalPhotoUrlSchema = z
  .string()
  .trim()
  .max(AVATAR_FIRESTORE_MAX_CHARS, 'حجم رابط أو بيانات الصورة يتجاوز الحد المسموح (260KB)')
  .refine(
    isSafeStoredOrExternalPhotoUrl,
    'رابط الصورة يجب أن يبدأ بـ https:// أو يكون صورة مضغوطة آمنة (WebP/JPEG/PNG)'
  )
  .optional()
  .default('');

export const jobTitleSchema = z
  .string()
  .trim()
  .transform(normalizeSpaces)
  .refine((val) => !hasUnsafeMarkup(val), 'المسمى الوظيفي يحتوي على رموز غير مسموح بها')
  .refine(
    (val) => val.length >= 2 && val.length <= 80,
    'المسمى الوظيفي يجب أن يكون بين حرفين و 80 حرفاً'
  );

export const profileEditSchema = z
  .object({
    fullName: tripleNameSchema,
    title: jobTitleSchema.optional(),
    phoneCountryCode: phoneCountryCodeSchema,
    phoneLocal: phoneLocalSchema,
    emergencyPhoneCountryCode: z.string().trim().max(8).optional().default(''),
    emergencyPhoneLocal: z.string().trim().max(24).optional().default(''),
    photoURL: optionalPhotoUrlSchema,
  })
  .superRefine((val, ctx) => {
    const totalDigits = normalizePhoneDigits(formatFullPhone(val.phoneCountryCode, val.phoneLocal));
    if (totalDigits.length < 8 || totalDigits.length > 15) {
      ctx.addIssue({
        code: 'custom',
        path: ['phoneLocal'],
        message: 'إجمالي أرقام الهاتف مع رمز الدولة يجب أن يكون بين 8 و 15 رقماً',
      });
    }
    const cleanEmergency = (val.emergencyPhoneLocal || '').replace(/[\s\-()]/g, '');
    if (cleanEmergency) {
      if (!val.emergencyPhoneCountryCode || !/^\+\d{1,4}$/.test(val.emergencyPhoneCountryCode)) {
        ctx.addIssue({
          code: 'custom',
          path: ['emergencyPhoneCountryCode'],
          message: 'اختر رمز الدولة لرقم الطوارئ الاحتياطي',
        });
      }
      if (!/^\d{6,14}$/.test(cleanEmergency)) {
        ctx.addIssue({
          code: 'custom',
          path: ['emergencyPhoneLocal'],
          message: 'أدخل رقم طوارئ صالحاً (6 إلى 14 رقماً)',
        });
      } else {
        const emDigits = normalizePhoneDigits(
          formatFullPhone(val.emergencyPhoneCountryCode || '', cleanEmergency)
        );
        if (emDigits.length < 8 || emDigits.length > 15) {
          ctx.addIssue({
            code: 'custom',
            path: ['emergencyPhoneLocal'],
            message: 'إجمالي أرقام هاتف الطوارئ مع رمز الدولة يجب أن يكون بين 8 و 15 رقماً',
          });
        }
      }
    }
  });

export const adminEditMemberSchema = z
  .object({
    uid: z
      .string()
      .trim()
      .min(1, 'معرّف العضو مطلوب')
      .max(128)
      .regex(/^[a-zA-Z0-9_-]+$/, 'معرّف العضو غير صالح'),
    displayName: z
      .string()
      .trim()
      .transform(normalizeSpaces)
      .refine((val) => !hasUnsafeMarkup(val), 'الاسم يحتوي على رموز غير مسموح بها')
      .refine((val) => val.length >= 2 && val.length <= 80, 'الاسم يجب أن يكون بين حرفين و 80 حرفاً'),
    title: jobTitleSchema,
    email: z
      .string()
      .trim()
      .max(160, 'البريد الإلكتروني طويل جداً')
      .refine((val) => val === '' || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val), 'أدخل بريداً إلكترونياً صحيحاً'),
    phoneCountryCode: z.string().trim().max(8).optional().default(''),
    phoneLocal: z.string().trim().max(24).optional().default(''),
    emergencyPhoneCountryCode: z.string().trim().max(8).optional().default(''),
    emergencyPhoneLocal: z.string().trim().max(24).optional().default(''),
    photoURL: optionalPhotoUrlSchema,
    role: z.enum(['admin', 'head', 'department_head', 'deputy_head', 'member']),
    approvalStatus: z.enum(['pending', 'approved', 'rejected', 'suspended', 'banned']),
  })
  .superRefine((val, ctx) => {
    const cleanPhone = (val.phoneLocal || '').replace(/[\s\-()]/g, '');
    if (cleanPhone) {
      if (!val.phoneCountryCode || !/^\+\d{1,4}$/.test(val.phoneCountryCode)) {
        ctx.addIssue({
          code: 'custom',
          path: ['phoneCountryCode'],
          message: 'اختر رمز الدولة لرقم الهاتف',
        });
      }
      if (!/^\d{6,14}$/.test(cleanPhone)) {
        ctx.addIssue({
          code: 'custom',
          path: ['phoneLocal'],
          message: 'أدخل رقم هاتف صالحاً (6 إلى 14 رقماً)',
        });
      } else {
        const digits = normalizePhoneDigits(
          formatFullPhone(val.phoneCountryCode || '', cleanPhone)
        );
        if (digits.length < 8 || digits.length > 15) {
          ctx.addIssue({
            code: 'custom',
            path: ['phoneLocal'],
            message: 'إجمالي أرقام الهاتف مع رمز الدولة يجب أن يكون بين 8 و 15 رقماً',
          });
        }
      }
    }

    const cleanEmergency = (val.emergencyPhoneLocal || '').replace(/[\s\-()]/g, '');
    if (cleanEmergency) {
      if (!val.emergencyPhoneCountryCode || !/^\+\d{1,4}$/.test(val.emergencyPhoneCountryCode)) {
        ctx.addIssue({
          code: 'custom',
          path: ['emergencyPhoneCountryCode'],
          message: 'اختر رمز الدولة لرقم الطوارئ الاحتياطي',
        });
      }
      if (!/^\d{6,14}$/.test(cleanEmergency)) {
        ctx.addIssue({
          code: 'custom',
          path: ['emergencyPhoneLocal'],
          message: 'أدخل رقم طوارئ صالحاً (6 إلى 14 رقماً)',
        });
      } else {
        const emDigits = normalizePhoneDigits(
          formatFullPhone(val.emergencyPhoneCountryCode || '', cleanEmergency)
        );
        if (emDigits.length < 8 || emDigits.length > 15) {
          ctx.addIssue({
            code: 'custom',
            path: ['emergencyPhoneLocal'],
            message: 'إجمالي أرقام هاتف الطوارئ مع رمز الدولة يجب أن يكون بين 8 و 15 رقماً',
          });
        }
      }
    }
  });
