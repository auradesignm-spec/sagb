import assert from 'node:assert/strict';
import test from 'node:test';
import type { IdeaSubmission } from '../types/sagb.ts';
import {
  buildScoreDistribution,
  createIdeaHandoffSnapshot,
  MAX_HANDOFF_IDEAS,
} from './ideaHandoffs.ts';

const makeIdea = (idx: number, overrides: Partial<IdeaSubmission> = {}): IdeaSubmission => ({
  id: `idea_${idx}`,
  title: `فكرة إبداعية ${idx}`,
  category: 'marketing',
  description: 'وصف تفصيلي للفكرة الإبداعية المقترحة ضمن الحملة.',
  goal: 'رفع التفاعل',
  status: 'approved',
  authorId: `author_${idx}`,
  authorName: `صاحب الفكرة ${idx}`,
  feedback: 'فكرة قوية جاهزة للتخطيط',
  reviewedBy: 'مدير الأفكار',
  ratingSum: 43,
  ratingCount: 5,
  ratingAvg: 8.6,
  createdAt: '2026-12-20T10:00:00.000Z',
  updatedAt: '2026-12-21T10:00:00.000Z',
  ...overrides,
});

test('buildScoreDistribution groups valid 1–10 ratings into compact bucket counts', () => {
  const dist = buildScoreDistribution([10, 10, 10, 9, 9, 8, 99, Number.NaN]);
  assert.deepEqual(dist, { '10': 3, '9': 2, '8': 1 });
  assert.equal(buildScoreDistribution([]), undefined);
});

test('createIdeaHandoffSnapshot enforces 50-idea cap, captures comments, and anonymizes raters', () => {
  const ideas = Array.from({ length: 62 }, (_, i) => makeIdea(i));
  const snapshot = createIdeaHandoffSnapshot({
    ideas,
    createdByName: 'قصي',
    commentsByIdeaId: {
      idea_0: [
        {
          authorName: 'سارة',
          text: 'مناسبة لحملة يناير',
          createdAt: '2026-12-21T11:00:00.000Z',
          raterId: 'secret_uid_123',
          raterName: 'سري',
          authorId: 'u_sara',
        },
      ],
    },
    scoreBucketsByIdeaId: {
      idea_0: [10, 10, 9, 8, 6],
    },
  });

  assert.equal(snapshot.items.length, MAX_HANDOFF_IDEAS);

  const first = snapshot.items[0];
  assert.equal(first.rating.averageRating, 8.6);
  assert.equal(first.rating.votersCount, 5);
  assert.deepEqual(first.rating.scoreDistribution, { '10': 2, '9': 1, '8': 1, '6': 1 });

  // Verify comments include authorName, text, createdAt (+ review feedback fallback) without PII IDs.
  assert.equal(first.comments.length, 2);
  assert.deepEqual(Object.keys(first.comments[0]).sort(), ['authorName', 'createdAt', 'text']);
  assert.equal(first.comments[0].authorName, 'سارة');
  assert.equal(first.comments[0].text, 'مناسبة لحملة يناير');
  assert.equal(first.comments[1].text, 'فكرة قوية جاهزة للتخطيط');

  const serialized = JSON.stringify(snapshot);
  assert.equal(serialized.includes('raterId'), false);
  assert.equal(serialized.includes('raterName'), false);
  assert.equal(serialized.includes('secret_uid_123'), false);
  assert.equal(serialized.includes('authorId'), false);
});
