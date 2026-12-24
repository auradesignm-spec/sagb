import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Info, Loader2, Lock, Printer, X } from 'lucide-react';
import {
  getIdeaCategoryMeta,
  getIdeaDecisionMeta,
  getIdeaDomainMeta,
  getIdeaRequirementLabel,
  IDEA_EVAL_CRITERIA,
  IDEA_MAX_EVAL_SCORE,
} from '../config/ideaFormFields';
import { usePortal } from '../context/PortalContext';
import { formatPortalDate } from '../lib/i18n';
import { getReviewerRoleMeta } from '../lib/ideaCommittee';
import {
  formatIdeaShortCode,
  getEvaluationGradeLabel,
  parseAdminEvaluationFromFeedback,
  parseQuickIdeaDetails,
} from '../lib/ideaForms';
import {
  buildPdfDocumentTitle,
  printReportWithSafeTitle,
  resolvePrintLogoSrc,
  SAGB_PRINT_FALLBACK_LOGO_DATA_URI,
} from '../lib/printReport';
import type { IdeaReviewCommittee, IdeaSubmission } from '../types/sagb';

interface SelectedIdeasPrintModalProps {
  ideas: IdeaSubmission[];
  canViewSensitiveDetails: boolean;
  exportedBy: string;
  onClose: () => void;
}

const GOLD_BORDER = 'border-[#C9A962]/60';
const GOLD_BG = 'bg-[#FBF8F1]';
const GOLD_TEXT = 'text-[#8C6D2E]';

function resolveReviewerRoleLabel(
  reviewerRole: string | undefined,
  reviewerName: string | undefined,
  committee: IdeaReviewCommittee
): string | null {
  if (reviewerRole) {
    return (
      getReviewerRoleMeta(reviewerRole as 'lead_reviewer' | 'deputy_1' | 'deputy_2' | 'admin')
        ?.label ?? null
    );
  }
  if (!reviewerName) return null;
  const target = reviewerName.trim().toLowerCase();
  if (!target) return null;
  for (const key of ['lead_reviewer', 'deputy_1', 'deputy_2'] as const) {
    const member = committee[key];
    if (member && member.displayName.trim().toLowerCase() === target) {
      return getReviewerRoleMeta(key)?.label ?? null;
    }
  }
  return null;
}

export const SelectedIdeasPrintModal: React.FC<SelectedIdeasPrintModalProps> = ({
  ideas,
  canViewSensitiveDetails,
  exportedBy,
  onClose,
}) => {
  const { branding, ideaReviewCommittee } = usePortal();
  const reportRef = useRef<HTMLDivElement | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [logoSrc, setLogoSrc] = useState<string>(() => resolvePrintLogoSrc(branding.logoUrl));

  useEffect(() => {
    setLogoSrc(resolvePrintLogoSrc(branding.logoUrl));
  }, [branding.logoUrl]);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.body.setAttribute('data-sagb-print-active', 'true');
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !preparing) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.removeAttribute('data-sagb-print-active');
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [onClose, preparing]);

  const printDateIso = useMemo(() => new Date().toISOString(), []);
  const printDateFormatted = useMemo(() => formatPortalDate(printDateIso, 'ar'), [printDateIso]);

  const handlePrint = async () => {
    if (preparing || ideas.length === 0) return;
    setPreparing(true);
    try {
      const label = ideas.length === 1 ? formatIdeaShortCode(ideas[0].id) : 'تقرير-الأفكار';
      await printReportWithSafeTitle(
        reportRef.current,
        buildPdfDocumentTitle(label, ideas.length)
      );
    } finally {
      setPreparing(false);
    }
  };

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      dir="rtl"
      role="dialog"
      aria-modal="true"
      aria-label="معاينة طباعة الأفكار المحددة PDF"
      className="sagb-print-portal fixed inset-0 z-[120] bg-black/85 backdrop-blur-sm flex items-start justify-center overflow-y-auto p-2 sm:p-6"
    >
      <div className="sagb-print-sheet rounded-2xl shadow-2xl overflow-hidden bg-white text-[#0A0A0A]">
        {/* Non-print Preview Action Bar */}
        <div
          data-theme-static="dark"
          className="no-print px-4 sm:px-5 py-3.5 bg-[#14141A] text-white border-b border-[#C9A962]/40 flex flex-wrap items-center justify-between gap-3"
        >
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-extrabold leading-snug">
              معاينة طباعة الأفكار المحددة ({ideas.length})
            </h2>
            <p className="text-[11px] sm:text-xs text-zinc-300 mt-0.5">
              قالب تنفيذي A4 عمودي باتجاه RTL — تبدأ كل فكرة في صفحة مستقلة دون قص أو صفحات فارغة.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={preparing || ideas.length === 0}
              onClick={() => void handlePrint()}
              className="sagb-btn-red sagb-btn-sheen inline-flex items-center gap-2 px-4 py-2 rounded-xl text-white text-xs sm:text-sm font-extrabold cursor-pointer disabled:opacity-60 whitespace-nowrap"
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

        {/* Non-print Desktop & Mobile Print Instructions */}
        <div
          data-theme-static="dark"
          className="no-print px-4 sm:px-5 py-2 bg-[#0F0F13] text-zinc-200 border-b border-white/[0.08] flex flex-wrap items-center gap-2 text-[11px] font-semibold"
        >
          <Info className="w-3.5 h-3.5 text-[#C9A962] shrink-0" />
          <span>
            إعدادات الطباعة الموصى بها (كمبيوتر/جوال): الورق <strong>A4</strong> · الاتجاه{' '}
            <strong>عمودي</strong> · المقياس <strong>100%</strong> · تفعيل{' '}
            <strong>رسومات الخلفية</strong> · إيقاف <strong>الرؤوس والتذييلات</strong>.
          </span>
        </div>

        {/* Printable Document — Each Idea on Its Own Page */}
        <div ref={reportRef} dir="rtl" lang="ar" className="bg-white text-[#0A0A0A]">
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
            const reviewerRoleLabel = resolveReviewerRoleLabel(
              evalData?.reviewerRole,
              evalData?.reviewerName || idea.reviewedBy,
              ideaReviewCommittee
            );
            const avgTeamScore =
              typeof idea.ratingCount === 'number' && idea.ratingCount > 0
                ? `${(idea.ratingAvg ?? 0).toFixed(1)} / 10 (${idea.ratingCount} مصوّت)`
                : 'لا يوجد تقييم من الفريق بعد';

            const leadSigName =
              evalData?.headName || ideaReviewCommittee.lead_reviewer?.displayName || '';
            const deputy1SigName =
              evalData?.deputyName || ideaReviewCommittee.deputy_1?.displayName || '';
            const deputy2SigName =
              evalData?.deputy2Name || ideaReviewCommittee.deputy_2?.displayName || '';

            return (
              <section
                key={idea.id}
                dir="rtl"
                className="sagb-print-page space-y-3.5"
              >
                {/* Official Header */}
                <header className="sagb-print-avoid-break pb-3 border-b-2 border-[#0A0A0A] flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <img
                      src={logoSrc}
                      alt="شعار بوابة ساجب (SAGB) — فريق TNT"
                      loading="eager"
                      decoding="sync"
                      onError={() => {
                        if (logoSrc !== SAGB_PRINT_FALLBACK_LOGO_DATA_URI) {
                          setLogoSrc(SAGB_PRINT_FALLBACK_LOGO_DATA_URI);
                        }
                      }}
                      className="sagb-print-logo-img shrink-0"
                    />
                    <div className="min-w-0">
                      <h1 className="text-[17px] sm:text-[19px] font-extrabold text-[#0A0A0A] leading-tight">
                        تقرير فكرة – قسم الأفكار | فريق TNT
                      </h1>
                      <p className="text-[11px] font-bold text-[#5A0A0E] mt-0.5">
                        بوابة ساجب (SAGB) · وثيقة داخلية رسمية · فكرة {index + 1} من {ideas.length}
                      </p>
                    </div>
                  </div>
                  <div
                    className={`shrink-0 text-center px-3 py-1.5 rounded-lg border ${GOLD_BORDER} ${GOLD_BG}`}
                  >
                    <div className={`text-[10px] font-bold ${GOLD_TEXT}`}>رقم الفكرة</div>
                    <div className="font-mono text-xs sm:text-sm font-extrabold text-[#0A0A0A]">
                      {ideaCode}
                    </div>
                    <div className="text-[9.5px] font-semibold text-[#52525B] mt-0.5 tabular-nums">
                      الطباعة: {printDateFormatted}
                    </div>
                  </div>
                </header>

                {/* Thin Gold Accent Divider */}
                <div
                  aria-hidden="true"
                  style={{
                    height: '2px',
                    width: '100%',
                    background: 'linear-gradient(to left, #C9A962, #E5D3A1, #5A0A0E)',
                  }}
                />

                {/* 1. بيانات الفكرة الكاملة */}
                <div className="space-y-2.5">
                  <h2 className="text-[13px] font-extrabold text-[#0A0A0A] flex items-center gap-2">
                    <span
                      aria-hidden="true"
                      className="inline-block w-1.5 h-4 rounded-full"
                      style={{ backgroundColor: '#C9A962' }}
                    />
                    <span>بيانات الفكرة الكاملة</span>
                  </h2>

                  <div className="sagb-print-avoid-break grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                    <div className="col-span-2 p-2 rounded-lg border border-zinc-300 bg-zinc-50 min-w-0">
                      <div className="text-[9.5px] font-bold text-[#52525B]">اسم الفكرة</div>
                      <div className="font-extrabold text-[#0A0A0A] text-[13px] mt-0.5 leading-snug">
                        {idea.title}
                      </div>
                    </div>
                    <div className="p-2 rounded-lg border border-zinc-300 bg-white min-w-0">
                      <div className="text-[9.5px] font-bold text-[#52525B]">مقدم الفكرة</div>
                      <div className="font-bold text-[#0A0A0A] mt-0.5">
                        {meta?.submitterName || idea.authorName}
                      </div>
                    </div>
                    <div className="p-2 rounded-lg border border-zinc-300 bg-white min-w-0">
                      <div className="text-[9.5px] font-bold text-[#52525B]">المجال</div>
                      <div className="font-bold text-[#0A0A0A] mt-0.5">{domainLabel}</div>
                    </div>
                    <div className="p-2 rounded-lg border border-zinc-300 bg-white min-w-0">
                      <div className="text-[9.5px] font-bold text-[#52525B]">تاريخ التقديم</div>
                      <div className="font-bold text-[#0A0A0A] mt-0.5 tabular-nums">
                        {meta?.submittedDate || formatPortalDate(idea.createdAt, 'ar')}
                      </div>
                    </div>
                    <div className="p-2 rounded-lg border border-zinc-300 bg-white min-w-0">
                      <div className="text-[9.5px] font-bold text-[#52525B]">المدة المتوقعة</div>
                      <div className="font-bold text-[#0A0A0A] mt-0.5">
                        {meta?.estimatedDuration || '—'}
                      </div>
                    </div>
                    <div className="col-span-2 p-2 rounded-lg border border-zinc-300 bg-white min-w-0">
                      <div className="text-[9.5px] font-bold text-[#52525B]">الروابط والمرفقات</div>
                      <div className="font-semibold text-[#18181B] mt-0.5 leading-snug">
                        {meta?.attachmentsOrNotes || 'لا توجد مرفقات إضافية.'}
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2 text-[11px]">
                    <div className="sagb-print-avoid-break p-2.5 rounded-lg border border-zinc-300 bg-white">
                      <div className="text-[10.5px] font-extrabold text-[#0A0A0A] mb-1">
                        وصف الفكرة والمشكلة التي تعالجها
                      </div>
                      <p className="text-[#18181B] leading-relaxed whitespace-pre-line">
                        {parsedQuick.cleanDescription || '—'}
                      </p>
                    </div>

                    <div className="sagb-print-avoid-break grid grid-cols-2 gap-2">
                      <div className="p-2.5 rounded-lg border border-zinc-300 bg-white min-w-0">
                        <div className="text-[10.5px] font-extrabold text-[#0A0A0A] mb-1">
                          الهدف والفئة المستهدفة
                        </div>
                        <p className="text-[#18181B] leading-relaxed">
                          {parsedQuick.goalAndAudience || '—'}
                        </p>
                      </div>
                      <div className="p-2.5 rounded-lg border border-zinc-300 bg-white min-w-0">
                        <div className="text-[10.5px] font-extrabold text-[#0A0A0A] mb-1">
                          طريقة التنفيذ بإيجاز
                        </div>
                        <p className="text-[#18181B] leading-relaxed">
                          {meta?.executionSummary || '—'}
                        </p>
                      </div>
                    </div>

                    <div className="sagb-print-avoid-break grid grid-cols-2 gap-2">
                      <div className="p-2.5 rounded-lg border border-zinc-300 bg-white min-w-0">
                        <div className="text-[10.5px] font-extrabold text-[#0A0A0A] mb-1">
                          المتطلبات الأساسية
                        </div>
                        <p className="text-[#18181B] leading-relaxed">
                          {meta?.requirements?.length
                            ? meta.requirements.map((r) => getIdeaRequirementLabel(r)).join('، ')
                            : '—'}
                        </p>
                      </div>
                      <div className="p-2.5 rounded-lg border border-zinc-300 bg-white min-w-0">
                        <div className="text-[10.5px] font-extrabold text-[#0A0A0A] mb-1">
                          القيمة المضافة (ما الذي يميز الفكرة؟)
                        </div>
                        <p className="text-[#18181B] leading-relaxed">
                          {meta?.uniqueValue || '—'}
                        </p>
                      </div>
                    </div>
                  </div>
                </div>

                {/* 2. قسم التقييم الإداري */}
                <div className="space-y-2.5 pt-2 border-t border-zinc-300">
                  <div className="sagb-print-avoid-break flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-[13px] font-extrabold text-[#0A0A0A] flex items-center gap-2">
                      <span
                        aria-hidden="true"
                        className="inline-block w-1.5 h-4 rounded-full"
                        style={{ backgroundColor: '#5A0A0E' }}
                      />
                      <span>قسم التقييم الإداري ولجنة المراجعة</span>
                    </h2>
                    <span
                      className={`px-2.5 py-1 rounded-lg border ${GOLD_BORDER} ${GOLD_BG} text-[10.5px] font-bold text-[#0A0A0A] tabular-nums`}
                    >
                      متوسط تقييم الفريق: {avgTeamScore}
                    </span>
                  </div>

                  {canViewSensitiveDetails ? (
                    <>
                      {/* 5 Criteria Score Table — fixed layout for zero clipping */}
                      <div className="sagb-print-avoid-break overflow-hidden rounded-lg border border-zinc-400">
                        <table className="sagb-print-table text-[11px]">
                          <colgroup>
                            <col style={{ width: '9%' }} />
                            <col style={{ width: '67%' }} />
                            <col style={{ width: '24%' }} />
                          </colgroup>
                          <thead>
                            <tr
                              data-theme-static="dark"
                              style={{ backgroundColor: '#14141A', color: '#FFFFFF' }}
                            >
                              <th className="py-1.5 px-2.5 text-center font-extrabold border-l border-zinc-700 text-white">
                                #
                              </th>
                              <th className="py-1.5 px-2.5 text-right font-extrabold border-l border-zinc-700 text-white">
                                معيار التقييم
                              </th>
                              <th className="py-1.5 px-2.5 text-center font-extrabold text-white">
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
                                  style={{
                                    backgroundColor: cIdx % 2 === 0 ? '#FFFFFF' : '#F8F9FB',
                                  }}
                                >
                                  <td className="py-1.5 px-2.5 text-center font-bold text-[#52525B] border-t border-l border-zinc-300 tabular-nums">
                                    {cIdx + 1}
                                  </td>
                                  <td className="py-1.5 px-2.5 font-bold text-[#0A0A0A] border-t border-l border-zinc-300">
                                    {criterion.label}
                                  </td>
                                  <td className="py-1.5 px-2.5 text-center font-extrabold text-[#0A0A0A] border-t border-zinc-300 tabular-nums">
                                    {scoreVal > 0 ? `${scoreVal} / 5` : '— / 5'}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                          <tfoot>
                            <tr style={{ backgroundColor: '#FBF8F1', borderTop: '2px solid #C9A962' }}>
                              <td
                                colSpan={2}
                                className="py-1.5 px-2.5 font-extrabold text-[#0A0A0A] border-l border-[#C9A962]/50"
                              >
                                المجموع الكلي {gradeMeta && evalData ? `(${gradeMeta.label})` : ''}
                              </td>
                              <td className="py-1.5 px-2.5 text-center font-extrabold text-[#5A0A0E] text-[12.5px] tabular-nums">
                                {evalData
                                  ? `${evalData.totalScore} / ${IDEA_MAX_EVAL_SCORE}`
                                  : `— / ${IDEA_MAX_EVAL_SCORE}`}
                              </td>
                            </tr>
                          </tfoot>
                        </table>
                      </div>

                      {/* Evaluation Notes */}
                      <div className="sagb-print-avoid-break grid grid-cols-3 gap-2 text-[10.5px]">
                        <div className="p-2 rounded-lg border border-zinc-300 bg-white min-w-0">
                          <div className="font-extrabold text-[#0A0A0A] mb-0.5">نقاط القوة</div>
                          <p className="text-[#18181B] leading-relaxed">
                            {evalData?.strengths || '—'}
                          </p>
                        </div>
                        <div className="p-2 rounded-lg border border-zinc-300 bg-white min-w-0">
                          <div className="font-extrabold text-[#0A0A0A] mb-0.5">جوانب التطوير</div>
                          <p className="text-[#18181B] leading-relaxed">
                            {evalData?.improvements || '—'}
                          </p>
                        </div>
                        <div className="p-2 rounded-lg border border-zinc-300 bg-white min-w-0">
                          <div className="font-extrabold text-[#0A0A0A] mb-0.5">التوصيات</div>
                          <p className="text-[#18181B] leading-relaxed">
                            {evalData?.recommendations || '—'}
                          </p>
                        </div>
                      </div>

                      {/* Administrative Decision & Reviewer Role Badge */}
                      <div
                        className={`sagb-print-avoid-break p-2.5 rounded-lg border ${GOLD_BORDER} ${GOLD_BG} text-[11px] space-y-1`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-extrabold text-[#0A0A0A]">
                            القرار الإداري:{' '}
                            <span className="text-[#5A0A0E]">
                              {decisionMeta?.label || 'بانتظار التقييم الإداري'}
                            </span>
                          </span>
                          {(evalData?.reviewerName || idea.reviewedBy) && (
                            <span className="inline-flex flex-wrap items-center gap-1.5 text-[10px] font-semibold text-[#52525B]">
                              <span>
                                المراجع: {evalData?.reviewerName || idea.reviewedBy}
                                {evalData?.reviewDate ? ` (${evalData.reviewDate})` : ''}
                              </span>
                              {reviewerRoleLabel && (
                                <span className="sagb-pdf-role-badge">{reviewerRoleLabel}</span>
                              )}
                            </span>
                          )}
                        </div>
                        <p className="text-[#18181B] leading-relaxed">
                          <span className="font-bold">مبررات القرار: </span>
                          {evalData?.decisionRationale ||
                            (idea.feedback && !evalData ? idea.feedback : '—')}
                        </p>
                      </div>

                      {/* 3-Seat Committee Approval Signatures + Date */}
                      <div className="sagb-print-avoid-break grid grid-cols-4 gap-2 pt-1 text-[10px]">
                        <div className="p-2 rounded-lg border border-zinc-300 bg-white text-center min-w-0">
                          <div className="text-[9.5px] font-bold text-[#5A0A0E]">
                            مدير المراجعة
                          </div>
                          <div className="font-extrabold text-[#0A0A0A] mt-1 leading-snug">
                            {leadSigName || '________________'}
                          </div>
                        </div>
                        <div className="p-2 rounded-lg border border-zinc-300 bg-white text-center min-w-0">
                          <div className="text-[9.5px] font-bold text-[#52525B]">
                            النائب الأول
                          </div>
                          <div className="font-extrabold text-[#0A0A0A] mt-1 leading-snug">
                            {deputy1SigName || '________________'}
                          </div>
                        </div>
                        <div className="p-2 rounded-lg border border-zinc-300 bg-white text-center min-w-0">
                          <div className="text-[9.5px] font-bold text-[#52525B]">
                            النائب الثاني
                          </div>
                          <div className="font-extrabold text-[#0A0A0A] mt-1 leading-snug">
                            {deputy2SigName || '________________'}
                          </div>
                        </div>
                        <div className="p-2 rounded-lg border border-zinc-300 bg-zinc-50 text-center min-w-0">
                          <div className="text-[9.5px] font-bold text-[#52525B]">
                            تاريخ الاعتماد
                          </div>
                          <div className="font-extrabold text-[#0A0A0A] mt-1 tabular-nums">
                            {evalData?.approvalDate || '____ / __ / __'}
                          </div>
                        </div>
                      </div>
                    </>
                  ) : (
                    <div className="sagb-print-avoid-break p-3 rounded-lg border border-zinc-300 bg-zinc-50 text-[11px] text-[#52525B] flex items-center gap-2 font-semibold">
                      <Lock className="w-4 h-4 shrink-0 text-[#5A0A0E]" />
                      <span>
                        عرض التقييم الإداري الكامل وبيانات الاعتماد متاح فقط لأعضاء لجنة المراجعة
                        والأدمن وأصحاب صلاحية تصدير التقارير.
                      </span>
                    </div>
                  )}
                </div>

                {/* Page Footer */}
                <footer className="sagb-print-avoid-break pt-2.5 border-t border-zinc-300 flex items-center justify-between gap-2 text-[9.5px] font-semibold text-[#52525B]">
                  <span>صدر بواسطة: {exportedBy} · بوابة ساجب (SAGB) — فريق TNT</span>
                  <span className="tabular-nums">
                    فكرة {index + 1} من {ideas.length} · {ideaCode}
                  </span>
                </footer>
              </section>
            );
          })}
        </div>
      </div>
    </div>,
    document.body
  );
};
