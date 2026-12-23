import React, { useMemo, useState } from 'react';
import { Check, Search, Users, X } from 'lucide-react';
import { pickText, useLang } from '../lib/i18n';
import { roleLabelArabic } from '../lib/rbac';
import type { DepartmentSlug, MemberProfile } from '../types/sagb';
import { AvatarWithFlame } from './AvatarWithFlame';

interface DepartmentAssigneeMultiSelectProps {
  departmentId: DepartmentSlug;
  members: MemberProfile[];
  selectedIds: string[];
  onChange: (nextIds: string[]) => void;
  variant?: 'adaptive' | 'dark';
  emptyMessageAr?: string;
  emptyMessageEn?: string;
  idPrefix?: string;
}

export const DepartmentAssigneeMultiSelect: React.FC<DepartmentAssigneeMultiSelectProps> = ({
  departmentId,
  members,
  selectedIds,
  onChange,
  variant = 'adaptive',
  emptyMessageAr,
  emptyMessageEn,
  idPrefix = 'dept-assignee',
}) => {
  const lang = useLang();
  const isEn = lang === 'en';
  const [search, setSearch] = useState('');
  const isDark = variant === 'dark';

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const selectedMembers = useMemo(
    () => members.filter((m) => selectedSet.has(m.uid)),
    [members, selectedSet]
  );

  const filteredMembers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return members;
    return members.filter(
      (m) =>
        m.displayName.toLowerCase().includes(q) ||
        (m.title || '').toLowerCase().includes(q)
    );
  }, [members, search]);

  const allSelected =
    members.length > 0 && members.every((m) => selectedSet.has(m.uid));

  const toggleMember = (uid: string) => {
    if (selectedSet.has(uid)) {
      onChange(selectedIds.filter((id) => id !== uid));
    } else {
      onChange([...selectedIds, uid]);
    }
  };

  const handleToggleAll = () => {
    if (allSelected) {
      onChange([]);
    } else {
      onChange(members.map((m) => m.uid));
    }
  };

  const getRoleBadge = (member: MemberProfile): string => {
    if (member.headDepartmentIds?.includes(departmentId)) {
      return pickText(lang, 'مدير القسم', 'Dept Head');
    }
    if (member.role === 'deputy_head') {
      return pickText(lang, 'نائب المدير', 'Deputy');
    }
    if (member.role === 'admin' || member.role === 'executive') {
      return isEn ? 'Admin' : roleLabelArabic(member.role);
    }
    return pickText(lang, 'عضو', 'Member');
  };

  const containerCls = isDark
    ? 'rounded-xl border border-white/[0.1] bg-[#0F0F13]'
    : 'rounded-xl border border-[var(--border)] bg-[var(--surface)]';

  const headerTextCls = isDark ? 'text-zinc-300' : 'text-[var(--text)]';
  const mutedTextCls = isDark ? 'text-zinc-400' : 'text-[var(--text)] opacity-65';
  const borderSubtleCls = isDark ? 'border-white/[0.08]' : 'border-[var(--border-subtle)]';
  const searchInputCls = isDark
    ? 'w-full ps-8 pe-3 py-1.5 rounded-lg bg-[#0F0F13] border border-white/[0.08] text-xs text-white placeholder:text-zinc-500 focus:border-[#630404] focus:outline-none'
    : 'w-full ps-8 pe-3 py-1.5 rounded-lg bg-[var(--hover-bg)] border border-[var(--border)] text-xs text-[var(--text)] placeholder:opacity-60 focus:border-[#630404] focus:outline-none';

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label
          htmlFor={`${idPrefix}-search`}
          className={`inline-flex items-center gap-1.5 text-xs font-extrabold ${headerTextCls}`}
        >
          <Users className="w-3.5 h-3.5 text-[#630404]" />
          <span>
            {pickText(lang, 'المكلفون (أعضاء القسم فقط)', 'Assignees (Department Members)')}
          </span>
          <span
            className={`px-1.5 py-0.5 rounded-md font-mono text-[10px] tabular-nums ${
              selectedIds.length > 0
                ? 'bg-[#630404] text-white'
                : isDark
                ? 'bg-white/[0.08] text-zinc-300'
                : 'bg-[var(--hover-bg)] text-[var(--text)] opacity-80'
            }`}
          >
            {selectedIds.length}/{members.length}
          </span>
        </label>

        {members.length > 0 && (
          <button
            type="button"
            onClick={handleToggleAll}
            className={`text-[11px] font-bold cursor-pointer transition-colors hover:underline ${
              isDark ? 'text-red-300 hover:text-red-200' : 'text-[#630404] dark:text-red-300'
            }`}
          >
            {allSelected
              ? pickText(lang, 'إلغاء تحديد الكل', 'Clear all')
              : pickText(lang, 'تحديد الكل', 'Select all')}
          </button>
        )}
      </div>

      {/* Selected members chips */}
      {selectedMembers.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {selectedMembers.map((member) => (
            <span
              key={member.uid}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border text-[11px] font-bold ${
                isDark
                  ? 'border-[#630404]/50 bg-[#630404]/25 text-zinc-100'
                  : 'border-[#630404]/35 bg-[#630404]/10 text-[var(--text)]'
              }`}
            >
              <span className="truncate max-w-[140px]">{member.displayName}</span>
              <button
                type="button"
                aria-label={pickText(
                  lang,
                  `إزالة ${member.displayName}`,
                  `Remove ${member.displayName}`
                )}
                onClick={() => toggleMember(member.uid)}
                className="p-0.5 rounded hover:bg-[#630404]/25 cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            </span>
          ))}
        </div>
      )}

      <div className={`${containerCls} overflow-hidden`}>
        {members.length === 0 ? (
          <div className={`px-3.5 py-4 text-center text-xs ${mutedTextCls}`}>
            {pickText(
              lang,
              emptyMessageAr ||
                'لا يوجد أعضاء مضافون لهذا القسم حالياً. أضف أعضاء القسم من لوحة الإدارة والأدوار.',
              emptyMessageEn ||
                'No active members are currently assigned to this department. Assign members in Roles & Permissions.'
            )}
          </div>
        ) : (
          <>
            {members.length > 5 && (
              <div className={`p-2 border-b ${borderSubtleCls} relative`}>
                <Search className={`w-3.5 h-3.5 absolute top-1/2 -translate-y-1/2 start-4 ${mutedTextCls} pointer-events-none`} />
                <input
                  id={`${idPrefix}-search`}
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={pickText(lang, 'بحث ضمن أعضاء القسم...', 'Search department members...')}
                  className={searchInputCls}
                />
              </div>
            )}

            <div
              role="group"
              aria-label={pickText(lang, 'اختيار أعضاء القسم المكلفين', 'Select department assignees')}
              className="max-h-44 overflow-y-auto divide-y divide-black/5 dark:divide-white/[0.06]"
            >
              {filteredMembers.length === 0 ? (
                <div className={`px-3.5 py-3 text-center text-xs ${mutedTextCls}`}>
                  {pickText(lang, 'لا توجد نتائج مطابقة للبحث.', 'No matching members found.')}
                </div>
              ) : (
                filteredMembers.map((member) => {
                  const isSelected = selectedSet.has(member.uid);
                  return (
                    <button
                      key={member.uid}
                      type="button"
                      role="checkbox"
                      aria-checked={isSelected}
                      onClick={() => toggleMember(member.uid)}
                      className={`w-full px-3 py-2 flex items-center justify-between gap-2.5 text-start cursor-pointer transition-colors ${
                        isSelected
                          ? isDark
                            ? 'bg-[#630404]/25 text-white'
                            : 'bg-[#630404]/10 text-[var(--text)]'
                          : isDark
                          ? 'text-zinc-200 hover:bg-white/[0.05]'
                          : 'text-[var(--text)] hover:bg-[var(--hover-bg)]'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`w-4 h-4 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                            isSelected
                              ? 'bg-[#630404] border-[#630404] text-white'
                              : isDark
                              ? 'border-zinc-500 bg-transparent'
                              : 'border-[var(--border)] bg-[var(--surface)]'
                          }`}
                        >
                          {isSelected && <Check className="w-3 h-3 stroke-[3]" />}
                        </span>
                        <AvatarWithFlame
                          member={member}
                          size="sm"
                          disablePreview
                          showFlameChip={false}
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-bold truncate">{member.displayName}</div>
                          {member.title && (
                            <div className={`text-[10px] truncate ${mutedTextCls}`}>
                              {member.title}
                            </div>
                          )}
                        </div>
                      </div>
                      <span
                        className={`shrink-0 px-2 py-0.5 rounded-md text-[10px] font-bold border ${
                          isDark
                            ? 'border-white/[0.1] bg-white/[0.05] text-zinc-300'
                            : 'border-[var(--border)] bg-[var(--hover-bg)] text-[var(--text)] opacity-80'
                        }`}
                      >
                        {getRoleBadge(member)}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
};
