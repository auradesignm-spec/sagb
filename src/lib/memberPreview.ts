import type { UserRole } from '../types/sagb';

export interface MemberPreviewTarget {
  uid: string;
  name: string;
  src?: string;
  role?: UserRole;
  title?: string;
}

export const MEMBER_PREVIEW_EVENT = 'sagb-open-member-preview';

export function openMemberPreview(target: MemberPreviewTarget): void {
  if (typeof window === 'undefined' || !target.uid) return;
  window.dispatchEvent(new CustomEvent<MemberPreviewTarget>(MEMBER_PREVIEW_EVENT, { detail: target }));
}
