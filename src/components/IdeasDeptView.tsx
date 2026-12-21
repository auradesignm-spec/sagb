import React, { useMemo, useState } from 'react';
import {
  CheckSquare,
  FileDown,
  Lock,
  Plus,
  Search,
  Send,
  Square,
} from 'lucide-react';
import { IDEA_FORM_FIELDS, IDEA_STATUS_META } from '../config/ideaFormFields';
import { usePortal } from '../context/PortalContext';
import {
  canAccessDepartment,
  canExportIdeasPdf,
  formatArabicDateTime,
  isDepartmentHead,
} from '../lib/rbac';
import { ideaSubmissionSchema } from '../lib/validation';
import type { IdeaStatus, IdeaSubmission } from '../types/sagb';
import { IdeasPdfModal } from './IdeasPdfModal';

type FilterTab = 'all' | IdeaStatus;

const IdeaReviewInline: React.FC<{
  idea: IdeaSubmission;
  onSave: (status: IdeaStatus, feedback: string) => Promise<boolean>;
}> = ({ idea, onSave }) => {
  const [status, setStatus] = useState<IdeaStatus>(idea.status);
  const [feedback, setFeedback] = useState(idea.feedback);
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    setSaving(true);
    await onSave(status, feedback);
    setSaving(false);
  };

  return (
    <div className="pt-4 mt-4 border-t border-white/[0.08] space-y-3">
      <div className="grid sm:grid-cols-3 gap-3">
        <div>
          <label className="block text-xs text-zinc-400 mb-1">تحديث الحالة</label>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value as IdeaStatus)}
            className="w-full px-3 py-2 rounded-lg bg-[#070709] border border-white/[0.12] text-sm text-white focus:border-[#E50914]"
          >
            <option value="new">جديدة</option>
            <option value="reviewing">قيد المراجعة</option>
            <option value="approved">معتمدة</option>
            <option value="rejected">مرفوضة</option>
          </select>
        </div>
        <div className="sm:col-span-2">
          <label className="block text-xs text-zinc-400 mb-1">ملاحظات المراجعة للعضو</label>
          <input
            type="text"
            value={feedback}
            onChange={(e) => setFeedback(e.target.value)}
            placeholder="أضف توجيهات أو سبب الاعتماد / الرفض..."
            className="w-full px-3 py-2 rounded-lg bg-[#070709] border border-white/[0.12] text-sm text-white placeholder:text-zinc-500 focus:border-[#E50914]"
          />
        </div>
      </div>
      <button
        type="button"
        disabled={saving}
        onClick={() => void handleSave()}
        className="px-4 py-1.5 rounded-lg bg-white/[0.08] hover:bg-[#E50914] text-white text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
      >
        {saving ? 'جارٍ الحفظ...' : 'حفظ المراجعة'}
      </button>
    </div>
  );
};

export const IdeasDeptView: React.FC = () => {
  const { currentUser, ideas, submitIdea, reviewIdea } = usePortal();

  const initialFormState = useMemo(() => {
    const obj: Record<string, string> = {};
    for (const f of IDEA_FORM_FIELDS) {
      obj[f.id] = f.options?.[0]?.value || '';
    }
    return obj;
  }, []);

  const [formValues, setFormValues] = useState<Record<string, string>>(initialFormState);
  const [formError, setFormError] = useState('');
  const [showSubmitForm, setShowSubmitForm] = useState(false);

  const [filterStatus, setFilterStatus] = useState<FilterTab>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [pdfOpen, setPdfOpen] = useState(false);

  if (!canAccessDepartment(currentUser, 'ideas')) {
    return (
      <div className="sagb-panel rounded-xl p-12 text-center max-w-lg mx-auto my-8">
        <Lock className="w-8 h-8 mx-auto mb-3 text-zinc-500" />
        <h2 className="text-lg font-bold text-white mb-2">قسم الأفكار مقفل</h2>
        <p className="text-sm text-[#A1A1AA]">
          لا يملك حسابك حالياً صلاحية الدخول إلى قسم الأفكار. اطلب من الإدارة منحك الوصول.
        </p>
      </div>
    );
  }

  const isHead = isDepartmentHead(currentUser, 'ideas');
  const canExport = canExportIdeasPdf(currentUser);

  const visibleIdeas = useMemo(() => {
    const scoped = isHead ? ideas : ideas.filter((i) => i.authorId === currentUser?.uid);
    return scoped.filter((idea) => {
      if (filterStatus !== 'all' && idea.status !== filterStatus) return false;
      if (!searchQuery.trim()) return true;
      const q = searchQuery.trim().toLowerCase();
      return (
        idea.title.toLowerCase().includes(q) ||
        idea.category.toLowerCase().includes(q) ||
        idea.authorName.toLowerCase().includes(q) ||
        idea.description.toLowerCase().includes(q)
      );
    });
  }, [currentUser?.uid, filterStatus, ideas, isHead, searchQuery]);

  const handleFieldChange = (id: string, value: string) => {
    setFormValues((prev) => ({ ...prev, [id]: value }));
  };

  const handleIdeaSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    const parsed = ideaSubmissionSchema.safeParse(formValues);
    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message || 'تحقق من الحقول المطلوبة.');
      return;
    }
    const ok = await submitIdea(parsed.data as Record<string, string>);
    if (ok) {
      setFormValues(initialFormState);
      setShowSubmitForm(false);
    }
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleSelectAll = () => {
    if (selectedIds.length === visibleIdeas.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(visibleIdeas.map((i) => i.id));
    }
  };

  const ideasForPdf =
    selectedIds.length > 0
      ? visibleIdeas.filter((i) => selectedIds.includes(i.id))
      : visibleIdeas;

  return (
    <>
      <div className={pdfOpen ? 'no-print space-y-6' : 'space-y-6'}>
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl sm:text-3xl font-extrabold text-white mb-1">قسم الأفكار</h2>
          <p className="text-sm text-[#A1A1AA]">
            {isHead
              ? 'صندوق مراجعة جميع الأفكار الواردة مع إمكانية التصفية وتصدير تقرير PDF عربي مجمع.'
              : 'قدّم أفكارك الإبداعية الجديدة وتابع حالة اعتمادها وملاحظات مدير القسم.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {canExport && (
            <button
              type="button"
              disabled={ideasForPdf.length === 0}
              onClick={() => setPdfOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#14141A] hover:bg-[#1E1E28] border border-white/[0.12] disabled:opacity-45 text-white text-sm font-bold transition-colors cursor-pointer whitespace-nowrap"
            >
              <FileDown className="w-4 h-4 text-[#FF1E2D]" />
              <span>
                تصدير PDF مجمع
                {selectedIds.length > 0 ? ` (${selectedIds.length})` : ''}
              </span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowSubmitForm((prev) => !prev)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#E50914] hover:bg-[#FF1E2D] text-white text-sm font-bold sagb-cta-glow transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>إرسال فكرة جديدة</span>
          </button>
        </div>
      </div>

      {/* Modular Dynamic Submission Form driven by IDEA_FORM_FIELDS */}
      {showSubmitForm && (
        <section className="sagb-panel rounded-xl p-6">
          <div className="mb-5 pb-3 border-b border-white/[0.08] flex items-center justify-between gap-2">
            <h3 className="text-base font-bold text-white">نموذج إرسال فكرة جديدة</h3>
            <span className="text-xs text-zinc-500">حقول مرنة قابلة للتعديل من الإعدادات</span>
          </div>

          <form onSubmit={handleIdeaSubmit} className="space-y-4">
            <div className="grid sm:grid-cols-2 gap-4">
              {IDEA_FORM_FIELDS.map((field) => (
                <div
                  key={field.id}
                  className={field.type === 'textarea' ? 'sm:col-span-2' : ''}
                >
                  <label
                    htmlFor={`idea-field-${field.id}`}
                    className="block text-sm font-semibold text-zinc-200 mb-1.5"
                  >
                    {field.label}
                    {field.required && <span className="text-[#FF1E2D] mr-1">*</span>}
                  </label>

                  {field.type === 'select' ? (
                    <select
                      id={`idea-field-${field.id}`}
                      value={formValues[field.id] || ''}
                      onChange={(e) => handleFieldChange(field.id, e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-lg bg-[#0F0F13] border border-white/[0.1] text-sm text-white focus:border-[#E50914]"
                    >
                      {field.options?.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  ) : field.type === 'textarea' ? (
                    <textarea
                      id={`idea-field-${field.id}`}
                      rows={field.id === 'description' ? 4 : 2}
                      value={formValues[field.id] || ''}
                      onChange={(e) => handleFieldChange(field.id, e.target.value)}
                      placeholder={field.placeholder}
                      maxLength={field.maxLength}
                      className="w-full px-3.5 py-2.5 rounded-lg bg-[#0F0F13] border border-white/[0.1] text-sm text-white placeholder:text-zinc-500 focus:border-[#E50914] resize-y"
                    />
                  ) : (
                    <input
                      id={`idea-field-${field.id}`}
                      type="text"
                      value={formValues[field.id] || ''}
                      onChange={(e) => handleFieldChange(field.id, e.target.value)}
                      placeholder={field.placeholder}
                      maxLength={field.maxLength}
                      className="w-full px-3.5 py-2.5 rounded-lg bg-[#0F0F13] border border-white/[0.1] text-sm text-white placeholder:text-zinc-500 focus:border-[#E50914]"
                    />
                  )}
                  {field.helperText && (
                    <p className="text-xs text-zinc-500 mt-1">{field.helperText}</p>
                  )}
                </div>
              ))}
            </div>

            {formError && (
              <div role="alert" className="text-sm text-red-400">
                {formError}
              </div>
            )}

            <div className="flex items-center gap-3 pt-2">
              <button
                type="submit"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#E50914] hover:bg-[#FF1E2D] text-white text-sm font-bold cursor-pointer"
              >
                <Send className="w-4 h-4" />
                <span>إرسال الفكرة</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowSubmitForm(false);
                  setFormError('');
                }}
                className="px-4 py-2.5 rounded-lg text-sm text-zinc-400 hover:text-white cursor-pointer"
              >
                إلغاء
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Filter Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#0F0F13] border border-white/[0.08] self-start">
          {(['all', 'new', 'reviewing', 'approved', 'rejected'] as FilterTab[]).map((tab) => {
            const label = tab === 'all' ? 'الكل' : IDEA_STATUS_META[tab].label;
            const active = filterStatus === tab;
            return (
              <button
                key={tab}
                type="button"
                onClick={() => setFilterStatus(tab)}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-[#14141A] text-white border border-white/[0.12]'
                    : 'text-[#A1A1AA] hover:text-white border border-transparent'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-3">
          {canExport && visibleIdeas.length > 0 && (
            <button
              type="button"
              onClick={toggleSelectAll}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-300 hover:text-white cursor-pointer whitespace-nowrap"
            >
              {selectedIds.length === visibleIdeas.length ? (
                <CheckSquare className="w-4 h-4 text-[#FF1E2D]" />
              ) : (
                <Square className="w-4 h-4 text-zinc-500" />
              )}
              <span>
                {selectedIds.length === visibleIdeas.length ? 'إلغاء التحديد' : 'تحديد الكل'}
              </span>
            </button>
          )}
          <div className="relative flex-1 sm:w-64">
            <Search className="w-4 h-4 text-zinc-500 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ابحث في الأفكار..."
              aria-label="ابحث في الأفكار"
              className="w-full pr-9 pl-3 py-2 rounded-lg bg-[#14141A] border border-white/[0.1] text-sm text-white placeholder:text-zinc-500 focus:border-[#E50914]"
            />
          </div>
        </div>
      </div>

      {/* Ideas Inbox List */}
      <div className="space-y-4">
        {visibleIdeas.length === 0 ? (
          <div className="sagb-panel rounded-xl p-12 text-center">
            <p className="text-base font-bold text-white mb-1">لا توجد أفكار مطابقة حالياً</p>
            <p className="text-sm text-[#A1A1AA] mb-5">
              يمكنك إرسال فكرة جديدة أو تغيير معايير البحث والتصفية.
            </p>
            <button
              type="button"
              onClick={() => setShowSubmitForm(true)}
              className="px-5 py-2 rounded-lg bg-[#E50914] hover:bg-[#FF1E2D] text-white text-sm font-bold cursor-pointer"
            >
              إرسال أول فكرة
            </button>
          </div>
        ) : (
          visibleIdeas.map((idea) => {
            const meta = IDEA_STATUS_META[idea.status];
            const selected = selectedIds.includes(idea.id);
            return (
              <article
                key={idea.id}
                className={`sagb-panel rounded-xl p-6 transition-colors ${
                  selected ? 'border-[#E50914]/60' : ''
                }`}
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="flex items-start gap-3 min-w-0">
                    {canExport && (
                      <button
                        type="button"
                        aria-label={`تحديد فكرة ${idea.title}`}
                        onClick={() => toggleSelect(idea.id)}
                        className="mt-1 text-zinc-400 hover:text-white cursor-pointer shrink-0"
                      >
                        {selected ? (
                          <CheckSquare className="w-4 h-4 text-[#FF1E2D]" />
                        ) : (
                          <Square className="w-4 h-4" />
                        )}
                      </button>
                    )}
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-[#A1A1AA] mb-1.5">
                        <span>{idea.category}</span>
                        <span aria-hidden="true">·</span>
                        <span>{idea.authorName}</span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">{formatArabicDateTime(idea.createdAt)}</span>
                      </div>
                      <h3 className="text-lg font-extrabold text-white mb-2">{idea.title}</h3>
                      <p className="text-sm text-zinc-300 leading-relaxed whitespace-pre-line">
                        {idea.description}
                      </p>
                      {idea.goal && (
                        <p className="text-sm text-[#A1A1AA] mt-2.5">
                          <span className="text-zinc-300 font-semibold">الهدف: </span>
                          {idea.goal}
                        </p>
                      )}
                      {!isHead && idea.feedback && (
                        <div className="mt-3 p-3 rounded-lg bg-[#0F0F13] border border-white/[0.08] text-xs text-zinc-300">
                          <span className="font-bold text-white">ملاحظات الإدارة: </span>
                          {idea.feedback}
                        </div>
                      )}
                    </div>
                  </div>
                  <span className={`text-xs font-bold whitespace-nowrap shrink-0 ${meta.textClass}`}>
                    {meta.label}
                  </span>
                </div>

                {isHead && (
                  <IdeaReviewInline
                    idea={idea}
                    onSave={(status, feedback) => reviewIdea(idea.id, status, feedback)}
                  />
                )}
              </article>
            );
          })
        )}
        </div>
      </div>

      {pdfOpen && (
        <IdeasPdfModal
          ideas={ideasForPdf}
          exportedBy={currentUser?.displayName || 'الإدارة'}
          onClose={() => setPdfOpen(false)}
        />
      )}
    </>
  );
};
