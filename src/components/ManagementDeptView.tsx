import React, { useState } from 'react';
import { Lock, Megaphone, ScrollText, Send, ShieldCheck, Users } from 'lucide-react';
import { usePortal } from '../context/PortalContext';
import {
  formatPortalDateTime,
  pickText,
  roleLabel,
  useLang,
} from '../lib/i18n';
import {
  canAccessDepartment,
  isAdminUser,
  isDepartmentHead,
} from '../lib/rbac';
import { createAnnouncementSchema } from '../lib/validation';
import { Avatar } from './Avatar';

export const ManagementDeptView: React.FC = () => {
  const { currentUser, members, announcements, auditLogs, createAnnouncement } = usePortal();
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [error, setError] = useState('');

  const lang = useLang();
  if (!canAccessDepartment(currentUser, 'management')) {
    return (
      <div className="sagb-panel rounded-xl p-12 text-center max-w-lg mx-auto my-8">
        <Lock className="w-8 h-8 mx-auto mb-3 text-zinc-500" />
        <h2 className="text-lg font-bold text-white mb-2">
          {pickText(lang, 'قسم الإدارة مقفل', 'Management Department Locked')}
        </h2>
        <p className="text-sm text-[#A1A1AA]">
          {pickText(
            lang,
            'لا يملك حسابك حالياً صلاحية الدخول إلى قسم الإدارة. تواصل مع الأدمن لمنح الصلاحية.',
            'Your account does not currently have access to the Management department. Contact an admin.'
          )}
        </p>
      </div>
    );
  }

  const isAdmin = isAdminUser(currentUser);
  const canPublish = isAdmin || isDepartmentHead(currentUser, 'management');

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const parsed = createAnnouncementSchema.safeParse({ title, body });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message || 'يرجى التحقق من نص التعميم.');
      return;
    }
    const ok = await createAnnouncement(parsed.data.title, parsed.data.body);
    if (ok) {
      setTitle('');
      setBody('');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <div className="flex flex-wrap items-center gap-2.5 mb-1">
          <h2 className="text-2xl sm:text-3xl font-extrabold text-white">
            {pickText(lang, 'قسم الإدارة', 'Management Department')}
          </h2>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg text-[11px] font-extrabold border border-[#630404]/40 bg-[#630404]/12 text-[#630404]">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>
              {isAdmin
                ? pickText(lang, 'أدمن — تحكم كامل', 'Admin — Full Control')
                : canPublish
                ? pickText(lang, 'مدير القسم — صلاحية كاملة هنا فقط', 'Dept Head — Full Access Here')
                : pickText(lang, 'عضو — عرض فقط', 'Member — Read Only')}
            </span>
          </span>
        </div>
        <p className="text-sm text-[#A1A1AA]">
          {pickText(
            lang,
            'التعميمات الرسمية، دليل فريق العمل، وسجل التدقيق الإداري غير القابل للتعديل.',
            'Official announcements, team roster, and immutable administrative audit log.'
          )}
        </p>
      </div>

      <div className="grid lg:grid-cols-12 gap-6 items-start">
        {/* Announcements */}
        <section className="lg:col-span-7 space-y-4">
          <div className="sagb-panel rounded-xl p-6">
            <h3 className="text-base font-bold text-white mb-4 flex items-center gap-2">
              <Megaphone className="w-4 h-4 text-[#8A0B0B]" />
              <span>{pickText(lang, 'التعميمات الرسمية', 'Official Announcements')}</span>
            </h3>

            {canPublish && (
              <form onSubmit={handlePublish} className="space-y-3 pb-5 mb-5 border-b border-[var(--border-subtle)]">
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={pickText(lang, 'عنوان التعميم...', 'Announcement title...')}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border)] text-sm focus:border-[#630404] focus:outline-none transition-colors"
                />
                <textarea
                  rows={2}
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  placeholder={pickText(lang, 'نص التعميم والتوجيهات...', 'Announcement details...')}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border)] text-sm focus:border-[#630404] focus:outline-none resize-none transition-colors"
                />
                {error && <div role="alert" className="text-xs text-red-400">{error}</div>}
                <button
                  type="submit"
                  className="sagb-btn-red sagb-btn-sheen sagb-cta-glow sagb-act-send inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-extrabold cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{pickText(lang, 'نشر التعميم', 'Publish Announcement')}</span>
                </button>
              </form>
            )}

            <div className="divide-y divide-white/[0.06]">
              {announcements.length === 0 ? (
                <div className="py-6 text-center text-sm text-[#A1A1AA]">
                  {pickText(
                    lang,
                    'لا توجد تعميمات رسمية منشورة بعد.',
                    'No official announcements published yet.'
                  )}
                </div>
              ) : (
                announcements.map((ann) => (
                  <article key={ann.id} className="py-4 first:pt-0 last:pb-0">
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <h4 className="text-sm font-bold text-white">{ann.title}</h4>
                      <span className="text-xs text-zinc-500 tabular-nums shrink-0">
                        {formatPortalDateTime(ann.createdAt, lang)}
                      </span>
                    </div>
                    <p className="text-sm text-[#A1A1AA] leading-relaxed mb-1.5">{ann.body}</p>
                    <div className="text-xs text-zinc-500">
                      {pickText(lang, 'بقلم', 'By')} {ann.authorName}
                    </div>
                  </article>
                ))
              )}
            </div>
          </div>
        </section>

        {/* Roster */}
        <section className="lg:col-span-5 sagb-panel rounded-xl p-6">
          <h3 className="text-base font-bold text-white mb-4 flex items-center gap-2">
            <Users className="w-4 h-4 text-[#8A0B0B]" />
            <span>{pickText(lang, 'دليل الفريق', 'Team Roster')}</span>
          </h3>
          <div className="divide-y divide-white/[0.06]">
            {members.map((m) => (
              <div key={m.uid} className="py-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <Avatar name={m.displayName} src={m.photoURL} size="sm" />
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-white truncate">{m.displayName}</div>
                    <div className="text-xs text-[#A1A1AA] truncate">{m.title}</div>
                  </div>
                </div>
                <span className="text-xs font-semibold text-zinc-300 shrink-0">
                  {roleLabel(m.role, lang)}
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Audit Logs */}
      {isAdmin && (
        <section className="sagb-panel rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-white/[0.08] flex items-center justify-between">
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <ScrollText className="w-4 h-4 text-[#8A0B0B]" />
              <span>{pickText(lang, 'سجل التدقيق الإداري', 'Admin Audit Log')}</span>
            </h3>
            <span className="text-xs text-[#A1A1AA]">
              {pickText(lang, 'توثيق غير قابل للتعديل', 'Immutable record')}
            </span>
          </div>
          <div className="divide-y divide-white/[0.06]">
            {auditLogs.length === 0 ? (
              <div className="px-6 py-8 text-center text-sm text-[#A1A1AA]">
                {pickText(
                  lang,
                  'سيتم تسجيل جميع الإجراءات الإدارية هنا تلقائياً.',
                  'All administrative actions will be logged here automatically.'
                )}
              </div>
            ) : (
              auditLogs.map((log) => (
                <div
                  key={log.id}
                  className="px-6 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 text-sm"
                >
                  <div>
                    <span className="font-bold text-white">{log.actorName}</span>{' '}
                    <span className="text-zinc-300">— {log.summary}</span>{' '}
                    <span className="text-xs text-zinc-500">({log.targetName})</span>
                  </div>
                  <span className="text-xs text-zinc-500 font-mono tabular-nums shrink-0">
                    {formatPortalDateTime(log.createdAt, lang)}
                  </span>
                </div>
              ))
            )}
          </div>
        </section>
      )}
    </div>
  );
};
