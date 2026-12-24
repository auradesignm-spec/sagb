import { isSafeLogoUrl, OFFICIAL_SAGB_LOGO_URL } from './branding';

/**
 * Self-contained Base64 SVG data URI for the official SAGB maroon "S" emblem.
 * Guarantees the logo renders instantaneously in Print / Save-as-PDF across
 * desktop and mobile browsers even when background-graphics are disabled or offline.
 */
const SAGB_EMBLEM_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80" width="80" height="80">' +
  '<rect x="2" y="2" width="76" height="76" rx="14" fill="#FFFFFF" stroke="#5A0A0E" stroke-width="3.5"/>' +
  '<path fill="#5A0A0E" d="M60 17H34C22.4 17 13 25.3 13 35.5c0 5.6 2.8 10.6 7.3 14H32.3c-3.3-2.1-5.5-5.5-5.5-9.5 0-6.2 5.4-11.2 12.1-11.2H60V17ZM20 63h26c11.6 0 21-8.3 21-18.5 0-5.6-2.8-10.6-7.3-14H47.7c3.3 2.1 5.5 5.5 5.5 9.5 0 6.2-5.4 11.2-12.1 11.2H20V63Z"/>' +
  '</svg>';

export const SAGB_PRINT_FALLBACK_LOGO_DATA_URI = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
  SAGB_EMBLEM_SVG
)}`;

/**
 * Resolves the safest print-ready logo URL for executive PDF reports.
 * Never returns an inverted/white-on-transparent asset.
 */
export function resolvePrintLogoSrc(customLogoUrl?: string | null): string {
  const trimmed = (customLogoUrl || '').trim();
  if (!trimmed || trimmed === OFFICIAL_SAGB_LOGO_URL) {
    return OFFICIAL_SAGB_LOGO_URL;
  }
  if (trimmed.startsWith('data:image/')) {
    return trimmed;
  }
  if (isSafeLogoUrl(trimmed)) {
    return trimmed;
  }
  return OFFICIAL_SAGB_LOGO_URL;
}

export function buildPdfDocumentTitle(reportLabel: string, itemCount?: number): string {
  const cleanLabel = reportLabel.trim().replace(/[<>:"/\\|?*]+/g, '-') || 'تقرير-الأفكار-ساجب';
  const countPart = typeof itemCount === 'number' && itemCount > 0 ? `-${itemCount}` : '';
  const datePart = new Date().toISOString().slice(0, 10);
  return `${cleanLabel}${countPart}-${datePart}`;
}

export interface PrintAssetReadiness {
  fontsReady: boolean;
  arabicFontLoaded: boolean;
  totalImages: number;
  readyImages: number;
  failedImages: number;
  timedOut: boolean;
}

/**
 * Waits for embedded Arabic webfonts (Cairo) and all <img> elements inside the
 * report container to finish loading & decoding before calling window.print().
 */
export async function waitForReportPrintAssetsDetailed(
  container: HTMLElement | null,
  timeoutMs = 3500
): Promise<PrintAssetReadiness> {
  let timedOut = false;
  let fontsReady = true;
  let arabicFontLoaded = true;
  let readyImages = 0;
  let failedImages = 0;

  const images = container ? Array.from(container.querySelectorAll('img')) : [];

  const timeoutPromise = new Promise<'timeout'>((resolve) => {
    window.setTimeout(() => resolve('timeout'), timeoutMs);
  });

  const work = async (): Promise<'done'> => {
    const tasks: Promise<unknown>[] = [];

    if (typeof document !== 'undefined' && 'fonts' in document && document.fonts) {
      tasks.push(
        (async () => {
          try {
            if (typeof document.fonts.load === 'function') {
              await Promise.allSettled([
                document.fonts.load('400 14px "Cairo"'),
                document.fonts.load('700 14px "Cairo"'),
                document.fonts.load('800 18px "Cairo"'),
              ]);
            }
            await document.fonts.ready;
            fontsReady = true;
            const loadedFamilies = Array.from(document.fonts)
              .filter((f) => f.status === 'loaded')
              .map((f) => f.family.replace(/['"]/g, '').toLowerCase());
            arabicFontLoaded = loadedFamilies.some((fam) => fam.includes('cairo'));
          } catch {
            fontsReady = false;
            arabicFontLoaded = false;
          }
        })()
      );
    }

    for (const img of images) {
      tasks.push(
        (async () => {
          if (!img.complete) {
            await new Promise<void>((resolve) => {
              const finish = () => {
                img.removeEventListener('load', finish);
                img.removeEventListener('error', finish);
                resolve();
              };
              img.addEventListener('load', finish, { once: true });
              img.addEventListener('error', finish, { once: true });
            });
          }
          if (img.naturalWidth > 0) {
            if (typeof img.decode === 'function') {
              await img.decode().catch(() => undefined);
            }
            readyImages += 1;
          } else {
            failedImages += 1;
          }
        })()
      );
    }

    await Promise.all(tasks);
    return 'done';
  };

  const result = await Promise.race([work(), timeoutPromise]);
  if (result === 'timeout') {
    timedOut = true;
  }

  // Allow two animation frames for layout & font metrics to settle before print snapshot
  await new Promise<void>((resolve) =>
    window.requestAnimationFrame(() => window.requestAnimationFrame(() => resolve()))
  );

  return {
    fontsReady,
    arabicFontLoaded,
    totalImages: images.length,
    readyImages,
    failedImages,
    timedOut,
  };
}

/**
 * Triggers window.print() safely with a temporary report document title
 * (used by browsers as the default Save-as-PDF filename) and restores it cleanly.
 */
export async function printReportWithSafeTitle(
  container: HTMLElement | null,
  reportTitle: string
): Promise<PrintAssetReadiness> {
  const readiness = await waitForReportPrintAssetsDetailed(container);
  const previousTitle = document.title;
  document.title = reportTitle;

  const restore = () => {
    document.title = previousTitle;
    window.removeEventListener('afterprint', restore);
  };
  window.addEventListener('afterprint', restore, { once: true });

  try {
    window.print();
  } finally {
    // Fallback restore for mobile browsers that do not reliably fire afterprint
    window.setTimeout(restore, 1500);
  }

  return readiness;
}
