import React from 'react';
import { CheckCheck } from 'lucide-react';
import type { MemberProfile } from '../types/sagb';

interface MessageReceiptTicksProps {
  status: 'delivered' | 'seen';
  reader?: MemberProfile | null;
  lang?: 'ar' | 'en';
  seenAtLabel?: string;
}

export const MessageReceiptTicks: React.FC<MessageReceiptTicksProps> = ({
  status,
  reader,
  lang = 'ar',
  seenAtLabel,
}) => {
  const isEn = lang === 'en';
  const isSeen = status === 'seen';
  const label = isSeen
    ? isEn
      ? reader?.displayName
        ? `Seen by ${reader.displayName}${seenAtLabel ? ` · ${seenAtLabel}` : ''}`
        : 'Seen'
      : reader?.displayName
      ? `شوهدت بواسطة ${reader.displayName}${seenAtLabel ? ` · ${seenAtLabel}` : ''}`
      : 'شوهدت'
    : isEn
    ? 'Delivered'
    : 'تم الاستلام';

  const initials = (reader?.displayName || 'س').trim().slice(0, 1) || 'س';

  return (
    <span
      className="inline-flex items-center gap-1 shrink-0 select-none"
      title={label}
      aria-label={label}
      data-receipt-status={status}
    >
      <CheckCheck
        className="w-3.5 h-3.5"
        style={{ color: isSeen ? '#38BDF8' : '#9CA3AF' }}
        strokeWidth={2.4}
        aria-hidden="true"
      />
      {isSeen && reader && (
        <span
          className="w-3.5 h-3.5 rounded-full overflow-hidden border border-white/60 bg-[#6E0C12] text-[8px] font-bold text-white inline-flex items-center justify-center shrink-0"
          title={label}
        >
          {reader.photoURL ? (
            <img
              src={reader.photoURL}
              alt={reader.displayName}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover object-top"
            />
          ) : (
            initials
          )}
        </span>
      )}
    </span>
  );
};
