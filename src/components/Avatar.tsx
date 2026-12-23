import React, { useEffect, useState } from 'react';
import {
  computeAccessoryPositionPercent,
  useAvatarAccessory,
  useCustomAvatarAccessory,
  useLocalAvatar,
  type AvatarAccessoryId,
} from '../lib/avatarAccessories';
import { openMemberPreview } from '../lib/memberPreview';
import type { AvatarAccessoryConfig, UserRole } from '../types/sagb';

interface AvatarProps {
  name: string;
  src?: string;
  uid?: string;
  accessory?: AvatarAccessoryId;
  accessoryId?: string | null;
  accessoryConfig?: AvatarAccessoryConfig | null;
  customAccessoryUrl?: string | null;
  hideCustomAccessory?: boolean;
  size?: 'sm' | 'md' | 'lg' | 'xl' | '2xl';
  className?: string;
  disablePreview?: boolean;
  previewMeta?: {
    role?: UserRole;
    title?: string;
  };
}

const SIZE_CLASSES: Record<NonNullable<AvatarProps['size']>, string> = {
  sm: 'w-8 h-8 text-xs',
  md: 'w-10 h-10 text-sm',
  lg: 'w-14 h-14 text-lg',
  xl: 'w-20 h-20 text-2xl',
  '2xl': 'w-28 h-28 text-3xl',
};

const ACCESSORY_SCALE: Record<
  NonNullable<AvatarProps['size']>,
  { medal: string; tie: string; clip: string }
> = {
  sm: {
    medal: 'w-3.5 h-3.5 -bottom-1 -right-1',
    tie: 'w-3.5 h-4 -bottom-1.5 left-1/2 -translate-x-1/2',
    clip: 'w-4 h-3 -top-1.5 -right-1.5',
  },
  md: {
    medal: 'w-4 h-4 -bottom-1 -right-1',
    tie: 'w-4 h-4.5 -bottom-1.5 left-1/2 -translate-x-1/2',
    clip: 'w-5 h-3.5 -top-1.5 -right-1.5',
  },
  lg: {
    medal: 'w-6 h-6 -bottom-1.5 -right-1.5',
    tie: 'w-6 h-6.5 -bottom-2 left-1/2 -translate-x-1/2',
    clip: 'w-7 h-5 -top-2 -right-2',
  },
  xl: {
    medal: 'w-8 h-8 -bottom-2 -right-2',
    tie: 'w-8 h-8.5 -bottom-2.5 left-1/2 -translate-x-1/2',
    clip: 'w-10 h-7 -top-3 -right-3',
  },
  '2xl': {
    medal: 'w-10 h-10 -bottom-2.5 -right-2.5',
    tie: 'w-10 h-11 -bottom-3.5 left-1/2 -translate-x-1/2',
    clip: 'w-12 h-8.5 -top-3.5 -right-3.5',
  },
};

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'س';
  if (parts.length === 1) return parts[0].slice(0, 1);
  return `${parts[0][0]}${parts[1][0]}`;
}

export const AvatarAccessoryGraphic: React.FC<{
  accessory: AvatarAccessoryId;
  className?: string;
}> = ({ accessory, className = 'w-8 h-8' }) => {
  if (accessory === 'medal') {
    return (
      <svg
        viewBox="0 0 40 40"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={`${className} drop-shadow-md`}
        aria-hidden="true"
      >
        <path d="M12 4L20 18L15 20L7 6L12 4Z" fill="#8A0B0B" />
        <path d="M28 4L20 18L25 20L33 6L28 4Z" fill="#630404" />
        <circle cx="20" cy="24" r="12" fill="#D97706" stroke="#FEF3C7" strokeWidth="1.8" />
        <circle cx="20" cy="24" r="9.2" fill="#FBBF24" />
        <path
          d="M20 17.5L21.9 21.4L26.2 22L23.1 25L23.8 29.3L20 27.3L16.2 29.3L16.9 25L13.8 22L18.1 21.4L20 17.5Z"
          fill="#FFFBEB"
        />
      </svg>
    );
  }

  if (accessory === 'necktie') {
    return (
      <svg
        viewBox="0 0 44 46"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={`${className} drop-shadow-md`}
        aria-hidden="true"
      >
        <path d="M6 6L22 15L12 19L4 10L6 6Z" fill="#FFFFFF" stroke="#D4D4D8" strokeWidth="1" />
        <path d="M38 6L22 15L32 19L40 10L38 6Z" fill="#F4F4F5" stroke="#D4D4D8" strokeWidth="1" />
        <path d="M17.5 14H26.5L24.8 21H19.2L17.5 14Z" fill="#630404" />
        <path d="M19.2 21H24.8L29 36L22 44L15 36L19.2 21Z" fill="#8A0B0B" stroke="#FFFFFF" strokeWidth="1.1" />
        <path d="M19.5 26L25.5 23M18.2 31.5L26.6 27.8M17.2 36.5L27.5 32" stroke="#FCA5A5" strokeOpacity="0.45" strokeWidth="1.4" strokeLinecap="round" />
      </svg>
    );
  }

  if (accessory === 'hair-clip') {
    return (
      <svg
        viewBox="0 0 56 38"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={`${className} rotate-[16deg] drop-shadow-md`}
        aria-hidden="true"
      >
        <path d="M24 27L16 36L21 35L27 28L24 27Z" fill="#EC4899" />
        <path d="M32 27L40 36L35 35L29 28L32 27Z" fill="#DB2777" />
        <path
          d="M27 19C21 10 9 7 6 15C3 23 13 29 27 22Z"
          fill="#F472B6"
          stroke="#FCE7F3"
          strokeWidth="1.5"
        />
        <path
          d="M29 19C35 10 47 7 50 15C53 23 43 29 29 22Z"
          fill="#EC4899"
          stroke="#FCE7F3"
          strokeWidth="1.5"
        />
        <circle cx="28" cy="20" r="6" fill="#FCE7F3" stroke="#DB2777" strokeWidth="1.2" />
        <circle cx="26.2" cy="18.2" r="1.8" fill="#FFFFFF" />
      </svg>
    );
  }

  return null;
};

export const Avatar: React.FC<AvatarProps> = ({
  name,
  src,
  uid,
  accessory,
  accessoryId,
  accessoryConfig,
  customAccessoryUrl,
  hideCustomAccessory = false,
  size = 'md',
  className = '',
  disablePreview = false,
  previewMeta,
}) => {
  const [failed, setFailed] = useState(false);
  const [customAccFailed, setCustomAccFailed] = useState(false);
  const storedAccessory = useAvatarAccessory(accessory === undefined ? uid : null);
  const registeredCustom = useCustomAvatarAccessory(
    !hideCustomAccessory && !customAccessoryUrl && accessoryId ? accessoryId : null
  );
  const localAvatar = useLocalAvatar(uid);
  const resolvedAccessory: AvatarAccessoryId = accessory ?? storedAccessory;
  const resolvedSrc = src || localAvatar;
  const resolvedCustomUrl = hideCustomAccessory
    ? ''
    : (customAccessoryUrl || registeredCustom?.url || '').trim();
  const effectiveCustomConfig = accessoryConfig ?? registeredCustom?.defaultConfig ?? null;
  const canPreview = Boolean(uid && !disablePreview);

  useEffect(() => {
    setFailed(false);
  }, [resolvedSrc]);

  useEffect(() => {
    setCustomAccFailed(false);
  }, [resolvedCustomUrl]);

  const handleOpenPreview = (e: React.MouseEvent | React.KeyboardEvent) => {
    if (!canPreview || !uid) return;
    e.stopPropagation();
    openMemberPreview({
      uid,
      name,
      src: resolvedSrc,
      role: previewMeta?.role,
      title: previewMeta?.title,
    });
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (!canPreview) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      handleOpenPreview(e);
    }
  };

  const showImage = Boolean(resolvedSrc) && !failed;
  const showCustomAccessory = Boolean(resolvedCustomUrl) && !customAccFailed;
  const customPos = showCustomAccessory
    ? computeAccessoryPositionPercent(effectiveCustomConfig)
    : null;
  const scale = ACCESSORY_SCALE[size];

  return (
    <span
      role={canPreview ? 'button' : undefined}
      tabIndex={canPreview ? 0 : undefined}
      aria-label={canPreview ? `معاينة ملف ${name}` : undefined}
      title={canPreview ? `معاينة ملف ${name}` : undefined}
      onClick={canPreview ? handleOpenPreview : undefined}
      onKeyDown={canPreview ? handleKeyDown : undefined}
      className={`${SIZE_CLASSES[size]} relative shrink-0 select-none inline-flex ${
        canPreview
          ? 'cursor-pointer rounded-lg transition-transform duration-150 hover:scale-105 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#630404]'
          : ''
      }`}
    >
      <span
        className={`w-full h-full rounded-lg overflow-hidden bg-[#1D1D26] border border-[var(--border)] flex items-center justify-center font-bold text-white transition-colors ${
          canPreview ? 'hover:border-[#630404] hover:ring-2 hover:ring-[#630404]/35' : ''
        } ${className}`}
      >
        {showImage ? (
          <img
            src={resolvedSrc}
            alt={name}
            referrerPolicy="no-referrer"
            onError={() => setFailed(true)}
            className="w-full h-full object-cover object-top"
          />
        ) : (
          <span className="bg-gradient-to-br from-[#630404]/30 to-transparent w-full h-full flex items-center justify-center">
            {getInitials(name)}
          </span>
        )}
      </span>

      {showCustomAccessory && customPos ? (
        <span
          className="pointer-events-none absolute z-10 flex items-center justify-center"
          style={{
            left: `${customPos.leftPct}%`,
            top: `${customPos.topPct}%`,
            width: `${customPos.widthPct}%`,
            transform: customPos.transform,
          }}
        >
          <img
            src={resolvedCustomUrl}
            alt=""
            draggable={false}
            onError={() => setCustomAccFailed(true)}
            className="w-full h-auto max-h-full object-contain pointer-events-none select-none drop-shadow-md"
          />
        </span>
      ) : (
        resolvedAccessory !== 'none' && (
          <span
            className={`pointer-events-none absolute z-10 flex items-center justify-center ${
              resolvedAccessory === 'medal'
                ? scale.medal
                : resolvedAccessory === 'necktie'
                ? scale.tie
                : scale.clip
            }`}
          >
            <AvatarAccessoryGraphic accessory={resolvedAccessory} className="w-full h-full" />
          </span>
        )
      )}
    </span>
  );
};
