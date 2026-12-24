import React, { useState } from 'react';
import { Star, Users } from 'lucide-react';
import { getIdeaCategoryMeta, IDEA_CATEGORIES, IDEA_STATUS_META } from '../config/ideaFormFields';
import { formatPortalDate, formatPortalDateTime } from '../lib/i18n';
import { getReviewerRoleMeta } from '../lib/ideaCommittee';
import { parseAdminEvaluationFromFeedback } from '../lib/ideaForms';
import {
  resolvePrintLogoSrc,
  SAGB_PRINT_FALLBACK_LOGO_DATA_URI,
  waitForReportPrintAssetsDetailed,
} from '../lib/printReport';
import type { IdeaReviewCommittee, IdeaSubmission } from '../types/sagb';

export const MAX_PDF_EXPORT_ITEMS = 50;
export const SAGB_PDF_LOGO_PATH = '/assets/aistudio/qqqq_2__99941ff8.png';

export interface FeaturedIdeasPrintReportProps {
  mode?: 'featured' | 'all';
  ideas: IdeaSubmission[];
  totalAvailable?: number;
  exportedBy: string;
  exportTimestamp?: string;
  logoUrl?: string;
  committee?: IdeaReviewCommittee;
}

const REPORT_CATEGORY_LABELS: Record<string, string> = {
  marketing: 'الأفكار التسويقية',
  entertainment: 'الأفكار الترفيهية',
  advertising: 'الأفكار الإعلانية',
  educational: 'الأفكار التعليمية',
};

const REPORT_STATUS_LABELS: Record<string, string> = {
  new: 'جديدة',
  reviewing: 'قيد المراجعة',
  approved: 'معتمدة',
  rejected: 'مرفوضة',
};

function formatSequentialIndex(index: number): string {
  return `#${String(index + 1).padStart(2, '0')}`;
}

/**
 * Waits for Cairo web fonts and all report images (including logo) before window.print().
 */
export async function waitForReportPrintAssets(container: HTMLElement | null): Promise<void> {
  await waitForReportPrintAssetsDetailed(container);
}

function findCommitteeRoleLabel(
  reviewerName: string | undefined,
  committee: IdeaReviewCommittee | undefined
): string | null {
  if (!reviewerName || !committee) return null;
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

export const FeaturedIdeasPrintReport: React.FC<FeaturedIdeasPrintReportProps> = ({
  mode = 'featured',
  ideas,
  totalAvailable,
  exportedBy,
  exportTimestamp,
  logoUrl,
  committee,
}) => {
  const [logoSrc, setLogoSrc] = useState<string>(() => resolvePrintLogoSrc(logoUrl));

  const resolvedTimestamp = exportTimestamp || new Date().toISOString();
  const cappedIdeas = ideas.slice(0, MAX_PDF_EXPORT_ITEMS);
  const originalCount = Math.max(totalAvailable ?? ideas.length, ideas.length);
  const isTruncated = originalCount > cappedIdeas.length;

  const isFeaturedReport = mode === 'featured';
  const reportTitle = isFeaturedReport
    ? 'تقرير أبرز الأفكار المختارة'
    : 'تقرير الأفكار المجمع';

  const ratedIdeas = cappedIdeas.filter((i) => (i.ratingCount ?? 0) > 0);
  const overallAvg =
    ratedIdeas.length > 0
      ? ratedIdeas.reduce((acc, item) => acc + (item.ratingAvg ?? 0), 0) / ratedIdeas.length
      : 0;

  return (
    <div dir="rtl" lang="ar" className="sagb-pdf-doc">
      {/* 1. Branded Executive Header */}
      <header className="sagb-pdf-header sagb-print-avoid-break">
        <div className="flex items-center gap-4 min-w-0">
          <img
            src={logoSrc}
            alt="شعار ساجب — SAGB"
            loading="eager"
            decoding="sync"
            onError={() => {
              if (logoSrc !== SAGB_PRINT_FALLBACK_LOGO_DATA_URI) {
                setLogoSrc(SAGB_PRINT_FALLBACK_LOGO_DATA_URI);
              }
            }}
            className="sagb-pdf-logo shrink-0"
          />
          <div className="min-w-0">
            <h1 className="sagb-pdf-title">{reportTitle}</h1>
            <p className="sagb-pdf-subtitle">قسم الأفكار — وكالة ساجب | فريق TNT</p>
          </div>
        </div>

        <div className="sagb-pdf-header-meta shrink-0">
          <div className="tabular-nums">
            <span className="sagb-pdf-meta-key">تاريخ التصدير: </span>
            <span>{formatPortalDateTime(resolvedTimestamp, 'ar')}</span>
          </div>
          <div>
            <span className="sagb-pdf-meta-key">أعدّه: </span>
            <span>{exportedBy}</span>
          </div>
          <div className="sagb-pdf-total-badge tabular-nums">
            <span>إجمالي الأفكار المختارة: </span>
            <strong>{cappedIdeas.length}</strong>
            {isTruncated && <span> من أصل {originalCount}</span>}
          </div>
        </div>
      </header>

      {/* Cap Notice when filtered set exceeds 50 */}
      {isTruncated && (
        <div className="sagb-pdf-notice">
          تنبيه: تم تحديد التقرير بأول {MAX_PDF_EXPORT_ITEMS} فكرة فقط من أصل {originalCount} فكرة
          لضمان جودة الطباعة وسرعة التصدير. يمكنك استخدام تصفية التصنيف أو التاريخ لتصدير دفعات إضافية.
        </div>
      )}

      {/* 2. Executive KPI Summary Bar (5 cells) */}
      <section aria-label="ملخص المؤشرات" className="sagb-pdf-kpi-grid sagb-print-avoid-break">
        {IDEA_CATEGORIES.map((cat) => {
          const count = cappedIdeas.filter((i) => getIdeaCategoryMeta(i.category).id === cat.id).length;
          return (
            <div key={cat.id} className="sagb-pdf-kpi">
              <div className="sagb-pdf-kpi-label">{REPORT_CATEGORY_LABELS[cat.id] || cat.label}</div>
              <div className="sagb-pdf-kpi-value tabular-nums">{count}</div>
            </div>
          );
        })}
        <div className="sagb-pdf-kpi sagb-pdf-kpi-avg">
          <div className="sagb-pdf-kpi-label">متوسط التقييم العام</div>
          <div className="sagb-pdf-kpi-value tabular-nums">
            {ratedIdeas.length > 0 ? overallAvg.toFixed(1) : '—'}
            <span className="sagb-pdf-kpi-denom"> / 10</span>
          </div>
        </div>
      </section>

      {/* 3. Structured Idea Cards */}
      <section aria-label="قائمة الأفكار" className="sagb-pdf-cards">
        {cappedIdeas.length === 0 ? (
          <div className="sagb-pdf-empty">لا توجد أفكار مطابقة للطباعة ضمن التحديد الحالي.</div>
        ) : (
          cappedIdeas.map((idea, index) => {
            const catMeta = getIdeaCategoryMeta(idea.category);
            const catLabel = REPORT_CATEGORY_LABELS[catMeta.id] || catMeta.label;
            const statusLabel =
              REPORT_STATUS_LABELS[idea.status] ||
              IDEA_STATUS_META[idea.status]?.label ||
              idea.status;
            const ratingCount = idea.ratingCount ?? 0;
            const ratingAvg = idea.ratingAvg ?? 0;
            const evalData =
              idea.adminEvaluation || parseAdminEvaluationFromFeedback(idea.feedback, idea.id);
            const reviewerName = evalData?.reviewerName || idea.reviewedBy || '';
            const reviewerRoleLabel = evalData?.reviewerRole
              ? getReviewerRoleMeta(evalData.reviewerRole)?.label ?? null
              : findCommitteeRoleLabel(reviewerName, committee);

            return (
              <article key={idea.id} className="sagb-pdf-card sagb-print-avoid-break">
                <div className="sagb-pdf-card-body">
                  {/* Top Row: Index + Category Pill + Status + Score Pill */}
                  <div className="sagb-pdf-card-top">
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <span className="sagb-pdf-index tabular-nums">
                        {formatSequentialIndex(index)}
                      </span>
                      <span className="sagb-pdf-cat-pill">{catLabel}</span>
                      {!isFeaturedReport && (
                        <span className="sagb-pdf-status-pill">{statusLabel}</span>
                      )}
                    </div>

                    <div className="sagb-pdf-score-pill shrink-0">
                      <div className="sagb-pdf-score-main tabular-nums">
                        <Star
                          className="w-3.5 h-3.5 shrink-0"
                          style={{ color: '#6E0C12', fill: '#6E0C12' }}
                        />
                        <span>{ratingCount > 0 ? ratingAvg.toFixed(1) : '—'}</span>
                        <span className="sagb-pdf-score-denom">/ 10</span>
                      </div>
                      <div className="sagb-pdf-score-votes tabular-nums">
                        <Users className="w-3 h-3 shrink-0" style={{ color: '#5A0A0E' }} />
                        <span>{ratingCount} مصوّت</span>
                      </div>
                    </div>
                  </div>

                  {/* Title & Full Description */}
                  <div className="space-y-1.5">
                    <h2 className="sagb-pdf-card-title">{idea.title}</h2>
                    <p className="sagb-pdf-card-desc">{idea.description}</p>
                  </div>

                  {idea.goal && (
                    <div className="sagb-pdf-note-box">
                      <span className="sagb-pdf-note-label">الهدف / ملاحظات إضافية: </span>
                      <span>{idea.goal}</span>
                    </div>
                  )}

                  {idea.feedback && (
                    <div className="sagb-pdf-note-box">
                      <div className="flex flex-wrap items-center gap-1.5 mb-0.5">
                        <span className="sagb-pdf-note-label">
                          ملاحظات المراجعة{reviewerName ? ` (${reviewerName})` : ''}:
                        </span>
                        {reviewerRoleLabel && (
                          <span className="sagb-pdf-role-badge">{reviewerRoleLabel}</span>
                        )}
                      </div>
                      <span>
                        {evalData
                          ? `النتيجة: ${evalData.totalScore}/25 — ${evalData.decisionRationale || '—'}`
                          : idea.feedback}
                      </span>
                    </div>
                  )}
                </div>

                {/* Metadata Footer Strip */}
                <div className="sagb-pdf-meta-strip">
                  <div>
                    <span className="sagb-pdf-meta-key">الناشر: </span>
                    <span className="sagb-pdf-meta-val">{idea.authorName}</span>
                  </div>
                  <span className="sagb-pdf-meta-sep" aria-hidden="true">|</span>
                  <div className="tabular-nums">
                    <span className="sagb-pdf-meta-key">تاريخ النشر: </span>
                    <span className="sagb-pdf-meta-val">{formatPortalDate(idea.createdAt, 'ar')}</span>
                  </div>
                  {(idea.featuredAt || isFeaturedReport) && (
                    <>
                      <span className="sagb-pdf-meta-sep" aria-hidden="true">|</span>
                      <div className="tabular-nums">
                        <span className="sagb-pdf-meta-key">تاريخ الحفظ ضمن أبرز الأفكار: </span>
                        <span className="sagb-pdf-meta-val">
                          {idea.featuredAt ? formatPortalDate(idea.featuredAt, 'ar') : '—'}
                        </span>
                      </div>
                    </>
                  )}
                </div>
              </article>
            );
          })
        )}
      </section>

      {/* 4. End-of-Document Footer */}
      <footer className="sagb-pdf-footer sagb-print-avoid-break">
        <span>وكالة ساجب (SAGB) — وثيقة داخلية خاصة بقسم الأفكار</span>
        <span className="tabular-nums">{formatPortalDate(resolvedTimestamp, 'ar')}</span>
      </footer>
    </div>
  );
};
