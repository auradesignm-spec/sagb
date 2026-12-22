import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Award,
  BookmarkCheck,
  BookmarkPlus,
  Calendar,
  Check,
  ClipboardCheck,
  Clock,
  FileDown,
  Lightbulb,
  Link2,
  Loader2,
  MessageCircle,
  Pencil,
  Plus,
  Printer,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Square,
  CheckSquare,
  Star,
  Target,
  Trash2,
  Trophy,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import {
  getIdeaCategoryMeta,
  getIdeaContactChannelLabel,
  getIdeaDecisionMeta,
  getIdeaDomainMeta,
  getIdeaRequirementLabel,
  IDEA_CATEGORIES,
  IDEA_MAX_EVAL_SCORE,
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
import {
  formatIdeaShortCode,
  getEvaluationGradeLabel,
  packQuickIdeaFields,
  parseAdminEvaluationFromFeedback,
  parseQuickIdeaDetails,
} from '../lib/ideaForms';
import { canCreateIdea } from '../lib/permissions';
import {
  canAccessDepartment,
  canExportIdeasPdf,
  isAdminUser,
  isDepartmentHead,
} from '../lib/rbac';
import type { IdeaCategoryId, IdeaSubmission } from '../types/sagb';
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
import { EditIdeaModal } from './EditIdeaModal';
import { IdeaEvaluationModal } from './IdeaEvaluationModal';
import { MaroonBadgeStrip } from './MemberIdentityRow';
import { IdeasPdfModal, MAX_PDF_EXPORT_ITEMS } from './IdeasPdfModal';
import { SelectedIdeasPrintModal } from './SelectedIdeasPrintReport';
import {
  SuggestIdeaModal,
  type QuickIdeaFormSubmitPayload,
} from './SuggestIdeaModal';

type ViewTab = 'feed' | 'featured';
type CategoryFilter = 'all' | IdeaCategoryId;

const RATING_SCALE = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;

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
            {pickText(lang, 'تقييم الفريق (من 10):', 'Team rating (out of 10):')}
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
                  ? 'sagb-impact-pulse bg-[#630404] border-[#8A0B0B] text-white shadow-[0_0_14px_rgba(99,4,4,0.4)]'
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
    updateIdea,
    deleteIdea,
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
  const [evalTargetIdea, setEvalTargetIdea] = useState<IdeaSubmission | null>(null);
  const [editTargetIdea, setEditTargetIdea] = useState<IdeaSubmission | null>(null);
  const [deleteTargetIdea, setDeleteTargetIdea] = useState<IdeaSubmission | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [printTargetIdeas, setPrintTargetIdeas] = useState<IdeaSubmission[] | null>(null);
  const [ratingBusyId, setRatingBusyId] = useState<string | null>(null);
  const [featureBusyId, setFeatureBusyId] = useState<string | null>(null);

  const lang = useLang();
  const isEn = lang === 'en';
  const hasAccess = canAccessDepartment(currentUser, 'ideas');

  useEffect(() => {
    if (hasAccess && activeTab === 'featured') {
      void loadFeaturedIdeas();
    }
  }, [activeTab, hasAccess, loadFeaturedIdeas]);

  const isAdmin = isAdminUser(currentUser);
  const isHead = isDepartmentHead(currentUser, 'ideas');
  const canExport = canExportIdeasPdf(currentUser);
  const canEditIdeas = canCreateIdea(currentUser);
  const canReviewIdeas = isAdmin || isHead;
  const canViewSensitiveDetails = isAdmin || isHead || canExport;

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
      const parsedQuick = parseQuickIdeaDetails(idea);
      const catLabel = getIdeaCategoryMeta(idea.category).label.toLowerCase();
      const domainLabel = parsedQuick.meta
        ? getIdeaDomainMeta(parsedQuick.meta.domain).label.toLowerCase()
        : '';
      const shortCode = formatIdeaShortCode(idea.id).toLowerCase();
      return (
        idea.title.toLowerCase().includes(trimmed) ||
        catLabel.includes(trimmed) ||
        domainLabel.includes(trimmed) ||
        shortCode.includes(trimmed) ||
        idea.authorName.toLowerCase().includes(trimmed) ||
        (parsedQuick.meta?.submitterName || '').toLowerCase().includes(trimmed) ||
        parsedQuick.cleanDescription.toLowerCase().includes(trimmed)
      );
    });
  }, [activeTab, categoryFilter, debouncedSearch, fromDate, sourceList, toDate]);

  const ideasForPdf = useMemo(
    () => visibleIdeas.slice(0, MAX_PDF_EXPORT_ITEMS),
    [visibleIdeas]
  );

  const selectedVisibleCount = useMemo(
    () => visibleIdeas.filter((i) => selectedIds.has(i.id)).length,
    [visibleIdeas, selectedIds]
  );

  const allVisibleSelected =
    visibleIdeas.length > 0 && selectedVisibleCount === visibleIdeas.length;

  if (!hasAccess) {
    return <AccessLockedView variant="ideas" />;
  }

  const toggleSelectIdea = (ideaId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(ideaId)) {
        next.delete(ideaId);
      } else {
        next.add(ideaId);
      }
      return next;
    });
  };

  const handleSelectAllVisible = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const idea of visibleIdeas) {
        next.add(idea.id);
      }
      return next;
    });
  };

  const handleClearSelection = () => {
    setSelectedIds(new Set());
  };

  const handlePrintSelected = () => {
    if (selectedIds.size === 0) return;
    const poolMap = new Map<string, IdeaSubmission>();
    for (const idea of [...ideas, ...featuredIdeas]) {
      poolMap.set(idea.id, idea);
    }
    const chosen: IdeaSubmission[] = [];
    for (const idea of visibleIdeas) {
      if (selectedIds.has(idea.id)) {
        chosen.push(idea);
        poolMap.delete(idea.id);
      }
    }
    for (const id of selectedIds) {
      const extra = poolMap.get(id);
      if (extra) chosen.push(extra);
    }
    if (chosen.length === 0) return;
    setPrintTargetIdeas(chosen);
  };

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

  const handleSuggestSubmit = async (
    payload: QuickIdeaFormSubmitPayload
  ): Promise<boolean> => {
    const packed = packQuickIdeaFields({
      submitterName: payload.submitterName,
      contactChannel: payload.contactChannel,
      contactHandle: payload.contactHandle,
      submittedDate: payload.submittedDate,
      domain: payload.domain,
      description: payload.description,
      goalAndAudience: payload.goalAndAudience,
      executionSummary: payload.executionSummary,
      requirements: payload.requirements,
      estimatedDuration: payload.estimatedDuration,
      uniqueValue: payload.uniqueValue,
      attachmentsOrNotes: payload.attachmentsOrNotes,
    });
    return submitIdea({
      title: payload.title,
      category: packed.category,
      description: packed.description,
      goal: packed.goal,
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

  const isPrintingAny = Boolean(pdfOpen || printTargetIdeas);

  return (
    <>
      <div className={isPrintingAny ? 'no-print space-y-6 pb-20' : 'space-y-6 pb-20'}>
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2.5 mb-1">
              <h2 className="text-2xl sm:text-3xl font-extrabold text-white">
                {pickText(lang, 'قسم الأفكار – ساجب | فريق TNT', 'Ideas Department – SAGB | TNT')}
              </h2>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg text-[11px] font-extrabold border border-[#630404]/40 bg-[#630404]/12 text-[#B52A2A]">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>
                  {isAdmin
                    ? pickText(lang, 'أدمن — تحكم كامل', 'Admin — Full Control')
                    : isHead
                    ? pickText(lang, 'قائد القسم — صلاحية كاملة هنا', 'Dept Head — Full Access Here')
                    : pickText(lang, 'عضو — تقديم وتقييم', 'Member — Submit & Rate')}
                </span>
              </span>
            </div>
            <p className="text-sm text-[#A1A1AA]">
              {canReviewIdeas
                ? pickText(
                    lang,
                    'قدّم الأفكار السريعة، وقيّمها عبر نموذج التقييم الإداري المنفصل (من 25)، أو حدّد أفكاراً لطباعتها PDF.',
                    'Submit quick ideas, evaluate them via the separate admin review form (/25), or select ideas to export PDF.'
                  )
                : pickText(
                    lang,
                    'قدّم فكرتك عبر النموذج السريع، صوّت لأفكار الفريق من 10، وحدّد الأفكار التي ترغب في طباعتها.',
                    'Submit quick ideas, vote on team ideas out of 10, and select ideas to print.'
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
                <span>{pickText(lang, 'تقرير أبرز الأفكار PDF', 'Featured PDF')}</span>
              </button>
            )}
            {canReviewIdeas && (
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
                <span>{pickText(lang, 'تقديم فكرة سريعة', 'Submit Quick Idea')}</span>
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

        {/* Filters + Selection Toolbar */}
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
                placeholder={pickText(
                  lang,
                  'ابحث بالاسم أو الرقم أو المجال...',
                  'Search title, code, or domain...'
                )}
                aria-label={pickText(lang, 'ابحث في الأفكار', 'Search ideas')}
                className={`w-full ${
                  isEn ? 'pl-9 pr-3' : 'pr-9 pl-3'
                } py-2 rounded-lg bg-[#14141A] border border-white/[0.1] text-sm text-white placeholder:text-zinc-500 focus:border-[#630404]`}
              />
            </div>
          </div>

          {/* Selection Controls Bar */}
          {visibleIdeas.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface)]">
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={allVisibleSelected ? handleClearSelection : handleSelectAllVisible}
                  className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-[var(--border)] hover:border-[#630404] text-xs font-extrabold text-[var(--text)] transition-colors cursor-pointer"
                >
                  {allVisibleSelected ? (
                    <CheckSquare className="w-4 h-4 text-[#630404] dark:text-red-300" />
                  ) : (
                    <Square className="w-4 h-4 opacity-70" />
                  )}
                  <span>
                    {allVisibleSelected
                      ? pickText(lang, 'إلغاء تحديد الكل', 'Deselect All')
                      : pickText(lang, 'تحديد الكل', 'Select All')}
                  </span>
                </button>
                {selectedIds.size > 0 && (
                  <button
                    type="button"
                    onClick={handleClearSelection}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold text-[#8A0B0B] dark:text-red-300 hover:underline cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>{pickText(lang, 'إلغاء التحديد', 'Clear Selection')}</span>
                  </button>
                )}
                <span className="text-xs font-semibold text-[var(--text)] opacity-70 tabular-nums">
                  {pickText(
                    lang,
                    `المحدد: ${selectedIds.size} من ${visibleIdeas.length}`,
                    `Selected: ${selectedIds.size} of ${visibleIdeas.length}`
                  )}
                </span>
              </div>

              {selectedIds.size > 0 && (
                <button
                  type="button"
                  onClick={handlePrintSelected}
                  className="sagb-btn-red sagb-btn-sheen inline-flex items-center gap-2 px-4 py-1.5 rounded-lg text-xs font-extrabold cursor-pointer whitespace-nowrap"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>
                    {pickText(
                      lang,
                      `طباعة المحدد (PDF) · ${selectedIds.size}`,
                      `Print Selected (PDF) · ${selectedIds.size}`
                    )}
                  </span>
                </button>
              )}
            </div>
          )}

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
                    'يمكن لقائد قسم الأفكار أو الأدمن حفظ الأفكار المميزة من تبويب «جميع الأفكار».',
                    'The Ideas head or an admin can bookmark standout ideas from the All Ideas tab.'
                  )
                : pickText(
                    lang,
                    'كن أول من يقدم فكرة جديدة أو عدّل معايير البحث والتصفية.',
                    'Be the first to submit a quick idea or adjust your filters.'
                  )}
            </p>
            {activeTab === 'feed' && canEditIdeas && (
              <button
                type="button"
                onClick={() => setSuggestOpen(true)}
                className="sagb-btn-red sagb-btn-sheen sagb-cta-glow sagb-act-add inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-extrabold cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>{pickText(lang, 'تقديم فكرة سريعة', 'Submit Quick Idea')}</span>
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            {visibleIdeas.map((idea) => {
              const catMeta = getIdeaCategoryMeta(idea.category);
              const statusMeta = IDEA_STATUS_META[idea.status];
              const isFeatured = Boolean(idea.isFeatured);
              const isSelected = selectedIds.has(idea.id);
              const ideaCode = formatIdeaShortCode(idea.id);
              const parsedQuick = parseQuickIdeaDetails(idea);
              const meta = parsedQuick.meta;
              const domainMeta = meta ? getIdeaDomainMeta(meta.domain) : null;
              const evalData =
                idea.adminEvaluation || parseAdminEvaluationFromFeedback(idea.feedback, idea.id);
              const decisionMeta = evalData ? getIdeaDecisionMeta(evalData.decision) : null;
              const gradeMeta = evalData ? getEvaluationGradeLabel(evalData.totalScore) : null;
              const showContact = Boolean(
                meta?.contactHandle &&
                  (canViewSensitiveDetails || currentUser?.uid === idea.authorId)
              );

              return (
                <article
                  key={idea.id}
                  className={`sagb-panel rounded-xl p-5 sm:p-6 transition-all ${
                    isSelected
                      ? 'ring-2 ring-[#630404] border-[#630404]'
                      : isFeatured
                      ? 'border-amber-500/40'
                      : ''
                  }`}
                >
                  {/* Card Header: Selection Checkbox, Author, Domain/Category, Ref Code, Status */}
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 mb-4 pb-3 border-b border-white/[0.06]">
                    <div className="flex items-start gap-3 min-w-0">
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={isSelected}
                        aria-label={pickText(
                          lang,
                          `تحديد فكرة ${idea.title} للطباعة`,
                          `Select idea ${idea.title} for print`
                        )}
                        onClick={() => toggleSelectIdea(idea.id)}
                        className={`mt-1 w-5 h-5 rounded-md border-2 flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                          isSelected
                            ? 'bg-[#630404] border-[#630404] text-white'
                            : 'border-[var(--border)] bg-transparent hover:border-[#630404]'
                        }`}
                      >
                        {isSelected && <Check className="w-3.5 h-3.5 text-white stroke-[3]" />}
                      </button>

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
                                <span className="text-sm font-extrabold text-white whitespace-normal break-words">
                                  {meta?.submitterName || idea.authorName}
                                </span>
                                <span className="font-mono text-[10px] font-extrabold px-2 py-0.5 rounded border border-[var(--border)] bg-[var(--hover-bg)] text-[var(--text)]">
                                  {ideaCode}
                                </span>
                                {domainMeta ? (
                                  <span
                                    className={`px-2.5 py-0.5 rounded-md border text-[11px] font-bold whitespace-nowrap ${domainMeta.badgeClass}`}
                                  >
                                    {domainMeta.label}
                                  </span>
                                ) : (
                                  <span
                                    className={`px-2.5 py-0.5 rounded-md border text-[11px] font-bold whitespace-nowrap ${catMeta.bgClass} ${catMeta.borderClass} ${catMeta.textClass}`}
                                  >
                                    {ideaCategoryLabel(idea.category, lang, catMeta.label)}
                                  </span>
                                )}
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
                                <span>{meta?.submittedDate || formatPortalDateTime(idea.createdAt, lang)}</span>
                                {showContact && meta && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span className="inline-flex items-center gap-1 font-bold text-[var(--text)]">
                                      <MessageCircle className="w-3 h-3 text-[#630404] dark:text-red-300" />
                                      <span>
                                        {getIdeaContactChannelLabel(meta.contactChannel)}:{' '}
                                        {meta.contactHandle}
                                      </span>
                                    </span>
                                  </>
                                )}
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
                      {decisionMeta ? (
                        <span
                          className={`px-2.5 py-1 rounded-md border text-[11px] font-extrabold whitespace-nowrap ${decisionMeta.badgeClass}`}
                        >
                          {decisionMeta.label}
                        </span>
                      ) : (
                        <span
                          className={`px-2.5 py-1 rounded-md border text-[11px] font-bold whitespace-nowrap ${statusMeta.borderClass} ${statusMeta.textClass}`}
                        >
                          {ideaStatusLabel(idea.status, lang)}
                        </span>
                      )}

                      {canViewSensitiveDetails && evalData && (
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border text-[11px] font-extrabold tabular-nums whitespace-nowrap ${
                            gradeMeta?.badgeClass || 'border-[#630404]/40 text-[#8A0B0B]'
                          }`}
                        >
                          <Award className="w-3.5 h-3.5" />
                          <span>
                            {evalData.totalScore}/{IDEA_MAX_EVAL_SCORE}
                          </span>
                        </span>
                      )}

                      {/* Exact RTL Order: تعديل → حفظ ضمن أبرز الأفكار → حذف */}
                      {(canReviewIdeas ||
                        (idea.authorId === currentUser?.uid && canEditIdeas)) && (
                        <button
                          type="button"
                          title={pickText(lang, 'تعديل الفكرة', 'Edit idea')}
                          aria-label={pickText(lang, `تعديل فكرة ${idea.title}`, `Edit idea ${idea.title}`)}
                          onClick={() => setEditTargetIdea(idea)}
                          className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] hover:border-[#630404] hover:text-[#630404] dark:hover:text-red-300 transition-colors cursor-pointer shrink-0"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                      )}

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

                      {isAdmin && (
                        <button
                          type="button"
                          title={pickText(lang, 'حذف الفكرة', 'Delete idea')}
                          aria-label={pickText(lang, `حذف فكرة ${idea.title}`, `Delete idea ${idea.title}`)}
                          onClick={() => setDeleteTargetIdea(idea)}
                          className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-[#630404]/40 bg-[#630404]/10 text-[#8A0B0B] dark:text-red-300 hover:bg-[#630404] hover:text-white transition-colors cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Body: Title + Clean Structured Details */}
                  <div className="space-y-3">
                    <h3 className="text-lg font-extrabold text-white leading-snug">{idea.title}</h3>
                    <p className="text-sm text-zinc-300 leading-relaxed whitespace-pre-line">
                      {parsedQuick.cleanDescription}
                    </p>

                    {parsedQuick.goalAndAudience && (
                      <div className="flex items-start gap-2 text-xs text-zinc-300">
                        <Target className="w-3.5 h-3.5 text-[#630404] dark:text-red-300 shrink-0 mt-0.5" />
                        <span>
                          <span className="font-extrabold text-white">الهدف والفئة المستهدفة: </span>
                          {parsedQuick.goalAndAudience}
                        </span>
                      </div>
                    )}

                    {meta && (
                      <div className="grid sm:grid-cols-2 gap-2.5 pt-1 text-xs">
                        {meta.executionSummary && (
                          <div className="p-2.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--hover-bg)]">
                            <div className="inline-flex items-center gap-1.5 font-extrabold text-[var(--text)] mb-1">
                              <Wrench className="w-3.5 h-3.5 text-[#630404] dark:text-red-300" />
                              <span>طريقة التنفيذ</span>
                            </div>
                            <p className="text-[var(--text)] opacity-85 leading-relaxed">
                              {meta.executionSummary}
                            </p>
                          </div>
                        )}
                        {meta.uniqueValue && (
                          <div className="p-2.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--hover-bg)]">
                            <div className="inline-flex items-center gap-1.5 font-extrabold text-[var(--text)] mb-1">
                              <Sparkles className="w-3.5 h-3.5 text-[#630404] dark:text-red-300" />
                              <span>القيمة المضافة</span>
                            </div>
                            <p className="text-[var(--text)] opacity-85 leading-relaxed">
                              {meta.uniqueValue}
                            </p>
                          </div>
                        )}
                      </div>
                    )}

                    {meta && (meta.requirements.length > 0 || meta.estimatedDuration || meta.attachmentsOrNotes) && (
                      <div className="flex flex-wrap items-center gap-2 text-[11px]">
                        {meta.estimatedDuration && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[var(--border)] bg-[var(--surface)] font-bold text-[var(--text)]">
                            <Clock className="w-3 h-3 text-[#630404] dark:text-red-300" />
                            <span>المدة: {meta.estimatedDuration}</span>
                          </span>
                        )}
                        {meta.requirements.map((reqId) => (
                          <span
                            key={reqId}
                            className="px-2 py-1 rounded-md border border-[#630404]/35 bg-[#630404]/10 font-bold text-[var(--text)]"
                          >
                            {getIdeaRequirementLabel(reqId)}
                          </span>
                        ))}
                        {meta.attachmentsOrNotes && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[var(--border)] bg-[var(--surface)] font-semibold text-[var(--text)] break-all">
                            <Link2 className="w-3 h-3 text-[#630404] dark:text-red-300 shrink-0" />
                            <span>{meta.attachmentsOrNotes}</span>
                          </span>
                        )}
                      </div>
                    )}

                    {/* Administrative Evaluation Summary — Permission-Gated */}
                    {canViewSensitiveDetails && evalData && (
                      <div className="p-3 rounded-xl border border-[#C9A962]/45 bg-[#FBF8F1]/8 space-y-1.5 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-extrabold text-[var(--text)]">
                            التقييم الإداري: {evalData.totalScore}/{IDEA_MAX_EVAL_SCORE}
                            {decisionMeta ? ` — ${decisionMeta.label}` : ''}
                          </span>
                          {evalData.reviewerName && (
                            <span className="text-[11px] font-semibold text-[var(--text)] opacity-70">
                              المراجع: {evalData.reviewerName} · {evalData.reviewDate || '—'}
                            </span>
                          )}
                        </div>
                        {evalData.decisionRationale && (
                          <p className="text-[var(--text)] opacity-85 leading-relaxed">
                            <span className="font-bold">مبررات القرار: </span>
                            {evalData.decisionRationale}
                          </p>
                        )}
                      </div>
                    )}

                    {canViewSensitiveDetails && idea.feedback && !evalData && (
                      <div className="p-3 rounded-lg bg-[#0F0F13] border border-white/[0.08] text-xs text-zinc-300">
                        <span className="font-bold text-white">
                          {pickText(lang, 'ملاحظات الإدارة', 'Review notes')}
                          {idea.reviewedBy ? ` (${idea.reviewedBy})` : ''}:{' '}
                        </span>
                        {idea.feedback}
                      </div>
                    )}
                  </div>

                  {/* Interactive 1–10 Community Rating Bar */}
                  <IdeaRatingBar
                    idea={idea}
                    myScore={myIdeaVotes[idea.id]}
                    disabled={ratingBusyId === idea.id || !canEditIdeas}
                    onRate={(score) => handleRate(idea.id, score)}
                  />

                  {/* Separate Admin Evaluation & Single-Idea Print Actions */}
                  <div className="mt-3 pt-3 border-t border-white/[0.06] flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      {canReviewIdeas && (
                        <button
                          type="button"
                          onClick={() => setEvalTargetIdea(idea)}
                          className="sagb-btn-red sagb-btn-sheen inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-extrabold cursor-pointer"
                        >
                          <ClipboardCheck className="w-3.5 h-3.5" />
                          <span>
                            {evalData
                              ? pickText(lang, 'تعديل التقييم الإداري', 'Edit Admin Evaluation')
                              : pickText(lang, 'التقييم والمراجعة الإدارية', 'Admin Evaluation Form')}
                          </span>
                        </button>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => setPrintTargetIdeas([idea])}
                      className="sagb-btn-white inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-extrabold cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5 text-[#630404]" />
                      <span>{pickText(lang, 'طباعة PDF', 'Print PDF')}</span>
                    </button>
                  </div>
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

      {/* Floating Batch Print Action Bar */}
      <AnimatePresence>
        {selectedIds.size > 0 && !isPrintingAny && (
          <motion.div
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 24 }}
            transition={{ type: 'spring', stiffness: 420, damping: 32 }}
            dir={isEn ? 'ltr' : 'rtl'}
            className="no-print fixed bottom-5 left-1/2 -translate-x-1/2 z-40 w-[calc(100%-1.5rem)] max-w-xl"
          >
            <div
              data-theme-static="dark"
              className="px-4 py-3 rounded-2xl border-2 border-[#630404] bg-[#0F0F13]/95 text-white backdrop-blur-md shadow-2xl flex flex-wrap items-center justify-between gap-3"
            >
              <div className="flex items-center gap-2.5">
                <span className="w-8 h-8 rounded-xl bg-[#630404] text-white font-extrabold text-sm flex items-center justify-center tabular-nums">
                  {selectedIds.size}
                </span>
                <span className="text-sm font-extrabold">
                  {pickText(
                    lang,
                    `تم تحديد ${selectedIds.size} فكرة للطباعة`,
                    `${selectedIds.size} idea(s) selected`
                  )}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleClearSelection}
                  className="px-3 py-2 rounded-xl border border-white/[0.14] text-xs font-bold text-white hover:bg-white/10 transition-colors cursor-pointer"
                >
                  {pickText(lang, 'إلغاء', 'Clear')}
                </button>
                <button
                  type="button"
                  onClick={handlePrintSelected}
                  className="sagb-btn-red sagb-btn-sheen sagb-cta-glow inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-extrabold cursor-pointer whitespace-nowrap"
                >
                  <Printer className="w-4 h-4" />
                  <span>{pickText(lang, 'طباعة المحدد (PDF)', 'Print Selected (PDF)')}</span>
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Form 1: Standalone Quick Idea Submission Form */}
      <SuggestIdeaModal
        open={suggestOpen}
        defaultSubmitterName={currentUser?.displayName || ''}
        onClose={() => setSuggestOpen(false)}
        onSubmit={handleSuggestSubmit}
      />

      {/* Form 2: Standalone Administrative Evaluation & Review Form */}
      {canReviewIdeas && (
        <IdeaEvaluationModal
          idea={evalTargetIdea}
          defaultReviewerName={currentUser?.displayName || ''}
          onClose={() => setEvalTargetIdea(null)}
          onSave={(ideaId, status, feedback) => reviewIdea(ideaId, status, feedback)}
          onPrintIdea={(idea) => {
            setEvalTargetIdea(null);
            setPrintTargetIdeas([idea]);
          }}
        />
      )}

      {/* Edit Idea Modal (Admin / Manager / Author on own idea) */}
      <EditIdeaModal
        idea={editTargetIdea}
        canManageReview={canReviewIdeas}
        onClose={() => setEditTargetIdea(null)}
        onSave={(ideaId, payload) => updateIdea(ideaId, payload)}
      />

      {/* Admin Delete Confirmation Dialog */}
      <AnimatePresence>
        {deleteTargetIdea && isAdmin && (
          <div
            dir={isEn ? 'ltr' : 'rtl'}
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="delete-idea-title"
            className="fixed inset-0 z-50 flex items-center justify-center p-4 no-print"
          >
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => {
                if (!deleteBusy) setDeleteTargetIdea(null);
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
                  <h3 id="delete-idea-title" className="text-base font-extrabold text-[var(--text)]">
                    {pickText(lang, 'تأكيد حذف الفكرة', 'Confirm Idea Deletion')}
                  </h3>
                  <p className="text-xs text-[var(--text)] opacity-75 mt-1 leading-relaxed">
                    {pickText(
                      lang,
                      `هل أنت متأكد من حذف "${deleteTargetIdea.title}" نهائياً؟ لا يمكن التراجع عن هذا الإجراء.`,
                      `Are you sure you want to permanently delete "${deleteTargetIdea.title}"? This action cannot be undone.`
                    )}
                  </p>
                </div>
              </div>
              <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-[var(--border-subtle)]">
                <button
                  type="button"
                  disabled={deleteBusy}
                  onClick={() => setDeleteTargetIdea(null)}
                  className="sagb-btn-white px-4 py-2 rounded-xl text-sm font-bold cursor-pointer disabled:opacity-40"
                >
                  {pickText(lang, 'إلغاء', 'Cancel')}
                </button>
                <button
                  type="button"
                  disabled={deleteBusy}
                  onClick={() => {
                    if (deleteBusy) return;
                    setDeleteBusy(true);
                    void deleteIdea(deleteTargetIdea.id).then((ok) => {
                      setDeleteBusy(false);
                      if (ok) {
                        setSelectedIds((prev) => {
                          if (!prev.has(deleteTargetIdea.id)) return prev;
                          const next = new Set(prev);
                          next.delete(deleteTargetIdea.id);
                          return next;
                        });
                        setDeleteTargetIdea(null);
                      }
                    });
                  }}
                  className="sagb-btn-red px-5 py-2 rounded-xl text-sm font-extrabold cursor-pointer disabled:opacity-60 inline-flex items-center gap-2"
                >
                  {deleteBusy && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>{pickText(lang, 'حذف نهائي', 'Delete')}</span>
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Selected Ideas RTL Print/PDF Modal */}
      {printTargetIdeas && printTargetIdeas.length > 0 && (
        <SelectedIdeasPrintModal
          ideas={printTargetIdeas}
          canViewSensitiveDetails={canViewSensitiveDetails}
          exportedBy={currentUser?.displayName || pickText(lang, 'الإدارة', 'Management')}
          onClose={() => setPrintTargetIdeas(null)}
        />
      )}

      {/* Existing Featured Ideas Summary PDF Modal */}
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
