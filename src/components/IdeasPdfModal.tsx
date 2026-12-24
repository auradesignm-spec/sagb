import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Info, Loader2, Printer, X } from 'lucide-react';
import { usePortal } from '../context/PortalContext';
import { pickText, useLang } from '../lib/i18n';
import {
  buildPdfDocumentTitle,
  printReportWithSafeTitle,
} from '../lib/printReport';
import type { IdeaSubmission } from '../types/sagb';
import {
  FeaturedIdeasPrintReport,
  MAX_PDF_EXPORT_ITEMS,
} from './FeaturedIdeasPrintReport';

export { MAX_PDF_EXPORT_ITEMS };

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
  const { branding, ideaReviewCommittee } = usePortal();
  const lang = useLang();
  const isEn = lang === 'en';
  const reportRef = useRef<HTMLDivElement | null>(null);
  const [preparingPrint, setPreparingPrint] = useState(false);

  const exportTimestamp = useMemo(() => new Date().toISOString(), []);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.body.setAttribute('data-sagb-print-active', 'true');
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !preparingPrint) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.removeAttribute('data-sagb-print-active');
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [onClose, preparingPrint]);

  const isFeaturedReport = mode === 'featured';
  const previewTitle = isFeaturedReport
    ? pickText(lang, 'معاينة تقرير أبرز الأفكار المختارة', 'Featured Ideas PDF Preview')
    : pickText(lang, 'معاينة تقرير الأفكار المجمع', 'Compiled Ideas PDF Preview');

  const handlePrintPdf = async () => {
    if (preparingPrint || ideas.length === 0) return;
    setPreparingPrint(true);
    try {
      await printReportWithSafeTitle(
        reportRef.current,
        buildPdfDocumentTitle(
          isFeaturedReport ? 'أبرز-الأفكار' : 'الأفكار-المجمع',
          ideas.length
        )
      );
    } finally {
      setPreparingPrint(false);
    }
  };

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      dir="rtl"
      role="dialog"
      aria-modal="true"
      aria-label={previewTitle}
      className="sagb-print-portal fixed inset-0 z-[120] bg-black/85 backdrop-blur-sm flex items-start justify-center overflow-y-auto p-2 sm:p-6"
    >
      <div className="sagb-print-sheet rounded-2xl shadow-2xl overflow-hidden bg-white text-[#0A0A0A]">
        {/* Non-print Action Toolbar */}
        <div
          dir={isEn ? 'ltr' : 'rtl'}
          data-theme-static="dark"
          className="no-print px-4 sm:px-6 py-3.5 bg-[#14141A] text-white border-b border-white/[0.12] flex flex-wrap items-center justify-between gap-3"
        >
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-extrabold leading-snug">{previewTitle}</h2>
            <p className="text-[11px] sm:text-xs text-zinc-300 mt-0.5">
              {pickText(
                lang,
                'قالب A4 عمودي باتجاه RTL — يتم إخفاء جميع عناصر الواجهة تلقائياً أثناء الطباعة.',
                'Executive A4 portrait RTL template — all app chrome is automatically hidden on print.'
              )}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={preparingPrint || ideas.length === 0}
              onClick={() => void handlePrintPdf()}
              className="sagb-btn-red sagb-btn-sheen sagb-cta-glow inline-flex items-center gap-2 px-4 py-2 rounded-xl text-white text-xs sm:text-sm font-extrabold cursor-pointer disabled:opacity-60 whitespace-nowrap"
            >
              {preparingPrint ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Printer className="w-4 h-4" />
              )}
              <span>
                {preparingPrint
                  ? pickText(lang, 'جارٍ تجهيز الملف...', 'Preparing...')
                  : pickText(lang, 'طباعة / حفظ PDF', 'Print / Save PDF')}
              </span>
            </button>
            <button
              type="button"
              aria-label={pickText(lang, 'إغلاق المعاينة', 'Close preview')}
              onClick={onClose}
              className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Non-print Desktop & Mobile Print Settings Tip */}
        <div
          dir="rtl"
          data-theme-static="dark"
          className="no-print px-4 sm:px-6 py-2 bg-[#0F0F13] text-zinc-200 border-b border-white/[0.08] flex flex-wrap items-center gap-2 text-[11px] font-semibold"
        >
          <Info className="w-3.5 h-3.5 text-[#C9A962] shrink-0" />
          <span>
            لأفضل نتيجة PDF على الكمبيوتر والجوال: اختر حجم الورق <strong>A4</strong> · الاتجاه{' '}
            <strong>عمودي</strong> · المقياس <strong>100%</strong> · فعّل{' '}
            <strong>رسومات الخلفية</strong> · أوقف <strong>الرؤوس والتذييلات</strong>.
          </span>
        </div>

        {/* Always-Crisp-White RTL Arabic Executive Report */}
        <div ref={reportRef} className="bg-white">
          <FeaturedIdeasPrintReport
            mode={mode}
            ideas={ideas}
            totalAvailable={totalAvailable}
            exportedBy={exportedBy}
            exportTimestamp={exportTimestamp}
            logoUrl={branding.logoUrl}
            committee={ideaReviewCommittee}
          />
        </div>
      </div>
    </div>,
    document.body
  );
};
