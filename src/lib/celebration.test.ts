import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CONFETTI_PALETTE,
  getConfettiConfig,
  hasCelebrationBeenSeen,
  markCelebrationSeen,
  resetCelebrationDedupeForTests,
} from './celebration.ts';

test('CONFETTI_PALETTE uses only SAGB maroon, pure white, and deep charcoal', () => {
  assert.deepEqual([...CONFETTI_PALETTE], ['#5A0A0E', '#6E0C12', '#FFFFFF', '#0A0A0A']);
});

test('getConfettiConfig scales intensity with awarded points within 1.2s–2.2s', () => {
  const small = getConfettiConfig({ kind: 'points', tone: 'points', points: 10 });
  const medium = getConfettiConfig({ kind: 'points', tone: 'points', points: 40 });
  const large = getConfettiConfig({ kind: 'points', tone: 'points', points: 100 });
  const grand = getConfettiConfig({ kind: 'points', tone: 'points', points: 300 });

  assert.ok(small.particleCount < medium.particleCount);
  assert.ok(medium.particleCount < large.particleCount);
  assert.ok(large.particleCount < grand.particleCount);

  for (const cfg of [small, medium, large, grand]) {
    assert.ok(cfg.durationMs >= 1200 && cfg.durationMs <= 2200);
    assert.deepEqual([...cfg.palette], [...CONFETTI_PALETTE]);
  }
});

test('getConfettiConfig supports onboarding and task-completed presets within duration bounds', () => {
  const onboarding = getConfettiConfig({ kind: 'onboarding', tone: 'success' });
  const taskDone = getConfettiConfig({ kind: 'task-completed', tone: 'success' });

  assert.ok(onboarding.particleCount > taskDone.particleCount);
  assert.ok(onboarding.durationMs >= 1200 && onboarding.durationMs <= 2200);
  assert.ok(taskDone.durationMs >= 1200 && taskDone.durationMs <= 2200);
});

test('dedupe tracks seen celebration keys in memory without replaying', () => {
  resetCelebrationDedupeForTests();
  assert.equal(hasCelebrationBeenSeen('task-done:t1'), false);
  markCelebrationSeen('task-done:t1');
  assert.equal(hasCelebrationBeenSeen('task-done:t1'), true);
  assert.equal(hasCelebrationBeenSeen('task-done:t2'), false);
});
