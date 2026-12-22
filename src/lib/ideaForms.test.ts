import assert from 'node:assert/strict';
import test from 'node:test';
import {
  IDEA_ADMIN_DECISIONS,
  IDEA_CONTACT_CHANNELS,
  IDEA_DOMAINS,
  IDEA_EVAL_CRITERIA,
  IDEA_MAX_EVAL_SCORE,
  IDEA_REQUIREMENTS,
} from '../config/ideaFormFields';
import {
  computeEvaluationTotal,
  formatIdeaShortCode,
  mapDecisionToIdeaStatus,
  MAX_IDEA_DESCRIPTION_CHARS,
  MAX_IDEA_FEEDBACK_CHARS,
  MAX_IDEA_GOAL_CHARS,
  packAdminEvaluationFeedback,
  packQuickIdeaFields,
  parseAdminEvaluationFromFeedback,
  parseQuickIdeaDetails,
} from './ideaForms';
import { ideaAdminEvaluationSchema, quickIdeaSubmissionSchema } from './validation';

test('IDEA_DOMAINS, IDEA_REQUIREMENTS, IDEA_EVAL_CRITERIA, and IDEA_ADMIN_DECISIONS match exact spec', () => {
  assert.equal(IDEA_DOMAINS.length, 6);
  assert.deepEqual(
    IDEA_DOMAINS.map((d) => d.label),
    [
      'تقنية وابتكار',
      'تعليم وتطوير',
      'مبادرات مجتمعية',
      'فعاليات وأنشطة',
      'تطوير إداري وتنظيمي',
      'أخرى',
    ]
  );
  assert.equal(IDEA_CONTACT_CHANNELS.length, 2);
  assert.equal(IDEA_REQUIREMENTS.length, 7);
  assert.deepEqual(
    IDEA_REQUIREMENTS.map((r) => r.label),
    ['ميزانية', 'فريق', 'أدوات', 'دعم تقني', 'تعاون خارجي', 'مكان', 'أخرى']
  );
  assert.equal(IDEA_EVAL_CRITERIA.length, 5);
  assert.equal(IDEA_MAX_EVAL_SCORE, 25);
  assert.equal(IDEA_ADMIN_DECISIONS.length, 5);
  assert.deepEqual(
    IDEA_ADMIN_DECISIONS.map((d) => d.label),
    [
      'مقبولة ومعتمدة مبدئياً',
      'مقبولة مع تعديلات',
      'تعاد للتطوير',
      'مؤجلة',
      'غير معتمدة',
    ]
  );
});

test('quickIdeaSubmissionSchema validates required fields and multi-select requirements', () => {
  const valid = quickIdeaSubmissionSchema.safeParse({
    submitterName: 'أحمد العتيبي',
    contactChannel: 'discord',
    contactHandle: '@ahmed_tnt',
    title: 'منصة داخلية لتنظيم المهام الأسبوعية',
    domain: 'tech_innovation',
    description: 'إنشاء لوحة بسيطة لمتابعة تقدم فرق ساجب ومشاركة الروابط المهمة في مكان واحد.',
    goalAndAudience: 'رفع سرعة التنسيق لفريق العمل الداخلي.',
    executionSummary: 'إطلاق نموذج أولي خلال أسبوعين ثم مراجعته مع قادة الأقسام.',
    requirements: ['team', 'tech_support'],
    estimatedDuration: '3 أسابيع',
    uniqueValue: 'مصممة خصيصاً لسير عمل فريق TNT بدون تعقيد.',
    attachmentsOrNotes: 'https://example.com/brief',
  });
  assert.equal(valid.success, true);

  const missingReq = quickIdeaSubmissionSchema.safeParse({
    submitterName: 'أحمد',
    contactChannel: 'whatsapp',
    contactHandle: '+966500000000',
    title: 'فكرة جديدة',
    domain: 'events_activities',
    description: 'وصف واضح وكافٍ للفكرة والمشكلة التي تعالجها.',
    goalAndAudience: 'الجمهور العام للشباب',
    executionSummary: 'تنظيم ورشة أسبوعية مباشرة',
    requirements: [],
    estimatedDuration: 'أسبوع',
    uniqueValue: 'تفاعل مباشر مع المتحدثين',
  });
  assert.equal(missingReq.success, false);
});

test('packQuickIdeaFields and parseQuickIdeaDetails round-trip cleanly within Firestore bounds', () => {
  const packed = packQuickIdeaFields({
    submitterName: 'سارة محمد',
    contactChannel: 'whatsapp',
    contactHandle: '+966512345678',
    submittedDate: '2026-12-22',
    domain: 'community_initiatives',
    description: 'مبادرة لتأهيل المتطوعين الجدد.\nتتضمن جلسة تعريفية ومشروعاً عملياً مصغراً.',
    goalAndAudience: 'دمج المتطوعين الجدد في المجتمع خلال شهر واحد.',
    executionSummary: 'تقسيم المتطوعين إلى مجموعات بإشراف مشرفي الفرق.',
    requirements: ['team', 'venue', 'tools'],
    estimatedDuration: 'شهر واحد',
    uniqueValue: 'تجربة عملية فورية بدلاً من الشرح النظري فقط.',
    attachmentsOrNotes: 'https://docs.example.com/plan',
  });

  assert.ok(packed.description.length <= MAX_IDEA_DESCRIPTION_CHARS);
  assert.ok(packed.goal.length <= MAX_IDEA_GOAL_CHARS);

  const parsed = parseQuickIdeaDetails({
    description: packed.description,
    goal: packed.goal,
    authorName: 'سارة محمد',
    createdAt: '2026-12-22T10:00:00Z',
  });

  assert.equal(parsed.isStructured, true);
  assert.equal(parsed.meta?.submitterName, 'سارة محمد');
  assert.equal(parsed.meta?.contactChannel, 'whatsapp');
  assert.equal(parsed.meta?.contactHandle, '+966512345678');
  assert.equal(parsed.meta?.domain, 'community_initiatives');
  assert.deepEqual(parsed.meta?.requirements, ['team', 'venue', 'tools']);
  assert.equal(parsed.meta?.estimatedDuration, 'شهر واحد');
  assert.equal(parsed.meta?.uniqueValue, 'تجربة عملية فورية بدلاً من الشرح النظري فقط.');
  assert.equal(parsed.meta?.attachmentsOrNotes, 'https://docs.example.com/plan');
  assert.match(parsed.cleanDescription, /تتضمن جلسة تعريفية/);
});

test('parseQuickIdeaDetails preserves legacy ideas gracefully', () => {
  const parsed = parseQuickIdeaDetails({
    description: 'فكرة قديمة بدون تنسيق مهيكل',
    goal: 'هدف سابق',
    authorName: 'عضو',
    createdAt: '2026-10-01T00:00:00Z',
  });
  assert.equal(parsed.isStructured, false);
  assert.equal(parsed.meta, null);
  assert.equal(parsed.cleanDescription, 'فكرة قديمة بدون تنسيق مهيكل');
  assert.equal(parsed.goalAndAudience, 'هدف سابق');
});

test('ideaAdminEvaluationSchema, scoring /25, and decision status mapping work accurately', () => {
  const scores = { clarity: 5, creativity: 4, importance: 5, impact: 4, feasibility: 4 };
  assert.equal(computeEvaluationTotal(scores), 22);

  assert.equal(mapDecisionToIdeaStatus('approved_initial'), 'approved');
  assert.equal(mapDecisionToIdeaStatus('approved_with_edits'), 'approved');
  assert.equal(mapDecisionToIdeaStatus('return_for_dev'), 'reviewing');
  assert.equal(mapDecisionToIdeaStatus('deferred'), 'reviewing');
  assert.equal(mapDecisionToIdeaStatus('rejected'), 'rejected');

  const validEval = ideaAdminEvaluationSchema.safeParse({
    reviewerName: 'خالد السالم',
    reviewDate: '2026-12-22',
    scores,
    strengths: 'فكرة واضحة ومباشرة ولها أثر فوري.',
    improvements: 'تحديد الميزانية التقديرية بدقة.',
    recommendations: 'البدء بنسخة تجريبية مصغرة.',
    decision: 'approved_with_edits',
    decisionRationale: 'مستوفية لمعايير القسم مع تعديل النطاق الزمني.',
    headName: 'رئيس قسم الأفكار',
    deputyName: 'نائب رئيس القسم',
    approvalDate: '2026-12-23',
  });
  assert.equal(validEval.success, true);

  const outOfRange = ideaAdminEvaluationSchema.safeParse({
    reviewerName: 'خالد',
    reviewDate: '2026-12-22',
    scores: { ...scores, clarity: 6 },
    decision: 'approved_initial',
    decisionRationale: 'مبرر واضح',
  });
  assert.equal(outOfRange.success, false);
});

test('packAdminEvaluationFeedback and parseAdminEvaluationFromFeedback round-trip within 1200 chars', () => {
  const packed = packAdminEvaluationFeedback({
    ideaRef: formatIdeaShortCode('idea_1734864000_ab91cd'),
    reviewerName: 'خالد السالم',
    reviewDate: '2026-12-22',
    scores: { clarity: 5, creativity: 5, importance: 4, impact: 4, feasibility: 3 },
    totalScore: 21,
    strengths: 'قيمة مضافة عالية وتنظيم جيد',
    improvements: 'تقليص مدة التنفيذ',
    recommendations: 'التنسيق مع فريق التخطيط',
    decision: 'approved_initial',
    decisionRationale: 'حصلت على مجموع مرتفع وتخدم أهداف الفريق',
    headName: 'محمد ناصر',
    deputyName: 'فيصل أحمد',
    approvalDate: '2026-12-23',
  });

  assert.ok(packed.length <= MAX_IDEA_FEEDBACK_CHARS);

  const parsed = parseAdminEvaluationFromFeedback(packed);
  assert.ok(parsed);
  assert.equal(parsed.ideaRef, 'TNT-AB91CD');
  assert.equal(parsed.reviewerName, 'خالد السالم');
  assert.equal(parsed.totalScore, 21);
  assert.deepEqual(parsed.scores, {
    clarity: 5,
    creativity: 5,
    importance: 4,
    impact: 4,
    feasibility: 3,
  });
  assert.equal(parsed.decision, 'approved_initial');
  assert.equal(parsed.headName, 'محمد ناصر');
  assert.equal(parsed.deputyName, 'فيصل أحمد');
  assert.equal(parsed.approvalDate, '2026-12-23');

  assert.equal(parseAdminEvaluationFromFeedback('ملاحظة قديمة عادية'), null);
});
