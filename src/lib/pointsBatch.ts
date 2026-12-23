export const POINTS_REASON_MAX_LENGTH = 400;
export const POINTS_AUDIT_SUMMARY_MAX_LENGTH = 400;

export interface BatchPointsMemberResult {
  uid: string;
  displayName: string;
  newBalance?: number;
  entryId?: string;
  error?: string;
}

export interface BatchPointsResult {
  batchId: string;
  delta: number;
  succeeded: BatchPointsMemberResult[];
  failed: BatchPointsMemberResult[];
  globalError?: string;
}

function stripUnsafeMarkup(value: string): string {
  return value.replace(/[<>]/g, '').trim();
}

export function normalizeSearchText(value: string): string {
  return value
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .trim();
}

/**
 * Embeds a shared batch reference cleanly inside the immutable `reason` string
 * without adding extra keys to `points_ledger` (preserving strict firestore.rules).
 */
export function formatBatchPointsReason(
  rawReason: string,
  batchId: string,
  maxLength: number = POINTS_REASON_MAX_LENGTH
): string {
  const cleanReason = stripUnsafeMarkup(rawReason);
  const cleanBatchId = stripUnsafeMarkup(batchId);
  if (!cleanBatchId) {
    return cleanReason.slice(0, maxLength);
  }
  const tag = `[دفعة: ${cleanBatchId}]`;
  const separator = cleanReason ? ' ' : '';
  if (cleanReason.length + separator.length + tag.length <= maxLength) {
    return `${cleanReason}${separator}${tag}`;
  }
  const availableForReason = Math.max(0, maxLength - tag.length - separator.length - 1);
  if (availableForReason === 0) {
    return tag.slice(0, maxLength);
  }
  return `${cleanReason.slice(0, availableForReason).trimEnd()}… ${tag}`;
}

export function formatBatchAuditSummary(
  sign: string,
  batchId: string,
  reasonWithOrWithoutTag: string,
  maxLength: number = POINTS_AUDIT_SUMMARY_MAX_LENGTH
): string {
  const cleanReason = stripUnsafeMarkup(reasonWithOrWithoutTag);
  const prefix = `${sign} نقطة`;
  const tag = batchId && !cleanReason.includes(batchId) ? ` [دفعة: ${batchId}]` : '';
  const combined = `${prefix}${tag} — ${cleanReason}`;
  if (combined.length <= maxLength) {
    return combined;
  }
  return `${combined.slice(0, maxLength - 1).trimEnd()}…`;
}

export function extractPointsBatchTag(reason: string): string | null {
  const match = reason.match(/\[دفعة:\s*([a-zA-Z0-9_-]+)\]/);
  return match ? match[1] : null;
}

export function dedupeTargetUserIds(ids: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of ids) {
    const id = raw.trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    result.push(id);
  }
  return result;
}

export function computeSelectAllVisible(
  currentSelectedIds: string[],
  visibleIds: string[]
): string[] {
  return dedupeTargetUserIds([...currentSelectedIds, ...visibleIds]);
}

export function formatShortMembersCount(count: number, lang: 'ar' | 'en'): string {
  const safe = Math.max(0, Math.floor(count));
  if (lang === 'en') {
    return safe === 1 ? '1 member' : `${safe} members`;
  }
  if (safe === 0) return '0 أعضاء';
  if (safe === 1) return 'عضو واحد';
  if (safe === 2) return 'عضوان';
  if (safe >= 3 && safe <= 10) return `${safe} أعضاء`;
  return `${safe} عضواً`;
}

export function formatSelectedMembersCount(count: number, lang: 'ar' | 'en'): string {
  const safe = Math.max(0, Math.floor(count));
  if (lang === 'en') {
    return safe === 1 ? '1 member selected' : `${safe} members selected`;
  }
  if (safe === 0) return 'لم يتم تحديد أي عضو';
  if (safe === 1) return 'تم تحديد عضو واحد';
  if (safe === 2) return 'تم تحديد عضوين';
  if (safe >= 3 && safe <= 10) return `تم تحديد ${safe} أعضاء`;
  return `تم تحديد ${safe} عضواً`;
}

export function buildBatchSubmitLabel(
  mode: 'add' | 'deduct',
  selectedCount: number,
  submitting: boolean,
  lang: 'ar' | 'en'
): string {
  if (submitting) {
    return lang === 'en' ? 'Submitting batch...' : 'جارٍ اعتماد الحركات...';
  }
  const countLabel = formatShortMembersCount(selectedCount, lang);
  if (lang === 'en') {
    return mode === 'add'
      ? `Confirm & Award Points (${countLabel})`
      : `Confirm & Deduct Points (${countLabel})`;
  }
  return mode === 'add'
    ? `اعتماد ومنح النقاط (${countLabel})`
    : `اعتماد وخصم النقاط (${countLabel})`;
}

export function filterMembersForPoints<
  T extends { uid: string; displayName: string; title?: string; role: string },
>(
  members: T[],
  query: string,
  getRoleLabel: (role: string) => string
): T[] {
  const normalizedQuery = normalizeSearchText(query);
  if (!normalizedQuery) return members;
  return members.filter((member) => {
    const haystack = [
      member.displayName,
      member.title ?? '',
      member.role,
      getRoleLabel(member.role),
    ]
      .map(normalizeSearchText)
      .join(' ');
    return haystack.includes(normalizedQuery);
  });
}

export function formatBatchFirestoreError(err: unknown, lang: 'ar' | 'en' = 'ar'): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';
  const message =
    err instanceof Error ? err.message : typeof err === 'string' ? err : '';

  if (code.includes('permission-denied')) {
    return lang === 'en'
      ? 'Permission denied by database rules.'
      : 'رُفضت العملية من صلاحيات قاعدة البيانات.';
  }
  if (message === 'target_missing' || code.includes('not-found')) {
    return lang === 'en'
      ? 'Member record was not found.'
      : 'سجل العضو غير موجود في قاعدة البيانات.';
  }
  if (code.includes('unavailable') || code.includes('network')) {
    return lang === 'en'
      ? 'Network unavailable while saving.'
      : 'تعذّر الاتصال بقاعدة البيانات أثناء الحفظ.';
  }
  if (code.includes('deadline-exceeded')) {
    return lang === 'en' ? 'Request timed out.' : 'انتهت مهلة تنفيذ العملية.';
  }
  if (code.includes('aborted')) {
    return lang === 'en'
      ? 'Write conflict occurred; retry for this member.'
      : 'حدث تعارض أثناء التحديث؛ أعد المحاولة لهذا العضو.';
  }
  return lang === 'en'
    ? 'Failed to save points update for this member.'
    : 'تعذّر حفظ حركة النقاط لهذا العضو.';
}
