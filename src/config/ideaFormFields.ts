import type { IdeaFormFieldConfig } from '../types/sagb';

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
    label: 'القسم أو النوع',
    placeholder: 'اختر تصنيف الفكرة',
    type: 'select',
    required: true,
    minLength: 2,
    maxLength: 60,
    options: [
      { value: 'حملة إعلانية', label: 'حملة إعلانية' },
      { value: 'محتوى رقمي', label: 'محتوى رقمي' },
      { value: 'هوية بصرية', label: 'هوية بصرية' },
      { value: 'تجربة تفاعلية', label: 'تجربة تفاعلية' },
      { value: 'إنتاج مرئي', label: 'إنتاج مرئي' },
      { value: 'شراكات ورعايات', label: 'شراكات ورعايات' },
    ],
    showInPdf: true,
  },
  {
    id: 'description',
    label: 'وصف الفكرة',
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
