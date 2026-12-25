import React, { useEffect, useRef, useState } from 'react';
import {
  Briefcase,
  Loader2,
  Mail,
  Phone,
  Save,
  ShieldAlert,
  ShieldCheck,
  UserCog,
  X,
} from 'lucide-react';
import { pickText, roleLabel, useLang } from '../lib/i18n';
import {
  adminEditMemberSchema,
  COUNTRY_DIAL_OPTIONS,
  isAvatarDataUrl,
  splitStoredPhone,
} from '../lib/onboarding';
import { usePortal, type AdminUpdateMemberInput } from '../context/PortalContext';
import type { ApprovalStatus, JoinRequest, MemberProfile, UserRole } from '../types/sagb';
import { canModerateMember } from '../lib/memberModeration';
import { AvatarWithFlame } from './AvatarWithFlame';

interface AdminEditMemberModalProps {
  member: MemberProfile | null;
  joinReq?: JoinRequest;
  isSelf: boolean;
  onClose: () => void;
  onOpenModeration?: (member: MemberProfile) => void;
}

export const AdminEditMemberModal: React.FC<AdminEditMemberModalProps> = ({
  member,
  joinReq,
  isSelf,
  onClose,
  onOpenModeration,
}) => {
  const { currentUser, loadMemberPrivateInfo, adminUpdateMemberProfile } = usePortal();
  const lang = useLang();
  const isEn = lang === 'en';

  const [displayName, setDisplayName] = useState('');
  const [title, setTitle] = useState('');
  const [email, setEmail] = useState('');
  const [phoneCountryCode, setPhoneCountryCode] = useState('+966');
  const [phoneLocal, setPhoneLocal] = useState('');
  const [emergencyPhoneCountryCode, setEmergencyPhoneCountryCode] = useState('+966');
  const [emergencyPhoneLocal, setEmergencyPhoneLocal] = useState('');
  const [photoURL, setPhotoURL] = useState('');
  const [photoDirty, setPhotoDirty] = useState(false);
  const [photoRemoved, setPhotoRemoved] = useState(false);
  const [useExternalPhotoInput, setUseExternalPhotoInput] = useState(true);
  const [role, setRole] = useState<UserRole>('member');
  const [approvalStatus, setApprovalStatus] = useState<ApprovalStatus>('approved');

  const [loadingPrivate, setLoadingPrivate] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const savingRef = useRef(false);
  const titleInputRef = useRef<HTMLInputElement | null>(null);

  const memberUid = member?.uid || '';

  useEffect(() => {
    if (!member) return;

    const baseEmail =
      member.email || joinReq?.email || (isSelf ? currentUser?.email || '' : '');
    const basePhone = splitStoredPhone(
      member.phone || joinReq?.phone || (isSelf ? currentUser?.phone || '' : ''),
      member.phoneCountryCode ||
        joinReq?.phoneCountryCode ||
        (isSelf ? currentUser?.phoneCountryCode || '+966' : '+966')
    );
    const baseEmergency = splitStoredPhone(
      member.emergencyPhone ||
        joinReq?.emergencyPhone ||
        (isSelf ? currentUser?.emergencyPhone || '' : ''),
      member.emergencyPhoneCountryCode ||
        joinReq?.emergencyPhoneCountryCode ||
        (isSelf ? currentUser?.emergencyPhoneCountryCode || '+966' : '+966')
    );

    setDisplayName(member.displayName);
    setTitle(member.title);
    setEmail(baseEmail);
    setPhoneCountryCode(basePhone.dialCode || '+966');
    setPhoneLocal(basePhone.localNumber);
    setEmergencyPhoneCountryCode(baseEmergency.dialCode || '+966');
    setEmergencyPhoneLocal(baseEmergency.localNumber);
    const existingPhoto = member.photoURL || '';
    setPhotoURL(existingPhoto);
    setPhotoDirty(false);
    setPhotoRemoved(false);
    setUseExternalPhotoInput(!isAvatarDataUrl(existingPhoto));
    setRole(member.role);
    setApprovalStatus(member.approvalStatus);
    setErrorMsg('');
    setFieldErrors({});

    let cancelled = false;
    setLoadingPrivate(true);
    void loadMemberPrivateInfo(member.uid)
      .then((priv) => {
        if (cancelled || !priv) return;
        if (priv.email) setEmail(priv.email);
        if (priv.phone) {
          const parsedPhone = splitStoredPhone(priv.phone, priv.phoneCountryCode || '+966');
          setPhoneCountryCode(parsedPhone.dialCode || '+966');
          setPhoneLocal(parsedPhone.localNumber);
        }
        if (priv.emergencyPhone) {
          const parsedEm = splitStoredPhone(
            priv.emergencyPhone,
            priv.emergencyPhoneCountryCode || '+966'
          );
          setEmergencyPhoneCountryCode(parsedEm.dialCode || '+966');
          setEmergencyPhoneLocal(parsedEm.localNumber);
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingPrivate(false);
      });

    const timer = window.setTimeout(() => {
      titleInputRef.current?.focus();
    }, 60);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [memberUid]);

  useEffect(() => {
    if (!member) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !savingRef.current) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [member, onClose]);

  if (!member) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingRef.current) return;
    setErrorMsg('');
    setFieldErrors({});

    const existingPhotoTrimmed = (member.photoURL || '').trim();
    const cleanedPhotoInput = photoURL.trim();
    const photoActuallyChanged =
      photoRemoved || (photoDirty && cleanedPhotoInput !== existingPhotoTrimmed);

    const payload: AdminUpdateMemberInput = {
      uid: member.uid,
      displayName: displayName.trim(),
      title: title.trim(),
      email: email.trim(),
      phoneCountryCode: phoneLocal.trim() ? phoneCountryCode : '',
      phoneLocal: phoneLocal.trim(),
      emergencyPhoneCountryCode: emergencyPhoneLocal.trim() ? emergencyPhoneCountryCode : '',
      emergencyPhoneLocal: emergencyPhoneLocal.trim(),
      ...(photoRemoved
        ? { photoURL: '', explicitRemovePhoto: true }
        : photoActuallyChanged
        ? { photoURL: cleanedPhotoInput }
        : {}),
      role: isSelf ? 'admin' : role,
      approvalStatus: isSelf ? 'approved' : approvalStatus,
    };

    const parsed = adminEditMemberSchema.safeParse(payload);
    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] || 'form');
        if (!next[key]) next[key] = issue.message;
      }
      setFieldErrors(next);
      setErrorMsg(parsed.error.issues[0]?.message || 'تحقق من الحقول المدخلة.');
      return;
    }

    savingRef.current = true;
    setSaving(true);
    try {
      const res = await adminUpdateMemberProfile(payload);
      if (!res.ok) {
        setErrorMsg(res.error || 'تعذّر حفظ التعديلات.');
        return;
      }
      onClose();
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  return (
    <div
      dir={isEn ? 'ltr' : 'rtl'}
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-edit-member-title"
      onClick={() => {
        if (!savingRef.current) onClose();
      }}
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl rounded-2xl bg-[#14141A] border border-white/[0.1] shadow-2xl overflow-hidden my-auto"
      >
        <div className="h-1 bg-[#630404]" />

        {/* Header */}
        <div className="px-6 py-4 border-b border-white/[0.08] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <AvatarWithFlame
              member={member}
              name={displayName || member.displayName}
              src={photoURL || member.photoURL}
              size="md"
              showFlameChip={false}
            />
            <div className="min-w-0">
              <h2
                id="admin-edit-member-title"
                className="text-lg font-extrabold text-white flex items-center gap-2 leading-tight"
              >
                <UserCog className="w-4.5 h-4.5 text-[#8A0B0B] shrink-0" />
                <span className="truncate">
                  {isSelf
                    ? pickText(lang, 'تعديل ملفي الشخصي ومسمّاي الوظيفي', 'Edit My Profile & Title')
                    : pickText(lang, `تعديل ملف: ${member.displayName}`, `Edit Member: ${member.displayName}`)}
                </span>
              </h2>
              <p className="text-xs text-[#A1A1AA] mt-0.5 flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span>
                  {pickText(
                    lang,
                    'صلاحية سوبر أدمن — يُسجّل كل تعديل في سجل التدقيق',
                    'Admin only — every change is recorded in the audit log'
                  )}
                </span>
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={saving}
            aria-label={pickText(lang, 'إغلاق نافذة التعديل', 'Close edit dialog')}
            onClick={onClose}
            className="p-2 rounded-lg text-zinc-400 hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer disabled:opacity-40"
          >
            <X className="w-4.5 h-4.5" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} noValidate className="p-6 space-y-5">
          {loadingPrivate && (
            <div className="flex items-center gap-2 text-xs text-zinc-400 bg-[#0F0F13] border border-white/[0.08] rounded-lg px-3.5 py-2">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#630404]" />
              <span>
                {pickText(
                  lang,
                  'جارٍ جلب بيانات التواصل الحالية من الملف الخاص...',
                  'Loading current contact details...'
                )}
              </span>
            </div>
          )}

          {/* Core Identity & Job Title */}
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="admin-edit-name"
                className="block text-xs font-bold text-zinc-200 mb-1.5"
              >
                {pickText(lang, 'الاسم الكامل', 'Full Name')} <span className="text-[#8A0B0B]">*</span>
              </label>
              <input
                id="admin-edit-name"
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                maxLength={80}
                placeholder={pickText(lang, 'مثال: قصي نادر النبراوي', 'e.g., Qusay Nader Al-Nabrawi')}
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#070709] border border-white/[0.12] text-sm text-white placeholder:text-zinc-500 focus:border-[#630404]"
              />
              {fieldErrors.displayName && (
                <p className="text-xs text-red-400 mt-1">{fieldErrors.displayName}</p>
              )}
            </div>

            <div>
              <label
                htmlFor="admin-edit-job-title"
                className="flex items-center gap-1.5 text-xs font-bold text-white mb-1.5"
              >
                <Briefcase className="w-3.5 h-3.5 text-[#B52A2A]" />
                <span>{pickText(lang, 'المسمى الوظيفي', 'Job Title')}</span>
                <span className="text-[#8A0B0B]">*</span>
              </label>
              <input
                ref={titleInputRef}
                id="admin-edit-job-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={80}
                placeholder={pickText(
                  lang,
                  'مثال: المدير العام / مدير قسم الأفكار',
                  'e.g., Managing Director / Ideas Head'
                )}
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#070709] border border-[#630404]/45 text-sm text-white placeholder:text-zinc-500 focus:border-[#630404]"
              />
              {fieldErrors.title && (
                <p className="text-xs text-red-400 mt-1">{fieldErrors.title}</p>
              )}
            </div>
          </div>

          {/* Email & Photo URL */}
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="admin-edit-email"
                className="flex items-center gap-1.5 text-xs font-bold text-zinc-200 mb-1.5"
              >
                <Mail className="w-3.5 h-3.5 text-zinc-400" />
                <span>{pickText(lang, 'البريد الإلكتروني (في الملف الداخلي)', 'Email Address (internal record)')}</span>
              </label>
              <input
                id="admin-edit-email"
                type="email"
                dir="ltr"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                maxLength={160}
                placeholder="name@sagb.agency"
                className={`w-full px-3.5 py-2.5 rounded-lg bg-[#070709] border border-white/[0.12] text-sm text-white ${
                  isEn ? 'text-left' : 'text-right'
                } font-mono placeholder:text-zinc-500 focus:border-[#630404]`}
              />
              {fieldErrors.email && (
                <p className="text-xs text-red-400 mt-1">{fieldErrors.email}</p>
              )}
            </div>

            <div>
              <label
                htmlFor="admin-edit-photo"
                className="block text-xs font-bold text-zinc-200 mb-1.5"
              >
                {pickText(lang, 'الصورة الشخصية (رابط أو Base64)', 'Avatar (URL or Base64)')}
              </label>
              {!useExternalPhotoInput && isAvatarDataUrl(photoURL) && !photoRemoved ? (
                <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#070709] border border-emerald-500/30 text-[11px]">
                  <span className="text-emerald-300 font-semibold truncate">
                    {pickText(
                      lang,
                      `صورة مضغوطة محفوظة (${Math.max(1, Math.round(photoURL.length / 1024))} KB)`,
                      `Saved Base64 (${Math.max(1, Math.round(photoURL.length / 1024))} KB)`
                    )}
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setPhotoURL('');
                        setUseExternalPhotoInput(true);
                        setPhotoDirty(false);
                        setPhotoRemoved(false);
                      }}
                      className="px-2 py-1 rounded bg-white/[0.06] hover:bg-white/[0.12] text-zinc-200 cursor-pointer"
                    >
                      {pickText(lang, 'رابط', 'URL')}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPhotoURL('');
                        setPhotoRemoved(true);
                        setPhotoDirty(true);
                        setUseExternalPhotoInput(true);
                      }}
                      className="px-2 py-1 rounded bg-red-500/15 hover:bg-red-500/25 text-red-300 cursor-pointer"
                    >
                      {pickText(lang, 'حذف', 'Remove')}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-1">
                  <input
                    id="admin-edit-photo"
                    type="text"
                    dir="ltr"
                    value={photoURL}
                    onChange={(e) => {
                      setPhotoURL(e.target.value);
                      setPhotoRemoved(false);
                      setPhotoDirty(true);
                    }}
                    maxLength={260000}
                    placeholder="https://example.com/avatar.jpg"
                    className={`w-full px-3.5 py-2.5 rounded-lg bg-[#070709] border border-white/[0.12] text-sm text-white ${
                      isEn ? 'text-left' : 'text-right'
                    } font-mono placeholder:text-zinc-500 focus:border-[#630404]`}
                  />
                  {photoRemoved && (
                    <p className="text-[11px] text-amber-300">
                      {pickText(lang, 'سيتم حذف الصورة عند الحفظ.', 'Avatar will be removed on save.')}
                    </p>
                  )}
                  {isAvatarDataUrl(member.photoURL || '') &&
                    (photoRemoved || photoURL !== member.photoURL) && (
                      <button
                        type="button"
                        onClick={() => {
                          setPhotoURL(member.photoURL || '');
                          setPhotoDirty(false);
                          setPhotoRemoved(false);
                          setUseExternalPhotoInput(false);
                        }}
                        className="text-[11px] text-zinc-400 hover:text-white underline cursor-pointer"
                      >
                        {pickText(lang, 'التراجع والإبقاء على الصورة الحالية', 'Revert to saved photo')}
                      </button>
                    )}
                </div>
              )}
              {fieldErrors.photoURL && (
                <p className="text-xs text-red-400 mt-1">{fieldErrors.photoURL}</p>
              )}
            </div>
          </div>

          {/* Primary & Emergency Phone Numbers */}
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="admin-edit-phone"
                className="flex items-center gap-1.5 text-xs font-bold text-zinc-200 mb-1.5"
              >
                <Phone className="w-3.5 h-3.5 text-zinc-400" />
                <span>{pickText(lang, 'رقم الهاتف', 'Phone Number')}</span>
              </label>
              <div className="grid grid-cols-12 gap-2">
                <select
                  aria-label={pickText(lang, 'رمز دولة الهاتف الأساسي', 'Primary phone country code')}
                  value={phoneCountryCode}
                  onChange={(e) => setPhoneCountryCode(e.target.value)}
                  className="col-span-5 px-2 py-2.5 rounded-lg bg-[#070709] border border-white/[0.12] text-xs text-white focus:border-[#630404]"
                >
                  {COUNTRY_DIAL_OPTIONS.map((c) => (
                    <option key={c.code} value={c.dialCode}>
                      {isEn ? c.labelEn : c.labelAr}
                    </option>
                  ))}
                </select>
                <input
                  id="admin-edit-phone"
                  type="tel"
                  dir="ltr"
                  value={phoneLocal}
                  onChange={(e) => setPhoneLocal(e.target.value)}
                  placeholder="50 123 4567"
                  className={`col-span-7 px-3 py-2.5 rounded-lg bg-[#070709] border border-white/[0.12] text-sm text-white ${
                    isEn ? 'text-left' : 'text-right'
                  } font-mono placeholder:text-zinc-500 focus:border-[#630404]`}
                />
              </div>
              {(fieldErrors.phoneCountryCode || fieldErrors.phoneLocal) && (
                <p className="text-xs text-red-400 mt-1">
                  {fieldErrors.phoneLocal || fieldErrors.phoneCountryCode}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="admin-edit-em-phone"
                className="flex items-center gap-1.5 text-xs font-bold text-zinc-200 mb-1.5"
              >
                <Phone className="w-3.5 h-3.5 text-amber-400" />
                <span>{pickText(lang, 'رقم هاتف الطوارئ الاحتياطي (اختياري)', 'Emergency Phone (optional)')}</span>
              </label>
              <div className="grid grid-cols-12 gap-2">
                <select
                  aria-label={pickText(lang, 'رمز دولة هاتف الطوارئ', 'Emergency phone country code')}
                  value={emergencyPhoneCountryCode}
                  onChange={(e) => setEmergencyPhoneCountryCode(e.target.value)}
                  className="col-span-5 px-2 py-2.5 rounded-lg bg-[#070709] border border-white/[0.12] text-xs text-white focus:border-[#630404]"
                >
                  {COUNTRY_DIAL_OPTIONS.map((c) => (
                    <option key={c.code} value={c.dialCode}>
                      {isEn ? c.labelEn : c.labelAr}
                    </option>
                  ))}
                </select>
                <input
                  id="admin-edit-em-phone"
                  type="tel"
                  dir="ltr"
                  value={emergencyPhoneLocal}
                  onChange={(e) => setEmergencyPhoneLocal(e.target.value)}
                  placeholder="50 987 6543"
                  className={`col-span-7 px-3 py-2.5 rounded-lg bg-[#070709] border border-white/[0.12] text-sm text-white ${
                    isEn ? 'text-left' : 'text-right'
                  } font-mono placeholder:text-zinc-500 focus:border-[#630404]`}
                />
              </div>
              {(fieldErrors.emergencyPhoneCountryCode || fieldErrors.emergencyPhoneLocal) && (
                <p className="text-xs text-red-400 mt-1">
                  {fieldErrors.emergencyPhoneLocal || fieldErrors.emergencyPhoneCountryCode}
                </p>
              )}
            </div>
          </div>

          {/* Role & Approval Status */}
          <div className="grid sm:grid-cols-2 gap-4 pt-2 border-t border-white/[0.08]">
            <div>
              <label
                htmlFor="admin-edit-role"
                className="block text-xs font-bold text-zinc-200 mb-1.5"
              >
                {pickText(lang, 'الدور في البوابة', 'Portal Role')}
              </label>
              <select
                id="admin-edit-role"
                value={role}
                disabled={isSelf}
                onChange={(e) => setRole(e.target.value as UserRole)}
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#070709] border border-white/[0.12] text-sm text-white focus:border-[#630404] disabled:opacity-55 disabled:cursor-not-allowed"
              >
                <option value="member">{roleLabel('member', lang)}</option>
                <option value="deputy_head">{roleLabel('deputy_head', lang)}</option>
                <option value="department_head">{roleLabel('department_head', lang)}</option>
                <option value="head">{roleLabel('head', lang)}</option>
                <option value="admin">{pickText(lang, 'أدمن / سوبر أدمن', 'Admin / Super Admin')}</option>
              </select>
              {isSelf && (
                <p className="text-[11px] text-zinc-500 mt-1">
                  {pickText(
                    lang,
                    'تم قفل دور حسابك لحمايتك من إزالة صلاحية الأدمن عن نفسه بالخطأ.',
                    'Your own role is locked to prevent accidentally removing admin access.'
                  )}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="admin-edit-status"
                className="block text-xs font-bold text-zinc-200 mb-1.5"
              >
                {pickText(lang, 'حالة الاعتماد', 'Approval Status')}
              </label>
              <select
                id="admin-edit-status"
                value={approvalStatus}
                disabled={isSelf}
                onChange={(e) => setApprovalStatus(e.target.value as ApprovalStatus)}
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#070709] border border-white/[0.12] text-sm text-white focus:border-[#630404] disabled:opacity-55 disabled:cursor-not-allowed"
              >
                <option value="approved">{pickText(lang, 'معتمد', 'Approved')}</option>
                <option value="pending">{pickText(lang, 'بانتظار الاعتماد', 'Pending')}</option>
                <option value="rejected">{pickText(lang, 'مرفوض', 'Rejected')}</option>
                <option value="suspended">{pickText(lang, 'موقوف مؤقتاً', 'Suspended')}</option>
                <option value="banned">{pickText(lang, 'محظور نهائياً', 'Banned')}</option>
              </select>
            </div>
          </div>

          {!isSelf &&
            onOpenModeration &&
            canModerateMember(currentUser, member.uid, email || member.email || joinReq?.email).allowed && (
              <div className="pt-2 border-t border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-[var(--text-muted)]">
                  {pickText(
                    lang,
                    'للتوقيف المؤقت، الحظر النهائي، أو حذف الحساب من البوابة:',
                    'To suspend, permanently ban, or delete this account:'
                  )}
                </span>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => {
                    onClose();
                    onOpenModeration(member);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-500/40 bg-red-500/10 hover:bg-red-500/20 text-xs font-bold text-red-400 cursor-pointer transition-colors"
                >
                  <ShieldAlert className="w-3.5 h-3.5" />
                  <span>{pickText(lang, 'توقيف / حظر / حذف الحساب', 'Suspend / Ban / Delete')}</span>
                </button>
              </div>
            )}

          {errorMsg && (
            <div
              role="alert"
              className="text-xs font-semibold text-red-300 bg-red-500/10 border border-red-500/30 rounded-lg px-3.5 py-2.5"
            >
              {errorMsg}
            </div>
          )}

          {/* Footer Actions */}
          <div className="pt-3 border-t border-white/[0.08] flex items-center justify-end gap-3">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="px-4 py-2.5 rounded-lg text-sm font-semibold text-zinc-400 hover:text-white transition-colors cursor-pointer disabled:opacity-40"
            >
              {pickText(lang, 'إلغاء', 'Cancel')}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="sagb-btn-red sagb-btn-sheen sagb-cta-glow inline-flex items-center gap-2 px-6 py-2.5 rounded-lg disabled:opacity-60 disabled:cursor-not-allowed text-white text-sm font-extrabold cursor-pointer"
            >
              <Save className="w-4 h-4" />
              <span>
                {saving
                  ? pickText(lang, 'جارٍ الحفظ...', 'Saving...')
                  : pickText(lang, 'حفظ التعديلات', 'Save Changes')}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
