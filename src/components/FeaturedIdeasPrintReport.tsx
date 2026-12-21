import React from 'react';
import { Star, Users } from 'lucide-react';
import { getIdeaCategoryMeta, IDEA_CATEGORIES, IDEA_STATUS_META } from '../config/ideaFormFields';
import { formatPortalDate, formatPortalDateTime } from '../lib/i18n';
import type { IdeaSubmission } from '../types/sagb';

export const MAX_PDF_EXPORT_ITEMS = 50;
export const SAGB_PDF_LOGO_PATH = '/assets/aistudio/qqqq_2__99941ff8.png';

export interface FeaturedIdeasPrintReportProps {
  mode?: 'featured' | 'all';
  ideas: IdeaSubmission[];
  totalAvailable?: number;
  exportedBy: string;
  exportTimestamp?: string;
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
 * Waits for embedded web fonts (Cairo) and all images inside the report
 * container (including the SAGB header logo) before invoking window.print().
 */
export async function waitForReportPrintAssets(container: HTMLElement | null): Promise<void> {
  const timeoutPromise = new Promise<void>((resolve) => {
    window.setTimeout(resolve, 2500);
  });

  const tasks: Promise<unknown>[] = [];

  if (typeof document !== 'undefined' && 'fonts' in document && document.fonts?.ready) {
    tasks.push(document.fonts.ready);
  }

  if (container) {
    const images = Array.from(container.querySelectorAll('img'));
    for (const img of images) {
      if (img.complete) {
        if (typeof img.decode === 'function') {
          tasks.push(img.decode().catch(() => undefined));
        }
        continue;
      }
      tasks.push(
        new Promise<void>((resolve) => {
          const done = () => {
            img.removeEventListener('load', done);
            img.removeEventListener('error', done);
            resolve();
          };
          img.addEventListener('load', done, { once: true });
          img.addEventListener('error', done, { once: true });
        })
      );
    }
  }

  await Promise.race([Promise.all(tasks), timeoutPromise]);
  await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()));
}

export const FeaturedIdeasPrintReport: React.FC<FeaturedIdeasPrintReportProps> = ({
  mode = 'featured',
  ideas,
  totalAvailable,
  exportedBy,
  exportTimestamp,
}) => {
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
    <div
      dir="rtl"
      lang="ar"
      className="sagb-pdf-doc"
      style={{
        fontFamily: '"Cairo", ui-sans-serif, sans-serif',
        backgroundColor: '#FFFFFF',
        color: '#0A0A0A',
      }}
    >
      {/* 1. Branded Executive Header (Page 1) */}
      <header className="sagb-pdf-header">
        <div className="flex items-center gap-4 min-w-0">
          <img
            src={SAGB_PDF_LOGO_PATH}
            alt="شعار ساجب — SAGB"
            loading="eager"
            decoding="sync"
            className="sagb-pdf-logo shrink-0"
          />
          <div className="min-w-0">
            <h1 className="sagb-pdf-title">{reportTitle}</h1>
            <p className="sagb-pdf-subtitle">قسم الأفكار — وكالة ساجب</p>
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
      <section aria-label="ملخص المؤشرات" className="sagb-pdf-kpi-grid">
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
            const statusLabel = REPORT_STATUS_LABELS[idea.status] || IDEA_STATUS_META[idea.status]?.label || idea.status;
            const ratingCount = idea.ratingCount ?? 0;
            const ratingAvg = idea.ratingAvg ?? 0;

            return (
              <article key={idea.id} className="sagb-pdf-card">
                {/* Card Body Wrapper */}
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
                      <span className="sagb-pdf-note-label">
                        ملاحظات المراجعة{idea.reviewedBy ? ` (${idea.reviewedBy})` : ''}:{' '}
                      </span>
                      <span>{idea.feedback}</span>
                    </div>
                  )}
                </div>

                {/* Metadata Footer Strip (#F8F9FB) */}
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

      {/* 4. On-screen & End-of-Document Footer (print pages also carry @page running footer) */}
      <footer className="sagb-pdf-footer">
        <span>وكالة ساجب (SAGB) — وثيقة داخلية خاصة بقسم الأفكار</span>
        <span className="tabular-nums">{formatPortalDate(resolvedTimestamp, 'ar')}</span>
      </footer>
    </div>
  );
};
