import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  Clock,
  Loader2,
  RotateCcw,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import { usePortal } from '../context/PortalContext';
import { formatPortalDateTime, pickText, roleLabel, useLang } from '../lib/i18n';
import {
  approvalStatusLabel,
  canModerateMember,
  moderationReasonSchema,
  SUSPEND_DURATION_OPTIONS,
  type ModerationAction,
  type SuspendDurationKey,
} from '../lib/memberModeration';
import type { ApprovalStatus, UserRole } from '../types/sagb';
import { Avatar } from './Avatar';

export interface ModerationTarget {
  uid: string;
  displayName: string;
  email?: string;
  role?: UserRole;
  title?: string;
  photoURL?: string;
  approvalStatus?: ApprovalStatus;
  moderationReason?: string;
  suspendedUntil?: string | null;
}

interface AdminMemberModerationModalProps {
  target: ModerationTarget | null;
  initialAction?: ModerationAction;
  onClose: () => void;
}

export const AdminMemberModerationModal: React.FC<AdminMemberModerationModalProps> = ({
  target,
  initialAction = 'suspend',
  onClose,
}) => {
  const { currentUser, suspendMember, banMember, restoreMember, deleteMemberAccount } = usePortal();
  const lang = useLang();
  const isEn = lang === 'en';

  const isRestricted =
    target?.approvalStatus === 'suspended' || target?.approvalStatus === 'banned';

  const availableTabs = useMemo<ModerationAction[]>(() => {
    const tabs: ModerationAction[] = [];
    if (isRestricted) tabs.push('restore');
    tabs.push('suspend', 'ban', 'delete');
    return tabs;
  }, [isRestricted]);

  const [action, setAction] = useState<ModerationAction>(initialAction);
  const [reason, setReason] = useState('');
  const [duration, setDuration] = useState<SuspendDurationKey>('7d');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [alsoBanOnDelete, setAlsoBanOnDelete] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!target) return;
    const defaultTab = availableTabs.includes(initialAction)
      ? initialAction
      : availableTabs[0] || 'suspend';
    setAction(defaultTab);
    setReason(target.moderationReason || '');
    setDuration('7d');
    setConfirmDelete(false);
    setAlsoBanOnDelete(false);
    setError('');
  }, [target?.uid, initialAction, availableTabs]);

  useEffect(() => {
    if (!target) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [target, saving, onClose]);

  if (!target) return null;

  const perm = canModerateMember(currentUser, target.uid, target.email);

  const tabMeta = (tab: ModerationAction) => {
    switch (tab) {
      case 'suspend':
        return {
          label: pickText(lang, 'توقيف مؤقت', 'Suspend'),
          icon: Clock,
        };
      case 'ban':
        return {
          label: pickText(lang, 'حظر نهائي', 'Ban'),
          icon: Ban,
        };
      case 'restore':
        return {
          label: pickText(lang, 'إعادة تفعيل', 'Restore'),
          icon: RotateCcw,
        };
      case 'delete':
        return {
          label: pickText(lang, 'حذف الحساب', 'Delete'),
          icon: Trash2,
        };
    }
  };

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!perm.allowed) {
      setError(isEn ? perm.reasonEn || 'Not allowed.' : perm.reasonAr || 'غير مسموح.');
      return;
    }
    setError('');

    if (action === 'suspend' || action === 'ban' || (action === 'delete' && alsoBanOnDelete)) {
      const parsed = moderationReasonSchema.safeParse(reason);
      if (!parsed.success) {
        setError(
          parsed.error.issues[0]?.message ||
            pickText(lang, 'تحقق من صيغة السبب.', 'Please check the reason text.')
        );
        return;
      }
    }

    if (action === 'delete' && !confirmDelete) {
      setError(
        pickText(
          lang,
          'يرجى تأكيد فهمك لإجراء الحذف عبر تحديد المربع أدناه.',
          'Please check the confirmation box below before deleting.'
        )
      );
      return;
    }

    setSaving(true);
    try {
      let res: { ok: boolean; error?: string };
      if (action === 'suspend') {
        res = await suspendMember(target.uid, reason.trim(), duration);
      } else if (action === 'ban') {
        res = await banMember(target.uid, reason.trim());
      } else if (action === 'restore') {
        res = await restoreMember(target.uid);
      } else {
        res = await deleteMemberAccount(target.uid, {
          alsoBan: alsoBanOnDelete,
          reason: reason.trim(),
        });
      }
      if (!res.ok) {
        setError(
          res.error || pickText(lang, 'تعذر تنفيذ الإجراء.', 'Could not complete the action.')
        );
        return;
      }
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const submitLabel = () => {
    if (saving) return pickText(lang, 'جارٍ التنفيذ...', 'Processing...');
    switch (action) {
      case 'suspend':
        return pickText(lang, 'تأكيد التوقيف المؤقت', 'Confirm Suspension');
      case 'ban':
        return pickText(lang, 'تأكيد الحظر النهائي', 'Confirm Permanent Ban');
      case 'restore':
        return pickText(lang, 'تأكيد إعادة التفعيل', 'Confirm Restore');
      case 'delete':
        return pickText(lang, 'تأكيد حذف الحساب', 'Confirm Delete Account');
    }
  };

  return (
    <div
      dir={isEn ? 'ltr' : 'rtl'}
      role="dialog"
      aria-modal="true"
      aria-labelledby="moderation-modal-title"
      onClick={() => {
        if (!saving) onClose();
      }}
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg max-h-[90dvh] flex flex-col rounded-2xl bg-[var(--surface)] border border-[var(--border)] shadow-2xl overflow-hidden text-[var(--text)]"
      >
        <div className="h-1 shrink-0 bg-[#6E0C12]" />

        {/* Header */}
        <div className="shrink-0 px-5 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#5A0A0E] text-white flex items-center justify-center shrink-0">
              <ShieldAlert className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 id="moderation-modal-title" className="text-base font-extrabold text-[var(--text)] truncate">
                {pickText(lang, 'إدارة حالة الحساب والإشراف', 'Account Moderation')}
              </h2>
              <p className="text-[11px] text-[var(--text-muted)] truncate">
                {pickText(
                  lang,
                  'إجراء خاص بالأدمن الرئيسي — يُسجّل في سجل التدقيق',
                  'Primary Admin only — recorded in audit log'
                )}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            aria-label={pickText(lang, 'إغلاق', 'Close')}
            className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-[var(--hover-bg)] cursor-pointer disabled:opacity-40"
          >
            <X className="w-4.5 h-4.5" />
          </button>
        </div>

        {/* Scrollable body */}
        <form onSubmit={(e) => void handleConfirm(e)} className="flex-1 min-h-0 flex flex-col">
          <div className="flex-1 min-h-0 overflow-y-auto px-5 py-4 space-y-4">
            {/* Target summary */}
            <div className="p-3.5 rounded-xl bg-[var(--hover-bg)] border border-[var(--border-subtle)] flex items-center gap-3">
              <Avatar name={target.displayName} src={target.photoURL} size="md" />
              <div className="min-w-0 flex-1">
                <div className="text-sm font-extrabold text-[var(--text)] truncate">
                  {target.displayName}
                </div>
                <div className="text-xs text-[var(--text-muted)] truncate">
                  {target.role ? roleLabel(target.role, lang) : pickText(lang, 'عضو', 'Member')}
                  {target.title ? ` · ${target.title}` : ''}
                </div>
                {target.email && (
                  <div dir="ltr" className="text-[11px] font-mono text-[var(--text-muted)] truncate mt-0.5">
                    {target.email}
                  </div>
                )}
              </div>
              {target.approvalStatus && (
                <span className="shrink-0 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-[#5A0A0E] text-white">
                  {approvalStatusLabel(target.approvalStatus, lang)}
                </span>
              )}
            </div>

            {!perm.allowed ? (
              <div
                role="alert"
                className="p-4 rounded-xl border border-red-500/40 bg-red-500/10 text-sm text-[var(--text)] flex items-start gap-2.5"
              >
                <AlertTriangle className="w-4.5 h-4.5 text-red-500 shrink-0 mt-0.5" />
                <span>{isEn ? perm.reasonEn : perm.reasonAr}</span>
              </div>
            ) : (
              <>
                {/* Action tabs */}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {availableTabs.map((tab) => {
                    const meta = tabMeta(tab);
                    const Icon = meta.icon;
                    const active = action === tab;
                    return (
                      <button
                        key={tab}
                        type="button"
                        onClick={() => {
                          setAction(tab);
                          setError('');
                        }}
                        className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                          active
                            ? 'bg-[#5A0A0E] border-[#6E0C12] text-white'
                            : 'bg-[var(--surface)] border-[var(--border)] text-[var(--text)] hover:bg-[var(--hover-bg)]'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5 shrink-0" />
                        <span>{meta.label}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Action details */}
                {action === 'suspend' && (
                  <div className="space-y-3">
                    <div className="p-3 rounded-lg border border-amber-500/40 bg-amber-500/10 text-xs text-[var(--text)] leading-relaxed">
                      {pickText(
                        lang,
                        'سيتم منع العضو مؤقتاً من دخول البوابة مع الاحتفاظ بسجلاته وعضوية أقسامه. يمكنك إعادة تفعيله في أي وقت.',
                        'The member will be temporarily locked out while preserving their records and department assignments. You can restore access anytime.'
                      )}
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-[var(--text)] mb-1.5">
                        {pickText(lang, 'مدة التوقيف', 'Suspension Duration')}
                      </label>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                        {SUSPEND_DURATION_OPTIONS.map((opt) => (
                          <button
                            key={opt.key}
                            type="button"
                            onClick={() => setDuration(opt.key)}
                            className={`px-3 py-2 rounded-lg border text-xs font-semibold cursor-pointer transition-colors ${
                              duration === opt.key
                                ? 'bg-[#5A0A0E] border-[#6E0C12] text-white'
                                : 'bg-[var(--surface)] border-[var(--border)] text-[var(--text)] hover:bg-[var(--hover-bg)]'
                            }`}
                          >
                            {isEn ? opt.labelEn : opt.labelAr}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div>
                      <label
                        htmlFor="mod-reason"
                        className="block text-xs font-bold text-[var(--text)] mb-1.5"
                      >
                        {pickText(lang, 'سبب التوقيف (يظهر للعضو)', 'Reason (shown to member)')}
                      </label>
                      <textarea
                        id="mod-reason"
                        rows={3}
                        maxLength={400}
                        value={reason}
                        onChange={(e) => setReason(e.target.value)}
                        placeholder={pickText(
                          lang,
                          'مثال: مراجعة إدارية مؤقتة أو مخالفة سياسات العمل...',
                          'e.g., Temporary administrative review or policy violation...'
                        )}
                        className="w-full px-3.5 py-2.5 rounded-lg bg-[var(--surface)] border border-[var(--border)] text-sm text-[var(--text)] placeholder:text-[var(--text-muted)] focus:border-[#6E0C12] resize-none"
                      />
                    </div>
                  </div>
                )}

                {action === 'ban' && (
                  <div className="space-y-3">
                    <div className="p-3 rounded-lg border border-red-500/40 bg-red-500/10 text-xs text-[var(--text)] leading-relaxed flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 text-red-500 shrink-0 mt-0.5" />
                      <span>
                        {pickText(
                          lang,
                          'الحظر النهائي يلغي جميع الأدوار والأقسام والصلاحيات فوراً، ويضيف الحساب لقائمة الحظر لمنع إعادة الدخول أو التسجيل.',
                          'Permanent ban immediately revokes all roles, departments, and permissions, and blocks re-entry or re-registration.'
                        )}
                      </span>
                    </div>
                    <div>
                      <label
                        htmlFor="mod-ban-reason"
                        className="block text-xs font-bold text-[var(--text)] mb-1.5"
                      >
                        {pickText(lang, 'سبب الحظر النهائي', 'Ban Reason')}
                      </label>
                      <textarea
                        id="mod-ban-reason"
                        rows={3}
                        maxLength={400}
                        value={reason}
                        onChange={(e) => setReason(e.target.value)}
                        placeholder={pickText(
                          lang,
                          'اذكر سبب الحظر لتوثيقه في سجل التدقيق...',
                          'State the reason for audit log records...'
                        )}
                        className="w-full px-3.5 py-2.5 rounded-lg bg-[var(--surface)] border border-[var(--border)] text-sm text-[var(--text)] placeholder:text-[var(--text-muted)] focus:border-[#6E0C12] resize-none"
                      />
                    </div>
                  </div>
                )}

                {action === 'restore' && (
                  <div className="space-y-3">
                    <div className="p-3.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 text-xs text-[var(--text)] leading-relaxed space-y-1.5">
                      <p className="font-bold">
                        {pickText(
                          lang,
                          'إعادة تفعيل الحساب وفك القيود',
                          'Restore account and lift restrictions'
                        )}
                      </p>
                      <p>
                        {pickText(
                          lang,
                          'سيتم مسح سبب الإيقاف/الحظر وإزالة الحساب من قائمة الحظر، ليعود إلى حالة (معتمد).',
                          'This clears the restriction reason, removes any ban entry, and restores status to Approved.'
                        )}
                      </p>
                    </div>
                    {target.suspendedUntil && (
                      <div className="text-xs text-[var(--text-muted)] flex items-center justify-between gap-2 px-1">
                        <span>{pickText(lang, 'موعد انتهاء الإيقاف السابق:', 'Previous expiry:')}</span>
                        <span dir="ltr" className="font-mono font-semibold text-[var(--text)] tabular-nums">
                          {formatPortalDateTime(target.suspendedUntil, lang)}
                        </span>
                      </div>
                    )}
                  </div>
                )}

                {action === 'delete' && (
                  <div className="space-y-3">
                    <div className="p-3.5 rounded-lg border border-red-500/40 bg-red-500/10 text-xs text-[var(--text)] leading-relaxed space-y-2">
                      <div className="flex items-start gap-2">
                        <AlertTriangle className="w-4 h-4 text-red-500 shrink-0 mt-0.5" />
                        <span>
                          {pickText(
                            lang,
                            'سيتم حذف ملف العضو، طلب الانضمام، بياناته الخاصة، وسجلات عضويته في الأقسام وصلاحيات الأدمن نهائياً من قاعدة البيانات.',
                            'This permanently deletes the member profile, join request, private info, department memberships, and admin markers from Firestore.'
                          )}
                        </span>
                      </div>
                      <p className="text-[11px] text-[var(--text-muted)]">
                        {pickText(
                          lang,
                          'ملاحظة: بيانات تسجيل الدخول الأساسية في Firebase Auth تظل قابلة للإدارة من لوحة تحكم Firebase Console.',
                          'Note: Core Firebase Auth credentials remain managed in the Firebase Console.'
                        )}
                      </p>
                    </div>

                    <label className="flex items-start gap-2.5 p-3 rounded-lg border border-[var(--border)] bg-[var(--hover-bg)] cursor-pointer text-xs text-[var(--text)]">
                      <input
                        type="checkbox"
                        checked={alsoBanOnDelete}
                        onChange={(e) => setAlsoBanOnDelete(e.target.checked)}
                        className="mt-0.5 accent-[#6E0C12] cursor-pointer"
                      />
                      <span>
                        <strong className="block font-bold">
                          {pickText(
                            lang,
                            'إدراج في قائمة الحظر لمنع إعادة التسجيل',
                            'Also add to ban list to block re-registration'
                          )}
                        </strong>
                        <span className="text-[var(--text-muted)]">
                          {pickText(
                            lang,
                            'موصى به إذا كان الحذف بسبب مخالفة أو عدم رغبة في عودة الحساب.',
                            'Recommended if deleting due to a violation or unwanted re-entry.'
                          )}
                        </span>
                      </span>
                    </label>

                    {alsoBanOnDelete && (
                      <div>
                        <label
                          htmlFor="mod-del-reason"
                          className="block text-xs font-bold text-[var(--text)] mb-1.5"
                        >
                          {pickText(lang, 'سبب الحظر المصاحب للحذف', 'Ban reason')}
                        </label>
                        <input
                          id="mod-del-reason"
                          type="text"
                          maxLength={400}
                          value={reason}
                          onChange={(e) => setReason(e.target.value)}
                          placeholder={pickText(lang, 'سبب مختصر للحظر...', 'Brief reason for ban...')}
                          className="w-full px-3.5 py-2 rounded-lg bg-[var(--surface)] border border-[var(--border)] text-sm text-[var(--text)] placeholder:text-[var(--text-muted)] focus:border-[#6E0C12]"
                        />
                      </div>
                    )}

                    <label className="flex items-start gap-2.5 p-3 rounded-lg border border-red-500/35 bg-[var(--surface)] cursor-pointer text-xs text-[var(--text)]">
                      <input
                        type="checkbox"
                        checked={confirmDelete}
                        onChange={(e) => setConfirmDelete(e.target.checked)}
                        className="mt-0.5 accent-[#6E0C12] cursor-pointer"
                      />
                      <span className="font-semibold">
                        {pickText(
                          lang,
                          `أؤكد رغبتي في حذف سجل "${target.displayName}" نهائياً من بوابة ساجب.`,
                          `I confirm permanently deleting "${target.displayName}" from SAGB Portal.`
                        )}
                      </span>
                    </label>
                  </div>
                )}
              </>
            )}

            {error && (
              <div
                role="alert"
                className="text-xs font-semibold text-red-500 bg-red-500/10 border border-red-500/35 rounded-lg px-3.5 py-2.5"
              >
                {error}
              </div>
            )}
          </div>

          {/* Pinned footer */}
          <div className="shrink-0 px-5 py-3.5 border-t border-[var(--border-subtle)] bg-[var(--surface)] flex items-center justify-end gap-2.5">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--hover-bg)] text-xs sm:text-sm font-semibold text-[var(--text)] cursor-pointer disabled:opacity-40"
            >
              {pickText(lang, 'إلغاء', 'Cancel')}
            </button>
            {perm.allowed && (
              <button
                type="submit"
                disabled={saving || (action === 'delete' && !confirmDelete)}
                className="sagb-btn-red sagb-btn-sheen inline-flex items-center justify-center gap-2 px-5 py-2 rounded-lg disabled:opacity-55 disabled:cursor-not-allowed text-white text-xs sm:text-sm font-bold cursor-pointer"
              >
                {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{submitLabel()}</span>
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
};
