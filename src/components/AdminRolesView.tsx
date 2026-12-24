import React, { useRef, useState } from 'react';
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import {
  Ban,
  Clock,
  Crown,
  GripVertical,
  Mail,
  PenLine,
  Phone,
  Plus,
  RotateCcw,
  ShieldCheck,
  Trash2,
  UserCog,
} from 'lucide-react';
import { usePortal } from '../context/PortalContext';
import { useDebouncedValue } from '../hooks/useQuotaGuards';
import { MAX_HEADS_PER_DEPARTMENT } from '../config/ideaFormFields';
import {
  departmentCopy,
  pickText,
  roleLabel,
  useLang,
} from '../lib/i18n';
import { departmentLabelArabic } from '../lib/onboarding';
import {
  approvalStatusLabel,
  canModerateMember,
  type ModerationAction,
} from '../lib/memberModeration';
import { canManagePermissions } from '../lib/permissions';
import { isAdminUser } from '../lib/rbac';
import type { Department, DepartmentSlug, JoinRequest, MemberProfile } from '../types/sagb';
import { AccessLockedView } from './AccessLockedView';
import { AdminEditMemberModal } from './AdminEditMemberModal';
import {
  AdminMemberModerationModal,
  type ModerationTarget,
} from './AdminMemberModerationModal';
import { AvatarWithFlame } from './AvatarWithFlame';
import { IdeaCommitteePanel } from './IdeaCommitteePanel';
import { MaroonBadgeStrip } from './MemberIdentityRow';
import { PermissionsDrawer } from './PermissionsDrawer';

const DraggablePoolMember: React.FC<{
  member: MemberProfile;
  joinReq?: JoinRequest;
  departments: Department[];
  onQuickAdd: (uid: string, deptId: DepartmentSlug) => void;
  onEdit: (member: MemberProfile) => void;
  onOpenPermissions: (member: MemberProfile) => void;
  onModerate?: (member: MemberProfile, action?: ModerationAction) => void;
  canModerate?: boolean;
}> = ({
  member,
  joinReq,
  departments,
  onQuickAdd,
  onEdit,
  onOpenPermissions,
  onModerate,
  canModerate,
}) => {
  const lang = useLang();
  const isEn = lang === 'en';
  const isPending = member.approvalStatus !== 'approved';
  const requestedDept = member.requestedDepartmentId || joinReq?.requestedDepartmentId || null;
  const secondaryDept = member.secondaryDepartmentId || joinReq?.secondaryDepartmentId || null;
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: `pool:${member.uid}`,
    data: { uid: member.uid, member },
  });

  const style = transform
    ? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)` }
    : undefined;

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`p-3 rounded-lg border flex flex-col gap-2.5 transition-opacity ${
        isPending
          ? 'bg-[#19130D] border-amber-500/40 shadow-[0_0_16px_rgba(245,158,11,0.08)]'
          : 'bg-[#0F0F13] border-white/[0.08]'
      } ${isDragging ? 'opacity-40' : 'opacity-100'}`}
    >
      <div className="flex flex-col items-start gap-1.5 w-full min-w-0">
        {/* Row 1: Full displayName on its own line */}
        <div className="w-full text-sm font-bold text-white whitespace-normal break-words leading-snug">
          {member.displayName}
        </div>

        {/* Row 2: Drag handle + Avatar + badges + compact action icons */}
        <div className="flex flex-wrap items-center gap-1.5 w-full">
          <button
            type="button"
            aria-label={pickText(lang, `سحب ${member.displayName}`, `Drag ${member.displayName}`)}
            {...listeners}
            {...attributes}
            className="p-1 text-zinc-500 hover:text-white cursor-grab active:cursor-grabbing shrink-0"
          >
            <GripVertical className="w-4 h-4" />
          </button>
          <AvatarWithFlame
            member={member}
            name={member.displayName}
            src={member.photoURL}
            uid={member.uid}
            previewMeta={{ role: member.role, title: member.title }}
            size="sm"
          />
          <MaroonBadgeStrip member={member} maxBadges={2} compact />
          <div className="flex items-center gap-0.5 shrink-0 ms-auto">
            <button
              type="button"
              aria-label={pickText(lang, `الصلاحيات الدقيقة لـ ${member.displayName}`, `Granular permissions for ${member.displayName}`)}
              title={pickText(lang, 'تعديل الصلاحيات الدقيقة', 'Granular Permissions')}
              onClick={() => onOpenPermissions(member)}
              className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-[#5A0A0E]/30 border border-transparent hover:border-[#6E0C12]/50 transition-colors cursor-pointer shrink-0"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              aria-label={pickText(lang, `تعديل ملف ${member.displayName}`, `Edit ${member.displayName}`)}
              title={pickText(lang, 'تعديل المسمى الوظيفي والملف الشخصي', 'Edit title & profile')}
              onClick={() => onEdit(member)}
              className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-[#630404]/20 border border-transparent hover:border-[#630404]/40 transition-colors cursor-pointer shrink-0"
            >
              <UserCog className="w-3.5 h-3.5" />
            </button>
            {canModerate && onModerate && (
              <button
                type="button"
                aria-label={pickText(lang, `إشراف وحظر ${member.displayName}`, `Moderate ${member.displayName}`)}
                title={pickText(lang, 'توقيف / حظر / حذف الحساب', 'Suspend / Ban / Delete')}
                onClick={() => onModerate(member, 'suspend')}
                className="p-1.5 rounded-lg text-zinc-400 hover:text-red-400 hover:bg-red-500/10 border border-transparent hover:border-red-500/35 transition-colors cursor-pointer shrink-0"
              >
                <Ban className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Row 3: Job title & permissions / pending request details */}
        {isPending ? (
          <div className="w-full space-y-1 text-xs text-zinc-300 whitespace-normal break-words leading-snug pt-0.5">
            {joinReq?.email && (
              <div className="flex items-center gap-1.5 min-w-0">
                <Mail className="w-3 h-3 text-zinc-500 shrink-0" />
                <span dir="ltr" className="font-mono break-all">
                  {joinReq.email}
                </span>
              </div>
            )}
            {joinReq?.phone && (
              <div className="flex items-center gap-1.5 min-w-0">
                <Phone className="w-3 h-3 text-zinc-500 shrink-0" />
                <span dir="ltr" className="font-mono break-all">
                  {joinReq.phone}
                </span>
              </div>
            )}
            <div className="text-amber-300 font-semibold whitespace-normal break-words">
              {pickText(lang, 'القسم المطلوب:', 'Requested:')}{' '}
              {requestedDept
                ? departmentCopy(requestedDept, lang, departmentLabelArabic(requestedDept), '').name
                : pickText(lang, 'غير محدد', 'Not specified')}
              {secondaryDept
                ? ` (${pickText(lang, 'ثانوي:', 'Secondary:')} ${
                    departmentCopy(secondaryDept, lang, departmentLabelArabic(secondaryDept), '').name
                  })`
                : ''}
            </div>
          </div>
        ) : (
          <div className="w-full space-y-0.5 text-xs whitespace-normal break-words leading-snug">
            <div className="font-semibold text-zinc-300 whitespace-normal break-words">
              {member.title}
            </div>
            <div className="text-[#A1A1AA] flex flex-wrap items-center gap-1 whitespace-normal break-words">
              {member.role === 'admin' && member.headDepartmentIds.length > 0 && (
                <Crown className="w-3 h-3 text-amber-400 shrink-0" aria-label={roleLabel('head', lang)} />
              )}
              <span>
                {member.role === 'admin' && member.headDepartmentIds.length > 0
                  ? `${roleLabel('admin', lang)} · ${roleLabel('head', lang)}`
                  : roleLabel(member.role, lang)}
              </span>{' '}
              · <span className="font-mono tabular-nums">{member.points}</span>
            </div>
          </div>
        )}
      </div>

      {/* Accessible quick-assign buttons for keyboard/touch users */}
      <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-white/[0.06]">
        {departments.map((d) => {
          const alreadyIn = member.departmentIds.includes(d.id);
          const isPreferred = isPending && requestedDept === d.id;
          const deptLabel = isEn
            ? d.id === 'management'
              ? 'Mgmt'
              : d.id === 'planning'
              ? 'Plan'
              : 'Ideas'
            : d.shortName;
          return (
            <button
              key={d.id}
              type="button"
              disabled={alreadyIn}
              onClick={() => onQuickAdd(member.uid, d.id)}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all whitespace-nowrap ${
                alreadyIn
                  ? 'text-[var(--text)] opacity-35 border border-[var(--border-subtle)] cursor-default'
                  : isPreferred
                  ? 'sagb-btn-red sagb-btn-sheen cursor-pointer'
                  : 'sagb-btn-white cursor-pointer'
              }`}
            >
              {!alreadyIn && <Plus className="w-3 h-3" />}
              <span>{deptLabel}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
};

const DepartmentColumn: React.FC<{
  department: Department;
  members: MemberProfile[];
  onToggleHead: (uid: string, deptId: DepartmentSlug) => void;
  onToggleWrite: (uid: string, deptId: DepartmentSlug) => void;
  onRemove: (uid: string, deptId: DepartmentSlug) => void;
  onEdit: (member: MemberProfile) => void;
  onOpenPermissions: (member: MemberProfile) => void;
  onModerate?: (member: MemberProfile, action?: ModerationAction) => void;
  canModerateMemberFn?: (member: MemberProfile) => boolean;
}> = ({
  department,
  members,
  onToggleHead,
  onToggleWrite,
  onRemove,
  onEdit,
  onOpenPermissions,
  onModerate,
  canModerateMemberFn,
}) => {
  const lang = useLang();
  const { isOver, setNodeRef } = useDroppable({
    id: department.id,
  });

  const assignedMembers = members.filter((m) => m.departmentIds.includes(department.id));
  const deptLocalized = departmentCopy(department.slug, lang, department.name, department.description);

  return (
    <div
      ref={setNodeRef}
      data-testid={`dept-drop-${department.id}`}
      className={`sagb-panel rounded-xl p-4 flex flex-col min-h-[380px] transition-all ${
        isOver ? 'border-[#630404] shadow-[0_0_24px_rgba(99, 4, 4,0.24)] bg-[#191114]' : ''
      }`}
    >
      <div className="pb-3 mb-3 border-b border-white/[0.08]">
        <div className="flex items-center justify-between gap-2 mb-1">
          <h3 className="text-base font-extrabold text-white">{deptLocalized.name}</h3>
          <span className="text-xs text-[#A1A1AA] tabular-nums whitespace-nowrap">
            {pickText(lang, `${assignedMembers.length} أعضاء`, `${assignedMembers.length} members`)}
          </span>
        </div>
        <div className="text-xs text-[#A1A1AA]">
          {pickText(lang, 'المديرون:', 'Heads:')}{' '}
          <span className="font-mono text-zinc-200 tabular-nums">
            {department.headIds.length}/{MAX_HEADS_PER_DEPARTMENT}
          </span>
        </div>
      </div>

      <div className="flex-1 space-y-2.5">
        {assignedMembers.length === 0 ? (
          <div className="h-32 rounded-lg border border-dashed border-white/[0.12] flex items-center justify-center text-center px-4 text-xs text-zinc-500">
            {pickText(
              lang,
              'اسحب عضواً إلى هنا لمنحه صلاحية الوصول',
              'Drag a member here to grant access'
            )}
          </div>
        ) : (
          assignedMembers.map((member) => {
            const isHead = department.headIds.includes(member.uid);
            const canWrite =
              member.role === 'admin' || isHead || member.writeDepartmentIds.includes(department.id);

            return (
              <div
                key={member.uid}
                className="p-3 rounded-lg bg-[#0F0F13] border border-white/[0.08] space-y-2.5"
              >
                <div className="flex flex-col items-start gap-2 w-full min-w-0">
                  {/* Row 1: Full displayName on its own line */}
                  <div className="w-full text-sm font-bold text-white whitespace-normal break-words leading-snug flex flex-wrap items-center gap-1.5">
                    <span className="whitespace-normal break-words">{member.displayName}</span>
                    {isHead && (
                      <Crown
                        className="w-3.5 h-3.5 text-amber-400 shrink-0"
                        aria-label={roleLabel('head', lang)}
                      />
                    )}
                  </div>

                  {/* Row 2: Avatar + badges + compact action icons */}
                  <div className="flex flex-wrap items-center gap-1.5 w-full">
                    <AvatarWithFlame
                      member={member}
                      name={member.displayName}
                      src={member.photoURL}
                      uid={member.uid}
                      previewMeta={{ role: member.role, title: member.title }}
                      size="sm"
                    />
                    <MaroonBadgeStrip member={member} maxBadges={2} compact />
                    <div className="flex items-center gap-0.5 shrink-0 ms-auto">
                      <button
                        type="button"
                        aria-label={pickText(lang, `الصلاحيات الدقيقة لـ ${member.displayName}`, `Granular permissions for ${member.displayName}`)}
                        title={pickText(lang, 'تعديل الصلاحيات الدقيقة', 'Granular Permissions')}
                        onClick={() => onOpenPermissions(member)}
                        className="p-1.5 rounded text-zinc-400 hover:text-white hover:bg-[#5A0A0E]/30 transition-colors cursor-pointer"
                      >
                        <ShieldCheck className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label={pickText(lang, `تعديل ملف ${member.displayName}`, `Edit ${member.displayName}`)}
                        title={pickText(lang, 'تعديل المسمى الوظيفي والبيانات', 'Edit title & profile')}
                        onClick={() => onEdit(member)}
                        className="p-1.5 rounded text-zinc-400 hover:text-white hover:bg-[#630404]/20 transition-colors cursor-pointer"
                      >
                        <UserCog className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label={pickText(
                          lang,
                          `إزالة ${member.displayName} من ${deptLocalized.name}`,
                          `Remove ${member.displayName} from ${deptLocalized.name}`
                        )}
                        onClick={() => onRemove(member.uid, department.id)}
                        className="p-1.5 rounded text-zinc-500 hover:text-red-400 hover:bg-red-500/10 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                      {onModerate && canModerateMemberFn?.(member) && (
                        <button
                          type="button"
                          aria-label={pickText(lang, `إشراف وحظر ${member.displayName}`, `Moderate ${member.displayName}`)}
                          title={pickText(lang, 'توقيف / حظر / حذف الحساب', 'Suspend / Ban / Delete')}
                          onClick={() => onModerate(member, 'suspend')}
                          className="p-1.5 rounded text-zinc-500 hover:text-red-400 hover:bg-red-500/10 transition-colors cursor-pointer"
                        >
                          <Ban className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Row 3: Job title & permissions line */}
                  <div className="w-full space-y-0.5 text-xs whitespace-normal break-words leading-snug">
                    <div className="font-semibold text-zinc-300 whitespace-normal break-words">
                      {member.title}
                    </div>
                    <div className="text-[#A1A1AA] whitespace-normal break-words">
                      {isHead && member.role === 'admin'
                        ? `${roleLabel('admin', lang)} · ${roleLabel('head', lang)}`
                        : isHead
                        ? roleLabel('head', lang)
                        : roleLabel(member.role, lang)}{' '}
                      ·{' '}
                      {canWrite
                        ? pickText(lang, 'قراءة وكتابة', 'Read & Write')
                        : pickText(lang, 'قراءة فقط', 'Read Only')}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 pt-2 border-t border-white/[0.06]">
                  <button
                    type="button"
                    onClick={() => onToggleHead(member.uid, department.id)}
                    className={`flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                      isHead
                        ? 'bg-amber-500/20 text-amber-300 border border-amber-500/35 hover:bg-amber-500/30'
                        : 'bg-white/[0.05] text-zinc-300 hover:bg-white/[0.1] border border-transparent'
                    }`}
                  >
                    <Crown className="w-3 h-3" />
                    <span>
                      {isHead
                        ? pickText(lang, 'إلغاء الإدارة', 'Remove Head')
                        : pickText(lang, 'ترقية مدير', 'Make Head')}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleWrite(member.uid, department.id)}
                    disabled={isHead || member.role === 'admin'}
                    className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded bg-white/[0.05] hover:bg-white/[0.1] disabled:opacity-45 text-xs text-zinc-300 transition-colors cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
                    title={pickText(lang, 'تبديل صلاحية الكتابة', 'Toggle write permission')}
                  >
                    <PenLine className="w-3 h-3" />
                    <span>
                      {canWrite ? pickText(lang, 'كتابة', 'Write') : pickText(lang, 'قراءة', 'Read')}
                    </span>
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};

export const AdminRolesView: React.FC = () => {
  const {
    currentUser,
    members,
    joinRequests,
    departments,
    ideas,
    ideaReviewCommittee,
    saveIdeaReviewCommittee,
    grantMemberToDepartment,
    removeMemberFromDepartment,
    toggleDepartmentHead,
    toggleDepartmentWrite,
  } = usePortal();

  const lang = useLang();
  const [activeMember, setActiveMember] = useState<MemberProfile | null>(null);
  const [editingMember, setEditingMember] = useState<MemberProfile | null>(null);
  const [permissionsMember, setPermissionsMember] = useState<MemberProfile | null>(null);
  const [moderationState, setModerationState] = useState<{
    target: ModerationTarget;
    initialAction: ModerationAction;
  } | null>(null);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search, 250);
  const inFlightDropRef = useRef<Set<string>>(new Set());

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor)
  );

  if (!canManagePermissions(currentUser) && !isAdminUser(currentUser)) {
    return (
      <AccessLockedView
        variant="admin"
        sectionName={pickText(lang, 'قسم الصلاحيات والأدوار', 'Permissions & Roles')}
      />
    );
  }

  const joinReqByUid = new Map(joinRequests.map((r) => [r.uid, r]));
  const queryText = debouncedSearch.trim().toLowerCase();
  const filteredMembers = members.filter((m) => {
    const req = joinReqByUid.get(m.uid);
    const haystack = `${m.displayName} ${m.title} ${req?.email || ''} ${req?.phone || ''} ${departmentLabelArabic(
      m.requestedDepartmentId || req?.requestedDepartmentId
    )}`.toLowerCase();
    return haystack.includes(queryText);
  });

  const pendingOnboardingMembers = filteredMembers.filter(
    (m) => m.approvalStatus === 'pending' && m.onboardingCompleted
  );
  const approvedMembers = filteredMembers.filter((m) => m.approvalStatus === 'approved');
  const restrictedMembers = filteredMembers.filter(
    (m) => m.approvalStatus === 'suspended' || m.approvalStatus === 'banned'
  );

  const openModeration = (member: MemberProfile, initialAction: ModerationAction = 'suspend') => {
    const req = joinReqByUid.get(member.uid);
    setModerationState({
      target: {
        uid: member.uid,
        displayName: member.displayName,
        email: member.email || req?.email,
        role: member.role,
        title: member.title,
        photoURL: member.photoURL,
        approvalStatus: member.approvalStatus,
        moderationReason: member.moderationReason,
        suspendedUntil: member.suspendedUntil,
      },
      initialAction,
    });
  };

  const canMod = (member: MemberProfile) => {
    const req = joinReqByUid.get(member.uid);
    return canModerateMember(currentUser, member.uid, member.email || req?.email).allowed;
  };

  const handleDragStart = (event: DragStartEvent) => {
    const member = event.active.data.current?.member as MemberProfile | undefined;
    if (member) setActiveMember(member);
  };

  const safeGrantMember = (uid: string, deptId: DepartmentSlug) => {
    const key = `${uid}:${deptId}`;
    if (inFlightDropRef.current.has(key)) return;
    inFlightDropRef.current.add(key);
    void grantMemberToDepartment(uid, deptId).finally(() => {
      inFlightDropRef.current.delete(key);
    });
  };

  const handleDragEnd = (event: DragEndEvent) => {
    setActiveMember(null);
    const overId = event.over?.id as DepartmentSlug | undefined;
    const uid = event.active.data.current?.uid as string | undefined;
    if (!overId || !uid) return;
    if (departments.some((d) => d.id === overId)) {
      safeGrantMember(uid, overId);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl sm:text-3xl font-extrabold text-white mb-1">
            {pickText(lang, 'لوحة إدارة الصلاحيات والأقسام', 'Roles & Departments')}
          </h2>
          <p className="text-sm text-[#A1A1AA]">
            {pickText(
              lang,
              'اسحب بطاقة العضو وأفلتها في عمود القسم لمنحه صلاحية الدخول فوراً، أو اعتمد المسجلين الجدد مباشرة بالسحب والإفلات.',
              'Drag and drop members into a department column to grant access instantly, or use the quick-assign buttons.'
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
          {currentUser && (
            <button
              type="button"
              onClick={() =>
                setEditingMember(
                  members.find((m) => m.uid === currentUser.uid) || currentUser
                )
              }
              className="sagb-btn-red sagb-btn-sheen sagb-cta-glow inline-flex items-center gap-2 px-4 py-2 rounded-lg text-white text-xs sm:text-sm font-bold cursor-pointer whitespace-nowrap"
            >
              <UserCog className="w-4 h-4" />
              <span>{pickText(lang, 'تعديل ملفي ومسمّاي', 'Edit My Profile')}</span>
            </button>
          )}
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={pickText(lang, 'ابحث بالاسم أو المسمى أو البريد...', 'Search name, title, or email...')}
            aria-label={pickText(lang, 'ابحث عن عضو', 'Search member')}
            className="w-full sm:w-72 px-4 py-2 rounded-lg bg-[#14141A] border border-white/[0.1] text-sm text-white placeholder:text-zinc-500 focus:border-[#630404]"
          />
        </div>
      </div>

      {/* 3-Member Idea Review Committee Management (Admin Only) */}
      <IdeaCommitteePanel
        committee={ideaReviewCommittee}
        members={members}
        ideas={ideas}
        editable={isAdminUser(currentUser)}
        onSave={saveIdeaReviewCommittee}
      />

      <DndContext sensors={sensors} onDragStart={handleDragStart} onDragEnd={handleDragEnd}>
        <div className="grid xl:grid-cols-12 gap-5 items-start">
          {/* Member Pool */}
          <section className="xl:col-span-3 space-y-4">
            {pendingOnboardingMembers.length > 0 && (
              <div className="sagb-panel rounded-xl p-4 space-y-3 border border-amber-500/35">
                <div className="pb-2.5 border-b border-amber-500/20 flex items-center justify-between gap-2">
                  <h3 className="text-sm font-extrabold text-amber-300 flex items-center gap-1.5">
                    <Clock className="w-4 h-4 shrink-0" />
                    <span>{pickText(lang, 'بانتظار الاعتماد', 'Pending Approval')}</span>
                  </h3>
                  <span className="font-mono text-xs font-bold text-amber-300 tabular-nums">
                    {pendingOnboardingMembers.length}
                  </span>
                </div>
                <div className="space-y-2.5 max-h-96 overflow-y-auto pl-1">
                  {pendingOnboardingMembers.map((member) => (
                    <DraggablePoolMember
                      key={member.uid}
                      member={member}
                      joinReq={joinReqByUid.get(member.uid)}
                      departments={departments}
                      onQuickAdd={safeGrantMember}
                      onEdit={setEditingMember}
                      onOpenPermissions={setPermissionsMember}
                      onModerate={openModeration}
                      canModerate={canMod(member)}
                    />
                  ))}
                </div>
              </div>
            )}

            <div className="sagb-panel rounded-xl p-4 space-y-3">
              <div className="pb-3 border-b border-white/[0.08] flex items-center justify-between">
                <h3 className="text-sm font-extrabold text-white">
                  {pickText(lang, 'الأعضاء المعتمدون', 'Approved Members')}
                </h3>
                <span className="font-mono text-xs text-[#A1A1AA] tabular-nums">
                  {approvedMembers.length}
                </span>
              </div>
              <div className="space-y-2.5 max-h-[calc(100vh-260px)] overflow-y-auto pl-1">
                {approvedMembers.map((member) => (
                  <DraggablePoolMember
                    key={member.uid}
                    member={member}
                    joinReq={joinReqByUid.get(member.uid)}
                    departments={departments}
                    onQuickAdd={safeGrantMember}
                    onEdit={setEditingMember}
                    onOpenPermissions={setPermissionsMember}
                    onModerate={openModeration}
                    canModerate={canMod(member)}
                  />
                ))}
                {approvedMembers.length === 0 && (
                  <div className="py-6 text-center text-xs text-zinc-500">
                    {pickText(lang, 'لا توجد نتائج مطابقة.', 'No matching members.')}
                  </div>
                )}
              </div>
            </div>

            {isAdminUser(currentUser) && restrictedMembers.length > 0 && (
              <div className="sagb-panel rounded-xl p-4 space-y-3 border border-red-500/35">
                <div className="pb-2.5 border-b border-[var(--border-subtle)] flex items-center justify-between gap-2">
                  <h3 className="text-sm font-extrabold text-[var(--text)] flex items-center gap-1.5">
                    <Ban className="w-4 h-4 text-red-500 shrink-0" />
                    <span>{pickText(lang, 'موقوفون ومحظورون', 'Suspended & Banned')}</span>
                  </h3>
                  <span className="font-mono text-xs font-bold text-red-500 tabular-nums">
                    {restrictedMembers.length}
                  </span>
                </div>
                <div className="space-y-2.5 max-h-80 overflow-y-auto pl-1">
                  {restrictedMembers.map((member) => (
                    <div
                      key={member.uid}
                      className="p-3 rounded-lg bg-[var(--hover-bg)] border border-[var(--border)] space-y-2"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <AvatarWithFlame
                          member={member}
                          name={member.displayName}
                          src={member.photoURL}
                          uid={member.uid}
                          disablePreview
                          size="sm"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-bold text-[var(--text)] truncate">
                            {member.displayName}
                          </div>
                          <div className="text-[11px] font-bold text-red-500">
                            {approvalStatusLabel(member.approvalStatus, lang)}
                          </div>
                        </div>
                      </div>
                      {member.moderationReason && (
                        <p className="text-[11px] text-[var(--text-muted)] line-clamp-2 leading-relaxed">
                          {member.moderationReason}
                        </p>
                      )}
                      {canMod(member) && (
                        <div className="flex items-center gap-1.5 pt-1 border-t border-[var(--border-subtle)]">
                          <button
                            type="button"
                            onClick={() => openModeration(member, 'restore')}
                            className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#5A0A0E] text-white text-[11px] font-bold cursor-pointer hover:bg-[#6E0C12]"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>
                              {member.approvalStatus === 'banned'
                                ? pickText(lang, 'فك الحظر', 'Unban')
                                : pickText(lang, 'إعادة تفعيل', 'Restore')}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => openModeration(member, 'delete')}
                            aria-label={pickText(lang, `حذف ${member.displayName}`, `Delete ${member.displayName}`)}
                            title={pickText(lang, 'حذف الحساب نهائياً', 'Delete account')}
                            className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-500/40 bg-red-500/10 text-red-500 hover:bg-red-500/20 text-[11px] font-bold cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>{pickText(lang, 'حذف', 'Delete')}</span>
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>

          {/* Department Drop Columns */}
          <section className="xl:col-span-9 grid md:grid-cols-3 gap-4">
            {departments.map((dept) => (
              <DepartmentColumn
                key={dept.id}
                department={dept}
                members={members}
                onToggleHead={(uid, deptId) => void toggleDepartmentHead(uid, deptId)}
                onToggleWrite={(uid, deptId) => void toggleDepartmentWrite(uid, deptId)}
                onRemove={(uid, deptId) => void removeMemberFromDepartment(uid, deptId)}
                onEdit={setEditingMember}
                onOpenPermissions={setPermissionsMember}
                onModerate={openModeration}
                canModerateMemberFn={canMod}
              />
            ))}
          </section>
        </div>

        <DragOverlay>
          {activeMember ? (
            <div className="p-3 rounded-lg bg-[#14141A] border border-[#630404] shadow-[0_0_24px_rgba(99, 4, 4,0.35)] flex items-center gap-2.5 w-56">
              <AvatarWithFlame
                member={activeMember}
                name={activeMember.displayName}
                src={activeMember.photoURL}
                disablePreview
                size="sm"
              />
              <div className="min-w-0 space-y-0.5">
                <div className="text-sm font-bold text-white truncate">{activeMember.displayName}</div>
                <MaroonBadgeStrip member={activeMember} maxBadges={1} compact />
              </div>
            </div>
          ) : null}
        </DragOverlay>
      </DndContext>

      <AdminEditMemberModal
        member={editingMember}
        joinReq={editingMember ? joinReqByUid.get(editingMember.uid) : undefined}
        isSelf={Boolean(editingMember && currentUser && editingMember.uid === currentUser.uid)}
        onClose={() => setEditingMember(null)}
        onOpenModeration={(member) => openModeration(member, 'suspend')}
      />

      <AdminMemberModerationModal
        target={moderationState?.target || null}
        initialAction={moderationState?.initialAction}
        onClose={() => setModerationState(null)}
      />

      <PermissionsDrawer
        member={permissionsMember}
        onClose={() => setPermissionsMember(null)}
      />
    </div>
  );
};
