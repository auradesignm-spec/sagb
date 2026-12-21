import React, { useEffect, useState } from 'react';

interface AvatarProps {
  name: string;
  src?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<AvatarProps['size']>, string> = {
  sm: 'w-8 h-8 text-xs',
  md: 'w-10 h-10 text-sm',
  lg: 'w-14 h-14 text-lg',
  xl: 'w-20 h-20 text-2xl',
};

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'س';
  if (parts.length === 1) return parts[0].slice(0, 1);
  return `${parts[0][0]}${parts[1][0]}`;
}

export const Avatar: React.FC<AvatarProps> = ({
  name,
  src,
  size = 'md',
  className = '',
}) => {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  const showImage = Boolean(src) && !failed;

  return (
    <div
      className={`${SIZE_CLASSES[size]} relative shrink-0 rounded-lg overflow-hidden bg-[#1D1D26] border border-white/[0.1] flex items-center justify-center font-bold text-white select-none ${className}`}
    >
      {showImage ? (
        <img
          src={src}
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
    </div>
  );
};
