import React, { useMemo, useState } from 'react';
import { Award, CheckCircle2, Clock, Mail, Pencil, Phone, Save, Sparkles, X } from 'lucide-react';
import { usePortal } from '../context/PortalContext';
import {
  COUNTRY_DIAL_OPTIONS,
  departmentLabelArabic,
  profileEditSchema,
  splitStoredPhone,
} from '../lib/onboarding';
import { calculateTier, formatArabicDate, isAdminUser, roleLabelArabic } from '../lib/rbac';
import { Avatar } from './Avatar';

export const ProfileView: React.FC = () => {
  const { currentUser, departments, tasks, pointsLedger, updateMyProfile } = usePortal();

  const initialPhone = useMemo(
    () => splitStoredPhone(currentUser?.phone || '', currentUser?.phoneCountryCode || ''),
    [currentUser?.phone, currentUser?.phoneCountryCode]
  );
  const initialEmergencyPhone = useMemo(
    () =>
      splitStoredPhone(
        currentUser?.emergencyPhone || '',
        currentUser?.emergencyPhoneCountryCode || ''
      ),
    [currentUser?.emergencyPhone, currentUser?.emergencyPhoneCountryCode]
  );

  const [editing, setEditing] = useState(false);
  const [fullName, setFullName] = useState('');
  const [title, setTitle] = useState('');
  const [phoneCountryCode, setPhoneCountryCode] = useState('');
  const [phoneLocal, setPhoneLocal] = useState('');
  const [emergencyPhoneCountryCode, setEmergencyPhoneCountryCode] = useState('+966');
  const [emergencyPhoneLocal, setEmergencyPhoneLocal] = useState('');
  const [photoURL, setPhotoURL] = useState('');
  const [editError, setEditError] = useState('');
  const [saving, setSaving] = useState(false);

  if (!currentUser) return null;

  const isAdmin = isAdminUser(currentUser);
  const tier = calculateTier(currentUser.points);
  const myTasks = tasks.filter((t) => t.assigneeId === currentUser.uid);
  const myHistory = pointsLedger.filter((p) => p.targetUserId === currentUser.uid);
  const myDepartments = departments.filter(
    (d) =>
      currentUser.role === 'admin' ||
      currentUser.departmentIds.includes(d.id) ||
      currentUser.headDepartmentIds.includes(d.id)
  );

  const startEdit = () => {
    setFullName(currentUser.displayName);
    setTitle(currentUser.title);
    setPhoneCountryCode(initialPhone.dialCode || '+966');
    setPhoneLocal(initialPhone.localNumber);
    setEmergencyPhoneCountryCode(initialEmergencyPhone.dialCode || '+966');
    setEmergencyPhoneLocal(initialEmergencyPhone.localNumber);
    setPhotoURL(currentUser.photoURL || '');
    setEditError('');
    setEditing(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setEditError('');
    const parsed = profileEditSchema.safeParse({
      fullName,
      ...(isAdmin ? { title } : {}),
      phoneCountryCode,
      phoneLocal,
      emergencyPhoneCountryCode: emergencyPhoneLocal.trim() ? emergencyPhoneCountryCode : '',
      emergencyPhoneLocal: emergencyPhoneLocal.trim(),
      photoURL: photoURL.trim(),
    });
    if (!parsed.success) {
      setEditError(parsed.error.issues[0]?.message || 'تحقق من الحقول المدخلة.');
      return;
    }
    setSaving(true);
    const res = await updateMyProfile({
      fullName: parsed.data.fullName,
      ...(isAdmin && parsed.data.title ? { title: parsed.data.title } : {}),
      phoneCountryCode: parsed.data.phoneCountryCode,
      phoneLocal: parsed.data.phoneLocal,
      emergencyPhoneCountryCode: parsed.data.emergencyPhoneCountryCode,
      emergencyPhoneLocal: parsed.data.emergencyPhoneLocal,
      photoURL: parsed.data.photoURL,
    });
    setSaving(false);
    if (!res.ok) {
      setEditError(res.error || 'تعذّر حفظ التعديلات.');
      return;
    }
    setEditing(false);
  };

  return (
    <div className="space-y-6">
      {/* Futuristic Player Card */}
      <section className="sagb-panel rounded-xl overflow-hidden relative">
        <div className="h-1.5 w-full bg-gradient-to-l from-[#630404] via-[#8A0B0B]/60 to-transparent" />
        <div className="p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-8">
          <div className="flex flex-col sm:flex-row sm:items-start gap-5 flex-1 min-w-0">
            <Avatar
              name={currentUser.displayName}
              src={currentUser.photoURL}
              size="xl"
              className="border-[#630404]/40 shrink-0"
            />
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold text-[#8A0B0B] mb-1">
                {roleLabelArabic(currentUser.role)} · {tier.label}
              </div>
              <h2 className="text-2xl sm:text-3xl font-extrabold text-white mb-1 truncate">
                {currentUser.displayName}
              </h2>
              <p className="text-sm text-[#A1A1AA] mb-3">{currentUser.title}</p>

              <div className="grid sm:grid-cols-2 gap-x-6 gap-y-2 text-xs text-zinc-300 mb-3">
                <div className="flex items-center gap-1.5 min-w-0">
                  <Mail className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                  <span dir="ltr" className="font-mono truncate">
                    {currentUser.email || 'غير مسجّل'}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 min-w-0">
                  <Phone className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                  <span dir="ltr" className="font-mono truncate">
                    {currentUser.phone || 'لم تتم إضافة رقم هاتف'}
                  </span>
                </div>
                {currentUser.emergencyPhone && (
                  <div className="flex items-center gap-1.5 min-w-0 sm:col-span-2">
                    <Phone className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    <span className="text-zinc-400">طوارئ احتياطي:</span>
                    <span dir="ltr" className="font-mono truncate text-zinc-200">
                      {currentUser.emergencyPhone}
                    </span>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-zinc-300">
                <span>الأقسام المتاحة:</span>
                {myDepartments.length > 0 ? (
                  <span className="text-white font-semibold">
                    {myDepartments.map((d) => d.name).join(' · ')}
                  </span>
                ) : (
                  <span className="text-zinc-500">لم يتم تعيين أقسام بعد</span>
                )}
                {currentUser.requestedDepartmentId && (
                  <span className="text-zinc-400">
                    (القسم المطلوب عند التسجيل: {departmentLabelArabic(currentUser.requestedDepartmentId)})
                  </span>
                )}
              </div>

              {!editing && (
                <button
                  type="button"
                  onClick={startEdit}
                  className="mt-4 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.08] text-xs font-semibold text-zinc-200 cursor-pointer transition-colors"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span>
                    {isAdmin
                      ? 'تعديل ملفي الشخصي والمسمى الوظيفي'
                      : 'تعديل البيانات الشخصية'}
                  </span>
                </button>
              )}
            </div>
          </div>

          <div className="lg:w-80 shrink-0 space-y-2.5 bg-[#0F0F13] border border-white/[0.08] rounded-xl p-5">
            <div className="flex items-end justify-between">
              <span className="text-xs text-[#A1A1AA]">إجمالي النقاط</span>
              <span className="font-mono text-3xl font-extrabold tabular-nums text-white">
                {currentUser.points}
              </span>
            </div>
            <div className="w-full h-2 rounded-full bg-white/[0.08] overflow-hidden">
              <div
                className="h-full bg-[#630404] transition-all duration-500"
                style={{ width: `${tier.progressPercent}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-xs text-zinc-400">
              <span className={tier.colorClass}>{tier.label}</span>
              <span className="font-mono tabular-nums">
                {tier.nextPoints ? `${tier.progressPercent}% / ${tier.nextPoints}` : 'أعلى مستوى'}
              </span>
            </div>
          </div>
        </div>

        {editing && (
          <form
            onSubmit={handleSave}
            className="px-6 sm:px-8 pb-6 sm:pb-8 pt-5 border-t border-white/[0.08] bg-[#0B0B0F] space-y-4"
            noValidate
          >
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-sm font-bold text-white">
                تعديل البيانات الشخصية (يُسجّل في سجل التدقيق)
              </h3>
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="text-xs text-zinc-400 hover:text-white inline-flex items-center gap-1 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                <span>إلغاء</span>
              </button>
            </div>

            <div className="grid md:grid-cols-2 gap-4">
              <div>
                <label htmlFor="prof-fullname" className="block text-xs font-semibold text-zinc-300 mb-1.5">
                  الاسم الثلاثي الكامل
                </label>
                <input
                  id="prof-fullname"
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  maxLength={80}
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#14141A] border border-white/[0.1] text-sm text-white focus:border-[#630404]"
                  required
                />
              </div>

              <div>
                <label htmlFor="prof-job-title" className="block text-xs font-semibold text-zinc-300 mb-1.5">
                  المسمى الوظيفي
                </label>
                {isAdmin ? (
                  <input
                    id="prof-job-title"
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    maxLength={80}
                    placeholder="مثال: المدير العام / سوبر أدمن"
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#14141A] border border-[#630404]/45 text-sm text-white focus:border-[#630404]"
                    required
                  />
                ) : (
                  <div className="w-full px-3.5 py-2.5 rounded-lg bg-[#14141A]/60 border border-white/[0.06] text-sm text-zinc-400">
                    {currentUser.title} <span className="text-[11px] text-zinc-500">(تعديل المسمى من صلاحيات الإدارة)</span>
                  </div>
                )}
              </div>

              <div>
                <label htmlFor="prof-phone" className="block text-xs font-semibold text-zinc-300 mb-1.5">
                  رقم الهاتف
                </label>
                <div className="grid grid-cols-12 gap-2">
                  <select
                    aria-label="رمز الدولة"
                    value={phoneCountryCode}
                    onChange={(e) => setPhoneCountryCode(e.target.value)}
                    className="col-span-5 px-2.5 py-2.5 rounded-lg bg-[#14141A] border border-white/[0.1] text-xs text-white focus:border-[#630404]"
                    required
                  >
                    <option value="">رمز الدولة</option>
                    {COUNTRY_DIAL_OPTIONS.map((c) => (
                      <option key={c.code} value={c.dialCode}>
                        {c.labelAr}
                      </option>
                    ))}
                  </select>
                  <input
                    id="prof-phone"
                    type="tel"
                    dir="ltr"
                    value={phoneLocal}
                    onChange={(e) => setPhoneLocal(e.target.value)}
                    placeholder="50 123 4567"
                    className="col-span-7 px-3.5 py-2.5 rounded-lg bg-[#14141A] border border-white/[0.1] text-sm text-white text-right font-mono focus:border-[#630404]"
                    required
                  />
                </div>
              </div>

              <div>
                <label htmlFor="prof-em-phone" className="block text-xs font-semibold text-zinc-300 mb-1.5">
                  رقم هاتف الطوارئ الاحتياطي (اختياري)
                </label>
                <div className="grid grid-cols-12 gap-2">
                  <select
                    aria-label="رمز دولة هاتف الطوارئ"
                    value={emergencyPhoneCountryCode}
                    onChange={(e) => setEmergencyPhoneCountryCode(e.target.value)}
                    className="col-span-5 px-2.5 py-2.5 rounded-lg bg-[#14141A] border border-white/[0.1] text-xs text-white focus:border-[#630404]"
                  >
                    {COUNTRY_DIAL_OPTIONS.map((c) => (
                      <option key={c.code} value={c.dialCode}>
                        {c.labelAr}
                      </option>
                    ))}
                  </select>
                  <input
                    id="prof-em-phone"
                    type="tel"
                    dir="ltr"
                    value={emergencyPhoneLocal}
                    onChange={(e) => setEmergencyPhoneLocal(e.target.value)}
                    placeholder="50 987 6543"
                    className="col-span-7 px-3.5 py-2.5 rounded-lg bg-[#14141A] border border-white/[0.1] text-sm text-white text-right font-mono focus:border-[#630404]"
                  />
                </div>
              </div>

              <div className="md:col-span-2">
                <label htmlFor="prof-photo" className="block text-xs font-semibold text-zinc-300 mb-1.5">
                  رابط الصورة الشخصية (اختياري)
                </label>
                <input
                  id="prof-photo"
                  type="url"
                  dir="ltr"
                  value={photoURL}
                  onChange={(e) => setPhotoURL(e.target.value)}
                  maxLength={500}
                  placeholder="https://example.com/avatar.jpg"
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#14141A] border border-white/[0.1] text-sm text-white text-right font-mono focus:border-[#630404]"
                />
              </div>
            </div>

            {editError && (
              <div role="alert" className="text-xs text-red-300 bg-red-500/10 border border-red-500/30 rounded-lg px-3.5 py-2">
                {editError}
              </div>
            )}

            <div className="flex items-center gap-3">
              <button
                type="submit"
                disabled={saving}
                className="sagb-btn-red sagb-btn-sheen sagb-cta-glow inline-flex items-center gap-2 px-5 py-2 rounded-lg disabled:opacity-60 text-white text-xs font-bold cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{saving ? 'جارٍ الحفظ...' : 'حفظ التعديلات'}</span>
              </button>
            </div>
          </form>
        )}
      </section>

      <div className="grid lg:grid-cols-12 gap-6">
        {/* Points History */}
        <section className="lg:col-span-7 sagb-panel rounded-xl p-6">
          <h3 className="text-base font-bold text-white mb-4 flex items-center gap-2">
            <Award className="w-4 h-4 text-[#8A0B0B]" />
            <span>سجل النقاط الشخصي</span>
          </h3>
          <div className="divide-y divide-white/[0.06]">
            {myHistory.length === 0 ? (
              <div className="py-10 text-center text-sm text-[#A1A1AA]">
                لم يتم تسجيل نقاط على حسابك حتى الآن.
              </div>
            ) : (
              myHistory.map((item) => (
                <div key={item.id} className="py-3.5 flex items-start justify-between gap-4">
                  <div>
                    <div className="text-sm font-bold text-white">{item.reason}</div>
                    <div className="text-xs text-[#A1A1AA] mt-0.5">
                      {item.category} · {item.actorName} ·{' '}
                      <span className="tabular-nums">{formatArabicDate(item.createdAt)}</span>
                    </div>
                  </div>
                  <span
                    className={`font-mono text-base font-bold tabular-nums shrink-0 ${
                      item.delta >= 0 ? 'text-emerald-400' : 'text-red-400'
                    }`}
                  >
                    {item.delta > 0 ? `+${item.delta}` : item.delta}
                  </span>
                </div>
              ))
            )}
          </div>
        </section>

        {/* Tasks & Achievements */}
        <div className="lg:col-span-5 space-y-6">
          <section className="sagb-panel rounded-xl p-6">
            <h3 className="text-base font-bold text-white mb-4 flex items-center gap-2">
              <Clock className="w-4 h-4 text-[#8A0B0B]" />
              <span>مهامي الحالية</span>
            </h3>
            <div className="divide-y divide-white/[0.06]">
              {myTasks.length === 0 ? (
                <div className="py-6 text-center text-sm text-[#A1A1AA]">
                  لا توجد مهام مسندة إليك حالياً.
                </div>
              ) : (
                myTasks.map((t) => (
                  <div key={t.id} className="py-3">
                    <div className="text-sm font-semibold text-white">{t.title}</div>
                    <div className="text-xs text-[#A1A1AA] mt-1">
                      {t.status === 'done'
                        ? 'مكتملة'
                        : t.status === 'in_progress'
                        ? 'قيد التنفيذ'
                        : 'للتنفيذ'}{' '}
                      · موعد التسليم: <span className="font-mono tabular-nums">{t.dueDate}</span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>

          <section className="sagb-panel rounded-xl p-6">
            <h3 className="text-base font-bold text-white mb-4 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#8A0B0B]" />
              <span>الإنجازات والأوسمة</span>
            </h3>
            <ul className="space-y-2.5">
              {currentUser.achievements.map((ach) => (
                <li key={ach} className="flex items-center gap-2.5 text-sm text-zinc-200">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>{ach}</span>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
};
