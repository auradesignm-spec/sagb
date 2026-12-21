import React, { useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, Lock, Plus } from 'lucide-react';
import { usePortal } from '../context/PortalContext';
import { canAccessDepartment, isAdminUser, isDepartmentHead } from '../lib/rbac';
import { createTaskSchema } from '../lib/validation';
import type { TaskPriority, TaskStatus } from '../types/sagb';

const COLUMNS: Array<{ status: TaskStatus; label: string }> = [
  { status: 'todo', label: 'للتنفيذ' },
  { status: 'in_progress', label: 'قيد التنفيذ' },
  { status: 'done', label: 'مكتملة' },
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
  const [assigneeId, setAssigneeId] = useState(members[0]?.uid || '');
  const defaultDueDate = useMemo(
    () => new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10),
    []
  );
  const [dueDate, setDueDate] = useState(defaultDueDate);
  const [error, setError] = useState('');

  if (!canAccessDepartment(currentUser, 'planning')) {
    return (
      <div className="sagb-panel rounded-xl p-12 text-center max-w-lg mx-auto my-8">
        <Lock className="w-8 h-8 mx-auto mb-3 text-zinc-500" />
        <h2 className="text-lg font-bold text-white mb-2">قسم التخطيط مقفل</h2>
        <p className="text-sm text-[#A1A1AA]">
          لا يملك حسابك حالياً صلاحية الدخول إلى قسم التخطيط.
        </p>
      </div>
    );
  }

  const isPlanningManager =
    isAdminUser(currentUser) || isDepartmentHead(currentUser, 'planning');
  const canCreate = isPlanningManager;
  const deptTasks = tasks.filter((t) => t.departmentId === 'planning');

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const parsed = createTaskSchema.safeParse({
      title,
      description,
      priority,
      assigneeId: assigneeId || members[0]?.uid || '',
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
          <h2 className="text-2xl sm:text-3xl font-extrabold text-white mb-1">قسم التخطيط</h2>
          <p className="text-sm text-[#A1A1AA]">
            متابعة المهام التشغيلية ومواعيد التسليم عبر مراحل التنفيذ.
          </p>
        </div>
        {canCreate && (
          <button
            type="button"
            onClick={() => setShowForm((prev) => !prev)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#E50914] hover:bg-[#FF1E2D] text-white text-sm font-bold sagb-cta-glow transition-colors cursor-pointer self-start sm:self-auto"
          >
            <Plus className="w-4 h-4" />
            <span>مهمة جديدة</span>
          </button>
        )}
      </div>

      {showForm && (
        <form onSubmit={handleCreate} className="sagb-panel rounded-xl p-6 space-y-4">
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="task-title" className="block text-xs font-semibold text-zinc-300 mb-1.5">
                عنوان المهمة
              </label>
              <input
                id="task-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="مثال: تجهيز خطة محتوى يناير"
                className="w-full px-3.5 py-2 rounded-lg bg-[#0F0F13] border border-white/[0.1] text-sm text-white focus:border-[#E50914]"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="task-assignee" className="block text-xs font-semibold text-zinc-300 mb-1.5">
                  المكلف
                </label>
                <select
                  id="task-assignee"
                  value={assigneeId || members[0]?.uid || ''}
                  onChange={(e) => setAssigneeId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-[#0F0F13] border border-white/[0.1] text-sm text-white"
                >
                  {members.map((m) => (
                    <option key={m.uid} value={m.uid}>
                      {m.displayName}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="task-priority" className="block text-xs font-semibold text-zinc-300 mb-1.5">
                  الأولوية
                </label>
                <select
                  id="task-priority"
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as TaskPriority)}
                  className="w-full px-3 py-2 rounded-lg bg-[#0F0F13] border border-white/[0.1] text-sm text-white"
                >
                  <option value="high">عالية</option>
                  <option value="medium">متوسطة</option>
                  <option value="low">منخفضة</option>
                </select>
              </div>
            </div>
          </div>

          <div className="grid sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label htmlFor="task-desc" className="block text-xs font-semibold text-zinc-300 mb-1.5">
                التفاصيل
              </label>
              <input
                id="task-desc"
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="ملاحظات تنفيذية مختصرة..."
                className="w-full px-3.5 py-2 rounded-lg bg-[#0F0F13] border border-white/[0.1] text-sm text-white focus:border-[#E50914]"
              />
            </div>
            <div>
              <label htmlFor="task-due" className="block text-xs font-semibold text-zinc-300 mb-1.5">
                تاريخ التسليم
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
              className="px-5 py-2 rounded-lg bg-[#E50914] hover:bg-[#FF1E2D] text-white text-sm font-bold cursor-pointer"
            >
              إضافة المهمة
            </button>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="px-4 py-2 rounded-lg text-sm text-zinc-400 hover:text-white cursor-pointer"
            >
              إلغاء
            </button>
          </div>
        </form>
      )}

      {/* Kanban Columns */}
      <div className="grid md:grid-cols-3 gap-4">
        {COLUMNS.map((col) => {
          const colTasks = deptTasks.filter((t) => t.status === col.status);
          return (
            <section key={col.status} className="sagb-panel rounded-xl p-4 space-y-3 min-h-[340px]">
              <div className="pb-3 border-b border-white/[0.08] flex items-center justify-between">
                <h3 className="text-sm font-extrabold text-white">{col.label}</h3>
                <span className="font-mono text-xs text-[#A1A1AA] tabular-nums">{colTasks.length}</span>
              </div>

              {colTasks.length === 0 ? (
                <div className="py-10 text-center text-xs text-zinc-500">لا توجد مهام في هذه المرحلة.</div>
              ) : (
                <div className="space-y-3">
                  {colTasks.map((task) => {
                    const prev = stepStatus(task.status, 'prev');
                    const next = stepStatus(task.status, 'next');
                    const prio = PRIORITY_LABELS[task.priority];
                    return (
                      <div key={task.id} className="p-4 rounded-lg bg-[#0F0F13] border border-white/[0.08] space-y-2.5">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className={`font-semibold ${prio.className}`}>أولوية {prio.label}</span>
                          <span className="font-mono text-zinc-500 tabular-nums">{task.dueDate}</span>
                        </div>
                        <h4 className="text-sm font-bold text-white">{task.title}</h4>
                        {task.description && (
                          <p className="text-xs text-[#A1A1AA] leading-relaxed">{task.description}</p>
                        )}
                        <div className="pt-2 border-t border-white/[0.06] flex items-center justify-between gap-2">
                          <span className="text-xs text-zinc-400 truncate">{task.assigneeName}</span>
                          {(isPlanningManager || task.assigneeId === currentUser?.uid) && (
                            <div className="flex items-center gap-1 shrink-0">
                              {prev && (
                                <button
                                  type="button"
                                  aria-label="إرجاع المهمة للمرحلة السابقة"
                                  onClick={() => void updateTaskStatus(task.id, prev)}
                                  className="p-1.5 rounded bg-white/[0.05] hover:bg-white/[0.12] text-zinc-300 cursor-pointer"
                                >
                                  <ArrowRight className="w-3.5 h-3.5" />
                                </button>
                              )}
                              {next && (
                                <button
                                  type="button"
                                  aria-label="نقل المهمة للمرحلة التالية"
                                  onClick={() => void updateTaskStatus(task.id, next)}
                                  className="p-1.5 rounded bg-white/[0.05] hover:bg-[#E50914] text-zinc-200 cursor-pointer transition-colors"
                                >
                                  <ArrowLeft className="w-3.5 h-3.5" />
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
