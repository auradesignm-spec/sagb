import React from 'react';
import { useLang } from '../lib/i18n';
import {
  getMemberMaroonBadges,
  sliceBadgesWithOverflow,
  type MinimalIdentityMember,
} from '../lib/memberIdentity';
import { AvatarWithFlame, type AvatarWithFlameProps } from './AvatarWithFlame';

export interface MaroonBadgeStripProps {
  member?: MinimalIdentityMember | null;
  /** Undefined shows all badges (full profile mode). Use 1 or 2 inside dense lists/cards. */
  maxBadges?: number;
  compact?: boolean;
  className?: string;
}

/**
 * Reusable Maroon role/position/department/permission badge strip.
 * Zero UID/name special-casing; strictly derived from member profile fields.
 */
export const MaroonBadgeStrip: React.FC<MaroonBadgeStripProps> = ({
  member,
  maxBadges,
  compact = false,
  className = '',
}) => {
  const lang = useLang();
  const badges = getMemberMaroonBadges(member, lang);
  if (badges.length === 0) return null;

  const { visible, overflowCount, overflowBadges } = sliceBadgesWithOverflow(badges, maxBadges);
  const overflowTitle = overflowBadges.map((b) => b.label).join(' · ');

  const padClass = compact ? 'px-1.5 py-0.5 text-[10px]' : 'px-2 py-0.5 text-[11px]';

  return (
    <div
      className={`flex flex-wrap items-center gap-1 ${className}`}
      data-testid="maroon-badge-strip"
    >
      {visible.map((badge) => {
        const styleClass =
          badge.kind === 'role'
            ? 'sagb-maroon-role-badge'
            : badge.kind === 'department'
            ? 'sagb-maroon-dept-badge'
            : 'sagb-maroon-perm-badge';

        return (
          <span
            key={badge.id}
            title={badge.title || badge.label}
            className={`inline-flex items-center rounded-md font-bold leading-tight whitespace-nowrap ${padClass} ${styleClass}`}
          >
            {badge.label}
          </span>
        );
      })}

      {overflowCount > 0 && (
        <span
          title={overflowTitle}
          className={`inline-flex items-center rounded-md font-mono font-bold leading-tight whitespace-nowrap tabular-nums bg-[#5A0A0E] text-white border border-[#6E0C12] ${padClass}`}
        >
          +{overflowCount}
        </span>
      )}
    </div>
  );
};

export interface MemberIdentityRowProps {
  member?: MinimalIdentityMember | null;
  fallbackName?: string;
  fallbackPhotoURL?: string;
  fallbackUid?: string;
  avatarSize?: AvatarWithFlameProps['size'];
  /** Undefined shows all badges. Pass 1–2 for dense rows/cards. */
  maxBadges?: number;
  compact?: boolean;
  subtitle?: React.ReactNode;
  nameExtra?: React.ReactNode;
  className?: string;
  nameClassName?: string;
  disablePreview?: boolean;
  showFlameChip?: boolean;
}

/**
 * Universal member identity row combining <AvatarWithFlame />, display name,
 * and Maroon Role/Position/Department/Permission badges.
 */
export const MemberIdentityRow: React.FC<MemberIdentityRowProps> = ({
  member,
  fallbackName = '',
  fallbackPhotoURL,
  fallbackUid,
  avatarSize = 'sm',
  maxBadges = 2,
  compact = false,
  subtitle,
  nameExtra,
  className = '',
  nameClassName = '',
  disablePreview = false,
  showFlameChip = true,
}) => {
  const displayName = member?.displayName || fallbackName;

  return (
    <div className={`flex items-center gap-2.5 min-w-0 ${className}`}>
      <AvatarWithFlame
        member={member}
        name={displayName}
        src={fallbackPhotoURL}
        uid={fallbackUid}
        size={avatarSize}
        disablePreview={disablePreview}
        showFlameChip={showFlameChip}
      />
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
          <span
            className={`font-bold text-white truncate ${
              compact ? 'text-xs' : 'text-sm'
            } ${nameClassName}`}
          >
            {displayName}
          </span>
          {nameExtra}
        </div>
        <MaroonBadgeStrip member={member} maxBadges={maxBadges} compact={compact} />
        {subtitle && <div className="text-[11px] text-[#A1A1AA] truncate">{subtitle}</div>}
      </div>
    </div>
  );
};
