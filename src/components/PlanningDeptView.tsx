import React, { useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, Plus, ShieldCheck } from 'lucide-react';
import { AccessLockedView } from './AccessLockedView';
import { PlanningInboxSection } from './PlanningInboxSection';
import { usePortal } from '../context/PortalContext';
import { pickText, priorityLabel, useLang } from '../lib/i18n';
import { canCreatePlan, canEditPlan, filterDepartmentMembers } from '../lib/permissions';
import { canAccessDepartment, isAdminUser, isDepartmentHead } from '../lib/rbac';
import { buildMemberByUidMap } from '../lib/memberIdentity';
import { DepartmentAssigneeMultiSelect } from './DepartmentAssigneeMultiSelect';
import { MemberIdentityRow } from './MemberIdentityRow';
import { createMultiTaskSchema } from '../lib/validation';
import type { TaskPriority, TaskStatus } from '../types/sagb';

const COLUMNS: Array<{ status: TaskStatus; ar: string; en: string }> = [
  { status: 'todo', ar: 'للتنفيذ', en: 'To Do' },
  { status: 'in_progress', ar: 'قيد التنفيذ', en: 'In Progress' },
  { status: 'done', ar: 'مكتملة', en: 'Done' },
];

const PRIORITY_LABELS: Record<TaskPriority, { label: string; className: string }> = {
  high: { label: 'عالية', className: 'text-red-400' },
  medium: { label: 'متوسطة', className: 'text-amber-400' },
  low: { label: 'منخفضة', className: 'text-zinc-400' },
};

export const PlanningDeptView: React.FC = () => {
  const { currentUser, members, tasks, createTask, updateTaskStatus } = usePortal();
  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<TaskPriority>('medium');
  const [assigneeIds, setAssigneeIds] = useState<string[]>([]);
  const defaultDueDate = useMemo(
    () => new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10),
    []
  );
  const [dueDate, setDueDate] = useState(defaultDueDate);
  const [error, setError] = useState('');

  const lang = useLang();
  const isEn = lang === 'en';
  const memberByUid = useMemo(() => buildMemberByUidMap(members), [members]);
  const planningMembers = useMemo(
    () => filterDepartmentMembers(members, 'planning'),
    [members]
  );
  if (!canAccessDepartment(currentUser, 'planning')) {
    return <AccessLockedView variant="planning" />;
  }

  const isAdmin = isAdminUser(currentUser);
  const isPlanningManager = isAdmin || isDepartmentHead(currentUser, 'planning');
  const canCreate = canCreatePlan(currentUser);
  const deptTasks = tasks.filter((t) => t.departmentId === 'planning');

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (planningMembers.length === 0) {
      setError(
        pickText(
          lang,
          'لا يوجد أعضاء مضافون لقسم التخطيط حالياً. أضف أعضاء القسم من لوحة الإدارة والأدوار أولاً.',
          'No members are currently assigned to the Planning department.'
        )
      );
      return;
    }
    const parsed = createMultiTaskSchema.safeParse({
      title,
      description,
      priority,
      assigneeIds,
      dueDate,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message || 'تحقق من بيانات المهمة.');
      return;
    }
    const ok = await createTask({ ...parsed.data, departmentId: 'planning' });
    if (ok) {
      setTitle('');
      setDescription('');
      setAssigneeIds([]);
      setShowForm(false);
    }
  };

  const stepStatus = (current: TaskStatus, dir: 'prev' | 'next'): TaskStatus | null => {
    const order: TaskStatus[] = ['todo', 'in_progress', 'done'];
    const idx = order.indexOf(current);
    const nextIdx = dir === 'next' ? idx + 1 : idx - 1;
    return order[nextIdx] ?? null;
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5 mb-1">
            <h2 className="text-2xl sm:text-3xl font-extrabold text-white">
              {pickText(lang, 'قسم التخطيط', 'Planning Department')}
            </h2>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg text-[11px] font-extrabold border border-[#630404]/40 bg-[#630404]/12 text-[#630404]">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>
                {isAdmin
                  ? pickText(lang, 'أدمن — تحكم كامل', 'Admin — Full Control')
                  : isPlanningManager
                  ? pickText(lang, 'مدير القسم — صلاحية كاملة هنا فقط', 'Dept Head — Full Access Here')
                  : pickText(lang, 'عضو — متابعة المهام', 'Member — Track Tasks')}
              </span>
            </span>
          </div>
          <p className="text-sm text-[#A1A1AA]">
            {pickText(
              lang,
              'متابعة المهام التشغيلية ومواعيد التسليم عبر مراحل التنفيذ.',
              'Track operational tasks and deadlines across execution stages.'
            )}
          </p>
        </div>
        {canCreate && (
          <button
            type="button"
            onClick={() => setShowForm((prev) => !prev)}
            className="sagb-btn-red sagb-btn-sheen sagb-cta-glow sagb-act-add inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-extrabold cursor-pointer self-start sm:self-auto whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>{pickText(lang, 'مهمة جديدة', 'New Task')}</span>
          </button>
        )}
      </div>

      {showForm && (
        <form onSubmit={handleCreate} className="sagb-panel rounded-xl p-6 space-y-4">
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="task-title" className="block text-xs font-semibold text-zinc-300 mb-1.5">
                {pickText(lang, 'عنوان المهمة', 'Task Title')}
              </label>
              <input
                id="task-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={pickText(lang, 'مثال: تجهيز خطة محتوى يناير', 'e.g. Prepare January content plan')}
                className="w-full px-3.5 py-2 rounded-lg bg-[#0F0F13] border border-white/[0.1] text-sm text-white focus:border-[#630404]"
              />
            </div>
            <div>
              <label htmlFor="task-priority" className="block text-xs font-semibold text-zinc-300 mb-1.5">
                {pickText(lang, 'الأولوية', 'Priority')}
              </label>
              <select
                id="task-priority"
                value={priority}
                onChange={(e) => setPriority(e.target.value as TaskPriority)}
                className="w-full px-3 py-2 rounded-lg bg-[#0F0F13] border border-white/[0.1] text-sm text-white"
              >
                <option value="high">{priorityLabel('high', lang)}</option>
                <option value="medium">{priorityLabel('medium', lang)}</option>
                <option value="low">{priorityLabel('low', lang)}</option>
              </select>
            </div>
          </div>

          <DepartmentAssigneeMultiSelect
            departmentId="planning"
            members={planningMembers}
            selectedIds={assigneeIds}
            onChange={setAssigneeIds}
            variant="dark"
            idPrefix="planning-task-assignee"
            emptyMessageAr="لا يوجد أعضاء مضافون لقسم التخطيط حالياً. أضف أعضاء القسم من لوحة الإدارة والأدوار أولاً."
            emptyMessageEn="No active members are currently assigned to Planning. Assign members in Roles & Permissions."
          />

          <div className="grid sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label htmlFor="task-desc" className="block text-xs font-semibold text-zinc-300 mb-1.5">
                {pickText(lang, 'التفاصيل', 'Details')}
              </label>
              <input
                id="task-desc"
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={pickText(lang, 'ملاحظات تنفيذية مختصرة...', 'Brief execution notes...')}
                className="w-full px-3.5 py-2 rounded-lg bg-[#0F0F13] border border-white/[0.1] text-sm text-white focus:border-[#630404]"
              />
            </div>
            <div>
              <label htmlFor="task-due" className="block text-xs font-semibold text-zinc-300 mb-1.5">
                {pickText(lang, 'تاريخ التسليم', 'Due Date')}
              </label>
              <input
                id="task-due"
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full px-3.5 py-2 rounded-lg bg-[#0F0F13] border border-white/[0.1] text-sm font-mono text-white"
              />
            </div>
          </div>

          {error && <div role="alert" className="text-xs text-red-400">{error}</div>}
          <div className="flex items-center gap-3">
            <button
              type="submit"
              className="sagb-btn-red sagb-btn-sheen sagb-act-add inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-extrabold cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{pickText(lang, 'إضافة المهمة', 'Add Task')}</span>
            </button>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="sagb-btn-white px-4 py-2.5 rounded-xl text-sm font-bold cursor-pointer"
            >
              {pickText(lang, 'إلغاء', 'Cancel')}
            </button>
          </div>
        </form>
      )}

      <PlanningInboxSection />

      {/* Kanban Columns */}
      <div className="grid md:grid-cols-3 gap-4">
        {COLUMNS.map((col) => {
          const colTasks = deptTasks.filter((t) => t.status === col.status);
          return (
            <section key={col.status} className="sagb-panel rounded-xl p-4 space-y-3 min-h-[340px]">
              <div className="pb-3 border-b border-white/[0.08] flex items-center justify-between">
                <h3 className="text-sm font-extrabold text-white">
                  {isEn ? col.en : col.ar}
                </h3>
                <span className="font-mono text-xs text-[#A1A1AA] tabular-nums">{colTasks.length}</span>
              </div>

              {colTasks.length === 0 ? (
                <div className="py-10 text-center text-xs text-zinc-500">
                  {pickText(lang, 'لا توجد مهام في هذه المرحلة.', 'No tasks in this stage.')}
                </div>
              ) : (
                <div className="space-y-3">
                  {colTasks.map((task) => {
                    const prev = stepStatus(task.status, 'prev');
                    const next = stepStatus(task.status, 'next');
                    const prio = PRIORITY_LABELS[task.priority];
                    return (
                      <div
                        key={task.id}
                        className="sagb-panel-hover p-4 rounded-xl bg-[#0F0F13] border border-white/[0.08] space-y-2.5"
                      >
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className={`font-semibold ${prio.className}`}>
                            {pickText(lang, 'أولوية', 'Priority')} {priorityLabel(task.priority, lang)}
                          </span>
                          <span className="font-mono text-zinc-500 tabular-nums">{task.dueDate}</span>
                        </div>
                        <h4 className="text-sm font-bold text-white">{task.title}</h4>
                        {task.description && (
                          <p className="text-xs text-[#A1A1AA] leading-relaxed">{task.description}</p>
                        )}
                        <div className="pt-2 border-t border-white/[0.06] flex items-center justify-between gap-2">
                          <MemberIdentityRow
                            member={memberByUid.get(task.assigneeId) || null}
                            fallbackName={task.assigneeName}
                            fallbackUid={task.assigneeId}
                            avatarSize="sm"
                            maxBadges={2}
                            compact
                            className="flex-1"
                          />
                          {canEditPlan(currentUser, task) && (
                            <div className="flex items-center gap-1.5 shrink-0">
                              {prev && (
                                <button
                                  type="button"
                                  aria-label={pickText(lang, 'إرجاع المهمة للمرحلة السابقة', 'Move to previous stage')}
                                  onClick={() => void updateTaskStatus(task.id, prev)}
                                  className="sagb-act-pop p-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.15] text-zinc-200 cursor-pointer"
                                >
                                  <ArrowRight className="w-3.5 h-3.5 sagb-dir-arrow" />
                                </button>
                              )}
                              {next && (
                                <button
                                  type="button"
                                  aria-label={pickText(lang, 'نقل المهمة للمرحلة التالية', 'Move to next stage')}
                                  onClick={() => void updateTaskStatus(task.id, next)}
                                  className="sagb-act-pop sagb-btn-red p-1.5 rounded-lg cursor-pointer"
                                >
                                  <ArrowLeft className="w-3.5 h-3.5 sagb-dir-arrow" />
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
};
