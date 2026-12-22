import assert from 'node:assert/strict';
import test from 'node:test';
import { IDEA_CATEGORIES, IDEA_CATEGORY_IDS, normalizeIdeaCategory } from '../config/ideaFormFields.ts';
import {
  diagnoseSendError,
  draftToIdeaPayload,
  hasDraftContent,
  isDraftPublishable,
  isTransientFirestoreError,
  mergeIdeaDrafts,
} from './ideaDrafts.ts';

test('IDEA_CATEGORY_IDS matches IDEA_CATEGORIES exactly and normalizeIdeaCategory maps Arabic labels', () => {
  assert.deepEqual(
    IDEA_CATEGORIES.map((c) => c.id),
    [...IDEA_CATEGORY_IDS]
  );
  assert.equal(normalizeIdeaCategory('advertising'), 'advertising');
  assert.equal(normalizeIdeaCategory('الأفكار الإعلانية'), 'advertising');
  assert.equal(normalizeIdeaCategory('أفكار إعلانية'), 'advertising');
  assert.equal(normalizeIdeaCategory('أفكار تعليمية'), 'educational');
  assert.equal(normalizeIdeaCategory('أفكار ترفيهية'), 'entertainment');
  assert.equal(normalizeIdeaCategory('الأفكار التسويقية'), 'marketing');
  assert.equal(normalizeIdeaCategory(''), '');
});

test('hasDraftContent and isDraftPublishable validate completeness cleanly', () => {
  assert.equal(hasDraftContent({ title: '', description: '', category: '' }), false);
  assert.equal(hasDraftContent({ title: 'فكرة', description: '', category: '' }), true);
  assert.equal(
    isDraftPublishable({ title: 'فكرة', description: 'قصير', category: 'advertising' }),
    false
  );
  assert.equal(
    isDraftPublishable({
      title: 'حملة إعلانية مبتكرة',
      description: 'شرح متكامل يتجاوز عشرة أحرف لتوضيح الفكرة.',
      category: 'advertising',
    }),
    true
  );
});

test('mergeIdeaDrafts preserves local unsynced edits when newer than remote', () => {
  const remote = [
    {
      id: 'd1',
      authorId: 'u1',
      title: 'نسخة قديمة',
      category: 'marketing' as const,
      description: 'وصف قديم محفوظ على الخادم',
      goal: '',
      synced: true,
      createdAt: '2026-06-01T10:00:00.000Z',
      updatedAt: '2026-06-01T10:00:00.000Z',
    },
  ];
  const local = [
    {
      id: 'd1',
      authorId: 'u1',
      title: 'نسخة محدثة محلياً',
      category: 'educational' as const,
      description: 'تعديل أحدث لم يُرفع بعد بسبب انقطاع الشبكة',
      goal: '',
      synced: false,
      createdAt: '2026-06-01T10:00:00.000Z',
      updatedAt: '2026-06-01T12:00:00.000Z',
    },
    {
      id: 'd2',
      authorId: 'u1',
      title: 'مسودة محلية فقط',
      category: 'entertainment' as const,
      description: 'مسودة جديدة لم تزامن بعد',
      goal: '',
      synced: false,
      createdAt: '2026-06-01T11:00:00.000Z',
      updatedAt: '2026-06-01T11:30:00.000Z',
    },
  ];

  const merged = mergeIdeaDrafts(remote, local);
  assert.equal(merged.length, 2);
  assert.equal(merged[0].id, 'd1');
  assert.equal(merged[0].title, 'نسخة محدثة محلياً');
  assert.equal(merged[1].id, 'd2');
  assert.equal(draftToIdeaPayload(merged[0]).category, 'educational');
});

test('diagnoseSendError and isTransientFirestoreError return clear Arabic causes', () => {
  assert.equal(isTransientFirestoreError({ code: 'unavailable' }), true);
  assert.equal(isTransientFirestoreError({ code: 'permission-denied' }), false);

  const permMsg = diagnoseSendError({ code: 'permission-denied' }, 'chat', 'ar');
  assert.match(permMsg, /صلاحيات/);

  const netMsg = diagnoseSendError({ code: 'unavailable' }, 'idea', 'ar');
  assert.match(netMsg, /المسودات/);

  const authMsg = diagnoseSendError({ code: 'unauthenticated' }, 'idea', 'ar');
  assert.match(authMsg, /جلسة/);
});
