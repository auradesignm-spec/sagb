import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Loader2, Pencil, Save, X } from 'lucide-react';
import { IDEA_CATEGORIES } from '../config/ideaFormFields';
import { ideaStatusLabel, pickText, useLang } from '../lib/i18n';
import { suggestIdeaSchema } from '../lib/validation';
import type { IdeaCategoryId, IdeaStatus, IdeaSubmission } from '../types/sagb';

export interface EditIdeaSaveInput {
  title: string;
  category: IdeaCategoryId;
  description: string;
  goal: string;
  status?: IdeaStatus;
  feedback?: string;
}

interface EditIdeaModalProps {
  idea: IdeaSubmission | null;
  canManageReview: boolean;
  onClose: () => void;
  onSave: (ideaId: string, input: EditIdeaSaveInput) => Promise<boolean>;
}

function normalizeCategory(raw: string): IdeaCategoryId {
  const match = IDEA_CATEGORIES.find((c) => c.id === raw || c.label === raw);
  return match ? match.id : 'marketing';
}

export const EditIdeaModal: React.FC<EditIdeaModalProps> = ({
  idea,
  canManageReview,
  onClose,
  onSave,
}) => {
  const lang = useLang();
  const isEn = lang === 'en';
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<IdeaCategoryId>('marketing');
  const [description, setDescription] = useState('');
  const [goal, setGoal] = useState('');
  const [status, setStatus] = useState<IdeaStatus>('new');
  const [feedback, setFeedback] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);

  useEffect(() => {
    if (!idea) return;
    setTitle(idea.title || '');
    setCategory(normalizeCategory(idea.category));
    setDescription(idea.description || '');
    setGoal(idea.goal || '');
    setStatus(idea.status || 'new');
    setFeedback(idea.feedback || '');
    setFieldErrors({});
  }, [idea]);

  useEffect(() => {
    if (!idea) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !savingRef.current) onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [idea, onClose]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!idea || savingRef.current) return;

    const parsed = suggestIdeaSchema.safeParse({
      title: title.trim(),
      category,
      description: description.trim(),
    });

    if (!parsed.success) {
      const errs: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] || 'form');
        if (!errs[key]) errs[key] = issue.message;
      }
      setFieldErrors(errs);
      return;
    }

    if (goal.trim().length > 600) {
      setFieldErrors({ goal: 'يجب ألا يتجاوز الهدف 600 حرف.' });
      return;
    }
    if (canManageReview && feedback.trim().length > 1200) {
      setFieldErrors({ feedback: 'يجب ألا تتجاوز ملاحظات المراجعة 1200 حرف.' });
      return;
    }

    setFieldErrors({});
    savingRef.current = true;
    setSaving(true);
    try {
      const payload: EditIdeaSaveInput = {
        title: parsed.data.title,
        category: parsed.data.category,
        description: parsed.data.description,
        goal: goal.trim(),
      };
      if (canManageReview) {
        payload.status = status;
        payload.feedback = feedback.trim();
      }
      const ok = await onSave(idea.id, payload);
      if (ok) {
        onClose();
      }
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const inputClass =
    'w-full px-3.5 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] text-sm font-medium focus:border-[#630404] focus:outline-none transition-colors';

  return (
    <AnimatePresence>
      {idea && (
        <div
          dir={isEn ? 'ltr' : 'rtl'}
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-idea-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 overflow-y-auto no-print"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={() => {
              if (!savingRef.current) onClose();
            }}
            className="fixed inset-0 bg-black/75 backdrop-blur-md"
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 18 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 10 }}
            transition={{ type: 'spring', stiffness: 420, damping: 32 }}
            onClick={(e) => e.stopPropagation()}
            className="relative z-10 w-full max-w-xl max-h-[92vh] flex flex-col rounded-2xl sagb-modal-surface shadow-2xl overflow-hidden my-auto"
          >
            <div className="h-1.5 shrink-0 bg-gradient-to-l from-[#8A0B0B] via-[#630404] to-[#3F0202]" />

            <div className="shrink-0 px-5 sm:px-6 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-[#630404] text-white flex items-center justify-center shrink-0 shadow-lg shadow-[#630404]/30">
                  <Pencil className="w-4 h-4 text-white" />
                </div>
                <div className="min-w-0">
                  <h2
                    id="edit-idea-modal-title"
                    className="text-base sm:text-lg font-extrabold text-[var(--text)] leading-tight"
                  >
                    {pickText(lang, 'تعديل الفكرة', 'Edit Idea')}
                  </h2>
                  <p className="text-xs font-semibold text-[var(--text)] opacity-70 truncate">
                    {canManageReview
                      ? pickText(
                          lang,
                          'صلاحية إدارية — يمكنك تعديل البيانات وحالة المراجعة',
                          'Manager access — edit details and review status'
                        )
                      : pickText(
                          lang,
                          'تعديل بيانات فكرتك المحفوظة',
                          'Update your submitted idea details'
                        )}
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label={pickText(lang, 'إغلاق نافذة التعديل', 'Close edit modal')}
                disabled={saving}
                onClick={onClose}
                className="p-2 rounded-xl text-[var(--text)] opacity-70 hover:opacity-100 hover:bg-[var(--hover-bg)] transition-colors cursor-pointer disabled:opacity-40"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form
              onSubmit={(e) => void handleSubmit(e)}
              noValidate
              className="flex-1 overflow-y-auto px-5 sm:px-6 py-5 space-y-4"
            >
              <div>
                <label
                  htmlFor="edit-idea-title"
                  className="block text-xs font-extrabold text-[var(--text)] mb-1.5"
                >
                  {pickText(lang, 'عنوان الفكرة', 'Title')} <span className="text-[#630404]">*</span>
                </label>
                <input
                  id="edit-idea-title"
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  maxLength={140}
                  className={inputClass}
                />
                {fieldErrors.title && (
                  <p role="alert" className="mt-1 text-xs font-bold text-[#8A0B0B] dark:text-red-400">
                    {fieldErrors.title}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="edit-idea-category"
                  className="block text-xs font-extrabold text-[var(--text)] mb-1.5"
                >
                  {pickText(lang, 'المجال / التصنيف', 'Category')}{' '}
                  <span className="text-[#630404]">*</span>
                </label>
                <select
                  id="edit-idea-category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value as IdeaCategoryId)}
                  className={inputClass}
                >
                  {IDEA_CATEGORIES.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.label}
                    </option>
                  ))}
                </select>
                {fieldErrors.category && (
                  <p role="alert" className="mt-1 text-xs font-bold text-[#8A0B0B] dark:text-red-400">
                    {fieldErrors.category}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="edit-idea-description"
                  className="block text-xs font-extrabold text-[var(--text)] mb-1.5"
                >
                  {pickText(lang, 'الوصف', 'Description')}{' '}
                  <span className="text-[#630404]">*</span>
                </label>
                <textarea
                  id="edit-idea-description"
                  rows={5}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  maxLength={2500}
                  className={`${inputClass} resize-y leading-relaxed`}
                />
                <div className="mt-1 flex items-center justify-between gap-2">
                  <div>
                    {fieldErrors.description && (
                      <p role="alert" className="text-xs font-bold text-[#8A0B0B] dark:text-red-400">
                        {fieldErrors.description}
                      </p>
                    )}
                  </div>
                  <span className="text-[11px] text-[var(--text)] opacity-60 tabular-nums">
                    {description.length}/2500
                  </span>
                </div>
              </div>

              <div>
                <label
                  htmlFor="edit-idea-goal"
                  className="block text-xs font-extrabold text-[var(--text)] mb-1.5"
                >
                  {pickText(lang, 'الهدف وملاحظات إضافية', 'Goal & notes')}
                </label>
                <textarea
                  id="edit-idea-goal"
                  rows={2}
                  value={goal}
                  onChange={(e) => setGoal(e.target.value)}
                  maxLength={600}
                  className={`${inputClass} resize-y leading-relaxed`}
                />
                {fieldErrors.goal && (
                  <p role="alert" className="mt-1 text-xs font-bold text-[#8A0B0B] dark:text-red-400">
                    {fieldErrors.goal}
                  </p>
                )}
              </div>

              {canManageReview && (
                <div className="pt-3 border-t border-[var(--border-subtle)] space-y-3.5">
                  <h3 className="text-xs font-extrabold text-[#630404] dark:text-red-300">
                    {pickText(lang, 'حقول المراجعة الإدارية', 'Administrative Review Fields')}
                  </h3>
                  <div>
                    <label
                      htmlFor="edit-idea-status"
                      className="block text-xs font-extrabold text-[var(--text)] mb-1.5"
                    >
                      {pickText(lang, 'حالة الفكرة', 'Status')}
                    </label>
                    <select
                      id="edit-idea-status"
                      value={status}
                      onChange={(e) => setStatus(e.target.value as IdeaStatus)}
                      className={inputClass}
                    >
                      <option value="new">{ideaStatusLabel('new', lang)}</option>
                      <option value="reviewing">{ideaStatusLabel('reviewing', lang)}</option>
                      <option value="approved">{ideaStatusLabel('approved', lang)}</option>
                      <option value="rejected">{ideaStatusLabel('rejected', lang)}</option>
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="edit-idea-feedback"
                      className="block text-xs font-extrabold text-[var(--text)] mb-1.5"
                    >
                      {pickText(lang, 'ملاحظات المراجعة الإدارية', 'Reviewer Feedback')}
                    </label>
                    <textarea
                      id="edit-idea-feedback"
                      rows={3}
                      value={feedback}
                      onChange={(e) => setFeedback(e.target.value)}
                      maxLength={1200}
                      className={`${inputClass} resize-y leading-relaxed`}
                    />
                    {fieldErrors.feedback && (
                      <p role="alert" className="mt-1 text-xs font-bold text-[#8A0B0B] dark:text-red-400">
                        {fieldErrors.feedback}
                      </p>
                    )}
                  </div>
                </div>
              )}

              <div className="pt-3 border-t border-[var(--border-subtle)] flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  disabled={saving}
                  onClick={onClose}
                  className="sagb-btn-white px-4 py-2.5 rounded-xl text-sm font-bold cursor-pointer disabled:opacity-40"
                >
                  {pickText(lang, 'إلغاء', 'Cancel')}
                </button>
                <motion.button
                  type="submit"
                  disabled={saving}
                  whileHover={{ y: -1, scale: 1.02 }}
                  whileTap={{ scale: 0.97 }}
                  className="sagb-btn-red sagb-btn-sheen sagb-cta-glow inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-extrabold cursor-pointer disabled:opacity-60"
                >
                  {saving ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Save className="w-4 h-4" />
                  )}
                  <span>
                    {saving
                      ? pickText(lang, 'جارٍ الحفظ...', 'Saving...')
                      : pickText(lang, 'حفظ التعديلات', 'Save Changes')}
                  </span>
                </motion.button>
              </div>
            </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
