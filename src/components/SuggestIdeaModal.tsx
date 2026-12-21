import React, { useEffect, useRef, useState } from 'react';
import { Lightbulb, Send, X } from 'lucide-react';
import { IDEA_CATEGORIES } from '../config/ideaFormFields';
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

export const SuggestIdeaModal: React.FC<SuggestIdeaModalProps> = ({
  open,
  onClose,
  onSubmit,
}) => {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<IdeaCategoryId | ''>('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const titleInputRef = useRef<HTMLInputElement | null>(null);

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
    }, 40);
    return () => {
      window.removeEventListener('keydown', handleKey);
      window.clearTimeout(timer);
    };
  }, [open, onClose]);

  if (!open) return null;

  const resetAndClose = () => {
    if (submittingRef.current) return;
    setTitle('');
    setDescription('');
    setCategory('');
    setFieldErrors({});
    onClose();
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
      return;
    }

    setFieldErrors({});
    submittingRef.current = true;
    setSubmitting(true);
    try {
      const ok = await onSubmit(parsed.data);
      if (ok) {
        setTitle('');
        setDescription('');
        setCategory('');
        setFieldErrors({});
        onClose();
      }
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <div
      dir="rtl"
      role="dialog"
      aria-modal="true"
      aria-labelledby="suggest-idea-modal-title"
      onClick={resetAndClose}
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl rounded-2xl bg-[#14141A] border border-white/[0.1] shadow-2xl overflow-hidden my-auto"
      >
        <div className="h-1 bg-[#E50914]" />

        <div className="px-6 py-4 border-b border-white/[0.08] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-[#E50914]/15 border border-[#E50914]/35 flex items-center justify-center shrink-0">
              <Lightbulb className="w-4.5 h-4.5 text-[#FF1E2D]" />
            </div>
            <div>
              <h2
                id="suggest-idea-modal-title"
                className="text-lg font-extrabold text-white leading-tight"
              >
                اقترح فكرة
              </h2>
              <p className="text-xs text-[#A1A1AA]">
                شارك فكرتك الإبداعية ليطّلع عليها ويقيّمها فريق قسم الأفكار.
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="إغلاق نافذة اقتراح فكرة"
            disabled={submitting}
            onClick={resetAndClose}
            className="p-2 rounded-lg text-zinc-400 hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer disabled:opacity-40"
          >
            <X className="w-4.5 h-4.5" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} noValidate className="p-6 space-y-5">
          {/* Idea Title */}
          <div>
            <label
              htmlFor="suggest-idea-title"
              className="block text-sm font-bold text-white mb-1.5"
            >
              عنوان الفكرة <span className="text-[#FF1E2D]">*</span>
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
              placeholder="مثال: حملة تفاعلية قصيرة لإطلاق الموسم الجديد"
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#070709] border border-white/[0.12] text-sm text-white placeholder:text-zinc-500 focus:border-[#E50914] transition-colors"
            />
            <div className="mt-1 flex items-center justify-between gap-2">
              {fieldErrors.title ? (
                <p role="alert" className="text-xs font-semibold text-red-400">
                  {fieldErrors.title}
                </p>
              ) : (
                <span className="text-[11px] text-zinc-500">
                  عنوان واضح ومباشر يعبّر عن جوهر الفكرة.
                </span>
              )}
              <span className="text-[11px] text-zinc-500 tabular-nums">{title.length}/140</span>
            </div>
          </div>

          {/* Idea Description */}
          <div>
            <label
              htmlFor="suggest-idea-description"
              className="block text-sm font-bold text-white mb-1.5"
            >
              شرح الفكرة <span className="text-[#FF1E2D]">*</span>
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
              placeholder="اشرح تفاصيل الفكرة، طريقة تنفيذها، والقيمة المتوقعة للجمهور أو العميل..."
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#070709] border border-white/[0.12] text-sm text-white placeholder:text-zinc-500 focus:border-[#E50914] resize-y transition-colors leading-relaxed"
            />
            <div className="mt-1 flex items-center justify-between gap-2">
              {fieldErrors.description ? (
                <p role="alert" className="text-xs font-semibold text-red-400">
                  {fieldErrors.description}
                </p>
              ) : (
                <span className="text-[11px] text-zinc-500">
                  10 أحرف على الأقل لضمان وضوح الفكرة عند التقييم.
                </span>
              )}
              <span className="text-[11px] text-zinc-500 tabular-nums">
                {description.length}/2500
              </span>
            </div>
          </div>

          {/* Idea Category — 4 Exact Radio Options */}
          <fieldset>
            <legend className="block text-sm font-bold text-white mb-2">
              نوع الفكرة <span className="text-[#FF1E2D]">*</span>
            </legend>
            <div className="grid sm:grid-cols-2 gap-2.5">
              {IDEA_CATEGORIES.map((cat) => {
                const selected = category === cat.id;
                return (
                  <label
                    key={cat.id}
                    className={`flex items-center gap-3 px-3.5 py-3 rounded-xl border transition-colors cursor-pointer select-none ${
                      selected
                        ? 'bg-[#E50914]/15 border-[#E50914] text-white'
                        : 'bg-[#070709] border-white/[0.1] text-zinc-300 hover:border-white/[0.24]'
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
                        selected ? 'border-[#E50914]' : 'border-zinc-500'
                      }`}
                    >
                      {selected && <span className="w-2 h-2 rounded-full bg-[#E50914]" />}
                    </span>
                    <span className="text-sm font-bold leading-none">{cat.label}</span>
                  </label>
                );
              })}
            </div>
            {fieldErrors.category && (
              <p role="alert" className="text-xs font-semibold text-red-400 mt-1.5">
                {fieldErrors.category}
              </p>
            )}
          </fieldset>

          {fieldErrors.form && (
            <p role="alert" className="text-xs font-semibold text-red-400">
              {fieldErrors.form}
            </p>
          )}

          {/* Actions */}
          <div className="pt-2 border-t border-white/[0.08] flex items-center justify-end gap-3">
            <button
              type="button"
              disabled={submitting}
              onClick={resetAndClose}
              className="px-4 py-2.5 rounded-lg text-sm font-semibold text-zinc-400 hover:text-white transition-colors cursor-pointer disabled:opacity-40"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 px-6 py-2.5 rounded-lg bg-[#E50914] hover:bg-[#FF1E2D] disabled:opacity-60 disabled:cursor-not-allowed text-white text-sm font-extrabold sagb-cta-glow transition-colors cursor-pointer min-w-[110px] justify-center"
            >
              <Send className="w-4 h-4" />
              <span>{submitting ? 'جارٍ النشر...' : 'نشر'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
