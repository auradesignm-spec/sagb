import React, { useEffect, useState } from 'react';
import { isSafeLogoUrl } from '../lib/branding';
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
  logoMark = 'س',
  siteName = 'ساجب',
  size = 'sm',
  className = '',
}) => {
  const [imgFailed, setImgFailed] = useState(false);
  const trimmed = logoUrl.trim();
  const safeUrl =
    trimmed && (isSafeLogoUrl(trimmed) || isSameOriginBlobUrl(trimmed)) ? trimmed : '';

  useEffect(() => {
    setImgFailed(false);
  }, [safeUrl]);

  if (safeUrl && !imgFailed) {
    return (
      <span
        className={`inline-flex items-center justify-center shrink-0 overflow-hidden bg-white dark:bg-[#14141A] border border-black/10 dark:border-white/15 shadow-md transition-transform duration-200 ${SIZE_CLASSES[size]} ${className}`}
      >
        <img
          src={safeUrl}
          alt={siteName}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover"
        />
      </span>
    );
  }

  return (
    <span
      className={`inline-flex items-center justify-center shrink-0 bg-[#630404] text-white font-extrabold tracking-wide shadow-lg shadow-[#630404]/35 transition-transform duration-200 ${SIZE_CLASSES[size]} ${className}`}
    >
      {(logoMark || 'س').slice(0, 3)}
    </span>
  );
};
