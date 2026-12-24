import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ClipboardCheck,
  Crown,
  Save,
  Search,
  Shield,
  ShieldCheck,
  UserMinus,
  Users,
  AlertCircle,
} from 'lucide-react';
import {
  assignCommitteeSeat,
  computeCommitteeReviewStats,
  getCommitteeSlotMeta,
  getReviewerRoleMeta,
  IDEA_COMMITTEE_ROLE_KEYS,
  IDEA_COMMITTEE_SLOTS,
  validateCommitteeAssignment,
} from '../lib/ideaCommittee';
import { pickText, useLang } from '../lib/i18n';
import type {
  IdeaCommitteeRole,
  IdeaReviewCommittee,
  IdeaSubmission,
  MemberProfile,
} from '../types/sagb';
import { AvatarWithFlame } from './AvatarWithFlame';

interface IdeaCommitteePanelProps {
  committee: IdeaReviewCommittee;
  members: MemberProfile[];
  ideas: ReadonlyArray<Pick<IdeaSubmission, 'reviewedBy' | 'adminEvaluation' | 'feedback'>>;
  editable?: boolean;
  compact?: boolean;
  onSave?: (
    next: Pick<IdeaReviewCommittee, 'lead_reviewer' | 'deputy_1' | 'deputy_2'>
  ) => Promise<{ ok: boolean; error?: string }>;
}

export const IdeaCommitteePanel: React.FC<IdeaCommitteePanelProps> = ({
  committee,
  members,
  ideas,
  editable = false,
  compact = false,
  onSave,
}) => {
  const lang = useLang();
  const [draft, setDraft] = useState<IdeaReviewCommittee>(committee);
  const [seatSearch, setSeatSearch] = useState('');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    setDraft(committee);
  }, [committee]);

  const approvedMembers = useMemo(
    () =>
      members
        .filter((m) => m.approvalStatus === 'approved')
        .sort((a, b) => a.displayName.localeCompare(b.displayName, 'ar')),
    [members]
  );

  const filteredMembers = useMemo(() => {
    const q = seatSearch.trim().toLowerCase();
    if (!q) return approvedMembers;
    return approvedMembers.filter((m) =>
      `${m.displayName} ${m.title || ''} ${m.email || ''}`.toLowerCase().includes(q)
    );
  }, [approvedMembers, seatSearch]);

  const memberByUid = useMemo(
    () => new Map(members.map((m) => [m.uid, m])),
    [members]
  );

  const stats = useMemo(
    () => computeCommitteeReviewStats(editable ? draft : committee, ideas),
    [committee, draft, editable, ideas]
  );

  const isDirty = useMemo(() => {
    return IDEA_COMMITTEE_ROLE_KEYS.some(
      (slot) => (draft[slot]?.uid || '') !== (committee[slot]?.uid || '')
    );
  }, [committee, draft]);

  const assignedCount = useMemo(
    () => IDEA_COMMITTEE_ROLE_KEYS.filter((slot) => Boolean(draft[slot])).length,
    [draft]
  );

  const handleAssign = (slot: IdeaCommitteeRole, uid: string) => {
    setErrorMsg(null);
    setSuccessMsg(null);
    if (!uid) {
      const res = assignCommitteeSeat(draft, slot, null, 'admin');
      if (res.ok) setDraft(res.next);
      return;
    }
    const target = approvedMembers.find((m) => m.uid === uid);
    if (!target) return;
    const res = assignCommitteeSeat(draft, slot, target, 'admin');
    if (!res.ok) {
      setErrorMsg(res.error);
      return;
    }
    setDraft(res.next);
  };

  const handleSave = async () => {
    if (!onSave || saving) return;
    setErrorMsg(null);
    setSuccessMsg(null);

    const validation = validateCommitteeAssignment(draft);
    if (!validation.ok) {
      setErrorMsg(validation.error);
      return;
    }

    setSaving(true);
    try {
      const res = await onSave({
        lead_reviewer: draft.lead_reviewer,
        deputy_1: draft.deputy_1,
        deputy_2: draft.deputy_2,
      });
      if (!res.ok) {
        setErrorMsg(res.error || 'تعذر حفظ تشكيل اللجنة.');
      } else {
        setSuccessMsg('تم حفظ وتحديث تشكيل لجنة مراجعة الأفكار بنجاح.');
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <section
      dir="rtl"
      aria-label="لجنة مراجعة وتقييم الأفكار"
      className={`sagb-panel rounded-2xl border border-[#C9A962]/35 ${
        compact ? 'p-4' : 'p-5 sm:p-6'
      } space-y-4`}
    >
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-white/[0.08]">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-[#5A0A0E] text-white flex items-center justify-center shrink-0 shadow-lg shadow-[#5A0A0E]/25">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base sm:text-lg font-extrabold text-white leading-tight">
                {pickText(
                  lang,
                  'لجنة مراجعة وتقييم الأفكار (3 مقاعد)',
                  'Idea Review Committee (3 Seats)'
                )}
              </h3>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-[#C9A962]/55 bg-[#FBF8F1] dark:bg-[#C9A962]/12 text-[#6E521C] dark:text-[#E5C97B] text-[11px] font-extrabold tabular-nums">
                {assignedCount}/3 {pickText(lang, 'مُعيّن', 'Assigned')}
              </span>
              {editable && isDirty && (
                <span className="inline-flex items-center px-2 py-0.5 rounded-md border border-amber-500/50 bg-amber-500/15 text-amber-800 dark:text-amber-300 text-[11px] font-bold">
                  تغييرات غير محفوظة
                </span>
              )}
            </div>
            <p className="text-xs text-[#A1A1AA] mt-0.5">
              {pickText(
                lang,
                'يقتصر حق التقييم والاعتماد الإداري الرسمي للأفكار على أعضاء هذه اللجنة الثلاثة (المدير + نائبين) والأدمن الأعلى.',
                'Official administrative evaluations are restricted exclusively to these 3 appointed seats and Global Admins.'
              )}
            </p>
          </div>
        </div>

        {/* Review Coverage Summary */}
        <div className="flex items-center gap-2 shrink-0 text-xs tabular-nums">
          <div className="px-3 py-1.5 rounded-lg border border-white/[0.08] bg-white/[0.03] text-center">
            <div className="text-[10px] text-[#A1A1AA] font-bold">تم تقييمها</div>
            <div className="text-sm font-extrabold text-emerald-400">{stats.evaluatedIdeas}</div>
          </div>
          <div className="px-3 py-1.5 rounded-lg border border-white/[0.08] bg-white/[0.03] text-center">
            <div className="text-[10px] text-[#A1A1AA] font-bold">بانتظار المراجعة</div>
            <div className="text-sm font-extrabold text-amber-300">{stats.pendingIdeas}</div>
          </div>
        </div>
      </div>

      {/* Quick Search for Admin Assignment */}
      {editable && (
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="w-3.5 h-3.5 text-zinc-500 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={seatSearch}
              onChange={(e) => setSeatSearch(e.target.value)}
              placeholder="تصفية قائمة الأعضاء للاختيار السريع..."
              aria-label="تصفية قائمة أعضاء لجنة التقييم"
              className="w-full pr-9 pl-3 py-2 rounded-xl bg-[#0F0F13] border border-white/[0.1] text-xs text-white placeholder:text-zinc-500 focus:border-[#C9A962] focus:outline-none"
            />
          </div>
          <div className="text-[11px] font-semibold text-[#A1A1AA]">
            لا يمكن تعيين العضو نفسه في أكثر من مقعد داخل اللجنة.
          </div>
        </div>
      )}

      {/* 3 Role Cards */}
      <div className="grid md:grid-cols-3 gap-3">
        {IDEA_COMMITTEE_SLOTS.map((slotMeta) => {
          const seatSummary = stats.seats.find((s) => s.slot === slotMeta.slot);
          const seatMember = editable ? draft[slotMeta.slot] : committee[slotMeta.slot];
          const liveProfile = seatMember ? memberByUid.get(seatMember.uid) || null : null;
          const roleMeta = getReviewerRoleMeta(slotMeta.slot, lang);
          const isManager = slotMeta.tier === 'manager';

          const takenByOtherUids = new Set<string>();
          for (const other of IDEA_COMMITTEE_ROLE_KEYS) {
            if (other === slotMeta.slot) continue;
            const otherUid = draft[other]?.uid;
            if (otherUid) takenByOtherUids.add(otherUid);
          }

          return (
            <div
              key={slotMeta.slot}
              className={`rounded-xl p-3.5 border flex flex-col gap-3 transition-colors ${
                isManager
                  ? 'border-[#C9A962]/50 bg-[#191114]'
                  : 'border-white/[0.1] bg-[#0F0F13]'
              }`}
            >
              {/* Seat Title + Tier Icon */}
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    {isManager ? (
                      <Crown className="w-4 h-4 text-[#E5C97B] shrink-0" />
                    ) : (
                      <Shield className="w-4 h-4 text-zinc-400 shrink-0" />
                    )}
                    <span className="text-xs font-extrabold text-white leading-snug">
                      {slotMeta.labelAr}
                    </span>
                  </div>
                  {!compact && (
                    <p className="text-[11px] text-[#A1A1AA] mt-1 leading-relaxed">
                      {slotMeta.descriptionAr}
                    </p>
                  )}
                </div>
                {roleMeta && (
                  <span
                    className={`shrink-0 px-2 py-0.5 rounded-md border text-[10px] font-extrabold whitespace-nowrap ${roleMeta.uiClass}`}
                  >
                    {roleMeta.shortLabel}
                  </span>
                )}
              </div>

              {/* Assigned Member Display */}
              {seatMember ? (
                <div className="p-2.5 rounded-lg bg-white/[0.04] border border-white/[0.08] flex items-center gap-2.5 min-w-0">
                  <AvatarWithFlame
                    member={liveProfile}
                    name={seatMember.displayName}
                    src={liveProfile?.photoURL || seatMember.photoURL}
                    uid={seatMember.uid}
                    size="sm"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs sm:text-sm font-extrabold text-white truncate">
                      {liveProfile?.displayName || seatMember.displayName}
                    </div>
                    <div className="text-[11px] text-[#A1A1AA] truncate">
                      {liveProfile?.title || seatMember.title || 'عضو ساجب'}
                    </div>
                  </div>
                  {editable && (
                    <button
                      type="button"
                      onClick={() => handleAssign(slotMeta.slot, '')}
                      title={`إزالة تعيين ${slotMeta.shortLabelAr}`}
                      aria-label={`إزالة تعيين ${slotMeta.shortLabelAr}`}
                      className="p-1.5 rounded-lg text-zinc-400 hover:text-red-400 hover:bg-red-500/10 transition-colors cursor-pointer shrink-0"
                    >
                      <UserMinus className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ) : (
                <div className="p-3 rounded-lg border border-dashed border-white/[0.12] text-center text-xs text-zinc-500 font-semibold flex items-center justify-center gap-1.5">
                  <Users className="w-3.5 h-3.5" />
                  <span>شاغر — لم يُعيّن بعد</span>
                </div>
              )}

              {/* Per-Seat Review Metrics */}
              <div className="flex items-center justify-between gap-2 text-[11px] text-[#A1A1AA] pt-1 border-t border-white/[0.06] tabular-nums">
                <span className="inline-flex items-center gap-1 font-bold text-zinc-300">
                  <ClipboardCheck className="w-3.5 h-3.5 text-[#C9A962]" />
                  <span>{seatSummary?.evaluatedCount || 0} تقييم</span>
                </span>
                <span>
                  {seatSummary?.lastReviewDate
                    ? `آخر مراجعة: ${seatSummary.lastReviewDate}`
                    : 'لا توجد مراجعات بعد'}
                </span>
              </div>

              {/* Admin Selector */}
              {editable && (
                <div>
                  <label
                    htmlFor={`committee-seat-${slotMeta.slot}`}
                    className="sr-only"
                  >
                    اختيار عضو لمقعد {slotMeta.labelAr}
                  </label>
                  <select
                    id={`committee-seat-${slotMeta.slot}`}
                    value={seatMember?.uid || ''}
                    onChange={(e) => handleAssign(slotMeta.slot, e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-[#14141A] border border-white/[0.14] text-xs font-bold text-white focus:border-[#C9A962] focus:outline-none cursor-pointer"
                  >
                    <option value="">— بدون تعيين (شاغر) —</option>
                    {/* Keep current selection visible even if filtered out by search */}
                    {seatMember && !filteredMembers.some((m) => m.uid === seatMember.uid) && (
                      <option value={seatMember.uid}>
                        {seatMember.displayName} (الحالي)
                      </option>
                    )}
                    {filteredMembers.map((member) => {
                      const alreadyOther = takenByOtherUids.has(member.uid);
                      const otherSlot = alreadyOther
                        ? IDEA_COMMITTEE_ROLE_KEYS.find(
                            (k) => k !== slotMeta.slot && draft[k]?.uid === member.uid
                          )
                        : null;
                      const otherLabel = otherSlot
                        ? getCommitteeSlotMeta(otherSlot).shortLabelAr
                        : '';
                      return (
                        <option
                          key={member.uid}
                          value={member.uid}
                          disabled={alreadyOther}
                        >
                          {member.displayName}
                          {member.title ? ` — ${member.title}` : ''}
                          {alreadyOther ? ` (معيّن: ${otherLabel})` : ''}
                        </option>
                      );
                    })}
                  </select>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Save Feedback & Confirm Button */}
      {editable && (errorMsg || successMsg || onSave) && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-white/[0.08]">
          <div className="min-w-0 text-xs">
            {errorMsg && (
              <div
                role="alert"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-500/40 bg-red-500/12 text-red-300 font-bold"
              >
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}
            {!errorMsg && successMsg && (
              <div
                role="status"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/12 text-emerald-300 font-bold"
              >
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>{successMsg}</span>
              </div>
            )}
            {!errorMsg && !successMsg && committee.updatedAt && (
              <span className="text-[11px] text-[#A1A1AA] tabular-nums">
                آخر تحديث للتشكيل: {committee.updatedAt.slice(0, 10)}
              </span>
            )}
          </div>

          {onSave && (
            <div className="flex items-center gap-2 shrink-0">
              {isDirty && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => {
                    setDraft(committee);
                    setErrorMsg(null);
                    setSuccessMsg(null);
                  }}
                  className="px-3.5 py-2 rounded-xl border border-white/[0.14] text-xs font-bold text-zinc-200 hover:bg-white/[0.08] cursor-pointer disabled:opacity-50"
                >
                  تراجع
                </button>
              )}
              <button
                type="button"
                disabled={saving || !isDirty}
                onClick={() => void handleSave()}
                className="sagb-btn-red sagb-btn-sheen sagb-cta-glow inline-flex items-center gap-2 px-5 py-2 rounded-xl text-white text-xs sm:text-sm font-extrabold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
              >
                <Save className="w-4 h-4" />
                <span>{saving ? 'جارٍ حفظ اللجنة...' : 'حفظ تشكيل اللجنة'}</span>
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
