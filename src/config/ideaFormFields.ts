import type {
  IdeaCategoryId,
  IdeaDecisionId,
  IdeaDomainId,
  IdeaEvalCriterionId,
  IdeaFormFieldConfig,
  IdeaRequirementId,
  IdeaStatus,
} from '../types/sagb';

export interface IdeaCategoryMeta {
  id: IdeaCategoryId;
  label: string;
  textClass: string;
  borderClass: string;
  bgClass: string;
  pdfBg: string;
  pdfText: string;
}

export const IDEA_CATEGORIES: readonly IdeaCategoryMeta[] = [
  {
    id: 'marketing',
    label: 'الأفكار التسويقية',
    textClass: 'text-[#B52A2A]',
    borderClass: 'border-[#630404]/45',
    bgClass: 'bg-[#630404]/12',
    pdfBg: '#FEE2E2',
    pdfText: '#B91C1C',
  },
  {
    id: 'entertainment',
    label: 'الأفكار الترفيهية',
    textClass: 'text-amber-300',
    borderClass: 'border-amber-500/40',
    bgClass: 'bg-amber-500/12',
    pdfBg: '#FEF3C7',
    pdfText: '#92400E',
  },
  {
    id: 'advertising',
    label: 'الأفكار الإعلانية',
    textClass: 'text-sky-300',
    borderClass: 'border-sky-500/40',
    bgClass: 'bg-sky-500/12',
    pdfBg: '#E0F2FE',
    pdfText: '#075985',
  },
  {
    id: 'educational',
    label: 'الأفكار التعليمية',
    textClass: 'text-emerald-300',
    borderClass: 'border-emerald-500/40',
    bgClass: 'bg-emerald-500/12',
    pdfBg: '#D1FAE5',
    pdfText: '#065F46',
  },
] as const;

export const IDEA_CATEGORY_IDS = [
  'marketing',
  'entertainment',
  'advertising',
  'educational',
] as const;

export function normalizeIdeaCategory(category: string | null | undefined): IdeaCategoryId | '' {
  if (!category) return '';
  const trimmed = category.trim();
  if (!trimmed) return '';
  const lower = trimmed.toLowerCase();
  const matched = IDEA_CATEGORIES.find(
    (c) => c.id === lower || c.label === trimmed || c.label.replace(/^الأفكار\s+/, 'أفكار ') === trimmed
  );
  if (matched) return matched.id;
  if (trimmed.includes('تسويق')) return 'marketing';
  if (trimmed.includes('ترفيه')) return 'entertainment';
  if (trimmed.includes('إعلان') || trimmed.includes('اعلان')) return 'advertising';
  if (trimmed.includes('تعليم')) return 'educational';
  return '';
}

export function getIdeaCategoryMeta(category: string): IdeaCategoryMeta {
  const normalized = normalizeIdeaCategory(category);
  const byId = IDEA_CATEGORIES.find(
    (c) => c.id === category || c.label === category || (normalized && c.id === normalized)
  );
  if (byId) return byId;
  return {
    id: 'marketing',
    label: category || 'غير مصنّف',
    textClass: 'text-zinc-300',
    borderClass: 'border-white/[0.14]',
    bgClass: 'bg-white/[0.05]',
    pdfBg: '#F4F4F5',
    pdfText: '#3F3F46',
  };
}

/**
 * Modular, schema-ready configuration for the Ideas Department submission form.
 * Swap, add, or reorder custom fields here without rewriting form rendering,
 * validation logic, or PDF report templates.
 */
export const IDEA_FORM_FIELDS: IdeaFormFieldConfig[] = [
  {
    id: 'title',
    label: 'عنوان الفكرة',
    placeholder: 'مثال: حملة إطلاق موسم الرياض التفاعلية',
    type: 'text',
    required: true,
    minLength: 3,
    maxLength: 140,
    helperText: 'اختر عنواناً مباشراً يعكس جوهر الفكرة.',
    showInPdf: true,
  },
  {
    id: 'category',
    label: 'نوع الفكرة',
    placeholder: 'اختر تصنيف الفكرة',
    type: 'select',
    required: true,
    minLength: 2,
    maxLength: 60,
    options: IDEA_CATEGORIES.map((c) => ({ value: c.id, label: c.label })),
    showInPdf: true,
  },
  {
    id: 'description',
    label: 'شرح الفكرة',
    placeholder: 'اشرح الفكرة بالتفصيل، آلية التنفيذ، والجمهور المستهدف...',
    type: 'textarea',
    required: true,
    minLength: 10,
    maxLength: 2500,
    helperText: 'يُفضل تضمين الفكرة المحورية وقنوات النشر المقترحة.',
    showInPdf: true,
  },
  {
    id: 'goal',
    label: 'الهدف وملاحظات إضافية',
    placeholder: 'النتيجة المتوقعة أو الميزانية التقديرية أو أي مراجع...',
    type: 'textarea',
    required: false,
    minLength: 0,
    maxLength: 600,
    helperText: 'حقل اختياري قابل للتخصيص لاحقاً.',
    showInPdf: true,
  },
];

export const IDEA_STATUS_META = {
  new: {
    label: 'جديدة',
    textClass: 'text-sky-400',
    dotClass: 'bg-sky-400',
    borderClass: 'border-sky-500/30',
    pdfBg: '#E0F2FE',
    pdfText: '#0369A1',
  },
  reviewing: {
    label: 'قيد المراجعة',
    textClass: 'text-amber-400',
    dotClass: 'bg-amber-400',
    borderClass: 'border-amber-500/30',
    pdfBg: '#FEF3C7',
    pdfText: '#B45309',
  },
  approved: {
    label: 'معتمدة',
    textClass: 'text-emerald-400',
    dotClass: 'bg-emerald-400',
    borderClass: 'border-emerald-500/30',
    pdfBg: '#D1FAE5',
    pdfText: '#047857',
  },
  rejected: {
    label: 'مرفوضة',
    textClass: 'text-red-400',
    dotClass: 'bg-red-400',
    borderClass: 'border-red-500/30',
    pdfBg: '#FEE2E2',
    pdfText: '#B91C1C',
  },
} as const;

export const POINTS_CATEGORIES = [
  'إنجاز حملة',
  'فكرة معتمدة',
  'التزام بالمواعيد',
  'تعاون استثنائي',
  'مبادرة قيادية',
  'ملاحظة إدارية',
] as const;

export const MAX_HEADS_PER_DEPARTMENT = 2;

/* -------------------------------------------------------------------------- */
/*  SAGB | TNT Ideas Dept — Separate Form 1 & Form 2 Exact Specifications    */
/* -------------------------------------------------------------------------- */

export interface IdeaDomainMeta {
  id: IdeaDomainId;
  label: string;
  legacyCategory: IdeaCategoryId;
  badgeClass: string;
}

export const IDEA_DOMAINS: readonly IdeaDomainMeta[] = [
  {
    id: 'tech_innovation',
    label: 'تقنية وابتكار',
    legacyCategory: 'advertising',
    badgeClass: 'border-sky-500/40 bg-sky-500/12 text-sky-700 dark:text-sky-300',
  },
  {
    id: 'education_dev',
    label: 'تعليم وتطوير',
    legacyCategory: 'educational',
    badgeClass: 'border-emerald-500/40 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300',
  },
  {
    id: 'community_initiatives',
    label: 'مبادرات مجتمعية',
    legacyCategory: 'marketing',
    badgeClass: 'border-rose-500/40 bg-rose-500/12 text-rose-700 dark:text-rose-300',
  },
  {
    id: 'events_activities',
    label: 'فعاليات وأنشطة',
    legacyCategory: 'entertainment',
    badgeClass: 'border-amber-500/40 bg-amber-500/12 text-amber-800 dark:text-amber-300',
  },
  {
    id: 'admin_org_dev',
    label: 'تطوير إداري وتنظيمي',
    legacyCategory: 'educational',
    badgeClass: 'border-indigo-500/40 bg-indigo-500/12 text-indigo-700 dark:text-indigo-300',
  },
  {
    id: 'other',
    label: 'أخرى',
    legacyCategory: 'marketing',
    badgeClass: 'border-[var(--border)] bg-[var(--hover-bg)] text-[var(--text)]',
  },
] as const;

export function getIdeaDomainMeta(value?: string | null): IdeaDomainMeta {
  const clean = (value || '').trim();
  return (
    IDEA_DOMAINS.find((d) => d.id === clean || d.label === clean) || IDEA_DOMAINS[5]
  );
}

export const IDEA_REQUIREMENTS: ReadonlyArray<{
  id: IdeaRequirementId;
  label: string;
}> = [
  { id: 'budget', label: 'ميزانية' },
  { id: 'team', label: 'فريق' },
  { id: 'tools', label: 'أدوات' },
  { id: 'tech_support', label: 'دعم تقني' },
  { id: 'external_collab', label: 'تعاون خارجي' },
  { id: 'venue', label: 'مكان' },
  { id: 'other', label: 'أخرى' },
] as const;

export function getIdeaRequirementLabel(value: string): string {
  const found = IDEA_REQUIREMENTS.find((r) => r.id === value || r.label === value);
  return found ? found.label : value;
}

export const IDEA_EVAL_CRITERIA: ReadonlyArray<{
  id: IdeaEvalCriterionId;
  label: string;
  hint: string;
}> = [
  {
    id: 'clarity',
    label: 'وضوح الفكرة واكتمالها',
    hint: 'مدى وضوح الهدف والوصف وتفاصيل التنفيذ',
  },
  {
    id: 'creativity',
    label: 'الإبداع والابتكار',
    hint: 'جدة الفكرة وتميزها عن الحلول التقليدية',
  },
  {
    id: 'importance',
    label: 'أهمية الفكرة والحاجة إليها',
    hint: 'مدى معالجتها لحاجة فعلية أو أولوية قائمة',
  },
  {
    id: 'impact',
    label: 'القيمة المضافة والأثر المتوقع',
    hint: 'حجم الفائدة العائدة على الفريق أو الجمهور',
  },
  {
    id: 'feasibility',
    label: 'قابلية التنفيذ',
    hint: 'واقعية المتطلبات والمدة والموارد المتاحة',
  },
] as const;

export const IDEA_MAX_EVAL_SCORE = IDEA_EVAL_CRITERIA.length * 5; // 25

export interface IdeaDecisionMeta {
  id: IdeaDecisionId;
  label: string;
  legacyStatus: IdeaStatus;
  badgeClass: string;
  activeClass: string;
}

export const IDEA_ADMIN_DECISIONS: readonly IdeaDecisionMeta[] = [
  {
    id: 'approved_initial',
    label: 'مقبولة ومعتمدة مبدئياً',
    legacyStatus: 'approved',
    badgeClass: 'border-emerald-500/45 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300',
    activeClass: 'border-emerald-600 bg-emerald-500/12',
  },
  {
    id: 'approved_with_edits',
    label: 'مقبولة مع تعديلات',
    legacyStatus: 'approved',
    badgeClass: 'border-teal-500/45 bg-teal-500/12 text-teal-700 dark:text-teal-300',
    activeClass: 'border-teal-600 bg-teal-500/12',
  },
  {
    id: 'return_for_dev',
    label: 'تعاد للتطوير',
    legacyStatus: 'reviewing',
    badgeClass: 'border-amber-500/45 bg-amber-500/12 text-amber-800 dark:text-amber-300',
    activeClass: 'border-amber-600 bg-amber-500/12',
  },
  {
    id: 'deferred',
    label: 'مؤجلة',
    legacyStatus: 'reviewing',
    badgeClass: 'border-sky-500/45 bg-sky-500/12 text-sky-700 dark:text-sky-300',
    activeClass: 'border-sky-600 bg-sky-500/12',
  },
  {
    id: 'rejected',
    label: 'غير معتمدة',
    legacyStatus: 'rejected',
    badgeClass: 'border-[#630404]/50 bg-[#630404]/12 text-[#8A0B0B] dark:text-red-300',
    activeClass: 'border-[#630404] bg-[#630404]/12',
  },
] as const;

export function getIdeaDecisionMeta(value?: string | null): IdeaDecisionMeta | null {
  const clean = (value || '').trim();
  if (!clean) return null;
  return IDEA_ADMIN_DECISIONS.find((d) => d.id === clean || d.label === clean) || null;
}
