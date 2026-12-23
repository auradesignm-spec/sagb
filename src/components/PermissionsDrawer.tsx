import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Loader2, Lock, RotateCcw, Save, ShieldCheck, X } from 'lucide-react';
import { doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { usePortal } from '../context/PortalContext';
import { db } from '../lib/firebase';
import { mapGovernanceErrorMessage } from '../lib/governance';
import { pickText, roleLabel, useLang } from '../lib/i18n';
import { canManagePermissions, sanitizePermissionsOverride } from '../lib/permissions';
import { generateSafeId } from '../lib/rbac';
import { notifyTelegramEvent } from '../lib/transactionalEmail';
import type {
  MemberProfile,
  ModuleAccess,
  PermissionModule,
  UserPermissions,
  UserRole,
} from '../types/sagb';
import { AvatarWithFlame } from './AvatarWithFlame';
import { MaroonBadgeStrip } from './MemberIdentityRow';

interface PermissionsDrawerProps {
  member: MemberProfile | null;
  onClose: () => void;
  onSaved?: (uid: string, permissions: UserPermissions, role?: UserRole) => void;
}

const MODULE_ROWS: Array<{
  key: PermissionModule;
  ar: string;
  en: string;
  descAr: string;
}> = [
  { key: 'ideas', ar: 'قسم الأفكار', en: 'Ideas Dept', descAr: 'عرض أو اقتراح وإدارة الأفكار' },
  { key: 'planning', ar: 'قسم التخطيط', en: 'Planning Dept', descAr: 'عرض أو إنشاء وتعديل المهام' },
  { key: 'reports', ar: 'التقارير الإدارية', en: 'Admin Reports', descAr: 'الاطلاع أو إعداد التقارير الدورية' },
  { key: 'adminAlerts', ar: 'التنبيهات والمخالفات', en: 'Admin Incidents', descAr: 'مشاهدة أو تسجيل التنبيهات السلوكية' },
  { key: 'events', ar: 'الفعاليات والمواعيد', en: 'Events', descAr: 'الاطلاع أو إدارة فعاليات الوكالة' },
];

const ACCESS_OPTIONS: Array<{ value: ModuleAccess; ar: string; en: string }> = [
  { value: 'none', ar: 'بدون وصول', en: 'None' },
  { value: 'view', ar: 'مشاهدة فقط', en: 'View Only' },
  { value: 'edit', ar: 'مشاهدة وتعديل', en: 'View & Edit' },
];

export const PermissionsDrawer: React.FC<PermissionsDrawerProps> = ({
  member,
  onClose,
  onSaved,
}) => {
  const { currentUser, sessionMode, showToast } = usePortal();
  const lang = useLang();
  const isEn = lang === 'en';
  const isManager = canManagePermissions(currentUser);

  const [perms, setPerms] = useState<UserPermissions>({});
  const [role, setRole] = useState<UserRole>('member');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!member) return;
    setPerms(sanitizePermissionsOverride(member.permissions));
    setRole(member.role);
    setError('');
  }, [member]);

  if (!isManager) return null;

  const setModuleAccess = (mod: PermissionModule, value: ModuleAccess) => {
    setPerms((prev) => ({ ...prev, [mod]: value }));
  };

  const resetOverrides = () => {
    setPerms({});
  };

  const handleSave = async () => {
    if (!member || !currentUser || saving) return;
    setSaving(true);
    setError('');

    const cleanPerms = sanitizePermissionsOverride(perms);
    const roleChanged = role !== member.role;

    try {
      if (sessionMode === 'firebase') {
        await updateDoc(doc(db, 'members', member.uid), {
          permissions: cleanPerms,
          ...(roleChanged ? { role } : {}),
          updatedAt: serverTimestamp(),
        });

        const logId = generateSafeId('log');
        await setDoc(doc(db, 'audit_logs', logId), {
          id: logId,
          actorId: currentUser.uid,
          actorName: (currentUser.displayName || 'أدمن').slice(0, 80),
          targetId: member.uid,
          targetName: (member.displayName || 'عضو').slice(0, 80),
          action: 'PERMISSIONS_UPDATED',
          summary: `تحديث الصلاحيات الدقيقة لـ ${member.displayName}${
            roleChanged ? ` وتغيير الدور إلى ${roleLabel(role, 'ar')}` : ''
          }`.slice(0, 400),
          createdAt: serverTimestamp(),
        });

        // High-signal notification to target user (best effort)
        if (member.uid !== currentUser.uid) {
          try {
            const notifId = generateSafeId('notif');
            await setDoc(doc(db, 'notifications', notifId), {
              id: notifId,
              recipientId: member.uid,
              type: 'ON_PERMISSIONS_UPDATED',
              title: 'تم تحديث صلاحياتك في البوابة',
              message: roleChanged
                ? `تم تحديث صلاحياتك الدقيقة وتعيين دورك: ${roleLabel(role, 'ar')}.`
                : 'تم تحديث صلاحيات الوصول الدقيقة لحسابك من قبل الإدارة.',
              read: false,
              link: 'profile',
              createdAt: serverTimestamp(),
            });
          } catch {
            // Non-blocking notification
          }
        }
      }

      onSaved?.(member.uid, cleanPerms, role);
      showToast(
        pickText(lang, 'تم حفظ الصلاحيات الدقيقة بنجاح.', 'Granular permissions saved successfully.'),
        'success'
      );
      {
        const permSummary = MODULE_ROWS.map((row) => {
          const val = cleanPerms[row.key];
          if (!val) return '';
          const levelAr = val === 'edit' ? 'تحرير' : val === 'view' ? 'عرض' : 'مقيد';
          return `• ${row.ar}: ${levelAr}`;
        })
          .filter(Boolean)
          .slice(0, 8)
          .join('\n');
        void notifyTelegramEvent({
          eventType: 'permissions_updated',
          entityId: `${member.uid}_${Date.now()}`,
          title: `تحديث صلاحيات: ${member.displayName}`,
          messageText: [
            `👤 العضو: ${member.displayName}`,
            roleChanged ? `🎖️ الدور الجديد: ${roleLabel(role, 'ar')}` : `🎖️ الدور: ${roleLabel(role, 'ar')}`,
            permSummary ? `الصلاحيات:\n${permSummary}` : '',
          ]
            .filter(Boolean)
            .join('\n'),
        });
      }
      onClose();
    } catch (err) {
      setError(mapGovernanceErrorMessage(err, lang));
    } finally {
      setSaving(false);
    }
  };

  return (
    <AnimatePresence>
      {member && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-xs"
          onClick={() => !saving && onClose()}
        >
          <motion.aside
            dir={isEn ? 'ltr' : 'rtl'}
            initial={{ x: isEn ? 420 : -420, opacity: 0.7 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: isEn ? 420 : -420, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 360, damping: 32 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg h-full bg-[#111115] border-r border-white/[0.10] shadow-2xl flex flex-col"
          >
            {/* Header */}
            <div className="px-5 py-4 border-b border-white/[0.08] flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-lg bg-[#5A0A0E] text-white flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-base font-extrabold text-white truncate">
                    {pickText(lang, 'تعديل الصلاحيات الدقيقة', 'Granular Permissions')}
                  </h2>
                  <p className="text-xs text-zinc-400 truncate">
                    {pickText(
                      lang,
                      'تتجاوز هذه الصلاحيات الدور الافتراضي للقسم (عدا الإدارة العليا والأدمن).',
                      'Overrides default department role (except Executive & Admin).'
                    )}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                disabled={saving}
                aria-label={pickText(lang, 'إغلاق', 'Close')}
                className="p-2 rounded-lg text-zinc-400 hover:text-white hover:bg-white/[0.06]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {/* Target Member Summary */}
              <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/[0.08] flex items-center gap-3">
                <AvatarWithFlame
                  member={member}
                  name={member.displayName}
                  src={member.photoURL}
                  size="md"
                  showFlameChip={false}
                />
                <div className="min-w-0 flex-1">
                  <div className="font-bold text-white truncate">{member.displayName}</div>
                  <div className="text-xs text-zinc-400 truncate">{member.title}</div>
                  <MaroonBadgeStrip member={member} maxBadges={2} compact className="mt-1" />
                </div>
                <span className="px-2.5 py-1 rounded-md text-xs font-bold bg-[#5A0A0E]/20 border border-[#6E0C12]/40 text-red-200">
                  {roleLabel(role, lang)}
                </span>
              </div>

              {/* Role selector */}
              <div className="space-y-2">
                <label className="text-xs font-bold text-zinc-300">
                  {pickText(lang, 'الدور الرئيسي في البوابة', 'Primary Portal Role')}
                </label>
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value as UserRole)}
                  className="w-full h-11 px-3 rounded-lg bg-[#0A0A0D] border border-white/[0.12] text-sm text-white focus:outline-none focus:border-[#6E0C12]"
                >
                  <option value="member">{pickText(lang, 'عضو', 'Member')}</option>
                  <option value="deputy_head">{pickText(lang, 'نائب مدير القسم', 'Deputy Head')}</option>
                  <option value="department_head">{pickText(lang, 'مدير قسم', 'Department Head')}</option>
                  <option value="admin">{pickText(lang, 'أدمن عام', 'Global Admin')}</option>
                </select>
              </div>

              {role === 'admin' ? (
                <div className="p-3.5 rounded-lg bg-[#5A0A0E]/15 border border-[#6E0C12]/40 flex items-start gap-2.5 text-xs text-zinc-200">
                  <Lock className="w-4 h-4 text-red-300 shrink-0 mt-0.5" />
                  <span>
                    {pickText(
                      lang,
                      'حسابات الأدمن العام الثلاثة تمتلك صلاحية وصول وتعديل كاملة تلقائياً على جميع الأقسام، ويمكن أيضاً تعيينها كمدير قسم داخل أي قسم مع الاحتفاظ بدور الأدمن.',
                      'Global Admin accounts hold full access across all modules and can also be assigned as department heads while retaining Admin privileges.'
                    )}
                  </span>
                </div>
              ) : null}

              {/* Module Access Matrix */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold text-zinc-300">
                    {pickText(lang, 'صلاحيات الوصول للأقسام', 'Module Access Matrix')}
                  </h3>
                  <button
                    type="button"
                    onClick={resetOverrides}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-zinc-400 hover:text-white"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    {pickText(lang, 'مسح الاستثناءات', 'Reset overrides')}
                  </button>
                </div>

                {MODULE_ROWS.map((row) => {
                  const selected = perms[row.key];
                  return (
                    <div
                      key={row.key}
                      className="p-3.5 rounded-xl bg-[#0A0A0D] border border-white/[0.08] space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <div className="text-sm font-bold text-white">
                            {isEn ? row.en : row.ar}
                          </div>
                          <div className="text-[11px] text-zinc-400">{row.descAr}</div>
                        </div>
                        {selected === undefined && (
                          <span className="text-[10px] font-semibold text-zinc-400 border border-white/[0.10] px-2 py-0.5 rounded">
                            {pickText(lang, 'حسب الدور', 'Role default')}
                          </span>
                        )}
                      </div>
                      <div className="grid grid-cols-3 gap-1.5">
                        {ACCESS_OPTIONS.map((opt) => {
                          const active = selected === opt.value;
                          return (
                            <button
                              key={opt.value}
                              type="button"
                              onClick={() => setModuleAccess(row.key, opt.value)}
                              className={`h-9 rounded-lg text-xs font-bold border transition-colors ${
                                active
                                  ? opt.value === 'edit'
                                    ? 'bg-[#5A0A0E] border-[#6E0C12] text-white'
                                    : opt.value === 'view'
                                      ? 'bg-sky-500/20 border-sky-500/50 text-sky-200'
                                      : 'bg-zinc-700/40 border-zinc-500/60 text-white'
                                  : 'bg-transparent border-white/[0.08] text-zinc-400 hover:border-white/25 hover:text-white'
                              }`}
                            >
                              {isEn ? opt.en : opt.ar}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Action Flags */}
              <div className="space-y-2.5">
                <h3 className="text-xs font-bold text-zinc-300">
                  {pickText(lang, 'صلاحيات إجراءات إضافية', 'Action Flags')}
                </h3>
                {(
                  [
                    { key: 'dm', ar: 'السماح بالرسائل الخاصة (1-on-1 DM)', en: 'Allow Private DMs' },
                    { key: 'canExportPdf', ar: 'السماح بتصدير تقارير PDF', en: 'Allow PDF Export' },
                    { key: 'canApproveLeaves', ar: 'السماح باعتماد/رفض الإجازات', en: 'Approve/Reject Leaves' },
                  ] as const
                ).map((flag) => {
                  const checked = perms[flag.key] === true;
                  return (
                    <label
                      key={flag.key}
                      className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[#0A0A0D] border border-white/[0.08] cursor-pointer"
                    >
                      <span className="text-sm font-semibold text-white">
                        {isEn ? flag.en : flag.ar}
                      </span>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) =>
                          setPerms((prev) => ({ ...prev, [flag.key]: e.target.checked }))
                        }
                        className="w-4 h-4 accent-[#6E0C12]"
                      />
                    </label>
                  );
                })}
              </div>

              {error && (
                <div className="p-3 rounded-lg bg-red-500/15 border border-red-500/40 text-xs font-semibold text-red-200">
                  {error}
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="px-5 py-4 border-t border-white/[0.08] flex items-center justify-end gap-2.5 shrink-0">
              <button
                type="button"
                onClick={onClose}
                disabled={saving}
                className="h-10 px-4 rounded-lg border border-white/[0.12] text-sm font-semibold text-zinc-300 hover:text-white"
              >
                {pickText(lang, 'إلغاء', 'Cancel')}
              </button>
              <button
                type="button"
                onClick={handleSave}
                disabled={saving}
                className="h-10 px-5 rounded-lg bg-[#5A0A0E] hover:bg-[#6E0C12] text-white text-sm font-bold inline-flex items-center gap-2 disabled:opacity-60"
              >
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                {pickText(lang, 'حفظ الصلاحيات', 'Save Permissions')}
              </button>
            </div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
};
