import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  BookmarkPlus,
  Calendar,
  Check,
  Info,
  Lightbulb,
  Link2,
  Send,
  Sparkles,
  Tag,
  User,
  Wrench,
  X,
} from 'lucide-react';
import {
  getIdeaDomainMeta,
  IDEA_CATEGORIES,
  IDEA_DOMAINS,
  IDEA_REQUIREMENTS,
  normalizeIdeaCategory,
} from '../config/ideaFormFields';
import { hasDraftContent } from '../lib/ideaDrafts';
import { getTodayIsoDate } from '../lib/ideaForms';
import { quickIdeaSubmissionSchema } from '../lib/validation';
import type {
  IdeaCategoryId,
  IdeaDomainId,
  IdeaDraft,
  IdeaRequirementId,
} from '../types/sagb';

export interface QuickIdeaFormSubmitPayload {
  draftId?: string;
  submitterName: string;
  submittedDate: string;
  title: string;
  category: IdeaCategoryId;
  domain: IdeaDomainId;
  description: string;
  goalAndAudience: string;
  executionSummary: string;
  requirements: IdeaRequirementId[];
  estimatedDuration: string;
  uniqueValue: string;
  attachmentsOrNotes: string;
}

export interface IdeaDraftSaveInput {
  id?: string;
  title: string;
  category: IdeaCategoryId | '';
  description: string;
  goal: string;
  submitterName: string;
  domain: IdeaDomainId | '';
  executionSummary: string;
  requirements: IdeaRequirementId[];
  estimatedDuration: string;
  uniqueValue: string;
  attachmentsOrNotes: string;
}

interface SuggestIdeaModalProps {
  open: boolean;
  defaultSubmitterName?: string;
  initialDraft?: IdeaDraft | null;
  onClose: () => void;
  onSubmit: (payload: QuickIdeaFormSubmitPayload) => Promise<boolean>;
  onSaveDraft?: (
    input: IdeaDraftSaveInput,
    opts?: { silent?: boolean }
  ) => Promise<IdeaDraft | null>;
}

const IDEA_DRAFT_KEY = 'sagb_idea_draft_v2';

interface StoredQuickDraft {
  submitterName: string;
  title: string;
  category: IdeaCategoryId | '';
  domain: IdeaDomainId | '';
  description: string;
  goalAndAudience: string;
  executionSummary: string;
  requirements: IdeaRequirementId[];
  estimatedDuration: string;
  uniqueValue: string;
  attachmentsOrNotes: string;
}

function emptyDraft(defaultName = ''): StoredQuickDraft {
  return {
    submitterName: defaultName,
    title: '',
    category: '',
    domain: '',
    description: '',
    goalAndAudience: '',
    executionSummary: '',
    requirements: [],
    estimatedDuration: '',
    uniqueValue: '',
    attachmentsOrNotes: '',
  };
}

function readIdeaDraft(defaultName = ''): StoredQuickDraft {
  if (typeof window === 'undefined') return emptyDraft(defaultName);
  try {
    const raw = window.localStorage.getItem(IDEA_DRAFT_KEY);
    if (!raw) return emptyDraft(defaultName);
    const parsed = JSON.parse(raw) as Partial<StoredQuickDraft>;
    const validDomain = IDEA_DOMAINS.some((d) => d.id === parsed.domain)
      ? (parsed.domain as IdeaDomainId)
      : '';
    const validReqs = Array.isArray(parsed.requirements)
      ? parsed.requirements.filter((r): r is IdeaRequirementId =>
          IDEA_REQUIREMENTS.some((item) => item.id === r)
        )
      : [];
    return {
      submitterName:
        typeof parsed.submitterName === 'string' && parsed.submitterName.trim()
          ? parsed.submitterName
          : defaultName,
      title: typeof parsed.title === 'string' ? parsed.title : '',
      category: normalizeIdeaCategory(typeof parsed.category === 'string' ? parsed.category : ''),
      domain: validDomain,
      description: typeof parsed.description === 'string' ? parsed.description : '',
      goalAndAudience: typeof parsed.goalAndAudience === 'string' ? parsed.goalAndAudience : '',
      executionSummary: typeof parsed.executionSummary === 'string' ? parsed.executionSummary : '',
      requirements: validReqs,
      estimatedDuration:
        typeof parsed.estimatedDuration === 'string' ? parsed.estimatedDuration : '',
      uniqueValue: typeof parsed.uniqueValue === 'string' ? parsed.uniqueValue : '',
      attachmentsOrNotes:
        typeof parsed.attachmentsOrNotes === 'string' ? parsed.attachmentsOrNotes : '',
    };
  } catch {
    return emptyDraft(defaultName);
  }
}

function clearIdeaDraft(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(IDEA_DRAFT_KEY);
  } catch {
    // Ignore storage errors
  }
}

type TextFieldKey =
  | 'submitterName'
  | 'title'
  | 'description'
  | 'goalAndAudience'
  | 'executionSummary'
  | 'estimatedDuration'
  | 'uniqueValue'
  | 'attachmentsOrNotes';

const DRAFT_PERSIST_DEBOUNCE_MS = 350;

interface FieldErrorProps {
  message?: string;
}

const FieldError: React.FC<FieldErrorProps> = ({ message }) => {
  if (!message) return null;
  return (
    <p role="alert" className="mt-1 text-xs font-bold text-[#8A0B0B] dark:text-red-400">
      {message}
    </p>
  );
};

function writeLocalIdeaDraft(form: StoredQuickDraft): void {
  if (typeof window === 'undefined') return;
  const hasContent = hasDraftContent({
    title: form.title,
    category: form.category,
    description: form.description,
    goal: form.goalAndAudience,
    domain: form.domain,
    executionSummary: form.executionSummary,
    requirements: form.requirements,
    estimatedDuration: form.estimatedDuration,
    uniqueValue: form.uniqueValue,
    attachmentsOrNotes: form.attachmentsOrNotes,
  });
  try {
    if (!hasContent) {
      window.localStorage.removeItem(IDEA_DRAFT_KEY);
    } else {
      window.localStorage.setItem(IDEA_DRAFT_KEY, JSON.stringify(form));
    }
  } catch {
    // Ignore storage quota errors
  }
}

export const SuggestIdeaModal: React.FC<SuggestIdeaModalProps> = ({
  open,
  defaultSubmitterName = '',
  initialDraft = null,
  onClose,
  onSubmit,
  onSaveDraft,
}) => {
  const [form, setForm] = useState<StoredQuickDraft>(() => readIdeaDraft(defaultSubmitterName));
  const [activeDraftId, setActiveDraftId] = useState<string | undefined>(undefined);
  const [categoryTouched, setCategoryTouched] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitFailed, setSubmitFailed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);

  const submittingRef = useRef(false);
  const dirtyRef = useRef(false);
  const wasOpenRef = useRef(false);
  const loadedDraftIdRef = useRef<string | null>(null);
  const latestFormRef = useRef<StoredQuickDraft>(form);
  const latestActiveDraftIdRef = useRef<string | undefined>(activeDraftId);
  const latestOnSaveDraftRef = useRef(onSaveDraft);
  const latestOnCloseRef = useRef(onClose);
  const categoryTouchedRef = useRef(categoryTouched);
  const draftTimerRef = useRef<number | null>(null);

  // Stable DOM references for viewport clamping and every input field
  const dialogOverlayRef = useRef<HTMLDivElement | null>(null);
  const formScrollRef = useRef<HTMLFormElement | null>(null);
  const submitterNameInputRef = useRef<HTMLInputElement | null>(null);
  const titleInputRef = useRef<HTMLInputElement | null>(null);
  const descriptionInputRef = useRef<HTMLTextAreaElement | null>(null);
  const goalAndAudienceInputRef = useRef<HTMLInputElement | null>(null);
  const executionSummaryInputRef = useRef<HTMLTextAreaElement | null>(null);
  const estimatedDurationInputRef = useRef<HTMLInputElement | null>(null);
  const uniqueValueInputRef = useRef<HTMLTextAreaElement | null>(null);
  const attachmentsOrNotesInputRef = useRef<HTMLInputElement | null>(null);

  // Focus & Arabic IME composition tracking to prevent unintended focus drops
  const activeFieldRef = useRef<TextFieldKey | null>(null);
  const composingRef = useRef(false);
  const intentionalBlurRef = useRef(false);
  const lastFormUpdateAtRef = useRef(0);
  const blurIntentTimerRef = useRef<number | null>(null);
  const restoreFocusRafRef = useRef<number | null>(null);

  latestFormRef.current = form;
  latestActiveDraftIdRef.current = activeDraftId;
  latestOnSaveDraftRef.current = onSaveDraft;
  latestOnCloseRef.current = onClose;
  categoryTouchedRef.current = categoryTouched;

  const submittedDate = useMemo(() => getTodayIsoDate(), [open]);

  const getFieldElement = useCallback(
    (key: TextFieldKey): HTMLInputElement | HTMLTextAreaElement | null => {
      switch (key) {
        case 'submitterName':
          return submitterNameInputRef.current;
        case 'title':
          return titleInputRef.current;
        case 'description':
          return descriptionInputRef.current;
        case 'goalAndAudience':
          return goalAndAudienceInputRef.current;
        case 'executionSummary':
          return executionSummaryInputRef.current;
        case 'estimatedDuration':
          return estimatedDurationInputRef.current;
        case 'uniqueValue':
          return uniqueValueInputRef.current;
        case 'attachmentsOrNotes':
          return attachmentsOrNotesInputRef.current;
      }
    },
    []
  );

  // Initialize state ONLY when transitioning closed -> open or switching to a different draft ID
  useEffect(() => {
    const openingNow = open && !wasOpenRef.current;
    const incomingDraftId = initialDraft?.id ?? null;
    const switchingDraft = open && incomingDraftId !== loadedDraftIdRef.current;
    wasOpenRef.current = open;

    if (!open) {
      loadedDraftIdRef.current = null;
      activeFieldRef.current = null;
      composingRef.current = false;
      intentionalBlurRef.current = false;
      return;
    }

    if (!openingNow && !switchingDraft) return;
    loadedDraftIdRef.current = incomingDraftId;

    if (initialDraft) {
      setActiveDraftId(initialDraft.id);
      setCategoryTouched(Boolean(initialDraft.category));
      setForm({
        submitterName: initialDraft.submitterName || defaultSubmitterName,
        title: initialDraft.title || '',
        category: normalizeIdeaCategory(initialDraft.category),
        domain: initialDraft.domain || '',
        description: initialDraft.description || '',
        goalAndAudience: initialDraft.goal || '',
        executionSummary: initialDraft.executionSummary || '',
        requirements: Array.isArray(initialDraft.requirements) ? initialDraft.requirements : [],
        estimatedDuration: initialDraft.estimatedDuration || '',
        uniqueValue: initialDraft.uniqueValue || '',
        attachmentsOrNotes: initialDraft.attachmentsOrNotes || '',
      });
      dirtyRef.current = false;
      setFieldErrors({});
      setSubmitFailed(false);
      return;
    }

    setActiveDraftId(undefined);
    setCategoryTouched(false);
    setForm((prev) =>
      prev.submitterName.trim() ? prev : { ...prev, submitterName: defaultSubmitterName }
    );
    dirtyRef.current = false;
  }, [open, initialDraft, defaultSubmitterName]);

  // Debounced localStorage draft backup so rapid Arabic typing never blocks the main thread
  const scheduleDraftPersist = useCallback((nextForm: StoredQuickDraft, draftId?: string) => {
    if (typeof window === 'undefined' || draftId) return;
    if (draftTimerRef.current !== null) {
      window.clearTimeout(draftTimerRef.current);
    }
    draftTimerRef.current = window.setTimeout(() => {
      draftTimerRef.current = null;
      writeLocalIdeaDraft(nextForm);
    }, DRAFT_PERSIST_DEBOUNCE_MS);
  }, []);

  const flushDraftPersist = useCallback(() => {
    if (typeof window === 'undefined') return;
    if (draftTimerRef.current !== null) {
      window.clearTimeout(draftTimerRef.current);
      draftTimerRef.current = null;
    }
    if (!latestActiveDraftIdRef.current) {
      writeLocalIdeaDraft(latestFormRef.current);
    }
  }, []);

  useEffect(() => {
    return () => {
      if (draftTimerRef.current !== null) {
        window.clearTimeout(draftTimerRef.current);
        draftTimerRef.current = null;
        if (!latestActiveDraftIdRef.current) {
          writeLocalIdeaDraft(latestFormRef.current);
        }
      }
      if (blurIntentTimerRef.current !== null) {
        window.clearTimeout(blurIntentTimerRef.current);
        blurIntentTimerRef.current = null;
      }
      if (restoreFocusRafRef.current !== null) {
        window.cancelAnimationFrame(restoreFocusRafRef.current);
        restoreFocusRafRef.current = null;
      }
    };
  }, []);

  const hasDraft = useMemo(
    () =>
      hasDraftContent({
        title: form.title,
        category: form.category,
        description: form.description,
        goal: form.goalAndAudience,
        domain: form.domain,
        executionSummary: form.executionSummary,
        requirements: form.requirements,
        estimatedDuration: form.estimatedDuration,
        uniqueValue: form.uniqueValue,
        attachmentsOrNotes: form.attachmentsOrNotes,
      }),
    [form]
  );

  const buildDraftInput = useCallback((draftIdOverride?: string): IdeaDraftSaveInput => {
    const current = latestFormRef.current;
    return {
      id: draftIdOverride ?? latestActiveDraftIdRef.current,
      title: current.title,
      category: current.category,
      description: current.description,
      goal: current.goalAndAudience,
      submitterName: current.submitterName,
      domain: current.domain,
      executionSummary: current.executionSummary,
      requirements: current.requirements,
      estimatedDuration: current.estimatedDuration,
      uniqueValue: current.uniqueValue,
      attachmentsOrNotes: current.attachmentsOrNotes,
    };
  }, []);

  const closeKeepingDraft = useCallback(async () => {
    if (submittingRef.current) return;
    flushDraftPersist();
    const current = latestFormRef.current;
    const currentHasDraft = hasDraftContent({
      title: current.title,
      category: current.category,
      description: current.description,
      goal: current.goalAndAudience,
      domain: current.domain,
      executionSummary: current.executionSummary,
      requirements: current.requirements,
      estimatedDuration: current.estimatedDuration,
      uniqueValue: current.uniqueValue,
      attachmentsOrNotes: current.attachmentsOrNotes,
    });
    const saveFn = latestOnSaveDraftRef.current;
    if (saveFn && currentHasDraft && dirtyRef.current) {
      try {
        await saveFn(buildDraftInput(), { silent: true });
      } catch {
        // Never block modal close if backup fails
      }
    }
    dirtyRef.current = false;
    activeFieldRef.current = null;
    setFieldErrors({});
    setSubmitFailed(false);
    latestOnCloseRef.current();
  }, [buildDraftInput, flushDraftPersist]);

  // Lock page background scroll and pin modal to iOS Safari visualViewport without React re-renders
  useEffect(() => {
    if (!open || typeof window === 'undefined') return;

    const prevBodyOverflow = document.body.style.overflow;
    const prevHtmlOverscroll = document.documentElement.style.overscrollBehavior;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overscrollBehavior = 'none';

    const vv = window.visualViewport;
    let rafId: number | null = null;
    let lastHeight = -1;
    let lastTop = -1;

    const syncViewportBounds = () => {
      rafId = null;
      const overlay = dialogOverlayRef.current;
      if (!overlay) return;
      if (!vv) {
        overlay.style.height = '';
        overlay.style.top = '';
        overlay.style.bottom = '';
        return;
      }
      const nextHeight = Math.round(vv.height);
      const nextTop = Math.round(vv.offsetTop);
      if (nextHeight === lastHeight && nextTop === lastTop) return;
      // If viewport grew significantly while blurred, user likely dismissed iOS keyboard intentionally
      if (lastHeight > 0 && nextHeight > lastHeight + 60) {
        intentionalBlurRef.current = true;
        if (blurIntentTimerRef.current !== null) {
          window.clearTimeout(blurIntentTimerRef.current);
        }
        blurIntentTimerRef.current = window.setTimeout(() => {
          intentionalBlurRef.current = false;
          blurIntentTimerRef.current = null;
        }, 320);
      }
      lastHeight = nextHeight;
      lastTop = nextTop;
      overlay.style.height = `${nextHeight}px`;
      overlay.style.top = `${nextTop}px`;
      overlay.style.bottom = 'auto';
    };

    const scheduleViewportSync = () => {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(syncViewportBounds);
    };

    syncViewportBounds();
    vv?.addEventListener('resize', scheduleViewportSync);
    vv?.addEventListener('scroll', scheduleViewportSync);

    const markIntentionalBlur = (target: EventTarget | null) => {
      const currentFieldKey = activeFieldRef.current;
      const currentFieldEl = currentFieldKey ? getFieldElement(currentFieldKey) : null;
      if (currentFieldEl && target instanceof Node && currentFieldEl.contains(target)) {
        return;
      }
      intentionalBlurRef.current = true;
      if (blurIntentTimerRef.current !== null) {
        window.clearTimeout(blurIntentTimerRef.current);
      }
      blurIntentTimerRef.current = window.setTimeout(() => {
        intentionalBlurRef.current = false;
        blurIntentTimerRef.current = null;
      }, 280);
    };

    const handlePointerDown = (e: Event) => markIntentionalBlur(e.target);

    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Tab') {
        intentionalBlurRef.current = true;
        if (blurIntentTimerRef.current !== null) {
          window.clearTimeout(blurIntentTimerRef.current);
        }
        blurIntentTimerRef.current = window.setTimeout(() => {
          intentionalBlurRef.current = false;
          blurIntentTimerRef.current = null;
        }, 120);
      } else if (e.key === 'Escape' && !submittingRef.current) {
        intentionalBlurRef.current = true;
        void closeKeepingDraft();
      }
    };

    document.addEventListener('pointerdown', handlePointerDown, { capture: true, passive: true });
    window.addEventListener('keydown', handleKey);

    // Autofocus title ONCE on open for fine-pointer (desktop) devices only.
    // On mobile/touch (iOS Safari), skipping forced autofocus prevents keyboard-open scroll jump.
    const isFinePointer =
      typeof window.matchMedia === 'function' && window.matchMedia('(pointer: fine)').matches;
    const focusTimer = isFinePointer
      ? window.setTimeout(() => {
          if (!activeFieldRef.current) {
            titleInputRef.current?.focus({ preventScroll: true });
          }
        }, 60)
      : null;

    return () => {
      vv?.removeEventListener('resize', scheduleViewportSync);
      vv?.removeEventListener('scroll', scheduleViewportSync);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      if (focusTimer !== null) window.clearTimeout(focusTimer);
      document.removeEventListener('pointerdown', handlePointerDown, { capture: true });
      window.removeEventListener('keydown', handleKey);
      document.body.style.overflow = prevBodyOverflow;
      document.documentElement.style.overscrollBehavior = prevHtmlOverscroll;
      const overlay = dialogOverlayRef.current;
      if (overlay) {
        overlay.style.height = '';
        overlay.style.top = '';
        overlay.style.bottom = '';
      }
    };
  }, [open, closeKeepingDraft, getFieldElement]);

  const handleFieldFocus = useCallback((key: TextFieldKey) => {
    activeFieldRef.current = key;
    intentionalBlurRef.current = false;
    if (restoreFocusRafRef.current !== null) {
      window.cancelAnimationFrame(restoreFocusRafRef.current);
      restoreFocusRafRef.current = null;
    }
  }, []);

  const handleFieldBlur = useCallback(
    (key: TextFieldKey, el: HTMLInputElement | HTMLTextAreaElement) => {
      if (composingRef.current) return;
      const selectionStart = el.selectionStart;
      const selectionEnd = el.selectionEnd;
      const wasActive = activeFieldRef.current === key;
      const blurWasIntentional = intentionalBlurRef.current;
      const msSinceTyping = Date.now() - lastFormUpdateAtRef.current;

      if (blurWasIntentional || msSinceTyping > 120) {
        if (wasActive) activeFieldRef.current = null;
        return;
      }

      if (!wasActive) return;

      // Guard strictly against accidental blur caused by a re-render right during active typing
      if (restoreFocusRafRef.current !== null) {
        window.cancelAnimationFrame(restoreFocusRafRef.current);
      }
      restoreFocusRafRef.current = window.requestAnimationFrame(() => {
        restoreFocusRafRef.current = null;
        if (!wasOpenRef.current || submittingRef.current || intentionalBlurRef.current) {
          return;
        }
        const active = document.activeElement;
        if (active && active !== document.body && active !== document.documentElement) {
          // User legitimately moved focus to another interactive element
          return;
        }
        const target = getFieldElement(key);
        if (!target || !target.isConnected) return;
        target.focus({ preventScroll: true });
        if (
          selectionStart !== null &&
          selectionEnd !== null &&
          !composingRef.current &&
          typeof target.setSelectionRange === 'function'
        ) {
          try {
            target.setSelectionRange(selectionStart, selectionEnd);
          } catch {
            // Ignore selection range errors on unsupported input types
          }
        }
      });
    },
    [getFieldElement]
  );

  const setField = useCallback(
    <K extends keyof StoredQuickDraft>(key: K, value: StoredQuickDraft[K]) => {
      dirtyRef.current = true;
      lastFormUpdateAtRef.current = Date.now();
      setForm((prev) => {
        const next: StoredQuickDraft = { ...prev, [key]: value };
        if (key === 'domain' && value && !categoryTouchedRef.current && !prev.category) {
          next.category = getIdeaDomainMeta(String(value)).legacyCategory;
        }
        scheduleDraftPersist(next, latestActiveDraftIdRef.current);
        return next;
      });
      if (key === 'category') {
        setCategoryTouched(true);
      }
      setFieldErrors((prev) => (prev[key] ? { ...prev, [key]: '' } : prev));
    },
    [scheduleDraftPersist]
  );

  const toggleRequirement = useCallback(
    (reqId: IdeaRequirementId) => {
      dirtyRef.current = true;
      setForm((prev) => {
        const exists = prev.requirements.includes(reqId);
        const nextReqs = exists
          ? prev.requirements.filter((r) => r !== reqId)
          : [...prev.requirements, reqId];
        const next = { ...prev, requirements: nextReqs };
        scheduleDraftPersist(next, latestActiveDraftIdRef.current);
        return next;
      });
      setFieldErrors((prev) => (prev.requirements ? { ...prev, requirements: '' } : prev));
    },
    [scheduleDraftPersist]
  );

  const handleClearDraft = () => {
    if (submittingRef.current) return;
    if (draftTimerRef.current !== null) {
      window.clearTimeout(draftTimerRef.current);
      draftTimerRef.current = null;
    }
    dirtyRef.current = false;
    activeFieldRef.current = null;
    setActiveDraftId(undefined);
    setCategoryTouched(false);
    setForm(emptyDraft(defaultSubmitterName));
    setFieldErrors({});
    setSubmitFailed(false);
    clearIdeaDraft();
  };

  const handleSaveDraftClick = async () => {
    if (submittingRef.current || !onSaveDraft) return;
    if (!hasDraft) {
      setFieldErrors({
        form: 'أدخل عنواناً أو وصفاً أو اختر تصنيفاً على الأقل لحفظ المسودة.',
      });
      return;
    }
    setFieldErrors({});
    setSubmitFailed(false);
    submittingRef.current = true;
    setSavingDraft(true);
    try {
      const saved = await onSaveDraft(buildDraftInput(), { silent: false });
      if (saved) {
        if (draftTimerRef.current !== null) {
          window.clearTimeout(draftTimerRef.current);
          draftTimerRef.current = null;
        }
        setActiveDraftId(saved.id);
        dirtyRef.current = false;
        activeFieldRef.current = null;
        clearIdeaDraft();
        onClose();
      }
    } finally {
      submittingRef.current = false;
      setSavingDraft(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current) return;

    const resolvedCategory =
      normalizeIdeaCategory(form.category) ||
      (form.domain ? getIdeaDomainMeta(form.domain).legacyCategory : '');

    const parsed = quickIdeaSubmissionSchema.safeParse({
      submitterName: form.submitterName,
      title: form.title,
      domain: form.domain,
      description: form.description,
      goalAndAudience: form.goalAndAudience,
      executionSummary: form.executionSummary,
      requirements: form.requirements,
      estimatedDuration: form.estimatedDuration,
      uniqueValue: form.uniqueValue,
      attachmentsOrNotes: form.attachmentsOrNotes,
    });

    const nextErrors: Record<string, string> = {};
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] || 'form');
        if (!nextErrors[key]) nextErrors[key] = issue.message;
      }
    }
    if (!resolvedCategory) {
      nextErrors.category = 'اختر تصنيف الفكرة من التصنيفات المعتمدة.';
    }
    if (Object.keys(nextErrors).length > 0 || !parsed.success || !resolvedCategory) {
      setFieldErrors(nextErrors);
      setSubmitFailed(false);
      return;
    }

    setFieldErrors({});
    setSubmitFailed(false);
    submittingRef.current = true;
    setSubmitting(true);
    try {
      const ok = await onSubmit({
        ...parsed.data,
        draftId: activeDraftId,
        category: resolvedCategory,
        submittedDate,
      });
      if (ok) {
        if (draftTimerRef.current !== null) {
          window.clearTimeout(draftTimerRef.current);
          draftTimerRef.current = null;
        }
        dirtyRef.current = false;
        activeFieldRef.current = null;
        setActiveDraftId(undefined);
        setCategoryTouched(false);
        setForm(emptyDraft(defaultSubmitterName));
        setFieldErrors({});
        setSubmitFailed(false);
        clearIdeaDraft();
        onClose();
      } else {
        setSubmitFailed(true);
        if (onSaveDraft && hasDraft) {
          const backup = await onSaveDraft(buildDraftInput(), { silent: true });
          if (backup) {
            setActiveDraftId(backup.id);
            dirtyRef.current = false;
          }
        }
      }
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const inputClass =
    'w-full px-3.5 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] text-base sm:text-sm font-medium focus:border-[#630404] focus:outline-none transition-colors';

  return (
    <AnimatePresence>
      {open && (
        <div
          ref={dialogOverlayRef}
          dir="rtl"
          role="dialog"
          aria-modal="true"
          aria-labelledby="quick-idea-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-5 overflow-hidden overscroll-none"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={() => {
              intentionalBlurRef.current = true;
              void closeKeepingDraft();
            }}
            className="fixed inset-0 bg-black/75 backdrop-blur-md touch-none"
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.97, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 8 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="relative z-10 w-full max-w-2xl max-h-full sm:max-h-[min(92dvh,880px)] flex flex-col rounded-2xl sagb-modal-surface shadow-2xl overflow-hidden"
          >
            {/* Top Maroon Identity Bar (Pinned) */}
            <div className="h-1.5 shrink-0 bg-gradient-to-l from-[#8A0B0B] via-[#630404] to-[#3F0202]" />

            {/* Sticky Header (Pinned outside scroll region) */}
            <div className="shrink-0 px-4 sm:px-6 py-3.5 sm:py-4 border-b border-[var(--border-subtle)] flex items-center justify-between gap-3 bg-[var(--surface)]">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-[#630404] text-white flex items-center justify-center shrink-0 shadow-lg shadow-[#630404]/30">
                  <Lightbulb className="w-5 h-5 text-white" />
                </div>
                <div className="min-w-0">
                  <h2
                    id="quick-idea-modal-title"
                    className="text-base sm:text-lg font-extrabold text-[var(--text)] leading-tight"
                  >
                    نموذج تقديم فكرة سريعة
                  </h2>
                  <p className="text-xs font-semibold text-[var(--text)] opacity-70 truncate">
                    قسم الأفكار – ساجب | فريق TNT
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="إغلاق نموذج تقديم الفكرة"
                disabled={submitting}
                onClick={() => {
                  intentionalBlurRef.current = true;
                  void closeKeepingDraft();
                }}
                className="p-2 rounded-xl text-[var(--text)] opacity-70 hover:opacity-100 hover:bg-[var(--hover-bg)] transition-colors cursor-pointer disabled:opacity-40 touch-manipulation"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Scrollable Form Body ONLY */}
            <form
              ref={formScrollRef}
              id="quick-idea-form"
              onSubmit={(e) => void handleSubmit(e)}
              noValidate
              className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 sm:px-6 py-5 space-y-6 touch-pan-y"
            >
              {/* 1. البيانات الأساسية */}
              <section className="space-y-3.5">
                <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-[var(--border-subtle)]">
                  <h3 className="inline-flex items-center gap-2 text-sm font-extrabold text-[var(--text)]">
                    <span className="w-6 h-6 rounded-lg bg-[#630404]/12 border border-[#630404]/35 text-[#630404] dark:text-red-300 flex items-center justify-center">
                      <User className="w-3.5 h-3.5" />
                    </span>
                    <span>البيانات الأساسية</span>
                  </h3>
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[var(--border)] bg-[var(--hover-bg)] text-[11px] font-bold text-[var(--text)] tabular-nums">
                    <Calendar className="w-3.5 h-3.5 text-[#630404] dark:text-red-300" />
                    <span>التاريخ: {submittedDate}</span>
                  </span>
                </div>

                <div>
                  <label
                    htmlFor="qi-submitter-name"
                    className="block text-xs font-extrabold text-[var(--text)] mb-1.5"
                  >
                    الاسم <span className="text-[#630404]">*</span>
                  </label>
                  <input
                    ref={submitterNameInputRef}
                    id="qi-submitter-name"
                    type="text"
                    value={form.submitterName}
                    onFocus={() => handleFieldFocus('submitterName')}
                    onBlur={(e) => handleFieldBlur('submitterName', e.currentTarget)}
                    onCompositionStart={() => {
                      composingRef.current = true;
                    }}
                    onCompositionEnd={() => {
                      composingRef.current = false;
                    }}
                    onChange={(e) => setField('submitterName', e.target.value)}
                    maxLength={80}
                    placeholder="اسم مقدم الفكرة"
                    className={inputClass}
                  />
                  <FieldError message={fieldErrors.submitterName} />
                </div>
              </section>

              {/* 2. التعريف بالفكرة */}
              <section className="space-y-3.5">
                <h3 className="inline-flex items-center gap-2 text-sm font-extrabold text-[var(--text)] pb-1.5 border-b border-[var(--border-subtle)] w-full">
                  <span className="w-6 h-6 rounded-lg bg-[#630404]/12 border border-[#630404]/35 text-[#630404] dark:text-red-300 flex items-center justify-center">
                    <Lightbulb className="w-3.5 h-3.5" />
                  </span>
                  <span>التعريف بالفكرة</span>
                </h3>

                <div>
                  <label
                    htmlFor="qi-title"
                    className="block text-xs font-extrabold text-[var(--text)] mb-1.5"
                  >
                    اسم الفكرة <span className="text-[#630404]">*</span>
                  </label>
                  <input
                    ref={titleInputRef}
                    id="qi-title"
                    type="text"
                    value={form.title}
                    onFocus={() => handleFieldFocus('title')}
                    onBlur={(e) => handleFieldBlur('title', e.currentTarget)}
                    onCompositionStart={() => {
                      composingRef.current = true;
                    }}
                    onCompositionEnd={() => {
                      composingRef.current = false;
                    }}
                    onChange={(e) => setField('title', e.target.value)}
                    maxLength={140}
                    placeholder="اكتب عنواناً واضحاً ومختصراً للفكرة"
                    className={inputClass}
                  />
                  <div className="mt-1 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <FieldError message={fieldErrors.title} />
                    </div>
                    <span className="text-[11px] text-[var(--text)] opacity-60 tabular-nums shrink-0">
                      {form.title.length}/140
                    </span>
                  </div>
                </div>

                <fieldset>
                  <legend className="block text-xs font-extrabold text-[var(--text)] mb-2">
                    المجال <span className="text-[#630404]">*</span>
                  </legend>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {IDEA_DOMAINS.map((domain) => {
                      const selected = form.domain === domain.id;
                      return (
                        <label
                          key={domain.id}
                          className={`relative overflow-hidden flex items-center gap-2 px-3 py-2.5 rounded-xl border-2 text-xs font-bold transition-colors cursor-pointer select-none touch-manipulation ${
                            selected
                              ? 'bg-[#630404]/12 border-[#630404] text-[var(--text)]'
                              : 'border-[var(--border)] bg-[var(--surface)] text-[var(--text)] hover:border-[#630404]/60'
                          }`}
                        >
                          <input
                            type="radio"
                            name="idea-domain"
                            value={domain.id}
                            checked={selected}
                            onChange={() => setField('domain', domain.id)}
                            className="appearance-none absolute inset-0 w-full h-full opacity-0 m-0 cursor-pointer"
                          />
                          <span
                            aria-hidden="true"
                            className={`w-3.5 h-3.5 rounded-full border-2 flex items-center justify-center shrink-0 ${
                              selected ? 'border-[#630404]' : 'border-[var(--border)]'
                            }`}
                          >
                            {selected && <span className="w-1.5 h-1.5 rounded-full bg-[#630404]" />}
                          </span>
                          <span className="leading-snug">{domain.label}</span>
                        </label>
                      );
                    })}
                  </div>
                  <FieldError message={fieldErrors.domain} />
                </fieldset>

                <fieldset>
                  <legend className="flex items-center gap-1.5 text-xs font-extrabold text-[var(--text)] mb-2">
                    <Tag className="w-3.5 h-3.5 text-[#630404] dark:text-red-300" />
                    <span>
                      تصنيف الفكرة <span className="text-[#630404]">*</span>
                    </span>
                  </legend>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {IDEA_CATEGORIES.map((cat) => {
                      const selected = form.category === cat.id;
                      return (
                        <label
                          key={cat.id}
                          className={`relative overflow-hidden flex items-center gap-2 px-3 py-2.5 rounded-xl border-2 text-xs font-bold transition-colors cursor-pointer select-none touch-manipulation ${
                            selected
                              ? 'bg-[#630404]/12 border-[#630404] text-[var(--text)]'
                              : 'border-[var(--border)] bg-[var(--surface)] text-[var(--text)] hover:border-[#630404]/60'
                          }`}
                        >
                          <input
                            type="radio"
                            name="idea-category"
                            value={cat.id}
                            checked={selected}
                            onChange={() => setField('category', cat.id)}
                            className="appearance-none absolute inset-0 w-full h-full opacity-0 m-0 cursor-pointer"
                          />
                          <span
                            aria-hidden="true"
                            className={`w-3.5 h-3.5 rounded-full border-2 flex items-center justify-center shrink-0 ${
                              selected ? 'border-[#630404]' : 'border-[var(--border)]'
                            }`}
                          >
                            {selected && <span className="w-1.5 h-1.5 rounded-full bg-[#630404]" />}
                          </span>
                          <span className="leading-snug">{cat.label}</span>
                        </label>
                      );
                    })}
                  </div>
                  <FieldError message={fieldErrors.category} />
                </fieldset>

                <div>
                  <label
                    htmlFor="qi-description"
                    className="block text-xs font-extrabold text-[var(--text)] mb-1.5"
                  >
                    وصف الفكرة والمشكلة التي تعالجها <span className="text-[#630404]">*</span>
                  </label>
                  <textarea
                    ref={descriptionInputRef}
                    id="qi-description"
                    rows={4}
                    value={form.description}
                    onFocus={() => handleFieldFocus('description')}
                    onBlur={(e) => handleFieldBlur('description', e.currentTarget)}
                    onCompositionStart={() => {
                      composingRef.current = true;
                    }}
                    onCompositionEnd={() => {
                      composingRef.current = false;
                    }}
                    onChange={(e) => setField('description', e.target.value)}
                    maxLength={1200}
                    placeholder="اشرح الفكرة بوضوح مع توضيح المشكلة أو الحاجة التي تعالجها..."
                    className={`${inputClass} resize-y leading-relaxed`}
                  />
                  <div className="mt-1 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <FieldError message={fieldErrors.description} />
                    </div>
                    <span className="text-[11px] text-[var(--text)] opacity-60 tabular-nums shrink-0">
                      {form.description.length}/1200
                    </span>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="qi-goal-audience"
                    className="block text-xs font-extrabold text-[var(--text)] mb-1.5"
                  >
                    الهدف والفئة المستهدفة <span className="text-[#630404]">*</span>
                  </label>
                  <input
                    ref={goalAndAudienceInputRef}
                    id="qi-goal-audience"
                    type="text"
                    value={form.goalAndAudience}
                    onFocus={() => handleFieldFocus('goalAndAudience')}
                    onBlur={(e) => handleFieldBlur('goalAndAudience', e.currentTarget)}
                    onCompositionStart={() => {
                      composingRef.current = true;
                    }}
                    onCompositionEnd={() => {
                      composingRef.current = false;
                    }}
                    onChange={(e) => setField('goalAndAudience', e.target.value)}
                    maxLength={400}
                    placeholder="سطر مختصر يوضح الهدف الرئيسي ومن يستفيد من الفكرة"
                    className={inputClass}
                  />
                  <FieldError message={fieldErrors.goalAndAudience} />
                </div>
              </section>

              {/* 3. التنفيذ */}
              <section className="space-y-3.5">
                <h3 className="inline-flex items-center gap-2 text-sm font-extrabold text-[var(--text)] pb-1.5 border-b border-[var(--border-subtle)] w-full">
                  <span className="w-6 h-6 rounded-lg bg-[#630404]/12 border border-[#630404]/35 text-[#630404] dark:text-red-300 flex items-center justify-center">
                    <Wrench className="w-3.5 h-3.5" />
                  </span>
                  <span>التنفيذ</span>
                </h3>

                <div>
                  <label
                    htmlFor="qi-execution"
                    className="block text-xs font-extrabold text-[var(--text)] mb-1.5"
                  >
                    طريقة التنفيذ بإيجاز <span className="text-[#630404]">*</span>
                  </label>
                  <textarea
                    ref={executionSummaryInputRef}
                    id="qi-execution"
                    rows={2}
                    value={form.executionSummary}
                    onFocus={() => handleFieldFocus('executionSummary')}
                    onBlur={(e) => handleFieldBlur('executionSummary', e.currentTarget)}
                    onCompositionStart={() => {
                      composingRef.current = true;
                    }}
                    onCompositionEnd={() => {
                      composingRef.current = false;
                    }}
                    onChange={(e) => setField('executionSummary', e.target.value)}
                    maxLength={500}
                    placeholder="الخطوات الأساسية المقترحة لتنفيذ الفكرة..."
                    className={`${inputClass} resize-y leading-relaxed`}
                  />
                  <FieldError message={fieldErrors.executionSummary} />
                </div>

                <fieldset>
                  <legend className="block text-xs font-extrabold text-[var(--text)] mb-2">
                    المتطلبات الأساسية <span className="text-[#630404]">*</span>{' '}
                    <span className="font-medium opacity-65">(اختيار متعدد)</span>
                  </legend>
                  <div className="flex flex-wrap gap-2">
                    {IDEA_REQUIREMENTS.map((req) => {
                      const checked = form.requirements.includes(req.id);
                      return (
                        <button
                          key={req.id}
                          type="button"
                          aria-pressed={checked}
                          onClick={() => toggleRequirement(req.id)}
                          className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border-2 text-xs font-bold transition-colors cursor-pointer touch-manipulation ${
                            checked
                              ? 'bg-[#630404] border-[#630404] text-white'
                              : 'border-[var(--border)] bg-[var(--surface)] text-[var(--text)] hover:border-[#630404]/60'
                          }`}
                        >
                          {checked && <Check className="w-3.5 h-3.5 text-white" />}
                          <span>{req.label}</span>
                        </button>
                      );
                    })}
                  </div>
                  <FieldError message={fieldErrors.requirements} />
                </fieldset>

                <div>
                  <label
                    htmlFor="qi-duration"
                    className="block text-xs font-extrabold text-[var(--text)] mb-1.5"
                  >
                    المدة المتوقعة <span className="text-[#630404]">*</span>
                  </label>
                  <input
                    ref={estimatedDurationInputRef}
                    id="qi-duration"
                    type="text"
                    value={form.estimatedDuration}
                    onFocus={() => handleFieldFocus('estimatedDuration')}
                    onBlur={(e) => handleFieldBlur('estimatedDuration', e.currentTarget)}
                    onCompositionStart={() => {
                      composingRef.current = true;
                    }}
                    onCompositionEnd={() => {
                      composingRef.current = false;
                    }}
                    onChange={(e) => setField('estimatedDuration', e.target.value)}
                    maxLength={100}
                    placeholder="مثال: أسبوعان / شهر / ربع سنة"
                    className={inputClass}
                  />
                  <FieldError message={fieldErrors.estimatedDuration} />
                </div>
              </section>

              {/* 4. القيمة المضافة */}
              <section className="space-y-3">
                <h3 className="inline-flex items-center gap-2 text-sm font-extrabold text-[var(--text)] pb-1.5 border-b border-[var(--border-subtle)] w-full">
                  <span className="w-6 h-6 rounded-lg bg-[#630404]/12 border border-[#630404]/35 text-[#630404] dark:text-red-300 flex items-center justify-center">
                    <Sparkles className="w-3.5 h-3.5" />
                  </span>
                  <span>القيمة المضافة</span>
                </h3>
                <div>
                  <label
                    htmlFor="qi-unique-value"
                    className="block text-xs font-extrabold text-[var(--text)] mb-1.5"
                  >
                    ما الذي يميز هذه الفكرة عن غيرها؟ <span className="text-[#630404]">*</span>
                  </label>
                  <textarea
                    ref={uniqueValueInputRef}
                    id="qi-unique-value"
                    rows={2}
                    value={form.uniqueValue}
                    onFocus={() => handleFieldFocus('uniqueValue')}
                    onBlur={(e) => handleFieldBlur('uniqueValue', e.currentTarget)}
                    onCompositionStart={() => {
                      composingRef.current = true;
                    }}
                    onCompositionEnd={() => {
                      composingRef.current = false;
                    }}
                    onChange={(e) => setField('uniqueValue', e.target.value)}
                    maxLength={300}
                    placeholder="أبرز عنصر التميز أو الأثر المباشر الذي تقدمه الفكرة..."
                    className={`${inputClass} resize-y leading-relaxed`}
                  />
                  <FieldError message={fieldErrors.uniqueValue} />
                </div>
              </section>

              {/* 5. المرفقات */}
              <section className="space-y-3">
                <h3 className="inline-flex items-center gap-2 text-sm font-extrabold text-[var(--text)] pb-1.5 border-b border-[var(--border-subtle)] w-full">
                  <span className="w-6 h-6 rounded-lg bg-[#630404]/12 border border-[#630404]/35 text-[#630404] dark:text-red-300 flex items-center justify-center">
                    <Link2 className="w-3.5 h-3.5" />
                  </span>
                  <span>المرفقات</span>
                </h3>
                <div>
                  <label
                    htmlFor="qi-attachments"
                    className="block text-xs font-extrabold text-[var(--text)] mb-1.5"
                  >
                    روابط أو ملاحظات إضافية{' '}
                    <span className="font-medium opacity-60">(اختياري)</span>
                  </label>
                  <input
                    ref={attachmentsOrNotesInputRef}
                    id="qi-attachments"
                    type="text"
                    value={form.attachmentsOrNotes}
                    onFocus={() => handleFieldFocus('attachmentsOrNotes')}
                    onBlur={(e) => handleFieldBlur('attachmentsOrNotes', e.currentTarget)}
                    onCompositionStart={() => {
                      composingRef.current = true;
                    }}
                    onCompositionEnd={() => {
                      composingRef.current = false;
                    }}
                    onChange={(e) => setField('attachmentsOrNotes', e.target.value)}
                    maxLength={300}
                    placeholder="رابط عرض / ملف مرجعي أو أي ملاحظة مختصرة"
                    className={inputClass}
                  />
                  <FieldError message={fieldErrors.attachmentsOrNotes} />
                </div>
              </section>

              {/* Notice */}
              <div className="flex items-start gap-2.5 p-3 rounded-xl border border-[var(--border)] bg-[var(--hover-bg)] text-xs font-semibold text-[var(--text)]">
                <Info className="w-4 h-4 text-[#630404] dark:text-red-300 shrink-0 mt-0.5" />
                <p className="leading-relaxed opacity-85">
                  تنويه: تقديم الفكرة يخضع للدراسة والتقييم من قِبل قسم الأفكار، ولا يعني الاعتماد أو
                  التنفيذ المباشر.
                </p>
              </div>

              {submitFailed && (
                <div
                  role="alert"
                  className="p-3 rounded-xl border border-[#630404]/45 bg-[#630404]/10 text-xs font-bold text-[#8A0B0B] dark:text-red-300"
                >
                  لم يتم نشر الفكرة بعد، ولكن تم حفظها تلقائياً في تبويب «المسودات» داخل قسم
                  الأفكار ولن تضيع. راجع رسالة الخطأ أعلاه ثم أعد المحاولة.
                </div>
              )}

              <FieldError message={fieldErrors.form} />
            </form>

            {/* Pinned Footer Actions (Outside scroll region) */}
            <div className="shrink-0 px-4 sm:px-6 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] border-t border-[var(--border-subtle)] bg-[var(--surface)] flex flex-wrap items-center justify-between gap-2.5">
              <div>
                {hasDraft && (
                  <button
                    type="button"
                    disabled={submitting || savingDraft}
                    onClick={handleClearDraft}
                    className="text-xs font-bold text-[var(--text)] opacity-65 hover:opacity-100 hover:underline cursor-pointer disabled:opacity-30 touch-manipulation"
                  >
                    مسح الحقول
                  </button>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={submitting || savingDraft}
                  onClick={() => {
                    intentionalBlurRef.current = true;
                    void closeKeepingDraft();
                  }}
                  className="sagb-btn-white px-3.5 sm:px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold cursor-pointer disabled:opacity-40 touch-manipulation"
                >
                  إغلاق
                </button>
                {onSaveDraft && (
                  <button
                    type="button"
                    disabled={submitting || savingDraft}
                    onClick={() => {
                      intentionalBlurRef.current = true;
                      void handleSaveDraftClick();
                    }}
                    className="inline-flex items-center gap-1.5 sm:gap-2 px-3.5 sm:px-4 py-2.5 rounded-xl border border-[#630404]/45 bg-[#630404]/10 text-[#8A0B0B] dark:text-red-300 hover:bg-[#630404]/20 text-xs sm:text-sm font-extrabold transition-colors cursor-pointer disabled:opacity-50 touch-manipulation"
                  >
                    <BookmarkPlus className="w-4 h-4" />
                    <span>{savingDraft ? 'جارٍ الحفظ...' : 'حفظ كمسودة'}</span>
                  </button>
                )}
                <motion.button
                  type="submit"
                  form="quick-idea-form"
                  disabled={submitting || savingDraft}
                  whileHover={{ y: -1, scale: 1.02 }}
                  whileTap={{ scale: 0.97 }}
                  onClick={() => {
                    intentionalBlurRef.current = true;
                  }}
                  className="sagb-btn-red sagb-btn-sheen sagb-cta-glow sagb-act-send inline-flex items-center gap-1.5 sm:gap-2 px-5 sm:px-6 py-2.5 rounded-xl disabled:opacity-60 disabled:cursor-not-allowed text-xs sm:text-sm font-extrabold cursor-pointer min-w-[120px] sm:min-w-[132px] justify-center touch-manipulation"
                >
                  <Send className="w-4 h-4" />
                  <span>{submitting ? 'جارٍ الإرسال...' : 'إرسال الفكرة'}</span>
                </motion.button>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
