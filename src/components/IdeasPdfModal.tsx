import React, { useMemo, useRef, useState } from 'react';
import { Loader2, Printer, X } from 'lucide-react';
import {
  FeaturedIdeasPrintReport,
  MAX_PDF_EXPORT_ITEMS,
  waitForReportPrintAssets,
} from './FeaturedIdeasPrintReport';
import { pickText, useLang } from '../lib/i18n';
import type { IdeaSubmission } from '../types/sagb';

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
  const lang = useLang();
  const isEn = lang === 'en';
  const reportRef = useRef<HTMLDivElement | null>(null);
  const [preparingPrint, setPreparingPrint] = useState(false);

  const exportTimestamp = useMemo(() => new Date().toISOString(), []);

  const isFeaturedReport = mode === 'featured';
  const previewTitle = isFeaturedReport
    ? pickText(lang, 'معاينة تقرير أبرز الأفكار المختارة', 'Featured Ideas PDF Preview')
    : pickText(lang, 'معاينة تقرير الأفكار المجمع', 'Compiled Ideas PDF Preview');

  const handlePrintPdf = async () => {
    if (preparingPrint) return;
    setPreparingPrint(true);
    try {
      await waitForReportPrintAssets(reportRef.current);
      window.print();
    } finally {
      setPreparingPrint(false);
    }
  };

  return (
    <div
      dir={isEn ? 'ltr' : 'rtl'}
      role="dialog"
      aria-modal="true"
      aria-label={previewTitle}
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-start justify-center overflow-y-auto p-4 sm:p-8 print-only-report"
    >
      <div className="w-full max-w-4xl rounded-xl shadow-2xl overflow-hidden bg-white print-only-report">
        {/* Non-print Action Toolbar */}
        <div className="no-print px-6 py-4 bg-[#14141A] text-white border-b border-white/[0.1] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold">{previewTitle}</h2>
            <p className="text-xs text-[#A1A1AA]">
              {pickText(
                lang,
                'قالب طباعة تنفيذي بخط Cairo المتصل — يظهر دائماً بخلفية بيضاء نقية وهوية ساجب العنابية.',
                'Executive A4 RTL print template using Cairo font — always renders crisp white with SAGB maroon accents.'
              )}
            </p>
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              disabled={preparingPrint}
              onClick={() => void handlePrintPdf()}
              className="sagb-btn-red sagb-btn-sheen sagb-cta-glow sagb-act-download inline-flex items-center gap-2 px-4 py-2 rounded-lg text-white text-sm font-bold cursor-pointer disabled:opacity-70"
            >
              {preparingPrint ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Printer className="w-4 h-4" />
              )}
              <span>
                {preparingPrint
                  ? pickText(lang, 'جاري تجهيز الملف...', 'Preparing...')
                  : pickText(lang, 'طباعة / تصدير PDF', 'Print / Export PDF')}
              </span>
            </button>
            <button
              type="button"
              aria-label={pickText(lang, 'إغلاق المعاينة', 'Close preview')}
              onClick={onClose}
              className="p-2 rounded-lg bg-white/[0.08] hover:bg-white/[0.15] text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Always-Crisp-White RTL Arabic Executive Report */}
        <div ref={reportRef} className="bg-white print-only-report">
          <FeaturedIdeasPrintReport
            mode={mode}
            ideas={ideas}
            totalAvailable={totalAvailable}
            exportedBy={exportedBy}
            exportTimestamp={exportTimestamp}
          />
        </div>
      </div>
    </div>
  );
};
