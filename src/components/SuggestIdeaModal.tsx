import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  BookmarkPlus,
  Calendar,
  Check,
  Info,
  Lightbulb,
  Link2,
  Send,
  Sparkles,
  Tag,
  User,
  Wrench,
  X,
} from 'lucide-react';
import {
  getIdeaDomainMeta,
  IDEA_CATEGORIES,
  IDEA_DOMAINS,
  IDEA_REQUIREMENTS,
  normalizeIdeaCategory,
} from '../config/ideaFormFields';
import { hasDraftContent } from '../lib/ideaDrafts';
import { getTodayIsoDate } from '../lib/ideaForms';
import { quickIdeaSubmissionSchema } from '../lib/validation';
import type {
  IdeaCategoryId,
  IdeaDomainId,
  IdeaDraft,
  IdeaRequirementId,
} from '../types/sagb';

export interface QuickIdeaFormSubmitPayload {
  draftId?: string;
  submitterName: string;
  submittedDate: string;
  title: string;
  category: IdeaCategoryId;
  domain: IdeaDomainId;
  description: string;
  goalAndAudience: string;
  executionSummary: string;
  requirements: IdeaRequirementId[];
  estimatedDuration: string;
  uniqueValue: string;
  attachmentsOrNotes: string;
}

export interface IdeaDraftSaveInput {
  id?: string;
  title: string;
  category: IdeaCategoryId | '';
  description: string;
  goal: string;
  submitterName: string;
  domain: IdeaDomainId | '';
  executionSummary: string;
  requirements: IdeaRequirementId[];
  estimatedDuration: string;
  uniqueValue: string;
  attachmentsOrNotes: string;
}

interface SuggestIdeaModalProps {
  open: boolean;
  defaultSubmitterName?: string;
  initialDraft?: IdeaDraft | null;
  onClose: () => void;
  onSubmit: (payload: QuickIdeaFormSubmitPayload) => Promise<boolean>;
  onSaveDraft?: (
    input: IdeaDraftSaveInput,
    opts?: { silent?: boolean }
  ) => Promise<IdeaDraft | null>;
}

const IDEA_DRAFT_KEY = 'sagb_idea_draft_v2';

interface StoredQuickDraft {
  submitterName: string;
  title: string;
  category: IdeaCategoryId | '';
  domain: IdeaDomainId | '';
  description: string;
  goalAndAudience: string;
  executionSummary: string;
  requirements: IdeaRequirementId[];
  estimatedDuration: string;
  uniqueValue: string;
  attachmentsOrNotes: string;
}

function emptyDraft(defaultName = ''): StoredQuickDraft {
  return {
    submitterName: defaultName,
    title: '',
    category: '',
    domain: '',
    description: '',
    goalAndAudience: '',
    executionSummary: '',
    requirements: [],
    estimatedDuration: '',
    uniqueValue: '',
    attachmentsOrNotes: '',
  };
}

function readIdeaDraft(defaultName = ''): StoredQuickDraft {
  if (typeof window === 'undefined') return emptyDraft(defaultName);
  try {
    const raw = window.localStorage.getItem(IDEA_DRAFT_KEY);
    if (!raw) return emptyDraft(defaultName);
    const parsed = JSON.parse(raw) as Partial<StoredQuickDraft>;
    const validDomain = IDEA_DOMAINS.some((d) => d.id === parsed.domain)
      ? (parsed.domain as IdeaDomainId)
      : '';
    const validReqs = Array.isArray(parsed.requirements)
      ? parsed.requirements.filter((r): r is IdeaRequirementId =>
          IDEA_REQUIREMENTS.some((item) => item.id === r)
        )
      : [];
    return {
      submitterName:
        typeof parsed.submitterName === 'string' && parsed.submitterName.trim()
          ? parsed.submitterName
          : defaultName,
      title: typeof parsed.title === 'string' ? parsed.title : '',
      category: normalizeIdeaCategory(typeof parsed.category === 'string' ? parsed.category : ''),
      domain: validDomain,
      description: typeof parsed.description === 'string' ? parsed.description : '',
      goalAndAudience: typeof parsed.goalAndAudience === 'string' ? parsed.goalAndAudience : '',
      executionSummary: typeof parsed.executionSummary === 'string' ? parsed.executionSummary : '',
      requirements: validReqs,
      estimatedDuration:
        typeof parsed.estimatedDuration === 'string' ? parsed.estimatedDuration : '',
      uniqueValue: typeof parsed.uniqueValue === 'string' ? parsed.uniqueValue : '',
      attachmentsOrNotes:
        typeof parsed.attachmentsOrNotes === 'string' ? parsed.attachmentsOrNotes : '',
    };
  } catch {
    return emptyDraft(defaultName);
  }
}

function clearIdeaDraft(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(IDEA_DRAFT_KEY);
  } catch {
    // Ignore storage errors
  }
}

export const SuggestIdeaModal: React.FC<SuggestIdeaModalProps> = ({
  open,
  defaultSubmitterName = '',
  initialDraft = null,
  onClose,
  onSubmit,
  onSaveDraft,
}) => {
  const [form, setForm] = useState<StoredQuickDraft>(() => readIdeaDraft(defaultSubmitterName));
  const [activeDraftId, setActiveDraftId] = useState<string | undefined>(undefined);
  const [categoryTouched, setCategoryTouched] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitFailed, setSubmitFailed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);
  const submittingRef = useRef(false);
  const titleInputRef = useRef<HTMLInputElement | null>(null);
  const dirtyRef = useRef(false);

  const submittedDate = useMemo(() => getTodayIsoDate(), [open]);

  // Load selected draft from the visible Drafts tab when opening
  useEffect(() => {
    if (!open) return;
    if (initialDraft) {
      setActiveDraftId(initialDraft.id);
      setCategoryTouched(Boolean(initialDraft.category));
      setForm({
        submitterName: initialDraft.submitterName || defaultSubmitterName,
        title: initialDraft.title || '',
        category: normalizeIdeaCategory(initialDraft.category),
        domain: initialDraft.domain || '',
        description: initialDraft.description || '',
        goalAndAudience: initialDraft.goal || '',
        executionSummary: initialDraft.executionSummary || '',
        requirements: Array.isArray(initialDraft.requirements) ? initialDraft.requirements : [],
        estimatedDuration: initialDraft.estimatedDuration || '',
        uniqueValue: initialDraft.uniqueValue || '',
        attachmentsOrNotes: initialDraft.attachmentsOrNotes || '',
      });
      dirtyRef.current = false;
      setFieldErrors({});
      setSubmitFailed(false);
      return;
    }
    setActiveDraftId(undefined);
    setCategoryTouched(false);
    setForm((prev) =>
      prev.submitterName.trim() ? prev : { ...prev, submitterName: defaultSubmitterName }
    );
    dirtyRef.current = false;
  }, [open, initialDraft, defaultSubmitterName]);

  // Persist backup draft locally so users never lose long entries
  useEffect(() => {
    if (typeof window === 'undefined' || activeDraftId) return;
    const hasContent = hasDraftContent({
      title: form.title,
      category: form.category,
      description: form.description,
      goal: form.goalAndAudience,
      domain: form.domain,
      executionSummary: form.executionSummary,
      requirements: form.requirements,
      estimatedDuration: form.estimatedDuration,
      uniqueValue: form.uniqueValue,
      attachmentsOrNotes: form.attachmentsOrNotes,
    });
    try {
      if (!hasContent) {
        window.localStorage.removeItem(IDEA_DRAFT_KEY);
      } else {
        window.localStorage.setItem(IDEA_DRAFT_KEY, JSON.stringify(form));
      }
    } catch {
      // Ignore storage quota errors
    }
  }, [form, activeDraftId]);

  const toDraftInput = (draftIdOverride?: string): IdeaDraftSaveInput => ({
    id: draftIdOverride ?? activeDraftId,
    title: form.title,
    category: form.category,
    description: form.description,
    goal: form.goalAndAudience,
    submitterName: form.submitterName,
    domain: form.domain,
    executionSummary: form.executionSummary,
    requirements: form.requirements,
    estimatedDuration: form.estimatedDuration,
    uniqueValue: form.uniqueValue,
    attachmentsOrNotes: form.attachmentsOrNotes,
  });

  const hasDraft = hasDraftContent({
    title: form.title,
    category: form.category,
    description: form.description,
    goal: form.goalAndAudience,
    domain: form.domain,
    executionSummary: form.executionSummary,
    requirements: form.requirements,
    estimatedDuration: form.estimatedDuration,
    uniqueValue: form.uniqueValue,
    attachmentsOrNotes: form.attachmentsOrNotes,
  });

  const closeKeepingDraft = async () => {
    if (submittingRef.current) return;
    if (onSaveDraft && hasDraft && dirtyRef.current) {
      try {
        await onSaveDraft(toDraftInput(), { silent: true });
      } catch {
        // Never block modal close if backup fails
      }
    }
    dirtyRef.current = false;
    setFieldErrors({});
    setSubmitFailed(false);
    onClose();
  };

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submittingRef.current) {
        void closeKeepingDraft();
      }
    };
    window.addEventListener('keydown', handleKey);
    const timer = window.setTimeout(() => {
      titleInputRef.current?.focus();
    }, 60);
    return () => {
      window.removeEventListener('keydown', handleKey);
      window.clearTimeout(timer);
    };
  }, [open, hasDraft, form, activeDraftId]);

  const setField = <K extends keyof StoredQuickDraft>(key: K, value: StoredQuickDraft[K]) => {
    dirtyRef.current = true;
    setForm((prev) => {
      const next: StoredQuickDraft = { ...prev, [key]: value };
      if (key === 'domain' && value && !categoryTouched && !prev.category) {
        next.category = getIdeaDomainMeta(String(value)).legacyCategory;
      }
      return next;
    });
    if (key === 'category') {
      setCategoryTouched(true);
    }
    if (fieldErrors[key]) {
      setFieldErrors((prev) => ({ ...prev, [key]: '' }));
    }
  };

  const toggleRequirement = (reqId: IdeaRequirementId) => {
    dirtyRef.current = true;
    setForm((prev) => {
      const exists = prev.requirements.includes(reqId);
      const next = exists
        ? prev.requirements.filter((r) => r !== reqId)
        : [...prev.requirements, reqId];
      return { ...prev, requirements: next };
    });
    if (fieldErrors.requirements) {
      setFieldErrors((prev) => ({ ...prev, requirements: '' }));
    }
  };

  const handleClearDraft = () => {
    if (submittingRef.current) return;
    dirtyRef.current = false;
    setActiveDraftId(undefined);
    setCategoryTouched(false);
    setForm(emptyDraft(defaultSubmitterName));
    setFieldErrors({});
    setSubmitFailed(false);
    clearIdeaDraft();
  };

  const handleSaveDraftClick = async () => {
    if (submittingRef.current || !onSaveDraft) return;
    if (!hasDraft) {
      setFieldErrors({
        form: 'أدخل عنواناً أو وصفاً أو اختر تصنيفاً على الأقل لحفظ المسودة.',
      });
      return;
    }
    setFieldErrors({});
    setSubmitFailed(false);
    submittingRef.current = true;
    setSavingDraft(true);
    try {
      const saved = await onSaveDraft(toDraftInput(), { silent: false });
      if (saved) {
        setActiveDraftId(saved.id);
        dirtyRef.current = false;
        clearIdeaDraft();
        onClose();
      }
    } finally {
      submittingRef.current = false;
      setSavingDraft(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current) return;

    const resolvedCategory =
      normalizeIdeaCategory(form.category) ||
      (form.domain ? getIdeaDomainMeta(form.domain).legacyCategory : '');

    const parsed = quickIdeaSubmissionSchema.safeParse({
      submitterName: form.submitterName,
      title: form.title,
      domain: form.domain,
      description: form.description,
      goalAndAudience: form.goalAndAudience,
      executionSummary: form.executionSummary,
      requirements: form.requirements,
      estimatedDuration: form.estimatedDuration,
      uniqueValue: form.uniqueValue,
      attachmentsOrNotes: form.attachmentsOrNotes,
    });

    const nextErrors: Record<string, string> = {};
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] || 'form');
        if (!nextErrors[key]) nextErrors[key] = issue.message;
      }
    }
    if (!resolvedCategory) {
      nextErrors.category = 'اختر تصنيف الفكرة من التصنيفات المعتمدة.';
    }
    if (Object.keys(nextErrors).length > 0 || !parsed.success || !resolvedCategory) {
      setFieldErrors(nextErrors);
      setSubmitFailed(false);
      return;
    }

    setFieldErrors({});
    setSubmitFailed(false);
    submittingRef.current = true;
    setSubmitting(true);
    try {
      const ok = await onSubmit({
        ...parsed.data,
        draftId: activeDraftId,
        category: resolvedCategory,
        submittedDate,
      });
      if (ok) {
        dirtyRef.current = false;
        setActiveDraftId(undefined);
        setCategoryTouched(false);
        setForm(emptyDraft(defaultSubmitterName));
        setFieldErrors({});
        setSubmitFailed(false);
        clearIdeaDraft();
        onClose();
      } else {
        setSubmitFailed(true);
        if (onSaveDraft && hasDraft) {
          const backup = await onSaveDraft(toDraftInput(), { silent: true });
          if (backup) {
            setActiveDraftId(backup.id);
            dirtyRef.current = false;
          }
        }
      }
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const inputClass =
    'w-full px-3.5 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] text-sm font-medium focus:border-[#630404] focus:outline-none transition-colors';

  const errorText = (key: string) =>
    fieldErrors[key] ? (
      <p role="alert" className="mt-1 text-xs font-bold text-[#8A0B0B] dark:text-red-400">
        {fieldErrors[key]}
      </p>
    ) : null;

  return (
    <AnimatePresence>
      {open && (
        <div
          dir="rtl"
          role="dialog"
          aria-modal="true"
          aria-labelledby="quick-idea-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={closeKeepingDraft}
            className="fixed inset-0 bg-black/75 backdrop-blur-md"
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 18 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 10 }}
            transition={{ type: 'spring', stiffness: 420, damping: 32 }}
            onClick={(e) => e.stopPropagation()}
            className="relative z-10 w-full max-w-2xl max-h-[92vh] flex flex-col rounded-2xl sagb-modal-surface shadow-2xl overflow-hidden my-auto"
          >
            {/* Top Maroon Identity Bar */}
            <div className="h-1.5 shrink-0 bg-gradient-to-l from-[#8A0B0B] via-[#630404] to-[#3F0202]" />

            {/* Sticky Header */}
            <div className="shrink-0 px-5 sm:px-6 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-[#630404] text-white flex items-center justify-center shrink-0 shadow-lg shadow-[#630404]/30">
                  <Lightbulb className="w-5 h-5 text-white" />
                </div>
                <div className="min-w-0">
                  <h2
                    id="quick-idea-modal-title"
                    className="text-base sm:text-lg font-extrabold text-[var(--text)] leading-tight"
                  >
                    نموذج تقديم فكرة سريعة
                  </h2>
                  <p className="text-xs font-semibold text-[var(--text)] opacity-70 truncate">
                    قسم الأفكار – ساجب | فريق TNT
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="إغلاق نموذج تقديم الفكرة"
                disabled={submitting}
                onClick={closeKeepingDraft}
                className="p-2 rounded-xl text-[var(--text)] opacity-70 hover:opacity-100 hover:bg-[var(--hover-bg)] transition-colors cursor-pointer disabled:opacity-40"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Single-page Scrollable Form */}
            <form
              onSubmit={(e) => void handleSubmit(e)}
              noValidate
              className="flex-1 overflow-y-auto px-5 sm:px-6 py-5 space-y-6"
            >
              {/* 1. البيانات الأساسية */}
              <section className="space-y-3.5">
                <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-[var(--border-subtle)]">
                  <h3 className="inline-flex items-center gap-2 text-sm font-extrabold text-[var(--text)]">
                    <span className="w-6 h-6 rounded-lg bg-[#630404]/12 border border-[#630404]/35 text-[#630404] dark:text-red-300 flex items-center justify-center">
                      <User className="w-3.5 h-3.5" />
                    </span>
                    <span>البيانات الأساسية</span>
                  </h3>
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[var(--border)] bg-[var(--hover-bg)] text-[11px] font-bold text-[var(--text)] tabular-nums">
                    <Calendar className="w-3.5 h-3.5 text-[#630404] dark:text-red-300" />
                    <span>التاريخ: {submittedDate}</span>
                  </span>
                </div>

                <div>
                  <label
                    htmlFor="qi-submitter-name"
                    className="block text-xs font-extrabold text-[var(--text)] mb-1.5"
                  >
                    الاسم <span className="text-[#630404]">*</span>
                  </label>
                  <input
                    id="qi-submitter-name"
                    type="text"
                    value={form.submitterName}
                    onChange={(e) => setField('submitterName', e.target.value)}
                    maxLength={80}
                    placeholder="اسم مقدم الفكرة"
                    className={inputClass}
                  />
                  {errorText('submitterName')}
                </div>
              </section>

              {/* 2. التعريف بالفكرة */}
              <section className="space-y-3.5">
                <h3 className="inline-flex items-center gap-2 text-sm font-extrabold text-[var(--text)] pb-1.5 border-b border-[var(--border-subtle)] w-full">
                  <span className="w-6 h-6 rounded-lg bg-[#630404]/12 border border-[#630404]/35 text-[#630404] dark:text-red-300 flex items-center justify-center">
                    <Lightbulb className="w-3.5 h-3.5" />
                  </span>
                  <span>التعريف بالفكرة</span>
                </h3>

                <div>
                  <label
                    htmlFor="qi-title"
                    className="block text-xs font-extrabold text-[var(--text)] mb-1.5"
                  >
                    اسم الفكرة <span className="text-[#630404]">*</span>
                  </label>
                  <input
                    ref={titleInputRef}
                    id="qi-title"
                    type="text"
                    value={form.title}
                    onChange={(e) => setField('title', e.target.value)}
                    maxLength={140}
                    placeholder="اكتب عنواناً واضحاً ومختصراً للفكرة"
                    className={inputClass}
                  />
                  <div className="mt-1 flex items-center justify-between gap-2">
                    <div className="min-w-0">{errorText('title')}</div>
                    <span className="text-[11px] text-[var(--text)] opacity-60 tabular-nums shrink-0">
                      {form.title.length}/140
                    </span>
                  </div>
                </div>

                <fieldset>
                  <legend className="block text-xs font-extrabold text-[var(--text)] mb-2">
                    المجال <span className="text-[#630404]">*</span>
                  </legend>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {IDEA_DOMAINS.map((domain) => {
                      const selected = form.domain === domain.id;
                      return (
                        <label
                          key={domain.id}
                          className={`flex items-center gap-2 px-3 py-2.5 rounded-xl border-2 text-xs font-bold transition-colors cursor-pointer select-none ${
                            selected
                              ? 'bg-[#630404]/12 border-[#630404] text-[var(--text)]'
                              : 'border-[var(--border)] bg-[var(--surface)] text-[var(--text)] hover:border-[#630404]/60'
                          }`}
                        >
                          <input
                            type="radio"
                            name="idea-domain"
                            value={domain.id}
                            checked={selected}
                            onChange={() => setField('domain', domain.id)}
                            className="sr-only"
                          />
                          <span
                            aria-hidden="true"
                            className={`w-3.5 h-3.5 rounded-full border-2 flex items-center justify-center shrink-0 ${
                              selected ? 'border-[#630404]' : 'border-[var(--border)]'
                            }`}
                          >
                            {selected && <span className="w-1.5 h-1.5 rounded-full bg-[#630404]" />}
                          </span>
                          <span className="leading-snug">{domain.label}</span>
                        </label>
                      );
                    })}
                  </div>
                  {errorText('domain')}
                </fieldset>

                <fieldset>
                  <legend className="flex items-center gap-1.5 text-xs font-extrabold text-[var(--text)] mb-2">
                    <Tag className="w-3.5 h-3.5 text-[#630404] dark:text-red-300" />
                    <span>
                      تصنيف الفكرة <span className="text-[#630404]">*</span>
                    </span>
                  </legend>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {IDEA_CATEGORIES.map((cat) => {
                      const selected = form.category === cat.id;
                      return (
                        <label
                          key={cat.id}
                          className={`flex items-center gap-2 px-3 py-2.5 rounded-xl border-2 text-xs font-bold transition-colors cursor-pointer select-none ${
                            selected
                              ? 'bg-[#630404]/12 border-[#630404] text-[var(--text)]'
                              : 'border-[var(--border)] bg-[var(--surface)] text-[var(--text)] hover:border-[#630404]/60'
                          }`}
                        >
                          <input
                            type="radio"
                            name="idea-category"
                            value={cat.id}
                            checked={selected}
                            onChange={() => setField('category', cat.id)}
                            className="sr-only"
                          />
                          <span
                            aria-hidden="true"
                            className={`w-3.5 h-3.5 rounded-full border-2 flex items-center justify-center shrink-0 ${
                              selected ? 'border-[#630404]' : 'border-[var(--border)]'
                            }`}
                          >
                            {selected && <span className="w-1.5 h-1.5 rounded-full bg-[#630404]" />}
                          </span>
                          <span className="leading-snug">{cat.label}</span>
                        </label>
                      );
                    })}
                  </div>
                  {errorText('category')}
                </fieldset>

                <div>
                  <label
                    htmlFor="qi-description"
                    className="block text-xs font-extrabold text-[var(--text)] mb-1.5"
                  >
                    وصف الفكرة والمشكلة التي تعالجها <span className="text-[#630404]">*</span>
                  </label>
                  <textarea
                    id="qi-description"
                    rows={4}
                    value={form.description}
                    onChange={(e) => setField('description', e.target.value)}
                    maxLength={1200}
                    placeholder="اشرح الفكرة بوضوح مع توضيح المشكلة أو الحاجة التي تعالجها..."
                    className={`${inputClass} resize-y leading-relaxed`}
                  />
                  <div className="mt-1 flex items-center justify-between gap-2">
                    <div className="min-w-0">{errorText('description')}</div>
                    <span className="text-[11px] text-[var(--text)] opacity-60 tabular-nums shrink-0">
                      {form.description.length}/1200
                    </span>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="qi-goal-audience"
                    className="block text-xs font-extrabold text-[var(--text)] mb-1.5"
                  >
                    الهدف والفئة المستهدفة <span className="text-[#630404]">*</span>
                  </label>
                  <input
                    id="qi-goal-audience"
                    type="text"
                    value={form.goalAndAudience}
                    onChange={(e) => setField('goalAndAudience', e.target.value)}
                    maxLength={400}
                    placeholder="سطر مختصر يوضح الهدف الرئيسي ومن يستفيد من الفكرة"
                    className={inputClass}
                  />
                  {errorText('goalAndAudience')}
                </div>
              </section>

              {/* 3. التنفيذ */}
              <section className="space-y-3.5">
                <h3 className="inline-flex items-center gap-2 text-sm font-extrabold text-[var(--text)] pb-1.5 border-b border-[var(--border-subtle)] w-full">
                  <span className="w-6 h-6 rounded-lg bg-[#630404]/12 border border-[#630404]/35 text-[#630404] dark:text-red-300 flex items-center justify-center">
                    <Wrench className="w-3.5 h-3.5" />
                  </span>
                  <span>التنفيذ</span>
                </h3>

                <div>
                  <label
                    htmlFor="qi-execution"
                    className="block text-xs font-extrabold text-[var(--text)] mb-1.5"
                  >
                    طريقة التنفيذ بإيجاز <span className="text-[#630404]">*</span>
                  </label>
                  <textarea
                    id="qi-execution"
                    rows={2}
                    value={form.executionSummary}
                    onChange={(e) => setField('executionSummary', e.target.value)}
                    maxLength={500}
                    placeholder="الخطوات الأساسية المقترحة لتنفيذ الفكرة..."
                    className={`${inputClass} resize-y leading-relaxed`}
                  />
                  {errorText('executionSummary')}
                </div>

                <fieldset>
                  <legend className="block text-xs font-extrabold text-[var(--text)] mb-2">
                    المتطلبات الأساسية <span className="text-[#630404]">*</span>{' '}
                    <span className="font-medium opacity-65">(اختيار متعدد)</span>
                  </legend>
                  <div className="flex flex-wrap gap-2">
                    {IDEA_REQUIREMENTS.map((req) => {
                      const checked = form.requirements.includes(req.id);
                      return (
                        <button
                          key={req.id}
                          type="button"
                          aria-pressed={checked}
                          onClick={() => toggleRequirement(req.id)}
                          className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border-2 text-xs font-bold transition-colors cursor-pointer ${
                            checked
                              ? 'bg-[#630404] border-[#630404] text-white'
                              : 'border-[var(--border)] bg-[var(--surface)] text-[var(--text)] hover:border-[#630404]/60'
                          }`}
                        >
                          {checked && <Check className="w-3.5 h-3.5 text-white" />}
                          <span>{req.label}</span>
                        </button>
                      );
                    })}
                  </div>
                  {errorText('requirements')}
                </fieldset>

                <div>
                  <label
                    htmlFor="qi-duration"
                    className="block text-xs font-extrabold text-[var(--text)] mb-1.5"
                  >
                    المدة المتوقعة <span className="text-[#630404]">*</span>
                  </label>
                  <input
                    id="qi-duration"
                    type="text"
                    value={form.estimatedDuration}
                    onChange={(e) => setField('estimatedDuration', e.target.value)}
                    maxLength={100}
                    placeholder="مثال: أسبوعان / شهر / ربع سنة"
                    className={inputClass}
                  />
                  {errorText('estimatedDuration')}
                </div>
              </section>

              {/* 4. القيمة المضافة */}
              <section className="space-y-3">
                <h3 className="inline-flex items-center gap-2 text-sm font-extrabold text-[var(--text)] pb-1.5 border-b border-[var(--border-subtle)] w-full">
                  <span className="w-6 h-6 rounded-lg bg-[#630404]/12 border border-[#630404]/35 text-[#630404] dark:text-red-300 flex items-center justify-center">
                    <Sparkles className="w-3.5 h-3.5" />
                  </span>
                  <span>القيمة المضافة</span>
                </h3>
                <div>
                  <label
                    htmlFor="qi-unique-value"
                    className="block text-xs font-extrabold text-[var(--text)] mb-1.5"
                  >
                    ما الذي يميز هذه الفكرة عن غيرها؟ <span className="text-[#630404]">*</span>
                  </label>
                  <textarea
                    id="qi-unique-value"
                    rows={2}
                    value={form.uniqueValue}
                    onChange={(e) => setField('uniqueValue', e.target.value)}
                    maxLength={300}
                    placeholder="أبرز عنصر التميز أو الأثر المباشر الذي تقدمه الفكرة..."
                    className={`${inputClass} resize-y leading-relaxed`}
                  />
                  {errorText('uniqueValue')}
                </div>
              </section>

              {/* 5. المرفقات */}
              <section className="space-y-3">
                <h3 className="inline-flex items-center gap-2 text-sm font-extrabold text-[var(--text)] pb-1.5 border-b border-[var(--border-subtle)] w-full">
                  <span className="w-6 h-6 rounded-lg bg-[#630404]/12 border border-[#630404]/35 text-[#630404] dark:text-red-300 flex items-center justify-center">
                    <Link2 className="w-3.5 h-3.5" />
                  </span>
                  <span>المرفقات</span>
                </h3>
                <div>
                  <label
                    htmlFor="qi-attachments"
                    className="block text-xs font-extrabold text-[var(--text)] mb-1.5"
                  >
                    روابط أو ملاحظات إضافية{' '}
                    <span className="font-medium opacity-60">(اختياري)</span>
                  </label>
                  <input
                    id="qi-attachments"
                    type="text"
                    value={form.attachmentsOrNotes}
                    onChange={(e) => setField('attachmentsOrNotes', e.target.value)}
                    maxLength={300}
                    placeholder="رابط عرض / ملف مرجعي أو أي ملاحظة مختصرة"
                    className={inputClass}
                  />
                  {errorText('attachmentsOrNotes')}
                </div>
              </section>

              {/* Footer Notice */}
              <div className="flex items-start gap-2.5 p-3 rounded-xl border border-[var(--border)] bg-[var(--hover-bg)] text-xs font-semibold text-[var(--text)]">
                <Info className="w-4 h-4 text-[#630404] dark:text-red-300 shrink-0 mt-0.5" />
                <p className="leading-relaxed opacity-85">
                  تنويه: تقديم الفكرة يخضع للدراسة والتقييم من قِبل قسم الأفكار، ولا يعني الاعتماد أو
                  التنفيذ المباشر.
                </p>
              </div>

              {submitFailed && (
                <div
                  role="alert"
                  className="p-3 rounded-xl border border-[#630404]/45 bg-[#630404]/10 text-xs font-bold text-[#8A0B0B] dark:text-red-300"
                >
                  لم يتم نشر الفكرة بعد، ولكن تم حفظها تلقائياً في تبويب «المسودات» داخل قسم
                  الأفكار ولن تضيع. راجع رسالة الخطأ أعلاه ثم أعد المحاولة.
                </div>
              )}

              {errorText('form')}

              {/* Sticky-feel Actions */}
              <div className="pt-3 border-t border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-3">
                <div>
                  {hasDraft && (
                    <button
                      type="button"
                      disabled={submitting || savingDraft}
                      onClick={handleClearDraft}
                      className="text-xs font-bold text-[var(--text)] opacity-65 hover:opacity-100 hover:underline cursor-pointer disabled:opacity-30"
                    >
                      مسح الحقول
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={submitting || savingDraft}
                    onClick={() => void closeKeepingDraft()}
                    className="sagb-btn-white px-4 py-2.5 rounded-xl text-sm font-bold cursor-pointer disabled:opacity-40"
                  >
                    إغلاق
                  </button>
                  {onSaveDraft && (
                    <button
                      type="button"
                      disabled={submitting || savingDraft}
                      onClick={() => void handleSaveDraftClick()}
                      className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-[#630404]/45 bg-[#630404]/10 text-[#8A0B0B] dark:text-red-300 hover:bg-[#630404]/20 text-sm font-extrabold transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <BookmarkPlus className="w-4 h-4" />
                      <span>{savingDraft ? 'جارٍ الحفظ...' : 'حفظ كمسودة'}</span>
                    </button>
                  )}
                  <motion.button
                    type="submit"
                    disabled={submitting || savingDraft}
                    whileHover={{ y: -1, scale: 1.02 }}
                    whileTap={{ scale: 0.97 }}
                    className="sagb-btn-red sagb-btn-sheen sagb-cta-glow sagb-act-send inline-flex items-center gap-2 px-6 py-2.5 rounded-xl disabled:opacity-60 disabled:cursor-not-allowed text-sm font-extrabold cursor-pointer min-w-[132px] justify-center"
                  >
                    <Send className="w-4 h-4" />
                    <span>{submitting ? 'جارٍ الإرسال...' : 'إرسال الفكرة'}</span>
                  </motion.button>
                </div>
              </div>
            </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
