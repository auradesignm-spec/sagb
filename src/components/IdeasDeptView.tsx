import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  Archive,
  Award,
  BookmarkCheck,
  BookmarkPlus,
  Calendar,
  Check,
  ClipboardCheck,
  Clock,
  FileDown,
  FileEdit,
  Lightbulb,
  Link2,
  Loader2,
  Pencil,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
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
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { auth, db } from '../lib/firebase';
import {
  getIdeaCategoryMeta,
  getIdeaDecisionMeta,
  getIdeaDomainMeta,
  getIdeaRequirementLabel,
  IDEA_CATEGORIES,
  IDEA_MAX_EVAL_SCORE,
  IDEA_STATUS_META,
  normalizeIdeaCategory,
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
  generateSafeId,
  isAdminUser,
  isDepartmentHead,
} from '../lib/rbac';
import {
  diagnoseSendError,
  draftToIdeaPayload,
  hasDraftContent,
  isDraftPublishable,
  loadLocalIdeaDrafts,
  mapIdeaDraftDoc,
  mergeIdeaDrafts,
  saveLocalIdeaDrafts,
} from '../lib/ideaDrafts';
import type { IdeaCategoryId, IdeaDraft, IdeaSubmission } from '../types/sagb';
import { isIdeaHallOfFame } from '../lib/gamification';
import {
  createIdeaHandoffSnapshot,
  MAX_HANDOFF_IDEAS,
  saveIdeaHandoffSnapshot,
} from '../lib/ideaHandoffs';
import { buildMemberByUidMap } from '../lib/memberIdentity';
import { notifyTelegramEvent } from '../lib/transactionalEmail';
import {
  canOfficiallyEvaluateIdea,
  getReviewerRoleMeta,
  resolveEffectiveReviewerRole,
} from '../lib/ideaCommittee';
import {
  canAccessIdeaTrash,
  canArchiveIdea,
  canPermanentlyDeleteIdea,
  filterActiveIdeas,
} from '../lib/ideaArchive';
import { ActiveChallengeBanner } from './ActiveChallengeBanner';
import { AccessLockedView } from './AccessLockedView';
import { AvatarWithFlame } from './AvatarWithFlame';
import { EditIdeaModal } from './EditIdeaModal';
import { IdeaCommitteePanel } from './IdeaCommitteePanel';
import { IdeaEvaluationModal } from './IdeaEvaluationModal';
import { MaroonBadgeStrip } from './MemberIdentityRow';
import { IdeasPdfModal, MAX_PDF_EXPORT_ITEMS } from './IdeasPdfModal';
import { SelectedIdeasPrintModal } from './SelectedIdeasPrintReport';
import {
  SuggestIdeaModal,
  type IdeaDraftSaveInput,
  type QuickIdeaFormSubmitPayload,
} from './SuggestIdeaModal';

type ViewTab = 'feed' | 'featured' | 'drafts' | 'archive';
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
    sessionMode,
    members,
    ideas,
    ideasHasMore,
    ideasLoadingMore,
    featuredIdeas,
    featuredLoaded,
    featuredLoading,
    archivedIdeas,
    archivedLoaded,
    archivedLoading,
    myIdeaVotes,
    submitIdea,
    loadMoreIdeas,
    loadFeaturedIdeas,
    loadArchivedIdeas,
    rateIdea,
    toggleFeatureIdea,
    reviewIdea,
    updateIdea,
    archiveIdea,
    restoreIdea,
    deleteIdea,
    showToast,
    engagementConfig,
    ideaReviewCommittee,
    saveIdeaReviewCommittee,
    trackIdeaHandoffRollup,
  } = usePortal();

  const currentUid = currentUser?.uid || '';
  const memberByUid = useMemo(() => buildMemberByUidMap(members), [members]);

  const [activeTab, setActiveTab] = useState<ViewTab>('feed');
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const debouncedSearch = useDebouncedValue(searchQuery, 250);
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const [drafts, setDrafts] = useState<IdeaDraft[]>([]);
  const [draftsLoading, setDraftsLoading] = useState(false);
  const [draftsSyncedAt, setDraftsSyncedAt] = useState<string | null>(null);
  const [editingDraft, setEditingDraft] = useState<IdeaDraft | null>(null);
  const [publishingDraftId, setPublishingDraftId] = useState<string | null>(null);
  const [deletingDraftId, setDeletingDraftId] = useState<string | null>(null);
  const [draftPublishErrors, setDraftPublishErrors] = useState<
    Record<string, { code: string; message: string; status: number | null }>
  >({});

  const [suggestOpen, setSuggestOpen] = useState(false);
  const [pdfOpen, setPdfOpen] = useState(false);
  const [evalTargetIdea, setEvalTargetIdea] = useState<IdeaSubmission | null>(null);
  const [editTargetIdea, setEditTargetIdea] = useState<IdeaSubmission | null>(null);
  const [archiveTargetIdea, setArchiveTargetIdea] = useState<IdeaSubmission | null>(null);
  const [archiveBusy, setArchiveBusy] = useState(false);
  const [restoreBusyId, setRestoreBusyId] = useState<string | null>(null);
  const [hardDeleteTarget, setHardDeleteTarget] = useState<IdeaSubmission | null>(null);
  const [hardDeleteStep, setHardDeleteStep] = useState<1 | 2>(1);
  const [hardDeleteAck, setHardDeleteAck] = useState(false);
  const [hardDeleteBusy, setHardDeleteBusy] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [printTargetIdeas, setPrintTargetIdeas] = useState<IdeaSubmission[] | null>(null);
  const [ratingBusyId, setRatingBusyId] = useState<string | null>(null);
  const [featureBusyId, setFeatureBusyId] = useState<string | null>(null);

  const lang = useLang();
  const isEn = lang === 'en';
  const hasAccess = canAccessDepartment(currentUser, 'ideas');

  // Hydrate drafts from localStorage (+ migrate legacy sagb_idea_draft_v2 if present) and sync with Firestore
  useEffect(() => {
    if (!hasAccess || !currentUid) {
      setDrafts([]);
      return;
    }

    let localBackup = loadLocalIdeaDrafts(currentUid);

    if (typeof window !== 'undefined') {
      try {
        const legacyRaw = window.localStorage.getItem('sagb_idea_draft_v2');
        if (legacyRaw) {
          const parsed = JSON.parse(legacyRaw) as Record<string, unknown>;
          const mappedLegacy = mapIdeaDraftDoc(
            generateSafeId('draft'),
            {
              ...parsed,
              authorId: currentUid,
              goal: typeof parsed.goalAndAudience === 'string' ? parsed.goalAndAudience : '',
              updatedAt: new Date().toISOString(),
              createdAt: new Date().toISOString(),
            },
            false
          );
          if (hasDraftContent(mappedLegacy)) {
            localBackup = [mappedLegacy, ...localBackup];
            saveLocalIdeaDrafts(currentUid, localBackup);
          }
          window.localStorage.removeItem('sagb_idea_draft_v2');
        }
      } catch {
        // Ignore malformed legacy draft
      }
    }

    setDrafts(localBackup);

    if (sessionMode !== 'firebase') {
      return;
    }

    let cancelled = false;
    setDraftsLoading(true);
    void (async () => {
      try {
        const draftsQuery = query(
          collection(db, 'idea_drafts'),
          where('authorId', '==', currentUid),
          limit(40)
        );
        const snap = await getDocs(draftsQuery);
        if (cancelled) return;
        const remote = snap.docs.map((d) =>
          mapIdeaDraftDoc(d.id, d.data() as Record<string, unknown>, true)
        );
        const merged = mergeIdeaDrafts(remote, loadLocalIdeaDrafts(currentUid));
        setDrafts(merged);
        saveLocalIdeaDrafts(currentUid, merged);
        setDraftsSyncedAt(new Date().toISOString());
      } catch {
        if (!cancelled) {
          setDrafts(loadLocalIdeaDrafts(currentUid));
        }
      } finally {
        if (!cancelled) {
          setDraftsLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [currentUid, hasAccess, sessionMode]);

  const isAdmin = isAdminUser(currentUser);
  const isHead = isDepartmentHead(currentUser, 'ideas');
  const canExport = canExportIdeasPdf(currentUser);
  const canEditIdeas = canCreateIdea(currentUser);
  const canManageIdeasNonEval = isAdmin || isHead;
  const canEvaluateOfficially = canOfficiallyEvaluateIdea(currentUser, ideaReviewCommittee);
  const canManageTrash = canAccessIdeaTrash(currentUser, ideaReviewCommittee);
  const canArchive = canArchiveIdea(currentUser, ideaReviewCommittee);
  const canHardDelete = canPermanentlyDeleteIdea(currentUser);
  const myReviewerRole = resolveEffectiveReviewerRole(currentUser, ideaReviewCommittee);
  const canReviewIdeas = canManageIdeasNonEval;
  const canViewSensitiveDetails = isAdmin || isHead || canEvaluateOfficially || canExport;

  useEffect(() => {
    if (hasAccess && activeTab === 'featured') {
      void loadFeaturedIdeas();
    }
  }, [activeTab, hasAccess, loadFeaturedIdeas]);

  useEffect(() => {
    if (hasAccess && canManageTrash && activeTab === 'archive') {
      void loadArchivedIdeas();
    } else if (activeTab === 'archive' && !canManageTrash) {
      setActiveTab('feed');
    }
  }, [activeTab, canManageTrash, hasAccess, loadArchivedIdeas]);

  const sourceList = useMemo(
    () => filterActiveIdeas(activeTab === 'featured' ? featuredIdeas : ideas),
    [activeTab, featuredIdeas, ideas]
  );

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

  const visibleArchivedIdeas = useMemo(() => {
    if (!canManageTrash) return [];
    const trimmed = debouncedSearch.trim().toLowerCase();
    return archivedIdeas.filter((idea) => {
      if (categoryFilter !== 'all') {
        const catMeta = getIdeaCategoryMeta(idea.category);
        if (idea.category !== categoryFilter && catMeta.label !== categoryFilter) {
          if (catMeta.id !== categoryFilter) return false;
        }
      }
      if (!trimmed) return true;
      const catLabel = getIdeaCategoryMeta(idea.category).label.toLowerCase();
      const shortCode = formatIdeaShortCode(idea.id).toLowerCase();
      const archivedByName = (idea.archivedByName || '').toLowerCase();
      return (
        idea.title.toLowerCase().includes(trimmed) ||
        catLabel.includes(trimmed) ||
        shortCode.includes(trimmed) ||
        idea.authorName.toLowerCase().includes(trimmed) ||
        archivedByName.includes(trimmed)
      );
    });
  }, [archivedIdeas, canManageTrash, categoryFilter, debouncedSearch]);

  const visibleDrafts = useMemo(() => {
    const trimmed = debouncedSearch.trim().toLowerCase();
    return drafts.filter((draft) => {
      if (categoryFilter !== 'all') {
        const normalized = normalizeIdeaCategory(draft.category);
        if (normalized !== categoryFilter) return false;
      }
      if (!trimmed) return true;
      const catLabel = draft.category ? getIdeaCategoryMeta(draft.category).label.toLowerCase() : '';
      const domainLabel = draft.domain ? getIdeaDomainMeta(draft.domain).label.toLowerCase() : '';
      return (
        draft.title.toLowerCase().includes(trimmed) ||
        draft.description.toLowerCase().includes(trimmed) ||
        draft.goal.toLowerCase().includes(trimmed) ||
        catLabel.includes(trimmed) ||
        domainLabel.includes(trimmed)
      );
    });
  }, [categoryFilter, debouncedSearch, drafts]);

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

  const handleSaveDraft = async (
    input: IdeaDraftSaveInput,
    opts?: { silent?: boolean }
  ): Promise<IdeaDraft | null> => {
    if (!currentUid) return null;
    const nowIso = new Date().toISOString();
    const targetId = input.id || generateSafeId('draft');
    const existingDraft = drafts.find((d) => d.id === targetId);
    const localRecord: IdeaDraft = {
      id: targetId,
      authorId: currentUid,
      title: input.title.trim().slice(0, 140),
      description: input.description.trim().slice(0, 2500),
      category: normalizeIdeaCategory(input.category),
      goal: (input.goal || '').trim().slice(0, 600),
      submitterName: (input.submitterName || '').trim().slice(0, 80),
      domain: input.domain || '',
      executionSummary: (input.executionSummary || '').trim().slice(0, 500),
      requirements: Array.isArray(input.requirements) ? input.requirements.slice(0, 7) : [],
      estimatedDuration: (input.estimatedDuration || '').trim().slice(0, 100),
      uniqueValue: (input.uniqueValue || '').trim().slice(0, 300),
      attachmentsOrNotes: (input.attachmentsOrNotes || '').trim().slice(0, 300),
      synced: false,
      createdAt: existingDraft?.createdAt || nowIso,
      updatedAt: nowIso,
    };

    setDrafts((prev) => {
      const nextLocal = [localRecord, ...prev.filter((d) => d.id !== targetId)];
      saveLocalIdeaDrafts(currentUid, nextLocal);
      return nextLocal;
    });

    if (sessionMode === 'firebase') {
      if (!auth.currentUser) {
        if (!opts?.silent) {
          showToast(
            pickText(
              lang,
              'تم حفظ المسودة محلياً لأن جلسة الدخول انتهت. أعد تسجيل الدخول للمزامنة السحابية.',
              'Draft saved locally because your session expired. Sign in again to sync.'
            ),
            'info'
          );
        }
        return localRecord;
      }

      const draftFields = {
        title: localRecord.title,
        description: localRecord.description,
        category: localRecord.category,
        goal: localRecord.goal,
        submitterName: localRecord.submitterName || '',
        domain: localRecord.domain || '',
        executionSummary: localRecord.executionSummary || '',
        requirements: localRecord.requirements || [],
        estimatedDuration: localRecord.estimatedDuration || '',
        uniqueValue: localRecord.uniqueValue || '',
        attachmentsOrNotes: localRecord.attachmentsOrNotes || '',
        updatedAt: serverTimestamp(),
      };

      try {
        const draftRef = doc(db, 'idea_drafts', targetId);
        if (existingDraft?.synced) {
          try {
            await updateDoc(draftRef, draftFields);
          } catch (updateErr) {
            if ((updateErr as { code?: string })?.code === 'not-found') {
              await setDoc(draftRef, {
                id: targetId,
                authorId: currentUid,
                ...draftFields,
                createdAt: serverTimestamp(),
              });
            } else {
              throw updateErr;
            }
          }
        } else {
          await setDoc(draftRef, {
            id: targetId,
            authorId: currentUid,
            ...draftFields,
            createdAt: serverTimestamp(),
          });
        }

        const syncedRecord: IdeaDraft = { ...localRecord, synced: true };
        setDrafts((prev) => {
          const updated = [syncedRecord, ...prev.filter((d) => d.id !== targetId)];
          saveLocalIdeaDrafts(currentUid, updated);
          return updated;
        });
        setDraftsSyncedAt(new Date().toISOString());
        if (!opts?.silent) {
          showToast(
            pickText(
              lang,
              'تم حفظ الفكرة في تبويب «المسودات» ومزامنتها سحابياً.',
              'Idea saved to Drafts tab and synced.'
            )
          );
        }
        return syncedRecord;
      } catch (err) {
        if (!opts?.silent) {
          showToast(diagnoseSendError(err, 'draft', lang), 'info');
        }
      }
    } else if (!opts?.silent) {
      showToast(pickText(lang, 'تم حفظ الفكرة في المسودات.', 'Idea saved to Drafts.'));
    }
    return localRecord;
  };

  const handleDeleteDraft = async (draftId: string) => {
    if (!currentUid || deletingDraftId) return;
    setDeletingDraftId(draftId);
    try {
      if (sessionMode === 'firebase' && auth.currentUser) {
        await deleteDoc(doc(db, 'idea_drafts', draftId)).catch(() => undefined);
      }
      setDrafts((prev) => {
        const next = prev.filter((d) => d.id !== draftId);
        saveLocalIdeaDrafts(currentUid, next);
        return next;
      });
      if (editingDraft?.id === draftId) {
        setEditingDraft(null);
      }
      showToast(pickText(lang, 'تم حذف المسودة.', 'Draft deleted.'));
    } finally {
      setDeletingDraftId(null);
    }
  };

  const handlePublishDraft = async (draft: IdeaDraft) => {
    if (!currentUid || publishingDraftId) return;
    if (!isDraftPublishable(draft)) {
      setEditingDraft(draft);
      setSuggestOpen(true);
      showToast(
        pickText(
          lang,
          'أكمل الحقول المطلوبة (العنوان، التصنيف، الشرح) قبل الإرسال لجميع الأعضاء.',
          'Complete the required fields before publishing to all members.'
        ),
        'info'
      );
      return;
    }

    setPublishingDraftId(draft.id);
    try {
      const base = draftToIdeaPayload(draft);
      let descriptionToPublish = base.description;
      let goalToPublish = base.goal;
      if (
        draft.domain &&
        draft.executionSummary &&
        Array.isArray(draft.requirements) &&
        draft.requirements.length > 0 &&
        draft.estimatedDuration &&
        draft.uniqueValue
      ) {
        const packed = packQuickIdeaFields({
          submitterName: draft.submitterName || currentUser?.displayName || 'عضو ساجب',
          submittedDate: new Date().toISOString().slice(0, 10),
          domain: draft.domain,
          description: base.description,
          goalAndAudience: base.goal,
          executionSummary: draft.executionSummary,
          requirements: draft.requirements,
          estimatedDuration: draft.estimatedDuration,
          uniqueValue: draft.uniqueValue,
          attachmentsOrNotes: draft.attachmentsOrNotes || '',
        });
        descriptionToPublish = packed.description;
        goalToPublish = packed.goal;
      }

      const ok = await submitIdea(
        {
          title: base.title,
          category: base.category,
          description: descriptionToPublish,
          goal: goalToPublish,
        },
        {
          onError: (details) => {
            console.error('[handlePublishDraft] Failed publishing draft to /ideas', {
              draftId: draft.id,
              synced: draft.synced,
              authorId: currentUid,
              code: details.code,
              message: details.message,
              status: details.status,
              category: base.category,
              titleLen: base.title.length,
              descLen: descriptionToPublish.length,
              goalLen: goalToPublish.length,
            });
            setDraftPublishErrors((prev) => ({ ...prev, [draft.id]: details }));
          },
        }
      );

      if (ok) {
        setDraftPublishErrors((prev) => {
          if (!prev[draft.id]) return prev;
          const next = { ...prev };
          delete next[draft.id];
          return next;
        });
        if (sessionMode === 'firebase' && auth.currentUser) {
          await deleteDoc(doc(db, 'idea_drafts', draft.id)).catch(() => undefined);
        }
        setDrafts((prev) => {
          const next = prev.filter((d) => d.id !== draft.id);
          saveLocalIdeaDrafts(currentUid, next);
          return next;
        });
        if (editingDraft?.id === draft.id) {
          setEditingDraft(null);
        }
        setActiveTab('feed');
      }
    } finally {
      setPublishingDraftId(null);
    }
  };

  const handleSuggestSubmit = async (
    payload: QuickIdeaFormSubmitPayload
  ): Promise<boolean> => {
    const packed = packQuickIdeaFields({
      submitterName: payload.submitterName,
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
    const ok = await submitIdea({
      title: payload.title,
      category: payload.category,
      description: packed.description,
      goal: packed.goal,
    });
    if (ok && payload.draftId) {
      if (sessionMode === 'firebase' && auth.currentUser) {
        await deleteDoc(doc(db, 'idea_drafts', payload.draftId)).catch(() => undefined);
      }
      setDrafts((prev) => {
        const next = prev.filter((d) => d.id !== payload.draftId);
        if (currentUid) saveLocalIdeaDrafts(currentUid, next);
        return next;
      });
      setEditingDraft(null);
      setActiveTab('feed');
    }
    return ok;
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
            {canReviewIdeas && activeTab !== 'archive' && (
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
                  const titlesList = snapshot.items
                    .slice(0, 8)
                    .map((item, idx) => `${idx + 1}. ${item.title}`)
                    .join('\n');
                  const extraCount =
                    snapshot.items.length > 8
                      ? `\n... و${snapshot.items.length - 8} فكرة أخرى`
                      : '';
                  void notifyTelegramEvent({
                    eventType: 'ideas_handed_off',
                    entityId: snapshot.id,
                    title: `تحويل ${snapshot.items.length} فكرة إلى صندوق التخطيط`,
                    messageText: `${titlesList}${extraCount}`.slice(0, 1100),
                  });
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
                onClick={() => {
                  setEditingDraft(null);
                  setSuggestOpen(true);
                }}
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

        {/* Official 3-Member Idea Review Committee Panel */}
        <IdeaCommitteePanel
          committee={ideaReviewCommittee}
          members={members}
          ideas={ideas}
          editable={isAdmin}
          compact
          onSave={isAdmin ? saveIdeaReviewCommittee : undefined}
        />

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
            <button
              type="button"
              onClick={() => setActiveTab('drafts')}
              className={`sagb-act-pop inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-bold cursor-pointer border ${
                activeTab === 'drafts'
                  ? 'sagb-btn-red border-[#630404] text-white'
                  : 'bg-[#0F0F13] border-white/[0.08] text-[#A1A1AA] hover:text-white'
              }`}
            >
              <FileEdit className="w-4 h-4" />
              <span>{pickText(lang, 'المسودات', 'Drafts')}</span>
              {drafts.length > 0 && (
                <span
                  className={`font-mono text-[11px] font-bold px-1.5 py-0.5 rounded tabular-nums ${
                    activeTab === 'drafts'
                      ? 'bg-black/30 text-white'
                      : 'bg-[var(--hover-bg)] text-[var(--text)]'
                  }`}
                >
                  {drafts.length}
                </span>
              )}
            </button>
            {canManageTrash && (
              <button
                type="button"
                onClick={() => setActiveTab('archive')}
                className={`sagb-act-pop inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-bold cursor-pointer border ${
                  activeTab === 'archive'
                    ? 'sagb-btn-red border-[#630404] text-white'
                    : 'bg-[#0F0F13] border-white/[0.08] text-[#A1A1AA] hover:text-white'
                }`}
              >
                <Archive className="w-4 h-4" />
                <span>{pickText(lang, 'سلة المحذوفات', 'Archive / Trash')}</span>
                {archivedLoaded && archivedIdeas.length > 0 && (
                  <span
                    className={`font-mono text-[11px] font-bold px-1.5 py-0.5 rounded tabular-nums ${
                      activeTab === 'archive'
                        ? 'bg-black/30 text-white'
                        : 'bg-[var(--hover-bg)] text-[var(--text)]'
                    }`}
                  >
                    {archivedIdeas.length}
                  </span>
                )}
              </button>
            )}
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
          {activeTab === 'archive' && canManageTrash && (
            <button
              type="button"
              disabled={archivedLoading}
              onClick={() => void loadArchivedIdeas(true)}
              className="sagb-act-spin inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0F0F13] border border-white/[0.1] text-xs font-semibold text-zinc-300 hover:text-white transition-colors cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${archivedLoading ? 'animate-spin' : ''}`} />
              <span>{pickText(lang, 'تحديث الأرشيف', 'Refresh Archive')}</span>
            </button>
          )}
          {activeTab === 'drafts' && draftsSyncedAt && (
            <span className="text-[11px] font-semibold text-zinc-400">
              {pickText(lang, 'محفوظة تلقائياً ومتزامنة', 'Auto-saved & synced')}
            </span>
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
          {activeTab !== 'drafts' && activeTab !== 'archive' && visibleIdeas.length > 0 && (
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

        {/* Drafts List vs Published Ideas List */}
        {activeTab === 'drafts' ? (
          draftsLoading && drafts.length === 0 ? (
            <div className="sagb-panel rounded-xl p-12 text-center">
              <Loader2 className="w-7 h-7 mx-auto mb-3 text-[#630404] animate-spin" />
              <p className="text-sm text-[#A1A1AA]">
                {pickText(lang, 'جارٍ تحميل مسوداتك...', 'Loading your drafts...')}
              </p>
            </div>
          ) : visibleDrafts.length === 0 ? (
            <div className="sagb-panel rounded-xl p-12 text-center">
              <FileEdit className="w-8 h-8 mx-auto mb-3 text-zinc-600" />
              <p className="text-base font-bold text-white mb-1">
                {pickText(lang, 'لا توجد مسودات محفوظة حالياً', 'No saved drafts yet')}
              </p>
              <p className="text-sm text-[#A1A1AA] mb-5">
                {pickText(
                  lang,
                  'أي فكرة تحفظها كمسودة أو تغلقها قبل الإرسال ستظهر هنا تلقائياً لتعديلها أو إرسالها لاحقاً.',
                  'Any idea saved as a draft or closed before sending appears here automatically.'
                )}
              </p>
              {canEditIdeas && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingDraft(null);
                    setSuggestOpen(true);
                  }}
                  className="sagb-btn-red sagb-btn-sheen sagb-cta-glow sagb-act-add inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-extrabold cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>{pickText(lang, 'إنشاء فكرة أو مسودة', 'Create Idea or Draft')}</span>
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              {visibleDrafts.map((draft) => {
                const catMeta = draft.category ? getIdeaCategoryMeta(draft.category) : null;
                const domainMeta = draft.domain ? getIdeaDomainMeta(draft.domain) : null;
                const ready = isDraftPublishable(draft);
                const isBusyPublish = publishingDraftId === draft.id;
                const isBusyDelete = deletingDraftId === draft.id;

                return (
                  <article
                    key={draft.id}
                    className="sagb-panel rounded-xl p-5 sm:p-6 border border-[#630404]/30 space-y-3"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-3 border-b border-white/[0.06]">
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-base sm:text-lg font-extrabold text-white break-words">
                            {draft.title || pickText(lang, 'مسودة بدون عنوان', 'Untitled draft')}
                          </h3>
                          {catMeta && (
                            <span
                              className={`px-2.5 py-0.5 rounded-md border text-[11px] font-bold whitespace-nowrap ${catMeta.bgClass} ${catMeta.borderClass} ${catMeta.textClass}`}
                            >
                              {ideaCategoryLabel(catMeta.id, lang, catMeta.label)}
                            </span>
                          )}
                          {domainMeta && (
                            <span
                              className={`px-2.5 py-0.5 rounded-md border text-[11px] font-bold whitespace-nowrap ${domainMeta.badgeClass}`}
                            >
                              {domainMeta.label}
                            </span>
                          )}
                          <span
                            className={`px-2 py-0.5 rounded-md border text-[11px] font-bold whitespace-nowrap ${
                              draft.synced
                                ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300'
                                : 'border-amber-500/35 bg-amber-500/10 text-amber-300'
                            }`}
                          >
                            {draft.synced
                              ? pickText(lang, 'متزامنة سحابياً', 'Cloud synced')
                              : pickText(lang, 'محفوظة محلياً', 'Saved locally')}
                          </span>
                        </div>
                        <p className="text-[11px] text-[#A1A1AA] tabular-nums">
                          {pickText(lang, 'آخر تعديل:', 'Last updated:')}{' '}
                          {formatPortalDateTime(draft.updatedAt, lang)}
                        </p>
                      </div>
                    </div>

                    {draft.description && (
                      <p className="text-sm text-zinc-300 leading-relaxed whitespace-pre-line line-clamp-3">
                        {draft.description}
                      </p>
                    )}

                    {draft.goal && (
                      <p className="text-xs text-zinc-400">
                        <span className="font-bold text-zinc-200">
                          {pickText(lang, 'الهدف: ', 'Goal: ')}
                        </span>
                        {draft.goal}
                      </p>
                    )}

                    {!ready && (
                      <p className="text-xs font-semibold text-amber-300">
                        {pickText(
                          lang,
                          'مسودة غير مكتملة — افتحها لإكمال الحقول المطلوبة قبل الإرسال لجميع الأعضاء.',
                          'Incomplete draft — open it to finish required fields before publishing.'
                        )}
                      </p>
                    )}

                    {draftPublishErrors[draft.id] && (
                      <div
                        role="alert"
                        className="rounded-xl border border-[#630404]/45 bg-[#630404]/10 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                      >
                        <div className="space-y-1 min-w-0">
                          <p className="text-xs font-extrabold text-[#8A0B0B] dark:text-red-300">
                            {pickText(
                              lang,
                              'تعذر النشر حالياً، فكرتك محفوظة محلياً ولن تضيع',
                              'Unable to publish right now. Your idea is saved locally and will not be lost.'
                            )}
                          </p>
                          <p
                            dir="ltr"
                            className="text-[11px] font-mono text-[var(--text)] opacity-75 break-words text-left"
                          >
                            [{draftPublishErrors[draft.id].code}]{' '}
                            {draftPublishErrors[draft.id].message}
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={isBusyPublish || isBusyDelete}
                          onClick={() => void handlePublishDraft(draft)}
                          className="shrink-0 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#630404]/50 bg-[#630404] text-white text-xs font-extrabold cursor-pointer disabled:opacity-50 touch-manipulation"
                        >
                          {isBusyPublish ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Send className="w-3.5 h-3.5" />
                          )}
                          <span>{pickText(lang, 'إعادة إرسال', 'Resend')}</span>
                        </button>
                      </div>
                    )}

                    <div className="pt-3 border-t border-white/[0.06] flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={isBusyPublish || isBusyDelete}
                        onClick={() => {
                          setEditingDraft(draft);
                          setSuggestOpen(true);
                        }}
                        className="sagb-btn-white inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-extrabold cursor-pointer disabled:opacity-50"
                      >
                        <Pencil className="w-3.5 h-3.5 text-[#630404]" />
                        <span>{pickText(lang, 'تعديل', 'Edit')}</span>
                      </button>

                      {canEditIdeas && (
                        <button
                          type="button"
                          disabled={isBusyPublish || isBusyDelete}
                          onClick={() => void handlePublishDraft(draft)}
                          className="sagb-btn-red sagb-btn-sheen inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-extrabold cursor-pointer disabled:opacity-50"
                        >
                          {isBusyPublish ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Send className="w-3.5 h-3.5" />
                          )}
                          <span>
                            {ready
                              ? pickText(lang, 'إرسال لجميع الأعضاء', 'Publish to All')
                              : pickText(lang, 'إكمال ونشر', 'Complete & Publish')}
                          </span>
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={isBusyPublish || isBusyDelete}
                        onClick={() => void handleDeleteDraft(draft.id)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#630404]/40 bg-[#630404]/10 text-[#8A0B0B] dark:text-red-300 hover:bg-[#630404] hover:text-white text-xs font-extrabold transition-colors cursor-pointer disabled:opacity-50"
                      >
                        {isBusyDelete ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="w-3.5 h-3.5" />
                        )}
                        <span>{pickText(lang, 'حذف', 'Delete')}</span>
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )
        ) : activeTab === 'archive' ? (
          archivedLoading && !archivedLoaded ? (
            <div className="sagb-panel rounded-xl p-12 text-center">
              <Loader2 className="w-7 h-7 mx-auto mb-3 text-[#630404] animate-spin" />
              <p className="text-sm text-[#A1A1AA]">
                {pickText(lang, 'جارٍ تحميل سلة المحذوفات والأرشيف...', 'Loading archived ideas...')}
              </p>
            </div>
          ) : visibleArchivedIdeas.length === 0 ? (
            <div className="sagb-panel rounded-xl p-12 text-center">
              <Archive className="w-8 h-8 mx-auto mb-3 text-zinc-600" />
              <p className="text-base font-bold text-white mb-1">
                {pickText(lang, 'سلة المحذوفات فارغة حالياً', 'The archive trash is empty')}
              </p>
              <p className="text-sm text-[#A1A1AA]">
                {pickText(
                  lang,
                  'الأفكار المنقولة إلى الأرشيف تظهر هنا ويمكن استرجاعها بكامل بياناتها وتقييماتها.',
                  'Archived ideas appear here and can be restored with all ratings and evaluations intact.'
                )}
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-start gap-2.5 px-4 py-3 rounded-xl border border-[#630404]/40 bg-[#630404]/10 text-xs text-zinc-200 leading-relaxed">
                <Archive className="w-4 h-4 text-[#B52A2A] shrink-0 mt-0.5" />
                <span>
                  {pickText(
                    lang,
                    'الأفكار الموجودة هنا مخفية تلقائياً من القائمة الرئيسية والبحث والتقارير وطباعة PDF. يمكنك استرجاع أي فكرة فوراً بكامل تقييماتها، أو حذفها نهائياً (الأدمن الأعلى فقط).',
                    'Ideas listed here are hidden from the main feed, search, reports, and default PDF/print views. Restore anytime with all ratings intact, or permanently delete (Global Admin only).'
                  )}
                </span>
              </div>

              {visibleArchivedIdeas.map((idea) => {
                const catMeta = getIdeaCategoryMeta(idea.category);
                const statusMeta = IDEA_STATUS_META[idea.status];
                const ideaCode = formatIdeaShortCode(idea.id);
                const evalData =
                  idea.adminEvaluation || parseAdminEvaluationFromFeedback(idea.feedback, idea.id);
                const avgScore =
                  typeof idea.ratingAvg === 'number' && Number.isFinite(idea.ratingAvg)
                    ? idea.ratingAvg.toFixed(1)
                    : '0.0';
                const voteCount = typeof idea.ratingCount === 'number' ? idea.ratingCount : 0;
                const isRestoring = restoreBusyId === idea.id;

                return (
                  <article
                    key={idea.id}
                    className="sagb-panel rounded-2xl p-5 space-y-3 border border-white/[0.08]"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-white/[0.08]">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#630404]/15 border border-[#630404]/40 text-[#8A0B0B] dark:text-red-300 text-[11px] font-extrabold">
                          <Archive className="w-3 h-3" />
                          <span>{pickText(lang, 'مؤرشفة', 'Archived')}</span>
                        </span>
                        <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded-md bg-[var(--hover-bg)] text-[var(--text)] border border-[var(--border-subtle)] tabular-nums">
                          {ideaCode}
                        </span>
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-bold ${catMeta.bgClass} ${catMeta.borderClass} ${catMeta.textClass}`}
                        >
                          {ideaCategoryLabel(catMeta.id, lang, catMeta.label)}
                        </span>
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-bold whitespace-nowrap ${statusMeta.borderClass} ${statusMeta.textClass}`}
                        >
                          {ideaStatusLabel(idea.status, lang)}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={isRestoring}
                          onClick={() => {
                            if (restoreBusyId) return;
                            setRestoreBusyId(idea.id);
                            void restoreIdea(idea.id).finally(() => {
                              setRestoreBusyId(null);
                            });
                          }}
                          className="sagb-btn-white inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-extrabold cursor-pointer disabled:opacity-50"
                        >
                          {isRestoring ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin text-[#5A0A0E]" />
                          ) : (
                            <RotateCcw className="w-3.5 h-3.5 text-[#5A0A0E]" />
                          )}
                          <span>{pickText(lang, 'استرجاع', 'Restore')}</span>
                        </button>

                        {canHardDelete && (
                          <button
                            type="button"
                            onClick={() => {
                              setHardDeleteTarget(idea);
                              setHardDeleteStep(1);
                              setHardDeleteAck(false);
                            }}
                            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border border-[#630404]/50 bg-[#630404]/15 text-[#8A0B0B] dark:text-red-300 hover:bg-[#630404] hover:text-white text-xs font-extrabold transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>{pickText(lang, 'حذف نهائي', 'Delete Permanently')}</span>
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <h3 className="text-base font-extrabold text-white">{idea.title}</h3>
                      <p className="text-xs text-zinc-400">
                        {pickText(lang, 'صاحب الفكرة:', 'Author:')}{' '}
                        <span className="font-bold text-zinc-200">{idea.authorName}</span>
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-white/[0.08] text-xs text-zinc-400">
                      <span className="inline-flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5 text-[#B52A2A]" />
                        <span>{pickText(lang, 'تاريخ الأرشفة:', 'Archived at:')}</span>
                        <span className="font-mono text-zinc-200 tabular-nums">
                          {idea.archivedAt
                            ? formatPortalDateTime(idea.archivedAt, lang)
                            : formatPortalDateTime(idea.updatedAt, lang)}
                        </span>
                      </span>

                      <span className="inline-flex items-center gap-1.5">
                        <Users className="w-3.5 h-3.5 text-[#B52A2A]" />
                        <span>{pickText(lang, 'بواسطة:', 'By:')}</span>
                        <span className="font-bold text-zinc-200">
                          {idea.archivedByName || pickText(lang, 'غير محدد', 'Unknown')}
                        </span>
                      </span>

                      <span className="inline-flex items-center gap-1.5">
                        <Star className="w-3.5 h-3.5 text-amber-500" />
                        <span className="font-mono text-zinc-200 tabular-nums">
                          {avgScore}/10 ({voteCount})
                        </span>
                      </span>

                      {evalData && (
                        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border border-[var(--border)] bg-[var(--hover-bg)] text-[var(--text)] font-bold tabular-nums">
                          <ClipboardCheck className="w-3 h-3 text-[#630404] dark:text-red-300" />
                          <span>
                            {evalData.totalScore}/{IDEA_MAX_EVAL_SCORE}
                          </span>
                        </span>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )
        ) : activeTab === 'featured' && featuredLoading && !featuredLoaded ? (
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
                                {domainMeta && (
                                  <span
                                    className={`px-2.5 py-0.5 rounded-md border text-[11px] font-bold whitespace-nowrap ${domainMeta.badgeClass}`}
                                  >
                                    {domainMeta.label}
                                  </span>
                                )}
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
                                <span>{meta?.submittedDate || formatPortalDateTime(idea.createdAt, lang)}</span>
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

                      {canArchive && (
                        <button
                          type="button"
                          title={pickText(lang, 'نقل إلى الأرشيف / حذف', 'Move to Archive / Trash')}
                          aria-label={pickText(
                            lang,
                            `نقل فكرة ${idea.title} إلى الأرشيف`,
                            `Archive idea ${idea.title}`
                          )}
                          onClick={() => setArchiveTargetIdea(idea)}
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
                          {(evalData.reviewerName || idea.reviewedBy) && (() => {
                            const badgeRole = evalData.reviewerRole
                              ? getReviewerRoleMeta(evalData.reviewerRole, lang)
                              : null;
                            return (
                              <span className="inline-flex flex-wrap items-center gap-1.5 text-[11px] font-semibold text-[var(--text)] opacity-85">
                                <span>
                                  المراجع: {evalData.reviewerName || idea.reviewedBy} ·{' '}
                                  {evalData.reviewDate || '—'}
                                </span>
                                {badgeRole && (
                                  <span
                                    className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[10px] font-extrabold ${badgeRole.uiClass}`}
                                  >
                                    {badgeRole.shortLabel}
                                  </span>
                                )}
                              </span>
                            );
                          })()}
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
                      {canEvaluateOfficially ? (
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
                      ) : canManageIdeasNonEval ? (
                        <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/[0.1] bg-white/[0.03] text-[11px] font-semibold text-zinc-400">
                          <ClipboardCheck className="w-3.5 h-3.5 opacity-60" />
                          <span>
                            {pickText(
                              lang,
                              'التقييم الرسمي محصور بلجنة المراجعة الثلاثية',
                              'Official evaluation restricted to the 3-member committee'
                            )}
                          </span>
                        </span>
                      ) : null}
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
        initialDraft={editingDraft}
        onClose={() => {
          setSuggestOpen(false);
          setEditingDraft(null);
        }}
        onSubmit={handleSuggestSubmit}
        onSaveDraft={handleSaveDraft}
      />

      {/* Form 2: Standalone Administrative Evaluation & Review Form (Committee + Global Admin ONLY) */}
      {canEvaluateOfficially && (
        <IdeaEvaluationModal
          idea={evalTargetIdea}
          defaultReviewerName={currentUser?.displayName || ''}
          reviewerRole={myReviewerRole}
          committee={ideaReviewCommittee}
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
        canManageReview={canEvaluateOfficially}
        onClose={() => setEditTargetIdea(null)}
        onSave={(ideaId, payload) => updateIdea(ideaId, payload)}
      />

      {/* Soft Delete (Archive) Confirmation Dialog */}
      <AnimatePresence>
        {archiveTargetIdea && canArchive && (
          <div
            dir={isEn ? 'ltr' : 'rtl'}
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="archive-idea-title"
            className="fixed inset-0 z-50 flex items-center justify-center p-4 no-print"
          >
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => {
                if (!archiveBusy) setArchiveTargetIdea(null);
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
                  <Archive className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h3 id="archive-idea-title" className="text-base font-extrabold text-[var(--text)]">
                    {pickText(lang, 'نقل الفكرة إلى سلة المحذوفات', 'Move Idea to Archive')}
                  </h3>
                  <p className="text-xs text-[var(--text)] opacity-80 mt-1 leading-relaxed">
                    {pickText(
                      lang,
                      `سيتم نقل "${archiveTargetIdea.title}" إلى الأرشيف / سلة المحذوفات وإخفاؤها من القوائم والتقارير. تبقى جميع تقييماتها وبياناتها محفوظة ويمكن استرجاعها في أي وقت.`,
                      `"${archiveTargetIdea.title}" will be moved to Archive / Trash and hidden from feeds and reports. All ratings and data stay intact and can be restored anytime.`
                    )}
                  </p>
                </div>
              </div>
              <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-[var(--border-subtle)]">
                <button
                  type="button"
                  disabled={archiveBusy}
                  onClick={() => setArchiveTargetIdea(null)}
                  className="sagb-btn-white px-4 py-2 rounded-xl text-sm font-bold cursor-pointer disabled:opacity-40"
                >
                  {pickText(lang, 'إلغاء', 'Cancel')}
                </button>
                <button
                  type="button"
                  disabled={archiveBusy}
                  onClick={() => {
                    if (archiveBusy) return;
                    setArchiveBusy(true);
                    void archiveIdea(archiveTargetIdea.id).then((ok) => {
                      setArchiveBusy(false);
                      if (ok) {
                        setSelectedIds((prev) => {
                          if (!prev.has(archiveTargetIdea.id)) return prev;
                          const next = new Set(prev);
                          next.delete(archiveTargetIdea.id);
                          return next;
                        });
                        setArchiveTargetIdea(null);
                      }
                    });
                  }}
                  className="sagb-btn-red px-5 py-2 rounded-xl text-sm font-extrabold cursor-pointer disabled:opacity-60 inline-flex items-center gap-2"
                >
                  {archiveBusy && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>{pickText(lang, 'نقل إلى الأرشيف', 'Move to Archive')}</span>
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Admin-Only Permanent Delete Double Confirmation Dialog */}
      <AnimatePresence>
        {hardDeleteTarget && canHardDelete && (
          <div
            dir={isEn ? 'ltr' : 'rtl'}
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="hard-delete-idea-title"
            className="fixed inset-0 z-50 flex items-center justify-center p-4 no-print"
          >
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => {
                if (!hardDeleteBusy) {
                  setHardDeleteTarget(null);
                  setHardDeleteStep(1);
                  setHardDeleteAck(false);
                }
              }}
              className="fixed inset-0 bg-black/80 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.94, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 8 }}
              className="relative z-10 w-full max-w-md rounded-2xl sagb-modal-surface shadow-2xl p-6 space-y-4"
            >
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#630404] text-white flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2">
                    <h3 id="hard-delete-idea-title" className="text-base font-extrabold text-[var(--text)]">
                      {hardDeleteStep === 1
                        ? pickText(lang, 'حذف نهائي — الخطوة 1 من 2', 'Permanent Delete — Step 1 of 2')
                        : pickText(lang, 'تأكيد نهائي — الخطوة 2 من 2', 'Final Confirmation — Step 2 of 2')}
                    </h3>
                  </div>
                  <p className="text-xs text-[var(--text)] opacity-80 leading-relaxed">
                    {hardDeleteStep === 1
                      ? pickText(
                          lang,
                          `أنت على وشك حذف الفكرة "${hardDeleteTarget.title}" نهائياً من قاعدة البيانات. لن يكون بالإمكان استرجاعها بعد ذلك.`,
                          `You are about to permanently delete "${hardDeleteTarget.title}" from the database. It cannot be restored afterward.`
                        )
                      : pickText(
                          lang,
                          `تأكيد أخير للأدمن الأعلى: فعّل مربع الإقرار أدناه لتنفيذ الحذف النهائي للفكرة "${hardDeleteTarget.title}".`,
                          `Final Global Admin check: check the box below to permanently delete "${hardDeleteTarget.title}".`
                        )}
                  </p>
                </div>
              </div>

              {hardDeleteStep === 2 && (
                <label className="flex items-start gap-2.5 p-3 rounded-xl border border-[#630404]/40 bg-[#630404]/10 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={hardDeleteAck}
                    onChange={(e) => setHardDeleteAck(e.target.checked)}
                    className="mt-0.5 accent-[#630404] w-4 h-4 shrink-0"
                  />
                  <span className="text-xs font-bold text-[var(--text)] leading-relaxed">
                    {pickText(
                      lang,
                      'أدرك أن الحذف النهائي لا يمكن التراجع عنه وستُزال الفكرة من سلة المحذوفات وقاعدة البيانات نهائياً.',
                      'I understand permanent deletion cannot be undone and removes this idea forever.'
                    )}
                  </span>
                </label>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-[var(--border-subtle)]">
                <button
                  type="button"
                  disabled={hardDeleteBusy}
                  onClick={() => {
                    setHardDeleteTarget(null);
                    setHardDeleteStep(1);
                    setHardDeleteAck(false);
                  }}
                  className="sagb-btn-white px-4 py-2 rounded-xl text-sm font-bold cursor-pointer disabled:opacity-40"
                >
                  {pickText(lang, 'إلغاء', 'Cancel')}
                </button>
                {hardDeleteStep === 1 ? (
                  <button
                    type="button"
                    onClick={() => setHardDeleteStep(2)}
                    className="sagb-btn-red px-5 py-2 rounded-xl text-sm font-extrabold cursor-pointer"
                  >
                    {pickText(lang, 'متابعة إلى التأكيد النهائي', 'Continue to Final Confirmation')}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={hardDeleteBusy || !hardDeleteAck}
                    onClick={() => {
                      if (hardDeleteBusy || !hardDeleteAck) return;
                      setHardDeleteBusy(true);
                      void deleteIdea(hardDeleteTarget.id).then((ok) => {
                        setHardDeleteBusy(false);
                        if (ok) {
                          setHardDeleteTarget(null);
                          setHardDeleteStep(1);
                          setHardDeleteAck(false);
                        }
                      });
                    }}
                    className="sagb-btn-red px-5 py-2 rounded-xl text-sm font-extrabold cursor-pointer disabled:opacity-45 inline-flex items-center gap-2"
                  >
                    {hardDeleteBusy && <Loader2 className="w-4 h-4 animate-spin" />}
                    <span>{pickText(lang, 'تأكيد الحذف النهائي', 'Confirm Permanent Delete')}</span>
                  </button>
                )}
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
