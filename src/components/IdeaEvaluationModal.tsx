import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Award,
  CheckCircle2,
  ClipboardCheck,
  Printer,
  Save,
  UserCheck,
  X,
} from 'lucide-react';
import {
  IDEA_ADMIN_DECISIONS,
  IDEA_EVAL_CRITERIA,
  IDEA_MAX_EVAL_SCORE,
} from '../config/ideaFormFields';
import {
  computeEvaluationTotal,
  formatIdeaShortCode,
  getEvaluationGradeLabel,
  getTodayIsoDate,
  mapDecisionToIdeaStatus,
  packAdminEvaluationFeedback,
  parseAdminEvaluationFromFeedback,
} from '../lib/ideaForms';
import { getReviewerRoleMeta } from '../lib/ideaCommittee';
import { ideaAdminEvaluationSchema } from '../lib/validation';
import type {
  IdeaAdminEvaluation,
  IdeaCommitteeRole,
  IdeaDecisionId,
  IdeaEvalCriterionId,
  IdeaEvalScores,
  IdeaReviewCommittee,
  IdeaStatus,
  IdeaSubmission,
} from '../types/sagb';

interface IdeaEvaluationModalProps {
  idea: IdeaSubmission | null;
  defaultReviewerName: string;
  reviewerRole?: IdeaCommitteeRole | 'admin' | null;
  committee?: IdeaReviewCommittee;
  onClose: () => void;
  onSave: (ideaId: string, status: IdeaStatus, feedback: string) => Promise<boolean>;
  onPrintIdea?: (idea: IdeaSubmission) => void;
}

const SCORE_OPTIONS = [1, 2, 3, 4, 5] as const;

export const IdeaEvaluationModal: React.FC<IdeaEvaluationModalProps> = ({
  idea,
  defaultReviewerName,
  reviewerRole,
  committee,
  onClose,
  onSave,
  onPrintIdea,
}) => {
  const [reviewerName, setReviewerName] = useState(defaultReviewerName);
  const [reviewDate, setReviewDate] = useState(getTodayIsoDate());
  const [scores, setScores] = useState<IdeaEvalScores>({
    clarity: 0,
    creativity: 0,
    importance: 0,
    impact: 0,
    feasibility: 0,
  });
  const [strengths, setStrengths] = useState('');
  const [improvements, setImprovements] = useState('');
  const [recommendations, setRecommendations] = useState('');
  const [decision, setDecision] = useState<IdeaDecisionId | ''>('');
  const [decisionRationale, setDecisionRationale] = useState('');
  const [headName, setHeadName] = useState('');
  const [deputyName, setDeputyName] = useState('');
  const [deputy2Name, setDeputy2Name] = useState('');
  const [approvalDate, setApprovalDate] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const activeRoleMeta = useMemo(() => getReviewerRoleMeta(reviewerRole, 'ar'), [reviewerRole]);

  // Hydrate existing structured evaluation if present when opening an idea
  useEffect(() => {
    if (!idea) return;
    const existing =
      idea.adminEvaluation || parseAdminEvaluationFromFeedback(idea.feedback, idea.id);
    if (existing) {
      setReviewerName(existing.reviewerName || defaultReviewerName);
      setReviewDate(existing.reviewDate || getTodayIsoDate());
      setScores({
        clarity: existing.scores.clarity || 0,
        creativity: existing.scores.creativity || 0,
        importance: existing.scores.importance || 0,
        impact: existing.scores.impact || 0,
        feasibility: existing.scores.feasibility || 0,
      });
      setStrengths(existing.strengths || '');
      setImprovements(existing.improvements || '');
      setRecommendations(existing.recommendations || '');
      setDecision(existing.decision || '');
      setDecisionRationale(existing.decisionRationale || '');
      setHeadName(existing.headName || committee?.lead_reviewer?.displayName || '');
      setDeputyName(existing.deputyName || committee?.deputy_1?.displayName || '');
      setDeputy2Name(existing.deputy2Name || committee?.deputy_2?.displayName || '');
      setApprovalDate(existing.approvalDate || '');
    } else {
      setReviewerName(defaultReviewerName);
      setReviewDate(getTodayIsoDate());
      setScores({
        clarity: 0,
        creativity: 0,
        importance: 0,
        impact: 0,
        feasibility: 0,
      });
      setStrengths('');
      setImprovements('');
      setRecommendations('');
      setDecision('');
      setDecisionRationale(idea.feedback && !idea.feedback.startsWith('[') ? idea.feedback : '');
      setHeadName(committee?.lead_reviewer?.displayName || '');
      setDeputyName(committee?.deputy_1?.displayName || '');
      setDeputy2Name(committee?.deputy_2?.displayName || '');
      setApprovalDate(getTodayIsoDate());
    }
    setFieldErrors({});
  }, [committee, idea, defaultReviewerName]);

  useEffect(() => {
    if (!idea) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !savingRef.current) onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [idea, onClose]);

  const totalScore = useMemo(() => computeEvaluationTotal(scores), [scores]);
  const gradeMeta = useMemo(() => getEvaluationGradeLabel(totalScore), [totalScore]);
  const ideaRef = useMemo(() => (idea ? formatIdeaShortCode(idea.id) : ''), [idea]);

  const setCriterionScore = (id: IdeaEvalCriterionId, value: number) => {
    setScores((prev) => ({ ...prev, [id]: value }));
    if (fieldErrors.scores || fieldErrors[`scores.${id}`]) {
      setFieldErrors((prev) => ({
        ...prev,
        scores: '',
        [`scores.${id}`]: '',
      }));
    }
  };

  const clearError = (key: string) => {
    if (fieldErrors[key]) {
      setFieldErrors((prev) => ({ ...prev, [key]: '' }));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!idea || savingRef.current) return;

    const parsed = ideaAdminEvaluationSchema.safeParse({
      reviewerName,
      reviewDate,
      scores,
      strengths,
      improvements,
      recommendations,
      decision,
      decisionRationale,
      headName,
      deputyName,
      deputy2Name,
      approvalDate,
    });

    if (!parsed.success) {
      const nextErrors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const pathKey = issue.path.join('.') || 'form';
        if (!nextErrors[pathKey]) nextErrors[pathKey] = issue.message;
        if (issue.path[0] === 'scores' && !nextErrors.scores) {
          nextErrors.scores = 'يرجى تحديد درجة من 1 إلى 5 لجميع المعايير الخمسة.';
        }
      }
      setFieldErrors(nextErrors);
      return;
    }

    const evaluationData: IdeaAdminEvaluation = {
      ideaRef,
      reviewerName: parsed.data.reviewerName,
      ...(reviewerRole ? { reviewerRole, reviewerRoleLabel: activeRoleMeta?.label } : {}),
      reviewDate: parsed.data.reviewDate,
      scores: parsed.data.scores,
      totalScore: computeEvaluationTotal(parsed.data.scores),
      strengths: parsed.data.strengths,
      improvements: parsed.data.improvements,
      recommendations: parsed.data.recommendations,
      decision: parsed.data.decision,
      decisionRationale: parsed.data.decisionRationale,
      headName: parsed.data.headName,
      deputyName: parsed.data.deputyName,
      deputy2Name: parsed.data.deputy2Name,
      approvalDate: parsed.data.approvalDate,
    };

    const packedFeedback = packAdminEvaluationFeedback(evaluationData);
    const mappedStatus = mapDecisionToIdeaStatus(evaluationData.decision);

    setFieldErrors({});
    savingRef.current = true;
    setSaving(true);
    try {
      const ok = await onSave(idea.id, mappedStatus, packedFeedback);
      if (ok) {
        onClose();
      }
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const inputClass =
    'w-full px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] text-sm font-medium focus:border-[#630404] focus:outline-none transition-colors';

  const errorText = (key: string) =>
    fieldErrors[key] ? (
      <p role="alert" className="mt-1 text-xs font-bold text-[#8A0B0B] dark:text-red-400">
        {fieldErrors[key]}
      </p>
    ) : null;

  return (
    <AnimatePresence>
      {idea && (
        <div
          dir="rtl"
          role="dialog"
          aria-modal="true"
          aria-labelledby="idea-evaluation-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 overflow-y-auto no-print"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={() => {
              if (!savingRef.current) onClose();
            }}
            className="fixed inset-0 bg-black/75 backdrop-blur-md"
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 18 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 10 }}
            transition={{ type: 'spring', stiffness: 420, damping: 32 }}
            onClick={(e) => e.stopPropagation()}
            className="relative z-10 w-full max-w-3xl max-h-[92vh] flex flex-col rounded-2xl sagb-modal-surface shadow-2xl overflow-hidden my-auto"
          >
            {/* Maroon Admin Accent Bar */}
            <div className="h-1.5 shrink-0 bg-gradient-to-l from-[#3F0202] via-[#630404] to-[#B89648]" />

            {/* Header */}
            <div className="shrink-0 px-5 sm:px-6 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-[#5A0A0E] text-white flex items-center justify-center shrink-0 shadow-lg shadow-[#5A0A0E]/30">
                  <ClipboardCheck className="w-5 h-5 text-white" />
                </div>
                <div className="min-w-0">
                  <h2
                    id="idea-evaluation-modal-title"
                    className="text-base sm:text-lg font-extrabold text-[var(--text)] leading-tight"
                  >
                    نموذج التقييم والمراجعة الإدارية
                  </h2>
                  <p className="text-xs font-semibold text-[var(--text)] opacity-70 truncate">
                    خاص بقسم الأفكار – ساجب | فريق TNT
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {onPrintIdea && (
                  <button
                    type="button"
                    onClick={() => onPrintIdea(idea)}
                    className="sagb-btn-white hidden sm:inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-extrabold cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5 text-[#630404]" />
                    <span>طباعة التقرير</span>
                  </button>
                )}
                <button
                  type="button"
                  aria-label="إغلاق نموذج التقييم الإداري"
                  disabled={saving}
                  onClick={onClose}
                  className="p-2 rounded-xl text-[var(--text)] opacity-70 hover:opacity-100 hover:bg-[var(--hover-bg)] transition-colors cursor-pointer disabled:opacity-40"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Body */}
            <form
              onSubmit={(e) => void handleSubmit(e)}
              noValidate
              className="flex-1 overflow-y-auto px-5 sm:px-6 py-5 space-y-6"
            >
              {/* 1. بيانات المراجعة */}
              <section className="space-y-3">
                <h3 className="text-sm font-extrabold text-[var(--text)] pb-1.5 border-b border-[var(--border-subtle)]">
                  بيانات المراجعة
                </h3>
                <div className="grid sm:grid-cols-2 gap-3 p-3.5 rounded-xl border border-[var(--border)] bg-[var(--hover-bg)]">
                  <div>
                    <span className="block text-[11px] font-bold text-[var(--text)] opacity-65">
                      رقم الفكرة
                    </span>
                    <span className="font-mono text-sm font-extrabold text-[var(--text)]">
                      {ideaRef}
                    </span>
                  </div>
                  <div className="min-w-0">
                    <span className="block text-[11px] font-bold text-[var(--text)] opacity-65">
                      اسم الفكرة
                    </span>
                    <span className="block text-sm font-extrabold text-[var(--text)] break-words">
                      {idea.title}
                    </span>
                  </div>
                </div>
                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="ev-reviewer-name"
                      className="flex flex-wrap items-center gap-2 text-xs font-extrabold text-[var(--text)] mb-1.5"
                    >
                      <span>
                        اسم المراجع <span className="text-[#630404]">*</span>
                      </span>
                      {activeRoleMeta && (
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[10px] font-extrabold ${activeRoleMeta.uiClass}`}
                        >
                          {activeRoleMeta.label}
                        </span>
                      )}
                    </label>
                    <input
                      id="ev-reviewer-name"
                      type="text"
                      value={reviewerName}
                      onChange={(e) => {
                        setReviewerName(e.target.value);
                        clearError('reviewerName');
                      }}
                      maxLength={80}
                      className={inputClass}
                    />
                    {errorText('reviewerName')}
                  </div>
                  <div>
                    <label
                      htmlFor="ev-review-date"
                      className="block text-xs font-extrabold text-[var(--text)] mb-1.5"
                    >
                      التاريخ <span className="text-[#630404]">*</span>
                    </label>
                    <input
                      id="ev-review-date"
                      type="date"
                      value={reviewDate}
                      onChange={(e) => {
                        setReviewDate(e.target.value);
                        clearError('reviewDate');
                      }}
                      className={inputClass}
                    />
                    {errorText('reviewDate')}
                  </div>
                </div>
              </section>

              {/* 2. جدول التقييم (1–5 لكل معيار، المجموع من 25) */}
              <section className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-[var(--border-subtle)]">
                  <h3 className="inline-flex items-center gap-2 text-sm font-extrabold text-[var(--text)]">
                    <Award className="w-4 h-4 text-[#630404] dark:text-red-300" />
                    <span>جدول التقييم (من 1 إلى 5 لكل معيار)</span>
                  </h3>
                  <div className="flex items-center gap-2">
                    <span
                      className={`px-2.5 py-0.5 rounded-lg border text-[11px] font-extrabold ${gradeMeta.badgeClass}`}
                    >
                      {gradeMeta.label}
                    </span>
                    <span className="px-3 py-1 rounded-lg bg-[#630404] text-white text-xs font-extrabold tabular-nums">
                      المجموع: {totalScore} / {IDEA_MAX_EVAL_SCORE}
                    </span>
                  </div>
                </div>

                {/* Live score progress bar */}
                <div className="h-2 w-full rounded-full bg-[var(--hover-bg)] border border-[var(--border-subtle)] overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-l from-[#630404] to-[#B89648] transition-all duration-300"
                    style={{ width: `${Math.min(100, (totalScore / IDEA_MAX_EVAL_SCORE) * 100)}%` }}
                  />
                </div>

                <div className="rounded-xl border border-[var(--border)] overflow-hidden divide-y divide-[var(--border-subtle)]">
                  {IDEA_EVAL_CRITERIA.map((criterion, idx) => {
                    const current = scores[criterion.id];
                    return (
                      <div
                        key={criterion.id}
                        className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[var(--surface)]"
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-extrabold text-[var(--text)]">
                            {idx + 1}. {criterion.label}
                          </div>
                          <p className="text-[11px] text-[var(--text)] opacity-65 mt-0.5">
                            {criterion.hint}
                          </p>
                        </div>
                        <div
                          role="group"
                          aria-label={`درجة ${criterion.label} من 5`}
                          className="flex items-center gap-1.5 shrink-0"
                        >
                          {SCORE_OPTIONS.map((num) => {
                            const selected = current === num;
                            return (
                              <button
                                key={num}
                                type="button"
                                aria-pressed={selected}
                                onClick={() => setCriterionScore(criterion.id, num)}
                                className={`w-9 h-9 rounded-lg border-2 text-xs font-extrabold tabular-nums transition-colors cursor-pointer ${
                                  selected
                                    ? 'bg-[#630404] border-[#630404] text-white'
                                    : 'border-[var(--border)] bg-[var(--surface)] text-[var(--text)] hover:border-[#630404]/60'
                                }`}
                              >
                                {num}
                              </button>
                            );
                          })}
                          <span className="w-10 text-center text-xs font-extrabold text-[var(--text)] opacity-75 tabular-nums">
                            {current > 0 ? `${current}/5` : '—'}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
                {errorText('scores')}
              </section>

              {/* 3. ملاحظات التقييم */}
              <section className="space-y-3">
                <h3 className="text-sm font-extrabold text-[var(--text)] pb-1.5 border-b border-[var(--border-subtle)]">
                  ملاحظات التقييم
                </h3>
                <div className="grid sm:grid-cols-3 gap-3">
                  <div>
                    <label
                      htmlFor="ev-strengths"
                      className="block text-xs font-extrabold text-[var(--text)] mb-1.5"
                    >
                      نقاط القوة
                    </label>
                    <textarea
                      id="ev-strengths"
                      rows={3}
                      value={strengths}
                      onChange={(e) => setStrengths(e.target.value)}
                      maxLength={250}
                      placeholder="أبرز الجوانب الإيجابية في الفكرة..."
                      className={`${inputClass} resize-y text-xs leading-relaxed`}
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="ev-improvements"
                      className="block text-xs font-extrabold text-[var(--text)] mb-1.5"
                    >
                      الجوانب التي تحتاج تطوير
                    </label>
                    <textarea
                      id="ev-improvements"
                      rows={3}
                      value={improvements}
                      onChange={(e) => setImprovements(e.target.value)}
                      maxLength={250}
                      placeholder="النقاط التي تتطلب تحسيناً أو توضيحاً..."
                      className={`${inputClass} resize-y text-xs leading-relaxed`}
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="ev-recommendations"
                      className="block text-xs font-extrabold text-[var(--text)] mb-1.5"
                    >
                      التوصيات
                    </label>
                    <textarea
                      id="ev-recommendations"
                      rows={3}
                      value={recommendations}
                      onChange={(e) => setRecommendations(e.target.value)}
                      maxLength={250}
                      placeholder="توجيهات وخطوات مقترحة تالية..."
                      className={`${inputClass} resize-y text-xs leading-relaxed`}
                    />
                  </div>
                </div>
              </section>

              {/* 4. القرار الإداري */}
              <section className="space-y-3">
                <h3 className="inline-flex items-center gap-2 text-sm font-extrabold text-[var(--text)] pb-1.5 border-b border-[var(--border-subtle)] w-full">
                  <CheckCircle2 className="w-4 h-4 text-[#630404] dark:text-red-300" />
                  <span>
                    القرار الإداري <span className="text-[#630404]">*</span>
                  </span>
                </h3>
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {IDEA_ADMIN_DECISIONS.map((item) => {
                    const selected = decision === item.id;
                    return (
                      <label
                        key={item.id}
                        className={`flex items-center gap-2.5 px-3 py-2.5 rounded-xl border-2 text-xs font-extrabold transition-colors cursor-pointer select-none ${
                          selected
                            ? `${item.activeClass} text-[var(--text)]`
                            : 'border-[var(--border)] bg-[var(--surface)] text-[var(--text)] hover:border-[#630404]/55'
                        }`}
                      >
                        <input
                          type="radio"
                          name="admin-decision"
                          value={item.id}
                          checked={selected}
                          onChange={() => {
                            setDecision(item.id);
                            clearError('decision');
                          }}
                          className="sr-only"
                        />
                        <span
                          aria-hidden="true"
                          className={`w-3.5 h-3.5 rounded-full border-2 flex items-center justify-center shrink-0 ${
                            selected ? 'border-[#630404]' : 'border-[var(--border)]'
                          }`}
                        >
                          {selected && <span className="w-1.5 h-1.5 rounded-full bg-[#630404]" />}
                        </span>
                        <span className="leading-snug">{item.label}</span>
                      </label>
                    );
                  })}
                </div>
                {errorText('decision')}

                <div>
                  <label
                    htmlFor="ev-rationale"
                    className="block text-xs font-extrabold text-[var(--text)] mb-1.5"
                  >
                    مبررات القرار <span className="text-[#630404]">*</span>
                  </label>
                  <textarea
                    id="ev-rationale"
                    rows={2}
                    value={decisionRationale}
                    onChange={(e) => {
                      setDecisionRationale(e.target.value);
                      clearError('decisionRationale');
                    }}
                    maxLength={320}
                    placeholder="اكتب مبررات واضحة للقرار الإداري المتخذ..."
                    className={`${inputClass} resize-y leading-relaxed`}
                  />
                  {errorText('decisionRationale')}
                </div>
              </section>

              {/* 5. الاعتماد */}
              <section className="space-y-3">
                <h3 className="inline-flex items-center gap-2 text-sm font-extrabold text-[var(--text)] pb-1.5 border-b border-[var(--border-subtle)] w-full">
                  <UserCheck className="w-4 h-4 text-[#630404] dark:text-red-300" />
                  <span>الاعتماد</span>
                </h3>
                <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div>
                    <label
                      htmlFor="ev-head-name"
                      className="block text-xs font-extrabold text-[var(--text)] mb-1.5"
                    >
                      مدير المراجعة والتقييم
                    </label>
                    <input
                      id="ev-head-name"
                      type="text"
                      value={headName}
                      onChange={(e) => setHeadName(e.target.value)}
                      maxLength={80}
                      placeholder="الاسم الكامل"
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="ev-deputy-name"
                      className="block text-xs font-extrabold text-[var(--text)] mb-1.5"
                    >
                      النائب الأول
                    </label>
                    <input
                      id="ev-deputy-name"
                      type="text"
                      value={deputyName}
                      onChange={(e) => setDeputyName(e.target.value)}
                      maxLength={80}
                      placeholder="الاسم الكامل"
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="ev-deputy2-name"
                      className="block text-xs font-extrabold text-[var(--text)] mb-1.5"
                    >
                      النائب الثاني
                    </label>
                    <input
                      id="ev-deputy2-name"
                      type="text"
                      value={deputy2Name}
                      onChange={(e) => setDeputy2Name(e.target.value)}
                      maxLength={80}
                      placeholder="الاسم الكامل"
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="ev-approval-date"
                      className="block text-xs font-extrabold text-[var(--text)] mb-1.5"
                    >
                      تاريخ الاعتماد
                    </label>
                    <input
                      id="ev-approval-date"
                      type="date"
                      value={approvalDate}
                      onChange={(e) => setApprovalDate(e.target.value)}
                      className={inputClass}
                    />
                  </div>
                </div>
              </section>

              {/* Actions */}
              <div className="pt-3 border-t border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs font-bold text-[var(--text)] opacity-75">
                  المجموع الحالي:{' '}
                  <span className="font-extrabold text-[var(--text)] tabular-nums">
                    {totalScore} / {IDEA_MAX_EVAL_SCORE}
                  </span>
                </div>
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={onClose}
                    className="sagb-btn-white px-4 py-2.5 rounded-xl text-sm font-bold cursor-pointer disabled:opacity-40"
                  >
                    إلغاء
                  </button>
                  <motion.button
                    type="submit"
                    disabled={saving}
                    whileHover={{ y: -1, scale: 1.02 }}
                    whileTap={{ scale: 0.97 }}
                    className="sagb-btn-red sagb-btn-sheen sagb-cta-glow inline-flex items-center gap-2 px-6 py-2.5 rounded-xl text-sm font-extrabold cursor-pointer disabled:opacity-60"
                  >
                    <Save className="w-4 h-4" />
                    <span>{saving ? 'جارٍ الحفظ...' : 'حفظ التقييم الإداري'}</span>
                  </motion.button>
                </div>
              </div>
            </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
