import {
  getIdeaContactChannelLabel,
  getIdeaDecisionMeta,
  getIdeaDomainMeta,
  getIdeaRequirementLabel,
  IDEA_CONTACT_CHANNELS,
  IDEA_DOMAINS,
  IDEA_MAX_EVAL_SCORE,
  IDEA_REQUIREMENTS,
} from '../config/ideaFormFields';
import type {
  IdeaAdminEvaluation,
  IdeaCategoryId,
  IdeaContactChannel,
  IdeaDecisionId,
  IdeaDomainId,
  IdeaEvalScores,
  IdeaQuickMeta,
  IdeaRequirementId,
  IdeaStatus,
  IdeaSubmission,
} from '../types/sagb';

export const QUICK_IDEA_MARKER = '[ساجب-TNT|فكرة-سريعة]';
export const EVAL_MARKER = '[تقييم-TNT]';
export const MAX_IDEA_DESCRIPTION_CHARS = 2500;
export const MAX_IDEA_GOAL_CHARS = 600;
export const MAX_IDEA_FEEDBACK_CHARS = 1200;

export function getTodayIsoDate(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function formatIdeaShortCode(ideaId: string): string {
  const cleaned = (ideaId || '').replace(/^idea[_-]?/i, '').replace(/[^a-zA-Z0-9]/g, '');
  const tail = cleaned.slice(-6).toUpperCase() || 'NEW';
  return `TNT-${tail}`;
}

export function computeEvaluationTotal(scores: Partial<IdeaEvalScores>): number {
  const clamp = (n?: number) => {
    if (typeof n !== 'number' || !Number.isFinite(n)) return 0;
    return Math.min(5, Math.max(0, Math.round(n)));
  };
  return (
    clamp(scores.clarity) +
    clamp(scores.creativity) +
    clamp(scores.importance) +
    clamp(scores.impact) +
    clamp(scores.feasibility)
  );
}

export function getEvaluationGradeLabel(total: number): {
  label: string;
  badgeClass: string;
} {
  if (total >= 22) {
    return {
      label: 'ممتازة',
      badgeClass: 'border-emerald-500/45 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300',
    };
  }
  if (total >= 18) {
    return {
      label: 'جيدة جداً',
      badgeClass: 'border-teal-500/45 bg-teal-500/12 text-teal-700 dark:text-teal-300',
    };
  }
  if (total >= 14) {
    return {
      label: 'جيدة',
      badgeClass: 'border-amber-500/45 bg-amber-500/12 text-amber-800 dark:text-amber-300',
    };
  }
  if (total > 0) {
    return {
      label: 'تحتاج تطوير',
      badgeClass: 'border-[#630404]/45 bg-[#630404]/12 text-[#8A0B0B] dark:text-red-300',
    };
  }
  return {
    label: 'غير مكتمل',
    badgeClass: 'border-[var(--border)] bg-[var(--hover-bg)] text-[var(--text)]',
  };
}

export function mapDomainToLegacyCategory(domain: IdeaDomainId): IdeaCategoryId {
  return getIdeaDomainMeta(domain).legacyCategory;
}

export function mapDecisionToIdeaStatus(decision: IdeaDecisionId): IdeaStatus {
  const meta = getIdeaDecisionMeta(decision);
  return meta ? meta.legacyStatus : 'reviewing';
}

function cleanLine(value: string, maxLen: number): string {
  return value.replace(/\r/g, '').replace(/\n+/g, ' ').trim().slice(0, maxLen);
}

function cleanBlock(value: string, maxLen: number): string {
  return value.replace(/\r/g, '').trim().slice(0, maxLen);
}

export interface PackQuickIdeaInput {
  submitterName: string;
  contactChannel: IdeaContactChannel;
  contactHandle: string;
  submittedDate: string;
  domain: IdeaDomainId;
  description: string;
  goalAndAudience: string;
  executionSummary: string;
  requirements: IdeaRequirementId[];
  estimatedDuration: string;
  uniqueValue: string;
  attachmentsOrNotes?: string;
}

/**
 * Serializes Form 1 cleanly into Firestore's existing bounded `description` (<= 2500)
 * and `goal` (<= 600) fields so it works immediately on live rules cross-device.
 */
export function packQuickIdeaFields(input: PackQuickIdeaInput): {
  category: IdeaCategoryId;
  description: string;
  goal: string;
} {
  const domainMeta = getIdeaDomainMeta(input.domain);
  const channelLabel = getIdeaContactChannelLabel(input.contactChannel);
  const reqLabels = input.requirements
    .map((r) => getIdeaRequirementLabel(r))
    .join('، ');

  const headerLines = [
    QUICK_IDEA_MARKER,
    `مقدم الفكرة: ${cleanLine(input.submitterName, 80)}`,
    `التواصل: ${channelLabel} | ${cleanLine(input.contactHandle, 80)}`,
    `التاريخ: ${cleanLine(input.submittedDate, 32)}`,
    `المجال: ${domainMeta.label}`,
  ];

  const footerLines = [
    `طريقة التنفيذ: ${cleanLine(input.executionSummary, 400)}`,
    `المتطلبات: ${cleanLine(reqLabels, 200)}`,
    `المدة المتوقعة: ${cleanLine(input.estimatedDuration, 100)}`,
    `القيمة المضافة: ${cleanLine(input.uniqueValue, 260)}`,
  ];
  const notes = cleanLine(input.attachmentsOrNotes || '', 260);
  if (notes) {
    footerLines.push(`المرفقات والملاحظات: ${notes}`);
  }

  const fixedOverhead =
    headerLines.join('\n').length + footerLines.join('\n').length + '\n---\n'.length * 2;
  const descBudget = Math.max(120, MAX_IDEA_DESCRIPTION_CHARS - fixedOverhead);
  const packedDesc = [
    ...headerLines,
    '---',
    cleanBlock(input.description, descBudget),
    '---',
    ...footerLines,
  ]
    .join('\n')
    .slice(0, MAX_IDEA_DESCRIPTION_CHARS);

  return {
    category: domainMeta.legacyCategory,
    description: packedDesc,
    goal: cleanLine(input.goalAndAudience, MAX_IDEA_GOAL_CHARS),
  };
}

export interface ParsedQuickIdeaDetails {
  isStructured: boolean;
  meta: IdeaQuickMeta | null;
  cleanDescription: string;
  goalAndAudience: string;
}

function parseChannelFromArabic(raw: string): IdeaContactChannel {
  const clean = raw.trim().toLowerCase();
  const match = IDEA_CONTACT_CHANNELS.find(
    (c) => clean === c.id || clean === c.label.toLowerCase()
  );
  return match ? match.id : 'whatsapp';
}

function parseDomainFromArabic(raw: string): IdeaDomainId {
  const clean = raw.trim();
  const match = IDEA_DOMAINS.find((d) => d.id === clean || d.label === clean);
  return match ? match.id : 'other';
}

function parseRequirementsFromArabic(raw: string): IdeaRequirementId[] {
  const parts = raw
    .split(/[،,]/)
    .map((p) => p.trim())
    .filter(Boolean);
  const ids: IdeaRequirementId[] = [];
  for (const part of parts) {
    const match = IDEA_REQUIREMENTS.find((r) => r.id === part || r.label === part);
    if (match && !ids.includes(match.id)) ids.push(match.id);
  }
  return ids;
}

/**
 * Parses a stored idea back into structured Form 1 fields when available.
 * Falls back gracefully for legacy ideas submitted before the redesign.
 */
export function parseQuickIdeaDetails(
  idea: Pick<IdeaSubmission, 'description' | 'goal' | 'authorName' | 'createdAt' | 'quickMeta'>
): ParsedQuickIdeaDetails {
  if (idea.quickMeta) {
    return {
      isStructured: true,
      meta: idea.quickMeta,
      cleanDescription: idea.description,
      goalAndAudience: idea.quickMeta.goalAndAudience || idea.goal,
    };
  }

  const raw = idea.description || '';
  if (!raw.startsWith(QUICK_IDEA_MARKER)) {
    return {
      isStructured: false,
      meta: null,
      cleanDescription: raw,
      goalAndAudience: idea.goal || '',
    };
  }

  const sections = raw.split('\n---\n');
  const headerPart = sections[0] || '';
  const bodyPart = sections.length >= 3 ? sections.slice(1, -1).join('\n---\n') : sections[1] || '';
  const footerPart = sections.length >= 3 ? sections[sections.length - 1] || '' : '';

  const readVal = (block: string, prefix: string): string => {
    for (const line of block.split('\n')) {
      if (line.startsWith(prefix)) {
        return line.slice(prefix.length).trim();
      }
    }
    return '';
  };

  const contactRaw = readVal(headerPart, 'التواصل:');
  const [channelPart = 'واتساب', ...handleParts] = contactRaw.split('|');

  const meta: IdeaQuickMeta = {
    submitterName: readVal(headerPart, 'مقدم الفكرة:') || idea.authorName,
    contactChannel: parseChannelFromArabic(channelPart),
    contactHandle: handleParts.join('|').trim(),
    submittedDate: readVal(headerPart, 'التاريخ:') || (idea.createdAt || '').slice(0, 10),
    domain: parseDomainFromArabic(readVal(headerPart, 'المجال:')),
    goalAndAudience: idea.goal || '',
    executionSummary: readVal(footerPart, 'طريقة التنفيذ:'),
    requirements: parseRequirementsFromArabic(readVal(footerPart, 'المتطلبات:')),
    estimatedDuration: readVal(footerPart, 'المدة المتوقعة:'),
    uniqueValue: readVal(footerPart, 'القيمة المضافة:'),
    attachmentsOrNotes: readVal(footerPart, 'المرفقات والملاحظات:'),
  };

  return {
    isStructured: true,
    meta,
    cleanDescription: bodyPart.trim(),
    goalAndAudience: idea.goal || '',
  };
}

/**
 * Serializes Form 2 (Administrative Evaluation & Review) cleanly into Firestore's
 * bounded `feedback` field (<= 1200 chars), readable by humans and round-trippable.
 */
export function packAdminEvaluationFeedback(evalData: IdeaAdminEvaluation): string {
  const decisionMeta = getIdeaDecisionMeta(evalData.decision);
  const total = computeEvaluationTotal(evalData.scores);
  const lines = [
    EVAL_MARKER,
    `المرجع: ${cleanLine(evalData.ideaRef, 32)} | المراجع: ${cleanLine(evalData.reviewerName, 60)} | التاريخ: ${cleanLine(evalData.reviewDate, 20)}`,
    `الدرجات: الوضوح ${evalData.scores.clarity} | الإبداع ${evalData.scores.creativity} | الأهمية ${evalData.scores.importance} | الأثر ${evalData.scores.impact} | التنفيذ ${evalData.scores.feasibility} | المجموع: ${total}/${IDEA_MAX_EVAL_SCORE}`,
    `القرار: ${decisionMeta ? decisionMeta.label : evalData.decision}`,
    `مبررات القرار: ${cleanLine(evalData.decisionRationale, 240)}`,
  ];

  const strengths = cleanLine(evalData.strengths, 170);
  const improvements = cleanLine(evalData.improvements, 170);
  const recommendations = cleanLine(evalData.recommendations, 170);
  if (strengths) lines.push(`نقاط القوة: ${strengths}`);
  if (improvements) lines.push(`جوانب التطوير: ${improvements}`);
  if (recommendations) lines.push(`التوصيات: ${recommendations}`);

  const head = cleanLine(evalData.headName, 50);
  const deputy = cleanLine(evalData.deputyName, 50);
  const approvalDate = cleanLine(evalData.approvalDate, 20);
  if (head || deputy || approvalDate) {
    lines.push(
      `الاعتماد: الرئيس: ${head || '—'} | النائب: ${deputy || '—'} | التاريخ: ${approvalDate || '—'}`
    );
  }

  return lines.join('\n').slice(0, MAX_IDEA_FEEDBACK_CHARS);
}

/**
 * Parses a packed Form 2 evaluation back from `feedback`.
 * Returns `null` for legacy free-text reviewer comments.
 */
export function parseAdminEvaluationFromFeedback(
  feedback?: string | null,
  fallbackIdeaId?: string
): IdeaAdminEvaluation | null {
  const raw = (feedback || '').trim();
  if (!raw.startsWith(EVAL_MARKER)) return null;

  const readVal = (prefix: string): string => {
    for (const line of raw.split('\n')) {
      if (line.startsWith(prefix)) {
        return line.slice(prefix.length).trim();
      }
    }
    return '';
  };

  const refLine = readVal('المرجع:');
  const refMatch = refLine.match(/^([^|]+?)\s*\|\s*المراجع:\s*([^|]*?)\s*\|\s*التاريخ:\s*(.*)$/);
  const ideaRef = (refMatch?.[1] || formatIdeaShortCode(fallbackIdeaId || '')).trim();
  const reviewerName = (refMatch?.[2] || '').trim();
  const reviewDate = (refMatch?.[3] || '').trim();

  const scoreLine = readVal('الدرجات:');
  const readScore = (label: string): number => {
    const m = scoreLine.match(new RegExp(`${label}\\s+(\\d+)`));
    const n = m ? Number(m[1]) : 0;
    return Number.isFinite(n) ? Math.min(5, Math.max(0, n)) : 0;
  };
  const scores: IdeaEvalScores = {
    clarity: readScore('الوضوح'),
    creativity: readScore('الإبداع'),
    importance: readScore('الأهمية'),
    impact: readScore('الأثر'),
    feasibility: readScore('التنفيذ'),
  };

  const decisionRaw = readVal('القرار:');
  const decisionMeta = getIdeaDecisionMeta(decisionRaw);
  const decision: IdeaDecisionId = decisionMeta ? decisionMeta.id : 'return_for_dev';

  const approvalLine = readVal('الاعتماد:');
  const approvalMatch = approvalLine.match(
    /الرئيس:\s*([^|]*?)\s*\|\s*النائب:\s*([^|]*?)\s*\|\s*التاريخ:\s*(.*)$/
  );
  const cleanDash = (s?: string) => {
    const v = (s || '').trim();
    return v === '—' ? '' : v;
  };

  return {
    ideaRef,
    reviewerName,
    reviewDate,
    scores,
    totalScore: computeEvaluationTotal(scores),
    strengths: readVal('نقاط القوة:'),
    improvements: readVal('جوانب التطوير:'),
    recommendations: readVal('التوصيات:'),
    decision,
    decisionRationale: readVal('مبررات القرار:'),
    headName: cleanDash(approvalMatch?.[1]),
    deputyName: cleanDash(approvalMatch?.[2]),
    approvalDate: cleanDash(approvalMatch?.[3]),
  };
}
