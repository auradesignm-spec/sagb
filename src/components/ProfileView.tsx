import React, { useMemo, useState } from 'react';
import { Award, CalendarDays, Camera, CheckCircle2, Clock, Flag, Flame, Mail, Pencil, Phone, Save, Shield, Sparkles, UserRound, X } from 'lucide-react';
import { usePortal } from '../context/PortalContext';
import {
  buildFeaturedCountMap,
  computeForgivingStreak,
  formatDaysLabel,
} from '../lib/engagement';
import {
  COUNTRY_DIAL_OPTIONS,
  departmentLabelArabic,
  isAvatarDataUrl,
  profileEditSchema,
  splitStoredPhone,
} from '../lib/onboarding';
import {
  departmentCopy,
  formatPortalDate,
  pickText,
  pointsCategoryLabel,
  roleLabel,
  taskStatusLabel,
  tierLabel,
  useLang,
} from '../lib/i18n';
import { calculateTier, isAdminUser } from '../lib/rbac';
import { AvatarWithFlame } from './AvatarWithFlame';
import { MaroonBadgeStrip } from './MemberIdentityRow';
import { MemberLeavesTab } from './MemberLeavesTab';
import { MemberReportModal } from './MemberReportModal';
import { ProfilePhotoModal } from './ProfilePhotoModal';

export const ProfileView: React.FC = () => {
  const { currentUser, departments, tasks, ideas, featuredIdeas, pointsLedger, updateMyProfile } = usePortal();
  const lang = useLang();
  const isEn = lang === 'en';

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
  const [photoDirty, setPhotoDirty] = useState(false);
  const [photoRemoved, setPhotoRemoved] = useState(false);
  const [useExternalPhotoInput, setUseExternalPhotoInput] = useState(false);
  const [editError, setEditError] = useState('');
  const [saving, setSaving] = useState(false);
  const [photoModalOpen, setPhotoModalOpen] = useState(false);
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<'overview' | 'leaves'>('overview');

  const streak = useMemo(() => {
    if (!currentUser) return null;
    return computeForgivingStreak({
      uid: currentUser.uid,
      ideas,
      featuredIdeas,
      tasks,
      pointsLedger,
    });
  }, [currentUser, ideas, featuredIdeas, tasks, pointsLedger]);

  const myFeaturedCount = useMemo(() => {
    if (!currentUser) return 0;
    return buildFeaturedCountMap(ideas, featuredIdeas)[currentUser.uid] || 0;
  }, [currentUser, ideas, featuredIdeas]);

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
    const existingPhoto = currentUser.photoURL || '';
    setFullName(currentUser.displayName);
    setTitle(currentUser.title);
    setPhoneCountryCode(initialPhone.dialCode || '+966');
    setPhoneLocal(initialPhone.localNumber);
    setEmergencyPhoneCountryCode(initialEmergencyPhone.dialCode || '+966');
    setEmergencyPhoneLocal(initialEmergencyPhone.localNumber);
    setPhotoURL(existingPhoto);
    setPhotoDirty(false);
    setPhotoRemoved(false);
    setUseExternalPhotoInput(!isAvatarDataUrl(existingPhoto));
    setEditError('');
    setEditing(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setEditError('');
    const existingPhotoTrimmed = (currentUser.photoURL || '').trim();
    const cleanedPhotoInput = photoURL.trim();
    const photoActuallyChanged =
      photoRemoved || (photoDirty && cleanedPhotoInput !== existingPhotoTrimmed);

    const parsed = profileEditSchema.safeParse({
      fullName,
      title: title.trim(),
      phoneCountryCode,
      phoneLocal,
      emergencyPhoneCountryCode: emergencyPhoneLocal.trim() ? emergencyPhoneCountryCode : '',
      emergencyPhoneLocal: emergencyPhoneLocal.trim(),
      ...(photoActuallyChanged && !photoRemoved ? { photoURL: cleanedPhotoInput } : {}),
    });
    if (!parsed.success) {
      setEditError(parsed.error.issues[0]?.message || 'تحقق من الحقول المدخلة.');
      return;
    }
    setSaving(true);
    const res = await updateMyProfile({
      fullName: parsed.data.fullName,
      title: parsed.data.title || title.trim(),
      phoneCountryCode: parsed.data.phoneCountryCode,
      phoneLocal: parsed.data.phoneLocal,
      emergencyPhoneCountryCode: parsed.data.emergencyPhoneCountryCode,
      emergencyPhoneLocal: parsed.data.emergencyPhoneLocal,
      ...(photoRemoved
        ? { photoURL: '', explicitRemovePhoto: true }
        : photoActuallyChanged
        ? { photoURL: parsed.data.photoURL }
        : {}),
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
      {/* Profile Tabs */}
      <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#0F0F13] border border-white/[0.08]">
        <button
          type="button"
          onClick={() => setActiveTab('overview')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs sm:text-sm font-bold transition-colors cursor-pointer whitespace-nowrap ${
            activeTab === 'overview'
              ? 'sagb-btn-red text-white'
              : 'text-[#A1A1AA] hover:text-white'
          }`}
        >
          <UserRound className="w-4 h-4 shrink-0" />
          <span>{pickText(lang, 'الملف الشخصي', 'Profile')}</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('leaves')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs sm:text-sm font-bold transition-colors cursor-pointer whitespace-nowrap ${
            activeTab === 'leaves'
              ? 'sagb-btn-red text-white'
              : 'text-[#A1A1AA] hover:text-white'
          }`}
        >
          <CalendarDays className="w-4 h-4 shrink-0" />
          <span>{pickText(lang, 'الإجازات', 'Leaves')}</span>
        </button>
      </div>

      {activeTab === 'leaves' ? (
        <MemberLeavesTab />
      ) : (
        <>
          {/* Futuristic Player Card */}
          <section className="sagb-panel rounded-xl overflow-hidden relative">
        <div className="h-1.5 w-full bg-gradient-to-l from-[#630404] via-[#8A0B0B]/60 to-transparent" />
        <div className="p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-8">
          <div className="flex flex-col sm:flex-row sm:items-start gap-5 flex-1 min-w-0">
            <div className="relative self-start shrink-0">
              <button
                type="button"
                onClick={() => setPhotoModalOpen(true)}
                aria-label={pickText(lang, 'تعديل الصورة الشخصية والإكسسوار', 'Edit profile photo and accessory')}
                title={pickText(lang, 'تعديل الصورة والإكسسوار', 'Edit photo & accessory')}
                className="group relative inline-flex rounded-xl cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#630404]"
              >
                <AvatarWithFlame
                  member={currentUser}
                  name={currentUser.displayName}
                  src={currentUser.photoURL}
                  uid={currentUser.uid}
                  disablePreview
                  showFlameChip={false}
                  size="xl"
                  className="border-[#630404]/40 shrink-0 transition-transform duration-150 group-hover:scale-[1.03]"
                />
                <span
                  aria-hidden="true"
                  className={`absolute -bottom-1.5 ${
                    isEn ? '-left-1.5' : '-left-1.5'
                  } z-20 w-7 h-7 rounded-full bg-[#630404] text-white border-2 border-[var(--surface)] shadow-md flex items-center justify-center transition-transform duration-150 group-hover:scale-110`}
                >
                  <Camera className="w-3.5 h-3.5" />
                </span>
              </button>
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold text-[#8A0B0B] mb-1">
                {roleLabel(currentUser.role, lang)} · {tierLabel(tier.id, lang, tier.label)}
              </div>
              <h2 className="text-2xl sm:text-3xl font-extrabold text-white mb-1 leading-relaxed pb-1 break-words">
                {currentUser.displayName}
              </h2>
              <MaroonBadgeStrip member={currentUser} className="mb-2" />
              <p className="text-sm text-[#A1A1AA] mb-3">{currentUser.title}</p>

              <div className="grid sm:grid-cols-2 gap-x-6 gap-y-2 text-xs text-zinc-300 mb-3">
                <div className="flex items-center gap-1.5 min-w-0">
                  <Mail className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                  <span dir="ltr" className="font-mono truncate">
                    {currentUser.email || pickText(lang, 'غير مسجّل', 'Not set')}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 min-w-0">
                  <Phone className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                  <span dir="ltr" className="font-mono truncate">
                    {currentUser.phone || pickText(lang, 'لم تتم إضافة رقم هاتف', 'No phone added')}
                  </span>
                </div>
                {currentUser.emergencyPhone && (
                  <div className="flex items-center gap-1.5 min-w-0 sm:col-span-2">
                    <Phone className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    <span className="text-zinc-400">
                      {pickText(lang, 'طوارئ احتياطي:', 'Backup emergency:')}
                    </span>
                    <span dir="ltr" className="font-mono truncate text-zinc-200">
                      {currentUser.emergencyPhone}
                    </span>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-zinc-300">
                <span>{pickText(lang, 'الأقسام المتاحة:', 'Accessible Departments:')}</span>
                {myDepartments.length > 0 ? (
                  <span className="text-white font-semibold">
                    {myDepartments
                      .map((d) => departmentCopy(d.slug, lang, d.name, d.description).name)
                      .join(' · ')}
                  </span>
                ) : (
                  <span className="text-zinc-500">
                    {pickText(lang, 'لم يتم تعيين أقسام بعد', 'No departments assigned yet')}
                  </span>
                )}
                {currentUser.requestedDepartmentId && (
                  <span className="text-zinc-400">
                    ({pickText(lang, 'القسم المطلوب عند التسجيل:', 'Requested at signup:')}{' '}
                    {departmentCopy(
                      currentUser.requestedDepartmentId,
                      lang,
                      departmentLabelArabic(currentUser.requestedDepartmentId),
                      ''
                    ).name}
                    )
                  </span>
                )}
              </div>

              {!editing && (
                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setPhotoModalOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#630404]/12 hover:bg-[#630404]/20 border border-[#630404]/40 text-xs font-bold text-[#630404] dark:text-[#f07b7b] cursor-pointer transition-colors"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    <span>
                      {pickText(lang, 'تعديل الصورة والإكسسوار', 'Edit Photo & Accessory')}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={startEdit}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.08] text-xs font-semibold text-zinc-200 cursor-pointer transition-colors"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    <span>
                      {isAdmin
                        ? pickText(lang, 'تعديل ملفي الشخصي والمسمى الوظيفي', 'Edit Profile & Title')
                        : pickText(lang, 'تعديل البيانات الشخصية', 'Edit Personal Info')}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setReportModalOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#5A0A0E] hover:bg-[#6E0C12] text-xs font-bold text-white cursor-pointer transition-colors"
                  >
                    <Flag className="w-3.5 h-3.5" />
                    <span>
                      {pickText(lang, 'بلاغ للإدارة العليا', 'Report to Executives')}
                    </span>
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="lg:w-80 shrink-0 space-y-2.5 bg-[#0F0F13] border border-white/[0.08] rounded-xl p-5">
            <div className="flex items-end justify-between">
              <span className="text-xs text-[#A1A1AA]">
                {pickText(lang, 'إجمالي النقاط', 'Total Points')}
              </span>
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
              <span className={tier.colorClass}>{tierLabel(tier.id, lang, tier.label)}</span>
              <span className="font-mono tabular-nums">
                {tier.nextPoints
                  ? `${tier.progressPercent}% / ${tier.nextPoints}`
                  : pickText(lang, 'أعلى مستوى', 'Max Tier')}
              </span>
            </div>

            {/* Forgiving Streak, Monthly Shield & Featured in PDF Badge */}
            {streak && (
              <div className="pt-3 mt-1 border-t border-white/[0.08] flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[#630404]/35 bg-[#630404]/12 text-[11px] font-bold text-white tabular-nums">
                  <Flame className="w-3.5 h-3.5 text-[#8A0B0B] shrink-0" />
                  <span>{formatDaysLabel(streak.currentStreak, lang)}</span>
                </span>
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-white/[0.1] bg-white/[0.04] text-[11px] font-semibold text-zinc-300">
                  <Shield className="w-3 h-3 text-[#8A0B0B] shrink-0" />
                  <span>
                    {streak.shieldsRemaining > 0
                      ? pickText(lang, 'درع شهري متاح', '1 Shield')
                      : pickText(lang, 'الدرع مفعّل', 'Shield Used')}
                  </span>
                </span>
                {myFeaturedCount > 0 && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-amber-500/40 bg-amber-500/12 text-[11px] font-bold text-amber-300 tabular-nums">
                    <Sparkles className="w-3 h-3 shrink-0" />
                    <span>
                      {pickText(lang, `مُدرج في PDF (${myFeaturedCount})`, `Featured PDF (${myFeaturedCount})`)}
                    </span>
                  </span>
                )}
              </div>
            )}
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
                {pickText(
                  lang,
                  'تعديل البيانات الشخصية (يُسجّل في سجل التدقيق)',
                  'Edit Personal Details (logged in audit trail)'
                )}
              </h3>
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="text-xs text-zinc-400 hover:text-white inline-flex items-center gap-1 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                <span>{pickText(lang, 'إلغاء', 'Cancel')}</span>
              </button>
            </div>

            <div className="grid md:grid-cols-2 gap-4">
              <div>
                <label htmlFor="prof-fullname" className="block text-xs font-semibold text-zinc-300 mb-1.5">
                  {pickText(lang, 'الاسم الثلاثي الكامل', 'Full Name')}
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
                  {pickText(lang, 'المسمى الوظيفي', 'Job Title')}
                </label>
                <input
                  id="prof-job-title"
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  maxLength={80}
                  placeholder={pickText(lang, 'مثال: مصمم إبداعي / كاتب محتوى / مدير مشروع', 'e.g., Creative Designer / Content Writer / Project Lead')}
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#14141A] border border-[#630404]/45 text-sm text-white focus:border-[#630404]"
                  required
                />
              </div>

              <div>
                <label htmlFor="prof-phone" className="block text-xs font-semibold text-zinc-300 mb-1.5">
                  {pickText(lang, 'رقم الهاتف', 'Phone Number')}
                </label>
                <div className="grid grid-cols-12 gap-2">
                  <select
                    aria-label={pickText(lang, 'رمز الدولة', 'Country code')}
                    value={phoneCountryCode}
                    onChange={(e) => setPhoneCountryCode(e.target.value)}
                    className="col-span-5 px-2.5 py-2.5 rounded-lg bg-[#14141A] border border-white/[0.1] text-xs text-white focus:border-[#630404]"
                    required
                  >
                    <option value="">{pickText(lang, 'رمز الدولة', 'Country code')}</option>
                    {COUNTRY_DIAL_OPTIONS.map((c) => (
                      <option key={c.code} value={c.dialCode}>
                        {isEn ? c.labelEn : c.labelAr}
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
                    className={`col-span-7 px-3.5 py-2.5 rounded-lg bg-[#14141A] border border-white/[0.1] text-sm text-white ${
                      isEn ? 'text-left' : 'text-right'
                    } font-mono focus:border-[#630404]`}
                    required
                  />
                </div>
              </div>

              <div>
                <label htmlFor="prof-em-phone" className="block text-xs font-semibold text-zinc-300 mb-1.5">
                  {pickText(lang, 'رقم هاتف الطوارئ الاحتياطي (اختياري)', 'Backup Emergency Phone (optional)')}
                </label>
                <div className="grid grid-cols-12 gap-2">
                  <select
                    aria-label={pickText(lang, 'رمز دولة هاتف الطوارئ', 'Emergency phone country code')}
                    value={emergencyPhoneCountryCode}
                    onChange={(e) => setEmergencyPhoneCountryCode(e.target.value)}
                    className="col-span-5 px-2.5 py-2.5 rounded-lg bg-[#14141A] border border-white/[0.1] text-xs text-white focus:border-[#630404]"
                  >
                    {COUNTRY_DIAL_OPTIONS.map((c) => (
                      <option key={c.code} value={c.dialCode}>
                        {isEn ? c.labelEn : c.labelAr}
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
                    className={`col-span-7 px-3.5 py-2.5 rounded-lg bg-[#14141A] border border-white/[0.1] text-sm text-white ${
                      isEn ? 'text-left' : 'text-right'
                    } font-mono focus:border-[#630404]`}
                  />
                </div>
              </div>

              <div className="md:col-span-2">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                  <label htmlFor="prof-photo" className="block text-xs font-semibold text-zinc-300">
                    {pickText(lang, 'الصورة الشخصية (اختياري)', 'Profile Photo (optional)')}
                  </label>
                  <button
                    type="button"
                    onClick={() => setPhotoModalOpen(true)}
                    className="inline-flex items-center gap-1 text-xs font-bold text-[#8A0B0B] hover:underline underline-offset-4 cursor-pointer"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    <span>{pickText(lang, 'رفع صورة أو اختيار إكسسوار', 'Upload photo or pick accessory')}</span>
                  </button>
                </div>

                {!useExternalPhotoInput && isAvatarDataUrl(photoURL) && !photoRemoved ? (
                  <div className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg bg-[#14141A] border border-emerald-500/30 text-xs">
                    <div className="flex items-center gap-2 text-emerald-300 min-w-0">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span className="font-semibold">
                        {pickText(
                          lang,
                          `صورة شخصية مضغوطة محفوظة (Base64 · ${Math.max(1, Math.round(photoURL.length / 1024))} KB)`,
                          `Saved compressed avatar (Base64 · ${Math.max(1, Math.round(photoURL.length / 1024))} KB)`
                        )}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setPhotoURL('');
                          setUseExternalPhotoInput(true);
                          setPhotoDirty(false);
                          setPhotoRemoved(false);
                        }}
                        className="px-2.5 py-1 rounded-md bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] text-zinc-200 cursor-pointer"
                      >
                        {pickText(lang, 'استبدال برابط', 'Use URL')}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setPhotoURL('');
                          setPhotoRemoved(true);
                          setPhotoDirty(true);
                          setUseExternalPhotoInput(true);
                        }}
                        className="px-2.5 py-1 rounded-md bg-red-500/10 hover:bg-red-500/20 border border-red-500/30 text-red-300 cursor-pointer"
                      >
                        {pickText(lang, 'حذف الصورة', 'Remove')}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <input
                      id="prof-photo"
                      type="text"
                      dir="ltr"
                      value={photoURL}
                      onChange={(e) => {
                        setPhotoURL(e.target.value);
                        setPhotoRemoved(false);
                        setPhotoDirty(true);
                      }}
                      maxLength={260000}
                      placeholder={pickText(
                        lang,
                        'https://example.com/avatar.jpg أو بيانات data:image/webp;base64,...',
                        'https://example.com/avatar.jpg or data:image/webp;base64,...'
                      )}
                      className={`w-full px-3.5 py-2.5 rounded-lg bg-[#14141A] border border-white/[0.1] text-sm text-white ${
                        isEn ? 'text-left' : 'text-right'
                      } font-mono focus:border-[#630404]`}
                    />
                    {photoRemoved && (
                      <p className="text-[11px] text-amber-300">
                        {pickText(
                          lang,
                          'سيتم حذف الصورة الشخصية عند حفظ التعديلات.',
                          'Your profile photo will be removed when you save.'
                        )}
                      </p>
                    )}
                    {isAvatarDataUrl(currentUser.photoURL || '') &&
                      (photoRemoved || photoURL !== currentUser.photoURL) && (
                        <button
                          type="button"
                          onClick={() => {
                            setPhotoURL(currentUser.photoURL || '');
                            setPhotoDirty(false);
                            setPhotoRemoved(false);
                            setUseExternalPhotoInput(false);
                          }}
                          className="text-[11px] text-zinc-400 hover:text-white underline underline-offset-4 cursor-pointer"
                        >
                          {pickText(lang, 'التراجع والإبقاء على الصورة الحالية', 'Revert to current saved photo')}
                        </button>
                      )}
                  </div>
                )}
              </div>
            </div>

            {editError && (
              <div
                role="alert"
                className="text-xs text-red-300 bg-red-500/10 border border-red-500/30 rounded-lg px-3.5 py-2.5 break-words whitespace-pre-wrap leading-relaxed"
              >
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
                <span>
                  {saving
                    ? pickText(lang, 'جارٍ الحفظ...', 'Saving...')
                    : pickText(lang, 'حفظ التعديلات', 'Save Changes')}
                </span>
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
            <span>{pickText(lang, 'سجل النقاط الشخصي', 'Personal Points History')}</span>
          </h3>
          <div className="divide-y divide-white/[0.06]">
            {myHistory.length === 0 ? (
              <div className="py-10 text-center text-sm text-[#A1A1AA]">
                {pickText(
                  lang,
                  'لم يتم تسجيل نقاط على حسابك حتى الآن.',
                  'No points have been recorded on your account yet.'
                )}
              </div>
            ) : (
              myHistory.map((item) => (
                <div key={item.id} className="py-3.5 flex items-start justify-between gap-4">
                  <div>
                    <div className="text-sm font-bold text-white">{item.reason}</div>
                    <div className="text-xs text-[#A1A1AA] mt-0.5">
                      {pointsCategoryLabel(item.category, lang)} · {item.actorName} ·{' '}
                      <span className="tabular-nums">
                        {formatPortalDate(item.createdAt, lang)}
                      </span>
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
              <span>{pickText(lang, 'مهامي الحالية', 'My Current Tasks')}</span>
            </h3>
            <div className="divide-y divide-white/[0.06]">
              {myTasks.length === 0 ? (
                <div className="py-6 text-center text-sm text-[#A1A1AA]">
                  {pickText(
                    lang,
                    'لا توجد مهام مسندة إليك حالياً.',
                    'No tasks are currently assigned to you.'
                  )}
                </div>
              ) : (
                myTasks.map((t) => (
                  <div key={t.id} className="py-3">
                    <div className="text-sm font-semibold text-white">{t.title}</div>
                    <div className="text-xs text-[#A1A1AA] mt-1">
                      {taskStatusLabel(t.status, lang)} ·{' '}
                      {isEn ? 'Due:' : 'موعد التسليم:'}{' '}
                      <span className="font-mono tabular-nums">{t.dueDate}</span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>

          <section className="sagb-panel rounded-xl p-6">
            <h3 className="text-base font-bold text-white mb-4 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#8A0B0B]" />
              <span>{pickText(lang, 'الإنجازات والأوسمة', 'Achievements & Badges')}</span>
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
        </>
      )}

      <ProfilePhotoModal open={photoModalOpen} onClose={() => setPhotoModalOpen(false)} />
      <MemberReportModal open={reportModalOpen} onClose={() => setReportModalOpen(false)} />
    </div>
  );
};
