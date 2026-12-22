import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Award,
  CheckCircle2,
  Clock,
  Flame,
  Mail,
  Phone,
  Shield,
  Sparkles,
  User,
  X,
} from 'lucide-react';
import { usePortal, type MemberPrivateInfo } from '../context/PortalContext';
import {
  buildFeaturedCountMap,
  computeForgivingStreak,
  formatDaysLabel,
} from '../lib/engagement';
import {
  departmentCopy,
  formatPortalDate,
  pickText,
  pointsCategoryLabel,
  roleLabel,
  taskStatusLabel,
  tierLabel,
  useLang,
} from '../lib/i18n';
import { MEMBER_PREVIEW_EVENT, type MemberPreviewTarget } from '../lib/memberPreview';
import { calculateTier, isAdminUser } from '../lib/rbac';
import type { AppRoute, UserRole } from '../types/sagb';
import { AvatarWithFlame } from './AvatarWithFlame';
import { MaroonBadgeStrip } from './MemberIdentityRow';

interface MemberProfilePreviewModalProps {
  onNavigate?: (route: AppRoute) => void;
}

export const MemberProfilePreviewModal: React.FC<MemberProfilePreviewModalProps> = ({
  onNavigate,
}) => {
  const {
    currentUser,
    members,
    departments,
    tasks,
    ideas,
    featuredIdeas,
    pointsLedger,
    joinRequests,
    loadMemberPrivateInfo,
  } = usePortal();
  const lang = useLang();
  const isEn = lang === 'en';

  const [target, setTarget] = useState<MemberPreviewTarget | null>(null);
  const [privateInfo, setPrivateInfo] = useState<MemberPrivateInfo | null>(null);
  const [loadingPrivate, setLoadingPrivate] = useState(false);

  useEffect(() => {
    const onOpen = (ev: Event) => {
      const detail = (ev as CustomEvent<MemberPreviewTarget>).detail;
      if (!detail?.uid) return;
      setTarget(detail);
    };
    window.addEventListener(MEMBER_PREVIEW_EVENT, onOpen);
    return () => window.removeEventListener(MEMBER_PREVIEW_EVENT, onOpen);
  }, []);

  useEffect(() => {
    if (!target) return;
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setTarget(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [target]);

  const member = useMemo(() => {
    if (!target) return null;
    if (currentUser && currentUser.uid === target.uid) return currentUser;
    return members.find((m) => m.uid === target.uid) || null;
  }, [target, currentUser, members]);

  const joinReq = useMemo(() => {
    if (!target || !currentUser || !isAdminUser(currentUser)) return null;
    return joinRequests.find((r) => r.uid === target.uid) || null;
  }, [target, currentUser, joinRequests]);

  const isSelf = Boolean(currentUser && target && currentUser.uid === target.uid);
  const viewerIsAdmin = Boolean(currentUser && isAdminUser(currentUser));
  const canViewPrivate = Boolean(target && (isSelf || viewerIsAdmin));

  // Lazily fetch PII strictly for Admins viewing another member (never for non-admins)
  useEffect(() => {
    if (!target || !viewerIsAdmin || isSelf) {
      setPrivateInfo(null);
      setLoadingPrivate(false);
      return;
    }
    let cancelled = false;
    setPrivateInfo(null);
    setLoadingPrivate(true);
    void loadMemberPrivateInfo(target.uid).then((info) => {
      if (!cancelled) {
        setPrivateInfo(info);
        setLoadingPrivate(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [target, viewerIsAdmin, isSelf, loadMemberPrivateInfo]);

  const displayName = member?.displayName || target?.name || '';
  const displayPhoto = member?.photoURL || target?.src;
  const displayRole: UserRole = member?.role || target?.role || 'member';
  const displayTitle =
    member?.title ||
    target?.title ||
    joinReq?.title ||
    pickText(lang, 'عضو فريق ساجب', 'SAGB Team Member');

  const points = member?.points ?? 0;
  const tier = calculateTier(points);

  const memberDepartments = useMemo(() => {
    if (!member) return [];
    return departments.filter(
      (d) =>
        member.role === 'admin' ||
        member.departmentIds.includes(d.id) ||
        member.headDepartmentIds.includes(d.id)
    );
  }, [member, departments]);

  const streak = useMemo(() => {
    if (!member) return null;
    return computeForgivingStreak({
      uid: member.uid,
      ideas,
      featuredIdeas,
      tasks,
      pointsLedger,
    });
  }, [member, ideas, featuredIdeas, tasks, pointsLedger]);

  const featuredCount = useMemo(() => {
    if (!member) return 0;
    return buildFeaturedCountMap(ideas, featuredIdeas)[member.uid] || 0;
  }, [member, ideas, featuredIdeas]);

  const memberTasks = useMemo(() => {
    if (!member) return [];
    return tasks.filter((t) => t.assigneeId === member.uid).slice(0, 3);
  }, [member, tasks]);

  const recentPoints = useMemo(() => {
    if (!member || !canViewPrivate) return [];
    return pointsLedger.filter((p) => p.targetUserId === member.uid).slice(0, 3);
  }, [member, canViewPrivate, pointsLedger]);

  const resolvedEmail = isSelf
    ? currentUser?.email || ''
    : viewerIsAdmin
    ? privateInfo?.email || member?.email || joinReq?.email || ''
    : '';
  const resolvedPhone = isSelf
    ? currentUser?.phone || ''
    : viewerIsAdmin
    ? privateInfo?.phone || member?.phone || joinReq?.phone || ''
    : '';
  const resolvedEmergencyPhone = isSelf
    ? currentUser?.emergencyPhone || ''
    : viewerIsAdmin
    ? privateInfo?.emergencyPhone || member?.emergencyPhone || joinReq?.emergencyPhone || ''
    : '';

  const showContactSection =
    canViewPrivate && (loadingPrivate || resolvedEmail || resolvedPhone || resolvedEmergencyPhone);

  return (
    <AnimatePresence>
      {target && currentUser && (
        <div
          className="fixed inset-0 z-[82] flex items-center justify-center p-4 no-print"
          role="dialog"
          aria-modal="true"
          aria-labelledby="member-preview-title"
          dir={isEn ? 'ltr' : 'rtl'}
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setTarget(null)}
            className="fixed inset-0 bg-black/70 backdrop-blur-sm"
            aria-hidden="true"
          />

          <motion.div
            initial={{ opacity: 0, y: 12, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.96 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="sagb-modal-surface relative z-10 w-full max-w-md max-h-[90vh] flex flex-col rounded-2xl shadow-2xl overflow-hidden"
          >
            {/* Top accent bar */}
            <div className="h-1.5 w-full bg-gradient-to-l from-[#630404] via-[#8A0B0B]/70 to-transparent shrink-0" />

            {/* Header */}
            <div className="px-5 py-3.5 border-b border-[var(--border-subtle)] flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <User className="w-4 h-4 text-[#630404] dark:text-[#e25d5d] shrink-0" />
                <span className="text-sm font-extrabold text-[var(--text)] truncate">
                  {pickText(lang, 'معاينة الملف الشخصي', 'Profile Preview')}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setTarget(null)}
                aria-label={pickText(lang, 'إغلاق', 'Close')}
                className="p-1.5 rounded-lg text-[var(--text)] opacity-60 hover:opacity-100 hover:bg-[var(--hover-bg)] transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Body */}
            <div className="p-5 space-y-5 overflow-y-auto">
              {/* Identity Hero */}
              <div className="flex items-start gap-4">
                <AvatarWithFlame
                  member={member}
                  name={displayName}
                  src={displayPhoto}
                  uid={target.uid}
                  disablePreview
                  size="lg"
                  className="border-[#630404]/40 shrink-0"
                />
                <div className="min-w-0 flex-1 pt-0.5">
                  <div className="text-xs font-bold text-[#630404] dark:text-[#f07b7b]">
                    {roleLabel(displayRole, lang)}
                    {member && <> · {tierLabel(tier.id, lang, tier.label)}</>}
                  </div>
                  <h2
                    id="member-preview-title"
                    className="text-xl font-extrabold text-[var(--text)] leading-relaxed pb-0.5 break-words"
                  >
                    {displayName}
                  </h2>
                  <MaroonBadgeStrip member={member || { uid: target.uid, displayName, role: displayRole, points }} className="mb-1.5" />
                  <p className="text-xs text-[var(--text)] opacity-70 break-words">
                    {displayTitle}
                  </p>
                  {isSelf && (
                    <span className="inline-flex items-center mt-2 px-2 py-0.5 rounded-md border border-[#630404]/35 bg-[#630404]/10 text-[10px] font-bold text-[#630404] dark:text-[#f07b7b]">
                      {pickText(lang, 'هذا ملفك الشخصي', 'This is you')}
                    </span>
                  )}
                </div>
              </div>

              {/* Departments */}
              {memberDepartments.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[11px] font-bold text-[var(--text)] opacity-60">
                    {pickText(lang, 'الأقسام المتاحة', 'Departments')}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {memberDepartments.map((d) => (
                      <span
                        key={d.id}
                        className="px-2.5 py-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--hover-bg)] text-xs font-semibold text-[var(--text)]"
                      >
                        {departmentCopy(d.slug, lang, d.name, d.description).name}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Points & Engagement Card */}
              {member && (
                <div className="p-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--hover-bg)] space-y-2.5">
                  <div className="flex items-end justify-between">
                    <span className="text-xs text-[var(--text)] opacity-70">
                      {pickText(lang, 'إجمالي النقاط', 'Total Points')}
                    </span>
                    <span className="font-mono text-2xl font-extrabold tabular-nums text-[var(--text)]">
                      {points}
                    </span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
                    <div
                      className="h-full bg-[#630404] transition-all duration-500"
                      style={{ width: `${tier.progressPercent}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-xs text-[var(--text)] opacity-75">
                    <span className="font-semibold text-[#630404] dark:text-[#f07b7b]">
                      {tierLabel(tier.id, lang, tier.label)}
                    </span>
                    <span className="font-mono tabular-nums">
                      {tier.nextPoints
                        ? `${tier.progressPercent}% / ${tier.nextPoints}`
                        : pickText(lang, 'أعلى مستوى', 'Max Tier')}
                    </span>
                  </div>

                  {(streak || featuredCount > 0) && (
                    <div className="pt-2.5 mt-1 border-t border-[var(--border-subtle)] flex flex-wrap items-center gap-2">
                      {streak && (
                        <>
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[#630404]/30 bg-[#630404]/10 text-[11px] font-bold text-[var(--text)] tabular-nums">
                            <Flame className="w-3.5 h-3.5 text-[#8A0B0B] shrink-0" />
                            <span>{formatDaysLabel(streak.currentStreak, lang)}</span>
                          </span>
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[var(--border-subtle)] bg-[var(--surface)] text-[11px] font-semibold text-[var(--text)] opacity-85">
                            <Shield className="w-3 h-3 text-[#8A0B0B] shrink-0" />
                            <span>
                              {streak.shieldsRemaining > 0
                                ? pickText(lang, 'درع شهري متاح', '1 Shield')
                                : pickText(lang, 'الدرع مفعّل', 'Shield Used')}
                            </span>
                          </span>
                        </>
                      )}
                      {featuredCount > 0 && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-amber-500/40 bg-amber-500/12 text-[11px] font-bold text-amber-700 dark:text-amber-300 tabular-nums">
                          <Sparkles className="w-3 h-3 shrink-0" />
                          <span>
                            {pickText(
                              lang,
                              `مُدرج في PDF (${featuredCount})`,
                              `Featured PDF (${featuredCount})`
                            )}
                          </span>
                        </span>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Contact Info (RBAC: Admin or Self only) */}
              {showContactSection && (
                <div className="p-3.5 rounded-xl border border-[var(--border-subtle)] space-y-2 text-xs text-[var(--text)]">
                  <div className="text-[11px] font-bold opacity-60">
                    {pickText(lang, 'بيانات التواصل (مرئية للإدارة وصاحب الحساب)', 'Contact Info (Admin / Owner)')}
                  </div>
                  {loadingPrivate ? (
                    <div className="opacity-60">{pickText(lang, 'جارٍ التحميل...', 'Loading...')}</div>
                  ) : (
                    <div className="space-y-1.5">
                      {resolvedEmail && (
                        <div className="flex items-center gap-2 min-w-0">
                          <Mail className="w-3.5 h-3.5 opacity-60 shrink-0" />
                          <span dir="ltr" className="font-mono truncate">
                            {resolvedEmail}
                          </span>
                        </div>
                      )}
                      {resolvedPhone && (
                        <div className="flex items-center gap-2 min-w-0">
                          <Phone className="w-3.5 h-3.5 opacity-60 shrink-0" />
                          <span dir="ltr" className="font-mono truncate">
                            {resolvedPhone}
                          </span>
                        </div>
                      )}
                      {resolvedEmergencyPhone && (
                        <div className="flex items-center gap-2 min-w-0">
                          <Phone className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                          <span className="opacity-70">
                            {pickText(lang, 'طوارئ:', 'Emergency:')}
                          </span>
                          <span dir="ltr" className="font-mono truncate">
                            {resolvedEmergencyPhone}
                          </span>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Achievements */}
              {member && member.achievements.length > 0 && (
                <div className="space-y-2">
                  <div className="text-xs font-extrabold text-[var(--text)] flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-[#8A0B0B]" />
                    <span>{pickText(lang, 'الإنجازات والأوسمة', 'Achievements')}</span>
                  </div>
                  <ul className="space-y-1.5">
                    {member.achievements.slice(0, 4).map((ach) => (
                      <li
                        key={ach}
                        className="flex items-center gap-2 text-xs text-[var(--text)] opacity-85"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        <span>{ach}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Current Tasks */}
              {memberTasks.length > 0 && (
                <div className="space-y-2">
                  <div className="text-xs font-extrabold text-[var(--text)] flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-[#8A0B0B]" />
                    <span>{pickText(lang, 'مهام حالية', 'Current Tasks')}</span>
                  </div>
                  <div className="divide-y divide-[var(--border-subtle)] rounded-xl border border-[var(--border-subtle)] px-3">
                    {memberTasks.map((t) => (
                      <div key={t.id} className="py-2.5">
                        <div className="text-xs font-bold text-[var(--text)] break-words">
                          {t.title}
                        </div>
                        <div className="text-[11px] text-[var(--text)] opacity-60 mt-0.5">
                          {taskStatusLabel(t.status, lang)} ·{' '}
                          <span className="font-mono tabular-nums">{t.dueDate}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Recent Points History (Admin or Self only) */}
              {recentPoints.length > 0 && (
                <div className="space-y-2">
                  <div className="text-xs font-extrabold text-[var(--text)] flex items-center gap-1.5">
                    <Award className="w-3.5 h-3.5 text-[#8A0B0B]" />
                    <span>{pickText(lang, 'آخر النقاط المسجلة', 'Recent Points')}</span>
                  </div>
                  <div className="divide-y divide-[var(--border-subtle)] rounded-xl border border-[var(--border-subtle)] px-3">
                    {recentPoints.map((entry) => (
                      <div
                        key={entry.id}
                        className="py-2.5 flex items-start justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-[var(--text)] break-words">
                            {entry.reason}
                          </div>
                          <div className="text-[11px] text-[var(--text)] opacity-60 mt-0.5">
                            {pointsCategoryLabel(entry.category, lang)} ·{' '}
                            {formatPortalDate(entry.createdAt, lang)}
                          </div>
                        </div>
                        <span
                          className={`font-mono text-xs font-extrabold tabular-nums shrink-0 ${
                            entry.delta >= 0
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-red-600 dark:text-red-400'
                          }`}
                        >
                          {entry.delta > 0 ? `+${entry.delta}` : entry.delta}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="px-5 py-3.5 border-t border-[var(--border-subtle)] flex items-center justify-end gap-2.5 shrink-0">
              {isSelf && onNavigate && (
                <button
                  type="button"
                  onClick={() => {
                    setTarget(null);
                    onNavigate('profile');
                  }}
                  className="sagb-btn-red px-4 py-2 rounded-xl text-xs font-extrabold cursor-pointer"
                >
                  {pickText(lang, 'فتح ملفي الشخصي', 'Open My Profile')}
                </button>
              )}
              <button
                type="button"
                onClick={() => setTarget(null)}
                className="px-4 py-2 rounded-xl border border-[var(--border)] text-xs font-bold text-[var(--text)] hover:bg-[var(--hover-bg)] transition-colors cursor-pointer"
              >
                {pickText(lang, 'إغلاق', 'Close')}
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
