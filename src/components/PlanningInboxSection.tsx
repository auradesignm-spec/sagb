import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Check,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  Inbox,
  Link2,
  ListTodo,
  Loader2,
  MessageSquareText,
  Pencil,
  Plus,
  Square,
  Star,
  Trash2,
  Unlink,
  Users,
  X,
} from 'lucide-react';
import { usePortal } from '../context/PortalContext';
import {
  HANDOFF_UPDATED_EVENT,
  linkTaskToHandoffIdeas,
  loadIdeaHandoffSnapshots,
  removeIdeasFromHandoffSnapshots,
  updateIdeaInHandoffSnapshots,
  type IdeaHandoffItem,
  type IdeaHandoffSnapshot,
} from '../lib/ideaHandoffs';
import {
  formatPortalDate,
  ideaCategoryLabel,
  pickText,
  priorityLabel,
  useLang,
} from '../lib/i18n';
import { parseQuickIdeaDetails } from '../lib/ideaForms';
import { canCreatePlan, filterDepartmentMembers } from '../lib/permissions';
import { isAdminUser, isDepartmentHead } from '../lib/rbac';
import { createMultiTaskSchema } from '../lib/validation';
import type {
  DepartmentTask,
  IdeaSubmission,
  MemberProfile,
  TaskPriority,
  TaskStatus,
} from '../types/sagb';
import { AvatarWithFlame } from './AvatarWithFlame';
import { DepartmentAssigneeMultiSelect } from './DepartmentAssigneeMultiSelect';
import { EditIdeaModal, type EditIdeaSaveInput } from './EditIdeaModal';
import { MaroonBadgeStrip } from './MemberIdentityRow';

const TASK_STATUS_AR: Record<TaskStatus, string> = {
  todo: 'للتنفيذ',
  in_progress: 'قيد التنفيذ',
  done: 'مكتملة',
};

const TASK_STATUS_EN: Record<TaskStatus, string> = {
  todo: 'To Do',
  in_progress: 'In Progress',
  done: 'Done',
};

const TASK_STATUS_BADGE: Record<TaskStatus, string> = {
  todo: 'border-[var(--border)] bg-[var(--hover-bg)] text-[var(--text)]',
  in_progress: 'border-amber-500/45 bg-amber-500/12 text-amber-800 dark:text-amber-300',
  done: 'border-emerald-500/45 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300',
};

const ScoreDistributionStrip: React.FC<{
  distribution: Record<string, number>;
  votersCount: number;
}> = ({ distribution, votersCount }) => {
  const entries = Object.entries(distribution)
    .map(([score, count]) => ({ score: Number(score), count }))
    .filter((item) => item.count > 0 && Number.isFinite(item.score))
    .sort((a, b) => b.score - a.score);

  if (entries.length === 0) return null;

  const safeTotal = Math.max(1, votersCount || entries.reduce((sum, e) => sum + e.count, 0));

  return (
    <div className="space-y-1.5 pt-2">
      <div className="flex h-2 w-full overflow-hidden rounded-full bg-[var(--hover-bg)]">
        {entries.map(({ score, count }) => (
          <div
            key={score}
            title={`${score}/10 — ${count}`}
            style={{ width: `${Math.max(4, Math.round((count / safeTotal) * 100))}%` }}
            className={
              score >= 9
                ? 'bg-[#5A0A0E]'
                : score >= 7
                ? 'bg-[#6E0C12]/70'
                : 'bg-[var(--text)]/35'
            }
          />
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] font-mono tabular-nums text-[#A1A1AA]">
        {entries.map(({ score, count }) => (
          <span key={score}>
            {score}: {count}
          </span>
        ))}
      </div>
    </div>
  );
};

interface LinkTaskModalProps {
  targetItems: IdeaHandoffItem[];
  planningTasks: DepartmentTask[];
  members: MemberProfile[];
  canCreateNewTask: boolean;
  onClose: () => void;
  onLinkExisting: (task: DepartmentTask) => void;
  onCreateAndLink: (input: {
    title: string;
    description: string;
    priority: TaskPriority;
    assigneeIds: string[];
    dueDate: string;
  }) => Promise<boolean>;
}

const LinkTaskModal: React.FC<LinkTaskModalProps> = ({
  targetItems,
  planningTasks,
  members,
  canCreateNewTask,
  onClose,
  onLinkExisting,
  onCreateAndLink,
}) => {
  const lang = useLang();
  const isEn = lang === 'en';
  const [mode, setMode] = useState<'create' | 'existing'>(
    canCreateNewTask ? 'create' : 'existing'
  );
  const [selectedTaskId, setSelectedTaskId] = useState(planningTasks[0]?.id || '');
  const firstItem = targetItems[0];
  const cleanFirstDesc = useMemo(() => {
    if (!firstItem) return '';
    return parseQuickIdeaDetails({
      description: firstItem.description,
      goal: firstItem.goal,
      authorName: firstItem.authorName,
      createdAt: firstItem.createdAt,
    }).cleanDescription;
  }, [firstItem]);

  const [title, setTitle] = useState(() =>
    targetItems.length === 1 && firstItem
      ? `تنفيذ: ${firstItem.title}`.slice(0, 140)
      : `تنفيذ ${targetItems.length} أفكار محددة`
  );
  const [description, setDescription] = useState(() =>
    targetItems.length === 1
      ? cleanFirstDesc.slice(0, 500)
      : targetItems.map((i) => `• ${i.title}`).join('\n').slice(0, 500)
  );
  const [priority, setPriority] = useState<TaskPriority>('medium');
  const [assigneeIds, setAssigneeIds] = useState<string[]>([]);
  const [dueDate, setDueDate] = useState(() =>
    new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10)
  );
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const inputClass =
    'w-full px-3.5 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] text-sm font-medium focus:border-[#630404] focus:outline-none transition-colors';

  const handleSubmitCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setError('');
    if (members.length === 0) {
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
    setBusy(true);
    try {
      const ok = await onCreateAndLink(parsed.data);
      if (ok) onClose();
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmExisting = () => {
    const found = planningTasks.find((t) => t.id === selectedTaskId);
    if (!found) {
      setError(pickText(lang, 'اختر مهمة من القائمة أولاً.', 'Select a task first.'));
      return;
    }
    onLinkExisting(found);
    onClose();
  };

  return (
    <div
      dir={isEn ? 'ltr' : 'rtl'}
      role="dialog"
      aria-modal="true"
      aria-labelledby="link-task-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 overflow-y-auto no-print"
    >
      <div
        onClick={() => {
          if (!busy) onClose();
        }}
        className="fixed inset-0 bg-black/75 backdrop-blur-sm"
      />
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 14 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: 8 }}
        className="relative z-10 w-full max-w-xl max-h-[90vh] flex flex-col rounded-2xl sagb-modal-surface shadow-2xl overflow-hidden"
      >
        <div className="h-1.5 bg-gradient-to-l from-[#8A0B0B] via-[#630404] to-[#3F0202] shrink-0" />
        <div className="px-5 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#630404] text-white flex items-center justify-center shrink-0">
              <ListTodo className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3
                id="link-task-modal-title"
                className="text-base font-extrabold text-[var(--text)] leading-tight"
              >
                {pickText(lang, 'تحديد مهمة متعلقة بالفكرة', 'Link or Create Related Task')}
              </h3>
              <p className="text-xs text-[var(--text)] opacity-70 truncate">
                {targetItems.length === 1
                  ? firstItem?.title
                  : pickText(
                      lang,
                      `تطبيق على ${targetItems.length} أفكار محددة`,
                      `Apply to ${targetItems.length} selected ideas`
                    )}
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label={pickText(lang, 'إغلاق', 'Close')}
            disabled={busy}
            onClick={onClose}
            className="p-2 rounded-xl text-[var(--text)] opacity-70 hover:opacity-100 hover:bg-[var(--hover-bg)] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto flex-1">
          {/* Tabs */}
          <div className="grid grid-cols-2 gap-2">
            {canCreateNewTask && (
              <button
                type="button"
                onClick={() => {
                  setMode('create');
                  setError('');
                }}
                className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border-2 text-xs font-extrabold cursor-pointer transition-colors ${
                  mode === 'create'
                    ? 'bg-[#630404] border-[#630404] text-white'
                    : 'border-[var(--border)] bg-[var(--surface)] text-[var(--text)] hover:border-[#630404]/60'
                }`}
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{pickText(lang, 'إنشاء مهمة جديدة', 'Create New Task')}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setMode('existing');
                setError('');
              }}
              className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border-2 text-xs font-extrabold cursor-pointer transition-colors ${
                mode === 'existing'
                  ? 'bg-[#630404] border-[#630404] text-white'
                  : 'border-[var(--border)] bg-[var(--surface)] text-[var(--text)] hover:border-[#630404]/60'
              } ${!canCreateNewTask ? 'col-span-2' : ''}`}
            >
              <Link2 className="w-3.5 h-3.5" />
              <span>{pickText(lang, 'ربط بمهمة قائمة', 'Link Existing Task')}</span>
            </button>
          </div>

          {mode === 'create' && canCreateNewTask ? (
            <form onSubmit={(e) => void handleSubmitCreate(e)} className="space-y-3.5">
              <div>
                <label className="block text-xs font-extrabold text-[var(--text)] mb-1">
                  {pickText(lang, 'عنوان المهمة', 'Task Title')} *
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  maxLength={140}
                  className={inputClass}
                />
              </div>
              <DepartmentAssigneeMultiSelect
                departmentId="planning"
                members={members}
                selectedIds={assigneeIds}
                onChange={setAssigneeIds}
                variant="adaptive"
                idPrefix="link-task-assignee"
                emptyMessageAr="لا يوجد أعضاء مضافون لقسم التخطيط حالياً. أضف أعضاء القسم من لوحة الإدارة والأدوار أولاً."
                emptyMessageEn="No active members are currently assigned to Planning. Assign members in Roles & Permissions."
              />
              <div>
                <label className="block text-xs font-extrabold text-[var(--text)] mb-1">
                  {pickText(lang, 'الأولوية', 'Priority')}
                </label>
                <select
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as TaskPriority)}
                  className={inputClass}
                >
                  <option value="high">{priorityLabel('high', lang)}</option>
                  <option value="medium">{priorityLabel('medium', lang)}</option>
                  <option value="low">{priorityLabel('low', lang)}</option>
                </select>
              </div>
              <div className="grid sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-extrabold text-[var(--text)] mb-1">
                    {pickText(lang, 'التفاصيل', 'Details')}
                  </label>
                  <textarea
                    rows={2}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    maxLength={1200}
                    className={`${inputClass} resize-y`}
                  />
                </div>
                <div>
                  <label className="block text-xs font-extrabold text-[var(--text)] mb-1">
                    {pickText(lang, 'تاريخ التسليم', 'Due Date')}
                  </label>
                  <input
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className={inputClass}
                  />
                </div>
              </div>
              {error && (
                <p role="alert" className="text-xs font-bold text-[#8A0B0B] dark:text-red-400">
                  {error}
                </p>
              )}
              <div className="pt-2 border-t border-[var(--border-subtle)] flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={onClose}
                  className="sagb-btn-white px-4 py-2 rounded-xl text-sm font-bold cursor-pointer"
                >
                  {pickText(lang, 'إلغاء', 'Cancel')}
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="sagb-btn-red sagb-btn-sheen inline-flex items-center gap-2 px-5 py-2 rounded-xl text-sm font-extrabold cursor-pointer disabled:opacity-60"
                >
                  {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                  <span>{pickText(lang, 'إنشاء وربط المهمة', 'Create & Link')}</span>
                </button>
              </div>
            </form>
          ) : (
            <div className="space-y-3.5">
              {planningTasks.length === 0 ? (
                <p className="text-xs text-[var(--text)] opacity-75 p-4 rounded-xl border border-[var(--border)] bg-[var(--hover-bg)] text-center">
                  {pickText(
                    lang,
                    'لا توجد مهام في قسم التخطيط حالياً. استخدم تبويب «إنشاء مهمة جديدة».',
                    'No Planning tasks exist yet. Use the Create New Task tab.'
                  )}
                </p>
              ) : (
                <div>
                  <label className="block text-xs font-extrabold text-[var(--text)] mb-1.5">
                    {pickText(lang, 'اختر مهمة من قسم التخطيط', 'Select a Planning Task')}
                  </label>
                  <select
                    value={selectedTaskId}
                    onChange={(e) => setSelectedTaskId(e.target.value)}
                    className={inputClass}
                  >
                    {planningTasks.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.title} — ({isEn ? TASK_STATUS_EN[t.status] : TASK_STATUS_AR[t.status]} ·{' '}
                        {t.assigneeName})
                      </option>
                    ))}
                  </select>
                </div>
              )}
              {error && (
                <p role="alert" className="text-xs font-bold text-[#8A0B0B] dark:text-red-400">
                  {error}
                </p>
              )}
              <div className="pt-2 border-t border-[var(--border-subtle)] flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="sagb-btn-white px-4 py-2 rounded-xl text-sm font-bold cursor-pointer"
                >
                  {pickText(lang, 'إلغاء', 'Cancel')}
                </button>
                <button
                  type="button"
                  disabled={planningTasks.length === 0}
                  onClick={handleConfirmExisting}
                  className="sagb-btn-red sagb-btn-sheen inline-flex items-center gap-2 px-5 py-2 rounded-xl text-sm font-extrabold cursor-pointer disabled:opacity-50"
                >
                  <Link2 className="w-4 h-4" />
                  <span>{pickText(lang, 'ربط المهمة المحددة', 'Link Selected Task')}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </motion.div>
    </div>
  );
};

const HandoffIdeaCard: React.FC<{
  item: IdeaHandoffItem;
  isSelected: boolean;
  linkedTask: DepartmentTask | null;
  linkedAssigneeNames: string[];
  canManage: boolean;
  memberByName: Map<string, MemberProfile>;
  onToggleSelect: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onOpenLinkTask: () => void;
  onUnlinkTask: () => void;
}> = ({
  item,
  isSelected,
  linkedTask,
  linkedAssigneeNames,
  canManage,
  memberByName,
  onToggleSelect,
  onEdit,
  onDelete,
  onOpenLinkTask,
  onUnlinkTask,
}) => {
  const lang = useLang();
  const isEn = lang === 'en';
  const [commentsOpen, setCommentsOpen] = useState(false);
  const commentCount = item.comments.length;
  const authorMember = memberByName.get(item.authorName.trim().toLowerCase()) || null;
  const cleanDescription = useMemo(
    () =>
      parseQuickIdeaDetails({
        description: item.description,
        goal: item.goal,
        authorName: item.authorName,
        createdAt: item.createdAt,
      }).cleanDescription,
    [item]
  );

  const hasTaskLink = Boolean(linkedTask || item.linkedTaskTitle);

  return (
    <article
      className={`rounded-xl border bg-[var(--surface)] p-4 space-y-3 min-w-0 transition-all ${
        isSelected
          ? 'ring-2 ring-[#630404] border-[#630404]'
          : 'border-[var(--border-subtle)]'
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-2.5">
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex items-start gap-2.5 min-w-0">
            <button
              type="button"
              role="checkbox"
              aria-checked={isSelected}
              aria-label={pickText(
                lang,
                `تحديد فكرة ${item.title}`,
                `Select idea ${item.title}`
              )}
              onClick={onToggleSelect}
              className={`mt-1 w-5 h-5 rounded-md border-2 flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                isSelected
                  ? 'bg-[#630404] border-[#630404] text-white'
                  : 'border-[var(--border)] bg-transparent hover:border-[#630404]'
              }`}
            >
              {isSelected && <Check className="w-3.5 h-3.5 text-white stroke-[3]" />}
            </button>
            <AvatarWithFlame
              member={authorMember}
              name={item.authorName}
              size="sm"
            />
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="font-bold text-[var(--text)] whitespace-normal break-words">
                  {item.authorName}
                </span>
                <span className="px-2 py-0.5 rounded-md border border-[#5A0A0E]/35 bg-[#5A0A0E]/10 text-[#5A0A0E] font-bold">
                  {ideaCategoryLabel(item.category, lang, item.category)}
                </span>
              </div>
              <MaroonBadgeStrip member={authorMember} maxBadges={2} compact />
            </div>
          </div>
          <h4 className="text-sm font-extrabold text-[var(--text)] break-words">
            {item.title}
          </h4>
        </div>

        {/* Aggregated anonymous rating summary ONLY (no raterId / raterName) */}
        <div className="shrink-0 rounded-lg border border-[var(--border)] bg-[var(--hover-bg)] px-3 py-1.5 text-center tabular-nums">
          <div className="flex items-center justify-center gap-1 text-xs font-extrabold text-[var(--text)] font-mono">
            <Star className="w-3.5 h-3.5 text-[#5A0A0E] fill-[#5A0A0E]" aria-hidden="true" />
            <span>
              {item.rating.votersCount > 0 ? `${item.rating.averageRating.toFixed(1)} / 10` : '—'}
            </span>
          </div>
          <div className="mt-0.5 flex items-center justify-center gap-1 text-[10px] text-[#A1A1AA]">
            <Users className="w-3 h-3" aria-hidden="true" />
            <span>
              {pickText(lang, `${item.rating.votersCount} مقيّم`, `${item.rating.votersCount} voters`)}
            </span>
          </div>
        </div>
      </div>

      <p className="text-xs text-[#A1A1AA] leading-relaxed break-words whitespace-pre-line">
        {cleanDescription}
      </p>

      {/* Linked Related Task Badge */}
      {hasTaskLink && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg border border-[#630404]/30 bg-[#630404]/8 text-xs">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <ListTodo className="w-3.5 h-3.5 text-[#630404] dark:text-red-300 shrink-0" />
            <span className="font-extrabold text-[var(--text)] truncate">
              {pickText(lang, 'مهمة مرتبطة:', 'Linked task:')}{' '}
              {linkedTask?.title || item.linkedTaskTitle}
            </span>
            {linkedTask && (
              <span
                className={`px-2 py-0.5 rounded-md border text-[10px] font-bold ${
                  TASK_STATUS_BADGE[linkedTask.status]
                }`}
              >
                {isEn ? TASK_STATUS_EN[linkedTask.status] : TASK_STATUS_AR[linkedTask.status]}
              </span>
            )}
            {linkedAssigneeNames.length > 0 && (
              <span className="text-[11px] font-semibold text-[var(--text)] opacity-70">
                ({linkedAssigneeNames.join('، ')})
              </span>
            )}
          </div>
          {canManage && (
            <button
              type="button"
              title={pickText(lang, 'فك ارتباط المهمة', 'Unlink task')}
              aria-label={pickText(lang, 'فك ارتباط المهمة', 'Unlink task')}
              onClick={onUnlinkTask}
              className="p-1 rounded-md text-[var(--text)] opacity-60 hover:opacity-100 hover:bg-[var(--hover-bg)] cursor-pointer"
            >
              <Unlink className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

      {item.rating.scoreDistribution && (
        <ScoreDistributionStrip
          distribution={item.rating.scoreDistribution}
          votersCount={item.rating.votersCount}
        />
      )}

      {/* Action Row: Link/Create Task → Edit → Delete */}
      {canManage && (
        <div className="pt-2 border-t border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={onOpenLinkTask}
            className="sagb-btn-white inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-extrabold cursor-pointer"
          >
            <ListTodo className="w-3.5 h-3.5 text-[#630404]" />
            <span>
              {hasTaskLink
                ? pickText(lang, 'تغيير المهمة المرتبطة', 'Change Linked Task')
                : pickText(lang, 'ربط / إنشاء مهمة', 'Link / Create Task')}
            </span>
          </button>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              title={pickText(lang, 'تعديل الفكرة', 'Edit idea')}
              aria-label={pickText(lang, `تعديل فكرة ${item.title}`, `Edit idea ${item.title}`)}
              onClick={onEdit}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] hover:border-[#630404] hover:text-[#630404] dark:hover:text-red-300 text-xs font-bold transition-colors cursor-pointer"
            >
              <Pencil className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{pickText(lang, 'تعديل', 'Edit')}</span>
            </button>
            <button
              type="button"
              title={pickText(lang, 'حذف الفكرة', 'Delete idea')}
              aria-label={pickText(lang, `حذف فكرة ${item.title}`, `Delete idea ${item.title}`)}
              onClick={onDelete}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#630404]/40 bg-[#630404]/10 text-[#8A0B0B] dark:text-red-300 hover:bg-[#630404] hover:text-white text-xs font-bold transition-colors cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{pickText(lang, 'حذف', 'Delete')}</span>
            </button>
          </div>
        </div>
      )}

      {/* Collapsible Ideas Dept Comments Snapshot */}
      <div className="pt-2 border-t border-[var(--border-subtle)]">
        <button
          type="button"
          onClick={() => setCommentsOpen((prev) => !prev)}
          aria-expanded={commentsOpen}
          className="w-full flex items-center justify-between gap-2 text-xs font-bold text-[var(--text)] hover:text-[#5A0A0E] transition-colors cursor-pointer py-1"
        >
          <span className="inline-flex items-center gap-1.5">
            <MessageSquareText className="w-3.5 h-3.5 text-[#5A0A0E] shrink-0" aria-hidden="true" />
            <span>
              {pickText(
                lang,
                `تعليقات قسم الأفكار (${commentCount})`,
                `Ideas Dept Comments (${commentCount})`
              )}
            </span>
          </span>
          {commentsOpen ? (
            <ChevronUp className="w-4 h-4 shrink-0" aria-hidden="true" />
          ) : (
            <ChevronDown className="w-4 h-4 shrink-0" aria-hidden="true" />
          )}
        </button>

        {commentsOpen && (
          <div className="mt-2.5 space-y-2">
            {commentCount === 0 ? (
              <p className="text-xs text-[#A1A1AA] py-2">
                {pickText(
                  lang,
                  'لا توجد تعليقات مرفقة مع هذه الفكرة عند التحويل.',
                  'No comments were attached when this idea was handed off.'
                )}
              </p>
            ) : (
              item.comments.map((comment, idx) => {
                const cMember = memberByName.get(comment.authorName.trim().toLowerCase()) || null;
                return (
                  <div
                    key={`${item.id}_c_${idx}`}
                    className="rounded-lg border border-[var(--border-subtle)] bg-[var(--hover-bg)] px-3 py-2.5 space-y-1.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <div className="flex items-center gap-2 min-w-0">
                        <AvatarWithFlame member={cMember} name={comment.authorName} size="sm" />
                        <div className="min-w-0">
                          <span className="font-bold text-[var(--text)] block truncate">
                            {comment.authorName}
                          </span>
                          <MaroonBadgeStrip member={cMember} maxBadges={2} compact className="mt-0.5" />
                        </div>
                      </div>
                      <span className="text-[#A1A1AA] font-mono tabular-nums">
                        {formatPortalDate(comment.createdAt, lang)}
                      </span>
                    </div>
                    <p className="text-xs text-[var(--text)]/85 leading-relaxed break-words">
                      {comment.text}
                    </p>
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>
    </article>
  );
};

export const PlanningInboxSection: React.FC = () => {
  const {
    currentUser,
    members,
    ideas,
    featuredIdeas,
    tasks,
    createTask,
    updateIdea,
    deleteIdea,
    showToast,
  } = usePortal();
  const lang = useLang();
  const isEn = lang === 'en';
  const [snapshots, setSnapshots] = useState<IdeaHandoffSnapshot[]>(() =>
    loadIdeaHandoffSnapshots()
  );
  const [expanded, setExpanded] = useState(true);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [editTarget, setEditTarget] = useState<IdeaSubmission | null>(null);
  const [deleteTargets, setDeleteTargets] = useState<IdeaHandoffItem[] | null>(null);
  const [alsoDeleteFromIdeas, setAlsoDeleteFromIdeas] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [linkTargets, setLinkTargets] = useState<IdeaHandoffItem[] | null>(null);

  const isAdmin = isAdminUser(currentUser);
  const isPlanningHead = isDepartmentHead(currentUser, 'planning');
  const isIdeasHead = isDepartmentHead(currentUser, 'ideas');
  const canManageInbox = isAdmin || isPlanningHead || isIdeasHead;
  const canReviewIdeaDb = isAdmin || isIdeasHead;
  const canCreateNewTask = canCreatePlan(currentUser);

  const planningTasks = useMemo(
    () => tasks.filter((t) => t.departmentId === 'planning'),
    [tasks]
  );

  const planningMembers = useMemo(
    () => filterDepartmentMembers(members, 'planning'),
    [members]
  );

  const memberByName = useMemo(() => {
    const map = new Map<string, MemberProfile>();
    for (const m of members) {
      if (m.displayName) map.set(m.displayName.trim().toLowerCase(), m);
    }
    return map;
  }, [members]);

  useEffect(() => {
    const refresh = () => setSnapshots(loadIdeaHandoffSnapshots());
    window.addEventListener(HANDOFF_UPDATED_EVENT, refresh);
    window.addEventListener('storage', refresh);
    return () => {
      window.removeEventListener(HANDOFF_UPDATED_EVENT, refresh);
      window.removeEventListener('storage', refresh);
    };
  }, []);

  if (snapshots.length === 0) {
    return null;
  }

  const latest = snapshots[0];
  const allItemsSelected =
    latest.items.length > 0 && latest.items.every((item) => selectedIds.has(item.id));

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (allItemsSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(latest.items.map((i) => i.id)));
    }
  };

  const resolveEditableIdea = (item: IdeaHandoffItem): IdeaSubmission => {
    const live =
      ideas.find((i) => i.id === item.id) || featuredIdeas.find((i) => i.id === item.id);
    if (live) return live;
    return {
      id: item.id,
      title: item.title,
      category: item.category,
      description: item.description,
      goal: item.goal || '',
      status: item.status,
      authorId: '',
      authorName: item.authorName,
      feedback: '',
      createdAt: item.createdAt,
      updatedAt: item.createdAt,
    };
  };

  const handleSaveEdit = async (
    ideaId: string,
    payload: EditIdeaSaveInput
  ): Promise<boolean> => {
    const existsInDb =
      ideas.some((i) => i.id === ideaId) || featuredIdeas.some((i) => i.id === ideaId);

    if (existsInDb && canReviewIdeaDb) {
      const ok = await updateIdea(ideaId, payload);
      if (!ok) return false;
    }

    const updatedSnapshots = updateIdeaInHandoffSnapshots(ideaId, {
      title: payload.title,
      category: payload.category,
      description: payload.description,
      goal: payload.goal,
      status: payload.status,
    });
    setSnapshots(updatedSnapshots);
    if (!existsInDb || !canReviewIdeaDb) {
      showToast(
        pickText(
          lang,
          'تم تحديث الفكرة في صندوق التخطيط.',
          'Updated idea inside Planning Inbox.'
        )
      );
    }
    return true;
  };

  const handleConfirmDelete = async () => {
    if (!deleteTargets || deleteBusy) return;
    setDeleteBusy(true);
    try {
      const targetIds = deleteTargets.map((i) => i.id);
      if (isAdmin && alsoDeleteFromIdeas) {
        for (const id of targetIds) {
          const existsInDb =
            ideas.some((i) => i.id === id) || featuredIdeas.some((i) => i.id === id);
          if (existsInDb) {
            await deleteIdea(id);
          }
        }
      }
      const next = removeIdeasFromHandoffSnapshots(targetIds);
      setSnapshots(next);
      setSelectedIds((prev) => {
        const updated = new Set(prev);
        for (const id of targetIds) updated.delete(id);
        return updated;
      });
      showToast(
        pickText(
          lang,
          targetIds.length === 1
            ? 'تمت إزالة الفكرة من صندوق التخطيط.'
            : `تمت إزالة ${targetIds.length} أفكار من صندوق التخطيط.`,
          `Removed ${targetIds.length} idea(s) from Planning Inbox.`
        )
      );
      setDeleteTargets(null);
      setAlsoDeleteFromIdeas(false);
    } finally {
      setDeleteBusy(false);
    }
  };

  const resolveLinkedTasks = (item: IdeaHandoffItem): DepartmentTask[] => {
    if (item.linkedTaskTitle) {
      const byTitle = planningTasks.filter((t) => t.title === item.linkedTaskTitle);
      if (byTitle.length > 0) return byTitle;
    }
    if (item.linkedTaskId) {
      const byId = planningTasks.find((t) => t.id === item.linkedTaskId);
      if (byId) return [byId];
    }
    return [];
  };

  const selectedItems = latest.items.filter((item) => selectedIds.has(item.id));

  return (
    <>
      <section className="sagb-panel rounded-xl p-4 sm:p-6 space-y-4">
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          aria-expanded={expanded}
          className="w-full flex flex-wrap items-center justify-between gap-3 cursor-pointer text-start"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-[#5A0A0E]/15 border border-[#5A0A0E]/30 flex items-center justify-center shrink-0">
              <Inbox className="w-4 h-4 text-[#5A0A0E]" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-extrabold text-[var(--text)] flex flex-wrap items-center gap-2">
                <span>
                  {pickText(
                    lang,
                    'صندوق التخطيط (الأفكار المحوّلة)',
                    'Planning Inbox (Handed-off Ideas)'
                  )}
                </span>
                <span className="font-mono text-xs px-2 py-0.5 rounded-full bg-[var(--hover-bg)] text-[var(--text)] tabular-nums">
                  {latest.items.length}
                </span>
              </h3>
              <p className="text-xs text-[#A1A1AA] truncate">
                {pickText(
                  lang,
                  `آخر تحويل بواسطة ${latest.createdByName} · ${formatPortalDate(latest.createdAt, lang)} · التقييمات مجهولة الهوية`,
                  `Latest handoff by ${latest.createdByName} · ${formatPortalDate(latest.createdAt, lang)} · Anonymous ratings`
                )}
              </p>
            </div>
          </div>
          {expanded ? (
            <ChevronUp className="w-4 h-4 text-[#A1A1AA] shrink-0" aria-hidden="true" />
          ) : (
            <ChevronDown className="w-4 h-4 text-[#A1A1AA] shrink-0" aria-hidden="true" />
          )}
        </button>

        {expanded && (
          <div className="space-y-3 pt-2 border-t border-[var(--border-subtle)]">
            {/* Selection Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--hover-bg)]">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={toggleSelectAll}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-xs font-extrabold text-[var(--text)] hover:border-[#630404] cursor-pointer"
                >
                  {allItemsSelected ? (
                    <CheckSquare className="w-3.5 h-3.5 text-[#630404] dark:text-red-300" />
                  ) : (
                    <Square className="w-3.5 h-3.5 opacity-70" />
                  )}
                  <span>
                    {allItemsSelected
                      ? pickText(lang, 'إلغاء تحديد الكل', 'Deselect All')
                      : pickText(lang, 'تحديد الكل', 'Select All')}
                  </span>
                </button>
                <span className="text-xs font-bold text-[var(--text)] opacity-75 tabular-nums">
                  {pickText(
                    lang,
                    `المحدد: ${selectedItems.length} من ${latest.items.length}`,
                    `Selected: ${selectedItems.length} of ${latest.items.length}`
                  )}
                </span>
              </div>

              {canManageInbox && selectedItems.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setLinkTargets(selectedItems)}
                    className="sagb-btn-white inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-extrabold cursor-pointer"
                  >
                    <ListTodo className="w-3.5 h-3.5 text-[#630404]" />
                    <span>
                      {pickText(
                        lang,
                        `ربط مهمة للمحدد (${selectedItems.length})`,
                        `Link Task (${selectedItems.length})`
                      )}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAlsoDeleteFromIdeas(false);
                      setDeleteTargets(selectedItems);
                    }}
                    className="sagb-btn-red inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-extrabold cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>
                      {pickText(
                        lang,
                        `حذف المحدد (${selectedItems.length})`,
                        `Delete Selected (${selectedItems.length})`
                      )}
                    </span>
                  </button>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {latest.items.map((item) => {
                const matchedTasks = resolveLinkedTasks(item);
                const assigneeNames = Array.from(
                  new Set(matchedTasks.map((t) => t.assigneeName).filter(Boolean))
                );
                return (
                <HandoffIdeaCard
                  key={item.id}
                  item={item}
                  isSelected={selectedIds.has(item.id)}
                  linkedTask={matchedTasks[0] || null}
                  linkedAssigneeNames={assigneeNames}
                  canManage={canManageInbox}
                  memberByName={memberByName}
                  onToggleSelect={() => toggleSelect(item.id)}
                  onEdit={() => setEditTarget(resolveEditableIdea(item))}
                  onDelete={() => {
                    setAlsoDeleteFromIdeas(false);
                    setDeleteTargets([item]);
                  }}
                  onOpenLinkTask={() => setLinkTargets([item])}
                  onUnlinkTask={() => {
                    setSnapshots(linkTaskToHandoffIdeas([item.id], null));
                    showToast(pickText(lang, 'تم فك ارتباط المهمة.', 'Task unlinked.'));
                  }}
                />
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* Edit Idea Modal */}
      <EditIdeaModal
        idea={editTarget}
        canManageReview={canReviewIdeaDb}
        onClose={() => setEditTarget(null)}
        onSave={handleSaveEdit}
      />

      {/* Link / Create Related Task Modal */}
      <AnimatePresence>
        {linkTargets && linkTargets.length > 0 && (
          <LinkTaskModal
            targetItems={linkTargets}
            planningTasks={planningTasks}
            members={planningMembers}
            canCreateNewTask={canCreateNewTask}
            onClose={() => setLinkTargets(null)}
            onLinkExisting={(task) => {
              const ids = linkTargets.map((i) => i.id);
              setSnapshots(
                linkTaskToHandoffIdeas(ids, { taskId: task.id, taskTitle: task.title })
              );
              showToast(
                pickText(
                  lang,
                  `تم ربط المهمة "${task.title}" بنجاح.`,
                  `Linked task "${task.title}".`
                )
              );
            }}
            onCreateAndLink={async (taskInput) => {
              const ok = await createTask({ ...taskInput, departmentId: 'planning' });
              if (!ok) return false;
              const ids = linkTargets.map((i) => i.id);
              setSnapshots(
                linkTaskToHandoffIdeas(ids, { taskTitle: taskInput.title })
              );
              showToast(
                pickText(
                  lang,
                  `تم إنشاء المهمة "${taskInput.title}" وربطها بالفكرة.`,
                  `Created and linked task "${taskInput.title}".`
                )
              );
              return true;
            }}
          />
        )}
      </AnimatePresence>

      {/* Delete Confirmation Modal */}
      <AnimatePresence>
        {deleteTargets && deleteTargets.length > 0 && (
          <div
            dir={isEn ? 'ltr' : 'rtl'}
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="planning-delete-idea-title"
            className="fixed inset-0 z-50 flex items-center justify-center p-4 no-print"
          >
            <div
              onClick={() => {
                if (!deleteBusy) setDeleteTargets(null);
              }}
              className="fixed inset-0 bg-black/75 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.94, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 8 }}
              className="relative z-10 w-full max-w-md rounded-2xl sagb-modal-surface shadow-2xl p-6 space-y-4"
            >
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#630404] text-white flex items-center justify-center shrink-0">
                  <Trash2 className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h3
                    id="planning-delete-idea-title"
                    className="text-base font-extrabold text-[var(--text)]"
                  >
                    {deleteTargets.length === 1
                      ? pickText(lang, 'حذف الفكرة من التخطيط', 'Remove Idea from Planning')
                      : pickText(
                          lang,
                          `حذف ${deleteTargets.length} أفكار من التخطيط`,
                          `Remove ${deleteTargets.length} Ideas`
                        )}
                  </h3>
                  <p className="text-xs text-[var(--text)] opacity-75 mt-1 leading-relaxed">
                    {deleteTargets.length === 1
                      ? pickText(
                          lang,
                          `سيتم إزالة "${deleteTargets[0].title}" من صندوق التخطيط.`,
                          `"${deleteTargets[0].title}" will be removed from Planning Inbox.`
                        )
                      : pickText(
                          lang,
                          `سيتم إزالة ${deleteTargets.length} أفكار محددة من صندوق التخطيط.`,
                          `${deleteTargets.length} selected ideas will be removed from Planning Inbox.`
                        )}
                  </p>
                </div>
              </div>

              {isAdmin && (
                <label className="flex items-start gap-2.5 p-3 rounded-xl border border-[#630404]/35 bg-[#630404]/8 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={alsoDeleteFromIdeas}
                    onChange={(e) => setAlsoDeleteFromIdeas(e.target.checked)}
                    className="mt-0.5 accent-[#630404]"
                  />
                  <span className="text-xs font-bold text-[var(--text)] leading-relaxed">
                    {pickText(
                      lang,
                      'حذف نهائي من قسم الأفكار في قاعدة البيانات أيضاً (صلاحية أدمن)',
                      'Also permanently delete from Ideas database (Admin only)'
                    )}
                  </span>
                </label>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-[var(--border-subtle)]">
                <button
                  type="button"
                  disabled={deleteBusy}
                  onClick={() => setDeleteTargets(null)}
                  className="sagb-btn-white px-4 py-2 rounded-xl text-sm font-bold cursor-pointer disabled:opacity-40"
                >
                  {pickText(lang, 'إلغاء', 'Cancel')}
                </button>
                <button
                  type="button"
                  disabled={deleteBusy}
                  onClick={() => void handleConfirmDelete()}
                  className="sagb-btn-red px-5 py-2 rounded-xl text-sm font-extrabold cursor-pointer disabled:opacity-60 inline-flex items-center gap-2"
                >
                  {deleteBusy && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>{pickText(lang, 'تأكيد الحذف', 'Confirm Delete')}</span>
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
};
