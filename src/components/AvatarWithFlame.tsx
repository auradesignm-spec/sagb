import React from 'react';
import { Flame } from 'lucide-react';
import { useLang } from '../lib/i18n';
import {
  computeFlameTier,
  type MinimalIdentityMember,
} from '../lib/memberIdentity';
import { withAvatarVersion, type AvatarAccessoryId } from '../lib/avatarAccessories';
import type { AvatarAccessoryConfig, UserRole } from '../types/sagb';
import { Avatar } from './Avatar';

export interface AvatarWithFlameProps {
  member?: MinimalIdentityMember | null;
  name?: string;
  src?: string;
  uid?: string;
  accessory?: AvatarAccessoryId;
  accessoryId?: string | null;
  accessoryConfig?: AvatarAccessoryConfig | null;
  customAccessoryUrl?: string | null;
  hideCustomAccessory?: boolean;
  size?: 'sm' | 'md' | 'lg' | 'xl' | '2xl';
  className?: string;
  wrapperClassName?: string;
  disablePreview?: boolean;
  showFlameChip?: boolean;
  previewMeta?: {
    role?: UserRole;
    title?: string;
  };
}

const CHIP_SIZE_CLASSES: Record<NonNullable<AvatarWithFlameProps['size']>, { box: string; icon: string }> = {
  sm: { box: 'w-3.5 h-3.5', icon: 'w-2 h-2' },
  md: { box: 'w-4 h-4', icon: 'w-2.5 h-2.5' },
  lg: { box: 'w-5 h-5', icon: 'w-3 h-3' },
  xl: { box: 'w-6 h-6', icon: 'w-3.5 h-3.5' },
  '2xl': { box: 'w-7 h-7', icon: 'w-4 h-4' },
};

/**
 * Universal avatar wrapper that renders the animated GPU-only engagement flame frame
 * for Tiers 1–3 while keeping Tier 0 completely clean. Driven purely from member stats/points
 * with zero hardcoded UID or name exceptions.
 */
export const AvatarWithFlame: React.FC<AvatarWithFlameProps> = ({
  member,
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
  wrapperClassName = '',
  disablePreview = false,
  showFlameChip = true,
  previewMeta,
}) => {
  const lang = useLang();
  const isEn = lang === 'en';

  const resolvedName = member?.displayName || name || '';
  const resolvedSrc = withAvatarVersion(member?.photoURL || src, member?.photoUpdatedAt);
  const resolvedUid = member?.uid || uid;
  const resolvedPreviewMeta =
    previewMeta || (member ? { role: member.role, title: member.title } : undefined);

  const flame = computeFlameTier(member);
  const tooltip = isEn ? flame.tooltipEn : flame.tooltipAr;

  const resolvedAccessory = accessory ?? member?.avatarAccessory;
  const resolvedAccessoryId =
    accessoryId !== undefined ? accessoryId : member?.avatarAccessoryId ?? null;
  const resolvedAccessoryConfig =
    accessoryConfig !== undefined ? accessoryConfig : member?.avatarAccessoryConfig ?? null;

  const avatarEl = (
    <Avatar
      name={resolvedName}
      src={resolvedSrc}
      uid={resolvedUid}
      accessory={resolvedAccessory}
      accessoryId={resolvedAccessoryId}
      accessoryConfig={resolvedAccessoryConfig}
      customAccessoryUrl={customAccessoryUrl}
      hideCustomAccessory={hideCustomAccessory}
      size={size}
      disablePreview={disablePreview}
      previewMeta={resolvedPreviewMeta}
      className={className}
    />
  );

  // Tier 0 stays completely clean without flame clutter
  if (flame.tier === 0) {
    return (
      <span
        className={`inline-flex shrink-0 ${wrapperClassName}`}
        title={tooltip}
        data-flame-tier={0}
      >
        {avatarEl}
      </span>
    );
  }

  const chipScale = CHIP_SIZE_CLASSES[size];

  return (
    <span
      className={`sagb-flame-wrap sagb-flame-wrap-t${flame.tier} ${wrapperClassName}`}
      title={tooltip}
      data-flame-tier={flame.tier}
      data-flame-score={flame.score}
    >
      <span className="sagb-flame-ring-base" aria-hidden="true" />
      <span className="sagb-flame-aura" aria-hidden="true" />
      {flame.tier === 3 && <span className="sagb-flame-crown-glow" aria-hidden="true" />}

      <span className="sagb-flame-inner">{avatarEl}</span>

      {showFlameChip && (
        <span
          aria-hidden="true"
          className={`sagb-flame-chip sagb-flame-chip-t${flame.tier} ${chipScale.box}`}
        >
          <Flame className={chipScale.icon} />
        </span>
      )}
    </span>
  );
};
