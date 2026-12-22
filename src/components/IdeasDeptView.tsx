import React, { useEffect, useMemo, useState } from 'react';
import {
  BookmarkCheck,
  BookmarkPlus,
  Calendar,
  ChevronDown,
  ChevronUp,
  FileDown,
  Lightbulb,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Star,
  Trophy,
  Users,
} from 'lucide-react';
import {
  getIdeaCategoryMeta,
  IDEA_CATEGORIES,
  IDEA_STATUS_META,
} from '../config/ideaFormFields';
import { usePortal } from '../context/PortalContext';
import { useDebouncedValue } from '../hooks/useQuotaGuards';
import {
  formatPortalDate,
  formatPortalDateTime,
  ideaCategoryLabel,
  ideaStatusLabel,
  pickText,
  useLang,
} from '../lib/i18n';
import { getModuleAccess } from '../lib/permissions';
import {
  canAccessDepartment,
  canExportIdeasPdf,
  isAdminUser,
  isDepartmentHead,
} from '../lib/rbac';
import type { IdeaCategoryId, IdeaStatus, IdeaSubmission } from '../types/sagb';
import { isIdeaHallOfFame } from '../lib/gamification';
import {
  createIdeaHandoffSnapshot,
  MAX_HANDOFF_IDEAS,
  saveIdeaHandoffSnapshot,
} from '../lib/ideaHandoffs';
import { buildMemberByUidMap } from '../lib/memberIdentity';
import { ActiveChallengeBanner } from './ActiveChallengeBanner';
import { AccessLockedView } from './AccessLockedView';
import { AvatarWithFlame } from './AvatarWithFlame';
import { MaroonBadgeStrip } from './MemberIdentityRow';
import { IdeasPdfModal, MAX_PDF_EXPORT_ITEMS } from './IdeasPdfModal';
import { SuggestIdeaModal } from './SuggestIdeaModal';

type ViewTab = 'feed' | 'featured';
type CategoryFilter = 'all' | IdeaCategoryId;

const RATING_SCALE = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;

const IdeaReviewInline: React.FC<{
  idea: IdeaSubmission;
  onSave: (status: IdeaStatus, feedback: string) => Promise<boolean>;
}> = ({ idea, onSave }) => {
  const lang = useLang();
  const [status, setStatus] = useState<IdeaStatus>(idea.status);
  const [feedback, setFeedback] = useState(idea.feedback);
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSave(status, feedback);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="pt-3 mt-3 border-t border-white/[0.08] space-y-3">
      <div className="grid sm:grid-cols-3 gap-3">
        <div>
          <label className="block text-xs text-zinc-400 mb-1">
            {pickText(lang, 'تحديث الحالة', 'Update Status')}
          </label>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value as IdeaStatus)}
            className="w-full px-3 py-2 rounded-lg bg-[#070709] border border-white/[0.12] text-sm text-white focus:border-[#630404]"
          >
            <option value="new">{ideaStatusLabel('new', lang)}</option>
            <option value="reviewing">{ideaStatusLabel('reviewing', lang)}</option>
            <option value="approved">{ideaStatusLabel('approved', lang)}</option>
            <option value="rejected">{ideaStatusLabel('rejected', lang)}</option>
          </select>
        </div>
        <div className="sm:col-span-2">
          <label className="block text-xs text-zinc-400 mb-1">
            {pickText(lang, 'ملاحظات المراجعة للعضو', 'Reviewer Feedback')}
          </label>
          <input
            type="text"
            value={feedback}
            onChange={(e) => setFeedback(e.target.value)}
            placeholder={pickText(
              lang,
              'أضف توجيهات أو سبب الاعتماد / الرفض...',
              'Add notes or approval/rejection reason...'
            )}
            className="w-full px-3 py-2 rounded-lg bg-[#070709] border border-white/[0.12] text-sm text-white placeholder:text-zinc-500 focus:border-[#630404]"
          />
        </div>
      </div>
      <button
        type="button"
        disabled={saving}
        onClick={() => void handleSave()}
        className="px-4 py-1.5 rounded-lg bg-white/[0.08] hover:bg-[#630404] text-white text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
      >
        {saving
          ? pickText(lang, 'جارٍ الحفظ...', 'Saving...')
          : pickText(lang, 'حفظ المراجعة', 'Save Review')}
      </button>
    </div>
  );
};

const IdeaRatingBar: React.FC<{
  idea: IdeaSubmission;
  myScore?: number;
  disabled?: boolean;
  onRate: (score: number) => Promise<void>;
}> = ({ idea, myScore, disabled, onRate }) => {
  const lang = useLang();
  const [hoveredScore, setHoveredScore] = useState<number | null>(null);
  const count = idea.ratingCount ?? 0;
  const avg = idea.ratingAvg ?? 0;
  const activePreview = hoveredScore ?? myScore ?? 0;

  return (
    <div className="mt-4 pt-4 border-t border-white/[0.08] space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2">
          <span className="font-bold text-zinc-200">
            {pickText(lang, 'تقييم الفكرة (من 10):', 'Rate this idea (out of 10):')}
          </span>
          {myScore ? (
            <span className="font-bold text-[#B52A2A] tabular-nums">
              {pickText(lang, `تقييمك: ${myScore} / 10`, `Your rating: ${myScore} / 10`)}
            </span>
          ) : (
            <span className="text-zinc-500">
              {pickText(lang, 'اختر رقماً لإضافة تقييمك', 'Pick a score to vote')}
            </span>
          )}
        </div>

        <div className="flex items-center gap-3 tabular-nums">
          <span className="inline-flex items-center gap-1 font-extrabold text-white">
            <Star className="w-3.5 h-3.5 text-amber-400 fill-amber-400" />
            <span>{count > 0 ? avg.toFixed(1) : '—'}</span>
            <span className="text-zinc-500 font-semibold">/ 10</span>
          </span>
          <span className="inline-flex items-center gap-1 text-[#A1A1AA]">
            <Users className="w-3.5 h-3.5 text-zinc-500" />
            <span>{pickText(lang, `${count} مصوّت`, `${count} votes`)}</span>
          </span>
        </div>
      </div>

      {/* Interactive 1–10 Rating Bar */}
      <div
        role="group"
        aria-label={pickText(
          lang,
          `شريط تقييم فكرة ${idea.title} من 1 إلى 10`,
          `Rating bar for ${idea.title} from 1 to 10`
        )}
        onMouseLeave={() => setHoveredScore(null)}
        className="grid grid-cols-5 sm:grid-cols-10 gap-1.5"
      >
        {RATING_SCALE.map((score) => {
          const isSelected = myScore === score;
          const isFilled = activePreview > 0 && score <= activePreview;
          return (
            <button
              key={score}
              type="button"
              disabled={disabled}
              aria-pressed={isSelected}
              aria-label={pickText(lang, `تقييم ${score} من 10`, `Rate ${score} out of 10`)}
              onMouseEnter={() => setHoveredScore(score)}
              onClick={() => void onRate(score)}
              className={`sagb-act-pop h-9 rounded-lg text-xs font-extrabold tabular-nums border cursor-pointer disabled:opacity-50 disabled:cursor-wait ${
                isSelected
                  ? 'sagb-impact-pulse bg-[#630404] border-[#8A0B0B] text-white shadow-[0_0_14px_rgba(99, 4, 4,0.4)]'
                  : isFilled
                  ? 'bg-[#630404]/25 border-[#630404]/55 text-white'
                  : 'bg-[#070709] border-white/[0.1] text-zinc-400 hover:border-white/[0.28] hover:text-white'
              }`}
            >
              {score}
            </button>
          );
        })}
      </div>

      {/* Visual Average Progress Bar */}
      <div className="h-1.5 w-full rounded-full bg-white/[0.06] overflow-hidden">
        <div
          className="h-full bg-gradient-to-l from-[#630404] to-[#B52A2A] transition-all duration-300"
          style={{ width: `${count > 0 ? Math.min(100, Math.max(0, avg * 10)) : 0}%` }}
        />
      </div>
    </div>
  );
};

export const IdeasDeptView: React.FC = () => {
  const {
    currentUser,
    members,
    ideas,
    ideasHasMore,
    ideasLoadingMore,
    featuredIdeas,
    featuredLoaded,
    featuredLoading,
    myIdeaVotes,
    submitIdea,
    loadMoreIdeas,
    loadFeaturedIdeas,
    rateIdea,
    toggleFeatureIdea,
    reviewIdea,
    showToast,
    engagementConfig,
    trackIdeaHandoffRollup,
  } = usePortal();

  const memberByUid = useMemo(() => buildMemberByUidMap(members), [members]);

  const [activeTab, setActiveTab] = useState<ViewTab>('feed');
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const debouncedSearch = useDebouncedValue(searchQuery, 250);
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const [suggestOpen, setSuggestOpen] = useState(false);
  const [pdfOpen, setPdfOpen] = useState(false);
  const [ratingBusyId, setRatingBusyId] = useState<string | null>(null);
  const [featureBusyId, setFeatureBusyId] = useState<string | null>(null);
  const [expandedReviewId, setExpandedReviewId] = useState<string | null>(null);

  const lang = useLang();
  const isEn = lang === 'en';
  const hasAccess = canAccessDepartment(currentUser, 'ideas');

  useEffect(() => {
    if (hasAccess && activeTab === 'featured') {
      void loadFeaturedIdeas();
    }
  }, [activeTab, hasAccess, loadFeaturedIdeas]);

  if (!hasAccess) {
    return <AccessLockedView variant="ideas" />;
  }

  const isAdmin = isAdminUser(currentUser);
  const isHead = isDepartmentHead(currentUser, 'ideas');
  const canExport = canExportIdeasPdf(currentUser);
  const canEditIdeas = getModuleAccess(currentUser, 'ideas') === 'edit';

  const sourceList = activeTab === 'featured' ? featuredIdeas : ideas;

  const visibleIdeas = useMemo(() => {
    const trimmed = debouncedSearch.trim().toLowerCase();
    const fromMs = fromDate ? new Date(`${fromDate}T00:00:00`).getTime() : null;
    const toMs = toDate ? new Date(`${toDate}T23:59:59.999`).getTime() : null;

    return sourceList.filter((idea) => {
      if (categoryFilter !== 'all') {
        const catMeta = getIdeaCategoryMeta(idea.category);
        if (idea.category !== categoryFilter && catMeta.label !== categoryFilter) {
          if (catMeta.id !== categoryFilter) return false;
        }
      }
      if (activeTab === 'featured' && (fromMs !== null || toMs !== null)) {
        const refDate = idea.featuredAt || idea.createdAt;
        const ts = Date.parse(refDate);
        if (Number.isFinite(ts)) {
          if (fromMs !== null && ts < fromMs) return false;
          if (toMs !== null && ts > toMs) return false;
        }
      }
      if (!trimmed) return true;
      const catLabel = getIdeaCategoryMeta(idea.category).label.toLowerCase();
      return (
        idea.title.toLowerCase().includes(trimmed) ||
        catLabel.includes(trimmed) ||
        idea.authorName.toLowerCase().includes(trimmed) ||
        idea.description.toLowerCase().includes(trimmed)
      );
    });
  }, [activeTab, categoryFilter, debouncedSearch, fromDate, sourceList, toDate]);

  const ideasForPdf = useMemo(
    () => visibleIdeas.slice(0, MAX_PDF_EXPORT_ITEMS),
    [visibleIdeas]
  );

  const handleOpenPdf = () => {
    if (visibleIdeas.length === 0) return;
    if (visibleIdeas.length > MAX_PDF_EXPORT_ITEMS) {
      showToast(
        pickText(
          lang,
          `لحماية جودة الطباعة سيتم تصدير أول ${MAX_PDF_EXPORT_ITEMS} فكرة فقط من أصل ${visibleIdeas.length}.`,
          `To preserve print quality, only the first ${MAX_PDF_EXPORT_ITEMS} of ${visibleIdeas.length} ideas will be exported.`
        ),
        'info'
      );
    }
    setPdfOpen(true);
  };

  const handleSuggestSubmit = async (payload: {
    title: string;
    description: string;
    category: IdeaCategoryId;
  }): Promise<boolean> => {
    return submitIdea({
      title: payload.title,
      description: payload.description,
      category: payload.category,
      goal: '',
    });
  };

  const handleRate = async (ideaId: string, score: number) => {
    if (ratingBusyId === ideaId) return;
    setRatingBusyId(ideaId);
    try {
      await rateIdea(ideaId, score);
    } finally {
      setRatingBusyId(null);
    }
  };

  const handleToggleFeature = async (idea: IdeaSubmission) => {
    if (featureBusyId === idea.id) return;
    setFeatureBusyId(idea.id);
    try {
      await toggleFeatureIdea(idea.id, !idea.isFeatured);
    } finally {
      setFeatureBusyId(null);
    }
  };

  const featuredCountBadge = featuredLoaded
    ? featuredIdeas.length
    : ideas.filter((i) => i.isFeatured).length;

  return (
    <>
      <div className={pdfOpen ? 'no-print space-y-6' : 'space-y-6'}>
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2.5 mb-1">
              <h2 className="text-2xl sm:text-3xl font-extrabold text-white">
                {pickText(lang, 'قسم الأفكار', 'Ideas Department')}
              </h2>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg text-[11px] font-extrabold border border-[#630404]/40 bg-[#630404]/12 text-[#630404]">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>
                  {isAdmin
                    ? pickText(lang, 'أدمن — تحكم كامل', 'Admin — Full Control')
                    : isHead
                    ? pickText(lang, 'مدير القسم — صلاحية كاملة هنا فقط', 'Dept Head — Full Access Here')
                    : pickText(lang, 'عضو — نشر وتقييم', 'Member — Post & Rate')}
                </span>
              </span>
            </div>
            <p className="text-sm text-[#A1A1AA]">
              {isHead
                ? pickText(
                    lang,
                    'يمكنك نشر أفكارك والتفاعل والتقييم ومراجعة أفكار فريقك وتصدير تقرير PDF ضمن قسم الأفكار فقط.',
                    'You can post your own ideas, rate, review, feature, and export PDF reports strictly inside Ideas.'
                  )
                : pickText(
                    lang,
                    'اقترح أفكارك الإبداعية، تفاعل مع أفكار زملائك، وقيّم كل فكرة من 10.',
                    'Submit creative ideas, collaborate with teammates, and rate every idea out of 10.'
                  )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {canExport && activeTab === 'featured' && (
              <button
                type="button"
                disabled={ideasForPdf.length === 0}
                onClick={handleOpenPdf}
                className="sagb-btn-white sagb-btn-sheen sagb-act-download inline-flex items-center gap-2 px-4 py-2.5 rounded-xl disabled:opacity-45 text-sm font-extrabold cursor-pointer whitespace-nowrap"
              >
                <FileDown className="w-4 h-4 text-[#630404]" />
                <span>{pickText(lang, 'طباعة / تصدير PDF', 'Print / Export PDF')}</span>
              </button>
            )}
            {(isAdmin || isHead) && (
              <button
                type="button"
                disabled={visibleIdeas.length === 0}
                onClick={() => {
                  const snapshot = createIdeaHandoffSnapshot({
                    ideas: visibleIdeas,
                    createdByName: currentUser?.displayName || 'قسم الأفكار',
                  });
                  saveIdeaHandoffSnapshot(snapshot);
                  void trackIdeaHandoffRollup();
                  showToast(
                    pickText(
                      lang,
                      `تم تحويل ${snapshot.items.length} فكرة إلى صندوق التخطيط (تقييمات مجهولة الهوية · حد أقصى ${MAX_HANDOFF_IDEAS}).`,
                      `Handed off ${snapshot.items.length} ideas to Planning Inbox (anonymous ratings, max ${MAX_HANDOFF_IDEAS}).`
                    )
                  );
                }}
                className="sagb-btn-white sagb-btn-sheen inline-flex items-center gap-2 px-4 py-2.5 rounded-xl disabled:opacity-45 text-sm font-extrabold cursor-pointer whitespace-nowrap"
              >
                <Send className="w-4 h-4 text-[#5A0A0E]" />
                <span>{pickText(lang, 'تحويل إلى التخطيط', 'Send to Planning')}</span>
              </button>
            )}
            {canEditIdeas && (
              <button
                type="button"
                onClick={() => setSuggestOpen(true)}
                className="sagb-btn-red sagb-btn-sheen sagb-cta-glow sagb-act-add inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-extrabold cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                <span>{pickText(lang, 'اقترح فكرة', 'Suggest Idea')}</span>
              </button>
            )}
          </div>
        </div>

        {/* Active Weekly Challenge Banner */}
        <ActiveChallengeBanner context="ideas" />

        {/* Main Section Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('feed')}
              className={`sagb-act-pop inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-bold cursor-pointer border ${
                activeTab === 'feed'
                  ? 'sagb-btn-red border-[#630404] text-white'
                  : 'bg-[#0F0F13] border-white/[0.08] text-[#A1A1AA] hover:text-white'
              }`}
            >
              <Lightbulb className="w-4 h-4" />
              <span>{pickText(lang, 'جميع الأفكار', 'All Ideas')}</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('featured')}
              className={`sagb-act-pop inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-bold cursor-pointer border ${
                activeTab === 'featured'
                  ? 'sagb-btn-red border-[#630404] text-white'
                  : 'bg-[#0F0F13] border-white/[0.08] text-[#A1A1AA] hover:text-white'
              }`}
            >
              <Star className="w-4 h-4" />
              <span>{pickText(lang, 'أبرز الأفكار', 'Featured')}</span>
              {featuredCountBadge > 0 && (
                <span
                  className={`font-mono text-[11px] font-bold px-1.5 py-0.5 rounded tabular-nums ${
                    activeTab === 'featured'
                      ? 'bg-black/30 text-white'
                      : 'bg-[var(--hover-bg)] text-[var(--text)]'
                  }`}
                >
                  {featuredCountBadge}
                </span>
              )}
            </button>
          </div>

          {activeTab === 'featured' && (
            <button
              type="button"
              disabled={featuredLoading}
              onClick={() => void loadFeaturedIdeas(true)}
              className="sagb-act-spin inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0F0F13] border border-white/[0.1] text-xs font-semibold text-zinc-300 hover:text-white transition-colors cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${featuredLoading ? 'animate-spin' : ''}`} />
              <span>{pickText(lang, 'تحديث القائمة', 'Refresh')}</span>
            </button>
          )}
        </div>

        {/* Filters Toolbar */}
        <div className="space-y-3">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            {/* Category Filter */}
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setCategoryFilter('all')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer whitespace-nowrap ${
                  categoryFilter === 'all'
                    ? 'bg-[#630404] text-white border-[#630404]'
                    : 'bg-[#0F0F13] text-[#A1A1AA] border-white/[0.08] hover:text-white'
                }`}
              >
                {pickText(lang, 'الكل', 'All')}
              </button>
              {IDEA_CATEGORIES.map((cat) => {
                const active = categoryFilter === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setCategoryFilter(cat.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? `${cat.bgClass} ${cat.borderClass} ${cat.textClass}`
                        : 'bg-[#0F0F13] text-[#A1A1AA] border-white/[0.08] hover:text-white'
                    }`}
                  >
                    {ideaCategoryLabel(cat.id, lang, cat.label)}
                  </button>
                );
              })}
            </div>

            {/* Search */}
            <div className="relative w-full lg:w-64">
              <Search
                className={`w-4 h-4 text-zinc-500 absolute ${
                  isEn ? 'left-3' : 'right-3'
                } top-1/2 -translate-y-1/2 pointer-events-none`}
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={pickText(lang, 'ابحث بالعنوان أو الكاتب...', 'Search title or author...')}
                aria-label={pickText(lang, 'ابحث في الأفكار', 'Search ideas')}
                className={`w-full ${
                  isEn ? 'pl-9 pr-3' : 'pr-9 pl-3'
                } py-2 rounded-lg bg-[#14141A] border border-white/[0.1] text-sm text-white placeholder:text-zinc-500 focus:border-[#630404]`}
              />
            </div>
          </div>

          {/* Date-Range Filter for Featured Ideas */}
          {activeTab === 'featured' && (
            <div className="flex flex-wrap items-center gap-3 p-3 rounded-xl bg-[#0F0F13] border border-white/[0.08]">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-zinc-300">
                <Calendar className="w-3.5 h-3.5 text-[#B52A2A]" />
                <span>{pickText(lang, 'تصفية حسب تاريخ الحفظ:', 'Filter by saved date:')}</span>
              </span>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <label className="inline-flex items-center gap-1.5 text-zinc-400">
                  <span>{pickText(lang, 'من', 'From')}</span>
                  <input
                    type="date"
                    value={fromDate}
                    onChange={(e) => setFromDate(e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg bg-[#14141A] border border-white/[0.12] text-white text-xs focus:border-[#630404]"
                  />
                </label>
                <label className="inline-flex items-center gap-1.5 text-zinc-400">
                  <span>{pickText(lang, 'إلى', 'To')}</span>
                  <input
                    type="date"
                    value={toDate}
                    onChange={(e) => setToDate(e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg bg-[#14141A] border border-white/[0.12] text-white text-xs focus:border-[#630404]"
                  />
                </label>
                {(fromDate || toDate) && (
                  <button
                    type="button"
                    onClick={() => {
                      setFromDate('');
                      setToDate('');
                    }}
                    className="text-xs font-semibold text-[#B52A2A] hover:underline cursor-pointer"
                  >
                    {pickText(lang, 'مسح التاريخ', 'Clear dates')}
                  </button>
                )}
              </div>
              {canExport && (
                <span className={`${isEn ? 'ml-auto' : 'mr-auto'} text-[11px] text-zinc-500`}>
                  {pickText(
                    lang,
                    `الحد الأقصى للتصدير: ${MAX_PDF_EXPORT_ITEMS} فكرة`,
                    `Export cap: ${MAX_PDF_EXPORT_ITEMS} ideas`
                  )}
                </span>
              )}
            </div>
          )}
        </div>

        {/* Ideas List */}
        {activeTab === 'featured' && featuredLoading && !featuredLoaded ? (
          <div className="sagb-panel rounded-xl p-12 text-center">
            <Loader2 className="w-7 h-7 mx-auto mb-3 text-[#630404] animate-spin" />
            <p className="text-sm text-[#A1A1AA]">
              {pickText(lang, 'جارٍ تحميل أبرز الأفكار...', 'Loading featured ideas...')}
            </p>
          </div>
        ) : visibleIdeas.length === 0 ? (
          <div className="sagb-panel rounded-xl p-12 text-center">
            <Lightbulb className="w-8 h-8 mx-auto mb-3 text-zinc-600" />
            <p className="text-base font-bold text-white mb-1">
              {activeTab === 'featured'
                ? pickText(lang, 'لا توجد أفكار محفوظة ضمن أبرز الأفكار حالياً', 'No featured ideas saved yet')
                : pickText(lang, 'لا توجد أفكار مطابقة حالياً', 'No matching ideas found')}
            </p>
            <p className="text-sm text-[#A1A1AA] mb-5">
              {activeTab === 'featured'
                ? pickText(
                    lang,
                    'يمكن لمدير قسم الأفكار أو الأدمن حفظ الأفكار المميزة من تبويب «جميع الأفكار».',
                    'The Ideas head or an admin can bookmark standout ideas from the All Ideas tab.'
                  )
                : pickText(
                    lang,
                    'كن أول من يشارك فكرة جديدة أو عدّل معايير البحث والتصفية.',
                    'Be the first to share a new idea or adjust your filters.'
                  )}
            </p>
            {activeTab === 'feed' && (
              <button
                type="button"
                onClick={() => setSuggestOpen(true)}
                className="sagb-btn-red sagb-btn-sheen sagb-cta-glow sagb-act-add inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-extrabold cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>{pickText(lang, 'اقترح فكرة', 'Suggest Idea')}</span>
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            {visibleIdeas.map((idea) => {
              const catMeta = getIdeaCategoryMeta(idea.category);
              const statusMeta = IDEA_STATUS_META[idea.status];
              const isFeatured = Boolean(idea.isFeatured);
              const reviewExpanded = expandedReviewId === idea.id;

              return (
                <article
                  key={idea.id}
                  className={`sagb-panel rounded-xl p-5 sm:p-6 transition-colors ${
                    isFeatured ? 'border-amber-500/40' : ''
                  }`}
                >
                  {/* Card Header: Author, Category Badge, Publish Date */}
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 mb-4 pb-3 border-b border-white/[0.06]">
                    <div className="flex items-start gap-3 min-w-0">
                      {(() => {
                        const authorMember = memberByUid.get(idea.authorId) || null;
                        return (
                          <>
                            <AvatarWithFlame
                              member={authorMember}
                              name={idea.authorName}
                              src={idea.authorPhotoURL}
                              uid={idea.authorId}
                              size="sm"
                            />
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-sm font-extrabold text-white truncate">
                                  {idea.authorName}
                                </span>
                          <span
                            className={`px-2.5 py-0.5 rounded-md border text-[11px] font-bold whitespace-nowrap ${catMeta.bgClass} ${catMeta.borderClass} ${catMeta.textClass}`}
                          >
                            {ideaCategoryLabel(idea.category, lang, catMeta.label)}
                          </span>
                          {isFeatured && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/40 text-amber-300 text-[11px] font-bold whitespace-nowrap">
                              <Star className="w-3 h-3 fill-amber-300" />
                              <span>{pickText(lang, 'فكرة بارزة', 'Featured')}</span>
                            </span>
                          )}
                          {isIdeaHallOfFame(idea, engagementConfig.hallOfFame) && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#5A0A0E] border border-[#6E0C12] text-white text-[11px] font-extrabold whitespace-nowrap">
                              <Trophy className="w-3 h-3 text-amber-300" />
                              <span>{pickText(lang, 'صالة الشرف', 'Hall of Fame')}</span>
                            </span>
                          )}
                              </div>
                              <MaroonBadgeStrip member={authorMember} maxBadges={2} compact className="mt-1" />
                              <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#A1A1AA] mt-0.5 tabular-nums">
                                <span>{formatPortalDateTime(idea.createdAt, lang)}</span>
                                {isFeatured && idea.featuredAt && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span className="text-amber-300/90">
                                      {pickText(lang, 'حُفظت في:', 'Saved on:')}{' '}
                                      {formatPortalDate(idea.featuredAt, lang)}
                                    </span>
                                  </>
                                )}
                              </div>
                            </div>
                          </>
                        );
                      })()}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <span
                        className={`px-2.5 py-1 rounded-md border text-[11px] font-bold whitespace-nowrap ${statusMeta.borderClass} ${statusMeta.textClass}`}
                      >
                        {ideaStatusLabel(idea.status, lang)}
                      </span>

                      {isHead && (
                        <button
                          type="button"
                          disabled={featureBusyId === idea.id}
                          onClick={() => void handleToggleFeature(idea)}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-bold transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap ${
                            isFeatured
                              ? 'sagb-impact-pulse bg-amber-500/15 border-amber-500/45 text-amber-300 hover:bg-amber-500/25'
                              : 'bg-[#070709] border-white/[0.14] text-zinc-200 hover:border-[#630404] hover:text-white'
                          }`}
                        >
                          {isFeatured ? (
                            <>
                              <BookmarkCheck className="w-3.5 h-3.5" />
                              <span>{pickText(lang, 'إزالة من أبرز الأفكار', 'Remove Featured')}</span>
                            </>
                          ) : (
                            <>
                              <BookmarkPlus className="w-3.5 h-3.5" />
                              <span>{pickText(lang, 'حفظ ضمن أبرز الأفكار', 'Save to Featured')}</span>
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Body: Title + Full Description */}
                  <div className="space-y-2">
                    <h3 className="text-lg font-extrabold text-white leading-snug">{idea.title}</h3>
                    <p className="text-sm text-zinc-300 leading-relaxed whitespace-pre-line">
                      {idea.description}
                    </p>
                    {idea.goal && (
                      <p className="text-xs text-[#A1A1AA] pt-1">
                        <span className="font-bold text-zinc-300">
                          {pickText(lang, 'ملاحظات إضافية: ', 'Extra notes: ')}
                        </span>
                        {idea.goal}
                      </p>
                    )}
                    {idea.feedback && (
                      <div className="mt-2 p-3 rounded-lg bg-[#0F0F13] border border-white/[0.08] text-xs text-zinc-300">
                        <span className="font-bold text-white">
                          {pickText(lang, 'ملاحظات الإدارة', 'Review notes')}
                          {idea.reviewedBy ? ` (${idea.reviewedBy})` : ''}:{' '}
                        </span>
                        {idea.feedback}
                      </div>
                    )}
                  </div>

                  {/* Interactive 1–10 Rating Bar */}
                  <IdeaRatingBar
                    idea={idea}
                    myScore={myIdeaVotes[idea.id]}
                    disabled={ratingBusyId === idea.id || !canEditIdeas}
                    onRate={(score) => handleRate(idea.id, score)}
                  />

                  {/* Head/Admin Collapsible Review Panel */}
                  {isHead && (
                    <div className="mt-3 pt-2">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedReviewId((prev) => (prev === idea.id ? null : idea.id))
                        }
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-400 hover:text-white transition-colors cursor-pointer"
                      >
                        {reviewExpanded ? (
                          <ChevronUp className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5" />
                        )}
                        <span>
                          {reviewExpanded
                            ? pickText(lang, 'إخفاء مراجعة الحالة', 'Hide status review')
                            : pickText(lang, 'مراجعة حالة الفكرة', 'Review idea status')}
                        </span>
                      </button>
                      {reviewExpanded && (
                        <IdeaReviewInline
                          idea={idea}
                          onSave={(status, feedback) => reviewIdea(idea.id, status, feedback)}
                        />
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}

        {/* Cursor Pagination */}
        {activeTab === 'feed' && ideasHasMore && (
          <div className="flex justify-center pt-2">
            <button
              type="button"
              disabled={ideasLoadingMore}
              onClick={() => void loadMoreIdeas()}
              className="sagb-btn-white sagb-btn-sheen inline-flex items-center gap-2 px-6 py-2.5 rounded-xl text-sm font-extrabold cursor-pointer disabled:opacity-50"
            >
              {ideasLoadingMore && <Loader2 className="w-4 h-4 animate-spin text-[#630404]" />}
              <span>
                {ideasLoadingMore
                  ? pickText(lang, 'جارٍ التحميل...', 'Loading...')
                  : pickText(lang, 'تحميل المزيد من الأفكار', 'Load More Ideas')}
              </span>
            </button>
          </div>
        )}
      </div>

      <SuggestIdeaModal
        open={suggestOpen}
        onClose={() => setSuggestOpen(false)}
        onSubmit={handleSuggestSubmit}
      />

      {pdfOpen && (
        <IdeasPdfModal
          mode={activeTab === 'featured' ? 'featured' : 'all'}
          ideas={ideasForPdf}
          totalAvailable={visibleIdeas.length}
          exportedBy={currentUser?.displayName || pickText(lang, 'الإدارة', 'Management')}
          onClose={() => setPdfOpen(false)}
        />
      )}
    </>
  );
};
