import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Lightbulb, Send, X } from 'lucide-react';
import { IDEA_CATEGORIES } from '../config/ideaFormFields';
import { ideaCategoryLabel, pickText, useLang } from '../lib/i18n';
import { suggestIdeaSchema } from '../lib/validation';
import type { IdeaCategoryId } from '../types/sagb';

interface SuggestIdeaModalProps {
  open: boolean;
  onClose: () => void;
  onSubmit: (payload: {
    title: string;
    description: string;
    category: IdeaCategoryId;
  }) => Promise<boolean>;
}

const IDEA_DRAFT_KEY = 'sagb_idea_draft_v1';

interface StoredIdeaDraft {
  title: string;
  description: string;
  category: IdeaCategoryId | '';
}

function readIdeaDraft(): StoredIdeaDraft {
  if (typeof window === 'undefined') {
    return { title: '', description: '', category: '' };
  }
  try {
    const raw = window.localStorage.getItem(IDEA_DRAFT_KEY);
    if (!raw) return { title: '', description: '', category: '' };
    const parsed = JSON.parse(raw) as Partial<StoredIdeaDraft>;
    const validCat = IDEA_CATEGORIES.some((c) => c.id === parsed.category)
      ? (parsed.category as IdeaCategoryId)
      : '';
    return {
      title: typeof parsed.title === 'string' ? parsed.title : '',
      description: typeof parsed.description === 'string' ? parsed.description : '',
      category: validCat,
    };
  } catch {
    return { title: '', description: '', category: '' };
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
  onClose,
  onSubmit,
}) => {
  const [title, setTitle] = useState(() => readIdeaDraft().title);
  const [description, setDescription] = useState(() => readIdeaDraft().description);
  const [category, setCategory] = useState<IdeaCategoryId | ''>(() => readIdeaDraft().category);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitFailed, setSubmitFailed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const lang = useLang();
  const isEn = lang === 'en';
  const submittingRef = useRef(false);
  const titleInputRef = useRef<HTMLInputElement | null>(null);

  // Persist draft locally so long ideas are never lost on failure, close, or reload
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      if (!title && !description && !category) {
        window.localStorage.removeItem(IDEA_DRAFT_KEY);
      } else {
        const draft: StoredIdeaDraft = { title, description, category };
        window.localStorage.setItem(IDEA_DRAFT_KEY, JSON.stringify(draft));
      }
    } catch {
      // Ignore storage quota errors
    }
  }, [title, description, category]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submittingRef.current) {
        onClose();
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
  }, [open, onClose]);

  const closeKeepingDraft = () => {
    if (submittingRef.current) return;
    setFieldErrors({});
    setSubmitFailed(false);
    onClose();
  };

  const handleClearDraft = () => {
    if (submittingRef.current) return;
    setTitle('');
    setDescription('');
    setCategory('');
    setFieldErrors({});
    setSubmitFailed(false);
    clearIdeaDraft();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current) return;

    const parsed = suggestIdeaSchema.safeParse({
      title: title.trim(),
      description: description.trim(),
      category,
    });

    if (!parsed.success) {
      const nextErrors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] || 'form');
        if (!nextErrors[key]) nextErrors[key] = issue.message;
      }
      setFieldErrors(nextErrors);
      setSubmitFailed(false);
      return;
    }

    setFieldErrors({});
    setSubmitFailed(false);
    submittingRef.current = true;
    setSubmitting(true);
    try {
      const ok = await onSubmit(parsed.data);
      if (ok) {
        setTitle('');
        setDescription('');
        setCategory('');
        setFieldErrors({});
        setSubmitFailed(false);
        clearIdeaDraft();
        onClose();
      } else {
        setSubmitFailed(true);
      }
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const hasDraft = Boolean(title.trim() || description.trim() || category);

  return (
    <AnimatePresence>
      {open && (
        <div
          dir={isEn ? 'ltr' : 'rtl'}
          role="dialog"
          aria-modal="true"
          aria-labelledby="suggest-idea-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 overflow-y-auto"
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
            initial={{ opacity: 0, scale: 0.94, y: 18 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 10 }}
            transition={{ type: 'spring', stiffness: 420, damping: 32 }}
            onClick={(e) => e.stopPropagation()}
            className="relative z-10 w-full max-w-xl rounded-2xl sagb-modal-surface shadow-2xl overflow-hidden my-auto"
          >
            <div className="h-1.5 bg-gradient-to-l from-[#8A0B0B] via-[#630404] to-[#3F0202]" />

            <div className="px-6 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#630404] text-white flex items-center justify-center shrink-0 shadow-lg shadow-[#630404]/35 sagb-float">
                  <Lightbulb className="w-5 h-5 text-white" />
                </div>
                <div>
                  <h2
                    id="suggest-idea-modal-title"
                    className="text-lg font-extrabold text-[var(--text)] leading-tight"
                  >
                    {pickText(lang, 'اقترح فكرة', 'Suggest an Idea')}
                  </h2>
                  <p className="text-xs text-[var(--text)] opacity-70">
                    {pickText(
                      lang,
                      'شارك فكرتك الإبداعية ليطّلع عليها ويقيّمها فريق قسم الأفكار.',
                      'Share your creative idea for the Ideas department team to review and rate.'
                    )}
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="إغلاق نافذة اقتراح فكرة"
                disabled={submitting}
                onClick={closeKeepingDraft}
                className="p-2 rounded-xl text-[var(--text)] opacity-70 hover:opacity-100 hover:bg-[var(--hover-bg)] transition-colors cursor-pointer disabled:opacity-40"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSubmit(e)} noValidate className="p-6 space-y-5">
              {/* Idea Title */}
              <div>
                <label
                  htmlFor="suggest-idea-title"
                  className="block text-sm font-extrabold text-[var(--text)] mb-1.5"
                >
                  {pickText(lang, 'عنوان الفكرة', 'Idea Title')}{' '}
                  <span className="text-[#630404]">*</span>
                </label>
                <input
                  ref={titleInputRef}
                  id="suggest-idea-title"
                  type="text"
                  value={title}
                  onChange={(e) => {
                    setTitle(e.target.value);
                    if (fieldErrors.title) {
                      setFieldErrors((prev) => ({ ...prev, title: '' }));
                    }
                  }}
                  maxLength={140}
                  placeholder={pickText(
                    lang,
                    'مثال: حملة تفاعلية قصيرة لإطلاق الموسم الجديد',
                    'e.g. Short interactive campaign for the new season launch'
                  )}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border)] text-sm font-semibold focus:border-[#630404] focus:outline-none transition-colors"
                />
                <div className="mt-1 flex items-center justify-between gap-2">
                  {fieldErrors.title ? (
                    <p role="alert" className="text-xs font-bold text-[#630404]">
                      {fieldErrors.title}
                    </p>
                  ) : (
                    <span className="text-[11px] text-[var(--text)] opacity-65">
                      {pickText(
                        lang,
                        'عنوان واضح ومباشر يعبّر عن جوهر الفكرة.',
                        'A clear, concise title that captures the core idea.'
                      )}
                    </span>
                  )}
                  <span className="text-[11px] text-[var(--text)] opacity-65 tabular-nums">
                    {title.length}/140
                  </span>
                </div>
              </div>

              {/* Idea Description */}
              <div>
                <label
                  htmlFor="suggest-idea-description"
                  className="block text-sm font-extrabold text-[var(--text)] mb-1.5"
                >
                  {pickText(lang, 'شرح الفكرة', 'Idea Description')}{' '}
                  <span className="text-[#630404]">*</span>
                </label>
                <textarea
                  id="suggest-idea-description"
                  rows={4}
                  value={description}
                  onChange={(e) => {
                    setDescription(e.target.value);
                    if (fieldErrors.description) {
                      setFieldErrors((prev) => ({ ...prev, description: '' }));
                    }
                  }}
                  maxLength={2500}
                  placeholder={pickText(
                    lang,
                    'اشرح تفاصيل الفكرة، طريقة تنفيذها، والقيمة المتوقعة للجمهور أو العميل...',
                    'Describe the idea details, execution plan, and expected value for the audience or client...'
                  )}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border)] text-sm focus:border-[#630404] focus:outline-none resize-y transition-colors leading-relaxed"
                />
                <div className="mt-1 flex items-center justify-between gap-2">
                  {fieldErrors.description ? (
                    <p role="alert" className="text-xs font-bold text-[#630404]">
                      {fieldErrors.description}
                    </p>
                  ) : (
                    <span className="text-[11px] text-[var(--text)] opacity-65">
                      {pickText(
                        lang,
                        '10 أحرف على الأقل لضمان وضوح الفكرة عند التقييم.',
                        'At least 10 characters so reviewers can evaluate it clearly.'
                      )}
                    </span>
                  )}
                  <span className="text-[11px] text-[var(--text)] opacity-65 tabular-nums">
                    {description.length}/2500
                  </span>
                </div>
              </div>

              {/* Idea Category — 4 Exact Radio Options */}
              <fieldset>
                <legend className="block text-sm font-extrabold text-[var(--text)] mb-2">
                  {pickText(lang, 'نوع الفكرة', 'Idea Category')}{' '}
                  <span className="text-[#630404]">*</span>
                </legend>
                <div className="grid sm:grid-cols-2 gap-2.5">
                  {IDEA_CATEGORIES.map((cat) => {
                    const selected = category === cat.id;
                    return (
                      <motion.label
                        key={cat.id}
                        whileHover={{ y: -1 }}
                        whileTap={{ scale: 0.985 }}
                        className={`flex items-center gap-3 px-3.5 py-3 rounded-xl border-2 transition-colors cursor-pointer select-none ${
                          selected
                            ? 'bg-[#630404]/12 border-[#630404] text-[var(--text)] shadow-sm shadow-[#630404]/20'
                            : 'border-[var(--border)] text-[var(--text)] hover:border-[#630404]/60'
                        }`}
                      >
                        <input
                          type="radio"
                          name="idea-category"
                          value={cat.id}
                          checked={selected}
                          onChange={() => {
                            setCategory(cat.id);
                            if (fieldErrors.category) {
                              setFieldErrors((prev) => ({ ...prev, category: '' }));
                            }
                          }}
                          className="sr-only"
                        />
                        <span
                          aria-hidden="true"
                          className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 transition-colors ${
                            selected ? 'border-[#630404]' : 'border-[var(--border)]'
                          }`}
                        >
                          {selected && (
                            <motion.span
                              initial={{ scale: 0 }}
                              animate={{ scale: 1 }}
                              transition={{ type: 'spring', stiffness: 500, damping: 25 }}
                              className="w-2 h-2 rounded-full bg-[#630404]"
                            />
                          )}
                        </span>
                        <span className="text-sm font-bold leading-none text-[var(--text)]">
                          {ideaCategoryLabel(cat.id, lang, cat.label)}
                        </span>
                      </motion.label>
                    );
                  })}
                </div>
                {fieldErrors.category && (
                  <p role="alert" className="text-xs font-bold text-[#630404] mt-1.5">
                    {fieldErrors.category}
                  </p>
                )}
              </fieldset>

              {submitFailed && (
                <div
                  role="alert"
                  className="p-3 rounded-xl border border-[#630404]/45 bg-[#630404]/10 text-xs font-bold text-[#630404]"
                >
                  {pickText(
                    lang,
                    'لم يتم نشر الفكرة بعد، لكن مسودتك محفوظة بالكامل ولن تضيع. يمكنك تعديل البيانات أو إعادة المحاولة.',
                    'Your idea could not be published yet, but your full draft is safely saved. Please retry.'
                  )}
                </div>
              )}

              {fieldErrors.form && (
                <p role="alert" className="text-xs font-bold text-[#630404]">
                  {fieldErrors.form}
                </p>
              )}

              {/* Actions */}
              <div className="pt-3 border-t border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-3">
                <div>
                  {hasDraft && (
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={handleClearDraft}
                      className="text-xs font-semibold text-[var(--text)] opacity-60 hover:opacity-100 hover:underline cursor-pointer disabled:opacity-30"
                    >
                      {pickText(lang, 'مسح المسودة', 'Clear draft')}
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={closeKeepingDraft}
                    className="sagb-btn-white px-4 py-2.5 rounded-xl text-sm font-bold cursor-pointer disabled:opacity-40"
                  >
                    {pickText(lang, 'إغلاق', 'Close')}
                  </button>
                <motion.button
                  type="submit"
                  disabled={submitting}
                  whileHover={{ y: -1, scale: 1.02 }}
                  whileTap={{ scale: 0.96 }}
                  className="sagb-btn-red sagb-btn-sheen sagb-cta-glow sagb-act-send inline-flex items-center gap-2 px-6 py-2.5 rounded-xl disabled:opacity-60 disabled:cursor-not-allowed text-sm font-extrabold cursor-pointer min-w-[116px] justify-center"
                >
                  <Send className="w-4 h-4" />
                  <span>
                    {submitting
                      ? pickText(lang, 'جارٍ النشر...', 'Publishing...')
                      : pickText(lang, 'نشر', 'Publish')}
                  </span>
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
