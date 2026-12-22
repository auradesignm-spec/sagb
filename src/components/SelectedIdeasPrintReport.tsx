import React, { useMemo, useRef, useState } from 'react';
import { Loader2, Lock, Printer, X } from 'lucide-react';
import {
  getIdeaCategoryMeta,
  getIdeaContactChannelLabel,
  getIdeaDecisionMeta,
  getIdeaDomainMeta,
  getIdeaRequirementLabel,
  IDEA_EVAL_CRITERIA,
  IDEA_MAX_EVAL_SCORE,
} from '../config/ideaFormFields';
import { usePortal } from '../context/PortalContext';
import { formatPortalDate } from '../lib/i18n';
import {
  formatIdeaShortCode,
  getEvaluationGradeLabel,
  parseAdminEvaluationFromFeedback,
  parseQuickIdeaDetails,
} from '../lib/ideaForms';
import type { IdeaSubmission } from '../types/sagb';
import { BrandLogo } from './BrandLogo';
import { waitForReportPrintAssets } from './FeaturedIdeasPrintReport';

interface SelectedIdeasPrintModalProps {
  ideas: IdeaSubmission[];
  canViewSensitiveDetails: boolean;
  exportedBy: string;
  onClose: () => void;
}

const GOLD_BORDER = 'border-[#C9A962]/55';
const GOLD_BG = 'bg-[#FBF8F1]';
const GOLD_TEXT = 'text-[#8C6D2E]';

export const SelectedIdeasPrintModal: React.FC<SelectedIdeasPrintModalProps> = ({
  ideas,
  canViewSensitiveDetails,
  exportedBy,
  onClose,
}) => {
  const { branding } = usePortal();
  const reportRef = useRef<HTMLDivElement | null>(null);
  const [preparing, setPreparing] = useState(false);

  const printDateIso = useMemo(() => new Date().toISOString(), []);
  const printDateFormatted = useMemo(() => formatPortalDate(printDateIso, 'ar'), [printDateIso]);

  const handlePrint = async () => {
    if (preparing || ideas.length === 0) return;
    setPreparing(true);
    try {
      await waitForReportPrintAssets(reportRef.current);
      window.print();
    } finally {
      setPreparing(false);
    }
  };

  return (
    <div
      dir="rtl"
      role="dialog"
      aria-modal="true"
      aria-label="معاينة طباعة الأفكار المحددة PDF"
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-start justify-center overflow-y-auto p-3 sm:p-6 print-only-report"
    >
      <div className="w-full max-w-4xl rounded-2xl shadow-2xl overflow-hidden bg-white text-[#0A0A0A] print-only-report">
        {/* Non-print Preview Action Bar */}
        <div
          data-theme-static="dark"
          className="no-print px-5 py-4 bg-[#14141A] text-white border-b border-[#C9A962]/40 flex flex-wrap items-center justify-between gap-3"
        >
          <div>
            <h2 className="text-base font-extrabold">
              معاينة طباعة الأفكار المحددة ({ideas.length})
            </h2>
            <p className="text-xs text-zinc-300">
              قالب تنفيذي باتجاه RTL بالأبيض والأسود والذهبي الخفيف — تبدأ كل فكرة في صفحة مستقلة.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={preparing || ideas.length === 0}
              onClick={() => void handlePrint()}
              className="sagb-btn-red sagb-btn-sheen inline-flex items-center gap-2 px-4 py-2 rounded-xl text-white text-sm font-extrabold cursor-pointer disabled:opacity-60"
            >
              {preparing ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Printer className="w-4 h-4" />
              )}
              <span>{preparing ? 'جارٍ التجهيز...' : 'طباعة / حفظ PDF'}</span>
            </button>
            <button
              type="button"
              aria-label="إغلاق المعاينة"
              onClick={onClose}
              className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Printable Document — Each Idea on Its Own Page */}
        <div ref={reportRef} className="bg-white text-[#0A0A0A] print-only-report">
          {ideas.map((idea, index) => {
            const parsedQuick = parseQuickIdeaDetails(idea);
            const meta = parsedQuick.meta;
            const domainLabel = meta
              ? getIdeaDomainMeta(meta.domain).label
              : getIdeaCategoryMeta(idea.category).label;
            const ideaCode = formatIdeaShortCode(idea.id);
            const evalData =
              idea.adminEvaluation || parseAdminEvaluationFromFeedback(idea.feedback, idea.id);
            const decisionMeta = evalData ? getIdeaDecisionMeta(evalData.decision) : null;
            const gradeMeta = evalData ? getEvaluationGradeLabel(evalData.totalScore) : null;
            const avgTeamScore =
              typeof idea.ratingCount === 'number' && idea.ratingCount > 0
                ? `${(idea.ratingAvg ?? 0).toFixed(1)} / 10 (${idea.ratingCount} مصوّت)`
                : 'لا يوجد تقييم من الفريق بعد';

            return (
              <section
                key={idea.id}
                className="sagb-print-page p-6 sm:p-10 bg-white text-[#0A0A0A] space-y-5"
              >
                {/* Official Header */}
                <header className="pb-4 border-b-2 border-[#0A0A0A] flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3 min-w-0">
                    <BrandLogo
                      logoUrl={branding.logoUrl}
                      logoMark={branding.logoMark}
                      siteName={branding.siteName}
                      size="lg"
                    />
                    <div className="min-w-0">
                      <h1 className="text-lg sm:text-xl font-extrabold text-[#0A0A0A] leading-tight">
                        تقرير فكرة – قسم الأفكار | فريق TNT
                      </h1>
                      <p className="text-xs font-semibold text-[#52525B] mt-0.5">
                        بوابة ساجب (SAGB) · وثيقة داخلية رسمية · فكرة {index + 1} من {ideas.length}
                      </p>
                    </div>
                  </div>
                  <div
                    className={`shrink-0 text-left px-3.5 py-2 rounded-xl border ${GOLD_BORDER} ${GOLD_BG}`}
                  >
                    <div className={`text-[11px] font-bold ${GOLD_TEXT}`}>رقم الفكرة</div>
                    <div className="font-mono text-sm font-extrabold text-[#0A0A0A]">
                      {ideaCode}
                    </div>
                    <div className="text-[10px] font-semibold text-[#52525B] mt-0.5 tabular-nums">
                      تاريخ الطباعة: {printDateFormatted}
                    </div>
                  </div>
                </header>

                {/* Thin Gold Accent Divider */}
                <div className="h-[2px] w-full bg-gradient-to-l from-[#C9A962] via-[#E5D3A1] to-transparent" />

                {/* 1. بيانات الفكرة الكاملة */}
                <div className="space-y-3">
                  <h2 className="text-sm font-extrabold text-[#0A0A0A] flex items-center gap-2">
                    <span className="inline-block w-1.5 h-4 rounded-full bg-[#C9A962]" />
                    <span>بيانات الفكرة الكاملة</span>
                  </h2>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                    <div className="col-span-2 p-2.5 rounded-lg border border-zinc-300 bg-zinc-50">
                      <div className="text-[10px] font-bold text-[#52525B]">اسم الفكرة</div>
                      <div className="font-extrabold text-[#0A0A0A] text-sm mt-0.5">
                        {idea.title}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-lg border border-zinc-300 bg-white">
                      <div className="text-[10px] font-bold text-[#52525B]">مقدم الفكرة</div>
                      <div className="font-bold text-[#0A0A0A] mt-0.5">
                        {meta?.submitterName || idea.authorName}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-lg border border-zinc-300 bg-white">
                      <div className="text-[10px] font-bold text-[#52525B]">المجال</div>
                      <div className="font-bold text-[#0A0A0A] mt-0.5">{domainLabel}</div>
                    </div>
                    <div className="p-2.5 rounded-lg border border-zinc-300 bg-white">
                      <div className="text-[10px] font-bold text-[#52525B]">تاريخ التقديم</div>
                      <div className="font-bold text-[#0A0A0A] mt-0.5 tabular-nums">
                        {meta?.submittedDate || formatPortalDate(idea.createdAt, 'ar')}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-lg border border-zinc-300 bg-white">
                      <div className="text-[10px] font-bold text-[#52525B]">المدة المتوقعة</div>
                      <div className="font-bold text-[#0A0A0A] mt-0.5">
                        {meta?.estimatedDuration || '—'}
                      </div>
                    </div>
                    <div className="col-span-2 p-2.5 rounded-lg border border-zinc-300 bg-white">
                      <div className="text-[10px] font-bold text-[#52525B]">وسيلة التواصل</div>
                      <div className="font-bold text-[#0A0A0A] mt-0.5">
                        {canViewSensitiveDetails ? (
                          meta?.contactHandle ? (
                            `${getIdeaContactChannelLabel(meta.contactChannel)} — ${meta.contactHandle}`
                          ) : (
                            '—'
                          )
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[#52525B] font-semibold">
                            <Lock className="w-3 h-3" />
                            <span>مقيدة حسب الصلاحية</span>
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2 text-xs">
                    <div className="p-3 rounded-lg border border-zinc-300 bg-white">
                      <div className="text-[11px] font-extrabold text-[#0A0A0A] mb-1">
                        وصف الفكرة والمشكلة التي تعالجها
                      </div>
                      <p className="text-[#18181B] leading-relaxed whitespace-pre-line">
                        {parsedQuick.cleanDescription || '—'}
                      </p>
                    </div>

                    <div className="grid sm:grid-cols-2 gap-2.5">
                      <div className="p-3 rounded-lg border border-zinc-300 bg-white">
                        <div className="text-[11px] font-extrabold text-[#0A0A0A] mb-1">
                          الهدف والفئة المستهدفة
                        </div>
                        <p className="text-[#18181B] leading-relaxed">
                          {parsedQuick.goalAndAudience || '—'}
                        </p>
                      </div>
                      <div className="p-3 rounded-lg border border-zinc-300 bg-white">
                        <div className="text-[11px] font-extrabold text-[#0A0A0A] mb-1">
                          طريقة التنفيذ بإيجاز
                        </div>
                        <p className="text-[#18181B] leading-relaxed">
                          {meta?.executionSummary || '—'}
                        </p>
                      </div>
                    </div>

                    <div className="grid sm:grid-cols-2 gap-2.5">
                      <div className="p-3 rounded-lg border border-zinc-300 bg-white">
                        <div className="text-[11px] font-extrabold text-[#0A0A0A] mb-1">
                          المتطلبات الأساسية
                        </div>
                        <p className="text-[#18181B] leading-relaxed">
                          {meta?.requirements?.length
                            ? meta.requirements.map((r) => getIdeaRequirementLabel(r)).join('، ')
                            : '—'}
                        </p>
                      </div>
                      <div className="p-3 rounded-lg border border-zinc-300 bg-white">
                        <div className="text-[11px] font-extrabold text-[#0A0A0A] mb-1">
                          القيمة المضافة (ما الذي يميز الفكرة؟)
                        </div>
                        <p className="text-[#18181B] leading-relaxed">
                          {meta?.uniqueValue || '—'}
                        </p>
                      </div>
                    </div>

                    <div className="p-2.5 rounded-lg border border-zinc-300 bg-zinc-50">
                      <span className="font-extrabold text-[#0A0A0A]">الروابط والمرفقات: </span>
                      <span className="text-[#18181B] break-words">
                        {meta?.attachmentsOrNotes || 'لا توجد مرفقات إضافية.'}
                      </span>
                    </div>
                  </div>
                </div>

                {/* 2. قسم التقييم الإداري */}
                <div className="space-y-3 pt-2 border-t border-zinc-300">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-sm font-extrabold text-[#0A0A0A] flex items-center gap-2">
                      <span className="inline-block w-1.5 h-4 rounded-full bg-[#C9A962]" />
                      <span>قسم التقييم الإداري</span>
                    </h2>
                    <span className={`px-2.5 py-1 rounded-lg border ${GOLD_BORDER} ${GOLD_BG} text-[11px] font-bold text-[#0A0A0A]`}>
                      متوسط تقييم الفريق: {avgTeamScore}
                    </span>
                  </div>

                  {canViewSensitiveDetails ? (
                    <>
                      {/* 5 Criteria Score Table */}
                      <div className="overflow-hidden rounded-lg border border-zinc-400">
                        <table className="w-full text-xs border-collapse">
                          <thead>
                            <tr data-theme-static="dark" className="bg-[#14141A] text-white">
                              <th className="py-2 px-3 text-right font-extrabold border-l border-zinc-700 w-10">
                                #
                              </th>
                              <th className="py-2 px-3 text-right font-extrabold border-l border-zinc-700">
                                معيار التقييم
                              </th>
                              <th className="py-2 px-3 text-center font-extrabold w-28">
                                الدرجة (من 5)
                              </th>
                            </tr>
                          </thead>
                          <tbody>
                            {IDEA_EVAL_CRITERIA.map((criterion, cIdx) => {
                              const scoreVal = evalData?.scores?.[criterion.id] ?? 0;
                              return (
                                <tr
                                  key={criterion.id}
                                  className={cIdx % 2 === 0 ? 'bg-white' : 'bg-zinc-50'}
                                >
                                  <td className="py-1.5 px-3 font-bold text-[#52525B] border-t border-l border-zinc-300">
                                    {cIdx + 1}
                                  </td>
                                  <td className="py-1.5 px-3 font-bold text-[#0A0A0A] border-t border-l border-zinc-300">
                                    {criterion.label}
                                  </td>
                                  <td className="py-1.5 px-3 text-center font-extrabold text-[#0A0A0A] border-t border-zinc-300 tabular-nums">
                                    {scoreVal > 0 ? `${scoreVal} / 5` : '— / 5'}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                          <tfoot>
                            <tr className={`${GOLD_BG} border-t-2 border-[#C9A962]`}>
                              <td
                                colSpan={2}
                                className="py-2 px-3 font-extrabold text-[#0A0A0A] border-l border-[#C9A962]/50"
                              >
                                المجموع الكلي {gradeMeta && evalData ? `(${gradeMeta.label})` : ''}
                              </td>
                              <td className="py-2 px-3 text-center font-extrabold text-[#0A0A0A] text-sm tabular-nums">
                                {evalData ? `${evalData.totalScore} / ${IDEA_MAX_EVAL_SCORE}` : `— / ${IDEA_MAX_EVAL_SCORE}`}
                              </td>
                            </tr>
                          </tfoot>
                        </table>
                      </div>

                      {/* Evaluation Notes */}
                      <div className="grid sm:grid-cols-3 gap-2.5 text-xs">
                        <div className="p-2.5 rounded-lg border border-zinc-300 bg-white">
                          <div className="text-[11px] font-extrabold text-[#0A0A0A] mb-1">
                            نقاط القوة
                          </div>
                          <p className="text-[#18181B] leading-relaxed">
                            {evalData?.strengths || '—'}
                          </p>
                        </div>
                        <div className="p-2.5 rounded-lg border border-zinc-300 bg-white">
                          <div className="text-[11px] font-extrabold text-[#0A0A0A] mb-1">
                            جوانب التطوير
                          </div>
                          <p className="text-[#18181B] leading-relaxed">
                            {evalData?.improvements || '—'}
                          </p>
                        </div>
                        <div className="p-2.5 rounded-lg border border-zinc-300 bg-white">
                          <div className="text-[11px] font-extrabold text-[#0A0A0A] mb-1">
                            التوصيات
                          </div>
                          <p className="text-[#18181B] leading-relaxed">
                            {evalData?.recommendations || '—'}
                          </p>
                        </div>
                      </div>

                      {/* Administrative Decision & Rationale */}
                      <div className={`p-3 rounded-lg border ${GOLD_BORDER} ${GOLD_BG} text-xs space-y-1`}>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-extrabold text-[#0A0A0A]">
                            القرار الإداري:{' '}
                            <span className={GOLD_TEXT}>
                              {decisionMeta?.label || 'بانتظار التقييم الإداري'}
                            </span>
                          </span>
                          {evalData?.reviewerName && (
                            <span className="text-[11px] font-semibold text-[#52525B]">
                              المراجع: {evalData.reviewerName} ({evalData.reviewDate || '—'})
                            </span>
                          )}
                        </div>
                        <p className="text-[#18181B] leading-relaxed">
                          <span className="font-bold">مبررات القرار: </span>
                          {evalData?.decisionRationale || (idea.feedback && !evalData ? idea.feedback : '—')}
                        </p>
                      </div>

                      {/* Approval Signatures */}
                      <div className="grid grid-cols-3 gap-3 pt-2 text-xs">
                        <div className="p-2.5 rounded-lg border border-zinc-300 text-center">
                          <div className="text-[10px] font-bold text-[#52525B]">
                            رئيس قسم الأفكار
                          </div>
                          <div className="font-extrabold text-[#0A0A0A] mt-1">
                            {evalData?.headName || '________________'}
                          </div>
                        </div>
                        <div className="p-2.5 rounded-lg border border-zinc-300 text-center">
                          <div className="text-[10px] font-bold text-[#52525B]">
                            نائب رئيس قسم الأفكار
                          </div>
                          <div className="font-extrabold text-[#0A0A0A] mt-1">
                            {evalData?.deputyName || '________________'}
                          </div>
                        </div>
                        <div className="p-2.5 rounded-lg border border-zinc-300 text-center">
                          <div className="text-[10px] font-bold text-[#52525B]">
                            تاريخ الاعتماد
                          </div>
                          <div className="font-extrabold text-[#0A0A0A] mt-1 tabular-nums">
                            {evalData?.approvalDate || '____ / __ / __'}
                          </div>
                        </div>
                      </div>
                    </>
                  ) : (
                    <div className="p-3.5 rounded-lg border border-zinc-300 bg-zinc-50 text-xs text-[#52525B] flex items-center gap-2 font-semibold">
                      <Lock className="w-4 h-4 shrink-0" />
                      <span>
                        عرض التقييم الإداري الكامل وبيانات الاعتماد متاح فقط لمسؤولي القسم والأدمن
                        وأصحاب صلاحية تصدير التقارير.
                      </span>
                    </div>
                  )}
                </div>

                {/* Page Footer */}
                <footer className="pt-3 border-t border-zinc-200 flex items-center justify-between text-[10px] font-semibold text-[#71717A]">
                  <span>صدر بواسطة: {exportedBy} · بوابة ساجب (SAGB)</span>
                  <span>فكرة {index + 1} من {ideas.length} · {ideaCode}</span>
                </footer>
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
};
