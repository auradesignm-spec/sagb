import { z } from 'zod';
import { IDEA_CATEGORY_IDS, IDEA_FORM_FIELDS } from '../config/ideaFormFields';
import {
  formatFullPhone,
  hasUnsafeMarkup,
  normalizePhoneDigits,
  phoneCountryCodeSchema,
  phoneLocalSchema,
} from './onboarding';
import type { IdeaFormFieldConfig } from '../types/sagb';

export function buildIdeaSchema(fields: IdeaFormFieldConfig[] = IDEA_FORM_FIELDS) {
  const shape: Record<string, z.ZodTypeAny> = {};
  for (const field of fields) {
    const minLen = field.required ? (field.minLength ?? 1) : 0;
    let schema = z
      .string()
      .trim()
      .max(field.maxLength, `يجب ألا يتجاوز "${field.label}" ${field.maxLength} حرفاً`);

    if (field.required) {
      schema = schema.min(minLen, `حقل "${field.label}" مطلوب (على الأقل ${minLen} أحرف)`);
    }
    shape[field.id] = schema;
  }
  return z.object(shape);
}

export const ideaSubmissionSchema = buildIdeaSchema(IDEA_FORM_FIELDS);

export const suggestIdeaSchema = z.object({
  title: z
    .string()
    .trim()
    .min(3, 'عنوان الفكرة مطلوب (3 أحرف على الأقل)')
    .max(140, 'يجب ألا يتجاوز عنوان الفكرة 140 حرفاً'),
  description: z
    .string()
    .trim()
    .min(10, 'شرح الفكرة مطلوب (10 أحرف على الأقل)')
    .max(2500, 'يجب ألا يتجاوز شرح الفكرة 2500 حرف'),
  category: z.enum(IDEA_CATEGORY_IDS, {
    error: 'اختر نوع الفكرة من الخيارات المعتمدة',
  }),
});

export const ideaRatingSchema = z.object({
  ideaId: z.string().trim().min(1).max(128),
  score: z
    .number({ error: 'اختر تقييماً بين 1 و 10' })
    .int('التقييم يجب أن يكون رقماً صحيحاً')
    .min(1, 'التقييم يجب أن يكون بين 1 و 10')
    .max(10, 'التقييم يجب أن يكون بين 1 و 10'),
});

export const ideaReviewSchema = z.object({
  status: z.enum(['new', 'reviewing', 'approved', 'rejected']),
  feedback: z.string().trim().max(1200, 'يجب ألا تتجاوز الملاحظات 1200 حرف'),
});

const evalScoreField = z
  .number({ error: 'اختر درجة من 1 إلى 5' })
  .int('الدرجة يجب أن تكون رقماً صحيحاً')
  .min(1, 'الحد الأدنى للدرجة 1')
  .max(5, 'الحد الأقصى للدرجة 5');

export const quickIdeaSubmissionSchema = z.object({
  submitterName: z
    .string()
    .trim()
    .min(2, 'اسم مقدم الفكرة مطلوب (حرفين على الأقل)')
    .max(80, 'يجب ألا يتجاوز الاسم 80 حرفاً'),
  title: z
    .string()
    .trim()
    .min(3, 'اسم الفكرة مطلوب (3 أحرف على الأقل)')
    .max(140, 'يجب ألا يتجاوز اسم الفكرة 140 حرفاً'),
  domain: z.enum(
    [
      'tech_innovation',
      'education_dev',
      'community_initiatives',
      'events_activities',
      'admin_org_dev',
      'other',
    ],
    {
      error: 'اختر مجال الفكرة',
    }
  ),
  description: z
    .string()
    .trim()
    .min(10, 'وصف الفكرة والمشكلة التي تعالجها مطلوب (10 أحرف على الأقل)')
    .max(1200, 'يجب ألا يتجاوز وصف الفكرة 1200 حرف'),
  goalAndAudience: z
    .string()
    .trim()
    .min(5, 'اذكر الهدف والفئة المستهدفة في سطر مختصر')
    .max(400, 'يجب ألا يتجاوز الهدف والفئة المستهدفة 400 حرف'),
  executionSummary: z
    .string()
    .trim()
    .min(5, 'وضّح طريقة التنفيذ بإيجاز')
    .max(500, 'يجب ألا تتجاوز طريقة التنفيذ 500 حرف'),
  requirements: z
    .array(
      z.enum([
        'budget',
        'team',
        'tools',
        'tech_support',
        'external_collab',
        'venue',
        'other',
      ])
    )
    .min(1, 'اختر متطلباً أساسياً واحداً على الأقل'),
  estimatedDuration: z
    .string()
    .trim()
    .min(2, 'حدد المدة المتوقعة للتنفيذ')
    .max(100, 'المدة المتوقعة يجب ألا تتجاوز 100 حرف'),
  uniqueValue: z
    .string()
    .trim()
    .min(5, 'أجب عن سؤال: ما الذي يميز هذه الفكرة عن غيرها؟')
    .max(300, 'يجب ألا تتجاوز القيمة المضافة 300 حرف'),
  attachmentsOrNotes: z
    .string()
    .trim()
    .max(300, 'يجب ألا تتجاوز المرفقات أو الملاحظات 300 حرف')
    .optional()
    .default(''),
});

export const ideaAdminEvaluationSchema = z.object({
  reviewerName: z
    .string()
    .trim()
    .min(2, 'اسم المراجع مطلوب')
    .max(80, 'يجب ألا يتجاوز اسم المراجع 80 حرفاً'),
  reviewDate: z
    .string()
    .trim()
    .min(4, 'تاريخ المراجعة مطلوب')
    .max(32),
  scores: z.object({
    clarity: evalScoreField,
    creativity: evalScoreField,
    importance: evalScoreField,
    impact: evalScoreField,
    feasibility: evalScoreField,
  }),
  strengths: z
    .string()
    .trim()
    .max(250, 'يجب ألا تتجاوز نقاط القوة 250 حرفاً')
    .optional()
    .default(''),
  improvements: z
    .string()
    .trim()
    .max(250, 'يجب ألا تتجاوز جوانب التطوير 250 حرفاً')
    .optional()
    .default(''),
  recommendations: z
    .string()
    .trim()
    .max(250, 'يجب ألا تتجاوز التوصيات 250 حرفاً')
    .optional()
    .default(''),
  decision: z.enum(
    [
      'approved_initial',
      'approved_with_edits',
      'return_for_dev',
      'deferred',
      'rejected',
    ],
    {
      error: 'اختر القرار الإداري',
    }
  ),
  decisionRationale: z
    .string()
    .trim()
    .min(3, 'اذكر مبررات القرار الإداري')
    .max(320, 'يجب ألا تتجاوز مبررات القرار 320 حرفاً'),
  headName: z
    .string()
    .trim()
    .max(80, 'يجب ألا يتجاوز اسم رئيس القسم 80 حرفاً')
    .optional()
    .default(''),
  deputyName: z
    .string()
    .trim()
    .max(80, 'يجب ألا يتجاوز اسم نائب رئيس القسم 80 حرفاً')
    .optional()
    .default(''),
  deputy2Name: z
    .string()
    .trim()
    .max(80, 'يجب ألا يتجاوز اسم النائب الثاني 80 حرفاً')
    .optional()
    .default(''),
  approvalDate: z
    .string()
    .trim()
    .max(32)
    .optional()
    .default(''),
});

export const awardPointsSchema = z.object({
  targetUserId: z.string().trim().min(1, 'اختر العضو أولاً').max(128),
  delta: z
    .number({ error: 'أدخل رقماً صحيحاً للنقاط' })
    .int('النقاط يجب أن تكون رقماً صحيحاً')
    .refine((val) => val !== 0, 'يجب أن تكون قيمة النقاط غير صفرية')
    .refine((val) => val >= -5000 && val <= 5000, 'الحد المسموح بين -5000 و +5000 نقطة'),
  category: z.string().trim().min(2, 'اختر تصنيف النقاط').max(60),
  reason: z
    .string()
    .trim()
    .min(3, 'يجب كتابة سبب واضح لا يقل عن 3 أحرف')
    .max(400, 'السبب يجب ألا يتجاوز 400 حرف'),
});

export const batchAwardPointsSchema = z.object({
  targetUserIds: z
    .array(z.string().trim().min(1, 'معرّف العضو غير صالح').max(128))
    .min(1, 'اختر عضواً واحداً على الأقل')
    .max(200, 'الحد الأقصى 200 عضو في الدفعة الواحدة')
    .transform((ids) => Array.from(new Set(ids))),
  delta: z
    .number({ error: 'أدخل رقماً صحيحاً للنقاط' })
    .int('النقاط يجب أن تكون رقماً صحيحاً')
    .refine((val) => val !== 0, 'يجب أن تكون قيمة النقاط غير صفرية')
    .refine((val) => val >= -5000 && val <= 5000, 'الحد المسموح بين -5000 و +5000 نقطة'),
  category: z.string().trim().min(2, 'اختر تصنيف النقاط').max(60),
  reason: z
    .string()
    .trim()
    .min(3, 'يجب كتابة سبب واضح لا يقل عن 3 أحرف')
    .max(400, 'السبب يجب ألا يتجاوز 400 حرف'),
});

export const createTaskSchema = z.object({
  title: z.string().trim().min(2, 'عنوان المهمة مطلوب').max(140),
  description: z.string().trim().max(1200),
  priority: z.enum(['high', 'medium', 'low']),
  assigneeId: z.string().trim().min(1, 'اختر العضو المكلف').max(128),
  dueDate: z.string().trim().max(32),
});

export const createMultiTaskSchema = z.object({
  title: z.string().trim().min(2, 'عنوان المهمة مطلوب').max(140),
  description: z.string().trim().max(1200),
  priority: z.enum(['high', 'medium', 'low']),
  assigneeIds: z
    .array(z.string().trim().min(1).max(128))
    .min(1, 'اختر عضواً واحداً على الأقل من أعضاء القسم')
    .max(50, 'الحد الأقصى 50 عضواً في المهمة الواحدة'),
  dueDate: z.string().trim().max(32),
});

export const createAnnouncementSchema = z.object({
  title: z.string().trim().min(3, 'عنوان الإعلان مطلوب').max(140),
  body: z.string().trim().min(5, 'نص الإعلان قصير جداً').max(1500),
});

export const passwordResetSchema = z.object({
  email: z.string().trim().toLowerCase().email('أدخل بريداً إلكترونياً صحيحاً'),
});

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email('أدخل بريداً إلكترونياً صحيحاً'),
  password: z.string().min(6, 'كلمة المرور يجب أن تكون 6 أحرف على الأقل'),
});

export const registerSchema = loginSchema
  .extend({
    displayName: z.string().trim().min(2, 'الاسم الكامل مطلوب').max(80),
    title: z.string().trim().min(2, 'المسمى الوظيفي مطلوب').max(80),
    phoneCountryCode: phoneCountryCodeSchema,
    phoneLocal: phoneLocalSchema,
    emergencyPhoneCountryCode: z.string().trim().max(8).optional().default(''),
    emergencyPhoneLocal: z.string().trim().max(24).optional().default(''),
  })
  .superRefine((val, ctx) => {
    const primaryDigits = normalizePhoneDigits(
      formatFullPhone(val.phoneCountryCode, val.phoneLocal)
    );
    if (primaryDigits.length < 8 || primaryDigits.length > 15) {
      ctx.addIssue({
        code: 'custom',
        path: ['phoneLocal'],
        message: 'إجمالي أرقام الهاتف مع رمز الدولة يجب أن يكون بين 8 و 15 رقماً',
      });
    }

    const rawEmergency = val.emergencyPhoneLocal.trim();
    if (rawEmergency.length > 0) {
      if (hasUnsafeMarkup(rawEmergency)) {
        ctx.addIssue({
          code: 'custom',
          path: ['emergencyPhoneLocal'],
          message: 'رقم هاتف الطوارئ يحتوي على رموز غير صالحة',
        });
        return;
      }
      const cleanedLocal = rawEmergency.replace(/[\s\-()]/g, '');
      if (!/^\d{6,14}$/.test(cleanedLocal)) {
        ctx.addIssue({
          code: 'custom',
          path: ['emergencyPhoneLocal'],
          message: 'أدخل رقم هاتف طوارئ صالحاً (6 إلى 14 رقماً بدون رموز)',
        });
        return;
      }
      const dial = val.emergencyPhoneCountryCode.trim();
      if (!/^\+\d{1,4}$/.test(dial)) {
        ctx.addIssue({
          code: 'custom',
          path: ['emergencyPhoneCountryCode'],
          message: 'اختر رمز الدولة لرقم هاتف الطوارئ الاحتياطي',
        });
        return;
      }
      const emergencyDigits = normalizePhoneDigits(formatFullPhone(dial, cleanedLocal));
      if (emergencyDigits.length < 8 || emergencyDigits.length > 15) {
        ctx.addIssue({
          code: 'custom',
          path: ['emergencyPhoneLocal'],
          message: 'إجمالي أرقام هاتف الطوارئ مع رمز الدولة يجب أن يكون بين 8 و 15 رقماً',
        });
      }
    }
  });

export const joinRequestUpdateSchema = z.object({
  title: z.string().trim().min(2, 'أدخل المسمى الوظيفي المطلوب').max(80),
  note: z.string().trim().max(500, 'الرسالة يجب ألا تتجاوز 500 حرف'),
});

export const approveJoinRequestSchema = z.object({
  uid: z.string().trim().min(1).max(128),
  title: z.string().trim().min(2, 'المسمى الوظيفي مطلوب').max(80),
  role: z.enum(['admin', 'head', 'department_head', 'deputy_head', 'member']),
  departmentIds: z.array(z.enum(['management', 'planning', 'ideas'])),
  headDepartmentIds: z.array(z.enum(['management', 'planning', 'ideas'])),
  initialPoints: z
    .number({ error: 'أدخل رقماً صحيحاً للنقاط' })
    .int('النقاط يجب أن تكون رقماً صحيحاً')
    .min(0, 'النقاط الابتدائية يجب أن تكون صفراً أو أكثر')
    .max(5000, 'الحد الأقصى للنقاط الابتدائية 5000'),
  adminNote: z.string().trim().max(400),
});

export const chatMessageSchema = z
  .object({
    type: z.enum(['text', 'media', 'voice', 'sticker']),
    text: z.string().trim().max(2000, 'الرسالة يجب ألا تتجاوز 2000 حرف'),
    mediaUrl: z.string().trim().max(600, 'رابط الوسائط طويل جداً').optional(),
    mediaName: z.string().trim().max(120).optional(),
    voiceDurationSec: z
      .number({ error: 'مدة التسجيل الصوتي غير صالحة' })
      .int('مدة التسجيل يجب أن تكون بالثواني')
      .min(1, 'التسجيل الصوتي قصير جداً')
      .max(300, 'الحد الأقصى للرسالة الصوتية 5 دقائق')
      .optional(),
    stickerUrl: z.string().trim().max(600, 'رابط الملصق طويل جداً').optional(),
    stickerLabel: z.string().trim().max(80).optional(),
    stickerPackId: z.enum(['sagb-brand', 'reactions', 'campaigns']).optional(),
  })
  .superRefine((val, ctx) => {
    if (val.type === 'text' && val.text.length === 0) {
      ctx.addIssue({
        code: 'custom',
        path: ['text'],
        message: 'اكتب نص الرسالة أولاً',
      });
    }
    if (val.type === 'media') {
      if (!val.mediaUrl) {
        ctx.addIssue({
          code: 'custom',
          path: ['mediaUrl'],
          message: 'أدخل رابط الوسائط (https://...)',
        });
      } else {
        try {
          const parsed = new URL(val.mediaUrl);
          if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
            throw new Error('bad protocol');
          }
        } catch {
          ctx.addIssue({
            code: 'custom',
            path: ['mediaUrl'],
            message: 'رابط الوسائط يجب أن يبدأ بـ https:// أو http://',
          });
        }
      }
    }
    if (val.type === 'voice' && !val.voiceDurationSec) {
      ctx.addIssue({
        code: 'custom',
        path: ['voiceDurationSec'],
        message: 'سجّل ملاحظة صوتية قبل الإرسال',
      });
    }
    if (val.type === 'sticker') {
      const sUrl = val.stickerUrl || '';
      const validRelative =
        /^\/stickers\/[a-zA-Z0-9_\-]+\.(svg|png|webp)$/.test(sUrl) ||
        /^\/api\/stickers\/file\/[a-zA-Z0-9_\-]+\.(png|webp)$/.test(sUrl);
      let validHttps = false;
      if (!validRelative) {
        try {
          validHttps = new URL(sUrl).protocol === 'https:';
        } catch {
          validHttps = false;
        }
      }
      if (!validRelative && !validHttps) {
        ctx.addIssue({
          code: 'custom',
          path: ['stickerUrl'],
          message: 'رابط الملصق غير صالح.',
        });
      }
    }
  });

export const chatChannelSettingsSchema = z.object({
  sendPermission: z.enum(['all', 'admins_and_heads', 'admins_only']),
  allowMedia: z.boolean(),
  allowLinks: z.boolean(),
  allowVoiceNotes: z.boolean(),
  allowStickers: z.boolean(),
  stickerUploadPermission: z.enum(['admins_only', 'admins_and_heads', 'all']),
  locked: z.boolean(),
});

export const chatMuteSchema = z.object({
  uid: z.string().trim().min(1, 'اختر العضو أولاً').max(128),
  duration: z.enum(['15m', '1h', '24h', 'permanent']),
  reason: z.string().trim().max(300, 'سبب الكتم يجب ألا يتجاوز 300 حرف'),
});

export function sanitizePlainText(input: string): string {
  return input.replace(/[<>]/g, '').trim();
}
