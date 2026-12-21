import React, { useState } from 'react';
import { Award, Minus, Plus, Trophy } from 'lucide-react';
import { POINTS_CATEGORIES } from '../config/ideaFormFields';
import { usePortal } from '../context/PortalContext';
import {
  calculateTier,
  canAwardPoints,
  formatArabicDateTime,
  formatMembersCount,
  roleLabelArabic,
} from '../lib/rbac';
import { awardPointsSchema } from '../lib/validation';
import { Avatar } from './Avatar';

export const PointsLeaderboardView: React.FC = () => {
  const { currentUser, members, pointsLedger, awardPoints } = usePortal();
  const isAdmin = canAwardPoints(currentUser);

  const [targetUserId, setTargetUserId] = useState(members[0]?.uid || '');
  const [mode, setMode] = useState<'add' | 'deduct'>('add');
  const [amount, setAmount] = useState('100');
  const [category, setCategory] = useState<string>(POINTS_CATEGORIES[0]);
  const [reason, setReason] = useState('');
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const leaderboard = [...members].sort((a, b) => b.points - a.points);

  const handleAwardSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setFormError('');
    const rawNum = Number.parseInt(amount, 10);
    const delta = mode === 'add' ? Math.abs(rawNum) : -Math.abs(rawNum);

    const parsed = awardPointsSchema.safeParse({
      targetUserId: targetUserId || members[0]?.uid || '',
      delta,
      category,
      reason,
    });

    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message || 'تحقق من الحقول المدخلة.');
      return;
    }

    setSubmitting(true);
    try {
      const ok = await awardPoints(parsed.data);
      if (ok) {
        setReason('');
        setAmount('100');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl sm:text-3xl font-extrabold text-white mb-1">
          نظام النقاط ولوحة الصدارة
        </h2>
        <p className="text-sm text-[#A1A1AA]">
          ترتيب أعضاء وكالة ساجب وسجل النقاط الرسمي غير القابل للتعديل. منح أو خصم النقاط مخصص للأدمن فقط.
        </p>
      </div>

      <div className="grid lg:grid-cols-12 gap-6 items-start">
        {/* Leaderboard */}
        <section className={`${isAdmin ? 'lg:col-span-7' : 'lg:col-span-12'} sagb-panel rounded-xl overflow-hidden`}>
          <div className="px-6 py-4 border-b border-white/[0.08] flex items-center justify-between">
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <Trophy className="w-4 h-4 text-[#FF1E2D]" />
              <span>الترتيب العام</span>
            </h3>
            <span className="text-xs text-[#A1A1AA] tabular-nums">{formatMembersCount(leaderboard.length)}</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-white/[0.06] text-xs text-zinc-400">
                  <th className="py-3 px-5 text-right font-semibold">#</th>
                  <th className="py-3 px-4 text-right font-semibold">العضو</th>
                  <th className="py-3 px-4 text-right font-semibold hidden sm:table-cell">الرتبة</th>
                  <th className="py-3 px-5 text-left font-semibold">النقاط</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {leaderboard.map((member, idx) => {
                  const tier = calculateTier(member.points);
                  return (
                    <tr
                      key={member.uid}
                      className="hover:bg-white/[0.02] transition-colors"
                    >
                      <td className="py-3.5 px-5 font-mono font-bold text-zinc-400 tabular-nums">
                        {idx + 1}
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-3">
                          <Avatar name={member.displayName} src={member.photoURL} size="sm" />
                          <div className="min-w-0">
                            <div className="font-bold text-white truncate">{member.displayName}</div>
                            <div className="text-xs text-[#A1A1AA] truncate">
                              {member.title} · {roleLabelArabic(member.role)}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className={`py-3.5 px-4 text-xs font-semibold hidden sm:table-cell ${tier.colorClass}`}>
                        {tier.label}
                      </td>
                      <td className="py-3.5 px-5 text-left font-mono font-bold text-white tabular-nums">
                        {member.points}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        {/* Admin Award/Deduct Form */}
        {isAdmin && (
          <section className="lg:col-span-5 sagb-panel rounded-xl p-6">
            <h3 className="text-base font-bold text-white mb-4 flex items-center gap-2">
              <Award className="w-4 h-4 text-[#FF1E2D]" />
              <span>تعديل رصيد النقاط</span>
            </h3>

            <form onSubmit={handleAwardSubmit} className="space-y-4">
              <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#0F0F13] border border-white/[0.08]">
                <button
                  type="button"
                  onClick={() => setMode('add')}
                  className={`py-2 text-xs font-bold rounded-md flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                    mode === 'add'
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/35'
                      : 'text-[#A1A1AA] hover:text-white'
                  }`}
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>منح نقاط</span>
                </button>
                <button
                  type="button"
                  onClick={() => setMode('deduct')}
                  className={`py-2 text-xs font-bold rounded-md flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                    mode === 'deduct'
                      ? 'bg-red-500/20 text-red-300 border border-red-500/35'
                      : 'text-[#A1A1AA] hover:text-white'
                  }`}
                >
                  <Minus className="w-3.5 h-3.5" />
                  <span>خصم نقاط</span>
                </button>
              </div>

              <div>
                <label htmlFor="pts-member" className="block text-xs font-semibold text-zinc-300 mb-1.5">
                  العضو المستهدف
                </label>
                <select
                  id="pts-member"
                  value={targetUserId || members[0]?.uid || ''}
                  onChange={(e) => setTargetUserId(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#0F0F13] border border-white/[0.1] text-sm text-white focus:border-[#E50914]"
                >
                  {members.map((m) => (
                    <option key={m.uid} value={m.uid}>
                      {m.displayName} ({m.points} نقطة)
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="pts-amount" className="block text-xs font-semibold text-zinc-300 mb-1.5">
                    عدد النقاط
                  </label>
                  <input
                    id="pts-amount"
                    type="number"
                    min={1}
                    max={5000}
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#0F0F13] border border-white/[0.1] text-sm font-mono tabular-nums text-white focus:border-[#E50914]"
                  />
                </div>
                <div>
                  <label htmlFor="pts-cat" className="block text-xs font-semibold text-zinc-300 mb-1.5">
                    التصنيف
                  </label>
                  <select
                    id="pts-cat"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#0F0F13] border border-white/[0.1] text-sm text-white focus:border-[#E50914]"
                  >
                    {POINTS_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="pts-reason" className="block text-xs font-semibold text-zinc-300 mb-1.5">
                  السبب والملاحظة (إلزامي)
                </label>
                <textarea
                  id="pts-reason"
                  rows={3}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="اكتب السبب الواضح الذي سيظهر في سجل العضو..."
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#0F0F13] border border-white/[0.1] text-sm text-white placeholder:text-zinc-500 focus:border-[#E50914] resize-none"
                />
              </div>

              {formError && (
                <div role="alert" className="text-xs text-red-400">
                  {formError}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 px-5 rounded-lg bg-[#E50914] hover:bg-[#FF1E2D] disabled:opacity-60 disabled:cursor-not-allowed text-white font-bold text-sm sagb-cta-glow transition-all cursor-pointer"
              >
                {submitting
                  ? 'جارٍ اعتماد الحركة...'
                  : mode === 'add'
                  ? 'اعتماد ومنح النقاط'
                  : 'اعتماد وخصم النقاط'}
              </button>
            </form>
          </section>
        )}
      </div>

      {/* Immutable Ledger */}
      <section className="sagb-panel rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-white/[0.08] flex items-center justify-between">
          <h3 className="text-base font-bold text-white">السجل الرسمي للنقاط</h3>
          <span className="text-xs text-[#A1A1AA]">غير قابل للتعديل أو الحذف</span>
        </div>
        <div className="divide-y divide-white/[0.06]">
          {pointsLedger.length === 0 ? (
            <div className="p-8 text-center text-sm text-[#A1A1AA]">لا توجد حركات نقاط مسجلة حتى الآن.</div>
          ) : (
            pointsLedger.map((entry) => (
              <div
                key={entry.id}
                className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="text-sm font-bold text-white">
                    {entry.targetUserName} — <span className="font-normal text-zinc-300">{entry.reason}</span>
                  </div>
                  <div className="text-xs text-[#A1A1AA] mt-0.5">
                    {entry.category} · بواسطة {entry.actorName} ·{' '}
                    <span className="tabular-nums">{formatArabicDateTime(entry.createdAt)}</span>
                  </div>
                </div>
                <span
                  className={`font-mono text-base font-bold tabular-nums shrink-0 ${
                    entry.delta >= 0 ? 'text-emerald-400' : 'text-red-400'
                  }`}
                >
                  {entry.delta > 0 ? `+${entry.delta}` : entry.delta}
                </span>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
};
