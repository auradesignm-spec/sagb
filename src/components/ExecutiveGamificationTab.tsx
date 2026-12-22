import React, { useEffect, useState } from 'react';
import {
  Award,
  Crown,
  Flame,
  Gift,
  Lightbulb,
  Loader2,
  MessageSquare,
  Plus,
  Radar,
  Save,
  Sparkles,
  Trash2,
  Trophy,
  UserCheck,
  Zap,
} from 'lucide-react';
import { IDEA_CATEGORIES } from '../config/ideaFormFields';
import { usePortal } from '../context/PortalContext';
import {
  BADGE_COLOR_OPTIONS,
  BADGE_ICON_OPTIONS,
  BADGE_RULE_OPTIONS,
  getBadgeColorClass,
  MAX_CUSTOM_BADGES,
} from '../lib/gamification';
import { pickText, useLang } from '../lib/i18n';
import { generateSafeId } from '../lib/rbac';
import type {
  BadgeColorToken,
  BadgeIconToken,
  BadgeRuleType,
  DepartmentSlug,
  EngagementBadge,
  IdeaCategoryId,
} from '../types/sagb';
import { AvatarWithFlame } from './AvatarWithFlame';
import { MaroonBadgeStrip } from './MemberIdentityRow';

export function renderBadgeIcon(icon: BadgeIconToken, className = 'w-3.5 h-3.5') {
  switch (icon) {
    case 'sparkles':
      return <Sparkles className={className} />;
    case 'flame':
      return <Flame className={className} />;
    case 'trophy':
      return <Trophy className={className} />;
    case 'lightbulb':
      return <Lightbulb className={className} />;
    case 'radar':
      return <Radar className={className} />;
    case 'message':
      return <MessageSquare className={className} />;
    case 'crown':
      return <Crown className={className} />;
    case 'zap':
      return <Zap className={className} />;
  }
}

export const ExecutiveGamificationTab: React.FC = () => {
  const {
    engagementConfig,
    saveEngagementConfig,
    assignMemberBadges,
    members,
    showToast,
  } = usePortal();
  const lang = useLang();
  const isEn = lang === 'en';

  const [challengeActive, setChallengeActive] = useState(engagementConfig.challenge.isActive);
  const [challengeTitle, setChallengeTitle] = useState(engagementConfig.challenge.title);
  const [challengeDesc, setChallengeDesc] = useState(engagementConfig.challenge.description);
  const [challengeCat, setChallengeCat] = useState<IdeaCategoryId | 'all'>(
    engagementConfig.challenge.targetCategory
  );
  const [challengeDept, setChallengeDept] = useState<DepartmentSlug | 'all'>(
    engagementConfig.challenge.targetDepartment
  );
  const [challengeDeadline, setChallengeDeadline] = useState(engagementConfig.challenge.deadline);
  const [challengeBonus, setChallengeBonus] = useState(
    String(engagementConfig.challenge.bonusPoints)
  );

  const [minRating, setMinRating] = useState(String(engagementConfig.hallOfFame.minRating));
  const [minVotes, setMinVotes] = useState(String(engagementConfig.hallOfFame.minVotes));
  const [seasonReward, setSeasonReward] = useState(engagementConfig.seasonRewardLabel);
  const [badges, setBadges] = useState<EngagementBadge[]>(engagementConfig.badges);

  // New badge form
  const [newLabel, setNewLabel] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newIcon, setNewIcon] = useState<BadgeIconToken>('sparkles');
  const [newColor, setNewColor] = useState<BadgeColorToken>('maroon');
  const [newRule, setNewRule] = useState<BadgeRuleType>('manual');
  const [newThreshold, setNewThreshold] = useState('5');

  const [saving, setSaving] = useState(false);
  const [assigningUid, setAssigningUid] = useState<string | null>(null);
  const [selectedBadgeForAssign, setSelectedBadgeForAssign] = useState<string>('');

  useEffect(() => {
    setChallengeActive(engagementConfig.challenge.isActive);
    setChallengeTitle(engagementConfig.challenge.title);
    setChallengeDesc(engagementConfig.challenge.description);
    setChallengeCat(engagementConfig.challenge.targetCategory);
    setChallengeDept(engagementConfig.challenge.targetDepartment);
    setChallengeDeadline(engagementConfig.challenge.deadline);
    setChallengeBonus(String(engagementConfig.challenge.bonusPoints));
    setMinRating(String(engagementConfig.hallOfFame.minRating));
    setMinVotes(String(engagementConfig.hallOfFame.minVotes));
    setSeasonReward(engagementConfig.seasonRewardLabel);
    setBadges(engagementConfig.badges);
    if (!selectedBadgeForAssign && engagementConfig.badges[0]) {
      setSelectedBadgeForAssign(engagementConfig.badges[0].id);
    }
  }, [engagementConfig, selectedBadgeForAssign]);

  const handleAddBadge = () => {
    const label = newLabel.trim();
    if (label.length < 2) {
      showToast(pickText(lang, 'أدخل اسم الوسام (حرفان على الأقل).', 'Enter a badge title (min 2 chars).'), 'error');
      return;
    }
    if (badges.length >= MAX_CUSTOM_BADGES) {
      showToast(
        pickText(lang, `الحد الأقصى هو ${MAX_CUSTOM_BADGES} وساماً.`, `Maximum ${MAX_CUSTOM_BADGES} badges allowed.`),
        'error'
      );
      return;
    }
    const created: EngagementBadge = {
      id: generateSafeId('badge'),
      label: label.slice(0, 40),
      description: newDesc.trim().slice(0, 140),
      icon: newIcon,
      color: newColor,
      ruleType: newRule,
      ruleThreshold: Math.max(0, Math.min(100000, Number.parseInt(newThreshold, 10) || 1)),
    };
    setBadges((prev) => [...prev, created]);
    setSelectedBadgeForAssign(created.id);
    setNewLabel('');
    setNewDesc('');
  };

  const handleRemoveBadge = (badgeId: string) => {
    setBadges((prev) => prev.filter((b) => b.id !== badgeId));
    if (selectedBadgeForAssign === badgeId) {
      setSelectedBadgeForAssign('');
    }
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      const res = await saveEngagementConfig({
        challenge: {
          isActive: challengeActive,
          title: challengeTitle.trim(),
          description: challengeDesc.trim(),
          targetCategory: challengeCat,
          targetDepartment: challengeDept,
          deadline: challengeDeadline.trim(),
          bonusPoints: Math.max(0, Math.min(1000, Number.parseInt(challengeBonus, 10) || 0)),
        },
        hallOfFame: {
          minRating: Math.max(1, Math.min(10, Number.parseFloat(minRating) || 9.0)),
          minVotes: Math.max(1, Math.min(50, Number.parseInt(minVotes, 10) || 3)),
        },
        badges,
        seasonRewardLabel: seasonReward.trim(),
      });
      if (res.ok) {
        showToast(
          pickText(lang, 'تم حفظ إعدادات التحفيز والتحديات (عملية كتابة واحدة).', 'Gamification config saved (1 write).'),
          'success'
        );
      } else {
        showToast(res.error || pickText(lang, 'تعذّر الحفظ.', 'Save failed.'), 'error');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleToggleMemberBadge = async (memberUid: string, currentIds: string[], badgeId: string) => {
    if (!badgeId || assigningUid === memberUid) return;
    setAssigningUid(memberUid);
    try {
      const exists = currentIds.includes(badgeId);
      const next = exists ? currentIds.filter((id) => id !== badgeId) : [...currentIds, badgeId];
      const res = await assignMemberBadges(memberUid, next);
      if (res.ok) {
        showToast(
          exists
            ? pickText(lang, 'تمت إزالة الوسام عن العضو.', 'Badge removed from member.')
            : pickText(lang, 'تم منح الوسام للعضو بنجاح.', 'Badge assigned to member.'),
          'success'
        );
      } else {
        showToast(res.error || pickText(lang, 'تعذّر التحديث.', 'Update failed.'), 'error');
      }
    } finally {
      setAssigningUid(null);
    }
  };

  const activeAssignBadge = badges.find((b) => b.id === selectedBadgeForAssign) || badges[0] || null;

  return (
    <form onSubmit={handleSaveConfig} dir={isEn ? 'ltr' : 'rtl'} className="space-y-6">
      {/* Top Info + Save Bar */}
      <div className="p-4 rounded-2xl bg-[#111115] border border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5">
          <h2 className="text-sm font-extrabold text-white flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#8A0B0B]" />
            <span>{pickText(lang, 'إعدادات التحفيز المركزية (وثيقة واحدة)', 'Central Engagement Config (1 Doc)')}</span>
          </h2>
          <p className="text-xs text-zinc-400">
            {pickText(
              lang,
              'جميع التحديات، عتبة صالة الشرف، الأوسمة، ومكافأة الموسم تُحفظ في portal_config/engagement بقراءة واحدة فقط.',
              'All challenges, Hall of Fame thresholds, badges, and season rewards live in portal_config/engagement (1 read total).'
            )}
          </p>
        </div>
        <button
          type="submit"
          disabled={saving}
          className="h-10 px-5 rounded-xl bg-[#5A0A0E] hover:bg-[#6E0C12] text-white text-xs font-extrabold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60 transition-colors"
        >
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
          <span>{pickText(lang, 'حفظ التغييرات', 'Save Changes')}</span>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* 1. Active Challenge Editor */}
        <section className="lg:col-span-7 p-5 rounded-2xl bg-[#111115] border border-white/[0.08] space-y-4">
          <div className="flex items-center justify-between gap-3 border-b border-white/[0.08] pb-3">
            <div className="flex items-center gap-2">
              <Flame className="w-4 h-4 text-amber-300" />
              <h3 className="text-sm font-extrabold text-white">
                {pickText(lang, 'تحدي الأسبوع / الخميس السريع', 'Active Weekly / Quick Challenge')}
              </h3>
            </div>
            <label className="inline-flex items-center gap-2 cursor-pointer select-none">
              <span className="text-xs font-bold text-zinc-300">
                {challengeActive
                  ? pickText(lang, 'مفعّل الآن', 'Active')
                  : pickText(lang, 'مخفي', 'Hidden')}
              </span>
              <input
                type="checkbox"
                checked={challengeActive}
                onChange={(e) => setChallengeActive(e.target.checked)}
                className="w-4 h-4 accent-[#6E0C12] cursor-pointer"
              />
            </label>
          </div>

          <div className="grid sm:grid-cols-2 gap-3.5">
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-zinc-300 mb-1.5">
                {pickText(lang, 'عنوان التحدي', 'Challenge Title')}
              </label>
              <input
                type="text"
                maxLength={100}
                value={challengeTitle}
                onChange={(e) => setChallengeTitle(e.target.value)}
                placeholder={pickText(lang, 'مثال: تحدي الخميس السريع — حملة رمضان', 'e.g. Fast Thursday Challenge')}
                className="w-full h-10 px-3 rounded-xl bg-[#0A0A0D] border border-white/[0.12] text-sm text-white placeholder:text-zinc-500"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-zinc-300 mb-1.5">
                {pickText(lang, 'وصف مختصر', 'Short Description')}
              </label>
              <textarea
                rows={2}
                maxLength={280}
                value={challengeDesc}
                onChange={(e) => setChallengeDesc(e.target.value)}
                placeholder={pickText(lang, 'اشرح المطلوب باختصار واضح للفريق...', 'Brief goal and expectation...')}
                className="w-full p-3 rounded-xl bg-[#0A0A0D] border border-white/[0.12] text-sm text-white placeholder:text-zinc-500 resize-none"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-zinc-300 mb-1.5">
                {pickText(lang, 'القسم المستهدف', 'Target Department')}
              </label>
              <select
                value={challengeDept}
                onChange={(e) => setChallengeDept(e.target.value as DepartmentSlug | 'all')}
                className="w-full h-10 px-3 rounded-xl bg-[#0A0A0D] border border-white/[0.12] text-xs font-bold text-white"
              >
                <option value="ideas">{pickText(lang, 'قسم الأفكار', 'Ideas Department')}</option>
                <option value="planning">{pickText(lang, 'قسم التخطيط', 'Planning Department')}</option>
                <option value="management">{pickText(lang, 'قسم الإدارة', 'Management Department')}</option>
                <option value="all">{pickText(lang, 'كل الأقسام', 'All Departments')}</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-zinc-300 mb-1.5">
                {pickText(lang, 'التصنيف المستهدف', 'Target Category')}
              </label>
              <select
                value={challengeCat}
                onChange={(e) => setChallengeCat(e.target.value as IdeaCategoryId | 'all')}
                className="w-full h-10 px-3 rounded-xl bg-[#0A0A0D] border border-white/[0.12] text-xs font-bold text-white"
              >
                <option value="all">{pickText(lang, 'جميع التصنيفات', 'All Categories')}</option>
                {IDEA_CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-zinc-300 mb-1.5">
                {pickText(lang, 'الموعد النهائي (توقيت مسقط)', 'Deadline (Asia/Muscat)')}
              </label>
              <input
                type="datetime-local"
                value={challengeDeadline}
                onChange={(e) => setChallengeDeadline(e.target.value)}
                className="w-full h-10 px-3 rounded-xl bg-[#0A0A0D] border border-white/[0.12] text-xs text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-zinc-300 mb-1.5">
                {pickText(lang, 'النقاط الإضافية (Bonus)', 'Bonus Points')}
              </label>
              <input
                type="number"
                min={0}
                max={1000}
                value={challengeBonus}
                onChange={(e) => setChallengeBonus(e.target.value)}
                className="w-full h-10 px-3 rounded-xl bg-[#0A0A0D] border border-white/[0.12] text-sm font-mono text-white"
              />
            </div>
          </div>
        </section>

        {/* 2. Hall of Fame + Season Reward */}
        <section className="lg:col-span-5 space-y-5">
          <div className="p-5 rounded-2xl bg-[#111115] border border-white/[0.08] space-y-4">
            <div className="flex items-center gap-2 border-b border-white/[0.08] pb-3">
              <Trophy className="w-4 h-4 text-amber-300" />
              <h3 className="text-sm font-extrabold text-white">
                {pickText(lang, 'عتبة صالة الشرف', 'Hall of Fame Threshold')}
              </h3>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-zinc-300 mb-1.5">
                  {pickText(lang, 'أقل متوسط تقييم (/10)', 'Min Avg Rating (/10)')}
                </label>
                <input
                  type="number"
                  step="0.1"
                  min={1}
                  max={10}
                  value={minRating}
                  onChange={(e) => setMinRating(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl bg-[#0A0A0D] border border-white/[0.12] text-sm font-mono text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-zinc-300 mb-1.5">
                  {pickText(lang, 'أقل عدد مقيّمين', 'Min Voters Count')}
                </label>
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={minVotes}
                  onChange={(e) => setMinVotes(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl bg-[#0A0A0D] border border-white/[0.12] text-sm font-mono text-white"
                />
              </div>
            </div>
            <p className="text-[11px] text-zinc-400">
              {pickText(
                lang,
                `تُميّز الأفكار تلقائياً بشارة «صالة الشرف» عند تحقيق ≥ ${minRating || '9.0'}/10 من ${minVotes || '3'} مقيّمين أو أكثر.`,
                `Ideas automatically earn the Hall of Fame badge at ≥ ${minRating || '9.0'}/10 from ${minVotes || '3'}+ voters.`
              )}
            </p>
          </div>

          <div className="p-5 rounded-2xl bg-[#111115] border border-white/[0.08] space-y-3">
            <div className="flex items-center gap-2 border-b border-white/[0.08] pb-3">
              <Gift className="w-4 h-4 text-emerald-300" />
              <h3 className="text-sm font-extrabold text-white">
                {pickText(lang, 'مكافأة نهاية الموسم', 'Season Reward Label')}
              </h3>
            </div>
            <input
              type="text"
              maxLength={120}
              value={seasonReward}
              onChange={(e) => setSeasonReward(e.target.value)}
              placeholder={pickText(
                lang,
                'مثال: يوم إجازة مرنة أو طلب قهوة للفائز',
                'e.g. Flexible day off or coffee treat for the winner'
              )}
              className="w-full h-10 px-3 rounded-xl bg-[#0A0A0D] border border-white/[0.12] text-sm text-white placeholder:text-zinc-500"
            />
            <p className="text-[11px] text-zinc-400">
              {pickText(
                lang,
                'تظهر داخل بطاقة لوحة الصدارة والموسم لجميع الأعضاء.',
                'Displayed inside the leaderboard season header for all members.'
              )}
            </p>
          </div>
        </section>
      </div>

      {/* 3. Custom Badges & Titles CRUD */}
      <section className="p-5 rounded-2xl bg-[#111115] border border-white/[0.08] space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] pb-3">
          <div className="flex items-center gap-2">
            <Award className="w-4 h-4 text-[#8A0B0B]" />
            <h3 className="text-sm font-extrabold text-white">
              {pickText(lang, 'الأوسمة والألقاب المخصصة', 'Custom Badges & Titles')}
            </h3>
          </div>
          <span className="text-xs font-mono text-zinc-400 tabular-nums">
            {badges.length} / {MAX_CUSTOM_BADGES}
          </span>
        </div>

        {/* Existing Badges Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
          {badges.map((badge) => {
            const ruleMeta = BADGE_RULE_OPTIONS.find((r) => r.id === badge.ruleType);
            const selected = activeAssignBadge?.id === badge.id;
            return (
              <div
                key={badge.id}
                onClick={() => setSelectedBadgeForAssign(badge.id)}
                className={`p-3.5 rounded-xl bg-[#0A0A0D] border cursor-pointer transition-colors space-y-2 ${
                  selected ? 'border-[#6E0C12]' : 'border-white/[0.08] hover:border-white/[0.18]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <span
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-extrabold ${getBadgeColorClass(badge.color)}`}
                  >
                    {renderBadgeIcon(badge.icon)}
                    <span>{badge.label}</span>
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleRemoveBadge(badge.id);
                    }}
                    title={pickText(lang, 'حذف الوسام', 'Delete badge')}
                    className="p-1 rounded-lg text-zinc-400 hover:text-red-300 hover:bg-white/[0.05] cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                {badge.description && (
                  <p className="text-[11px] text-zinc-400 leading-relaxed">{badge.description}</p>
                )}
                <div className="text-[10px] font-bold text-zinc-500">
                  {ruleMeta ? (isEn ? ruleMeta.labelEn : ruleMeta.labelAr) : badge.ruleType}
                  {badge.ruleType !== 'manual' ? ` ${badge.ruleThreshold}` : ''}
                </div>
              </div>
            );
          })}
        </div>

        {/* Add Badge Form */}
        <div className="p-4 rounded-xl bg-[#0A0A0D] border border-white/[0.08] space-y-3">
          <div className="text-xs font-extrabold text-white flex items-center gap-1.5">
            <Plus className="w-3.5 h-3.5 text-[#8A0B0B]" />
            <span>{pickText(lang, 'إضافة وسام جديد', 'Add New Badge')}</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
            <input
              type="text"
              maxLength={40}
              value={newLabel}
              onChange={(e) => setNewLabel(e.target.value)}
              placeholder={pickText(lang, 'الاسم (مثال: رادار الفرص)', 'Title')}
              className="h-9 px-3 rounded-lg bg-[#111115] border border-white/[0.12] text-xs text-white placeholder:text-zinc-500"
            />
            <input
              type="text"
              maxLength={140}
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
              placeholder={pickText(lang, 'وصف قصير للوسام', 'Short description')}
              className="lg:col-span-2 h-9 px-3 rounded-lg bg-[#111115] border border-white/[0.12] text-xs text-white placeholder:text-zinc-500"
            />
            <select
              value={newIcon}
              onChange={(e) => setNewIcon(e.target.value as BadgeIconToken)}
              className="h-9 px-2.5 rounded-lg bg-[#111115] border border-white/[0.12] text-xs font-bold text-white"
            >
              {BADGE_ICON_OPTIONS.map((i) => (
                <option key={i.id} value={i.id}>
                  {isEn ? i.labelEn : i.labelAr}
                </option>
              ))}
            </select>
            <select
              value={newColor}
              onChange={(e) => setNewColor(e.target.value as BadgeColorToken)}
              className="h-9 px-2.5 rounded-lg bg-[#111115] border border-white/[0.12] text-xs font-bold text-white"
            >
              {BADGE_COLOR_OPTIONS.map((c) => (
                <option key={c.id} value={c.id}>
                  {isEn ? c.labelEn : c.labelAr}
                </option>
              ))}
            </select>
            <div className="flex items-center gap-1.5">
              <select
                value={newRule}
                onChange={(e) => setNewRule(e.target.value as BadgeRuleType)}
                className="flex-1 min-w-0 h-9 px-2 rounded-lg bg-[#111115] border border-white/[0.12] text-[11px] font-bold text-white"
              >
                {BADGE_RULE_OPTIONS.map((r) => (
                  <option key={r.id} value={r.id}>
                    {isEn ? r.labelEn : r.labelAr}
                  </option>
                ))}
              </select>
              {newRule !== 'manual' && (
                <input
                  type="number"
                  min={1}
                  max={100000}
                  value={newThreshold}
                  onChange={(e) => setNewThreshold(e.target.value)}
                  className="w-16 h-9 px-2 rounded-lg bg-[#111115] border border-white/[0.12] text-xs font-mono text-white"
                />
              )}
              <button
                type="button"
                onClick={handleAddBadge}
                className="h-9 px-3 rounded-lg bg-[#5A0A0E] hover:bg-[#6E0C12] text-white text-xs font-bold shrink-0 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>
          </div>
          <p className="text-[11px] text-zinc-500">
            {pickText(
              lang,
              'ملاحظة: بعد إضافة أو حذف وسام اضغط «حفظ التغييرات» أعلى الصفحة لتطبيقه فورياً.',
              'Remember to click Save Changes above after adding or deleting badges.'
            )}
          </p>
        </div>

        {/* Manual Member Badge Assignment */}
        {activeAssignBadge && (
          <div className="space-y-3 pt-2 border-t border-white/[0.08]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-extrabold text-white flex items-center gap-2">
                <UserCheck className="w-4 h-4 text-emerald-300" />
                <span>
                  {pickText(lang, 'إسناد يدوي للوسام المحدد:', 'Manual Assignment for:')}{' '}
                </span>
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-bold ${getBadgeColorClass(activeAssignBadge.color)}`}
                >
                  {renderBadgeIcon(activeAssignBadge.icon, 'w-3 h-3')}
                  {activeAssignBadge.label}
                </span>
              </div>
              <span className="text-[11px] text-zinc-400">
                {pickText(lang, 'اضغط على العضو لمنح أو إزالة الوسام', 'Click a member to toggle badge')}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 max-h-[260px] overflow-y-auto pr-1">
              {members.map((m) => {
                const currentIds = m.badgeIds || [];
                const hasBadge = currentIds.includes(activeAssignBadge.id);
                const busy = assigningUid === m.uid;
                return (
                  <button
                    key={m.uid}
                    type="button"
                    disabled={busy}
                    onClick={() => void handleToggleMemberBadge(m.uid, currentIds, activeAssignBadge.id)}
                    className={`p-2.5 rounded-xl border flex items-center justify-between gap-2.5 text-start transition-colors cursor-pointer disabled:opacity-50 ${
                      hasBadge
                        ? 'bg-[#5A0A0E]/20 border-[#6E0C12]/60'
                        : 'bg-[#0A0A0D] border-white/[0.08] hover:border-white/[0.18]'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <AvatarWithFlame member={m} name={m.displayName} src={m.photoURL} size="sm" />
                      <div className="min-w-0 space-y-0.5 text-start">
                        <div className="text-xs font-bold text-white truncate">{m.displayName}</div>
                        <MaroonBadgeStrip member={m} maxBadges={2} compact />
                      </div>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold shrink-0 ${
                        hasBadge
                          ? 'bg-[#5A0A0E] text-white'
                          : 'bg-white/[0.05] text-zinc-400'
                      }`}
                    >
                      {busy
                        ? '...'
                        : hasBadge
                        ? pickText(lang, 'ممنوح', 'Assigned')
                        : pickText(lang, 'منح', 'Assign')}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </section>
    </form>
  );
};
