import React from 'react';
import { Printer, X } from 'lucide-react';
import { IDEA_STATUS_META } from '../config/ideaFormFields';
import { formatArabicDate, formatArabicDateTime } from '../lib/rbac';
import type { IdeaSubmission } from '../types/sagb';

interface IdeasPdfModalProps {
  ideas: IdeaSubmission[];
  exportedBy: string;
  onClose: () => void;
}

export const IdeasPdfModal: React.FC<IdeasPdfModalProps> = ({
  ideas,
  exportedBy,
  onClose,
}) => {
  const exportTimestamp = new Date().toISOString();

  const handlePrintPdf = () => {
    window.print();
  };

  return (
    <div
      dir="rtl"
      role="dialog"
      aria-modal="true"
      aria-label="معاينة تقرير PDF المجمع للأفكار"
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-start justify-center overflow-y-auto p-4 sm:p-8 print-only-report"
    >
      <div className="w-full max-w-4xl bg-white text-[#0B0B0E] rounded-xl shadow-2xl overflow-hidden print-only-report">
        {/* Non-print Action Toolbar */}
        <div className="no-print px-6 py-4 bg-[#14141A] text-white border-b border-white/[0.1] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold">معاينة التقرير المجمع (جاهز للتصدير كـ PDF)</h2>
            <p className="text-xs text-[#A1A1AA]">
              يتم استخدام خط Cairo المتصل لضمان ظهور الحروف العربية بشكل سليم تماماً عند الطباعة أو الحفظ كـ PDF.
            </p>
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={handlePrintPdf}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#E50914] hover:bg-[#FF1E2D] text-white text-sm font-bold cursor-pointer transition-colors"
            >
              <Printer className="w-4 h-4" />
              <span>طباعة / حفظ PDF</span>
            </button>
            <button
              type="button"
              aria-label="إغلاق المعاينة"
              onClick={onClose}
              className="p-2 rounded-lg bg-white/[0.08] hover:bg-white/[0.15] text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Executive Printable Document */}
        <div className="p-8 sm:p-10 space-y-6 bg-white text-[#0B0B0E]">
          {/* Report Header */}
          <header className="print-header-bar rounded-lg bg-[#070709] text-white overflow-hidden">
            <div className="print-accent-stripe h-1.5 bg-[#E50914]" />
            <div className="p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <div className="text-xs text-zinc-400 mb-1">وكالة التسويق الإبداعي</div>
                <h1 className="text-2xl font-extrabold tracking-tight">
                  تقرير الأفكار المجمع — ساجب (SAGB)
                </h1>
              </div>
              <div className="text-xs text-zinc-300 space-y-1 sm:text-left">
                <div>تاريخ التصدير: {formatArabicDateTime(exportTimestamp)}</div>
                <div>أعدّه: {exportedBy}</div>
                <div className="font-mono font-bold text-white tabular-nums">
                  إجمالي الأفكار: {ideas.length}
                </div>
              </div>
            </div>
          </header>

          {/* Summary Strip */}
          <div className="grid grid-cols-4 gap-3 border-b border-zinc-200 pb-5 text-center">
            {(['new', 'reviewing', 'approved', 'rejected'] as const).map((status) => (
              <div key={status} className="p-3 rounded-lg bg-zinc-50 border border-zinc-200">
                <div className="text-xs text-zinc-500 mb-1">{IDEA_STATUS_META[status].label}</div>
                <div className="font-mono text-xl font-bold tabular-nums text-zinc-900">
                  {ideas.filter((i) => i.status === status).length}
                </div>
              </div>
            ))}
          </div>

          {/* Compiled Idea Cards */}
          <div className="space-y-4">
            {ideas.map((idea, index) => {
              const st = IDEA_STATUS_META[idea.status];
              return (
                <article
                  key={idea.id}
                  className="print-idea-card p-5 rounded-lg border border-zinc-200 bg-white space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-zinc-100 pb-3">
                    <div>
                      <div className="text-xs text-zinc-500 mb-1">
                        فكرة #{index + 1} · {idea.category} · مقدّمة من {idea.authorName} ·{' '}
                        {formatArabicDate(idea.createdAt)}
                      </div>
                      <h3 className="text-lg font-extrabold text-zinc-900">{idea.title}</h3>
                    </div>
                    <span
                      style={{ backgroundColor: st.pdfBg, color: st.pdfText }}
                      className="px-3 py-1 rounded text-xs font-bold shrink-0"
                    >
                      {st.label}
                    </span>
                  </div>

                  <div>
                    <div className="text-xs font-bold text-zinc-500 mb-1">وصف الفكرة</div>
                    <p className="text-sm text-zinc-800 leading-relaxed whitespace-pre-line">
                      {idea.description}
                    </p>
                  </div>

                  {idea.goal && (
                    <div>
                      <div className="text-xs font-bold text-zinc-500 mb-1">الهدف والملاحظات</div>
                      <p className="text-sm text-zinc-700 leading-relaxed">{idea.goal}</p>
                    </div>
                  )}

                  {idea.feedback && (
                    <div className="p-3 rounded bg-zinc-50 border border-zinc-200">
                      <div className="text-xs font-bold text-zinc-600 mb-0.5">
                        ملاحظات المراجعة {idea.reviewedBy ? `(${idea.reviewedBy})` : ''}
                      </div>
                      <p className="text-sm text-zinc-800">{idea.feedback}</p>
                    </div>
                  )}
                </article>
              );
            })}
          </div>

          <footer className="print-page-footer pt-4 border-t border-zinc-200 flex items-center justify-between text-xs text-zinc-500">
            <span>وثيقة داخلية سرية — وكالة ساجب (SAGB)</span>
            <span>{formatArabicDate(exportTimestamp)}</span>
          </footer>
        </div>
      </div>
    </div>
  );
};
