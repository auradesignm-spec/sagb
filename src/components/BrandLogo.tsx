import React, { useEffect, useState } from 'react';
import {
  isSafeLogoUrl,
  OFFICIAL_SAGB_LOGO_URL,
  OFFICIAL_SAGB_SITE_NAME,
} from '../lib/branding';
import { isSameOriginBlobUrl } from '../lib/localLogoStore';

interface BrandLogoProps {
  logoUrl?: string;
  logoMark?: string;
  siteName?: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<BrandLogoProps['size']>, string> = {
  sm: 'w-8 h-8 rounded-lg text-base',
  md: 'w-9 h-9 rounded-lg text-base',
  lg: 'w-10 h-10 rounded-lg text-lg',
};

export const BrandLogo: React.FC<BrandLogoProps> = ({
  logoUrl = '',
  siteName = OFFICIAL_SAGB_SITE_NAME,
  size = 'sm',
  className = '',
}) => {
  const [imgFailed, setImgFailed] = useState(false);
  const [emblemFailed, setEmblemFailed] = useState(false);
  const trimmed = logoUrl.trim();
  const isCustomUrl =
    Boolean(trimmed) &&
    trimmed !== OFFICIAL_SAGB_LOGO_URL &&
    (isSafeLogoUrl(trimmed) || isSameOriginBlobUrl(trimmed));

  useEffect(() => {
    setImgFailed(false);
  }, [trimmed]);

  if (isCustomUrl && !imgFailed) {
    return (
      <span
        className={`inline-flex items-center justify-center shrink-0 overflow-hidden bg-white dark:bg-[#14141A] border border-black/10 dark:border-white/15 shadow-md transition-transform duration-200 ${SIZE_CLASSES[size]} ${className}`}
      >
        <img
          src={trimmed}
          alt={siteName}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover"
        />
      </span>
    );
  }

  // Official SAGB emblem: pure white curved S inside deep maroon rounded square
  return (
    <span
      className={`inline-flex items-center justify-center shrink-0 overflow-hidden bg-[#630404] text-white font-extrabold shadow-lg shadow-[#630404]/35 transition-transform duration-200 ${SIZE_CLASSES[size]} ${className}`}
    >
      {!emblemFailed ? (
        <img
          src={OFFICIAL_SAGB_LOGO_URL}
          alt={siteName}
          onError={() => setEmblemFailed(true)}
          className="w-[64%] h-[64%] object-contain brightness-0 invert pointer-events-none select-none"
        />
      ) : (
        <svg
          viewBox="0 0 64 64"
          className="w-[60%] h-[60%] fill-white"
          aria-hidden="true"
        >
          <path d="M52 10H28C16.95 10 8 18.06 8 28c0 5.45 2.68 10.34 6.91 13.63H26.4c-3.13-2.06-5.2-5.4-5.2-9.23 0-6.08 5.2-11 11.6-11H52V10ZM12 54h24c11.05 0 20-8.06 20-18 0-5.45-2.68-10.34-6.91-13.63H37.6c3.13 2.06 5.2 5.4 5.2 9.23 0 6.08-5.2 11-11.6 11H12V54Z" />
        </svg>
      )}
    </span>
  );
};

