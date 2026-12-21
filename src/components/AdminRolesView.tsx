import React, { useState } from 'react';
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
  Crown,
  GripVertical,
  Lock,
  PenLine,
  Plus,
  Trash2,
} from 'lucide-react';
import { usePortal } from '../context/PortalContext';
import { MAX_HEADS_PER_DEPARTMENT } from '../config/ideaFormFields';
import { formatMembersCount, isAdminUser, roleLabelArabic } from '../lib/rbac';
import type { Department, DepartmentSlug, MemberProfile } from '../types/sagb';
import { Avatar } from './Avatar';

const DraggablePoolMember: React.FC<{
  member: MemberProfile;
  departments: Department[];
  onQuickAdd: (uid: string, deptId: DepartmentSlug) => void;
}> = ({ member, departments, onQuickAdd }) => {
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
      className={`p-3 rounded-lg bg-[#0F0F13] border border-white/[0.08] flex flex-col gap-2.5 transition-opacity ${
        isDragging ? 'opacity-40' : 'opacity-100'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            aria-label={`سحب ${member.displayName}`}
            {...listeners}
            {...attributes}
            className="p-1 text-zinc-500 hover:text-white cursor-grab active:cursor-grabbing shrink-0"
          >
            <GripVertical className="w-4 h-4" />
          </button>
          <Avatar name={member.displayName} src={member.photoURL} size="sm" />
          <div className="min-w-0">
            <div className="text-sm font-bold text-white truncate">{member.displayName}</div>
            <div className="text-xs text-[#A1A1AA] truncate">
              {roleLabelArabic(member.role)} ·{' '}
              <span className="font-mono tabular-nums">{member.points}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Accessible quick-assign buttons for keyboard/touch users */}
      <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-white/[0.06]">
        {departments.map((d) => {
          const alreadyIn = member.departmentIds.includes(d.id);
          return (
            <button
              key={d.id}
              type="button"
              disabled={alreadyIn}
              onClick={() => onQuickAdd(member.uid, d.id)}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-semibold transition-colors whitespace-nowrap ${
                alreadyIn
                  ? 'text-zinc-600 bg-white/[0.02] cursor-default'
                  : 'text-zinc-200 bg-white/[0.06] hover:bg-[#E50914] hover:text-white cursor-pointer'
              }`}
            >
              {!alreadyIn && <Plus className="w-3 h-3" />}
              <span>{d.shortName}</span>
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
}> = ({ department, members, onToggleHead, onToggleWrite, onRemove }) => {
  const { isOver, setNodeRef } = useDroppable({
    id: department.id,
  });

  const assignedMembers = members.filter((m) => m.departmentIds.includes(department.id));

  return (
    <div
      ref={setNodeRef}
      data-testid={`dept-drop-${department.id}`}
      className={`sagb-panel rounded-xl p-4 flex flex-col min-h-[380px] transition-all ${
        isOver ? 'border-[#E50914] shadow-[0_0_24px_rgba(229,9,20,0.24)] bg-[#191114]' : ''
      }`}
    >
      <div className="pb-3 mb-3 border-b border-white/[0.08]">
        <div className="flex items-center justify-between gap-2 mb-1">
          <h3 className="text-base font-extrabold text-white">{department.name}</h3>
          <span className="text-xs text-[#A1A1AA] tabular-nums whitespace-nowrap">
            {formatMembersCount(assignedMembers.length)}
          </span>
        </div>
        <div className="text-xs text-[#A1A1AA]">
          المديرون:{' '}
          <span className="font-mono text-zinc-200 tabular-nums">
            {department.headIds.length}/{MAX_HEADS_PER_DEPARTMENT}
          </span>
        </div>
      </div>

      <div className="flex-1 space-y-2.5">
        {assignedMembers.length === 0 ? (
          <div className="h-32 rounded-lg border border-dashed border-white/[0.12] flex items-center justify-center text-center px-4 text-xs text-zinc-500">
            اسحب عضواً إلى هنا لمنحه صلاحية الوصول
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
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Avatar name={member.displayName} src={member.photoURL} size="sm" />
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-white truncate flex items-center gap-1.5">
                        <span className="truncate">{member.displayName}</span>
                        {isHead && (
                          <Crown className="w-3.5 h-3.5 text-amber-400 shrink-0" aria-label="مدير قسم" />
                        )}
                      </div>
                      <div className="text-xs text-[#A1A1AA] truncate">
                        {isHead ? 'مدير قسم' : member.role === 'admin' ? 'أدمن' : 'عضو'} ·{' '}
                        {canWrite ? 'قراءة وكتابة' : 'قراءة فقط'}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    aria-label={`إزالة ${member.displayName} من ${department.name}`}
                    onClick={() => onRemove(member.uid, department.id)}
                    className="p-1.5 rounded text-zinc-500 hover:text-red-400 hover:bg-red-500/10 transition-colors cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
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
                    <span>{isHead ? 'إلغاء الإدارة' : 'ترقية مدير'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleWrite(member.uid, department.id)}
                    disabled={isHead || member.role === 'admin'}
                    className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded bg-white/[0.05] hover:bg-white/[0.1] disabled:opacity-45 text-xs text-zinc-300 transition-colors cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
                    title="تبديل صلاحية الكتابة"
                  >
                    <PenLine className="w-3 h-3" />
                    <span>{canWrite ? 'كتابة' : 'قراءة'}</span>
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
    departments,
    grantMemberToDepartment,
    removeMemberFromDepartment,
    toggleDepartmentHead,
    toggleDepartmentWrite,
  } = usePortal();

  const [activeMember, setActiveMember] = useState<MemberProfile | null>(null);
  const [search, setSearch] = useState('');

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor)
  );

  if (!isAdminUser(currentUser)) {
    return (
      <div className="sagb-panel rounded-xl p-12 text-center max-w-lg mx-auto my-8">
        <div className="w-12 h-12 mx-auto mb-4 rounded-lg bg-red-500/10 border border-red-500/30 flex items-center justify-center text-red-400">
          <Lock className="w-6 h-6" />
        </div>
        <h2 className="text-xl font-bold text-white mb-2">صفحة مخصصة للأدمن فقط</h2>
        <p className="text-sm text-[#A1A1AA] leading-relaxed">
          لا يملك حسابك الحالي صلاحية تعديل أدوار الأعضاء أو إدارة الوصول للأقسام.
        </p>
      </div>
    );
  }

  const filteredMembers = members.filter((m) =>
    `${m.displayName} ${m.title}`.toLowerCase().includes(search.trim().toLowerCase())
  );

  const handleDragStart = (event: DragStartEvent) => {
    const member = event.active.data.current?.member as MemberProfile | undefined;
    if (member) setActiveMember(member);
  };

  const handleDragEnd = (event: DragEndEvent) => {
    setActiveMember(null);
    const overId = event.over?.id as DepartmentSlug | undefined;
    const uid = event.active.data.current?.uid as string | undefined;
    if (!overId || !uid) return;
    if (departments.some((d) => d.id === overId)) {
      void grantMemberToDepartment(uid, overId);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl sm:text-3xl font-extrabold text-white mb-1">
            لوحة إدارة الصلاحيات والأقسام
          </h2>
          <p className="text-sm text-[#A1A1AA]">
            اسحب بطاقة العضو وأفلتها في عمود القسم لمنحه صلاحية الدخول فوراً، أو استخدم أزرار الإضافة السريعة.
          </p>
        </div>
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="ابحث عن عضو..."
          aria-label="ابحث عن عضو"
          className="w-full sm:w-64 px-4 py-2 rounded-lg bg-[#14141A] border border-white/[0.1] text-sm text-white placeholder:text-zinc-500 focus:border-[#E50914]"
        />
      </div>

      <DndContext sensors={sensors} onDragStart={handleDragStart} onDragEnd={handleDragEnd}>
        <div className="grid xl:grid-cols-12 gap-5 items-start">
          {/* Member Pool */}
          <section className="xl:col-span-3 sagb-panel rounded-xl p-4 space-y-3">
            <div className="pb-3 border-b border-white/[0.08] flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-white">جميع الأعضاء</h3>
              <span className="font-mono text-xs text-[#A1A1AA] tabular-nums">
                {filteredMembers.length}
              </span>
            </div>
            <div className="space-y-2.5 max-h-[calc(100vh-210px)] overflow-y-auto pl-1">
              {filteredMembers.map((member) => (
                <DraggablePoolMember
                  key={member.uid}
                  member={member}
                  departments={departments}
                  onQuickAdd={(uid, deptId) => void grantMemberToDepartment(uid, deptId)}
                />
              ))}
              {filteredMembers.length === 0 && (
                <div className="py-6 text-center text-xs text-zinc-500">لا توجد نتائج مطابقة.</div>
              )}
            </div>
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
              />
            ))}
          </section>
        </div>

        <DragOverlay>
          {activeMember ? (
            <div className="p-3 rounded-lg bg-[#14141A] border border-[#E50914] shadow-[0_0_24px_rgba(229,9,20,0.35)] flex items-center gap-2.5 w-56">
              <Avatar name={activeMember.displayName} src={activeMember.photoURL} size="sm" />
              <div className="min-w-0">
                <div className="text-sm font-bold text-white truncate">{activeMember.displayName}</div>
                <div className="text-xs text-[#A1A1AA] truncate">{activeMember.title}</div>
              </div>
            </div>
          ) : null}
        </DragOverlay>
      </DndContext>
    </div>
  );
};
