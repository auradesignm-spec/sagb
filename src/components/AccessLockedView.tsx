import React from 'react';
import { ArrowLeft, ArrowRight, Lock } from 'lucide-react';
import { usePortal } from '../context/PortalContext';
import { pickText, useLang } from '../lib/i18n';
import { getSafeFallbackRoute } from '../lib/rbac';

export type AccessLockedVariant =
  | 'ideas'
  | 'planning'
  | 'management'
  | 'admin'
  | 'chat'
  | 'generic';

interface AccessLockedViewProps {
  variant?: AccessLockedVariant;
  sectionName?: string;
  onReturnHome?: () => void;
  compact?: boolean;
}

const SkeletonBlock: React.FC<{ className?: string }> = ({ className = '' }) => (
  <div className={`rounded-lg bg-[var(--hover-bg)] border border-[var(--border-subtle)] ${className}`} />
);

const LockedPlaceholderLayout: React.FC<{ variant: AccessLockedVariant }> = ({ variant }) => {
  if (variant === 'planning') {
    return (
      <div className="space-y-5 p-4 sm:p-6">
        <div className="flex items-center justify-between gap-4">
          <div className="space-y-2 w-1/2 max-w-xs">
            <SkeletonBlock className="h-7 w-3/4" />
            <SkeletonBlock className="h-4 w-full" />
          </div>
          <SkeletonBlock className="h-10 w-32 rounded-xl" />
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {[0, 1, 2].map((col) => (
            <div
              key={col}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] p-4 space-y-3"
            >
              <div className="flex items-center justify-between">
                <SkeletonBlock className="h-5 w-24" />
                <SkeletonBlock className="h-5 w-8 rounded-full" />
              </div>
              <div className="space-y-2.5">
                {[0, 1, 2].map((card) => (
                  <div
                    key={card}
                    className="rounded-lg border border-[var(--border-subtle)] p-3.5 space-y-2"
                  >
                    <SkeletonBlock className="h-4 w-4/5" />
                    <SkeletonBlock className="h-3 w-full" />
                    <div className="flex items-center justify-between pt-1">
                      <SkeletonBlock className="h-5 w-16 rounded-full" />
                      <SkeletonBlock className="h-6 w-6 rounded-full" />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (variant === 'management') {
    return (
      <div className="space-y-5 p-4 sm:p-6">
        <div className="space-y-2 max-w-md">
          <SkeletonBlock className="h-7 w-56" />
          <SkeletonBlock className="h-4 w-full" />
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] p-5 space-y-4">
            <SkeletonBlock className="h-5 w-40" />
            <SkeletonBlock className="h-10 w-full" />
            <SkeletonBlock className="h-24 w-full" />
            <div className="flex justify-end">
              <SkeletonBlock className="h-10 w-32 rounded-xl" />
            </div>
          </div>
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] p-5 space-y-3">
            <SkeletonBlock className="h-5 w-28" />
            {[0, 1, 2, 3].map((row) => (
              <div key={row} className="flex items-center gap-3">
                <SkeletonBlock className="h-9 w-9 rounded-full shrink-0" />
                <div className="flex-1 space-y-1.5">
                  <SkeletonBlock className="h-3.5 w-3/4" />
                  <SkeletonBlock className="h-3 w-1/2" />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (variant === 'admin') {
    return (
      <div className="space-y-5 p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-2 max-w-sm">
            <SkeletonBlock className="h-7 w-52" />
            <SkeletonBlock className="h-4 w-72 max-w-full" />
          </div>
          <SkeletonBlock className="h-10 w-44 rounded-xl" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {[0, 1, 2].map((stat) => (
            <div
              key={stat}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] p-4 space-y-2"
            >
              <SkeletonBlock className="h-3.5 w-24" />
              <SkeletonBlock className="h-8 w-16" />
            </div>
          ))}
        </div>
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] p-4 space-y-3">
          {[0, 1, 2, 3].map((row) => (
            <div
              key={row}
              className="flex items-center justify-between gap-3 py-2 border-b border-[var(--border-subtle)] last:border-b-0"
            >
              <div className="flex items-center gap-3 flex-1 min-w-0">
                <SkeletonBlock className="h-10 w-10 rounded-full shrink-0" />
                <div className="space-y-1.5 flex-1">
                  <SkeletonBlock className="h-4 w-40 max-w-full" />
                  <SkeletonBlock className="h-3 w-28 max-w-full" />
                </div>
              </div>
              <SkeletonBlock className="h-8 w-24 rounded-lg shrink-0" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (variant === 'chat') {
    return (
      <div className="space-y-4 p-4 sm:p-6">
        {[0, 1, 2, 3, 4].map((idx) => (
          <div key={idx} className="flex items-start gap-3">
            <SkeletonBlock className="h-9 w-9 rounded-full shrink-0" />
            <div className="flex-1 space-y-2">
              <div className="flex items-center gap-2">
                <SkeletonBlock className="h-3.5 w-24" />
                <SkeletonBlock className="h-3 w-16" />
              </div>
              <SkeletonBlock className={`h-4 ${idx % 2 === 0 ? 'w-3/4' : 'w-1/2'}`} />
              {idx % 3 === 0 && <SkeletonBlock className="h-4 w-2/5" />}
            </div>
          </div>
        ))}
        <div className="pt-4">
          <SkeletonBlock className="h-12 w-full rounded-xl" />
        </div>
      </div>
    );
  }

  // Default: 'ideas' or 'generic' card grid skeleton (zero sensitive records)
  return (
    <div className="space-y-5 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-2 max-w-md">
          <SkeletonBlock className="h-7 w-48" />
          <SkeletonBlock className="h-4 w-72 max-w-full" />
        </div>
        <div className="flex items-center gap-2">
          <SkeletonBlock className="h-10 w-28 rounded-xl" />
          <SkeletonBlock className="h-10 w-28 rounded-xl" />
        </div>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {[0, 1, 2, 3, 4, 5].map((card) => (
          <div
            key={card}
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] p-4 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <SkeletonBlock className="h-5 w-20 rounded-full" />
              <SkeletonBlock className="h-4 w-12" />
            </div>
            <SkeletonBlock className="h-5 w-4/5" />
            <SkeletonBlock className="h-3.5 w-full" />
            <SkeletonBlock className="h-3.5 w-3/4" />
            <div className="flex items-center justify-between pt-2">
              <div className="flex items-center gap-2">
                <SkeletonBlock className="h-7 w-7 rounded-full" />
                <SkeletonBlock className="h-3.5 w-20" />
              </div>
              <SkeletonBlock className="h-6 w-14 rounded-lg" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

/**
 * Reusable RBAC locked overlay rendered over a non-interactive grayscale skeleton.
 * Guarantees zero protected data is rendered or fetched for unauthorized users.
 */
export const AccessLockedView: React.FC<AccessLockedViewProps> = ({
  variant = 'generic',
  sectionName,
  onReturnHome,
  compact = false,
}) => {
  const { currentUser, setActiveRoute } = usePortal();
  const lang = useLang();
  const isEn = lang === 'en';
  const BackArrow = isEn ? ArrowLeft : ArrowRight;

  const handleReturn = () => {
    if (onReturnHome) {
      onReturnHome();
      return;
    }
    setActiveRoute(getSafeFallbackRoute(currentUser));
  };

  return (
    <div
      dir={isEn ? 'ltr' : 'rtl'}
      className={`relative w-full overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] ${
        compact ? 'min-h-[340px] flex-1' : 'min-h-[430px] sm:min-h-[520px]'
      }`}
    >
      {/* Muted, non-interactive grayscale skeleton placeholder (zero sensitive data) */}
      <div
        aria-hidden="true"
        className="w-full h-full grayscale pointer-events-none select-none opacity-45 blur-[1px]"
      >
        <LockedPlaceholderLayout variant={variant} />
      </div>

      {/* Centered Lock Overlay Card */}
      <div className="absolute inset-0 z-10 flex items-center justify-center p-4 sm:p-6 bg-[var(--bg)]/35 backdrop-blur-[2px]">
        <div
          role="alert"
          className="relative w-full max-w-md rounded-2xl border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] p-6 sm:p-8 text-center shadow-2xl overflow-hidden"
        >
          {/* Subtle SAGB maroon top hairline accent */}
          <div aria-hidden="true" className="absolute inset-x-0 top-0 h-1 bg-[#5A0A0E]" />

          <div className="w-16 h-16 mx-auto mb-5 rounded-full flex items-center justify-center border-2 border-[#5A0A0E]/35 bg-[#5A0A0E]/10 text-[#5A0A0E] dark:border-[#6E0C12] dark:bg-[#5A0A0E]/20 dark:text-white">
            <Lock className="w-7 h-7" aria-hidden="true" />
          </div>

          <h2 className="text-xl sm:text-2xl font-extrabold leading-snug text-[var(--text)]">
            {pickText(
              lang,
              'للأسف ليس لديك صلاحية في هذا القسم',
              'Sorry, you do not have permission for this section'
            )}
          </h2>

          {sectionName && (
            <p className="mt-1.5 text-sm font-bold text-[#5A0A0E] dark:text-[#f07b7b]">
              {sectionName}
            </p>
          )}

          <p className="mt-2.5 text-sm leading-relaxed text-[var(--text)]/70">
            {pickText(
              lang,
              'تواصل مع الإدارة لطلب صلاحية الوصول إلى هذا القسم.',
              'Contact management to request access to this section.'
            )}
          </p>

          <div className="mt-6 flex justify-center">
            <button
              type="button"
              onClick={handleReturn}
              className="sagb-btn-red sagb-btn-sheen inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-xl text-sm font-bold cursor-pointer"
            >
              <BackArrow className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{pickText(lang, 'العودة للرئيسية', 'Back to Home')}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
