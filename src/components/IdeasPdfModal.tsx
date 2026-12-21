import React from 'react';
import { Printer, Star, Users, X } from 'lucide-react';
import { getIdeaCategoryMeta, IDEA_CATEGORIES, IDEA_STATUS_META } from '../config/ideaFormFields';
import { usePortal } from '../context/PortalContext';
import { formatArabicDate, formatArabicDateTime } from '../lib/rbac';
import type { IdeaSubmission } from '../types/sagb';

export const MAX_PDF_EXPORT_ITEMS = 50;

interface IdeasPdfModalProps {
  mode?: 'featured' | 'all';
  ideas: IdeaSubmission[];
  totalAvailable?: number;
  exportedBy: string;
  onClose: () => void;
}

export const IdeasPdfModal: React.FC<IdeasPdfModalProps> = ({
  mode = 'featured',
  ideas,
  totalAvailable,
  exportedBy,
  onClose,
}) => {
  const { branding, resolvedLogoUrl } = usePortal();
  const exportTimestamp = new Date().toISOString();
  const cappedIdeas = ideas.slice(0, MAX_PDF_EXPORT_ITEMS);
  const originalCount = Math.max(totalAvailable ?? ideas.length, ideas.length);
  const isTruncated = originalCount > cappedIdeas.length;

  const isFeaturedReport = mode === 'featured';
  const reportTitle = isFeaturedReport
    ? 'تقرير أبرز الأفكار المختارة'
    : `تقرير الأفكار المجمع — ${branding.siteName}`;

  const ratedIdeas = cappedIdeas.filter((i) => (i.ratingCount ?? 0) > 0);
  const overallAvg =
    ratedIdeas.length > 0
      ? ratedIdeas.reduce((acc, item) => acc + (item.ratingAvg ?? 0), 0) / ratedIdeas.length
      : 0;

  const handlePrintPdf = () => {
    window.print();
  };

  return (
    <div
      dir="rtl"
      role="dialog"
      aria-modal="true"
      aria-label={reportTitle}
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-start justify-center overflow-y-auto p-4 sm:p-8 print-only-report"
    >
      <div className="w-full max-w-4xl bg-white text-[#0B0B0E] rounded-xl shadow-2xl overflow-hidden print-only-report">
        {/* Non-print Action Toolbar */}
        <div className="no-print px-6 py-4 bg-[#14141A] text-white border-b border-white/[0.1] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold">معاينة {reportTitle}</h2>
            <p className="text-xs text-[#A1A1AA]">
              يتم استخدام خط Cairo المتصل لضمان ظهور الحروف العربية بشكل سليم عند الحفظ كـ PDF.
            </p>
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={handlePrintPdf}
              className="sagb-btn-red sagb-btn-sheen sagb-cta-glow sagb-act-download inline-flex items-center gap-2 px-4 py-2 rounded-lg text-white text-sm font-bold cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>طباعة / تصدير PDF</span>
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
          <header data-theme-static="dark" className="print-header-bar rounded-lg bg-[#070709] text-white overflow-hidden">
            <div className="print-accent-stripe h-1.5 bg-[#630404]" />
            <div className="p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                <img
                  src={resolvedLogoUrl || '/stickers/sagb-logo.svg'}
                  alt={branding.siteName}
                  referrerPolicy="no-referrer"
                  className="w-12 h-12 rounded-lg bg-white/[0.06] border border-white/[0.12] p-1 object-contain shrink-0"
                />
                <div>
                  <div className="text-xs text-zinc-400 mb-0.5">
                    وكالة {branding.siteName} للتسويق الإبداعي · قسم الأفكار
                  </div>
                  <h1 className="text-2xl font-extrabold tracking-tight">{reportTitle}</h1>
                </div>
              </div>
              <div className="text-xs text-zinc-300 space-y-1 sm:text-left shrink-0">
                <div className="tabular-nums">
                  تاريخ التصدير: {formatArabicDateTime(exportTimestamp)}
                </div>
                <div>أعدّه: {exportedBy}</div>
                <div className="font-mono font-bold text-white tabular-nums">
                  إجمالي الأفكار: {cappedIdeas.length}
                  {isTruncated ? ` من أصل ${originalCount}` : ''}
                </div>
              </div>
            </div>
          </header>

          {isTruncated && (
            <div className="p-3.5 rounded-lg bg-amber-50 border border-amber-300 text-amber-900 text-xs font-semibold">
              تنبيه: تم تحديد التقرير بأول {MAX_PDF_EXPORT_ITEMS} فكرة فقط من أصل {originalCount} فكرة لحماية جودة الطباعة وسرعة المتصفح. يمكنك استخدام تصفية التصنيف أو التاريخ لتصدير دفعات إضافية.
            </div>
          )}

          {/* Category + Rating Summary Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 border-b border-zinc-200 pb-5 text-center">
            {IDEA_CATEGORIES.map((cat) => {
              const count = cappedIdeas.filter((i) => getIdeaCategoryMeta(i.category).id === cat.id).length;
              return (
                <div key={cat.id} className="p-3 rounded-lg bg-zinc-50 border border-zinc-200">
                  <div className="text-[11px] font-bold text-zinc-600 mb-1 leading-snug">
                    {cat.label}
                  </div>
                  <div className="font-mono text-xl font-bold tabular-nums text-zinc-900">
                    {count}
                  </div>
                </div>
              );
            })}
            <div className="p-3 rounded-lg bg-[#070709] text-white border border-zinc-900 col-span-2 sm:col-span-1">
              <div className="text-[11px] font-bold text-zinc-300 mb-1">متوسط التقييم</div>
              <div className="font-mono text-xl font-bold tabular-nums text-white">
                {ratedIdeas.length > 0 ? overallAvg.toFixed(1) : '—'}
                <span className="text-xs font-normal text-zinc-400"> /10</span>
              </div>
            </div>
          </div>

          {/* Compiled Idea Cards */}
          <div className="space-y-4">
            {cappedIdeas.map((idea, index) => {
              const catMeta = getIdeaCategoryMeta(idea.category);
              const statusMeta = IDEA_STATUS_META[idea.status];
              const ratingCount = idea.ratingCount ?? 0;
              const ratingAvg = idea.ratingAvg ?? 0;

              return (
                <article
                  key={idea.id}
                  className="print-idea-card p-5 rounded-lg border border-zinc-300 bg-white space-y-3"
                >
                  {/* Card Header */}
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-zinc-200 pb-3">
                    <div className="space-y-1.5 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-mono font-bold text-zinc-500 tabular-nums">
                          #{index + 1}
                        </span>
                        <span
                          style={{ backgroundColor: catMeta.pdfBg, color: catMeta.pdfText }}
                          className="px-2.5 py-0.5 rounded font-bold text-[11px]"
                        >
                          {catMeta.label}
                        </span>
                        <span
                          style={{ backgroundColor: statusMeta.pdfBg, color: statusMeta.pdfText }}
                          className="px-2 py-0.5 rounded font-bold text-[11px]"
                        >
                          {statusMeta.label}
                        </span>
                      </div>
                      <h3 className="text-lg font-extrabold text-zinc-900 leading-snug">
                        {idea.title}
                      </h3>
                    </div>

                    {/* Rating Box */}
                    <div className="px-3.5 py-2 rounded-lg bg-zinc-50 border border-zinc-200 text-center shrink-0 min-w-[100px]">
                      <div className="inline-flex items-center gap-1 font-mono text-base font-extrabold text-zinc-900 tabular-nums">
                        <Star className="w-4 h-4 text-amber-500 fill-amber-500" />
                        <span>{ratingCount > 0 ? ratingAvg.toFixed(1) : '—'}</span>
                        <span className="text-xs font-semibold text-zinc-500">/ 10</span>
                      </div>
                      <div className="flex items-center justify-center gap-1 text-[11px] text-zinc-600 mt-0.5 tabular-nums">
                        <Users className="w-3 h-3 text-zinc-500" />
                        <span>{ratingCount} مصوّت</span>
                      </div>
                    </div>
                  </div>

                  {/* Full Description */}
                  <div>
                    <div className="text-[11px] font-bold text-zinc-500 mb-1">شرح الفكرة</div>
                    <p className="text-sm text-zinc-800 leading-relaxed whitespace-pre-line">
                      {idea.description}
                    </p>
                  </div>

                  {idea.goal && (
                    <div>
                      <div className="text-[11px] font-bold text-zinc-500 mb-1">ملاحظات إضافية</div>
                      <p className="text-sm text-zinc-700 leading-relaxed">{idea.goal}</p>
                    </div>
                  )}

                  {idea.feedback && (
                    <div className="p-3 rounded bg-zinc-50 border border-zinc-200">
                      <div className="text-[11px] font-bold text-zinc-600 mb-0.5">
                        ملاحظات المراجعة {idea.reviewedBy ? `(${idea.reviewedBy})` : ''}
                      </div>
                      <p className="text-sm text-zinc-800">{idea.feedback}</p>
                    </div>
                  )}

                  {/* Metadata Footer Row */}
                  <div className="pt-2.5 border-t border-zinc-100 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-zinc-600 tabular-nums">
                    <div>
                      <span className="font-bold text-zinc-800">صاحب الفكرة: </span>
                      {idea.authorName}
                    </div>
                    <div>
                      <span className="font-bold text-zinc-800">تاريخ النشر: </span>
                      {formatArabicDate(idea.createdAt)}
                    </div>
                    {idea.featuredAt && (
                      <div>
                        <span className="font-bold text-zinc-800">تاريخ الحفظ ضمن أبرز الأفكار: </span>
                        {formatArabicDate(idea.featuredAt)}
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
          </div>

          <footer className="print-page-footer pt-4 border-t border-zinc-200 flex items-center justify-between text-xs text-zinc-500">
            <span>وثيقة داخلية سرية — {branding.siteName}</span>
            <span className="tabular-nums">{formatArabicDate(exportTimestamp)}</span>
          </footer>
        </div>
      </div>
    </div>
  );
};
