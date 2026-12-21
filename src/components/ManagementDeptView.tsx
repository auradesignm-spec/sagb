import React, { useState } from 'react';
import { Lock, Megaphone, ScrollText, Users } from 'lucide-react';
import { usePortal } from '../context/PortalContext';
import {
  canAccessDepartment,
  formatArabicDateTime,
  isAdminUser,
  isDepartmentHead,
  roleLabelArabic,
} from '../lib/rbac';
import { createAnnouncementSchema } from '../lib/validation';
import { Avatar } from './Avatar';

export const ManagementDeptView: React.FC = () => {
  const { currentUser, members, announcements, auditLogs, createAnnouncement } = usePortal();
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [error, setError] = useState('');

  if (!canAccessDepartment(currentUser, 'management')) {
    return (
      <div className="sagb-panel rounded-xl p-12 text-center max-w-lg mx-auto my-8">
        <Lock className="w-8 h-8 mx-auto mb-3 text-zinc-500" />
        <h2 className="text-lg font-bold text-white mb-2">قسم الإدارة مقفل</h2>
        <p className="text-sm text-[#A1A1AA]">
          لا يملك حسابك حالياً صلاحية الدخول إلى قسم الإدارة. تواصل مع الأدمن لمنح الصلاحية.
        </p>
      </div>
    );
  }

  const canPublish = isAdminUser(currentUser) || isDepartmentHead(currentUser, 'management');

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
        <h2 className="text-2xl sm:text-3xl font-extrabold text-white mb-1">قسم الإدارة</h2>
        <p className="text-sm text-[#A1A1AA]">
          التعميمات الرسمية، دليل فريق العمل، وسجل التدقيق الإداري غير القابل للتعديل.
        </p>
      </div>

      <div className="grid lg:grid-cols-12 gap-6 items-start">
        {/* Announcements */}
        <section className="lg:col-span-7 space-y-4">
          <div className="sagb-panel rounded-xl p-6">
            <h3 className="text-base font-bold text-white mb-4 flex items-center gap-2">
              <Megaphone className="w-4 h-4 text-[#FF1E2D]" />
              <span>التعميمات الرسمية</span>
            </h3>

            {canPublish && (
              <form onSubmit={handlePublish} className="space-y-3 pb-5 mb-5 border-b border-white/[0.08]">
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="عنوان التعميم..."
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#0F0F13] border border-white/[0.1] text-sm text-white placeholder:text-zinc-500 focus:border-[#E50914]"
                />
                <textarea
                  rows={2}
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  placeholder="نص التعميم والتوجيهات..."
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#0F0F13] border border-white/[0.1] text-sm text-white placeholder:text-zinc-500 focus:border-[#E50914] resize-none"
                />
                {error && <div role="alert" className="text-xs text-red-400">{error}</div>}
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-[#E50914] hover:bg-[#FF1E2D] text-white text-xs font-bold transition-colors cursor-pointer"
                >
                  نشر التعميم
                </button>
              </form>
            )}

            <div className="divide-y divide-white/[0.06]">
              {announcements.length === 0 ? (
                <div className="py-6 text-center text-sm text-[#A1A1AA]">
                  لا توجد تعميمات رسمية منشورة بعد.
                </div>
              ) : (
                announcements.map((ann) => (
                  <article key={ann.id} className="py-4 first:pt-0 last:pb-0">
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <h4 className="text-sm font-bold text-white">{ann.title}</h4>
                      <span className="text-xs text-zinc-500 tabular-nums shrink-0">
                        {formatArabicDateTime(ann.createdAt)}
                      </span>
                    </div>
                    <p className="text-sm text-[#A1A1AA] leading-relaxed mb-1.5">{ann.body}</p>
                    <div className="text-xs text-zinc-500">بقلم {ann.authorName}</div>
                  </article>
                ))
              )}
            </div>
          </div>
        </section>

        {/* Roster */}
        <section className="lg:col-span-5 sagb-panel rounded-xl p-6">
          <h3 className="text-base font-bold text-white mb-4 flex items-center gap-2">
            <Users className="w-4 h-4 text-[#FF1E2D]" />
            <span>دليل الفريق</span>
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
                  {roleLabelArabic(m.role)}
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Audit Logs */}
      {isAdminUser(currentUser) && (
        <section className="sagb-panel rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-white/[0.08] flex items-center justify-between">
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <ScrollText className="w-4 h-4 text-[#FF1E2D]" />
              <span>سجل التدقيق الإداري</span>
            </h3>
            <span className="text-xs text-[#A1A1AA]">توثيق غير قابل للتعديل</span>
          </div>
          <div className="divide-y divide-white/[0.06]">
            {auditLogs.length === 0 ? (
              <div className="px-6 py-8 text-center text-sm text-[#A1A1AA]">
                سيتم تسجيل جميع الإجراءات الإدارية هنا تلقائياً.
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
                    {formatArabicDateTime(log.createdAt)}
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
